// Vissstick zegt, server-deel (plan-rampen-server.md): de server kiest de opdrachten, of ze met "Vissstick zegt:" beginnen
// en wanneer ze komen, zodat iedereen dezelfde opdracht tegelijk krijgt. Zonder Three.js. Berichten naar de browser
// (ontvang): { soort, zegt } een nieuwe opdracht; { einde: true } de tijd is om; toestand() voor laatkomers:
// { soort, zegt, rest } (of null tussen twee opdrachten). Of je de opdracht deed en de schade bepaalt de browser voor
// de eigen speler (zie ../vissstickzegt.js). Een opdracht duurt voor iedereen even lang; wie hem eerder doet wacht op de volgende.

import { intensiteit } from '../../intensiteit.js';

export const id = 'vissstickzegt';

export const VISSSTICKZEGT = {
  tijd: 100,            // ticks (5 s) om een opdracht te doen
  pauze: [60, 120],     // ticks tussen twee opdrachten (3-6 s, na afloop van de vorige)
  speling: 60,          // ticks rust na de start en na een respawn
  kansZegt: 0.7,        // kans dat een opdracht met "Vissstick zegt:" begint
  schade: 4,            // hp = 2 hartjes
  kijkHoek: 0.6,        // radialen onder/boven de horizon waarbij een klik als omlaag/omhoog telt (±34 graden)
  rondje: Math.PI * 2,  // opgetelde yaw-verandering voor een rondje
  uitslag: 1.5,         // s dat de uitslag in de actiebalk blijft
};

export const SOORTEN = ['omlaag', 'omhoog', 'spring', 'sluip', 'draai'];

export function maakServer() {
  return {
    start(ctx, s) {
      s.opdracht = null;    // { soort, zegt, rest }
      s.pauze = VISSSTICKZEGT.speling;
      s.laatste = '';
    },

    tick(ctx, s) {
      const o = s.opdracht;
      if (o) {
        if (--o.rest > 0) return;
        s.opdracht = null;
        s.pauze = Math.round((VISSSTICKZEGT.pauze[0] + Math.floor(ctx.random() * (VISSSTICKZEGT.pauze[1] - VISSSTICKZEGT.pauze[0] + 1))) / intensiteit(ctx));
        ctx.zend({ einde: true });
      } else if (--s.pauze <= 0) {
        let soort;
        do soort = SOORTEN[Math.floor(ctx.random() * SOORTEN.length)]; while (soort === s.laatste);
        s.laatste = soort;
        s.opdracht = { soort, zegt: ctx.random() < VISSSTICKZEGT.kansZegt, rest: VISSSTICKZEGT.tijd };
        ctx.zend({ soort, zegt: s.opdracht.zegt });
      }
    },

    toestand(ctx, s) {
      const o = s.opdracht;
      return o ? { soort: o.soort, zegt: o.zegt, rest: o.rest } : null;
    },
  };
}
