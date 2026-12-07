/**
 * Wapentekenen: een duel tussen twee spelers op de website (live via api/casinoWeb.js).
 *
 * Verloop van een duel:
 *   1. waiting  - iemand opent een duel met een inzet (gaat meteen van je saldo af en staat in open_stakes,
 *                 zodat een herstart hem terugstort). WAIT_MS lang kan iemand anders de uitdaging aannemen.
 *   2. drawing  - beide spelers tekenen een wapen en geven het een naam (DRAW_MS). Wie niets inlevert, verliest.
 *   3. judging  - een LLM met beeldherkenning (zie wapentekenen/judge.js) bekijkt de tekeningen en namen,
 *                 kiest de winnaar en schrijft het gevecht uit. Lukt dat niet, dan gaan de inzetten terug.
 *   4. fight    - iedereen ziet de stickmannetjes (profielfoto als hoofd) met hun wapens vechten.
 *   5. result   - uitslag. Na RESULT_MS kan het volgende duel.
 *
 * Uitbetaling: de winnaar krijgt zijn eigen inzet terug plus de inzet van de tegenstander.
 * Gelijkspel of een fout: iedereen krijgt zijn inzet terug. Geen huisvoordeel.
 */

'use strict';

const crypto = require('crypto');
const { EventEmitter } = require('events');
const sharp = require('sharp');
const { getDatabase } = require('../database');
const casino = require('./casino');
const judge = require('./wapentekenen/judge');

const GAME = 'wapentekenen';
const MIN_BET = 1;
const MAX_BET = 500;
const CHIPS = [10, 25, 50, 100, 250, 500];
const WAIT_MS = 180000;          // zo lang wacht een duel op een tegenstander
const DRAW_MS = 100000;          // tekentijd
const JUDGE_MAX_MS = 90000;
const INTRO_MS = 3500;
const BEAT_MS = 2800;
const OUTRO_MS = 4500;
const FIGHT_LEAD_MS = 600;       // even wachten zodat iedereen de tekeningen binnen heeft
const RESULT_MS = 15000;
const NAME_MAX = 40;
const MAX_IMAGE_BYTES = 300 * 1024;
const SPRITE_SIZE = 256;
const MIN_BEATS = 3;
const MAX_BEATS = 7;
const HISTORY_SIZE = 10;

const ATTACKS = ['slaan', 'steken', 'schieten', 'gooien', 'magie', 'ontploffen'];
const OUTCOMES = ['raak', 'gemist', 'geblokt', 'ontweken'];
const GRIPS = {
  linksboven: [0.15, 0.15], boven: [0.5, 0.12], rechtsboven: [0.85, 0.15],
  links: [0.12, 0.5], midden: [0.5, 0.5], rechts: [0.88, 0.5],
  linksonder: [0.15, 0.85], onder: [0.5, 0.88], rechtsonder: [0.85, 0.85]
};
const DEFAULT_COLORS = ['#f2c14e', '#5ec8ff'];

const events = new EventEmitter();
events.setMaxListeners(50);
const history = [];
let duel = null;
let duelSeq = 0;

const emitUpdate = () => events.emit('update');
const stakeRef = (d, userId) => `${d.id}:${userId}`;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function getConfig() {
  return {
    minBet: MIN_BET, maxBet: MAX_BET, chips: CHIPS, waitMs: WAIT_MS, drawMs: DRAW_MS,
    introMs: INTRO_MS, beatMs: BEAT_MS, outroMs: OUTRO_MS, resultMs: RESULT_MS,
    nameMax: NAME_MAX, maxImageBytes: MAX_IMAGE_BYTES, judgeReady: judge.isAvailable()
  };
}

function getStats(userId) {
  return getDatabase().prepare('SELECT games_played, wins, losses, draws, total_bet, total_payout, biggest_win FROM wapen_stats WHERE user_id = ?').get(userId) || null;
}

function cleanText(value, max) {
  return String(value || '')
    .replace(/[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

// =====================================================
// PUBLIEKE STATUS
// =====================================================
const SHOW_WEAPONS = new Set(['judging', 'fight', 'result']);

function publicPlayer(d, p) {
  const show = SHOW_WEAPONS.has(d.phase) && p.submitted;
  return {
    userId: p.userId,
    username: p.username,
    avatar: p.avatar,
    amount: p.amount,
    slot: p.slot,
    submitted: p.submitted,
    weaponName: show ? p.weaponName : null,
    image: show ? { url: `/api/wapentekenen/img/${d.id}/${p.slot}/${d.token}.png`, w: p.size.w, h: p.size.h } : null,
    payout: d.phase === 'result' || d.phase === 'fight' ? p.payout : null,
    result: d.phase === 'result' || d.phase === 'fight' ? p.result : null
  };
}

function getPublicState() {
  const d = duel;
  const base = { serverNow: Date.now(), history };
  if (!d) return { ...base, duel: null };
  return {
    ...base,
    duel: {
      id: d.id,
      phase: d.phase,
      message: d.message || null,
      startedBy: d.players[0] ? d.players[0].username : null,
      waitEndsAt: d.waitEndsAt,
      drawEndsAt: d.drawEndsAt,
      fightStartAt: d.fightStartAt,
      fightEndsAt: d.fightEndsAt,
      nextAt: d.nextAt,
      players: d.players.map(p => publicPlayer(d, p)),
      verdict: d.phase === 'fight' || d.phase === 'result' ? d.verdict : null
    }
  };
}

function getMyEntry(userId) {
  const d = duel;
  if (!d) return null;
  const p = d.players.find(q => q.userId === userId);
  if (!p) return null;
  return { duelId: d.id, slot: p.slot, amount: p.amount, submitted: p.submitted, weaponName: p.weaponName };
}

/** Een tekening van het huidige duel (pas te zien zodra het tekenen voorbij is) */
function getImage(duelId, slot, token) {
  const d = duel;
  if (!d || d.id !== duelId || d.token !== token || !SHOW_WEAPONS.has(d.phase)) return null;
  const p = d.players[slot];
  return p && p.submitted ? p.sprite : null;
}

// =====================================================
// DUEL OPENEN, AANNEMEN, UITSTAPPEN
// =====================================================
function isBusy() {
  if (!duel || duel.phase === 'cancelled') return false;
  if (duel.phase === 'result') return Date.now() < duel.nextAt;
  return true;
}

function checkAmount(input) {
  const amount = Number(input);
  if (!Number.isInteger(amount) || amount < MIN_BET || amount > MAX_BET) return { ok: false, message: `Je inzet moet tussen ${MIN_BET} en ${MAX_BET} punten liggen.` };
  return { ok: true, amount };
}

function newPlayer(user, amount, slot) {
  return {
    userId: user.id, username: user.username, avatar: user.avatar || null, amount, slot,
    submitted: false, submitting: false, weaponName: null, sprite: null, judgePng: null, size: null,
    payout: 0, result: null
  };
}

/** Inzet afschrijven en vastleggen in open_stakes */
function takeStake(d, user, amount) {
  casino.getOrCreateUser(user.id, user.username);
  return getDatabase().transaction(() => {
    const balance = casino.getUserBalance(user.id);
    if (balance < amount) return { ok: false, message: `Niet genoeg punten: je wilt ${amount} inzetten, maar je hebt er maar ${balance}.` };
    casino.subtractBalance(user.id, amount);
    casino.setStake(GAME, stakeRef(d, user.id), user.id, user.username, amount);
    return { ok: true };
  })();
}

function start(user, body = {}) {
  if (isBusy()) return { ok: false, code: 'busy', message: 'Er loopt al een duel. Wacht tot het voorbij is.' };
  const checked = checkAmount(body.amount);
  if (!checked.ok) return checked;
  const d = {
    id: `${Date.now().toString(36)}${(++duelSeq).toString(36)}`,
    token: crypto.randomBytes(9).toString('base64url'),
    phase: 'waiting',
    players: [],
    waitEndsAt: Date.now() + WAIT_MS,
    drawEndsAt: null, fightStartAt: null, fightEndsAt: null, nextAt: null,
    verdict: null, message: null, timer: null
  };
  const taken = takeStake(d, user, checked.amount);
  if (!taken.ok) return taken;
  d.players.push(newPlayer(user, checked.amount, 0));
  duel = d;
  d.timer = setTimeout(() => safe(d, () => {
    if (duel === d && d.phase === 'waiting') cancel(d, 'Niemand nam de uitdaging aan. Je inzet is teruggestort.');
  }), WAIT_MS);
  emitUpdate();
  return { ok: true, message: '' };
}

function join(user, body = {}) {
  const d = duel;
  if (!d || d.phase !== 'waiting') return { ok: false, code: 'closed', message: 'Er staat geen duel open.' };
  if (d.players[0].userId === user.id) return { ok: false, message: 'Je kunt niet tegen jezelf vechten.' };
  const checked = checkAmount(body.amount);
  if (!checked.ok) return checked;
  const taken = takeStake(d, user, checked.amount);
  if (!taken.ok) return taken;
  d.players.push(newPlayer(user, checked.amount, 1));
  clearTimeout(d.timer);
  d.phase = 'drawing';
  d.drawEndsAt = Date.now() + DRAW_MS;
  d.timer = setTimeout(() => safe(d, () => endDrawing(d)), DRAW_MS);
  emitUpdate();
  return { ok: true, message: '' };
}

/** De uitdager trekt zijn duel terug zolang niemand het heeft aangenomen */
function leave(user) {
  const d = duel;
  if (!d || d.phase !== 'waiting') return { ok: false, message: 'Je kunt nu niet meer terugtrekken.' };
  if (d.players[0].userId !== user.id) return { ok: false, message: 'Dit is niet jouw duel.' };
  cancel(d, `${d.players[0].username} trok de uitdaging in.`);
  return { ok: true, message: 'Je inzet is teruggestort.' };
}

// =====================================================
// TEKENING INLEVEREN
// =====================================================
const PNG_PREFIX = 'data:image/png;base64,';

async function submit(user, body = {}) {
  const d = duel;
  if (!d || d.phase !== 'drawing') return { ok: false, code: 'closed', message: 'Er wordt nu niet getekend.' };
  const p = d.players.find(q => q.userId === user.id);
  if (!p) return { ok: false, code: 'spectator', message: 'Je doet niet mee met dit duel.' };
  if (p.submitted || p.submitting) return { ok: false, message: 'Je hebt je wapen al ingeleverd.' };

  const name = cleanText(body.name, NAME_MAX);
  if (name.length < 2) return { ok: false, message: 'Geef je wapen een naam.' };
  const image = typeof body.image === 'string' ? body.image : '';
  if (!image.startsWith(PNG_PREFIX)) return { ok: false, message: 'Verkeerde tekening.' };
  const raw = Buffer.from(image.slice(PNG_PREFIX.length), 'base64');
  if (!raw.length || raw.length > MAX_IMAGE_BYTES) return { ok: false, message: 'Je tekening is te groot.' };

  p.submitting = true;
  let processed;
  try {
    processed = await processDrawing(raw);
  } catch (error) {
    processed = { error: 'Je tekening kon niet gelezen worden.' };
  } finally {
    p.submitting = false;
  }
  if (processed.error) return { ok: false, message: processed.error };
  if (duel !== d || d.phase !== 'drawing') return { ok: false, code: 'closed', message: 'Te laat: de tijd is om.' };

  Object.assign(p, { submitted: true, weaponName: name, sprite: processed.sprite, judgePng: processed.judgePng, size: processed.size });
  emitUpdate();
  if (d.players.length === 2 && d.players.every(q => q.submitted)) {
    clearTimeout(d.timer);
    startJudging(d);
  }
  return { ok: true, message: 'Ingeleverd! Wachten op je tegenstander…' };
}

/**
 * Maakt van de tekening (doorzichtige PNG) een nette sprite voor het gevecht en een versie op wit voor de LLM.
 * Alles wordt opnieuw gecodeerd, dus er komt nooit een onbewerkt bestand van een speler bij een ander terecht.
 */
async function processDrawing(raw) {
  const meta = await sharp(raw).metadata();
  if (meta.format !== 'png' || !meta.width || !meta.height || meta.width > 1024 || meta.height > 1024) return { error: 'Verkeerde tekening.' };
  const input = sharp(raw).ensureAlpha();
  const stats = await input.clone().stats();
  const alpha = stats.channels[3];
  if (!alpha || alpha.max === 0 || alpha.mean < 0.4) return { error: 'Teken eerst een wapen.' };

  let trimmed;
  try {
    trimmed = await input.clone().trim({ threshold: 1 }).png().toBuffer();
  } catch (error) {
    trimmed = await input.clone().png().toBuffer();
  }
  const sprite = await sharp(trimmed)
    .resize(SPRITE_SIZE, SPRITE_SIZE, { fit: 'inside' })
    .png({ compressionLevel: 9 })
    .toBuffer();
  const spriteMeta = await sharp(sprite).metadata();
  const judgePng = await sharp(sprite)
    .extend({ top: 24, bottom: 24, left: 24, right: 24, background: { r: 255, g: 255, b: 255, alpha: 1 } })
    .flatten({ background: '#ffffff' })
    .png()
    .toBuffer();
  return { sprite, judgePng, size: { w: spriteMeta.width, h: spriteMeta.height } };
}

// =====================================================
// VERLOOP
// =====================================================
function safe(d, fn) {
  try {
    fn();
  } catch (error) {
    console.error('[WAPENTEKENEN] Fout in het duel, inzetten worden teruggestort:', error);
    cancel(d, 'Er ging iets mis, alle inzetten zijn teruggestort.');
  }
}

function refundPlayer(d, p, reason) {
  getDatabase().transaction(() => {
    casino.addBalance(p.userId, p.username, p.amount, reason);
    casino.releaseStake(GAME, stakeRef(d, p.userId));
  })();
}

/** Duel afbreken: wie nog niet is uitbetaald krijgt zijn inzet terug */
function cancel(d, message) {
  if (d.phase === 'cancelled' || d.phase === 'fight' || d.phase === 'result') return;
  clearTimeout(d.timer);
  for (const p of d.players) refundPlayer(d, p, 'Wapentekenen: inzet teruggestort');
  d.phase = 'cancelled';
  d.message = message;
  d.nextAt = Date.now();
  emitUpdate();
}

function endDrawing(d) {
  if (duel !== d || d.phase !== 'drawing') return;
  const done = d.players.filter(p => p.submitted);
  if (done.length === 2) {
    startJudging(d);
    return;
  }
  if (!done.length) {
    cancel(d, 'Niemand leverde een wapen in. De inzetten zijn teruggestort.');
    return;
  }
  // Eén van de twee leverde niets in: die verliest walkover
  const winner = done[0];
  const loser = d.players.find(p => p !== winner);
  const verdict = {
    winner: winner.slot,
    forfeit: true,
    explanation: `${loser.username} kwam met lege handen. ${winner.username} wint walkover!`,
    weapons: d.players.map(p => p.submitted ? defaultWeapon(p.slot) : null),
    beats: []
  };
  settle(d, verdict);
}

function startJudging(d) {
  if (duel !== d || d.phase !== 'drawing') return;
  d.phase = 'judging';
  emitUpdate();

  // Willekeurige volgorde, zodat de LLM geen voorkeur voor "speler 1" kan hebben
  const order = crypto.randomInt(0, 2) === 0 ? [0, 1] : [1, 0];
  const entries = order.map(slot => ({ name: d.players[slot].weaponName, png: d.players[slot].judgePng }));
  let timeout;
  const deadline = new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('timeout')), JUDGE_MAX_MS); });
  Promise.race([judge.judge(entries), deadline])
    .then(raw => {
      clearTimeout(timeout);
      if (duel !== d || d.phase !== 'judging') return;
      safe(d, () => settle(d, buildVerdict(raw, order, d)));
    })
    .catch(error => {
      clearTimeout(timeout);
      console.error('[WAPENTEKENEN] Scheidsrechter faalde:', error && error.message ? error.message : error);
      if (duel === d && d.phase === 'judging') cancel(d, 'De scheidsrechter (AI) kon niet beslissen. Alle inzetten zijn teruggestort.');
    });
}

// =====================================================
// UITSLAG VAN DE LLM CONTROLEREN EN HET GEVECHT OPBOUWEN
// =====================================================
function defaultWeapon(slot) {
  return { what: '', attack: 'slaan', grip: GRIPS.linksonder, color: DEFAULT_COLORS[slot] };
}

function cleanWeapon(raw, slot) {
  const w = defaultWeapon(slot);
  if (!raw || typeof raw !== 'object') return w;
  w.what = cleanText(raw.wat, 90);
  if (ATTACKS.includes(raw.aanval)) w.attack = raw.aanval;
  const grip = String(raw.greep || '').toLowerCase().replace(/[^a-z]/g, '');
  if (GRIPS[grip]) w.grip = GRIPS[grip];
  if (/^#[0-9a-f]{6}$/i.test(String(raw.kleur || ''))) w.color = raw.kleur.toLowerCase();
  return w;
}

/**
 * @param {object} raw     antwoord van de LLM (speler 1/2 volgens `order`)
 * @param {number[]} order order[i] = slot van "speler i+1"
 */
function buildVerdict(raw, order, d) {
  if (!raw || typeof raw !== 'object') throw new Error('Leeg oordeel');
  const toSlot = n => {
    const i = Number(n) - 1;
    return i === 0 || i === 1 ? order[i] : null;
  };

  const weapons = [defaultWeapon(0), defaultWeapon(1)];
  const rawWeapons = Array.isArray(raw.wapens) ? raw.wapens : [];
  rawWeapons.forEach((w, i) => {
    const slot = toSlot(w && w.speler) ?? (i < 2 ? order[i] : null);
    if (slot !== null) weapons[slot] = cleanWeapon(w, slot);
  });

  const winnerNumber = Number(raw.winnaar);
  if (![0, 1, 2].includes(winnerNumber)) throw new Error(`Ongeldige winnaar: ${raw.winnaar}`);
  const winner = winnerNumber === 0 ? -1 : toSlot(winnerNumber);
  const convincing = clamp(Math.round(Number(raw.overtuigend) || 5), 1, 10);
  const explanation = cleanText(raw.uitleg, 260) || (winner === -1 ? 'Ze zijn precies even sterk.' : `${d.players[winner].weaponName} is gewoon beter.`);

  const beats = buildBeats(Array.isArray(raw.gevecht) ? raw.gevecht : [], toSlot, winner, weapons, convincing, d);
  return { winner, forfeit: false, convincing, explanation, weapons, beats };
}

const FILLER_TEXT = {
  raak: ['Pats, raak!', 'Dat kwam aan!', 'Recht in de roos.'],
  gemist: ['Net mis!', 'Helemaal mis.', 'Whoosh… niks.'],
  geblokt: ['Geblokt!', 'Netjes tegengehouden.'],
  ontweken: ['Ontweken!', 'Snel opzij gesprongen.']
};

function buildBeats(rawBeats, toSlot, winner, weapons, convincing, d) {
  const beats = [];
  for (const b of rawBeats) {
    if (!b || typeof b !== 'object') continue;
    const by = toSlot(b.door);
    if (by === null) continue;
    const failed = b.aanval === 'mislukt';
    const attack = failed ? 'mislukt' : (ATTACKS.includes(b.aanval) ? b.aanval : weapons[by].attack);
    let outcome = OUTCOMES.includes(b.uitkomst) ? b.uitkomst : 'raak';
    if (failed) outcome = 'gemist';
    beats.push({ by, attack, outcome, text: cleanText(b.tekst, 110) });
  }

  const finisher = (by, text) => ({ by, attack: weapons[by].attack, outcome: 'raak', text });
  if (winner >= 0) {
    const last = beats[beats.length - 1];
    if (!last || last.by !== winner || last.outcome !== 'raak' || last.attack === 'mislukt') {
      beats.push(finisher(winner, `${d.players[winner].weaponName} maakt het af!`));
    }
  } else {
    // Gelijkspel: allebei minstens één keer raak, en de laatste twee beurten raken ze elkaar
    for (const slot of [0, 1]) {
      if (!beats.some(b => b.by === slot && b.outcome === 'raak' && b.attack !== 'mislukt')) beats.push(finisher(slot, 'Raak!'));
    }
  }
  // Te weinig beurten: vooraan aanvullen met wat heen-en-weer
  while (beats.length < MIN_BEATS) {
    const by = beats.length ? 1 - beats[0].by : (winner >= 0 ? 1 - winner : 0);
    const outcome = ['gemist', 'geblokt', 'ontweken'][beats.length % 3];
    beats.unshift({ by, attack: weapons[by].attack, outcome, text: '' });
  }
  // Te veel: de laatste beurten blijven (daar valt de beslissing)
  while (beats.length > MAX_BEATS) beats.shift();

  // Schade verdelen zodat de levensbalken precies bij de uitslag uitkomen
  const hits = [0, 1].map(slot => beats.filter(b => b.by === slot && b.outcome === 'raak' && b.attack !== 'mislukt'));
  const targetLeft = slot => {
    if (winner === -1) return 20;
    if (slot === winner) return hits[1 - slot].length ? clamp(15 + convincing * 7, 22, 85) : 100;
    return 0;
  };
  for (const slot of [0, 1]) {
    const victim = 1 - slot;
    const total = 100 - targetLeft(victim);
    const list = hits[slot];
    if (!list.length) continue;
    // De laatste klap telt dubbel zo zwaar
    const weights = list.map((b, i) => (i === list.length - 1 ? 2 : 1));
    const sum = weights.reduce((a, w) => a + w, 0);
    let given = 0;
    list.forEach((b, i) => {
      b.damage = i === list.length - 1 ? total - given : Math.round((total * weights[i]) / sum);
      given += b.damage;
    });
  }
  const hp = [100, 100];
  for (const b of beats) {
    b.damage = b.damage || 0;
    if (b.damage) hp[1 - b.by] = Math.max(0, hp[1 - b.by] - b.damage);
    b.hp = [hp[0], hp[1]];
    if (!b.text) {
      const options = FILLER_TEXT[b.outcome] || FILLER_TEXT.raak;
      b.text = options[crypto.randomInt(0, options.length)];
    }
  }
  return beats;
}

// =====================================================
// AFREKENEN
// =====================================================
function settle(d, verdict) {
  if (duel !== d || (d.phase !== 'judging' && d.phase !== 'drawing')) return;
  clearTimeout(d.timer);
  const db = getDatabase();
  const [a, b] = d.players;
  const pot = a.amount + b.amount;
  for (const p of d.players) {
    if (verdict.winner === -1) {
      p.result = 'draw';
      p.payout = p.amount;
    } else if (verdict.winner === p.slot) {
      p.result = 'win';
      p.payout = pot;
    } else {
      p.result = 'loss';
      p.payout = 0;
    }
  }
  const insertStats = db.prepare(`
    INSERT INTO wapen_stats (user_id, username, games_played, wins, losses, draws, total_bet, total_payout, biggest_win, last_played)
    VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(user_id) DO UPDATE SET
      username = excluded.username,
      games_played = games_played + 1,
      wins = wins + excluded.wins,
      losses = losses + excluded.losses,
      draws = draws + excluded.draws,
      total_bet = total_bet + excluded.total_bet,
      total_payout = total_payout + excluded.total_payout,
      biggest_win = MAX(biggest_win, excluded.biggest_win),
      last_played = excluded.last_played
  `);
  db.transaction(() => {
    for (const p of d.players) {
      const opponent = d.players[1 - p.slot];
      if (p.payout > 0) {
        const reason = p.result === 'win'
          ? `Wapentekenen: ${p.weaponName} versloeg ${opponent.weaponName || 'niets'}`
          : 'Wapentekenen: gelijkspel, inzet terug';
        casino.addBalance(p.userId, p.username, p.payout, reason);
      }
      casino.releaseStake(GAME, stakeRef(d, p.userId));
      insertStats.run(p.userId, p.username, p.result === 'win' ? 1 : 0, p.result === 'loss' ? 1 : 0, p.result === 'draw' ? 1 : 0,
        p.amount, p.payout, Math.max(0, p.payout - p.amount));
    }
  })();

  d.verdict = verdict;
  history.unshift({
    at: Date.now(),
    players: d.players.map(p => ({ username: p.username, weapon: p.weaponName, amount: p.amount })),
    winner: verdict.winner,
    forfeit: verdict.forfeit
  });
  if (history.length > HISTORY_SIZE) history.pop();

  if (verdict.forfeit || !verdict.beats.length) {
    d.phase = 'result';
    d.nextAt = Date.now() + RESULT_MS;
    emitUpdate();
    return;
  }
  d.phase = 'fight';
  d.fightStartAt = Date.now() + FIGHT_LEAD_MS;
  d.fightEndsAt = d.fightStartAt + INTRO_MS + verdict.beats.length * BEAT_MS + OUTRO_MS;
  emitUpdate();
  d.timer = setTimeout(() => {
    if (duel !== d || d.phase !== 'fight') return;
    d.phase = 'result';
    d.nextAt = Date.now() + RESULT_MS;
    emitUpdate();
  }, d.fightEndsAt - Date.now());
}

module.exports = {
  events,
  getConfig,
  getStats,
  getPublicState,
  getMyEntry,
  getImage,
  start,
  join,
  leave,
  submit,
  // voor tests
  _buildVerdict: buildVerdict,
  _processDrawing: processDrawing
};
