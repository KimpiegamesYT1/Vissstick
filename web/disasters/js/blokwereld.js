// Blokkenwereld zonder Three.js: alleen de blokken, wat een blok "is" (water, vast, houdt regen tegen …) en de dakkaart.
// Voor de server (modules/disasters/rampen.js): daar rekenen de rampen (plan-multiplayer.md stap 6) op deze wereld en
// worden de veranderingen naar alle browsers gestuurd. Ook bruikbaar in Node-tests.
//
// Dezelfde regels als VoxelWorld in world.js (die heeft daarnaast licht, chunks en meshes). Verandert daar wat een
// blok "is" (water, lava, solidFull, stopsRain), pas het dan hier ook aan: server en browser moeten het eens zijn.

import { CUTOUT } from './light.js';
import { steunVan, ruimLosseSier } from './siervormen.js';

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
            : m.sier ? 'cutout'
            : tex === 'bladeren' ? 'leaves'
              : CUTOUT.has(tex) ? 'cutout'
                : m.doorzichtig ? 'glass' : 'opaque';
    return {
      air: i === 0,
      material: m,
      shape, full, kind,
      plant: shape === 'plant' || !!m.sier,
      steun: m.sier ? steunVan(shape) : null,
      occludes: i !== 0 && full && kind === 'opaque' && !!m.vast,
      water: kind === 'water',
      lava: tex === 'lava',
      solidFull: i !== 0 && full && !!m.vast,
      stopsRain: i !== 0 && shape !== 'plant' && !m.sier,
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
    this.ruimSier = false;        // alleen wie de wereld bepaalt (de server) laat losse sierblokken vallen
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
    // Sierblokken die hun steun kwijt zijn verdwijnen mee (en gaan mee in het bericht naar de browsers).
    if (this.ruimSier && uit.length) {
      const gewijzigd = [];
      for (let k = 0; k < uit.length; k += 2) gewijzigd.push(uit[k]);
      ruimLosseSier(this, gewijzigd, i => { this.veranderd.add(i); uit.push(i, 0); });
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
// Type 2, live (elke ctx.change op de server):  u8 2 · u8 0 · u16 settle (ms) · u32 n (aantal blokken) · reeksen.
//          Een reeks is een rij opeenvolgende indexen met hetzelfde blok, in de volgorde van de server:
//          getal sprong t.o.v. het eind van de vorige reeks (zigzag) · getal lengte × 2 (+1 = zelfde blok als de vorige)
//          · getal blok (alleen als het anders is). Een getal is 7 bits per byte, laagste eerst, 128 = er volgt meer.
//          Water dat stijgt kost zo ±0,2 byte per blok in plaats van 6.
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
  const lijf = [];
  const getal = w => { while (w > 127) { lijf.push((w & 127) | 128); w >>>= 7; } lijf.push(w); };
  let eind = 0, vorigBlok = -1;
  for (let k = 0; k < n;) {
    const i = plat[2 * k], blok = plat[2 * k + 1];
    let len = 1;
    while (k + len < n && plat[2 * (k + len)] === i + len && plat[2 * (k + len) + 1] === blok) len++;
    const sprong = i - eind;
    getal(sprong >= 0 ? sprong * 2 : -sprong * 2 - 1);
    getal(len * 2 + (blok === vorigBlok ? 1 : 0));
    if (blok !== vorigBlok) getal(blok);
    eind = i + len; vorigBlok = blok; k += len;
  }
  const buf = new ArrayBuffer(BLOK.kop + lijf.length);
  const v = new DataView(buf);
  const ms = Number.isFinite(settle) ? Math.max(0, Math.min(65535, Math.round(settle))) : 0;
  v.setUint8(0, BLOK.live); v.setUint16(2, ms, true); v.setUint32(4, n, true);
  new Uint8Array(buf, BLOK.kop).set(lijf);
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
  if (n > size[0] * size[1] * size[2] * 4) throw new RangeError('onmogelijk aantal blokken');
  let o = BLOK.kop;
  const getal = () => {
    let w = 0;
    for (let factor = 1; factor <= 0x10000000; factor *= 128) {
      if (o >= u8.byteLength) throw new RangeError('blokbericht te kort');
      const b = u8[o++];
      w += (b & 127) * factor;
      if (b < 128) return w;
    }
    throw new RangeError('ongeldig getal in blokbericht');
  };
  for (let k = 0, eind = 0, blok = -1; k < n;) {
    const s = getal(), i = eind + (s % 2 ? -(s + 1) / 2 : s / 2);
    const l = getal(), len = Math.floor(l / 2);
    if (!(l % 2)) blok = getal();
    if (len < 1 || len > n - k || blok < 0) throw new RangeError('ongeldige reeks in blokbericht');
    for (let j = 0; j < len; j++) zet(i + j, blok);
    eind = i + len; k += len;
  }
  return { settle: v.getUint16(2, true), lijst };
}
