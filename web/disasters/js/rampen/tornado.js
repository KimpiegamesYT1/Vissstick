// Tornado (#12), zoals bij Hypixel: "A whirlwind rips through the area! ... a large spinning cone of blocks randomly moves
// through and destroys the map. As the tornado moves, it picks up and launches blocks which are also added to the tornado.
// Although it doesn't deal any direct damage, the tornado picks up launches players who are too close, likely killing them
// with fall damage. Persistent." Zie docs/disasters/plan-tornado.md.
// Wat draait waar (plan-rampen-server.md): het SERVER-deel (rampen/server/tornado.js, daar staan ook de constanten TORNADO)
// doet het pad van de trechter en het opzuigen/weghalen van blokken (sctx.change). Dit BROWSER-deel tekent en rekent de eigen
// speler uit. Berichten van de server (ontvang): { p: [x, z, bodem, topX, topZ] } elke 2 ticks (de trechter; hier tekenen we
// ±100 ms achter, tussen twee updates in) en { w: [x, y, z, blok, ...] } de net weggehaalde blokken: elk wordt een rondvliegend blok.
// - Pad: zie het server-deel (begint aan de rand, trekt van doel naar doel, 30% bij een levende speler, hooguit 3 graden per tick).
// - Opzuigen: server. Elk weggehaald blok vliegt mee (vaste pool van 160 hergebruikte objecten, alleen beeld), spiraalt omhoog en wordt dan weggeslingerd.
// - Speler: meegetrokken binnen 10 blokken, gevangen binnen 2,5 (de ramp zet elke tick p.vel zelf), omhoog gedraaid en dan
//   weggeslingerd. Geen directe schade: de val doet het werk. oorzaak() maakt van val/void kort daarna 'tornado'.
// - Overal te merken: lucht-tint, wind in stappen naar afstand (ctx.effecten.wind, waait naar de tornado toe), schudden binnen 30 blokken, melding binnen 20 blokken.
// - Het beeld: ctx.effecten.tornado(t) wordt één keer aangeroepen (bij het eerste bericht van de server) met het object `t` (en null bij stop). De ramp
//   werkt t elke tick bij (x, z, px, pz, bodem, topX, topZ, draai, blokken, nBlokken), het beeld leest het elk frame.
// - Geen allocaties in het gewone pad: pool en pad-buffers worden vooraf gemaakt.

import { TORNADO, maakServer } from './server/tornado.js';

export { TORNADO };

const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const rnd = ([a, b]) => a + Math.random() * (b - a);

export function tornado() {
  return {
    id: 'tornado',
    naam: 'Tornado',
    soort: 'primair',
    kleur: 'grijs',
    tekst: 'Een wervelwind raast over de map!',

    server: maakServer(),

    start(ctx, s) {
      // Het object voor het beeld, met een vaste pool blokken.
      const pool = [];
      for (let i = 0; i < TORNADO.maxBlokken; i++) {
        pool.push({ x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, kleur: null, s: 0.7, rot: 0,
          a: 0, rad: 0, da: 0, vy: 0, rf: 1, links: 0, fase: 0, vx: 0, vz: 0, leeft: 0 });
      }
      s.t = { x: 0, z: 0, px: 0, pz: 0, bodem: 0, hoogte: TORNADO.hoogte, rOnder: TORNADO.rOnder, rBoven: TORNADO.rBoven,
        topX: 0, topZ: 0, draai: 1, blokken: pool, nBlokken: 0 };
      s.van = new Float64Array(5); s.naar = new Float64Array(5);   // trechter bij de vorige en de laatste update: x, z, bodem, topX, topZ
      s.sinds = 0;          // ticks sinds de laatste update
      s.heeft = false;      // is er al een update van de server geweest (en het beeld aangemeld)?
      s.tikken = 0;
      s.vang = false; s.vangTicks = 0; s.vangHoek = 0; s.vangDoel = 0;
      s.laatsteWeg = -1e9; s.immuunTot = -1;
      s.gemeld = false;
      ctx.lucht?.tint(TORNADO.tint, 0.9, 1);
    },

    // Van het server-deel: de trechter en de weggehaalde blokken.
    ontvang(ctx, s, m) {
      const t = s.t, w = ctx.world;
      if (Array.isArray(m.p) && m.p.length >= 5) {
        if (!s.heeft) {
          s.heeft = true;
          for (let k = 0; k < 5; k++) s.van[k] = s.naar[k] = m.p[k];
          s.sinds = 2;
          t.x = t.px = m.p[0]; t.z = t.pz = m.p[1]; t.bodem = m.p[2]; t.topX = m.p[3]; t.topZ = m.p[4];
          ctx.effecten?.tornado?.(t);
        } else {
          // Het stuk dat we nu tekenen is de nieuwe beginstand van de volgende interpolatie.
          const f = Math.min(1, s.sinds / 2);
          for (let k = 0; k < 5; k++) { s.van[k] += (s.naar[k] - s.van[k]) * f; s.naar[k] = m.p[k]; }
          s.sinds = 0;
        }
      }
      if (Array.isArray(m.w) && s.heeft) {
        const fx = ctx.effecten;
        for (let k = 0; k + 3 < m.w.length; k += 4) {
          // Elk weggehaald blok wordt een rondvliegend blok, of kruimels als de pool vol is.
          if (t.nBlokken >= TORNADO.maxBlokken) fx?.kruimels?.(m.w[k], m.w[k + 1], m.w[k + 2], 4);
          else if (w.info[m.w[k + 3]]) nieuwBlok(t, w, m.w[k + 3], m.w[k] + 0.5, m.w[k + 1] + 0.5, m.w[k + 2] + 0.5);
        }
      }
    },

    tick(ctx, s) {
      if (!s.heeft) return;
      const w = ctx.world, t = s.t, fx = ctx.effecten;
      const [sx, sy, sz] = w.size;
      s.tikken++;

      // --- Pad: tussen de vorige en de laatste update van de server in (2 ticks per update) ---
      t.px = t.x; t.pz = t.z;
      s.sinds++;
      const f = Math.min(1, s.sinds / 2), van = s.van, naar = s.naar;
      t.x = van[0] + (naar[0] - van[0]) * f; t.z = van[1] + (naar[1] - van[1]) * f; t.bodem = van[2] + (naar[2] - van[2]) * f;
      t.topX = van[3] + (naar[3] - van[3]) * f; t.topZ = van[4] + (naar[4] - van[4]) * f;

      // --- Rondvliegende blokken ---
      blokken(s, t, w, sx, sy, sz, fx);
      // Opgezweept stof: een golf over de grond rond de voet en zuilen die meedraaien (alleen beeld).
      if (s.tikken % 12 === 0) fx?.ring?.(t.x, t.bodem + 0.4, t.z, t.rOnder * 6, 0.8, 0xbba27c, 0.55);
      if (s.tikken % 7 === 0) fx?.stofring?.(t.x, t.bodem, t.z, t.rOnder * 2.2, 9);
      if (s.tikken % 5 === 0) {
        const a = s.tikken * 0.35 * t.draai, d = t.rOnder * 1.8;
        fx?.stofzuil?.(t.x + Math.cos(a) * d, t.bodem, t.z + Math.sin(a) * d, 11);
      }

      // --- Speler ---
      const p = ctx.player();
      if (!p || p.dead) {
        s.vang = false;
        fx?.wind?.(0, 0, 1, 0);
        return;
      }
      speler(ctx, s, t, p, fx);
    },

    // Een dood door een val of de leegte kort na het wegslingeren komt op rekening van de Tornado.
    oorzaak(ctx, s, cause) {
      if (cause !== 'val' && cause !== 'void') return null;
      if (!s?.t) return null;
      return s.tikken - s.laatsteWeg <= TORNADO.doodTijd * ctx.tps ? 'tornado' : null;
    },

    stop(ctx, s) {
      ctx.effecten?.tornado?.(null);
      ctx.effecten?.wind?.(0, 0, 1, 0);
      ctx.effecten?.sfeer?.('tornado', null);
      ctx.lucht?.tint(null);
      if (s.t) s.t.nBlokken = 0;
      s.vang = false;
    },
  };
}

function nieuwBlok(t, w, b, x, y, z) {
  const f = clamp01((y - t.bodem) / t.hoogte), cx = t.x + (t.topX - t.x) * f, cz = t.z + (t.topZ - t.z) * f;
  const o = t.blokken[t.nBlokken++];
  o.x = o.px = x; o.y = o.py = y; o.z = o.pz = z;
  o.kleur = w.info[b].color;
  o.s = 0.5 + Math.random() * 0.4;
  o.rot = Math.random() * 100;
  o.a = Math.atan2(z - cz, x - cx);
  o.rad = Math.hypot(x - cx, z - cz);
  o.da = rnd(TORNADO.spiraalHoek) * t.draai;
  o.vy = rnd(TORNADO.spiraalOmhoog);
  o.rf = 0.5 + Math.random() * 0.5;
  o.links = Math.round(rnd(TORNADO.spiraalTicks));
  o.fase = 0; o.vx = 0; o.vz = 0; o.leeft = 0;
}

function blokken(s, t, w, sx, sy, sz, fx) {
  const lijst = t.blokken, blocks = w.blocks, vast = w.isSolidFull;
  const top = t.bodem + t.hoogte - 1;
  for (let i = 0; i < t.nBlokken; i++) {
    const o = lijst[i];
    o.px = o.x; o.py = o.y; o.pz = o.z;
    o.leeft++;
    let weg = false;
    if (o.fase === 0) {
      const f = clamp01((o.y - t.bodem) / t.hoogte);
      const cx = t.x + (t.topX - t.x) * f, cz = t.z + (t.topZ - t.z) * f;
      const doel = (t.rOnder + (t.rBoven - t.rOnder) * f) * o.rf + 0.4;
      o.rad += (doel - o.rad) * 0.08;
      o.a += o.da;
      o.y = Math.min(top, o.y + o.vy);
      o.x = cx + Math.cos(o.a) * o.rad;
      o.z = cz + Math.sin(o.a) * o.rad;
      if (--o.links <= 0) {
        // Wegslingeren: langs de draairichting en naar buiten.
        const sp = rnd(TORNADO.weg), tx = -Math.sin(o.a) * t.draai, tz = Math.cos(o.a) * t.draai;
        o.vx = (tx * 0.8 + Math.cos(o.a) * 0.6) * sp;
        o.vz = (tz * 0.8 + Math.sin(o.a) * 0.6) * sp;
        o.vy = 0.1 + Math.random() * 0.2;
        o.fase = 1;
      }
    } else {
      o.vy -= TORNADO.zwaarte;
      o.x += o.vx; o.y += o.vy; o.z += o.vz;
      const ix = Math.floor(o.x), iy = Math.floor(o.y), iz = Math.floor(o.z);
      if (o.y < 0 || o.leeft > TORNADO.maxLevensduur || ix < -2 || iz < -2 || ix > sx + 1 || iz > sz + 1) weg = true;
      else if (ix >= 0 && iz >= 0 && ix < sx && iz < sz && iy < sy && vast[blocks[(iy * sz + iz) * sx + ix]]) weg = true;
      if (weg && fx && o.y >= 0 && Math.random() < 0.6) fx.rookje?.(o.x, o.y, o.z);
    }
    if (weg) {
      // Swap-remove: het laatste object neemt de plek over, het weggehaalde komt achteraan in de pool terug.
      const l = --t.nBlokken;
      lijst[i] = lijst[l]; lijst[l] = o;
      i--;
    }
  }
}

function speler(ctx, s, t, p, fx) {
  const v = p.vel, pos = p.pos;
  const h = pos.y - t.bodem;
  const f = clamp01(h / t.hoogte);
  const cx = t.x + (t.topX - t.x) * f, cz = t.z + (t.topZ - t.z) * f;
  let rx = pos.x - cx, rz = pos.z - cz;
  let d = Math.hypot(rx, rz);

  // Wind, schudden en waarschuwing: overal te merken, ook buiten de trechter (afstand tot het midden op deze hoogte).
  const inv = d > 1e-3 ? 1 / d : 0;
  const tx = -rz * inv * t.draai, tz = rx * inv * t.draai;
  fx?.wind?.(cx, cz, t.draai, windSterkte(d));
  if (s.tikken % 10 === 0) fx?.sfeer?.('tornado', d < 40 ? 'gruis' : null, 0.8 * (1 - d / 40));
  if (fx && d < TORNADO.schudBereik) {
    const q = 1 - d / TORNADO.schudBereik;
    fx.schud = Math.max(fx.schud, TORNADO.schudMax * q * q);
  }
  if (d < TORNADO.meldBereik) {
    if (!s.gemeld) {
      s.gemeld = true;
      ctx.melding([['De Tornado komt eraan!', 'rood']], TORNADO.melding);
    }
  } else if (d > TORNADO.meldReset) s.gemeld = false;

  // Gevangen: elke tick de snelheid zelf zetten.
  if (s.vang) {
    s.vangTicks++;
    const a = s.vangHoek += TORNADO.vangDraai * t.draai;
    if (pos.y - s.vangVan < s.vangDoel && s.vangTicks < TORNADO.vangMaxTicks) {
      const ox = cx + Math.cos(a) * TORNADO.vangBaan - pos.x, oz = cz + Math.sin(a) * TORNADO.vangBaan - pos.z;
      const l = Math.hypot(ox, oz), c = l > 1 ? 1 / l : 1;
      v.x = ox * c; v.z = oz * c; v.y = TORNADO.vangOmhoog;
      p.fallDistance = 0; p.onGround = false;
    } else {
      // Wegslingeren: langs de draairichting en naar buiten, een beetje omhoog.
      const ux = -Math.sin(a) * t.draai + Math.cos(a) * 0.7, uz = Math.cos(a) * t.draai + Math.sin(a) * 0.7;
      const l = Math.hypot(ux, uz) || 1;
      v.x = ux / l * TORNADO.wegSnelheid; v.z = uz / l * TORNADO.wegSnelheid; v.y = TORNADO.wegOmhoog;
      p.fallDistance = 0; p.onGround = false;
      s.vang = false;
      s.laatsteWeg = s.tikken;
      s.immuunTot = s.tikken + TORNADO.immuun * ctx.tps;
    }
    return;
  }
  if (s.tikken < s.immuunTot) return;
  if (h < -4 || h > t.hoogte || d >= TORNADO.trekBereik) return;

  if (d < TORNADO.vangStraal) {
    s.vang = true; s.vangTicks = 0; s.vangVan = Math.max(pos.y, t.bodem);   // hoogte telt vanaf waar hij je pakt (ook op een dak)
    s.vangHoek = Math.atan2(rz, rx);
    s.vangDoel = rnd(TORNADO.vangHoogte);
    p.fallDistance = 0; p.onGround = false;
    return;
  }
  // Meetrekken: naar het midden plus langs de draairichting, kwadratisch sterker dichterbij.
  const k = 1 - d / TORNADO.trekBereik, kr = k * k * TORNADO.trekKracht;
  v.x += -rx * inv * kr + tx * kr * TORNADO.draaiKracht;
  v.z += -rz * inv * kr + tz * kr * TORNADO.draaiKracht;
}

// Sterkte van de wind op afstand d van het midden: lineair tussen de stappen in TORNADO.wind.
function windSterkte(d) {
  const st = TORNADO.wind;
  if (d <= st[0][0]) return st[0][1];
  for (let k = 1; k < st.length; k++) {
    const [d1, w1] = st[k];
    if (d <= d1) { const [d0, w0] = st[k - 1]; return w0 + (w1 - w0) * (d - d0) / (d1 - d0); }
  }
  return 0;
}
