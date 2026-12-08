// Atoombom (Nuke), zoals bij Hypixel: een willekeurig kwart van de map kleurt geel, dan oranje, dan rood, er wordt
// 5 seconden afgeteld en dan is dat hele kwart weg (secundaire ramp). Wie er dan nog in staat, gaat dood. Daarna stopt de ramp vanzelf.
// - Het kwart: de map (het deel waar blokken staan) in vier stukken langs het midden in x en z.
// - Kleuren doet de videokaart (world.markering: een rechthoek in de shaders van alle blokken), er verandert dus
//   niets aan de blokken tot de knal.
//
// Zuinig met rekenwerk (zie docs/disasters/rampen.md):
// - Het kwart wordt weggehaald in tegels van 8×8 kolommen, van het midden naar buiten, elke tick zoveel als in
//   `budget` ms past (minstens één tegel). Per tegel één ctx.change: licht en chunks in een klein gebied.
// - Per tegel alleen de kolommen tot de hoogste plek waar iets staat (world.roof), niet de hele hoogte.
// - Het beeld: een paar knallen (ctx.effecten) over het kwart terwijl het verdwijnt, geen schermflits.

export const ATOOMBOM = {
  fasen: [              // [kleur, seconden, mate]: zo lang is het kwart zo gekleurd
    [0xd29a2c, 8, 0.9],   // geel   } zoals Hypixel: de blokken worden gele, oranje en rode
    [0xc2652c, 8, 0.9],   // oranje } hardened clay (terracotta), dus gedekte kleuren die het
    [0xb03a2c, 8, 0.92],  // rood   } blok bijna helemaal bedekken (de textuur schemert nog door)
  ],
  aftellen: 5,          // seconden, daarna de knal (het kwart blijft rood en knippert)
  tegel: 8,             // 8×8 kolommen: een tegel van 16×16 kostte tot 16 ms licht in één tick
  budget: 5,            // ms per tick voor het weghalen (minstens één tegel per tick)
  bezinken: 60,         // ms: chunks vrijwel meteen herbouwen (er is toch niets meer te zien)
  knalElke: 4,          // tegels tussen twee knal-effecten tijdens het weghalen
};

export function atoombom() {
  return {
    id: 'atoombom',
    naam: 'Atoombom',
    soort: 'secundair',   // Hypixel: secondary disaster, tijdelijk (tot de ontploffing)
    kleur: 'oranje',
    tekst: 'Een kwart van de map wordt weggevaagd!',

    start(ctx, s) {
      const w = ctx.world, [sx, , sz] = w.size;
      // Het deel van de map waar iets staat (de rest is leegte), en daarvan een willekeurig kwart.
      let x0 = sx, z0 = sz, x1 = 0, z1 = 0;
      for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++)
        if (w.roof[z * sx + x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); z0 = Math.min(z0, z); z1 = Math.max(z1, z + 1); }
      const mx = Math.round((x0 + x1) / 2), mz = Math.round((z0 + z1) / 2);
      const k = Math.floor(Math.random() * 4);
      s.box = { x0: k & 1 ? mx : 0, x1: k & 1 ? sx : mx, z0: k & 2 ? mz : 0, z1: k & 2 ? sz : mz };
      s.kant = (k & 2 ? 'zuid' : 'noord') + (k & 1 ? 'oost' : 'west');
      s.t = 0;            // ticks sinds de start
      s.fase = -1;
      s.tegels = null;    // na de knal: nog weg te halen tegels
      s.knal = 0;
      s.gem = 2;          // ms: gemiddelde tijd per tegel (voor het budget)
      const m = w.markering;
      // Precies op de blokranden (iets ruimer, anders flikkeren de buitenste vlakken).
      if (m) m.uMarkBox.value.set(s.box.x0 - 1e-3, s.box.z0 - 1e-3, s.box.x1 + 1e-3, s.box.z1 + 1e-3);
      ctx.hud?.message([['Atoombom: ', 'oranje'], [`het ${s.kant}elijke kwart van de map wordt geraakt!`, 'grijs']]);
    },

    tick(ctx, s) {
      const w = ctx.world, m = w.markering, tps = ctx.tps;
      s.t++;
      if (!s.tegels) {
        // Kleuren en aftellen.
        let t = s.t / tps, f = 0;
        while (f < ATOOMBOM.fasen.length && t >= ATOOMBOM.fasen[f][1]) t -= ATOOMBOM.fasen[f++][1];
        const [kleur, , mate] = ATOOMBOM.fasen[Math.min(f, ATOOMBOM.fasen.length - 1)];
        if (f !== s.fase) {
          s.fase = f;
          m?.uMarkKleur.value.setHex(kleur);
          const kleurNaam = ['geel', 'oranje', 'rood'][f];
          if (f > 0 && f < ATOOMBOM.fasen.length) ctx.hud?.actionBar([['De atoombom komt dichterbij!', kleurNaam]], 2.5);
        }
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
          if (over <= 0) this.knal(ctx, s);
        } else {
          // Rustig aanzwellen in de eerste halve seconde van elke kleur.
          if (m) m.uMarkMate.value = mate * Math.min(1, 0.4 + t * 1.2);
          if (binnen && s.t % (tps * 3) === 1) ctx.hud?.actionBar([['Je staat in het doelgebied van de atoombom!', ['geel', 'oranje', 'rood'][f]]], 2.5);
        }
        return;
      }

      // Weghalen: tegels van het midden naar buiten, zoveel als in het budget past.
      // Stoppen zodra de volgende tegel (geschat op het gemiddelde) niet meer in het budget past; de eerste altijd.
      const t0 = performance.now();
      let n = 0;
      while (s.tegels.length && (n === 0 || performance.now() - t0 + s.gem <= ATOOMBOM.budget)) {
        n++;
        const t1 = performance.now();
        const tegel = s.tegels.pop();
        const lijst = this.tegelBlokken(w, s, tegel);
        if (!lijst.length) continue;
        if (++s.knal >= ATOOMBOM.knalElke) {
          s.knal = 0;
          const [x, z] = tegel, H = ATOOMBOM.tegel / 2;
          const h = Math.max(1, w.roofAt(Math.min(x + H, w.size[0] - 1), Math.min(z + H, w.size[2] - 1)));
          ctx.effecten?.brokken(x + H, h - 2, z + H, 8, lijst);
          ctx.effecten?.explosie(x + H * (0.5 + Math.random()), h, z + H * (0.5 + Math.random()), 7);
        }
        ctx.change(lijst, { settle: ATOOMBOM.bezinken });
        s.gem += (performance.now() - t1 - s.gem) * 0.3;
      }
      if (!s.tegels.length) return 'klaar';
    },

    binnen(s, x, z) { return x >= s.box.x0 && x < s.box.x1 && z >= s.box.z0 && z < s.box.z1; },

    // De knal: wie in het kwart staat gaat dood, en het weghalen begint (tegels, de dichtstbijzijnde bij het
    // midden van het kwart als eerste: achteraan in de lijst, want pop()).
    knal(ctx, s) {
      const w = ctx.world, { x0, x1, z0, z1 } = s.box, T = ATOOMBOM.tegel;
      if (w.markering) w.markering.uMarkMate.value = 0;
      const p = ctx.player();
      if (p && !p.dead && this.binnen(s, p.pos.x, p.pos.z)) p.damage(Infinity, 'atoombom');
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      s.tegels = [];
      for (let z = z0; z < z1; z += T) for (let x = x0; x < x1; x += T) s.tegels.push([x, z, Math.hypot(x + T / 2 - cx, z + T / 2 - cz)]);
      s.tegels.sort((a, b) => b[2] - a[2]);
      ctx.hud?.message([['De atoombom is ingeslagen!', 'rood']]);
    },

    // Alle blokken van een tegel (alleen binnen het kwart), tot de hoogste plek waar iets staat (+2 voor planten).
    tegelBlokken(w, s, [tx, tz]) {
      const [sx, sy, sz] = w.size, T = ATOOMBOM.tegel, b = w.blocks, lijst = [];
      for (let z = tz; z < Math.min(tz + T, s.box.z1); z++)
        for (let x = tx; x < Math.min(tx + T, s.box.x1); x++) {
          const top = Math.min(sy, w.roof[z * sx + x] + 2);
          for (let y = 0; y < top; y++) if (b[(y * sz + z) * sx + x]) lijst.push([x, y, z, 0]);
        }
      return lijst;
    },

    stop(ctx) {
      if (ctx.world.markering) ctx.world.markering.uMarkMate.value = 0;
    },
  };
}
