// Vleermuizen (#16), zoals bij Hypixel (Bat Swarm): "A swarm of bats will fly around the map. They will pick up players and carry
// them, dealing damage while holding on; hitting a bat makes it let go." Zie docs/disasters/plan-vleermuizen.md.
// - Een zwerm (aantal) vleermuizen fladdert rond. Binnen `jaag` blokken van de speler vliegen ze op hem af en cirkelen eromheen;
//   het zwerm blijft binnen `leiband` van de speler.
// - Raakt er één de speler (`grijp`), dan tilt hij hem op: de speler wordt via player.vel naar de vleermuis getrokken en stijgt
//   `lift` blokken. Eén dragende vleermuis tegelijk; hij doet `schade` per `schadeTijd` s (1 = een half hartje per seconde).
// - Slaan (ctx.slaan, klikken) op de drager laat hem los; na `maxDraag` s laat hij vanzelf los. Loslaten op hoogte = valschade (de
//   gewone val van player.js); een val kort na het loslaten komt op rekening van de Vleermuizen (oorzaak()).
// - Na het loslaten vlucht de vleermuis even en kan de speler `immuun` s niet gegrepen worden.
// - Geen allocaties in het gewone pad: typed arrays voor de zwerm, het kudde-object voor het beeld wordt vooraf gemaakt.

import { VLEERMUIS } from '../soorten/vleermuis.js';
import { straalBox } from '../slaan.js';

export const VLEERMUIZEN = {
  aantal: 20,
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

export function vleermuizen() {
  return {
    id: 'vleermuizen',
    naam: 'Vleermuizen',
    soort: 'secundair',
    kleur: 'grijs',
    tekst: 'Een zwerm vleermuizen!',

    start(ctx, s) {
      const w = ctx.world, p = ctx.player(), N = V.aantal, [sx, sy, sz] = w.size;
      s.n = N;
      s.x = new Float32Array(N); s.y = new Float32Array(N); s.z = new Float32Array(N);
      s.hdg = new Float32Array(N); s.vy = new Float32Array(N);
      s.mode = new Uint8Array(N);
      s.koel = new Int32Array(N);   // tik tot wanneer de vleermuis vlucht
      s.k = {
        n: N, soort: new Uint8Array(N).fill(VLEERMUIS),
        x: new Float32Array(N), y: new Float32Array(N), z: new Float32Array(N),
        px: new Float32Array(N), py: new Float32Array(N), pz: new Float32Array(N),
        hoek: new Float32Array(N), schaal: new Float32Array(N).fill(V.schaal), fase: new Float32Array(N), tempo: new Float32Array(N).fill(V.tempo),
        kantel: new Float32Array(N),
      };
      const cx = p ? p.pos.x : sx / 2, cy = p ? p.pos.y : sy / 2, cz = p ? p.pos.z : sz / 2;
      for (let i = 0; i < N; i++) {
        let x = cx, y = cy + 3, z = cz;
        for (let t = 0; t < 12; t++) {
          const a = Math.random() * TWEE_PI, r = V.spawnAfstand[0] + Math.random() * (V.spawnAfstand[1] - V.spawnAfstand[0]);
          const tx = cx + Math.cos(a) * r, tz = cz + Math.sin(a) * r, ty = cy + 1 + Math.random() * 9;
          if (!solid(w, tx, ty, tz) && !solid(w, tx, ty + 1, tz)) { x = tx; y = ty; z = tz; break; }
        }
        s.x[i] = x; s.y[i] = y; s.z[i] = z;
        s.hdg[i] = Math.random() * TWEE_PI;
        s.k.fase[i] = Math.random() * TWEE_PI;
        s.k.tempo[i] = V.tempo * (0.85 + Math.random() * 0.3);
        s.k.schaal[i] = V.schaal * (0.9 + Math.random() * 0.2);
        const k = s.k;
        k.x[i] = k.px[i] = x; k.y[i] = k.py[i] = y - 0.1; k.z[i] = k.pz[i] = z; k.hoek[i] = s.hdg[i];
      }
      s.tikken = 0;
      s.drager = -1; s.draagStart = 0; s.lift0 = 0; s.schadeTik = 0;
      s.immuunTot = 0; s.losTik = -1e9;
      s.treffer = -1;
      ctx.wezens?.zet?.('vleermuizen', s.k);
      ctx.slaan?.registreer('vleermuizen', {
        raak: (ox, oy, oz, dx, dy, dz, bereik) => {
          let beste = Infinity; s.treffer = -1;
          for (let i = 0; i < s.n; i++) {
            const h = i === s.drager ? V.raakStraalDrager : V.raakStraal;
            const a = straalBox(ox, oy, oz, dx, dy, dz, s.x[i], s.y[i], s.z[i], h, h, h);
            if (a < beste && a <= bereik) { beste = a; s.treffer = i; }
          }
          return beste;
        },
        geraakt: c => slaGeraakt(c, s),
      });
      ctx.melding?.([['VLEERMUIZEN! ', 'rood'], ['Een zwerm vleermuizen! Sla ze om los te komen', 'wit']], V.melding);
    },

    tick(ctx, s) {
      const p = ctx.player(), w = ctx.world, tps = ctx.tps;
      const levend = !!p && !p.dead;
      s.tikken++;
      const tik = s.tikken;
      if (tik >= V.duur * tps) { if (s.drager >= 0) laatLos(ctx, s); return 'klaar'; }
      if (s.drager >= 0 && !levend) laatLos(ctx, s);

      const [sx, sy] = w.size, k = s.k;
      const px = levend ? p.pos.x : 0, py = levend ? p.pos.y + 1 : 0, pz = levend ? p.pos.z : 0;
      for (let i = 0; i < s.n; i++) {
        k.px[i] = k.x[i]; k.py[i] = k.y[i]; k.pz[i] = k.z[i];
        let x = s.x[i], y = s.y[i], z = s.z[i], h = s.hdg[i], vy = s.vy[i], mode = s.mode[i];
        if (mode === VLUCHT && tik >= s.koel[i]) mode = ZWERF;
        let doel = h, snelheid = V.zwerf, vyDoel = null, draai = V.draai;
        let dx = 0, dy = 0, dz = 0, d = Infinity;
        if (levend) { dx = px - x; dy = py - y; dz = pz - z; d = Math.sqrt(dx * dx + dy * dy + dz * dz); }

        if (mode === DRAAG) {
          // De drager: wat zwerven, stijgen tot `lift` blokken boven het punt van het grijpen.
          snelheid = V.draag;
          doel = h + (Math.random() - 0.5) * 0.5;
          const top = Math.min(s.lift0 + V.lift, sy - 3);
          vyDoel = y < top ? V.stijg : 0;
          draai = 0.1;
          if (levend) {
            if (d > V.los) { laatLos(ctx, s); mode = VLUCHT; }
            else { sleep(p, x, y, z); schade(ctx, s, p); if (tik - s.draagStart >= V.maxDraag * tps) { laatLos(ctx, s); mode = VLUCHT; } }
          }
        } else if (mode === VLUCHT) {
          snelheid = V.vlucht;
          doel = h + (Math.random() - 0.5) * 0.6;
          vyDoel = 0.05;
        } else if (levend && d < V.jaagAfstand) {
          mode = JAAG;
          const hoek = Math.atan2(dz, dx);
          if (s.drager >= 0 && d < V.cirkel * 2) {
            doel = hoek + (i & 1 ? 1.4 : -1.4) + (Math.random() - 0.5) * 0.5;   // cirkelen om de drager en de speler
            snelheid = V.zwerf * 1.4;
          } else {
            doel = hoek + (Math.random() - 0.5) * 0.7;   // fladderend op de speler af
            snelheid = V.jaag;
          }
          vyDoel = Math.max(-0.15, Math.min(0.15, dy * 0.12)) + (Math.random() - 0.5) * 0.06;
          if (s.drager < 0 && d < V.grijp && tik >= s.immuunTot && tik >= s.koel[i]) {
            s.drager = i; s.draagStart = tik; s.lift0 = p.pos.y; s.schadeTik = tik; mode = DRAAG;
          }
        } else {
          mode = ZWERF;
          doel = h + (Math.random() - 0.5) * 0.5;
          // Te ver van de speler: terug naar hem toe (het zwerm moet in de buurt blijven).
          if (levend && d > V.leiband) doel = Math.atan2(dz, dx);
          else if (!levend && (x < 8 || z < 8 || x > sx - 8 || z > w.size[2] - 8)) doel = Math.atan2(w.size[2] / 2 - z, sx / 2 - x);
        }

        // Draaien naar het doel.
        let df = doel - h; df -= TWEE_PI * Math.round(df / TWEE_PI);
        h += df > draai ? draai : df < -draai ? -draai : df;
        if (vyDoel === null) {
          vy += (Math.random() - 0.5) * 0.03;
          if (vy > 0.07) vy = 0.07; else if (vy < -0.07) vy = -0.07;
          if (y < 2.5) vy = 0.06; else if (y > sy - 2.5) vy = -0.06;
        } else vy += (vyDoel - vy) * 0.3;

        // Bewegen met een blokcontrole vooruit.
        const ch = Math.cos(h), sh = Math.sin(h);
        const ax = x + ch * (snelheid + 0.45), az = z + sh * (snelheid + 0.45);
        if (solid(w, ax, y, az) || solid(w, ax, y + 0.4, az)) {
          h += (Math.random() < 0.5 ? 1 : -1) * (1.2 + Math.random());   // tegen een muur: kant op draaien
          if (mode === DRAAG) { /* de drager keert ook, de speler volgt via sleep */ }
        } else { x += ch * snelheid; z += sh * snelheid; }
        const ny = y + vy;
        if (solid(w, x, ny + (vy > 0 ? 0.4 : -0.2), z)) vy = 0; else y = ny;

        s.x[i] = x; s.y[i] = y; s.z[i] = z; s.hdg[i] = h; s.vy[i] = vy; s.mode[i] = mode;
        k.x[i] = x; k.y[i] = y - 0.12 * k.schaal[i]; k.z[i] = z; k.hoek[i] = h;
        const kan = vy * 3; k.kantel[i] = kan > 0.6 ? 0.6 : kan < -0.6 ? -0.6 : kan;
      }
    },

    balk(ctx, s) {
      if (s?.drager >= 0) return [['GEGREPEN! ', 'rood'], ['Klik op de vleermuis om los te komen', 'wit']];
      return null;
    },

    oorzaak(ctx, s, cause) {
      if (cause !== 'val' && cause !== 'void') return null;
      if (!s) return null;
      if (s.drager >= 0) return 'vleermuizen';
      return s.tikken - s.losTik <= V.oorzaakTijd * ctx.tps ? 'vleermuizen' : null;
    },

    stop(ctx, s) {
      if (s.drager >= 0) laatLos(ctx, s);
      ctx.wezens?.zet?.('vleermuizen', null);
      ctx.slaan?.weg?.('vleermuizen');
      if (s.k) s.k.n = 0;
    },
  };
}

// De speler volgt de drager: snelheid richting het punt 1,9 blok onder de vleermuis (de physics in player.js doet de botsing).
function sleep(p, x, y, z) {
  const v = p.vel, m = 0.5;
  const vx = (x - p.pos.x) * 0.6, vy = (y - 1.9 - p.pos.y) * 0.6, vz = (z - p.pos.z) * 0.6;
  v.x = vx > m ? m : vx < -m ? -m : vx;
  v.y = vy > m ? m : vy < -m ? -m : vy;
  v.z = vz > m ? m : vz < -m ? -m : vz;
  p.onGround = false;
  p.fallDistance = 0;
}

function schade(ctx, s, p) {
  if (s.tikken - s.schadeTik >= V.schadeTijd * ctx.tps) {
    s.schadeTik = s.tikken;
    p.damage(V.schade, 'vleermuizen');
  }
}

function laatLos(ctx, s) {
  const i = s.drager;
  s.drager = -1;
  s.immuunTot = s.tikken + V.immuun * ctx.tps;
  s.losTik = s.tikken;
  if (i >= 0) { s.mode[i] = VLUCHT; s.koel[i] = s.tikken + V.vlucht_s * ctx.tps; }
}

// De speler sloeg een vleermuis: de drager laat los, een andere schrikt weg.
function slaGeraakt(ctx, s) {
  const i = s.treffer;
  if (i < 0) return;
  if (i === s.drager) {
    laatLos(ctx, s);
    s.vy[i] = 0.1;
  } else {
    s.mode[i] = VLUCHT; s.koel[i] = s.tikken + V.vlucht_s * ctx.tps;
  }
  s.hdg[i] += Math.PI * 0.5;
}
