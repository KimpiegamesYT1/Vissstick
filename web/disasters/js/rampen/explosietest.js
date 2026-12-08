// Explosietest: geen echte ramp, alleen om explosies en wegslingeren te testen (?test=explosies).
// Elke paar seconden een knal op het oppervlak, op een paar blokken van de speler.

import { explodeer } from '../explosie.js';

export function explosietest({ elke = 2.5, afstand = [2, 8] } = {}) {
  return {
    id: 'explosietest',
    naam: 'Explosietest',
    kleur: 'oranje',
    tekst: 'Test: knallen rond de speler',

    start(ctx, s) { s.wacht = 20; },

    tick(ctx, s) {
      if (--s.wacht > 0) return;
      s.wacht = Math.round(elke * ctx.tps);
      const p = ctx.player();
      if (!p || p.dead) return;
      const w = ctx.world;
      const hoek = Math.random() * Math.PI * 2;
      const r = afstand[0] + Math.random() * (afstand[1] - afstand[0]);
      const x = Math.floor(p.pos.x + Math.cos(hoek) * r), z = Math.floor(p.pos.z + Math.sin(hoek) * r);
      const dak = w.roofAt(x, z);
      if (!dak) return;
      // Op het dak, maar niet hoog boven de speler (anders knalt het op een dak ver boven je hoofd).
      const y = Math.min(dak, Math.floor(p.pos.y) + 2);
      explodeer(ctx, x + 0.5, y + 0.5, z + 0.5);
    },
  };
}
