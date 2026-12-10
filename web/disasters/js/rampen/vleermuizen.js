// Vleermuizen (#16), zoals bij Hypixel (Bat Swarm): "A swarm of bats will fly around the map. They will pick up players and carry
// them, dealing damage while holding on; hitting a bat makes it let go." Zie docs/disasters/plan-vleermuizen.md.
// - Een zwerm (aantal) vleermuizen fladdert rond. Elke vleermuis heeft een eigen speler (verdeeld over de spelers, bij
//   voorkeur i mod aantal); binnen `jaag` blokken vliegt ze op hem af en cirkelt eromheen; het zwerm blijft binnen
//   `leiband` van zijn speler.
// - Raakt er één een speler (`grijp`), dan tilt hij hem op: de speler wordt via player.vel naar de vleermuis getrokken en stijgt
//   `lift` blokken. Eén dragende vleermuis per speler; hij doet `schade` per `schadeTijd` s (1 = een half hartje per seconde).
// - Slaan (ctx.slaan, klikken) op de drager laat hem los; na `maxDraag` s laat hij vanzelf los. Loslaten op hoogte = valschade (de
//   gewone val van player.js); een val kort na het loslaten komt op rekening van de Vleermuizen (oorzaak()).
// - Na het loslaten vlucht de vleermuis even en kan de speler `immuun` s niet gegrepen worden.
// - Geen allocaties in het gewone pad: typed arrays voor de zwerm, het kudde-object voor het beeld wordt vooraf gemaakt.
//
// Wat draait waar (plan-rampen-server.md): het SERVER-deel (server/vleermuizen.js) rekent de vluchten, kiest het doelwit,
// beslist wie gegrepen wordt en wanneer iemand loslaat, en stuurt hooguit 10× per seconde compact de posities. Dit
// BROWSER-deel tekent de zwerm (loopt in 2 ticks van de ene naar de volgende positie), sleept de eigen speler mee als de server
// zegt dat hij gegrepen is (`wie` = ctx.ikId(); spelerposities blijven van de browser) en rekent de schade uit. Slaan:
// ctx.slaan raakt lokaal een vleermuis en dan gaat { sla: nr } naar de server, die de afstand controleert en loslaat.

import { VLEERMUIS } from '../soorten/vleermuis.js';
import { straalBox } from '../slaan.js';
import { VLEERMUIZEN, maakServer } from './server/vleermuizen.js';

export { VLEERMUIZEN };

const V = VLEERMUIZEN;
const TWEE_PI = Math.PI * 2;
const GLIJ = 2;   // ticks om naar de volgende serverpositie te glijden (updates komen elke 2 ticks)

export function vleermuizen() {
  return {
    id: 'vleermuizen',
    naam: 'Vleermuizen',
    soort: 'secundair',
    kleur: 'grijs',
    tekst: 'Een zwerm vleermuizen!',

    server: maakServer(),

    start(ctx, s) {
      const N = V.aantal;
      s.n = N;
      s.van = new Float32Array(N * 4);   // positie waar het glijden begon (x, y, z, hoek)
      s.naar = new Float32Array(N * 4);  // laatste positie van de server
      s.heeft = false;                   // al een positiebericht gehad?
      s.ontvTik = 0;
      s.k = {
        n: 0, soort: new Uint8Array(N).fill(VLEERMUIS),
        x: new Float32Array(N), y: new Float32Array(N), z: new Float32Array(N),
        px: new Float32Array(N), py: new Float32Array(N), pz: new Float32Array(N),
        hoek: new Float32Array(N), schaal: new Float32Array(N), fase: new Float32Array(N), tempo: new Float32Array(N),
        kantel: new Float32Array(N),
      };
      // Beeld: elke vleermuis een eigen maat, snelheid en fase (alleen voor het oog, dus lokaal toeval).
      for (let i = 0; i < N; i++) {
        s.k.fase[i] = Math.random() * TWEE_PI;
        s.k.tempo[i] = V.tempo * (0.85 + Math.random() * 0.3);
        s.k.schaal[i] = V.schaal * (0.9 + Math.random() * 0.2);
      }
      s.tikken = 0;
      s.mijn = -1;            // nr van de vleermuis die mij draagt
      s.schadeTik = 0;
      s.losTik = -1e9;
      s.treffer = -1;
      ctx.wezens?.zet?.('vleermuizen', s.k);
      ctx.slaan?.registreer('vleermuizen', {
        raak: (ox, oy, oz, dx, dy, dz, bereik) => {
          let beste = Infinity; s.treffer = -1;
          const k = s.k;
          for (let i = 0; i < k.n; i++) {
            const h = i === s.mijn ? V.raakStraalDrager : V.raakStraal;
            const a = straalBox(ox, oy, oz, dx, dy, dz, k.x[i], k.y[i] + 0.12 * k.schaal[i], k.z[i], h, h, h);
            if (a < beste && a <= bereik) { beste = a; s.treffer = i; }
          }
          return beste;
        },
        geraakt: c => { if (s.treffer >= 0) c.naarServer('vleermuizen', { sla: s.treffer }); },
      });
      ctx.melding?.([['VLEERMUIZEN! ', 'rood'], ['Een zwerm vleermuizen! Sla ze om los te komen', 'wit']], V.melding);
    },

    // Van het server-deel: posities (p), een grijper (g) of loslater (l).
    ontvang(ctx, s, m) {
      const tik = s.tikken;
      if (m.p) zetPosities(s, m.p);
      if (Number.isInteger(m.g) && m.wie === ctx.ikId?.()) { s.mijn = m.g; s.schadeTik = tik; }
      if (Number.isInteger(m.l) && m.l === s.mijn) { s.mijn = -1; s.losTik = tik; }
      if (m.d) for (const [nr, wie] of m.d) if (wie === ctx.ikId?.()) { s.mijn = nr; s.schadeTik = tik; }
    },

    tick(ctx, s) {
      const p = ctx.player();
      const tik = ++s.tikken;
      const levend = !!p && !p.dead;
      const k = s.k;

      // Beeld: tussen twee serverpositie glijden.
      const f = Math.min(1, (tik - s.ontvTik + 1) / GLIJ);
      for (let i = 0; i < k.n; i++) {
        const j = i * 4;
        const oy = k.y[i];
        k.px[i] = k.x[i]; k.py[i] = oy; k.pz[i] = k.z[i];
        k.x[i] = s.van[j] + (s.naar[j] - s.van[j]) * f;
        k.z[i] = s.van[j + 2] + (s.naar[j + 2] - s.van[j + 2]) * f;
        const y = s.van[j + 1] + (s.naar[j + 1] - s.van[j + 1]) * f;
        k.y[i] = y - 0.12 * k.schaal[i];
        let df = s.naar[j + 3] - s.van[j + 3]; df -= TWEE_PI * Math.round(df / TWEE_PI);
        k.hoek[i] = s.van[j + 3] + df * f;
        const kan = (k.y[i] - oy) * 3;
        k.kantel[i] = kan > 0.6 ? 0.6 : kan < -0.6 ? -0.6 : kan;
      }

      if (s.mijn >= 0) {
        if (!levend) { s.mijn = -1; s.losTik = tik; return; }
        const i = s.mijn;
        sleep(p, k.x[i], k.y[i] + 0.12 * k.schaal[i], k.z[i]);
        if (tik - s.schadeTik >= V.schadeTijd * ctx.tps) { s.schadeTik = tik; p.damage(V.schade, 'vleermuizen'); }
      }
    },

    balk(ctx, s) {
      if (s?.mijn >= 0) return [['GEGREPEN! ', 'rood'], ['Klik op de vleermuis om los te komen', 'wit']];
      return null;
    },

    oorzaak(ctx, s, cause) {
      if (cause !== 'val' && cause !== 'void') return null;
      if (!s) return null;
      if (s.mijn >= 0) return 'vleermuizen';
      return s.tikken - s.losTik <= V.oorzaakTijd * ctx.tps ? 'vleermuizen' : null;
    },

    stop(ctx, s) {
      ctx.wezens?.zet?.('vleermuizen', null);
      ctx.slaan?.weg?.('vleermuizen');
      if (s.k) s.k.n = 0;
    },
  };
}

function zetPosities(s, a) {
    const k = s.k, n = Math.min(s.n, a.length >> 2);
    for (let i = 0; i < n; i++) {
      const j = i * 4;
      if (!s.heeft) {
        for (let q = 0; q < 3; q++) s.van[j + q] = s.naar[j + q] = a[j + q] / 10;
        s.van[j + 3] = s.naar[j + 3] = a[j + 3] / 10;
        k.x[i] = k.px[i] = s.naar[j]; k.y[i] = k.py[i] = s.naar[j + 1] - 0.12 * k.schaal[i]; k.z[i] = k.pz[i] = s.naar[j + 2]; k.hoek[i] = s.naar[j + 3];
      } else {
        // Begin te glijden vanaf waar de vleermuis nu getekend wordt.
        s.van[j] = k.x[i]; s.van[j + 1] = k.y[i] + 0.12 * k.schaal[i]; s.van[j + 2] = k.z[i]; s.van[j + 3] = k.hoek[i];
        s.naar[j] = a[j] / 10; s.naar[j + 1] = a[j + 1] / 10; s.naar[j + 2] = a[j + 2] / 10; s.naar[j + 3] = a[j + 3] / 10;
      }
    }
    s.heeft = true; s.ontvTik = s.tikken;
    k.n = n;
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
