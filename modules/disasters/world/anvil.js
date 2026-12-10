// Leest een Minecraft Java-wereld (Anvil-formaat, 1.13+) in.
// Geeft per chunk de secties met blokken terug, als palet + index per blok.
// readEntities leest daarnaast de entities/*.mca-bestanden (schilderijen, item frames,
// harnasstandaards, mobs, ...); de converter kiest daar de decoraties uit.
//
// 1.13-1.17: chunks hebben Level.Sections met Palette/BlockStates (1.13-1.15 pakken de
// blokindexen nog over long-grenzen heen; sinds 1.16 niet meer). 1.18+: sections met
// block_states. Beide worden hier gelezen.

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { parseNbt } = require('./nbt');

const SECTOR = 4096;

function decompressChunk(type, data) {
  if (type === 1) return zlib.gunzipSync(data);
  if (type === 2) return zlib.inflateSync(data);
  if (type === 3) return data;
  throw new Error(`Chunk-compressie ${type} wordt niet ondersteund`);
}

// Pakt de blokindexen uit een long-array (sinds 1.16 lopen ze niet over longs heen).
function unpackIndices(data, paletteSize, count = 4096) {
  const out = new Uint16Array(count);
  if (paletteSize <= 1 || !data) return out;
  const bits = Math.max(4, Math.ceil(Math.log2(paletteSize)));
  const perLong = Math.floor(64 / bits);
  const mask = (1n << BigInt(bits)) - 1n;
  for (let i = 0; i < count; i++) {
    const long = BigInt.asUintN(64, data[Math.floor(i / perLong)]);
    out[i] = Number((long >> BigInt((i % perLong) * bits)) & mask);
  }
  return out;
}

// Zoals hierboven, maar voor 1.13-1.15: een blokindex mag over twee longs heen lopen.
function unpackIndicesLegacy(data, paletteSize, count = 4096) {
  const out = new Uint16Array(count);
  if (paletteSize <= 1 || !data) return out;
  const bits = Math.max(4, Math.ceil(Math.log2(paletteSize)));
  const mask = (1n << BigInt(bits)) - 1n;
  for (let i = 0; i < count; i++) {
    const bit = i * bits;
    const li = Math.floor(bit / 64), bi = bit % 64;
    let v = BigInt.asUintN(64, data[li] ?? 0n) >> BigInt(bi);
    if (bi + bits > 64) v |= BigInt.asUintN(64, data[li + 1] ?? 0n) << BigInt(64 - bi);
    out[i] = Number(v & mask);
  }
  return out;
}

// Leest alle chunks uit een .mca-bestand en geeft ze door aan chunkLezer (standaard de blokkenlezer).
function readRegionFile(file, chunkLezer = readChunk) {
  const buf = fs.readFileSync(file);
  const chunks = [];
  for (let i = 0; i < 1024; i++) {
    const offset = buf.readUIntBE(i * 4, 3);
    if (!offset) continue;
    const start = offset * SECTOR;
    const length = buf.readInt32BE(start);
    const type = buf.readUInt8(start + 4);
    const nbt = parseNbt(decompressChunk(type, buf.subarray(start + 5, start + 4 + length)));
    chunks.push(chunkLezer(nbt));
  }
  return chunks;
}

function readChunk(nbt) {
  const level = nbt.Level || nbt;
  const dv = Number(nbt.DataVersion) || 0;
  const sections = [];
  for (const s of level.sections || level.Sections || []) {
    let palette, props, indices;
    if (s.block_states && s.block_states.palette) {            // 1.18+
      palette = s.block_states.palette.map(p => p.Name);
      if (palette.length === 1 && palette[0] === 'minecraft:air') continue;
      props = s.block_states.palette.map(p => p.Properties || {});
      indices = unpackIndices(s.block_states.data, palette.length);
    } else if (s.Palette) {                                     // 1.13-1.17
      palette = s.Palette.map(p => p.Name);
      if (palette.length === 1 && palette[0] === 'minecraft:air') continue;
      props = s.Palette.map(p => p.Properties || {});
      indices = dv && dv < 2529                               // 2529 = 20w17a, de overstap naar niet-overlopend
        ? unpackIndicesLegacy(s.BlockStates, palette.length)
        : unpackIndices(s.BlockStates, palette.length);
    } else continue;
    sections.push({ y: s.Y, palette, props, indices });
  }
  return { x: level.xPos, z: level.zPos, sections };
}

// De overworld van een wereldmap: sinds Minecraft 26.1 in dimensions/minecraft/overworld,
// daarvoor gewoon in de hoofdmap van de wereld.
function overworldDir(worldDir) {
  if (fs.existsSync(path.join(worldDir, 'region'))) return worldDir;
  return path.join(worldDir, 'dimensions/minecraft/overworld');
}

// Alle chunks van de overworld van een wereldmap.
function readWorld(worldDir) {
  const regionDir = path.join(overworldDir(worldDir), 'region');
  const chunks = [];
  for (const f of fs.readdirSync(regionDir)) {
    if (f.endsWith('.mca')) chunks.push(...readRegionFile(path.join(regionDir, f)));
  }
  return chunks;
}

// Een chunk uit entities/*.mca bevat geen blokken maar een lijst entiteiten onder 'Entities'
// (1.13-1.17: onder Level.Entities, daarna aan de bovenkant).
function readEntityChunk(nbt) {
  const level = nbt.Level || nbt;
  return level.Entities || nbt.Entities || [];
}

// Alle entiteiten van de overworld (entities/*.mca), als platte lijst van NBT-compounds.
// Ontbreekt de map entities, dan zijn er geen entiteiten.
function readEntities(worldDir) {
  const entitiesDir = path.join(overworldDir(worldDir), 'entities');
  if (!fs.existsSync(entitiesDir)) return [];
  const entities = [];
  for (const f of fs.readdirSync(entitiesDir)) {
    if (!f.endsWith('.mca')) continue;
    for (const chunk of readRegionFile(path.join(entitiesDir, f), readEntityChunk)) entities.push(...chunk);
  }
  return entities;
}

// Loopt over alle niet-lucht blokken: cb(x, y, z, naam, eigenschappen) in wereldcoördinaten.
function forEachBlock(chunks, cb) {
  for (const c of chunks) {
    for (const s of c.sections) {
      for (let i = 0; i < 4096; i++) {
        const idx = s.indices[i];
        const name = s.palette[idx];
        if (name === 'minecraft:air' || name === 'minecraft:cave_air' || name === 'minecraft:void_air') continue;
        cb(c.x * 16 + (i & 15), s.y * 16 + (i >> 8), c.z * 16 + ((i >> 4) & 15), name, s.props[idx]);
      }
    }
  }
}

module.exports = { readWorld, readEntities, readEntityChunk, readChunk, forEachBlock, unpackIndices, unpackIndicesLegacy };
