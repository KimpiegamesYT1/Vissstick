// Test: vuur op de server (plan-rampen-server.md), met Meteorenregen en Zonnevlam.
//   node scripts/disasters/test-vuur.js
// 1. Server: Meteorenregen steekt vuur aan; een nep-browser die alleen de 'vuur'-berichten (aan/uit/weg) en de toestand
//    volgt, weet steeds precies welke blokken branden. Na het stoppen van de ramp brandt het vuur door (naloop) tot het
//    uit is, en dan stopt de naloop.
// 2. Klik ({ vuurUit }): van te ver weg of van een dode speler genegeerd, van dichtbij geblust.
// 3. Zonnevlam en Meteorenregen delen één vuur per wereld.
// 4. Oefenmodus (DisasterManager 'lokaal'): de rampen werken, vuur via ctx.luister, browser-deel kent de meteoren.

const assert = require('assert');
const path = require('path');
const { ServerRampen } = require('../../modules/disasters/rampen');
const { laadMaps } = require('../../modules/disasters/server');
const { BlokWereld } = require('../../web/disasters/js/blokwereld.js');
const { extraBlokken } = require('../../web/disasters/js/map.js');
const { DisasterManager } = require('../../web/disasters/js/disasters.js');
const { vuurVan, VUUR } = require('../../web/disasters/js/vuurlogica.js');
const { meteoren } = require('../../web/disasters/js/rampen/meteoren.js');
const { zonnevlam } = require('../../web/disasters/js/rampen/zonnevlam.js');

let ok = 0;
const check = (naam, v) => { assert.ok(v, naam); ok++; };

const maps = laadMaps(path.join(__dirname, '../../web/disasters/maps'));
const kaart = maps[0];

// Nep-browser: de verzameling brandende blokken uit de berichten.
const brand = new Set();
const volg = b => {
  if (b.aan) for (const o in b.aan) for (const i of b.aan[o]) brand.add(i);
  for (const i of b.uit || []) brand.delete(i);
  for (const i of b.weg || []) brand.delete(i);
};
const spelers = [{ id: 'a', naam: 'A', levend: true, pos: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, grond: true, sluip: false } }];
let vuurBerichten = 0;
const r = new ServerRampen({
  stuurAlle: m => { if (m.t === 'ramp' && m.id === 'vuur') { vuurBerichten++; volg(m.b); } },
  stuurBlokken: () => {},
  spelers: () => spelers,
  log: t => { if (/mislukt|tick:|ontvang:|toestand:|stop:/.test(t)) throw new Error(t); },
});
r.nieuweWereld(kaart.laad());
const W = r.world;
const zelfde = () => { const v = vuurVan(W); if (!v) return brand.size === 0; if (v.n !== brand.size) return false; for (let s = 0; s < v.n; s++) if (!brand.has(v.idx[s])) return false; return true; };

// ---------- 1. Meteorenregen: vuur, door na de ramp ----------
r.start('meteoren');
let ooit = 0, steeds = true;
for (let k = 0; k < 20 * 40; k++) { r.tick(); steeds &&= zelfde(); ooit = Math.max(ooit, vuurVan(W)?.n || 0); }
check('meteoren steken vuur aan', ooit > 0 && vuurBerichten > 0);
check('nep-browser kent steeds de brandende blokken', steeds);
const toestand = r.active.get('meteoren').def.server.toestand(r.active.get('meteoren').ctx, r.active.get('meteoren').state);
check('toestand bevat het vuur', toestand.vuur && Object.values(toestand.vuur).flat().length === vuurVan(W).n);
// Er moet nog iets branden om het doorbranden te testen: steek desnoods zelf iets aan.
if (!vuurVan(W).n) vuurVan(W).ontsteekRond(kaart.midden[0], W.roofAt(kaart.midden[0], kaart.midden[2]), kaart.midden[2], 6, 20, 'meteoren');
r.stop('meteoren');
check('na stoppen: naloop vuur loopt', r.nalopers.has('vuur') && vuurVan(W).n > 0);
const versie = W.versie;
// Op deze map (veel hout) brandt het vuur na de ramp gewoon door (zoals altijd: ±40 blokken per seconde weg, tot de
// ronde voorbij is). 30 s doorbranden, dan alles blussen (wis): de naloop stuurt dat nog en stopt dan.
let tijden = [];
for (let k = 0; k < 20 * 30 && r.nalopers.has('vuur'); k++) { const t0 = performance.now(); r.tick(); tijden.push(performance.now() - t0); steeds &&= zelfde(); }
check('vuur brandde door na de ramp (blokken veranderd)', W.versie > versie && vuurVan(W).n > 0);
tijden.sort((a, b) => a - b);
console.log(`  naloop vuur: ${vuurVan(W).n} brandend, tick p95 ${tijden[Math.floor(tijden.length * 0.95)].toFixed(3)} ms`);
check('naloop vuur p95 < 1 ms', tijden[Math.floor(tijden.length * 0.95)] < 1);
vuurVan(W).wis();
r.tick(); r.tick();
check('vuur is uit en de naloop gestopt', !vuurVan(W).n && !r.nalopers.has('vuur'));
check('nep-browser bleef gelijk tot het einde', steeds && brand.size === 0);

// ---------- 2. Klik ----------
r.start('zonnevlam');
const v = vuurVan(W);
for (let k = 0; k < 20 * 60 && v.n < 5; k++) r.tick();
check('zonnevlam steekt vuur aan (zelfde vuur als de meteoren)', v.n > 0 && vuurVan(W) === v);
const s0 = 0, i = v.idx[s0], x = v.bx[s0], y = v.by[s0], z = v.bz[s0];
spelers[0].pos = { x: x + 0.5 + 20, y: y + 1, z: z + 0.5, yaw: 0, pitch: 0, grond: true, sluip: false };
r.ontvang('a', 'zonnevlam', { vuurUit: i });
check('klik van te ver weg genegeerd', v.slot[i] !== 0);
spelers[0].pos.x = x + 0.5 + 3; spelers[0].levend = false;
r.ontvang('a', 'zonnevlam', { vuurUit: i });
check('klik van een dode speler genegeerd', v.slot[i] !== 0);
spelers[0].levend = true;
r.ontvang('a', 'zonnevlam', { vuurUit: i });
check('klik van dichtbij blust', v.slot[i] === 0);
r.tick();
check('blussen gaat naar de browsers', !brand.has(i) && zelfde());
r.ontvang('a', 'meteoren', { vuurUit: v.idx[0] });   // ramp staat niet aan: niets
r.stop('zonnevlam');

// ---------- 3. Oefenmodus ----------
{
  const k = kaart.laad(); extraBlokken(k.header);
  const w = new BlokWereld(k);
  const mx = Math.floor(kaart.midden[0]), mz = Math.floor(kaart.midden[2]);
  const speler = { pos: { x: mx, y: w.roofAt(mx, mz), z: mz }, dead: false, inLiquid: false, kliks: 0, damage() {}, knockback() {}, ontsteek() {} };
  const m = new DisasterManager({ world: w, player: speler, hud: null });
  const lokaal = new Set();
  m.ctx.luister('vuur', b => { if (b.aan) for (const o in b.aan) for (const i of b.aan[o]) lokaal.add(i); for (const i of [...(b.uit || []), ...(b.weg || [])]) lokaal.delete(i); });
  m.register(meteoren());
  m.register(zonnevlam());
  m.start('meteoren'); m.start('zonnevlam');
  let gezien = 0;
  for (let n = 0; n < 20 * 30; n++) { m.update(0.05); gezien = Math.max(gezien, m.active.get('meteoren').state.m.length); }
  const lv = vuurVan(w);
  check('oefenmodus: browser-deel tekent meteoren', gezien > 0);
  check('oefenmodus: vuur brandt en luister kent het', lv && lv.n > 0 && lv.n === lokaal.size);
  // Klik via ctx.naarServer (zoals js/vuur.js)
  const i = lv.idx[0];
  speler.pos = { x: lv.bx[0] + 0.5, y: lv.by[0] + 1, z: lv.bz[0] + 2.5 };
  m.ctx.naarServer('zonnevlam', { vuurUit: i });
  check('oefenmodus: klik via naarServer blust', !lv.slot[i]);
  m.stop('meteoren'); m.stop('zonnevlam');
  const v0 = w.versie;
  for (let n = 0; n < 20 * 10; n++) m.update(0.05);
  check('oefenmodus: vuur brandt door na de rampen', m.nalopers.has('vuur') && lv.n > 0 && w.versie > v0 && lv.n === lokaal.size);
  lv.wis();
  m.update(0.05); m.update(0.05);
  check('oefenmodus: uit is uit', !m.nalopers.size && lokaal.size === 0);
}

console.log(`vuur: ${ok} controles ok (max ${VUUR.max} brandend, ooit ${ooit})`);
