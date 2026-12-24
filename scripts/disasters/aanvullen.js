// Vult een bestaand .vdm aan met wat de converter eerder wegliet (sierblokken) of niet bewaarde (richting van bedden
// en stammen, de plant in een pot). Alle andere blokken, spawns, markeringen en decoraties blijven precies zoals ze
// zijn, dus ook handmatige reparaties.
//   node scripts/disasters/aanvullen.js <wereldmap> <id> [--uit <map>]      (zonder --uit: web/disasters/maps)
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { readWorld, forEachBlock } = require('../../modules/disasters/world/anvil');
const { MATERIALS, translate } = require('../../modules/disasters/world/materials');
const { decodeMap, encodeMap, blockIndex } = require('../../modules/disasters/world/mapFormat');

const [wereld, id] = process.argv.slice(2);
const u = process.argv.indexOf('--uit');
const MAPS = path.join(__dirname, '../../web/disasters/maps');
const uit = u > 0 ? process.argv[u + 1] : MAPS;
if (!wereld || !/^[a-z0-9-]+$/.test(id || '')) {
  console.error('Gebruik: node scripts/disasters/aanvullen.js <wereldmap> <id> [--uit <map>]');
  process.exit(1);
}
const { header, blocks } = decodeMap(fs.readFileSync(path.join(MAPS, `${id}.vdm`)));
const { size, palette } = header, { van, tot } = header.bron;

// Het materiaalpalet van de kaart aanvullen (nieuwe materialen komen achteraan, bestaande nummers blijven).
for (const m of MATERIALS) if (!header.materials[m.id]) header.materials[m.id] = { ...m, sterkte: m.sterkte === Infinity ? -1 : m.sterkte };

const sleutel = p => p.join('|');
const index = new Map(palette.map((p, i) => [sleutel(p), i]));
const paletNr = e => {
  const p = [e.material, e.color, e.shape, e.tex];
  let i = index.get(sleutel(p));
  if (i === undefined) { i = palette.push(p) - 1; index.set(sleutel(p), i); }
  return i;
};
const tel = { bij: 0, richting: 0, overgeslagen: 0 }, soorten = {};
forEachBlock(readWorld(wereld), (x, y, z, name, props) => {
  if (x < van[0] || x > tot[0] || y < van[1] || y > tot[1] || z < van[2] || z > tot[2]) return;
  const e = translate(name, props);
  if (!e) return;
  const i = blockIndex(size, x - van[0], y - van[1], z - van[2]);
  const oud = blocks[i];
  const [mat, kleur, vorm, tex] = oud ? palette[oud] : [];
  if (MATERIALS[e.material].sier) {
    if (oud) { tel.overgeslagen++; return; }     // daar staat al iets (bijv. een lamp van de converter)
    blocks[i] = paletNr(e); tel.bij++;
  } else if (e.shape.startsWith('bed:') && vorm === 'bed' && mat === e.material && kleur === e.color) {
    blocks[i] = paletNr(e); tel.richting++;
  } else if (/^stam_[xz]$/.test(e.tex) && tex === 'stam' && mat === e.material) {
    blocks[i] = paletNr({ material: mat, color: kleur, shape: vorm, tex: e.tex }); tel.richting++;
  } else if (e.tex.startsWith('pot_') && vorm === 'pot' && tex === 'klei') {
    blocks[i] = paletNr(e); tel.richting++;
  } else if (!oud && /^(cobweb|sugar_cane)$/.test(name.replace('minecraft:', ''))) {
    blocks[i] = paletNr(e); tel.bij++;
  } else return;
  const n = name.replace('minecraft:', '');
  soorten[n] = (soorten[n] || 0) + 1;
});
if (palette.length > 65535) throw new Error('Meer dan 65535 verschillende blokken.');
fs.mkdirSync(uit, { recursive: true });
const data = encodeMap(header, blocks);
fs.writeFileSync(path.join(uit, `${id}.vdm`), data);
execFileSync(process.execPath, [path.join(__dirname, 'deuren-richten.js'), id, '--map', uit], { stdio: 'inherit' });   // deuren in de goede stand
console.log(JSON.stringify({ id, ...tel, palet: palette.length, kb: Math.round(data.length / 1024), soorten: Object.fromEntries(Object.entries(soorten).sort((a, b) => b[1] - a[1]).slice(0, 12)) }));
