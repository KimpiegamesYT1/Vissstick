// Test van de decoraties in castle.vdm: node scripts/disasters/test-decoraties.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { decodeMap } = require('../../modules/disasters/world/mapFormat');

const file = path.join(__dirname, '../../web/disasters/maps/castle.vdm');
const { header, blocks } = decodeMap(fs.readFileSync(file));

assert(Array.isArray(header.decoraties), 'header.decoraties ontbreekt');

const schilderijen = header.decoraties.filter(d => d.soort === 'schilderij');
const itemframes = header.decoraties.filter(d => d.soort === 'itemframe');
const standaards = header.decoraties.filter(d => d.soort === 'harnasstandaard');
assert.strictEqual(schilderijen.length, 9, `verwacht 9 schilderijen, gevonden ${schilderijen.length}`);
assert.strictEqual(standaards.length, 10, `verwacht 10 harnasstandaards, gevonden ${standaards.length}`);
assert.strictEqual(itemframes.length, 0, `verwacht 0 itemframes, gevonden ${itemframes.length}`);
assert.strictEqual(header.decoraties.length, 19);

// Alle schilderijen zijn hetzelfde doek aan dezelfde muur (zuid).
for (const s of schilderijen) {
  assert.strictEqual(s.variant, 'alban', `variant ${s.variant} bij ${s.x},${s.y},${s.z}`);
  assert.strictEqual(s.facing, 0, `facing ${s.facing} bij ${s.x},${s.y},${s.z}`);
}

// Alles valt binnen de kaartmaat, met gehele blokcoördinaten voor schilderijen/itemframes.
const [sx, sy, sz] = header.size;
for (const d of header.decoraties) {
  assert(Number.isFinite(d.x) && Number.isFinite(d.y) && Number.isFinite(d.z), `ongeldige positie in ${d.soort}`);
  assert(d.x >= 0 && d.x < sx && d.y >= 0 && d.y < sy && d.z >= 0 && d.z < sz,
    `${d.soort} op ${d.x},${d.y},${d.z} valt buiten de kaart (${header.size.join('×')})`);
  if (d.soort !== 'harnasstandaard') {
    assert(Number.isInteger(d.x) && Number.isInteger(d.y) && Number.isInteger(d.z),
      `${d.soort} heeft geen gehele blokcoördinaten`);
  }
}

// Bekende positie: bron block_pos [-18,56,-31], oorsprong [-54,40,-54] -> relatief [36,16,23].
const bekend = schilderijen.find(s => s.x === 36 && s.y === 16 && s.z === 23);
assert(bekend, 'schilderij op relatieve positie [36,16,23] ontbreekt');

// Harnasstandaards: yaw in graden en de vlaggen als booleans.
for (const s of standaards) {
  assert(Number.isFinite(s.yaw), 'yaw ontbreekt bij een harnasstandaard');
  for (const vlag of ['small', 'arms', 'plaat', 'onzichtbaar']) {
    assert.strictEqual(typeof s[vlag], 'boolean', `${vlag} is geen boolean`);
  }
  // In de bronwereld hebben alle standaards een basisplaat (NoBasePlate = 0).
  assert.strictEqual(s.plaat, true, `harnasstandaard op ${s.x},${s.y},${s.z} mist zijn basisplaat`);
}

assert.strictEqual(blocks.length, sx * sy * sz, 'blokken passen niet bij de kaartmaat');
console.log('decoraties: ok');
