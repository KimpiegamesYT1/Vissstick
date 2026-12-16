// Gravity Shift
// Server-deel van gravityshift (plan-rampen-server.md): de server kiest de duur (voor iedereen gelijk) en beëindigt
// de ramp. Zonder Three.js. De eigenlijke ramp (zweven met omgedraaide hoogtebesturing en HUD) draait in de browser
// voor de eigen levende speler: zie ../gravityshift.js.
// Berichten naar de browser (ontvang): { duur } bij de start (ticks), { einde: true } vlak voor het stoppen;
// toestand() voor laatkomers: { duur, nu } (ticks).

export const id = 'gravityshift';

export const GRAVITYSHIFT = {
  duur: [500, 700],   // ticks (25-35 s), willekeurig gekozen bij de start (net als Drunk, dat ook maar tijdelijk is)
  melding: 4,         // s dat de startmelding/melding in de actiebalk blijft
  einde: 2.5,         // s dat de melding "zwaartekracht is terug" in de actiebalk blijft
};

export function maakServer() {
  return {
    start(ctx, s) {
      const [a, b] = GRAVITYSHIFT.duur;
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

    stop(ctx, s) { s.duur = 0; s.nu = 0; },
  };
}
