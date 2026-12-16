/**
 * Tests voor de Baker's Game-serverlogica (modules/freecell.js).
 * Gebruikt een tijdelijke database via VISSTICK_DB_PATH en ruimt die daarna op.
 */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const dbPath = path.join(os.tmpdir(), `vissstick-bakers-test-${process.pid}-${Date.now()}.db`);
process.env.VISSTICK_DB_PATH = dbPath;

const { getDatabase, closeDatabase } = require('../database');
const casino = require('../modules/casino');
const freecell = require('../modules/freecell');
const { WINNABLE_SEEDS, WINNABLE_SEED_SET } = require('../modules/bakersDeals');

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
  return { tableau: columns, freeCells, foundations };
}

function setBoard(userId, board, options = {}) {
  const db = getDatabase();
  const row = db.prepare('SELECT user_id FROM freecell_games WHERE user_id = ?').get(userId);
  assert.ok(row, 'er moet een actief potje zijn');
  const state = { tableau: board.tableau, freeCells: board.freeCells, foundations: board.foundations };
  db.prepare(`
    UPDATE freecell_games
    SET state = ?, history = ?, redo = ?, moves = ?, started_at = COALESCE(?, started_at)
    WHERE user_id = ?
  `).run(
    JSON.stringify(state),
    JSON.stringify(options.history || []),
    JSON.stringify(options.redo || []),
    options.moves || 0,
    options.startedAt === undefined ? null : options.startedAt,
    userId
  );
}

function snapshot(game) {
  if (!game) return null;
  return structuredClone({
    id: game.id, number: game.number, mode: game.mode, winnable: game.winnable,
    tableau: game.tableau, freeCells: game.freeCells, foundations: game.foundations,
    moves: game.moves, canUndo: game.canUndo, canRedo: game.canRedo, startedAt: game.startedAt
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

function emptyColumns(count = 8) {
  return Array.from({ length: count }, () => []);
}

function nearWinBoard() {
  return makeBoard(
    emptyColumns(),
    ['KC', null, null, null],
    [fullFoundation('S'), fullFoundation('H'), fullFoundation('D'), fullFoundation('C').slice(0, 12)]
  );
}

try {
  test('1. Config, deterministische deals en standaard alleen winbare potjes', () => {
    assert.strictEqual(freecell.WIN_REWARD, 200);
    assert.strictEqual(freecell.HINT_COST, 50);
    assert.deepStrictEqual(freecell.getConfig(), {
      reward: 200, hintCost: 50, columns: 8, freeCells: 4, suits: ['S', 'H', 'D', 'C'],
      variant: 'bakers_game', winnableByDefault: true
    });
    assert.ok(WINNABLE_SEEDS.length >= 200);
    assert.ok(WINNABLE_SEED_SET.has(100001));

    // Deterministische schudding (ook gebruikt voor de offline dealverificatie)
    const deckA = freecell.shuffledDeck(100001);
    const deckB = freecell.shuffledDeck(100001);
    assert.deepStrictEqual(deckA, deckB);
    assert.strictEqual(deckA.length, 52);
    assert.strictEqual(new Set(deckA).size, 52);
    assert.strictEqual(deckA[0], 'AD');
    assert.strictEqual(deckA[1], 'JD');
    const dealA = freecell.initialDeal(100001);
    const dealB = freecell.initialDeal(100001);
    assert.deepStrictEqual(dealA, dealB);
    assert.deepStrictEqual(dealA.tableau.map(col => col.length), [7, 7, 7, 7, 6, 6, 6, 6]);
    assert.deepStrictEqual(dealA.freeCells, [null, null, null, null]);
    assert.deepStrictEqual(dealA.foundations, [[], [], [], []]);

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
    assert.strictEqual(game.mode, 'winnable');
    assert.strictEqual(game.winnable, true);
    assert.ok(WINNABLE_SEED_SET.has(game.number), 'standaardpotje moet een geverifieerd winbare seed zijn');
    assert.deepStrictEqual(game.tableau, freecell.initialDeal(game.number).tableau);
    assert.strictEqual(game.moves, 0);
    assert.strictEqual(game.canUndo, false);
    assert.strictEqual(game.canRedo, false);
    assert.ok(Number.isInteger(game.startedAt));
    assert.ok(game.elapsedMs >= 0);
    assert.strictEqual('history' in game, false);
    assert.strictEqual('redo' in game, false);
    const cards = game.tableau.flat();
    assert.strictEqual(cards.length, 52);
    assert.strictEqual(new Set(cards).size, 52);
    const expected = new Set();
    for (const suit of SUITS) for (const rank of RANKS) expected.add(`${rank}${suit}`);
    for (const card of cards) assert.ok(expected.has(card), `ongeldige kaart: ${card}`);

    // Seed-modus: dezelfde deal opnieuw (bijv. vanaf de winstmodal)
    const seeded = freecell.start(user, { mode: 'seed', seed: 100001 });
    assert.strictEqual(seeded.ok, true);
    assert.strictEqual(seeded.game.number, 100001);
    assert.strictEqual(seeded.game.mode, 'seed');
    assert.strictEqual(seeded.game.winnable, true);
    assert.deepStrictEqual(seeded.game.tableau, dealA.tableau);

    // Willekeurige modus
    const random = freecell.start(user, { mode: 'random' });
    assert.strictEqual(random.ok, true);
    assert.strictEqual(random.game.mode, 'random');
    assert.ok(Number.isInteger(random.game.number) && random.game.number >= 100000 && random.game.number <= 999999);
    assert.ok(random.game.winnable === true || random.game.winnable === null);

    // Ongeldige modi / seeds
    assert.strictEqual(freecell.start(user, { mode: 'onbekend' }).ok, false);
    assert.strictEqual(freecell.start(user, { mode: 'seed', seed: 0 }).ok, false);
    assert.strictEqual(freecell.start(user, { mode: 'seed', seed: 'abc' }).ok, false);
  });

  test('2. Baker\'s Game-regels: zelfde soort, aflopend, foundation en ongeldige zetten', () => {
    const user = makeUser('basis-user', 'Basis');
    const started = freecell.start(user, { mode: 'seed', seed: 100001 });
    const gameId = started.game.id;
    setBoard(user.id, makeBoard([
      ['6H', '5H'],
      ['7H'],
      ['AS'],
      ['2S'],
      ['7S'],
      ['6S'],
      ['10D', '9H'],
      ['KC']
    ], ['2H', null, null, null]));

    // Zelfde kleur maar andere soort is ongeldig in Baker's Game (5H op 6S)
    expectInvalidMove(user, {
      game: gameId, from: { zone: 'tableau', index: 0 }, to: { zone: 'tableau', index: 5 }
    }, 'andere soort');
    // Zelfde soort maar verkeerde volgorde (7H op 5H)
    expectInvalidMove(user, {
      game: gameId, from: { zone: 'tableau', index: 1 }, to: { zone: 'tableau', index: 0 }
    }, 'verkeerde volgorde');
    // Gemengde reeks (10D, 9H) mag niet als reeks verplaatst worden
    expectInvalidMove(user, {
      game: gameId, from: { zone: 'tableau', index: 6 }, to: { zone: 'tableau', index: 7 }, count: 2
    }, 'gemengde reeks');
    // Verkeerde foundation: verkeerde soort
    expectInvalidMove(user, {
      game: gameId, from: { zone: 'tableau', index: 2 }, to: { zone: 'foundation', index: 1 }
    }, 'verkeerde soort foundation');
    // Verkeerde foundation: 2S terwijl aas nog niet ligt
    expectInvalidMove(user, {
      game: gameId, from: { zone: 'tableau', index: 3 }, to: { zone: 'foundation', index: 0 }
    }, 'verkeerde rank foundation');
    // Niet-lege vrije cel
    expectInvalidMove(user, {
      game: gameId, from: { zone: 'tableau', index: 7 }, to: { zone: 'free', index: 0 }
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
      game: gameId, from: { zone: 'tableau', index: 7 }, to: { zone: 'tableau', index: 7 }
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

    // Geldige zelfde-soort reeks: 6H,5H op 7H
    let result = doMove(user, gameId, { zone: 'tableau', index: 0 }, { zone: 'tableau', index: 1 }, 2);
    assert.strictEqual(result.ok, true, result.message);
    assert.deepStrictEqual(result.game.tableau[0], []);
    assert.deepStrictEqual(result.game.tableau[1], ['7H', '6H', '5H']);
    assert.strictEqual(result.game.moves, 1);

    // Aas naar de juiste foundation
    result = doMove(user, gameId, { zone: 'tableau', index: 2 }, { zone: 'foundation', index: 0 });
    assert.strictEqual(result.ok, true, result.message);
    assert.deepStrictEqual(result.game.foundations[0], ['AS']);
    assert.deepStrictEqual(result.game.tableau[2], []);

    // 2S kan nu wel naar de foundation
    result = doMove(user, gameId, { zone: 'tableau', index: 3 }, { zone: 'foundation', index: 0 });
    assert.strictEqual(result.ok, true, result.message);
    assert.deepStrictEqual(result.game.foundations[0], ['AS', '2S']);

    // Kaart naar vrije cel en terug naar tableau (andere lege cel mag ook)
    result = doMove(user, gameId, { zone: 'tableau', index: 5 }, { zone: 'free', index: 1 });
    assert.strictEqual(result.ok, true, result.message);
    assert.strictEqual(result.game.freeCells[1], '6S');
    result = doMove(user, gameId, { zone: 'free', index: 1 }, { zone: 'free', index: 2 });
    assert.strictEqual(result.ok, true, result.message);
    assert.strictEqual(result.game.freeCells[1], null);
    assert.strictEqual(result.game.freeCells[2], '6S');
    result = doMove(user, gameId, { zone: 'free', index: 2 }, { zone: 'tableau', index: 4 });
    assert.strictEqual(result.ok, true, result.message);
    assert.deepStrictEqual(result.game.tableau[4], ['7S', '6S']);
  });

  test('3. Terugleggen vanaf basisstapel (worrying back) en vrije cellen', () => {
    const user = makeUser('foundation-user', 'Foundation');
    const gameId = freecell.start(user, { mode: 'seed', seed: 100001 }).game.id;
    setBoard(user.id, makeBoard([
      ['4S'],
      ['3H'],
      ['KS'],
      ['QH'],
      ['2C'], ['2D'], ['2H'], ['3C']
    ], [null, null, null, null], [
      ['AS', '2S', '3S'],
      [],
      [],
      []
    ]));

    // 3S van foundation naar 4S in kolom 0
    let result = doMove(user, gameId, { zone: 'foundation', index: 0 }, { zone: 'tableau', index: 0 });
    assert.strictEqual(result.ok, true, result.message);
    assert.deepStrictEqual(result.game.foundations[0], ['AS', '2S']);
    assert.deepStrictEqual(result.game.tableau[0], ['4S', '3S']);

    // 3S weer terug naar de foundation
    result = doMove(user, gameId, { zone: 'tableau', index: 0 }, { zone: 'foundation', index: 0 });
    assert.strictEqual(result.ok, true, result.message);
    assert.deepStrictEqual(result.game.foundations[0], ['AS', '2S', '3S']);

    // 3S van foundation naar vrije cel mag
    result = doMove(user, gameId, { zone: 'foundation', index: 0 }, { zone: 'free', index: 0 });
    assert.strictEqual(result.ok, true, result.message);
    assert.strictEqual(result.game.freeCells[0], '3S');

    // Foundation -> verkeerde soort mag niet (2S op 3H)
    expectInvalidMove(user, {
      game: gameId, from: { zone: 'foundation', index: 0 }, to: { zone: 'tableau', index: 1 }
    }, 'foundation naar verkeerde soort');

    // Foundation -> foundation mag niet
    expectInvalidMove(user, {
      game: gameId, from: { zone: 'foundation', index: 0 }, to: { zone: 'foundation', index: 1 }
    }, 'foundation naar foundation');
  });

  test('4. Supermove-capaciteit voor reeksen', () => {
    const user = makeUser('cap-user', 'Cap');
    const gameId = freecell.start(user, { mode: 'seed', seed: 100001 }).game.id;

    // N=0, E=0: naar een niet-lege kolom mag maar 1 kaart; reeks van 2 faalt
    const cols00 = [['8S', '7S'], ['9S'], ['2C'], ['2D'], ['2H'], ['2S'], ['3C'], ['3D']];
    setBoard(user.id, makeBoard(cols00.map(c => [...c]), ['4C', '4D', '4H', '4S']));
    expectInvalidMove(user, {
      game: gameId, from: { zone: 'tableau', index: 0 }, to: { zone: 'tableau', index: 1 }, count: 2
    }, 'N=0 E=0 reeks van 2');

    // N=1, E=0: reeks van 2 mag wel (capaciteit 2)
    setBoard(user.id, makeBoard(cols00.map(c => [...c]), ['4C', '4D', '4H', null]));
    let result = doMove(user, gameId, { zone: 'tableau', index: 0 }, { zone: 'tableau', index: 1 }, 2);
    assert.strictEqual(result.ok, true, result.message);
    assert.deepStrictEqual(result.game.tableau[1], ['9S', '8S', '7S']);

    // N=1, E=1 (kolom 7 leeg): naar niet-lege kolom mag 4 kaarten (capaciteit (1+1)*2 = 4)
    const oneFree = ['4C', '4D', '4H', null];
    const colsE1 = [['8S', '7S', '6S', '5S'], ['9S'], ['2C'], ['2D'], ['2H'], ['2S'], ['3C'], []];
    setBoard(user.id, makeBoard(colsE1.map(c => [...c]), [...oneFree]));
    result = doMove(user, gameId, { zone: 'tableau', index: 0 }, { zone: 'tableau', index: 1 }, 4);
    assert.strictEqual(result.ok, true, result.message);
    assert.deepStrictEqual(result.game.tableau[1], ['9S', '8S', '7S', '6S', '5S']);

    // Naar lege kolom: N=1, E=1 (alleen bestemming leeg) -> max (1+1)*2^0 = 2; 3 faalt, 2 mag
    setBoard(user.id, makeBoard(colsE1.map(c => [...c]), [...oneFree]));
    expectInvalidMove(user, {
      game: gameId, from: { zone: 'tableau', index: 0 }, to: { zone: 'tableau', index: 7 }, count: 3
    }, 'lege bestemming N=1 E=1 reeks van 3');
    result = doMove(user, gameId, { zone: 'tableau', index: 0 }, { zone: 'tableau', index: 7 }, 2);
    assert.strictEqual(result.ok, true, result.message);
    assert.deepStrictEqual(result.game.tableau[7], ['6S', '5S']);

    // N=1, E=2 (kolom 6 en 7 leeg): naar lege kolom max (1+1)*2^1 = 4; 3 mag
    const colsE2 = [['8S', '7S', '6S', '5S'], ['9S'], ['2C'], ['2D'], ['2H'], ['2S'], [], []];
    setBoard(user.id, makeBoard(colsE2.map(c => [...c]), [...oneFree]));
    result = doMove(user, gameId, { zone: 'tableau', index: 0 }, { zone: 'tableau', index: 7 }, 3);
    assert.strictEqual(result.ok, true, result.message);
    assert.deepStrictEqual(result.game.tableau[7], ['7S', '6S', '5S']);
  });

  test('5. Undo, redo en herstarten', () => {
    const user = makeUser('history-user', 'History');
    const started = freecell.start(user, { mode: 'seed', seed: 100001 });
    const gameId = started.game.id;
    setBoard(user.id, makeBoard([
      ['8S', '7S'], ['9S'], ['AS'], ['2H'], ['3C'], ['4D'], ['5H'], ['6C']
    ], [null, null, null, null]));

    // Zet 1: reeks 8S,7S van kolom 0 naar 9S in kolom 1
    let result = doMove(user, gameId, { zone: 'tableau', index: 0 }, { zone: 'tableau', index: 1 }, 2);
    assert.strictEqual(result.ok, true, result.message);
    assert.strictEqual(result.game.moves, 1);
    assert.strictEqual(result.game.canUndo, true);
    assert.strictEqual(result.game.canRedo, false);

    // Undo
    result = freecell.undo(user, gameId);
    assert.strictEqual(result.ok, true, result.message);
    assert.deepStrictEqual(result.game.tableau[0], ['8S', '7S']);
    assert.deepStrictEqual(result.game.tableau[1], ['9S']);
    assert.strictEqual(result.game.moves, 0);
    assert.strictEqual(result.game.canUndo, false);
    assert.strictEqual(result.game.canRedo, true);

    // Undo zonder history faalt
    const undoFail = freecell.undo(user, gameId);
    assert.strictEqual(undoFail.ok, false);
    assert.ok(undoFail.message.length > 0);

    // Redo
    result = freecell.redo(user, gameId);
    assert.strictEqual(result.ok, true, result.message);
    assert.deepStrictEqual(result.game.tableau[0], []);
    assert.deepStrictEqual(result.game.tableau[1], ['9S', '8S', '7S']);
    assert.strictEqual(result.game.moves, 1);
    assert.strictEqual(result.game.canUndo, true);
    assert.strictEqual(result.game.canRedo, false);

    // Redo zonder redo-stack faalt
    assert.strictEqual(freecell.redo(user, gameId).ok, false);

    // Nieuwe zet na undo wist redo
    result = freecell.undo(user, gameId);
    assert.strictEqual(result.ok, true);
    result = doMove(user, gameId, { zone: 'tableau', index: 2 }, { zone: 'foundation', index: 0 });
    assert.strictEqual(result.ok, true, result.message);
    assert.strictEqual(result.game.canRedo, false);
    assert.strictEqual(freecell.redo(user, gameId).ok, false);

    // Fout game-id bij undo/redo/restart
    assert.strictEqual(freecell.undo(user, 'verkeerd').ok, false);
    assert.strictEqual(freecell.redo(user, 'verkeerd').ok, false);
    assert.strictEqual(freecell.restart(user, 'verkeerd').ok, false);

    // Herstarten: zelfde deal, nieuwe id, teller en timer op nul, geen verlies
    const beforeRestart = snapshot(freecell.getGame(user.id));
    const restart = freecell.restart(user, gameId);
    assert.strictEqual(restart.ok, true, restart.message);
    assert.strictEqual(restart.game.number, 100001);
    assert.notStrictEqual(restart.game.id, gameId);
    assert.strictEqual(restart.game.moves, 0);
    assert.strictEqual(restart.game.canUndo, false);
    assert.strictEqual(restart.game.canRedo, false);
    assert.deepStrictEqual(restart.game.tableau, initialTableau(100001));
    assert.ok(restart.game.startedAt >= beforeRestart.startedAt);
    const stats = freecell.getStats(user.id);
    assert.strictEqual(stats.gamesPlayed, 0);
    assert.strictEqual(stats.losses, 0);
  });

  test('6. Winst: +200 punten, stats, geen dubbele uitbetaling; verlaten potje telt als verlies', () => {
    const user = makeUser('win-user', 'Winner');
    const started = freecell.start(user, { mode: 'seed', seed: 100001 });
    const game = started.game;
    setBoard(user.id, nearWinBoard(), { moves: 51, startedAt: Date.now() - 2500 });

    const won = doMove(user, game.id, { zone: 'free', index: 0 }, { zone: 'foundation', index: 3 });
    assert.strictEqual(won.ok, true, won.message);
    assert.strictEqual(won.game, null);
    assert.strictEqual(won.result.won, true);
    assert.strictEqual(won.result.reward, 200);
    assert.strictEqual(won.result.number, 100001);
    assert.strictEqual(won.result.moves, 52);
    assert.ok(won.result.timeMs >= 2000);
    assert.strictEqual(casino.getUserBalance(user.id), 200);
    assert.strictEqual(freecell.getGame(user.id), null);
    assert.strictEqual(getDatabase().prepare('SELECT COUNT(*) AS n FROM freecell_games WHERE user_id = ?').get(user.id).n, 0);

    let stats = freecell.getStats(user.id);
    assert.strictEqual(stats.wins, 1);
    assert.strictEqual(stats.gamesPlayed, 1);
    assert.strictEqual(stats.losses, 0);
    assert.strictEqual(stats.pointsEarned, 200);
    assert.strictEqual(stats.bestMoves, 52);
    assert.ok(stats.bestTimeMs >= 2000);
    assert.strictEqual(stats.currentStreak, 1);
    assert.strictEqual(stats.bestStreak, 1);

    // Herhaalde winnende zet na verwijderd potje: geen extra punten
    const repeat = doMove(user, game.id, { zone: 'free', index: 0 }, { zone: 'foundation', index: 3 });
    assert.strictEqual(repeat.ok, false);
    assert.strictEqual(casino.getUserBalance(user.id), 200);
    stats = freecell.getStats(user.id);
    assert.strictEqual(stats.wins, 1);
    assert.strictEqual(stats.pointsEarned, 200);

    // Nieuw potje, 1 zet, dan verlaten -> verlies
    const next = freecell.start(user, { mode: 'seed', seed: 100002 });
    setBoard(user.id, makeBoard([
      ['8S', '7S'], ['9S'], ['2C'], ['2D'], ['3C'], ['4D'], ['5H'], ['6C']
    ]));
    let res = doMove(user, next.game.id, { zone: 'tableau', index: 0 }, { zone: 'tableau', index: 1 }, 2);
    assert.strictEqual(res.ok, true, res.message);
    const replaced = freecell.start(user, { mode: 'seed', seed: 100003 });
    assert.strictEqual(replaced.ok, true);
    stats = freecell.getStats(user.id);
    assert.strictEqual(stats.gamesPlayed, 2);
    assert.strictEqual(stats.losses, 1);
    assert.strictEqual(stats.wins, 1);
    assert.strictEqual(stats.currentStreak, 0);
    assert.strictEqual(stats.bestStreak, 1);

    // Twee keer achter elkaar een nieuw potje zonder zetten: geen extra verlies
    freecell.start(user, { mode: 'seed', seed: 100004 });
    freecell.start(user, { mode: 'seed', seed: 100005 });
    stats = freecell.getStats(user.id);
    assert.strictEqual(stats.gamesPlayed, 2);
    assert.strictEqual(stats.losses, 1);
  });

  test('7. Meerdere gebruikers hebben gescheiden potjes en stats', () => {
    const a = makeUser('multi-a', 'A');
    const b = makeUser('multi-b', 'B');
    const ga = freecell.start(a, { mode: 'seed', seed: 100001 }).game;
    const gb = freecell.start(b, { mode: 'seed', seed: 100002 }).game;
    assert.notStrictEqual(ga.id, gb.id);
    assert.notStrictEqual(ga.number, gb.number);
    setBoard(a.id, makeBoard([['AS'], ['2S'], ['3S'], ['4S'], ['5S'], ['6S'], ['7S'], ['8S']]));
    setBoard(b.id, makeBoard([['AS'], ['2S'], ['3S'], ['4S'], ['5S'], ['6S'], ['7S'], ['8S']]));
    let res = doMove(a, ga.id, { zone: 'tableau', index: 0 }, { zone: 'foundation', index: 0 });
    assert.strictEqual(res.ok, true);
    assert.strictEqual(freecell.getGame(a.id).moves, 1);
    assert.strictEqual(freecell.getGame(b.id).moves, 0);
    assert.strictEqual(freecell.getStats(a.id).gamesPlayed, 0);
    assert.strictEqual(freecell.getStats(b.id).gamesPlayed, 0);
    // Verkeerd game-id van andere gebruiker
    assert.strictEqual(doMove(b, ga.id, { zone: 'tableau', index: 1 }, { zone: 'foundation', index: 0 }).ok, false);
  });

  test('8. Hint kost 50 punten, leidt naar winst en is gratis bij een verloren stand', () => {
    const { solve } = require('../modules/bakersSolver');
    const user = makeUser('hint-user', 'Hinter');
    const started = freecell.start(user, { mode: 'seed', seed: 100001 });
    const gameId = started.game.id;

    // Te weinig punten: geen hint, niets afgeschreven
    let res = freecell.hint(user, gameId);
    assert.strictEqual(res.ok, false);
    assert.strictEqual(casino.getUserBalance(user.id), 0);

    casino.addBalance(user.id, user.username, 120, 'test');
    res = freecell.hint(user, gameId);
    assert.strictEqual(res.ok, true, res.message);
    assert.strictEqual(res.cost, 50);
    assert.strictEqual(res.solvable, true);
    assert.strictEqual(casino.getUserBalance(user.id), 70);
    // De hint is een geldige zet
    const move = doMove(user, gameId, res.hint.from, res.hint.to, 1);
    assert.strictEqual(move.ok, true, move.message);
    // ... en het potje blijft winbaar
    assert.strictEqual(solve(freecell.getGame(user.id)).status, 'solved');

    // Verkeerd game-id
    assert.strictEqual(freecell.hint(user, 'nope').ok, false);
    assert.strictEqual(casino.getUserBalance(user.id), 70);

    // Verloren stand: alle cellen vol, niets past -> gratis melding, geen zet
    setBoard(user.id, makeBoard(
      [['AS', '5S'], ['AH', '5H'], ['AD', '5D'], ['AC', '5C'], ['2S', '7S'], ['2H', '7H'], ['2D', '7D'], ['2C', '7C']],
      ['9S', '9H', '9D', '9C']
    ));
    res = freecell.hint(user, freecell.getGame(user.id).id);
    assert.strictEqual(res.ok, true);
    assert.strictEqual(res.hint, null);
    assert.strictEqual(res.cost, 0);
    assert.strictEqual(casino.getUserBalance(user.id), 70);
  });

  test('9. Oplosser lost alle winbare deals op met geldige zetten (steekproef)', () => {
    const { solve } = require('../modules/bakersSolver');
    for (const seed of WINNABLE_SEEDS.slice(0, 25)) {
      const result = solve(freecell.initialDeal(seed));
      assert.strictEqual(result.status, 'solved', `seed ${seed}`);
      const user = makeUser(`solve-${seed}`);
      const g = freecell.start(user, { mode: 'seed', seed }).game;
      let last;
      for (const m of result.moves) {
        last = doMove(user, g.id, m.from, m.to, 1);
        assert.strictEqual(last.ok, true, `seed ${seed}: ${last.message}`);
      }
      assert.strictEqual(last.result && last.result.won, true, `seed ${seed} niet gewonnen`);
    }
  });
} finally {
  closeDatabase();
  for (const suffix of ['', '-wal', '-shm']) {
    try { fs.unlinkSync(dbPath + suffix); } catch { /* bestand bestaat niet */ }
  }
}

if (failed > 0) {
  console.error(`\n${failed} mislukt, ${passed} geslaagd`);
  process.exit(1);
}
console.log(`\n${passed} geslaagd, 0 mislukt`);

function initialTableau(seed) {
  return freecell.initialDeal(seed).tableau;
}
