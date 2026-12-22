// TNT-regen, server-deel (plan-multiplayer.md stap 6). Zonder Three.js: draait op de server (modules/disasters/rampen.js
// laadt deze map vanzelf) en in de oefenmodus in de browser. Uitleg van de ramp zelf: ../tntregen.js.
//
// De server beslist waar TNT valt, wanneer hij ontploft en welke blokken weg zijn. De val zelf is voorspelbaar, dus
// de browser rekent die met dezelfde stap (stapTnt, hieronder) zelf door voor het beeld en de schade:
//   { nieuw: [nr, x, y, z] }                       een TNT begint te vallen (nr: nummer, oplopend)
//   { knal: nr, x, y, z, nat, kick: [[nr, vx, vy, vz], ...] }
//                                                  TNT nr ontploft (nat: in water, sloopt niets); kick = TNT die door de
//                                                  knal is weggeslingerd (nieuwe snelheid). Het bericht gaat vóór de
//                                                  blokwijziging, zodat de browser de schade met hele blokken uitrekent.
//   { tnt: [[nr, x, y, z, vx, vy, vz, lont, leeftijd, nat], ...] }   toestand() voor wie later binnenkomt (alles opnieuw)
// TNT die de map uitvalt verdwijnt bij allebei vanzelf (geen bericht).

import { explosieBlokken, EXPLOSIE } from '../../explosie.js';
import { valExplosie } from '../../valblokken.js';
import { shapeBoxes } from '../../shapes.js';
import { intensiteit, telOpnieuw } from '../../intensiteit.js';

export const id = 'tntregen';

export const TNTREGEN = {
  elke: 3,              // ticks tussen twee TNT (ergens willekeurig op de map); was 4
  lont: 40,             // ticks na het raken van een blok (2 s), dan de knal
  maxLeven: 240,        // ticks: daarna ontploft hij hoe dan ook (bijv. als hij blijft vallen)
  maxKnallen: 2,        // per tick; de rest wacht een tick
  max: 80,              // zoveel TNT tegelijk, hooguit
  straal: 4,
  schade: 14,
};

// Waar landt TNT op, en hoe hoog is de bovenkant van dat blok (0 = valt erdoorheen)? Per paletnummer.
export function tntTop(w) {
  return Float32Array.from(w.info, b => {
    if (b.air || b.plant || !b.material?.vast) return 0;
    let h = 0;
    for (const bx of b.boxes || shapeBoxes(b.shape)) h = Math.max(h, bx[4]);
    return Math.min(1, h);
  });
}
export const tntVloeibaar = w => Uint8Array.from(w.info, b => b.material?.vloeibaar ? 1 : 0);

export function nieuweTnt(nr, x, y, z) {
  return { nr, x, y, z, px: x, py: y, pz: z, vx: 0, vy: 0, vz: 0, lont: -1, leeftijd: 0, nat: false, weg: false };
}

// Eén tick natuurkunde voor één TNT (server en browser). Alleen de eigen kolom: van de huidige hoogte tot de nieuwe.
// plons(x, y, z): optioneel, als hij in water valt.
export function stapTnt(w, top, vloeibaar, t, plons) {
  const [sx, sy, sz] = w.size;
  t.px = t.x; t.py = t.y; t.pz = t.z;
  t.leeftijd++;
  const bx = Math.floor(t.x), bz = Math.floor(t.z);
  const binnen = bx >= 0 && bz >= 0 && bx < sx && bz < sz;
  const blok = y => (binnen && y >= 0 && y < sy ? w.blocks[(y * sz + bz) * sx + bx] : 0);
  const wasNat = t.nat;
  t.nat = !!vloeibaar[blok(Math.floor(t.y + 0.3))];
  if (t.nat && !wasNat) plons?.(t.x, t.y + 0.5, t.z);
  t.vy = t.nat ? Math.max(t.vy - 0.02, -0.12) * 0.9 : (t.vy - 0.04) * 0.98;
  t.vx *= t.nat ? 0.8 : 0.98; t.vz *= t.nat ? 0.8 : 0.98;
  // Zijwaarts (na een knal): tegen een blok stoppen.
  const nx = t.x + t.vx, nz = t.z + t.vz;
  const vrij = (x, z) => { const cx = Math.floor(x), cz = Math.floor(z);
    if (cx < 0 || cz < 0 || cx >= sx || cz >= sz) return true;
    const yy = Math.floor(t.y + 0.1); return yy < 0 || yy >= sy || !top[w.blocks[(yy * sz + cz) * sx + cx]]; };
  if (vrij(nx, t.z)) t.x = nx; else t.vx = 0;
  if (vrij(t.x, nz)) t.z = nz; else t.vz = 0;
  // Omlaag: het eerste blok met een bovenkant tussen de oude en de nieuwe hoogte.
  const ny = t.y + t.vy;
  let geland = false;
  if (t.vy <= 0) {
    for (let y = Math.floor(t.y - 1e-4); y >= Math.floor(ny) && y >= 0; y--) {
      const h = top[blok(y)];
      if (h && ny <= y + h && t.y >= y + h - 0.6) { t.y = y + h; t.vy = 0; t.vx *= 0.5; t.vz *= 0.5; geland = true; break; }
    }
  }
  if (!geland) t.y = ny;
  if (geland && t.lont < 0) t.lont = TNTREGEN.lont;
  if (t.lont > 0) t.lont--;
  if (t.y < -20) t.weg = true;
}

export function maakServer() {
  return {
    start(ctx, s) {
      const w = ctx.world;
      s.top = tntTop(w);
      s.liquid = tntVloeibaar(w);
      s.tnt = [];
      s.nr = 0;
      s.random = 0;
    },

    // Laatste 20 s van het spel (golven.js, eindfase): heftiger. 15 dec 2026.
    eindfase(ctx, s) { s.eind = true; },   // 4× zoveel TNT (was 2×; per beurt 4 in plaats van 1)

    tick(ctx, s) {
      const w = ctx.world, [sx, sy, sz] = w.size;

      // Nieuwe TNT boven de map.
      if (--s.random <= 0) {
        s.random = telOpnieuw(s.random, TNTREGEN.elke, intensiteit(ctx));
        for (let n = s.eind ? 4 : 1; n > 0 && s.tnt.length < TNTREGEN.max * (s.eind ? 2 : 1); n--) {
          for (let k = 0; k < 20; k++) {   // een kolom zoeken waar iets staat (anders valt hij in de leegte)
            const x = Math.floor(ctx.random() * sx), z = Math.floor(ctx.random() * sz);
            if (w.roofAt(x, z)) {
              const t = nieuweTnt(++s.nr, x + 0.5, sy + 4 + ctx.random() * 6, z + 0.5);
              s.tnt.push(t);
              ctx.zend({ nieuw: [t.nr, t.x, Math.round(t.y * 100) / 100, t.z] });
              break;
            }
          }
        }
      }

      // Vallen en landen.
      let knallen = null, weg = false;
      for (const t of s.tnt) {
        stapTnt(w, s.top, s.liquid, t);
        if (t.weg) weg = true;
        else if (t.lont === 0 || t.leeftijd >= TNTREGEN.maxLeven) (knallen ||= []).push(t);
      }

      // Knallen (hooguit maxKnallen per tick): eerst het bericht (blokken nog heel), dan alle blokken in één wijziging.
      if (knallen) {
        const lijst = [];
        for (const t of knallen.slice(0, TNTREGEN.maxKnallen)) {
          t.weg = weg = true;
          const cx = t.x, cy = t.y + 0.5, cz = t.z;
          const sloop = !t.nat;
          if (sloop) {
            const van = lijst.length;
            explosieBlokken(w, cx, cy, cz, { straal: TNTREGEN.straal, verzamel: lijst, random: ctx.random });
            valExplosie(ctx, cx, cy, cz, lijst, van);   // een paar blokken vliegen weg (blokken staan nog)
          }
          // Kettingreactie: TNT in de buurt wegslingeren; een lont die al loopt, loopt gewoon door.
          const kick = [];
          for (const o of s.tnt) {
            if (o.weg) continue;
            const dx = o.x - cx, dy = o.y + 0.5 - cy, dz = o.z - cz, d = Math.hypot(dx, dy, dz);
            if (d > TNTREGEN.straal * 1.5) continue;
            const k = (1 - d / (TNTREGEN.straal * 1.5)) * 0.8 / (d || 1);
            o.vx += dx * k; o.vy += Math.max(0.2, dy * k + 0.25); o.vz += dz * k;
            kick.push([o.nr, r2(o.vx), r2(o.vy), r2(o.vz)]);
          }
          ctx.zend({ knal: t.nr, x: r2(cx), y: r2(cy), z: r2(cz), nat: t.nat ? 1 : 0, kick });
        }
        for (const t of knallen.slice(TNTREGEN.maxKnallen)) t.lont = 1;   // volgende tick
        if (lijst.length) ctx.change(lijst, { settle: EXPLOSIE.bezinken });
      }
      if (weg) s.tnt = s.tnt.filter(t => !t.weg);
    },

    toestand(ctx, s) {
      return { tnt: s.tnt.map(t => [t.nr, r2(t.x), r2(t.y), r2(t.z), r2(t.vx), r2(t.vy), r2(t.vz), t.lont, t.leeftijd, t.nat ? 1 : 0]) };
    },
  };
}

const r2 = v => Math.round(v * 100) / 100;
