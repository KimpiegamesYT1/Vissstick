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
    emits: m.lichtgevend ? 15 : 0,
  };
}

// Verspreidt licht vanaf de blokken in `queue` (indexen) door de wereld.
// Met `region` ({x0,y0,z0,x1,y1,z1}, inclusief) wordt alleen binnen dat gebied licht geschreven.
export function flood(light, queue, size, blocks, props, region = null) {
  const [sx, sy, sz] = size;
  const r = region || { x0: 0, y0: 0, z0: 0, x1: sx - 1, y1: sy - 1, z1: sz - 1 };
  let head = 0;
  while (head < queue.length) {
    const i = queue[head++];
    const L = light[i];
    if (L <= 1) continue;
    const x = i % sx, z = Math.floor(i / sx) % sz, y = Math.floor(i / (sx * sz));
    for (let d = 0; d < 6; d++) {
      const nx = x + (d === 0) - (d === 1), ny = y + (d === 2) - (d === 3), nz = z + (d === 4) - (d === 5);
      if (nx < r.x0 || ny < r.y0 || nz < r.z0 || nx > r.x1 || ny > r.y1 || nz > r.z1) continue;
      const j = (ny * sz + nz) * sx + nx;
      const p = props[blocks[j]];
      if (p.blocksLight) continue;
      const v = L - p.lightCost;
      if (v > light[j]) { light[j] = v; queue.push(j); }
    }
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
export function relight(size, blocks, props, sky, lamp, r) {
  const [sx, sy, sz] = size;
  const idx = (x, y, z) => (y * sz + z) * sx + x;
  const changed = [];
  const nx = r.x1 - r.x0 + 1, nz = r.z1 - r.z0 + 1;
  const old = new Uint8Array(nx * (r.y1 - r.y0 + 1) * nz * 2);

  // Oude waarden bewaren en het gebied leegmaken.
  let k = 0;
  for (let y = r.y0; y <= r.y1; y++)
    for (let z = r.z0; z <= r.z1; z++)
      for (let x = r.x0; x <= r.x1; x++, k += 2) {
        const i = idx(x, y, z);
        old[k] = sky[i]; old[k + 1] = lamp[i];
        sky[i] = 0; lamp[i] = 0;
      }

  // Daglicht: recht naar beneden vanaf de bovenkant van de map.
  const skyQueue = [], lampQueue = [];
  for (let z = r.z0; z <= r.z1; z++)
    for (let x = r.x0; x <= r.x1; x++) {
      let L = 15;
      for (let y = sy - 1; y >= r.y0 && L > 0; y--) {
        const i = idx(x, y, z);
        const p = props[blocks[i]];
        if (p.blocksLight) break;
        if (p.lightCost > 1) L -= p.lightCost;
        if (y <= r.y1) { sky[i] = Math.max(0, L); skyQueue.push(i); }
      }
    }
  // Licht dat van buiten de map naar binnen komt (de zijkanten zijn open lucht), en lampen.
  for (let y = r.y0; y <= r.y1; y++)
    for (let z = r.z0; z <= r.z1; z++)
      for (let x = r.x0; x <= r.x1; x++) {
        const i = idx(x, y, z);
        const p = props[blocks[i]];
        if ((x === 0 || z === 0 || x === sx - 1 || z === sz - 1) && !p.blocksLight && sky[i] < 14) { sky[i] = 14; skyQueue.push(i); }
        if (p.emits) { lamp[i] = p.emits; lampQueue.push(i); }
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
        const i = idx(x, y, z);
        if (sky[i] > 1) skyQueue.push(i);
        if (lamp[i] > 1) lampQueue.push(i);
      }
  flood(sky, skyQueue, size, blocks, props, r);
  flood(lamp, lampQueue, size, blocks, props, r);

  k = 0;
  for (let y = r.y0; y <= r.y1; y++)
    for (let z = r.z0; z <= r.z1; z++)
      for (let x = r.x0; x <= r.x1; x++, k += 2) {
        const i = idx(x, y, z);
        if (sky[i] !== old[k] || lamp[i] !== old[k + 1]) changed.push(i);
      }
  return changed;
}
