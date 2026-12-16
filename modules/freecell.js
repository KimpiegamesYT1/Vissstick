/**
 * Baker's Game / Solitair (website) — de variant die op Solitaired "Baker's Game" heet.
 * Gratis potje per speler, één lopend potje tegelijk. De server is de baas: deal, zetten,
 * supermove-capaciteit, undo/redo en uitbetaling. De browser speelt alleen de animaties af.
 *
 * Regels (Baker's Game, 1:1 met de Solitaired-variant):
 * - 8 tableau-kolommen (0-3 krijgen 7 kaarten, 4-7 krijgen 6 kaarten, alles open)
 * - 4 vrije cellen en 4 basisstapels (foundations) in vaste volgorde S, H, D, C
 * - Tableau aflopend in dezelfde soort (een 9♥ op een 10♥); een lege kolom mag elke kaart/reeks
 * - Basisstapels per soort oplopend vanaf A; net als op Solitaired mag de bovenste kaart van een
 *   basisstapel terug naar het tableau of een lege vrije cel ("worrying back")
 * - Supermove: (N+1) * 2^E naar een niet-lege kolom, (N+1) * 2^(E-1) naar een lege kolom
 *   (N = lege vrije cellen en E = lege kolommen vóór de zet)
 * - Een gewonnen potje levert 200 punten op, één keer per potje
 * - Een hint kost 50 punten en komt van een echte oplosser (modules/bakersSolver.js)
 * - Nieuwe potjes zijn standaard gegarandeerd winbaar; daarnaast kan de speler willekeurig
 *   schudden, een potje herstarten of een specifieke seed opvragen.
 */

const crypto = require('crypto');
const { getDatabase } = require('../database');
const casino = require('./casino');
const { WINNABLE_SEEDS, WINNABLE_SEED_SET } = require('./bakersDeals');
const { solve } = require('./bakersSolver');

const WIN_REWARD = 200;
const HINT_COST = 50;
const HINT_MAX_NODES = 60000;
const COLUMNS = 8;
const FREE_CELLS = 4;
const SUITS = ['S', 'H', 'D', 'C'];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const RANK_VALUES = Object.fromEntries(RANKS.map((rank, index) => [rank, index + 1]));
const SUIT_INDEX = Object.fromEntries(SUITS.map((suit, index) => [suit, index]));
const MAX_HISTORY = 500;
const VALID_ZONES = ['tableau', 'free', 'foundation'];
const MIN_SEED = 1;
const MAX_SEED = 2147483647;

/** Kaartstring ("AS", "10H", "KD") naar rank en suit */
function parseCard(card) {
  return { rank: RANK_VALUES[card.slice(0, -1)], suit: card.slice(-1) };
}

/** Deterministische PRNG (mulberry32); dezelfde als gebruikt bij de offline dealverificatie. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministisch geschud deck voor een seed (Fisher-Yates). */
function shuffledDeck(seed) {
  const deck = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) deck.push(`${rank}${suit}`);
  }
  const rng = mulberry32(seed);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

/** Beginstand voor een seed: één voor één uitdelen op kolom i % 8. */
function initialDeal(seed) {
  const deck = shuffledDeck(seed);
  const tableau = Array.from({ length: COLUMNS }, () => []);
  for (let i = 0; i < deck.length; i++) tableau[i % COLUMNS].push(deck[i]);
  return {
    tableau,
    freeCells: Array(FREE_CELLS).fill(null),
    foundations: Array.from({ length: SUITS.length }, () => [])
  };
}

function cloneState(state) {
  return {
    tableau: state.tableau.map(col => [...col]),
    freeCells: [...state.freeCells],
    foundations: state.foundations.map(stack => [...stack])
  };
}

function snapshotOf(state, moves) {
  return { ...cloneState(state), moves };
}

function getConfig() {
  return {
    reward: WIN_REWARD,
    hintCost: HINT_COST,
    columns: COLUMNS,
    freeCells: FREE_CELLS,
    suits: [...SUITS],
    variant: 'bakers_game',
    winnableByDefault: true
  };
}

function getStats(userId) {
  const row = getDatabase().prepare('SELECT * FROM freecell_stats WHERE user_id = ?').get(userId);
  if (!row) {
    return {
      gamesPlayed: 0, wins: 0, losses: 0, pointsEarned: 0,
      bestTimeMs: null, bestMoves: null, currentStreak: 0, bestStreak: 0, lastPlayed: null
    };
  }
  return {
    gamesPlayed: row.games_played || 0,
    wins: row.wins || 0,
    losses: row.losses || 0,
    pointsEarned: row.points_earned || 0,
    bestTimeMs: row.best_time_ms ?? null,
    bestMoves: row.best_moves ?? null,
    currentStreak: row.current_streak || 0,
    bestStreak: row.best_streak || 0,
    lastPlayed: row.last_played ?? null
  };
}

function loadGame(userId) {
  const row = getDatabase().prepare('SELECT * FROM freecell_games WHERE user_id = ?').get(userId);
  if (!row) return null;
  const state = JSON.parse(row.state);
  const history = JSON.parse(row.history || '[]');
  const redo = JSON.parse(row.redo || '[]');
  return {
    id: row.game_id,
    number: row.number,
    mode: row.mode || 'winnable',
    winnable: row.winnable === null || row.winnable === undefined ? null : Boolean(row.winnable),
    tableau: state.tableau,
    freeCells: state.freeCells,
    foundations: state.foundations,
    moves: row.moves,
    startedAt: row.started_at,
    history,
    redo
  };
}

/** Wat de speler van een lopend potje mag zien (zonder history/redo) */
function publicGame(game) {
  if (!game) return null;
  const state = cloneState(game);
  return {
    id: game.id,
    number: game.number,
    mode: game.mode || 'winnable',
    winnable: (game.mode || 'winnable') === 'winnable' || game.winnable === true ? true : null,
    tableau: state.tableau,
    freeCells: state.freeCells,
    foundations: state.foundations,
    moves: game.moves,
    canUndo: game.history.length > 0,
    canRedo: game.redo.length > 0,
    startedAt: game.startedAt,
    elapsedMs: Date.now() - game.startedAt
  };
}

function getGame(userId) {
  return publicGame(loadGame(userId));
}

/** Stats bijwerken na winst (binnen de transactie van move) */
function recordWin(user, timeMs, moves) {
  const db = getDatabase();
  const row = db.prepare('SELECT current_streak, best_streak, best_time_ms, best_moves FROM freecell_stats WHERE user_id = ?').get(user.id);
  const currentStreak = Math.max(row ? row.current_streak || 0 : 0, 0) + 1;
  const bestStreak = Math.max(row ? row.best_streak || 0 : 0, currentStreak);
  const bestTime = row && row.best_time_ms !== null && row.best_time_ms !== undefined
    ? Math.min(row.best_time_ms, timeMs)
    : timeMs;
  const bestMoves = row && row.best_moves !== null && row.best_moves !== undefined
    ? Math.min(row.best_moves, moves)
    : moves;

  db.prepare(`
    INSERT INTO freecell_stats (
      user_id, username, games_played, wins, losses, points_earned,
      best_time_ms, best_moves, current_streak, best_streak, last_played
    )
    VALUES (?, ?, 1, 1, 0, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(user_id) DO UPDATE SET
      username = excluded.username,
      games_played = games_played + 1,
      wins = wins + 1,
      points_earned = points_earned + excluded.points_earned,
      best_time_ms = excluded.best_time_ms,
      best_moves = excluded.best_moves,
      current_streak = excluded.current_streak,
      best_streak = excluded.best_streak,
      last_played = excluded.last_played
  `).run(user.id, user.username, WIN_REWARD, bestTime, bestMoves, currentStreak, bestStreak);
}

/** Stats bijwerken als een lopend potje met zetten wordt verlaten */
function recordLoss(user) {
  const db = getDatabase();
  db.prepare(`
    INSERT INTO freecell_stats (
      user_id, username, games_played, wins, losses, points_earned,
      best_time_ms, best_moves, current_streak, best_streak, last_played
    )
    VALUES (?, ?, 1, 0, 1, 0, NULL, NULL, 0, 0, datetime('now'))
    ON CONFLICT(user_id) DO UPDATE SET
      username = excluded.username,
      games_played = games_played + 1,
      losses = losses + 1,
      current_streak = 0,
      last_played = excluded.last_played
  `).run(user.id, user.username);
}

function fail(message, game) {
  return { ok: false, message, game: publicGame(game) };
}

/** Kies een seed voor een nieuw potje. */
function chooseSeed(mode, excludeNumber) {
  if (mode === 'winnable') {
    for (let attempt = 0; attempt < 8; attempt++) {
      const seed = WINNABLE_SEEDS[crypto.randomInt(0, WINNABLE_SEEDS.length)];
      if (seed !== excludeNumber) return { seed, winnable: true };
    }
    return { seed: WINNABLE_SEEDS[0], winnable: true };
  }
  let seed = crypto.randomInt(100000, 1000000);
  if (seed === excludeNumber) seed = crypto.randomInt(100000, 1000000);
  return { seed, winnable: WINNABLE_SEED_SET.has(seed) ? true : null };
}

/** Nieuw potje; een lopend potje met zetten telt als verlies. */
function start(user, options = {}) {
  return getDatabase().transaction(() => {
    const db = getDatabase();
    casino.getOrCreateUser(user.id, user.username);

    const opts = options && typeof options === 'object' && !Array.isArray(options) ? options : {};
    const mode = opts.mode === undefined ? 'winnable' : String(opts.mode);
    if (mode !== 'winnable' && mode !== 'random' && mode !== 'seed') {
      return { ok: false, message: 'Onbekende spelmodus.' };
    }

    let seed;
    let winnable;
    if (mode === 'seed') {
      seed = Number(opts.seed);
      if (!Number.isSafeInteger(seed) || seed < MIN_SEED || seed > MAX_SEED) {
        return { ok: false, message: 'Ongeldig potnummer.' };
      }
      winnable = WINNABLE_SEED_SET.has(seed) ? true : null;
    }

    const running = db.prepare('SELECT number, moves FROM freecell_games WHERE user_id = ?').get(user.id);
    if (mode !== 'seed') {
      const picked = chooseSeed(mode, running ? running.number : null);
      seed = picked.seed;
      winnable = picked.winnable;
    }
    if (running) {
      if (running.moves > 0) recordLoss(user);
      db.prepare('DELETE FROM freecell_games WHERE user_id = ?').run(user.id);
    }

    const state = initialDeal(seed);
    const game = {
      id: crypto.randomBytes(8).toString('hex'),
      number: seed,
      mode,
      winnable,
      tableau: state.tableau,
      freeCells: state.freeCells,
      foundations: state.foundations,
      moves: 0,
      startedAt: Date.now(),
      history: [],
      redo: []
    };

    db.prepare(`
      INSERT INTO freecell_games (user_id, game_id, number, state, history, redo, moves, started_at, mode, winnable)
      VALUES (?, ?, ?, ?, '[]', '[]', 0, ?, ?, ?)
    `).run(user.id, game.id, game.number, JSON.stringify(state), game.startedAt, game.mode, game.winnable === true ? 1 : null);

    return { ok: true, message: '', game: publicGame(game) };
  })();
}

/** Huidig potje met dezelfde deal en teller opnieuw beginnen (telt niet als verlies). */
function restart(user, gameId) {
  return getDatabase().transaction(() => {
    const db = getDatabase();
    const game = loadGame(user.id);
    if (!game || typeof gameId !== 'string' || gameId !== game.id) {
      return { ok: false, message: 'Dit potje is niet meer actief.', game: publicGame(game) };
    }
    const state = initialDeal(game.number);
    const fresh = {
      ...game,
      id: crypto.randomBytes(8).toString('hex'),
      tableau: state.tableau,
      freeCells: state.freeCells,
      foundations: state.foundations,
      moves: 0,
      startedAt: Date.now(),
      history: [],
      redo: []
    };
    db.prepare(`
      UPDATE freecell_games
      SET game_id = ?, state = ?, history = '[]', redo = '[]', moves = 0, started_at = ?, updated_at = datetime('now')
      WHERE user_id = ?
    `).run(fresh.id, JSON.stringify(state), fresh.startedAt, user.id);
    return { ok: true, message: '', game: publicGame(fresh) };
  })();
}

/** Eén zet, eventueel een reeks vanaf de bovenkant van een tableau-kolom. */
function move(user, body) {
  return getDatabase().transaction(() => {
    const db = getDatabase();
    const game = loadGame(user.id);

    if (!game || !body || typeof body !== 'object' || Array.isArray(body)
      || typeof body.game !== 'string' || body.game !== game.id) {
      return { ok: false, message: 'Dit potje is niet meer actief.', game: publicGame(game) };
    }

    const { from, to } = body;
    if (!from || typeof from !== 'object' || Array.isArray(from)
      || !to || typeof to !== 'object' || Array.isArray(to)) {
      return fail('Ongeldige zet: kies een bron en een bestemming.', game);
    }
    if (typeof from.zone !== 'string' || !VALID_ZONES.includes(from.zone)
      || typeof to.zone !== 'string' || !VALID_ZONES.includes(to.zone)) {
      return fail('Ongeldige zet: onbekende stapel.', game);
    }

    const fromMax = from.zone === 'tableau' ? COLUMNS - 1 : FREE_CELLS - 1;
    const toMax = to.zone === 'tableau' ? COLUMNS - 1 : FREE_CELLS - 1;
    if (!Number.isInteger(from.index) || from.index < 0 || from.index > fromMax) {
      return fail('Ongeldige zet: ongeldige bronpositie.', game);
    }
    if (!Number.isInteger(to.index) || to.index < 0 || to.index > toMax) {
      return fail('Ongeldige zet: ongeldige bestemming.', game);
    }

    const count = body.count === undefined ? 1 : body.count;
    if (!Number.isInteger(count) || count < 1) {
      return fail('Kies een geldig aantal kaarten.', game);
    }
    if (from.zone !== 'tableau' && count !== 1) {
      return fail('Je kunt maar één kaart tegelijk van een vrije cel of basisstapel verplaatsen.', game);
    }
    if (from.zone === to.zone && from.index === to.index) {
      return fail('Je kunt geen kaart naar dezelfde plek verplaatsen.', game);
    }
    if (from.zone === 'foundation') {
      if (to.zone === 'foundation') return fail('Vanuit een basisstapel kun je alleen naar het tableau of een vrije cel.', game);
      if (to.zone === 'free' && game.freeCells[to.index] !== null) {
        return fail('Deze vrije cel is niet leeg.', game);
      }
    }

    const state = cloneState(game);
    let moving;

    if (from.zone === 'tableau') {
      const column = state.tableau[from.index];
      if (column.length === 0) return fail('Deze kolom is leeg.', game);
      if (count > column.length) {
        return fail(`Je kunt niet ${count} kaarten uit deze kolom pakken.`, game);
      }
      const startIndex = column.length - count;
      for (let i = startIndex; i < column.length - 1; i++) {
        const lower = parseCard(column[i]);
        const higher = parseCard(column[i + 1]);
        if (lower.suit !== higher.suit || lower.rank !== higher.rank + 1) {
          return fail('Deze kaarten vormen geen geldige aflopende reeks van dezelfde soort.', game);
        }
      }
      moving = column.slice(startIndex);
    } else if (from.zone === 'free') {
      const card = state.freeCells[from.index];
      if (!card) return fail('Deze vrije cel is leeg.', game);
      moving = [card];
    } else {
      const stack = state.foundations[from.index];
      if (stack.length === 0) return fail('Deze basisstapel is leeg.', game);
      moving = [stack[stack.length - 1]];
    }

    const first = parseCard(moving[0]);

    if (to.zone === 'foundation') {
      if (count !== 1) return fail('Je kunt maar één kaart naar een basisstapel verplaatsen.', game);
      const foundation = state.foundations[to.index];
      if (SUIT_INDEX[first.suit] !== to.index) {
        return fail('Deze kaart hoort niet bij deze basisstapel.', game);
      }
      if (first.rank !== foundation.length + 1) {
        return fail('Deze kaart past niet op de basisstapel.', game);
      }
    } else if (to.zone === 'free') {
      if (count !== 1) return fail('Je kunt maar één kaart in een vrije cel leggen.', game);
      if (state.freeCells[to.index] !== null) return fail('Deze vrije cel is niet leeg.', game);
    } else {
      const emptyFreeCells = state.freeCells.filter(card => card === null).length;
      const emptyColumns = state.tableau.filter(col => col.length === 0).length;
      const destination = state.tableau[to.index];
      const capacity = destination.length === 0
        ? (emptyFreeCells + 1) * Math.pow(2, emptyColumns - 1)
        : (emptyFreeCells + 1) * Math.pow(2, emptyColumns);
      if (count > capacity) {
        return fail(`Deze reeks van ${count} kaarten past niet: er is ruimte voor maximaal ${capacity} kaart(en).`, game);
      }
      if (destination.length > 0) {
        const top = parseCard(destination[destination.length - 1]);
        if (top.suit !== first.suit || top.rank !== first.rank + 1) {
          return fail('Deze kaart past niet op de bovenste kaart van die kolom (zelfde soort en één rang hoger nodig).', game);
        }
      }
    }

    // Geldige zet: snapshot voor undo bewaren en het bord bijwerken
    const history = game.history.slice();
    if (history.length >= MAX_HISTORY) history.shift();
    history.push(snapshotOf(state, game.moves));

    if (from.zone === 'tableau') {
      state.tableau[from.index].splice(state.tableau[from.index].length - count, count);
    } else if (from.zone === 'free') {
      state.freeCells[from.index] = null;
    } else {
      state.foundations[from.index].pop();
    }

    if (to.zone === 'foundation') {
      state.foundations[to.index].push(moving[0]);
    } else if (to.zone === 'free') {
      state.freeCells[to.index] = moving[0];
    } else {
      state.tableau[to.index].push(...moving);
    }

    const moves = game.moves + 1;
    const redo = [];
    const won = state.foundations.every(stack => stack.length === 13);

    if (won) {
      const timeMs = Date.now() - game.startedAt;
      db.prepare('DELETE FROM freecell_games WHERE user_id = ?').run(user.id);
      recordWin(user, timeMs, moves);
      casino.addBalance(user.id, user.username, WIN_REWARD, 'Baker\'s Game gewonnen');
      return {
        ok: true,
        message: '',
        game: null,
        result: { won: true, reward: WIN_REWARD, number: game.number, moves, timeMs }
      };
    }

    db.prepare(`
      UPDATE freecell_games SET state = ?, history = ?, redo = ?, moves = ?, updated_at = datetime('now')
      WHERE user_id = ?
    `).run(JSON.stringify(state), JSON.stringify(history), JSON.stringify(redo), moves, user.id);

    return {
      ok: true,
      message: '',
      game: publicGame({ ...game, ...state, moves, history, redo })
    };
  })();
}

/** Eenvoudige terugvaloptie als de oplosser binnen de limiet niets vindt: eerste zinvolle zet. */
function fallbackHint(state) {
  const fits = (card, column) => {
    if (!column.length) return false;
    const top = parseCard(column[column.length - 1]);
    const c = parseCard(card);
    return top.suit === c.suit && top.rank === c.rank + 1;
  };
  const toFoundation = card => {
    const c = parseCard(card);
    return state.foundations[SUIT_INDEX[c.suit]].length + 1 === c.rank ? SUIT_INDEX[c.suit] : -1;
  };
  for (let i = 0; i < FREE_CELLS; i++) {
    const card = state.freeCells[i];
    if (card && toFoundation(card) >= 0) return { from: { zone: 'free', index: i }, to: { zone: 'foundation', index: toFoundation(card) } };
  }
  for (let i = 0; i < COLUMNS; i++) {
    const col = state.tableau[i];
    if (col.length && toFoundation(col[col.length - 1]) >= 0) {
      return { from: { zone: 'tableau', index: i }, to: { zone: 'foundation', index: toFoundation(col[col.length - 1]) } };
    }
  }
  for (let i = 0; i < FREE_CELLS; i++) {
    const card = state.freeCells[i];
    if (!card) continue;
    for (let j = 0; j < COLUMNS; j++) {
      if (fits(card, state.tableau[j])) return { from: { zone: 'free', index: i }, to: { zone: 'tableau', index: j } };
    }
  }
  for (let i = 0; i < COLUMNS; i++) {
    const col = state.tableau[i];
    if (!col.length) continue;
    for (let j = 0; j < COLUMNS; j++) {
      if (j !== i && fits(col[col.length - 1], state.tableau[j])) return { from: { zone: 'tableau', index: i }, to: { zone: 'tableau', index: j } };
    }
  }
  const emptyCell = state.freeCells.indexOf(null);
  if (emptyCell >= 0) {
    for (let i = 0; i < COLUMNS; i++) {
      if (state.tableau[i].length) return { from: { zone: 'tableau', index: i }, to: { zone: 'free', index: emptyCell } };
    }
  }
  return null;
}

/**
 * Hint voor 50 punten: de eerste zet van een oplossing vanaf de huidige stand.
 * Kosten worden alleen afgeschreven als er echt een zet wordt gegeven.
 */
function hint(user, gameId) {
  return getDatabase().transaction(() => {
    const game = loadGame(user.id);
    if (!game || typeof gameId !== 'string' || gameId !== game.id) {
      return { ok: false, message: 'Dit potje is niet meer actief.', game: publicGame(game) };
    }
    casino.getOrCreateUser(user.id, user.username);
    if (casino.getUserBalance(user.id) < HINT_COST) {
      return { ok: false, message: `Een hint kost ${HINT_COST} punten en zoveel heb je niet.`, game: publicGame(game) };
    }

    const result = solve(cloneState(game), { maxNodes: HINT_MAX_NODES });
    let move = null;
    let solvable = null;
    if (result.status === 'solved') {
      move = result.moves[0] || null;
      solvable = true;
    } else if (result.status === 'unsolvable') {
      return {
        ok: true,
        message: 'Vanuit deze stand is het potje niet meer te winnen. Maak een paar zetten ongedaan (de hint is gratis).',
        game: publicGame(game),
        hint: null,
        solvable: false,
        cost: 0
      };
    } else {
      move = fallbackHint(game);
    }
    if (!move) {
      return { ok: true, message: 'Geen zetten meer mogelijk.', game: publicGame(game), hint: null, solvable: false, cost: 0 };
    }

    casino.subtractBalance(user.id, HINT_COST);
    return { ok: true, message: '', game: publicGame(game), hint: { ...move, count: 1 }, solvable, cost: HINT_COST };
  })();
}

/** Laatste zet ongedaan maken (bord en zetten; timer blijft lopen). */
function undo(user, gameId) {
  return getDatabase().transaction(() => {
    const db = getDatabase();
    const game = loadGame(user.id);
    if (!game || typeof gameId !== 'string' || gameId !== game.id) {
      return { ok: false, message: 'Dit potje is niet meer actief.', game: publicGame(game) };
    }
    if (game.history.length === 0) {
      return { ok: false, message: 'Er is niets om ongedaan te maken.', game: publicGame(game) };
    }

    const history = game.history.slice();
    const snapshot = history.pop();
    const redo = game.redo.slice();
    if (redo.length >= MAX_HISTORY) redo.shift();
    redo.push(snapshotOf(game, game.moves));

    const state = {
      tableau: snapshot.tableau,
      freeCells: snapshot.freeCells,
      foundations: snapshot.foundations
    };
    const moves = snapshot.moves;

    db.prepare(`
      UPDATE freecell_games SET state = ?, history = ?, redo = ?, moves = ?, updated_at = datetime('now')
      WHERE user_id = ?
    `).run(JSON.stringify(state), JSON.stringify(history), JSON.stringify(redo), moves, user.id);

    return {
      ok: true,
      message: '',
      game: publicGame({ ...game, ...state, moves, history, redo })
    };
  })();
}

/** Een ongedaan gemaakte zet opnieuw uitvoeren. */
function redo(user, gameId) {
  return getDatabase().transaction(() => {
    const db = getDatabase();
    const game = loadGame(user.id);
    if (!game || typeof gameId !== 'string' || gameId !== game.id) {
      return { ok: false, message: 'Dit potje is niet meer actief.', game: publicGame(game) };
    }
    if (game.redo.length === 0) {
      return { ok: false, message: 'Er is niets om opnieuw te doen.', game: publicGame(game) };
    }

    const redo = game.redo.slice();
    const snapshot = redo.pop();
    const history = game.history.slice();
    if (history.length >= MAX_HISTORY) history.shift();
    history.push(snapshotOf(game, game.moves));

    const state = {
      tableau: snapshot.tableau,
      freeCells: snapshot.freeCells,
      foundations: snapshot.foundations
    };
    const moves = snapshot.moves;

    db.prepare(`
      UPDATE freecell_games SET state = ?, history = ?, redo = ?, moves = ?, updated_at = datetime('now')
      WHERE user_id = ?
    `).run(JSON.stringify(state), JSON.stringify(history), JSON.stringify(redo), moves, user.id);

    return {
      ok: true,
      message: '',
      game: publicGame({ ...game, ...state, moves, history, redo })
    };
  })();
}

module.exports = {
  WIN_REWARD,
  HINT_COST,
  hint,
  getConfig,
  getStats,
  getGame,
  start,
  restart,
  move,
  undo,
  redo,
  // Handig voor tests en verificatie
  initialDeal,
  shuffledDeck
};
