/** Tests voor de Snackmaster-serverlogica. Draaien: npm run test:snackmaster */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const dbPath = path.join(os.tmpdir(), `vissstick-snack-test-${process.pid}-${Date.now()}.db`);
process.env.VISSTICK_DB_PATH = dbPath;
const Database = require('better-sqlite3');
const { getDatabase, initDatabase } = require('../database');
const casino = require('../modules/casino');
const sm = require('../modules/snackmaster');

// Eigen klok, zodat de tests niet echt hoeven te wachten
let now = Date.now();
Date.now = () => now;
const user = { id: 'u1', username: 'bakker' };
const trayFor = o => ({ items: Object.fromEntries(o.lines.map(l => [l.snack, l.qty])), toppings: [...o.toppings] });
let passed = 0;
/** Speler met een voorgeschiedenis en een open kraam */
let players = 0;
function player(served, floor = 1) {
  const u = { id: `p${++players}`, username: 'bakker' };
  casino.getOrCreateUser(u.id, u.username);
  if (served) getDatabase().prepare('INSERT INTO snackmaster_stats (user_id, username, customers_served, level_floor) VALUES (?, ?, ?, ?)').run(u.id, u.username, served, floor);
  return { u, stall: sm.open(u).stall };
}
const give = (p, o, extra) => sm.serve(p.u, { stall: p.stall, order: o.id, ...trayFor(o), quality: 1, ...extra });
/** Wacht (op de nepklok) tot de volgende klant er is */
function nextCustomer(p) {
  let r = sm.next(p.u, p.stall);
  if (r.code === 'wait') { now += r.retryMs; r = sm.next(p.u, p.stall); }
  assert.ok(r.ok, r.code);
  return r;
}
function test(name, fn) { fn(); passed++; console.log(`ok - ${name}`); }

try {
  getDatabase();
  let stall;
  test('eerste klant bestelt 4 loempia\'s met zoet en zout en betaalt', () => {
    stall = sm.open(user).stall;
    assert.deepStrictEqual(sm.next(user, 'x').code, 'closed');
    const { order } = sm.next(user, stall);
    assert.strictEqual(order.tutorial, true);
    assert.strictEqual(order.patienceMs, 300000);
    now += 60000;
    const full = sm.next(user, stall);
    assert.deepStrictEqual([full.code, full.retryMs], ['full', 1500], 'tijdens de uitleg komt er niemand bij');
    now -= 60000;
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
    const again = sm.serve(user, { stall, order: order.id, ...trayFor(order), quality: 1 });
    assert.deepStrictEqual([again.ok, again.repeated, again.points, again.streak], [true, true, 11, 1]);
    assert.strictEqual(casino.getUserBalance(user.id), before + 11, 'twee keer betalen kan niet');
    assert.deepStrictEqual(sm.getStats(user.id).book, { loempia_kip: 4 });
    assert.strictEqual(sm.getStats(user.id).burnt, 2);
  });

  test('klanten komen niet sneller dan het tempo, ook niet na opnieuw openen', () => {
    now += sm.paceFor(1, false).intervalMs;
    assert.ok(sm.next(user, stall).ok);
    assert.strictEqual(sm.next(user, stall).code, 'wait');
    sm.close(user, stall);
    assert.strictEqual(sm.next(user, stall).code, 'closed');
    stall = sm.open(user).stall;
    assert.strictEqual(sm.next(user, stall).code, 'wait');
  });

  test('klant loopt weg als het geduld op is', () => {
    const { order } = nextCustomer({ u: user, stall });
    assert.strictEqual(order.tutorial, undefined);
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
    assert.deepStrictEqual(Array.from({ length: 14 }, (_, i) => sm.servedForLevel(i + 1)), [0, 3, 14, 36, 68, 112, 169, 239, 323, 421, 533, 661, 804, 963]);
    assert.strictEqual(sm.levelFor(0), 1);
    assert.strictEqual(sm.levelFor(3), 2);
    assert.strictEqual(sm.levelFor(13), 2);
    assert.strictEqual(sm.levelFor(14), 3);
    assert.strictEqual(sm.levelFor(99999), sm.MAX_LEVEL);
    assert.strictEqual(sm.levelFor(20, 5), 5);
  });

  test('tempo per niveau', () => {
    assert.deepStrictEqual(sm.paceFor(1, false), { intervalMs: 19000, patienceMs: 160000, maxOpen: 2 });
    assert.deepStrictEqual(sm.paceFor(12, false), { intervalMs: 15000, patienceMs: 110000, maxOpen: 3 });
    assert.deepStrictEqual(sm.paceFor(14, true), { intervalMs: 8800, patienceMs: 80000, maxOpen: 4 });
    assert.deepStrictEqual([3, 4, 7, 8].map(l => sm.paceFor(l, true).maxOpen), [2, 3, 3, 4]);
    assert.deepStrictEqual([3, 4].map(l => sm.paceFor(l, false).maxOpen), [2, 3]);
  });

  test('nextInMs klopt precies, ook als de drukte wisselt', () => {
    // Zo gekozen dat er onderweg geen niveau bij komt (dat zou het tempo iets versnellen)
    for (const [served, ms] of [[3, 150000], [113, 600000], [2000, 600000]]) {
      const p = player(served), start = now;
      let rushes = 0;
      while (now - start < ms) {
        const r = sm.next(p.u, p.stall);
        assert.ok(r.ok, `niveau ${sm.getStats(p.u.id).level}: ${r.code}`);
        if (r.order.rush) rushes++;
        now += 8000;
        assert.ok(give(p, r.order).ok);
        now += r.nextInMs - 8000 - 1;
        assert.strictEqual(sm.next(p.u, p.stall).code, 'wait');
        now += 1;
      }
      assert.strictEqual(rushes > 0, served > 3, 'rush hour pas vanaf niveau 3');
    }
  });

  test('rush hour begint op niveau 3, na een volle rustperiode, en betaalt 1,5x', () => {
    const p = player(13);
    assert.deepStrictEqual(sm.next(p.u, p.stall).phase, { rush: false, leftMs: null, paused: false });
    now += 110000;    // zou anders midden in rush hour vallen
    const { order } = nextCustomer(p);
    now += 10000;
    const up = give(p, order);
    assert.ok(up.ok && up.levelUp);
    assert.deepStrictEqual(up.phase, { rush: false, leftMs: sm.CALM_MS, paused: false });
    now += sm.CALM_MS;
    const o = nextCustomer(p);
    assert.deepStrictEqual([o.phase.rush, o.phase.leftMs, o.order.rush], [true, sm.RUSH_MS, true]);
    now += 10000;
    assert.strictEqual(give(p, o.order).price, Math.round(sm.orderPrice(o.order.lines) * 1.5));
  });

  test('ease: na gemiste klanten rustiger, na geholpen klanten weer terug', () => {
    const p = player(5), base = sm.paceFor(2, false);
    for (const ease of [1.25, 1.5, 1.75, 1.8, 1.8]) {
      const { order } = nextCustomer(p);
      now += order.patienceMs + sm.GRACE_MS + 1;
      const r = sm.next(p.u, p.stall);
      assert.strictEqual(r.nextInMs, Math.round(base.intervalMs * ease));
      assert.strictEqual(r.order.patienceMs, Math.round(base.patienceMs * ease));
      now += 10000;
      // Alleen het missen telt hier: haal deze klant uit de rij zonder hem te helpen
      p.stall = sm.open(p.u).stall;
    }
    for (let i = 0; i < 8; i++) { const { order } = nextCustomer(p); now += 10000; assert.ok(give(p, order).ok); }
    const after = nextCustomer(p);
    assert.strictEqual(after.nextInMs, Math.round(base.intervalMs * 1.4));
    let last = after;
    for (let i = 0; i < 12; i++) { now += 10000; assert.ok(give(p, last.order).ok); last = nextCustomer(p); }
    const pace = sm.paceFor(sm.getStats(p.u.id).level, last.order.rush);
    assert.strictEqual(last.order.patienceMs, pace.patienceMs, 'niet sneller dan normaal');
  });

  test('pauze: geduld, drukte en klantentimer staan stil, en het levert niets op', () => {
    const p = player(2000), { order, nextInMs, phase } = nextCustomer(p);
    now += 5000;
    const on = sm.pause(p.u, p.stall, true);
    assert.deepStrictEqual(on.phase, { rush: false, leftMs: phase.leftMs - 5000, paused: true });
    now += 20 * 60000;
    assert.strictEqual(sm.next(p.u, p.stall).code, 'paused');
    assert.deepStrictEqual(sm.pause(p.u, p.stall, true).phase, on.phase, 'nog eens pauze verandert niets');
    now += 20 * 60000;
    assert.strictEqual(sm.pause(p.u, p.stall, false).phase.leftMs, phase.leftMs - 5000);
    assert.strictEqual(sm.pause(p.u, p.stall, false).phase.leftMs, phase.leftMs - 5000, 'nog eens hervatten schuift niet dubbel');
    assert.strictEqual(sm.next(p.u, p.stall).retryMs, nextInMs - 5000, 'geen klant cadeau');
    now += 5000;
    const r = give(p, order);
    assert.ok(r.ok);
    assert.strictEqual(r.tip, Math.round(sm.orderPrice(order.lines) * sm.TIP_RATE), 'pauze kost geen fooi');
    // Te snel blijft te snel, ook al staat de kraam lang op pauze
    const o2 = nextCustomer(p).order;
    sm.pause(p.u, p.stall, true); now += 60000;
    assert.strictEqual(give(p, o2).code, 'fast');
    sm.pause(p.u, p.stall, false);
    assert.strictEqual(give(p, o2).code, 'fast');
    // Een half uur niets gehoord: kraam weg
    sm.pause(p.u, p.stall, true); now += sm.MAX_IDLE_MS + 1;
    assert.strictEqual(sm.pause(p.u, p.stall, false).code, 'closed');
    assert.strictEqual(give(p, o2).code, 'closed');
  });

  test('pauze snel aan en uit: niet meer klanten per speeltijd, per echte tijd minder', () => {
    const count = toggle => {
      const p = player(2000), start = now; let n = 0;
      while (now - start < 1200000) {
        const r = sm.next(p.u, p.stall);
        if (r.ok) { n++; now += 10000; assert.ok(give(p, r.order).ok); }
        if (toggle) { sm.pause(p.u, p.stall, true); now += 250; sm.pause(p.u, p.stall, false); }
        now += 250;
      }
      return n;
    };
    const plain = count(false), toggled = count(true);
    assert.ok(toggled < plain, `${toggled} < ${plain}`);
  });

  test('de uitleg levert maar één keer iets op', () => {
    const p = player(0), start = casino.getUserBalance(p.u.id);
    let o;
    for (let i = 0; i < 5; i++) {
      p.stall = sm.open(p.u).stall;
      o = sm.next(p.u, p.stall).order;
      assert.ok(o.tutorial, 'opnieuw openen: meteen weer de uitleg');
      assert.strictEqual(sm.next(p.u, p.stall).code, 'full');
    }
    // Uitleg laten verlopen: dezelfde klant komt terug
    now += o.patienceMs + sm.GRACE_MS + 1;
    o = sm.next(p.u, p.stall).order;
    assert.ok(o.tutorial);
    now += 5000;
    assert.ok(give(p, o).ok);
    p.stall = sm.open(p.u).stall;
    assert.strictEqual(sm.next(p.u, p.stall).code, 'wait');
    assert.strictEqual(nextCustomer(p).order.tutorial, undefined);
    assert.strictEqual(casino.getUserBalance(p.u.id), start + 11);
  });

  test('meestersterren na het hoogste niveau', () => {
    assert.deepStrictEqual((({ stars, starFrom, starTo }) => [stars, starFrom, starTo])(sm.getStats(player(962).u.id)), [0, 0, null]);
    const p = player(963 + 148);
    assert.strictEqual(sm.getStats(p.u.id).starTo, 1113);
    for (const up of [false, true, false]) {
      const { order } = nextCustomer(p); now += 10000;
      assert.strictEqual(give(p, order).starUp, up);
    }
    const s = sm.getStats(p.u.id);
    assert.deepStrictEqual([s.stars, s.starFrom, s.starTo], [1, 1113, 1263]);
  });

  test('oude database: iedereen houdt zijn niveau, ook na een tweede start', () => {
    getDatabase().close();
    const old = new Database(dbPath);
    old.exec('ALTER TABLE snackmaster_stats DROP COLUMN level_floor; DROP TABLE snackmaster_book; DELETE FROM snackmaster_stats');
    const add = old.prepare("INSERT INTO snackmaster_stats (user_id, username, customers_served) VALUES (?, 'x', ?)");
    const oldLevel = n => { let l = 1; while (l < 14 && n >= sm.oldServedForLevel(l + 1)) l++; return l; };
    const all = [...Array.from({ length: 300 }, (_, i) => i), 962, 963, 5000];
    for (const n of all) add.run(`oud${n}`, n);
    old.close();
    initDatabase();
    const check = () => {
      for (const n of all) {
        const s = sm.getStats(`oud${n}`);
        assert.strictEqual(s.level, oldLevel(n), `${n} klanten`);
        assert.ok(s.levelFrom <= n && (s.levelTo === null || n < s.levelTo), `${n} klanten: ${s.levelFrom}-${s.levelTo}`);
        if (s.levelTo === null) assert.ok(s.starFrom <= n && n < s.starTo);
      }
    };
    check();
    // Verder spelen verandert de ondergrens niet; opnieuw starten ook niet
    getDatabase().prepare("UPDATE snackmaster_stats SET customers_served = 80 WHERE user_id = 'oud7'").run();
    getDatabase().close();
    initDatabase();
    const s = sm.getStats('oud7');
    assert.deepStrictEqual([s.level, s.levelFrom, s.levelTo], [5, 68, 112]);
    getDatabase().prepare("UPDATE snackmaster_stats SET customers_served = 7 WHERE user_id = 'oud7'").run();
    check();
  });

  /** Perfect script: vraagt een klant zodra het mag en geeft elk bakje zo snel als de server toelaat */
  function script(p, hours) {
    const start = now, before = casino.getUserBalance(p.u.id), queue = [];
    let ask = now;
    while (now - start < hours * 3600000) {
      if (now >= ask) {
        const r = sm.next(p.u, p.stall);
        if (r.ok) queue.push({ ...r.order, at: now + 3000 + 350 * r.order.lines.reduce((n, l) => n + l.qty, 0) });
        ask = now + (r.ok ? r.nextInMs : r.retryMs);
      }
      if (queue.length && now >= queue[0].at) assert.ok(give(p, queue.shift()).ok);
      now = Math.max(now + 1, Math.min(ask, queue.length ? queue[0].at : ask));
    }
    return Math.round((casino.getUserBalance(p.u.id) - before) / hours);
  }

  test('bovengrens: verdiensten van een perfect script op het hoogste niveau', () => {
    const perHour = script(player(2000), 40);   // lang, zodat toeval de test niet laat zakken
    console.log(`     perfect script: ${perHour} punten per uur`);
    assert.ok(perHour <= 6200);
  });

  test('niveau 14 is ook voor een perfect script niet binnen 3 uur te halen', () => {
    const p = player(0), perHour = script(p, 3), { level, served } = sm.getStats(p.u.id);
    console.log(`     na 3 uur: niveau ${level}, ${served} klanten, ${perHour} punten per uur`);
    assert.ok(level < 14);
  });
  console.log(`\n${passed} tests geslaagd`);
} finally {
  getDatabase().close();
  for (const ext of ['', '-wal', '-shm']) fs.rmSync(dbPath + ext, { force: true });
}
