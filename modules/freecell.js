/**
 * FreeCell / Solitaire (website)
 * Gratis potje per speler, één lopend potje tegelijk. De server is de baas: deal, zetten,
 * supermove-capaciteit, undo en uitbetaling. De browser speelt alleen de animaties af.
 *
 * Regels (standaard FreeCell):
 * - 8 tableau-kolommen (0-3 krijgen 7 kaarten, 4-7 krijgen 6 kaarten, alles open)
 * - 4 vrije cellen en 4 thuisstapels in vaste volgorde S, H, D, C
 * - Tableau aflopend en wisselend van kleur; op een lege kolom mag elke kaart
 * - Thuisstapel per soort oplopend vanaf A; kaarten uit de thuisstapels gaan nooit terug
 * - Supermove: (N+1) * 2^E naar een niet-lege kolom, (N+1) * 2^(E-1) naar een lege kolom
 *   (N = lege vrije cellen en E = lege kolommen vóór de zet)
 * - Een gewonnen potje levert 50 punten op, één keer per potje
 */

const crypto = require('crypto');
const { getDatabase } = require('../database');
const casino = require('./casino');

const WIN_REWARD = 50;
const COLUMNS = 8;
const FREE_CELLS = 4;
const SUITS = ['S', 'H', 'D', 'C'];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const RANK_VALUES = Object.fromEntries(RANKS.map((rank, index) => [rank, index + 1]));
const SUIT_INDEX = Object.fromEntries(SUITS.map((suit, index) => [suit, index]));
const MAX_HISTORY = 500;
const VALID_ZONES = ['tableau', 'free', 'foundation'];

/** Kaartstring ("AS", "10H", "KD") naar rank en suit */
function parseCard(card) {
  return { rank: RANK_VALUES[card.slice(0, -1)], suit: card.slice(-1) };
}

function isRed(suit) {
  return suit === 'H' || suit === 'D';
}

/** Volledig geschud deck van 52 kaarten (Fisher-Yates met crypto) */
function shuffledDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) deck.push(`${rank}${suit}`);
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

/** Eén voor één uitdelen op kolom i % 8 */
function dealTableau() {
  const deck = shuffledDeck();
  const tableau = Array.from({ length: COLUMNS }, () => []);
  for (let i = 0; i < deck.length; i++) tableau[i % COLUMNS].push(deck[i]);
  return tableau;
}

function emptyState() {
  return {
    tableau: Array.from({ length: COLUMNS }, () => []),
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

function getConfig() {
  return { reward: WIN_REWARD, columns: COLUMNS, freeCells: FREE_CELLS, suits: [...SUITS] };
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
  return {
    id: row.game_id,
    number: row.number,
    tableau: state.tableau,
    freeCells: state.freeCells,
    foundations: state.foundations,
    moves: row.moves,
    startedAt: row.started_at,
    history
  };
}

/** Wat de speler van een lopend potje mag zien (zonder history) */
function publicGame(game) {
  if (!game) return null;
  const state = cloneState(game);
  return {
    id: game.id,
    number: game.number,
    tableau: state.tableau,
    freeCells: state.freeCells,
    foundations: state.foundations,
    moves: game.moves,
    canUndo: game.history.length > 0,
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

/** Nieuw potje; een lopend potje met zetten telt als verlies */
function start(user) {
  return getDatabase().transaction(() => {
    const db = getDatabase();
    casino.getOrCreateUser(user.id, user.username);

    const running = db.prepare('SELECT moves FROM freecell_games WHERE user_id = ?').get(user.id);
    if (running) {
      if (running.moves > 0) recordLoss(user);
      db.prepare('DELETE FROM freecell_games WHERE user_id = ?').run(user.id);
    }

    const state = emptyState();
    state.tableau = dealTableau();
    const game = {
      id: crypto.randomBytes(8).toString('hex'),
      number: crypto.randomInt(100000, 1000000),
      tableau: state.tableau,
      freeCells: state.freeCells,
      foundations: state.foundations,
      moves: 0,
      startedAt: Date.now(),
      history: []
    };

    db.prepare(`
      INSERT INTO freecell_games (user_id, game_id, number, state, history, moves, started_at)
      VALUES (?, ?, ?, ?, '[]', 0, ?)
    `).run(user.id, game.id, game.number, JSON.stringify(state), game.startedAt);

    return { ok: true, message: '', game: publicGame(game) };
  })();
}

function fail(message, game) {
  return { ok: false, message, game: publicGame(game) };
}

/** Eén zet, eventueel een reeks vanaf de bovenkant van een tableau-kolom */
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
    if (from.zone === 'foundation') {
      return fail('Kaarten uit de thuisstapels mogen niet terug.', game);
    }

    const count = body.count === undefined ? 1 : body.count;
    if (!Number.isInteger(count) || count < 1) {
      return fail('Kies een geldig aantal kaarten.', game);
    }
    if (from.zone !== 'tableau' && count !== 1) {
      return fail('Je kunt maar één kaart uit een vrije cel verplaatsen.', game);
    }
    if (from.zone === to.zone && from.index === to.index) {
      return fail('Je kunt geen kaart naar dezelfde plek verplaatsen.', game);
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
        if (lower.rank !== higher.rank + 1 || isRed(lower.suit) === isRed(higher.suit)) {
          return fail('Deze kaarten vormen geen geldige aflopende reeks met wisselende kleuren.', game);
        }
      }
      moving = column.slice(startIndex);
    } else {
      const card = state.freeCells[from.index];
      if (!card) return fail('Deze vrije cel is leeg.', game);
      moving = [card];
    }

    const first = parseCard(moving[0]);

    if (to.zone === 'foundation') {
      if (count !== 1) return fail('Je kunt maar één kaart naar een thuisstapel verplaatsen.', game);
      const foundation = state.foundations[to.index];
      if (SUIT_INDEX[first.suit] !== to.index) {
        return fail('Deze kaart hoort niet bij deze thuisstapel.', game);
      }
      if (first.rank !== foundation.length + 1) {
        return fail('Deze kaart past niet op de thuisstapel.', game);
      }
    } else if (to.zone === 'free') {
      if (count !== 1) return fail('Je kunt maar één kaart in een vrije cel leggen.', game);
      if (from.zone === 'free') return fail('Je kunt een kaart niet van een vrije cel naar een vrije cel verplaatsen.', game);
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
        if (top.rank !== first.rank + 1 || isRed(top.suit) === isRed(first.suit)) {
          return fail('Deze kaart past niet op de bovenste kaart van die kolom.', game);
        }
      }
    }

    // Geldige zet: snapshot voor undo bewaren en het bord bijwerken
    const history = game.history.slice();
    if (history.length >= MAX_HISTORY) history.shift();
    history.push({ ...cloneState(state), moves: game.moves });

    if (from.zone === 'tableau') {
      state.tableau[from.index].splice(state.tableau[from.index].length - count, count);
    } else {
      state.freeCells[from.index] = null;
    }

    if (to.zone === 'foundation') {
      state.foundations[to.index].push(moving[0]);
    } else if (to.zone === 'free') {
      state.freeCells[to.index] = moving[0];
    } else {
      state.tableau[to.index].push(...moving);
    }

    const moves = game.moves + 1;
    const won = state.foundations.every(stack => stack.length === 13);

    if (won) {
      const timeMs = Date.now() - game.startedAt;
      db.prepare('DELETE FROM freecell_games WHERE user_id = ?').run(user.id);
      recordWin(user, timeMs, moves);
      casino.addBalance(user.id, user.username, WIN_REWARD, 'FreeCell gewonnen');
      return {
        ok: true,
        message: '',
        game: null,
        result: { won: true, reward: WIN_REWARD, number: game.number, moves, timeMs }
      };
    }

    db.prepare(`
      UPDATE freecell_games SET state = ?, history = ?, moves = ?, updated_at = datetime('now')
      WHERE user_id = ?
    `).run(JSON.stringify(state), JSON.stringify(history), moves, user.id);

    return {
      ok: true,
      message: '',
      game: publicGame({ ...game, ...state, moves, history })
    };
  })();
}

/** Laatste zet ongedaan maken (bord en zetten, timer blijft lopen) */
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
    const state = {
      tableau: snapshot.tableau,
      freeCells: snapshot.freeCells,
      foundations: snapshot.foundations
    };
    const moves = snapshot.moves;

    db.prepare(`
      UPDATE freecell_games SET state = ?, history = ?, moves = ?, updated_at = datetime('now')
      WHERE user_id = ?
    `).run(JSON.stringify(state), JSON.stringify(history), moves, user.id);

    return {
      ok: true,
      message: '',
      game: publicGame({ ...game, ...state, moves, history })
    };
  })();
}

module.exports = {
  WIN_REWARD,
  getConfig,
  getStats,
  getGame,
  start,
  move,
  undo
};
