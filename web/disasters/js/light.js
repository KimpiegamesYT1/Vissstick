// Lichtberekening per blok (0..15), zoals in Minecraft. Geen afhankelijkheden: wordt gebruikt
// in de browser (world.js) én door het omzetscript (lampen plaatsen op donkere plekken).
//
// Daglicht valt recht naar beneden tot het iets raakt en stroomt daarna zijwaarts (en door glas)
// naar binnen, één niveau zwakker per blok. Lampen geven hun eigen licht.
//
// Lamplicht heeft ook een kleur (zie LICHTKLEUREN). Die zit in dezelfde byte: sterkte × 16 + kleur. Doordat we op die hele
// waarde vergelijken wint overal het sterkste licht en bij gelijke sterkte de hoogste kleur. De uitkomst hangt dus niet
// af van de volgorde, en gekleurd licht kost geen extra geheugen of rekenrondes. Daglicht is gewoon 0..15.

// Textures met gaten (bladeren, ladders, planten): laten licht door, maar dempen het.
export const CUTOUT = new Set(['bladeren', 'ladder', 'plant', 'bloem_rood', 'bloem_roze', 'bloem_paars', 'bloem_geel', 'bloem_blauw', 'bloem_wit']);

// Kleuren van lamplicht (hooguit 16): r, g, b en hoe fel het is. Het nummer staat in de onderste 4 bits van een lampwaarde.
// Bewust alleen natuurlijke tinten die dicht bij elkaar liggen (van kaarslicht tot koel daglicht): fel gekleurd licht oogt lelijk.
export const LICHTKLEUREN = [
  [1.0, 0.86, 0.68, 1],       // 0 gewone lamp: warm wit
  [1.0, 0.8, 0.56, 1],        // 1 gloeisteen, lantaarn, kroonluchter: zacht amber
  [1.0, 0.75, 0.48, 1],       // 2 fakkel, kaars, pompoen: vuurlicht
  [1.0, 0.62, 0.36, 1.1],     // 3 lava, redstonefakkel: gloed
  [0.84, 0.94, 1.0, 1],       // 4 zeelantaarn, baken, zielenvuur: koel wit
  [0.95, 0.97, 1.0, 1],       // 5 tl-balk: helder wit
];

// Eigen licht van een paletregel: [sterkte 0..15, kleur].
const LAMPEN = {   // vorm -> licht
  lantaarn: [14, 1], kroon: [15, 1], hanglamp: [14, 0], wandlamp: [12, 1], kooilamp: [13, 0], tl: [15, 5], staaf: [13, 4], kaars: [7, 2],
};
function eigenLicht(m, kleur, shape, tex) {
  const vorm = shape.split(':')[0];
  if (tex === 'lava') return [15, 3];
  if (tex === 'ketel_lava') return [12, 3];
  if (vorm === 'fakkel') return tex.endsWith('_rood') ? [7, 3] : tex.endsWith('_blauw') ? [11, 4] : [13, 2];
  if (tex === 'lantaarn_blauw') return [11, 4];
  if (LAMPEN[vorm]) return LAMPEN[vorm];
  if (!m.lichtgevend) return [0, 0];
  if (kleur === 0xf2d48a) return [15, 1];
  if (kleur === 0xd6ece4 || kleur === 0x9fe6db) return [15, 4];
  return tex === 'pilaar' ? [13, 2] : [15, 0];
}

// Hoe een paletregel met licht omgaat. materials = header.materials, entry = [material, kleur, vorm, texture].
export function lightProps(materials, entry, index) {
  if (index === 0) return { blocksLight: false, lightCost: 1, emits: 0, lichtkleur: 0 };
  const [matId, kleur, shape, tex] = entry;
  const m = materials[matId] || {};
  const filtered = CUTOUT.has(tex) || !!m.vloeibaar;
  const solid = !!m.vast && !m.doorzichtig && !CUTOUT.has(tex);
  const [emits, lichtkleur] = eigenLicht(m, kleur, shape, tex);
  return {
    // Halve platen en trappen houden ook licht tegen (anders lekt daglicht door plafonds).
    // Lampen houden daglicht tegen, maar geven zelf licht.
    blocksLight: solid && (shape === 'vol' || /^(onder|boven|trap)/.test(shape)),
    lightCost: filtered ? 2 : 1,
    emits, lichtkleur,
  };
}

// Snelle tabellen per bloksoort: kosten (0 = houdt licht tegen) en eigen licht. Eén keer per props-lijst.
// lampCost en emits rekenen in lampwaarden (sterkte × 16 + kleur).
const tableCache = new WeakMap();
function lightTables(props) {
  let t = tableCache.get(props);
  if (!t) {
    t = {
      cost: Uint8Array.from(props, p => p.blocksLight ? 0 : p.lightCost),
      lampCost: Uint8Array.from(props, p => p.blocksLight ? 0 : p.lightCost * 16),
      emits: Uint8Array.from(props, p => p.emits ? p.emits * 16 + (p.lichtkleur || 0) : 0),
    };
    tableCache.set(props, t);
  }
  return t;
}

// Groeiende rij indexen (hergebruikt tussen berekeningen, dus geen nieuwe arrays per verandering).
class IndexQueue {
  constructor() { this.a = new Int32Array(1 << 16); this.n = 0; }
  push(v) {
    if (this.n === this.a.length) { const b = new Int32Array(this.a.length * 2); b.set(this.a); this.a = b; }
    this.a[this.n++] = v;
  }
}
const SKY_Q = new IndexQueue(), LAMP_Q = new IndexQueue();

// Verspreidt licht vanaf de blokken in `queue` (indexen) door de wereld.
// Alleen voor gewone waarden 0..15 (dus zonder lichtkleur).
// Met `region` ({x0,y0,z0,x1,y1,z1}, inclusief) wordt alleen binnen dat gebied licht geschreven.
export function flood(light, queue, size, blocks, props, region = null) {
  SKY_Q.n = 0;
  for (const i of queue) SKY_Q.push(i);
  spread(light, SKY_Q, size, blocks, lightTables(props).cost, 1, region);
}

// min = de laagste waarde die nog licht is: 1 voor daglicht, 16 voor lamplicht (sterkte 1).
function spread(light, q, size, blocks, cost, min, region = null, note = null) {
  const [sx, sy, sz] = size;
  const sxz = sx * sz;
  const r = region || { x0: 0, y0: 0, z0: 0, x1: sx - 1, y1: sy - 1, z1: sz - 1 };
  const { x0, y0, z0, x1, y1, z1 } = r;
  let head = 0;
  while (head < q.n) {
    const i = q.a[head++];
    const L = light[i];
    if (L < min * 2) continue;
    const y = (i / sxz) | 0, rest = i - y * sxz, z = (rest / sx) | 0, x = rest - z * sx;
    let j, c, v;
    if (x < x1) { j = i + 1; c = cost[blocks[j]]; if (c && (v = L - c) >= min && v > light[j]) { light[j] = v; if (note) note(j); q.push(j); } }
    if (x > x0) { j = i - 1; c = cost[blocks[j]]; if (c && (v = L - c) >= min && v > light[j]) { light[j] = v; if (note) note(j); q.push(j); } }
    if (y < y1) { j = i + sxz; c = cost[blocks[j]]; if (c && (v = L - c) >= min && v > light[j]) { light[j] = v; if (note) note(j); q.push(j); } }
    if (y > y0) { j = i - sxz; c = cost[blocks[j]]; if (c && (v = L - c) >= min && v > light[j]) { light[j] = v; if (note) note(j); q.push(j); } }
    if (z < z1) { j = i + sx; c = cost[blocks[j]]; if (c && (v = L - c) >= min && v > light[j]) { light[j] = v; if (note) note(j); q.push(j); } }
    if (z > z0) { j = i - sx; c = cost[blocks[j]]; if (c && (v = L - c) >= min && v > light[j]) { light[j] = v; if (note) note(j); q.push(j); } }
  }
}

// Licht voor de hele wereld.
export function computeLight(size, blocks, props) {
  const n = size[0] * size[1] * size[2];
  const sky = new Uint8Array(n), lamp = new Uint8Array(n);
  relight(size, blocks, props, sky, lamp, { x0: 0, y0: 0, z0: 0, x1: size[0] - 1, y1: size[1] - 1, z1: size[2] - 1 });
  return { sky, lamp };
}

// Hoe ver een verandering het licht kan beïnvloeden: licht reikt hooguit 15 blokken,
// en daglicht valt recht naar beneden (dus de kolommen onder een verandering helemaal tot de bodem).
export function lightRegion(size, box) {
  const R = 15;
  return {
    x0: Math.max(0, box.x0 - R), x1: Math.min(size[0] - 1, box.x1 + R),
    y0: 0, y1: Math.min(size[1] - 1, box.y1 + R),
    z0: Math.max(0, box.z0 - R), z1: Math.min(size[2] - 1, box.z1 + R),
  };
}

// Berekent het licht binnen `r` opnieuw; daarbuiten moet het al kloppen (en blijft het gelijk).
// Het licht van net buiten het gebied stroomt mee naar binnen, zodat de uitkomst precies gelijk is
// aan een volledige berekening. Geeft de indexen terug waar het licht veranderd is.
let OLD = new Uint8Array(0);
export function relight(size, blocks, props, sky, lamp, r) {
  const [sx, sy, sz] = size;
  const sxz = sx * sz;
  const { cost, lampCost, emits } = lightTables(props);
  const changed = [];
  const nx = r.x1 - r.x0 + 1, nz = r.z1 - r.z0 + 1;
  const need = nx * (r.y1 - r.y0 + 1) * nz * 2;
  if (OLD.length < need) OLD = new Uint8Array(need);
  const old = OLD;

  // Oude waarden bewaren en het gebied leegmaken.
  let k = 0;
  for (let y = r.y0; y <= r.y1; y++)
    for (let z = r.z0; z <= r.z1; z++) {
      const row = y * sxz + z * sx;
      for (let x = r.x0; x <= r.x1; x++, k += 2) {
        const i = row + x;
        old[k] = sky[i]; old[k + 1] = lamp[i];
        sky[i] = 0; lamp[i] = 0;
      }
    }

  // Daglicht: recht naar beneden vanaf de bovenkant van de map.
  const skyQ = SKY_Q, lampQ = LAMP_Q;
  skyQ.n = 0; lampQ.n = 0;
  for (let z = r.z0; z <= r.z1; z++)
    for (let x = r.x0; x <= r.x1; x++) {
      let L = 15;
      for (let y = sy - 1; y >= r.y0 && L > 0; y--) {
        const i = y * sxz + z * sx + x;
        const c = cost[blocks[i]];
        if (!c) break;
        if (c > 1) L -= c;
        if (y <= r.y1) { sky[i] = Math.max(0, L); skyQ.push(i); }
      }
    }
  // Licht dat van buiten de map naar binnen komt (de zijkanten zijn open lucht), en lampen.
  for (let y = r.y0; y <= r.y1; y++)
    for (let z = r.z0; z <= r.z1; z++)
      for (let x = r.x0; x <= r.x1; x++) {
        const i = y * sxz + z * sx + x;
        const id = blocks[i];
        if ((x === 0 || z === 0 || x === sx - 1 || z === sz - 1) && cost[id] && sky[i] < 14) { sky[i] = 14; skyQ.push(i); }
        if (emits[id]) { lamp[i] = emits[id]; lampQ.push(i); }
      }
  // Licht van de blokken net buiten het gebied.
  for (let y = r.y0 - 1; y <= r.y1 + 1; y++)
    for (let z = r.z0 - 1; z <= r.z1 + 1; z++)
      for (let x = r.x0 - 1; x <= r.x1 + 1; x++) {
        if (x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1 && z >= r.z0 && z <= r.z1) {
          x = r.x1;   // binnenkant overslaan
          continue;
        }
        if (x < 0 || y < 0 || z < 0 || x >= sx || y >= sy || z >= sz) continue;
        const i = y * sxz + z * sx + x;
        if (sky[i] > 1) skyQ.push(i);
        if (lamp[i] > 1) lampQ.push(i);
      }
  spread(sky, skyQ, size, blocks, cost, 1, r);
  spread(lamp, lampQ, size, blocks, lampCost, 16, r);

  k = 0;
  for (let y = r.y0; y <= r.y1; y++)
    for (let z = r.z0; z <= r.z1; z++) {
      const row = y * sxz + z * sx;
      for (let x = r.x0; x <= r.x1; x++, k += 2) {
        const i = row + x;
        if (sky[i] !== old[k] || lamp[i] !== old[k + 1]) changed.push(i);
      }
    }
  return changed;
}

// ---------- Lokaal bijwerken na een blokwijziging (sneller dan de hele regio opnieuw) ----------
// Een gewone blokwijziging raakt maar een handvol lampen/lichtstralen. We werken het licht daarom bij
// met twee wachtrijen (eerst doven wat wegviel, dan opnieuw verspreiden vanaf de overgebleven bronnen), precies
// zoals de klassieke bloklicht-update. De uitkomst is gelijk aan een volledige herberekening (zie test-zinkgat.js).
//
// Daglicht bij het plaatsen van blokken (vallend puin dat landt, water dat stijgt): ook hier alleen doven wat van de
// oude toestand kwam en daarna opnieuw verspreiden. De hele regio opnieuw kostte 20 tot 45 ms zodra puin verspreid
// over de map tegelijk landde (de regio is dan de halve map); de uitkomst is precies gelijk.
let KOL_MARK = new Uint32Array(0), KOL_GEN = 0;
const KOLOMMEN = new IndexQueue();
function relightSkyLokaal(size, blocks, sky, cost, changed, add) {
  const [sx, sy, sz] = size, sxz = sx * sz;
  const rem = REM_Q, q = SKY_Q, kol = KOLOMMEN;
  rem.n = q.n = kol.n = 0;
  if (KOL_MARK.length < sxz) KOL_MARK = new Uint32Array(sxz);
  if (++KOL_GEN === 0) { KOL_MARK.fill(0); KOL_GEN = 1; }
  // Kolommen waar iets veranderde of doofde: daar worden rechtstreeks daglicht en de open zijkant opnieuw gezet.
  const kolom = c => { if (KOL_MARK[c] !== KOL_GEN) { KOL_MARK[c] = KOL_GEN; kol.push(c); } };
  // 1. Doven: recht zonlicht dat niet meer klopt. `oud` is de bovengrens van het oude rechte licht in deze kolom (dat
  // wordt naar beneden nooit sterker); alleen waarden die daarvan kunnen komen gaan uit.
  for (let k = 0; k < changed.length; k++) kolom(changed[k] % sxz);
  for (let k = 0, n = kol.n; k < n; k++) {
    let L = 15, oud = 15;
    for (let y = sy - 1; y >= 0 && (L > 0 || oud > 0); y--) {
      const j = y * sxz + kol.a[k], c = cost[blocks[j]], nu = sky[j];
      if (!c) L = 0; else if (c > 1) L = Math.max(0, L - c);
      if (nu < oud) oud = nu;
      if (oud > L && nu === oud) { sky[j] = 0; rem.push(j, nu); }
    }
  }
  for (let k = 0; k < changed.length; k++) {
    const i = changed[k], nu = sky[i];
    if (nu > 0) { sky[i] = 0; rem.push(i, nu); }
  }
  const verwerk = (j, L) => {
    const lj = sky[j];
    if (!lj) return;
    if (lj < L) { sky[j] = 0; rem.push(j, lj); }
    else if (lj > 1) q.push(j);   // kan niet van i komen: bron voor het herverspreiden
  };
  for (let head = 0; head < rem.n; head++) {
    const i = rem.a[head], L = rem.l[head];
    const y = (i / sxz) | 0, rest = i - y * sxz, z = (rest / sx) | 0, x = rest - z * sx;
    kolom(rest);
    if (x + 1 < sx) verwerk(i + 1, L);
    if (x > 0) verwerk(i - 1, L);
    if (y + 1 < sy) verwerk(i + sxz, L);
    if (y > 0) verwerk(i - sxz, L);
    if (z + 1 < sz) verwerk(i + sx, L);
    if (z > 0) verwerk(i - sx, L);
  }
  // 2. Bronnen terugzetten: recht zonlicht en licht van buiten de map (zie relight).
  const zet = zetter(sky, rem, add);
  for (let k = 0; k < kol.n; k++) {
    const c0 = kol.a[k], z = (c0 / sx) | 0, x = c0 - z * sx;
    let L = 15;
    for (let y = sy - 1; y >= 0; y--) {
      const j = y * sxz + c0, c = cost[blocks[j]];
      if (!c) break;
      if (c > 1) L -= c;
      if (L <= 0) break;
      if (sky[j] < L) { sky[j] = L; zet.meld(j); if (L > 1) q.push(j); }
    }
    if (x === 0 || z === 0 || x === sx - 1 || z === sz - 1)
      for (let y = 0; y < sy; y++) {
        const j = y * sxz + c0;
        if (cost[blocks[j]] && sky[j] < 14) { sky[j] = 14; zet.meld(j); q.push(j); }
      }
  }
  // 3. Licht dat er al was en nu bij de gewijzigde blokken naar binnen kan.
  for (let k = 0; k < changed.length; k++) {
    const i = changed[k];
    const y = (i / sxz) | 0, rest = i - y * sxz, z = (rest / sx) | 0, x = rest - z * sx;
    if (x + 1 < sx && sky[i + 1] > 1) q.push(i + 1);
    if (x > 0 && sky[i - 1] > 1) q.push(i - 1);
    if (y + 1 < sy && sky[i + sxz] > 1) q.push(i + sxz);
    if (y > 0 && sky[i - sxz] > 1) q.push(i - sxz);
    if (z + 1 < sz && sky[i + sx] > 1) q.push(i + sx);
    if (z > 0 && sky[i - sx] > 1) q.push(i - sx);
  }
  spread(sky, q, size, blocks, cost, 1, null, zet.meld);
  zet.klaar();
}

// Meldt alleen blokken waarvan het licht aan het eind echt anders is. Een gedoofd blok krijgt vaak precies zijn oude
// waarde terug; zonder deze controle werden daar chunks voor herbouwd die niet veranderd waren.
// rem = de gedoofde blokken met hun oude waarde (elk blok hooguit één keer).
let DOOF_MARK = new Uint32Array(0), DOOF_GEN = 0;
function zetter(licht, rem, add) {
  if (DOOF_MARK.length < licht.length) DOOF_MARK = new Uint32Array(licht.length);
  if (++DOOF_GEN === 0) { DOOF_MARK.fill(0); DOOF_GEN = 1; }
  const gen = DOOF_GEN;
  for (let k = 0; k < rem.n; k++) DOOF_MARK[rem.a[k]] = gen;
  return {
    meld: i => { if (DOOF_MARK[i] !== gen) add(i); },
    klaar: () => { for (let k = 0; k < rem.n; k++) if (licht[rem.a[k]] !== rem.l[k]) add(rem.a[k]); },
  };
}

// Alleen blokken weggehaald (naar lucht): daglicht kan daardoor alleen maar stijgen. We herberekenen alleen de
// kolommen waarin iets weg is (recht zonlicht) en verspreiden daarna bij wat er bij komt; de rest van het licht
// blijft staan. Ook dit geeft precies dezelfde uitkomst als de volledige herberekening hierboven.
function relightSkyIncrease(size, blocks, sky, cost, changed, add) {
  const [sx, sy, sz] = size, sxz = sx * sz;
  const q = SKY_Q;
  q.n = 0;
  const kolommen = new Set();
  for (let k = 0; k < changed.length; k++) {
    const i = changed[k], x = i % sx, z = ((i / sx) | 0) % sz, c = z * sx + x;
    if (kolommen.has(c)) continue;
    kolommen.add(c);
    let L = 15;
    for (let y = sy - 1; y >= 0; y--) {
      const j = y * sxz + c;
      const cc = cost[blocks[j]];
      if (!cc) break;
      if (cc > 1) L -= cc;
      if (L <= 0) break;
      if (sky[j] < L) { sky[j] = L; add(j); if (L > 1) q.push(j); }
    }
  }
  for (let k = 0; k < changed.length; k++) {
    const i = changed[k];
    const y = (i / sxz) | 0, rest = i - y * sxz, z = (rest / sx) | 0, x = rest - z * sx;
    // Aan de rand van de map komt er ook licht van opzij binnen (zie relight).
    if ((x === 0 || z === 0 || x === sx - 1 || z === sz - 1) && cost[blocks[i]] && sky[i] < 14) { sky[i] = 14; add(i); }
    if (sky[i] > 1) q.push(i);
    if (x + 1 < sx && sky[i + 1] > 1) q.push(i + 1);
    if (x > 0 && sky[i - 1] > 1) q.push(i - 1);
    if (y + 1 < sy && sky[i + sxz] > 1) q.push(i + sxz);
    if (y > 0 && sky[i - sxz] > 1) q.push(i - sxz);
    if (z + 1 < sz && sky[i + sx] > 1) q.push(i + sx);
    if (z > 0 && sky[i - sx] > 1) q.push(i - sx);
  }
  spread(sky, q, size, blocks, cost, 1, null, add);
}

class PairQueue {
  constructor() { this.a = new Int32Array(4096); this.l = new Uint8Array(4096); this.n = 0; }
  push(i, l) {
    if (this.n === this.a.length) {
      const cap = this.a.length * 2;
      const a = new Int32Array(cap); a.set(this.a); this.a = a;
      const b = new Uint8Array(cap); b.set(this.l); this.l = b;
    }
    this.a[this.n] = i; this.l[this.n] = l; this.n++;
  }
}
const REM_Q = new PairQueue();

function updateLamp(size, blocks, cost, emits, lamp, changed, add) {
  const [sx, sy, sz] = size, sxz = sx * sz;
  const rem = REM_Q; rem.n = 0;
  const addQ = LAMP_Q; addQ.n = 0;
  // 1. Doven: de oude waarde op elk gewijzigd blok is mogelijk niet meer geldig.
  for (let k = 0; k < changed.length; k++) {
    const i = changed[k], oud = lamp[i];
    if (oud > 0) { lamp[i] = 0; rem.push(i, oud); }
  }
  const verwerk = (j, L) => {
    if (!cost[blocks[j]] && !emits[blocks[j]]) return;   // dicht blok: geen licht, behalve een dichte lamp (die blijft bron)
    const lj = lamp[j];
    if (!lj) return;
    if (lj < L) { lamp[j] = 0; rem.push(j, lj); }
    else if (lj > 1) addQ.push(j);  // kan niet van i komen: bron voor het herverspreiden
  };
  let head = 0;
  while (head < rem.n) {
    const i = rem.a[head], L = rem.l[head]; head++;
    const y = (i / sxz) | 0, rest = i - y * sxz, z = (rest / sx) | 0, x = rest - z * sx;
    if (x + 1 < sx) verwerk(i + 1, L);
    if (x > 0) verwerk(i - 1, L);
    if (y + 1 < sy) verwerk(i + sxz, L);
    if (y > 0) verwerk(i - sxz, L);
    if (z + 1 < sz) verwerk(i + sx, L);
    if (z > 0) verwerk(i - sx, L);
  }
  const zet = zetter(lamp, rem, add);
  // Zwakkere lampen (fakkel, kaars) die in het licht van een gedoofde lamp stonden, schijnen gewoon verder.
  for (let k = 0; k < rem.n; k++) {
    const i = rem.a[k], e = emits[blocks[i]];
    if (e > lamp[i]) { lamp[i] = e; addQ.push(i); }
  }
  // 2. Nieuwe lampen aanzetten en de buren van alle gewijzigde blokken als bron voor het verspreiden gebruiken.
  for (let k = 0; k < changed.length; k++) {
    const i = changed[k];
    const e = emits[blocks[i]];
    if (e > 0 && lamp[i] < e) { lamp[i] = e; zet.meld(i); if (e > 1) addQ.push(i); }
    const y = (i / sxz) | 0, rest = i - y * sxz, z = (rest / sx) | 0, x = rest - z * sx;
    if (x + 1 < sx && lamp[i + 1] > 1) addQ.push(i + 1);
    if (x > 0 && lamp[i - 1] > 1) addQ.push(i - 1);
    if (y + 1 < sy && lamp[i + sxz] > 1) addQ.push(i + sxz);
    if (y > 0 && lamp[i - sxz] > 1) addQ.push(i - sxz);
    if (z + 1 < sz && lamp[i + sx] > 1) addQ.push(i + sx);
    if (z > 0 && lamp[i - sx] > 1) addQ.push(i - sx);
  }
  spread(lamp, addQ, size, blocks, cost, 16, null, zet.meld);
  zet.klaar();
}

let CHG_MARK = new Uint32Array(0), CHG_GEN = 0;
// Werkt licht bij na wijzigingen (changed = de indexen waarvan het bloklicht-eigenschappen veranderden).
// Geeft alle indexen terug waarvan dag- of lamplicht veranderde. r (de regio) is niet meer nodig: het licht zoekt zelf
// uit hoe ver het reikt.
export function updateLight(size, blocks, props, sky, lamp, r, changed, alleenWeg = false) {
  const n = size[0] * size[1] * size[2];
  if (CHG_MARK.length < n) CHG_MARK = new Uint32Array(n);
  if (++CHG_GEN === 0) { CHG_MARK.fill(0); CHG_GEN = 1; }
  const gen = CHG_GEN, out = [];
  const add = i => { if (CHG_MARK[i] !== gen) { CHG_MARK[i] = gen; out.push(i); } };
  const { cost, lampCost, emits } = lightTables(props);
  updateLamp(size, blocks, lampCost, emits, lamp, changed, add);
  if (alleenWeg) relightSkyIncrease(size, blocks, sky, cost, changed, add);
  else relightSkyLokaal(size, blocks, sky, cost, changed, add);
  return out;
}
