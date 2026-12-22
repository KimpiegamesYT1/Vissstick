// Meteorenregen, server-deel (plan-rampen-server.md): waar en wanneer meteoren komen, hun vlucht, de inslag (blokken weg)
// en het vuur. Zonder Three.js: draait op de server (modules/disasters/rampen.js laadt deze map vanzelf) en in de
// oefenmodus in de browser. Uitleg en berichten: ../meteoren.js.

import { explosieBlokken } from '../../explosie.js';
import { valExplosie } from '../../valblokken.js';
import { vuurVoor, vuurToestand, vuurOntvang } from '../../vuurlogica.js';
import { intensiteit } from '../../intensiteit.js';

export const id = 'meteoren';

export const METEOREN = {
  wacht: [10, 26],        // ticks tussen twee meteoren (0,5-1,3 s; was 0,6-1,5 s)
  max: 10,                // tegelijk in de lucht (was 9)
  gericht: 0.4,           // kans dat hij binnen `richtStraal` van een speler mikt
  richtStraal: 8,
  helling: [20, 75],      // graden onder de horizon
  snelheid: 1.2,          // blokken per tick (24 blok/s)
  maxPad: 150,            // blokken: zo ver terug langs de baan hooguit
  boven: 60,              // blokken boven de map waar hij uiterlijk begint
  rand: 6,                // blokken buiten de map waar hij begint
  maxLeeftijd: 400,       // ticks: dan is hij hoe dan ook weg
  maxKnallen: 2,          // per tick; de rest wacht een tick
  straal: 4,              // zoals TNT
  schade: 24,             // halve hartjes vlak bij het midden (voltreffer ±9,5 hartjes); 2 blokken weg ±5,5 hartjes
  raakStraal: 0.9,        // blokken: zo dicht langs het midden van een speler = voltreffer (ontploft op de speler)
  kracht: 1.1,
  vuurStraal: 4.5,
  vuurAantal: 10,
  tint: 0x9a4020,         // donker roodoranje (de koepel mengt ernaar, zie lucht.tint)
  tintMate: 0.95,         // hoog: lineair mengen met een restje blauw geeft anders paars
  sintelRond: 25,         // blokken rond de speler
  sintelPerTick: 3,
  schudBereik: 35,        // blokken: binnen deze afstand trilt het beeld bij een inslag (dichterbij harder)
  bezinken: 40,
};

// Per paletblok: stopt een meteoor hier (vast of vloeibaar, geen plant)? En is het vloeibaar (dan geen sloop en geen vuur)?
export function meteoorTabellen(w) {
  return {
    stop: Uint8Array.from(w.info, b => !b.air && !b.plant && (b.material?.vast || b.material?.vloeibaar) ? 1 : 0),
    vloei: Uint8Array.from(w.info, b => b.material?.vloeibaar ? 1 : 0),
  };
}

// Getal afronden op 3 decimalen: server en browser rekenen de vlucht met precies dezelfde getallen.
const r3 = v => Math.round(v * 1000) / 1000;

// Eén stap van meteoor t (ook in de browser, voor het beeld). Geeft true als hij deze tick iets raakte (HIT gevuld).
export function vlieg(t, blocks, stop, sx, sy, sz) {
  t.px = t.x; t.py = t.y; t.pz = t.z;
  t.leeftijd++;
  t.x += t.vx; t.y += t.vy; t.z += t.vz;
  return trefBlok(blocks, stop, sx, sy, sz, t.px, t.py, t.pz, t.x, t.y, t.z);
}

// Het midden van de knal net boven het raakpunt (tegen de vliegrichting in terug).
export function opInslag(t) {
  const l = Math.hypot(t.vx, t.vy, t.vz) || 1;
  t.x = HIT[0] - t.vx / l * 0.4; t.y = HIT[1] - t.vy / l * 0.4; t.z = HIT[2] - t.vz / l * 0.4;
}

// Vliegt de meteoor deze tick (van px.. naar x..) langs het midden van een speler? Dan komt de knal daar.
function raakSpeler(spelers, t) {
  const dx = t.x - t.px, dy = t.y - t.py, dz = t.z - t.pz, l2 = dx * dx + dy * dy + dz * dz || 1;
  for (let i = 0; i < spelers.length; i++) {
    const sp = spelers[i];
    if (!sp.levend || !sp.pos) continue;
    const cx = sp.pos.x, cy = sp.pos.y + 0.9, cz = sp.pos.z;
    const k = Math.max(0, Math.min(1, ((cx - t.px) * dx + (cy - t.py) * dy + (cz - t.pz) * dz) / l2));
    const qx = t.px + dx * k, qy = t.py + dy * k, qz = t.pz + dz * k;
    if (!(Math.hypot(qx - cx, qy - cy, qz - cz) <= METEOREN.raakStraal)) continue;   // ook NaN: geen voltreffer
    t.x = qx; t.y = qy; t.z = qz;
    return true;
  }
  return false;
}

export const HIT = [0, 0, 0, 0];   // resultaat van de DDA: x, y, z (inslagpunt), blok (of HIT[1] = -1: de leegte in)

// Meteoor als bericht (vlucht vanaf hier): [nr, x, y, z, vx, vy, vz, sd, leeftijd].
const alsLijst = t => [t.nr, t.x, t.y, t.z, t.vx, t.vy, t.vz, t.sd, t.leeftijd];

export function maakServer() {
  return {
    start(ctx, s) {
      Object.assign(s, meteoorTabellen(ctx.world));
      s.m = [];
      s.knallen = [];
      s.lijst = [];
      s.knal = [];
      s.wacht = 30;
      s.nr = 0;
    },

    // Laatste 20 s van het spel (golven.js, eindfase): heftiger. 15 dec 2026.
    eindfase(ctx, s) { s.eind = true; s.wacht = Math.min(s.wacht, 1); },   // 4× zoveel meteoren (was 2×)

    tick(ctx, s) {
      const w = ctx.world, [sx, sy, sz] = w.size, rnd = ctx.random;
      const m = s.m;

      // Nieuwe meteoor: één bericht met de hele vlucht (de browser rekent hem zelf).
      if (--s.wacht <= 0) {
        s.wacht = (METEOREN.wacht[0] + rnd() * (METEOREN.wacht[1] - METEOREN.wacht[0])) / (s.eind ? 4 : 1) / intensiteit(ctx);
        if (m.length < METEOREN.max * (s.eind ? 4 : 1)) {
          const t = nieuw(ctx, s);
          if (t) ctx.zend({ m: alsLijst(t) });
        }
      }

      // Vliegen en botsen. Meteoren die vorige tick niet mochten knallen (te veel), staan al op hun inslagpunt.
      const knallen = s.knallen;
      knallen.length = 0;
      let spelers = null;
      for (let i = m.length - 1; i >= 0; i--) {
        const t = m[i];
        if (!t.inslag) {
          if (vlieg(t, w.blocks, s.stop, sx, sy, sz)) {
            if (HIT[1] < 0) { m.splice(i, 1); ctx.zend({ weg: t.nr }); continue; }   // de leegte in: weg
            t.inslag = true;
            t.nat = s.vloei[HIT[3]] === 1;
            opInslag(t);
          } else if (raakSpeler(spelers ||= ctx.spelers(), t)) {
            t.inslag = true; t.nat = false;   // voltreffer: knal op de speler (t.x/y/z gezet door raakSpeler)
          } else if (t.y < -10 || t.leeftijd > METEOREN.maxLeeftijd) { m.splice(i, 1); continue; }   // de browser doet hetzelfde
        }
        if (t.inslag) knallen.push(t);
      }

      // Knallen (hooguit maxKnallen per tick), samen in één wijziging. De rest wacht een tick.
      // Eerst het bericht (de browsers rekenen de schade met de blokken nog heel), dan de blokken, dan het vuur.
      if (knallen.length) {
        const lijst = s.lijst, knal = s.knal;
        lijst.length = 0; knal.length = 0;
        const n = Math.min(knallen.length, METEOREN.maxKnallen);
        for (let k = 0; k < n; k++) {
          const t = knallen[k];
          m.splice(m.indexOf(t), 1);
          const van = lijst.length;
          explosieBlokken(w, t.x, t.y, t.z, { straal: METEOREN.straal, sloop: !t.nat, verzamel: lijst, random: rnd });
          valExplosie(ctx, t.x, t.y, t.z, lijst, van);   // een paar blokken vliegen weg (blokken staan nog)
          knal.push(t.nr, r3(t.x), r3(t.y), r3(t.z), t.nat ? 1 : 0);
        }
        ctx.zend({ knal });
        if (lijst.length) ctx.change(lijst, { settle: METEOREN.bezinken });
        for (let k = 0; k < n; k++) {
          const t = knallen[k];
          if (!t.nat) vuurVoor(ctx).ontsteekRond(t.x, t.y, t.z, METEOREN.vuurStraal, METEOREN.vuurAantal, 'meteoren');
        }
      }
    },

    stop(ctx, s) { if (s.m) s.m.length = 0; },

    // Voor wie later binnenkomt: de meteoren in de lucht (vanaf hun huidige stand) en het vuur.
    toestand(ctx, s) {
      return { alle: s.m.filter(t => !t.inslag).map(alsLijst), vuur: vuurToestand(ctx) };
    },

    // Klik op vuur ({ vuurUit }).
    ontvang(ctx, s, spelerId, b) { vuurOntvang(ctx, spelerId, b); },
  };
}

// Een meteoor zoeken: doelpunt, richting, en zo ver terug langs de baan dat hij buiten de map (of ruim boven) begint.
function nieuw(ctx, s) {
  const w = ctx.world, [sx, sy, sz] = w.size, rnd = ctx.random;
  let tx = -1, tz = -1;
  if (rnd() < METEOREN.gericht) {   // op een willekeurige (levende) speler
    const sp = ctx.spelers().filter(p => p.levend && p.pos);
    if (sp.length) {
      const p = sp[(rnd() * sp.length) | 0].pos;
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * METEOREN.richtStraal;
      tx = Math.floor(p.x + Math.cos(a) * r); tz = Math.floor(p.z + Math.sin(a) * r);
      if (!w.roofAt(tx, tz)) tx = -1;
    }
  }
  for (let k = 0; tx < 0 && k < 20; k++) {   // een kolom waar iets staat
    const x = Math.floor(rnd() * sx), z = Math.floor(rnd() * sz);
    if (w.roofAt(x, z)) { tx = x; tz = z; }
  }
  if (tx < 0) return null;
  const ty = w.roofAt(tx, tz);
  const a = rnd() * Math.PI * 2;
  const el = (METEOREN.helling[0] + rnd() * (METEOREN.helling[1] - METEOREN.helling[0])) * Math.PI / 180;
  const h = Math.cos(el), v = METEOREN.snelheid;
  const vx = r3(Math.cos(a) * h * v), vz = r3(Math.sin(a) * h * v), vy = r3(-Math.sin(el) * v);
  const ex = tx + 0.5, ez = tz + 0.5;
  // Terug langs de baan (tegen de vliegrichting in) tot buiten de rand of hoog genoeg.
  const R = METEOREN.rand;
  let n = METEOREN.maxPad / v;
  if (vx > 0) n = Math.min(n, (ex + R) / vx); else if (vx < 0) n = Math.min(n, (ex - sx - R) / vx);
  if (vz > 0) n = Math.min(n, (ez + R) / vz); else if (vz < 0) n = Math.min(n, (ez - sz - R) / vz);
  n = Math.min(n, (sy + METEOREN.boven - ty) / -vy);
  n = Math.max(n, 20);   // nooit pal voor je neus beginnen
  const x = r3(ex - vx * n), y = r3(ty - vy * n), z = r3(ez - vz * n);
  const t = { nr: ++s.nr, x, y, z, px: x, py: y, pz: z, vx, vy, vz, leeftijd: 0, sd: r3(rnd()), inslag: false, nat: false };
  s.m.push(t);
  return t;
}

// Stapt van (ax, ay, az) naar (bx, by, bz) door de blokken (DDA). Geeft true als er een vast blok of vloeistof geraakt
// wordt (of de leegte onder y 0: dan is HIT[3] = 0 en HIT[1] = -1); HIT = inslagpunt. Buiten de map vliegen telt niet mee.
export function trefBlok(blocks, stop, sx, sy, sz, ax, ay, az, bx, by, bz) {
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
