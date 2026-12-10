// Gerichte test voor Zuivering (Purge): server-deel + browser-deel.
//   node scripts/disasters/test-zuivering.js
// - de drempel: de helft naar beneden afgerond (2 -> 1, 3 -> 1, 4 -> 2, 5 -> 2 doden), en stoppen bij de helft;
// - een geldige raak: alleen het doelwit krijgt het schadebericht (schade 6, cause 'zuivering');
// - ongeldige raken (zichzelf, te ver, onbekend, dood, geen string) en cooldown;
// - rommelberichten laten de server niet vallen (zoals de online-test fuzzt);
// - bijEinde: de drempel niet gehaald -> iedereen doodt (oorzaak 'zuivering'), wel gehaald -> niemand extra;
// - het browser-deel: pvp registreren/weghalen, alleen de eigen browser past de schade toe, balk en 'klaar';
// - alle berichten zijn gewone JSON.
const assert = require('assert');
const { maakServer, ZUIVERING, id } = require('../../web/disasters/js/rampen/server/zuivering.js');
const { zuivering } = require('../../web/disasters/js/rampen/zuivering.js');

let fouten = 0;
const eis = (naam, ok, uitleg = '') => {
  console.log(`  ${ok ? 'ok  ' : 'FOUT'} ${naam}${ok || !uitleg ? '' : ` — ${uitleg}`}`);
  if (!ok) fouten++;
};
const check = (naam, fn) => {
  try { fn(); eis(naam, true); } catch (e) { eis(naam, false, e.message); }
};

// Gewone JSON? (geen undefined, NaN, Map, Set, typed array, functie, ...)
function jsonFout(v, pad = 'bericht', diepte = 0) {
  if (diepte > 10) return `${pad}: te diep`;
  if (v === undefined) return `${pad}: undefined`;
  if (typeof v === 'function' || typeof v === 'symbol' || typeof v === 'bigint') return `${pad}: ${typeof v}`;
  if (typeof v === 'number') return Number.isFinite(v) ? null : `${pad}: ${v}`;
  if (v === null || typeof v !== 'object') return null;
  if (ArrayBuffer.isView(v) || v instanceof Map || v instanceof Set || v instanceof Date) return `${pad}: ${v.constructor.name}`;
  if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) { const f = jsonFout(v[i], `${pad}[${i}]`, diepte + 1); if (f) return f; } return null; }
  if (Object.getPrototypeOf(v) !== Object.prototype && Object.getPrototypeOf(v) !== null) return `${pad}: ${v.constructor?.name}`;
  for (const k of Object.keys(v)) { const f = jsonFout(v[k], `${pad}.${k}`, diepte + 1); if (f) return f; }
  return null;
}

// Nep-server-ctx met levende spelers (dezelfde vorm als sctx in modules/disasters/rampen.js).
function harnas(n) {
  const h = {
    spelers: [],
    zend: [],
    naar: [],
    dood: [],       // alleen wat sctx.dood deed (dus de bijEinde-haak)
    haak: null,
  };
  for (let i = 0; i < n; i++) {
    h.spelers.push({ id: `p${i}`, naam: `P${i}`, levend: true,
      pos: { x: i === 0 ? 0 : i === 1 ? 2 : 100, y: 0, z: 0 } });   // p0 en p1 dichtbij, de rest ver weg
  }
  const bewaar = m => {
    const f = jsonFout(m);
    if (f) throw new Error(`bericht is geen gewone JSON: ${f}`);
    return m;
  };
  h.sctx = {
    tps: 20,
    random: () => 0.5,
    spelers: () => h.spelers.filter(s => s.levend),
    zend: m => h.zend.push(bewaar(m)),
    zendNaar: (spelerId, m) => h.naar.push([spelerId, bewaar(m)]),
    dood: (spelerId, oorzaak) => {
      const sp = h.spelers.find(s => s.id === spelerId);
      if (!sp || !sp.levend) return false;
      sp.levend = false;
      h.dood.push([spelerId, oorzaak]);
      return true;
    },
    bijEinde: fn => { h.haak = fn; },
  };
  return h;
}
const start = h => { const srv = maakServer(), s = {}; srv.start(h.sctx, s); return { srv, s }; };
const sterf = (h, nr = 0) => { const levend = h.spelers.filter(s => s.levend); levend[nr].levend = false; };

console.log('Zuivering (Purge)');

check('id, schade en cooldown', () => {
  assert.strictEqual(id, 'zuivering');
  assert.strictEqual(ZUIVERING.schade, 6);       // 3 hartjes
  assert.strictEqual(ZUIVERING.cooldown, 500);   // ms
});

// ---------- 1. De drempel: de helft naar beneden afgerond ----------
for (const n of [2, 3, 4, 5]) {
  const dr = Math.floor(n / 2);
  check(`drempel bij ${n} spelers: ${dr} dode(n)`, () => {
    const h = harnas(n);
    const { srv, s } = start(h);
    assert.deepStrictEqual(h.zend[0], { aan: true, levend: n, begin: n, doden: 0 });
    assert.strictEqual(typeof h.haak, 'function');
    for (let d = 1; d < dr; d++) {
      sterf(h);
      assert.notStrictEqual(srv.tick(h.sctx, s), 'klaar');   // nog niet genoeg
      assert.strictEqual(s.doden, d);
      assert.deepStrictEqual(h.zend[h.zend.length - 1], { aan: true, levend: n - d, begin: n, doden: d });
    }
    sterf(h);
    assert.strictEqual(srv.tick(h.sctx, s), 'klaar');        // de helft is geweest
    assert.deepStrictEqual(h.zend[h.zend.length - 1], { aan: false, levend: n - dr, begin: n, doden: dr });
    assert.strictEqual(s.aan, false);
    // Na het stoppen tikt hij niet door en stuurt hij niets meer.
    const aantal = h.zend.length;
    assert.strictEqual(srv.tick(h.sctx, s), 'klaar');
    assert.strictEqual(h.zend.length, aantal);
  });
}

for (const n of [0, 1]) {
  check(`met ${n} speler(s) meteen uit (geen PvP)`, () => {
    const h = harnas(n);
    const { srv, s } = start(h);
    assert.strictEqual(s.aan, false);
    assert.deepStrictEqual(h.zend[0], { aan: false, levend: n, begin: n, doden: 0 });
    assert.strictEqual(h.haak, null);           // geen einde-haak zonder PvP
    assert.strictEqual(srv.tick(h.sctx, s), 'klaar');
  });
}

check('toestand() voor laatkomers', () => {
  const h = harnas(5);
  const { srv, s } = start(h);
  assert.deepStrictEqual(srv.toestand(h.sctx, s), { aan: true, levend: 5, begin: 5, doden: 0 });
  sterf(h);
  srv.tick(h.sctx, s);
  assert.deepStrictEqual(srv.toestand(h.sctx, s), { aan: true, levend: 4, begin: 5, doden: 1 });
});

// ---------- 2. Raak: alleen het doelwit, na controle en cooldown ----------
check('geldige raak: schadebericht alleen naar het doelwit', () => {
  const h = harnas(3);
  const { srv, s } = start(h);
  h.zend.length = 0; h.naar.length = 0;
  srv.ontvang(h.sctx, s, 'p0', { soort: 'raak', doel: 'p1' });
  assert.deepStrictEqual(h.naar, [['p1', { soort: 'geraakt', doel: 'p1', door: 'p0', schade: 6, van: [0, 0, 0] }]]);
  assert.strictEqual(h.zend.length, 0);       // niet naar iedereen
  assert.strictEqual(h.naar[0][0], 'p1');     // precies het doelwit
});

check('cooldown: 500 ms per aanvaller', () => {
  const h = harnas(3);
  const { srv, s } = start(h);
  h.zend.length = 0; h.naar.length = 0;
  s.cooldowns.clear();
  s.cooldowns.set('p0', Date.now());           // net geslagen
  srv.ontvang(h.sctx, s, 'p0', { soort: 'raak', doel: 'p1' });
  assert.strictEqual(h.naar.length, 0);
  s.cooldowns.set('p0', Date.now() - ZUIVERING.cooldown - 1);
  srv.ontvang(h.sctx, s, 'p0', { soort: 'raak', doel: 'p1' });
  assert.strictEqual(h.naar.length, 1);
  // Een andere aanvaller heeft zijn eigen cooldown (p1 slaat p0).
  s.cooldowns.clear();
  srv.ontvang(h.sctx, s, 'p1', { soort: 'raak', doel: 'p0' });
  assert.strictEqual(h.naar.length, 2);
  assert.strictEqual(h.naar[1][0], 'p0');
});

check('ongeldige raken worden genegeerd', () => {
  const h = harnas(3);
  const { srv, s } = start(h);
  h.zend.length = 0; h.naar.length = 0;
  const probeer = (wie, b) => { srv.ontvang(h.sctx, s, wie, b); assert.strictEqual(h.naar.length, 0); };
  s.cooldowns.clear(); probeer('p0', { soort: 'raak', doel: 'p0' });   // zichzelf
  s.cooldowns.clear(); probeer('p0', { soort: 'raak', doel: 'p2' });   // te ver (100 blokken)
  s.cooldowns.clear(); probeer('p0', { soort: 'raak', doel: 'p9' });   // onbekend
  s.cooldowns.clear(); probeer('p9', { soort: 'raak', doel: 'p1' });   // onbekende aanvaller
  s.cooldowns.clear(); probeer('p0', { soort: 'raak', doel: 42 });     // geen string
  s.cooldowns.clear(); probeer('p0', { soort: 'raak', doel: null });
  s.cooldowns.clear(); probeer('p0', { soort: 'raak', doel: {} });
  s.cooldowns.clear(); probeer('p0', { soort: 'raak' });               // geen doel
  s.cooldowns.clear(); probeer('p0', { soort: 'geraakt', doel: 'p1' }); // verkeerd soort

  // Dode aanvaller en dood doelwit (de server-ctx hoort alleen levenden te geven; de hulp controleert het ook).
  h.spelers[0].levend = false;
  s.cooldowns.clear(); srv.ontvang(h.sctx, s, 'p0', { soort: 'raak', doel: 'p1' });
  assert.strictEqual(h.naar.length, 0);
  h.spelers[0].levend = true;
  h.spelers[1].levend = false;
  const echteSpelers = h.sctx.spelers;
  h.sctx.spelers = () => h.spelers;            // ook de dode in de lijst, om de levend-check te testen
  s.cooldowns.clear(); srv.ontvang(h.sctx, s, 'p0', { soort: 'raak', doel: 'p1' });
  h.sctx.spelers = echteSpelers;
  h.spelers[1].levend = true;
  assert.strictEqual(h.naar.length, 0);
});

check('na het stoppen doet een raak niets meer', () => {
  const h = harnas(3);
  const { srv, s } = start(h);
  srv.stop(h.sctx, s);
  s.cooldowns.clear();
  h.naar.length = 0;
  srv.ontvang(h.sctx, s, 'p0', { soort: 'raak', doel: 'p1' });
  assert.strictEqual(h.naar.length, 0);
});

check('rommelberichten gooien niet (fuzz)', () => {
  const h = harnas(3);
  const { srv, s } = start(h);
  h.zend.length = 0; h.naar.length = 0;
  const rommel = [null, undefined, 0, 1, '', 'raak', true, false, [], [1, 2], {},
    { soort: 'raak' }, { soort: 'raak', doel: null }, { soort: 'raak', doel: 42 },
    { soort: 'raak', doel: {} }, { soort: 'raak', doel: [] }, { soort: 'raak', doel: '' },
    { soort: 'raak', doel: 'p9' }, { soort: 'geraakt', doel: 'p1' }, { soort: null, doel: 'p1' },
    { doel: 'p1' }, { soort: 'raak', doel: { id: 'p1' } }];
  for (const wie of ['p0', 'p1', 'p9', '', null]) {
    for (const b of rommel) {
      s.cooldowns?.clear?.();
      assert.doesNotThrow(() => srv.ontvang(h.sctx, s, wie, b));
    }
  }
  assert.strictEqual(h.naar.length, 0);
  assert.strictEqual(h.zend.length, 0);
  // Een bericht met een __proto__-sleutel is gewoon JSON en mag (als raak) werken, zonder fout.
  s.cooldowns.clear();
  assert.doesNotThrow(() => srv.ontvang(h.sctx, s, 'p0', JSON.parse('{"__proto__":{"x":1},"soort":"raak","doel":"p1"}')));
});

// ---------- 3. bijEinde: de drempel niet gehaald -> iedereen dood ----------
check('bijEinde onder de drempel: iedereen sterft (oorzaak zuivering)', () => {
  const h = harnas(5);
  start(h);
  assert.strictEqual(typeof h.haak, 'function');
  sterf(h);                                    // 1 dood, drempel is 2
  h.haak();
  assert.strictEqual(h.spelers.filter(s => s.levend).length, 0);
  assert.strictEqual(h.dood.length, 4);
  assert.ok(h.dood.every(([, oorzaak]) => oorzaak === 'zuivering'));
  assert.deepStrictEqual(h.dood.map(([wie]) => wie).sort(), ['p1', 'p2', 'p3', 'p4']);
});

check('bijEinde met de drempel gehaald: niemand extra dood', () => {
  const h = harnas(5);
  const { s } = start(h);
  h.sctx.dood('p0', 'test'); h.sctx.dood('p1', 'test');   // 2 doden = de helft van 5
  assert.strictEqual(s.aan, true);             // de tick heeft dit nog niet gezien
  h.haak();                                    // de haak telt opnieuw: de drempel is gehaald
  assert.strictEqual(h.spelers.filter(s2 => s2.levend).length, 3);
  assert.strictEqual(h.dood.length, 2);        // alleen de twee testdoden
  assert.ok(h.dood.every(([, oorzaak]) => oorzaak === 'test'));
});

check('bijEinde na een gewone stop: niemand dood', () => {
  const h = harnas(5);
  const { srv, s } = start(h);
  srv.stop(h.sctx, s);                         // bijv. via het menu; de basis haalt de haak weg
  sterf(h);
  h.haak();                                    // de oude haak mag niets meer doen
  assert.strictEqual(h.spelers.filter(s2 => s2.levend).length, 4);
  assert.strictEqual(h.dood.length, 0);
});

// ---------- 4. Browser-deel ----------
check('browser: pvp aanmelden, schade alleen bij het doelwit, balk en klaar', () => {
  const calls = { pvp: [], weg: [], server: [], melding: [], message: [], damage: [] };
  let pvpFn = null;
  const p = { damage: (hp, oorzaak) => { calls.damage.push([hp, oorzaak]); return hp; } };
  const ctx = {
    tps: 20,
    player: () => p,
    ikId: () => 'b',
    pvp: {
      registreer: (rid, fn) => { calls.pvp.push(rid); pvpFn = fn; },
      weg: rid => { calls.weg.push(rid); },
    },
    naarServer: (rid, b) => calls.server.push([rid, b]),
    melding: (tekst, stay) => calls.melding.push([tekst, stay]),
    hud: { message: (tekst, stay) => calls.message.push([tekst, stay]) },
  };
  const def = zuivering();
  assert.strictEqual(def.id, 'zuivering');
  assert.strictEqual(def.soort, 'secundair');
  assert.strictEqual(def.kleur, 'rood');
  assert.strictEqual(typeof def.tekst, 'string');
  assert.strictEqual(typeof def.start, 'function');
  assert.strictEqual(typeof def.tick, 'function');
  assert.strictEqual(typeof def.stop, 'function');
  assert.strictEqual(typeof def.ontvang, 'function');
  assert.strictEqual(typeof def.balk, 'function');
  assert.strictEqual(typeof def.server?.start, 'function');
  assert.strictEqual(typeof def.server?.tick, 'function');

  const s = {};
  def.start(ctx, s);
  assert.deepStrictEqual(calls.pvp, ['zuivering']);   // de detectie is aangemeld
  assert.strictEqual(typeof pvpFn, 'function');
  assert.strictEqual(def.tick(ctx, s), undefined);

  // De aanvaller meldt alleen; de server controleert.
  pvpFn('a', ctx);
  assert.deepStrictEqual(calls.server, [['zuivering', { soort: 'raak', doel: 'a' }]]);

  // Alleen de browser van het doelwit past de schade toe (ikId = 'b').
  def.ontvang(ctx, s, { soort: 'geraakt', doel: 'a', door: 'a', schade: 6 });
  assert.strictEqual(calls.damage.length, 0);
  def.ontvang(ctx, s, { soort: 'geraakt', doel: 'b', door: 'a', schade: 6 });
  assert.deepStrictEqual(calls.damage, [[6, 'zuivering']]);

  // De stand van de server: nog X doden in de actiebalk.
  def.ontvang(ctx, s, { aan: true, levend: 4, begin: 5, doden: 1 });
  assert.ok(JSON.stringify(def.balk(ctx, s)).includes('nog 1 doden'));

  // Genoeg doden: PvP voorbij, melding één keer, en de tick geeft 'klaar'.
  def.ontvang(ctx, s, { aan: false, levend: 3, begin: 5, doden: 2 });
  assert.strictEqual(calls.melding.length, 1);
  assert.strictEqual(calls.message.length, 1);
  assert.ok(JSON.stringify(def.balk(ctx, s)).includes('PvP is voorbij'));
  assert.strictEqual(def.tick(ctx, s), 'klaar');
  def.ontvang(ctx, s, { aan: false, levend: 3, begin: 5, doden: 2 });
  assert.strictEqual(calls.melding.length, 1);   // niet nog een keer

  // Rommel bij ontvangst mag niet gooien.
  for (const m of [null, undefined, 0, '', [], {}, { soort: 'geraakt' }, { soort: 'geraakt', doel: 'b' }]) {
    assert.doesNotThrow(() => def.ontvang(ctx, s, m));
  }

  def.stop(ctx, s);
  assert.deepStrictEqual(calls.weg, ['zuivering']);
});

check('browser: oefenmodus met één speler (geen pvp, geen andere spelers)', () => {
  const def = zuivering();
  const ctx = { tps: 20, player: () => null, ikId: () => 'jij' };   // geen ctx.pvp en geen ctx.andere
  const s = {};
  assert.doesNotThrow(() => def.start(ctx, s));
  assert.doesNotThrow(() => def.ontvang(ctx, s, { aan: false, levend: 1, begin: 1, doden: 0 }));
  assert.strictEqual(def.tick(ctx, s), 'klaar');
  assert.doesNotThrow(() => def.stop(ctx, s));
});

console.log(fouten ? `\n${fouten} fout(en)` : '\nalles goed');
process.exit(fouten ? 1 : 0);
