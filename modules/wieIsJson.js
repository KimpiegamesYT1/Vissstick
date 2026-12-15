/**
 * Wie is JSON: een multiplayer zoekplaat op de website (live via api/casinoWeb.js, net als Routegok).
 *
 * Verloop van een ronde:
 *   1. lobby     - iemand start een ronde. LOBBY_MS lang kan iedereen meedoen met een inzet (gaat meteen van
 *                  je saldo af en staat in open_stakes, zodat een herstart hem terugstort). Druk iedereen op
 *                  "Start nu", dan begint het eerder. Ondertussen bouwt en rendert de server het bord.
 *   2. countdown - de afbeelding wordt geladen, 3-2-1.
 *   3. search    - zoek JSON. Klikken worden op de server nagekeken. Mis = MISS_LOCK_MS niet klikken.
 *                  Hoe sneller je hem vindt, hoe hoger je vermenigvuldiger (zie multiplierAt).
 *                  Wie JSON gevonden heeft, ziet de cursors van de anderen over het bord bewegen.
 *                  De Appelman geeft bonuspunten en laat het 30 s appels regenen op de hele site.
 *   4. comet     - (alleen als iedereen JSON vond, met minstens 2 spelers) een komeet slaat in en strooit
 *                  TEMU-logo's rond.
 *   5. result    - uitslag. Na RESULT_MS kan de volgende ronde.
 *
 * Twee soorten rondes: een zoekplaat (iedereen staat stil) en een wandelronde (iedereen loopt rond).
 * Borden worden met een willekeurige seed uit vijftien thema's opgebouwd (zie wieisjson/scenes.js).
 */

'use strict';

const crypto = require('crypto');
const { EventEmitter } = require('events');
const { getDatabase } = require('../database');
const casino = require('./casino');
const boards = require('./wieisjson/board');
const art = require('./wieisjson/art');
const skins = require('./skins');

const MIN_BET = 1;
const MAX_BET = 500;
const CHIPS = [10, 25, 50, 100, 250, 500];
const MAX_PLAYERS = 30;
const LOBBY_MS = 12000;
const LOBBY_MIN_MS = 3000;       // zo lang staat de lobby minstens open, ook als iedereen al klaar is
const LOADING_MAX_MS = 20000;
const COUNTDOWN_MS = 3000;
const SEARCH_MS = { static: 120000, walk: 100000 };
const COMET_MS = 5000;
const RESULT_MS = 8000;
const WALK_CHANCE = 0.4;
const RECENT_THEMES = 3;
const HISTORY_SIZE = 12;

// Uitbetaling (inclusief inzet). Gevonden op tijd t (s): MIN + (MAX - MIN) * e^(-t / DECAY).
// 5 s ≈ 2,05x · 10 s ≈ 1,4x · 15 s ≈ 1,0x · 20 s ≈ 0,7x · 30 s ≈ 0,4x · daarna richting 0,2x. Niet gevonden = 0.
// Elke misser kost MISS_PENALTY van je inzet (tot MISS_PENALTY_MAX). Snel en precies zoeken wint,
// langzaam of klikken op goed geluk verliest. Geen vast huisvoordeel.
const MULT_MAX = 3.0;
const MULT_MIN = 0.2;
const MULT_DECAY_MS = 12000;
const MISS_PENALTY = 0.05;       // per misser: 5% van je inzet van de uitbetaling af
const MISS_PENALTY_MAX = 0.5;    // maximaal de helft van je inzet
const FIRST_BONUS = 0.1;         // eerste vinder (met minstens 2 spelers): +0,1x inzet
const APPLE_CHANCE = 0.25;       // kans dat de Appelman in een ronde meeloopt
const APPLE_BONUS = 0.25;        // Appelman gevonden: +0,25x inzet (minstens APPLE_MIN)
const APPLE_MIN = 10;
const APPLE_RAIN_MS = 3000;
const MISS_LOCK_MS = 2000;
const HIT_MARGIN = 6;            // klik mag zo veel pixels (bordmaat) naast het figuurtje vallen
const CLICK_LAG_MS = 1500;       // wandelronde: de klik telt op het moment dat je klikte (tot zo lang terug)
const CURSOR_FLUSH_MS = 120;
const MAX_CURSOR_POINTS = 8;

const events = new EventEmitter();
events.setMaxListeners(50);
const history = [];
const recentThemes = [];
let round = null;
let roundSeq = 0;
let appleRain = { until: 0, by: null };

const stakeRef = (r, userId) => `${r.id}:${userId}`;
const emitUpdate = () => events.emit('update');
const round2 = v => Math.round(v * 100) / 100;

function multiplierAt(ms) {
  return round2(MULT_MIN + (MULT_MAX - MULT_MIN) * Math.exp(-Math.max(0, ms) / MULT_DECAY_MS));
}

function getConfig() {
  const curve = [5, 10, 15, 20, 30, 45, 60, 90].map(s => ({ s, mult: multiplierAt(s * 1000) }));
  return {
    minBet: MIN_BET, maxBet: MAX_BET, chips: CHIPS, maxPlayers: MAX_PLAYERS,
    lobbyMs: LOBBY_MS, countdownMs: COUNTDOWN_MS, searchMs: SEARCH_MS, cometMs: COMET_MS, resultMs: RESULT_MS,
    mult: { max: MULT_MAX, min: MULT_MIN, decayMs: MULT_DECAY_MS }, curve,
    firstBonus: FIRST_BONUS, appleBonus: APPLE_BONUS, appleMin: APPLE_MIN, appleRainMs: APPLE_RAIN_MS,
    missLockMs: MISS_LOCK_MS, walkChance: WALK_CHANCE, missPenalty: MISS_PENALTY, missPenaltyMax: MISS_PENALTY_MAX, appleChance: APPLE_CHANCE,
    themes: boards.THEME_KEYS.length
  };
}

function getStats(userId) {
  return getDatabase().prepare('SELECT games_played, total_bet, total_payout, biggest_win, best_time_ms, finds, apples, misses, comets FROM json_stats WHERE user_id = ?').get(userId) || null;
}

function getAppleRain() {
  return appleRain.until > Date.now() ? { ...appleRain } : null;
}

// =====================================================
// PUBLIEKE STATUS
// =====================================================
const SHOW_BOARD = new Set(['countdown', 'search', 'comet', 'result']);

function revealOf(r) {
  const b = r.board;
  if (!b) return null;
  if (b.mode === 'static') return { json: b.json.box, apple: b.apple ? b.apple.box : null, lookalikes: b.lookalikes };
  return { jsonWalker: b.jsonWalker, appleWalker: b.appleWalker, lookalikeWalkers: b.lookalikeWalkers };
}

function publicPlayer(p) {
  return {
    userId: p.userId,
    username: p.username,
    avatar: p.avatar,
    skin: skins.skinOf(p.userId),
    amount: p.amount,
    ready: p.ready,
    found: p.foundAt !== null,
    timeMs: p.foundAt,
    mult: p.mult,
    payout: p.payout,
    misses: p.misses,
    penalty: p.penalty,
    apple: p.apple,
    appleBonus: p.appleBonus,
    first: p.first,
    rank: p.rank
  };
}

function getPublicState() {
  const r = round;
  const base = { serverNow: Date.now(), history, appleRain: getAppleRain() };
  if (!r) return { ...base, round: null };
  const showBoard = SHOW_BOARD.has(r.phase) && r.assets;
  const hasFiles = r.assets && r.phase !== 'cancelled';
  return {
    ...base,
    round: {
      id: r.id,
      phase: r.phase,
      mode: r.mode,
      message: r.message || null,
      startedBy: r.startedBy,
      theme: showBoard ? r.board.themeName : null,
      timeName: showBoard ? r.board.timeName : null,
      lobbyEndsAt: r.lobbyEndsAt,
      searchStartAt: r.searchStartAt,
      searchEndsAt: r.searchEndsAt,
      endedAt: r.endedAt,
      nextAt: r.nextAt,
      players: [...r.players.values()].map(publicPlayer),
      assets: hasFiles ? {
        base: `/api/wieisjson/board/${r.id}/${r.assets.token}`,
        width: r.assets.meta.width,
        height: r.assets.meta.height,
        fg: Boolean(r.assets.fg),
        walk: r.mode === 'walk',
        walkers: Boolean(r.assets.meta.walkers),
        anim: Boolean(r.assets.anim),
        hd: Boolean(r.assets.hd), // scherpere achtergrond (bg-hd.webp), komt een paar seconden later
        sizes: r.assets.sizes,
        // Pas vanaf het aftellen: de sleutel waarmee de al gedownloade bestanden open gaan
        key: showBoard ? r.assets.key.toString('base64') : null,
        apple: showBoard ? r.board.hasApple : null
      } : null,
      reveal: r.phase === 'comet' || r.phase === 'result' ? revealOf(r) : null,
      outcome: r.outcome || null
    }
  };
}

/** Je eigen deelname, zodat die na herladen terugkomt (inclusief waar JSON stond als je hem al vond) */
function getMyEntry(userId) {
  const r = round;
  if (!r) return null;
  const p = r.players.get(userId);
  if (!p) return null;
  const entry = { roundId: r.id, amount: p.amount, ready: p.ready, found: p.foundAt !== null, lockUntil: p.lockUntil, apple: p.apple };
  if (p.foundAt !== null) entry.target = foundTarget(r);
  return entry;
}

function foundTarget(r) {
  return r.board.mode === 'static' ? { box: r.board.json.box } : { walker: r.board.jsonWalker };
}

/**
 * Het bord wordt versleuteld (AES-256-GCM) al in de lobby aangeboden, zodat trage verbindingen tijd hebben om te
 * downloaden. De sleutel komt pas met de status vanaf het aftellen mee (zie getPublicState), dus niemand kan
 * vooraf zoeken. Formaat van een bestand: iv (12 bytes) + versleutelde bytes + tag (16 bytes).
 */
function sealAssets(assets) {
  const key = crypto.randomBytes(32);
  const files = { 'bg.webp': assets.bg, 'fg.webp': assets.fg, 'sprites.webp': assets.sprites, 'anim.webp': assets.anim };
  if (assets.meta.walkers) {
    const { sprite, perspective, walkers, anims, animScale } = assets.meta;
    assets.walkJson = Buffer.from(JSON.stringify({ sprite, perspective, walkers, anims: anims || [], animScale }));
    files['walk.json'] = assets.walkJson;
  }
  assets.key = key;
  assets.enc = {};
  assets.sizes = {};
  for (const [name, body] of Object.entries(files)) if (body) sealFile(assets, name, body);
}

function sealFile(assets, name, body) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', assets.key, iv);
  assets.enc[name] = Buffer.concat([iv, cipher.update(body), cipher.final(), cipher.getAuthTag()]);
  assets.sizes[name] = assets.enc[name].length;
}

/** Bestanden van het huidige bord. Platte bestanden pas vanaf het aftellen, versleutelde (.enc) al in de lobby. */
function getEncryptedAsset(roundId, token, name) {
  const r = round;
  if (!r || r.id !== roundId || !r.assets || r.assets.token !== token || r.phase === 'cancelled') return null;
  const body = r.assets.enc[name];
  return body ? { body, type: 'application/octet-stream' } : null;
}

/** Bestanden van het huidige bord (pas vanaf het aftellen beschikbaar) */
function getAsset(roundId, token, name) {
  const r = round;
  if (!r || r.id !== roundId || !r.assets || r.assets.token !== token || !SHOW_BOARD.has(r.phase)) return null;
  if (name === 'bg.webp') return { body: r.assets.bg, type: 'image/webp' };
  if (name === 'bg-hd.webp' && r.assets.hd) return { body: r.assets.hd, type: 'image/webp' };
  if (name === 'fg.webp' && r.assets.fg) return { body: r.assets.fg, type: 'image/webp' };
  if (name === 'sprites.webp' && r.assets.sprites) return { body: r.assets.sprites, type: 'image/webp' };
  if (name === 'anim.webp' && r.assets.anim) return { body: r.assets.anim, type: 'image/webp' };
  if (name === 'walk.json' && r.assets.meta.walkers) {
    return { body: r.assets.walkJson, type: 'application/json; charset=utf-8' };
  }
  return null;
}

/** De GEZOCHT-posters op de website */
const posters = {};
function getPoster(which) {
  if (!posters[which]) posters[which] = Buffer.from(art.posterSvg(which));
  return posters[which];
}

// =====================================================
// RONDE STARTEN EN MEEDOEN
// =====================================================
function isBusy() {
  if (!round) return false;
  if (round.phase === 'cancelled') return false;
  if (round.phase === 'result') return Date.now() < round.nextAt;
  return true;
}

function pickTheme() {
  const options = boards.THEME_KEYS.filter(k => !recentThemes.includes(k));
  const key = options[crypto.randomInt(0, options.length)];
  recentThemes.unshift(key);
  if (recentThemes.length > RECENT_THEMES) recentThemes.pop();
  return key;
}

function startRound(user, body = {}) {
  if (isBusy()) return { ok: false, code: 'busy', message: 'Er loopt al een ronde.' };
  const walking = Math.random() < WALK_CHANCE;
  const mode = walking ? 'walk' : 'static';
  const r = {
    id: `${Date.now().toString(36)}${(++roundSeq).toString(36)}`,
    phase: 'lobby',
    mode,
    startedBy: user.username,
    players: new Map(),
    cursors: new Map(),
    cursorDirty: new Set(),
    cursorTimer: null,
    board: null,
    assets: null,
    lobbyOpenedAt: Date.now(),
    lobbyEndsAt: Date.now() + LOBBY_MS,
    searchStartAt: null, searchEndsAt: null, endedAt: null, nextAt: null,
    outcome: null, message: null, firstFound: false
  };
  round = r;
  r.lobbyTimer = setTimeout(() => safe(r, () => closeLobby(r)), LOBBY_MS);

  // Bord bouwen en renderen terwijl iedereen inzet
  const seed = crypto.randomInt(1, 2 ** 31 - 1);
  const themeKey = pickTheme();
  r.renderJob = (async () => {
    const board = boards.generateBoard(seed, { walking, themeKey, apple: Math.random() < APPLE_CHANCE, durationMs: SEARCH_MS[mode] + COMET_MS + RESULT_MS + 10000 });
    const img = await boards.renderBoard(board);
    board.anims = null;
    r.board = board;
    r.assets = { token: crypto.randomBytes(9).toString('base64url'), ...img };
    sealAssets(r.assets);
    emitUpdate(); // clients kunnen het (versleutelde) bord nu alvast downloaden
    return board;
  })();
  r.renderJob.catch(error => console.error('[WIEISJSON] Bord renderen mislukt:', error));
  // Daarna (los, de ronde wacht er niet op) een scherpere achtergrond; wie die binnen heeft, wisselt hem stil om
  r.renderJob.then(async board => {
    try {
      const hd = await boards.renderHd(board);
      if (round === r && r.phase !== 'cancelled') {
        r.assets.hd = hd;
        sealFile(r.assets, 'bg-hd.webp', hd);
        emitUpdate();
      }
    } catch (error) {
      console.error('[WIEISJSON] HD-bord renderen mislukt:', error);
    }
    board.scene = null; // de SVG-onderdelen zijn niet meer nodig
  }, () => {});

  let joined = null;
  if (body && body.amount !== undefined) joined = join(user, body.amount);
  emitUpdate();
  if (joined && !joined.ok) return { ok: true, message: joined.message, joinError: true };
  return { ok: true, message: '', joined: Boolean(joined && joined.ok) };
}

/** Meedoen of je inzet aanpassen (alleen in de lobby) */
function join(user, amountInput) {
  const r = round;
  if (!r || r.phase !== 'lobby') return { ok: false, code: 'closed', message: 'Je kunt nu niet meedoen. Wacht op de volgende ronde.' };
  const amount = Number(amountInput);
  if (!Number.isInteger(amount) || amount < MIN_BET || amount > MAX_BET) return { ok: false, message: `Je inzet moet tussen ${MIN_BET} en ${MAX_BET} punten liggen.` };
  const existing = r.players.get(user.id);
  if (!existing && r.players.size >= MAX_PLAYERS) return { ok: false, message: `Vol: er doen al ${MAX_PLAYERS} spelers mee.` };

  casino.getOrCreateUser(user.id, user.username);
  const result = getDatabase().transaction(() => {
    const previous = existing ? existing.amount : 0;
    const available = casino.getUserBalance(user.id) + previous;
    if (available < amount) return { ok: false, message: `Niet genoeg punten: je wilt ${amount} inzetten, maar je hebt er maar ${available}.` };
    if (previous) casino.addBalance(user.id, user.username, previous, 'Wie is JSON: inzet aangepast');
    casino.subtractBalance(user.id, amount);
    casino.setStake('wieisjson', stakeRef(r, user.id), user.id, user.username, amount);
    return { ok: true };
  })();
  if (!result.ok) return result;

  if (existing) {
    existing.amount = amount;
  } else {
    r.players.set(user.id, {
      userId: user.id, username: user.username, avatar: user.avatar || null,
      amount, ready: false,
      foundAt: null, mult: null, payout: 0, penalty: 0, misses: 0, lockUntil: 0,
      apple: false, appleBonus: 0, first: false, rank: null
    });
  }
  emitUpdate();
  return { ok: true, message: '', roundId: r.id, amount };
}

function leave(user) {
  const r = round;
  if (!r || r.phase !== 'lobby') return { ok: false, message: 'Je kunt nu niet meer uitstappen.' };
  const p = r.players.get(user.id);
  if (!p) return { ok: false, message: 'Je doet niet mee.' };
  getDatabase().transaction(() => {
    casino.addBalance(user.id, user.username, p.amount, 'Wie is JSON: uitgestapt');
    casino.releaseStake('wieisjson', stakeRef(r, user.id));
  })();
  r.players.delete(user.id);
  maybeStartEarly(r);
  emitUpdate();
  return { ok: true, message: 'Je inzet is teruggestort.' };
}

/** "Start nu": als iedereen klaar is, begint het zoeken eerder */
function ready(user) {
  const r = round;
  if (!r || r.phase !== 'lobby') return { ok: false, message: 'Er is geen lobby.' };
  const p = r.players.get(user.id);
  if (!p) return { ok: false, message: 'Doe eerst mee met een inzet.' };
  p.ready = true;
  maybeStartEarly(r);
  emitUpdate();
  return { ok: true, message: '' };
}

function maybeStartEarly(r) {
  if (r.phase !== 'lobby' || !r.players.size) return;
  if (![...r.players.values()].every(p => p.ready)) return;
  clearTimeout(r.lobbyTimer);
  const wait = Math.max(0, r.lobbyOpenedAt + LOBBY_MIN_MS - Date.now());
  r.lobbyEndsAt = Date.now() + wait;
  r.lobbyTimer = setTimeout(() => safe(r, () => closeLobby(r)), wait);
}

// =====================================================
// VERLOOP
// =====================================================
function safe(r, fn) {
  try {
    fn();
  } catch (error) {
    console.error('[WIEISJSON] Fout in de ronde, open inzetten worden teruggestort:', error);
    refundRound(r);
  }
}

function refundRound(r, message = 'Er ging iets mis, alle inzetten zijn teruggestort.') {
  clearTimeout(r.lobbyTimer);
  clearTimeout(r.searchTimer);
  clearTimeout(r.cometTimer);
  for (const p of r.players.values()) {
    // Wie al uitbetaald is (JSON gevonden) houdt dat; de rest krijgt zijn inzet terug
    if (p.foundAt === null && p.amount > 0) casino.addBalance(p.userId, p.username, p.amount, 'Wie is JSON: terugbetaling na fout');
    casino.releaseStake('wieisjson', stakeRef(r, p.userId));
  }
  r.phase = 'cancelled';
  r.message = message;
  r.nextAt = Date.now();
  emitUpdate();
}

function closeLobby(r) {
  if (round !== r || r.phase !== 'lobby') return;
  clearTimeout(r.lobbyTimer);
  if (!r.players.size) {
    r.phase = 'cancelled';
    r.message = 'Niemand deed mee.';
    r.nextAt = Date.now();
    emitUpdate();
    return;
  }
  if (r.assets) {
    beginCountdown(r);
    return;
  }
  // Bord is nog niet klaar: even wachten
  r.phase = 'loading';
  emitUpdate();
  const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), LOADING_MAX_MS));
  Promise.race([r.renderJob, timeout])
    .then(() => { if (round === r && r.phase === 'loading') safe(r, () => beginCountdown(r)); })
    .catch(() => { if (round === r && r.phase === 'loading') refundRound(r, 'Het bord kon niet geladen worden. Alle inzetten zijn teruggestort.'); });
}

function beginCountdown(r) {
  r.phase = 'countdown';
  r.searchStartAt = Date.now() + COUNTDOWN_MS;
  r.searchEndsAt = r.searchStartAt + SEARCH_MS[r.mode];
  emitUpdate();
  r.searchTimer = setTimeout(() => safe(r, () => {
    if (round !== r || r.phase !== 'countdown') return;
    r.phase = 'search';
    emitUpdate();
    r.searchTimer = setTimeout(() => safe(r, () => endSearch(r, false)), r.searchEndsAt - Date.now());
  }), COUNTDOWN_MS);
}

function endSearch(r, allFound) {
  if (round !== r || r.phase !== 'search') return;
  clearTimeout(r.searchTimer);
  r.endedAt = Date.now();
  if (allFound && r.players.size >= 2) {
    r.phase = 'comet';
    r.outcome = { comet: true };
    emitUpdate();
    r.cometTimer = setTimeout(() => safe(r, () => settle(r)), COMET_MS);
    return;
  }
  settle(r);
}

function settle(r) {
  if (round !== r || (r.phase !== 'search' && r.phase !== 'comet')) return;
  const db = getDatabase();
  const comet = r.phase === 'comet';
  const insertStats = db.prepare(`
    INSERT INTO json_stats (user_id, username, games_played, total_bet, total_payout, biggest_win, best_time_ms, finds, apples, misses, comets, last_played)
    VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(user_id) DO UPDATE SET
      username = excluded.username,
      games_played = games_played + 1,
      total_bet = total_bet + excluded.total_bet,
      total_payout = total_payout + excluded.total_payout,
      biggest_win = MAX(biggest_win, excluded.biggest_win),
      best_time_ms = CASE WHEN excluded.best_time_ms IS NULL THEN best_time_ms WHEN best_time_ms IS NULL THEN excluded.best_time_ms ELSE MIN(best_time_ms, excluded.best_time_ms) END,
      finds = finds + excluded.finds,
      apples = apples + excluded.apples,
      misses = misses + excluded.misses,
      comets = comets + excluded.comets,
      last_played = excluded.last_played
  `);
  const players = [...r.players.values()];
  db.transaction(() => {
    for (const p of players) {
      casino.releaseStake('wieisjson', stakeRef(r, p.userId));
      const total = p.payout + p.appleBonus;
      insertStats.run(p.userId, p.username, p.amount, total, Math.max(0, total - p.amount), p.foundAt,
        p.foundAt !== null ? 1 : 0, p.apple ? 1 : 0, p.misses, comet ? 1 : 0);
    }
  })();

  players.sort((a, b) => (a.foundAt === null) - (b.foundAt === null) || (a.foundAt || 0) - (b.foundAt || 0) || b.payout - a.payout);
  players.forEach((p, i) => { p.rank = p.foundAt !== null ? i + 1 : null; });
  const finders = players.filter(p => p.foundAt !== null);
  r.outcome = {
    comet,
    finders: finders.length,
    players: players.length,
    winnerId: finders.length ? finders[0].userId : null,
    apples: players.filter(p => p.apple).map(p => p.userId)
  };
  history.unshift({
    mode: r.mode,
    theme: r.board ? r.board.themeName : '?',
    timeMs: finders.length ? finders[0].foundAt : null,
    finders: finders.length,
    players: players.length,
    comet,
    apple: r.outcome.apples.length > 0
  });
  if (history.length > HISTORY_SIZE) history.pop();
  r.phase = 'result';
  r.nextAt = Date.now() + RESULT_MS;
  clearTimeout(r.cursorTimer);
  r.cursors.clear();
  emitUpdate();
}

// =====================================================
// KLIKKEN
// =====================================================
function hitBox(box, x, y) {
  return x >= box[0] - HIT_MARGIN && x <= box[2] + HIT_MARGIN && y >= box[1] - HIT_MARGIN && y <= box[3] + HIT_MARGIN;
}

function targetsAt(r, elapsed) {
  const b = r.board;
  if (b.mode === 'static') return { json: b.json.box, apple: b.apple ? b.apple.box : null, lookalikes: b.lookalikes };
  return {
    json: boards.walkerBox(b, b.jsonWalker, elapsed),
    apple: b.appleWalker >= 0 ? boards.walkerBox(b, b.appleWalker, elapsed) : null,
    lookalikes: b.lookalikeWalkers.map(i => boards.walkerBox(b, i, elapsed))
  };
}

/**
 * Klik op het bord.
 * @param {{x: number, y: number, at?: number}} body  x/y in bordcoördinaten, at = servertijd van de klik (schatting van de browser)
 */
function click(user, body = {}) {
  const r = round;
  if (!r || r.phase !== 'search') return { ok: false, code: 'closed', message: 'Er wordt nu niet gezocht.' };
  const p = r.players.get(user.id);
  if (!p) return { ok: false, code: 'spectator', message: 'Je doet niet mee met deze ronde. Wacht op de volgende!' };
  const now = Date.now();
  if (now < p.lockUntil) return { ok: false, code: 'locked', lockUntil: p.lockUntil, message: 'Even wachten na een misser…' };
  const x = Number(body.x), y = Number(body.y);
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > boards.W || y > boards.H) return { ok: false, message: 'Verkeerde klik.' };
  const at = Number.isFinite(Number(body.at)) ? Math.min(now, Math.max(now - CLICK_LAG_MS, Number(body.at))) : now;
  const elapsed = Math.max(0, at - r.searchStartAt);
  const targets = targetsAt(r, elapsed);

  const result = { ok: true, message: '', hit: 'miss' };
  const hitJson = p.foundAt === null && hitBox(targets.json, x, y);
  const hitApple = !p.apple && targets.apple && hitBox(targets.apple, x, y);

  if (hitJson) {
    const first = !r.firstFound && r.players.size >= 2;
    r.firstFound = true;
    p.foundAt = elapsed;
    p.mult = multiplierAt(elapsed);
    p.first = first;
    p.penalty = Math.floor(p.amount * Math.min(MISS_PENALTY_MAX, p.misses * MISS_PENALTY));
    p.payout = Math.max(0, Math.floor(p.amount * p.mult + (first ? p.amount * FIRST_BONUS : 0)) - p.penalty);
    getDatabase().transaction(() => {
      if (p.payout > 0) casino.addBalance(p.userId, p.username, p.payout, `Wie is JSON: gevonden in ${(elapsed / 1000).toFixed(1)} s (${p.mult}x${p.penalty ? `, −${p.penalty} voor ${p.misses}× mis` : ''})`);
      casino.releaseStake('wieisjson', stakeRef(r, p.userId));
    })();
    Object.assign(result, { hit: 'json', timeMs: elapsed, mult: p.mult, payout: p.payout, penalty: p.penalty, first, target: foundTarget(r) });
  }
  if (hitApple) {
    p.apple = true;
    p.appleBonus = Math.max(APPLE_MIN, Math.floor(p.amount * APPLE_BONUS));
    casino.addBalance(p.userId, p.username, p.appleBonus, 'Wie is JSON: de Appelman gevonden');
    appleRain = { until: now + APPLE_RAIN_MS, by: p.username };
    events.emit('apples', { until: appleRain.until, by: p.username, serverNow: now });
    result.apple = { bonus: p.appleBonus };
    if (!hitJson) result.hit = 'apple';
  }
  if (!hitJson && !hitApple) {
    p.misses++;
    p.lockUntil = now + MISS_LOCK_MS;
    result.lockUntil = p.lockUntil;
    if (targets.lookalikes.some(box => hitBox(box, x, y))) result.lookalike = true;
  }
  emitUpdate();
  if (hitJson && [...r.players.values()].every(q => q.foundAt !== null)) endSearch(r, true);
  return result;
}

// =====================================================
// CURSORS (alleen zichtbaar voor wie JSON al vond)
// =====================================================
function cursor(user, body = {}) {
  const r = round;
  if (!r || (r.phase !== 'search' && r.phase !== 'comet')) return { ok: false, code: 'closed', message: '' };
  if (!r.players.has(user.id)) return { ok: false, code: 'spectator', message: '' };
  const raw = Array.isArray(body.pts) ? body.pts.slice(-MAX_CURSOR_POINTS) : [];
  const pts = [];
  for (const pt of raw) {
    if (!Array.isArray(pt)) continue;
    const x = Number(pt[0]), y = Number(pt[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    pts.push([Math.round(Math.min(boards.W, Math.max(0, x))), Math.round(Math.min(boards.H, Math.max(0, y)))]);
  }
  if (!pts.length) return { ok: true, message: '' };
  r.cursors.set(user.id, pts);
  r.cursorDirty.add(user.id);
  if (!r.cursorTimer) {
    r.cursorTimer = setTimeout(() => {
      r.cursorTimer = null;
      if (round !== r || !r.cursorDirty.size) return;
      const list = [...r.cursorDirty].map(id => ({ u: id, pts: r.cursors.get(id) }));
      r.cursorDirty.clear();
      events.emit('cursors', { roundId: r.id, list });
    }, CURSOR_FLUSH_MS);
  }
  return { ok: true, message: '' };
}

/** Mag deze speler de cursors van anderen zien? (pas nadat je JSON zelf gevonden hebt) */
function canSeeCursors(userId) {
  const r = round;
  if (!r || !userId) return false;
  const p = r.players.get(userId);
  return Boolean(p && p.foundAt !== null);
}

module.exports = {
  events,
  getConfig,
  getStats,
  getPublicState,
  getMyEntry,
  getAsset,
  getEncryptedAsset,
  getPoster,
  getAppleRain,
  startRound,
  join,
  leave,
  ready,
  click,
  cursor,
  canSeeCursors,
  multiplierAt
};
