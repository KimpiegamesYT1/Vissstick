// Sierblokken (deuren, fakkels, borden …): vergelijkt aangevulde kaarten met de huidige en test het wegvallen van steun.
//   node scripts/disasters/test-sier.js <map met nieuwe .vdm> <id>     één kaart (begaanbaarheid, dak, blokken)
//   node scripts/disasters/test-sier.js                                alleen de steunregel en de deuren
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { decodeMap } = require('../../modules/disasters/world/mapFormat');
const { MATERIALS, translate } = require('../../modules/disasters/world/materials');
const { richtDeuren } = require('../../modules/disasters/world/deuren');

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

  // ---------- Deuren: open in een doorgang, anders plat dicht ----------
  const { shapeBoxes } = await import('../../web/disasters/js/shapes.js');
  const { klinkKant } = await import('../../web/disasters/js/siervormen.js');
  // Een muurtje van oost naar west op z=3 met een gat; '#' = muur, 'D' = deur. Geeft de vormen van de deuren.
  const proef = (rij, facing, hinge, erbij = []) => {
    const size = [9, 5, 7], palette = [[0, 0, 'vol', '']], blokken = new Uint16Array(9 * 5 * 7);
    const zet = (x, y, z, naam, p = {}) => { const e = translate('minecraft:' + naam, p); palette.push([e.material, e.color, e.shape, e.tex]); blokken[(y * 7 + z) * 9 + x] = palette.length - 1; };
    for (let z = 0; z < 7; z++) for (let x = 0; x < 9; x++) zet(x, 0, z, 'stone');
    [...rij].forEach((t, x) => { for (const y of [1, 2]) { if (t === '#') zet(x, y, 3, 'stone'); if (t === 'D') zet(x, y, 3, 'oak_door', { half: y === 1 ? 'lower' : 'upper', facing, hinge }); } });
    for (const [x, y, z, naam, p] of erbij) zet(x, y, z, naam, p);
    const kaart = { header: { size, palette, materials }, blocks: blokken };
    richtDeuren(kaart, collisionTable(kaart.header));
    return [...rij].flatMap((t, x) => (t === 'D' ? [palette[blokken[(1 * 7 + 3) * 9 + x]][2], palette[blokken[(2 * 7 + 3) * 9 + x]][2]] : []));
  };
  assert.deepStrictEqual(proef('####D####', 'north', 'left'), ['deur:n:l', 'deur:n:l'], 'enkele deur in een doorgang staat open');
  assert.deepStrictEqual(proef('###DD####', 'north', 'left'), ['deur:n:l', 'deur:n:l', 'deur:n:r', 'deur:n:r'], 'dubbele deur gaat open naar de posten');
  assert.deepStrictEqual(proef('###DD####', 'south', 'left'), ['deur:s:r', 'deur:s:r', 'deur:s:l', 'deur:s:l'], 'ook andersom');
  assert.deepStrictEqual(proef('####D####', 'east', 'left'), ['deur:e:l:dicht', 'deur:e:l:dicht'], 'zijwaartse deur ligt tegen de post, niet in het pad');
  assert.deepStrictEqual(proef('....D....', 'north', 'left', [[4, 1, 4, 'stone', {}], [4, 2, 4, 'stone', {}]]), ['deur:n:l:dicht', 'deur:n:l:dicht'], 'paneel tegen een muur');
  assert.deepStrictEqual(proef('....D....', 'north', 'left', [[4, 1, 4, 'oak_stairs', { facing: 'north' }]]), ['deur:n:l:dicht', 'deur:n:l:dicht'], 'stoelrug');
  for (const kant of 'nesw') for (const s of 'lr') for (const c of ['', ':dicht']) {
    const vorm = `deur:${kant}:${s}${c}`, [b] = shapeBoxes(vorm), k = klinkKant(vorm);
    assert(b[k.as] === 0 && b[k.as + 3] === 1, `${vorm}: de klink zit langs de brede kant`);
  }
  // De echte kaarten: beide helften gelijk, en nog een keer richten verandert niets (dus geen deur dwars in een looppad).
  const KAARTEN = path.join(__dirname, '../../web/disasters/maps');
  for (const f of fs.readdirSync(KAARTEN).filter(n => n.endsWith('.vdm'))) {
    const kaart = decodeMap(fs.readFileSync(path.join(KAARTEN, f))), [sx, , sz] = kaart.header.size, voor = Uint16Array.from(kaart.blocks);
    const vorm = i => kaart.header.palette[kaart.blocks[i]];
    richtDeuren(kaart, collisionTable(kaart.header));
    assert(voor.every((b, i) => b === kaart.blocks[i]), `${f}: deuren staan goed (anders: node scripts/disasters/deuren-richten.js)`);
    voor.forEach((b, i) => { if (vorm(i)[3] === 'deur_onder' && vorm(i + sx * sz)?.[3] === 'deur_boven') assert.strictEqual(vorm(i)[2], vorm(i + sx * sz)[2], `${f}: deurhelften gelijk`); });
  }
  console.log('deuren ok');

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
