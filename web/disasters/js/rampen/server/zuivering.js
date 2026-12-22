// Zuivering (Purge), server-deel (plan-rampen-server.md). Zonder Three.js en zonder Node-API's: gewone JSON.
//
// Hypixel: "PvP is enabled until half of the players are dead. While PURGE is active, PvP is enabled. If more than
// half of the players are alive at the end of the game, everyone dies." Bij een oneven aantal spelers wordt "de helft"
// naar beneden afgerond (onderzoek.md 4b): 3 spelers -> 1 dode, 4 -> 2, 5 -> 2.
//
// Wat de server doet:
// - s.begin = aantal levende spelers met positie bij de start; s.levend = nu; s.doden = s.begin - s.levend.
// - Elke tick sctx.spelers() pollen (doden verdwijnen daaruit) en stoppen bij `levend <= begin - floor(begin / 2)`.
//   Bij minder dan 2 spelers stopt hij meteen: dan is er geen PvP. De browser krijgt bij elke verandering de stand
//   { aan, levend, begin, doden } (en toestand() voor een laatkomer); bij het stoppen { aan: false } en 'klaar'.
// - Een treffer komt van de browser van de AANVALLER (js/pvp.js): { soort: 'raak', doel }. Hier controleren we met
//   geldigeRaak (beide levend, niet zichzelf, dichtbij genoeg) en magSlaan (500 ms per aanvaller). Alleen de browser
//   van het DOELWIT krijgt { soort: 'geraakt', doel, door, schade, van: [x,y,z] } en past de schade toe, met een zetje
//   weg van de aanvaller; de server vertrouwt geen schade of positie van de browser (docs/disasters/pvp.md).
// - bijEinde: eindigt het potje terwijl de ramp nog loopt en is de drempel niet gehaald, dan sterft iedereen
//   (sctx.dood(id, 'zuivering'), zoals de wiki). De haak verdwijnt vanzelf als de ramp eerder stopt. We tellen daar
//   opnieuw: tussen de laatste tick en het einde kan er nog iemand doodgegaan zijn.
// - Zuinig: geen extra objecten per tick; pas bij een gewijzigde stand gaat er een bericht uit.

import { geldigeRaak, magSlaan, positieVan } from '../pvp-hulp.js';

export const id = 'zuivering';

export const ZUIVERING = {
  schade: 6,       // 3 hartjes (20 hp = 10 hartjes)
  cooldown: 500,   // ms tussen twee treffers van dezelfde aanvaller (2 per seconde)
};

// De drempel: de helft naar beneden afgerond (3 -> 1, 4 -> 2, 5 -> 2).
function drempel(begin) { return Math.floor(begin / 2); }

function stuurStand(sctx, s) {
  sctx.zend({ aan: s.aan, levend: s.levend, begin: s.begin, doden: s.doden });
}

export function maakServer() {
  return {
    start(sctx, s) {
      s.cooldowns = new Map();
      s.begin = sctx.spelers().length;
      s.levend = s.begin;
      s.doden = 0;
      s.aan = s.begin >= 2;   // met 0 of 1 speler is er geen PvP: dan stopt de tick meteen
      if (s.aan) {
        sctx.bijEinde(() => {
          if (!s.aan || s.begin < 2) return;   // de ramp is al klaar (of er was nooit PvP)
          const levend = sctx.spelers();
          // Opnieuw tellen: de laatste tick kan net vóór een dood geweest zijn.
          if (s.begin - levend.length >= drempel(s.begin)) return;   // de drempel is gehaald
          s.aan = false;
          for (const sp of levend) sctx.dood(sp.id, id);
        });
      }
      stuurStand(sctx, s);
    },

    tick(sctx, s) {
      if (!s.aan) return 'klaar';
      const levend = sctx.spelers().length;
      const dodden = Math.max(0, s.begin - levend);   // laatkomers kunnen het aantal alleen maar omhoog duwen
      const veranderd = levend !== s.levend || dodden !== s.doden;
      s.levend = levend;
      s.doden = dodden;
      // Minder dan twee spelers: geen PvP meer. Genoeg doden: de helft is geweest.
      if (levend < 2 || dodden >= drempel(s.begin)) {
        s.aan = false;
        stuurStand(sctx, s);
        return 'klaar';
      }
      if (veranderd) stuurStand(sctx, s);
    },

    ontvang(sctx, s, spelerId, b) {
      if (!s.aan || !b || b.soort !== 'raak') return;
      const doel = typeof b.doel === 'string' ? b.doel : '';
      if (!doel) return;
      if (!geldigeRaak(sctx, spelerId, doel)) return;                  // levend, niet zichzelf, dichtbij genoeg
      if (!magSlaan(s.cooldowns, spelerId, ZUIVERING.cooldown)) return; // niet sneller dan twee keer per seconde
      // Alleen het doelwit krijgt dit; zijn browser past de schade toe (health is client-side).
      sctx.zendNaar(doel, { soort: 'geraakt', doel, door: spelerId, schade: ZUIVERING.schade + (sctx.slagExtra?.(spelerId) ?? 0), van: positieVan(sctx, spelerId) });
    },

    toestand(sctx, s) {
      return { aan: s.aan, levend: s.levend, begin: s.begin, doden: s.doden };
    },

    stop(sctx, s) {
      s.aan = false;
      s.cooldowns?.clear?.();
    },
  };
}
