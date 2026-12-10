// Test van de anvil-lezer: het oude 1.13-formaat (Level.Sections met Palette/BlockStates, waarbij
// blokindexen nog over long-grenzen heen mogen lopen) naast het huidige 1.18-formaat.
//   node scripts/disasters/test-anvil.js
const assert = require('assert');
const { readChunk, unpackIndices, unpackIndicesLegacy } = require('../../modules/disasters/world/anvil');

let ok = 0;
const check = (naam, v, extra = '') => { assert.ok(v, naam + (extra ? ` (${extra})` : '')); ok++; };

// Pakt waarden in longs zoals 1.13-1.15 dat deed: een waarde mag over twee longs heen lopen.
function pakLegacy(waarden, bits) {
  const longs = [];
  let cur = 0n, gebruikt = 0;
  for (const v of waarden) {
    cur |= BigInt(v) << BigInt(gebruikt);
    gebruikt += bits;
    if (gebruikt >= 64) {
      longs.push(BigInt.asIntN(64, cur));
      cur >>= 64n;
      gebruikt -= 64;
    }
  }
  if (gebruikt > 0) longs.push(BigInt.asIntN(64, cur));
  return new BigInt64Array(longs);
}

// Pakt waarden zonder over long-grenzen te lopen (sinds 1.16).
function pakModern(waarden, bits) {
  const perLong = Math.floor(64 / bits), longs = [];
  for (let i = 0; i < waarden.length; i += perLong) {
    let cur = 0n;
    for (let j = 0; j < perLong && i + j < waarden.length; j++) cur |= BigInt(waarden[i + j]) << BigInt(j * bits);
    longs.push(BigInt.asIntN(64, cur));
  }
  return new BigInt64Array(longs);
}

// ---------- 1.13-1.15: 5 bits, 20 waarden in het palet, elke waarde loopt om de beurt over een longgrens ----------
{
  const bits = 5, waarden = Array.from({ length: 4096 }, (_, i) => i % 20);
  const data = pakLegacy(waarden, bits);
  const uit = unpackIndicesLegacy(data, 20);
  check('legacy: alle 4096 indexen kloppen over long-grenzen heen', uit.every((v, i) => v === waarden[i]));
  check('legacy: geen index buiten het palet', uit.every(v => v < 20));
}

// ---------- Sinds 1.16: dezelfde waarden, maar niet over long-grenzen heen ----------
{
  const bits = 5, waarden = Array.from({ length: 4096 }, (_, i) => i % 20);
  const uit = unpackIndices(pakModern(waarden, bits), 20);
  check('modern: alle 4096 indexen kloppen', uit.every((v, i) => v === waarden[i]));
}

// ---------- 1.13-chunk (Level.Sections + Palette/BlockStates) ----------
{
  const waarden = Array.from({ length: 4096 }, (_, i) => (i * 7) % 3);   // 3 paletwaarden -> 4 bits
  const nbt = {
    DataVersion: 1631,
    Level: {
      xPos: 3, zPos: -2,
      Sections: [
        { Y: -4, Palette: [{ Name: 'minecraft:air' }] },                  // lege sectie: overslaan
        { Y: 0, Palette: [{ Name: 'minecraft:stone' }, { Name: 'minecraft:dirt', Properties: { snowy: 'true' } }, { Name: 'minecraft:water' }],
          BlockStates: pakLegacy(waarden, 4) },
      ],
    },
  };
  const c = readChunk(nbt);
  check('1.13: chunkcoördinaten komen uit Level', c.x === 3 && c.z === -2);
  check('1.13: lege sectie overgeslagen', c.sections.length === 1);
  check('1.13: palet en eigenschappen', c.sections[0].palette[1] === 'minecraft:dirt' && c.sections[0].props[1].snowy === 'true');
  check('1.13: blokindexen kloppen', c.sections[0].indices.every((v, i) => v === waarden[i]));
}

// ---------- 1.18-chunk (sections + block_states) ----------
{
  const waarden = Array.from({ length: 4096 }, (_, i) => i % 2);
  const nbt = {
    DataVersion: 3465,
    xPos: -1, zPos: 5,
    sections: [
      { Y: 4, block_states: { palette: [{ Name: 'minecraft:grass_block' }, { Name: 'minecraft:oak_planks' }], data: pakModern(waarden, 4) } },
    ],
  };
  const c = readChunk(nbt);
  check('1.18: chunkcoördinaten en één sectie', c.x === -1 && c.z === 5 && c.sections.length === 1);
  check('1.18: blokindexen kloppen', c.sections[0].indices.every((v, i) => v === waarden[i]));
}

console.log(`anvil: ${ok} controles ok`);
