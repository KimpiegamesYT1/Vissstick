// Test van scripts/disasters/fix-map.js: node scripts/disasters/test-fix-map.js
// Bouwt een klein kaartje zoals een Hide & Seek-map (leeg meer met een barrier-deksel erop, een barrier-muur,
// grotten en een spawnpunt op de deksel), repareert het met het script en controleert het resultaat.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { decodeMap, encodeMap, blockIndex } = require('../../modules/disasters/world/mapFormat');
const { MATERIALS, M } = require('../../modules/disasters/world/materials');

const S = [12, 20, 12];                      // x, y, z
const WATERY = 9;                            // het wateroppervlak ligt op y-1 (de barrier-deksel lag hier)
const blocks = new Uint16Array(S[0] * S[1] * S[2]);
const palet = [
  [0, 0, 'vol', ''],                         // 0 lucht
  [M.steen, 0x8f8f8f, 'vol', 'steen'],       // 1 steen
  [M.water, 0x3a66d0, 'vol', 'water'],       // 2 water
  [M.onzichtbaar, 0xffffff, 'vol', 'onzichtbaar'], // 3 barrier
];
const at = (x, y, z) => blocks[blockIndex(S, x, y, z)];
const zet = (x, y, z, v) => { blocks[blockIndex(S, x, y, z)] = v; };

// Vlakke grond op y=8, met daaronder steen.
for (let z = 0; z < S[2]; z++) for (let x = 0; x < S[0]; x++) for (let y = 0; y <= 8; y++) zet(x, y, z, 1);
// Het meer: een kuil met water op de bodem, dichtgemaakt met een barrier-deksel op het maaiveld.
for (let z = 4; z <= 7; z++) for (let x = 4; x <= 7; x++) {
  for (let y = 2; y <= 8; y++) zet(x, y, z, 0);
  zet(x, 0, z, 2); zet(x, 1, z, 2);
  zet(x, WATERY, z, 3);
}
// Een barrier-muur naast het meer (zoals in de bronkaart van Panda Village).
for (let z = 4; z <= 7; z++) for (let y = WATERY + 1; y <= WATERY + 5; y++) zet(4, y, z, 3);
// Een grot onder de grond en een waterbel in een andere grot.
for (let y = 3; y <= 5; y++) zet(10, y, 10, 0);
zet(2, 3, 2, 0); zet(2, 4, 2, 2);

const header = {
  versie: 2, id: 'test-fix', naam: 'Test', size: S,
  materials: MATERIALS.map(m => ({ ...m, sterkte: m.sterkte === Infinity ? -1 : m.sterkte })),
  palette: palet,
  spawns: [[4.5, WATERY + 1, 4.5]],          // staat op de barrier-deksel: straks geen grond meer
  markers: { vloed: 20, powerups: [[6, WATERY, 6]] },
};
const bestand = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fixmap-')), 'test-fix.vdm');
fs.writeFileSync(bestand, encodeMap(header, blocks));

execFileSync(process.execPath, [
  path.join(__dirname, 'fix-map.js'), bestand,
  '--water', String(WATERY), '--grotten', String(WATERY), '--geen-barriers', '--oever', '1', '--spawns',
], { stdio: 'pipe' });

const { header: nieuw, blocks: na } = decodeMap(fs.readFileSync(bestand));
const mat = (x, y, z) => MATERIALS[nieuw.palette[na[blockIndex(S, x, y, z)]][0]].key;
const soort = (x, y, z) => nieuw.palette[na[blockIndex(S, x, y, z)]][0];

let ok = 0;
const check = (naam, v) => { assert.ok(v, naam); ok++; };

// De kaart is niet van maat veranderd en de kop staat er nog.
check('kaartmaat gelijk', na.length === S[0] * S[1] * S[2]);
check('naam bewaard', nieuw.naam === 'Test');
check('vloedhoogte bewaard', nieuw.markers.vloed === 20);
check('powerup bewaard', JSON.stringify(nieuw.markers.powerups) === '[[6,9,6]]');

// De barriers zijn weg (deksel en muur).
let barriers = 0;
for (const b of na) if (b === 3) barriers++;
check('geen barrier-blokken meer', barriers === 0);

// Het meer staat vol tot het wateroppervlak, over de hele kuil.
for (let z = 4; z <= 7; z++) for (let x = 4; x <= 7; x++) {
  check(`water op ${x},8,${z}`, mat(x, WATERY - 1, z) === 'water');
  check(`water op ${x},7,${z}`, mat(x, WATERY - 2, z) === 'water');
  check(`geen water boven het oppervlak op ${x},${WATERY},${z}`, mat(x, WATERY, z) !== 'water');
}

// De grotten zijn gevuld met steen (ook de waterbel in de grot).
for (let y = 3; y <= 5; y++) check(`grot gevuld op 10,${y},10`, mat(10, y, 10) === 'steen');
check('waterbel in de grot gevuld', mat(2, 4, 2) === 'steen');
// De grond en de lucht erboven zijn niet aangetast.
check('grond op 1,8,1', mat(1, 8, 1) === 'steen');
check('lucht boven de grond', mat(1, 9, 1) === 'lucht');

// De spawnpunten staan op vaste grond met lucht erboven, niet meer op de deksel boven het water.
check('spawnpunten opnieuw gezocht', nieuw.spawns.length >= 4);
for (const s of nieuw.spawns) {
  const x = Math.floor(s[0]), y = s[1], z = Math.floor(s[2]);
  check(`spawn ${s} staat op vaste grond`, MATERIAAL_Vast(soort(x, y - 1, z), nieuw), 'geen grond');
  check(`spawn ${s} heeft lucht`, soort(x, y, z) === 0 && soort(x, y + 1, z) === 0);
  check(`spawn ${s} staat niet boven het meer`, !(x >= 4 && x <= 7 && z >= 4 && z <= 7));
}

function MATERIAAL_Vast(idx, h) {
  const m = MATERIALS[h.palette[idx][0]];
  return m.vast && !m.vloeibaar && h.palette[idx][2] === 'vol';
}

console.log(`fix-map: ${ok} controles ok`);
fs.rmSync(path.dirname(bestand), { recursive: true, force: true });
