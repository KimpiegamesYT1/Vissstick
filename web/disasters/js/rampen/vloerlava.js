// De vloer is lava (The Floor is Lava), zoals bij Hypixel: "blocks the player stands on will turn to lava over time.
// Upon first stepping on a block, it will quickly change from yellow wool to orange wool to red wool, then convert to a
// lava source which does not flow". Naast water wordt het obsidiaan. Tijdelijk: duurt één golf.
// - Alle blokken waar je op staat (onder je midden en onder de hoeken van je kader; op een rand dus twee, op een
//   hoekpunt vier) beginnen te kleuren en lopen daarna door tot lava, ook als je er al af bent. Zo kun je niet op de
//   rand van een blok blijven staan terwijl alleen het blok onder je midden lava wordt.
// - Grenst het blok aan water (opzij, erboven of eronder), dan wordt het obsidiaan in plaats van lava.
// - Onbreekbare blokken (en dus obsidiaan) veranderen niet; lucht, water, lava en planten ook niet.
// - Lava stroomt niet. Schade en brand doet de speler zelf (player.js: in lava 2 hartjes per 0,5 s, daarna 10 s
//   in brand, water blust).
//
// Server-deel (server/vloerlava.js): kijkt onder de voeten van elke levende speler (pos.grond), telt de tijd per blok en
// zet het om in lava of obsidiaan (ctx.change). Browser-deel (hier): krijgt { m: [kode, …] } (blokindex × 8 + 0 weg |
// 1..3 kleur geel/oranje/rood) en kleurt met world.markeerBlok; de lava-schade rekent player.js. Markeringen zijn één blok
// per kolom: staan twee spelers in dezelfde kolom op verschillende hoogte, dan wint het laatst gemelde blok in beeld
// (de lava zelf komt gewoon voor beide).
//
// Zuinig met rekenwerk (zie docs/disasters/rampen.md):
// - De kleuren doet de videokaart (world.markeerBlok: een kleine textuur met per kolom één blok, in alle blokshaders),
//   hooguit één upload per tick en alleen als er iets veranderde. Er verandert dus niets aan de blokken tot de lava.
// - Alle blokken die in één tick lava worden, gaan samen in één ctx.change (op de server).

import { MARK, leesKode } from './voeten.js';
import { VLOERLAVA, maakServer } from './server/vloerlava.js';

export { VLOERLAVA };

export function vloerlava() {
  return {
    id: 'vloerlava',
    naam: 'De vloer is lava',
    soort: 'primair',     // Hypixel: tijdelijk, tot het einde van de golf
    kleur: 'oranje',
    tekst: 'Blokken waar je op staat worden lava!',

    server: maakServer(),

    start(ctx, s) {
      s.aan = new Set();    // blokindexen die nu gekleurd zijn (om bij het stoppen op te ruimen)
      s.heet = new Int32Array(48).fill(-1); s.nHeet = 0;   // laatst omgezette blokken (voor sintels en gloed)
      ctx.world.blokMarkering.aan();
      ctx.effecten?.sfeer?.('vloerlava', 'sintel', 0.45);
    },

    ontvang(ctx, s, bericht) {
      const w = ctx.world, [sx, , sz] = w.size;
      if (!Array.isArray(bericht.m)) return;
      for (const v of bericht.m) {
        const [i, kode] = leesKode(v);
        const x = i % sx, z = Math.floor(i / sx) % sz, y = Math.floor(i / (sx * sz));
        if (kode === 0) {
          s.aan.delete(i); w.markeerBlok(x, y, z, -1, MARK.kleur);
          s.heet[s.nHeet++ % s.heet.length] = i;
          ctx.effecten?.spetters?.(x + 0.5, y + 1, z + 0.5, 6, 0xff7a1a);   // opspattende lava
          ctx.effecten?.flits?.(x + 0.5, y + 1.3, z + 0.5, 2.6, 0xffa010, 0.6, 0.8);
        }
        else { s.aan.add(i); w.markeerBlok(x, y, z, kode - 1, MARK.kleur); }
      }
    },

    tick(ctx, s) {
      ctx.world.blokMarkering.bijwerken();
      // Sintels uit de blokken die aan het opwarmen zijn (alleen beeld, hooguit een paar per tick).
      const fx = ctx.effecten;
      if (!fx?.vonken) return;
      const [sx, , sz] = ctx.world.size, kans = Math.min(1, 4 / (s.aan.size || 1));
      const n = Math.min(s.nHeet, s.heet.length);
      for (let k = 0; k < 3 && n; k++) {
        const i = s.heet[Math.floor(Math.random() * n)];
        const x = (i % sx) + 0.5, y = Math.floor(i / (sx * sz)) + 1, z = (Math.floor(i / sx) % sz) + 0.5;
        fx.decoVonk?.(x + (Math.random() - 0.5) * 0.8, y, z + (Math.random() - 0.5) * 0.8, 0, 1.5 + Math.random() * 2, 0, 1.2, 0.18, k ? 0xff6a14 : 0xffd23a);
        if (k === 0) fx.flits?.(x, y + 0.2, z, 2.2, 0xff8008, 0.5, 0.55);
      }
      for (const i of s.aan) if (Math.random() < kans) fx.vonken((i % sx) + 0.5, Math.floor(i / (sx * sz)) + 1, (Math.floor(i / sx) % sz) + 0.5, 1, 0xff6a14);
    },

    // Blokken die nog aan het kleuren zijn, blijven zoals ze waren; de lava blijft liggen.
    stop(ctx, s) {
      const w = ctx.world, [sx, , sz] = w.size;
      for (const i of s.aan) w.markeerBlok(i % sx, Math.floor(i / (sx * sz)), Math.floor(i / sx) % sz, -1, MARK.kleur);
      w.blokMarkering.bijwerken();
      w.blokMarkering.uit();
      ctx.effecten?.sfeer?.('vloerlava', null);
    },
  };
}
