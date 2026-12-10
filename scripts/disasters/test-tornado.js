// Test van de Tornado (browser-deel + server-deel samen, zoals in de oefenmodus):
//   node scripts/disasters/test-tornado.js
// Controleert: elk weggehaald blok wordt een rondvliegend blok (of kruimels), de trechter in de browser volgt het pad van de
// server, en de browser verandert zelf geen blokken (server-deel doet sctx.change).
const path = require('path');
const { laadMaps } = require('../../modules/disasters/server');
const { BlokWereld } = require('../../web/disasters/js/blokwereld.js');
const { extraBlokken } = require('../../web/disasters/js/map.js');

(async () => {
  const { tornado } = await import('../../web/disasters/js/rampen/tornado.js');
  const k = laadMaps(path.join(__dirname, '../../web/disasters/maps'))[0].laad();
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
  for (let i = 0; i < 1200; i++) { def.server.tick(sctx, sstate); def.tick(ctx, state); }
  const fouten = [];
  if (!beeld) fouten.push('beeld niet aangemeld');
  if (!gezien) fouten.push('niets opgezogen');
  if (Math.hypot(beeld.x - sstate.t.x, beeld.z - sstate.t.z) > 0.5) fouten.push('trechter loopt achter');
  if (beeld.nBlokken === 0) fouten.push('geen rondvliegende blokken');
  def.stop(ctx, state);
  console.log(`tornado: ${gezien} blokken opgezogen, ${beeld.nBlokken} vliegen nog, ${kruimels} kruimels`);
  for (const f of fouten) console.log('FOUT', f);
  process.exit(fouten.length ? 1 : 0);
})();
