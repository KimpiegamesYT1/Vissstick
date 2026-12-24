// De wereld zoals een NPC hem ziet: waar kun je staan, zwemmen en klimmen, en hoe kom je daar? (docs/disasters/npcs.md)
//
// Een plek is een cel (x, y, z) waar je voeten in staan, met een preciese hoogte (halve blokken, tapijt …). Dezelfde
// botsingskaders als de speler zelf (collisionTable van js/player.js), dus wat hier kan, kan in het echt ook.
// Plekken worden pas uitgerekend als iemand ernaar kijkt en onthouden tot er een blok in de buurt verandert.
//
// zoek(): Dijkstra vanaf een plek over lopen, opstappen, springen, laten vallen, over een gat springen, ladders en water,
// met kosten in ticks plus wat het gevaar op die plek kost (gevaar.mjs). Alle NPC's delen dezelfde werkgeheugens: er
// denkt er altijd maar één tegelijk.

export const STA = { onbekend: 0, dicht: 1, grond: 2, water: 40, ladder: 41 };   // grond … grond+15: hoogte in 1/16 blok
export const STAP = { loop: 0, spring: 1, val: 2, gat: 3, klim: 4, zwem: 5, zweef: 6 };

const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1];
const SPRONG = 1.2;      // zo hoog kom je met een sprong (1,25, met een beetje speling)
const OPSTAP = 0.6;
const LIJF = 1.8;
export const VAL_MAX = 14;   // verder laat een NPC zich nooit met opzet vallen
const EPS = 1e-3;
const BEGIN = [];        // waar begin je te zweven als je half in een andere cel zit: dichtstbij eerst
for (const dy of [0, 1, -1, 2]) for (const dx of [0, 1, -1]) for (const dz of [0, 1, -1]) BEGIN.push([dx, dy, dz]);

export class Kaart {
  constructor(world, tabel) {
    this.w = world; this.tab = tabel;
    [this.sx, this.sy, this.sz] = world.size;
    this.laag = this.sx * this.sz;
    this.doodWater = world.header.markers?.doodWater ?? -1;   // water tot en met deze laag is meteen dodelijk (Oil Rig)
    const n = world.blocks.length;
    this.staat = new Uint8Array(n);
    this.lucht = new Uint8Array(n);   // voor Gravity Shift: past een lijf in deze cel? (0 = nog niet bekeken, 1 = nee, 2 = ja)
    // Per bloksoort: de kaders die iemand in het midden van de cel raken ([onder, boven]) en wat het is.
    this.mid = tabel.map(t => t.boxes.filter(b => b[0] < 0.8 && b[3] > 0.2 && b[2] < 0.8 && b[5] > 0.2).map(b => [b[1], b[4]]));
    this.top = Float32Array.from(this.mid, l => l.reduce((h, b) => Math.max(h, b[1]), -1));
    // Dunne dingen op de rand van een cel (een open luik, een deur): je staat er vrij naast, maar kunt er niet doorheen.
    // Per bloksoort en kant (+x, -x, +z, -z) de hoogtes [onder, boven].
    const smal = b => !(b[0] < 0.8 && b[3] > 0.2 && b[2] < 0.8 && b[5] > 0.2);
    this.kant = tabel.map(t => { const l = t.boxes.filter(smal); return l.length ? [0, 1, 2, 3].map(d => { const a = d < 2 ? 0 : 2, o = 2 - a; return l.filter(b => (d & 1 ? b[a] < 0.2 : b[a + 3] > 0.8) && b[o] < 0.8 && b[o + 3] > 0.2).map(b => [b[1], b[4]]); }) : null; });
    this.nat = Uint8Array.from(tabel, t => (t.liquid ? (t.hot ? 2 : 1) : 0));
    this.klim = Uint8Array.from(tabel, t => (t.climb ? 1 : 0));
    // Werkgeheugen van zoek().
    this.beurt = 0;
    this.stempel = new Uint32Array(n);
    this.klaar = new Uint32Array(n);
    this.g = new Float32Array(n);      // kosten tot hier
    this.tijd = new Float32Array(n);   // ticks tot hier
    this.van = new Int32Array(n);
    this.stap = new Uint8Array(n);
    this.hoop = new Int32Array(65536); this.sleutel = new Float32Array(65536); this.nHoop = 0;
    this.lijst = new Int32Array(20000); this.n = 0;   // de bereikte plekken van de laatste zoek(), dichtstbij eerst
  }

  i(x, y, z) { return (y * this.sz + z) * this.sx + x; }
  binnen(x, y, z) { return x >= 0 && y >= 0 && z >= 0 && x < this.sx && y < this.sy && z < this.sz; }
  blok(x, y, z) { return this.binnen(x, y, z) ? this.w.blocks[(y * this.sz + z) * this.sx + x] : 0; }

  /** Lava, of water waar je meteen in doodgaat. */
  fataal(x, y, z) { const n = this.nat[this.blok(x, y, z)]; return n === 2 || (n === 1 && y <= this.doodWater); }

  /** Dit blok is veranderd: de plekken er vlak boven en onder opnieuw bekijken. */
  vergeet(x, y, z) {
    for (let q = Math.max(0, y - 2); q <= Math.min(this.sy - 1, y + 2); q++) { const i = (q * this.sz + z) * this.sx + x; this.staat[i] = 0; this.lucht[i] = 0; }
  }
  vergeetAlles() { this.staat.fill(0); this.lucht.fill(0); }

  /** Wat voor plek is dit? (STA) */
  sta(x, y, z) {
    if (x < 0 || z < 0 || y < 0 || x >= this.sx || z >= this.sz || y >= this.sy) return STA.dicht;
    const i = (y * this.sz + z) * this.sx + x;
    return this.staat[i] || (this.staat[i] = this.bekijk(x, y, z));
  }
  bekijk(x, y, z) {
    const b = this.blok(x, y, z), boven = this.blok(x, y + 1, z);
    if (this.nat[b] === 2 || this.nat[boven] === 2) return STA.dicht;
    let h = this.top[b];
    if (h >= 1) return STA.dicht;
    if (h < 0) {
      const onder = this.top[this.blok(x, y - 1, z)];
      h = onder >= 1 ? onder - 1 : -1;
    }
    const vloer = Math.max(0, h);
    if (!this.vrij(x, z, y + vloer + EPS, y + vloer + LIJF)) return STA.dicht;
    if (this.nat[b] === 1) return y <= this.doodWater ? STA.dicht : STA.water;
    if (h >= 0) return this.nat[this.blok(x, y - 1, z)] === 2 && this.top[b] < 0 ? STA.dicht : STA.grond + Math.min(15, Math.round(h * 16));
    return this.klim[b] ? STA.ladder : STA.dicht;
  }

  /** Voethoogte van een plek (na sta() !== dicht). */
  hoogte(y, soort) { return soort === STA.water ? y + 0.4 : soort === STA.ladder ? y : y + (soort - STA.grond) / 16; }

  /** Past een lijf in het midden van deze kolom tussen de hoogtes lo en hi? */
  vrij(x, z, lo, hi) {
    for (let y = Math.floor(lo) - 1; y < hi; y++) {   // -1: hekken zijn 1,5 hoog
      const l = this.mid[this.blok(x, y, z)];
      for (let k = 0; k < l.length; k++) if (y + l[k][1] > lo && y + l[k][0] < hi) return false;
    }
    return true;
  }

  /** Kun je van deze kolom recht naar de buur in richting d (0-3), met je lijf tussen de hoogtes lo en hi? */
  over(x, z, d, lo, hi) {
    const nx = x + DX[d], nz = z + DZ[d];
    for (let y = Math.floor(lo); y < hi; y++) {
      const a = this.kant[this.blok(x, y, z)], b = this.kant[this.blok(nx, y, nz)];
      if (a) for (const q of a[d]) if (y + q[1] > lo && y + q[0] < hi) return false;
      if (b) for (const q of b[d ^ 1]) if (y + q[1] > lo && y + q[0] < hi) return false;
    }
    return true;
  }
  /** Schuin naar richting d (4-7): langs beide hoeken. */
  overSchuin(x, z, d, lo, hi) {
    const a = DX[d] > 0 ? 0 : 1, b = DZ[d] > 0 ? 2 : 3;
    return this.over(x + DX[a], z, b, lo, hi) && this.over(x, z + DZ[b], a, lo, hi);
  }

  /** Eerste plek om te landen vanaf (x, z) op hoogte h, hooguit diep omlaag. Index of -1. */
  landing(x, z, h, diep = 40) {
    if (x < 0 || z < 0 || x >= this.sx || z >= this.sz) return -1;
    for (let y = Math.min(this.sy - 1, Math.floor(h + EPS)); y >= Math.max(0, h - diep - 1); y--) {
      const s = this.sta(x, y, z);
      if (s !== STA.dicht) return this.i(x, y, z);
      const b = this.blok(x, y, z);
      if (this.top[b] >= 1 || this.fataal(x, y, z)) return -1;
    }
    return -1;
  }

  /** De plek waar iemand op (x, y, z) nu staat of als eerste landt; zoekt ook vlak ernaast (op een rand). Index of -1. */
  plekVan(p) {
    const x = Math.floor(p.x), z = Math.floor(p.z);
    let best = -1, bd = Infinity;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (x + dx < 0 || z + dz < 0 || x + dx >= this.sx || z + dz >= this.sz) continue;
      const ax = Math.abs(p.x - x - dx - 0.5), az = Math.abs(p.z - z - dz - 0.5);
      if (ax > 0.82 || az > 0.82) continue;   // je kader raakt deze kolom niet
      for (let y = Math.floor(p.y) + 1; y >= Math.floor(p.y) - 1; y--) {
        const s = this.sta(x + dx, y, z + dz);
        if (s === STA.dicht) continue;
        const d = ax + az + Math.abs(this.hoogte(y, s) - p.y) * 1.5;
        if (d < bd) { bd = d; best = this.i(x + dx, y, z + dz); }
      }
    }
    return best >= 0 && bd < 2.4 ? best : this.landing(x, z, p.y);
  }

  xyz(i) { const y = (i / this.laag) | 0, r = i - y * this.laag, z = (r / this.sx) | 0; return [r - z * this.sx, y, z]; }
  /** Midden van een plek op voethoogte. */
  punt(i) { const [x, y, z] = this.xyz(i); return { x: x + 0.5, y: this.hoogte(y, this.sta(x, y, z)), z: z + 0.5 }; }

  // ---------- Zoeken ----------

  duw(i, k) {
    const h = this.hoop, s = this.sleutel;
    let n = this.nHoop;
    if (n >= h.length) return;
    this.nHoop++;
    while (n > 0) { const p = (n - 1) >> 1; if (s[p] <= k) break; h[n] = h[p]; s[n] = s[p]; n = p; }
    h[n] = i; s[n] = k;
  }
  pak() {
    const h = this.hoop, s = this.sleutel, uit = h[0], n = --this.nHoop;
    if (n > 0) {
      const i = h[n], k = s[n]; let p = 0;
      for (;;) {
        let c = 2 * p + 1;
        if (c >= n) break;
        if (c + 1 < n && s[c + 1] < s[c]) c++;
        if (s[c] >= k) break;
        h[p] = h[c]; s[p] = s[c]; p = c;
      }
      h[p] = i; s[p] = k;
    }
    return uit;
  }

  /**
   * Alles wat vanaf start bereikbaar is, tot max plekken. De uitkomst staat in lijst/n, g, tijd, van en stap.
   * @param {(x, y, z, h, t) => number} kost  ticks extra voor het betreden van een plek op tijdstip t (Infinity = nooit)
   * @param {{ max?: number, spring?: number, gaten?: number, val?: number }} o  spring: hoogste sprong (0 = niet springen)
   */
  zoek(start, kost, { max = 600, spring = SPRONG, gaten = 3, val = VAL_MAX } = {}) {
    const beurt = ++this.beurt;
    this.nHoop = 0; this.n = 0;
    if (start < 0) return 0;
    max = Math.min(max, this.lijst.length);
    this.stempel[start] = beurt; this.g[start] = 0; this.tijd[start] = 0; this.van[start] = -1; this.stap[start] = 0;
    this.duw(start, 0);
    const { sx, sz, laag } = this;
    // Een buur melden: de kosten van de stap in ticks (duur) plus een eventueel risico.
    const meld = (van, x, y, z, soort, duur, stap, risico = 0) => {
      const i = (y * sz + z) * sx + x;
      if (this.klaar[i] === beurt) return;
      const t = this.tijd[van] + duur, k = kost(x, y, z, this.hoogte(y, soort), t);
      if (!(k < 1e6)) return;
      const g = this.g[van] + duur + risico + k;
      if (this.stempel[i] === beurt && this.g[i] <= g) return;
      this.stempel[i] = beurt; this.g[i] = g; this.tijd[i] = t; this.van[i] = van; this.stap[i] = stap;
      this.duw(i, g);
    };
    while (this.nHoop && this.n < max) {
      const i = this.pak();
      if (this.klaar[i] === beurt) continue;
      this.klaar[i] = beurt;
      this.lijst[this.n++] = i;
      const y = (i / laag) | 0, rest = i - y * laag, z = (rest / sx) | 0, x = rest - z * sx;
      const soort = this.staat[i] || this.sta(x, y, z), h = this.hoogte(y, soort);
      const water = soort === STA.water, ladder = soort === STA.ladder;
      const hier = this.klim[this.w.blocks[i]] === 1;
      // Omhoog en omlaag: ladders en water.
      if (hier || water) {
        const b = this.sta(x, y + 1, z);
        if (b === STA.ladder || b === STA.water || (hier && b >= STA.grond && b < STA.water)) meld(i, x, y + 1, z, b, hier ? 9 : 12, hier ? STAP.klim : STAP.zwem);
        const o = this.sta(x, y - 1, z);
        if (o !== STA.dicht && y > 0) meld(i, x, y - 1, z, o, hier ? 7 : 12, hier ? STAP.klim : STAP.zwem);
      }
      const op = water ? 0.75 : ladder ? 1.15 : spring;   // zo hoog kan een stap opzij hier uitkomen
      const kanSpring = spring > OPSTAP || ladder || water;
      let zij = 0;   // welke rechte buren vrij zijn (voor schuin lopen)
      for (let d = 0; d < 8; d++) {
        const nx = x + DX[d], nz = z + DZ[d];
        if (nx < 0 || nz < 0 || nx >= sx || nz >= sz) continue;
        if (d >= 4) {
          // Schuin: alleen als je langs beide hoeken kunt.
          const a = DX[d] > 0 ? 1 : 2, b = DZ[d] > 0 ? 4 : 8;
          if (!(zij & a) || !(zij & b)) continue;
        }
        const recht = d < 4, lang = recht ? 1 : 1.414;
        const hoogst = h + (kanSpring ? Math.max(op, OPSTAP) : OPSTAP);
        let gevonden = false, dicht = false;
        for (let ny = Math.min(this.sy - 1, Math.floor(hoogst + EPS)); ny >= 0 && ny > h - val - 1; ny--) {
          const s = this.sta(nx, ny, nz);
          if (s === STA.dicht) {
            // Een blok op of onder voethoogte: hier kun je niet doorheen en niet lager.
            if (ny < h + 1.5 && this.fataal(nx, ny, nz)) break;   // lava: er niet in, maar er wel overheen springen
            if (ny + 1 <= h + EPS) {
              if (this.top[this.blok(nx, ny, nz)] >= 1) { dicht = true; break; }
            }
            continue;
          }
          const nh = this.hoogte(ny, s), dh = nh - h;
          if (dh > hoogst - h + EPS) continue;
          if (!this.vrij(nx, nz, Math.max(nh, Math.min(h, nh + 1)) + EPS, Math.max(h, nh) + LIJF)) { if (dh <= 0) { dicht = true; break; } continue; }
          if (dh > OPSTAP && !this.vrij(x, z, h + LIJF - EPS, nh + LIJF)) continue;   // hoofd tegen het plafond
          const lo = Math.max(h, nh) + EPS;
          if (!(recht ? this.over(x, z, d, lo, lo + LIJF - 0.01) : this.overSchuin(x, z, d, lo, lo + LIJF - 0.01))) { if (dh <= 0) { dicht = true; break; } continue; }   // een open luik ertussen
          gevonden = true;
          if (!recht && (dh > OPSTAP || dh < -1.1)) break;                             // schuin springen of vallen: te slordig
          if (recht && Math.abs(dh) <= OPSTAP) zij |= DX[d] > 0 ? 1 : DX[d] < 0 ? 2 : DZ[d] > 0 ? 4 : 8;
          const nat = s === STA.water || water;
          if (dh > OPSTAP) meld(i, nx, ny, nz, s, nat ? 14 : 7, STAP.spring);
          else if (dh < -1.1) {
            const diep = -dh, pijn = s === STA.water || s === STA.ladder ? 0 : Math.max(0, Math.ceil((diep - 4.05) * 0.5));
            meld(i, nx, ny, nz, s, 5 + 2.2 * Math.sqrt(diep) * 1.6, STAP.val, pijn * 45);
          } else meld(i, nx, ny, nz, s, (nat ? 10 : 4) * lang, nat ? STAP.zwem : STAP.loop);
          break;
        }
        // Over een gat: alleen recht, met een aanloopje, en alleen als er hiernaast geen gewone stap is.
        if (!recht || dicht || gaten <= 0 || spring < 1 || water || ladder) continue;
        if (gevonden) { const s = this.stempel[(Math.floor(h) * sz + nz) * sx + nx] === beurt; if (s) continue; }
        if (!this.vrij(x, z, h + LIJF - EPS, h + LIJF + 0.9)) continue;
        for (let q = 2; q <= gaten + 1; q++) {
          const gx = x + DX[d] * q, gz = z + DZ[d] * q;
          if (gx < 0 || gz < 0 || gx >= sx || gz >= sz) break;
          const tx = x + DX[d] * (q - 1), tz = z + DZ[d] * (q - 1), hy = Math.floor(h + 0.01);
          if (!this.over(tx - DX[d], tz - DZ[d], d, h + 0.05, h + LIJF + 0.9) || !this.over(tx, tz, d, h + 0.05, h + LIJF + 0.9)) break;
          if (!this.vrij(tx, tz, h + 0.05, h + LIJF + 0.9) || this.fataal(tx, hy, tz) || this.fataal(tx, hy + 1, tz) || this.fataal(tx, hy + 2, tz)) break;
          let raak = false;
          for (let ny = Math.min(this.sy - 1, Math.floor(h + 1 + EPS)); ny >= Math.max(0, Math.floor(h) - 3); ny--) {
            const s = this.sta(gx, ny, gz);
            if (s === STA.dicht) continue;
            const nh = this.hoogte(ny, s);
            if (nh > h + (q <= 3 ? 1.01 : 0.1)) continue;
            if (!this.vrij(gx, gz, nh + EPS, Math.max(h + 0.6, nh) + LIJF)) break;
            meld(i, gx, ny, gz, s, 5 + q * 3.2, STAP.gat, 6 + q * q * 2.5);
            raak = true; break;
          }
          if (raak) break;
        }
      }
    }
    return this.n;
  }

  /** Past een zwevend lijf in deze cel (los van de vloer)? Niet in lava. */
  ruim(x, y, z) {
    if (!this.binnen(x, y, z)) return false;
    const i = this.i(x, y, z);
    return (this.lucht[i] ||= this.vrij(x, z, y + 0.05, y + 0.1 + LIJF) && !this.fataal(x, y, z) && !this.fataal(x, y + 1, z) && !this.fataal(x, y - 1, z) ? 2 : 1) === 2;
  }

  /** Zoals zoek(), maar vliegend (Gravity Shift): alle kanten op door de lucht. */
  zoekZweef(p, kost, max) {
    const beurt = ++this.beurt;
    this.nHoop = 0; this.n = 0;
    const x0 = Math.floor(p.x), z0 = Math.floor(p.z), y0 = Math.max(0, Math.min(this.sy - 1, Math.floor(p.y + 0.2)));
    let start = -1;
    for (const [dx, dy, dz] of BEGIN) if (this.ruim(x0 + dx, y0 + dy, z0 + dz)) { start = this.i(x0 + dx, y0 + dy, z0 + dz); break; }
    if (start < 0) return 0;
    this.stempel[start] = beurt; this.g[start] = 0; this.tijd[start] = 0; this.van[start] = -1; this.stap[start] = STAP.zweef;
    this.duw(start, 0);
    while (this.nHoop && this.n < max) {
      const i = this.pak();
      if (this.klaar[i] === beurt) continue;
      this.klaar[i] = beurt; this.lijst[this.n++] = i;
      const [x, y, z] = this.xyz(i);
      let zij = 0;
      for (let d = 0; d < 10; d++) {
        const nx = x + (d < 8 ? DX[d] : 0), nz = z + (d < 8 ? DZ[d] : 0), ny = y + (d === 8 ? 1 : d === 9 ? -1 : 0);
        if (d >= 4 && d < 8 && (!(zij & (DX[d] > 0 ? 1 : 2)) || !(zij & (DZ[d] > 0 ? 4 : 8)))) continue;
        if (!this.ruim(nx, ny, nz) || (d < 4 ? !this.over(x, z, d, y + 0.05, y + 1.95) : d < 8 && !this.overSchuin(x, z, d, y + 0.05, y + 1.95))) continue;
        if (d < 4) zij |= 1 << d;
        const n = this.i(nx, ny, nz);
        if (this.klaar[n] === beurt) continue;
        const duur = d < 4 ? 4.6 : d < 8 ? 6.5 : 4.6, t = this.tijd[i] + duur, g = this.g[i] + duur + kost(nx, ny, nz, ny + 0.1, t);
        if (this.stempel[n] === beurt && this.g[n] <= g) continue;
        this.stempel[n] = beurt; this.g[n] = g; this.tijd[n] = t; this.van[n] = i; this.stap[n] = STAP.zweef;
        this.duw(n, g);
      }
    }
    return this.n;
  }
  padZweef(i) {
    const uit = [];
    for (let k = 0; k < 400 && i >= 0 && this.van[i] >= 0; k++) { const [x, y, z] = this.xyz(i); uit.push({ i, x: x + 0.5, y: y + 0.1, z: z + 0.5, stap: STAP.zweef }); i = this.van[i]; }
    return uit.reverse();
  }

  bereikt(i) { return i >= 0 && this.klaar[i] === this.beurt; }

  /** Het pad van de laatste zoek() naar plek i: [{ i, x, y, z, stap }], zonder het beginpunt. */
  pad(i) {
    const uit = [];
    for (let k = 0; k < 400 && i >= 0 && this.van[i] >= 0; k++) { const p = this.punt(i); uit.push({ i, x: p.x, y: p.y, z: p.z, stap: this.stap[i] }); i = this.van[i]; }
    return uit.reverse();
  }

  /** Hoe diep val je als het blok onder deze plek verdwijnt? (99 = de leegte) */
  diepte(x, y, z) {
    for (let q = y - 2; q >= 0; q--) { const t = this.top[this.blok(x, q, z)]; if (t >= 0) return y - 1 - q; if (this.nat[this.blok(x, q, z)]) return this.fataal(x, q, z) ? 99 : 0; }
    return 99;
  }

  /** Aantal kanten (0-4) waar je vanaf deze plek diep of in de leegte valt. */
  randen(x, y, z, diep = 8) {
    let n = 0;
    for (let d = 0; d < 4; d++) {
      let vast = false;
      for (let q = y + 1; q >= Math.max(0, y - diep) && !vast; q--) { const b = this.blok(x + DX[d], q, z + DZ[d]); vast = this.top[b] >= 0 || (this.nat[b] === 1 && q > this.doodWater); }
      if (!vast) n++;
    }
    return n;
  }
}
