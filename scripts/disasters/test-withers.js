// Test Withers (server-deel): met twee spelers kiezen de withers verschillende doelwitten, schedels slaan in met
// eerst een knal-bericht en dan de blokken, en zonder spelers gebeurt er niets.
const path = require('path');
const { laadMaps } = require('../../modules/disasters/server');
const { BlokWereld } = require('../../web/disasters/js/blokwereld.js');
const { extraBlokken } = require('../../web/disasters/js/map.js');
const { maakServer, WITHERS } = require('../../web/disasters/js/rampen/server/withers.js');

const kaart = laadMaps(path.join(__dirname, '../../web/disasters/maps'))[0];
const k = kaart.laad(); extraBlokken(k.header);
const world = new BlokWereld(k);
const [mx, , mz] = kaart.midden;
const mk = (id, dx) => ({ id, naam: id, levend: true, pos: { x: mx + dx, y: world.roofAt(Math.floor(mx + dx), Math.floor(mz)), z: mz, yaw: 0, pitch: 0, grond: true, sluip: false } });
let sp = [mk('a', -10), mk('b', 10)];
const log = [];
const sctx = {
  world, tps: 20, random: Math.random, spelers: () => sp,
  change: l => { log.push('change'); world.applyChanges(l); },
  zend: m => log.push(m.knal ? 'knal' : m.sch ? 'sch' : 'w'),
};
const srv = maakServer(), s = {};
let ok = true;
const eis = (naam, v) => { console.log(`${v ? 'ok  ' : 'FOUT'} ${naam}`); ok &&= v; };
srv.start(sctx, s);
for (let i = 0; i < 400; i++) srv.tick(sctx, s, i / 20);
eis('withers verdelen zich over beide spelers', new Set(s.doel).size === 2);
eis('schedels afgevuurd', log.includes('sch'));
const eerste = log.indexOf('change');
eis('knal komt vóór de blokken', log.includes('knal') && (eerste < 0 || log.indexOf('knal') < eerste));
sp = [];
log.length = 0;
for (let i = 0; i < 100; i++) srv.tick(sctx, s, 0);
eis('zonder spelers geen schoten', !log.includes('sch'));
process.exit(ok ? 0 : 1);
