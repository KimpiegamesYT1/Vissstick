// Test voor Vleermuizen (server-deel): doelwit = eigen speler (verdeeld over de spelers), grijpen per speler, slaan met
// afstandscontrole.   node scripts/disasters/test-vleermuizen.js
const path = require('path');
const { testKaarten } = require('./test/kaart');
const { BlokWereld } = require('../../web/disasters/js/blokwereld.js');
const { extraBlokken } = require('../../web/disasters/js/map.js');
const { maakServer, VLEERMUIZEN: V } = require('../../web/disasters/js/rampen/server/vleermuizen.js');

const { kaart } = testKaarten();
const k = kaart.laad(); extraBlokken(k.header);
const world = new BlokWereld(k);
const [mx, , mz] = kaart.midden;
const mk = (id, x, z) => ({ id, naam: id, levend: true, pos: { x, y: world.roofAt(Math.floor(x), Math.floor(z)), z, yaw: 0, pitch: 0, grond: true, sluip: false } });
let fouten = 0;
const eis = (naam, ok) => { console.log(`  ${ok ? 'ok  ' : 'FOUT'} ${naam}`); if (!ok) fouten++; };

const spelers = [mk('A', mx - 30, mz), mk('B', mx + 30, mz)];
const berichten = [];
const sctx = { world, tps: 20, random: Math.random, spelers: () => spelers, zend: m => berichten.push(m), zendNaar() {}, zendAls() {}, change() {}, naloop() {} };
const srv = maakServer(), s = {};
srv.start(sctx, s);
let pos0 = berichten[0].p;
eis('start stuurt posities (4 getallen per vleermuis)', pos0.length === s.n * 4 && s.n === Math.min(V.aantal, Math.max(V.minAantal, V.perSpeler * sctx.spelers().length)) && pos0.every(Number.isInteger));
for (let t = 0; t < 400; t++) srv.tick(sctx, s);
const dichtst = i => spelers.reduce((b, q) => Math.hypot(q.pos.x - s.x[i], q.pos.z - s.z[i]) < Math.hypot(b.pos.x - s.x[i], b.pos.z - s.z[i]) ? q : b);
let dicht = 0; for (let i = 0; i < s.n; i++) if (Math.hypot(dichtst(i).pos.x - s.x[i], dichtst(i).pos.z - s.z[i]) < 45) dicht++;
eis('zwerm blijft bij de spelers (leiband)', dicht >= s.n * 0.8);

// Beide spelers op dezelfde plek en de hele zwerm bij A: de zwerm moet zich verdelen over de spelers in plaats van dat
// alle vleermuizen achter dezelfde persoon aan gaan.
berichten.length = 0;
spelers[1].pos.x = spelers[0].pos.x; spelers[1].pos.y = spelers[0].pos.y; spelers[1].pos.z = spelers[0].pos.z;
s.wie.fill(null); s.immuunTot.clear(); s.koel.fill(0); s.mode.fill(0);
for (let i = 0; i < s.n; i++) { s.x[i] = spelers[0].pos.x + 0.5; s.y[i] = spelers[0].pos.y + 1; s.z[i] = spelers[0].pos.z; }
for (let t = 0; t < 2; t++) srv.tick(sctx, s);
const dragers = new Set(s.wie.filter(w => w !== null));
eis('dicht bij elkaar: de zwerm verdeelt zich over beide spelers', dragers.has('A') && dragers.has('B'));

// Zet vleermuis 1 (hoort bij B) op speler B; de rest vliegt ver weg, zodat alleen deze vleermuis B kan grijpen.
berichten.length = 0;
s.wie.fill(null); s.immuunTot.clear(); s.mode.fill(3); s.koel.fill(s.tikken + 100000);
for (let i = 0; i < s.n; i++) { s.x[i] = 2; s.y[i] = sctx.world.size[1] - 4; s.z[i] = 2; }
s.x[1] = spelers[1].pos.x + 0.3; s.y[1] = spelers[1].pos.y + 1; s.z[1] = spelers[1].pos.z;
s.mode[1] = 0; s.koel[1] = 0;
for (let t = 0; t < 3 && s.wie[1] === null; t++) srv.tick(sctx, s);
eis('dichtbij speler B grijpt vleermuis 1 B', s.wie[1] === 'B' && berichten.some(m => m.g === 1 && m.wie === 'B'));
const nr = 1;

// Slaan van te ver weg wordt genegeerd; van dichtbij laat los.
berichten.length = 0;
spelers[1].pos.x += 40;   // te ver (de server zou hem zelf loslaten door `los`, dus eerst weer bij de drager zetten)
srv.ontvang(sctx, s, 'B', { sla: nr });
spelers[1].pos.x -= 40;
eis('klap van te ver weg wordt genegeerd', s.wie[nr] === 'B' && !berichten.some(m => m.l !== undefined));
s.x[nr] = spelers[1].pos.x + 1; s.y[nr] = spelers[1].pos.y + 2; s.z[nr] = spelers[1].pos.z;
srv.ontvang(sctx, s, 'B', { sla: nr });
eis('klap van dichtbij laat los', s.wie[nr] === null && berichten.some(m => m.l === nr));
srv.ontvang(sctx, s, 'B', { sla: 999 }); srv.ontvang(sctx, s, 'X', { sla: 1 }); srv.ontvang(sctx, s, 'B', null);
eis('rare berichten geven geen fout', true);

// Speler dood: drager laat los.
s.immuunTot.clear(); s.wie.fill(null); s.mode.fill(0); s.koel.fill(0);
s.x[0] = spelers[0].pos.x; s.y[0] = spelers[0].pos.y + 1; s.z[0] = spelers[0].pos.z;
for (let t = 0; t < 3 && s.wie[0] === null; t++) srv.tick(sctx, s);
eis('A wordt gegrepen door vleermuis 0', s.wie[0] === 'A');
spelers.shift();
berichten.length = 0;
srv.tick(sctx, s);
eis('dode speler: drager laat los', s.wie[0] === null && berichten.some(m => m.l === 0));
eis('toestand bevat p en d', Array.isArray(srv.toestand(sctx, s).p) && Array.isArray(srv.toestand(sctx, s).d));
process.exit(fouten ? 1 : 0);
