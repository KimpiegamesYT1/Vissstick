// Decoraties uit de mapheader: schilderijen, item frames en harnasstandaards.
// Alles wordt zelf getekend (eigen pixel-art, geen Mojang-texturen): schilderijen als CanvasTexture,
// item frames als doorzichtige textuur met een eigen icoontje, harnasstandaards als eenvoudige blokken.
// De header kan helemaal geen decoraties hebben (complex-map); dan doet deze klasse niets.

import * as THREE from '/vendor/three/three.module.js';

// Pixels per blok: een schilderij van 1×1 is 16×16 pixels, 2×1 is 32×16, enz.
const P = 16;
const HALF_PIXEL = 1 / 32;   // schilderij hangt nét voor de muur

// Maten van alle schilderijvarianten (breedte × hoogte in blokken), uit de registry.
// Onbekende varianten vallen terug op 1×1.
const SCHILDERIJ_MATEN = {
  alban: [1, 1],
  aztec: [1, 1],
  aztec2: [1, 1],
  backyard: [3, 4],
  baroque: [2, 2],
  bomb: [1, 1],
  bouquet: [3, 3],
  burning_skull: [4, 4],
  bust: [2, 2],
  cavebird: [3, 3],
  changing: [4, 2],
  cotan: [3, 3],
  courbet: [2, 1],
  creebet: [2, 1],
  donkey_kong: [4, 3],
  earth: [2, 2],
  endboss: [3, 3],
  fern: [3, 3],
  fighters: [4, 2],
  finding: [4, 2],
  fire: [2, 2],
  graham: [1, 2],
  humble: [2, 2],
  kebab: [1, 1],
  lowmist: [4, 2],
  match: [2, 2],
  meditative: [1, 1],
  orb: [4, 4],
  owlemons: [3, 3],
  passage: [4, 2],
  pigscene: [4, 4],
  plant: [1, 1],
  pointer: [4, 4],
  pond: [3, 4],
  pool: [2, 1],
  prairie_ride: [1, 2],
  sea: [2, 1],
  skeleton: [4, 3],
  skull_and_roses: [2, 2],
  stage: [2, 2],
  sunflowers: [3, 3],
  sunset: [2, 1],
  tides: [3, 3],
  unpacked: [4, 4],
  void: [2, 2],
  wanderer: [1, 2],
  wasteland: [1, 1],
  water: [2, 2],
  wind: [2, 2],
  wither: [2, 2],
};

// Kleurenpaletten voor de generieke schilderijen. Per variant deterministisch gekozen.
const PALETTEN = [
  {
    luchtTop: [104, 168, 214], luchtOnder: [196, 226, 240], zon: [255, 240, 178], wolk: [248, 250, 252],
    ver: [96, 124, 140], dicht: [72, 116, 74], grond: [70, 112, 54], gras: [96, 146, 66],
    water: [78, 142, 178], waterDiep: [34, 84, 118], waterLicht: [176, 216, 232],
    stengel: [58, 108, 52], bloemen: [[224, 96, 92], [240, 196, 84], [212, 132, 196], [246, 246, 236]],
    kleding: [58, 74, 108], huid: [228, 184, 146], huidDonker: [196, 150, 116], haar: [74, 50, 38],
    ogen: [40, 42, 52], mond: [150, 82, 74],
    portretAchter: [[52, 58, 78], [30, 34, 48]],
    abstract: [[226, 104, 88], [240, 196, 92], [96, 158, 176], [92, 132, 96], [236, 234, 224], [60, 64, 82]],
    achter: [238, 232, 214],
  },
  {
    luchtTop: [70, 96, 150], luchtOnder: [232, 166, 120], zon: [252, 206, 128], wolk: [244, 210, 196],
    ver: [104, 92, 116], dicht: [70, 82, 76], grond: [82, 86, 64], gras: [116, 116, 72],
    water: [92, 112, 146], waterDiep: [44, 58, 88], waterLicht: [196, 178, 170],
    stengel: [72, 92, 60], bloemen: [[236, 142, 84], [244, 206, 124], [186, 108, 118], [244, 236, 214]],
    kleding: [92, 64, 68], huid: [232, 190, 156], huidDonker: [196, 150, 122], haar: [58, 42, 34],
    ogen: [38, 34, 40], mond: [156, 88, 78],
    portretAchter: [[84, 62, 66], [42, 32, 38]],
    abstract: [[196, 96, 74], [226, 166, 92], [96, 122, 150], [108, 118, 82], [232, 220, 200], [56, 50, 62]],
    achter: [228, 214, 194],
  },
  {
    luchtTop: [124, 196, 206], luchtOnder: [222, 242, 230], zon: [252, 244, 196], wolk: [252, 254, 252],
    ver: [110, 148, 138], dicht: [66, 126, 96], grond: [58, 100, 62], gras: [86, 138, 82],
    water: [68, 156, 158], waterDiep: [28, 88, 100], waterLicht: [186, 232, 224],
    stengel: [52, 110, 62], bloemen: [[246, 248, 244], [238, 154, 178], [236, 206, 96], [180, 132, 214]],
    kleding: [52, 96, 92], huid: [224, 180, 140], huidDonker: [190, 146, 110], haar: [62, 46, 34],
    ogen: [34, 44, 46], mond: [148, 84, 74],
    portretAchter: [[54, 84, 84], [30, 50, 52]],
    abstract: [[76, 166, 152], [232, 216, 132], [216, 108, 96], [92, 118, 168], [238, 242, 236], [48, 62, 70]],
    achter: [236, 240, 228],
  },
  {
    luchtTop: [88, 132, 188], luchtOnder: [214, 224, 240], zon: [250, 236, 182], wolk: [250, 252, 254],
    ver: [116, 126, 158], dicht: [78, 104, 96], grond: [76, 92, 74], gras: [104, 126, 84],
    water: [86, 124, 172], waterDiep: [38, 62, 104], waterLicht: [190, 210, 234],
    stengel: [62, 96, 66], bloemen: [[226, 118, 156], [238, 220, 130], [156, 186, 232], [244, 244, 238]],
    kleding: [66, 72, 108], huid: [226, 186, 152], huidDonker: [192, 150, 120], haar: [70, 54, 44],
    ogen: [40, 40, 52], mond: [154, 92, 84],
    portretAchter: [[50, 58, 88], [28, 34, 56]],
    abstract: [[122, 116, 190], [226, 170, 108], [116, 172, 156], [214, 108, 116], [238, 236, 228], [48, 52, 74]],
    achter: [234, 232, 222],
  },
];

// Kleine deterministische random per tekst (variant- of itemnaam).
function zaad(tekst) {
  let h = 2166136261;
  for (let i = 0; i < tekst.length; i++) h = Math.imul(h ^ tekst.charCodeAt(i), 16777619);
  return h >>> 0;
}
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
const kleur = c => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
const meng = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function maakDoek(breedte, hoogte) {
  const cv = document.createElement('canvas');
  cv.width = breedte;
  cv.height = hoogte;
  const g = cv.getContext('2d');
  g.imageSmoothingEnabled = false;
  return { cv, g };
}
function vak(g, x, y, w, h, c) { g.fillStyle = kleur(c); g.fillRect(x, y, w, h); }
function punt(g, x, y, c) { g.fillStyle = kleur(c); g.fillRect(x, y, 1, 1); }

// Lucht als verticale kleurbanden (pixel-art, dus geen vloeiende gradient).
function lucht(g, W, H, pal, tot = H) {
  for (let y = 0; y < tot; y++) vak(g, 0, y, W, 1, meng(pal.luchtTop, pal.luchtOnder, y / Math.max(1, tot - 1)));
}
// Volle schijf (zon, maan, bes, oog).
function schijf(g, cx, cy, r, c) {
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++)
    if (x * x + y * y <= r * r + r * 0.4) punt(g, cx + x, cy + y, c);
}
// Heuvels: een rij kolommen waarvan de bovenkant golft; vult door tot de onderkant van het doek.
function heuvels(g, W, H, r, c, top, hoogte) {
  const f1 = 0.6 + r() * 1.2, f2 = 1.8 + r() * 1.8, fase = r() * Math.PI * 2;
  for (let x = 0; x < W; x++) {
    const t = x / Math.max(1, W - 1);
    const h = Math.round(hoogte * (0.55 + 0.3 * Math.sin(fase + t * f1 * Math.PI * 2) + 0.15 * Math.sin(fase * 1.7 + t * f2 * Math.PI * 2)));
    vak(g, x, top - h, 1, H - (top - h), c);
  }
}

// Landschap: lucht, zon, wolken, twee heuvellagen en een grasstrook.
function tekenLandschap(g, W, H, r, pal) {
  lucht(g, W, H, pal);
  schijf(g, Math.round(W * (0.18 + r() * 0.64)), Math.round(H * (0.12 + r() * 0.14)), Math.max(2, Math.round(Math.min(W, H) * 0.08)), pal.zon);
  for (let i = 0; i < 2; i++) {
    const cw = Math.max(3, Math.round(W * (0.16 + r() * 0.14)));
    const ch = Math.max(1, Math.round(H * 0.05));
    const cx = Math.round(cw + r() * Math.max(1, W - cw * 3));
    const cy = Math.round(H * (0.14 + r() * 0.22));
    vak(g, cx - cw, cy, cw * 2, ch, pal.wolk);
    vak(g, cx - Math.round(cw * 0.6), cy - ch, Math.max(2, Math.round(cw * 1.2)), ch, pal.wolk);
  }
  const basis = Math.round(H * 0.58);
  heuvels(g, W, H, r, pal.ver, basis, Math.round(H * 0.24));
  heuvels(g, W, H, r, pal.dicht, basis + Math.round(H * 0.12), Math.round(H * 0.2));
  vak(g, 0, Math.round(H * 0.82), W, H, pal.grond);
  for (let i = 0; i < Math.round(W * H / 80); i++)
    punt(g, Math.floor(r() * W), Math.round(H * 0.83 + r() * H * 0.16), pal.gras);
}

// Zee: lucht met horizon, water in banden, golfjes en een klein zeilbootje.
function tekenZee(g, W, H, r, pal) {
  const horizon = Math.round(H * 0.44);
  lucht(g, W, H, pal, horizon);
  schijf(g, Math.round(W * (0.18 + r() * 0.64)), Math.round(H * 0.15), Math.max(2, Math.round(Math.min(W, H) * 0.07)), pal.zon);
  vak(g, 0, horizon - 1, W, 1, pal.waterLicht);
  for (let y = horizon; y < H; y++)
    vak(g, 0, y, W, 1, meng(pal.waterDiep, pal.water, (y - horizon) / Math.max(1, H - horizon)));
  for (let i = 0; i < Math.round(W * H / 55); i++) {
    const y = horizon + Math.floor(r() * (H - horizon));
    const x = Math.floor(r() * Math.max(1, W - 2));
    punt(g, x, y, pal.waterLicht);
    punt(g, x + 1, y, pal.waterLicht);
  }
  // Bootje: donkere romp en een driehoekig zeil.
  const bx = Math.round(W * (0.2 + r() * 0.5)), by = Math.round(H * 0.58);
  vak(g, bx, by, Math.max(3, Math.round(W * 0.12)), Math.max(1, Math.round(H * 0.03)), pal.haar);
  for (let i = 0; i < Math.round(H * 0.16); i++)
    vak(g, bx + Math.round(W * 0.05), by - i - 1, Math.max(1, Math.round((H * 0.16 - i) * 0.35)), 1, pal.wolk);
}

// Portret: donkere achtergrond, schouders, hoofd en een eenvoudig gezicht.
function tekenPortret(g, W, H, r, pal) {
  const [a, b] = pal.portretAchter;
  for (let y = 0; y < H; y++) vak(g, 0, y, W, 1, meng(a, b, y / Math.max(1, H - 1)));
  const cx = Math.round(W / 2);
  const schouder = Math.round(W * (0.62 + r() * 0.12)), schTop = Math.round(H * 0.7);
  for (let y = schTop; y < H; y++) {
    const t = (y - schTop) / Math.max(1, H - schTop);
    const breed = Math.round(schouder * (0.55 + 0.45 * t));
    vak(g, cx - Math.round(breed / 2), y, breed, 1, pal.kleding);
  }
  const hb = Math.max(5, Math.round(W * 0.34)), hh = Math.max(6, Math.round(H * 0.36));
  const hx = cx - Math.floor(hb / 2), hy = Math.round(H * 0.24);
  vak(g, cx - Math.round(W * 0.08), hy + hh, Math.round(W * 0.16), Math.round(H * 0.1), pal.huidDonker);
  vak(g, hx + 1, hy, hb - 2, hh, pal.huid);
  vak(g, hx, hy + 2, hb, hh - 4, pal.huid);
  vak(g, hx - 1, hy, hb + 2, Math.max(2, Math.round(hh * 0.26)), pal.haar);
  const oogY = hy + Math.round(hh * 0.5), oogX = Math.round(hb * 0.22);
  punt(g, cx - oogX, oogY, pal.ogen);
  punt(g, cx + oogX, oogY, pal.ogen);
  vak(g, cx - Math.round(hb * 0.1), hy + Math.round(hh * 0.8), Math.max(1, Math.round(hb * 0.2)), 1, pal.mond);
}

// Bloemen: graspatroon met stengels en kleurige bloemkoppen.
function tekenBloemen(g, W, H, r, pal) {
  vak(g, 0, 0, W, H, pal.grond);
  for (let y = 0; y < H; y += 3)
    for (let x = (y / 3 | 0) % 2; x < W; x += 3) punt(g, x, y, pal.gras);
  const n = Math.max(3, Math.round(W * H / 130));
  for (let i = 0; i < n; i++) {
    const x = Math.floor(r() * W);
    const hoogte = Math.round(H * (0.28 + r() * 0.42));
    const top = H - hoogte;
    for (let y = top; y < H; y++) punt(g, x, y, pal.stengel);
    // Een blaadje halverwege de stengel.
    punt(g, x + 1, H - Math.round(hoogte * 0.35), pal.stengel);
    punt(g, x + 2, H - Math.round(hoogte * 0.35) - 1, pal.stengel);
    const c = pal.bloemen[Math.floor(r() * pal.bloemen.length)];
    punt(g, x, top - 1, c);
    punt(g, x - 1, top, c);
    punt(g, x + 1, top, c);
    punt(g, x, top + 1, c);
    punt(g, x, top, pal.achter);
  }
}

// Abstract: een raster van kleurvlakken en cirkels.
function tekenAbstract(g, W, H, r, pal) {
  vak(g, 0, 0, W, H, pal.achter);
  const cellen = Math.max(2, Math.round(Math.min(W, H) / 12));
  const cw = Math.max(2, Math.round(W / cellen)), ch = Math.max(2, Math.round(H / cellen));
  for (let cy = 0; cy * ch < H; cy++)
    for (let cx = 0; cx * cw < W; cx++) {
      if (r() < 0.42) continue;
      const c = pal.abstract[Math.floor(r() * pal.abstract.length)];
      const x = cx * cw, y = cy * ch;
      if (r() < 0.35) schijf(g, x + (cw >> 1), y + (ch >> 1), Math.max(1, Math.min(cw, ch) >> 1), c);
      else vak(g, x, y, cw, ch, c);
    }
  // Een paar diagonale strepen voor beweging.
  for (let i = 0; i < 3; i++) {
    const c = pal.abstract[(i + 1) % pal.abstract.length];
    const x0 = Math.floor(r() * W), y0 = Math.floor(r() * H);
    for (let k = 0; k < Math.min(W, H) * 0.5; k++) punt(g, x0 + k, y0 + k, c);
  }
}

// De eigen alban-scène (16×16): man met fez naast een huis en een struik.
const ALBAN_KLEUREN = {
  s: [142, 201, 232], g: [112, 154, 69], k: [106, 72, 42], f: [230, 185, 143],
  h: [192, 57, 43], m: [63, 95, 143], w: [216, 185, 138], r: [164, 71, 59],
  n: [74, 111, 143], b: [63, 111, 51], t: [90, 143, 69],
};
const ALBAN = [
  'ssssssssssssssss',
  'ssssssssssssssss',
  'ssssssssrrrrrsss',
  'sssssssrrrrrrrss',
  'sssssssswwwwwwws',
  'sssssssswnnwwwws',
  'sshhhssswnnwwwws',
  'ssfffssswwwwwwws',
  'ssmmmssswwwkkwws',
  'ssmmmssswwwkkwws',
  'ssmmmssswwwkkwws',
  'ggkkkggggggggggg',
  'gggggggggggggggg',
  'gggtttgggggggggg',
  'ggbbbbbggggggggg',
  'ggbbbbbggggggggg',
];
function tekenAlban(g) {
  ALBAN.forEach((rij, y) => {
    for (let x = 0; x < rij.length; x++) {
      const c = ALBAN_KLEUREN[rij[x]];
      if (c) punt(g, x, y, c);
    }
  });
}

const TEKENAARS = [tekenLandschap, tekenZee, tekenPortret, tekenBloemen, tekenAbstract];

// Eén originele schilderijtextuur per variant (gedeelde cache in de klasse).
function schilderijTextuur(variant, w, h) {
  const { cv, g } = maakDoek(w * P, h * P);
  if (variant === 'alban') tekenAlban(g);
  else {
    const zaadje = zaad(variant);
    const pal = PALETTEN[zaad(`${variant}:palet`) % PALETTEN.length];
    TEKENAARS[zaadje % TEKENAARS.length](g, w * P, h * P, rng(zaadje), pal);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Item frames: houten rand met een doorzichtig midden en (als er een item in zit) een eigen icoontje.
const ITEM_KLEUREN = [[198, 78, 70], [78, 130, 186], [92, 158, 96], [214, 174, 74], [162, 96, 178], [226, 226, 220]];

// Een simpel icoon van 8×8 pixels in de opgegeven kleur (zwaard, appel of blok).
function tekenIcoon(g, c, vorm) {
  const licht = meng(c, [255, 255, 255], 0.35), donker = meng(c, [24, 24, 30], 0.45);
  if (vorm === 0) {   // zwaard, diagonaal
    for (let i = 1; i < 7; i++) { punt(g, i, 7 - i, c); punt(g, i + 1, 7 - i, licht); }
    punt(g, 1, 5, donker); punt(g, 2, 6, donker); punt(g, 0, 6, donker); punt(g, 1, 7, donker);
  } else if (vorm === 1) {   // appel
    schijf(g, 4, 4, 3, c);
    punt(g, 2, 2, licht); punt(g, 3, 2, licht);
    punt(g, 4, 0, donker); punt(g, 5, 0, donker);
  } else {   // blok / staaf
    vak(g, 1, 2, 6, 4, c);
    vak(g, 1, 2, 6, 1, licht);
    vak(g, 1, 5, 6, 1, donker);
    punt(g, 0, 3, donker); punt(g, 7, 3, donker);
  }
}

function frameTextuur(item, rot) {
  const { cv, g } = maakDoek(P, P);
  vak(g, 0, 0, P, P, [107, 74, 47]);   // donker hout
  g.clearRect(2, 2, P - 4, P - 4);     // midden helemaal doorzichtig
  vak(g, 0, 0, P, 1, [138, 98, 56]);   // licht boven
  vak(g, 0, 0, 1, P, [138, 98, 56]);   // licht links
  vak(g, 0, P - 1, P, 1, [74, 49, 32]);   // donker onder
  vak(g, P - 1, 0, 1, P, [74, 49, 32]);   // donker rechts
  if (item) {
    const c = ITEM_KLEUREN[zaad(item) % ITEM_KLEUREN.length];
    g.save();
    g.translate(P / 2, P / 2);
    g.rotate(((rot | 0) % 8) * Math.PI / 4);
    g.translate(-4, -4);
    tekenIcoon(g, c, zaad(item) % 3);
    g.restore();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function zonderPrefix(id) {
  return String(id ?? '').replace(/^minecraft:/, '');
}

export class Decoraties {
  // decoraties: header.decoraties; size: [sx, sy, sz]; group: de groep van de wereld.
  constructor({ decoraties, size, group }) {
    this.size = size;
    this.group = new THREE.Group();
    group.add(this.group);
    this.geometries = new Set();
    this.materials = new Set();
    this.textures = new Set();
    this.schilderijen = new Map();   // variant -> textuur (één per variant)
    this.frames = new Map();         // "item|rot" -> textuur
    this.hout = null;
    this.grijs = null;
    for (const d of decoraties || []) this.plaats(d);
  }

  // Alles van de videokaart halen en de eigen groep losmaken.
  dispose() {
    this.group.removeFromParent();
    this.group.clear();
    for (const geo of this.geometries) geo.dispose();
    for (const mat of this.materials) mat.dispose();
    for (const tex of this.textures) tex.dispose();
    this.geometries.clear();
    this.materials.clear();
    this.textures.clear();
    this.schilderijen.clear();
    this.frames.clear();
  }

  plaats(d) {
    if (!d) return;
    if (d.soort === 'schilderij') this.schilderij(d);
    else if (d.soort === 'itemframe') this.itemframe(d);
    else if (d.soort === 'harnasstandaard') this.harnasstandaard(d);
  }

  // Waar hangt een vlak van w×h blokken? Geeft { midden, rotatie } of null als het buiten de kaart valt.
  plaatsing(d, w, h) {
    const x = Number(d.x), y = Number(d.y), z = Number(d.z);
    if (![x, y, z].every(Number.isFinite)) return null;
    const bx = Math.floor(x), by = Math.floor(y), bz = Math.floor(z);
    const [sx, sy, sz] = this.size;
    if (bx < 0 || by < 0 || bz < 0 || by + h > sy) return null;
    const facing = ((Number(d.facing) | 0) % 4 + 4) % 4;
    if (facing === 0 || facing === 2) {
      if (bx + w > sx || bz >= sz) return null;
      const midden = [bx + w / 2, by + h / 2, facing === 0 ? bz + HALF_PIXEL : bz + 1 - HALF_PIXEL];
      return { midden, rotatie: facing === 0 ? 0 : Math.PI };
    }
    if (bx >= sx || bz + w > sz) return null;
    const midden = [facing === 1 ? bx + 1 - HALF_PIXEL : bx + HALF_PIXEL, by + h / 2, bz + w / 2];
    return { midden, rotatie: facing === 1 ? -Math.PI / 2 : Math.PI / 2 };
  }

  schilderij(d) {
    const variant = zonderPrefix(d.variant).toLowerCase();
    const [w, h] = SCHILDERIJ_MATEN[variant] || [1, 1];
    const plek = this.plaatsing(d, w, h);
    if (!plek) return;
    let tex = this.schilderijen.get(variant);
    if (!tex) {
      tex = schilderijTextuur(variant, w, h);
      this.schilderijen.set(variant, tex);
      this.textures.add(tex);
    }
    const geo = new THREE.PlaneGeometry(w, h);
    const mat = new THREE.MeshLambertMaterial({ map: tex });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(plek.midden[0], plek.midden[1], plek.midden[2]);
    mesh.rotation.y = plek.rotatie;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.userData.noAO = true;
    mesh.userData.chunk = true;
    this.group.add(mesh);
    this.geometries.add(geo);
    this.materials.add(mat);
  }

  itemframe(d) {
    const plek = this.plaatsing(d, 1, 1);
    if (!plek) return;
    const item = d.item ? zonderPrefix(d.item) : null;
    const rot = ((Number(d.rot) | 0) % 8 + 8) % 8;
    const sleutel = `${item || '-'}|${rot}`;
    let tex = this.frames.get(sleutel);
    if (!tex) {
      tex = frameTextuur(item, rot);
      this.frames.set(sleutel, tex);
      this.textures.add(tex);
    }
    const geo = new THREE.PlaneGeometry(1, 1);
    const mat = new THREE.MeshLambertMaterial({ map: tex, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(plek.midden[0], plek.midden[1], plek.midden[2]);
    mesh.rotation.y = plek.rotatie;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.userData.noAO = true;
    mesh.userData.chunk = true;
    this.group.add(mesh);
    this.geometries.add(geo);
    this.materials.add(mat);
  }

  harnasstandaard(d) {
    if (d.onzichtbaar) return;
    const x = Number(d.x), y = Number(d.y), z = Number(d.z);
    if (![x, y, z].every(Number.isFinite)) return;
    const [sx, sy, sz] = this.size;
    if (x < 0 || y < 0 || z < 0 || x >= sx || y >= sy || z >= sz) return;

    const stand = new THREE.Group();
    stand.position.set(x, y, z);
    stand.rotation.y = -(Number(d.yaw) || 0) * Math.PI / 180;
    if (d.small) stand.scale.setScalar(0.5);

    this.hout ??= this.maakMateriaal(0x9c7a4d);
    this.grijs ??= this.maakMateriaal(0x8c8c92);
    if (d.plaat !== false) this.box(stand, [12, 1, 12], [0, 0.5, 0], this.grijs);   // basisplaat
    this.box(stand, [2, 11, 2], [-2, 6.5, 0], this.hout);                          // benen
    this.box(stand, [2, 11, 2], [2, 6.5, 0], this.hout);
    this.box(stand, [6, 11, 3], [0, 17.5, 0], this.hout);                          // lijf
    this.box(stand, [8, 8, 8], [0, 27, 0], this.hout);                             // hoofd
    if (d.arms) {
      this.box(stand, [2, 11, 2], [-4, 17.5, 0], this.hout);                       // armen
      this.box(stand, [2, 11, 2], [4, 17.5, 0], this.hout);
    }
    this.group.add(stand);
  }

  maakMateriaal(hex) {
    const mat = new THREE.MeshLambertMaterial({ color: hex });
    this.materials.add(mat);
    return mat;
  }

  // Eén blok Doos in pixels van 1/16 blok, met het midden in pixels (zoals een Minecraft-model).
  box(parent, maat, midden, mat) {
    const s = 1 / 16;
    const geo = new THREE.BoxGeometry(maat[0] * s, maat[1] * s, maat[2] * s);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(midden[0] * s, midden[1] * s, midden[2] * s);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.chunk = true;
    parent.add(mesh);
    this.geometries.add(geo);
  }
}
