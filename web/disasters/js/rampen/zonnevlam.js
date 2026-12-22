// Zonnevlam (Solar Flare): wie onder de open hemel staat, vliegt in brand tot hij dekking vindt; blokken die
// bovenaan hun kolom liggen, gaan af en toe kapot.
// - Speler: geen dak boven je hoofd (world.roof, zoals Zuurregen) = in de zon: je blijft in brand (player.ontsteek,
//   water blust) en krijgt elke seconde een half hartje extra.
// - Blokken: alleen het bovenste blok van een kolom. Alles wat breekbaar is, gaat uiteindelijk kapot, naar sterkte
//   (zwak eerst, steen en metaal heel traag, onbreekbaar en vloeistof nooit); brandbare blokken (material.brandbaar:
//   hout, wol, bladeren, planten) zijn `brandbaarSneller` keer zo snel aan de beurt en vliegen dan in brand (gedeeld
//   vuur, js/vuurlogica.js): ze branden op, het vuur spreidt uit, en wie in de vlammen staat brandt mee.
//
// Wat draait waar (plan-rampen-server.md):
// - Server-deel (server/zonnevlam.js): de zon op de kolommen (toeval), blokken weghalen, brandbare blokken aansteken.
// - Browser-deel (hier): de tint, rook rond de eigen speler, en de eigen speler in de zon (in brand, schade, HUD).
// Berichten van het server-deel (zend):
//   { kruimels: [blokindex, …] }   vlak voordat een tegel weggaat (hooguit 12, ±100 bytes, hooguit 5× per seconde)
//   toestand(): { vuur } voor wie later binnenkomt. Het vuur zelf: js/vuurlogica.js (server) en js/vuur.js (beeld).
//
// Zuinig met rekenwerk (Hypixel zette deze ramp uit om de FPS, zie docs/disasters/rampen.md):
// - Per tick maar `kolommen` willekeurige kolommen, alleen getallen optellen: geen zichtlijnen, geen allocaties.
// - Blokken die op zijn, worden pas per tegel van 16×16 echt weggehaald (zoals Zuurregen), hooguit één tegel per
//   `flushElke` ticks, en chunks bezinken. Net voor het weghalen komen er nog wat kruimels uit het blok.
// - De kleur van de lucht is alleen een tint; er zijn geen lampen of extra tekenwerk.

import { ZONNEVLAM, maakServer, zonSnel } from './server/zonnevlam.js';

export { ZONNEVLAM };

export function zonnevlam() {
  return {
    id: 'zonnevlam',
    naam: 'Zonnevlam',
    soort: 'primair',
    kleur: 'oranje',
    tekst: 'Zoek schaduw!',

    server: maakServer(),

    start(ctx, s) {
      s.snel = zonSnel(ctx.world);
      s.hurt = 0;
      s.warn = 0;
      ctx.lucht?.tint(ZONNEVLAM.tint, ZONNEVLAM.tintMate);
      ctx.lucht?.zonnevlam?.(1);
      ctx.effecten?.sfeer?.('zonnevlam', 'hitte', 0.8);
      s.uitbarsting = 20;
    },

    ontvang(ctx, s, b) {
      if (b.vuur) ctx.vuur?.zetAlles?.(b.vuur);
      const fx = ctx.effecten;
      if (fx && Array.isArray(b.kruimels)) {
        const w = ctx.world, [sx, , sz] = w.size, sxz = sx * sz;
        for (const i of b.kruimels) {
          if (!(i >= 0 && i < w.blocks.length)) continue;
          const y = (i / sxz) | 0, rest = i - y * sxz, z = (rest / sx) | 0;
          fx.kruimels(rest - z * sx, y, z, ZONNEVLAM.kruimels);
        }
      }
    },

    tick(ctx, s) {
      const w = ctx.world;
      const [sx, , sz] = w.size;
      const area = sx * sz;
      const blocks = w.blocks, roof = w.roof;

      // Speler: hoofd of midden in de zon = in brand plus extra schade.
      const p = ctx.player();
      if (s.hurt > 0) s.hurt--;
      if (!p || p.dead) { ctx.hud?.zon?.(false); return; }

      // Rond de speler: brandbare blokken in de zon roken en vlammen een beetje (alleen beeld), zodat je de
      // Zonnevlam ziet waar je ook loopt of kijkt. Rook die verder weg is zou je toch niet zien.
      const fx = ctx.effecten;
      if (fx) {
        const R = ZONNEVLAM.rookRond;
        for (let k = 0; k < ZONNEVLAM.rookPerTick; k++) {
          const x = Math.floor(p.pos.x + (Math.random() * 2 - 1) * R), z = Math.floor(p.pos.z + (Math.random() * 2 - 1) * R);
          if (x < 0 || z < 0 || x >= sx || z >= sz) continue;
          const c = z * sx + x, top = roof[c];
          if (!top || s.snel[blocks[(top - 1) * area + c]] === 1) continue;   // alleen brandbaar
          fx.rookje(x + 0.5, top, z + 0.5);
          fx.vonken?.(x + 0.5, top, z + 0.5, 2, ZONNEVLAM.vlamKleur);
        }
        // Af en toe een vlammenfontein ergens in de zon, wat verder weg (alleen beeld).
        if (fx.sintelregen && --s.uitbarsting <= 0) {
          s.uitbarsting = 8 + Math.floor(Math.random() * 12);
          const a = Math.random() * 6.2832, d = 8 + Math.random() * 16;
          const x = Math.floor(p.pos.x + Math.cos(a) * d), z = Math.floor(p.pos.z + Math.sin(a) * d);
          const top = x >= 0 && z >= 0 && x < sx && z < sz ? roof[z * sx + x] : 0;
          if (top) {
            fx.flits(x + 0.5, top + 2, z + 0.5, 9, 0xff8a08, 0.9, 0.85, 13);
            fx.vuurzuil?.(x + 0.5, top, z + 0.5, 9);
            fx.sintelregen(x + 0.5, top + 0.3, z + 0.5, 30, 12);
          }
        }
      }

      const inZon = w.roofAt(Math.floor(p.pos.x), Math.floor(p.pos.z)) <= p.pos.y + 1.62;
      ctx.hud?.zon?.(inZon);
      if (inZon) {
        p.ontsteek(ZONNEVLAM.brand * ctx.tps, 'zonnevlam');
        if (s.hurt <= 0) { s.hurt = ZONNEVLAM.schadeElke; p.damage(ZONNEVLAM.schade, 'zonnevlam'); }
        if (--s.warn <= 0) { s.warn = 30; ctx.hud?.actionBar([['ZONNEVLAM! Zoek schaduw!', 'oranje']], 1.6); }
      } else s.warn = 0;
    },

    stop(ctx) {
      ctx.lucht?.tint(null);
      ctx.lucht?.zonnevlam?.(0);
      ctx.effecten?.sfeer?.('zonnevlam', null);
      ctx.hud?.zon?.(false);
    },
  };
}
