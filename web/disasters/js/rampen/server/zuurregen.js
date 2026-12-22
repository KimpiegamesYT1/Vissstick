// Zuurregen, server-deel (plan-rampen-server.md): welke blokken oplossen. Zonder Three.js: draait op de server en in de
// oefenmodus in de browser. Uitleg: ../zuurregen.js. De browser tekent de regen, de barsten en de kruimels; de blokken
// komen van de server (ctx.change) en de barsten van de korte berichten { m: [kode, …] } (zoals Brekende grond).
// - Per tick krijgt een klein deel van de kolommen een willekeurige dosis zuur (alleen getallen optellen).
// - Als een blok genoeg zuur heeft, barst het eerst 3 stappen (0,9 s) en verdwijnt dan per tegel van 16×16, hooguit één
//   tegel per `flushElke` ticks: zo wordt het licht steeds in een klein gebied herberekend en een chunk na een tijdje
//   (bezinken) één keer herbouwd.

import { maakKode } from '../voeten.js';
import { intensiteit } from '../../intensiteit.js';

export const id = 'zuurregen';

export const ZUURREGEN = {
  raak: 0.05,           // deel van de kolommen dat per tick zuur krijgt
  seconden: 35,         // zo lang houdt sterkte 1 het gemiddeld vol (hout); wol/glas ±18 s, steen ±1¾ min, metaal ±3½ min
  tegel: 16,
  kraakPerStap: 6,      // ticks per barststap (0,3 s): 3 stappen = 0,9 s voor het blok weg is
  kruimelBereik: 24,    // blokken: binnen dit bereik valt er bij de eerste barst al een stukje af (browser)
  flushElke: 4,         // ticks tussen het weghalen van twee tegels
  bezinken: 1200,       // ms: chunks pas herbouwen als er even niets meer in verandert
  schade: 1,            // een half hartje (zoals Hypixel), meteen als je in het zuur komt ...
  schadeElke: 20,       // ... en daarna elke zoveel ticks. De wachttijd loopt door onder een dak,
                        // dus even schuilen en weer de regen in helpt niet om schade te ontlopen.
  kleur: 0x9ee86a,      // kleur van de regen
  lucht: 0x9fb38a,      // groengrijze lucht
};

// Markeringen onderweg: net als Brekende grond (zie ../voeten.js): 1..3 = barst 1..3, 4 = breekt nu (kruimels), 0 = weg.
export function maakServer() {
  return {
    start(ctx, s) {
      const w = ctx.world;
      const [sx, , sz] = w.size;
      // Sterkte per paletblok (Infinity = lost niet op: lucht, water, lava, onbreekbaar).
      s.sterkte = w.info.map(b => {
        const st = b.material?.sterkte;
        return b.air || b.material?.vloeibaar || !(st > 0) ? Infinity : st;
      });
      s.dose = new Float32Array(sx * sz);
      s.tilesX = Math.ceil(sx / ZUURREGEN.tegel);
      s.krakend = new Map();   // blokindex -> { x, y, z, id, stap, t } (barst eerst)
      s.pending = new Map();   // tegel -> [[x, y, z, id], ...] (barst klaar, wacht op weghalen)
      s.queued = new Set();    // blokindexen die al barsten of op de lijst staan
      s.flush = 0;
      s.perHit = 1 / (ZUURREGEN.seconden * ctx.tps * ZUURREGEN.raak);
    },

    // Laatste 20 s van het spel (golven.js, eindfase): heftiger. 15 dec 2026.
    eindfase(ctx, s) { s.eind = true; },   // 2× zoveel zuur (blokken gaan 2× zo snel)

    tick(ctx, s) {
      const w = ctx.world;
      const [sx, , sz] = w.size;
      const area = sx * sz, random = ctx.random;
      let m = null, change = null;   // m: barstberichten; change: blokken die nu echt weg mogen

      // Zuur op willekeurige kolommen.
      const hits = Math.ceil(area * ZUURREGEN.raak * (s.eind ? 2 : 1) * intensiteit(ctx));
      for (let h = 0; h < hits; h++) {
        const c = (random() * area) | 0;
        const top = w.roof[c];
        if (!top) continue;
        const i = (top - 1) * area + c;
        if (s.queued.has(i)) continue;
        const id = w.blocks[i], st = s.sterkte[id];
        if (st === Infinity) continue;
        s.dose[c] += s.perHit * (0.5 + random());
        if (s.dose[c] < st) continue;
        s.dose[c] = 0;
        // Genoeg zuur: eerst barsten (de browser tekent dat), daarna pas weg.
        s.krakend.set(i, { x: c % sx, y: top - 1, z: (c / sx) | 0, id, stap: 0, t: 0 });
        s.queued.add(i);
        (m ||= []).push(maakKode(i, 1));
      }

      // Barsten: elke `kraakPerStap` ticks een stap verder; daarna in de wachtrij voor het weghalen.
      for (const [i, e] of s.krakend) {
        if (w.blocks[i] !== e.id) {   // intussen veranderd (andere ramp): barst weg, niets weghalen
          s.krakend.delete(i);
          s.queued.delete(i);
          (m ||= []).push(maakKode(i, 0));
          continue;
        }
        if (++e.t < ZUURREGEN.kraakPerStap) continue;
        e.t = 0;
        if (++e.stap < 3) { (m ||= []).push(maakKode(i, e.stap + 1)); continue; }
        s.krakend.delete(i);
        const tile = ((e.z / ZUURREGEN.tegel) | 0) * s.tilesX + ((e.x / ZUURREGEN.tegel) | 0);
        let list = s.pending.get(tile);
        if (!list) s.pending.set(tile, list = []);
        list.push([e.x, e.y, e.z, e.id]);
      }

      // Hooguit één tegel tegelijk echt weghalen: de oudste (Map houdt de volgorde van toevoegen aan).
      if (++s.flush >= ZUURREGEN.flushElke && s.pending.size) {
        s.flush = 0;
        const [tile, list] = s.pending.entries().next().value;
        s.pending.delete(tile);
        change = [];
        for (const [x, y, z, id] of list) {
          const i = (y * sz + z) * sx + x;
          s.queued.delete(i);
          if (w.blocks[i] !== id) { (m ||= []).push(maakKode(i, 0)); continue; }   // intussen al iets anders
          (m ||= []).push(maakKode(i, 4));   // kruimels, daarna pas de blokwijziging
          change.push([x, y, z, 0]);
        }
      }

      // Eerst de barsten/kruimels, dan de blokken (de browser heeft het oude blok nog als hij de kruimels maakt).
      if (m) ctx.zend({ m });
      if (change?.length) ctx.change(change, { settle: ZUURREGEN.bezinken });
    },

    // Voor wie later binnenkomt: de blokken die nu barsten (de rest van de markering komt met de volgende stappen).
    toestand(ctx, s) {
      const [sx, , sz] = ctx.world.size, m = [];
      for (const [i, e] of s.krakend) m.push(maakKode(i, e.stap + 1));
      for (const list of s.pending.values()) for (const [x, y, z] of list) m.push(maakKode((y * sz + z) * sx + x, 3));
      return m.length ? { m } : null;
    },
  };
}
