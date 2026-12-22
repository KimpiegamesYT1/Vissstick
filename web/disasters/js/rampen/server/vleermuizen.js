// Vleermuizen (#16), server-deel (plan-rampen-server.md). Zonder Three.js: draait op de server en in de oefenmodus in de
// browser. Het gedrag is dat van het oude browser-bestand (zie ../vleermuizen.js voor de uitleg), maar nu voor alle spelers:
// elke vleermuis heeft een eigen speler (vleermuis i bij speler i mod aantal spelers), zodat de zwerm zich verdeelt in
// plaats van dat alle vleermuizen achter dezelfde persoon aan gaan; elke speler kan door één vleermuis tegelijk gedragen
// worden. De server rekent de vluchten, het grijpen, loslaten en de zwerm; de browser tekent, sleept de eigen speler mee
// en rekent de schade (spelerposities blijven van de browser).
//
// Berichten server -> browser (sctx.zend, naar ontvang van ../vleermuizen.js):
//   { p: [x, y, z, h, x, y, z, h, …] }  hooguit 10× per seconde: per vleermuis x, y, z in tienden van een blok (gehele
//                                        getallen) en de kijkrichting h in tienden van een radiaal (0..62)
//   { g: nr, wie: spelerId }             vleermuis nr pakt speler wie op
//   { l: nr }                            vleermuis nr laat los (geslagen, te lang, te ver, speler dood)
// Van browser naar server (ctx.naarServer('vleermuizen', …)):
//   { sla: nr }                          de speler sloeg vleermuis nr (de server controleert de afstand)
// toestand(): { p, d: [[nr, wie], …] } voor wie later binnenkomt.

import { intensiteit } from '../../intensiteit.js';
import { afstandLijn } from '../../items/gegevens.js';

export const id = 'vleermuizen';

export const VLEERMUIZEN = {
  aantal: 20,               // hooguit (de browser maakt er zoveel plekken voor)
  perSpeler: 4, minAantal: 6,   // zoveel per levende speler, minstens minAantal (15 dec 2026: was altijd 20; 1 speler 6, 2 → 8, 5+ → 20)
  duur: 60,                 // s, daarna vliegt de zwerm weg (ramp klaar)
  spawnAfstand: [12, 34],   // blokken van de speler bij de start
  schaal: 1.4, tempo: 30,   // beeld: groter dan het model (pixels) en vleugelslag (rad/s)
  zwerf: 0.17, jaag: 0.3, vlucht: 0.34, draag: 0.2,   // snelheid in blokken per tick
  draai: 0.22,              // max draaiing per tick (rad)
  jaagAfstand: 22, leiband: 40, grijp: 1.1,
  cirkel: 3.5,              // zo dicht bij de speler cirkelen de anderen als er al een drager is
  lift: 14, stijg: 0.14,    // blokken omhoog en snelheid omhoog bij het dragen
  maxDraag: 9, vlucht_s: 5, immuun: 2.5,
  schade: 1, schadeTijd: 1, // 1 schade = een half hart, elke seconde
  los: 4.5,                 // blokken: speler te ver van de drager (vast achter een muur) = los
  oorzaakTijd: 10,          // s na het loslaten dat een val of de leegte op de Vleermuizen komt
  melding: 4,
  raakStraal: 0.45, raakStraalDrager: 0.7,
  slaBereik: 5,             // server: een klap telt als de vleermuis zo dichtbij het oog is (3 + marge voor vertraging)
  zendElke: 2,              // ticks tussen twee positieberichten (10 per seconde)
};

const V = VLEERMUIZEN;
const ZWERF = 0, JAAG = 1, DRAAG = 2, VLUCHT = 3;
const TWEE_PI = Math.PI * 2;

function solid(w, x, y, z) {
  const [sx, sy, sz] = w.size;
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  if (ix < 0 || iy < 0 || iz < 0 || ix >= sx || iy >= sy || iz >= sz) return true;
  return !!w.isSolidFull[w.blocks[(iy * sz + iz) * sx + ix]];
}

// Positiebericht: gehele tienden, zodat het klein blijft in JSON.
function pak(s) {
  const a = new Array(s.n * 4);
  for (let i = 0, j = 0; i < s.n; i++) {
    a[j++] = Math.round(s.x[i] * 10); a[j++] = Math.round(s.y[i] * 10); a[j++] = Math.round(s.z[i] * 10);
    a[j++] = Math.round((((s.hdg[i] % TWEE_PI) + TWEE_PI) % TWEE_PI) * 10);
  }
  return a;
}

export function maakServer() {
  function heeftDrager(s, sid) {
    for (let j = 0; j < s.n; j++) if (s.wie[j] === sid) return true;
    return false;
  }

  function laatLos(sctx, s, i) {
    const sid = s.wie[i];
    if (sid === null) return;
    s.wie[i] = null;
    s.immuunTot.set(sid, s.tikken + V.immuun * sctx.tps);
    s.mode[i] = VLUCHT; s.koel[i] = s.tikken + V.vlucht_s * sctx.tps;
    sctx.zend({ l: i });
  }

  // Geslagen of geraakt: de drager laat los, een andere schrikt weg.
  function schrik(sctx, s, i) {
    if (s.wie[i] !== null) { laatLos(sctx, s, i); s.vy[i] = 0.1; }
    else { s.mode[i] = VLUCHT; s.koel[i] = s.tikken + V.vlucht_s * sctx.tps; }
    s.hdg[i] += Math.PI * 0.5;
  }

  return {
    start(sctx, s) {
      const w = sctx.world, [sx, sy, sz] = w.size, rnd = sctx.random;
      const sp = sctx.spelers();
      const N = Math.min(V.aantal, Math.round(Math.max(V.minAantal, V.perSpeler * sp.length) * intensiteit(sctx)));
      s.n = N;
      s.x = new Float32Array(N); s.y = new Float32Array(N); s.z = new Float32Array(N);
      s.hdg = new Float32Array(N); s.vy = new Float32Array(N);
      s.mode = new Uint8Array(N);
      s.koel = new Int32Array(N);       // tik tot wanneer de vleermuis vlucht
      s.wie = new Array(N).fill(null);  // speler die deze vleermuis draagt
      s.lift0 = new Float32Array(N);    // hoogte van de speler bij het grijpen
      s.draagStart = new Int32Array(N);
      s.immuunTot = new Map();          // spelerId -> tik tot wanneer hij niet gegrepen kan worden
      for (let i = 0; i < N; i++) {
        // De zwerm wordt over de spelers verdeeld (vleermuis i bij speler i mod aantal).
        const p = sp.length ? sp[i % sp.length].pos : null;
        const cx = p ? p.x : sx / 2, cy = p ? p.y : sy / 2, cz = p ? p.z : sz / 2;
        let x = cx, y = cy + 3, z = cz;
        for (let t = 0; t < 12; t++) {
          const a = rnd() * TWEE_PI, r = V.spawnAfstand[0] + rnd() * (V.spawnAfstand[1] - V.spawnAfstand[0]);
          const tx = cx + Math.cos(a) * r, tz = cz + Math.sin(a) * r, ty = cy + 1 + rnd() * 9;
          if (!solid(w, tx, ty, tz) && !solid(w, tx, ty + 1, tz)) { x = tx; y = ty; z = tz; break; }
        }
        s.x[i] = x; s.y[i] = y; s.z[i] = z;
        s.hdg[i] = rnd() * TWEE_PI;
      }
      s.tikken = 0;
      sctx.zend({ p: pak(s) });
    },

    tick(sctx, s) {
      const w = sctx.world, tps = sctx.tps, rnd = sctx.random, N = s.n;
      const tik = ++s.tikken;
      if (tik >= V.duur * tps) { for (let i = 0; i < N; i++) laatLos(sctx, s, i); return 'klaar'; }
      const sp = sctx.doelen?.() ?? sctx.spelers(), np = sp.length;   // onzichtbare spelers zien ze niet (items.md)
      const [sx, sy, sz] = w.size;

      for (let i = 0; i < N; i++) {
        let x = s.x[i], y = s.y[i], z = s.z[i], h = s.hdg[i], vy = s.vy[i], mode = s.mode[i];
        if (mode === VLUCHT && tik >= s.koel[i]) mode = ZWERF;

        // Doelwit: de drager blijft bij zijn speler. Zonder drager heeft elke vleermuis een eigen speler
        // (vleermuis i bij speler i mod aantal spelers), zodat de zwerm zich verdeelt en niet allemaal achter
        // dezelfde persoon aan gaat. Draagt die speler al iemand, dan de dichtstbijzijnde speler zonder drager;
        // zijn die er niet, dan cirkelt hij om zijn eigen speler.
        let doelSp = null, dx = 0, dy = 0, dz = 0, d = Infinity;
        const dragerId = s.wie[i];
        const kies = q => {
          const ex = q.pos.x - x, ey = q.pos.y + 1 - y, ez = q.pos.z - z;
          const dd = Math.sqrt(ex * ex + ey * ey + ez * ez);
          if (dd < d) { d = dd; dx = ex; dy = ey; dz = ez; doelSp = q; }
        };
        if (dragerId !== null) {
          for (let k = 0; k < np; k++) if (sp[k].id === dragerId) { kies(sp[k]); break; }
          if (!doelSp) { laatLos(sctx, s, i); mode = VLUCHT; }   // speler dood of weg
        } else if (np) {
          const voorkeur = sp[i % np];
          if (!heeftDrager(s, voorkeur.id)) kies(voorkeur);
          else {
            for (let k = 0; k < np; k++) if (!heeftDrager(s, sp[k].id)) kies(sp[k]);
            if (!doelSp) kies(voorkeur);   // iedereen wordt al gedragen: cirkelen om de eigen speler
          }
        }
        const levend = doelSp !== null;

        let doel = h, snelheid = V.zwerf, vyDoel = null, draai = V.draai;
        if (mode === DRAAG) {
          // De drager: wat zwerven, stijgen tot `lift` blokken boven het punt van het grijpen.
          snelheid = V.draag;
          doel = h + (rnd() - 0.5) * 0.5;
          const top = Math.min(s.lift0[i] + V.lift, sy - 3);
          vyDoel = y < top ? V.stijg : 0;
          draai = 0.1;
          if (d > V.los || tik - s.draagStart[i] >= V.maxDraag * tps) { laatLos(sctx, s, i); mode = VLUCHT; }
        } else if (mode === VLUCHT) {
          snelheid = V.vlucht;
          doel = h + (rnd() - 0.5) * 0.6;
          vyDoel = 0.05;
        } else if (levend && d < V.jaagAfstand) {
          mode = JAAG;
          const hoek = Math.atan2(dz, dx);
          if (d < V.cirkel * 2 && heeftDrager(s, doelSp.id)) {
            doel = hoek + (i & 1 ? 1.4 : -1.4) + (rnd() - 0.5) * 0.5;   // cirkelen om de drager en de speler
            snelheid = V.zwerf * 1.4;
          } else {
            doel = hoek + (rnd() - 0.5) * 0.7;   // fladderend op de speler af
            snelheid = V.jaag;
          }
          vyDoel = Math.max(-0.15, Math.min(0.15, dy * 0.12)) + (rnd() - 0.5) * 0.06;
          if (d < V.grijp && tik >= (s.immuunTot.get(doelSp.id) ?? 0) && tik >= s.koel[i] && !heeftDrager(s, doelSp.id)) {
            s.wie[i] = doelSp.id; s.draagStart[i] = tik; s.lift0[i] = doelSp.pos.y; mode = DRAAG;
            sctx.zend({ g: i, wie: doelSp.id });
          }
        } else {
          mode = ZWERF;
          doel = h + (rnd() - 0.5) * 0.5;
          // Te ver van de speler: terug naar hem toe (het zwerm moet in de buurt blijven).
          if (levend && d > V.leiband) doel = Math.atan2(dz, dx);
          else if (!levend && (x < 8 || z < 8 || x > sx - 8 || z > sz - 8)) doel = Math.atan2(sz / 2 - z, sx / 2 - x);
        }

        // Draaien naar het doel.
        let df = doel - h; df -= TWEE_PI * Math.round(df / TWEE_PI);
        h += df > draai ? draai : df < -draai ? -draai : df;
        if (vyDoel === null) {
          vy += (rnd() - 0.5) * 0.03;
          if (vy > 0.07) vy = 0.07; else if (vy < -0.07) vy = -0.07;
          if (y < 2.5) vy = 0.06; else if (y > sy - 2.5) vy = -0.06;
        } else vy += (vyDoel - vy) * 0.3;

        // Bewegen met een blokcontrole vooruit.
        const ch = Math.cos(h), sh = Math.sin(h);
        const ax = x + ch * (snelheid + 0.45), az = z + sh * (snelheid + 0.45);
        if (solid(w, ax, y, az) || solid(w, ax, y + 0.4, az)) h += (rnd() < 0.5 ? 1 : -1) * (1.2 + rnd());   // tegen een muur: kant op draaien
        else { x += ch * snelheid; z += sh * snelheid; }
        const ny = y + vy;
        if (solid(w, x, ny + (vy > 0 ? 0.4 : -0.2), z)) vy = 0; else y = ny;

        s.x[i] = x; s.y[i] = y; s.z[i] = z; s.hdg[i] = h; s.vy[i] = vy; s.mode[i] = mode;
      }
      if (tik % V.zendElke === 0) sctx.zend({ p: pak(s) });
    },

    // Een klap van een speler: de server controleert of die speler (volgens zijn serverpositie) dichtbij genoeg is.
    ontvang(sctx, s, spelerId, m) {
      const i = m?.sla;
      if (!Number.isInteger(i) || i < 0 || i >= s.n) return;
      const q = sctx.spelers().find(e => e.id === spelerId);
      if (!q) return;
      const ex = s.x[i] - q.pos.x, ey = s.y[i] - (q.pos.y + 1.62), ez = s.z[i] - q.pos.z;
      if (ex * ex + ey * ey + ez * ez > V.slaBereik * V.slaBereik) return;
      schrik(sctx, s, i);
    },

    // Een sneeuwbal of gooi-TNT (items/logica.js) langs het stukje van → naar: geraakte vleermuizen laten los en vluchten.
    projectiel(sctx, s, { soort, van, naar, straal }) {
      let raak = false;
      for (let i = 0; i < s.n; i++) {
        if (afstandLijn(s.x[i], s.y[i] + 0.2, s.z[i], van, naar) > straal + 0.2) continue;
        schrik(sctx, s, i); raak = true;
        if (soort === 'sneeuwbal') break;
      }
      return raak;
    },

    stop(sctx, s) { for (let i = 0; i < s.n; i++) laatLos(sctx, s, i); },

    toestand(sctx, s) {
      const d = [];
      for (let i = 0; i < s.n; i++) if (s.wie[i] !== null) d.push([i, s.wie[i]]);
      return { p: pak(s), d };
    },
  };
}
