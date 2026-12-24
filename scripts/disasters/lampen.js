// Past het lampenplan van een kaart toe: scripts/disasters/lampen/<id>.json → web/disasters/maps/<id>.vdm.
//   node scripts/disasters/lampen.js <id> [--basis <map met .vdm>] [--droogloop]
//   node scripts/disasters/lampen.js <id> --lijst          alle lampen nu, per soort, met de hoogte boven de vloer
// Een tweede keer toepassen verandert niets. --basis: begin bij de kaart uit een andere map (handig bij het uitproberen).
//
// Het plan (coördinaten zijn blokken in de kaart, y = 0 is de onderkant; lampnamen: modules/disasters/world/lampen.js):
//   { "vervang": [{ "van": "plafondlamp", "naar": "hanglantaarn", "gebied": [x0,y0,z0, x1,y1,z1] }],
//     "weg": [[x,y,z]], "zet": [["kroon", x,y,z], ["wandlamp:n", x,y,z]] }
// Volgorde: vervang (elke lamp hooguit één keer, de eerste regel die past), weg, zet.
// - Een lampblok dat verdwijnt of een hanglamp wordt, krijgt het blok dat er het meest omheen zit; de hanglamp komt eronder.
// - Een sierlamp (alles behalve plafondlamp, gloeisteen en zeelantaarn) komt alleen in lucht en alleen met een vast blok
//   als steun. Een heel lampblok vervangt een vast, vol en dicht blok. Wat niet kan, wordt gemeld en overgeslagen.
// Botsing en dak veranderen dus nooit. Na afloop: hoeveel vloer te donker is, voor en na.
const fs = require('fs');
const path = require('path');
const { decodeMap, encodeMap } = require('../../modules/disasters/world/mapFormat');
const { MATERIALS } = require('../../modules/disasters/world/materials');
const { lamp: lampRegel, LICHT, SIERLICHT } = require('../../modules/disasters/world/lampen');

const MAPS = path.join(__dirname, '../../web/disasters/maps'), DONKER = 6;
const args = process.argv.slice(2), id = args[0], optie = n => args.includes(n);
if (!/^[a-z0-9-]+$/.test(id || '')) { console.error('Gebruik: node scripts/disasters/lampen.js <id> [--basis <map>] [--droogloop] [--lijst]'); process.exit(1); }
const basis = optie('--basis') ? args[args.indexOf('--basis') + 1] : MAPS;

(async () => {
  const { computeLight, lightProps } = await import('../../web/disasters/js/light.js');
  const { steunVan } = await import('../../web/disasters/js/siervormen.js');
  const { header, blocks } = decodeMap(fs.readFileSync(path.join(basis, `${id}.vdm`)));
  const [sx, sy, sz] = header.size, sxz = sx * sz, { palette, materials } = header;
  for (const m of MATERIALS) if (!materials[m.id]) materials[m.id] = { ...m, sterkte: m.sterkte === Infinity ? -1 : m.sterkte };

  const binnen = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < sx && y < sy && z < sz;
  const at = (x, y, z) => (y * sz + z) * sx + x;
  const plek = i => [i % sx, (i / sxz) | 0, ((i / sx) | 0) % sz];
  const sleutel = p => p.join('|'), index = new Map(palette.map((p, i) => [sleutel(p), i]));
  const nr = p => { let i = index.get(sleutel(p)); if (i === undefined) { i = palette.push(p) - 1; index.set(sleutel(p), i); } return i; };
  const isLamp = b => palette[b][0] === LICHT || palette[b][0] === SIERLICHT;
  const vast = b => { const p = palette[b], m = materials[p[0]]; return b !== 0 && !!m.vast && p[2] === 'vol'; };
  const dicht = b => vast(b) && !materials[palette[b][0]].doorzichtig;
  const naamVan = b => {
    const [m, k, vorm, tex] = palette[b];
    if (m === LICHT) return { fff0c8: 'plafondlamp', f2d48a: 'gloeisteen', d6ece4: 'zeelantaarn' }[k.toString(16)] || tex + '#' + k.toString(16);
    return vorm.startsWith('lantaarn:hang') ? (tex === 'lantaarn' ? 'hanglantaarn' : 'zielenlantaarn') : vorm === 'lantaarn:staand' ? 'lantaarn' : vorm.startsWith('fakkel') ? 'fakkel' : vorm;
  };

  // Hoogte van de vloer onder een plek (aantal lege blokken), hooguit 20.
  const hoogte = (x, y, z) => { let n = 0; while (n < 20 && y - 1 - n >= 0 && !vast(blocks[at(x, y - 1 - n, z)])) n++; return n; };
  if (optie('--lijst')) {
    const per = {};
    for (let i = 0; i < blocks.length; i++) if (blocks[i] && isLamp(blocks[i])) { const [x, y, z] = plek(i); (per[naamVan(blocks[i])] ||= []).push(`${x},${y},${z}(${hoogte(x, y, z)})`); }
    console.log(`${id} ${header.size.join('×')}  lampen als x,y,z(lege blokken eronder)`);
    for (const [n, l] of Object.entries(per)) console.log(`\n${n} (${l.length}):\n${l.join(' ')}`);
    return;
  }

  const donker = () => {
    const l = computeLight(header.size, blocks, palette.map((e, i) => lightProps(materials, e, i))), uit = [];
    for (let y = 1; y < sy - 1; y++) for (let z = 1; z < sz - 1; z++) for (let x = 1; x < sx - 1; x++) {
      const i = at(x, y, z);
      if (blocks[i] || blocks[i + sxz] || !vast(blocks[i - sxz])) continue;
      if (Math.max(l.sky[i], l.lamp[i] >> 4) < DONKER) uit.push(i);
    }
    return uit;
  };
  const donkerVoor = new Set(donker());

  const plan = JSON.parse(fs.readFileSync(path.join(__dirname, 'lampen', `${id}.json`), 'utf8'));
  const fouten = [], tel = { vervangen: 0, weg: 0, gezet: 0, alGoed: 0 };
  const buren = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]];
  // Het vaste blok dat het meest rond (x, y, z) zit; het zichtbare plafond (zelfde laag, open eronder) telt het zwaarst.
  const zichtbaar = (x, y, z) => y >= 0 && !dicht(blocks[at(x, y, z)]);
  const omgeving = (x, y, z) => {
    const n = new Map();
    for (let dy = -1; dy <= 1; dy++) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      if (!binnen(x + dx, y + dy, z + dz)) continue;
      const b = blocks[at(x + dx, y + dy, z + dz)];
      if (dicht(b) && !isLamp(b)) n.set(b, (n.get(b) || 0) + (dy ? 0.5 : zichtbaar(x + dx, y - 1, z + dz) ? 12 : 3) / (1 + Math.abs(dx) + Math.abs(dz)));
    }
    return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
  };
  const steunFout = (p, x, y, z) => {
    const s = steunVan(p[2]);
    if (!s) return null;
    const [a, b, c] = [x + s[0], y + s[1], z + s[2]];
    if (!binnen(a, b, c)) return 'geen steun (rand van de kaart)';
    const d = blocks[at(a, b, c)], m = materials[palette[d][0]];
    return d && ((m.vast && !m.doorzichtig) || /^ketting/.test(palette[d][2])) ? null : `geen vast blok als steun op ${a},${b},${c}`;
  };
  const zet = (naam, x, y, z) => {
    const p = lampRegel(naam);
    if (!binnen(x, y, z)) return 'buiten de kaart';
    const i = at(x, y, z), b = blocks[i];
    if (b && sleutel(palette[b]) === sleutel(p)) { tel.alGoed++; return null; }
    if (p[0] === LICHT) {
      if (!dicht(b)) return 'een heel lampblok kan alleen in plaats van een vol, dicht blok';
      if (materials[palette[b][0]].sterkte === -1) return 'onbreekbaar blok';
    } else {
      if (b && palette[b][0] !== SIERLICHT) return `daar staat al iets (${palette[b].slice(2).join(' ')})`;
      const f = steunFout(p, x, y, z);
      if (f) return f;
    }
    blocks[i] = nr(p);
    return null;
  };
  const haalWeg = (x, y, z) => {
    const i = at(x, y, z);
    if (palette[blocks[i]][0] === SIERLICHT) { blocks[i] = 0; return null; }
    // Een los lampblok (lucht rondom) is meubilair of een lantaarnpaal: dat laten we staan, anders komt er een gek blok.
    const vaste = buren.filter(([a, b, c]) => binnen(x + a, y + b, z + c) && dicht(blocks[at(x + a, y + b, z + c)]) && !isLamp(blocks[at(x + a, y + b, z + c)])).length;
    const nieuw = omgeving(x, y, z);
    if (!nieuw || vaste < 2) return 'los lampblok (te weinig vaste blokken eromheen)';
    blocks[i] = nieuw;
    return null;
  };

  const klaar = new Set();
  for (const { van, naar, gebied } of plan.vervang || []) {
    const [x0, y0, z0, x1, y1, z1] = gebied || [0, 0, 0, sx, sy, sz], p = lampRegel(naar);
    for (let i = 0; i < blocks.length; i++) {
      if (!blocks[i] || klaar.has(i) || !isLamp(blocks[i]) || naamVan(blocks[i]) !== van) continue;
      const [x, y, z] = plek(i);
      if (x < x0 || x > x1 || y < y0 || y > y1 || z < z0 || z > z1) continue;
      klaar.add(i);
      const oud = blocks[i], hangt = p[0] === SIERLICHT && palette[oud][0] === LICHT;
      let f = null;
      if (p[0] === LICHT) blocks[i] = nr(p);
      else if (!hangt) { blocks[i] = 0; f = zet(naar, x, y, z); }
      else if (y < 1 || blocks[i - sxz]) f = 'geen lucht onder het lampblok';
      else if (!(f = haalWeg(x, y, z))) f = zet(naar, x, y - 1, z);
      if (f) { blocks[i] = oud; fouten.push(`vervang ${van} → ${naar} op ${x},${y},${z}: ${f}`); } else tel.vervangen++;
    }
  }
  for (const [x, y, z] of plan.weg || []) {
    if (!binnen(x, y, z) || !isLamp(blocks[at(x, y, z)])) { tel.alGoed++; continue; }
    const f = haalWeg(x, y, z);
    if (f) fouten.push(`weg ${x},${y},${z}: ${f}`); else tel.weg++;
  }
  for (const [naam, x, y, z] of plan.zet || []) {
    const voor = tel.alGoed, f = zet(naam, x, y, z);
    if (f) fouten.push(`zet ${naam} op ${x},${y},${z}: ${f}`); else if (tel.alGoed === voor) tel.gezet++;
  }

  const na = donker(), nieuwDonker = na.filter(i => !donkerVoor.has(i));
  console.log(`${id}: ${tel.vervangen} vervangen, ${tel.weg} weg, ${tel.gezet} gezet, ${tel.alGoed} al goed`);
  console.log(`donkere vloer (licht < ${DONKER}): ${donkerVoor.size} → ${na.length}, nieuw donker ${nieuwDonker.length}${nieuwDonker.length ? ': ' + nieuwDonker.filter((_, k) => k % Math.ceil(nieuwDonker.length / 12) === 0).map(i => plek(i).join(',')).join('  ') : ''}`);
  for (const f of fouten) console.log('  overgeslagen:', f);
  if (!optie('--droogloop')) fs.writeFileSync(path.join(MAPS, `${id}.vdm`), encodeMap(header, blocks));
})();
