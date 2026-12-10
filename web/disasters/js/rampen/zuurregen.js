// Zuurregen (Acid Rain): zure regen valt overal waar geen dak is.
// - Wie geen dak boven zijn hoofd heeft (world.roof: hoogste blok in de kolom dat regen tegenhoudt), krijgt schade.
// - Blokken die bovenaan hun kolom liggen, lossen langzaam op: zwak materiaal (bladeren, wol, glas, hout) eerst,
//   steen en metaal houden het lang vol, onbreekbaar nooit. Water beschermt wat eronder ligt.
//
// Server-deel (server/zuurregen.js): de dosis zuur per kolom, het toeval en het weghalen van de blokken (ctx.change).
// Browser-deel (dit bestand): de regen en luchtkleur en de schade zonder dak (world.roof, dat met de blokken van de
// server meekomt). Er zijn geen berichten nodig.
//
// Zuinig met rekenwerk (zie docs/disasters/rampen.md):
// - Per tick krijgt een klein deel van de kolommen een willekeurige dosis zuur (alleen getallen optellen).
// - Blokken die op zijn, worden pas per tegel van 16×16 echt weggehaald, en hooguit één tegel per `flushElke` ticks:
//   zo wordt het licht steeds in een klein gebied herberekend en een chunk na een tijdje (bezinken) één keer herbouwd.
// - De regen zelf tekent de pagina (ctx.lucht.regen, zie js/regen.js), helemaal op de videokaart.
// Nog niet: Hard Hat (powerup).

import { ZUURREGEN, maakServer } from './server/zuurregen.js';

export { ZUURREGEN };

export function zuurregen() {
  return {
    id: 'zuurregen',
    naam: 'Zuurregen',
    soort: 'primair',
    kleur: 'groen',
    tekst: 'Zoek een dak boven je hoofd!',

    server: maakServer(),

    start(ctx, s) {
      s.hurt = 0;
      s.warn = 0;
      ctx.lucht?.regen(ZUURREGEN.kleur);
      ctx.lucht?.tint(ZUURREGEN.lucht, 0.7);
    },

    tick(ctx, s) {
      const w = ctx.world;

      // Schade zonder dak boven je hoofd.
      const p = ctx.player();
      if (s.hurt > 0) s.hurt--;   // ticks tot er weer schade kan komen
      if (!p || p.dead) return;
      const exposed = w.roofAt(Math.floor(p.pos.x), Math.floor(p.pos.z)) <= p.pos.y + 1.62;
      if (exposed) {
        if (s.hurt <= 0) { s.hurt = ZUURREGEN.schadeElke; p.damage(ZUURREGEN.schade, 'zuurregen'); }
        if (--s.warn <= 0) { s.warn = 30; ctx.hud?.actionBar([['Zuur! Zoek een dak!', 'groen']], 1.6); }
      } else s.warn = 0;
    },

    stop(ctx) {
      ctx.lucht?.regen(null);
      ctx.lucht?.tint(null);
    },
  };
}
