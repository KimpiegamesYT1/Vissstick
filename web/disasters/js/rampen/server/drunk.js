// Drunk
// Server-deel van drunk (plan-rampen-server.md): de server kiest de duur (voor iedereen gelijk) en beëindigt de ramp.
// Zonder Three.js. De visuele effecten (wiebelen, kleuren, vervormingsgolven en hallucinaties) draaien volledig in de
// browser voor de eigen levende speler: zie ../drunk.js.
// Berichten naar de browser (ontvang): { duur } bij de start (ticks), { einde: true } vlak voor het stoppen;
// toestand() voor laatkomers: { duur, nu } (ticks).

export const id = 'drunk';

export const DRUNK = {
  duur: [700, 1000],  // ticks (35-50 s), willekeurig gekozen bij de start (16 dec 2026: was 25-35 s)
  einde: 2.5,         // s dat de melding "weer nuchter" in de actiebalk blijft
};

export function maakServer() {
  return {
    start(ctx, s) {
      const [a, b] = DRUNK.duur;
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
