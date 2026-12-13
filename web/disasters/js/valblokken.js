// Vallende blokken (zoals falling blocks in Minecraft): de LOGICA. Zonder Three.js: draait online op de server en in de
// oefenmodus in de browser, altijd als server-deel (plan-rampen-server.md). Het beeld doet js/valbeeld.js.
//
// Waarvoor: explosies (TNT-regen, Meteoren, Withers, Bliksem, zombie-TNT) en Draken slopen niet alleen blokken weg, een
// paar van die blokken vliegen ook weg en landen ergens anders als echt blok. Zo gaat de map niet alleen kapot, maar
// vervormt hij ook (zoals op Hypixel). Niet alle blokken: een klein deel (zie VALBLOK).
//
// Gebruik in een server-deel, VÓÓR sctx.change (de blokken moeten er nog staan, dan weten we wat ze waren):
//   valExplosie(sctx, x, y, z, lijst, van)   een paar blokken uit lijst[van..] wegslingeren vanuit het midden
//   valLos(sctx, bx, by, bz, vx, vy, vz)    één blok losmaken met een beginsnelheid (blokken per tick)
// Het blok zelf haalt de aanroeper weg (het staat al in zijn change-lijst); hier komt alleen het vallende blok bij.
//
// Eén val per wereld, gedeeld door alle rampen, en hij tikt door via sctx.naloop('valblokken', …) ook als de ramp al
// gestopt is, tot alles geland is.
// Berichten (sctx.zendAls('valblokken', …), in de browser ctx.luister('valblokken', …)):
//   { n: [nr, x, y, z, vx, vy, vz, blok, …] }   nieuwe vallende blokken (8 getallen per blok, 2-3 decimalen)
//   { l: [nr, …] }                              geland of weg (het echte blok komt direct daarna met sctx.change)
// Toestand voor wie later binnenkomt: { toestand: { n: [...] } } met de huidige plek en snelheid.
//
// De val is voorspelbaar: de browser rekent hem met dezelfde stap() na voor het beeld en blijft op de landingsplek
// hangen tot het bericht { l } komt. Blokken neerzetten gebeurt in porties (elke `porties` ticks één sctx.change),
// omdat applyChanges in de browser een vaste prijs per keer heeft.

export const VALBLOK = {
  max: 160,              // zoveel vallende blokken tegelijk, hooguit
  zwaarte: 0.04,         // blokken per tick² (Minecraft)
  rem: 0.98,             // luchtweerstand per tick (Minecraft)
  maxLeven: 200,         // ticks: daarna verdwijnt hij (bijv. eindeloos tegen een muur)
  porties: 3,            // ticks tussen twee keer neerzetten
  bezinken: 60,          // ms (settle) voor de chunks
  // Explosies: welk deel van de weggeslagen blokken wegvliegt, en hoeveel hooguit per explosie
  explosieDeel: 0.12, explosieMin: 1, explosieMax: 6,
  explosieUit: [0.15, 0.4],    // blokken per tick naar buiten
  explosieOp: [0.3, 0.6],      // blokken per tick omhoog
};

const r3 = v => Math.round(v * 1000) / 1000;

// Welke blokken mogen vallen: vaste, volle, breekbare blokken (geen planten, glasplaten, water, lava, onbreekbaar).
function valTabel(w) {
  return Uint8Array.from(w.info, b => {
    const st = b.material?.sterkte;
    return b.solidFull && !b.material?.vloeibaar && !b.lava && st > 0 && st !== Infinity ? 1 : 0;
  });
}
// Waar een geland blok in mag komen: lucht, planten en water (zoals Minecraft: vervangbaar).
function vervangTabel(w) {
  return Uint8Array.from(w.info, b => (b.air || b.plant || b.water) ? 1 : 0);
}

// Eén tick van de val van blok t (server en browser rekenen hetzelfde). t: { x, y, z, vx, vy, vz } met y = onderkant.
// Zet t.px/py/pz (vorige plek). Landt hij, dan t.land = 1 en t.lx/ly/lz = de cel waar het blok komt.
export function stap(t, w, solid) {
  const [sx, sy, sz] = w.size, blocks = w.blocks;
  const vast = (x, y, z) => {
    const bx = Math.floor(x), by = Math.floor(y), bz = Math.floor(z);
    if (bx < 0 || bz < 0 || bx >= sx || bz >= sz || by < 0 || by >= sy) return false;
    return solid[blocks[(by * sz + bz) * sx + bx]] === 1;
  };
  t.px = t.x; t.py = t.y; t.pz = t.z;
  t.vy = (t.vy - VALBLOK.zwaarte) * VALBLOK.rem;
  t.vx *= VALBLOK.rem; t.vz *= VALBLOK.rem;
  // Per as, zoals Minecraft: eerst y, dan x en z (tegen een muur stopt de zijwaartse beweging).
  const h = 0.49;
  // y: in stappen van hooguit 0,9 blok, zodat hij nooit door een blok heen schiet.
  let dy = t.vy;
  while (dy !== 0) {
    const d = Math.max(-0.9, Math.min(0.9, dy));
    dy -= d;
    const ny = t.y + d;
    if (d < 0 && (vast(t.x - h, ny, t.z - h) || vast(t.x + h, ny, t.z - h) || vast(t.x - h, ny, t.z + h) || vast(t.x + h, ny, t.z + h)
      || vast(t.x, ny, t.z))) {
      // Landen: op de bovenkant van het blok eronder, in de cel van het midden.
      t.y = Math.floor(ny) + 1; t.vy = 0;
      t.land = 1; t.lx = Math.floor(t.x); t.ly = t.y; t.lz = Math.floor(t.z);
      return;
    }
    if (d > 0 && vast(t.x, ny + 0.98, t.z)) { t.vy = 0; break; }
    t.y = ny;
  }
  const nx = t.x + t.vx;
  if (vast(nx + Math.sign(t.vx) * h, t.y + 0.5, t.z)) t.vx = 0; else t.x = nx;
  const nz = t.z + t.vz;
  if (vast(t.x, t.y + 0.5, nz + Math.sign(t.vz) * h)) t.vz = 0; else t.z = nz;
}

const VALLEN = new WeakMap();   // wereld -> ValLogica

export class ValLogica {
  constructor(w, random) {
    this.w = w;
    this.random = random;
    this.mag = valTabel(w);
    this.vervang = vervangTabel(w);
    this.lijst = [];
    this.nr = 0;
    this.nieuw = [];        // getallen voor het volgende { n }-bericht
    this.geland = [];       // nrs voor { l }
    this.wacht = [];        // [x, y, z, blok] om neer te zetten (volgende portie)
    this.tikken = 0;
    this.losDezeTik = new Set();   // cellen die deze tick al los zijn (twee explosies op dezelfde plek)
    this.telGeland = 0;     // voor tests
  }

  get n() { return this.lijst.length + this.wacht.length; }

  // Maakt blok (bx, by, bz) los met snelheid (vx, vy, vz). Het blok zelf haalt de aanroeper weg.
  los(bx, by, bz, vx, vy, vz) {
    const w = this.w, [sx, sy, sz] = w.size;
    if (this.lijst.length >= VALBLOK.max || bx < 0 || bz < 0 || by < 0 || bx >= sx || by >= sy || bz >= sz) return false;
    const idx = (by * sz + bz) * sx + bx, blok = w.blocks[idx];
    if (!this.mag[blok] || this.losDezeTik.has(idx)) return false;
    this.losDezeTik.add(idx);
    const t = { nr: ++this.nr, x: bx + 0.5, y: by, z: bz + 0.5, vx, vy, vz, blok, leven: 0, land: 0, px: 0, py: 0, pz: 0, lx: 0, ly: 0, lz: 0 };
    this.lijst.push(t);
    this.nieuw.push(t.nr, t.x, t.y, t.z, r3(vx), r3(vy), r3(vz), blok);
    return true;
  }

  // Eén tick: vallen, landen, en om de `porties` ticks de gelande blokken neerzetten. Geeft de change-lijst of null.
  tick() {
    this.tikken++;
    this.losDezeTik.clear();
    const w = this.w, [sx, sy, sz] = w.size, solid = w.isSolidFull;
    let j = 0;
    for (let i = 0; i < this.lijst.length; i++) {
      const t = this.lijst[i];
      stap(t, w, solid);
      t.leven++;
      if (t.land) {
        // In de landingscel (of één hoger als daar al iets staat), als die vervangbaar is; anders is hij weg.
        let { lx, ly, lz } = t;
        for (let k = 0; k < 2; k++, ly++) {
          if (lx < 0 || lz < 0 || ly < 0 || lx >= sx || lz >= sz || ly >= sy) break;
          if (this.vervang[w.blocks[(ly * sz + lz) * sx + lx]]) { this.wacht.push([lx, ly, lz, t.blok]); break; }
        }
        this.geland.push(t.nr);
        this.telGeland++;
        continue;
      }
      if (t.y < -20 || t.leven > VALBLOK.maxLeven) { this.geland.push(t.nr); continue; }
      this.lijst[j++] = t;
    }
    this.lijst.length = j;
    if (this.wacht.length && (this.tikken % VALBLOK.porties === 0 || !this.lijst.length)) {
      const uit = this.wacht;
      this.wacht = [];
      return uit;
    }
    return null;
  }

  // Bericht van deze tick (of null). Nieuwe blokken gaan mee, en welke geland zijn.
  bericht() {
    let b = null;
    if (this.nieuw.length) { (b ||= {}).n = this.nieuw; this.nieuw = []; }
    if (this.geland.length) { (b ||= {}).l = this.geland; this.geland = []; }
    return b;
  }

  // Voor laatkomers: alles wat nu valt.
  toestand() {
    const n = [];
    for (const t of this.lijst) n.push(t.nr, r3(t.x), r3(t.y), r3(t.z), r3(t.vx), r3(t.vy), r3(t.vz), t.blok);
    return n.length ? { n } : null;
  }
}

// De val van sctx.world (maakt hem zo nodig aan) en zorgt dat hij tikt tot alles geland is (sctx.naloop).
export function valVoor(sctx) {
  const w = sctx.world;
  let v = VALLEN.get(w);
  if (!v) VALLEN.set(w, v = new ValLogica(w, sctx.random || Math.random));
  v.naloop ||= () => {
    if (VALLEN.get(sctx.world) !== v) return 'klaar';
    const lijst = v.tick();
    const b = v.bericht();
    if (b) sctx.zendAls?.('valblokken', b);                         // eerst het bericht ...
    if (lijst) sctx.change(lijst, { settle: VALBLOK.bezinken });    // ... dan de blokken
    return v.n || v.nieuw.length ? undefined : 'klaar';
  };
  sctx.naloop?.('valblokken', v.naloop, { toestand: () => v.toestand() });   // (een kale test-sctx heeft geen naloop)
  return v;
}

// Eén blok losmaken (zie boven). Geeft true als het gelukt is.
export function valLos(sctx, bx, by, bz, vx, vy, vz) {
  return valVoor(sctx).los(bx, by, bz, vx, vy, vz);
}

// Een paar blokken van een explosie in (x, y, z) wegslingeren: lijst[van..] = [[bx, by, bz, …], …], nog vóór het
// weghalen. Kiest een klein deel (VALBLOK.explosieDeel, hooguit explosieMax) en geeft ze een zet naar buiten en omhoog.
export function valExplosie(sctx, x, y, z, lijst, van = 0) {
  const n = lijst.length - van;
  if (n <= 0) return 0;
  const V = VALBLOK, rnd = sctx.random || Math.random;
  const v = valVoor(sctx);
  let aantal = Math.min(V.explosieMax, Math.max(V.explosieMin, Math.round(n * V.explosieDeel * (0.6 + rnd() * 0.8))));
  let gelukt = 0;
  for (let k = 0; k < aantal * 3 && gelukt < aantal; k++) {
    const [bx, by, bz] = lijst[van + Math.floor(rnd() * n)];
    let dx = bx + 0.5 - x, dz = bz + 0.5 - z;
    const l = Math.hypot(dx, dz);
    if (l < 0.3) { const a = rnd() * Math.PI * 2; dx = Math.cos(a); dz = Math.sin(a); } else { dx /= l; dz /= l; }
    const uit = V.explosieUit[0] + rnd() * (V.explosieUit[1] - V.explosieUit[0]);
    const op = V.explosieOp[0] + rnd() * (V.explosieOp[1] - V.explosieOp[0]);
    if (v.los(bx, by, bz, dx * uit, op, dz * uit)) gelukt++;
  }
  return gelukt;
}

// Een paar blokken uit lijst[van..] (nog vóór het weghalen) los met een snelheid uit snelheid(bx, by, bz) → [vx, vy, vz].
// aantal: zoveel hooguit; geeft de gelukte terug als lijst van indexen in `lijst` (handig om ze ergens anders over te slaan).
export function valEnkele(sctx, lijst, aantal, snelheid, van = 0) {
  const n = lijst.length - van, rnd = sctx.random || Math.random, gelukt = [];
  if (n <= 0 || aantal <= 0) return gelukt;
  const v = valVoor(sctx);
  for (let k = 0; k < aantal * 3 && gelukt.length < aantal; k++) {
    const i = van + Math.floor(rnd() * n), [bx, by, bz] = lijst[i];
    const [vx, vy, vz] = snelheid(bx, by, bz);
    if (v.los(bx, by, bz, vx, vy, vz)) gelukt.push(i);
  }
  return gelukt;
}

// Hoeveel blokken van een portie van n vallen: een deel (`deel`), hooguit `max`; bij een kleine portie soms 1.
export function valAantal(sctx, n, deel, max) {
  const rnd = sctx.random || Math.random, a = n * deel;
  return Math.min(max, Math.floor(a) + (rnd() < a - Math.floor(a) ? 1 : 0));
}
