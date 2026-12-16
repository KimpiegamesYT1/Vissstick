/**
 * Tests voor de FreeCell/Solitair serverlogica (modules/freecell.js).
 * Gebruikt een tijdelijke database via VISSTICK_DB_PATH en ruimt die daarna op.
 */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const dbPath = path.join(os.tmpdir(), `vissstick-freecell-test-${process.pid}-${Date.now()}.db`);
process.env.VISSTICK_DB_PATH = dbPath;

const { getDatabase, closeDatabase } = require('../database');
const casino = require('../modules/casino');
const freecell = require('../modules/freecell');

const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SUITS = ['S', 'H', 'D', 'C'];

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`✅ ${name}`);
  } catch (error) {
    failed++;
    console.error(`❌ ${name}`);
    console.error(error);
  }
}

function makeUser(id, username = id) {
  return { id, username };
}

function makeBoard(columns, freeCells = [null, null, null, null], foundations = [[], [], [], []]) {
  assert.strictEqual(columns.length, 8, 'een bord heeft 8 kolommen');
  return {
    tableau: columns,
    freeCells,
    foundations
  };
}

function setBoard(userId, board, options = {}) {
  const db = getDatabase();
  const row = db.prepare('SELECT user_id FROM freecell_games WHERE user_id = ?').get(userId);
  assert.ok(row, 'er moet een actief potje zijn');
  const state = {
    tableau: board.tableau,
    freeCells: board.freeCells,
    foundations: board.foundations
  };
  db.prepare(`
    UPDATE freecell_games
    SET state = ?, history = ?, moves = ?, started_at = COALESCE(?, started_at)
    WHERE user_id = ?
  `).run(
    JSON.stringify(state),
    JSON.stringify(options.history || []),
    options.moves || 0,
    options.startedAt === undefined ? null : options.startedAt,
    userId
  );
}

function snapshot(game) {
  if (!game) return null;
  return structuredClone({
    id: game.id,
    number: game.number,
    tableau: game.tableau,
    freeCells: game.freeCells,
    foundations: game.foundations,
    moves: game.moves,
    canUndo: game.canUndo,
    startedAt: game.startedAt
  });
}

function doMove(user, gameId, from, to, count) {
  const body = { game: gameId, from, to };
  if (count !== undefined) body.count = count;
  return freecell.move(user, body);
}

function expectInvalidMove(user, body, label = '') {
  const before = snapshot(freecell.getGame(user.id));
  const result = freecell.move(user, body);
  assert.strictEqual(result.ok, false, `${label}: zet moest ongeldig zijn`);
  assert.strictEqual(typeof result.message, 'string', `${label}: melding ontbreekt`);
  assert.ok(result.message.length > 0, `${label}: melding is leeg`);
  assert.deepStrictEqual(snapshot(result.game), before, `${label}: spel in antwoord is veranderd`);
  assert.deepStrictEqual(snapshot(freecell.getGame(user.id)), before, `${label}: bord is veranderd`);
  return result;
}

function fullFoundation(suit) {
  return RANKS.map(rank => `${rank}${suit}`);
}

function nearWinBoard() {
  return makeBoard(
    Array.from({ length: 8 }, () => []),
    ['KC', null, null, null],
    [fullFoundation('S'), fullFoundation('H'), fullFoundation('D'), fullFoundation('C').slice(0, 12)]
  );
}

try {
  test('1. Nieuwe deal: 52 unieke kaarten, kolomlengtes en lege stapels', () => {
    assert.strictEqual(freecell.WIN_REWARD, 50);
    assert.deepStrictEqual(freecell.getConfig(), {
      reward: 50, columns: 8, freeCells: 4, suits: ['S', 'H', 'D', 'C']
    });

    const user = makeUser('deal-user', 'Dealer');
    assert.strictEqual(freecell.getGame(user.id), null);
    assert.deepStrictEqual(freecell.getStats(user.id), {
      gamesPlayed: 0, wins: 0, losses: 0, pointsEarned: 0,
      bestTimeMs: null, bestMoves: null, currentStreak: 0, bestStreak: 0, lastPlayed: null
    });

    const started = freecell.start(user);
    assert.strictEqual(started.ok, true);
    assert.strictEqual(started.message, '');
    const game = started.game;

    assert.strictEqual(typeof game.id, 'string');
    assert.ok(game.id.length > 0);
    assert.ok(Number.isInteger(game.number) && game.number >= 100000 && game.number <= 999999);
    assert.strictEqual(game.tableau.length, 8);
    assert.deepStrictEqual(game.tableau.map(col => col.length), [7, 7, 7, 7, 6, 6, 6, 6]);
    assert.deepStrictEqual(game.freeCells, [null, null, null, null]);
    assert.deepStrictEqual(game.foundations, [[], [], [], []]);
    assert.strictEqual(game.moves, 0);
    assert.strictEqual(game.canUndo, false);
    assert.ok(Number.isInteger(game.startedAt));
    assert.ok(game.elapsedMs >= 0);
    assert.strictEqual('history' in game, false);
    assert.strictEqual('history' in freecell.getGame(user.id), false);

    const cards = game.tableau.flat();
    assert.strictEqual(cards.length, 52);
    assert.strictEqual(new Set(cards).size, 52);
    const expected = new Set();
    for (const suit of SUITS) for (const rank of RANKS) expected.add(`${rank}${suit}`);
    for (const card of cards) assert.ok(expected.has(card), `ongeldige kaart: ${card}`);

    assert.deepStrictEqual(snapshot(freecell.getGame(user.id)), snapshot(game));
  });

  test('2. Basiszetten en ongeldige zetten', () => {
    const user = makeUser('basis-user', 'Basis');
    const started = freecell.start(user);
    const gameId = started.game.id;
    setBoard(user.id, makeBoard([
      ['6H', '5S'],
      ['AS'],
      ['2S'],
      ['AH'],
      ['8S'],
      ['KC'],
      ['7C'],
      ['7H']
    ], ['2H', null, null, null]));

    // Verkeerde kleur (zwart op zwart)
    expectInvalidMove(user, {
      game: gameId, from: { zone: 'tableau', index: 6 }, to: { zone: 'tableau', index: 4 }
    }, 'zelfde kleur');
    // Verkeerde volgorde (7 op 5)
    expectInvalidMove(user, {
      game: gameId, from: { zone: 'tableau', index: 7 }, to: { zone: 'tableau', index: 0 }
    }, 'verkeerde volgorde');
    // Verkeerde foundation: verkeerde soort
    expectInvalidMove(user, {
      game: gameId, from: { zone: 'tableau', index: 3 }, to: { zone: 'foundation', index: 0 }
    }, 'verkeerde soort');
    // Verkeerde foundation: 2S terwijl aas nog niet ligt
    expectInvalidMove(user, {
      game: gameId, from: { zone: 'tableau', index: 2 }, to: { zone: 'foundation', index: 0 }
    }, 'verkeerde rank');
    // Niet-lege vrije cel
    expectInvalidMove(user, {
      game: gameId, from: { zone: 'tableau', index: 5 }, to: { zone: 'free', index: 0 }
    }, 'cel bezet');
    // Meerdere kaarten naar een vrije cel
    expectInvalidMove(user, {
      game: gameId, from: { zone: 'tableau', index: 0 }, to: { zone: 'free', index: 1 }, count: 2
    }, 'reeks naar vrije cel');
    // Meerdere kaarten uit een vrije cel
    expectInvalidMove(user, {
      game: gameId, from: { zone: 'free', index: 0 }, to: { zone: 'tableau', index: 1 }, count: 2
    }, 'count vanuit vrije cel');
    // Zelfde plek
    expectInvalidMove(user, {
      game: gameId, from: { zone: 'tableau', index: 4 }, to: { zone: 'tableau', index: 4 }
    }, 'zelfde kolom');

    // Strikte invoervalidatie
    expectInvalidMove(user, null, 'lege body');
    expectInvalidMove(user, { game: gameId, from: null, to: { zone: 'free', index: 1 } }, 'geen bron');
    expectInvalidMove(user, { game: gameId, from: { zone: 'deck', index: 0 }, to: { zone: 'free', index: 1 } }, 'onbekende zone');
    expectInvalidMove(user, { game: gameId, from: { zone: 'tableau', index: 8 }, to: { zone: 'free', index: 1 } }, 'index te hoog');
    expectInvalidMove(user, { game: gameId, from: { zone: 'tableau', index: '0' }, to: { zone: 'free', index: 1 } }, 'index geen integer');
    expectInvalidMove(user, { game: gameId, from: { zone: 'tableau', index: 0 }, to: { zone: 'free', index: 4 } }, 'doelindex te hoog');
    expectInvalidMove(user, { game: gameId, from: { zone: 'tableau', index: 0 }, to: { zone: 'free', index: 1 }, count: 0 }, 'count 0');
    expectInvalidMove(user, { game: gameId, from: { zone: 'tableau', index: 0 }, to: { zone: 'free', index: 1 }, count: 1.5 }, 'count geen integer');

    const wrongGame = expectInvalidMove(user, {
      game: 'verkeerd-id', from: { zone: 'tableau', index: 0 }, to: { zone: 'free', index: 1 }
    }, 'fout game-id');
    assert.strictEqual(wrongGame.message, 'Dit potje is niet meer actief.');

    // Kaart naar lege vrije cel en terug
    let res = doMove(user, gameId, { zone: 'tableau', index: 0 }, { zone: 'free', index: 1 });
    assert.strictEqual(res.ok, true);
    assert.strictEqual(res.message, '');
    assert.deepStrictEqual(res.game.tableau[0], ['6H']);
    assert.strictEqual(res.game.freeCells[1], '5S');
    assert.strictEqual(res.game.moves, 1);
    assert.strictEqual(res.game.canUndo, true);

    res = doMove(user, gameId, { zone: 'free', index: 1 }, { zone: 'tableau', index: 0 });
    assert.strictEqual(res.ok, true);
    assert.deepStrictEqual(res.game.tableau[0], ['6H', '5S']);
    assert.strictEqual(res.game.freeCells[1], null);
    assert.strictEqual(res.game.moves, 2);

    // Geldige tableau-zet: rode 7 op zwarte 8
    res = doMove(user, gameId, { zone: 'tableau', index: 7 }, { zone: 'tableau', index: 4 });
    assert.strictEqual(res.ok, true);
    assert.deepStrictEqual(res.game.tableau[4], ['8S', '7H']);
    assert.deepStrictEqual(res.game.tableau[7], []);
    assert.strictEqual(res.game.moves, 3);

    // Aas naar de juiste foundation, daarna 2 op dezelfde foundation
    res = doMove(user, gameId, { zone: 'tableau', index: 1 }, { zone: 'foundation', index: 0 });
    assert.strictEqual(res.ok, true);
    assert.deepStrictEqual(res.game.foundations[0], ['AS']);
    assert.deepStrictEqual(res.game.tableau[1], []);
    assert.strictEqual(res.game.moves, 4);

    res = doMove(user, gameId, { zone: 'tableau', index: 2 }, { zone: 'foundation', index: 0 });
    assert.strictEqual(res.ok, true);
    assert.deepStrictEqual(res.game.foundations[0], ['AS', '2S']);
    assert.strictEqual(res.game.moves, 5);

    // Foundation als bron is niet toegestaan
    const foundationSource = expectInvalidMove(user, {
      game: gameId, from: { zone: 'foundation', index: 0 }, to: { zone: 'tableau', index: 1 }
    }, 'foundation als bron');
    assert.match(foundationSource.message, /thuisstapel/i);

    assert.deepStrictEqual(snapshot(freecell.getGame(user.id)), snapshot(res.game));
  });

  test('3. Supermove-capaciteit voor reeksen', () => {
    const user = makeUser('super-user', 'Super');
    const started = freecell.start(user);
    const gameId = started.game.id;

    // Ongeldige reeks (dezelfde kleur) wordt altijd geweigerd
    setBoard(user.id, makeBoard([
      ['7C', '6H', '5D'],
      ['8S'], ['2C'], ['2D'], ['2H'], ['2S'], ['3C'], ['3D']
    ]));
    const beforeBad = snapshot(freecell.getGame(user.id));
    let res = doMove(user, gameId, { zone: 'tableau', index: 0 }, { zone: 'tableau', index: 1 }, 3);
    assert.strictEqual(res.ok, false);
    assert.match(res.message, /reeks/i);
    assert.deepStrictEqual(snapshot(res.game), beforeBad);

    // N=0, E=0, niet-lege bestemming: capaciteit = (0+1)*2^0 = 1
    setBoard(user.id, makeBoard([
      ['3C', '9S', '8H', '7S'],
      ['10D'], ['3D'], ['3H'], ['3S'], ['4C'], ['4D'], ['4H']
    ], ['2C', '2D', '2H', '2S']));
    res = doMove(user, gameId, { zone: 'tableau', index: 0 }, { zone: 'tableau', index: 1 }, 3);
    assert.strictEqual(res.ok, false);
    assert.match(res.message, /reeks/i);
    assert.match(res.message, /1/);
    res = doMove(user, gameId, { zone: 'tableau', index: 0 }, { zone: 'tableau', index: 1 }, 2);
    assert.strictEqual(res.ok, false);

    // N=1, E=0, niet-lege bestemming: capaciteit = (1+1)*2^0 = 2
    setBoard(user.id, makeBoard([
      ['3C', '9S', '8H', '7S'],
      ['9C'], ['3D'], ['3H'], ['3S'], ['4C'], ['4D'], ['4H']
    ], ['2C', '2D', '2H', null]));
    res = doMove(user, gameId, { zone: 'tableau', index: 0 }, { zone: 'tableau', index: 1 }, 3);
    assert.strictEqual(res.ok, false);
    assert.match(res.message, /reeks/i);
    assert.match(res.message, /2/);
    res = doMove(user, gameId, { zone: 'tableau', index: 0 }, { zone: 'tableau', index: 1 }, 2);
    assert.strictEqual(res.ok, true);
    assert.deepStrictEqual(res.game.tableau[1], ['9C', '8H', '7S']);
    assert.deepStrictEqual(res.game.tableau[0], ['3C', '9S']);
    assert.strictEqual(res.game.moves, 1);

    // N=2, E=0, niet-lege bestemming: capaciteit = (2+1)*2^0 = 3
    setBoard(user.id, makeBoard([
      ['3C', '9S', '8H', '7S'],
      ['10D'], ['3D'], ['3H'], ['3S'], ['4C'], ['4D'], ['4H']
    ], ['2C', '2D', null, null]));
    res = doMove(user, gameId, { zone: 'tableau', index: 0 }, { zone: 'tableau', index: 1 }, 3);
    assert.strictEqual(res.ok, true);
    assert.deepStrictEqual(res.game.tableau[1], ['10D', '9S', '8H', '7S']);
    assert.deepStrictEqual(res.game.tableau[0], ['3C']);

    // N=0, E=1, niet-lege bestemming: capaciteit = (0+1)*2^1 = 2
    setBoard(user.id, makeBoard([
      ['9S', '8H', '7S'],
      ['9C'], ['2D'], ['2H'], ['2S'], ['3C'], ['3D'], []
    ], ['2C', '2D', '2H', '2S']));
    res = doMove(user, gameId, { zone: 'tableau', index: 0 }, { zone: 'tableau', index: 1 }, 3);
    assert.strictEqual(res.ok, false);
    assert.match(res.message, /reeks/i);
    assert.match(res.message, /2/);
    res = doMove(user, gameId, { zone: 'tableau', index: 0 }, { zone: 'tableau', index: 1 }, 2);
    assert.strictEqual(res.ok, true);
    assert.deepStrictEqual(res.game.tableau[1], ['9C', '8H', '7S']);
    assert.deepStrictEqual(res.game.tableau[0], ['9S']);

    // N=1, E=2, niet-lege bestemming: capaciteit = (1+1)*2^2 = 8
    setBoard(user.id, makeBoard([
      ['KS', 'QH', 'JC', '10D', '9S', '8H', '7C', '6D', '5S'],
      ['KC'], ['2C'], ['2D'], ['2H'], ['2S'], [], []
    ], ['3C', '3D', '3H', null]));
    res = doMove(user, gameId, { zone: 'tableau', index: 0 }, { zone: 'tableau', index: 1 }, 9);
    assert.strictEqual(res.ok, false);
    assert.match(res.message, /reeks/i);
    assert.match(res.message, /8/);
    res = doMove(user, gameId, { zone: 'tableau', index: 0 }, { zone: 'tableau', index: 1 }, 8);
    assert.strictEqual(res.ok, true);
    assert.deepStrictEqual(res.game.tableau[1], ['KC', 'QH', 'JC', '10D', '9S', '8H', '7C', '6D', '5S']);
    assert.deepStrictEqual(res.game.tableau[0], ['KS']);

    // Naar lege kolom, N=0, E=1: capaciteit = (0+1)*2^(1-1) = 1
    setBoard(user.id, makeBoard([
      ['9S', '8H', '7S'],
      ['2C'], ['2D'], ['2H'], ['2S'], ['3C'], ['3D'], []
    ], ['3H', '4C', '4D', '4H']));
    res = doMove(user, gameId, { zone: 'tableau', index: 0 }, { zone: 'tableau', index: 7 }, 2);
    assert.strictEqual(res.ok, false);
    assert.match(res.message, /reeks/i);
    assert.match(res.message, /1/);
    res = doMove(user, gameId, { zone: 'tableau', index: 0 }, { zone: 'tableau', index: 7 }, 1);
    assert.strictEqual(res.ok, true);
    assert.deepStrictEqual(res.game.tableau[7], ['7S']);
    assert.deepStrictEqual(res.game.tableau[0], ['9S', '8H']);

    // Naar lege kolom, N=0, E=2: capaciteit = (0+1)*2^(2-1) = 2
    setBoard(user.id, makeBoard([
      ['9S', '8H', '7S'],
      ['2C'], ['2D'], ['2H'], ['2S'], ['3C'], [], []
    ], ['3H', '4C', '4D', '4H']));
    res = doMove(user, gameId, { zone: 'tableau', index: 0 }, { zone: 'tableau', index: 6 }, 3);
    assert.strictEqual(res.ok, false);
    assert.match(res.message, /reeks/i);
    assert.match(res.message, /2/);
    res = doMove(user, gameId, { zone: 'tableau', index: 0 }, { zone: 'tableau', index: 6 }, 2);
    assert.strictEqual(res.ok, true);
    assert.deepStrictEqual(res.game.tableau[6], ['8H', '7S']);
    assert.deepStrictEqual(res.game.tableau[0], ['9S']);

    // Naar lege kolom, N=1, E=2: capaciteit = (1+1)*2^(2-1) = 4
    setBoard(user.id, makeBoard([
      ['9S', '8H', '7S', '6H', '5S'],
      ['2C'], ['2D'], ['2H'], ['2S'], [], [], ['3C']
    ], ['3H', '4C', '4D', null]));
    res = doMove(user, gameId, { zone: 'tableau', index: 0 }, { zone: 'tableau', index: 5 }, 5);
    assert.strictEqual(res.ok, false);
    assert.match(res.message, /reeks/i);
    assert.match(res.message, /4/);
    res = doMove(user, gameId, { zone: 'tableau', index: 0 }, { zone: 'tableau', index: 5 }, 4);
    assert.strictEqual(res.ok, true);
    assert.deepStrictEqual(res.game.tableau[5], ['8H', '7S', '6H', '5S']);
    assert.deepStrictEqual(res.game.tableau[0], ['9S']);
  });

  test('4. Undo herstelt bord en zetten, timer blijft gelijk', () => {
    const user = makeUser('undo-user', 'Undo');
    const started = freecell.start(user);
    const gameId = started.game.id;
    setBoard(user.id, makeBoard([
      ['6H', '5S'], [], ['AS'], ['2C'], ['2D'], ['2H'], ['2S'], ['3C']
    ]));

    const s0 = snapshot(freecell.getGame(user.id));
    assert.strictEqual(s0.canUndo, false);

    let res = doMove(user, gameId, { zone: 'tableau', index: 0 }, { zone: 'free', index: 0 });
    assert.strictEqual(res.ok, true);
    const s1 = snapshot(res.game);
    assert.strictEqual(s1.moves, 1);
    assert.strictEqual(s1.canUndo, true);
    assert.deepStrictEqual(snapshot(freecell.getGame(user.id)), s1);

    res = doMove(user, gameId, { zone: 'tableau', index: 2 }, { zone: 'foundation', index: 0 });
    assert.strictEqual(res.ok, true);
    const s2 = snapshot(res.game);
    assert.deepStrictEqual(s2.foundations[0], ['AS']);
    assert.strictEqual(s2.moves, 2);

    res = doMove(user, gameId, { zone: 'free', index: 0 }, { zone: 'tableau', index: 1 });
    assert.strictEqual(res.ok, true);
    const s3 = snapshot(res.game);
    assert.deepStrictEqual(s3.tableau[1], ['5S']);
    assert.strictEqual(s3.moves, 3);

    // Stap voor stap terug
    res = freecell.undo(user, gameId);
    assert.strictEqual(res.ok, true);
    assert.strictEqual(res.message, '');
    assert.deepStrictEqual(snapshot(res.game), s2);
    assert.strictEqual(res.game.canUndo, true);
    assert.strictEqual(res.game.startedAt, s0.startedAt);
    assert.deepStrictEqual(snapshot(freecell.getGame(user.id)), s2);

    res = freecell.undo(user, gameId);
    assert.strictEqual(res.ok, true);
    assert.deepStrictEqual(snapshot(res.game), s1);
    assert.strictEqual(res.game.canUndo, true);
    assert.strictEqual(res.game.startedAt, s0.startedAt);

    res = freecell.undo(user, gameId);
    assert.strictEqual(res.ok, true);
    assert.deepStrictEqual(snapshot(res.game), s0);
    assert.strictEqual(res.game.canUndo, false);
    assert.strictEqual(res.game.startedAt, s0.startedAt);

    // Geen history meer
    const beforeEmpty = snapshot(freecell.getGame(user.id));
    res = freecell.undo(user, gameId);
    assert.strictEqual(res.ok, false);
    assert.ok(res.message.length > 0);
    assert.deepStrictEqual(snapshot(res.game), beforeEmpty);
    assert.deepStrictEqual(snapshot(freecell.getGame(user.id)), beforeEmpty);

    // Verkeerd game-id
    res = freecell.undo(user, 'verkeerd-id');
    assert.strictEqual(res.ok, false);
    assert.strictEqual(res.message, 'Dit potje is niet meer actief.');
    assert.deepStrictEqual(snapshot(res.game), beforeEmpty);
    assert.deepStrictEqual(snapshot(freecell.getGame(user.id)), beforeEmpty);
  });

  test('5. Winnen, uitbetalen, verlies bij verlaten en geen dubbel verlies', () => {
    const user = makeUser('win-user', 'Winnaar');
    casino.addBalance(user.id, user.username, 100, 'test');
    assert.strictEqual(casino.getUserBalance(user.id), 100);

    const started = freecell.start(user);
    assert.strictEqual(started.ok, true);
    const gameId = started.game.id;
    const startedAt = Date.now() - 5000;
    setBoard(user.id, nearWinBoard(), { moves: 5, startedAt });

    const winBody = { game: gameId, from: { zone: 'free', index: 0 }, to: { zone: 'foundation', index: 3 } };
    const win = freecell.move(user, winBody);
    assert.strictEqual(win.ok, true);
    assert.strictEqual(win.message, '');
    assert.strictEqual(win.game, null);
    assert.strictEqual(win.result.won, true);
    assert.strictEqual(win.result.reward, 50);
    assert.strictEqual(win.result.number, started.game.number);
    assert.strictEqual(win.result.moves, 6);
    assert.ok(Number.isInteger(win.result.timeMs));
    assert.ok(win.result.timeMs >= 4000, `timeMs te klein: ${win.result.timeMs}`);

    assert.strictEqual(casino.getUserBalance(user.id), 150);
    assert.strictEqual(freecell.getGame(user.id), null);
    assert.strictEqual(getDatabase().prepare('SELECT 1 FROM freecell_games WHERE user_id = ?').get(user.id), undefined);

    let stats = freecell.getStats(user.id);
    assert.strictEqual(stats.gamesPlayed, 1);
    assert.strictEqual(stats.wins, 1);
    assert.strictEqual(stats.losses, 0);
    assert.strictEqual(stats.pointsEarned, 50);
    assert.strictEqual(stats.bestTimeMs, win.result.timeMs);
    assert.strictEqual(stats.bestMoves, 6);
    assert.strictEqual(stats.currentStreak, 1);
    assert.strictEqual(stats.bestStreak, 1);
    assert.strictEqual(typeof stats.lastPlayed, 'string');
    assert.ok(stats.lastPlayed.length > 0);

    // Herhaalde zet levert niets meer op
    const repeat = freecell.move(user, winBody);
    assert.strictEqual(repeat.ok, false);
    assert.strictEqual(repeat.message, 'Dit potje is niet meer actief.');
    assert.strictEqual(repeat.game, null);
    assert.strictEqual(casino.getUserBalance(user.id), 150);
    assert.deepStrictEqual(freecell.getStats(user.id), stats);

    // Nieuw potje na een afgerond potje telt niet als verlies
    const second = freecell.start(user);
    assert.strictEqual(second.ok, true);
    assert.strictEqual(second.game.moves, 0);
    stats = freecell.getStats(user.id);
    assert.strictEqual(stats.gamesPlayed, 1);
    assert.strictEqual(stats.losses, 0);

    // Eén zet doen en dan een nieuw potje starten = verlies
    const moveOne = doMove(user, second.game.id, { zone: 'tableau', index: 0 }, { zone: 'free', index: 0 });
    assert.strictEqual(moveOne.ok, true);
    assert.strictEqual(moveOne.game.moves, 1);

    const third = freecell.start(user);
    assert.strictEqual(third.ok, true);
    assert.strictEqual(third.game.moves, 0);
    stats = freecell.getStats(user.id);
    assert.strictEqual(stats.gamesPlayed, 2);
    assert.strictEqual(stats.wins, 1);
    assert.strictEqual(stats.losses, 1);
    assert.strictEqual(stats.pointsEarned, 50);
    assert.strictEqual(stats.bestTimeMs, win.result.timeMs);
    assert.strictEqual(stats.bestMoves, 6);
    assert.strictEqual(stats.currentStreak, 0);
    assert.strictEqual(stats.bestStreak, 1);

    // Twee keer achter elkaar een nieuw potje starten zonder zetten: geen extra verlies
    const fourth = freecell.start(user);
    assert.strictEqual(fourth.ok, true);
    const fifth = freecell.start(user);
    assert.strictEqual(fifth.ok, true);
    stats = freecell.getStats(user.id);
    assert.strictEqual(stats.gamesPlayed, 2);
    assert.strictEqual(stats.losses, 1);
    assert.strictEqual(stats.wins, 1);
    assert.strictEqual(stats.pointsEarned, 50);
    assert.strictEqual(stats.currentStreak, 0);
    assert.strictEqual(casino.getUserBalance(user.id), 150);
  });

  test('6. Meerdere gebruikers hebben gescheiden potjes en stats', () => {
    const alice = makeUser('multi-a', 'Alice');
    const bob = makeUser('multi-b', 'Bob');
    const gameA = freecell.start(alice).game;
    const gameB = freecell.start(bob).game;
    assert.ok(gameA && gameB);
    assert.notStrictEqual(gameA.id, gameB.id);

    const beforeA = snapshot(gameA);
    const beforeB = snapshot(gameB);

    // Zet van Alice raakt Bob niet
    let res = doMove(alice, gameA.id, { zone: 'tableau', index: 0 }, { zone: 'free', index: 0 });
    assert.strictEqual(res.ok, true);
    assert.strictEqual(res.game.moves, 1);
    assert.deepStrictEqual(snapshot(freecell.getGame(bob.id)), beforeB);

    const afterA = snapshot(freecell.getGame(alice.id));
    assert.notDeepStrictEqual(afterA, beforeA);

    // Bob kan Alice's game-id niet gebruiken
    res = doMove(bob, gameA.id, { zone: 'tableau', index: 0 }, { zone: 'free', index: 0 });
    assert.strictEqual(res.ok, false);
    assert.strictEqual(res.message, 'Dit potje is niet meer actief.');
    assert.deepStrictEqual(snapshot(res.game), beforeB);
    assert.deepStrictEqual(snapshot(freecell.getGame(alice.id)), afterA);

    // Bob wint, Alice houdt haar eigen potje en lege stats
    setBoard(bob.id, nearWinBoard(), { moves: 10, startedAt: Date.now() - 1000 });
    res = doMove(bob, gameB.id, { zone: 'free', index: 0 }, { zone: 'foundation', index: 3 });
    assert.strictEqual(res.ok, true);
    assert.strictEqual(res.result.won, true);
    assert.strictEqual(res.result.reward, 50);
    assert.strictEqual(freecell.getGame(bob.id), null);
    assert.strictEqual(casino.getUserBalance(bob.id), 50);

    const statsA = freecell.getStats(alice.id);
    const statsB = freecell.getStats(bob.id);
    assert.strictEqual(statsA.gamesPlayed, 0);
    assert.strictEqual(statsA.wins, 0);
    assert.strictEqual(statsA.pointsEarned, 0);
    assert.strictEqual(statsB.gamesPlayed, 1);
    assert.strictEqual(statsB.wins, 1);
    assert.strictEqual(statsB.pointsEarned, 50);
    assert.deepStrictEqual(snapshot(freecell.getGame(alice.id)), afterA);

    // Verkeerd game-id van undo bij Bob raakt Alice's potje niet
    res = freecell.undo(bob, gameA.id);
    assert.strictEqual(res.ok, false);
    assert.strictEqual(res.game, null);
    assert.deepStrictEqual(snapshot(freecell.getGame(alice.id)), afterA);
  });
} finally {
  try {
    closeDatabase();
  } catch (error) {
    console.error('Fout bij sluiten testdatabase:', error);
    failed++;
  }
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      fs.unlinkSync(dbPath + suffix);
    } catch (error) {
      if (error.code !== 'ENOENT') {
        console.error(`Opruimen mislukt voor ${dbPath + suffix}:`, error);
        failed++;
      }
    }
  }
}

console.log(`\n${passed} geslaagd, ${failed} mislukt`);
if (failed > 0) process.exitCode = 1;
