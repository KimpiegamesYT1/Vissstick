// Test van de Tornado (browser-deel + server-deel samen, zoals in de oefenmodus):
//   node scripts/disasters/test-tornado.js
// Controleert: elk weggehaald blok wordt een rondvliegend blok (of kruimels), de trechter in de browser volgt het pad van de
// server, en de browser verandert zelf geen blokken (server-deel doet sctx.change).
const path = require('path');
const { testKaarten } = require('./test/kaart');
const { BlokWereld } = require('../../web/disasters/js/blokwereld.js');
const { extraBlokken } = require('../../web/disasters/js/map.js');

(async () => {
  const { tornado } = await import('../../web/disasters/js/rampen/tornado.js');
  const { grondKaart } = await import('../../web/disasters/js/rampen/server/tornado.js');
  const k = testKaarten().kaart.laad();
  extraBlokken(k.header);
  const world = new BlokWereld(k);
  const def = tornado(), state = {};
  let beeld = null, kruimels = 0, gezien = 0;
  const speler = { pos: { x: 40, y: 30, z: 30 }, vel: { x: 0, y: 0, z: 0 }, dead: false, damage() {} };
  const ctx = { world, tps: 20, player: () => speler, melding() {}, change() { throw new Error('browser mag niet veranderen'); },
    effecten: { tornado: t => { if (t) beeld = t; }, wind() {}, kruimels: () => kruimels++, schud: 0 }, lucht: { tint() {} } };
  const sctx = { world, tps: 20, random: Math.random, spelers: () => [{ id: 'jij', pos: { x: 40, y: 30, z: 30 } }],
    change: (l, o) => world.applyChanges(l, o),
    zend: b => { if (b.w) gezien += b.w.length / 4; def.ontvang(ctx, state, b); } };
  const sstate = {};
  def.start(ctx, state); def.server.start(sctx, sstate);
  // De grondkaart (nog met de kaart heel): nooit boven een dak, anders zuigt hij daar niets op.
  let grondBovenDak = 0;
  for (let c = 0; c < world.roof.length; c++) if (world.roof[c] && sstate.grond[c] > world.roof[c]) grondBovenDak++;
  for (let i = 0; i < 1200; i++) { def.server.tick(sctx, sstate); def.tick(ctx, state); }
  const fouten = [];
  const ok = (c, t) => { if (!c) fouten.push(t); };
  if (!beeld) fouten.push('beeld niet aangemeld');
  if (!gezien) fouten.push('niets opgezogen');
  if (Math.hypot(beeld.x - sstate.t.x, beeld.z - sstate.t.z) > 0.5) fouten.push('trechter loopt achter');
  if (beeld.nBlokken === 0) fouten.push('geen rondvliegende blokken');
  def.stop(ctx, state);
  console.log(`tornado: ${gezien} blokken opgezogen, ${beeld.nBlokken} vliegen nog, ${kruimels} kruimels`);

  // De grondkaart was nooit boven een dak (anders zuigt hij daar niets op).
  ok(grondBovenDak === 0, `${grondBovenDak} kolommen met de grond boven het dak`);

  // En op een kleine kunstmatige kaart: terrein houdt zijn hoogte, gebouwen krijgen de grond aan hun voet, een kuil
  // in het plateau houdt zijn eigen dak.
  {
    const sx = 30, sz = 30, roof = new Uint16Array(sx * sz);
    for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) roof[z * sx + x] = x < 20 ? 12 : 3;   // plateau links, laag rechts
    for (let z = 10; z < 18; z++) for (let x = 5; x < 13; x++) roof[z * sx + x] = 20;                  // gebouw op het plateau
    for (let z = 10; z < 18; z++) for (let x = 23; x < 29; x++) roof[z * sx + x] = 8;                  // gebouw in de lage kant
    for (let z = 2; z < 6; z++) for (let x = 2; x < 6; x++) roof[z * sx + x] = 6;                       // kuil in het plateau
    // Twee gebouwen op elkaar: het binnenste raakt nergens terrein, alleen het buitenste gebouw. De grond moet toch
    // via het buitenste gebouw naar het plateau (12) doorlopen, anders blijft de voet op het binnenste dak staan.
    for (let z = 21; z < 29; z++) for (let x = 2; x < 10; x++) roof[z * sx + x] = 18;
    for (let z = 23; z < 27; z++) for (let x = 4; x < 8; x++) roof[z * sx + x] = 24;
    const g = grondKaart(roof, sx, sz, 200);
    ok(g[14 * sx + 8] === 12, `gebouw op het plateau: grond ${g[14 * sx + 8]} i.p.v. 12`);
    ok(g[14 * sx + 25] === 3, `gebouw in de lage kant: grond ${g[14 * sx + 25]} i.p.v. 3`);
    ok(g[4 * sx + 4] === 6, `kuil in het plateau: grond ${g[4 * sx + 4]} i.p.v. 6`);
    ok(g[21 * sx + 2] === 12 && g[25 * sx + 5] === 12, `gebouw op gebouw: grond ${g[21 * sx + 2]} en ${g[25 * sx + 5]} i.p.v. 12 en 12`);
    ok(g[0] === 12 && g[25] === 3, `terrein: ${g[0]} en ${g[25]} i.p.v. 12 en 3`);
  }
  for (const f of fouten) console.log('FOUT', f);
  process.exit(fouten.length ? 1 : 0);
})();
