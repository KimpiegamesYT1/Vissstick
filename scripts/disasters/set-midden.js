// Zet het centrale spawnpunt (header.markers.midden) van een bestaand .vdm, zonder de bronwereld.
//   node scripts/disasters/set-midden.js <id> <x> <y> <z>
// x en z zijn het blok waarop de speler staat, y is de vrije laag met zijn voeten (zoals bij de converter).
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { decodeMap, encodeMap, blockIndex } = require('../../modules/disasters/world/mapFormat');
const { MATERIALS } = require('../../modules/disasters/world/materials');

const [id, xs, ys, zs] = process.argv.slice(2);
const x = Number(xs), y = Number(ys), z = Number(zs);
if (!id || !/^[a-z0-9-]+$/.test(id) || ![x, y, z].every(Number.isInteger)) {
  console.error('Gebruik: node scripts/disasters/set-midden.js <id> <x> <y> <z>   (hele kaartcoördinaten)');
  process.exit(1);
}

const bestand = path.join(__dirname, '../../web/disasters/maps', `${id}.vdm`);
const { header, blocks } = decodeMap(fs.readFileSync(bestand));
const [sx, sy, sz] = header.size;
if (x < 0 || z < 0 || y < 1 || x >= sx || z >= sz || y >= sy - 1) {
  console.error(`(${x}, ${y}, ${z}) ligt buiten de kaart (${sx}×${sy}×${sz}).`);
  process.exit(1);
}

// Controle: vaste grond onder de voeten en twee blokken lucht erboven.
const at = (px, py, pz) => MATERIALS[header.palette[blocks[blockIndex(header.size, px, py, pz)]][0]];
const onder = at(x, y - 1, z), voet = at(x, y, z), hoofd = at(x, y + 1, z);
if (!onder.vast || voet.key !== 'lucht' || hoofd.key !== 'lucht') {
  console.error(`(${x}, ${y}, ${z}) is geen vrije plek op vaste grond: onder ${onder.key}, voet ${voet.key}, hoofd ${hoofd.key}.`);
  process.exit(1);
}
if (onder.stuiterend || onder.glad) console.error(`Let op: de vloer is ${onder.key} (stuiterend/glad).`);

header.markers = header.markers || {};
const oud = header.markers.midden;
header.markers.midden = [x + 0.5, y, z + 0.5];
fs.writeFileSync(bestand, encodeMap(header, blocks));

const check = decodeMap(fs.readFileSync(bestand)).header.markers.midden;
assert.deepStrictEqual(check, header.markers.midden);
console.log(`${id}: midden ${oud ? oud.join(',') : 'geen'} → ${check.join(',')} (vloer ${onder.key}, ${y - 1} op ${x},${z})`);
