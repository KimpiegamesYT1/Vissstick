// Zet (een deel van) een Minecraft-wereld om naar ons eigen mapformaat.
//
// Gebruik:
//   node scripts/disasters/convert.js <wereldmap> --id <id> --naam "<naam>" --van x,y,z --tot x,y,z
// Uitvoer: web/disasters/maps/<id>.vdm
//
// Extra opties (voor kaarten met barrier-vloeren, zoals Hide & Seek-maps):
//   --barriers behouden   barrier wordt een onzichtbaar, onbreekbaar blok (geen vloedmarkering)
//   --spawns auto         command-blokken negeren en zelf spawnpunten zoeken
//   --spawns open         alleen spawnpunten met vrije lucht erboven (geen holen/tunnels)
//   --spawns-vanaf <y>    wereld-y waar de zoektocht naar spawnpunten begint
//   --vloed <y>           wereld-y van de vloedhoogte (anders uit barriers of standaard 26)
//   --dood-water <y>      wereld-y van de bovenste waterlaag die doodt (bijv. de zee onder de Oil Rig);
//                         alleen dat lage water doodt, water hoger op de kaart blijft gewoon zwemwater
//   --midden x,y,z        wereld-coördinaten van het centrale spawnpunt (voeten op dat blok)
//
// Markeerblokken (zie scripts/disasters/markers.js): speciale blokken in Minecraft die de converter
// uit de map haalt (ze worden lucht en komen niet in de blokken) en in de header zet:
//   barrier          -> markers.vloed = de y (mapcoordinaten) van de laag = eerste laag BOVEN het water
//                       (water tot y-1). Bij meerdere lagen: de y met de meeste barriers, bij gelijk de hoogste.
//   command_block    -> header.spawns: voeten op dat blok (y+1), midden van het blok. Zijn er geen,
//                       dan zoekt findSpawns er zelf 16.
//   structure_block  -> markers.powerups = [[x,y,z],...] (blokpositie van het markeerblok zelf; voor later).
//   jigsaw           -> markers.midden = [x,y,z]: het centrale spawnpunt in multiplayer (voeten op het blok).
//                       Zonder jigsaw kiest de server het spawnpunt dat het dichtst bij het midden van de map ligt.
// Waarom deze blokken: de plan-voorstellen goudblok/smaragdblok komen als decoratie voor (de complex-bronwereld
// heeft 165 goudblokken in het gebied), dus die zijn niet bruikbaar. barrier, command_block en structure_block
// zijn creatief-only en komen niet in normale bouwwerken voor. Krijg ze in Minecraft met
// /give @s barrier, /give @s command_block, /give @s structure_block, /give @s jigsaw.
//
// Decoraties: schilderijen, item frames en harnasstandaards zijn entities (geen blokken). Ze worden uit
// entities/*.mca gelezen en als header.decoraties bewaard; de browser tekent ze (web/disasters/js/decoraties.js).

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { readWorld, readEntities, forEachBlock } = require('../../modules/disasters/world/anvil');
const { MATERIALS, M, translate } = require('../../modules/disasters/world/materials');
const { MARKER_BLOCKS, resolveMarkers } = require('./markers');
const { encodeMap, decodeMap, blockIndex } = require('../../modules/disasters/world/mapFormat');

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) args[argv[i].slice(2)] = argv[++i];
    else args._.push(argv[i]);
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const worldDir = args._[0];
if (!worldDir || !args.id || !args.van || !args.tot) {
  console.error('Gebruik: node scripts/disasters/convert.js <wereldmap> --id <id> --naam "<naam>" --van x,y,z --tot x,y,z');
  process.exit(1);
}
if (!/^[a-z0-9-]+$/.test(args.id)) {
  console.error('Het id mag alleen kleine letters, cijfers en streepjes bevatten.');
  process.exit(1);
}

const van = args.van.split(',').map(Number);
const tot = args.tot.split(',').map(Number);
const lo = van.map((v, i) => Math.min(v, tot[i]));
const hi = van.map((v, i) => Math.max(v, tot[i]));
const size = hi.map((v, i) => v - lo[i] + 1);
if (size[0] * size[1] * size[2] > 16_000_000) {
  console.error(`Gebied te groot: ${size.join('×')}`);
  process.exit(1);
}

// Extra opties voor kaarten die met barrier-blokken een vloer/grens maken (Hide & Seek-maps):
//   --barriers behouden       barrier blijft staan als onzichtbaar, onbreekbaar blok (geen vloedmarkering)
//   --spawns auto             command-blokken negeren en zelf spawnpunten zoeken
//   --spawns-vanaf <y>        wereld-y waar findSpawns begint (anders de onderkant van het gebied)
//   --vloed <y>               wereld-y van de vloedhoogte (anders uit barriers of standaard 26)
const behoudBarriers = args.barriers === 'behouden';
const spawnsAuto = args.spawns === 'auto' || args.spawns === 'open';
const spawnsOpen = args.spawns === 'open';
const spawnsVanaf = Number(args['spawns-vanaf']);
const vloedY = Number(args.vloed);
const doodWaterY = Number(args['dood-water']);
const middenArg = (args.midden || '').split(',').map(Number);
const midden = middenArg.length === 3 && middenArg.every(Number.isFinite) ? middenArg : null;

console.log('Wereld inlezen…');
const chunks = readWorld(worldDir);

// Palet: unieke combinaties van materiaal + kleur + vorm. Index 0 = lucht.
const palette = [{ material: 0, color: 0, shape: 'vol', tex: '' }];
const paletteKey = new Map();
function paletteIndex(entry) {
  const key = `${entry.material}|${entry.color}|${entry.shape}|${entry.tex}`;
  let idx = paletteKey.get(key);
  if (idx === undefined) {
    idx = palette.length;
    if (idx > 65535) throw new Error('Meer dan 65535 verschillende blokken.');
    palette.push(entry);
    paletteKey.set(key, idx);
  }
  return idx;
}

const blocks = new Uint16Array(size[0] * size[1] * size[2]);
const unknown = new Map();
const dropped = new Map();
let kept = 0;

const found = { vloed: [], spawn: [], powerup: [], midden: [] };
forEachBlock(chunks, (x, y, z, name, props) => {
  if (x < lo[0] || x > hi[0] || y < lo[1] || y > hi[1] || z < lo[2] || z > hi[2]) return;
  // Barrier als echte (onzichtbare) vloer: hij hoort bij het speelveld, niet bij een vloedmarkering.
  if (behoudBarriers && name === 'minecraft:barrier') {
    blocks[blockIndex(size, x - lo[0], y - lo[1], z - lo[2])] = paletteIndex({ material: M.onzichtbaar, color: 0xffffff, shape: 'vol', tex: 'onzichtbaar' });
    kept++;
    return;
  }
  // Command-blokken zijn hier vaak de spelmechaniek van de bronkaart, geen spawnpunten: weglaten.
  if (spawnsAuto && /command_block$/.test(name)) {
    dropped.set(name, (dropped.get(name) || 0) + 1);
    return;
  }
  const soort = MARKER_BLOCKS[name];
  if (soort) {
    if (soort === 'vloed') found.vloed.push(y - lo[1]);
    else found[soort].push([x - lo[0], y - lo[1], z - lo[2]]);
    return; // blijft lucht
  }
  const entry = translate(name, props, unknown);
  if (!entry) {
    dropped.set(name, (dropped.get(name) || 0) + 1);
    return;
  }
  blocks[blockIndex(size, x - lo[0], y - lo[1], z - lo[2])] = paletteIndex(entry);
  kept++;
});

// Lampen op donkere plekken: in het plafond boven ruimtes waar spelers kunnen komen,
// donkerste plekken eerst, tot er nergens meer een echt donkere vloer is.
async function placeLamps() {
  const { lightProps, computeLight, flood } = await import('../../web/disasters/js/light.js');
  const [sx, sy, sz] = size;
  const at = (x, y, z) => (y * sz + z) * sx + x;
  const lampIdx = paletteIndex({ material: M.licht, color: 0xfff0c8, shape: 'vol', tex: 'licht' });
  const props = palette.map((p, i) => lightProps(MATERIALS, [p.material, p.color, p.shape, p.tex], i));
  const passable = i => { const p = palette[blocks[i]]; return !(MATERIALS[p.material].vast && p.shape === 'vol'); };

  // Bereikbare lucht: verbonden met de buitenkant of de bovenkant (geen verborgen holtes in muren).
  const reach = new Uint8Array(blocks.length);
  const queue = [];
  for (let y = 0; y < sy; y++) for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
    if (y !== sy - 1 && x !== 0 && z !== 0 && x !== sx - 1 && z !== sz - 1) continue;
    const i = at(x, y, z);
    if (passable(i)) { reach[i] = 1; queue.push(i); }
  }
  for (let h = 0; h < queue.length; h++) {
    const i = queue[h];
    const x = i % sx, z = Math.floor(i / sx) % sz, y = Math.floor(i / (sx * sz));
    for (const [nx, ny, nz] of [[x + 1, y, z], [x - 1, y, z], [x, y + 1, z], [x, y - 1, z], [x, y, z + 1], [x, y, z - 1]]) {
      if (nx < 0 || ny < 0 || nz < 0 || nx >= sx || ny >= sy || nz >= sz) continue;
      const j = at(nx, ny, nz);
      if (!reach[j] && passable(j)) { reach[j] = 1; queue.push(j); }
    }
  }

  // Alleen de sterkte telt hier (de onderste 4 bits zijn de lichtkleur).
  const licht = computeLight(size, blocks, props);
  const sky = licht.sky, lamp = licht.lamp.map(v => v >> 4);
  const DARK = 6;
  const candidates = [];
  for (let y = 3; y < sy; y++) for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
    const c = at(x, y, z);
    const p = palette[blocks[c]];
    if (!props[blocks[c]].blocksLight || p.shape !== 'vol') continue;
    if (!reach[at(x, y - 1, z)] || !reach[at(x, y - 2, z)]) continue;
    // Vloer onder dit plafond zoeken (hooguit 6 blokken lager; in hogere ruimtes helpt een plafondlamp weinig).
    let floor = -1;
    for (let fy = y - 1; fy > 0 && fy >= y - 6; fy--) if (!passable(at(x, fy - 1, z))) { floor = at(x, fy, z); break; }
    if (floor < 0) continue;
    // Alleen boven echte ruimtes: genoeg open, bereikbare vloer in een vak van 5×5 (geen smalle holtes of schachten).
    let open = 0;
    const fy = Math.floor(floor / (sx * sz));
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      const nx = x + dx, nz = z + dz;
      if (nx >= 0 && nz >= 0 && nx < sx && nz < sz && reach[at(nx, fy, nz)]) open++;
    }
    if (open < 15) continue;
    candidates.push({ c, below: at(x, y - 1, z), floor, dark: Math.max(sky[floor], lamp[floor]) });
  }
  candidates.sort((a, b) => a.dark - b.dark || a.c - b.c);

  let placed = 0;
  for (const { c, below, floor } of candidates) {
    if (Math.max(sky[floor], lamp[floor]) >= DARK) continue;
    if (lamp[below] >= 8) continue; // er hangt al een lamp binnen zo'n 7 blokken
    blocks[c] = lampIdx;
    lamp[c] = 15;
    flood(lamp, [c], size, blocks, props);
    placed++;
  }
  return placed;
}

// Standaard-spawnpunten: verspreid over de vloer, voorlopig tot er markeerblokken zijn.
function findSpawns(count, vanaf = 1, open = false) {
  const spawns = [];
  const step = Math.max(4, Math.floor(Math.sqrt(size[0] * size[2] / count)));
  for (let z = step >> 1; z < size[2]; z += step) {
    for (let x = step >> 1; x < size[0]; x += step) {
      // Laagste vrije plek met vaste grond eronder en twee blokken lucht erboven.
      for (let y = Math.max(1, vanaf); y < size[1] - 2; y++) {
        const below = palette[blocks[blockIndex(size, x, y - 1, z)]];
        const feet = blocks[blockIndex(size, x, y, z)];
        const head = blocks[blockIndex(size, x, y + 1, z)];
        if (below.material && MATERIALS[below.material].vast && below.shape === 'vol' && !feet && !head) {
          if (open) {
            if (below.material === M.onzichtbaar) continue;   // niet op een onzichtbare muur/vloer staan
            let yy = y + 2;                                   // open hemel: nergens meer een blok boven het hoofd
            while (yy < size[1] && !blocks[blockIndex(size, x, yy, z)]) yy++;
            if (yy < size[1]) continue;
          }
          spawns.push([x + 0.5, y, z + 0.5]);
          break;
        }
      }
    }
  }
  return spawns;
}

// Decoraties uit de entiteiten: schilderijen, item frames en harnasstandaards binnen het gebied.
// x,y,z zijn relatief t.o.v. lo; alleen deze drie soorten, de rest (items, mobs, mijnkarren) valt af.
function leesDecoraties(worldDir, lo, size) {
  const binnen = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < size[0] && y < size[1] && z < size[2];
  const zonderNamespace = id => String(id).replace(/^minecraft:/, '');
  const out = [];
  for (const e of readEntities(worldDir)) {
    if (e.id === 'minecraft:painting') {
      const bp = e.block_pos;
      if (!bp) continue;
      const x = bp[0] - lo[0], y = bp[1] - lo[1], z = bp[2] - lo[2];
      if (!binnen(x, y, z)) continue;
      out.push({ soort: 'schilderij', x, y, z, facing: e.facing ?? 0, variant: zonderNamespace(e.variant || e.Motive || 'kebab').toLowerCase() });
    } else if (e.id === 'minecraft:item_frame' || e.id === 'minecraft:glow_item_frame') {
      const bp = e.block_pos;
      if (!bp) continue;
      const x = bp[0] - lo[0], y = bp[1] - lo[1], z = bp[2] - lo[2];
      if (!binnen(x, y, z)) continue;
      // Itemframes bewaren de richting als Facing met de Minecraft-richtingen (2=noord, 3=zuid, 4=west, 5=oost);
      // wij gebruiken 0=zuid, 1=west, 2=noord, 3=oost (net als schilderijen met facing 0..3).
      const RICHTING = { 2: 2, 3: 0, 4: 1, 5: 3, north: 2, south: 0, west: 1, east: 3 };
      let facing = 0;
      if (e.Facing !== undefined) facing = RICHTING[e.Facing] ?? 0;
      else if (e.facing !== undefined) facing = typeof e.facing === 'string' ? (RICHTING[e.facing] ?? 0) : e.facing;
      out.push({
        soort: 'itemframe', x, y, z,
        facing,
        item: e.Item && e.Item.id ? zonderNamespace(e.Item.id) : null,
        // Moderne Minecraft zet de itemrotatie in ItemRotation; oudere werelden in Rotation[0].
        rot: (e.ItemRotation ?? Math.round((e.Rotation && e.Rotation[0]) || 0)) & 7,
      });
    } else if (e.id === 'minecraft:armor_stand') {
      const p = e.Pos;
      if (!p) continue;
      const x = p[0] - lo[0], y = p[1] - lo[1], z = p[2] - lo[2];
      if (!binnen(x, y, z)) continue;
      out.push({
        soort: 'harnasstandaard', x, y, z,
        yaw: (e.Rotation && e.Rotation[0]) || 0,
        small: !!e.Small,
        arms: !!e.ShowArms,
        plaat: !e.NoBasePlate,
        onzichtbaar: !!e.Invisible,
      });
    }
  }
  // Deterministische volgorde: soort, dan hoogte, dan x, dan z.
  out.sort((a, b) => a.soort.localeCompare(b.soort) || a.y - b.y || a.x - b.x || a.z - b.z);
  return out;
}

// Een schilderij of itemframe hoort tegen een vaste muur; die muur ligt tegenover de kijkrichting. Zonder muur
// (een oud entity-bestand in een hergebruikte save, of een blok dat niet is meegekomen) zou hij in de lucht hangen.
const MUUR = { 0: [0, 0, -1], 1: [1, 0, 0], 2: [0, 0, 1], 3: [-1, 0, 0] };
function heeftMuur(d) {
  const o = MUUR[((Number(d.facing) | 0) % 4 + 4) % 4];
  const x = Math.floor(d.x) + o[0], y = Math.floor(d.y) + o[1], z = Math.floor(d.z) + o[2];
  if (x < 0 || y < 0 || z < 0 || x >= size[0] || y >= size[1] || z >= size[2]) return false;
  const p = palette[blocks[blockIndex(size, x, y, z)]];
  return !!(p && MATERIALS[p.material]?.vast);
}

(async () => {
const markers = resolveMarkers(found);
const lamps = args['geen-lampen'] !== undefined ? 0 : await placeLamps();
const decoraties = leesDecoraties(worldDir, lo, size).filter(d => d.soort === 'harnasstandaard' || heeftMuur(d));
const autoSpawns = findSpawns(16, Number.isFinite(spawnsVanaf) ? Math.max(1, spawnsVanaf - lo[1]) : 1, spawnsOpen);

const header = {
  versie: 2,
  id: args.id,
  naam: args.naam || args.id,
  size,
  bron: { van: lo, tot: hi },
  materials: MATERIALS.map(m => ({ ...m, sterkte: m.sterkte === Infinity ? -1 : m.sterkte })),
  palette: palette.map(p => [p.material, p.color, p.shape, p.tex]),
  spawns: markers.spawns.length ? markers.spawns : autoSpawns,
  markers: {},
};
if (Number.isFinite(vloedY)) header.markers.vloed = Math.max(1, Math.round(vloedY - lo[1]));
else if (markers.vloed !== undefined) header.markers.vloed = markers.vloed;
if (Number.isFinite(doodWaterY)) header.markers.doodWater = Math.max(0, Math.round(doodWaterY - lo[1]));
if (markers.powerups.length) header.markers.powerups = markers.powerups;
if (midden) header.markers.midden = [midden[0] - lo[0] + 0.5, midden[1] - lo[1], midden[2] - lo[2] + 0.5];
else if (markers.midden) header.markers.midden = markers.midden;
if (decoraties.length) header.decoraties = decoraties;

const outDir = path.join(__dirname, '../../web/disasters/maps');
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, `${args.id}.vdm`);
const data = encodeMap(header, blocks);
fs.writeFileSync(outFile, data);

// Controle: opnieuw inlezen moet hetzelfde opleveren.
const check = decodeMap(fs.readFileSync(outFile));
if (check.blocks.length !== blocks.length || check.blocks.some((b, i) => b !== blocks[i])) {
  throw new Error('Controle mislukt: ingelezen map wijkt af');
}
execFileSync(process.execPath, [path.join(__dirname, 'deuren-richten.js'), args.id], { stdio: 'inherit' });   // deuren in de goede stand

const top = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${k} (${v})`).join(', ');
console.log(`Map '${header.naam}' (${args.id}): ${size.join('×')}, ${kept} blokken, palet ${palette.length}, ${header.spawns.length} spawns`);
console.log(`Bestand: ${outFile} (${(data.length / 1024).toFixed(0)} KB)`);
console.log(`Weggelaten (${[...dropped.values()].reduce((a, b) => a + b, 0)}): ${top(dropped, 20)}`);
if (unknown.size) console.log(`Onbekend, als steen ingevuld (${unknown.size} soorten): ${top(unknown, 40)}`);
console.log(`Markeringen: vloed ${header.markers.vloed === undefined ? 'geen (standaard in het spel)' : `y=${header.markers.vloed}`}, dood water ${header.markers.doodWater === undefined ? 'geen' : `tot y=${header.markers.doodWater}`}, spawns ${header.spawns.length} ${markers.spawns.length ? 'uit markeerblokken' : (spawnsOpen ? 'open plekken' : 'findSpawns')}, powerups ${header.markers.powerups?.length || 0}, midden ${header.markers.midden ? header.markers.midden.join(',') : 'geen (spawnpunt dichtst bij het midden)'}`);
const aantal = soort => decoraties.filter(d => d.soort === soort).length;
console.log(`Decoraties: ${aantal('schilderij')} schilderijen, ${aantal('itemframe')} itemframes, ${aantal('harnasstandaard')} harnasstandaards`);
console.log(`Lampen geplaatst op donkere plekken: ${lamps}`);
})();
