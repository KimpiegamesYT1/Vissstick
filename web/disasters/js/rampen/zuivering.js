// Zuivering (Purge), zoals bij Hypixel: "PvP is enabled until half of the players are dead. If more than half of the
// players are alive at the end of the game, everyone dies." Bij een oneven aantal spelers telt de helft naar beneden
// (onderzoek.md 4b): 5 spelers -> 2 doden, 3 spelers -> 1 dode.
//
// Wat de browser doet:
// - PvP aanmelden bij de gedeelde hulp (js/pvp.js): de AANVALLER ziet de treffer en meldt hem aan de server
//   ({ soort: 'raak', doel }). De server controleert afstand/levend/cooldown (rampen/pvp-hulp.js) en stuurt de schade
//   alleen naar de browser van het DOELWIT. Die past de schade toe (6 = 3 hartjes), met een zetje weg van de aanvaller
//   en rode vonken (pvpTreffer), en meldt de dood zelf via het bestaande 'dood'-bericht; de server telt daarna de levenden.
// - De server bepaalt wanneer PvP voorbij is (genoeg doden, of minder dan 2 spelers) en stuurt de stand
//   { aan, levend, begin, doden }. De browser toont "nog X doden" in de actiebalk en stopt bij 'klaar'.
// - HUD: de manager toont de titel (naam/tekst/kleur hieronder); de actiebalk toont de stand. Zodra PvP voorbij is,
//   meldt de browser "ZUIVERING! PvP is voorbij" (blijft even staan, ook als de ramp daarna stopt).
// - Eindigt het potje terwijl de drempel niet gehaald is, dan doodt de server iedereen via de bijEinde-haak; dat
//   gebeurt op de server, niet hier.
//
// Geen Three.js nodig: alleen de PvP-detectie, de eigen schade en de HUD. In de oefenmodus is er geen ctx.andere, dus
// pvp.tick() vindt nooit een doelwit; met één speler stopt de ramp meteen (geen PvP).

import { ZUIVERING, maakServer } from './server/zuivering.js';
import { pvpTreffer } from '../pvp.js';

export { ZUIVERING };

const drempel = begin => Math.floor(begin / 2);

export function zuivering() {
  return {
    id: 'zuivering',
    naam: 'Zuivering',
    soort: 'secundair',   // Hypixel: voorwaardelijk, tot de helft van de spelers dood is
    kleur: 'rood',
    tekst: 'PvP staat aan! Sla elkaar!',

    server: maakServer(),

    start(ctx, s) {
      s.aan = true;
      s.begin = 0;
      s.levend = 0;
      s.doden = 0;
      s.pvpUit = false;   // de melding "PvP is voorbij" maar één keer
      // Alleen de detectie: de server controleert en stuurt de schade naar het doelwit.
      ctx.pvp?.registreer('zuivering', (doel, c) => c.naarServer('zuivering', { soort: 'raak', doel }));
    },

    tick(ctx, s) {
      if (!s.aan) return 'klaar';   // de server zei dat PvP voorbij is (de manager ruimt de ramp op)
    },

    ontvang(ctx, s, m) {
      if (!m || typeof m !== 'object') return;
      if (Number.isFinite(m.begin)) s.begin = m.begin;
      if (Number.isFinite(m.levend)) s.levend = m.levend;
      if (Number.isFinite(m.doden)) s.doden = m.doden;
      if (m.aan === false && s.aan) {
        s.aan = false;
        if (s.begin >= 2 && !s.pvpUit) {   // bij 0/1 speler was er nooit PvP: geen "voorbij"-melding
          s.pvpUit = true;
          ctx.melding([['ZUIVERING! ', 'rood'], ['PvP is voorbij', 'wit']], 2);
          ctx.hud?.message([['[Server] ', 'geel'], ['Zuivering: ', 'rood'], ['PvP is voorbij', 'grijs']]);
        }
      }
      if (m.aan === true) s.aan = true;
      // De server stuurt dit alleen naar het doelwit; toch checken we ons eigen id.
      if (m.soort === 'geraakt' && s.aan && m.doel === ctx.ikId?.()) {
        pvpTreffer(ctx, ZUIVERING.schade, { van: m.van, oorzaak: 'zuivering' });
      }
    },

    balk(ctx, s) {
      if (!s.aan) return [['ZUIVERING! ', 'rood'], ['PvP is voorbij', 'grijs']];
      const nog = Math.max(0, drempel(s.begin) - s.doden);
      return [['ZUIVERING! ', 'rood'], ['PvP staat aan · nog ' + nog + ' doden', 'wit']];
    },

    stop(ctx) {
      ctx.pvp?.weg('zuivering');
    },
  };
}

// Voorgestelde doodsberichten voor de DOOD-tabel in disasters.html (oorzaak 'zuivering'):
// 'werd uitgeschakeld tijdens de Zuivering' / 'verloor het gevecht in de Zuivering' /
// 'dacht dat de Zuivering een rustige ramp was'.
