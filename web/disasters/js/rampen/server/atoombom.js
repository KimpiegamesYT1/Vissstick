// Atoombom, server-deel (plan-rampen-server.md): kiest het kwart, bepaalt de kleurfases en de knal, en haalt het kwart
// daarna tegel voor tegel weg. Zonder Three.js: draait op de server en in de oefenmodus in de browser. Uitleg: ../atoombom.js.
// Berichten naar de browsers (zend, klein):
//   { start: 1, box: [x0, z0, x1, z1], kant }   begin (browser zet de markering en meldt het)
//   { fase: f }                                 f = 0 geel, 1 oranje, 2 rood (aftellen)
//   { knal: 1 }                                 de knal: wie in het kwart staat gaat dood, het weghalen begint
//   { boom: [x, z, h] }                         tegel (om de zoveel) die weg gaat: knalbeeld op (x, h, z)
// toestand(): { box, kant, fase, tf (ticks sinds het begin van de fase), knal } voor wie later binnenkomt.

export const id = 'atoombom';

export const ATOOMBOM = {
  fasen: [              // [kleur, seconden, mate]: zo lang is het kwart zo gekleurd
    [0xd29a2c, 4, 0.9],   // geel   } zoals Hypixel: de blokken worden gele, oranje en rode
    [0xc2652c, 4, 0.9],   // oranje } hardened clay (terracotta), dus gedekte kleuren die het
    [0xb03a2c, 4, 0.92],  // rood   } blok bijna helemaal bedekken (de textuur schemert nog door)
  ],
  aftellen: 5,          // seconden, daarna de knal (het kwart blijft rood en knippert)
  tegel: 8,             // 8×8 kolommen: een tegel van 16×16 kostte tot 16 ms licht in één tick
  budget: 5,            // ms per tick voor het weghalen (minstens één tegel per tick)
  bezinken: 60,         // ms: chunks vrijwel meteen herbouwen (er is toch niets meer te zien)
  knalElke: 4,          // tegels tussen twee knal-effecten tijdens het weghalen
};

export function maakServer() {
  return {
    start(ctx, s) {
      const w = ctx.world, [sx, , sz] = w.size;
      // Het deel van de map waar iets staat (de rest is leegte), en daarvan een willekeurig kwart.
      let x0 = sx, z0 = sz, x1 = 0, z1 = 0;
      for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++)
        if (w.roof[z * sx + x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); z0 = Math.min(z0, z); z1 = Math.max(z1, z + 1); }
      const mx = Math.round((x0 + x1) / 2), mz = Math.round((z0 + z1) / 2);
      const k = Math.floor(ctx.random() * 4);
      s.box = { x0: k & 1 ? mx : 0, x1: k & 1 ? sx : mx, z0: k & 2 ? mz : 0, z1: k & 2 ? sz : mz };
      s.kant = (k & 2 ? 'zuid' : 'noord') + (k & 1 ? 'oost' : 'west');
      s.t = 0;            // ticks sinds de start
      s.fase = -1;
      s.tf = 0;           // ticks sinds het begin van de fase
      s.tegels = null;    // na de knal: nog weg te halen tegels
      s.knal = 0;
      s.gem = 2;          // ms: gemiddelde tijd per tegel (voor het budget)
      ctx.zend({ start: 1, box: [s.box.x0, s.box.z0, s.box.x1, s.box.z1], kant: s.kant });
    },

    tick(ctx, s) {
      const w = ctx.world, tps = ctx.tps;
      s.t++; s.tf++;
      if (!s.tegels) {
        let t = s.t / tps, f = 0;
        while (f < ATOOMBOM.fasen.length && t >= ATOOMBOM.fasen[f][1]) t -= ATOOMBOM.fasen[f++][1];
        if (f !== s.fase) { s.fase = f; s.tf = 0; ctx.zend({ fase: f }); }
        if (f >= ATOOMBOM.fasen.length && ATOOMBOM.aftellen - t <= 0) this.knal(ctx, s);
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
          ctx.zend({ boom: [x, z, h] });   // vóór de blokken: de browser pakt er nog brokstukken uit
        }
        ctx.change(lijst, { settle: ATOOMBOM.bezinken });
        s.gem += (performance.now() - t1 - s.gem) * 0.3;
      }
      if (!s.tegels.length) return 'klaar';
    },

    // De knal: het weghalen begint (tegels, de dichtstbijzijnde bij het midden van het kwart als eerste:
    // achteraan in de lijst, want pop()).
    knal(ctx, s) {
      const { x0, x1, z0, z1 } = s.box, T = ATOOMBOM.tegel;
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      s.tegels = [];
      for (let z = z0; z < z1; z += T) for (let x = x0; x < x1; x += T) s.tegels.push([x, z, Math.hypot(x + T / 2 - cx, z + T / 2 - cz)]);
      s.tegels.sort((a, b) => b[2] - a[2]);
      ctx.zend({ knal: 1 });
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

    toestand(ctx, s) {
      return { box: [s.box.x0, s.box.z0, s.box.x1, s.box.z1], kant: s.kant, fase: s.fase, tf: s.tf, knal: s.tegels ? 1 : 0 };
    },
  };
}
