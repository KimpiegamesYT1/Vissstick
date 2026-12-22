// Bliksem (Lightning): "slaat in op hoge punten en direct op spelers; de inslag vernietigt en slingert blokken weg.
// Willekeurige spelers en spelers die niet bewegen worden gericht geraakt; ~1 s van tevoren gele deeltjes, en
// binnen 12 blokken ook 'BLIKSEM! Blijf bewegen!' in de actiebalk."
// Blijft tot het einde van het potje.
// - Elke 0,6-1,4 s een nieuwe inslag (hooguit 6 tegelijk in de waarschuwing). Het doel ligt vast zodra de waarschuwing begint:
//   wie op tijd wegloopt (of onder dak komt), ontloopt hem.
// - Doel: 50% hoog punt (toernooi: de hoogste van 24 willekeurige kolommen), 30% een willekeurige levende speler (zijn
//   kolom of een kolom binnen 3 blokken), de rest een willekeurige kolom met blokken. Heeft een speler zich 3 s lang minder
//   dan 1 blok verplaatst, dan is de volgende inslag zeker op hem. Altijd op het hoogste blok van de kolom (world.roof):
//   wie onder een dak staat, wordt dus niet geraakt (het dak wel).
// - Inslag: schade en wegslingeren als een kleine explosie (straal 2), en in de map een grotere krater (straal 3,5) met
//   een taps toelopende schacht tot 8 blokken diep; geen vuur.
//
// Online (plan-multiplayer.md stap 6): het server-deel (server/bliksem.js) kiest het doel en de tijd en verandert de
// blokken; berichten "plan" (nieuwe waarschuwing) en "slag" (inslag, vóór de blokwijziging), zie dat bestand. Dit
// browser-deel tekent de vonken en de straal, kleurt de lucht en rekent de schade voor de eigen speler uit.
// In de oefenmodus draaien beide delen in de browser.
//
// Zuinig met rekenwerk (zie docs/disasters/rampen.md):
// - De wachtrij is vier vaste plekjes in typed arrays: geen allocaties per tick.
// - Het beeld (vonken, straal) zit in ctx.effecten: elk één InstancedMesh, 0 draw calls als er niets is. Geen lampen,
//   geen schermflits.

import { explosieSpeler, explosieBeeld } from '../explosie.js';
import { BLIKSEM, BLIKSEM_DOEL, maakServer } from './server/bliksem.js';

export { BLIKSEM, BLIKSEM_DOEL };

export function bliksem() {
  return {
    id: 'bliksem',
    naam: 'Bliksem',
    soort: 'primair',
    kleur: 'geel',
    tekst: 'Blijf in beweging en zoek een dak!',

    server: maakServer(),

    start(ctx, s) {
      const k = BLIKSEM.maxTegelijk;
      s.qx = new Int32Array(k); s.qz = new Int32Array(k);
      s.qt = new Int32Array(k);     // ticks tot de inslag
      s.qgemeld = new Uint8Array(k); // al een melding voor deze inslag gegeven?
      s.n = 0;                      // inslagen in de waarschuwing
      ctx.lucht?.tint(BLIKSEM.lucht, 0.7);
      ctx.effecten?.sfeer?.('bliksem', 'spat', 0.45);   // stormwind met druppels
    },

    ontvang(ctx, s, m) {
      if (m.plan) this.zet(s, m.plan);
      else if (m.rij) { s.n = 0; for (const q of m.rij) this.zet(s, q); }
      else if (m.slag) {
        const [x, y, z] = m.slag;
        ctx.effecten?.bliksem(x + 0.5, y, z + 0.5);
        explosieSpeler(ctx, x + 0.5, y, z + 0.5, { straal: BLIKSEM.straal, schade: BLIKSEM.schade, kracht: BLIKSEM.kracht, oorzaak: 'bliksem' });
        explosieBeeld(ctx, x + 0.5, y, z + 0.5, BLIKSEM.sloopStraal, true,
          { diepte: BLIKSEM.sloopDiepte, diepteStraal: BLIKSEM.sloopDiepteStraal });
      }
    },

    zet(s, [x, z, t]) {
      if (s.n >= BLIKSEM.maxTegelijk) return;
      const i = s.n++;
      s.qx[i] = x; s.qz[i] = z; s.qt[i] = t; s.qgemeld[i] = 0;
    },

    tick(ctx, s) {
      // Waarschuwing: vonken op het hoogste blok; wie af is, wordt uit de rij gehaald (de server doet de inslag zelf).
      const w = ctx.world;
      const sx = w.size[0];
      const p = ctx.player?.();
      const px = p && !p.dead ? p.pos?.x : NaN, pz = p && !p.dead ? p.pos?.z : NaN;
      for (let i = 0; i < s.n; i++) {
        const x = s.qx[i], z = s.qz[i];
        if (--s.qt[i] > 0) {
          ctx.effecten?.vonken(x + 0.5, w.roof[z * sx + x], z + 0.5, BLIKSEM.vonkenPerTick, BLIKSEM.vonkKleur);
          // Gele gloed op de plek, die vlak voor de inslag sneller knippert.
          if (s.qt[i] % (s.qt[i] < 8 ? 2 : 5) === 0) ctx.effecten?.flits?.(x + 0.5, w.roof[z * sx + x] + 0.4, z + 0.5, 2.6, 0xffd21e, 0.2, 0.55);
          // Dichtbij ook een melding in de actiebalk: de vonken op het dak zie je niet als je binnen staat.
          if (!s.qgemeld[i] && Math.hypot(x + 0.5 - px, z + 0.5 - pz) <= BLIKSEM.meldBereik) {
            s.qgemeld[i] = 1;
            ctx.melding?.([['BLIKSEM! ', 'geel'], ['Blijf bewegen!', 'wit']], 1);
          }
          continue;
        }
        s.n--;
        for (let j = i; j < s.n; j++) { s.qx[j] = s.qx[j + 1]; s.qz[j] = s.qz[j + 1]; s.qt[j] = s.qt[j + 1]; s.qgemeld[j] = s.qgemeld[j + 1]; }
        i--;
      }
    },

    stop(ctx) {
      ctx.lucht?.tint(null);
      ctx.effecten?.sfeer?.('bliksem', null);
    },
  };
}
