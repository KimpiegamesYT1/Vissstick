// Overstroming (Flood): het water stijgt laag voor laag van onderen tot de vloedhoogte van de map.
// Alleen lucht wordt water (ook in afgesloten kamers). Een laag loopt vol in vierkante tegels, één per tick
// via ctx.change: zo hoeft het licht steeds maar in een klein gebied opnieuw en hapert het niet.
// Wie met de voeten in vloedwater staat, krijgt langzaam schade; met het hoofd onder water loopt
// bovendien de luchtbalk leeg (verdrinken, zie player.js).
//
// Vloedhoogte: header.markers.vloed (later uit een markeerblok in de converter), anders `hoogte`
// (standaard y 26: de begane grond loopt helemaal onder, de eerste verdieping net niet).
// Nog niet: doorstijgen in de laatste 20 s (komt met de golven) en de boot (powerup).

import { OVERSTROMING, maakServer } from './server/overstroming.js';

export { OVERSTROMING };

// Online (plan-multiplayer.md stap 6) draait het stijgen op de server (server-deel) en krijgt elke browser de blokken
// en het waterpeil (ontvang); de schade rekent elke browser zelf uit voor de eigen speler.
export function overstroming({ hoogte } = {}) {
  return {
    id: 'overstroming',
    naam: 'Overstroming',
    soort: 'primair',
    kleur: 'blauw',
    tekst: 'Het water stijgt!',

    server: maakServer({ hoogte }),

    start(ctx, s) {
      s.level = 0;         // waterpeil (y boven de bovenste vloedlaag), van het server-deel
      s.hurt = 0;
    },

    ontvang(ctx, s, m) {
      if (!Number.isFinite(m.level)) return;
      s.level = m.level;
      const p = ctx.player();
      if (m.eind) ctx.melding?.([['OVERSTROMING! ', 'blauw'], ['Het water stijgt nog verder!', 'wit']], 3);
      if (m.stijgt && p && !p.dead && Math.abs(p.pos.y - s.level) <= OVERSTROMING.waarschuw)
        ctx.hud?.actionBar([['Het water stijgt!', 'blauw']], 1.5);
    },

    tick(ctx, s) {
      // Schade in vloedwater (niet in water dat hoger ligt, zoals een fontein).
      const p = ctx.player();
      if (p && !p.dead && p.inLiquid && p.pos.y < s.level) {
        if (++s.hurt >= OVERSTROMING.schadeElke) { s.hurt = 0; p.damage(OVERSTROMING.schade, 'overstroming'); }
      } else s.hurt = 0;
    },
  };
}
