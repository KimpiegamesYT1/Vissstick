// Overstroming (Flood): het water stijgt laag voor laag van onderen tot de vloedhoogte van de map.
// Alleen lucht wordt water (ook in afgesloten kamers). Een laag loopt vol in vierkante tegels, één per tick
// via ctx.change: zo hoeft het licht steeds maar in een klein gebied opnieuw en hapert het niet.
// Wie vloedwater raakt (ook met een randje) krijgt ½ hart per 0,5 s, zoals Hypixel; met het hoofd onder water
// loopt bovendien de luchtbalk leeg (verdrinken, zie player.js).
//
// Vloedhoogte: header.markers.vloed (later uit een markeerblok in de converter), anders `hoogte`
// (standaard y 26: de begane grond loopt helemaal onder, de eerste verdieping net niet).
// Nog niet: doorstijgen in de laatste 20 s (komt met de golven) en de boot (powerup).

import { OVERSTROMING, maakServer } from './server/overstroming.js';

export { OVERSTROMING };

// Online (plan-multiplayer.md stap 6) draait het stijgen op de server (server-deel) en krijgt elke browser de blokken
// en het waterpeil (ontvang); de schade rekent elke browser zelf uit voor de eigen speler.
export function overstroming({ hoogte } = {}) {
  return {
    id: 'overstroming',
    naam: 'Overstroming',
    soort: 'primair',
    kleur: 'blauw',
    tekst: 'Het water stijgt!',

    server: maakServer({ hoogte }),

    start(ctx, s) {
      s.level = 0;         // waterpeil (y boven de bovenste vloedlaag), van het server-deel
      s.hurt = 0;          // ticks tot de volgende schade; loopt altijd door (zie tick)
      s.t = 0;
      ctx.effecten?.sfeer?.('overstroming', 'spat', 0.7);
    },

    ontvang(ctx, s, m) {
      if (!Number.isFinite(m.level)) return;
      s.level = m.level;
      const p = ctx.player();
      if (m.stijgt) schuim(ctx, s, p, 30);
      if (m.eind) ctx.melding?.([['OVERSTROMING! ', 'blauw'], ['Het water stijgt nog verder!', 'wit']], 3);
      if (m.stijgt && p && !p.dead && Math.abs(p.pos.y - s.level) <= OVERSTROMING.waarschuw)
        ctx.hud?.actionBar([['Het water stijgt!', 'blauw']], 1.5); ctx.hud?.klank?.('ui_melding');
    },

    tick(ctx, s) {
      // Schade in vloedwater (niet in water dat hoger ligt, zoals een fontein). Zoals Hypixel: ½ hart per 0,5 s
      // zolang je het water raakt, ook als je er maar met een randje in staat. De teller loopt door als je even
      // droog komt: aan het oppervlak zwemmen bobt je om de paar ticks boven water, en met een reset per droge
      // tick zou je juist daar nooit schade krijgen.
      const p = ctx.player();
      if (++s.t % 2 === 0) schuim(ctx, s, p, 12);
      if (s.hurt > 0) s.hurt--;
      if (p && !p.dead && s.hurt <= 0 && p.inLiquid && p.pos.y < s.level) {
        s.hurt = OVERSTROMING.schadeElke;
        p.damage(OVERSTROMING.schade, 'overstroming');
      }
    },

    stop(ctx) { ctx.effecten?.sfeer?.('overstroming', null); },
  };
}

// Beeld: opspattend schuim op het wateroppervlak rond de speler (n willekeurige kolommen bekijken).
function schuim(ctx, s, p, n) {
  const fx = ctx.effecten, w = ctx.world, y = Math.floor(s.level - 0.5);
  if (!fx?.spetters || !p || !w.isWater || y < 0) return;
  const [sx, sy, sz] = w.size;
  if (y + 1 >= sy) return;
  for (let k = 0; k < n; k++) {
    const x = Math.floor(p.pos.x + (Math.random() - 0.5) * 28), z = Math.floor(p.pos.z + (Math.random() - 0.5) * 28);
    if (x < 0 || z < 0 || x >= sx || z >= sz) continue;
    const i = (y * sz + z) * sx + x;
    if (w.isWater[w.blocks[i]] !== 1 || !w.info[w.blocks[i + sx * sz]]?.air) continue;
    fx.spetters(x + 0.5, y + 1, z + 0.5, 4, k % 3 ? 0xbcd6ff : 0xffffff);
    // Kringen op het water (niet als er al veel ringen zijn: die van knallen gaan voor).
    if (k % 3 === 0 && fx.ringen?.n < 9) fx.ring(x + 0.5, y + 0.95, z + 0.5, 1 + Math.random() * 1.3, 1.1, 0xffffff, 0.55);
  }
}
