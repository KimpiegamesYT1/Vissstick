// Aambeeldregen, server-deel (plan-rampen-server.md). Zonder Three.js: draait op de server (modules/disasters/rampen.js
// laadt deze map vanzelf) en in de oefenmodus in de browser. Uitleg over het gedrag: ../aambeeldregen.js.
//
// Wat draait waar:
// - Server: kiest waar en wanneer een aambeeld valt (om de 1-2 ticks, ±13 per seconde, iets meer dan Hypixel, hooguit `max`),
//   rekent elke tick de val, beslist het landen en breekt het blok (sctx.change). De val zelf is voorspelbaar, dus er
//   gaat maar één bericht per aambeeld heen. Een aambeeld landt op het eerste vaste blok onder zich, ook in een gat of
//   onder een overhang en bij de hoogste valsnelheid. Het breekt precies ÉÉN blok: het blok waar het op landt (zoals op
//   Hypixel; de massa doet het werk). Een plant erboven gaat mee; materiaal- en onbreekbare blokken blijven heel
//   (dan verdwijnt het aambeeld). Zit het al in een blok, dan gaat het naar de bovenkant in plaats van erdoorheen; is
//   er niets om op te landen, dan verdwijnt het onderaan.
// - Browser: rekent met dezelfde `val()` de val na voor het beeld (en voor de treffer op de eigen speler: schade blijft
//   daar), en haalt het aambeeld weg als de server zegt dat het geland is. Een treffer telt één keer per aambeeld.
//
// Berichten (server -> browser, naar ontvang(); alles in arrays, getallen afgerond):
//   { a: [[nr, x, y, z, draai, vy], …] }   nieuwe aambeelden (hooguit één per 1-3 ticks); ook de toestand voor laatkomers
//   { w: [[nr, bx, by, bz, soort], …] }    aambeelden die weg zijn; soort 0 = blok gebroken, 1 = materiaal (heel), -1 = de kaart uit

import { shapeBoxes } from '../../shapes.js';
import { intensiteit, telOpnieuw } from '../../intensiteit.js';

export const id = 'aambeeldregen';

export const AAMBEELDREGEN = {
  elke: [1, 2],         // ticks tussen twee aambeelden (gemiddeld 1,5: ±13 per seconde; was 1-3)
  max: 96,              // zoveel aambeelden tegelijk, hooguit (was 64)
  materiaal: 4,         // blokken met sterkte >= dit (klei, kwarts, metaal) of onbreekbaar breken niet: het aambeeld verdwijnt
  breed: 0.5,           // halve breedte van het aambeeld (voor de treffer)
  hoog: 1,              // hoogte van het aambeeld (voor de treffer)
  cluster: 8,           // blokken breken in één tick alleen binnen zoveel blokken van de eerste (licht en chunks blijven klein)
  kruimels: 5,          // stukjes per gebroken blok
  bezinken: 40,         // ms: chunks vrijwel meteen herbouwen
};

// Tabellen per blok-id van de wereld (één keer per ramp).
export function maakTabellen(w) {
  // (De server-wereld heeft geen boxes per blok: die komen uit de vorm in het palet.)
  const boxes = w.header.palette.map(p => shapeBoxes(p[2]));
  const top = Float32Array.from(w.info, (b, i) => {   // hoogte van de bovenkant van het blok (0 = valt erdoorheen)
    if (b.air || b.plant || !b.material?.vast) return 0;
    let h = 0;
    for (const bx of boxes[i]) h = Math.max(h, bx[4]);
    return Math.min(1, h);
  });
  const sterk = Uint8Array.from(w.info, b => {   // 1 = materiaalblok of onbreekbaar: breekt niet, het aambeeld verdwijnt
    const st = b.material?.sterkte;
    return st === Infinity || st === -1 || st >= AAMBEELDREGEN.materiaal ? 1 : 0;
  });
  const nat = Uint8Array.from(w.info, b => b.material?.vloeibaar ? 1 : 0);
  const vormloos = Uint8Array.from(w.info, (b, i) => !boxes[i].length && !b.water ? 1 : 0);   // plant e.d.: gaat mee
  return { top, sterk, nat, vormloos };
}

// Klein kratervlak: het landingblok plus buren in een halve bol met straal ±1,5. Alleen op hetzelfde niveau (dy 0) en
// één laag eronder (dy −1), dus nooit omhoog de lucht in en nooit dieper dan één laag. De volgorde is van dichtbij naar
// verder weg; op volle grond blijven de kandidaat-buren onder de landing over (samen ±6 blokken), in een wand vult de
// zelfde lijst aan tot de harde grens van 7. Lucht, planten, vloeistoffen, materiaalblokken en onbreekbare blokken
// vallen af. Planten boven een weggehaald blok gaan apart mee (tab.vormloos).
const KRATER = [
  [0, 0, 0],                                                    // het landingblok zelf
  [0, -1, 0],                                                   // er direct onder
  [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1],                // zelfde niveau, naast
  [1, -1, 0], [-1, -1, 0], [0, -1, 1], [0, -1, -1],             // één laag eronder, naast
  [1, 0, 1], [1, 0, -1], [-1, 0, 1], [-1, 0, -1],              // zelfde niveau, schuin
];
const KRATER_MAX = 1;   // alleen het landingblok (de rest van KRATER doet zo niet mee; laten staan voor als het weer groter moet)

// Eén tick van de val van aambeeld t (server en browser rekenen hetzelfde). Zet t.px/py/pz (vorige plek), t.vyOud,
// t.nat, t.plons (net in het water gevallen), t.vy en t.ny (de hoogte als er niets in de weg zit). Landt hij, dan is
// t.ly het blok (y) waarop, t.lid het blok-id en t.lh de hoogte van de bovenkant (anders t.ly = -1). t.y verandert
// hier niet: de aanroeper zet het op t.ny of op t.ly + t.lh (of laat het staan als hij nog moet wachten).
//
// Landen is bewust streng: we beginnen in de cel waar de onderkant van het aambeeld nu zit en zakken tot de nieuwe
// hoogte. Het eerste vaste blok met een bovenkant in dat stuk is de landing; verder kijken we niet. Zit het aambeeld
// al (diep) in een vast blok, dan gaat het naar de bovenkant van dat blok in plaats van erdoorheen. Zo kan één
// aambeeld nooit door een blok zakken of een blok onder zijn landing overslaan, ook niet bij de hoogste valsnelheid
// (ongeveer 2 blokken per tick) of in een gat/overhang.
export function val(t, w, tab) {
  const [sx, sy, sz] = w.size;
  t.vyOud = t.vy;
  t.py = t.y; t.px = t.x; t.pz = t.z;
  const bx = Math.floor(t.x), bz = Math.floor(t.z);
  const blok = y => (y >= 0 && y < sy ? w.blocks[(y * sz + bz) * sx + bx] : 0);
  const nat = tab.nat[blok(Math.floor(t.y + 0.3))];
  t.plons = !!nat && !t.nat;
  t.nat = nat;
  t.vy = nat ? Math.max(t.vy - 0.02, -0.12) * 0.9 : (t.vy - 0.04) * 0.98;
  const ny = t.ny = t.y + t.vy;
  t.ly = -1;
  // Landen: het eerste vaste blok onder de onderkant (de bovenkant ligt tussen de oude en de nieuwe hoogte).
  const y0 = Math.floor(t.y), yEind = Math.floor(ny);
  for (let y = y0; y >= yEind && y >= 0; y--) {
    const id = blok(y), h = tab.top[id];
    if (!h) continue;
    const boven = y + h;
    if (y === y0 && t.y < boven) { t.ly = y; t.lid = id; t.lh = h; break; }   // zit er al in: naar de bovenkant
    if (boven <= t.y + 1e-6 && ny <= boven) { t.ly = y; t.lid = id; t.lh = h; break; }
  }
}

const r2 = v => Math.round(v * 100) / 100;

export function maakServer() {
  return {
    start(ctx, s) {
      s.tab = maakTabellen(ctx.world);
      s.lijst = [];
      s.nr = 0;
      s.random = 0;
      s.rot = 0;
    },

    // Laatste 20 s van het spel (golven.js, eindfase): heftiger. 15 dec 2026.
    eindfase(ctx, s) { s.eind = true; },   // 2× zoveel aambeelden

    tick(ctx, s) {
      const w = ctx.world, [sx, sy, sz] = w.size, A = AAMBEELDREGEN, tab = s.tab;

      // Nieuw aambeeld boven de map.
      let nieuw = null;
      if (--s.random <= 0) {
        s.random = s.eind ? 1 : telOpnieuw(s.random, A.elke[0] + Math.floor(ctx.random() * (A.elke[1] - A.elke[0] + 1)), intensiteit(ctx));   // eind: elke tick (2×)
        if (s.lijst.length < A.max) for (let k = 0; k < 20; k++) {   // een kolom zoeken waar iets staat
          const x = Math.floor(ctx.random() * sx), z = Math.floor(ctx.random() * sz);
          if (!w.roofAt(x, z)) continue;
          const y = sy + 4 + ctx.random() * 6;
          const t = { nr: ++s.nr, x: x + 0.5, y, z: z + 0.5, px: x + 0.5, py: y, pz: z + 0.5, vy: 0, draai: ctx.random() < 0.5 };
          s.lijst.push(t);
          nieuw = [[t.nr, t.x, r2(y), t.z, t.draai ? 1 : 0, 0]];
          break;
        }
      }
      if (nieuw) ctx.zend({ a: nieuw });   // de browser begint met dezelfde val (y, vy = 0) en rekent hem zelf na

      let breek = null, weg = null, wegBer = null, gebroken = null;
      const n = s.lijst.length;
      // Wie het langst wacht op zijn inslag gaat eerst (anders hangt een aambeeld bij pech wel 12 ticks stil boven de grond);
      // wacht er niemand, dan elke tick een andere eerste.
      let start = n ? s.rot++ % n : 0, langst = 0;
      for (let k = 0; k < n; k++) if (s.lijst[k].wacht > langst) { langst = s.lijst[k].wacht; start = k; }
      for (let k = 0; k < n; k++) {
        const t = s.lijst[(start + k) % n];
        if (t.weg || t.gebroken) continue;   // harde grens: een aambeeld breekt hooguit één keer (en is dan weg)
        val(t, w, tab);
        let wacht = false;
        if (t.ly >= 0) {
          const y = t.ly, bx = Math.floor(t.x), bz = Math.floor(t.z), sterk = tab.sterk[t.lid];
          // Breken alleen vlak bij de eerste breuk van deze tick (licht bijwerken is anders te duur): de rest wacht een tick.
          if (!sterk && breek && (Math.abs(bx - breek[0][0]) > A.cluster || Math.abs(bz - breek[0][2]) > A.cluster
            || Math.abs(y - breek[0][1]) > A.cluster)) { wacht = true; t.wacht = (t.wacht || 0) + 1; t.vy = t.vyOud; }
          else {
            t.y = y + t.lh;
            if (sterk) (wegBer ||= []).push([t.nr, bx, y, bz, 1]);   // materiaal: heel, aambeeld weg
            else {
              t.gebroken = true;   // één breek-actie per aambeeld: een klein kratervlak rond het landingblok
              (wegBer ||= []).push([t.nr, bx, y, bz, 0]);
              gebroken ||= new Set();
              // Landing + buren in een halve bol (zelfde niveau en één laag eronder), hard begrensd op 7 breekbare
              // blokken. Meerdere aambeelden die in dezelfde tick op hetzelfde blok landen, voegen het blok maar één keer toe.
              let aantal = 0;
              for (let o = 0; o < KRATER.length && aantal < KRATER_MAX; o++) {
                const dx = KRATER[o][0], dy = KRATER[o][1], dz = KRATER[o][2];
                const kx = bx + dx, ky = y + dy, kz = bz + dz;
                if (kx < 0 || kx >= sx || kz < 0 || kz >= sz || ky < 0 || ky >= sy) continue;
                const id = w.blocks[(ky * sz + kz) * sx + kx];
                if (!tab.top[id] || tab.sterk[id] || tab.nat[id]) continue;   // alleen vaste, breekbare, droge blokken
                aantal++;
                const ki = (ky * sz + kz) * sx + kx;
                if (!gebroken.has(ki)) { gebroken.add(ki); (breek ||= []).push([kx, ky, kz, 0]); }
                // Een plant of iets anders zonder vorm boven een weggehaald blok gaat mee (anders zweeft hij).
                const boven = ky + 1 < sy ? w.blocks[((ky + 1) * sz + kz) * sx + kx] : 0;
                if (boven && tab.vormloos[boven]) {
                  const pi = ((ky + 1) * sz + kz) * sx + kx;
                  if (!gebroken.has(pi)) { gebroken.add(pi); (breek ||= []).push([kx, ky + 1, kz, 0]); }
                }
              }
            }
            t.weg = true; weg = true;   // de wiki: het breekt het blok waar het op landt, en is dan weg
          }
        } else t.y = t.ny;
        if (!wacht && !t.weg && !(t.y >= -20)) { t.weg = weg = true; (wegBer ||= []).push([t.nr, Math.floor(t.x), 0, Math.floor(t.z), -1]); }
      }

      if (breek) ctx.change(breek, { settle: A.bezinken });
      if (wegBer) ctx.zend({ w: wegBer });
      if (weg) {
        let j = 0;
        for (let i = 0; i < s.lijst.length; i++) if (!s.lijst[i].weg) s.lijst[j++] = s.lijst[i];
        s.lijst.length = j;
      }
    },

    // Laatkomer of herlader: de aambeelden die nu vallen (met snelheid, zodat de val klopt).
    toestand(ctx, s) {
      if (!s.lijst.length) return null;
      return { a: s.lijst.map(t => [t.nr, t.x, r2(t.y), t.z, t.draai ? 1 : 0, r2(t.vy)]) };
    },
  };
}
