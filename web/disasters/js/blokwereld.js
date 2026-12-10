// Blokkenwereld zonder Three.js: alleen de blokken, wat een blok "is" (water, vast, houdt regen tegen …) en de dakkaart.
// Voor de server (modules/disasters/rampen.js): daar rekenen de rampen (plan-multiplayer.md stap 6) op deze wereld en
// worden de veranderingen naar alle browsers gestuurd. Ook bruikbaar in Node-tests.
//
// Dezelfde regels als VoxelWorld in world.js (die heeft daarnaast licht, chunks en meshes). Verandert daar wat een
// blok "is" (water, lava, solidFull, stopsRain), pas het dan hier ook aan: server en browser moeten het eens zijn.

// Eigenschappen per paletnummer die rampen gebruiken.
export function blokInfo(header) {
  const mats = header.materials;
  return header.palette.map(([matId, , shape, tex], i) => {
    const m = mats[matId] || {};
    return {
      air: i === 0,
      material: m,
      shape,
      full: shape === 'vol',
      plant: shape === 'plant',
      water: i !== 0 && !!m.vloeibaar && matId !== 15,
      lava: tex === 'lava',
      solidFull: i !== 0 && shape === 'vol' && !!m.vast,
      stopsRain: i !== 0 && shape !== 'plant',
    };
  });
}

export class BlokWereld {
  // blocks wordt aangepast (geef een kopie als het origineel bewaard moet blijven).
  constructor({ header, blocks }) {
    this.header = header;
    this.size = header.size;
    this.blocks = blocks;
    this.info = blokInfo(header);
    this.veranderd = new Set();   // indexen die sinds het laden veranderd zijn (voor wie later binnenkomt)
    const [sx, , sz] = this.size;
    this.roof = new Uint16Array(sx * sz);
    for (let c = 0; c < sx * sz; c++) this.roofColumn(c);
  }

  inside(x, y, z) {
    return x >= 0 && y >= 0 && z >= 0 && x < this.size[0] && y < this.size[1] && z < this.size[2];
  }

  getBlock(x, y, z) {
    if (!this.inside(x, y, z)) return 0;
    return this.blocks[(y * this.size[2] + z) * this.size[0] + x];
  }

  // Zelfde vorm als VoxelWorld.applyChanges: [[x, y, z, blok], ...]. Geeft de echt veranderde blokken terug
  // als [index, blok, …] (plat), zodat de server alleen die hoeft te versturen.
  applyChanges(changes) {
    const [sx, , sz] = this.size;
    const uit = [];
    const cols = new Set();
    for (const [x, y, z, value] of changes) {
      if (!this.inside(x, y, z) || !this.info[value]) continue;
      const i = (y * sz + z) * sx + x;
      if (this.blocks[i] === value) continue;
      this.blocks[i] = value;
      this.veranderd.add(i);
      cols.add(i % (sx * sz));
      uit.push(i, value);
    }
    for (const c of cols) this.roofColumn(c);
    return uit;
  }

  roofColumn(c) {
    const [sx, sy, sz] = this.size;
    let y = sy - 1;
    while (y >= 0 && !this.info[this.blocks[y * sx * sz + c]].stopsRain) y--;
    this.roof[c] = y + 1;
  }

  roofAt(x, z) {
    if (x < 0 || z < 0 || x >= this.size[0] || z >= this.size[2]) return 0;
    return this.roof[z * this.size[0] + x];
  }
}

// ---------- Blokwijzigingen over het netwerk (binair, little-endian) ----------
// Type 2, live (elke ctx.change op de server):  u8 2 · u8 0 · u16 settle (ms) · u32 n · n × (u32 index · u16 blok)
// Type 3, alles sinds het laden (voor wie binnenkomt of herlaadt): u8 3 · u8 0 · u16 0 · gzip van
//          [u32 n · n × u32 verschil met de vorige index (oplopend) · n × u16 blok]. Lange rijen water worden zo bijna niets.
// index = (y * sizeZ + z) * sizeX + x, zoals in het mapformaat.
export const BLOK = { live: 2, alles: 3, kop: 8 };

export function maakBlokBericht(plat, settle = 0) {
  const n = plat.length / 2;
  const buf = new ArrayBuffer(BLOK.kop + n * 6);
  const v = new DataView(buf);
  v.setUint8(0, BLOK.live); v.setUint16(2, Math.min(65535, settle), true); v.setUint32(4, n, true);
  for (let k = 0, o = BLOK.kop; k < n; k++, o += 6) { v.setUint32(o, plat[2 * k], true); v.setUint16(o + 4, plat[2 * k + 1], true); }
  return buf;
}

// Het (nog niet ingepakte) lijf van een type-3-bericht: alle veranderde blokken, oplopend op index.
export function maakAllesLijf(wereld) {
  const idx = [...wereld.veranderd].sort((a, b) => a - b);
  const n = idx.length;
  const buf = new ArrayBuffer(4 + n * 6);
  const v = new DataView(buf);
  v.setUint32(0, n, true);
  let vorige = 0;
  for (let k = 0; k < n; k++) {
    v.setUint32(4 + k * 4, idx[k] - vorige, true); vorige = idx[k];
    v.setUint16(4 + n * 4 + k * 2, wereld.blocks[idx[k]], true);
  }
  return new Uint8Array(buf);
}

// Leest een type-2-bericht of het uitgepakte lijf van type 3. Geeft { settle, lijst: [[x, y, z, blok], ...] }.
export function leesBlokken(size, data, alles = false) {
  const [sx, , sz] = size;
  const u8 = data instanceof Uint8Array ? data : new Uint8Array(data);
  const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const lijst = [];
  const zet = (i, b) => lijst.push([i % sx, Math.floor(i / (sx * sz)), Math.floor(i / sx) % sz, b]);
  if (alles) {
    const n = v.getUint32(0, true);
    for (let k = 0, i = 0; k < n; k++) { i += v.getUint32(4 + k * 4, true); zet(i, v.getUint16(4 + n * 4 + k * 2, true)); }
    return { settle: 0, lijst };
  }
  const n = v.getUint32(4, true);
  for (let k = 0, o = BLOK.kop; k < n; k++, o += 6) zet(v.getUint32(o, true), v.getUint16(o + 4, true));
  return { settle: v.getUint16(2, true), lijst };
}
