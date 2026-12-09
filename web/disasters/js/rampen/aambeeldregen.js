// Aambeeldregen (Anvil Rain), zoals bij Hypixel: "Anvils will start falling from the sky! ... Hit players are killed
// unless they are wearing a hard hat. Anvils will also break the blocks they land on except if they are material
// blocks (e.g. iron, quartz, hardened clay, etc.). Anvil Rain is a persistent disaster". Blijft tot het einde van het potje.
// Doodsberichten (Hypixel): "forgot an umbrella for Anvil Rain" / "thought the Anvil Rain was actual rain" /
// "was pancaked by Anvil Rain".
//
// Keuzes:
// - Om de 4-8 ticks (0,2-0,4 s) valt er één aambeeld, ergens willekeurig boven een kolom waar iets staat; hooguit
//   `max` tegelijk. Vallen zoals TNT-regen (zwaartekracht 0,04, demping 0,98); in water zakt hij langzaam.
// - Raakt een aambeeld de speler (overlap met de speler, ook tussen twee ticks door): meteen dood (player.damage(Infinity)).
//   TODO Hard Hat (powerup): met helm overleeft hij de treffer (komt met de powerups).
// - Landt het op een breekbaar blok, dan breekt dat ene blok (de wiki: "break the blocks they land on"); een plant
//   erbovenop gaat mee. Materiaalblokken breken niet: sterkte >= `materiaal` (klei/terracotta 4, kwarts 5, metaal 6) of
//   onbreekbaar (Infinity). Steen en baksteen (3) en alles zwakkers breken dus wel. Water breekt niet maar remt.
//   Valt hij de kaart uit (y < -20), dan is hij weg.
// - Een aambeeld dat landt, verdwijnt (het palet van de kaart heeft geen aambeeld-blok dat we mogen neerzetten, en een
//   stapel liggende aambeelden zou de kaart dichtstoppen en de hit-detectie ingewikkeld maken).
//
// Zuinig met rekenwerk (zie docs/disasters/rampen.md):
// - Natuurkunde per aambeeld alleen in de eigen kolom. Alle blokken van één tick gaan in één ctx.change.
// - Het tekenen doet js/aambeelden.js: één InstancedMesh, vloeiend tussen de ticks, geen draw call zonder aambeelden.

import { Aambeelden } from '../aambeelden.js';

export const AAMBEELDREGEN = {
  elke: [4, 8],         // ticks tussen twee aambeelden (0,2-0,4 s)
  max: 32,              // zoveel aambeelden tegelijk, hooguit
  materiaal: 4,         // blokken met sterkte >= dit (klei, kwarts, metaal) of onbreekbaar breken niet: het aambeeld verdwijnt
  breed: 0.5,           // halve breedte van het aambeeld (voor de treffer)
  hoog: 1,              // hoogte van het aambeeld (voor de treffer)
  cluster: 8,           // blokken breken in één tick alleen binnen zoveel blokken van de eerste (licht en chunks blijven klein)
  kruimels: 5,          // stukjes per gebroken blok
  bezinken: 40,         // ms: chunks vrijwel meteen herbouwen
};

export function aambeeldregen() {
  return {
    id: 'aambeeldregen',
    naam: 'Aambeeldregen',
    soort: 'secundair',   // Hypixel: "persistent", tot het einde van het potje
    kleur: 'rood',
    tekst: 'Aambeelden vallen uit de lucht! Zoek dekking!',

    start(ctx, s) {
      const w = ctx.world;
      s.top = Float32Array.from(w.info, b => {   // hoogte van de bovenkant van het blok (0 = valt erdoorheen)
        if (b.air || b.plant || !b.material?.vast) return 0;
        let h = 0;
        for (const bx of b.boxes) h = Math.max(h, bx[4]);
        return Math.min(1, h);
      });
      s.sterk = Uint8Array.from(w.info, b => {   // 1 = materiaalblok of onbreekbaar: breekt niet, het aambeeld verdwijnt
        const st = b.material?.sterkte;
        return st === Infinity || st === -1 || st >= AAMBEELDREGEN.materiaal ? 1 : 0;
      });
      s.nat = Uint8Array.from(w.info, b => b.material?.vloeibaar ? 1 : 0);
      s.lijst = [];
      s.random = 0;
      s.rot = 0;
      const group = ctx.effecten?.group;
      s.beeld = group ? new Aambeelden(group, s.lijst, ctx.tps || 20) : null;
    },

    tick(ctx, s) {
      const w = ctx.world, [sx, sy, sz] = w.size, A = AAMBEELDREGEN;
      const p = ctx.player();

      // Nieuw aambeeld boven de map.
      if (--s.random <= 0) {
        s.random = A.elke[0] + Math.floor(Math.random() * (A.elke[1] - A.elke[0] + 1));
        if (s.lijst.length < A.max) for (let k = 0; k < 20; k++) {   // een kolom zoeken waar iets staat
          const x = Math.floor(Math.random() * sx), z = Math.floor(Math.random() * sz);
          if (!w.roofAt(x, z)) continue;
          const y = sy + 4 + Math.random() * 6;
          s.lijst.push({ x: x + 0.5, y, z: z + 0.5, px: x + 0.5, py: y, pz: z + 0.5, vy: 0, draai: Math.random() < 0.5 });
          break;
        }
      }

      const breek = [];
      let weg = false;
      const n = s.lijst.length, start = n ? s.rot++ % n : 0;   // elke tick een andere eerste: eerlijk bij wachten
      for (let k = 0; k < n; k++) {
        const t = s.lijst[(start + k) % n], vyOud = t.vy;
        t.py = t.y; t.px = t.x; t.pz = t.z;
        const bx = Math.floor(t.x), bz = Math.floor(t.z);
        const blok = y => (y >= 0 && y < sy ? w.blocks[(y * sz + bz) * sx + bx] : 0);
        const nat = s.nat[blok(Math.floor(t.y + 0.3))];
        if (nat && !t.nat) ctx.effecten?.spetters(t.x, t.y + 0.5, t.z, 14);   // plons
        t.nat = nat;
        t.vy = nat ? Math.max(t.vy - 0.02, -0.12) * 0.9 : (t.vy - 0.04) * 0.98;
        const ny = t.y + t.vy;

        // Treffer: de speler zit tussen de oude en de nieuwe hoogte van het aambeeld (en ervoor 1 hoog).
        if (p && !p.dead && Math.abs(p.pos.x - t.x) < A.breed + 0.3 && Math.abs(p.pos.z - t.z) < A.breed + 0.3
          && p.pos.y < Math.max(t.py, ny) + A.hoog && p.pos.y + 1.8 > Math.min(t.py, ny)) {
          p.damage(Infinity, 'aambeeld');
        }

        // Landen: het eerste blok met een bovenkant tussen de oude en de nieuwe hoogte.
        let geland = false, wacht = false;
        for (let y = Math.floor(t.y - 1e-4); y >= Math.floor(ny) && y >= 0; y--) {
          const id = blok(y), h = s.top[id];
          if (h && ny <= y + h && t.y >= y + h - 0.6) {
            geland = true;
            t.y = y + h;
            // Breken alleen vlak bij de eerste breuk van deze tick (licht bijwerken is anders te duur): de rest wacht een tick.
            if (!s.sterk[id] && breek.length && (Math.abs(bx - breek[0][0]) > A.cluster || Math.abs(bz - breek[0][2]) > A.cluster
              || Math.abs(y - breek[0][1]) > A.cluster)) { wacht = true; t.y = t.py; t.vy = vyOud; break; }
            if (s.sterk[id]) { ctx.effecten?.kruimels(bx, y, bz, 3); t.weg = weg = true; }   // materiaal: heel, aambeeld weg
            else {
              ctx.effecten?.kruimels(bx, y, bz, A.kruimels);
              breek.push([bx, y, bz, 0]);
              // Een plant of iets anders zonder vorm erbovenop gaat mee (anders zweeft hij).
              const boven = blok(y + 1);
              if (boven && !w.info[boven].boxes.length && !w.info[boven].water) breek.push([bx, y + 1, bz, 0]);
              t.weg = weg = true;   // de wiki: het breekt het blok waar het op landt, en is dan weg
            }
            break;
          }
        }
        if (!geland && !wacht) t.y = ny;
        if (t.y < -20) t.weg = weg = true;
      }

      if (breek.length) ctx.change(breek, { settle: A.bezinken });
      if (weg) {
        const over = s.lijst.filter(t => !t.weg);
        s.lijst.length = 0;
        s.lijst.push(...over);   // zelfde array: het beeld houdt hem vast
      }
      s.beeld?.nieuweTick();
    },

    stop(ctx, s) {
      s.lijst.length = 0;
      s.beeld?.weg();
      s.beeld = null;
    },
  };
}
