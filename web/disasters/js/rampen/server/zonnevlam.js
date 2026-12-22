// Zonnevlam, server-deel (plan-rampen-server.md): de zon op het bovenste blok van willekeurige kolommen; blokken die op
// zijn gaan per tegel weg, brandbare vliegen in brand (gedeeld vuur, js/vuurlogica.js). Zonder Three.js: draait op de
// server (modules/disasters/rampen.js laadt deze map vanzelf) en in de oefenmodus in de browser. Uitleg: ../zonnevlam.js.

import { vuurVoor, vuurToestand, vuurOntvang } from '../../vuurlogica.js';
import { intensiteit } from '../../intensiteit.js';

export const id = 'zonnevlam';

export const ZONNEVLAM = {
  kolommen: 40,         // willekeurige kolommen per tick
  seconden: 20,         // zo lang houdt sterkte 1 het gemiddeld vol. Telt met de wortel van de sterkte (sterke blokken
                        // houden het niet minuten vol: een golf duurt maar 50-80 s); brandbaar gaat `brandbaarSneller`
                        // keer zo snel. Aarde ±20 s, steen ±35 s, metaal ±50 s, hout ±7 s, bladeren/wol ±3-5 s
                        // (15 dec 2026; was 60 s met de hele sterkte: steen ±3 min, metaal ±6 min)
  brandbaarSneller: 3,
  vuurMax: 240,         // brandbaar vliegt in brand (gedeeld vuur, max 320), maar de Zonnevlam neemt er hooguit zoveel
  tegel: 16,
  flushElke: 4,         // ticks tussen het weghalen van twee tegels
  bezinken: 1200,       // ms: chunks pas herbouwen als er even niets meer in verandert
  kruimels: 3,          // stukjes rook/kruimels per blok vlak voor het weghalen (hooguit `kruimelMax` blokken per tegel)
  kruimelMax: 12,
  brand: 4,             // seconden in brand na de laatste zon
  schade: 2,            // een heel hartje ...
  schadeElke: 20,       // ... elke zoveel ticks in de zon. De brand zelf doet in de zon niets (hij wordt elke tick
                        // opnieuw aangestoken, dus zijn teller haalt de hele seconde niet); pas in de schaduw neemt hij
                        // het over: nog ½ hartje per seconde, `brand` seconden lang.
  tint: 0xffc46b,       // fel oranjegeel
  rookRond: 22,         // blokken rond de speler waar brandende blokken roken (zodat je het overal ziet)
  rookPerTick: 3,       // kolommen rond de speler per tick: een brandbaar blok bovenaan rookt (plus een paar vlammetjes)
  vlamKleur: 0xff7a1a,
  tintMate: 0.55,
};

// Per paletblok de snelheid: brandbaar (hout, wol, bladeren, planten) `brandbaarSneller`, de rest 1.
export function zonSnel(w) {
  return Float32Array.from(w.info, b => b.material?.brandbaar ? ZONNEVLAM.brandbaarSneller : 1);
}

export function maakServer() {
  return {
    start(ctx, s) {
      const w = ctx.world;
      const [sx, , sz] = w.size;
      // Per paletblok: hoeveel dosis nodig is (Infinity = nooit: lucht, water, lava, onbreekbaar) en de snelheid (brandbaar sneller).
      s.sterkte = Float32Array.from(w.info, b => {
        const st = b.material?.sterkte;
        return b.air || b.material?.vloeibaar || !(st > 0) ? Infinity : Math.sqrt(st);
      });
      s.snel = zonSnel(w);
      s.dose = new Float32Array(sx * sz);
      s.tilesX = Math.ceil(sx / ZONNEVLAM.tegel);
      s.pending = new Map();   // tegel -> [[x, y, z, 0], ...]
      s.queued = new Set();    // blokindexen die al op de lijst staan
      s.flush = 0;
      s.kruimels = [];
      s.perHit = 1 / (ZONNEVLAM.seconden * ctx.tps * Math.min(1, ZONNEVLAM.kolommen / (sx * sz)));
    },

    tick(ctx, s) {
      const w = ctx.world, rnd = ctx.random;
      const [sx, , sz] = w.size;
      const area = sx * sz;
      const blocks = w.blocks, roof = w.roof;
      let vuur = null;

      // Zon op willekeurige kolommen: alleen het bovenste blok.
      const kolommen = Math.round(ZONNEVLAM.kolommen * intensiteit(ctx));
      for (let h = 0; h < kolommen; h++) {
        const c = (rnd() * area) | 0;
        const top = roof[c];
        if (!top) continue;
        const i = (top - 1) * area + c;
        const b = blocks[i];
        const st = s.sterkte[b];
        if (st === Infinity || s.queued.has(i)) continue;
        s.dose[c] += s.perHit * s.snel[b] * (0.5 + rnd());
        if (s.dose[c] < st) continue;
        const x = c % sx, z = (c / sx) | 0;
        // Brandbaar (hout, wol, bladeren, planten): het blok vliegt echt in brand (gedeeld vuur, met vlammen en uitspreiden)
        // en is weg als het opgebrand is. Lukt dat niet (brandt al, water ernaast), dan blijft het staan en probeert de zon
        // het later opnieuw. Hooguit `vuurMax` brandende blokken: de rest van het vuur blijft over voor andere rampen.
        if (s.snel[b] > 1) {
          vuur ||= vuurVoor(ctx);
          if (vuur.aantal >= ZONNEVLAM.vuurMax) continue;   // dosis blijft staan: straks opnieuw
          s.dose[c] = 0;
          vuur.ontsteek(x, top - 1, z, 'zonnevlam');
          continue;
        }
        s.dose[c] = 0;
        const tile = ((z / ZONNEVLAM.tegel) | 0) * s.tilesX + ((x / ZONNEVLAM.tegel) | 0);
        let list = s.pending.get(tile);
        if (!list) s.pending.set(tile, list = []);
        list.push([x, top - 1, z, 0]);
        s.queued.add(i);
      }

      // Hooguit één tegel tegelijk echt weghalen: de oudste (Map houdt de volgorde van toevoegen aan).
      // Eerst de kruimels (blokindexen, de browser maakt ze in de kleur van het blok), dan de blokken.
      if (++s.flush >= ZONNEVLAM.flushElke && s.pending.size) {
        s.flush = 0;
        const [tile, list] = s.pending.entries().next().value;
        s.pending.delete(tile);
        const kr = s.kruimels;
        kr.length = 0;
        for (let k = 0; k < list.length; k++) {
          const [x, y, z] = list[k];
          const i = (y * sz + z) * sx + x;
          s.queued.delete(i);
          if (k < ZONNEVLAM.kruimelMax) kr.push(i);
        }
        ctx.zend({ kruimels: kr });
        ctx.change(list, { settle: ZONNEVLAM.bezinken });
      }
    },

    // Voor wie later binnenkomt: alleen het vuur (de rest zie je aan de blokken).
    toestand(ctx) { const vuur = vuurToestand(ctx); return vuur ? { vuur } : null; },

    // Klik op vuur ({ vuurUit }).
    ontvang(ctx, s, spelerId, b) { vuurOntvang(ctx, spelerId, b); },
  };
}
