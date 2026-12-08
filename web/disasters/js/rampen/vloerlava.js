// De vloer is lava (The Floor is Lava), zoals bij Hypixel: "blocks the player stands on will turn to lava over time.
// Upon first stepping on a block, it will quickly change from yellow wool to orange wool to red wool, then convert to a
// lava source which does not flow". Naast water wordt het obsidiaan. Tijdelijk: duurt één golf.
// - Het blok waar je op staat (één tegelijk: onder je midden, of op een rand het dichtstbijzijnde) begint te kleuren en
//   loopt daarna door tot lava, ook als je er al af bent.
// - Grenst het blok aan water (opzij, erboven of eronder), dan wordt het obsidiaan in plaats van lava.
// - Onbreekbare blokken (en dus obsidiaan) veranderen niet; lucht, water, lava en planten ook niet.
// - Lava stroomt niet. Schade en brand doet de speler zelf (player.js: in lava 2 hartjes per 0,5 s, daarna 15 s
//   in brand, water blust).
//
// Zuinig met rekenwerk (zie docs/disasters/rampen.md):
// - De kleuren doet de videokaart (world.markeerBlok: een kleine textuur met per kolom één blok, in alle blokshaders),
//   hooguit één upload per tick en alleen als er iets veranderde. Er verandert dus niets aan de blokken tot de lava.
// - Alle blokken die in één tick lava worden, gaan samen in één ctx.change.

import { blokOnderVoeten, veranderbaar, MARK } from './voeten.js';

export const VLOERLAVA = {
  perKleur: 10,         // ticks per kleur (0,5 s): geel → oranje → rood, na 1,5 s lava ("quickly")
  naNa: 4,              // ticks dat de kleur nog blijft nadat het blok lava is (tot de chunk opnieuw gebouwd is)
  bezinken: 0,          // ms: de chunk meteen herbouwen (de kleur gaat zo weer uit)
};

export function vloerlava() {
  return {
    id: 'vloerlava',
    naam: 'De vloer is lava',
    soort: 'primair',     // Hypixel: tijdelijk, tot het einde van de golf
    kleur: 'oranje',
    tekst: 'Blokken waar je op staat worden lava!',

    start(ctx, s) {
      const w = ctx.world;
      s.blokken = new Map();    // blokindex -> { x, y, z, t } (t = ticks sinds je erop stapte)
      s.nagloei = [];           // [x, y, z, ticks]: al lava, kleur nog even laten staan
      s.kan = veranderbaar(w);   // wat lava kan worden
      s.water = Uint8Array.from(w.info, b => b.water ? 1 : 0);
      w.blokMarkering.aan();
    },

    tick(ctx, s) {
      const w = ctx.world, [sx, , sz] = w.size, P = VLOERLAVA.perKleur;
      const p = ctx.player();
      if (p && !p.dead && p.onGround) this.opVoeten(w, s, p);

      const lijst = [];
      for (const [i, b] of s.blokken) {
        b.t++;
        if (b.t % P !== 0) continue;
        const fase = b.t / P;
        if (fase < 3) { w.markeerBlok(b.x, b.y, b.z, fase, MARK.kleur); continue; }
        s.blokken.delete(i);
        if (w.blocks[i] !== b.id) { w.markeerBlok(b.x, b.y, b.z, -1); continue; }   // intussen al iets anders (ramp)
        lijst.push([b.x, b.y, b.z, this.naastWater(w, s, b) ? w.header.blok.obsidiaan : w.header.blok.lava]);
        s.nagloei.push([b.x, b.y, b.z, VLOERLAVA.naNa]);
      }
      for (let k = s.nagloei.length - 1; k >= 0; k--) {
        const n = s.nagloei[k];
        if (--n[3] > 0) continue;
        if (!s.blokken.has((n[1] * sz + n[2]) * sx + n[0])) w.markeerBlok(n[0], n[1], n[2], -1);
        s.nagloei.splice(k, 1);
      }
      if (lijst.length) ctx.change(lijst, { settle: VLOERLAVA.bezinken });
      w.blokMarkering.bijwerken();
    },

    opVoeten(w, s, p) {
      const b = blokOnderVoeten(w, p);
      if (!b || s.blokken.has(b.i) || !s.kan[b.id]) return;
      s.blokken.set(b.i, { x: b.x, y: b.y, z: b.z, id: b.id, t: 0 });
      w.markeerBlok(b.x, b.y, b.z, 0, MARK.kleur);
    },

    naastWater(w, s, { x, y, z }) {
      for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]])
        if (s.water[w.getBlock(x + dx, y + dy, z + dz)]) return true;
      return false;
    },

    // Blokken die nog aan het kleuren zijn, blijven zoals ze waren; de lava blijft liggen.
    stop(ctx, s) {
      const w = ctx.world;
      for (const b of s.blokken.values()) w.markeerBlok(b.x, b.y, b.z, -1);
      for (const [x, y, z] of s.nagloei) w.markeerBlok(x, y, z, -1);
      w.blokMarkering.bijwerken();
      w.blokMarkering.uit();
    },
  };
}
