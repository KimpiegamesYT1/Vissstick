// Test Stormloop: server-deel en browser-deel samen (zonder Three.js), zoals in de oefenmodus: elk bericht van het
// server-deel gaat meteen naar ontvang(). Controleert: de kudde in de browser loopt gelijk met de server, een speler op
// y0 midden in de route wordt één keer per kudde beschadigd en weggeslingerd, een speler ver boven de laag niet.
//   node scripts/disasters/test-stormloop.js
const path = require('path');
const { laadMaps } = require('../../modules/disasters/server');
const { BlokWereld } = require('../../web/disasters/js/blokwereld.js');
const { extraBlokken } = require('../../web/disasters/js/map.js');

(async () => {
  const { maakServer, STORMLOOP: S } = await import('../../web/disasters/js/rampen/server/stormloop.js');
  const { stormloop } = await import('../../web/disasters/js/rampen/stormloop.js');
  const kaart = laadMaps(path.join(__dirname, '../../web/disasters/maps'))[0];
  const k0 = kaart.laad(); extraBlokken(k0.header);
  const world = new BlokWereld(k0);
  const [mx, , mz] = kaart.midden;
  const fouten = [];
  const ok = (c, t) => { if (!c) fouten.push(t); };
  const maakSpeler = (y) => ({ pos: { x: mx, y, z: mz }, dead: false, schade: 0, duw: 0,
    knockback() { this.duw++; }, damage() { this.schade++; } });
  for (const [naam, hoog] of [['raakt', true], ['mist', false]]) {
    const speler = maakSpeler(0);
    const ramp = stormloop();
    const server = maakServer();
    let kudde = null, y0 = null, knallen = 0;
    const bctx = { world, tps: 20, player: () => speler, melding() {}, effecten: null, wezens: { zet: (_, k) => { kudde = k; } } };
    const bs = {}; ramp.start(bctx, bs);
    const sctx = { world, tps: 20, random: Math.random,
      spelers: () => [{ id: 'jij', pos: speler.pos }],
      change: () => {}, zend: m => { if (m.w) y0 = m.w[1]; if (m.knal) knallen += m.knal.length / 3; if (m.k && hoog) speler.pos.y = y0; if (m.k && !hoog) speler.pos.y = y0 + 20; ramp.ontvang(bctx, bs, m); },
      zendNaar() {}, zendAls() {}, naloop() {} };
    const ss = {}; server.start(sctx, ss);
    let kuddes = 0, maxVerschil = 0;
    for (let t = 0; t < 20 * 50; t++) {
      const was = ss.fase;
      server.tick(sctx, ss); ramp.tick(bctx, bs);
      if (was !== 'loop' && ss.fase === 'loop') {
        // speler midden in de route zetten: dwars op de looprichting
        const d = ss.dir, langs = d.as === 0 ? mx : mz;
        speler.pos.x = mx; speler.pos.z = mz; kuddes++;
      }
      if (ss.fase === 'loop' && bs.fase === 'loop') maxVerschil = Math.max(maxVerschil, Math.abs(ss.a - bs.a));
    }
    ok(kuddes >= 2, `${naam}: te weinig kuddes (${kuddes})`);
    ok(maxVerschil < S.snelheid + 1e-3, `${naam}: browser loopt niet gelijk (${maxVerschil})`);
    if (kudde) {
      const lagen = new Set();
      for (let i = 0; i < kudde.n; i++) lagen.add(Math.round(kudde.y[i] - y0));
      ok(lagen.size >= 4, `${naam}: kudde vult niet de 5 lagen (${lagen.size})`);
    }
    ok(knallen > 0, `${naam}: geen explosies (TNT-golf) naar de browser`);
    if (hoog) { ok(speler.schade >= kuddes - 1 && speler.schade <= kuddes, `${naam}: schade ${speler.schade} != kuddes ${kuddes}`); ok(speler.duw >= kuddes - 1, `${naam}: te weinig duw`); }
    else { ok(speler.schade === 0 && speler.duw === 0, `${naam}: boven de laag toch geraakt`); }
    server.stop(sctx, ss); ramp.stop(bctx, bs);
    console.log(`${naam}: ${kuddes} kuddes, schade ${speler.schade}, duw ${speler.duw}`);
  }
  if (fouten.length) { console.error('FOUT:\n ' + fouten.join('\n ')); process.exit(1); }
  console.log('ok');
})();
