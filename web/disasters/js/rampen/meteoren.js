// Meteorenregen (Meteor Shower), zoals bij Hypixel: "Fiery meteors rain down from above! Meteors are shot towards the map
// at random locations and directions. Meteor strikes cause explosions, which destroys and disperses blocks; ignite nearby
// blocks; and deal damage and knockback to players. Persistent." Zie docs/disasters/plan-meteoren.md.
// - Elke 1-2,5 s een meteoor, hooguit 6 tegelijk. 25% mikt binnen 8 blokken van de speler, de rest op een willekeurige kolom.
//   Hij begint buiten de map (of ruim boven de map) en vliegt recht, met een helling van 20-75 graden.
// - Elke tick een DDA van de oude naar de nieuwe stand door world.blocks: het eerste vaste blok of vloeistof is de inslag,
//   onder y 0 verdwijnt hij. Inslag: explosie (alles van één tick in één ctx.change, hooguit 2 per tick) en daarna brand
//   via ctx.vuur. In water sloopt de knal niets en komt er geen vuur.
// - Overal te zien: lucht-tint, sintels rond de speler, fel spoor. Het tekenen doet ctx.effecten.meteoren (zie effecten.js).
// - Geen allocaties in het gewone pad: de meteorenobjecten worden hergebruikt, de DDA schrijft in een vaste array.

import { explodeer } from '../explosie.js';

export const METEOREN = {
  wacht: [20, 50],        // ticks tussen twee meteoren (1-2,5 s)
  max: 6,                 // tegelijk in de lucht
  gericht: 0.25,          // kans dat hij binnen `richtStraal` van de speler mikt
  richtStraal: 8,
  helling: [20, 75],      // graden onder de horizon
  snelheid: 1.2,          // blokken per tick (24 blok/s)
  maxPad: 150,            // blokken: zo ver terug langs de baan hooguit
  boven: 60,              // blokken boven de map waar hij uiterlijk begint
  rand: 6,                // blokken buiten de map waar hij begint
  maxKnallen: 2,          // per tick; de rest wacht een tick
  straal: 4,             // zoals TNT
  schade: 20,             // halve hartjes vlak bij het midden (voltreffer ±8 hartjes); 2 blokken weg ±4,5 hartjes
  raakStraal: 0.9,        // blokken: zo dicht langs het midden van de speler = voltreffer (ontploft op de speler)
  kracht: 1.1,
  vuurStraal: 4.5,
  vuurAantal: 10,
  tint: 0x9a4020,       // donker roodoranje (de koepel mengt ernaar, zie lucht.tint)
  tintMate: 0.95,      // hoog: lineair mengen met een restje blauw geeft anders paars
  sintelRond: 25,         // blokken rond de speler
  sintelPerTick: 3,
  schudBereik: 35,        // blokken: binnen deze afstand trilt het beeld bij een inslag (dichterbij harder)
  bezinken: 40,
};

// Vliegt de meteoor deze tick (van px.. naar x..) langs het midden van de speler? Dan komt de knal daar.
function raakSpeler(p, t) {
  if (!p || p.dead) return false;
  const cx = p.pos.x, cy = p.pos.y + 0.9, cz = p.pos.z;
  const dx = t.x - t.px, dy = t.y - t.py, dz = t.z - t.pz, l2 = dx * dx + dy * dy + dz * dz || 1;
  const k = Math.max(0, Math.min(1, ((cx - t.px) * dx + (cy - t.py) * dy + (cz - t.pz) * dz) / l2));
  const qx = t.px + dx * k, qy = t.py + dy * k, qz = t.pz + dz * k;
  if (Math.hypot(qx - cx, qy - cy, qz - cz) > METEOREN.raakStraal) return false;
  t.x = qx; t.y = qy; t.z = qz;
  return true;
}

const HIT = [0, 0, 0, 0];   // resultaat van de DDA: x, y, z (inslagpunt), 1 = vloeistof

export function meteoren() {
  return {
    id: 'meteoren',
    naam: 'Meteorenregen',
    soort: 'primair',
    kleur: 'oranje',
    tekst: 'Meteoren vallen uit de lucht!',

    start(ctx, s) {
      const w = ctx.world;
      s.stop = Uint8Array.from(w.info, b => !b.air && !b.plant && (b.material?.vast || b.material?.vloeibaar) ? 1 : 0);
      s.vloei = Uint8Array.from(w.info, b => b.material?.vloeibaar ? 1 : 0);
      s.m = [];
      s.knallen = [];
      s.lijst = [];
      s.wacht = 30;
      ctx.effecten?.meteoren(s.m);
      ctx.lucht?.tint(METEOREN.tint, METEOREN.tintMate, 1);
    },

    tick(ctx, s) {
      const w = ctx.world, [sx, sy, sz] = w.size, fx = ctx.effecten;
      const m = s.m;

      // Nieuwe meteoor.
      if (--s.wacht <= 0) {
        s.wacht = METEOREN.wacht[0] + Math.random() * (METEOREN.wacht[1] - METEOREN.wacht[0]);
        if (m.length < METEOREN.max) nieuw(ctx, s);
      }

      // Vliegen en botsen. Meteoren die vorige tick niet mochten knallen (te veel), staan al op hun inslagpunt.
      const knallen = s.knallen;
      knallen.length = 0;
      const blocks = w.blocks, stop = s.stop;
      for (let i = m.length - 1; i >= 0; i--) {
        const t = m[i];
        if (!t.inslag) {
          t.px = t.x; t.py = t.y; t.pz = t.z;
          t.leeftijd++;
          t.x += t.vx; t.y += t.vy; t.z += t.vz;
          if (trefBlok(blocks, stop, sx, sy, sz, t.px, t.py, t.pz, t.x, t.y, t.z)) {
            if (HIT[1] < 0) { m.splice(i, 1); continue; }   // de leegte in: weg
            t.inslag = true;
            t.nat = s.vloei[HIT[3]] === 1;
            // Het midden van de knal net boven het raakpunt (tegen de vliegrichting in terug).
            const l = Math.hypot(t.vx, t.vy, t.vz) || 1;
            t.x = HIT[0] - t.vx / l * 0.4; t.y = HIT[1] - t.vy / l * 0.4; t.z = HIT[2] - t.vz / l * 0.4;
          } else if (raakSpeler(ctx.player(), t)) {
            t.inslag = true; t.nat = false;   // voltreffer: knal op de speler (t.x/y/z gezet door raakSpeler)
          } else if (t.y < -10 || t.leeftijd > 400) { m.splice(i, 1); continue; }
        }
        if (t.inslag) knallen.push(t);
      }

      // Knallen (hooguit maxKnallen per tick), samen in één wijziging. De rest wacht een tick.
      if (knallen.length) {
        const lijst = s.lijst;
        lijst.length = 0;
        const n = Math.min(knallen.length, METEOREN.maxKnallen);
        for (let k = 0; k < n; k++) {
          const t = knallen[k];
          m.splice(m.indexOf(t), 1);
          explodeer(ctx, t.x, t.y, t.z, { straal: METEOREN.straal, schade: METEOREN.schade, kracht: METEOREN.kracht, oorzaak: 'meteoren', verzamel: lijst, sloop: !t.nat });
          if (fx) {
            fx.schudden?.(t.x, t.y, t.z, METEOREN.schudBereik);
            if (!t.nat) fx.vonken(t.x, t.y, t.z, 14, 0xff7a1a);
            else fx.spetters?.(t.x, t.y + 0.5, t.z, 24, 0x3f76e4);   // plons
          }
        }
        if (lijst.length) ctx.change(lijst, { settle: METEOREN.bezinken });
        for (let k = 0; k < n; k++) {
          const t = knallen[k];
          if (!t.nat) ctx.vuur?.ontsteekRond(t.x, t.y, t.z, METEOREN.vuurStraal, METEOREN.vuurAantal, 'meteoren');
        }
      }

      // Overal te zien: gloeiende sintels rond de speler.
      const p = ctx.player();
      if (fx && p && !p.dead) fx.sintels(p.pos.x, p.pos.y + 4, p.pos.z, METEOREN.sintelRond, METEOREN.sintelPerTick);
    },

    stop(ctx, s) {
      if (s.m) s.m.length = 0;
      ctx.effecten?.meteoren(null);
      ctx.lucht?.tint(null);
    },
  };
}

// Een meteoor zoeken: doelpunt, richting, en zo ver terug langs de baan dat hij buiten de map (of ruim boven) begint.
function nieuw(ctx, s) {
  const w = ctx.world, [sx, sy, sz] = w.size;
  let tx = -1, tz = -1;
  const p = ctx.player();
  if (p && !p.dead && Math.random() < METEOREN.gericht) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * METEOREN.richtStraal;
    tx = Math.floor(p.pos.x + Math.cos(a) * r); tz = Math.floor(p.pos.z + Math.sin(a) * r);
    if (!w.roofAt(tx, tz)) tx = -1;
  }
  for (let k = 0; tx < 0 && k < 20; k++) {   // een kolom waar iets staat
    const x = Math.floor(Math.random() * sx), z = Math.floor(Math.random() * sz);
    if (w.roofAt(x, z)) { tx = x; tz = z; }
  }
  if (tx < 0) return;
  const ty = w.roofAt(tx, tz);
  const a = Math.random() * Math.PI * 2;
  const el = (METEOREN.helling[0] + Math.random() * (METEOREN.helling[1] - METEOREN.helling[0])) * Math.PI / 180;
  const h = Math.cos(el), v = METEOREN.snelheid;
  const vx = Math.cos(a) * h * v, vz = Math.sin(a) * h * v, vy = -Math.sin(el) * v;
  const ex = tx + 0.5, ez = tz + 0.5;
  // Terug langs de baan (tegen de vliegrichting in) tot buiten de rand of hoog genoeg.
  const R = METEOREN.rand;
  let n = METEOREN.maxPad / v;
  if (vx > 0) n = Math.min(n, (ex + R) / vx); else if (vx < 0) n = Math.min(n, (ex - sx - R) / vx);
  if (vz > 0) n = Math.min(n, (ez + R) / vz); else if (vz < 0) n = Math.min(n, (ez - sz - R) / vz);
  n = Math.min(n, (sy + METEOREN.boven - ty) / -vy);
  n = Math.max(n, 20);   // nooit pal voor je neus beginnen
  const x = ex - vx * n, y = ty - vy * n, z = ez - vz * n;
  s.m.push({ x, y, z, px: x, py: y, pz: z, vx, vy, vz, leeftijd: 0, sd: Math.random(), inslag: false, nat: false });
}

// Stapt van (ax, ay, az) naar (bx, by, bz) door de blokken (DDA). Geeft true als er een vast blok of vloeistof geraakt
// wordt (of de leegte onder y 0: dan is HIT[3] = 0 en HIT[1] = -1); HIT = inslagpunt. Buiten de map vliegen telt niet mee.
function trefBlok(blocks, stop, sx, sy, sz, ax, ay, az, bx, by, bz) {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  let x = Math.floor(ax), y = Math.floor(ay), z = Math.floor(az);
  const stx = dx > 0 ? 1 : -1, sty = dy > 0 ? 1 : -1, stz = dz > 0 ? 1 : -1;
  const tdx = dx ? Math.abs(1 / dx) : Infinity, tdy = dy ? Math.abs(1 / dy) : Infinity, tdz = dz ? Math.abs(1 / dz) : Infinity;
  let tx = dx ? (stx > 0 ? x + 1 - ax : ax - x) * tdx : Infinity;
  let ty = dy ? (sty > 0 ? y + 1 - ay : ay - y) * tdy : Infinity;
  let tz = dz ? (stz > 0 ? z + 1 - az : az - z) * tdz : Infinity;
  let t = 0;
  for (let n = 0; n < 24; n++) {
    if (y < 0) { HIT[0] = ax + dx * t; HIT[1] = -1; HIT[2] = az + dz * t; HIT[3] = 0; return true; }
    if (x >= 0 && z >= 0 && x < sx && z < sz && y < sy) {
      const b = blocks[(y * sz + z) * sx + x];
      if (stop[b]) { HIT[0] = ax + dx * t; HIT[1] = ay + dy * t; HIT[2] = az + dz * t; HIT[3] = b; return true; }
    }
    if (tx < ty && tx < tz) { t = tx; if (t > 1) return false; x += stx; tx += tdx; }
    else if (ty < tz) { t = ty; if (t > 1) return false; y += sty; ty += tdy; }
    else { t = tz; if (t > 1) return false; z += stz; tz += tdz; }
  }
  return false;
}
