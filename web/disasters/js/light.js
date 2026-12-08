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
export function flood(light, queue, size, blocks, props) {
  const [sx, sy, sz] = size;
  let head = 0;
  while (head < queue.length) {
    const i = queue[head++];
    const L = light[i];
    if (L <= 1) continue;
    const x = i % sx, z = Math.floor(i / sx) % sz, y = Math.floor(i / (sx * sz));
    for (let d = 0; d < 6; d++) {
      const nx = x + (d === 0) - (d === 1), ny = y + (d === 2) - (d === 3), nz = z + (d === 4) - (d === 5);
      if (nx < 0 || ny < 0 || nz < 0 || nx >= sx || ny >= sy || nz >= sz) continue;
      const j = (ny * sz + nz) * sx + nx;
      const p = props[blocks[j]];
      if (p.blocksLight) continue;
      const v = L - p.lightCost;
      if (v > light[j]) { light[j] = v; queue.push(j); }
    }
  }
}

export function computeLight(size, blocks, props) {
  const [sx, sy, sz] = size;
  const n = sx * sy * sz;
  const sky = new Uint8Array(n);
  const lamp = new Uint8Array(n);

  const skyQueue = [];
  for (let z = 0; z < sz; z++)
    for (let x = 0; x < sx; x++) {
      let L = 15;
      for (let y = sy - 1; y >= 0 && L > 0; y--) {
        const i = (y * sz + z) * sx + x;
        const p = props[blocks[i]];
        if (p.blocksLight) break;
        if (p.lightCost > 1) L -= p.lightCost;
        sky[i] = Math.max(0, L);
        skyQueue.push(i);
      }
    }
  // Licht dat van buiten de map naar binnen komt (de zijkanten zijn open lucht).
  for (let y = 0; y < sy; y++)
    for (let z = 0; z < sz; z++)
      for (let x = 0; x < sx; x++) {
        if (x !== 0 && z !== 0 && x !== sx - 1 && z !== sz - 1) continue;
        const i = (y * sz + z) * sx + x;
        if (!props[blocks[i]].blocksLight && sky[i] < 14) { sky[i] = 14; skyQueue.push(i); }
      }
  flood(sky, skyQueue, size, blocks, props);

  const lampQueue = [];
  for (let i = 0; i < n; i++) if (props[blocks[i]].emits) { lamp[i] = props[blocks[i]].emits; lampQueue.push(i); }
  flood(lamp, lampQueue, size, blocks, props);

  return { sky, lamp };
}
