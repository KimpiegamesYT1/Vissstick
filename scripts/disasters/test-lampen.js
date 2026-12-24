// Lampen: lichtkleur (js/light.js), de lampsoorten (world/lampen.js) en de lampenplannen (scripts/disasters/lampen/).
//   node scripts/disasters/test-lampen.js
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { decodeMap } = require('../../modules/disasters/world/mapFormat');
const { MATERIALS } = require('../../modules/disasters/world/materials');
const { lamp } = require('../../modules/disasters/world/lampen');

(async () => {
  const { computeLight, updateLight, lightProps, LICHTKLEUREN } = await import('../../web/disasters/js/light.js');
  const { shapeBoxes } = await import('../../web/disasters/js/shapes.js');
  const { steunVan } = await import('../../web/disasters/js/siervormen.js');

  // ---------- Lokaal bijwerken = volledig herberekenen, met lampen van verschillende sterkte en kleur ----------
  const L = (emits, lichtkleur, dicht = false, kost = 1) => ({ blocksLight: dicht, lightCost: kost, emits, lichtkleur });
  const props = [L(0, 0), L(0, 0, true), L(0, 0, false, 2), L(15, 0, true), L(15, 4, true), L(13, 2), L(6, 12), L(7, 7), L(11, 15), L(15, 3)];
  const size = [22, 12, 20], n = size[0] * size[1] * size[2];
  let zaad = 5;
  const rnd = k => (zaad = (zaad * 16807) % 2147483647) % k;
  const blocks = new Uint16Array(n);
  for (let i = 0; i < n; i++) blocks[i] = rnd(10) < 4 ? 1 : rnd(40) === 0 ? 2 + rnd(8) : 0;
  let { sky, lamp: licht } = computeLight(size, blocks, props);
  let stappen = 0, veranderd = 0;
  for (let ronde = 0; ronde < 400; ronde++) {
    const weg = ronde % 2 === 0, changed = [], oudS = sky.slice(), oudL = licht.slice();
    for (let k = 1 + rnd(12); k > 0; k--) {
      const i = rnd(n), nieuw = weg ? 0 : rnd(3) ? 1 : 2 + rnd(8);
      if (blocks[i] === nieuw) continue;
      blocks[i] = nieuw; changed.push(i);
    }
    const uit = new Set(updateLight(size, blocks, props, sky, licht, null, changed, weg));
    const ref = computeLight(size, blocks, props);
    for (let i = 0; i < n; i++) {
      assert.strictEqual(licht[i], ref.lamp[i], `lamplicht ronde ${ronde}, blok ${i}`);
      assert.strictEqual(sky[i], ref.sky[i], `daglicht ronde ${ronde}, blok ${i}`);
      const anders = licht[i] !== oudL[i] || sky[i] !== oudS[i];
      if (anders) { veranderd++; assert(uit.has(i), `ronde ${ronde}: blok ${i} veranderde maar is niet gemeld`); }
    }
    stappen++;
  }
  console.log(`gekleurd licht: ${stappen} wijzigingen gelijk aan een volledige herberekening (${veranderd} lichtwaarden veranderd)`);

  // ---------- Elke lampsoort geeft licht, heeft een vorm en hangt ergens aan ----------
  const namen = ['plafondlamp', 'gloeisteen', 'zeelantaarn', 'hanglantaarn', 'zielenlantaarn', 'kroon', 'hanglamp', 'tl:x', 'tl:z', 'lantaarn', 'fakkel',
    ...[...'nesw'].flatMap(r => [`fakkel:${r}`, `wandlamp:${r}`, `kooilamp:${r}`]), 'kooilamp',
    'kroon:hx', 'hanglamp:hz', 'hanglantaarn:hxz', 'kooilamp:hx', 'tl:x:hz'];
  for (const naam of namen) {
    const p = lamp(naam), l = lightProps(MATERIALS, p, 1);
    assert(l.emits > 5 && l.emits <= 15 && LICHTKLEUREN[l.lichtkleur], `${naam} geeft geen licht`);
    if (p[2] === 'vol') continue;
    const boxes = shapeBoxes(p[2]);
    assert(boxes.length && !(boxes.length === 1 && boxes[0].join() === '0,0,0,1,1,1'), `${naam} heeft geen eigen vorm`);
    for (const b of boxes) assert(b.every(v => v >= 0 && v <= 1) && b[0] < b[3] && b[1] < b[4] && b[2] < b[5], `${naam}: kader buiten het blok`);
    // De vorm raakt het blok waar hij aan hangt (een wandfakkel zit er 1/16 vandaan).
    const [dx, dy, dz] = steunVan(p[2]), as = dx ? 0 : dy ? 1 : 2, kant = dx + dy + dz > 0;
    assert(boxes.some(b => kant ? b[as + 3] >= 15 / 16 : b[as] <= 1 / 16), `${naam} zweeft los van zijn steun`);
  }
  for (const fout of ['kroonluchter', 'wandlamp', 'tl', 'kooilamp:rood', 'wandlamp:n:hx', 'kroon:hy', 'fakkel:hx']) assert.throws(() => lamp(fout), undefined, fout);
  console.log(`${namen.length} lampsoorten ok`);

  // ---------- Elke lamp in de kaarten hangt aan een vast blok (anders valt hij weg zodra er iets naast verandert) ----------
  const MAPS = path.join(__dirname, '../../web/disasters/maps');
  for (const f of fs.readdirSync(MAPS).filter(f => f.endsWith('.vdm'))) {
    const { header: { size: [sx, sy, sz], palette, materials }, blocks: b } = decodeMap(fs.readFileSync(path.join(MAPS, f)));
    const nieuw = new Set(palette.flatMap((p, i) => /^(kroon|hanglamp|tl|wandlamp|kooilamp|lantaarn)/.test(p[2]) ? [i] : []));
    let tel = 0;
    for (let i = 0; i < b.length; i++) {
      if (!nieuw.has(b[i])) continue;
      const [dx, dy, dz] = steunVan(palette[b[i]][2]), j = i + dx + (dy * sz + dz) * sx, s = palette[b[j]];
      assert(b[j] && (materials[s[0]].vast || s[2].startsWith('ketting')), `${f}: ${palette[b[i]][2]} op ${i % sx},${(i / sx / sz) | 0},${((i / sx) | 0) % sz} hangt los`);
      tel++;
    }
    console.log(`${f}: ${tel} sierlampen hangen vast`);
  }
})().catch(e => { console.error('FOUT', e.message); process.exit(1); });
