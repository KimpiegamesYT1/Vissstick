// Lichtberekening per blok (0..15), zoals in Minecraft. Geen afhankelijkheden: wordt gebruikt
// in de browser (world.js) én door het omzetscript (lampen plaatsen op donkere plekken).
//
// Daglicht valt recht naar beneden tot het iets raakt en stroomt daarna zijwaarts (en door glas)
// naar binnen, één niveau zwakker per blok. Lampen geven hun eigen licht.

// Textures met gaten (bladeren, ladders, planten): laten licht door, maar dempen het.
export const CUTOUT = new Set(['bladeren', 'ladder', 'plant', 'bloem_rood', 'bloem_roze', 'bloem_paars', 'bloem_geel', 'bloem_blauw', 'bloem_wit']);

// Hoe een paletregel met licht omgaat. materials = header.materials, entry = [material, kleur, vorm, texture].
export function lightProps(materials, entry, index) {
  if (index === 0) return { blocksLight: false, lightCost: 1, emits: 0 };
  const [matId, , shape, tex] = entry;
  const m = materials[matId] || {};
  const filtered = CUTOUT.has(tex) || !!m.vloeibaar;
  const solid = !!m.vast && !m.doorzichtig && !CUTOUT.has(tex);
  return {
    // Halve platen en trappen houden ook licht tegen (anders lekt daglicht door plafonds).
    // Lampen houden daglicht tegen, maar geven zelf licht.
    blocksLight: solid && (shape === 'vol' || /^(onder|boven|trap)/.test(shape)),
    lightCost: filtered ? 2 : 1,
    emits: m.lichtgevend || tex === 'lava' ? 15 : 0,   // lava geeft licht, zoals in Minecraft
  };
}

// Snelle tabellen per bloksoort: kosten (0 = houdt licht tegen) en eigen licht. Eén keer per props-lijst.
const tableCache = new WeakMap();
function lightTables(props) {
  let t = tableCache.get(props);
  if (!t) {
    t = {
      cost: Uint8Array.from(props, p => p.blocksLight ? 0 : p.lightCost),
      emits: Uint8Array.from(props, p => p.emits),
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
// Met `region` ({x0,y0,z0,x1,y1,z1}, inclusief) wordt alleen binnen dat gebied licht geschreven.
export function flood(light, queue, size, blocks, props, region = null) {
  SKY_Q.n = 0;
  for (const i of queue) SKY_Q.push(i);
  spread(light, SKY_Q, size, blocks, lightTables(props).cost, region);
}

function spread(light, q, size, blocks, cost, region) {
  const [sx, sy, sz] = size;
  const sxz = sx * sz;
  const r = region || { x0: 0, y0: 0, z0: 0, x1: sx - 1, y1: sy - 1, z1: sz - 1 };
  const { x0, y0, z0, x1, y1, z1 } = r;
  let head = 0;
  while (head < q.n) {
    const i = q.a[head++];
    const L = light[i];
    if (L <= 1) continue;
    const x = i % sx, z = Math.floor(i / sx) % sz, y = Math.floor(i / sxz);
    let j, c, v;
    if (x < x1) { j = i + 1; c = cost[blocks[j]]; if (c && (v = L - c) > light[j]) { light[j] = v; q.push(j); } }
    if (x > x0) { j = i - 1; c = cost[blocks[j]]; if (c && (v = L - c) > light[j]) { light[j] = v; q.push(j); } }
    if (y < y1) { j = i + sxz; c = cost[blocks[j]]; if (c && (v = L - c) > light[j]) { light[j] = v; q.push(j); } }
    if (y > y0) { j = i - sxz; c = cost[blocks[j]]; if (c && (v = L - c) > light[j]) { light[j] = v; q.push(j); } }
    if (z < z1) { j = i + sx; c = cost[blocks[j]]; if (c && (v = L - c) > light[j]) { light[j] = v; q.push(j); } }
    if (z > z0) { j = i - sx; c = cost[blocks[j]]; if (c && (v = L - c) > light[j]) { light[j] = v; q.push(j); } }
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
  const { cost, emits } = lightTables(props);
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
  spread(sky, skyQ, size, blocks, cost, r);
  spread(lamp, lampQ, size, blocks, cost, r);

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
