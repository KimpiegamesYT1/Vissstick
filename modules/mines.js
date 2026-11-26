/**
 * Mines (zoals Stake)
 * Een veld van 5x5 met 1 tot 24 mijnen. Elke gevonden diamant verhoogt de multiplier en je kunt altijd
 * uitcashen; raak je een mijn, dan ben je je inzet kwijt. Multiplier = 99% / de kans om zo ver te komen
 * (1% huisvoordeel, voor elk aantal mijnen gelijk).
 * De mijnen worden op de server bepaald en pas aan de website gegeven als het potje voorbij is.
 * Een lopend potje staat in mines_games: het overleeft herladen en een herstart van de bot.
 */

const crypto = require('crypto');
const { getDatabase } = require('../database');
const casino = require('./casino');

const TILES = 25;
const MIN_MINES = 1;
const MAX_MINES = TILES - 1;
const MIN_BET = 1;
const MAX_BET = 500;
const RTP = 0.99;

/** Multiplier na `gems` gevonden diamanten, op 2 decimalen (zoals Stake) */
function multiplierFor(mines, gems) {
  if (gems <= 0) return 1;
  let fair = 1;
  for (let i = 0; i < gems; i++) fair *= (TILES - i) / (TILES - mines - i);
  return Math.round(fair * RTP * 100 + 1e-7) / 100;
}

// In hele centen rekenen: 100 * 1.13 is als kommagetal 112,999…
const payoutFor = (bet, multiplier) => Math.floor((bet * Math.round(multiplier * 100)) / 100);

// PAYOUTS[aantal mijnen][aantal diamanten - 1]
const PAYOUTS = {};
for (let mines = MIN_MINES; mines <= MAX_MINES; mines++) {
  PAYOUTS[mines] = Array.from({ length: TILES - mines }, (_, i) => multiplierFor(mines, i + 1));
}

function generateMines(count) {
  const tiles = Array.from({ length: TILES }, (_, i) => i);
  for (let i = tiles.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
  }
  return tiles.slice(0, count).sort((a, b) => a - b);
}

function getConfig() {
  return { minBet: MIN_BET, maxBet: MAX_BET, tiles: TILES, minMines: MIN_MINES, maxMines: MAX_MINES, payouts: PAYOUTS };
}

function getStats(userId) {
  return getDatabase().prepare('SELECT games_played, wins, total_bet, total_payout, biggest_win, best_streak FROM mines_stats WHERE user_id = ?').get(userId) || null;
}

function loadGame(userId) {
  const row = getDatabase().prepare('SELECT * FROM mines_games WHERE user_id = ?').get(userId);
  return row ? { id: row.game_id, bet: row.bet, mines: row.mines, positions: JSON.parse(row.positions), revealed: JSON.parse(row.revealed) } : null;
}

// Wat de speler van een lopend potje mag zien (dus zonder mijnposities)
function publicGame(game) {
  if (!game) return null;
  const multiplier = multiplierFor(game.mines, game.revealed.length);
  return {
    id: game.id, bet: game.bet, mines: game.mines, revealed: game.revealed, multiplier,
    payout: game.revealed.length ? payoutFor(game.bet, multiplier) : 0
  };
}

function getGame(userId) {
  return publicGame(loadGame(userId));
}

function validateBet(bet, mines) {
  if (!Number.isInteger(bet) || bet < MIN_BET || bet > MAX_BET) {
    return `Ongeldige inzet: kies een bedrag tussen ${MIN_BET} en ${MAX_BET} punten.`;
  }
  if (!Number.isInteger(mines) || mines < MIN_MINES || mines > MAX_MINES) {
    return `Kies tussen ${MIN_MINES} en ${MAX_MINES} mijnen.`;
  }
  return null;
}

function takeBet(user, bet) {
  const balance = casino.getUserBalance(user.id);
  if (balance < bet) return `Niet genoeg punten: je wilt ${bet} inzetten, maar je hebt er maar ${balance}.`;
  casino.subtractBalance(user.id, bet);
  return null;
}

/** Aangeroepen als de uitslag vaststaat: uitbetalen en stats bijwerken (altijd binnen een transactie) */
function settle(user, bet, multiplier, payout) {
  const win = payout > 0;
  if (win) casino.addBalance(user.id, user.username, payout, `Mines ${multiplier}x`);

  const db = getDatabase();
  const row = db.prepare('SELECT current_streak, best_streak FROM mines_stats WHERE user_id = ?').get(user.id);
  const previous = row ? row.current_streak : 0;
  const streak = win ? Math.max(previous, 0) + 1 : Math.min(previous, 0) - 1;
  db.prepare(`
    INSERT INTO mines_stats (user_id, username, games_played, wins, losses, total_bet, total_payout, biggest_win, current_streak, best_streak, last_played)
    VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(user_id) DO UPDATE SET
      username = excluded.username,
      games_played = games_played + 1,
      wins = wins + excluded.wins,
      losses = losses + excluded.losses,
      total_bet = total_bet + excluded.total_bet,
      total_payout = total_payout + excluded.total_payout,
      biggest_win = MAX(biggest_win, excluded.biggest_win),
      current_streak = excluded.current_streak,
      best_streak = excluded.best_streak,
      last_played = excluded.last_played
  `).run(user.id, user.username, win ? 1 : 0, win ? 0 : 1, bet, payout, Math.max(0, payout - bet),
    streak, Math.max(row ? row.best_streak : 0, streak));
}

function finish(user, game, won, extra = {}) {
  const multiplier = won ? multiplierFor(game.mines, game.revealed.length) : 0;
  const payout = won ? payoutFor(game.bet, multiplier) : 0;
  getDatabase().prepare('DELETE FROM mines_games WHERE user_id = ?').run(user.id);
  settle(user, game.bet, multiplier, payout);
  return {
    ok: true, message: '', game: null,
    result: { id: game.id, won, bet: game.bet, mines: game.mines, revealed: game.revealed, positions: game.positions, multiplier, payout, ...extra }
  };
}

/** Nieuw potje (handmatig) */
function start(user, betInput, minesInput) {
  const bet = Number(betInput);
  const mines = Number(minesInput);
  const invalid = validateBet(bet, mines);
  if (invalid) return { ok: false, message: invalid };

  casino.getOrCreateUser(user.id, user.username);
  return getDatabase().transaction(() => {
    const running = loadGame(user.id);
    if (running) return { ok: false, message: 'Je hebt al een lopend potje.', game: publicGame(running) };
    const short = takeBet(user, bet);
    if (short) return { ok: false, message: short };

    const game = { id: crypto.randomBytes(8).toString('hex'), bet, mines, positions: generateMines(mines), revealed: [] };
    getDatabase().prepare('INSERT INTO mines_games (user_id, game_id, bet, mines, positions, revealed) VALUES (?, ?, ?, ?, ?, ?)')
      .run(user.id, game.id, bet, mines, JSON.stringify(game.positions), '[]');
    return { ok: true, message: '', game: publicGame(game) };
  })();
}

// Het potje waar het verzoek over gaat; een ander tabblad kan het al beëindigd hebben
function withGame(user, gameId, handler) {
  return getDatabase().transaction(() => {
    const game = loadGame(user.id);
    if (!game || game.id !== gameId) return { ok: false, message: 'Dit potje is al afgelopen.', game: publicGame(game) };
    return handler(game);
  })();
}

/** Eén tegel openen. Alle diamanten gevonden = automatisch uitbetaald. */
function reveal(user, gameId, tileInput) {
  const tile = Number(tileInput);
  return withGame(user, gameId, game => {
    if (!Number.isInteger(tile) || tile < 0 || tile >= TILES || game.revealed.includes(tile)) {
      return { ok: false, message: 'Deze tegel kan niet open.', game: publicGame(game) };
    }
    if (game.positions.includes(tile)) return finish(user, game, false, { hit: tile });

    game.revealed.push(tile);
    if (game.revealed.length === TILES - game.mines) return finish(user, game, true);
    getDatabase().prepare('UPDATE mines_games SET revealed = ? WHERE user_id = ?').run(JSON.stringify(game.revealed), user.id);
    return { ok: true, message: '', game: publicGame(game) };
  });
}

function cashOut(user, gameId) {
  return withGame(user, gameId, game => (game.revealed.length
    ? finish(user, game, true)
    : { ok: false, message: 'Open eerst minstens één tegel.', game: publicGame(game) }));
}

/** Eén ronde auto: de vooraf gekozen tegels gaan in één keer open */
function autoBet(user, betInput, minesInput, tilesInput) {
  const bet = Number(betInput);
  const mines = Number(minesInput);
  const invalid = validateBet(bet, mines);
  if (invalid) return { ok: false, message: invalid };
  const tiles = Array.isArray(tilesInput) ? tilesInput : [];
  if (!tiles.length || tiles.length > TILES - mines || new Set(tiles).size !== tiles.length
    || !tiles.every(t => Number.isInteger(t) && t >= 0 && t < TILES)) {
    return { ok: false, message: `Kies 1 tot ${TILES - mines} tegels op het veld.` };
  }

  casino.getOrCreateUser(user.id, user.username);
  return getDatabase().transaction(() => {
    const running = loadGame(user.id);
    if (running) return { ok: false, message: 'Je hebt nog een lopend potje: maak dat eerst af.', game: publicGame(running) };
    const short = takeBet(user, bet);
    if (short) return { ok: false, message: short };

    const positions = generateMines(mines);
    const won = !tiles.some(t => positions.includes(t));
    const multiplier = won ? multiplierFor(mines, tiles.length) : 0;
    const payout = won ? payoutFor(bet, multiplier) : 0;
    settle(user, bet, multiplier, payout);
    return { ok: true, message: '', game: null, result: { won, bet, mines, revealed: tiles, positions, multiplier, payout } };
  })();
}

module.exports = {
  PAYOUTS,
  multiplierFor,
  getConfig,
  getStats,
  getGame,
  start,
  reveal,
  cashOut,
  autoBet
};
