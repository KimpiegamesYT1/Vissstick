// Aardbeving (Earthquake), server-deel (plan-rampen-server.md). Zonder Three.js: draait op de server en in de
// oefenmodus in de browser. Uitleg van de ramp zelf: ../earthquake.js.
// Hier: kiest het epicentrum en de zigzaggende breuklijn, plant de barsten en het breken van de blokken (alleen via
// ctx.change), de naschokken en het stoppen. Alles wat ertoe doet gebruikt ctx.random; de browser tekent alleen.
//
// Tijdlijn (ticks van 20/s):
//   0 .. waarschuwing            korte lichte trilling, stof rond het epicentrum (de browser tekent dat)
//   mainStart (= waarschuwing)   de hoofdschok: de breuklijn loopt vanaf het epicentrum twee kanten op. Per kolom
//                                barsten de bovenste blokken 1 -> 2 -> 3 en breken dan; dieper in de kolom gaat het
//                                daarna verder naar beneden. De kolommen lopen met vaste snelheid (`stapTijd`) weg.
//   daarna 3 naschokken          korte vertakkingen van de breuk (paar blokken diep), elk voorafgegaan door de
//                                aankondiging van de naschok (de browser schudt en meldt het).
//   staart                       de ramp stopt vanzelf ('klaar').
//
// Berichten server -> browser (sctx.zend, naar ontvang van ../earthquake.js):
//   { start: 1, x, y, z, w, duur }       start: epicentrum (midden van de bovenste kolom), w = ticks tot de hoofdschok,
//                                         duur = ticks tot de ramp vanzelf stopt
//   { f: 1, d }                          de hoofdschok begint; d = ticks tot hij over is
//   { f: 2, q, x, y, z, d }              naschok q begint op (x, y, z); d = ticks tot hij over is
//   { f: 3 }                             de beving is over (rust tot het einde)
//   { m: [kode, …] }                     alleen als er iets veranderde: kode = blokindex × 8 + 0 weg | 1..3 barst
//                                        1..3 | 4 breekt nu (kruimels in de browser, dan de blokwijziging). Zelfde
//                                        formaat als Brekende grond (voeten.js), altijd vóór ctx.change.
// toestand(): { start, x, y, z, w, duur, nu, f, d, bx, by, bz, m } voor wie later binnenkomt of herlaadt
//             (nu = huidige tick, f = fase, d = ticks tot de fase over is, bx/by/bz = midden van de huidige beving,
//             m = de barsten die nu staan).
//
// Zuinig: de planning (welke kolom, welke blokken, wanneer) wordt één keer bij de start gemaakt; per tick lopen alleen
// de taken die bezig zijn (hooguit een stuk of 10) en de nieuwe taken die aan de beurt zijn. Geen O(map) per tick, geen
// allocaties in een stille tick (de m- en change-lijsten worden hergebruikt). Vallende brokstukken (een klein deel
// van de gebroken blokken) gaan via de gedeelde valblokken.js (eigen berichten via sctx.zendAls('valblokken', …)).

import { veranderbaar, vormen, maakKode } from '../voeten.js';
import { valLos } from '../../valblokken.js';

export const id = 'earthquake';

export const EARTHQUAKE = {
  waarschuwing: 45,         // ticks (2,25 s): korte lichte trilling vóór de hoofdschok
  padLengte: 20,            // stappen vanaf het epicentrum naar elke kant (zigzag, één cel per stap; 16 dec 2026: 18 → 20)
  stapTijd: 5,              // ticks tussen twee kolommen langs de breuklijn (de scheur loopt ±4 blok/s)
  barstTijd: 5,             // ticks per barststap (1 → 2 → 3; 0,75 s waarschuwing vóór het breken)
  kloofTijd: 2,             // ticks tussen twee blokken diep in dezelfde kolom
  diepte: [3, 2, 1],        // blokken diep in een kolom: dicht bij het epicentrum 3, daarna 2, verderop 1
  diepteDrempel: [1, 8],    // tot en met deze stap uit het centrum geldt diepte[0] / diepte[1] (16 dec 2026: 1,7 → 1,8)
  breedteKans: 0.4,         // kans op een extra kolom naast de breuk dicht bij het epicentrum (scheur 2-3 breed)
  breedteTot: 5,            // tot en met deze stap naast de breuk (16 dec 2026: 4 → 5)
  extraPlekken: 8,          // losse gebarsten plekken rond het epicentrum (bijv. op daken; 16 dec 2026: 6 → 8)
  extraStraal: 12,          // blokken rond het epicentrum waarbinnen die plekken gekozen worden
  naschokken: 3,            // aantal naschokken
  nasLengte: [8, 12],       // stappen van een naschok-vertakking (16 dec 2026: 6–10 → 8–12)
  nasStapTijd: 4,           // ticks tussen twee kolommen van een naschok
  nasDiepte: 3,             // blokken diep in de eerste kolommen van een naschok (16 dec 2026: 2 → 3)
  nasDiepteTot: 2,          // eerste zoveel stappen van een naschok krijgen nasDiepte
  nasGap: [[100, 140], [110, 150], [110, 150]],   // ticks tussen einde vorige beving en de volgende naschok
  staart: 40,               // ticks (2 s) na de laatste naschok waarna de ramp stopt
  maxBlokken: 220,          // harde bovengrens: meer blokken plant de ramp nooit in (16 dec 2026: 200 → 220)
  bezinken: 60,             // ms voor de chunks (settle)
  valKans: 0.1, maxVal: 10, // een klein deel van de gebroken blokken valt als echt blok (valblokken.js)
  valUit: [0.1, 0.26], valOp: [0.15, 0.32],   // snelheid (blokken per tick) waarmee dat blok wegvliegt
  // Beeld (browser-deel):
  schudBereik: 180,         // blokken: binnen deze afstand schudt de camera (overal op de map, zachter verder weg)
  schudWaarschuwing: 0.17,  // sterkte van de korte waarschuwingstrilling
  schudHoofd: 0.62,         // sterkte van de hoofdschok
  schudNaschok: 0.42,       // sterkte van een naschok
  tint: 0x8b7b66, tintMate: 0.35,   // stoffige lucht tijdens de beving
  kruimels: 6,              // kruimelstukjes per gebroken blok
  doodVenster: 4,           // s: een val/leegte binnen deze tijd na een breuk dichtbij telt als Aardbeving
};

// Einde van een kolomtaak: laatste blok breekt op t0 + n·3P + (n−1)·G.
const taakEind = (t0, n, E = EARTHQUAKE) => t0 + n * 3 * E.barstTijd + (n - 1) * E.kloofTijd;

export function maakServer() {
  return {
    start(ctx, s) {
      const w = ctx.world, [MX, MY, MZ] = w.size, rnd = ctx.random, E = EARTHQUAKE;
      s.t = 0;
      s.kan = veranderbaar(w);
      s.vorm = vormen(w);

      // Het deel van de map waar blokken staan (net als Zinkgat).
      let x0 = MX, z0 = MZ, x1 = -1, z1 = -1;
      for (let z = 0; z < MZ; z++) for (let x = 0; x < MX; x++)
        if (w.roof[z * MX + x]) { if (x < x0) x0 = x; if (x >= x1) x1 = x + 1; if (z < z0) z0 = z; if (z >= z1) z1 = z + 1; }
      if (x1 <= x0 || z1 <= z0) { x0 = 0; z0 = 0; x1 = MX; z1 = MZ; }
      const marge = Math.max(4, Math.min(16, Math.floor(Math.min(x1 - x0, z1 - z0) * 0.16)));
      const ex0 = Math.min(x1 - 1, x0 + marge), ex1 = Math.max(ex0 + 1, x1 - marge);
      const ez0 = Math.min(z1 - 1, z0 + marge), ez1 = Math.max(ez0 + 1, z1 - marge);

      // Epicentrum: willekeurige kolom binnen het bebouwde deel (ruim van de rand), liefst met een breekbaar blok
      // bovenaan. Zo valt er vrijwel altijd iets te zien in het midden.
      let cx = (x0 + x1) >> 1, cz = (z0 + z1) >> 1, gekozen = false;
      for (let k = 0; k < 200; k++) {
        const tx = ex0 + Math.floor(rnd() * Math.max(1, ex1 - ex0));
        const tz = ez0 + Math.floor(rnd() * Math.max(1, ez1 - ez0));
        const top = w.roof[tz * MX + tx] - 1;
        if (top < 1 || top >= MY) continue;
        const blok = w.blocks[(top * MZ + tz) * MX + tx];
        if (!s.kan[blok]) continue;
        cx = tx; cz = tz; gekozen = true; break;
      }
      if (!gekozen) for (let k = 0; k < 200; k++) {
        const tx = ex0 + Math.floor(rnd() * Math.max(1, ex1 - ex0));
        const tz = ez0 + Math.floor(rnd() * Math.max(1, ez1 - ez0));
        if (w.roof[tz * MX + tx] > 1) { cx = tx; cz = tz; break; }
      }
      const topEpi = Math.max(0, Math.min(MY - 1, (w.roof[cz * MX + cx] || 1) - 1));
      s.epi = { x: cx + 0.5, y: topEpi + 1, z: cz + 0.5 };

      s.taken = [];
      s.gebruikt = new Set();
      s.aantal = 0;

      // Eén kolom in de planning: de bovenste `maxDiepte` aaneengesloten breekbare blokken (niet door lucht, water,
      // lava of onbreekbaar heen). Geeft de taak terug, of null als deze kolom niet meedoet.
      const voegKolom = (x, z, t0, maxDiepte) => {
        if (x < 0 || z < 0 || x >= MX || z >= MZ) return null;
        const key = z * MX + x;
        if (s.gebruikt.has(key)) return null;
        const top = w.roof[key] - 1;
        if (top < 0 || top >= MY) return null;
        const blok0 = w.blocks[(top * MZ + z) * MX + x];
        if (!blok0 || !s.kan[blok0]) return null;
        const ys = [], ids = [];
        for (let y = top; y >= 0 && ys.length < maxDiepte; y--) {
          const id = w.blocks[(y * MZ + z) * MX + x];
          if (!s.kan[id]) break;
          ys.push(y); ids.push(id);
        }
        if (!ys.length || s.aantal + ys.length > E.maxBlokken) return null;
        s.aantal += ys.length;
        s.gebruikt.add(key);
        const taak = { x, z, ys, ids, n: ys.length, k: 0, stap: 0, volgende: t0, t0, actief: false };
        s.taken.push(taak);
        return taak;
      };

      // De hoofdscheur: twee zigzaggende armen vanaf het epicentrum, met vaste snelheid naar buiten. De richting
      // wordt één keer gekozen; elke stap wijkt hooguit ±0,7 rad af, zodat het een kartelige breuklijn wordt.
      const mainStart = E.waarschuwing;
      let mainEind = mainStart;
      const hoek = rnd() * Math.PI * 2;
      const pad = [];   // [x, z, stap] voor de naschokken
      for (const kant of [1, -1]) {
        const basis = hoek + (kant < 0 ? Math.PI : 0);
        let x = cx, z = cz, dxs = Math.round(Math.cos(basis)), dzs = Math.round(Math.sin(basis));
        if (!dxs && !dzs) dxs = 1;
        for (let k = 0; k <= E.padLengte; k++) {
          if (k > 0) {
            const a = basis + (rnd() * 2 - 1) * 0.7;
            dxs = Math.round(Math.cos(a)); dzs = Math.round(Math.sin(a));
            if (!dxs && !dzs) { if (Math.abs(Math.cos(a)) >= Math.abs(Math.sin(a))) dxs = Math.sign(Math.cos(a)) || 1; else dzs = Math.sign(Math.sin(a)) || 1; }
            x += dxs; z += dzs;
          }
          if (x < 0 || z < 0 || x >= MX || z >= MZ) break;
          if (!w.roof[z * MX + x]) break;
          const diepte = k <= E.diepteDrempel[0] ? E.diepte[0] : k <= E.diepteDrempel[1] ? E.diepte[1] : E.diepte[2];
          const t0 = mainStart + k * E.stapTijd + (kant < 0 ? Math.floor(E.stapTijd / 2) : 0);
          const taak = voegKolom(x, z, t0, diepte);
          if (taak) {
            mainEind = Math.max(mainEind, taakEind(t0, taak.n));
            if (k > 0 || kant > 0) pad.push([x, z, k]);
            // Vlak bij het epicentrum hier en daar een extra kolom naast de breuk (bredere kloof).
            if (k <= E.breedteTot && rnd() < E.breedteKans) {
              const kantOp = rnd() < 0.5 ? 1 : -1;
              const bx = x - dzs * kantOp, bz = z + dxs * kantOp;
              const extra = voegKolom(bx, bz, t0 + 1, 1);
              if (extra) mainEind = Math.max(mainEind, taakEind(t0 + 1, extra.n));
            }
          }
        }
      }

      // Een paar losse gebarsten plekken rond het epicentrum (dakranden, vloeren), zodat het niet alleen één lijn is.
      const venster = Math.max(10, mainEind - mainStart - 12);
      for (let i = 0; i < E.extraPlekken; i++) {
        for (let poging = 0; poging < 12; poging++) {
          const a = rnd() * Math.PI * 2, r = 3 + rnd() * E.extraStraal;
          const tx = Math.round(cx + Math.cos(a) * r), tz = Math.round(cz + Math.sin(a) * r);
          const t0 = mainStart + 6 + Math.floor(rnd() * venster);
          const taak = voegKolom(tx, tz, t0, 1);
          if (taak) { mainEind = Math.max(mainEind, taakEind(t0, taak.n)); break; }
        }
      }

      // Naschokken: korte zijtakken van de breuk, met een korte stilte ertussen. Ze zijn vooraf gepland (starttijd,
      // tak, kolommen); de browser krijgt alleen een klein bericht bij het begin van elke naschok.
      const ankervand = pad.filter(p => p[2] >= 3);
      s.schokken = [];
      let vorigeEind = mainEind;
      for (let q = 0; q < E.naschokken; q++) {
        const gap = E.nasGap[Math.min(q, E.nasGap.length - 1)];
        const start = vorigeEind + Math.floor(gap[0] + rnd() * (gap[1] - gap[0]));
        const anker = ankervand.length ? ankervand[Math.floor(rnd() * ankervand.length)] : pad.length ? pad[Math.floor(rnd() * pad.length)] : [cx, cz, 0];
        const basis = hoek + (rnd() < 0.5 ? 1 : -1) * Math.PI / 2 + (rnd() * 2 - 1) * 0.5;
        const lengte = E.nasLengte[0] + Math.floor(rnd() * (E.nasLengte[1] - E.nasLengte[0] + 1));
        let bx = anker[0], bz = anker[1], gemaakt = 0, eind = start + 3 * E.barstTijd;
        for (let k = 0; k < lengte; k++) {
          if (k > 0) {
            const a = basis + (rnd() * 2 - 1) * 0.8;
            let dx = Math.round(Math.cos(a)), dz = Math.round(Math.sin(a));
            if (!dx && !dz) dx = 1;
            bx += dx; bz += dz;
          }
          if (bx < 0 || bz < 0 || bx >= MX || bz >= MZ) break;
          if (!w.roof[bz * MX + bx]) break;
          const diepte = k < E.nasDiepteTot ? E.nasDiepte : 1;
          const t0 = start + k * E.nasStapTijd;
          const taak = voegKolom(bx, bz, t0, diepte);
          if (taak) { gemaakt++; eind = Math.max(eind, taakEind(t0, taak.n)); }
        }
        if (!gemaakt) continue;
        const topA = Math.max(0, Math.min(MY - 1, (w.roof[anker[1] * MX + anker[0]] || 1) - 1));
        s.schokken.push({ t: start, tot: eind, nr: q + 1, x: anker[0] + 0.5, y: topA + 1, z: anker[1] + 0.5 });
        vorigeEind = eind;
      }
      s.eind = vorigeEind + E.staart;
      s.mainStart = mainStart;
      s.mainEind = mainEind;
      s.taken.sort((a, b) => a.t0 - b.t0);
      s.pos = 0;
      s.nasIdx = 0;
      s.lopend = [];
      s.m = [];
      s.change = [];
      s.fase = 0;
      s.faseTot = mainStart;
      s.schokC = s.epi;
      s.valGedaan = 0;
      s.gebruikt = null;

      ctx.zend({ start: 1, x: s.epi.x, y: s.epi.y, z: s.epi.z, w: mainStart, duur: s.eind });
    },

    tick(ctx, s) {
      const w = ctx.world, [MX, MY, MZ] = w.size, rnd = ctx.random, E = EARTHQUAKE;
      s.t++;

      // Faseovergangen en de aankondigingen daarvan (de browser schudt en toont de balk).
      if (s.t >= s.mainStart && s.fase === 0) {
        s.fase = 1; s.faseTot = s.mainEind; s.schokC = s.epi;
        ctx.zend({ f: 1, d: Math.max(1, s.mainEind - s.t) });
      }
      while (s.nasIdx < s.schokken.length && s.t >= s.schokken[s.nasIdx].t) {
        const q = s.schokken[s.nasIdx++];
        s.fase = 2; s.faseTot = q.tot; s.schokC = q;
        ctx.zend({ f: 2, q: q.nr, x: q.x, y: q.y, z: q.z, d: Math.max(1, q.tot - s.t) });
      }
      if (s.fase !== 0 && s.fase !== 3 && s.t >= s.faseTot) {
        s.fase = 3; s.faseTot = s.eind;
        ctx.zend({ f: 3 });
      }

      const m = s.m; m.length = 0;
      const wijzig = s.change; wijzig.length = 0;

      // Nieuwe kolommen die aan de beurt zijn gaan de actieve lijst in.
      while (s.pos < s.taken.length && s.taken[s.pos].t0 <= s.t) {
        const k = s.taken[s.pos++];
        k.actief = true;
        s.lopend.push(k);
      }

      // Actieve kolommen: barst 1 → 2 → 3 → breken, daarna het volgende blok in dezelfde kolom.
      const P = E.barstTijd, G = E.kloofTijd, lopend = s.lopend;
      for (let idx = 0; idx < lopend.length; idx++) {
        const k = lopend[idx];
        if (s.t < k.volgende) continue;
        const y = k.ys[k.k], x = k.x, z = k.z;
        const i = (y * MZ + z) * MX + x;
        if (w.blocks[i] !== k.ids[k.k]) {
          // Een andere ramp was ons voor: oude barst weg (als die er stond) en deze kolom stopt.
          if (k.stap > 0 && k.stap <= 3) m.push(maakKode(i, 0));
          lopend[idx] = lopend[lopend.length - 1]; lopend.pop(); idx--;
          continue;
        }
        if (k.stap === 0) {
          m.push(maakKode(i, 1));
          k.stap = 1;
          k.volgende = s.t + P;
        } else if (k.stap < 3) {
          k.stap++;
          m.push(maakKode(i, k.stap));
          k.volgende = s.t + P;
        } else {
          // Breken: eerst de aankondiging (met code 4), dan de blokwijziging.
          m.push(maakKode(i, 4));
          wijzig.push([x, y, z, 0]);
          // Planten of ander spul zonder vorm erbovenop gaan mee (anders zweven ze).
          for (let yy = y + 1, n = 0; yy < MY && n < 2; yy++, n++) {
            const j = (yy * MZ + z) * MX + x, b = w.blocks[j];
            if (!b) break;
            if (s.vorm[b].length || w.info[b].water || w.info[b].lava) break;
            wijzig.push([x, yy, z, 0]);
          }
          // Een klein deel van de blokken valt als echt vallend blok weg (gedeelde valblokken.js).
          if (s.valGedaan < E.maxVal && rnd() < E.valKans) {
            let vx = x + 0.5 - s.epi.x, vz = z + 0.5 - s.epi.z;
            const l = Math.hypot(vx, vz);
            if (l < 0.3) { const a = rnd() * Math.PI * 2; vx = Math.cos(a); vz = Math.sin(a); } else { vx /= l; vz /= l; }
            const sp = E.valUit[0] + rnd() * (E.valUit[1] - E.valUit[0]);
            const op = E.valOp[0] + rnd() * (E.valOp[1] - E.valOp[0]);
            if (valLos(ctx, x, y, z, vx * sp, op, vz * sp)) s.valGedaan++;
          }
          k.k++;
          k.stap = 0;
          if (k.k >= k.n) {
            lopend[idx] = lopend[lopend.length - 1]; lopend.pop(); idx--;
          } else {
            k.volgende = s.t + G;
          }
        }
      }

      if (m.length) ctx.zend({ m: m.slice() });                         // barsten/breek-events eerst ...
      if (wijzig.length) ctx.change(wijzig, { settle: E.bezinken });    // ... dan de blokken
      if (s.t >= s.eind) return 'klaar';
    },

    toestand(ctx, s) {
      const [MX, , MZ] = ctx.world.size, m = [];
      for (const k of s.lopend) {
        if (k.stap >= 1 && k.stap <= 3) {
          const i = (k.ys[k.k] * MZ + k.z) * MX + k.x;
          m.push(maakKode(i, k.stap));
        }
      }
      const d = s.fase === 3 ? 0 : Math.max(0, s.faseTot - s.t);
      const c = s.schokC || s.epi;
      return {
        start: 1, x: s.epi.x, y: s.epi.y, z: s.epi.z, w: s.mainStart, duur: s.eind,
        nu: s.t, f: s.fase, d, bx: c.x, by: c.y, bz: c.z, m,
      };
    },

    stop(ctx, s) {
      // De blokken blijven zoals ze zijn; de browser ruimt zijn markeringen zelf op.
      if (!s.taken) return;
      s.taken.length = 0; s.lopend.length = 0; s.m.length = 0; s.change.length = 0;
    },
  };
}
