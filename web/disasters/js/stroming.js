// Stromend water en lava (zoals Minecraft, maar alleen "gewekt"): de LOGICA. Zonder Three.js: draait online op de server en
// in de oefenmodus in de browser, als naloop (zoals valblokken.js), en zet gewone water-/lavablokken neer. Er is geen apart
// beeld: de browsers krijgen de blokken via sctx.change.
//
// Water en lava staan stil, ook als ze ergens in de lucht hangen. Pas als een blok naast (opzij of onder) een vloeistofblok
// verandert in lucht of een plant (explosie, tornado, meteoor, zinkgat, ...) komt de vloeistof "wakker" en stroomt:
// - eerst naar beneden (vrije val, hooguit `val` blokken per stap, daarna verder in de volgende stap),
// - en als hij niet verder kan zijwaarts, een paar blokken ver (water STROOM.water.bereik, lava STROOM.lava.bereik).
//
// Wake: stroomWek(sctx, lijst) NA elke sctx.change (de server en de oefenmodus doen dat zelf, een ramp hoeft niets).
// Eén stroming per wereld, gedeeld door alle rampen; tikt via sctx.naloop('stroming', …) tot er niets meer te doen is.
// Zonder wakker water kost het één blik per veranderd blok dat leeg wordt (en verder niets).
//
// Niveaus (vereenvoudigd t.o.v. Minecraft): een blok dat al in de map staat is een bron (volle reikwijdte). Een gestroomd
// blok krijgt een resterende reikwijdte (0..bereik) in `rest` (opgeslagen als rest + 1; 0 = bron). Het blok zelf is
// gewoon een waterblok, dus beeld, zwemmen en verdrinken blijven zoals ze waren. Er is geen verlaagd niveau of aflopen.
//
// Grenzen: per stap hooguit `maxStap` nieuwe blokken, per wekmoment (tot alles stil is) hooguit `maxTotaal`, wachtrij
// hooguit `wachtrij`; daarna stopt het. Zo eindigt het altijd.
//
// Lava + water: water dat lava raakt maakt van een lavabron obsidiaan en van gestroomde lava steen (cobble); gestroomde
// lava die water raakt wordt zelf cobble. Lava van "De vloer is lava" stroomt niet (stroomVast).

export const STROOM = {
  water: { elke: 4, bereik: 6 },   // ticks per stap (Minecraft: 5), blokken zijwaarts (Minecraft: 7)
  lava: { elke: 10, bereik: 3 },   // (Minecraft: 30 ticks, 3 blokken)
  val: 8,                          // blokken die een val per stap omlaag gaat
  maxStap: 24,                     // nieuwe blokken per stap
  maxTotaal: 400,                  // nieuwe blokken per wekmoment
  wachtrij: 1024,                  // cellen in een wachtrij (meer valt weg)
  bezinken: 60,                    // ms (settle) voor de chunks
};

const STROMEN = new WeakMap();   // wereld -> StroomLogica

// Paar vaste buren: [dx, dz] voor zijwaarts.
const ZIJ = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// Wachtrij met twee vaste buffers: `a` is deze stap aan de beurt, `b` de volgende.
class Rij {
  constructor(cap) { this.cap = cap; this.a = new Int32Array(cap); this.b = new Int32Array(cap); this.n = 0; this.m = 0; }
  duw(i) { if (this.m < this.cap) this.b[this.m++] = i; }     // voor de volgende stap
  wissel() { const t = this.a; this.a = this.b; this.b = t; this.n = this.m; this.m = 0; }
  leeg() { return this.n === 0 && this.m === 0; }
  wis() { this.n = this.m = 0; }
}

export class StroomLogica {
  constructor(w) {
    this.w = w;
    const [sx, sy, sz] = w.size;
    this.sx = sx; this.sy = sy; this.sz = sz; this.vlak = sx * sz;
    const info = w.info;
    this.leeg = Uint8Array.from(info, b => (b.air || b.plant) ? 1 : 0);
    this.soort = Uint8Array.from(info, b => b.water ? 1 : b.lava ? 2 : 0);   // 0 geen, 1 water, 2 lava
    this.bereik = [0, STROOM.water.bereik, STROOM.lava.bereik];
    this.obsidiaan = w.header.blok?.obsidiaan ?? 0;
    this.cobble = w.header.blok?.cobble ?? this.obsidiaan;
    this.rest = null;          // Uint8Array per cel (pas bij de eerste keer wakker)
    this.vast = new Set();     // cellen met lava die niet stroomt (De vloer is lava)
    this.vul = null;           // lege cellen die gevuld moeten worden (net leeg geworden naast vloeistof)
    this.duw = null;           // [water, lava]: vloeistofcellen die nu stromen
    this.actief = false;
    this.eigen = false;        // we zetten zelf blokken neer: niet opnieuw wekken
    this.tikken = 0;
    this.totaal = 0;           // nieuwe blokken dit wekmoment
    this.stapTel = 0;
    this.telGezet = 0;         // voor tests: alles wat ooit neergezet is
    this.naloop = null;
  }

  index(x, y, z) { return (y * this.sz + z) * this.sx + x; }

  // Is er naast cel i (opzij of erboven) een vloeistof die kan stromen?
  heeftBuur(i, x, y, z) {
    const b = this.w.blocks, so = this.soort, vast = this.vast;
    if (y + 1 < this.sy) { const n = i + this.vlak; if (so[b[n]] && !vast.has(n)) return true; }
    if (x + 1 < this.sx && so[b[i + 1]] && !vast.has(i + 1)) return true;
    if (x > 0 && so[b[i - 1]] && !vast.has(i - 1)) return true;
    if (z + 1 < this.sz && so[b[i + this.sx]] && !vast.has(i + this.sx)) return true;
    if (z > 0 && so[b[i - this.sx]] && !vast.has(i - this.sx)) return true;
    return false;
  }

  maakRijen() {
    this.rest = new Uint8Array(this.vlak * this.sy);
    this.vul = new Rij(STROOM.wachtrij);
    this.duw = [null, new Rij(STROOM.wachtrij), new Rij(STROOM.wachtrij)];
  }

  // Na een change: welke cellen zijn leeg geworden naast een vloeistof? Geeft true als er iets wakker is.
  wek(lijst) {
    if (this.eigen) return false;
    const w = this.w, blocks = w.blocks, sx = this.sx, sy = this.sy, sz = this.sz;
    let gewekt = false;
    for (let k = 0; k < lijst.length; k++) {
      const c = lijst[k], x = c[0], y = c[1], z = c[2];
      if (x < 0 || y < 0 || z < 0 || x >= sx || y >= sy || z >= sz) continue;
      const i = (y * sz + z) * sx + x;
      if (this.rest !== null && this.rest[i] !== 0) this.rest[i] = 0;   // van buiten overschreven: weer een gewone cel
      if (this.vast.size && this.soort[blocks[i]] !== 2) this.vast.delete(i);
      if (!this.leeg[blocks[i]] || !this.heeftBuur(i, x, y, z)) continue;
      if (this.rest === null) this.maakRijen();
      if (!this.actief) { this.actief = true; this.totaal = 0; }
      this.vul.duw(i);
      gewekt = true;
    }
    return gewekt;
  }

  // Een gestroomd blok zetten (in `uit`) en voor de volgende stap in de wachtrij.
  zet(uit, i, x, y, z, blok, soort, rest) {
    this.rest[i] = rest + 1;
    this.vast.delete(i);
    this.duw[soort].duw(i);
    uit.push([x, y, z, blok]);
    this.totaal++; this.stapTel++; this.telGezet++;
  }

  vrij(i) { return this.leeg[this.w.blocks[i]] === 1 && this.rest[i] === 0; }
  ruimte() { return this.stapTel < STROOM.maxStap && this.totaal < STROOM.maxTotaal; }

  // Een leeg geworden cel vullen vanuit de vloeistof erboven (valt, volle reikwijdte) of ernaast (met minder reikwijdte).
  vulStap(uit) {
    const q = this.vul, blocks = this.w.blocks, sx = this.sx, sy = this.sy, sz = this.sz;
    q.wissel();
    for (let k = 0; k < q.n; k++) {
      const i = q.a[k];
      if (!this.ruimte()) { q.duw(i); continue; }
      if (!this.vrij(i)) continue;
      const x = i % sx, z = Math.floor(i / sx) % sz, y = Math.floor(i / this.vlak);
      let bron = -1, soort = 0, nieuw = 0;
      if (y + 1 < sy) {
        const n = i + this.vlak, s = this.soort[blocks[n]];
        if (s && !this.vast.has(n)) { bron = n; soort = s; nieuw = this.bereik[s]; }
      }
      if (bron < 0) {
        let best = 0;
        for (let d = 0; d < 4; d++) {
          const nx = x + ZIJ[d][0], nz = z + ZIJ[d][1];
          if (nx < 0 || nz < 0 || nx >= sx || nz >= sz) continue;
          const n = i + ZIJ[d][0] + ZIJ[d][1] * sx, s = this.soort[blocks[n]];
          if (!s || this.vast.has(n)) continue;
          const r = this.rest[n] === 0 ? this.bereik[s] : this.rest[n] - 1;   // reikwijdte van de buur
          if (r > best) { best = r; bron = n; soort = s; nieuw = r - 1; }
        }
      }
      if (bron < 0) continue;
      this.zet(uit, i, x, y, z, blocks[bron], soort, nieuw);
    }
    q.n = 0;
  }

  // Cellen die nu stromen: eerst reageren met de overkant (lava/water), dan vallen, anders zijwaarts.
  duwStap(soort, uit) {
    const q = this.duw[soort], blocks = this.w.blocks, so = this.soort, sx = this.sx, sy = this.sy, sz = this.sz, vlak = this.vlak;
    for (let k = 0; k < q.n; k++) {
      const i = q.a[k];
      if (!this.ruimte()) { q.duw(i); continue; }
      const b = blocks[i];
      if (so[b] !== soort) continue;   // intussen iets anders geworden (ramp, obsidiaan)
      const x = i % sx, z = Math.floor(i / sx) % sz, y = Math.floor(i / vlak);
      if (this.reageer(uit, i, x, y, z, soort)) continue;
      // Vallen: door de lucht eronder, hooguit `val` blokken per stap.
      if (y > 0 && this.vrij(i - vlak)) {
        let j = i, yy = y;
        for (let t = 0; t < STROOM.val && yy > 0 && this.vrij(j - vlak) && this.totaal < STROOM.maxTotaal; t++) {
          j -= vlak; yy--;
          this.zet(uit, j, x, yy, z, b, soort, this.bereik[soort]);
        }
        continue;
      }
      if (y === 0 || so[blocks[i - vlak]] === soort) continue;   // verder vallen kan niet, of het gaat op in dezelfde vloeistof
      // Zijwaarts met minder reikwijdte.
      const r = this.rest[i] === 0 ? this.bereik[soort] : this.rest[i] - 1;
      if (r <= 0) continue;
      for (let d = 0; d < 4; d++) {
        const nx = x + ZIJ[d][0], nz = z + ZIJ[d][1];
        if (nx < 0 || nz < 0 || nx >= sx || nz >= sz) continue;
        const n = i + ZIJ[d][0] + ZIJ[d][1] * sx;
        if (this.vrij(n) && this.totaal < STROOM.maxTotaal) this.zet(uit, n, nx, y, nz, b, soort, r - 1);
      }
    }
    q.n = 0;
    q.wissel();   // wat deze stap neergezet is (nog niet in de wereld) is de volgende stap aan de beurt
  }

  // Water naast lava: de lava wordt obsidiaan (bron) of cobble (gestroomd). Lava naast water: die lava wordt cobble.
  // Geeft true als deze cel zelf een ander blok werd (dan stroomt hij niet verder).
  reageer(uit, i, x, y, z, soort) {
    const blocks = this.w.blocks, so = this.soort, sx = this.sx, sy = this.sy, sz = this.sz, vlak = this.vlak;
    const tegen = soort === 1 ? 2 : 1;
    for (let d = 0; d < 6; d++) {
      let nx = x, ny = y, nz = z, n = i;
      if (d === 0) { nx++; n += 1; } else if (d === 1) { nx--; n -= 1; }
      else if (d === 2) { nz++; n += sx; } else if (d === 3) { nz--; n -= sx; }
      else if (d === 4) { ny++; n += vlak; } else { ny--; n -= vlak; }
      if (nx < 0 || nz < 0 || ny < 0 || nx >= sx || nz >= sz || ny >= sy || so[blocks[n]] !== tegen) continue;
      if (soort === 1) {
        // Water raakt lava n.
        uit.push([nx, ny, nz, this.rest[n] === 0 ? this.obsidiaan : this.cobble]);
        this.rest[n] = 0; this.vast.delete(n);
      } else if (d !== 4) {
        // Gestroomde lava raakt water (niet erboven: dan valt het water erop, en dat is zijn eigen zaak).
        uit.push([x, y, z, this.cobble]);
        this.rest[i] = 0; this.vast.delete(i);
        return true;
      }
    }
    return false;
  }

  // Eén tick. Geeft de change-lijst van deze tick of null. Zonder wakker water doet dit niets.
  tick() {
    this.tikken++;
    if (!this.actief) return null;
    const water = this.tikken % STROOM.water.elke === 0, lava = this.tikken % STROOM.lava.elke === 0;
    if (!water && !lava) return null;
    const uit = [];
    this.stapTel = 0;
    if (water) { this.vulStap(uit); this.duwStap(1, uit); }
    if (lava) this.duwStap(2, uit);
    if (this.totaal >= STROOM.maxTotaal) { this.vul.wis(); this.duw[1].wis(); this.duw[2].wis(); }
    if (this.vul.leeg() && this.duw[1].leeg() && this.duw[2].leeg()) this.actief = false;
    return uit.length ? uit : null;
  }
}

// Stroming van sctx.world (maakt hem zo nodig aan, zonder iets te starten).
function stroomVan(w) {
  let v = STROMEN.get(w);
  if (!v) STROMEN.set(w, v = new StroomLogica(w));
  return v;
}

// Na elke sctx.change: blokken die leeg zijn geworden naast water of lava maken die wakker. Zonder wakker water doet
// dit niets. sctx moet naloop en change hebben (een kale test-sctx zonder naloop wekt niets).
export function stroomWek(sctx, lijst) {
  const w = sctx.world;
  if (!w || !sctx.naloop || !lijst?.length) return;
  const v = stroomVan(w);
  if (!v.wek(lijst)) return;
  v.naloop ||= () => {
    if (STROMEN.get(sctx.world) !== v) return 'klaar';
    const l = v.tick();
    if (l) {
      v.eigen = true;
      try { sctx.change(l, { settle: STROOM.bezinken }); } finally { v.eigen = false; }
    }
    return v.actief ? undefined : 'klaar';
  };
  sctx.naloop('stroming', v.naloop);
}

// Deze cel met lava stroomt nooit (De vloer is lava: "lava source which does not flow"). Wordt gewist zodra er een
// gestroomd blok op komt.
export function stroomVast(w, x, y, z) {
  const v = stroomVan(w);
  v.vast.add(v.index(x, y, z));
}

export function stroomVoor(w) { return stroomVan(w); }
