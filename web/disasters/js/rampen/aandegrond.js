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

export const AANDEGROND = {
  duur: [400, 800],     // ticks (20-40 s), willekeurig gekozen bij de start
  einde: 3,             // s dat de melding "springen werkt weer" in de actiebalk blijft
};

const tussen = ([a, b]) => a + Math.floor(Math.random() * (b - a + 1));

export function aandegrond() {
  return {
    id: 'aandegrond',
    naam: 'Aan de grond',
    soort: 'secundair',   // Hypixel: tijdelijk
    kleur: 'rood',
    tekst: 'Springen is uitgeschakeld!',

    start(ctx, s) {
      s.duur = tussen(AANDEGROND.duur);
      s.nu = 0;
      const p = ctx.player();
      if (p) p.springenUit = true;
      ctx.melding([['AAN DE GROND! ', 'rood'], ['Springen is uitgeschakeld!', 'geel']], 2.5);
    },

    tick(ctx, s) {
      const p = ctx.player();
      if (p && !p.springenUit) p.springenUit = true;   // speler kwam pas na de start, of een ander zette hem uit
      if (++s.nu < s.duur) return;
      ctx.melding([['AAN DE GROND! ', 'rood'], ['Springen werkt weer!', 'groen']], AANDEGROND.einde);
      ctx.hud?.message([['AAN DE GROND! ', 'rood'], ['Springen werkt weer!', 'groen']]);
      return 'klaar';
    },

    balk(ctx, s) {
      const rest = Math.ceil((s.duur - s.nu) / 20);
      return [['AAN DE GROND! ', 'rood'], ['Geen sprong · nog ' + rest + ' s', 'wit']];
    },

    stop(ctx) {
      const p = ctx.player();
      if (p) p.springenUit = false;
    },
  };
}
