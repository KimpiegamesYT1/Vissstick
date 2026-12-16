// Aan de grond (Grounded), zoals bij Hypixel: "Jumping is disabled for a short period of time! While GROUNDED is active,
// jumping is disabled. Players are still able to climb up slabs as usual, use ladders, and swim. Grounded is a temporary
// disaster and will only last for a randomly selected amount of time." Einde: "GROUNDED! Jumping has been restored!"
// - Start: player.springenUit = true (player.js slaat dan de sprong vanaf de grond over). Zwemmen omhoog, ladders (ook de
//   sprong bovenaan de ladder) en automatisch opstappen op treden en halve blokken (PLAYER.step) blijven werken.
// - Tijdelijk: de wiki geeft geen getal, dus een willekeurige duur van 20-40 s (AANDEGROND.duur, in ticks), daarna stopt
//   de ramp zelf ('klaar') met de melding "AAN DE GROND! Springen werkt weer!" (rood/groen, net als de wiki).
// - Stoppen via het menu: springen werkt direct weer (de vlag gaat altijd uit in stop()), maar zonder de melding "werkt
//   weer": de manager meldt zelf al "Ramp voorbij", en de spelmaker weet dan zelf dat het uitgezet is.
// - De vlag staat op het player-object en blijft bij een respawn bewaard (spawn() raakt springenUit niet aan); de duur
//   loopt ook door als je dood bent. Als ctx.player() null is, wordt de vlag bij de volgende tick alsnog gezet.
// - Doodt zelf niet: geen doodsberichten. Zuinig: een paar getallen per tick, de actiebalk toont de resterende tijd.


import { AANDEGROND, maakServer } from './server/aandegrond.js';

export { AANDEGROND };

// De server kiest de duur en zegt wanneer het voorbij is (ontvang); de browser zet het springen uit en toont de tijd.
export function aandegrond() {
  return {
    id: 'aandegrond',
    naam: 'Aan de grond',
    soort: 'secundair',   // Hypixel: tijdelijk
    kleur: 'rood',
    tekst: 'Springen is uitgeschakeld!',

    server: maakServer(),

    start(ctx, s) {
      s.duur = Infinity;   // de server zegt hoe lang (ontvang)
      s.nu = 0;
      const p = ctx.player();
      if (p) p.springenUit = true;
      ctx.melding([['AAN DE GROND! ', 'rood'], ['Springen is uitgeschakeld!', 'geel']], 2.5);
    },

    tick(ctx, s) {
      const p = ctx.player();
      if (p && !p.springenUit) p.springenUit = true;   // speler kwam pas na de start, of een ander zette hem uit
      if (s.nu < s.duur) s.nu++;
    },

    ontvang(ctx, s, m) {
      if (m.einde) {
        ctx.melding([['AAN DE GROND! ', 'rood'], ['Springen werkt weer!', 'groen']], AANDEGROND.einde);
        ctx.hud?.message([['[Server] ', 'geel'], ['AAN DE GROND! ', 'rood'], ['Springen werkt weer!', 'groen']]);
        return;
      }
      if (Number.isFinite(m.duur)) { s.duur = m.duur; if (Number.isFinite(m.nu)) s.nu = m.nu; }
    },

    balk(ctx, s) {
      if (!Number.isFinite(s.duur)) return [['AAN DE GROND! ', 'rood'], ['Geen sprong', 'wit']];
      const rest = Math.max(0, Math.ceil((s.duur - s.nu) / 20));
      return [['AAN DE GROND! ', 'rood'], ['Geen sprong · nog ' + rest + ' s', 'wit']];
    },

    stop(ctx) {
      const p = ctx.player();
      if (p) p.springenUit = false;
    },
  };
}
