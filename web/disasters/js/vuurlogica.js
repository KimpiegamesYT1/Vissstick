// Vuur dat zich verspreidt: de LOGICA (aansteken, verspreiden, opbranden en blokken weghalen, blussen door water en door
// een klik). Zonder Three.js: draait online op de server en in de oefenmodus in de browser, altijd als server-deel
// (plan-rampen-server.md). Het beeld (vlammen, rook, vonken) en de schade aan de eigen speler doet js/vuur.js in de browser.
//
// Wat brandt is een BLOK (geen vuurblok in de lucht). Brandbaar (material.brandbaar) brandt 9-15 s en is daarna weg,
// wol/bladeren/planten 5-8 s. Niet-brandbaar (steen, aarde) brandt 4-7 s en dooft dan (het blok blijft). Lucht, vloeistof
// en onbreekbaar branden nooit. Brandend vuur probeert elke ±0,5 s een buur in 3x3x3 aan te steken (voorkeur omhoog).
// Water naast of boven het blok blust. De speler kan vuur uitslaan met een klik (straal van 5 blokken uit het oog).
//
// Eén vuur per wereld, gedeeld door alle rampen (Meteorenregen, Zonnevlam): vuurVoor(sctx) in een server-deel geeft het
// en zorgt dat het blijft tikken via sctx.naloop('vuur', …), ook als de ramp al gestopt is, tot het uit is.
// Berichten (sctx.zendAls('vuur', …), in de browser ctx.luister('vuur', …)), alleen in een tick waarin iets veranderde:
//   { aan: { <oorzaak>: [blokindex, …] }, uit: [blokindex, …], weg: [blokindex, …] }
//   aan = vlam gevat · uit = gedoofd of geblust (blok blijft) · weg = opgebrand (het blok gaat meteen daarna weg; eerst het
//   bericht, dan sctx.change, zodat de browser nog kruimels in de kleur van het blok kan maken).
//   blokindex = (y * sizeZ + z) * sizeX + x, zoals in het mapformaat. ±8 bytes per blok.
// Toestand voor wie later binnenkomt (in toestand() van de ramp): { <oorzaak>: [blokindex, …] } (vuurToestand).
// Klik (browser → server-deel van een actieve ramp): { vuurUit: blokindex } (vuurOntvang controleert de afstand).
//
// Zuinig: alles in vooraf gealloceerde typed arrays (hooguit VUUR.max brandende blokken); berichten verzamelen in vaste
// arrays, alleen bij een verandering een (klein) bericht.

import { shapeBoxes } from './shapes.js';

export const VUUR = {
  max: 320,                  // brandende blokken tegelijk, hooguit
  duur: [[180, 300], [100, 160], [80, 140]],   // ticks: brandbaar 9–15 s, snel brandbaar (wol, bladeren, plant) 5–8 s, niet-brandbaar 4–7 s
  snel: ['wol', 'bladeren', 'plant'],     // materialen die sneller vlam vatten en opbranden
  spreidElke: [8, 13],       // ticks tussen twee pogingen van een brandend blok (±0,5 s)
  kansOmhoog: 0.45,          // kans dat de gekozen buur boven het blok ligt
  kans: [0.35, 0.6],         // kans dat een brandbare buur vlam vat: normaal, snel brandbaar
  weg: 6,                    // hooguit zoveel opgebrande blokken per tick weghalen ...
  wegAfstand: 8,             // ... en alleen binnen zoveel blokken van het eerste
  bezinken: 300,             // ms (settle) voor de chunks
  kruimels: 2,               // stukjes per blok vlak voor het weghalen
  bereik: 5,                 // blokken: hoe ver een klik reikt
  bereikSpeling: 2.5,        // server: zoveel blokken extra (de serverpositie loopt iets achter)
  speler: { brand: 60, schade: 2, elke: 20 },   // ticks nabranden, schade (halve hartjes) per `elke` ticks in de vlammen
  rook: 0.04, vonk: 0.06,    // kans per brandend blok per tick op een rookje / vonk (rook ≤3, vonken ≤3 per tick)
  rookMax: 3, vonkMax: 3,
  scan: 8192,                // kandidaten voor ontsteekRond
};

export class VuurLogica {
  constructor(world, random = Math.random) {
    this.world = world;
    this.random = random;
    const M = VUUR.max;
    this.n = 0;
    this.bx = new Int16Array(M); this.by = new Int16Array(M); this.bz = new Int16Array(M);
    this.idx = new Int32Array(M);              // blokindex in world.blocks
    this.blok = new Uint16Array(M);            // bloksoort bij het aansteken (verandert het, dan is het vuur weg)
    this.timer = new Int16Array(M);            // ticks tot opbranden of doven
    this.spreid = new Int16Array(M);           // ticks tot de volgende poging
    this.klaar = new Uint8Array(M);            // 1 = opgebrand, wacht op weghalen
    this.oorzaak = new Uint8Array(M);          // index in this.oorzaken
    this.oorzaken = [];
    const [sx, sy, sz] = world.size;
    this.sx = sx; this.sy = sy; this.sz = sz;
    this.slot = new Uint16Array(sx * sy * sz); // blokindex -> slot + 1 (0 = brandt niet): voorkomt dubbel aansteken

    // Tabellen per bloksoort uit het palet.
    const info = world.info;
    this.soort = Uint8Array.from(info, b => {   // 0 = nooit, 1 = brandbaar, 2 = snel brandbaar, 3 = niet-brandbaar
      const m = b.material;
      if (b.air || !m || m.vloeibaar || m.sterkte === Infinity) return 0;
      if (!m.brandbaar) return 3;
      return VUUR.snel.includes(m.key) ? 2 : 1;
    });
    this.vast = Uint8Array.from(info, b => b.material?.vast ? 1 : 0);
    // Plant e.d. (geen vorm om tegenaan te lopen): gaat mee als het blok eronder opbrandt.
    this.zonderVorm = Uint8Array.from(info, b => !b.air && !(b.boxes || shapeBoxes(b.shape)).length && !b.water ? 1 : 0);

    this.wegSlots = new Int32Array(VUUR.weg);
    this.wegLijst = [];
    for (let k = 0; k < VUUR.weg * 2; k++) this.wegLijst.push([0, 0, 0, 0]);
    this.lijst = [];
    this.kand = new Int32Array(VUUR.scan);
    // Gebeurtenissen voor het volgende bericht (aanI/aanO: blokindex en oorzaak).
    this.aanI = new Int32Array(VUUR.max * 2); this.aanO = new Uint8Array(VUUR.max * 2); this.nAan = 0;
    this.uitI = new Int32Array(VUUR.max * 2); this.nUit = 0;
    this.wegI = new Int32Array(VUUR.weg); this.nWeg = 0;
  }

  get aantal() { return this.n; }

  // ---------- Hulp ----------

  oorzaakIndex(o) {
    let i = this.oorzaken.indexOf(o);
    if (i < 0) { if (this.oorzaken.length < 255) { this.oorzaken.push(o); i = this.oorzaken.length - 1; } else i = 255; }
    return i;
  }

  waterNaast(x, y, z) {
    const w = this.world, b = w.blocks, W = w.isWater, sx = this.sx, sy = this.sy, sz = this.sz;
    const i = (y * sz + z) * sx + x;
    return (x > 0 && W[b[i - 1]] === 1) || (x < sx - 1 && W[b[i + 1]] === 1) || (z > 0 && W[b[i - sx]] === 1) || (z < sz - 1 && W[b[i + sx]] === 1)
      || (y > 0 && W[b[i - sx * sz]] === 1) || (y < sy - 1 && W[b[i + sx * sz]] === 1);
  }

  luchtNaast(x, y, z) {
    const b = this.world.blocks, sx = this.sx, sy = this.sy, sz = this.sz;
    const i = (y * sz + z) * sx + x;
    return (x > 0 && b[i - 1] === 0) || (x < sx - 1 && b[i + 1] === 0) || (z > 0 && b[i - sx] === 0) || (z < sz - 1 && b[i + sx] === 0)
      || (y > 0 && b[i - sx * sz] === 0) || (y < sy - 1 && b[i + sx * sz] === 0);
  }

  binnen(x, y, z) { return x >= 0 && y >= 0 && z >= 0 && x < this.sx && y < this.sy && z < this.sz; }

  // Interne versie van ontsteek: `oi` is de index van de oorzaak.
  steekAan(x, y, z, oi) {
    if (this.n >= VUUR.max || !this.binnen(x, y, z)) return false;
    const i = (y * this.sz + z) * this.sx + x;
    if (this.slot[i]) return false;
    const id = this.world.blocks[i], soort = this.soort[id];
    if (!soort || this.waterNaast(x, y, z)) return false;
    const s = this.n++, rnd = this.random;
    const d = VUUR.duur[soort - 1];
    this.bx[s] = x; this.by[s] = y; this.bz[s] = z; this.idx[s] = i; this.blok[s] = id;
    this.timer[s] = d[0] + ((rnd() * (d[1] - d[0] + 1)) | 0);
    this.spreid[s] = 1 + ((rnd() * VUUR.spreidElke[1]) | 0);
    this.klaar[s] = 0; this.oorzaak[s] = oi;
    this.slot[i] = s + 1;
    if (this.nAan < this.aanI.length) { this.aanI[this.nAan] = i; this.aanO[this.nAan++] = oi; }
    return true;
  }

  // Slot s weghalen (het laatste slot schuift erin). opgebrand: het blok gaat weg (bericht `weg` i.p.v. `uit`).
  vrij(s, opgebrand = false) {
    const i0 = this.idx[s];
    if (opgebrand) { if (this.nWeg < this.wegI.length) this.wegI[this.nWeg++] = i0; }
    else if (this.nUit < this.uitI.length) this.uitI[this.nUit++] = i0;
    const last = --this.n;
    this.slot[i0] = 0;
    if (s !== last) {
      this.bx[s] = this.bx[last]; this.by[s] = this.by[last]; this.bz[s] = this.bz[last];
      this.idx[s] = this.idx[last]; this.blok[s] = this.blok[last]; this.timer[s] = this.timer[last];
      this.spreid[s] = this.spreid[last]; this.klaar[s] = this.klaar[last]; this.oorzaak[s] = this.oorzaak[last];
      this.slot[this.idx[s]] = s + 1;
    }
  }

  // ---------- API ----------

  brandt(x, y, z) {
    if (!this.binnen(x, y, z)) return false;
    return this.slot[(y * this.sz + z) * this.sx + x] !== 0;
  }

  // Eén blok aansteken. false: lucht, vloeistof, onbreekbaar, water ernaast, vol of al brandend.
  ontsteek(x, y, z, oorzaak) {
    return this.steekAan(Math.floor(x), Math.floor(y), Math.floor(z), this.oorzaakIndex(oorzaak));
  }

  // n blokken met lucht ernaast binnen straal r aansteken (voor inslagen). Geeft het aantal terug dat vlam vatte.
  ontsteekRond(x, y, z, r, n, oorzaak) {
    const cx = Math.floor(x), cy = Math.floor(y), cz = Math.floor(z), R = Math.ceil(r), r2 = r * r;
    const w = this.world, b = w.blocks, sx = this.sx, sz = this.sz, kand = this.kand;
    let m = 0;
    for (let yy = Math.max(0, cy - R); yy <= Math.min(this.sy - 1, cy + R) && m < kand.length; yy++)
      for (let zz = Math.max(0, cz - R); zz <= Math.min(sz - 1, cz + R); zz++)
        for (let xx = Math.max(0, cx - R); xx <= Math.min(sx - 1, cx + R); xx++) {
          const dx = xx + 0.5 - x, dy = yy + 0.5 - y, dz = zz + 0.5 - z;
          if (dx * dx + dy * dy + dz * dz > r2) continue;
          const i = (yy * sz + zz) * sx + xx;
          if (!this.soort[b[i]] || this.slot[i] || !this.luchtNaast(xx, yy, zz)) continue;
          if (m < kand.length) kand[m++] = i;
        }
    const oi = this.oorzaakIndex(oorzaak), sxz = sx * sz;
    let gelukt = 0;
    while (m > 0 && gelukt < n && this.n < VUUR.max) {
      const k = (this.random() * m) | 0, i = kand[k];
      kand[k] = kand[--m];
      const yy = (i / sxz) | 0, rest = i - yy * sxz, zz = (rest / sx) | 0, xx = rest - zz * sx;
      if (this.steekAan(xx, yy, zz, oi)) gelukt++;
    }
    return gelukt;
  }

  // Het vuur in blok i uitslaan (klik). true als het brandde.
  sla(i) {
    const s = i >= 0 && i < this.slot.length ? this.slot[i] : 0;
    if (!s) return false;
    this.vrij(s - 1);
    return true;
  }

  wis() { while (this.n) this.vrij(this.n - 1); }

  // ---------- Tikken (20/s) ----------

  // Geeft de lijst met opgebrande blokken die weg moeten ([[x, y, z, 0], …], hergebruikt) of null. Eerst bericht() versturen,
  // dan pas de lijst toepassen (sctx.change, settle VUUR.bezinken).
  tick() {
    if (!this.n) return null;
    const w = this.world, blocks = w.blocks, sx = this.sx, sz = this.sz, rnd = this.random;
    let klaarN = 0;
    for (let s = this.n - 1; s >= 0; s--) {
      const i = this.idx[s];
      if (blocks[i] !== this.blok[s]) { this.vrij(s); continue; }   // het blok is door iets anders veranderd of weg
      if (!this.klaar[s] && --this.timer[s] <= 0) {
        if (this.soort[this.blok[s]] === 3) { this.vrij(s); continue; }   // niet-brandbaar: dooft, het blok blijft
        this.klaar[s] = 1;
      }
      if (this.klaar[s]) klaarN++;
      if (--this.spreid[s] > 0) continue;
      this.spreid[s] = VUUR.spreidElke[0] + ((rnd() * (VUUR.spreidElke[1] - VUUR.spreidElke[0] + 1)) | 0);
      const x = this.bx[s], y = this.by[s], z = this.bz[s];
      if (this.waterNaast(x, y, z)) { this.vrij(s); continue; }   // water blust
      // Eén willekeurige buur in 3x3x3, vaak boven.
      let dx, dy, dz;
      if (rnd() < VUUR.kansOmhoog) { dy = 1; dx = ((rnd() * 3) | 0) - 1; dz = ((rnd() * 3) | 0) - 1; }
      else do { dx = ((rnd() * 3) | 0) - 1; dy = ((rnd() * 3) | 0) - 1; dz = ((rnd() * 3) | 0) - 1; } while (!(dx | dy | dz));
      const tx = x + dx, ty = y + dy, tz = z + dz;
      if (!this.binnen(tx, ty, tz)) continue;
      const ti = (ty * sz + tz) * sx + tx, so = this.soort[blocks[ti]];
      if ((so !== 1 && so !== 2) || this.slot[ti] || rnd() >= VUUR.kans[so - 1]) continue;
      if (!this.luchtNaast(tx, ty, tz)) continue;
      this.steekAan(tx, ty, tz, this.oorzaak[s]);   // water naast: steekAan weigert
    }
    return klaarN && this.n ? this.haalWeg() : null;
  }

  // Opgebrande blokken: hooguit VUUR.weg, alleen binnen VUUR.wegAfstand van het eerste. Geeft de lijst (of null).
  haalWeg() {
    const blocks = this.world.blocks, sx = this.sx, sy = this.sy, sz = this.sz;
    const ws = this.wegSlots, lijst = this.lijst;
    let nw = 0, nl = 0, ax = 0, ay = 0, az = 0;
    for (let s = 0; s < this.n && nw < VUUR.weg; s++) {
      if (!this.klaar[s]) continue;
      const x = this.bx[s], y = this.by[s], z = this.bz[s];
      if (nw === 0) { ax = x; ay = y; az = z; }
      else if (Math.abs(x - ax) > VUUR.wegAfstand || Math.abs(y - ay) > VUUR.wegAfstand || Math.abs(z - az) > VUUR.wegAfstand) continue;
      ws[nw++] = s;
      let e = this.wegLijst[nl++]; e[0] = x; e[1] = y; e[2] = z; e[3] = 0; lijst[nl - 1] = e;
      // Een plant of iets anders zonder vorm erbovenop gaat mee (anders zweeft hij).
      if (y + 1 < sy && this.zonderVorm[blocks[((y + 1) * sz + z) * sx + x]]) {
        e = this.wegLijst[nl++]; e[0] = x; e[1] = y + 1; e[2] = z; e[3] = 0; lijst[nl - 1] = e;
      }
    }
    if (!nw) return null;
    lijst.length = nl;
    // Slots vrijgeven van hoog naar laag (het laatste slot schuift erin, dus zo blijven de overige nummers kloppen).
    for (let a = 1; a < nw; a++) { const v = ws[a]; let b = a - 1; while (b >= 0 && ws[b] < v) { ws[b + 1] = ws[b]; b--; } ws[b + 1] = v; }
    for (let a = 0; a < nw; a++) this.vrij(ws[a], true);
    return lijst;
  }

  // ---------- Berichten ----------

  // Wat er sinds het vorige bericht veranderde (zie boven), of null. Leegt de lijsten.
  bericht() {
    if (!this.nAan && !this.nUit && !this.nWeg) return null;
    const b = {};
    if (this.nAan) {
      const aan = b.aan = {};
      for (let k = 0; k < this.nAan; k++) {
        const o = this.oorzaken[this.aanO[k]] ?? '';
        (aan[o] ||= []).push(this.aanI[k]);
      }
    }
    if (this.nUit) b.uit = Array.from(this.uitI.subarray(0, this.nUit));
    if (this.nWeg) b.weg = Array.from(this.wegI.subarray(0, this.nWeg));
    this.nAan = this.nUit = this.nWeg = 0;
    return b;
  }

  // Alles wat nu brandt, per oorzaak: { <oorzaak>: [blokindex, …] }.
  toestand() {
    const t = {};
    for (let s = 0; s < this.n; s++) (t[this.oorzaken[this.oorzaak[s]] ?? ''] ||= []).push(this.idx[s]);
    return t;
  }
}

// ---------- Voor server-delen ----------

const VUREN = new WeakMap();   // wereld -> VuurLogica (één vuur per wereld, gedeeld door alle rampen)

// Het vuur van deze wereld (zonder het aan te maken), of null.
export function vuurVan(world) { return VUREN.get(world) || null; }

// Het vuur van sctx.world (maakt het zo nodig aan) en zorgt dat het tikt tot het uit is (sctx.naloop, één per wereld).
// Roep dit aan vlak voordat je iets aansteekt.
export function vuurVoor(sctx) {
  const w = sctx.world;
  let v = VUREN.get(w);
  if (!v) VUREN.set(w, v = new VuurLogica(w, sctx.random || Math.random));
  // Eén functie per vuur (geen nieuwe bij elke aanroep). Hij houdt de sctx van de eerste ramp vast; die blijft bruikbaar
  // (change/zendAls) ook als die ramp al gestopt is.
  v.naloop ||= () => {
    if (VUREN.get(sctx.world) !== v) return 'klaar';   // andere wereld
    const lijst = v.tick();
    const b = v.bericht();
    if (b) sctx.zendAls('vuur', b);                             // eerst het bericht (blokken nog heel) ...
    if (lijst) sctx.change(lijst, { settle: VUUR.bezinken });    // ... dan de blokken
    return v.n ? undefined : 'klaar';
  };
  // Ook na de rampen: laatkomers krijgen het vuur (toestand) en klikken blussen nog (ontvang).
  sctx.naloop('vuur', v.naloop, { toestand: () => (v.n ? v.toestand() : null), ontvang: (spelerId, b) => vuurOntvang(sctx, spelerId, b) });
  return v;
}

// Voor toestand() van een ramp die vuur maakt: wat er nu brandt (of undefined zonder vuur).
export function vuurToestand(sctx) {
  const v = VUREN.get(sctx.world);
  return v?.n ? v.toestand() : undefined;
}

// Voor ontvang() van een ramp die vuur maakt: { vuurUit: blokindex } van een speler die erop klikte. Alleen als de speler
// leeft en (volgens zijn serverpositie) dichtbij genoeg staat. Geeft true als het bericht over vuur ging.
export function vuurOntvang(sctx, spelerId, b) {
  if (!Number.isInteger(b?.vuurUit)) return false;
  const v = VUREN.get(sctx.world);
  if (!v || !v.n) return true;
  const i = b.vuurUit;
  if (i < 0 || i >= v.slot.length || !v.slot[i]) return true;
  const sp = sctx.spelers().find(s => s.id === spelerId);
  if (!sp || !sp.levend || !sp.pos) return true;
  const sxz = v.sx * v.sz, y = (i / sxz) | 0, rest = i - y * sxz, z = (rest / v.sx) | 0, x = rest - z * v.sx;
  const p = sp.pos, oy = p.y + (p.sluip ? 1.27 : 1.62);
  if (Math.hypot(x + 0.5 - p.x, y + 0.5 - oy, z + 0.5 - p.z) > VUUR.bereik + 0.9 + VUUR.bereikSpeling) return true;
  v.sla(i);
  return true;
}
