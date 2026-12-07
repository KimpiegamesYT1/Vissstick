/**
 * Vissstick Sports: Bowlen. Multiplayer op één gedeelde baan op de website (live via api/casinoWeb.js, net als Wie is JSON).
 *
 * Verloop van een potje:
 *   1. lobby   - iemand start een potje en kiest de inzet (0 = voor de lol) en het aantal frames. LOBBY_MS lang kan
 *                iedereen meedoen; de inzet gaat meteen van je saldo af en staat in open_stakes, zodat een herstart
 *                hem terugstort. Druk iedereen op "Klaar", dan begint het eerder. Alleen? Dan speel je zonder inzet.
 *   2. playing - om de beurt gooien. Elke worp rekent de server door (zie bowlingPhysics.js) en stuurt het hele
 *                verloop naar iedereen, zodat iedereen dezelfde worp ziet. Gooi je niet binnen TURN_MS, dan gooit
 *                de server een zachte bal voor je. Uitstappen mag (je inzet blijft in de pot).
 *   3. result  - de hoogste score wint de pot (gelijkspel = delen). Na RESULT_MS kan het volgende potje.
 *
 * Scores volgen de echte regels: strike = 10 + de volgende twee ballen, spare = 10 + de volgende bal,
 * in het laatste frame krijg je na een strike of spare extra ballen.
 */

'use strict';

const { EventEmitter } = require('events');
const { getDatabase } = require('../../database');
const casino = require('../casino');
const skins = require('../skins');
const physics = require('./bowlingPhysics');

const STAKE_GAME = 'bowling';
const MAX_BET = 500;
const CHIPS = [0, 10, 25, 50, 100, 250, 500];
const FRAME_OPTIONS = [3, 5, 10];
const DEFAULT_FRAMES = 5;
const MAX_PLAYERS = 6;
// BOWLING_FAST=1 (alleen om te testen): korte timers, zodat een testrun niet minuten op de lobby wacht
const FAST = process.env.BOWLING_FAST === '1';
const LOBBY_MS = FAST ? 4000 : 30000;
const LOBBY_MIN_MS = FAST ? 500 : 3000;
const TURN_MS = FAST ? 5000 : 25000;
const TURN_AFK_MS = FAST ? 1500 : 6000;   // na twee gemiste beurten op rij wordt er sneller voor je gegooid
// Na de simulatie: zo lang blijft de uitslag van een worp in beeld voor de volgende beurt begint.
// Sluit aan op het afspelen in de browser: aanloop (APPROACH_MS in sport.html) + simulatie + uitslag in beeld.
const AFTER_THROW_MS = 2800;   // = APPROACH_MS 1000 + ~1,8 s uitslag; sport.html houdt de uitslag 1,2-2,6 s (POST_MIN/MAX) vast tot de volgende beurt
const RESULT_MS = FAST ? 15000 : 20000;
const AIM_MS = 70;              // live mikken/zwaaien gaat zo vaak (gebundeld) naar de rest
const HISTORY_SIZE = 10;
const COLORS = ['#2f7bf5', '#e8413c', '#2bb24c', '#f5a623', '#9b51e0', '#16b3c2'];

const events = new EventEmitter();
events.setMaxListeners(50);
const history = [];
let game = null;
let gameSeq = 0;

const emitUpdate = () => events.emit('update');
const stakeRef = (g, userId) => `${g.id}:${userId}`;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const maxAngle = () => (Number.isFinite(physics.MAX_ANGLE) ? physics.MAX_ANGLE : 8);
const maxX = () => physics.LANE.halfWidth - physics.BALL_R;

function getConfig() {
  return {
    maxBet: MAX_BET, chips: CHIPS, frameOptions: FRAME_OPTIONS, defaultFrames: DEFAULT_FRAMES, maxPlayers: MAX_PLAYERS,
    lobbyMs: LOBBY_MS, turnMs: TURN_MS, afterThrowMs: AFTER_THROW_MS, resultMs: RESULT_MS,
    lane: physics.LANE, ballR: physics.BALL_R, pinR: physics.PIN_R, spots: physics.PIN_SPOTS, sample: physics.SAMPLE,
    aim: { maxX: maxX(), maxAngle: maxAngle() }
  };
}

function getStats(userId) {
  return getDatabase().prepare('SELECT games_played, total_bet, total_payout, biggest_win, wins, best_score, strikes, spares, gutters FROM bowling_stats WHERE user_id = ?').get(userId) || null;
}

// =====================================================
// SCORE
// =====================================================
/**
 * Score per frame (cumulatief). null = nog niet bekend (wacht op bonusballen).
 * @param {number[][]} frames  de ballen per frame
 * @param {number} total       aantal frames in het potje
 */
function scoreFrames(frames, total) {
  const rolls = frames.flat();
  const cum = [];
  let idx = 0;
  let sum = 0;
  for (let f = 0; f < total; f++) {
    const fr = frames[f] || [];
    if (f === total - 1) {
      const done = fr.length === 3 || (fr.length === 2 && fr[0] + fr[1] < 10);
      if (!done) { cum.push(null); continue; }
      sum += fr.reduce((a, b) => a + b, 0);
      cum.push(sum);
      continue;
    }
    if (!fr.length) { cum.push(null); continue; }
    if (fr[0] === 10) {
      const next = rolls.slice(idx + 1, idx + 3);
      if (next.length < 2) { cum.push(null); idx += 1; continue; }
      sum += 10 + next[0] + next[1];
      idx += 1;
    } else {
      if (fr.length < 2) { cum.push(null); idx += fr.length; continue; }
      if (fr[0] + fr[1] === 10) {
        const next = rolls[idx + 2];
        if (next === undefined) { cum.push(null); idx += 2; continue; }
        sum += 10 + next;
      } else {
        sum += fr[0] + fr[1];
      }
      idx += 2;
    }
    cum.push(sum);
  }
  // Lopende stand: alles wat al vaststaat plus wat er al in nog-open frames ligt
  let running = 0;
  let last = 0;
  for (let f = 0; f < total; f++) {
    if (cum[f] !== null) { last = cum[f]; running = last; } else {
      running = last + frames.slice(f).flat().reduce((a, b) => a + b, 0);
      break;
    }
  }
  return { cum, total: running };
}

// =====================================================
// PUBLIEKE STATUS
// =====================================================
function publicPlayer(p) {
  const score = scoreFrames(p.frames, game ? game.frameCount : DEFAULT_FRAMES);
  return {
    userId: p.userId,
    username: p.username,
    avatar: p.avatar,
    skin: skins.skinOf(p.userId),
    color: p.color,
    ready: p.ready,
    quit: p.quit,
    frames: p.frames,
    cum: score.cum,
    total: score.total,
    strikes: p.strikes,
    spares: p.spares,
    payout: p.payout,
    rank: p.rank
  };
}

function getPublicState() {
  const g = game;
  const base = { serverNow: Date.now(), history };
  if (!g) return { ...base, game: null };
  return {
    ...base,
    game: {
      id: g.id,
      phase: g.phase,
      amount: g.amount,
      frameCount: g.frameCount,
      startedBy: g.startedBy,
      message: g.message || null,
      lobbyEndsAt: g.lobbyEndsAt,
      nextAt: g.nextAt,
      pot: g.amount * g.players.size,
      players: [...g.players.values()].map(publicPlayer),
      turn: g.turn ? {
        userId: g.turn.userId,
        frame: g.turn.frame,
        ball: g.turn.ball,
        deadline: g.turn.deadline,
        limit: g.turn.limit,
        rack: g.turn.rack,
        seq: g.turn.seq,
        busy: g.turn.busy
      } : null,
      throw: g.lastThrow,
      outcome: g.outcome || null
    }
  };
}

function getMyEntry(userId) {
  const g = game;
  if (!g) return null;
  const p = g.players.get(userId);
  if (!p) return null;
  return { gameId: g.id, ready: p.ready, quit: p.quit };
}

// =====================================================
// POTJE STARTEN EN MEEDOEN
// =====================================================
function isBusy() {
  if (!game) return false;
  if (game.phase === 'cancelled') return false;
  if (game.phase === 'result') return Date.now() < game.nextAt;
  return true;
}

function startGame(user, body = {}) {
  if (isBusy()) return { ok: false, code: 'busy', message: 'Er loopt al een potje.' };
  const amount = Number(body.amount ?? 0);
  if (!Number.isInteger(amount) || amount < 0 || amount > MAX_BET) return { ok: false, message: `Je inzet moet tussen 0 en ${MAX_BET} punten liggen.` };
  const frameCount = FRAME_OPTIONS.includes(Number(body.frames)) ? Number(body.frames) : DEFAULT_FRAMES;
  if (amount > 0 && casino.getUserBalance(user.id) < amount) return { ok: false, message: `Niet genoeg punten: je wilt ${amount} inzetten, maar je hebt er maar ${casino.getUserBalance(user.id)}.` };

  const g = {
    id: `${Date.now().toString(36)}${(++gameSeq).toString(36)}`,
    phase: 'lobby',
    amount,
    frameCount,
    startedBy: user.username,
    players: new Map(),
    order: [],
    lobbyOpenedAt: Date.now(),
    lobbyEndsAt: Date.now() + LOBBY_MS,
    turn: null,
    lastThrow: null,
    throwSeq: 0,
    nextAt: null,
    outcome: null,
    message: null
  };
  game = g;
  g.lobbyTimer = setTimeout(() => safe(g, () => closeLobby(g)), LOBBY_MS);
  const joined = join(user);
  if (!joined.ok) {
    clearTimeout(g.lobbyTimer);
    game = null;
    return joined;
  }
  emitUpdate();
  return { ok: true, message: '' };
}

function join(user) {
  const g = game;
  if (!g || g.phase !== 'lobby') return { ok: false, code: 'closed', message: 'Je kunt nu niet meedoen. Wacht op het volgende potje.' };
  if (g.players.has(user.id)) return { ok: false, message: 'Je doet al mee.' };
  if (g.players.size >= MAX_PLAYERS) return { ok: false, message: `Vol: er doen al ${MAX_PLAYERS} spelers mee.` };

  casino.getOrCreateUser(user.id, user.username);
  if (g.amount > 0) {
    const result = getDatabase().transaction(() => {
      const balance = casino.getUserBalance(user.id);
      if (balance < g.amount) return { ok: false, message: `Niet genoeg punten: de inzet is ${g.amount}, je hebt er ${balance}.` };
      casino.subtractBalance(user.id, g.amount);
      casino.setStake(STAKE_GAME, stakeRef(g, user.id), user.id, user.username, g.amount);
      return { ok: true };
    })();
    if (!result.ok) return result;
  }
  const used = new Set([...g.players.values()].map(p => p.color));
  g.players.set(user.id, {
    userId: user.id, username: user.username, avatar: user.avatar || null,
    color: COLORS.find(c => !used.has(c)) || COLORS[0],
    paid: g.amount,
    ready: false, quit: false, missed: 0,
    frames: [], strikes: 0, spares: 0, gutters: 0,
    payout: 0, rank: null
  });
  g.order.push(user.id);
  // Stond de start al vervroegd (iedereen klaar)? Een nieuwe speler krijgt weer de gewone lobbytijd
  if (g.early) {
    g.early = false;
    clearTimeout(g.lobbyTimer);
    g.lobbyEndsAt = Math.max(Date.now() + LOBBY_MIN_MS * 2, g.lobbyOpenedAt + LOBBY_MS);
    g.lobbyTimer = setTimeout(() => safe(g, () => closeLobby(g)), g.lobbyEndsAt - Date.now());
  }
  emitUpdate();
  return { ok: true, message: '' };
}

/** Uitstappen: in de lobby krijg je je inzet terug, tijdens het spel geef je op (inzet blijft in de pot) */
function leave(user) {
  const g = game;
  if (!g) return { ok: false, message: 'Er is geen potje.' };
  const p = g.players.get(user.id);
  if (!p) return { ok: false, message: 'Je doet niet mee.' };
  if (g.phase === 'lobby') {
    getDatabase().transaction(() => {
      if (p.paid > 0) casino.addBalance(user.id, user.username, p.paid, 'Bowlen: uitgestapt');
      casino.releaseStake(STAKE_GAME, stakeRef(g, user.id));
    })();
    const message = p.paid > 0 ? 'Je inzet is teruggestort.' : '';
    p.paid = 0;
    g.players.delete(user.id);
    g.order = g.order.filter(id => id !== user.id);
    // Lobby leeg? Dan meteen dicht, zodat iemand anders een nieuw potje kan starten
    if (!g.players.size) { closeLobby(g); return { ok: true, message }; }
    maybeStartEarly(g);
    emitUpdate();
    return { ok: true, message };
  }
  if (g.phase !== 'playing') return { ok: false, message: 'Het potje is al afgelopen.' };
  if (p.quit) return { ok: false, message: 'Je hebt al opgegeven.' };
  p.quit = true;
  if ([...g.players.values()].every(q => q.quit)) {
    safe(g, () => finish(g));
    return { ok: true, message: 'Je hebt opgegeven.' };
  }
  // Was je aan de beurt? Dan meteen door (rolt je bal nog, dan gaat het na die worp door, zie doThrow)
  if (g.turn && g.turn.userId === user.id && !g.turn.busy) { safe(g, () => nextPlayer(g)); return { ok: true, message: 'Je hebt opgegeven.' }; }
  emitUpdate();
  return { ok: true, message: 'Je hebt opgegeven.' };
}

function ready(user) {
  const g = game;
  if (!g || g.phase !== 'lobby') return { ok: false, message: 'Er is geen lobby.' };
  const p = g.players.get(user.id);
  if (!p) return { ok: false, message: 'Doe eerst mee.' };
  p.ready = true;
  maybeStartEarly(g);
  emitUpdate();
  return { ok: true, message: '' };
}

function maybeStartEarly(g) {
  if (g.phase !== 'lobby' || !g.players.size) return;
  if (![...g.players.values()].every(p => p.ready)) return;
  clearTimeout(g.lobbyTimer);
  g.early = true;
  const wait = Math.max(0, g.lobbyOpenedAt + LOBBY_MIN_MS - Date.now());
  g.lobbyEndsAt = Date.now() + wait;
  g.lobbyTimer = setTimeout(() => safe(g, () => closeLobby(g)), wait);
}

// =====================================================
// VERLOOP
// =====================================================
function safe(g, fn) {
  try {
    fn();
  } catch (error) {
    console.error('[BOWLEN] Fout in het potje, inzetten worden teruggestort:', error);
    refundGame(g);
  }
}

function clearTimers(g) {
  clearTimeout(g.lobbyTimer);
  clearTimeout(g.turnTimer);
  clearTimeout(g.afterTimer);
}

function refundGame(g, message = 'Er ging iets mis, alle inzetten zijn teruggestort.') {
  clearTimers(g);
  // Al afgerekend (uitbetaald of teruggestort)? Dan niet nog eens: de pot is al verdeeld
  if (!g.settled && (g.phase === 'lobby' || g.phase === 'playing')) {
    g.settled = true;
    try {
      getDatabase().transaction(() => {
        for (const p of g.players.values()) {
          if (p.paid > 0) casino.addBalance(p.userId, p.username, p.paid, 'Bowlen: terugbetaling');
          casino.releaseStake(STAKE_GAME, stakeRef(g, p.userId));
        }
      })();
    } catch (error) {
      // Lukt terugstorten nu niet, dan blijven de inzetten in open_stakes staan en komen ze terug na een herstart
      console.error('[BOWLEN] Terugstorten mislukt:', error);
    }
  }
  if (g.phase === 'result') { g.turn = null; emitUpdate(); return; }
  g.phase = 'cancelled';
  g.message = message;
  g.turn = null;
  g.nextAt = Date.now();
  emitUpdate();
}

function closeLobby(g) {
  if (game !== g || g.phase !== 'lobby') return;
  clearTimeout(g.lobbyTimer);
  if (!g.players.size) {
    g.phase = 'cancelled';
    g.message = 'Niemand deed mee.';
    g.nextAt = Date.now();
    emitUpdate();
    return;
  }
  // Alleen? Dan om de lol: inzet terug
  if (g.players.size === 1 && g.amount > 0) {
    const [p] = g.players.values();
    getDatabase().transaction(() => {
      casino.addBalance(p.userId, p.username, p.paid, 'Bowlen: alleen gespeeld, inzet terug');
      casino.releaseStake(STAKE_GAME, stakeRef(g, p.userId));
    })();
    p.paid = 0;
    g.amount = 0;
    g.message = 'Niemand anders deed mee: je speelt zonder inzet.';
  }
  g.phase = 'playing';
  startTurn(g, g.order[0], 0);
}

function startTurn(g, userId, frame) {
  const p = g.players.get(userId);
  p.frames[frame] = p.frames[frame] || [];
  g.turn = {
    userId, frame, ball: 0,
    rack: physics.fullRack(),
    seq: (g.turn ? g.turn.seq : 0) + 1,
    deadline: 0,
    busy: false
  };
  armTurn(g);
}

function armTurn(g) {
  const p = g.players.get(g.turn.userId);
  const wait = p.missed >= 2 ? TURN_AFK_MS : TURN_MS;
  g.turn.deadline = Date.now() + wait;
  g.turn.limit = wait;            // zo lang heb je voor deze bal (korter na twee gemiste beurten)
  g.turn.busy = false;
  clearTimeout(g.turnTimer);
  const seq = g.turn.seq;
  g.turnTimer = setTimeout(() => safe(g, () => {
    if (game !== g || !g.turn || g.turn.seq !== seq || g.turn.busy) return;
    p.missed++;
    doThrow(g, p, { x: (Math.random() - 0.5) * 0.2, angle: (Math.random() - 0.5) * 2, power: 0.35, spin: (Math.random() - 0.5) * 0.4 }, true);
  }), wait);
  emitUpdate();
}

/** Een worp van de speler die aan de beurt is */
function throwBall(user, body = {}) {
  const g = game;
  if (!g || g.phase !== 'playing' || !g.turn) return { ok: false, code: 'closed', message: 'Er wordt nu niet gebowld.' };
  if (g.turn.userId !== user.id) return { ok: false, code: 'turn', message: 'Je bent niet aan de beurt.' };
  if (g.turn.busy) return { ok: false, code: 'busy', message: 'De bal rolt al.' };
  const raw = { x: body.x, angle: body.angle, power: body.power, spin: body.spin };
  // Alleen gewone getallen (geen strings, NaN, Infinity) en binnen de grenzen van de baan
  if (!Object.values(raw).every(v => typeof v === 'number' && Number.isFinite(v))) return { ok: false, message: 'Verkeerde worp.' };
  const input = {
    x: clamp(raw.x, -maxX(), maxX()),
    angle: clamp(raw.angle, -maxAngle(), maxAngle()),
    power: clamp(raw.power, 0, 1),
    spin: clamp(raw.spin, -1, 1)
  };
  const p = g.players.get(user.id);
  if (!p || p.quit) return { ok: false, code: 'turn', message: 'Je hebt opgegeven.' };
  p.missed = 0;
  let thrown = false;
  safe(g, () => { doThrow(g, p, input, false); thrown = true; });
  return thrown ? { ok: true, message: '' } : { ok: false, message: 'Er ging iets mis met die worp.' };
}

function doThrow(g, p, input, auto) {
  const t = g.turn;
  t.busy = true;
  clearTimeout(g.turnTimer);
  const sim = physics.simulate(input, t.rack, Math.random);
  const knocked = sim.knocked.length;
  const fr = p.frames[t.frame];
  fr.push(knocked);

  const last = t.frame === g.frameCount - 1;
  const standingBefore = t.rack.filter(Boolean).length;
  let label = null;
  if (standingBefore === 10 && knocked === 10) label = 'strike';
  else if (knocked === standingBefore && knocked > 0) label = 'spare';
  else if (sim.gutterAt !== null && sim.hitAt === null) label = 'gutter';
  else if (knocked === 0) label = 'miss';
  if (label === 'strike') p.strikes++;
  if (label === 'spare') p.spares++;
  if (label === 'gutter') p.gutters++;

  g.lastThrow = {
    seq: ++g.throwSeq,
    turnSeq: t.seq,
    userId: p.userId,
    frame: t.frame,
    ball: t.ball,
    auto,
    label,
    knocked,
    standingBefore,
    rack: t.rack,
    sim,
    at: Date.now()
  };

  // Wat er na deze worp gebeurt
  let frameDone = false;
  let resetRack = false;
  if (!last) {
    if (t.ball === 0 && knocked === 10) frameDone = true;
    else if (t.ball === 1) frameDone = true;
  } else if (t.ball === 0) {
    resetRack = knocked === 10;
  } else if (t.ball === 1) {
    const [a, b] = fr;
    if (a === 10) resetRack = b === 10;          // derde bal: vol rek na twee strikes, anders wat er nog staat
    else if (a + b === 10) resetRack = true;     // spare: derde bal op een vol rek
    else frameDone = true;                       // open frame: klaar
  } else {
    frameDone = true;
  }

  const waitMs = Math.round(sim.duration * 1000) + AFTER_THROW_MS;
  emitUpdate();
  clearTimeout(g.afterTimer);
  g.afterTimer = setTimeout(() => safe(g, () => {
    if (game !== g || g.phase !== 'playing' || g.turn !== t) return;
    // Klaar met het frame, of opgegeven terwijl de bal nog rolde: door naar de volgende
    if (frameDone || p.quit) { nextPlayer(g); return; }
    t.ball++;
    t.seq++;
    t.rack = resetRack ? physics.fullRack() : sim.after;
    armTurn(g);
  }), waitMs);
}

function nextPlayer(g) {
  const t = g.turn;
  const idx = g.order.indexOf(t.userId);
  for (let step = 1; step <= g.order.length; step++) {
    const i = idx + step;
    const frame = t.frame + (i >= g.order.length ? 1 : 0);
    if (frame >= g.frameCount) break;
    const id = g.order[i % g.order.length];
    const p = g.players.get(id);
    if (p.quit) continue;
    startTurn(g, id, frame);
    return;
  }
  // Niemand meer, of iedereen is door alle frames heen
  finish(g);
}

function finish(g) {
  if (game !== g || g.phase !== 'playing') return;
  clearTimers(g);
  const players = [...g.players.values()];
  for (const p of players) p.total = scoreFrames(p.frames, g.frameCount).total;
  const contenders = players.filter(p => !p.quit);
  const pot = players.reduce((sum, p) => sum + p.paid, 0);
  const best = contenders.length ? Math.max(...contenders.map(p => p.total)) : null;
  const winners = best === null ? [] : contenders.filter(p => p.total === best);
  const db = getDatabase();
  const insertStats = db.prepare(`
    INSERT INTO bowling_stats (user_id, username, games_played, total_bet, total_payout, biggest_win, wins, best_score, strikes, spares, gutters, last_played)
    VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(user_id) DO UPDATE SET
      username = excluded.username,
      games_played = games_played + 1,
      total_bet = total_bet + excluded.total_bet,
      total_payout = total_payout + excluded.total_payout,
      biggest_win = MAX(biggest_win, excluded.biggest_win),
      wins = wins + excluded.wins,
      best_score = CASE WHEN excluded.best_score IS NULL THEN best_score WHEN best_score IS NULL THEN excluded.best_score ELSE MAX(best_score, excluded.best_score) END,
      strikes = strikes + excluded.strikes,
      spares = spares + excluded.spares,
      gutters = gutters + excluded.gutters,
      last_played = excluded.last_played
  `);
  db.transaction(() => {
    if (pot > 0 && winners.length) {
      // Gelijkspel: eerlijk delen, wat er overblijft bij een oneven pot gaat naar de eerste winnaar(s)
      const share = Math.floor(pot / winners.length);
      const rest = pot - share * winners.length;
      for (const [i, w] of winners.entries()) {
        w.payout = share + (i < rest ? 1 : 0);
        casino.addBalance(w.userId, w.username, w.payout, `Bowlen: gewonnen met ${w.total} punten${winners.length > 1 ? ' (gedeeld)' : ''}`);
      }
    } else if (pot > 0) {
      // Iedereen gaf op: inzetten terug
      for (const p of players) if (p.paid > 0) { p.payout = p.paid; casino.addBalance(p.userId, p.username, p.paid, 'Bowlen: iedereen gaf op, inzet terug'); }
    }
    const fullGame = g.frameCount === 10;
    for (const p of players) {
      casino.releaseStake(STAKE_GAME, stakeRef(g, p.userId));
      insertStats.run(p.userId, p.username, p.paid, p.payout, Math.max(0, p.payout - p.paid),
        winners.includes(p) && players.length > 1 ? 1 : 0, fullGame && !p.quit ? p.total : null, p.strikes, p.spares, p.gutters);
    }
    g.settled = true;
  })();

  const ranked = [...players].sort((a, b) => (a.quit - b.quit) || b.total - a.total);
  ranked.forEach((p, i) => { p.rank = p.quit ? null : (i > 0 && ranked[i - 1].total === p.total && !ranked[i - 1].quit ? ranked[i - 1].rank : i + 1); });
  g.outcome = { winners: winners.map(w => w.userId), best, pot };
  history.unshift({
    frames: g.frameCount,
    players: players.length,
    amount: g.amount,
    winner: winners.length ? winners.map(w => w.username).join(' & ') : null,
    best
  });
  if (history.length > HISTORY_SIZE) history.pop();
  g.phase = 'result';
  g.turn = null;
  g.nextAt = Date.now() + RESULT_MS;
  emitUpdate();
}

// =====================================================
// MIKKEN (live te zien voor de rest, licht gehouden)
// =====================================================
let aimTimer = null;
let aimPending = null;
/**
 * Live mikken en zwaaien van wie er aan de beurt is. Velden: x, angle (verplicht), phase (tekst),
 * en optioneel de zwaai: active (boolean), pull 0..1 (achterzwaai), fwd 0..1 (voorzwaai), twist -1..1.
 * Gebundeld tot hooguit één bericht per AIM_MS, met de laatste stand.
 */
function aim(user, body = {}) {
  const g = game;
  if (!g || g.phase !== 'playing' || !g.turn || g.turn.userId !== user.id || g.turn.busy) return { ok: false };
  const x = Number(body.x), angle = Number(body.angle);
  if (!Number.isFinite(x) || !Number.isFinite(angle)) return { ok: false };
  const round = (v, d) => Math.round(v * d) / d;
  const a = {
    gameId: g.id, seq: g.turn.seq, userId: user.id,
    x: round(clamp(x, -maxX(), maxX()), 1000),
    angle: round(clamp(angle, -maxAngle(), maxAngle()), 100),
    phase: String(body.phase || '').slice(0, 10)
  };
  if (body.active !== undefined) a.active = body.active === true;
  for (const [key, lo] of [['pull', 0], ['fwd', 0], ['twist', -1]]) {
    const v = Number(body[key]);
    if (body[key] !== undefined && body[key] !== null && Number.isFinite(v)) a[key] = round(clamp(v, lo, 1), 1000);
  }
  aimPending = a;
  if (!aimTimer) {
    aimTimer = setTimeout(() => {
      aimTimer = null;
      const pending = aimPending;
      aimPending = null;
      // Alleen doorsturen als die beurt nog loopt (anders springt de mikpijl bij de volgende speler)
      const cur = game;
      if (!pending || !cur || cur.id !== pending.gameId || !cur.turn || cur.turn.seq !== pending.seq || cur.turn.busy) return;
      events.emit('aim', pending);
    }, AIM_MS);
  }
  return { ok: true };
}

module.exports = {
  events,
  getConfig,
  getStats,
  getPublicState,
  getMyEntry,
  startGame,
  join,
  leave,
  ready,
  throwBall,
  aim,
  scoreFrames
};
