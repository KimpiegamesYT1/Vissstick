// Test: valschade, en het uitzetten daarvan tijdens het verspreiden (player.valUit).
//   node scripts/disasters/test-valschade.js
// Tijdens het verspreiden (de eerste 10 s online) mag een val van je spawnpunt geen schade doen; daarna gewoon weer.
const assert = require('assert');
const { Player, collisionTable, PLAYER } = require('../../web/disasters/js/player.js');
const { MATERIALS, M } = require('../../modules/disasters/world/materials');

let ok = 0;
const check = (naam, v, extra = '') => { assert.ok(v, `${naam}${extra ? ` (${extra})` : ''}`); ok++; };

// Platte wereld: steen onder y=0 (de grond), lucht daarboven.
function wereld() {
  const header = { markers: {}, materials: MATERIALS, palette: [[0, 0, 'vol', ''], [M.steen, 0x8f8f8f, 'vol', 'steen']] };
  return { header, size: [8, 64, 8], getBlock: (x, y, z) => (y <= 0 ? 1 : 0) };
}

function maak(y) {
  const w = wereld();
  const p = new Player(w, collisionTable(w.header));
  p.pos = { x: 4, y, z: 4 };
  p.prev = { ...p.pos };
  return p;
}

// Laat vallen tot hij staat (of 10 s); geeft de schade terug.
function val(p, valUit = null, na = Infinity) {
  const hp0 = p.health;
  for (let i = 0; i < PLAYER.tps * 10 && !p.onGround; i++) {
    if (valUit !== null) p.valUit = i < na ? valUit : !valUit;
    p.update(1 / PLAYER.tps, { yaw: 0 });
  }
  return hp0 - p.health;
}

// 1. Gewone val van 40 blokken: wel schade (0,5 per blok boven 4).
{
  const p = maak(40);
  const schade = val(p);
  const verwacht = Math.ceil((40 - PLAYER.safeFall - 0.01) * PLAYER.fallDamage);
  check('gewone val doet schade', schade === verwacht, `${schade} schade, verwacht ${verwacht}`);
}

// 2. Tijdens het verspreiden (valUit): hele val telt niet mee, dus geen schade en geen opgebouwde valafstand.
{
  const p = maak(40);
  let tijdens = null, nogInDeLucht = false;
  for (let i = 0; i < PLAYER.tps * 10 && !p.onGround; i++) {
    p.valUit = true;
    p.update(1 / PLAYER.tps, { yaw: 0 });
    if (i === 10) { tijdens = p.fallDistance; nogInDeLucht = !p.onGround; }
  }
  check('met valUit: valafstand blijft 0 tijdens de val', tijdens === 0 && nogInDeLucht, `fallDistance na 0,5 s vallen: ${tijdens}`);
  check('met valUit: geen valschade', p.health === 20 && !p.events.some(e => e.cause === 'val'), `hp ${p.health}`);
}

// 3. valUit gaat halverwege uit (einde verspreiden): alleen de val daarna telt.
{
  const p = maak(40);
  const schade = val(p, true, 20);   // 1 s zonder schade, daarna gewoon vallen
  check('na het verspreiden telt de val weer', schade > 0 && schade < 16, `${schade} schade`);
}

// 4. Van laag vallen (onder safeFall) blijft zonder schade, met of zonder valUit.
{
  const p = maak(PLAYER.safeFall - 1);
  check('korte val: geen schade', val(p) === 0 && p.health === 20);
}

console.log(`test-valschade: ${ok} controles ok`);
