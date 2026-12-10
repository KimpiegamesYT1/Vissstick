// Overstroming (Flood): het water stijgt laag voor laag van onderen tot de vloedhoogte van de map.
// Alleen lucht wordt water (ook in afgesloten kamers). Een laag loopt vol in vierkante tegels, één per tick
// via ctx.change: zo hoeft het licht steeds maar in een klein gebied opnieuw en hapert het niet.
// Wie met de voeten in vloedwater staat, krijgt langzaam schade; met het hoofd onder water loopt
// bovendien de luchtbalk leeg (verdrinken, zie player.js).
//
// Vloedhoogte: header.markers.vloed (later uit een markeerblok in de converter), anders `hoogte`
// (standaard y 26: de begane grond loopt helemaal onder, de eerste verdieping net niet).
// Nog niet: doorstijgen in de laatste 20 s (komt met de golven) en de boot (powerup).

export const OVERSTROMING = {
  hoogte: 26,          // standaard vloedhoogte (bovenste waterlaag = hoogte - 1)
  laagTijd: 4,         // seconden per laag
  bezinken: 600,       // ms: chunks pas herbouwen als de tegels eromheen ook klaar zijn (één keer i.p.v. ~3 keer)
  tegel: 16,           // een laag loopt vol in tegels van tegel×tegel, één per tick (klein gebied voor het licht)
  schade: 1,           // schade (half hartje) ...
  schadeElke: 40,      // ... elke zoveel ticks met de voeten in vloedwater
  waarschuw: 3,        // blokken: zo dicht bij het water hoor/zie je dat het stijgt
};

// Online (plan-multiplayer.md stap 6) draait het stijgen op de server (server-deel) en krijgt elke browser de blokken
// en het waterpeil (ontvang); de schade rekent elke browser zelf uit voor de eigen speler.
export function overstroming({ hoogte } = {}) {
  return {
    id: 'overstroming',
    naam: 'Overstroming',
    soort: 'primair',
    kleur: 'blauw',
    tekst: 'Het water stijgt!',

    server: {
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
              for (let z = z0; z < Math.min(sz, z0 + T); z++) for (let x = x0; x < Math.min(sx, x0 + T); x++)
                if (w.getBlock(x, y, z) === 0) list.push([x, y, z, s.water]);
              if (list.length) tiles.push(list);
            }
            if (tiles.length) { s.queue = tiles; break; }
          }
          s.wait = OVERSTROMING.laagTijd * ctx.tps;
          if (s.queue) ctx.zend({ level: s.level, stijgt: true });
        }
        if (s.queue) {
          ctx.change(s.queue.shift(), { settle: OVERSTROMING.bezinken });
          if (!s.queue.length) s.queue = null;
        }
      },

      toestand(ctx, s) { return { level: s.level }; },
    },

    start(ctx, s) {
      s.level = 0;         // waterpeil (y boven de bovenste vloedlaag), van het server-deel
      s.hurt = 0;
    },

    ontvang(ctx, s, m) {
      if (!Number.isFinite(m.level)) return;
      s.level = m.level;
      const p = ctx.player();
      if (m.stijgt && p && !p.dead && Math.abs(p.pos.y - s.level) <= OVERSTROMING.waarschuw)
        ctx.hud?.actionBar([['Het water stijgt!', 'blauw']], 1.5);
    },

    tick(ctx, s) {
      // Schade in vloedwater (niet in water dat hoger ligt, zoals een fontein).
      const p = ctx.player();
      if (p && !p.dead && p.inLiquid && p.pos.y < s.level) {
        if (++s.hurt >= OVERSTROMING.schadeElke) { s.hurt = 0; p.damage(OVERSTROMING.schade, 'overstroming'); }
      } else s.hurt = 0;
    },
  };
}
