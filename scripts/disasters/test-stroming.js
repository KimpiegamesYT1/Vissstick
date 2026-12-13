// Test stromend water en lava (js/stroming.js) in een kleine testwereld, via een echte ServerRampen (zoals de server):
// - slapend water blijft slapen (ook als er andere blokken veranderen);
// - een gat in de muur van een bassin: het water loopt uit, valt naar beneden en spreidt zich een beetje;
// - het stopt altijd binnen de grens (ook een bassin dat nooit leegloopt);
// - lava stroomt korter dan water, en lava van De vloer is lava stroomt niet;
// - lava + water geeft obsidiaan (bron) of cobble (gestroomd);
// - de wijzigingen gaan als gewone blokberichten naar de browsers, en zonder wakker water doet tick niets.
//   node scripts/disasters/test-stroming.js
const { ServerRampen } = require('../../modules/disasters/rampen');
const { testKaarten } = require('./test/kaart');
const { extraBlokken } = require('../../web/disasters/js/map.js');
const { STROOM, stroomVast, stroomVoor } = require('../../web/disasters/js/stroming.js');
const { kaart } = testKaarten();

let fouten = 0, berichten = 0;
const r = new ServerRampen({
  stuurAlle: () => {}, stuurNaar: () => {}, stuurBlokken: () => { berichten++; },
  spelers: () => [], log: t => { if (/mislukt|tick:|naloop/.test(t)) { fouten++; console.log(t); } },
});
const eisen = [];
const check = (n, v, extra = '') => eisen.push([n + (extra ? ` (${extra})` : ''), !!v]);

// Testwereld: 40 x 30 x 40, vloer van steen op y=0..1, lucht erboven. Palet uit de testkaart (water, lava, steen).
function maakWereld() {
  const k = kaart.laad();
  const header = JSON.parse(JSON.stringify(k.header));
  header.size = [40, 30, 40];
  extraBlokken(header);
  const steen = header.palette.findIndex(p => p[3] === 'steen' && p[2] === 'vol');
  const water = header.palette.findIndex(p => p[3] === 'water' && p[2] === 'vol');
  const blocks = new Uint16Array(40 * 30 * 40);
  const set = (x, y, z, b) => { blocks[(y * 40 + z) * 40 + x] = b; };
  for (let x = 0; x < 40; x++) for (let z = 0; z < 40; z++) { set(x, 0, z, steen); set(x, 1, z, steen); }
  return { header, blocks, set, steen, water, lava: header.blok.lava, obs: header.blok.obsidiaan, cobble: header.blok.cobble };
}
const get = (w, x, y, z) => w.blocks[(y * 40 + z) * 40 + x];
const tel = (w, b, y0 = 0, y1 = 30) => { let n = 0; for (let y = y0; y < y1; y++) for (let z = 0; z < 40; z++) for (let x = 0; x < 40; x++) if (get(w, x, y, z) === b) n++; return n; };
function draai(ctx, v, ticks) { for (let k = 0; k < ticks; k++) r.tick(); return v; }
// Bassin: steen rondom (muur 1 dik) rond een vierkant 7x7 binnenruimte op y=2..4, gevuld met water tot y=3.
function bassin(m, x0, z0, vul, hoogte = 2) {
  for (let x = x0 - 1; x <= x0 + 7; x++) for (let z = z0 - 1; z <= z0 + 7; z++) for (let y = 2; y < 2 + hoogte + 1; y++) {
    const rand = x === x0 - 1 || x === x0 + 7 || z === z0 - 1 || z === z0 + 7;
    m.set(x, y, z, rand ? m.steen : y < 2 + hoogte ? vul : 0);
  }
}
function start(m) {
  r.nieuweWereld({ header: m.header, blocks: m.blocks });
  r.start('disco');
  return r.active.get('disco').ctx;
}

// ---- 1. Slapend water blijft slapen ----
{
  const m = maakWereld(); bassin(m, 10, 10, m.water);
  const ctx = start(m), w = r.world;
  const voor = tel(w, m.water);
  // Een blok ver weg weghalen en een blok naast het water vervangen door steen: niets wordt wakker.
  ctx.change([[30, 1, 30, 0], [9, 3, 12, m.steen]]);
  const b0 = berichten;
  draai(ctx, null, 60);   // (minder dan de 100 ticks tussen twee controleberichten)
  check('slapend water: aantal waterblokken gelijk', tel(w, m.water) === voor, `${voor} -> ${tel(w, m.water)}`);
  check('slapend water: geen nalooper, geen extra blokberichten', !r.nalopers.has('stroming') && berichten === b0);
  check('slapend water: kale tick doet niets', stroomVoor(w).tick() === null);
}

// ---- 2. Gat in de muur: water loopt uit, valt naar beneden, spreidt en stopt ----
{
  const m = maakWereld(); bassin(m, 10, 10, m.water, 3);
  // Het bassin staat op een verhoging: steen onder het bassin tot y=5, daaromheen is de vloer lager (y=1).
  for (let x = 8; x <= 18; x++) for (let z = 8; z <= 18; z++) { m.set(x, 2, z, m.steen); }
  // Bassin hoogte 3 vanaf y=2: de vloer y=2 is al steen (hierboven), water op y=3..4. Muur y=2..5.
  const ctx = start(m), w = r.world;
  const voor = tel(w, m.water);
  // Gat in de muur aan de x-kant op y=3 (op halve hoogte van het water): rij x=17 (muur), z=13.
  const gat = [17, 3, 13];
  check('gat: de muur staat er', get(w, ...gat) === m.steen);
  ctx.change([[...gat, 0]]);
  check('gat: stroming is wakker', r.nalopers.has('stroming'));
  let maxStap = 0;
  const ruim = () => tel(w, m.water);
  let vorige = ruim();
  for (let k = 0; k < 60 * 20; k++) { r.tick(); const n = ruim(); maxStap = Math.max(maxStap, n - vorige); vorige = n; if (!r.nalopers.has('stroming')) break; }
  const na = ruim();
  check('gat: het stopt vanzelf', !r.nalopers.has('stroming'));
  check('gat: er is water bijgekomen', na > voor, `${voor} -> ${na}`);
  check('gat: binnen de grens', na - voor <= STROOM.maxTotaal, `${na - voor} <= ${STROOM.maxTotaal}`);
  check('gat: het gat zelf is water', get(w, ...gat) === m.water);
  // Het water valt naar beneden: buiten het bassin, op de vloer (y=1 is steen, dus water op y=2) bij x=17..
  check('gat: water ligt buiten de muur op de grond', get(w, 19, 2, 13) === m.water);
  // Zijwaarts maximaal STROOM.water.bereik blokken vanaf de val.
  let ver = 0;
  for (let y = 2; y < 6; y++) for (let z = 0; z < 40; z++) for (let x = 18; x < 40; x++) if (get(w, x, y, z) === m.water) ver = Math.max(ver, x - 17);
  check('gat: spreidt zich zijwaarts, niet verder dan het bereik', ver >= 2 && ver <= STROOM.water.bereik + 2, `${ver} blokken`);
  check('gat: per stap hooguit maxStap nieuwe blokken per change-moment', maxStap <= STROOM.maxStap + 1 + 8, `${maxStap}`);
  // Geen water in de lucht boven de grond zonder dat het ergens op rust (geen zwevend water buiten het bassin).
  let zwevend = 0;
  for (let y = 3; y < 30; y++) for (let z = 0; z < 40; z++) for (let x = 19; x < 40; x++) {
    if (get(w, x, y, z) === m.water && get(w, x, y - 1, z) === 0) zwevend++;
  }
  check('gat: geen zwevend water ver van het bassin', zwevend === 0, `${zwevend}`);
}

// ---- 3. Een kolom water boven een weggeslagen vloer valt door ----
{
  const m = maakWereld();
  for (let y = 2; y <= 12; y++) m.set(20, y, 20, m.steen);   // toren
  m.set(20, 12, 20, m.steen);
  m.set(20, 13, 20, m.water);                                // één waterbron bovenop de toren
  m.set(21, 13, 20, m.steen); m.set(19, 13, 20, m.steen); m.set(20, 13, 21, m.steen); m.set(20, 13, 19, m.steen);
  const ctx = start(m), w = r.world;
  ctx.change([[21, 13, 20, 0]]);             // zijwand weg: water stroomt eruit en valt naar de grond
  draai(ctx, null, 20 * 20);
  check('toren: water valt naar de grond', get(w, 21, 2, 20) === m.water && get(w, 21, 12, 20) === m.water, `y=2:${get(w, 21, 2, 20)}`);
  check('toren: stopt', !r.nalopers.has('stroming'));
}

// ---- 4. Een bassin dat nooit leegloopt (open grond eronder) stopt toch ----
{
  const m = maakWereld();
  // Een enorm bassin zonder muur aan één kant: veel water, ruim vloer eromheen. De grens moet het stoppen.
  for (let x = 5; x < 35; x++) for (let z = 5; z < 35; z++) for (let y = 2; y < 8; y++) m.set(x, y, z, m.water);
  const ctx = start(m), w = r.world;
  const voor = tel(w, m.water);
  ctx.change([[20, 8, 20, 0], [20, 7, 20, 0]]);   // bovenste laag water: een gat
  ctx.change([[4, 3, 20, 0]]);
  ctx.change([[35, 3, 20, 0]]);
  draai(ctx, null, 120 * 20);
  check('groot bassin: stopt vanzelf', !r.nalopers.has('stroming'));
  check('groot bassin: niet meer dan de grens bijgekomen', tel(w, m.water) - voor <= STROOM.maxTotaal, `${tel(w, m.water) - voor}`);
}

// ---- 5. Lava: korter bereik, en lava van De vloer is lava stroomt niet ----
{
  const m = maakWereld();
  // Lavabekken met een gat.
  bassin(m, 10, 10, m.lava, 2);
  for (let x = 8; x <= 18; x++) for (let z = 8; z <= 18; z++) m.set(x, 2, z, m.steen);
  const ctx = start(m), w = r.world;
  ctx.change([[17, 3, 13, 0]]);
  draai(ctx, null, 60 * 20);
  let ver = 0;
  for (let y = 2; y < 6; y++) for (let z = 0; z < 40; z++) for (let x = 18; x < 40; x++) if (get(w, x, y, z) === m.lava) ver = Math.max(ver, x - 17);
  check('lava: stroomt uit het gat', get(w, 17, 3, 13) === m.lava);
  check('lava: bereik hooguit ' + STROOM.lava.bereik, ver >= 1 && ver <= STROOM.lava.bereik + 2, `${ver} blokken`);
  check('lava: stopt', !r.nalopers.has('stroming'));
}
{
  const m = maakWereld();
  bassin(m, 10, 10, m.lava, 2);
  for (let x = 8; x <= 18; x++) for (let z = 8; z <= 18; z++) m.set(x, 2, z, m.steen);
  const ctx = start(m), w = r.world;
  // Alle lava is "vloerlava" (stroomVast), dus een gat in de muur laat niets stromen.
  for (let x = 10; x < 17; x++) for (let z = 10; z < 17; z++) for (let y = 3; y < 5; y++) stroomVast(w, x, y, z);
  const voor = tel(w, m.lava);
  ctx.change([[17, 3, 13, 0]]);
  draai(ctx, null, 60 * 20);
  check('vloerlava: stroomt niet', tel(w, m.lava) === voor && get(w, 17, 3, 13) === 0, `${voor} -> ${tel(w, m.lava)}`);
}

// ---- 6. Lava + water ----
{
  const m = maakWereld();
  // Lavabron op de grond, rij water daarnaast dat door een gat naar de lava stroomt.
  m.set(20, 2, 20, m.lava);                       // lavabron
  for (let x = 21; x <= 23; x++) m.set(x, 2, 20, m.steen);
  m.set(22, 3, 20, m.water);                      // waterbron op de muur ...
  m.set(23, 3, 20, m.steen); m.set(22, 3, 21, m.steen); m.set(22, 3, 19, m.steen);
  m.set(21, 3, 20, m.steen);                      // ... met een steen aan de lavakant
  const ctx = start(m), w = r.world;
  ctx.change([[21, 3, 20, 0]]);                   // steen weg: water stroomt naar 21,3,20 en valt? (steen eronder: spreidt)
  draai(ctx, null, 15 * 20);
  // Het water stroomt naar x=20 op y=3 (boven de lava) en valt in de lava: die wordt obsidiaan.
  check('lava + water: lavabron wordt obsidiaan', get(w, 20, 2, 20) === m.obs, `blok ${get(w, 20, 2, 20)}`);
}
{
  const m = maakWereld();
  // Lava die over de grond stroomt raakt een waterbron: gestroomde lava wordt cobble.
  m.set(20, 2, 20, m.lava);
  m.set(20, 2, 21, m.steen); m.set(20, 2, 19, m.steen); m.set(19, 2, 20, m.steen);
  m.set(23, 2, 20, m.water);                      // waterbron 3 blokken verderop op de grond
  m.set(21, 2, 20, m.steen);                      // steen tussen
  const ctx = start(m), w = r.world;
  ctx.change([[21, 2, 20, 0]]);
  draai(ctx, null, 20 * 20);
  check('lava + water: gestroomde lava wordt cobble', get(w, 22, 2, 20) === m.cobble || get(w, 21, 2, 20) === m.cobble,
    `21:${get(w, 21, 2, 20)} 22:${get(w, 22, 2, 20)}`);
  check('lava + water: waterbron blijft', get(w, 23, 2, 20) === m.water);
  check('lava + water: stopt', !r.nalopers.has('stroming'));
}

// ---- 7. Een kale sctx (geen naloop) wekt niets en gaat niet stuk ----
{
  const { stroomWek } = require('../../web/disasters/js/stroming.js');
  const m = maakWereld(); bassin(m, 10, 10, m.water, 2);
  r.nieuweWereld({ header: m.header, blocks: m.blocks });
  let fout = false;
  try { stroomWek({ world: r.world, change: () => {} }, [[17, 3, 13, 0]]); } catch { fout = true; }
  check('kale sctx: geen fout', !fout);
}

check('geen fouten in de log', fouten === 0, `${fouten}`);
let ok = true;
for (const [n, v] of eisen) { console.log(`${v ? 'ok  ' : 'FOUT'} ${n}`); ok &&= v; }
console.log(ok ? 'ALLES OK' : 'MISLUKT');
process.exit(ok ? 0 : 1);
