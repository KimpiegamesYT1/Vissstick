// Aan de grond, server-deel (plan-rampen-server.md): de server kiest de duur (voor iedereen gelijk) en beëindigt de ramp.
// Zonder Three.js. Berichten naar de browser (ontvang): { duur } bij de start, { einde: true } vlak voor het stoppen;
// toestand() voor laatkomers: { duur, nu }. Het uitzetten van het springen zelf doet de browser (zie ../aandegrond.js).

export const id = 'aandegrond';

export const AANDEGROND = {
  duur: [400, 800],     // ticks (20-40 s), willekeurig gekozen bij de start
  einde: 3,             // s dat de melding "springen werkt weer" in de actiebalk blijft
};

export function maakServer() {
  return {
    start(ctx, s) {
      const [a, b] = AANDEGROND.duur;
      s.duur = a + Math.floor(ctx.random() * (b - a + 1));
      s.nu = 0;
      ctx.zend({ duur: s.duur });
    },

    tick(ctx, s) {
      if (++s.nu < s.duur) return;
      ctx.zend({ einde: true });
      return 'klaar';
    },

    toestand(ctx, s) { return { duur: s.duur, nu: s.nu }; },
  };
}
