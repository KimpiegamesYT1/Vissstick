// Slaan: de speler klikt (linkermuisknop, of tikken op mobiel) en raakt het dichtstbijzijnde wezen in de kijkrichting.
// Gedeeld door rampen met wezens die je kunt slaan (Vleermuizen: slaan laat ze los; Zombie-apocalyps; later meer).
//
// Een ramp meldt een doel aan in start() en haalt het weg in stop():
//   ctx.slaan.registreer('vleermuizen', {
//     raak(ox, oy, oz, dx, dy, dz, bereik) -> afstand tot het dichtste geraakte wezen, of Infinity (zelf bijhouden welk),
//     geraakt(ctx) -> het wezen van de laatste raak() is geslagen (alleen bij het dichtstbijzijnde doel van alle rampen),
//   });
//   ctx.slaan.weg('vleermuizen');
// Oog en richting komen van de speler (pos + ooghoogte, invoer.yaw en pitch, zoals de camera). Bereik 3 blokken, zoals
// Minecraft. Zuinig: zonder nieuwe klik of zonder doelen doet tick() niets.

import { PLAYER } from './player.js';

export const SLAAN = { bereik: 3 };

export class Slaan {
  constructor() {
    this.doelen = new Map();
    this.kliks = -1;   // laatst gezien player.kliks
  }

  registreer(id, doel) { this.doelen.set(id, doel); }
  weg(id) { this.doelen.delete(id); }

  // Elke ramp-tick, vóór de rampen zelf.
  tick(ctx) {
    const p = ctx.player();
    if (!p) return;
    const nieuw = p.kliks !== this.kliks && this.kliks >= 0;
    this.kliks = p.kliks;
    if (!nieuw || !this.doelen.size || p.dead) return;
    const yaw = p.invoer.yaw, pitch = p.pitch, cp = Math.cos(pitch);
    const dx = -Math.sin(yaw) * cp, dy = Math.sin(pitch), dz = -Math.cos(yaw) * cp;
    const ox = p.pos.x, oy = p.pos.y + (p.sneaking ? PLAYER.sneakEye : PLAYER.eye), oz = p.pos.z;
    let beste = null, af = SLAAN.bereik;
    for (const doel of this.doelen.values()) {
      const a = doel.raak(ox, oy, oz, dx, dy, dz, SLAAN.bereik);
      if (a <= af) { af = a; beste = doel; }
    }
    beste?.geraakt(ctx);
  }
}

// Hulp voor raak(): afstand langs de straal tot een box (midden c, halve maten h), of Infinity.
export function straalBox(ox, oy, oz, dx, dy, dz, cx, cy, cz, hx, hy, hz) {
  let t0 = 0, t1 = Infinity;
  const as = [[ox, dx, cx, hx], [oy, dy, cy, hy], [oz, dz, cz, hz]];
  for (let i = 0; i < 3; i++) {
    const [o, d, c, h] = as[i];
    if (Math.abs(d) < 1e-9) { if (o < c - h || o > c + h) return Infinity; continue; }
    let a = (c - h - o) / d, b = (c + h - o) / d;
    if (a > b) { const t = a; a = b; b = t; }
    if (a > t0) t0 = a;
    if (b < t1) t1 = b;
    if (t0 > t1) return Infinity;
  }
  return t0;
}
