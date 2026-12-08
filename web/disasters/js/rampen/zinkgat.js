// Zinkgat (Sinkhole), zoals bij Hypixel: "The ground in a random area will begin to give way! While SINKHOLE is
// active, blocks will begin to crumble, fall, and disappear in an expanding spherical radius from a random
// location. A crumbling sound and block breaking animations happen near the edge of the sinkhole to warn nearby
// players before blocks are broken. Sinkhole is a persistent disaster and will last until the end of the game."
// - Middelpunt: een willekeurige kolom op het bebouwde deel (niet te dicht bij de rand), op het oppervlak.
// - Het middelpunt ligt diep (halverwege oppervlak en bodem); de bol begint net onder het oppervlak en groeit gestaag
//   (0,35 blok/s) tot hij door de bodem van de map gaat (een gat naar de leegte) en het gat boven ±15 blokken straal is; alles binnen de bol verdwijnt, behalve onbreekbare blokken
//   (sterkte Infinity). Water en planten gaan dus wel mee: het gat slikt alles, en een plant op een weggezakt blok
//   zweeft niet. Daarna blijft de ramp aan (persistent), maar er verdwijnt niets meer.
// - Waarschuwing: per kolom barst het hoogste blok dat nog staat (eerst het dak, daarna de bodem of wand van de kom)
//   zodra het binnen 2 blokken van de rand komt: barst 1 → 2 → 3 (dezelfde markering als Brekende grond), met elke
//   tick een paar kruimelwolkjes. Weggezakte blokken laten een paar stukjes naar beneden vallen.
// - Geen eigen schade: je valt zelf (valschade of de leegte). oorzaak() maakt daar 'zinkgat' van als je in het gat valt.
//
// Zuinig met rekenwerk (zie docs/disasters/rampen.md):
// - Bij de start worden alle blokken in de grootste bol één keer op afstand gesorteerd (telsortering in emmers van
//   0,25 blok, typed arrays); per tick hoeft alleen de nieuwe schil gelezen te worden.
// - Het weghalen gaat per cel van cel³ blokken, elk één ctx.change, met een tijdsbudget per tick (de rest
//   schuift door naar de volgende tick).
// - De barsten tekent de videokaart (world.markeerBlok), hooguit één upload per tick.

import { MARK } from './voeten.js';

export const ZINKGAT = {
  snelheid: 0.35,       // blok/s dat het gat aan het oppervlak breder wordt (straal 15 na ±50 s)
  start: 1.5,           // beginstraal
  max: 35,              // grootste straal (behalve als de bol anders de bodem niet haalt)
  diepte: 0.5,          // middelpunt op deze fractie van de hoogte van het oppervlak (0 = bodem, 1 = oppervlak)
  gatBoven: 15,         // straal van het gat aan het oppervlak als de bol zijn grootste straal heeft
  rand: 14,             // minstens zoveel kolommen van de rand van het bebouwde deel
  emmer: 0.25,          // blok: breedte van een afstandsemmer
  waarschuwing: 2,      // blok buiten de straal waar de barsten beginnen
  cel: 12,              // blokken: zijde van de cel (kubus) waarin een ctx.change wordt gedaan
  budget: 5,            // ms per tick voor het weghalen (minstens één cel per tick)
  bezinken: 60,         // ms voor de chunks herbouwd worden
  marge: 2.5,           // blok: zo ver buiten de straal telt een val nog als in het gat gevallen
  kruimels: 2,          // kruimelwolkjes per tick bij blokken die bijna wegzakken
  vallenElke: 2,        // ticks tussen twee keer stukjes die vallen
};

export function zinkgat() {
  return {
    id: 'zinkgat',
    naam: 'Zinkgat',
    soort: 'primair',     // Hypixel: persistent, tot het einde van het potje
    kleur: 'cyaan',
    tekst: 'De grond zakt weg!',
    // Voorstel voor de DOOD-tabel in disasters.html.
    doodsberichten: ['werd opgeslokt door het Zinkgat', 'keek niet uit waar je liep en struikelde in het Zinkgat'],

    start(ctx, s) {
      const w = ctx.world, [sx, sy, sz] = w.size, Z = ZINKGAT;
      // Het deel van de map waar iets staat; het middelpunt komt ruim binnen die rand.
      let x0 = sx, z0 = sz, x1 = 0, z1 = 0;
      for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++)
        if (w.roof[z * sx + x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); z0 = Math.min(z0, z); z1 = Math.max(z1, z + 1); }
      const m = Math.min(Z.rand, (x1 - x0 - 2) >> 1, (z1 - z0 - 2) >> 1);
      let cx = (x0 + x1) >> 1, cz = (z0 + z1) >> 1;
      for (let k = 0; k < 200; k++) {
        const x = x0 + m + Math.floor(Math.random() * Math.max(1, x1 - x0 - 2 * m)), z = z0 + m + Math.floor(Math.random() * Math.max(1, z1 - z0 - 2 * m));
        if (w.roof[z * sx + x]) { cx = x; cz = z; break; }
      }
      // Het middelpunt ligt diep, halverwege tussen het oppervlak en de bodem: dan komt de bol zowel boven door het
      // oppervlak als onder door de bodem (een gat naar de leegte) zonder de hele map op te slokken.
      const top = Math.max(0, w.roof[cz * sx + cx] - 1), cy = Math.floor(top * Z.diepte);
      s.c = { x: cx + 0.5, y: cy + 0.5, z: cz + 0.5 };
      // Grootste straal: het gat aan het oppervlak wordt `gatBoven` breed (straal), en de bol moet door de bodem.
      s.max = Math.max(cy + 2, Math.min(Z.max, Math.hypot(top - cy, Z.gatBoven)));
      // Onder de grond zie je niets: begin net onder het oppervlak, zodat de barsten er snel zijn.
      // De groei geldt voor wat je ziet: s.a = straal van het gat aan het oppervlak (negatief: nog zoveel eronder).
      s.d = top - cy;
      s.a = -(Z.waarschuwing + 1);
      s.r = Math.max(Z.start, s.d + s.a);
      s.laatstIn = -1e9;   // tick waarop de speler voor het laatst in de bol was (voor het doodsbericht)
      s.t = 0;
      s.gem = 2;
      s.kan = Uint8Array.from(w.info, b => b.material?.sterkte === Infinity ? 0 : 1);   // alleen onbreekbaar blijft staan

      // Alle blokken in de grootste bol, gesorteerd op afstand (telsortering, emmers van `emmer` blok).
      const R = s.max, E = Z.emmer, nE = Math.ceil(R / E) + 1, b = w.blocks;
      const xa = Math.max(0, Math.floor(s.c.x - R)), xb = Math.min(sx - 1, Math.ceil(s.c.x + R));
      const ya = Math.max(0, Math.floor(s.c.y - R)), yb = Math.min(sy - 1, Math.ceil(s.c.y + R));
      const za = Math.max(0, Math.floor(s.c.z - R)), zb = Math.min(sz - 1, Math.ceil(s.c.z + R));
      const emmerVan = (x, y, z) => {
        const dx = x + 0.5 - s.c.x, dy = y + 0.5 - s.c.y, dz = z + 0.5 - s.c.z, d2 = dx * dx + dy * dy + dz * dz;
        return d2 > R * R ? -1 : Math.floor(Math.sqrt(d2) / E);
      };
      const tel = new Uint32Array(nE + 1);
      for (let y = ya; y <= yb; y++) for (let z = za; z <= zb; z++) for (let x = xa; x <= xb; x++) {
        const id = b[(y * sz + z) * sx + x];
        if (!id || !s.kan[id]) continue;
        const e = emmerVan(x, y, z);
        if (e >= 0) tel[e + 1]++;
      }
      for (let e = 0; e < nE; e++) tel[e + 1] += tel[e];
      s.emmerStart = tel.slice();            // emmerStart[e] = eerste plek van emmer e in s.orde
      const vul = tel.slice(0, nE);
      s.orde = new Uint32Array(tel[nE]);     // blokindexen, op afstand
      for (let y = ya; y <= yb; y++) for (let z = za; z <= zb; z++) for (let x = xa; x <= xb; x++) {
        const i = (y * sz + z) * sx + x, id = b[i];
        if (!id || !s.kan[id]) continue;
        const e = emmerVan(x, y, z);
        if (e >= 0) s.orde[vul[e]++] = i;
      }
      s.wacht = new Map();                   // cel -> blokken die nog weg moeten
      s.pos = 0;                             // tot waar s.orde al weg is

      // Kolommen voor de waarschuwing, op horizontale afstand gesorteerd. Per kolom volgen we het hoogste blok dat er
      // nog staat (kolTop): eerst het dak, daarna de bodem of wand van de kom. Dat blok barst als het bijna aan de beurt is.
      const RW = R + Z.waarschuwing, kol = [];
      for (let z = za; z <= zb; z++) for (let x = xa; x <= xb; x++) {
        const h = Math.hypot(x + 0.5 - s.c.x, z + 0.5 - s.c.z);
        if (h <= RW) kol.push([h, x, z]);
      }
      kol.sort((p, q) => p[0] - q[0]);
      s.kolH = Float32Array.from(kol, k => k[0]);
      s.kolX = Uint16Array.from(kol, k => k[1]);
      s.kolZ = Uint16Array.from(kol, k => k[2]);
      s.kolTop = Int16Array.from(kol, k => w.roof[k[2] * sx + k[1]] - 1);
      s.kolY = new Int16Array(kol.length).fill(-1);   // y van de barst die er nu staat (-1 = geen)
      s.kolFase = new Uint8Array(kol.length);          // 0 = geen barst, anders barststap + 1
      s.kruim = new Uint32Array(64);                   // kolommen die bijna wegzakken (voor de kruimels)
      s.nKol = 0;                                      // zoveel kolommen liggen binnen r + waarschuwing
      s.rustig = false;                                // grootste straal bereikt en alles weg: geen barsten meer
      w.blokMarkering.aan();
      ctx.hud?.message([['Zinkgat: ', 'cyaan'], ['rond (' + cx + ', ' + cz + ') zakt de grond weg!', 'grijs']]);
    },

    tick(ctx, s) {
      const w = ctx.world, Z = ZINKGAT, [sx, , sz] = w.size;
      s.t++;
      s.a += Z.snelheid / ctx.tps;
      s.r = Math.min(s.max, Math.max(Z.start, s.a < 0 ? s.d + s.a : Math.hypot(s.d, s.a)));
      const p = ctx.player();
      if (p && !p.dead && Math.hypot(p.pos.x - s.c.x, p.pos.y - s.c.y, p.pos.z - s.c.z) <= s.r + Z.marge) s.laatstIn = s.t;

      // Barsten (de waarschuwing): per kolom binnen r + waarschuwing het hoogste blok dat nog staat. Ligt het op
      // afstand (r, r + waarschuwing], dan barst het (stap 1 → 2 → 3 naarmate de rand nadert); ligt het al binnen de
      // straal maar is het nog niet weg (het weghalen loopt achter), dan stap 3.
      const b0 = w.blocks, n = s.kolH.length, W = Z.waarschuwing, plaat = sx * sz;
      while (s.nKol < n && s.kolH[s.nKol] <= s.r + W) s.nKol++;
      if (s.r >= s.max && !s.wacht.size) s.rustig = true;
      let nKr = 0;
      for (let k = 0; k < s.nKol; k++) {
        const x = s.kolX[k], z = s.kolZ[k];
        let y = s.kolTop[k];
        while (y >= 0 && b0[y * plaat + z * sx + x] === 0) y--;
        s.kolTop[k] = y;
        let fase = 0;
        if (y >= 0 && !s.rustig && s.kan[b0[y * plaat + z * sx + x]]) {
          const dx = x + 0.5 - s.c.x, dy = y + 0.5 - s.c.y, dz = z + 0.5 - s.c.z, e = Math.hypot(dx, dy, dz) - s.r;
          fase = e < W / 3 ? 3 : e < 2 * W / 3 ? 2 : e < W ? 1 : 0;
        }
        if (fase >= 2 && nKr < s.kruim.length) s.kruim[nKr++] = k;
        if (fase === s.kolFase[k] && (fase === 0 || y === s.kolY[k])) continue;
        if (s.kolFase[k] && s.kolY[k] !== y) w.markeerBlok(x, s.kolY[k], z, -1, MARK.barst);
        s.kolFase[k] = fase;
        s.kolY[k] = fase ? y : -1;
        if (fase) w.markeerBlok(x, y, z, fase - 1, MARK.barst);
      }
      // Kruimels: elke tick een paar bij blokken die bijna wegzakken.
      for (let j = 0; j < Math.min(nKr, Z.kruimels); j++) {
        const k = s.kruim[Math.floor(Math.random() * nKr)];
        ctx.effecten?.kruimels(s.kolX[k], s.kolY[k], s.kolZ[k], 3);
      }

      // Weghalen: de nieuwe schil (alle emmers tot de straal) wordt in cellen van cel³ blokken verdeeld; per cel één
      // ctx.change (een schil is wijd, één change om de hele schil zou het licht in de hele bol herberekenen).
      // Zoveel cellen als in het budget passen (minstens één); de rest wacht tot de volgende tick.
      const lim = s.emmerStart[Math.min(s.emmerStart.length - 1, Math.floor(s.r / Z.emmer) + 1)], b = w.blocks;
      const sy = w.size[1], C = Z.cel, nx = Math.ceil(sx / C), nz = Math.ceil(sz / C);
      for (let k = s.pos; k < lim; k++) {
        const i = s.orde[k], x = i % sx, z = Math.floor(i / sx) % sz, y = Math.floor(i / (sx * sz));
        const key = (Math.floor(y / C) * nz + Math.floor(z / C)) * nx + Math.floor(x / C);
        let l = s.wacht.get(key);
        if (!l) s.wacht.set(key, l = []);
        l.push([x, y, z, 0]);
        // Een plant of iets anders zonder vorm erbovenop gaat mee (anders zweeft hij).
        const boven = y + 1 < sy ? b[i + sx * sz] : 0;
        if (boven && !w.info[boven].boxes.length && s.kan[boven]) l.push([x, y + 1, z, 0]);
      }
      s.pos = lim;
      const t0 = performance.now();
      let eerste = true;
      for (const [key, lijst] of s.wacht) {
        if (!eerste && performance.now() - t0 + s.gem > Z.budget) break;
        eerste = false;
        const t1 = performance.now();
        s.wacht.delete(key);
        if (s.t % Z.vallenElke === 0) ctx.effecten?.vallen?.(lijst, 0, 3);
        ctx.change(lijst, { settle: Z.bezinken });
        s.gem += (performance.now() - t1 - s.gem) * 0.3;
      }
      w.blokMarkering.bijwerken();
    },

    // Doodsbericht: een val of de leegte binnen (of net naast of onder) het gat. pos = plek van de speler.
    oorzaak(ctx, s, cause, pos) {
      if (cause !== 'val' && cause !== 'void') return null;
      if (!s?.c || !pos) return null;
      return s.t - s.laatstIn <= 3 * ctx.tps ? 'zinkgat' : null;   // de laatste 3 s in de bol geweest
    },

    // De barsten gaan weg; wat al weg is, blijft weg.
    stop(ctx, s) {
      const w = ctx.world;
      for (let k = 0; k < s.nKol; k++) if (s.kolFase[k]) w.markeerBlok(s.kolX[k], s.kolY[k], s.kolZ[k], -1, MARK.barst);
      w.blokMarkering.bijwerken();
      w.blokMarkering.uit();
    },
  };
}
