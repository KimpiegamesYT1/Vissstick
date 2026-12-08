/**
 * Wapentekenen: een duel tussen twee spelers op de website (live via api/casinoWeb.js).
 *
 * Verloop van een duel:
 *   1. waiting    - iemand opent een duel met een inzet (gaat meteen van je saldo af en staat in open_stakes,
 *                   zodat een herstart hem terugstort). WAIT_MS lang kan iemand anders de uitdaging aannemen.
 *   2. drawing    - beide spelers tekenen een wapen en geven het een naam (DRAW_MS). Wie niets inlevert, verliest.
 *   3. inspecting - een LLM met beeldherkenning bekijkt beide wapens (wat is het, hoe sterk, waar hou je het vast).
 *   4. battle     - rondes. Iedereen begint met START_HP. Elke ronde typen beide spelers een aanval; wie het eerst
 *                   indient, valt als eerste aan. De LLM bepaalt de schade (max MAX_HIT, dus nooit in één klap dood)
 *                   en animeert elke aanval helemaal zelf, frame voor frame (geen vaste acties; de server
 *                   controleert en begrenst alleen de animatiedata, zie wapentekenen/attacks.js).
 *                   Knock-out = gewonnen. Na MAX_ROUNDS wint wie de meeste HP over heeft.
 *   5. result     - uitslag. Na RESULT_MS kan het volgende duel.
 *
 * Uitbetaling: beide spelers zetten hetzelfde in (de inzet van de uitdager). De winnaar krijgt zijn eigen inzet terug plus die van de tegenstander.
 * Gelijkspel of een fout: iedereen krijgt zijn inzet terug. Geen huisvoordeel.
 */

'use strict';

const crypto = require('crypto');
const { EventEmitter } = require('events');
const sharp = require('sharp');
const { getDatabase } = require('../database');
const casino = require('./casino');
const skins = require('./skins');
const judge = require('./wapentekenen/judge');
const attacks = require('./wapentekenen/attacks');

const GAME = 'wapentekenen';
const MIN_BET = 1;
const MAX_BET = 500;
const CHIPS = [10, 25, 50, 100, 250, 500];
const WAIT_MS = 180000;          // zo lang wacht een duel op een tegenstander
const DRAW_MS = 100000;          // tekentijd
const INSPECT_MAX_MS = 45000;    // zo lang mag de LLM over de wapens doen
const ATTACK_JUDGE_MAX_MS = 50000;  // zo lang mag de LLM over het animeren van een aanval doen
const START_HP = 100;
const MAX_ROUNDS = 8;
const ROUND_INPUT_MS = 35000;    // zo lang heb je om een aanval te typen
const INTRO_MS = 3500;           // "VS" voor de eerste ronde
const ROUND_LEAD_MS = 500;       // even wachten zodat iedereen de ronde binnen heeft
const ATTACK_GAP_MS = 500;
const IDLE_ROUNDS_MAX = 2;       // zo veel rondes achter elkaar niemand aanvallen = einde
const OUTRO_MS = 5000;
const RESULT_MS = 15000;
const NAME_MAX = 40;
const MAX_IMAGE_BYTES = 300 * 1024;
const SPRITE_SIZE = 256;
const HISTORY_SIZE = 10;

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
const cleanText = attacks.cleanText;

function getConfig() {
  return {
    minBet: MIN_BET, maxBet: MAX_BET, chips: CHIPS, waitMs: WAIT_MS, drawMs: DRAW_MS,
    startHp: START_HP, maxRounds: MAX_ROUNDS, roundInputMs: ROUND_INPUT_MS, maxHit: attacks.MAX_HIT,
    introMs: INTRO_MS, outroMs: OUTRO_MS, resultMs: RESULT_MS,
    nameMax: NAME_MAX, attackMax: attacks.TEXT_MAX, maxImageBytes: MAX_IMAGE_BYTES, judgeReady: judge.isAvailable()
  };
}

function getStats(userId) {
  return getDatabase().prepare('SELECT games_played, wins, losses, draws, total_bet, total_payout, biggest_win FROM wapen_stats WHERE user_id = ?').get(userId) || null;
}

// =====================================================
// PUBLIEKE STATUS
// =====================================================
const SHOW_WEAPONS = new Set(['inspecting', 'battle', 'result']);

function publicPlayer(d, p) {
  const show = SHOW_WEAPONS.has(d.phase) && p.submitted;
  const settled = Boolean(d.verdict);
  return {
    userId: p.userId,
    username: p.username,
    avatar: p.avatar,
    skin: skins.skinOf(p.userId),
    amount: p.amount,
    slot: p.slot,
    submitted: p.submitted,
    weaponName: show ? p.weaponName : null,
    image: show ? { url: `/api/wapentekenen/img/${d.id}/${p.slot}/${d.token}.png`, w: p.size.w, h: p.size.h } : null,
    payout: settled ? p.payout : null,
    result: settled ? p.result : null
  };
}

function publicBattle(b) {
  if (!b) return null;
  return {
    stage: b.stage,
    round: b.round,
    hp: b.hp,
    introStartAt: b.introStartAt,
    inputEndsAt: b.stage === 'input' ? b.inputEndsAt : null,
    attacked: b.pending.map(Boolean),
    rounds: b.rounds.map((r, i) => (i === b.rounds.length - 1 ? r : { ...r, attacks: r.attacks.map(({ anim, ...rest }) => rest) })),
    outroStartAt: b.outroStartAt,
    outroEndsAt: b.outroEndsAt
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
      nextAt: d.nextAt,
      players: d.players.map(p => publicPlayer(d, p)),
      weapons: d.weapons,
      battle: publicBattle(d.battle),
      verdict: d.verdict
    }
  };
}

function getMyEntry(userId) {
  const d = duel;
  if (!d) return null;
  const p = d.players.find(q => q.userId === userId);
  if (!p) return null;
  const pending = d.battle && d.battle.stage === 'input' ? d.battle.pending[p.slot] : null;
  return { duelId: d.id, slot: p.slot, amount: p.amount, submitted: p.submitted, weaponName: p.weaponName, attack: pending ? pending.text : null, round: d.battle ? d.battle.round : null };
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
    drawEndsAt: null, nextAt: null,
    weapons: null, battle: null, verdict: null, message: null, timer: null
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

function join(user) {
  const d = duel;
  if (!d || d.phase !== 'waiting') return { ok: false, code: 'closed', message: 'Er staat geen duel open.' };
  if (d.players[0].userId === user.id) return { ok: false, message: 'Je kunt niet tegen jezelf vechten.' };
  // Wie de uitdaging aanneemt, zet precies hetzelfde in als de uitdager (anders win je met 1 punt inzet de hele 500)
  const amount = d.players[0].amount;
  const taken = takeStake(d, user, amount);
  if (!taken.ok) return taken;
  d.players.push(newPlayer(user, amount, 1));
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
    startInspecting(d);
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

/** Duel afbreken: iedereen krijgt zijn inzet terug (niet meer nadat er is afgerekend) */
function cancel(d, message) {
  if (d.phase === 'cancelled' || d.phase === 'result' || d.verdict) return;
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
    startInspecting(d);
    return;
  }
  if (!done.length) {
    cancel(d, 'Niemand leverde een wapen in. De inzetten zijn teruggestort.');
    return;
  }
  // Eén van de twee leverde niets in: die verliest walkover
  const winner = done[0];
  const loser = d.players.find(p => p !== winner);
  settle(d, { winner: winner.slot, forfeit: true, explanation: `${loser.username} kwam met lege handen. ${winner.username} wint walkover!` });
  d.phase = 'result';
  d.nextAt = Date.now() + RESULT_MS;
  emitUpdate();
}

// ---------- wapens bekijken ----------
function defaultWeapon(slot) {
  return { what: '', power: 5, grip: GRIPS.linksonder, color: DEFAULT_COLORS[slot] };
}

function cleanWeapon(raw, slot) {
  const w = defaultWeapon(slot);
  if (!raw || typeof raw !== 'object') return w;
  w.what = cleanText(raw.wat, 90);
  w.power = clamp(Math.round(Number(raw.kracht) || 5), 1, 10);
  const grip = String(raw.greep || '').toLowerCase().replace(/[^a-z]/g, '');
  if (GRIPS[grip]) w.grip = GRIPS[grip];
  if (/^#[0-9a-f]{6}$/i.test(String(raw.kleur || ''))) w.color = raw.kleur.toLowerCase();
  return w;
}

function withTimeout(promise, ms) {
  let timer;
  return Promise.race([
    promise.finally(() => clearTimeout(timer)),
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), ms); })
  ]);
}

function startInspecting(d) {
  if (duel !== d || d.phase !== 'drawing') return;
  d.phase = 'inspecting';
  emitUpdate();
  // Willekeurige volgorde, zodat de LLM geen voorkeur voor "speler 1" kan hebben
  const order = crypto.randomInt(0, 2) === 0 ? [0, 1] : [1, 0];
  const entries = order.map(slot => ({ name: d.players[slot].weaponName, png: d.players[slot].judgePng }));
  withTimeout(judge.inspect(entries), INSPECT_MAX_MS)
    .then(raw => {
      const weapons = [defaultWeapon(0), defaultWeapon(1)];
      const list = raw && Array.isArray(raw.wapens) ? raw.wapens : [];
      list.forEach((w, i) => {
        const n = Number(w && w.speler) - 1;
        const slot = n === 0 || n === 1 ? order[n] : (i < 2 ? order[i] : null);
        if (slot !== null) weapons[slot] = cleanWeapon(w, slot);
      });
      return weapons;
    })
    .catch(error => {
      // Zonder beschrijving kan het gevecht ook: de rondes worden dan op naam en getypte aanval beoordeeld
      console.error('[WAPENTEKENEN] Wapens bekijken mislukt:', error && error.message ? error.message : error);
      return [defaultWeapon(0), defaultWeapon(1)];
    })
    .then(weapons => {
      if (duel !== d || d.phase !== 'inspecting') return;
      safe(d, () => startBattle(d, weapons));
    });
}

// ---------- rondes ----------
function startBattle(d, weapons) {
  d.weapons = weapons;
  d.phase = 'battle';
  const now = Date.now();
  d.battle = {
    stage: 'input', round: 1, hp: [START_HP, START_HP],
    introStartAt: now, inputEndsAt: now + INTRO_MS + ROUND_INPUT_MS,
    pending: [null, null], rounds: [], idleRounds: 0,
    outroStartAt: null, outroEndsAt: null
  };
  d.timer = setTimeout(() => safe(d, () => resolveRound(d)), d.battle.inputEndsAt - now);
  emitUpdate();
}

function openInput(d) {
  const b = d.battle;
  b.round++;
  b.stage = 'input';
  b.pending = [null, null];
  b.inputEndsAt = Date.now() + ROUND_INPUT_MS;
  d.timer = setTimeout(() => safe(d, () => resolveRound(d)), ROUND_INPUT_MS);
  emitUpdate();
}

/** Een aanval typen voor de huidige ronde */
function attack(user, body = {}) {
  const d = duel;
  if (!d || d.phase !== 'battle' || d.battle.stage !== 'input') return { ok: false, code: 'closed', message: 'Je kunt nu niet aanvallen.' };
  const p = d.players.find(q => q.userId === user.id);
  if (!p) return { ok: false, code: 'spectator', message: 'Je doet niet mee met dit duel.' };
  const b = d.battle;
  if (b.pending[p.slot]) return { ok: false, message: 'Je hebt je aanval voor deze ronde al gekozen.' };
  const checked = attacks.checkAttackText(body.text);
  if (!checked.ok) return checked;
  b.pending[p.slot] = { text: checked.text, at: Date.now() };
  emitUpdate();
  if (b.pending.every(Boolean)) {
    clearTimeout(d.timer);
    safe(d, () => resolveRound(d));
  }
  return { ok: true, message: 'Aanval gekozen!' };
}

function resolveRound(d) {
  if (duel !== d || d.phase !== 'battle' || d.battle.stage !== 'input') return;
  clearTimeout(d.timer);
  const b = d.battle;
  // Wie het eerst indiende, valt als eerste aan
  const order = [0, 1].filter(slot => b.pending[slot]).sort((x, y) => b.pending[x].at - b.pending[y].at);
  if (!order.length) {
    b.idleRounds++;
    b.rounds.push({ n: b.round, idle: true, startAt: Date.now(), endsAt: Date.now(), hpBefore: [...b.hp], hpAfter: [...b.hp], attacks: [] });
    if (b.idleRounds >= IDLE_ROUNDS_MAX || b.round >= MAX_ROUNDS) finishBattle(d);
    else openInput(d);
    return;
  }
  b.idleRounds = 0;
  b.stage = 'resolving';
  emitUpdate();

  // Elke aanval krijgt zijn eigen verzoek (tegelijk): de LLM beoordeelt en animeert hem helemaal zelf
  const fighter = slot => ({
    naam: d.players[slot].username,
    wapen: d.players[slot].weaponName,
    wat_is_getekend: d.weapons[slot].what || 'onbekend',
    kracht: d.weapons[slot].power,
    kleur_van_het_wapen: d.weapons[slot].color,
    hp: b.hp[slot]
  });
  const jobs = order.map(slot => {
    const other = b.pending[1 - slot];
    const context = {
      ronde: b.round,
      max_rondes: MAX_ROUNDS,
      aanvaller: fighter(slot),
      verdediger: fighter(1 - slot),
      getypt: b.pending[slot].text,
      wat_de_verdediger_deze_ronde_doet: other ? other.text : 'niets',
      vorige_aanval_van_de_verdediger: lastAttackOf(b, 1 - slot)
    };
    return withTimeout(judge.judgeAttack(context), ATTACK_JUDGE_MAX_MS).catch(error => {
      console.error('[WAPENTEKENEN] Aanval beoordelen mislukt, eenvoudige scheidsrechter:', error && error.message ? error.message : error);
      return null;
    });
  });
  Promise.all(jobs).then(list => {
    if (duel !== d || d.phase !== 'battle' || b.stage !== 'resolving') return;
    safe(d, () => playRound(d, order, list));
  });
}

function lastAttackOf(b, slot) {
  for (let i = b.rounds.length - 1; i >= 0; i--) {
    const a = b.rounds[i].attacks.find(x => x.by === slot && !x.skipped);
    if (a) return a.text;
  }
  return null;
}

function playRound(d, order, list) {
  const b = d.battle;
  const hpBefore = [...b.hp];
  const now = Date.now();
  let offset = 0;
  const done = [];
  order.forEach((slot, i) => {
    const text = b.pending[slot].text;
    const target = 1 - slot;
    // Al knock-out door de eerste aanval? Dan komt de tweede er niet meer aan te pas
    if (b.hp[slot] <= 0) {
      done.push({ by: slot, text, skipped: true, damage: 0, story: `${d.players[slot].username} ligt al knock-out.`, offset, durMs: 0, hitAt: 0 });
      return;
    }
    const raw = list[i];
    const weapon = d.weapons[slot];
    let result = null;
    let built = null;
    let fallback = false;
    if (raw && typeof raw === 'object') {
      built = attacks.cleanAnimation(raw.animatie || raw.animation);
      if (built) {
        const tooStrong = raw.te_sterk === true;
        const damage = clamp(Math.round(Number(raw.schade) || 0), 0, tooStrong ? attacks.OP_MAX_HIT : attacks.MAX_HIT);
        result = { damage, tooStrong, story: cleanText(raw.verhaal, 120) };
      } else {
        console.error('[WAPENTEKENEN] Onbruikbare animatie van de LLM, eenvoudige scheidsrechter');
      }
    }
    if (!result) {
      const fb = attacks.fallbackAttack(text, weapon);
      result = fb;
      built = attacks.cleanAnimation(fb.anim);
      fallback = true;
    }
    result.damage = Math.min(result.damage, b.hp[target]);
    b.hp[target] -= result.damage;
    done.push({
      by: slot, text, damage: result.damage, tooStrong: result.tooStrong, story: result.story, fallback,
      offset, durMs: built.durMs, hitAt: built.hitAt, anim: built.anim, hpAfter: [...b.hp]
    });
    offset += built.durMs + ATTACK_GAP_MS;
  });
  const startAt = now + ROUND_LEAD_MS;
  const endsAt = startAt + Math.max(0, offset - ATTACK_GAP_MS) + 400;
  b.rounds.push({ n: b.round, startAt, endsAt, hpBefore, hpAfter: [...b.hp], attacks: done });
  b.stage = 'animating';
  emitUpdate();
  d.timer = setTimeout(() => safe(d, () => {
    if (duel !== d || d.phase !== 'battle' || b.stage !== 'animating') return;
    if (b.hp.some(hp => hp <= 0) || b.round >= MAX_ROUNDS) finishBattle(d);
    else openInput(d);
  }), endsAt - Date.now());
}

function finishBattle(d) {
  const b = d.battle;
  const names = d.players.map(p => p.username);
  let winner;
  let explanation;
  if (b.hp[0] <= 0 || b.hp[1] <= 0) {
    winner = b.hp[0] <= 0 ? 1 : 0;
    explanation = `${names[winner]} sloeg ${names[1 - winner]} knock-out in ronde ${b.round}, met nog ${b.hp[winner]} HP over.`;
  } else if (b.hp[0] === b.hp[1]) {
    winner = -1;
    explanation = b.idleRounds >= IDLE_ROUNDS_MAX ? 'Niemand viel nog aan. Gelijkspel!' : `Na ${b.round} rondes hebben ze allebei nog ${b.hp[0]} HP. Gelijkspel!`;
  } else {
    winner = b.hp[0] > b.hp[1] ? 0 : 1;
    const lead = b.idleRounds >= IDLE_ROUNDS_MAX ? `Niemand viel nog aan. ${names[winner]} heeft` : `Na ${b.round} rondes heeft ${names[winner]}`;
    explanation = `${lead} nog ${b.hp[winner]} HP, ${names[1 - winner]} maar ${b.hp[1 - winner]}.`;
  }
  settle(d, { winner, forfeit: false, ko: b.hp.some(hp => hp <= 0), explanation });
  b.stage = 'outro';
  b.outroStartAt = Date.now();
  b.outroEndsAt = b.outroStartAt + OUTRO_MS;
  emitUpdate();
  d.timer = setTimeout(() => {
    if (duel !== d || d.phase !== 'battle') return;
    d.phase = 'result';
    d.nextAt = Date.now() + RESULT_MS;
    emitUpdate();
  }, OUTRO_MS);
}

// =====================================================
// AFREKENEN
// =====================================================
function settle(d, verdict) {
  if (duel !== d || d.verdict) return;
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
    forfeit: verdict.forfeit,
    rounds: d.battle ? d.battle.round : 0
  });
  if (history.length > HISTORY_SIZE) history.pop();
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
  attack,
  // voor tests
  _processDrawing: processDrawing
};
