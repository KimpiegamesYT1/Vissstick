// TNT-regen (TNT Rain), zoals bij Hypixel: "primed TNT will randomly fall from the sky. After hitting a solid block,
// the TNT will ignite and explode". Blijft tot het einde van het potje.
// - Willekeurig over de map (alleen boven kolommen waar iets staat). Knippert al tijdens het vallen (primed).
// - Vallen zoals in Minecraft (zwaartekracht 0,04 per tick, demping 0,98); bij het raken van een vast blok de knal
//   blijft hij nog `lont` ticks (2 s) liggen en knallen. In water zakt hij langzaam en sloopt de knal niets.
// - Kettingreactie: TNT vlak bij een knal wordt weggeslingerd (zijn lont loopt gewoon door).
//
// Online (plan-multiplayer.md stap 6): het server-deel (server/tntregen.js) kiest waar TNT valt en wanneer hij knalt, en
// verandert de blokken. Het browser-deel krijgt "nieuw" (begin van de val) en "knal" (met de weggeslingerde TNT), rekent
// de val zelf door met dezelfde stap (stapTnt: voorspelbaar) en tekent hem (ctx.effecten.tnt, één InstancedMesh,
// vloeiend tussen de ticks). Bij een knal rekent de browser de schade voor de eigen speler uit, met de blokken nog heel.
// Berichten: zie server/tntregen.js. In de oefenmodus draaien beide delen in de browser (zend gaat direct naar ontvang).
//
// Zuinig met rekenwerk (zie docs/disasters/rampen.md):
// - Alle knallen van één tick gaan in één wijziging (één keer licht en chunks bijwerken), en hooguit `maxKnallen`
//   per tick: de rest schuift een tick op.
// - Natuurkunde per TNT: alleen de eigen kolom bekijken (geen botsingen opzij).

import { explosieSpeler, explosieBeeld } from '../explosie.js';
import { TNTREGEN, maakServer, stapTnt, tntTop, tntVloeibaar, nieuweTnt } from './server/tntregen.js';

export { TNTREGEN };

export function tntregen() {
  return {
    id: 'tntregen',
    naam: 'TNT-regen',
    soort: 'primair',
    kleur: 'rood',
    tekst: 'TNT valt uit de lucht! Zoek dekking!',

    server: maakServer(),

    start(ctx, s) {
      const w = ctx.world;
      s.top = tntTop(w);
      s.liquid = tntVloeibaar(w);
      s.tnt = [];   // dezelfde array blijft: ctx.effecten.tnt houdt hem vast
      ctx.effecten?.tnt(s.tnt);
    },

    ontvang(ctx, s, m) {
      if (m.nieuw) {
        const [nr, x, y, z] = m.nieuw;
        s.tnt.push(nieuweTnt(nr, x, y, z));
      } else if (m.knal) {
        const i = s.tnt.findIndex(t => t.nr === m.knal);
        if (i >= 0) s.tnt.splice(i, 1);
        for (const [nr, vx, vy, vz] of m.kick) {
          const o = s.tnt.find(t => t.nr === nr);
          if (o) { o.vx = vx; o.vy = vy; o.vz = vz; }
        }
        explosieSpeler(ctx, m.x, m.y, m.z, { straal: TNTREGEN.straal, schade: TNTREGEN.schade, oorzaak: 'tnt' });
        explosieBeeld(ctx, m.x, m.y, m.z, TNTREGEN.straal, !m.nat);
      } else if (m.tnt) {   // toestand voor wie later binnenkomt
        s.tnt.length = 0;
        for (const [nr, x, y, z, vx, vy, vz, lont, leeftijd, nat] of m.tnt) {
          const t = nieuweTnt(nr, x, y, z);
          Object.assign(t, { vx, vy, vz, lont, leeftijd, nat: !!nat });
          s.tnt.push(t);
        }
      }
    },

    tick(ctx, s) {
      // De val doorrekenen voor het beeld; de knal zelf komt van de server (tot dan blijft hij liggen).
      let weg = false;
      const plons = (x, y, z) => ctx.effecten?.spetters(x, y, z, 10);
      for (const t of s.tnt) { stapTnt(ctx.world, s.top, s.liquid, t, plons); if (t.weg) weg = true; }
      if (weg) {
        const over = s.tnt.filter(t => !t.weg);
        s.tnt.length = 0;
        s.tnt.push(...over);
      }
    },

    stop(ctx, s) {
      s.tnt.length = 0;
      ctx.effecten?.tnt(null);
    },
  };
}
