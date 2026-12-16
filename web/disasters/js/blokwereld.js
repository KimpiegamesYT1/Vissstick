// Blokkenwereld zonder Three.js: alleen de blokken, wat een blok "is" (water, vast, houdt regen tegen …) en de dakkaart.
// Voor de server (modules/disasters/rampen.js): daar rekenen de rampen (plan-multiplayer.md stap 6) op deze wereld en
// worden de veranderingen naar alle browsers gestuurd. Ook bruikbaar in Node-tests.
//
// Dezelfde regels als VoxelWorld in world.js (die heeft daarnaast licht, chunks en meshes). Verandert daar wat een
// blok "is" (water, lava, solidFull, stopsRain), pas het dan hier ook aan: server en browser moeten het eens zijn.

import { CUTOUT } from './light.js';

// Eigenschappen per paletnummer die rampen gebruiken.
export function blokInfo(header) {
  const mats = header.materials;
  return header.palette.map(([matId, , shape, tex], i) => {
    const m = mats[matId] || {};
    const full = shape === 'vol';
    // Zelfde soort-indeling als VoxelWorld (world.js).
    const kind = i === 0 ? null
      : m.vloeibaar && matId !== 15 ? 'water'
        : m.lichtgevend || tex === 'lava' ? 'glow'
          : shape === 'plant' ? 'plant'
            : tex === 'bladeren' ? 'leaves'
              : CUTOUT.has(tex) ? 'cutout'
                : m.doorzichtig ? 'glass' : 'opaque';
    return {
      air: i === 0,
      material: m,
      shape, full, kind,
      plant: shape === 'plant',
      occludes: i !== 0 && full && kind === 'opaque' && !!m.vast,
      water: kind === 'water',
      lava: tex === 'lava',
      solidFull: i !== 0 && full && !!m.vast,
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
    // Dezelfde tabellen als VoxelWorld (explosie.js, vuur.js gebruiken ze).
    this.isSolidFull = Uint8Array.from(this.info, b => b.solidFull ? 1 : 0);
    this.isWater = Uint8Array.from(this.info, b => b.water ? 1 : 0);
    this.occ = Uint8Array.from(this.info, b => b.occludes ? 1 : 0);
    this.veranderd = new Set();
    this.versie = 0;              // telt op bij elke echte verandering (de controle rekent alleen opnieuw als die anders is)   // indexen die sinds het laden veranderd zijn (voor wie later binnenkomt)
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
    for (const c of changes) {
      if (!c || c.length < 4) continue;
      const x = c[0], y = c[1], z = c[2], value = c[3];
      if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(z) || !Number.isInteger(value)) continue;
      if (!this.inside(x, y, z) || !this.info[value]) continue;
      const i = (y * sz + z) * sx + x;
      if (this.blocks[i] === value) continue;
      this.blocks[i] = value;
      this.veranderd.add(i);
      cols.add(i % (sx * sz));
      uit.push(i, value);
    }
    for (const c of cols) this.roofColumn(c);
    if (uit.length) this.versie++;
    return uit;
  }

  roofColumn(c) {
    const [sx, sy, sz] = this.size;
    if (!Number.isInteger(c) || c < 0 || c >= sx * sz) return;
    let y = sy - 1;
    const blocks = this.blocks, info = this.info;
    while (y >= 0 && !info[blocks[y * sx * sz + c]]?.stopsRain) y--;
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
// Type 4, controle (elke paar seconden, tussen de blokberichten in): u8 4 · u8 0 · u16 0 · u32 vingerafdruk van alle
//          blokken (wereldHash). Klopt die in de browser niet, dan vraagt die alles opnieuw ({ t: 'herstel' }).
// Type 3 betekent altijd: "de originele map plus deze veranderingen". De browser zet ook blokken terug die de server
// nooit veranderde, zodat een wereld die toch uit de pas liep weer precies gelijk wordt.
export const BLOK = { live: 2, alles: 3, controle: 4, kop: 8 };

// Vingerafdruk (FNV-1a, 32 bits) van alle blokken. ±1 ms voor 800 000 blokken.
export function wereldHash(blocks) {
  let h = 0x811c9dc5;
  for (let i = 0; i < blocks.length; i++) h = Math.imul(h ^ blocks[i], 16777619);
  return h >>> 0;
}

export function maakControleBericht(hash) {
  const buf = new ArrayBuffer(BLOK.kop);
  const v = new DataView(buf);
  v.setUint8(0, BLOK.controle); v.setUint32(4, hash, true);
  return buf;
}

export function maakBlokBericht(plat, settle = 0) {
  const n = plat.length / 2;
  const buf = new ArrayBuffer(BLOK.kop + n * 6);
  const v = new DataView(buf);
  const ms = Number.isFinite(settle) ? Math.max(0, Math.min(65535, Math.round(settle))) : 0;
  v.setUint8(0, BLOK.live); v.setUint16(2, ms, true); v.setUint32(4, n, true);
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
// Rommelberichten (te kort, verkeerd type of onmogelijk aantal blokken) geven een RangeError in plaats van
// buiten de buffer te lezen of eindeloos te lopen.
export function leesBlokken(size, data, alles = false) {
  const [sx, , sz] = size;
  let u8;
  try { u8 = data instanceof Uint8Array ? data : new Uint8Array(data); }
  catch { throw new RangeError('ongeldig blokbericht'); }
  const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const lijst = [];
  const zet = (i, b) => lijst.push([i % sx, Math.floor(i / (sx * sz)), Math.floor(i / sx) % sz, b]);
  if (alles) {
    if (u8.byteLength < 4) throw new RangeError('blokbericht te kort');
    const n = v.getUint32(0, true);
    if (u8.byteLength < 4 + n * 6) throw new RangeError('blokbericht te kort');
    for (let k = 0, i = 0; k < n; k++) { i += v.getUint32(4 + k * 4, true); zet(i, v.getUint16(4 + n * 4 + k * 2, true)); }
    return { settle: 0, lijst };
  }
  if (u8.byteLength < BLOK.kop) throw new RangeError('blokbericht te kort');
  if (v.getUint8(0) !== BLOK.live) throw new RangeError('geen type-2-blokbericht');
  const n = v.getUint32(4, true);
  if (u8.byteLength < BLOK.kop + n * 6) throw new RangeError('blokbericht te kort');
  for (let k = 0, o = BLOK.kop; k < n; k++, o += 6) zet(v.getUint32(o, true), v.getUint16(o + 4, true));
  return { settle: v.getUint16(2, true), lijst };
}
