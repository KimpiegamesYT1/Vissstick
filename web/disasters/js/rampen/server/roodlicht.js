// Rood licht, groen licht, server-deel (plan-rampen-server.md): de server beslist de wissel en de tijden, zodat iedereen
// op hetzelfde moment rood of groen ziet. Zonder Three.js. Berichten naar de browser (ontvang):
// { rood: bool, wissel: true } bij elke wissel (ook bij de start: groen); toestand() voor laatkomers: { rood, fase }.
// Of je bewoog bij rood en de schade bepaalt de browser voor de eigen speler (zie ../roodlicht.js).

import { intensiteit } from '../../intensiteit.js';

export const id = 'roodlicht';

export const ROODLICHT = {
  groen: [80, 200],     // ticks (4-10 s)
  rood: [60, 120],      // ticks (3-6 s)
  speling: 20,          // ticks aan het begin van rood waarin bewegen nog mag (1 s, zoals de wiki; 15 dec 2026, was 0,5 s)
  marge: 6,             // ticks achter elkaar bewegen voordat het schade kost (0,3 s): even uitglijden of tikken mag
  schade: 6,            // 3 hartjes
  wachtNaSchade: 20,    // ticks tussen twee keer schade
  drempel: 0.01,        // blokken per tick horizontaal (lopen ~0,1, sluipen ~0,045, wegglijden zonder invoer telt toch niet)
  drempelOmhoog: 0.05,  // blokken per tick omhoog (springen 0,42)
};

export function maakServer() {
  const wissel = (ctx, s, rood) => {
    const [a, b] = rood ? ROODLICHT.rood : ROODLICHT.groen;
    s.rood = rood;
    s.duur = a + Math.floor(ctx.random() * (b - a + 1));
    if (!rood) s.duur = Math.round(s.duur / intensiteit(ctx));   // korter groen = vaker rood; rood en de speling blijven gelijk
    s.fase = 0;
    ctx.zend({ rood, wissel: true });
  };

  return {
    start(ctx, s) { wissel(ctx, s, false); },

    tick(ctx, s) {
      if (++s.fase >= s.duur) wissel(ctx, s, !s.rood);
    },

    toestand(ctx, s) { return { rood: s.rood, fase: s.fase }; },
  };
}
