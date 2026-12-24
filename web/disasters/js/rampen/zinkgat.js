// Zinkgat (Sinkhole), zoals bij Hypixel: "The ground in a random area will begin to give way! While SINKHOLE is
// active, blocks will begin to crumble, fall, and disappear in an expanding spherical radius from a random
// location. A crumbling sound and block breaking animations happen near the edge of the sinkhole to warn nearby
// players before blocks are broken. Sinkhole is a persistent disaster and will last until the end of the game."
// - Middelpunt: een willekeurige kolom op het bebouwde deel (niet te dicht bij de rand), op het oppervlak.
// - Het gat begint klein (straal 0,6) en wordt 0,45 blok/s breder tot ±34 (na ±75 s). De bol zakt daarbij mee: het
//   middelpunt ligt k · a onder het oppervlak (a = straal van het gat boven), zodat de rand boven precies met die
//   snelheid groeit. Aan het eind ligt het middelpunt halverwege oppervlak en bodem en gaat de bol door de bodem van
//   de map (een gat naar de leegte). Alles binnen de bol verdwijnt, behalve onbreekbare blokken (sterkte Infinity).
//   Water en planten gaan dus wel mee: het gat slikt alles, en een plant op een weggezakt blok zweeft niet. Daarna
//   blijft de ramp aan (persistent), maar er verdwijnt niets meer.
// - Waarschuwing: per kolom barst het hoogste blok dat nog staat (eerst het dak, daarna de bodem of wand van de kom)
//   zodra het horizontaal binnen 2 blokken van de rand van het gat op zijn hoogte komt: barst 1 → 2 → 3 (dezelfde
//   markering als Brekende grond), met elke tick een paar kruimelwolkjes. Weggezakte blokken laten een paar stukjes
//   naar beneden vallen.
// - Geen eigen schade: je valt zelf (valschade of de leegte). oorzaak() maakt daar 'zinkgat' van als je in het gat valt.
//
// Server-deel (server/zinkgat.js): de plek, het groeien, de sortering, de barsten en het weghalen (ctx.change). Browser-deel
// (hier): krijgt de plek en de stand ({ start, x, z, y0, k, max, a }), de barsten ({ m: [kode, …] }) en een paar
// vallende stukjes ({ v }), en tekent die (world.markeerBlok, kruimels, stukjes); rekent de groei zelf mee, voor
// oorzaak() (doodsbericht) en de kruimels bij blokken die bijna wegzakken.
//
// Zuinig met rekenwerk (zie docs/disasters/rampen.md):
// - Bij de start worden alle blokken van de grootste bol één keer gesorteerd op het moment dat ze wegzakken (telsortering
//   in emmers van 0,25, typed arrays); per tick hoeft alleen de nieuwe schil gelezen te worden (op de server).
// - Het weghalen gaat per cel van cel³ blokken, elk één ctx.change, met een tijdsbudget per tick (de rest
//   schuift door naar de volgende tick).
// - De barsten tekent de videokaart (world.markeerBlok), hooguit één upload per tick.

import { MARK, leesKode } from './voeten.js';
import { ZINKGAT, maakServer } from './server/zinkgat.js';

export { ZINKGAT };

export function zinkgat() {
  return {
    id: 'zinkgat',
    naam: 'Zinkgat',
    soort: 'primair',     // Hypixel: persistent, tot het einde van het potje
    kleur: 'cyaan',
    tekst: 'De grond zakt weg!',
    // Voorstel voor de DOOD-tabel in disasters.html.
    doodsberichten: ['werd opgeslokt door het Zinkgat', 'keek niet uit waar je liep en struikelde in het Zinkgat'],

    server: maakServer(),

    start(ctx, s) {
      s.c = null;           // middelpunt op het oppervlak { x, z }, van het server-deel
      s.y0 = 0;             // het oppervlak (de hoogte waar het gat begint)
      s.k = 0;              // diepte van het middelpunt per blok straal van het gat boven (het middelpunt zakt mee)
      s.max = 0;            // grootste straal van het gat boven
      s.a = 0;              // straal van het gat aan het oppervlak (groeit met dezelfde formule als op de server)
      s.r = 0;              // straal van de bol
      s.cy = 0;             // hoogte van het middelpunt
      s.t = 0;
      s.groei = 1;          // eindfase: 2 (van de server)
      s.laatstIn = -1e9;    // tick waarop de speler voor het laatst in de bol was (voor het doodsbericht)
      s.mk = new Map();     // kolom -> [x, y, z, fase 1..3]: de barsten die nu staan
      s.kr = [];            // de barsten van fase 2 en 3 (voor de kruimels), opnieuw opgebouwd als er iets veranderde
      s.krOud = true;
      ctx.world.blokMarkering.aan();
    },

    ontvang(ctx, s, bericht) {
      const w = ctx.world, [sx, , sz] = w.size;
      if (bericht.groei) s.groei = bericht.groei;
      if (bericht.start) {
        s.c = { x: bericht.x, z: bericht.z };
        s.y0 = bericht.y0; s.k = bericht.k; s.max = bericht.max; s.a = bericht.a;
        s.r = s.a * Math.hypot(1, s.k);
        s.cy = s.y0 - s.k * s.a;
        if (s.a < s.max) ctx.effecten?.ring?.(s.c.x, s.y0 + 1.2, s.c.z, Math.max(10, s.a * 2), 1.2, 0xc8ac80, 0.6);
        if (bericht.nieuw) ctx.hud?.message([['Zinkgat: ', 'cyaan'], ['rond (' + Math.floor(bericht.x) + ', ' + Math.floor(bericht.z) + ') zakt de grond weg!', 'grijs']]);
      }
      if (bericht.m) for (const v of bericht.m) {
        const [i, fase] = leesKode(v);
        const x = i % sx, z = Math.floor(i / sx) % sz, y = Math.floor(i / (sx * sz)), kol = z * sx + x;
        if (fase === 0) {
          w.markeerBlok(x, y, z, -1, MARK.barst);
          if (s.mk.get(kol)?.[1] === y) s.mk.delete(kol);
        } else {
          w.markeerBlok(x, y, z, fase - 1, MARK.barst);
          s.mk.set(kol, [x, y, z, fase]);
        }
        s.krOud = true;
      }
      // Weggezakte blokken: een paar stukjes die vallen (het weghalen komt erna).
      if (bericht.v) {
        const lijst = [];
        for (let k = 0; k + 2 < bericht.v.length; k += 3) lijst.push([bericht.v[k], bericht.v[k + 1], bericht.v[k + 2]]);
        ctx.effecten?.vallen?.(lijst, 0, lijst.length);
      }
    },

    tick(ctx, s) {
      const Z = ZINKGAT;
      s.t++;
      if (!s.c) return;
      s.a = Math.min(s.max, s.a + Z.snelheid * s.groei / ctx.tps);
      s.r = s.a * Math.hypot(1, s.k);
      s.cy = s.y0 - s.k * s.a;
      const p = ctx.player();
      if (p && !p.dead && Math.hypot(p.pos.x - s.c.x, p.pos.y - s.cy, p.pos.z - s.c.z) <= s.r + Z.marge) s.laatstIn = s.t;

      // Gruis en een lichte trilling bij de rand, stofzuilen uit de diepte (alleen beeld).
      const fx = ctx.effecten;
      if (fx && p && !p.dead && s.t % 4 === 0) {
        const d = Math.hypot(p.pos.x - s.c.x, p.pos.z - s.c.z) - s.a;
        const q = Math.max(0, Math.min(1, 1 - d / 24));
        fx.sfeer?.('zinkgat', q > 0 ? 'gruis' : null, q * 0.7);
        if (s.a < s.max && q > 0) fx.schud = Math.max(fx.schud || 0, 0.22 * q);
      }
      // Stofrand langs het gat: wolken die van de rand opkomen.
      if (s.t % 2 === 0 && s.a > 1) {
        const h = Math.random() * 6.2832;
        fx?.stofwolk?.(s.c.x + Math.cos(h) * s.a, s.y0 + 0.3, s.c.z + Math.sin(h) * s.a, -Math.cos(h) * 1.5, -Math.sin(h) * 1.5);
      }
      // Stofring over de grond, alleen zolang het gat groeit.
      if (s.t % 24 === 0 && s.a > 1 && s.a < s.max) fx?.ring?.(s.c.x, s.y0 + 1.2, s.c.z, s.a * 1.7 + 3, 1.1, 0xc8ac80, 0.7);
      if (s.t % 5 === 0 && s.a > 1) {
        const h = Math.random() * 6.2832, d = Math.random() * s.a * 0.7;
        fx?.stofzuil?.(s.c.x + Math.cos(h) * d, Math.max(1, s.y0 - 5), s.c.z + Math.sin(h) * d, 14);
      }

      // Kruimels: elke tick een paar bij blokken die bijna wegzakken.
      if (ctx.effecten) {
        if (s.krOud) { s.kr = [...s.mk.values()].filter(b => b[3] >= 2); s.krOud = false; }
        for (let j = 0; j < Math.min(s.kr.length, Z.kruimels); j++) {
          const b = s.kr[Math.floor(Math.random() * s.kr.length)];
          ctx.effecten.kruimels(b[0], b[1], b[2], 3);
        }
      }
      ctx.world.blokMarkering.bijwerken();
    },

    // Doodsbericht: een val of de leegte binnen (of net naast of onder) het gat. pos = plek van de speler.
    oorzaak(ctx, s, cause, pos) {
      if (cause !== 'val' && cause !== 'void') return null;
      if (!s?.c || !pos) return null;
      return s.t - s.laatstIn <= 3 * ctx.tps ? 'zinkgat' : null;   // de laatste 3 s in de bol geweest
    },

    // De barsten gaan weg; wat al weg is, blijft weg.
    stop(ctx, s) {
      const w = ctx.world;
      for (const [x, y, z] of s.mk.values()) w.markeerBlok(x, y, z, -1, MARK.barst);
      w.blokMarkering.bijwerken();
      w.blokMarkering.uit();
      ctx.effecten?.sfeer?.('zinkgat', null);
    },
  };
}
