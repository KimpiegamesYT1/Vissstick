/** Tests voor de Snackmaster-serverlogica. Draaien: npm run test:snackmaster */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const dbPath = path.join(os.tmpdir(), `vissstick-snack-test-${process.pid}-${Date.now()}.db`);
process.env.VISSTICK_DB_PATH = dbPath;
const { getDatabase } = require('../database');
const casino = require('../modules/casino');
const sm = require('../modules/snackmaster');

// Eigen klok, zodat de tests niet echt hoeven te wachten
let now = Date.now();
Date.now = () => now;
const user = { id: 'u1', username: 'bakker' };
const trayFor = o => ({ items: Object.fromEntries(o.lines.map(l => [l.snack, l.qty])), toppings: [...o.toppings] });
let passed = 0;
function test(name, fn) { fn(); passed++; console.log(`ok - ${name}`); }

try {
  getDatabase();
  let stall;
  test('eerste klant bestelt 4 loempia\'s met zoet en zout en betaalt', () => {
    stall = sm.open(user).stall;
    const { order } = sm.next(user, stall);
    assert.deepStrictEqual(order.lines, [{ snack: 'loempia_kip', qty: 4 }]);
    assert.deepStrictEqual(order.toppings, ['zoet', 'zout']);
    const before = casino.getUserBalance(user.id);
    assert.strictEqual(sm.serve(user, { stall, order: order.id, ...trayFor(order), quality: 1 }).code, 'fast');
    now += 10000;
    const wrong = { ...trayFor(order), toppings: ['zoet'] };
    assert.strictEqual(sm.serve(user, { stall, order: order.id, ...wrong, quality: 1 }).code, 'wrong');
    assert.strictEqual(sm.serve(user, { stall, order: order.id, items: { loempia_kip: 3 }, toppings: ['zoet', 'zout'] }).code, 'wrong');
    assert.strictEqual(sm.serve(user, { stall, order: order.id }).code, 'wrong');
    const r = sm.serve(user, { stall, order: order.id, ...trayFor(order), quality: 1, burnt: 2 });
    assert.ok(r.ok);
    assert.strictEqual(r.price, 8);
    assert.strictEqual(r.tip, 3);
    assert.strictEqual(casino.getUserBalance(user.id), before + 11);
    assert.strictEqual(sm.serve(user, { stall, order: order.id, ...trayFor(order), quality: 1 }).code, 'gone', 'twee keer betalen kan niet');
    assert.strictEqual(sm.getStats(user.id).burnt, 2);
  });

  test('klanten komen niet sneller dan het tempo, ook niet na opnieuw openen', () => {
    now += sm.CALM.intervalMs;
    assert.ok(sm.next(user, stall).ok);
    assert.strictEqual(sm.next(user, stall).code, 'wait');
    sm.close(user, stall);
    assert.strictEqual(sm.next(user, stall).code, 'closed');
    stall = sm.open(user).stall;
    assert.strictEqual(sm.next(user, stall).code, 'wait');
  });

  test('klant loopt weg als het geduld op is', () => {
    now += sm.CALM.intervalMs;
    const { order } = sm.next(user, stall);
    now += order.patienceMs + sm.GRACE_MS + 1;
    assert.strictEqual(sm.serve(user, { stall, order: order.id, ...trayFor(order), quality: 1 }).code, 'gone');
    assert.strictEqual(sm.getStats(user.id).missed, 1);
  });

  test('bestellingen passen altijd bij het niveau en in het bakje', () => {
    for (let level = 1; level <= sm.MAX_LEVEL; level++) {
      const snacks = new Map(sm.SNACKS.map(s => [s.key, s]));
      const tops = new Map(sm.TOPPINGS.map(t => [t.key, t]));
      for (let i = 0; i < 400; i++) {
        const o = sm.makeOrder(level, false, i % 2 === 0);
        const total = o.lines.reduce((n, l) => n + l.qty, 0);
        assert.ok(total >= 1 && total <= sm.TRAY_SIZE);
        assert.ok(o.lines.every(l => l.qty >= 1 && snacks.get(l.snack).level <= level));
        assert.strictEqual(new Set(o.lines.map(l => l.snack)).size, o.lines.length);
        assert.ok(o.toppings.every(t => tops.get(t).level <= level));
      }
    }
  });

  test('niveaus lopen op met het aantal klanten', () => {
    assert.strictEqual(sm.levelFor(0), 1);
    assert.strictEqual(sm.levelFor(3), 2);
    assert.strictEqual(sm.levelFor(11), 3);
    assert.strictEqual(sm.levelFor(12), 4);
    assert.strictEqual(sm.levelFor(99999), sm.MAX_LEVEL);
  });

  test('bovengrens: verdiensten van een perfect script', () => {
    stall = sm.open(user).stall;
    const start = now, before = casino.getUserBalance(user.id);
    const queue = [];
    while (now - start < 3600000) {
      const r = sm.next(user, stall);
      if (r.ok) queue.push({ ...r.order, at: now });
      if (queue.length && now - queue[0].at > 7000) {
        const o = queue.shift();
        assert.ok(sm.serve(user, { stall, order: o.id, ...trayFor(o), quality: 1 }).ok);
      }
      now += 500;
    }
    const perHour = casino.getUserBalance(user.id) - before;
    console.log(`     perfect script: ${perHour} punten per uur, niveau ${sm.getStats(user.id).level}`);
    assert.ok(perHour < 7500);
  });
  console.log(`\n${passed} tests geslaagd`);
} finally {
  getDatabase().close();
  for (const ext of ['', '-wal', '-shm']) fs.rmSync(dbPath + ext, { force: true });
}
