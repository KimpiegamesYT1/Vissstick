// Overstroming, server-deel (plan-multiplayer.md stap 6): het water stijgt laag voor laag. Zonder Three.js: draait op de
// server (modules/disasters/rampen.js laadt deze map vanzelf) en in de oefenmodus in de browser. Uitleg: ../overstroming.js.

import { intensiteit } from '../../intensiteit.js';

export const id = 'overstroming';

export const OVERSTROMING = {
  hoogte: 26,          // standaard vloedhoogte (bovenste waterlaag = hoogte - 1)
  laagTijd: 4,         // seconden per laag
  bezinken: 600,       // ms: chunks pas herbouwen als de tegels eromheen ook klaar zijn (één keer i.p.v. ~3 keer)
  tegel: 16,           // een laag loopt vol in tegels van tegel×tegel, één per tick (klein gebied voor het licht)
  schade: 1,           // schade (half hartje) ...
  schadeElke: 10,      // ... elke zoveel ticks in vloedwater (0,5 s, zoals Hypixel; was 2 s)
  waarschuw: 3,        // blokken: zo dicht bij het water hoor/zie je dat het stijgt
  // Eindfase (laatste 20 s van het spel, golven.js), zoals Hypixel: het water stijgt door, voorbij de vloedhoogte.
  eindLagen: 20,       // zoveel lagen extra boven de vloedhoogte
  eindLaagTijd: 1,     // seconden per laag (een laag loopt dan in meerdere tegels per tick vol)
};

export function maakServer({ hoogte } = {}) {
  return {
    start(ctx, s) {
      const w = ctx.world;
      const [sx, sy, sz] = w.size;
      s.water = w.info.findIndex(i => i.water);
      if (s.water < 0) throw new Error('Deze map heeft geen water in het palet');
      s.max = Math.min(sy, Math.round(w.header.markers?.vloed ?? hoogte ?? OVERSTROMING.hoogte));
      // Begin bij de onderste laag waar iets staat (daaronder is leegte onder de map).
      s.level = 0;
      outer: for (; s.level < sy; s.level++)
        for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) if (w.getBlock(x, s.level, z)) break outer;
      s.queue = null;      // tegels (lijsten blokken) van de laag die nu volloopt
      s.wait = 0;          // ticks tot de volgende laag
      ctx.zend({ level: s.level });
    },

    tick(ctx, s) {
      const w = ctx.world;
      // Volgende laag klaarzetten (lagen zonder lucht meteen overslaan).
      if (!s.queue && s.level < s.max && --s.wait <= 0) {
        const [sx, , sz] = w.size;
        const T = OVERSTROMING.tegel;
        while (s.level < s.max) {
          const y = s.level++;
          const tiles = [];
          for (let z0 = 0; z0 < sz; z0 += T) for (let x0 = 0; x0 < sx; x0 += T) {
            const list = [];
            for (let z = z0; z < Math.min(sz, z0 + T); z++) for (let x = x0; x < Math.min(sx, x0 + T); x++) {
              const b = w.getBlock(x, y, z);
              if (b === 0 || w.info[b].material?.sier) list.push([x, y, z, s.water]);   // sierblokken spoelen weg
            }
            if (list.length) tiles.push(list);
          }
          if (tiles.length) { s.queue = tiles; break; }
        }
        // Eindfase: de hele laag in ±eindLaagTijd, dus een paar tegels per tick.
        s.perTick = s.eind && s.queue ? Math.ceil(s.queue.length / (OVERSTROMING.eindLaagTijd * ctx.tps * 0.8)) : 1;
        s.wait = s.eind ? 1 : Math.round(OVERSTROMING.laagTijd * ctx.tps / intensiteit(ctx));
        if (s.queue) ctx.zend({ level: s.level, stijgt: true });
      }
      if (s.queue) {
        const lijst = s.perTick > 1 ? s.queue.splice(0, s.perTick).flat() : s.queue.shift();
        ctx.change(lijst, { settle: OVERSTROMING.bezinken });
        if (!s.queue.length) s.queue = null;
      }
    },

    eindfase(ctx, s) {
      if (s.eind) return;
      s.eind = true;
      s.max = Math.min(ctx.world.size[1], s.max + OVERSTROMING.eindLagen);
      s.wait = Math.min(s.wait, 1);
      ctx.zend({ level: s.level, eind: true });
    },

    toestand(ctx, s) { return { level: s.level }; },
  };
}
