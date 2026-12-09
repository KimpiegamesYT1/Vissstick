// Withers (#13), zoals bij Hypixel: "3 Withers spawn above the map and will shoot wither skulls at players they can see.
// Wither skulls explode on impact and inflict the Wither effect. Persistent." Zie docs/disasters/plan-withers.md.
// - Drie withers zweven rond de speler (een ring, die langzaam draait), op hoogte boven zijn hoofd en nooit in het dak. Raken ze
//   de speler niet in het oog (geen zichtlijn), dan komen ze dichterbij.
// - Zichtlijn: één DDA door het blokrooster per tick (om de beurt een andere wither), dus elke wither elke 3e tick.
// - Schieten: elke wither om de 2-3 s een schedel naar de borst van de speler (iets onnauwkeurig, geen voorspelling); 1 op 5 is
//   een blauwe schedel (grotere knal). Schedels leven in js/projectielen.js (één InstancedMesh, typed arrays).
// - Inslag: explodeer() met een kleine straal; alle blokken van één tick gaan in één ctx.change. Wie geraakt wordt krijgt het
//   Wither-effect: 1 schade per seconde (oorzaak 'wither') en zwarte hartjes in de HUD; een nieuwe treffer verlengt hem.
// - Het beeld: ctx.wezens.zet('withers', k) met de soort uit js/soorten/wither.js.
// - Geen allocaties in het gewone pad: typed arrays en vooraf gemaakte lijsten (alleen explodeer() maakt blokregels bij een knal).

import { explodeer } from '../explosie.js';
import { Projectielen, zichtlijn } from '../projectielen.js';
import { WITHER } from '../soorten/wither.js';

export const WITHERS = {
  aantal: 3,
  schaal: 1.5,
  kopHoogte: 2.75,          // blokken boven de voeten (bij schaal 1,5 al meegerekend in de afvuurplek)
  // Zweven
  ring: 14, ringDichtbij: 6, // blokken van de speler; zonder zicht komen ze dichterbij
  boven: [4, 6.5],          // blokken boven de voeten van de speler (per wither anders)
  draai: 0.012,             // rad per tick dat de ring draait
  snelheid: 0.3, volg: 0.05, // blokken per tick (maximum), en hoe snel hij naar zijn plek schuift
  dak: 2,                   // minimaal boven het hoogste blok eronder
  zonder: 40,               // ticks zonder zicht voor hij dichterbij komt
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
  // Wither-effect
  duur: 6,                  // s
  schadeEffect: 1,          // per seconde (halve hartjes)
  // Beeld
  tempo: 2,
};

const S = WITHERS;
const rnd = ([a, b]) => a + Math.random() * (b - a);

// Zwarte hartjes: één stijlregel, één klasse op de HUD-balk (alleen bij verandering).
const CSS = '.dh-health.wither .heart svg { filter: brightness(.28) saturate(.2); }';

export function withers() {
  return {
    id: 'withers',
    naam: 'Withers',
    soort: 'primair',
    kleur: 'grijs',
    tekst: '3 withers jagen op je!',

    start(ctx, s) {
      const w = ctx.world, [sx, sy, sz] = w.size, n = S.aantal;
      s.stijl = document.createElement('style'); s.stijl.textContent = CSS; document.head.appendChild(s.stijl);
      s.k = {
        n, soort: new Uint8Array(n).fill(WITHER),
        x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n),
        px: new Float32Array(n), py: new Float32Array(n), pz: new Float32Array(n),
        hoek: new Float32Array(n), schaal: new Float32Array(n).fill(S.schaal),
        fase: new Float32Array(n), tempo: new Float32Array(n).fill(S.tempo),
      };
      s.cd = new Int32Array(n);          // ticks tot het volgende schot
      s.zicht = new Uint8Array(n);       // 1 = ziet de speler
      s.zonder = new Int32Array(n);      // ticks achter elkaar zonder zicht
      s.doelX = new Float32Array(n); s.doelY = new Float32Array(n); s.doelZ = new Float32Array(n);
      s.boven = new Float32Array(n);
      s.lijst = [];                      // blokwijzigingen van deze tick (één ctx.change)
      s.treffers = 0; s.schoten = 0; s.knallen = 0;
      s.effectTot = -1; s.zwart = false; s.laatsteTreffer = -1e9;
      s.tikken = 0; s.ring = Math.random() * 6.28;
      const p = ctx.player();
      const cx = p ? p.pos.x : sx / 2, cz = p ? p.pos.z : sz / 2, cy = p ? p.pos.y : sy / 2;
      for (let i = 0; i < n; i++) {
        // Ver weg en hoog beginnen, en naar binnen zweven.
        const a = s.ring + (i / n) * 6.2832;
        s.k.x[i] = cx + Math.cos(a) * (S.ring + 26); s.k.z[i] = cz + Math.sin(a) * (S.ring + 26);
        s.k.x[i] = Math.max(2, Math.min(sx - 2, s.k.x[i])); s.k.z[i] = Math.max(2, Math.min(sz - 2, s.k.z[i]));
        s.k.y[i] = Math.min(sy - 4, cy + 14);
        s.k.px[i] = s.k.x[i]; s.k.py[i] = s.k.y[i]; s.k.pz[i] = s.k.z[i];
        s.k.hoek[i] = Math.atan2(cz - s.k.z[i], cx - s.k.x[i]);
        s.k.fase[i] = Math.random() * 6.28;
        s.cd[i] = Math.round(rnd(S.eerste));
        s.boven[i] = S.boven[0] + (S.boven[1] - S.boven[0]) * (i / Math.max(1, n - 1));
      }
      // Eén klein bijInslag voor alle schedels (geen closure per tick).
      s.hit = (x, y, z, blauw, opSpeler) => inslag(ctx, s, x, y, z, blauw);
      const groep = ctx.effecten?.group;
      s.pr = groep ? new Projectielen({ groep, bijInslag: s.hit }) : null;
      ctx.wezens?.zet?.('withers', s.k);
    },

    tick(ctx, s) {
      s.tikken++;
      const p = ctx.player(), levend = p && !p.dead, w = ctx.world, k = s.k, n = k.n;
      // Eén zichtlijn per tick, om de beurt.
      if (levend) {
        const i = s.tikken % n;
        const hy = k.y[i] + S.kopHoogte;
        const z = zichtlijn(w, k.x[i], hy, k.z[i], p.pos.x, p.pos.y + 1.2, p.pos.z) ? 1 : 0;
        s.zicht[i] = z;
        s.zonder[i] = z ? 0 : s.zonder[i] + n;
      }
      zweef(ctx, s, p, levend);
      // Schieten.
      if (levend && s.pr) {
        for (let i = 0; i < n; i++) {
          if (--s.cd[i] > 0) continue;
          s.cd[i] = Math.round(rnd(S.wacht));
          if (s.zicht[i]) schiet(s, i, p);
        }
      }
      s.lijst.length = 0;
      s.pr?.tick(w, levend ? p : null);
      if (s.lijst.length) ctx.change(s.lijst, { settle: S.bezinken });
      // Wither-effect: schade over tijd en zwarte hartjes.
      effect(ctx, s, p, levend);
    },

    balk(ctx, s) {
      if (!s?.k) return null;
      const p = ctx.player();
      if (p && !p.dead && s.tikken < s.effectTot) return [['WITHER! ', 'grijs'], [Math.ceil((s.effectTot - s.tikken) / ctx.tps) + ' s', 'wit']];
      return null;
    },

    // Een val of de leegte vlak na een wither-treffer komt op rekening van de Withers.
    oorzaak(ctx, s, cause) {
      if (cause !== 'val' && cause !== 'void') return null;
      return s && s.tikken - s.laatsteTreffer <= 8 * ctx.tps ? 'withers' : null;
    },

    stop(ctx, s) {
      ctx.wezens?.zet?.('withers', null);
      if (s.k) s.k.n = 0;
      if (s.pr) { s.pr.wis(); s.pr.verwijder(); s.pr = null; }
      ctx.hud?.healthEl?.classList.remove('wither');
      s.stijl?.remove();
    },
  };
}

// Zweven: elke wither naar zijn plek op de ring (langzaam draaiend), met een beetje deining.
function zweef(ctx, s, p, levend) {
  const w = ctx.world, [sx, sy, sz] = w.size, k = s.k, n = k.n, t = s.tikken;
  s.ring += S.draai;
  for (let i = 0; i < n; i++) {
    k.px[i] = k.x[i]; k.py[i] = k.y[i]; k.pz[i] = k.z[i];
    let dx = 0, dy = 0, dz = 0;
    if (levend) {
      const a = s.ring + (i / n) * 6.2832;
      // Geen zicht: de ring krimpt.
      const R = s.zonder[i] > S.zonder ? S.ringDichtbij : S.ring;
      const tx = Math.max(2, Math.min(sx - 2, p.pos.x + Math.cos(a) * R));
      const tz = Math.max(2, Math.min(sz - 2, p.pos.z + Math.sin(a) * R));
      const dak = w.roof[Math.floor(tz) * sx + Math.floor(tx)] || 0;
      const ty = Math.max(dak + S.dak, p.pos.y + s.boven[i]);
      const ty2 = Math.min(sy - 4, ty);
      dx = (tx - k.x[i]) * S.volg; dy = (ty2 - k.y[i]) * S.volg; dz = (tz - k.z[i]) * S.volg;
      const d = Math.hypot(dx, dy, dz);
      if (d > S.snelheid) { const f = S.snelheid / d; dx *= f; dy *= f; dz *= f; }
      // Kijkrichting naar de speler (zacht).
      const want = Math.atan2(p.pos.z - k.z[i], p.pos.x - k.x[i]);
      let dh = want - k.hoek[i];
      dh -= Math.round(dh / 6.2832) * 6.2832;
      k.hoek[i] += dh * 0.15;
    }
    k.x[i] += dx; k.y[i] += dy + Math.sin(t * 0.12 + k.fase[i]) * 0.012; k.z[i] += dz;
  }
}

function schiet(s, i, p) {
  const k = s.k;
  const ox = k.x[i] + Math.cos(k.hoek[i]) * 0.6, oy = k.y[i] + S.kopHoogte, oz = k.z[i] + Math.sin(k.hoek[i]) * 0.6;
  let dx = p.pos.x - ox, dy = p.pos.y + 1.2 - oy, dz = p.pos.z - oz;
  const d = Math.hypot(dx, dy, dz);
  if (d > S.bereik || d < 1) return;
  const f = S.snelSchedel / d, o = S.onnauwkeurig * S.snelSchedel;
  dx = dx * f + (Math.random() * 2 - 1) * o; dy = dy * f + (Math.random() * 2 - 1) * o; dz = dz * f + (Math.random() * 2 - 1) * o;
  if (s.pr.schiet(ox, oy, oz, dx, dy, dz, Math.random() < S.kansBlauw)) s.schoten++;
}

// Een schedel is ingeslagen: explosie (blokken in s.lijst, één ctx.change per tick) en het Wither-effect.
function inslag(ctx, s, x, y, z, blauw) {
  const r = explodeer(ctx, x, y, z, {
    straal: blauw ? S.straalBlauw : S.straal, schade: blauw ? S.schadeBlauw : S.schade, kracht: S.kracht,
    oorzaak: 'withers', verzamel: s.lijst,
  });
  s.knallen++;
  if (r.schade > 0) {
    s.treffers++;
    s.effectTot = s.tikken + Math.round(S.duur * ctx.tps);
    s.laatsteTreffer = s.tikken;
  }
}

function effect(ctx, s, p, levend) {
  const aan = levend && s.tikken < s.effectTot;
  if (aan !== s.zwart) { s.zwart = aan; ctx.hud?.healthEl?.classList.toggle('wither', aan); }
  if (aan && s.tikken % ctx.tps === 0) p.damage(S.schadeEffect, 'wither');
}
