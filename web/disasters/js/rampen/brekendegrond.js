// Brekende grond (Fragile Ground), zoals bij Hypixel: "blocks the player stands on will slowly crumble and break.
// If a player stands on a block, it will go through three stages of cracking, playing a sound and displaying a crack
// texture, before breaking completely." Blijft tot het einde van het potje.
// - De blokken waar je op staat (onder je midden en onder de hoeken van je kader: op een rand twee, op een hoekpunt
//   vier; tapijt telt ook) krijgen barst 1 → 2 → 3 en vallen dan weg, ook als je er al af bent (net als De vloer is lava).
// - Een plant of iets anders zonder vorm erbovenop gaat mee (anders zweeft hij).
// - Onbreekbare blokken, lucht, vloeistoffen en planten breken niet.
// - Geen eigen schade: je valt (valschade doet de speler zelf).
//
// Server-deel (server/brekendegrond.js): kijkt onder de voeten van elke levende speler (pos.grond) naar alle blokken
// die hem dragen, telt de tijd per blok en haalt het weg (ctx.change). Browser-deel (hier): krijgt { m: [kode, …] }
// (blokindex × 8 + 0 weg | 1..3 barst | 4 breekt nu) en tekent de barsten met world.markeerBlok en de kruimels.
// Markeringen zijn één blok per kolom: staan twee spelers in dezelfde kolom op verschillende hoogte, dan wint het
// laatst gemelde blok in beeld (het breken zelf komt gewoon voor beide).
//
// Zuinig met rekenwerk (zie docs/disasters/rampen.md):
// - De barsten tekent de videokaart (world.markeerBlok met MARK.barst, dezelfde textuur als De vloer is lava),
//   hooguit één upload per tick en alleen als er iets veranderde.
// - Alle blokken die in één tick breken, gaan samen in één ctx.change (op de server).

import { MARK, leesKode } from './voeten.js';
import { BREKENDEGROND, maakServer } from './server/brekendegrond.js';

export { BREKENDEGROND };

export function brekendegrond() {
  return {
    id: 'brekendegrond',
    naam: 'Brekende grond',
    soort: 'primair',     // Hypixel: "persistent", tot het einde van het potje
    kleur: 'paars',
    tekst: 'De grond barst onder je voeten!',

    server: maakServer(),

    start(ctx, s) {
      s.aan = new Set();    // blokindexen die nu een barst hebben (om bij het stoppen op te ruimen)
      ctx.world.blokMarkering.aan();
    },

    ontvang(ctx, s, bericht) {
      const w = ctx.world, [sx, , sz] = w.size;
      if (!Array.isArray(bericht.m)) return;
      for (const v of bericht.m) {
        const [i, kode] = leesKode(v);
        const x = i % sx, z = Math.floor(i / sx) % sz, y = Math.floor(i / (sx * sz));
        if (kode === 0 || kode === 4) {
          s.aan.delete(i);
          w.markeerBlok(x, y, z, -1, MARK.barst);
          if (kode === 4) ctx.effecten?.kruimels(x, y, z);   // het blok staat er nog (de wijziging komt erna)
        } else { s.aan.add(i); w.markeerBlok(x, y, z, kode - 1, MARK.barst); }
      }
    },

    tick(ctx) { ctx.world.blokMarkering.bijwerken(); },

    // Blokken die nog aan het barsten zijn, blijven heel (zonder barst). Wat weg is, blijft weg.
    stop(ctx, s) {
      const w = ctx.world, [sx, , sz] = w.size;
      for (const i of s.aan) w.markeerBlok(i % sx, Math.floor(i / (sx * sz)), Math.floor(i / sx) % sz, -1, MARK.barst);
      w.blokMarkering.bijwerken();
      w.blokMarkering.uit();
    },
  };
}
