// Brekende grond (Fragile Ground), zoals bij Hypixel: "blocks the player stands on will slowly crumble and break.
// If a player stands on a block, it will go through three stages of cracking, playing a sound and displaying a crack
// texture, before breaking completely." Blijft tot het einde van het potje.
// - Het blok waar je op staat (één tegelijk: onder je midden, of op een rand het dichtstbijzijnde; tapijt telt ook)
//   krijgt barst 1 → 2 → 3 en valt dan weg, ook als je er al af bent (net als De vloer is lava).
// - Een plant of iets anders zonder vorm erbovenop gaat mee (anders zweeft hij).
// - Onbreekbare blokken, lucht, vloeistoffen en planten breken niet.
// - Geen eigen schade: je valt (valschade doet de speler zelf).
//
// Zuinig met rekenwerk (zie docs/disasters/rampen.md):
// - De barsten tekent de videokaart (world.markeerBlok met MARK.barst, dezelfde textuur als De vloer is lava),
//   hooguit één upload per tick en alleen als er iets veranderde.
// - Alle blokken die in één tick breken, gaan samen in één ctx.change.

import { blokOnderVoeten, veranderbaar, MARK } from './voeten.js';

export const BREKENDEGROND = {
  perStap: 15,          // ticks per barststap (0,75 s): na 2,25 s is het blok weg ("slowly crumble")
  bezinken: 0,          // ms: de chunk meteen herbouwen, anders zie je het gat te laat
};

export function brekendegrond() {
  return {
    id: 'brekendegrond',
    naam: 'Brekende grond',
    soort: 'primair',     // Hypixel: "persistent", tot het einde van het potje
    kleur: 'paars',
    tekst: 'De grond barst onder je voeten!',

    start(ctx, s) {
      const w = ctx.world;
      s.blokken = new Map();    // blokindex -> { x, y, z, id, t } (t = ticks sinds je erop stapte)
      s.kan = veranderbaar(w);  // wat kan breken
      w.blokMarkering.aan();
    },

    tick(ctx, s) {
      const w = ctx.world, P = BREKENDEGROND.perStap;
      const p = ctx.player();
      if (p && !p.dead && p.onGround) {
        const b = blokOnderVoeten(w, p);
        if (b && !s.blokken.has(b.i) && s.kan[b.id]) {
          s.blokken.set(b.i, { x: b.x, y: b.y, z: b.z, id: b.id, t: 0 });
          w.markeerBlok(b.x, b.y, b.z, 0, MARK.barst);
        }
      }

      const lijst = [];
      for (const [i, b] of s.blokken) {
        b.t++;
        if (b.t % P !== 0) continue;
        const stap = b.t / P;
        if (stap < 3) { w.markeerBlok(b.x, b.y, b.z, stap, MARK.barst); continue; }
        s.blokken.delete(i);
        w.markeerBlok(b.x, b.y, b.z, -1, MARK.barst);
        if (w.blocks[i] !== b.id) continue;   // intussen al iets anders (andere ramp)
        ctx.effecten?.kruimels(b.x, b.y, b.z);
        lijst.push([b.x, b.y, b.z, 0]);
        // Iets zonder vorm erbovenop (bloem, gras) valt mee weg.
        const boven = w.getBlock(b.x, b.y + 1, b.z);
        if (boven && !w.info[boven].boxes.length && !w.info[boven].water) lijst.push([b.x, b.y + 1, b.z, 0]);
      }
      if (lijst.length) ctx.change(lijst, { settle: BREKENDEGROND.bezinken });
      w.blokMarkering.bijwerken();
    },

    // Blokken die nog aan het barsten zijn, blijven heel (zonder barst). Wat weg is, blijft weg.
    stop(ctx, s) {
      const w = ctx.world;
      for (const b of s.blokken.values()) w.markeerBlok(b.x, b.y, b.z, -1, MARK.barst);
      w.blokMarkering.bijwerken();
      w.blokMarkering.uit();
    },
  };
}
