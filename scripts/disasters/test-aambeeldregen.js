// Test Aambeeldregen: een nep-browser die alleen de berichten van het server-deel volgt en de val zelf narekent met
// val() (zoals het browser-deel) landt hooguit een paar ticks bij de server vandaan, en elk bericht 'weg' heeft een plek.
//   node scripts/disasters/test-aambeeldregen.js
const path = require('path');
const { ServerRampen } = require('../../modules/disasters/rampen');
const { laadMaps } = require('../../modules/disasters/server');
(async () => {
  const { val, maakTabellen } = await import('../../web/disasters/js/rampen/server/aambeeldregen.js');
  const kaart = laadMaps(path.join(__dirname, '../../web/disasters/maps'))[0];
  const ber = [];
  const r = new ServerRampen({ stuurAlle: m => { if (m.t === 'ramp') ber.push(m.b); }, stuurBlokken() {}, spelers: () => [], log: console.log });
  r.nieuweWereld(kaart.laad());
  r.start('aambeeldregen');
  const tab = maakTabellen(r.world), lijst = new Map();
  let nW = 0, afw = 0, fout = 0;
  for (let k = 0; k < 20 * 40; k++) {
    r.tick();
    for (const b of ber.splice(0)) {
      for (const [nr, x, y, z, d, vy] of b.a || []) lijst.set(nr, { x, y, z, vy, k });
      for (const [nr, , , , soort] of b.w || []) {
        const t = lijst.get(nr);
        if (!t) { fout++; continue; }
        nW++;
        if (soort !== -1) afw = Math.max(afw, Math.abs(t.land === undefined ? -1 : k - t.land));
        lijst.delete(nr);
      }
    }
    for (const t of lijst.values()) if (t.land === undefined && t.k < k) {
      val(t, r.world, tab);
      if (t.ly >= 0) { t.land = k; t.y = t.ly + t.lh; } else t.y = t.ny;
    }
  }
  console.log(`${nW} aambeelden weg, grootste verschil in landingstick ${afw}, ${fout} onbekende`);
  process.exit(fout || afw > 3 || !nW ? 1 : 0);
})();
