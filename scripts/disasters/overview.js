// Maakt een bovenaanzicht (PNG) van een Minecraft-wereld, om een mapgebied te kiezen.
// Gebruik: node scripts/disasters/overview.js <wereldmap> [uitvoer.png]

const path = require('path');
const sharp = require('sharp');
const { readWorld, forEachBlock } = require('../../modules/disasters/world/anvil');

const worldDir = process.argv[2];
const outFile = process.argv[3] || 'overview.png';
if (!worldDir) {
  console.error('Gebruik: node scripts/disasters/overview.js <wereldmap> [uitvoer.png]');
  process.exit(1);
}

// Grove kleur per bloknaam, alleen voor dit overzicht.
function colorOf(name) {
  const n = name.replace('minecraft:', '');
  const colors = [
    [/water/, [50, 90, 200]], [/lava/, [230, 100, 20]], [/grass_block|moss/, [90, 150, 60]],
    [/leaves/, [50, 110, 40]], [/sand/, [220, 205, 150]], [/dirt|mud|path/, [130, 95, 60]],
    [/snow|white/, [235, 235, 235]], [/ice/, [160, 200, 240]], [/glass/, [180, 220, 230]],
    [/planks|log|wood|fence|bookshelf|barrel/, [160, 120, 70]], [/quartz/, [230, 225, 215]],
    [/iron|metal|anvil/, [200, 200, 205]], [/gold/, [240, 200, 50]], [/brick/, [150, 75, 60]],
    [/red/, [180, 50, 45]], [/orange/, [220, 120, 40]], [/yellow/, [230, 210, 60]],
    [/lime|green/, [90, 160, 60]], [/cyan/, [40, 140, 150]], [/light_blue/, [110, 170, 220]],
    [/blue/, [50, 70, 170]], [/purple|magenta/, [130, 60, 170]], [/pink/, [230, 140, 170]],
    [/black/, [30, 30, 35]], [/gray|andesite|cobble|stone|deepslate|tuff/, [125, 125, 125]],
    [/brown|terracotta/, [150, 95, 70]], [/prismarine/, [80, 160, 140]], [/netherrack/, [110, 55, 52]],
  ];
  for (const [re, c] of colors) if (re.test(n)) return c;
  return [255, 0, 255];
}

const NATURAL = /^minecraft:(grass_block|dirt|coarse_dirt|stone|deepslate|bedrock|water|sand|gravel|short_grass|tall_grass|fern|large_fern|.*_leaves|.*_log|snow|andesite|diorite|granite|tuff|.*_ore|clay|seagrass|kelp|kelp_plant)$/;

console.log('Wereld inlezen…');
const chunks = readWorld(worldDir);

// Per kolom het hoogste blok.
const top = new Map();
let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, minY = Infinity, maxY = -Infinity;
const built = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity, minY: Infinity, maxY: -Infinity, count: 0 };
const counts = new Map();
forEachBlock(chunks, (x, y, z, name) => {
  const key = x + ',' + z;
  const cur = top.get(key);
  if (!cur || y > cur.y) top.set(key, { y, name });
  minX = Math.min(minX, x); maxX = Math.max(maxX, x);
  minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  counts.set(name, (counts.get(name) || 0) + 1);
  if (!NATURAL.test(name)) {
    built.count++;
    built.minX = Math.min(built.minX, x); built.maxX = Math.max(built.maxX, x);
    built.minZ = Math.min(built.minZ, z); built.maxZ = Math.max(built.maxZ, z);
    built.minY = Math.min(built.minY, y); built.maxY = Math.max(built.maxY, y);
  }
});

const w = maxX - minX + 1, h = maxZ - minZ + 1;
const px = Buffer.alloc(w * h * 3);
for (const [key, { y, name }] of top) {
  const [x, z] = key.split(',').map(Number);
  const shade = 0.55 + 0.45 * (y - minY) / Math.max(1, maxY - minY);
  const c = colorOf(name);
  const i = ((z - minZ) * w + (x - minX)) * 3;
  px[i] = c[0] * shade; px[i + 1] = c[1] * shade; px[i + 2] = c[2] * shade;
}

// Rood kader rond het gebouwde deel.
if (built.count) {
  for (let x = built.minX; x <= built.maxX; x++) for (const z of [built.minZ, built.maxZ]) {
    const i = ((z - minZ) * w + (x - minX)) * 3; px[i] = 255; px[i + 1] = 0; px[i + 2] = 0;
  }
  for (let z = built.minZ; z <= built.maxZ; z++) for (const x of [built.minX, built.maxX]) {
    const i = ((z - minZ) * w + (x - minX)) * 3; px[i] = 255; px[i + 1] = 0; px[i + 2] = 0;
  }
}

const scale = Math.max(1, Math.floor(1024 / Math.max(w, h)));
sharp(px, { raw: { width: w, height: h, channels: 3 } })
  .resize(w * scale, h * scale, { kernel: 'nearest' })
  .png()
  .toFile(outFile)
  .then(() => {
    console.log(`Chunks: ${chunks.length}`);
    console.log(`Hele wereld: x ${minX}..${maxX}, z ${minZ}..${maxZ}, y ${minY}..${maxY} (${w}×${h})`);
    if (built.count) {
      console.log(`Gebouwd deel (rood kader): x ${built.minX}..${built.maxX}, z ${built.minZ}..${built.maxZ}, y ${built.minY}..${built.maxY}` +
        ` (${built.maxX - built.minX + 1}×${built.maxZ - built.minZ + 1}×${built.maxY - built.minY + 1}), ${built.count} blokken`);
    }
    console.log('Meest voorkomende blokken:');
    [...counts].sort((a, b) => b[1] - a[1]).slice(0, 15)
      .forEach(([n, c]) => console.log(`  ${String(c).padStart(8)}  ${n}`));
    console.log(`Bovenaanzicht: ${path.resolve(outFile)}`);
  });
