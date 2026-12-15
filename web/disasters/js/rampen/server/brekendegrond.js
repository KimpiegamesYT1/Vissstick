// Brekende grond, server-deel (plan-multiplayer.md stap 6). Zonder Three.js: draait op de server en in de oefenmodus in
// de browser. Uitleg van de ramp zelf: ../brekendegrond.js.
// Hier: per levende speler op de grond alle blokken die hem dragen (binnen één blok één; op een rand twee, op een
// hoekpunt vier), de tijd per blok en het weghalen via ctx.change. De barsten zijn beeld: de browser krijgt per tick
// één bericht { m: [kode, …] } met alleen wat veranderde (kode = blokindex × 8 + 0 weg | 1..3 barst 1..3 | 4 breekt
// nu: kruimels, dan weg; zie voeten.js).
// Dat bericht gaat vóór de blokwijziging, zodat de browser de kruimels nog in de kleur van het blok kan maken.
// toestand() geeft de lijst van alle blokken die nu barsten (laatkomer, herladen).

import { blokkenOnderVoeten, veranderbaar, vormen, maakKode } from '../voeten.js';

export const id = 'brekendegrond';

export const BREKENDEGROND = {
  perStap: 15,          // ticks per barststap (0,75 s): na 2,25 s is het blok weg ("slowly crumble")
  bezinken: 0,          // ms: de chunk meteen herbouwen, anders zie je het gat te laat
};

export function maakServer() {
  return {
    start(ctx, s) {
      const w = ctx.world;
      s.blokken = new Map();    // blokindex -> { x, y, z, id, t } (t = ticks sinds iemand erop stapte)
      s.kan = veranderbaar(w);  // wat kan breken
      s.vorm = vormen(w);
    },

    // Laatste 20 s van het spel (golven.js, eindfase): heftiger. 15 dec 2026.
    eindfase(ctx, s) { s.eind = true; },   // blokken breken 2× zo snel

    tick(ctx, s) {
      const w = ctx.world, P = s.eind ? Math.round(BREKENDEGROND.perStap / 2) : BREKENDEGROND.perStap;
      let m = null;   // wat er deze tick te melden valt (alleen aanmaken als er iets is)

      // Onder de voeten van elke levende speler op de grond: per speler ÉÉN blok tegelijk. Sta je op een rand (twee
      // blokken) of hoekpunt (vier), dan eerst het blok onder je midden; pas als dat klaar is het volgende. Zo kun je
      // niet op de rand blijven staan, maar gaan ze ook niet allemaal tegelijk.
      for (const sp of ctx.spelers()) {
        if (!sp.pos.grond) continue;
        const onder = blokkenOnderVoeten(w, sp);
        if (onder.some(b => s.blokken.has(b.i))) continue;   // er is er al een bezig onder deze speler
        const b = onder.find(b => s.kan[b.id]);              // het midden eerst (blokkenOnderVoeten begint daar)
        if (!b) continue;
        s.blokken.set(b.i, { x: b.x, y: b.y, z: b.z, id: b.id, t: 0 });
        (m ||= []).push(maakKode(b.i, 1));
      }

      const lijst = [];
      for (const [i, b] of s.blokken) {
        b.t++;
        if (b.t % P !== 0) continue;
        const stap = b.t / P;
        if (stap < 3) { (m ||= []).push(maakKode(i, stap + 1)); continue; }
        s.blokken.delete(i);
        if (w.blocks[i] !== b.id) { (m ||= []).push(maakKode(i, 0)); continue; }   // intussen al iets anders (andere ramp)
        (m ||= []).push(maakKode(i, 4));
        lijst.push([b.x, b.y, b.z, 0]);
        // Iets zonder vorm erbovenop (bloem, gras) valt mee weg.
        const boven = w.getBlock(b.x, b.y + 1, b.z);
        if (boven && !s.vorm[boven].length && !w.info[boven].water) lijst.push([b.x, b.y + 1, b.z, 0]);
      }
      if (m) ctx.zend({ m });
      if (lijst.length) ctx.change(lijst, { settle: BREKENDEGROND.bezinken });
    },

    toestand(ctx, s) {
      const P = s.eind ? Math.round(BREKENDEGROND.perStap / 2) : BREKENDEGROND.perStap, m = [];
      for (const [i, b] of s.blokken) m.push(maakKode(i, Math.min(2, Math.floor(b.t / P)) + 1));
      return m.length ? { m } : null;
    },
  };
}
