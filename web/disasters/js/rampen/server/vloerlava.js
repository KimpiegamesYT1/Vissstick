// De vloer is lava, server-deel (plan-multiplayer.md stap 6). Zonder Three.js: draait op de server en in de oefenmodus in
// de browser. Uitleg van de ramp zelf: ../vloerlava.js.
// Hier: per levende speler op de grond alle blokken die hem dragen (binnen één blok één; op een rand twee, op een
// hoekpunt vier), de tijd per blok, en het omzetten naar lava (of obsidiaan naast water) via ctx.change. De kleur zelf
// is beeld: de browser krijgt per tick één bericht { m: [kode, …] } met alleen wat veranderde (kode = blokindex × 8 +
// 0 weg | 1..3 fase 0..2, zie voeten.js).
// toestand() geeft dezelfde lijst voor alle blokken die nu gekleurd zijn (laatkomer, herladen).

import { blokkenOnderVoeten, veranderbaar, maakKode } from '../voeten.js';
import { stroomVast } from '../../stroming.js';

export const id = 'vloerlava';

export const VLOERLAVA = {
  perKleur: 10,         // ticks per kleur (0,5 s): geel → oranje → rood, na 1,5 s lava ("quickly")
  naNa: 4,              // ticks dat de kleur nog blijft nadat het blok lava is (tot de chunk opnieuw gebouwd is)
  bezinken: 0,          // ms: de chunk meteen herbouwen (de kleur gaat zo weer uit)
};

const BUREN = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]];

export function maakServer() {
  return {
    start(ctx, s) {
      const w = ctx.world;
      s.blokken = new Map();    // blokindex -> { x, y, z, id, t } (t = ticks sinds iemand erop stapte)
      s.nagloei = [];           // [i, x, y, z, ticks]: al lava, kleur nog even laten staan
      s.kan = veranderbaar(w);  // wat lava kan worden
      s.water = Uint8Array.from(w.info, b => b.water ? 1 : 0);
    },

    tick(ctx, s) {
      const w = ctx.world, [sx, , sz] = w.size, P = VLOERLAVA.perKleur;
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
        const fase = b.t / P;
        if (fase < 3) { (m ||= []).push(maakKode(i, fase + 1)); continue; }
        s.blokken.delete(i);
        if (w.blocks[i] !== b.id) { (m ||= []).push(maakKode(i, 0)); continue; }   // intussen al iets anders (ramp)
        const obs = this.naastWater(w, s, b);
        lijst.push([b.x, b.y, b.z, obs ? w.header.blok.obsidiaan : w.header.blok.lava]);
        if (!obs) stroomVast(w, b.x, b.y, b.z);   // deze lava stroomt niet ("lava source which does not flow", js/stroming.js)
        s.nagloei.push([i, b.x, b.y, b.z, VLOERLAVA.naNa]);
      }
      for (let k = s.nagloei.length - 1; k >= 0; k--) {
        const n = s.nagloei[k];
        if (--n[4] > 0) continue;
        if (!s.blokken.has(n[0])) (m ||= []).push(maakKode(n[0], 0));
        s.nagloei.splice(k, 1);
      }
      if (m) ctx.zend({ m });
      if (lijst.length) ctx.change(lijst, { settle: VLOERLAVA.bezinken });
    },

    naastWater(w, s, { x, y, z }) {
      for (const [dx, dy, dz] of BUREN) if (s.water[w.getBlock(x + dx, y + dy, z + dz)]) return true;
      return false;
    },

    // Alles wat nu gekleurd is: blokken die kleuren, en lava waar de kleur nog even blijft (fase rood).
    toestand(ctx, s) {
      const m = [];
      const P = VLOERLAVA.perKleur;
      for (const [i, b] of s.blokken) m.push(maakKode(i, Math.min(2, Math.floor(b.t / P)) + 1));
      for (const n of s.nagloei) m.push(maakKode(n[0], 3));
      return m.length ? { m } : null;
    },
  };
}
