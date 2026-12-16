// Atoombom (Nuke), zoals bij Hypixel: een willekeurig kwart van de map kleurt geel, dan oranje, dan rood, er wordt
// 5 seconden afgeteld en dan is dat hele kwart weg (secundaire ramp). Wie er dan nog in staat, gaat dood. Daarna stopt de ramp vanzelf.
// - Het kwart: de map (het deel waar blokken staan) in vier stukken langs het midden in x en z.
// - Kleuren doet de videokaart (world.markering: een rechthoek in de shaders van alle blokken), er verandert dus
//   niets aan de blokken tot de knal.
//
// Server-deel (server/atoombom.js): kiest het kwart, de kleurfases en de knal, en haalt het kwart weg (tegels van
// 8×8 kolommen, van het midden naar buiten, binnen een tijdsbudget per tick). Berichten: zie dat bestand.
// Browser-deel (dit bestand): markering en kleur, aftellen, HUD, knalbeeld en de schade voor de eigen speler
// (in het kwart bij de knal = dood). Online komen de blokken van de server, in de oefenmodus draaien beide delen hier.
// - Het beeld: een paar knallen (ctx.effecten) over het kwart terwijl het verdwijnt, geen schermflits.

import { ATOOMBOM, maakServer } from './server/atoombom.js';

export { ATOOMBOM };

export function atoombom() {
  return {
    id: 'atoombom',
    naam: 'Atoombom',
    soort: 'secundair',   // Hypixel: secondary disaster, tijdelijk (tot de ontploffing)
    kleur: 'oranje',
    tekst: 'Een kwart van de map wordt weggevaagd!',

    server: maakServer(),

    start(ctx, s) {
      s.box = null;       // van het server-deel (ontvang)
      s.kant = '';
      s.fase = -1;
      s.tf = 0;           // ticks sinds het begin van de fase
      s.knal = false;
    },

    ontvang(ctx, s, m) {
      const w = ctx.world, mk = w.markering;
      if (m.box && !s.box) {
        const [x0, z0, x1, z1] = m.box;
        s.box = { x0, z0, x1, z1 };
        s.kant = m.kant;
        // Precies op de blokranden (iets ruimer, anders flikkeren de buitenste vlakken).
        if (mk) mk.uMarkBox.value.set(x0 - 1e-3, z0 - 1e-3, x1 + 1e-3, z1 + 1e-3);
        if (m.start) ctx.hud?.message([['[Server] ', 'geel'], ['Atoombom: ', 'oranje'], [`het ${s.kant}elijke kwart van de map wordt geraakt!`, 'grijs']]);
      }
      // Toestand voor een laatkomer: fase en knal zoals het server-deel ze had.
      if (m.fase !== undefined && !m.box) this.zetFase(ctx, s, m.fase, 0);
      else if (m.box && m.fase !== undefined && m.fase >= 0) this.zetFase(ctx, s, m.fase, m.tf || 0);
      if (m.knal && !s.knal) this.knal(ctx, s);
      if (m.boom) {
        const [x, z, h] = m.boom, H = ATOOMBOM.tegel / 2;
        ctx.effecten?.brokken(x + H, h - 2, z + H, 8, this.brokstukken(w, x, z));
        ctx.effecten?.explosie(x + H * (0.5 + Math.random()), h, z + H * (0.5 + Math.random()), 7);
      }
    },

    zetFase(ctx, s, f, tf) {
      const mk = ctx.world.markering;
      if (f === s.fase) return;
      const eerste = s.fase < 0;
      s.fase = f; s.tf = tf;
      mk?.uMarkKleur.value.setHex(ATOOMBOM.fasen[Math.min(f, ATOOMBOM.fasen.length - 1)][0]);
      if (!eerste && f > 0 && f < ATOOMBOM.fasen.length) ctx.hud?.actionBar([['De atoombom komt dichterbij!', ['geel', 'oranje', 'rood'][f]]], 2.5);
    },

    tick(ctx, s) {
      const m = ctx.world.markering, tps = ctx.tps;
      if (!s.box || s.fase < 0 || s.knal) return;
      s.tf++;
      const f = s.fase, mate = ATOOMBOM.fasen[Math.min(f, ATOOMBOM.fasen.length - 1)][2];
      const t = s.tf / tps;   // seconden in deze fase
      const p = ctx.player();
      const binnen = p && !p.dead && this.binnen(s, p.pos.x, p.pos.z);
      if (f >= ATOOMBOM.fasen.length) {
        // Aftellen: het rood knippert, elke seconde een getal.
        const over = ATOOMBOM.aftellen - t;
        if (m) m.uMarkMate.value = mate * (0.75 + 0.25 * Math.cos(t * Math.PI * 2 * 2));
        if (Math.abs(t * tps - Math.round(t) * tps) < 0.5 && over > 0.01) {
          ctx.hud?.count(Math.round(over), 'rood');
          if (binnen) ctx.hud?.actionBar([['Wegwezen uit het rode gebied!', 'rood']], 1.2);
        }
      } else {
        // Rustig aanzwellen in de eerste halve seconde van elke kleur.
        if (m) m.uMarkMate.value = mate * Math.min(1, 0.4 + t * 1.2);
        if (binnen && s.tf % (tps * 3) === 1) ctx.hud?.actionBar([['Je staat in het doelgebied van de atoombom!', ['geel', 'oranje', 'rood'][f]]], 2.5);
      }
    },

    binnen(s, x, z) { return x >= s.box.x0 && x < s.box.x1 && z >= s.box.z0 && z < s.box.z1; },

    // De knal: wie in het kwart staat gaat dood (de server haalt de blokken weg).
    knal(ctx, s) {
      s.knal = true;
      if (ctx.world.markering) ctx.world.markering.uMarkMate.value = 0;
      const p = ctx.player();
      if (s.box && p && !p.dead && this.binnen(s, p.pos.x, p.pos.z)) p.damage(Infinity, 'atoombom');
      ctx.hud?.message([['[Server] ', 'geel'], ['De atoombom is ingeslagen!', 'rood']]);
    },

    // Een paar blokken bovenin de tegel voor de brokstukken van het knalbeeld (ctx.effecten.brokken).
    brokstukken(w, tx, tz) {
      const [sx, sy, sz] = w.size, T = ATOOMBOM.tegel, lijst = [];
      for (let z = tz; z < Math.min(tz + T, sz); z += 2)
        for (let x = tx; x < Math.min(tx + T, sx); x += 2) {
          const top = Math.min(sy, w.roof[z * sx + x]);
          if (top > 0) lijst.push([x, top - 1, z, 0]);
        }
      return lijst;
    },

    stop(ctx) {
      if (ctx.world.markering) ctx.world.markering.uMarkMate.value = 0;
    },
  };
}
