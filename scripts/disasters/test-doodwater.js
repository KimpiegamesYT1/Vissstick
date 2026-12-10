// Test: water dat op een kaart doodt (header.markers.doodWater), zoals de zee onder de Oil Rig.
//   node scripts/disasters/test-doodwater.js
// Alleen het lage water uit de markering doodt; water hoger op de kaart blijft gewoon zwemwater.
const assert = require('assert');
const { Player, collisionTable } = require('../../web/disasters/js/player.js');
const { MATERIALS, M } = require('../../modules/disasters/world/materials');

let ok = 0;
const check = (naam, v) => { assert.ok(v, naam); ok++; };

// Nepwereld: water onder y=2 (de zee) en nog een bak water op y=8..9 (een fontein hogerop).
function wereld(doodWater) {
  const header = {
    markers: doodWater === undefined ? {} : { doodWater },
    materials: MATERIALS,
    palette: [[0, 0, 'vol', ''], [M.water, 0x3a66d0, 'vol', 'water']],
  };
  return {
    header,
    size: [16, 16, 16],
    getBlock: (x, y, z) => ((y <= 1 || (y >= 8 && y <= 9)) ? 1 : 0),
  };
}

function inWater(w, y, inLiquid = true) {
  const p = new Player(w, collisionTable(w.header));
  p.pos = { x: 0.5, y, z: 0.5 };
  p.inLiquid = inLiquid;
  p.updateHealth(0);
  return p;
}

// Zonder markering: water is gewoon water.
{
  const p = inWater(wereld(), 1.2);
  check('zonder markering: niet dood in water', !p.dead && !p.events.some(e => e.type === 'dood'));
}

// Met markering: de zee onderaan doodt (zoals de leegte).
{
  const p = inWater(wereld(1), 1.2);
  check('met markering: dood in de zee', p.dead);
  check('met markering: doodsoorzaak void', p.events.some(e => e.type === 'dood' && e.cause === 'void'));
}

// Boven de zee: geen probleem.
{
  const p = inWater(wereld(1), 2.2, false);
  check('met markering: boven de zee niet dood', !p.dead);
}

// Hoger water (fontein) blijft zwemwater.
{
  const p = inWater(wereld(1), 8.5);
  check('met markering: water hogerop doodt niet', !p.dead);
}

console.log(`test-doodwater: ${ok} controles ok`);
