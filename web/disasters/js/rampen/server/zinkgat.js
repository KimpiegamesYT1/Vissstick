// Zinkgat, server-deel (plan-multiplayer.md stap 6). Zonder Three.js: draait op de server en in de oefenmodus in de
// browser. Uitleg van de ramp zelf: ../zinkgat.js.
// Hier: de plek (toeval via ctx.random), het groeien van de bol, de sortering van alle blokken op het moment dat ze
// aan de beurt zijn, de barsten per kolom en het weghalen per cel (ctx.change). Naar de browser (beeld, vóór de
// blokwijziging, zodat de kleuren van de blokken nog kloppen):
//   { start: 1, x, z, y0, k, max, a, m, nieuw: 1 }  de plek en de stand (de browser rekent de groei zelf mee, voor het
//                                                   doodsbericht en de kruimels); nieuw alleen bij de start
//   { groei: 2 }           eindfase: het gat groeit vanaf nu zoveel keer zo snel (ook in de toestand)
//   { m: [kode, …] }       barsten die veranderden: kode = blokindex × 8 + 0 weg | 1..3 barst 1..3 (zoals in voeten.js)
//   { v: [x, y, z, …] }    een paar weggezakte blokken om stukjes bij te laten vallen (≤ 3 per cel, om de vallenElke ticks)
// toestand(): de plek, de groei en alle barsten die nu staan (laatkomer, herladen).
//
// De bol zakt mee: het middelpunt ligt op k · a onder het oppervlak (a = straal van het gat aan het oppervlak). Met een
// vast, diep middelpunt raakt de bol het oppervlak bijna plat aan: het gat slaat dan in één keer een veel te grote
// schijf weg (op een kaart met hoogteverschillen zelfs 20+ blokken ver) en de barsten hebben geen tijd meer. Nu groeit
// de rand boven met precies ZINKGAT.snelheid en lopen de barsten (de waarschuwing) altijd voor op het weghalen. Aan het
// eind haalt de bol de bodem van de map (een gat naar de leegte) en is hij op zijn breedst in het midden.

import { vormen } from '../voeten.js';

export const id = 'zinkgat';

export const ZINKGAT = {
  snelheid: 0.45,       // blok/s dat de straal van het gat aan het oppervlak groeit (34 na ±75 s; 22 dec 2026, was 0,32)
  start: 0.6,           // beginstraal van het gat aan het oppervlak
  gatBoven: 34,         // grootste straal van het gat aan het oppervlak als de bol zijn grootste straal heeft (was 24)
  diepte: 0.5,          // op het eind ligt het middelpunt op deze fractie van de hoogte onder het oppervlak
  bolMax: 52,           // grootste straal van de bol (behalve als de bol anders de bodem niet haalt)
  rand: 32,             // minstens zoveel kolommen van de rand van het bebouwde deel (het gat mag over de rand heen)
  emmer: 0.25,          // blok: breedte van een afstandsemmer
  waarschuwing: 2,      // blok buiten de straal waar de barsten beginnen
  cel: 12,              // blokken: zijde van de cel (kubus) waarin een ctx.change wordt gedaan
  budget: 5,            // ms per tick voor het weghalen (minstens één cel per tick)
  bezinken: 60,         // ms voor de chunks herbouwd worden
  marge: 2.5,           // blok: zo ver buiten de straal telt een val nog als in het gat gevallen
  kruimels: 2,          // kruimelwolkjes per tick bij blokken die bijna wegzakken
  vallenElke: 2,        // ticks tussen twee keer stukjes die vallen
};

export function maakServer() {
  return {
    start(ctx, s) {
      const w = ctx.world, [sx, sy, sz] = w.size, Z = ZINKGAT, rnd = ctx.random;
      // Het deel van de map waar iets staat; het middelpunt komt ruim binnen die rand.
      let x0 = sx, z0 = sz, x1 = 0, z1 = 0;
      for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++)
        if (w.roof[z * sx + x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); z0 = Math.min(z0, z); z1 = Math.max(z1, z + 1); }
      const m = Math.min(Z.rand, (x1 - x0 - 2) >> 1, (z1 - z0 - 2) >> 1);
      let cx = (x0 + x1) >> 1, cz = (z0 + z1) >> 1;
      for (let k = 0; k < 200; k++) {
        const x = x0 + m + Math.floor(rnd() * Math.max(1, x1 - x0 - 2 * m)), z = z0 + m + Math.floor(rnd() * Math.max(1, z1 - z0 - 2 * m));
        if (w.roof[z * sx + x]) { cx = x; cz = z; break; }
      }
      // Het oppervlak (de bovenkant van het hoogste blok) en hoe diep het middelpunt aan het eind ligt: halverwege het
      // oppervlak en de bodem. De bol moet dan door de bodem van de map gaan (een gat naar de leegte).
      const top = Math.max(0, w.roof[cz * sx + cx] - 1), y0 = top + 1;
      const diep = Math.max(2, Math.floor(y0 * Z.diepte));
      const rEind = Math.max(diep + 2, Math.min(Z.bolMax, Math.hypot(diep, Z.gatBoven)));
      s.c = { x: cx + 0.5, z: cz + 0.5 };
      s.y0 = y0;                                                              // het oppervlak
      s.max = Math.max(Z.start, Math.sqrt(Math.max(0, rEind * rEind - diep * diep)));   // grootste straal van het gat boven
      s.k = diep / s.max;                                                     // diepte van het middelpunt per blok straal
      s.a = Z.start;                                                          // straal van het gat aan het oppervlak
      s.r = s.a * Math.hypot(1, s.k);                                         // straal van de bol
      s.cy = s.y0 - s.k * s.a;                                                // hoogte van het middelpunt
      s.t = 0;
      s.gem = 2;
      s.vorm = vormen(w);
      s.kan = Uint8Array.from(w.info, b => b.material?.sterkte === Infinity ? 0 : 1);   // alleen onbreekbaar blijft staan

      // Alle blokken die ooit wegzakken (in de bol als hij op zijn grootst is), gesorteerd op het moment dat ze aan de
      // beurt zijn: aMin = de straal van het gat boven waarbij het blok in de bol komt. Omdat het middelpunt meezakt is
      // dat één vaste waarde per blok, dus de volgorde hoeft maar één keer berekend te worden (telsortering, emmers
      // van `emmer`): aMin = √(v²(1+k²) + h²) − v·k, met v = diepte onder het oppervlak en h = horizontale afstand.
      const K = s.k, opp = y0, E = Z.emmer, nE = Math.ceil(s.max / E) + 1, b = w.blocks;
      const xa = Math.max(0, Math.floor(s.c.x - rEind)), xb = Math.min(sx - 1, Math.ceil(s.c.x + rEind));
      const ya = Math.max(0, Math.floor(y0 - diep - rEind)), yb = Math.min(sy - 1, Math.ceil(y0 - diep + rEind));
      const za = Math.max(0, Math.floor(s.c.z - rEind)), zb = Math.min(sz - 1, Math.ceil(s.c.z + rEind));
      const emmerVan = (x, y, z) => {
        const v = opp - (y + 0.5), h = Math.hypot(x + 0.5 - s.c.x, z + 0.5 - s.c.z);
        const aMin = Math.sqrt(v * v * (1 + K * K) + h * h) - v * K;
        return aMin > s.max ? -1 : Math.floor(aMin / E);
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
      s.orde = new Uint32Array(tel[nE]);     // blokindexen, op het moment dat ze wegzakken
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
      const RW = rEind + Z.waarschuwing, kol = [];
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
      s.nKol = 0;                                      // zoveel kolommen liggen binnen r + waarschuwing
      s.rustig = false;                                // grootste straal bereikt en alles weg: geen barsten meer
      s.m = [];                                        // barsten die deze tick veranderden (kodes)
      ctx.zend({ ...this.toestand(ctx, s), nieuw: 1 });
    },

    // Laatste 20 s van het spel (golven.js, eindfase): heftiger. 15 dec 2026.
    eindfase(ctx, s) { s.eind = true; ctx.zend({ groei: 2 }); },   // groeit 2× zo snel door

    tick(ctx, s) {
      const w = ctx.world, Z = ZINKGAT, [sx, , sz] = w.size, rnd = ctx.random;
      s.t++;
      s.a = Math.min(s.max, s.a + Z.snelheid * (s.eind ? 2 : 1) / ctx.tps);
      s.r = s.a * Math.hypot(1, s.k);
      s.cy = s.y0 - s.k * s.a;

      // Barsten (de waarschuwing): per kolom binnen r + waarschuwing het hoogste blok dat nog staat. Het barst als het
      // horizontaal binnen `waarschuwing` van de rand van het gat op zijn hoogte ligt (de bol snijdt dat vlak in een
      // cirkel; zo is de rand bij een diep middelpunt niet een veel te brede schijf: vlak bij het middelpunt raakt de
      // bol het oppervlak eerst bijna plat aan). Stap 1 → 2 → 3 naarmate de rand nadert; ligt het al binnen de straal
      // maar is het nog niet weg (het weghalen loopt achter), dan stap 3.
      const b0 = w.blocks, n = s.kolH.length, W = Z.waarschuwing, plaat = sx * sz;
      while (s.nKol < n && s.kolH[s.nKol] <= s.r + W) s.nKol++;
      if (s.a >= s.max && !s.wacht.size) s.rustig = true;
      const m = s.m;
      m.length = 0;
      for (let k = 0; k < s.nKol; k++) {
        const x = s.kolX[k], z = s.kolZ[k];
        let y = s.kolTop[k];
        while (y >= 0 && b0[y * plaat + z * sx + x] === 0) y--;
        s.kolTop[k] = y;
        let fase = 0;
        if (y >= 0 && !s.rustig && s.kan[b0[y * plaat + z * sx + x]]) {
          // Horizontale afstand tot de rand van het gat op de hoogte van dit blok: de bol snijdt het vlak van het
          // blok in een cirkel met straal √(r² − dy²). Ligt de bol nog onder dit blok (r ≤ dy) of er helemaal boven
          // (dy ≤ −r), dan is er op deze hoogte nog geen rand.
          const dy = y + 0.5 - s.cy;
          if (dy < s.r && dy > -s.r) {
            const e = s.kolH[k] - Math.sqrt(s.r * s.r - dy * dy);
            fase = e < W / 3 ? 3 : e < 2 * W / 3 ? 2 : e < W ? 1 : 0;
          }
        }
        if (fase === s.kolFase[k] && (fase === 0 || y === s.kolY[k])) continue;
        if (s.kolFase[k] && (s.kolY[k] !== y || !fase)) m.push((s.kolY[k] * plaat + z * sx + x) * 8);   // oude barst weg
        s.kolFase[k] = fase;
        s.kolY[k] = fase ? y : -1;
        if (fase) m.push((y * plaat + z * sx + x) * 8 + fase);
      }
      if (m.length) ctx.zend({ m: m.slice() });   // (de kruimels doet de browser zelf bij de barsten van fase 2 en 3)

      // Weghalen: de nieuwe schil (alle emmers tot de straal) wordt in cellen van cel³ blokken verdeeld; per cel één
      // ctx.change (een schil is wijd, één change om de hele schil zou het licht in de hele bol herberekenen).
      // Zoveel cellen als in het budget passen (minstens één); de rest wacht tot de volgende tick. Nooit een emmer
      // vooruit: anders verdwijnt een blok soms vóór zijn derde barst in beeld is geweest.
      const nE = s.emmerStart.length - 1;
      const lim = s.emmerStart[s.a >= s.max ? nE : Math.min(nE, Math.floor(s.a / Z.emmer))], b = w.blocks;
      const sy = w.size[1], C = Z.cel, nx = Math.ceil(sx / C), nz = Math.ceil(sz / C);
      for (let k = s.pos; k < lim; k++) {
        const i = s.orde[k], x = i % sx, z = Math.floor(i / sx) % sz, y = Math.floor(i / (sx * sz));
        const key = (Math.floor(y / C) * nz + Math.floor(z / C)) * nx + Math.floor(x / C);
        let l = s.wacht.get(key);
        if (!l) s.wacht.set(key, l = []);
        l.push([x, y, z, 0]);
        // Een plant of iets anders zonder vorm erbovenop gaat mee (anders zweeft hij).
        const boven = y + 1 < sy ? b[i + sx * sz] : 0;
        if (boven && !s.vorm[boven].length && s.kan[boven]) l.push([x, y + 1, z, 0]);
      }
      s.pos = lim;
      const t0 = performance.now();
      let eerste = true;
      for (const [key, lijst] of s.wacht) {
        if (!eerste && performance.now() - t0 + s.gem > Z.budget) break;
        eerste = false;
        const t1 = performance.now();
        s.wacht.delete(key);
        if (s.t % Z.vallenElke === 0) {   // een paar stukjes die vallen (beeld): de browser doet dat vóór het weghalen
          const v = [];
          for (let j = 0; j < Math.min(3, lijst.length); j++) v.push(...lijst[Math.floor(rnd() * lijst.length)].slice(0, 3));
          ctx.zend({ v });
        }
        ctx.change(lijst, { settle: Z.bezinken });
        s.gem += (performance.now() - t1 - s.gem) * 0.3;
      }
    },

    toestand(ctx, s) {
      const [sx, , sz] = ctx.world.size, m = [];
      for (let k = 0; k < s.nKol; k++)
        if (s.kolFase[k]) m.push((s.kolY[k] * sx * sz + s.kolZ[k] * sx + s.kolX[k]) * 8 + s.kolFase[k]);
      return { start: 1, x: s.c.x, z: s.c.z, y0: s.y0, k: Math.round(s.k * 1000) / 1000, max: Math.round(s.max * 100) / 100, a: Math.round(s.a * 100) / 100, ...(s.eind ? { groei: 2 } : {}), m };
    },
  };
}
