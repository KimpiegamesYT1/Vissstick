// Withers, server-deel (plan-rampen-server.md): drie withers zweven in een ring om hun doelwit en schieten schedels op
// spelers die ze kunnen zien. Zonder Three.js: draait op de server en in de oefenmodus in de browser. Uitleg: ../withers.js.
// - Doelwit: elke wither kiest een levende speler uit sctx.spelers(): de speler die het minst door andere withers wordt
//   gevolgd (eerlijk verdeeld), bij gelijk de dichtstbijzijnde. Opnieuw kiezen als het doelwit weg of dood is en om de
//   `herkies` ticks. De ring (draaiend, krimpt zonder zicht) en de schoten gaan om/naar het doelwit.
// - Schedels: rechtdoor, geraakt wordt elke levende speler (doos) of een blok. De server rekent de vlucht uit;
//   de browsers krijgen start en richting één keer (sch) en tekenen zelf de vlucht.
// - Berichten (sctx.zend, naar ontvang() in de browser):
//     { w: [x, y, z, hoek, ...] }                            posities van alle withers, 10× per seconde (2 decimalen)
//     { sch: [id, x, y, z, vx, vy, vz, blauw] }               een schedel is afgevuurd (snelheid per tick)
//     { knal: [id, x, y, z, blauw] }                          schedel ingeslagen (komt vóór de blokken)
//   toestand(): { w, sch: [[…], …] } voor laatkomers.

import { explosieBlokken } from '../../explosie.js';
import { valExplosie } from '../../valblokken.js';
import { intensiteit } from '../../intensiteit.js';

export const id = 'withers';

export const WITHERS = {
  aantal: 3,
  schaal: 1.5,
  kopHoogte: 2.75,          // blokken boven de voeten (bij schaal 1,5 al meegerekend in de afvuurplek)
  // Zweven
  ring: 14, ringDichtbij: 6, // blokken van het doelwit; zonder zicht komen ze dichterbij
  boven: [4, 6.5],          // blokken boven de voeten van het doelwit (per wither anders)
  draai: 0.012,             // rad per tick dat de ring draait
  snelheid: 0.3, volg: 0.05, // blokken per tick (maximum), en hoe snel hij naar zijn plek schuift
  dak: 2,                   // minimaal boven het hoogste blok eronder
  zonder: 40,               // ticks zonder zicht voor hij dichterbij komt
  herkies: 200,             // ticks tussen twee keer een doelwit kiezen (10 s)
  stuurElke: 2,             // ticks tussen twee positieberichten (10 per seconde)
  // Schieten
  bereik: 48,               // blokken
  wacht: [40, 60],          // ticks tussen twee schoten van één wither (2-3 s)
  eerste: [30, 70],
  snelSchedel: 0.7,         // blokken per tick (14 blok/s)
  onnauwkeurig: 0.05,
  kansBlauw: 0.2,
  // Inslag
  straal: 2, schade: 8, kracht: 0.7,
  straalBlauw: 3, schadeBlauw: 12,
  bezinken: 40,
  // Wither-effect (browser)
  duur: 6,                  // s
  schadeEffect: 1,          // per seconde (halve hartjes)
  // Beeld
  tempo: 2,
};

export const PROJECTIEL = {
  max: 24,          // tegelijk
  grootte: 0.5,     // blokken
  leven: 160,       // ticks (8 s), daarna weg zonder knal
  raakX: 0.55, raakOnder: -0.3, raakBoven: 2.05,   // doos rond de speler (blokken, t.o.v. de voeten)
  rand: 6,          // blokken buiten de map waarna hij verdwijnt
};

// Is de lijn van (ax, ay, az) naar (bx, by, bz) vrij van vaste blokken? Hooguit `max` stappen (daarna: vrij).
export function zichtlijn(world, ax, ay, az, bx, by, bz, max = 96) {
  const solid = world.isSolidFull, blocks = world.blocks, [sx, sy, sz] = world.size;
  let x = Math.floor(ax), y = Math.floor(ay), z = Math.floor(az);
  const ex = Math.floor(bx), ey = Math.floor(by), ez = Math.floor(bz);
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const stx = Math.sign(dx), sty = Math.sign(dy), stz = Math.sign(dz);
  const tdx = stx ? Math.abs(1 / dx) : Infinity, tdy = sty ? Math.abs(1 / dy) : Infinity, tdz = stz ? Math.abs(1 / dz) : Infinity;
  let tx = stx ? (stx > 0 ? x + 1 - ax : ax - x) * tdx : Infinity;
  let ty = sty ? (sty > 0 ? y + 1 - ay : ay - y) * tdy : Infinity;
  let tz = stz ? (stz > 0 ? z + 1 - az : az - z) * tdz : Infinity;
  for (let n = 0; n < max && (x !== ex || y !== ey || z !== ez); n++) {
    if (tx < ty && tx < tz) { x += stx; tx += tdx; } else if (ty < tz) { y += sty; ty += tdy; } else { z += stz; tz += tdz; }
    if (x < 0 || y < 0 || z < 0 || x >= sx || y >= sy || z >= sz) continue;
    if (solid[blocks[(y * sz + z) * sx + x]]) return false;
  }
  return true;
}

const S = WITHERS;
const r2 = v => Math.round(v * 100) / 100;

export function maakServer() {
  return {
    start(sctx, s) {
      const w = sctx.world, [sx, sy, sz] = w.size, n = S.aantal;
      const rnd = ([a, b]) => a + sctx.random() * (b - a);
      s.rnd = rnd;
      s.n = n;
      s.x = new Float32Array(n); s.y = new Float32Array(n); s.z = new Float32Array(n);
      s.hoek = new Float32Array(n); s.boven = new Float32Array(n);
      s.cd = new Int32Array(n); s.zicht = new Uint8Array(n); s.zonder = new Int32Array(n);
      s.doel = new Array(n).fill(null);   // spelerId per wither
      s.tikken = 0; s.ring = sctx.random() * 6.28; s.volgNr = 1;
      s.lijst = [];
      // Schedels
      const m = PROJECTIEL.max;
      s.pn = 0;
      s.px = new Float32Array(m); s.py = new Float32Array(m); s.pz = new Float32Array(m);
      s.pvx = new Float32Array(m); s.pvy = new Float32Array(m); s.pvz = new Float32Array(m);
      s.pblauw = new Uint8Array(m); s.pleven = new Int32Array(m); s.pid = new Int32Array(m);
      const sp = sctx.spelers();
      const p = sp[0];
      const cx = p ? p.pos.x : sx / 2, cz = p ? p.pos.z : sz / 2, cy = p ? p.pos.y : sy / 2;
      for (let i = 0; i < n; i++) {
        // Ver weg en hoog beginnen, en naar binnen zweven.
        const a = s.ring + (i / n) * 6.2832;
        s.x[i] = Math.max(2, Math.min(sx - 2, cx + Math.cos(a) * (S.ring + 26)));
        s.z[i] = Math.max(2, Math.min(sz - 2, cz + Math.sin(a) * (S.ring + 26)));
        s.y[i] = Math.min(sy - 4, cy + 14);
        s.hoek[i] = Math.atan2(cz - s.z[i], cx - s.x[i]);
        s.cd[i] = Math.round(rnd(S.eerste));
        s.boven[i] = S.boven[0] + (S.boven[1] - S.boven[0]) * (i / Math.max(1, n - 1));
      }
      sctx.zend(positie(s));
    },

    // Laatste 20 s van het spel (golven.js, eindfase): heftiger. 15 dec 2026.
    eindfase(sctx, s) { s.eind = true; },   // 2× zo vaak schieten

    tick(sctx, s) {
      s.tikken++;
      const w = sctx.world, n = s.n, sp = sctx.spelers();
      const zie = sctx.doelen?.() ?? sp;   // onzichtbare spelers zien ze niet (items.md); een schedel raakt ze nog wel
      kiesDoelen(s, zie);
      // Eén zichtlijn per tick, om de beurt.
      const i0 = s.tikken % n, d0 = speler(zie, s.doel[i0]);
      if (d0) {
        const z = zichtlijn(w, s.x[i0], s.y[i0] + S.kopHoogte, s.z[i0], d0.pos.x, d0.pos.y + 1.2, d0.pos.z) ? 1 : 0;
        s.zicht[i0] = z;
        s.zonder[i0] = z ? 0 : s.zonder[i0] + n;
      }
      zweef(sctx, s, zie);
      // Schieten.
      if (zie.length) for (let i = 0; i < n; i++) {
        if (--s.cd[i] > 0) continue;
        s.cd[i] = Math.round(s.rnd(S.wacht) / (s.eind ? 2 : 1) / intensiteit(sctx));
        const d = speler(zie, s.doel[i]);
        if (d && s.zicht[i]) schiet(sctx, s, i, d);
      }
      // Schedels: vliegen, inslaan.
      s.lijst.length = 0;
      if (s.pn) vlieg(sctx, s, sp);
      if (s.lijst.length) sctx.change(s.lijst, { settle: S.bezinken });
      if (s.tikken % S.stuurElke === 0) sctx.zend(positie(s));
    },

    toestand(sctx, s) {
      const sch = [];
      for (let i = 0; i < s.pn; i++) sch.push([s.pid[i], r2(s.px[i]), r2(s.py[i]), r2(s.pz[i]), Math.round(s.pvx[i] * 1000) / 1000, Math.round(s.pvy[i] * 1000) / 1000, Math.round(s.pvz[i] * 1000) / 1000, s.pblauw[i]]);
      return { ...positie(s), sch };
    },
  };
}

function positie(s) {
  const w = [];
  for (let i = 0; i < s.n; i++) w.push(r2(s.x[i]), r2(s.y[i]), r2(s.z[i]), r2(s.hoek[i]));
  return { w };
}

function speler(sp, spelerId) {
  if (spelerId === null) return null;
  for (let i = 0; i < sp.length; i++) if (sp[i].id === spelerId) return sp[i];
  return null;
}

// Elke wither een doelwit: het minst gevolgde, bij gelijk het dichtstbijzijnde. Alleen als het nodig is (of elke herkies ticks, om de beurt).
function kiesDoelen(s, sp) {
  if (!sp.length) { for (let i = 0; i < s.n; i++) s.doel[i] = null; return; }
  for (let i = 0; i < s.n; i++) {
    const nodig = speler(sp, s.doel[i]) === null || (s.tikken + i * 37) % S.herkies === 0;
    if (!nodig) continue;
    let beste = null, bw = Infinity;
    for (const p of sp) {
      let aantal = 0;
      for (let j = 0; j < s.n; j++) if (j !== i && s.doel[j] === p.id) aantal++;
      const d = Math.hypot(p.pos.x - s.x[i], p.pos.z - s.z[i]);
      const w = aantal * 1e4 + d;
      if (w < bw) { bw = w; beste = p; }
    }
    s.doel[i] = beste.id;
  }
}

// Zweven: elke wither naar zijn plek op de ring om zijn doelwit (langzaam draaiend), met een beetje deining.
function zweef(sctx, s, sp) {
  const w = sctx.world, [sx, sy, sz] = w.size, n = s.n, t = s.tikken;
  s.ring += S.draai;
  for (let i = 0; i < n; i++) {
    const p = speler(sp, s.doel[i]);
    let dx = 0, dy = 0, dz = 0;
    if (p) {
      const a = s.ring + (i / n) * 6.2832;
      const R = s.zonder[i] > S.zonder ? S.ringDichtbij : S.ring;   // geen zicht: de ring krimpt
      const tx = Math.max(2, Math.min(sx - 2, p.pos.x + Math.cos(a) * R));
      const tz = Math.max(2, Math.min(sz - 2, p.pos.z + Math.sin(a) * R));
      // Boven het dak bij de plek waar hij heen gaat én waar hij nu is: onderweg niet door heuvels en huizen heen.
      const cx = Math.max(0, Math.min(sx - 1, Math.floor(s.x[i]))), cz = Math.max(0, Math.min(sz - 1, Math.floor(s.z[i])));
      const dak = Math.max(w.roofAt(Math.floor(tx), Math.floor(tz)) || 0, w.roofAt(cx, cz) || 0);
      const ty = Math.min(sy - 4, Math.max(dak + S.dak, p.pos.y + s.boven[i]));
      dx = (tx - s.x[i]) * S.volg; dy = (ty - s.y[i]) * S.volg; dz = (tz - s.z[i]) * S.volg;
      const d = Math.hypot(dx, dy, dz);
      if (d > S.snelheid) { const f = S.snelheid / d; dx *= f; dy *= f; dz *= f; }
      const want = Math.atan2(p.pos.z - s.z[i], p.pos.x - s.x[i]);
      let dh = want - s.hoek[i];
      dh -= Math.round(dh / 6.2832) * 6.2832;
      s.hoek[i] += dh * 0.15;
    }
    s.x[i] += dx; s.y[i] += dy + Math.sin(t * 0.12 + i * 2.1) * 0.012; s.z[i] += dz;
  }
}

function schiet(sctx, s, i, p) {
  if (s.pn >= PROJECTIEL.max) return;
  const ox = s.x[i] + Math.cos(s.hoek[i]) * 0.6, oy = s.y[i] + S.kopHoogte, oz = s.z[i] + Math.sin(s.hoek[i]) * 0.6;
  let dx = p.pos.x - ox, dy = p.pos.y + 1.2 - oy, dz = p.pos.z - oz;
  const d = Math.hypot(dx, dy, dz);
  if (d > S.bereik || d < 1) return;
  const f = S.snelSchedel / d, o = S.onnauwkeurig * S.snelSchedel, rn = sctx.random;
  dx = dx * f + (rn() * 2 - 1) * o; dy = dy * f + (rn() * 2 - 1) * o; dz = dz * f + (rn() * 2 - 1) * o;
  const blauw = rn() < S.kansBlauw ? 1 : 0, k = s.pn++, nr = s.volgNr++;
  s.px[k] = ox; s.py[k] = oy; s.pz[k] = oz;
  s.pvx[k] = dx; s.pvy[k] = dy; s.pvz[k] = dz;
  s.pblauw[k] = blauw; s.pleven[k] = PROJECTIEL.leven; s.pid[k] = nr;
  sctx.zend({ sch: [nr, r2(ox), r2(oy), r2(oz), Math.round(dx * 1000) / 1000, Math.round(dy * 1000) / 1000, Math.round(dz * 1000) / 1000, blauw] });
}

function weg(s, i) {
  const l = --s.pn;
  if (i === l) return;
  s.px[i] = s.px[l]; s.py[i] = s.py[l]; s.pz[i] = s.pz[l];
  s.pvx[i] = s.pvx[l]; s.pvy[i] = s.pvy[l]; s.pvz[i] = s.pvz[l];
  s.pblauw[i] = s.pblauw[l]; s.pleven[i] = s.pleven[l]; s.pid[i] = s.pid[l];
}

// Schedels een tick laten vliegen: botsen met blokken en met elke levende speler.
function vlieg(sctx, s, sp) {
  const w = sctx.world, solid = w.isSolidFull, blocks = w.blocks, [sx, sy, sz] = w.size, R = PROJECTIEL.rand;
  const hx = PROJECTIEL.raakX, o = PROJECTIEL.raakOnder, b = PROJECTIEL.raakBoven;
  const knallen = [];
  for (let i = s.pn - 1; i >= 0; i--) {
    const ox = s.px[i], oy = s.py[i], oz = s.pz[i];
    const x = ox + s.pvx[i], y = oy + s.pvy[i], z = oz + s.pvz[i];
    const mx = (ox + x) * 0.5, my = (oy + y) * 0.5, mz = (oz + z) * 0.5;
    s.px[i] = x; s.py[i] = y; s.pz[i] = z;
    if (--s.pleven[i] <= 0 || y < -R || y > sy + R || x < -R || z < -R || x > sx + R || z > sz + R) { weg(s, i); continue; }
    let inslag = false, opSpeler = false;
    for (let j = 0; j < sp.length && !inslag; j++) {
      const q = sp[j].pos;
      if ((Math.abs(x - q.x) < hx && Math.abs(z - q.z) < hx && y > q.y + o && y < q.y + b) ||
        (Math.abs(mx - q.x) < hx && Math.abs(mz - q.z) < hx && my > q.y + o && my < q.y + b)) inslag = opSpeler = true;
    }
    if (!inslag) {
      const ex = Math.floor(x), ey = Math.floor(y), ez = Math.floor(z);
      if (ex >= 0 && ey >= 0 && ez >= 0 && ex < sx && ey < sy && ez < sz && solid[blocks[(ey * sz + ez) * sx + ex]]) inslag = true;
      else {
        const fx = Math.floor(mx), fy = Math.floor(my), fz = Math.floor(mz);
        if (fx >= 0 && fy >= 0 && fz >= 0 && fx < sx && fy < sy && fz < sz && solid[blocks[(fy * sz + fz) * sx + fx]]) inslag = true;
      }
    }
    if (!inslag) continue;
    // Op de laatste vrije plek ontploffen (niet diep in de muur): het begin van deze tick, tenzij op een speler.
    const ix = opSpeler ? x : ox, iy = opSpeler ? y : oy, iz = opSpeler ? z : oz;
    const blauw = s.pblauw[i], nr = s.pid[i];
    weg(s, i);
    knallen.push([nr, ix, iy, iz, blauw]);
  }
  if (!knallen.length) return;
  // Eerst alle berichten (de blokken zijn dan nog heel: schade en brokken), dan de blokken in één keer.
  for (const [nr, ix, iy, iz, blauw] of knallen) {
    const van = s.lijst.length;
    explosieBlokken(w, ix, iy, iz, { straal: blauw ? S.straalBlauw : S.straal, verzamel: s.lijst, random: sctx.random });
    valExplosie(sctx, ix, iy, iz, s.lijst, van);   // een paar blokken vliegen weg (blokken staan nog)
    sctx.zend({ knal: [nr, r2(ix), r2(iy), r2(iz), blauw] });
  }
}
