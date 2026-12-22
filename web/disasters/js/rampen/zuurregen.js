// Zuurregen (Acid Rain): zure regen valt overal waar geen dak is.
// - Wie geen dak boven zijn hoofd heeft (world.roof: hoogste blok in de kolom dat regen tegenhoudt), krijgt schade.
// - Blokken die bovenaan hun kolom liggen, lossen langzaam op: zwak materiaal (bladeren, wol, glas, hout) eerst,
//   steen en metaal houden het lang vol, onbreekbaar nooit. Water beschermt wat eronder ligt.
//
// Server-deel (server/zuurregen.js): de dosis zuur per kolom, het toeval en het weghalen van de blokken (ctx.change).
// Browser-deel (dit bestand): de regen en luchtkleur, de schade zonder dak (world.roof, dat met de blokken van de
// server meekomt) en de barsten voor het breken ({ m: [kode, …] }, net als Brekende grond).
//
// Zuinig met rekenwerk (zie docs/disasters/rampen.md):
// - Per tick krijgt een klein deel van de kolommen een willekeurige dosis zuur (alleen getallen optellen).
// - Een blok barst eerst 3 stappen (0,9 s) en wordt daarna pas per tegel van 16×16 weggehaald, hooguit één tegel per
//   `flushElke` ticks: zo wordt het licht steeds in een klein gebied herberekend en een chunk na een tijdje (bezinken)
//   één keer herbouwd.
// - De regen zelf tekent de pagina (ctx.lucht.regen, zie js/regen.js), helemaal op de videokaart.
// Nog niet: Hard Hat (powerup).

import { MARK, leesKode } from './voeten.js';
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
      s.aan = new Set();   // blokindexen die nu barsten (om bij het stoppen op te ruimen)
      ctx.world.blokMarkering.aan();
      ctx.lucht?.regen(ZUURREGEN.kleur);
      ctx.lucht?.tint(ZUURREGEN.lucht, 0.7);
    },

    // Van het server-deel: barst 1..3, of 4 = breekt nu (kruimels, daarna weg).
    ontvang(ctx, s, bericht) {
      const w = ctx.world, [sx, , sz] = w.size;
      if (!Array.isArray(bericht.m)) return;
      const p = ctx.player?.();
      const px = p && !p.dead ? p.pos?.x : NaN, pz = p && !p.dead ? p.pos?.z : NaN;
      for (const v of bericht.m) {
        const [i, kode] = leesKode(v);
        const x = i % sx, z = Math.floor(i / sx) % sz, y = Math.floor(i / (sx * sz));
        if (kode === 0 || kode === 4) {
          s.aan.delete(i);
          w.markeerBlok(x, y, z, -1, MARK.barst);
          if (kode === 4) ctx.effecten?.kruimels(x, y, z);   // het blok staat er nog (de wijziging komt erna)
          if (kode === 4) ctx.effecten?.klank?.los('sis', x + 0.5, y + 1, z + 0.5);
          if (kode === 4) ctx.effecten?.vonken?.(x + 0.5, y + 0.9, z + 0.5, 6, 0x8cff3a);   // sissend zuur
        } else {
          s.aan.add(i);
          w.markeerBlok(x, y, z, kode - 1, MARK.barst);
          // Dichtbij meteen een stukje zien vallen: zo valt de barst ook op als de bloktextuur donker is.
          if (kode === 1 && Math.hypot(x + 0.5 - px, z + 0.5 - pz) <= ZUURREGEN.kruimelBereik) ctx.effecten?.kruimels(x, y, z, 1);
        }
      }
    },

    tick(ctx, s) {
      const w = ctx.world;
      w.blokMarkering.bijwerken();

      // Opspattend zuur op de daken om je heen (alleen beeld).
      const eigen = ctx.player(), fx = ctx.effecten;
      if (eigen && fx?.spetters) {
        const [sx, , sz] = w.size;
        for (let k = 0; k < 4; k++) {
          const x = Math.floor(eigen.pos.x + (Math.random() - 0.5) * 30), z = Math.floor(eigen.pos.z + (Math.random() - 0.5) * 30);
          const top = x >= 0 && z >= 0 && x < sx && z < sz ? w.roof?.[z * sx + x] : 0;
          if (top) fx.spetters(x + 0.5, top + 0.1, z + 0.5, 2, 0x86ff2e);
        }
      }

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

    stop(ctx, s) {
      const w = ctx.world, [sx, , sz] = w.size;
      for (const i of s.aan) w.markeerBlok(i % sx, Math.floor(i / (sx * sz)), Math.floor(i / sx) % sz, -1, MARK.barst);
      w.blokMarkering.bijwerken();
      w.blokMarkering.uit();
      s.aan.clear();
      ctx.lucht?.regen(null);
      ctx.lucht?.tint(null);
    },
  };
}
