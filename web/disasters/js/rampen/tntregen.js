// TNT-regen (TNT Rain), zoals bij Hypixel: "primed TNT will randomly fall from the sky. After hitting a solid block,
// the TNT will ignite and explode". Blijft tot het einde van het potje.
// - Willekeurig over de map (alleen boven kolommen waar iets staat). Knippert al tijdens het vallen (primed).
// - Vallen zoals in Minecraft (zwaartekracht 0,04 per tick, demping 0,98); bij het raken van een vast blok de knal
//   blijft hij nog `lont` ticks (2 s) liggen en knallen. In water zakt hij langzaam en sloopt de knal niets.
// - Kettingreactie: TNT vlak bij een knal wordt weggeslingerd (zijn lont loopt gewoon door).
//
// Zuinig met rekenwerk (zie docs/disasters/rampen.md):
// - Alle knallen van één tick gaan in één ctx.change (één keer licht en chunks bijwerken), en hooguit `maxKnallen`
//   per tick: de rest schuift een tick op.
// - Natuurkunde per TNT: alleen de eigen kolom bekijken (geen botsingen opzij). Het tekenen doet ctx.effecten.tnt
//   (één InstancedMesh, vloeiend tussen de ticks).

import { explodeer } from '../explosie.js';

export const TNTREGEN = {
  elke: 6,              // ticks tussen twee TNT (ergens willekeurig op de map)
  lont: 40,             // ticks na het raken van een blok (2 s), dan de knal
  maxLeven: 240,        // ticks: daarna ontploft hij hoe dan ook (bijv. als hij blijft vallen)
  maxKnallen: 2,        // per tick; de rest wacht een tick
  max: 48,              // zoveel TNT tegelijk, hooguit
  straal: 4,
  schade: 14,
};

export function tntregen() {
  return {
    id: 'tntregen',
    naam: 'TNT-regen',
    soort: 'primair',
    kleur: 'rood',
    tekst: 'TNT valt uit de lucht! Zoek dekking!',

    start(ctx, s) {
      const w = ctx.world;
      // Waar landt TNT op, en hoe hoog is de bovenkant van dat blok (0 = valt erdoorheen)?
      s.top = Float32Array.from(w.info, b => {
        if (b.air || b.plant || !b.material?.vast) return 0;
        let h = 0;
        for (const bx of b.boxes) h = Math.max(h, bx[4]);
        return Math.min(1, h);
      });
      s.liquid = Uint8Array.from(w.info, b => b.material?.vloeibaar ? 1 : 0);
      s.tnt = [];
      s.random = 0;
      ctx.effecten?.tnt(s.tnt);
    },

    tick(ctx, s) {
      const w = ctx.world, [sx, sy, sz] = w.size;

      // Nieuwe TNT boven de map.
      const nieuw = (x, z) => {
        if (s.tnt.length >= TNTREGEN.max || x < 0 || z < 0 || x >= sx || z >= sz) return;
        const y = sy + 4 + Math.random() * 6;
        s.tnt.push({ x, y, z, px: x, py: y, pz: z, vx: 0, vy: 0, vz: 0, lont: -1, leeftijd: 0, nat: false });
      };
      if (--s.random <= 0) {
        s.random = TNTREGEN.elke;
        for (let k = 0; k < 20; k++) {   // een kolom zoeken waar iets staat (anders valt hij in de leegte)
          const x = Math.floor(Math.random() * sx), z = Math.floor(Math.random() * sz);
          if (w.roofAt(x, z)) { nieuw(x + 0.5, z + 0.5); break; }
        }
      }

      // Vallen en landen. Alleen de eigen kolom: van de huidige hoogte tot de nieuwe.
      const knallen = [];
      for (const t of s.tnt) {
        t.px = t.x; t.py = t.y; t.pz = t.z;
        t.leeftijd++;
        const bx = Math.floor(t.x), bz = Math.floor(t.z);
        const binnen = bx >= 0 && bz >= 0 && bx < sx && bz < sz;
        const blok = y => (binnen && y >= 0 && y < sy ? w.blocks[(y * sz + bz) * sx + bx] : 0);
        const wasNat = t.nat;
        t.nat = !!s.liquid[blok(Math.floor(t.y + 0.3))];
        if (t.nat && !wasNat) ctx.effecten?.spetters(t.x, t.y + 0.5, t.z, 10);   // plons
        t.vy = t.nat ? Math.max(t.vy - 0.02, -0.12) * 0.9 : (t.vy - 0.04) * 0.98;
        t.vx *= t.nat ? 0.8 : 0.98; t.vz *= t.nat ? 0.8 : 0.98;
        // Zijwaarts (na een knal): tegen een blok stoppen.
        const nx = t.x + t.vx, nz = t.z + t.vz;
        const vrij = (x, z) => { const cx = Math.floor(x), cz = Math.floor(z);
          if (cx < 0 || cz < 0 || cx >= sx || cz >= sz) return true;
          const yy = Math.floor(t.y + 0.1); return yy < 0 || yy >= sy || !s.top[w.blocks[(yy * sz + cz) * sx + cx]]; };
        if (vrij(nx, t.z)) t.x = nx; else t.vx = 0;
        if (vrij(t.x, nz)) t.z = nz; else t.vz = 0;
        // Omlaag: het eerste blok met een bovenkant tussen de oude en de nieuwe hoogte.
        const ny = t.y + t.vy;
        let geland = false;
        if (t.vy <= 0) {
          for (let y = Math.floor(t.y - 1e-4); y >= Math.floor(ny) && y >= 0; y--) {
            const h = s.top[blok(y)];
            if (h && ny <= y + h && t.y >= y + h - 0.6) { t.y = y + h; t.vy = 0; t.vx *= 0.5; t.vz *= 0.5; geland = true; break; }
          }
        }
        if (!geland) t.y = ny;
        if (geland && t.lont < 0) t.lont = TNTREGEN.lont;
        if (t.lont > 0) t.lont--;
        if (t.y < -20) t.weg = true;
        else if (t.lont === 0 || t.leeftijd >= TNTREGEN.maxLeven) knallen.push(t);
      }

      // Knallen (hooguit maxKnallen per tick), samen in één wijziging.
      if (knallen.length) {
        const lijst = [];
        for (const t of knallen.slice(0, TNTREGEN.maxKnallen)) {
          t.weg = true;
          const cx = t.x, cy = t.y + 0.5, cz = t.z;
          explodeer(ctx, cx, cy, cz, { straal: TNTREGEN.straal, schade: TNTREGEN.schade, oorzaak: 'tnt', verzamel: lijst, sloop: !t.nat });
          // Kettingreactie: TNT in de buurt wegslingeren; een lont die al loopt, loopt gewoon door.
          for (const o of s.tnt) {
            if (o.weg) continue;
            const dx = o.x - cx, dy = o.y + 0.5 - cy, dz = o.z - cz, d = Math.hypot(dx, dy, dz);
            if (d > TNTREGEN.straal * 1.5) continue;
            const k = (1 - d / (TNTREGEN.straal * 1.5)) * 0.8 / (d || 1);
            o.vx += dx * k; o.vy += Math.max(0.2, dy * k + 0.25); o.vz += dz * k;
          }
        }
        for (const t of knallen.slice(TNTREGEN.maxKnallen)) t.lont = 1;   // volgende tick
        if (lijst.length) ctx.change(lijst, { settle: 40 });
      }
      if (s.tnt.some(t => t.weg)) {
        const over = s.tnt.filter(t => !t.weg);
        s.tnt.length = 0;
        s.tnt.push(...over);   // zelfde array: ctx.effecten.tnt houdt hem vast
      }
    },

    stop(ctx, s) {
      s.tnt.length = 0;
      ctx.effecten?.tnt(null);
    },
  };
}
