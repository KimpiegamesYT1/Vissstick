// Sierblokken (deuren, fakkels, borden …): vergelijkt aangevulde kaarten met de huidige en test het wegvallen van steun.
//   node scripts/disasters/test-sier.js <map met nieuwe .vdm> <id>     één kaart (begaanbaarheid, dak, blokken)
//   node scripts/disasters/test-sier.js                                alleen de steunregel
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { decodeMap } = require('../../modules/disasters/world/mapFormat');
const { MATERIALS, translate } = require('../../modules/disasters/world/materials');

(async () => {
  const { BlokWereld } = await import('../../web/disasters/js/blokwereld.js');
  const { collisionTable } = await import('../../web/disasters/js/player.js');
  const { extraBlokken } = await import('../../web/disasters/js/map.js');

  // ---------- Steunregel: deur (twee helften) en wandfakkel verdwijnen met hun steun ----------
  const materials = MATERIALS.map(m => ({ ...m, sterkte: m.sterkte === Infinity ? -1 : m.sterkte }));
  const pal = [[0, 0, 'vol', '']];
  const nr = (naam, p) => { const e = translate('minecraft:' + naam, p); pal.push([e.material, e.color, e.shape, e.tex]); return pal.length - 1; };
  const steen = nr('stone', {}), onder = nr('oak_door', { half: 'lower' }), boven = nr('oak_door', { half: 'upper' }), fakkel = nr('wall_torch', { facing: 'east' });
  const w = new BlokWereld({ header: { size: [4, 4, 4], palette: pal, materials }, blocks: new Uint16Array(64) });
  w.ruimSier = true;   // zoals op de server
  w.applyChanges([[1, 0, 1, steen], [1, 1, 1, onder], [1, 2, 1, boven], [2, 1, 2, steen], [3, 1, 2, fakkel]]);
  for (const b of [onder, boven, fakkel]) {
    assert(!w.info[b].solidFull && !w.info[b].stopsRain && w.info[b].plant, 'sierblok is niet vast, geen dak, telt als plant');
    assert.strictEqual(collisionTable({ palette: pal, materials })[b].boxes.length, 0, 'sierblok botst niet');
  }
  let uit = w.applyChanges([[1, 0, 1, 0]]);
  assert.strictEqual(w.getBlock(1, 1, 1), 0); assert.strictEqual(w.getBlock(1, 2, 1), 0); assert.strictEqual(uit.length, 6, 'de deur gaat mee in het bericht');
  assert.strictEqual(w.getBlock(3, 1, 2), fakkel);
  uit = w.applyChanges([[2, 1, 2, 0]]);
  assert.strictEqual(w.getBlock(3, 1, 2), 0, 'wandfakkel valt met zijn muur');
  console.log('steunregel ok');

  const [dir, id] = process.argv.slice(2);
  if (!id) return;
  // ---------- Kaart: begaanbaarheid en dak exact gelijk, alleen sierblokken en richtingen anders ----------
  const lees = bestand => { const k = decodeMap(fs.readFileSync(bestand)); extraBlokken(k.header); return k; };
  const a = lees(path.join(__dirname, '../../web/disasters/maps', `${id}.vdm`)), b = lees(path.join(dir, `${id}.vdm`));
  assert.deepStrictEqual(b.header.size, a.header.size);
  for (const k of ['spawns', 'markers', 'decoraties', 'bron']) assert.deepStrictEqual(b.header[k], a.header[k], k);
  const ta = collisionTable(a.header), tb = collisionTable(b.header);
  const vorm = t => JSON.stringify([t.boxes, t.climb, t.liquid, t.bouncy, t.hot, t.mat === 'sier' || t.mat === 'sierhout' || t.mat === 'sierlicht' || t.mat === 'lucht' ? 'leeg' : t.mat]);
  const va = ta.map(vorm), vb = tb.map(vorm);
  let botsing = 0, anders = 0, bij = 0, licht = 0;
  for (let i = 0; i < a.blocks.length; i++) {
    const x = a.blocks[i], y = b.blocks[i];
    if (va[x] !== vb[y]) botsing++;
    if (x === y && JSON.stringify(a.header.palette[x]) === JSON.stringify(b.header.palette[y])) continue;
    const m = b.header.materials[b.header.palette[y][0]];
    if (!x && m.sier) { bij++; if (m.lichtgevend) licht++; }
    else anders++;
  }
  const wa = new BlokWereld(a), wb = new BlokWereld(b);
  assert.deepStrictEqual(Array.from(wb.roof), Array.from(wa.roof), 'dakhoogtes');
  assert.strictEqual(botsing, 0, 'begaanbaarheid: botsvorm per cel gelijk');
  console.log(JSON.stringify({ id, begaanbaarheidVerschillen: botsing, dakGelijk: true, sierBij: bij, lichtbronnenBij: licht, richtingOfPot: anders }));
})().catch(e => { console.error(e.message); process.exit(1); });
