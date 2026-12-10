// Repareert een bestaand kaartbestand (.vdm) zonder de bronwereld. Voor kaarten die als Hide & Seek-map
// zijn gebouwd: daar is het water uit het meer gehaald en met een onzichtbare barrier-deksel + muur
// dichtgemaakt. In Disasters zie je dan een lege kuil in plaats van water, loop je tegen een onzichtbare
// muur en zitten er grotten in de ondergrond. Dit script haalt dat eruit.
//
// Gebruik: node scripts/disasters/fix-map.js <id> [opties]
//   --water <y>        vul het meer: in de kolommen van het meer wordt alle lucht onder y water, dus het
//                      wateroppervlak komt op y-1. Het meer is: de kolommen onder de barrier-deksel (de
//                      barrier-laag op y) en de kolommen waar het water tot de onderste laag van de kaart komt.
//   --grotten <y>      vul de grotten: alles onder y buiten het meer (lucht en water) wordt steen. Doe dit
//                      na --water, anders vult het meer zich met steen in plaats van water.
//   --geen-barriers    haal alle onzichtbare (barrier) blokken weg: de deksel op het meer en de muren.
//   --oever <n>        maak van de buitenste n kolommen van het meer land tot het wateroppervlak, zodat er
//                      geen water tegen de rand van de kaart staat en er geen muur nodig is.
//   --spawns           zoek de spawnpunten opnieuw (nodig als er barrier-vloeren onder stonden).
//   --droogloop        laat alleen zien wat er zou gebeuren, schrijf niets weg.
//
// De hoogtes zijn kaartcoördinaten (y=0 is de onderkant van de kaart), niet wereldcoördinaten.
// Voorbeeld (Panda Village): node scripts/disasters/fix-map.js panda-village --water 36 --grotten 36
//                            --geen-barriers --oever 3 --spawns
//
// Daarna het voorbeeldplaatje van het stemmenu opnieuw maken: node scripts/disasters/preview.mjs <id>

const fs = require('fs');
const path = require('path');
const { decodeMap, encodeMap, blockIndex } = require('../../modules/disasters/world/mapFormat');
const { MATERIALS } = require('../../modules/disasters/world/materials');

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const volgende = argv[i + 1];
      if (volgende === undefined || volgende.startsWith('--')) args[argv[i].slice(2)] = true;
      else { args[argv[i].slice(2)] = volgende; i++; }
    } else args._.push(argv[i]);
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const id = args._[0];
if (!id) {
  console.error('Gebruik: node scripts/disasters/fix-map.js <id of pad.vdm> [--water <y>] [--grotten <y>] [--geen-barriers] [--oever <n>] [--spawns] [--droogloop]');
  process.exit(1);
}

// Een id uit web/disasters/maps, of een eigen pad (handig voor een test).
const bestand = /[\/.]/.test(id) ? path.resolve(id) : path.join(__dirname, '../../web/disasters/maps', `${id}.vdm`);
const { header, blocks } = decodeMap(fs.readFileSync(bestand));
const [sx, sy, sz] = header.size;
const size = header.size;
const at = (x, y, z) => blocks[blockIndex(size, x, y, z)];
const zet = (x, y, z, v) => { blocks[blockIndex(size, x, y, z)] = v; };
const materiaal = idx => MATERIALS[header.palette[idx][0]].key;

// Paletindex van een materiaal; ontbreekt hij, dan komt er een passend blok bij (zelfde kleur als de converter).
function palet(key, kleur, tex) {
  let idx = header.palette.findIndex(p => MATERIALS[p[0]].key === key && (tex === undefined || p[3] === tex));
  if (idx < 0) { idx = header.palette.length; header.palette.push([MATERIALS.find(m => m.key === key).id, kleur, 'vol', tex]); }
  return idx;
}
const WATER = palet('water', 0x3a66d0, 'water');
const STEEN = palet('steen', 0x8f8f8f, 'steen');
const GRAS = palet('gras', 0x7fae55, 'gras');
const ONZICHTBAAR = header.palette.map((p, n) => ({ n, key: MATERIALS[p[0]].key })).filter(p => p.key === 'onzichtbaar').map(p => p.n);

const waterY = Number(args.water);
const grottenY = Number(args.grotten);
const oever = Number(args.oever);
const droogloop = args.droogloop === true;
const tel = { barriers: 0, water: 0, grotten: 0, oever: 0 };

// Het water van de kaart: de kolommen onder de barrier-deksel (de laag die de kaartbouwer op het
// wateroppervlak legde) en de kolommen waar het water tot de onderste laag van de kaart komt. Dat is
// samen het meer; daarbuiten blijven de grotten grotten (en worden ze hieronder gevuld).
const meer = new Uint8Array(sx * sz);
{
  const onzichtbaar = new Set(ONZICHTBAAR);
  // De deksel: de barrier-laag op waterY (het eerste droge blok boven het water), niet de muren daarboven.
  const dekselY = Number.isFinite(waterY) ? waterY : sy - 1;
  for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) if (onzichtbaar.has(at(x, dekselY, z))) meer[z * sx + x] = 1;
  for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) if (materiaal(at(x, 0, z)) === 'water') meer[z * sx + x] = 1;
  // Schuin aflopende randen van het bassin die buiten de deksel vallen horen er ook bij.
  const rij = [];
  for (let n = 0; n < meer.length; n++) if (meer[n]) rij.push(n);
  const voegToe = (x, z) => {
    if (x < 0 || z < 0 || x >= sx || z >= sz || meer[z * sx + x]) return;
    for (let y = 0; y < sy; y++) if (materiaal(at(x, y, z)) === 'water') { meer[z * sx + x] = 1; rij.push(z * sx + x); return; }
  };
  for (let k = 0; k < rij.length; k++) {
    const x = rij[k] % sx, z = Math.floor(rij[k] / sx);
    voegToe(x - 1, z); voegToe(x + 1, z); voegToe(x, z - 1); voegToe(x, z + 1);
  }
}

// 1. Barrier-blokken weg. Ze zijn onzichtbaar maar wel vast: je loopt er tegenaan of op.
if (args['geen-barriers'] && ONZICHTBAAR.length) {
  const set = new Set(ONZICHTBAAR);
  for (let n = 0; n < blocks.length; n++) if (set.has(blocks[n])) { blocks[n] = 0; tel.barriers++; }
}

// 2. Het meer vullen: in de kolommen van het meer wordt alle lucht onder waterY water. Zo staat het
//    water tot het wateroppervlak (y-1), ook in de hoeken waar het vroeger leeg was.
if (Number.isFinite(waterY)) {
  for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
    if (!meer[z * sx + x]) continue;
    for (let y = 0; y < Math.min(waterY, sy); y++) {
      const n = blockIndex(size, x, y, z);
      if (materiaal(blocks[n]) === 'lucht') { blocks[n] = WATER; tel.water++; }
    }
  }
}

// 3. De grotten vullen: alles onder grottenY buiten het meer (lucht en water) wordt steen. Dat is de
//    ondergrond van de kaart: de natuurlijke grotten eronder verdwijnen, de begane grond blijft heel.
if (Number.isFinite(grottenY)) {
  for (let y = 0; y < Math.min(grottenY, sy); y++) for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
    if (meer[z * sx + x]) continue;
    const n = blockIndex(size, x, y, z);
    const m = materiaal(blocks[n]);
    if (m === 'lucht' || m === 'water') { blocks[n] = STEEN; tel.grotten++; }
  }
}

// 4. De oever: de buitenste n kolommen van het meer worden land tot het wateroppervlak. Zo raakt het
//    water de rand van de kaart niet en is er geen muur (barrier) nodig om spelers tegen te houden.
if (Number.isFinite(oever) && oever > 0 && Number.isFinite(waterY)) {
  const rand = (x, z) => Math.min(x, z, sx - 1 - x, sz - 1 - z);
  const top = Math.min(waterY, sy) - 1;
  for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
    if (rand(x, z) >= oever) continue;
    let heeftWater = false;
    for (let y = 0; y < top; y++) if (materiaal(at(x, y, z)) === 'water') { heeftWater = true; break; }
    if (!heeftWater) continue;
    for (let y = 0; y <= top; y++) {
      const m = materiaal(at(x, y, z));
      if (m === 'water' || m === 'lucht') { zet(x, y, z, y === top ? GRAS : STEEN); tel.oever++; }
    }
  }
}

// 5. Spawnpunten opnieuw zoeken: een barrier-vloer is geen vloer meer, dus een spawnpunt dat daarop
//    stond hangt nu boven het water. Zoekt net als de converter (findSpawns) verspreid over de kaart het
//    laagste vrije plekje met vaste grond eronder, maar alleen op plekken die je vanaf de hemel kunt
//    bereiken (geen holletje in de grond of onder een bladerdak).
if (args.spawns) {
  const open = new Uint8Array(blocks.length);
  const rij = [];
  for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
    const n = blockIndex(size, x, sy - 1, z);
    if (blocks[n] === 0) { open[n] = 1; rij.push(n); }
  }
  for (let k = 0; k < rij.length; k++) {
    const n = rij[k];
    const x = n % sx, z = Math.floor(n / sx) % sz, y = Math.floor(n / (sx * sz));
    for (const [nx, ny, nz] of [[x - 1, y, z], [x + 1, y, z], [x, y, z - 1], [x, y, z + 1], [x, y - 1, z], [x, y + 1, z]]) {
      if (nx < 0 || ny < 0 || nz < 0 || nx >= sx || ny >= sy || nz >= sz) continue;
      const m = blockIndex(size, nx, ny, nz);
      if (open[m] || blocks[m] !== 0) continue;
      open[m] = 1;
      rij.push(m);
    }
  }
  const spawns = [];
  const count = Math.max(16, header.spawns.length || 0);
  const step = Math.max(4, Math.floor(Math.sqrt(sx * sz / count)));
  for (let z = step >> 1; z < sz; z += step) {
    for (let x = step >> 1; x < sx; x += step) {
      for (let y = 1; y < sy - 2; y++) {
        const p = header.palette[at(x, y - 1, z)];
        const vast = MATERIALS[p[0]];
        const voeten = blockIndex(size, x, y, z);
        const hoofd = blockIndex(size, x, y + 1, z);
        if (vast.vast && !vast.vloeibaar && p[2] === 'vol' && open[voeten] && open[hoofd]) {
          spawns.push([x + 0.5, y, z + 0.5]);
          break;
        }
      }
    }
  }
  header.spawns = spawns;
  tel.spawns = spawns.length;
}

// Controle: de kaart moet precies even groot blijven.
if (blocks.length !== sx * sy * sz) throw new Error('De kaartmaat klopt niet meer');

console.log(`Kaart '${header.naam}' (${id}), ${size.join('×')}`);
if (args['geen-barriers']) console.log(`  barrier-blokken weg: ${tel.barriers}`);
if (Number.isFinite(waterY)) console.log(`  water bijgevuld tot y=${waterY - 1}: ${tel.water} blokken`);
if (Number.isFinite(grottenY)) console.log(`  grotten gevuld onder y=${grottenY}: ${tel.grotten} blokken steen`);
if (Number.isFinite(oever)) console.log(`  oever (${oever} kolommen): ${tel.oever} blokken land`);
if (args.spawns) console.log(`  spawnpunten opnieuw gezocht: ${tel.spawns}`);

// Controle: geen onzichtbare blokken meer, en het water staat tot de gekozen hoogte.
if (args['geen-barriers']) {
  const over = blocks.reduce((n, b) => n + (materiaal(b) === 'onzichtbaar' ? 1 : 0), 0);
  if (over) throw new Error(`Er staan nog ${over} onzichtbare blokken in de kaart`);
}

if (droogloop) { console.log('  (droogloop: niets weggeschreven)'); process.exit(0); }

const data = encodeMap(header, blocks);
fs.writeFileSync(bestand, data);
const check = decodeMap(fs.readFileSync(bestand));
if (check.blocks.length !== blocks.length || check.blocks.some((b, n) => b !== blocks[n])) {
  throw new Error('Controle mislukt: ingelezen kaart wijkt af');
}
console.log(`  weggeschreven: ${bestand} (${(data.length / 1024).toFixed(0)} KB)`);
