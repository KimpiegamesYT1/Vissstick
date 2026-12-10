// Test Draken (server-deel): een duik kiest een bestaande speler als doel, en de sloop gaat in kleine porties.
//   node scripts/disasters/test-draken.js
const path = require('path');
const { ServerRampen, TPS } = require('../../modules/disasters/rampen');
const { laadMaps } = require('../../modules/disasters/server');
const kaart = laadMaps(path.join(__dirname, '../../web/disasters/maps'))[0];
const { DRAKEN } = require('../../web/disasters/js/rampen/server/draken.js');

const spelers = [{ id: 'a', naam: 'A', levend: true, pos: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, grond: true, sluip: false } }];
let maxPortie = 0, fouten = 0;
const r = new ServerRampen({
  stuurAlle: () => {}, stuurNaar: () => {},
  stuurBlokken: buf => { maxPortie = Math.max(maxPortie, buf.length); },
  spelers: () => spelers, log: t => { if (/mislukt|tick:/.test(t)) { fouten++; console.log(t); } },
});
r.nieuweWereld(kaart.laad());
const [mx, , mz] = kaart.midden;
spelers[0].pos.x = mx; spelers[0].pos.z = mz; spelers[0].pos.y = r.world.roofAt(Math.floor(mx), Math.floor(mz));
r.start('draken');
const st = r.active.get('draken').state;
let dook = 0, fout = 0;
for (let k = 0; k < 60 * TPS; k++) {
  r.tick();
  for (let i = 0; i < st.n; i++) if (st.doel[i] !== null) { dook++; if (st.doel[i] !== 'a') fout++; }
}
spelers.length = 0;   // niemand meer: duiken stoppen
for (let k = 0; k < 5; k++) r.tick();
const nog = [...st.mode].filter(m => m === 1).length;
const eisen = [
  ['geen fouten', !fouten],
  ['er werd gedoken', dook > 0],
  ['doel is altijd een bestaande speler', !fout],
  ['zonder spelers geen duiken', nog === 0],
  ['er is gesloopt', st.verwijderd > 0],
  ['porties klein (max ' + DRAKEN.maxPerWijziging + ')', st.verwijderd / st.wijzigingen <= DRAKEN.maxPerWijziging],
];
let ok = true;
for (const [n, v] of eisen) { console.log(`  ${v ? 'ok  ' : 'FOUT'} ${n}`); ok &&= v; }
process.exit(ok ? 0 : 1);
