// Zinkgat (Sinkhole), zoals bij Hypixel: "The ground in a random area will begin to give way! While SINKHOLE is
// active, blocks will begin to crumble, fall, and disappear in an expanding spherical radius from a random
// location. A crumbling sound and block breaking animations happen near the edge of the sinkhole to warn nearby
// players before blocks are broken. Sinkhole is a persistent disaster and will last until the end of the game."
// - Middelpunt: een willekeurige kolom op het bebouwde deel (niet te dicht bij de rand), op het oppervlak.
// - Het middelpunt ligt diep (halverwege oppervlak en bodem); de bol begint net onder het oppervlak en groeit gestaag
//   (0,35 blok/s) tot hij door de bodem van de map gaat (een gat naar de leegte) en het gat boven ±15 blokken straal is; alles binnen de bol verdwijnt, behalve onbreekbare blokken
//   (sterkte Infinity). Water en planten gaan dus wel mee: het gat slikt alles, en een plant op een weggezakt blok
//   zweeft niet. Daarna blijft de ramp aan (persistent), maar er verdwijnt niets meer.
// - Waarschuwing: per kolom barst het hoogste blok dat nog staat (eerst het dak, daarna de bodem of wand van de kom)
//   zodra het horizontaal binnen 2 blokken van de rand van het gat op zijn hoogte komt: barst 1 → 2 → 3 (dezelfde
//   markering als Brekende grond), met elke tick een paar kruimelwolkjes. Weggezakte blokken laten een paar stukjes
//   naar beneden vallen.
// - Geen eigen schade: je valt zelf (valschade of de leegte). oorzaak() maakt daar 'zinkgat' van als je in het gat valt.
//
// Server-deel (server/zinkgat.js): de plek, het groeien, de sortering, de barsten en het weghalen (ctx.change). Browser-deel
// (hier): krijgt de plek en groei ({ start, c, d, max, a }), de barsten ({ m: [kode, …] }) en een paar vallende stukjes
// ({ v }), en tekent die (world.markeerBlok, kruimels, stukjes); rekent de straal zelf mee, voor oorzaak() (doodsbericht)
// en de kruimels bij blokken die bijna wegzakken.
//
// Zuinig met rekenwerk (zie docs/disasters/rampen.md):
// - Bij de start worden alle blokken in de grootste bol één keer op afstand gesorteerd (telsortering in emmers van
//   0,25 blok, typed arrays); per tick hoeft alleen de nieuwe schil gelezen te worden (op de server).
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
      s.c = null;           // middelpunt { x, y, z }, van het server-deel
      s.r = 0;              // straal van de bol (we rekenen hem mee met dezelfde formule als de server)
      s.t = 0;
      s.laatstIn = -1e9;    // tick waarop de speler voor het laatst in de bol was (voor het doodsbericht)
      s.mk = new Map();     // kolom -> [x, y, z, fase 1..3]: de barsten die nu staan
      s.kr = [];            // de barsten van fase 2 en 3 (voor de kruimels), opnieuw opgebouwd als er iets veranderde
      s.krOud = true;
      ctx.world.blokMarkering.aan();
    },

    ontvang(ctx, s, bericht) {
      const w = ctx.world, [sx, , sz] = w.size;
      if (bericht.start) {
        const [x, y, z] = bericht.c;
        s.c = { x, y, z };
        s.d = bericht.d; s.max = bericht.max; s.a = bericht.a;
        s.r = Math.min(s.max, Math.max(ZINKGAT.start, s.a < 0 ? s.d + s.a : Math.hypot(s.d, s.a)));
        if (bericht.nieuw) ctx.hud?.message([['Zinkgat: ', 'cyaan'], ['rond (' + Math.floor(x) + ', ' + Math.floor(z) + ') zakt de grond weg!', 'grijs']]);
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
      s.a += Z.snelheid / ctx.tps;
      s.r = Math.min(s.max, Math.max(Z.start, s.a < 0 ? s.d + s.a : Math.hypot(s.d, s.a)));
      const p = ctx.player();
      if (p && !p.dead && Math.hypot(p.pos.x - s.c.x, p.pos.y - s.c.y, p.pos.z - s.c.z) <= s.r + Z.marge) s.laatstIn = s.t;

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
    },
  };
}
