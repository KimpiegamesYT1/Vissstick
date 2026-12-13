// Test vallende blokken (js/valblokken.js) en de vluchten van de Draken op een echte map (server-deel):
// - een explosie (TNT-regen) laat een paar blokken wegvliegen die ergens anders als echt blok landen;
// - Draken vliegen dwars over de hele map (komen aan meerdere kanten buiten de map) en laten blokken vallen;
// - Stormloop en Tornado slingeren ook een paar blokken weg;
// - de servertick blijft snel.
//   node scripts/disasters/test-valblokken.js
const { ServerRampen, TPS } = require('../../modules/disasters/rampen');
const { testKaarten } = require('./test/kaart');
const { kaart } = testKaarten();

let fouten = 0;
const zendVal = [];
const spelers = [{ id: 'a', naam: 'A', levend: true, pos: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, grond: true, sluip: false } }];
const r = new ServerRampen({
  stuurAlle: m => { if (m.t === 'ramp' && m.id === 'valblokken') zendVal.push(m.b); }, stuurNaar: () => {}, stuurBlokken: () => {},
  spelers: () => spelers, log: t => { if (/mislukt|tick:|naloop/.test(t)) { fouten++; console.log(t); } },
});
const eisen = [];
const check = (n, v, extra = '') => eisen.push([n + (extra ? ` (${extra})` : ''), !!v]);

// ---- 1. Explosie: blokken vliegen weg en landen ----
{
  r.nieuweWereld(kaart.laad());
  const w = r.world, [sx, , sz] = w.size;
  const [mx, , mz] = kaart.midden;
  spelers[0].pos.x = mx; spelers[0].pos.z = mz; spelers[0].pos.y = w.roofAt(Math.floor(mx), Math.floor(mz));
  const { valExplosie, valVoor } = require('../../web/disasters/js/valblokken.js');
  const { explosieBlokken } = require('../../web/disasters/js/explosie.js');
  // Een sctx zoals de rampen hem krijgen: die van een draaiende ramp (zendAls/naloop/change).
  r.start('disco');
  const sctx = r.active.get('disco').ctx;
  let los = 0;
  for (let k = 0; k < 10; k++) {
    const x = 10 + Math.floor(Math.random() * (sx - 20)), z = 10 + Math.floor(Math.random() * (sz - 20));
    const y = w.roofAt(x, z);
    const lijst = explosieBlokken(w, x + 0.5, y - 1, z + 0.5, { straal: 4 });
    los += valExplosie(sctx, x + 0.5, y - 1, z + 0.5, lijst);
    sctx.change(lijst, {});
  }
  const v = valVoor(sctx);
  for (let k = 0; k < 15 * TPS && v.n; k++) r.tick();
  const nieuw = zendVal.filter(b => b.n).reduce((a, b) => a + b.n.length / 8, 0);
  const geland = zendVal.filter(b => b.l).reduce((a, b) => a + b.l.length, 0);
  check('explosies: een paar blokken vliegen weg', los >= 10 && los <= 60, `${los} van 10 explosies`);
  check('explosies: elk bericht { n } heeft 8 getallen per blok', zendVal.every(b => !b.n || b.n.length % 8 === 0));
  check('explosies: alles is geland of weg', v.n === 0 && geland === nieuw, `${geland}/${nieuw}`);
  check('explosies: geland als echt blok', v.telGeland > 0 && r.nalopers.has('valblokken') === false, `${v.telGeland} geland`);
  r.stop('disco');
}

// ---- 2. Draken: de hele map over, en blokken vallen ----
{
  zendVal.length = 0;
  r.nieuweWereld(kaart.laad());
  const w = r.world, [sx, , sz] = w.size;
  r.start('draken');
  const st = r.active.get('draken').state;
  const kanten = new Set(), vakken = new Set();
  const tijden = [];
  for (let k = 0; k < 90 * TPS; k++) {
    const t0 = performance.now();
    r.tick();
    tijden.push(performance.now() - t0);
    for (let i = 0; i < st.n; i++) {
      const x = st.x[i], z = st.z[i];
      if (x < -4) kanten.add('W'); if (x > sx + 4) kanten.add('O'); if (z < -4) kanten.add('N'); if (z > sz + 4) kanten.add('Z');
      if (x >= 0 && z >= 0 && x < sx && z < sz) vakken.add(Math.floor(x / sx * 3) * 3 + Math.floor(z / sz * 3));
    }
  }
  tijden.sort((a, b) => a - b);
  const p95 = tijden[Math.floor(tijden.length * 0.95)];
  const nieuw = zendVal.filter(b => b.n).reduce((a, b) => a + b.n.length / 8, 0);
  check('draken: komen aan minstens 3 kanten buiten de map', kanten.size >= 3, [...kanten].join(''));
  check('draken: komen in minstens 7 van de 9 vakken van de map', vakken.size >= 7, `${vakken.size}`);
  check('draken: slopen', st.verwijderd > 200, `${st.verwijderd} blokken`);
  check('draken: een paar blokken vallen (niet alle)', nieuw > 5 && nieuw < st.verwijderd * 0.2, `${nieuw} van ${st.verwijderd}`);
  check('draken: servertick p95 < 1 ms', p95 < 1, `${p95.toFixed(3)} ms`);
}
// ---- 3. Stormloop en Tornado: een paar blokken vliegen weg en landen ----
for (const [id, sec] of [['stormloop', 60], ['tornado', 40]]) {
  zendVal.length = 0;
  r.nieuweWereld(kaart.laad());
  r.start(id);
  const st = r.active.get(id).state;
  const tijden = [];
  for (let k = 0; k < sec * TPS; k++) { const t0 = performance.now(); r.tick(); tijden.push(performance.now() - t0); }
  r.stop(id);
  for (let k = 0; k < 15 * TPS && r.nalopers.has('valblokken'); k++) r.tick();
  tijden.sort((a, b) => a - b);
  const nieuw = zendVal.filter(b => b.n).reduce((a, b) => a + b.n.length / 8, 0);
  const geland = zendVal.filter(b => b.l).reduce((a, b) => a + b.l.length, 0);
  const weg = st.verwijderd ?? st.weg ?? 0;
  check(`${id}: een paar blokken vliegen weg en landen allemaal`, nieuw > 3 && geland === nieuw, `${nieuw} vallend, ${geland} geland${weg ? `, ${weg} gesloopt` : ''}`);
  check(`${id}: servertick p95 < 1 ms`, tijden[Math.floor(tijden.length * 0.95)] < 1, `${tijden[Math.floor(tijden.length * 0.95)].toFixed(3)} ms`);
}
check('geen fouten', !fouten);

let ok = true;
for (const [n, v] of eisen) { console.log(`  ${v ? 'ok  ' : 'FOUT'} ${n}`); ok &&= v; }
process.exit(ok ? 0 : 1);
