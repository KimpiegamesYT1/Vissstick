// Tornado (#12), zoals bij Hypixel: "A whirlwind rips through the area! ... a large spinning cone of blocks randomly moves
// through and destroys the map. As the tornado moves, it picks up and launches blocks which are also added to the tornado.
// Although it doesn't deal any direct damage, the tornado picks up launches players who are too close, likely killing them
// with fall damage. Persistent." Zie docs/disasters/plan-tornado.md.
// - Pad: begint aan de rand van de map, trekt van doel naar doel (30% een kolom bij de speler), draait hooguit 3 graden per tick
//   met een lichte slinger. De voet (`bodem`) volgt de grond onder het midden, de top (topX/topZ) loopt achter het midden aan.
// - Opzuigen: per tick 60 willekeurige cellen in een cilinder rond de trechter (grond tot dak, dus dwars door gebouwen);
//   elke 4 ticks één ctx.change met hooguit 40 blokken. Elk weggehaald blok vliegt mee (vaste pool van 160 hergebruikte objecten), spiraalt omhoog en wordt dan weggeslingerd.
// - Speler: meegetrokken binnen 10 blokken, gevangen binnen 2,5 (de ramp zet elke tick p.vel zelf), omhoog gedraaid en dan
//   weggeslingerd. Geen directe schade: de val doet het werk. oorzaak() maakt van val/void kort daarna 'tornado'.
// - Overal te merken: lucht-tint, wind in stappen naar afstand (ctx.effecten.wind, waait naar de tornado toe), schudden binnen 30 blokken, melding binnen 20 blokken.
// - Het beeld: ctx.effecten.tornado(t) wordt één keer bij de start aangeroepen met het object `t` (en null bij stop). De ramp
//   werkt t elke tick bij (x, z, px, pz, bodem, topX, topZ, draai, blokken, nBlokken), het beeld leest het elk frame.
// - Geen allocaties in het gewone pad: pool, tabel "mag weg" en wijzigingslijst worden vooraf gemaakt.

export const TORNADO = {
  snelheid: 0.12,           // blokken per tick (2,4 blok/s)
  draaiMax: 3,              // graden per tick naar het doel
  slinger: 0.9,             // graden: lichte slinger in de baan
  doelBijSpeler: 0.3,       // kans dat het doel bij de speler ligt
  doelStraal: 12,
  doelKlaar: 2,             // doel bereikt binnen dit
  hoogte: 45, rOnder: 2.5, rBoven: 13,
  bodemVolg: 0.1,           // aandeel per tick dat de voet naar de grond onder het midden gaat
  topAchter: 6,             // blokken dat de top achter het midden aanloopt
  topVolg: 0.05,
  zuigOnder: 4, zuigBoven: 5.5, zuigHoogte: 30,   // straal van de cilinder: onderaan, op `zuigHoogte` boven de voet
  pogingen: 60,             // willekeurige cellen per tick in de cilinder (alleen een opzoeking per cel)
  maaiveldMarge: 2,
  grondRond: 6,             // kolommen: de ondergrens is het laagste dak binnen dit vierkant, min maaiveldMarge
  elkeTicks: 4, maxPerWijziging: 40, bezinken: 60,   // tot 200 blokken per seconde; een wijziging kost vast ±3,5 ms
  maxBlokken: 160,
  spiraalTicks: [30, 70],   // 1,5-3,5 s omhoog draaien
  spiraalHoek: [0.25, 0.4], spiraalOmhoog: [0.2, 0.35],
  weg: [0.6, 1],            // wegslingersnelheid
  zwaarte: 0.04,
  maxLevensduur: 400,
  trekBereik: 10, trekKracht: 0.45, draaiKracht: 0.5,
  vangStraal: 2.5, vangBaan: 2, vangOmhoog: 0.6, vangHoogte: [28, 36], vangDraai: 0.35, vangMaxTicks: 140,
  wegSnelheid: 1.1, wegOmhoog: 0.25,
  immuun: 2,                // s na het wegslingeren
  doodTijd: 10,             // s na het wegslingeren dat val/void op de Tornado komt
  tint: 0x5d635a,
  schudBereik: 30, schudMax: 1.3,
  meldBereik: 20, meldReset: 28, melding: 3,
  // Wind rond de speler in een paar stappen (afstand tot het midden -> sterkte), daartussen geleidelijk; ver weg niets.
  wind: [[6, 1], [18, 0.7], [35, 0.35], [55, 0.12], [70, 0]],
};

const DEG = Math.PI / 180;
const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const rnd = ([a, b]) => a + Math.random() * (b - a);

export function tornado() {
  return {
    id: 'tornado',
    naam: 'Tornado',
    soort: 'primair',
    kleur: 'grijs',
    tekst: 'Een wervelwind raast over de map!',

    start(ctx, s) {
      const w = ctx.world, [sx, , sz] = w.size;
      // Tabel "mag weg": geen lucht, vloeistof of onbreekbaar.
      s.mag = Uint8Array.from(w.info, b => {
        const st = b.material?.sterkte;
        return !b.air && !b.material?.vloeibaar && st > 0 && st !== Infinity ? 1 : 0;
      });
      // Maaiveld: de mediaan van de daken (kolommen met dak > 0).
      let n = 0;
      const tmp = new Uint16Array(w.roof.length);
      for (let c = 0; c < w.roof.length; c++) if (w.roof[c] > 0) tmp[n++] = w.roof[c];
      const sorted = tmp.subarray(0, n).sort();
      s.maaiveld = n ? sorted[n >> 1] : 0;
      // Ondergrens per kolom: het laagste dak in een vierkant van ±grondRond kolommen (de grond tussen de gebouwen),
      // zodat hij gebouwen sloopt en een geul maakt, maar niet tot de leegte graaft. Eén mediaan voor de hele map werkt
      // niet bij maps met hoogteverschil (dan zuigt hij in het lage deel niets op). Min-filter in x en daarna in z.
      s.grond = grondKaart(w.roof, sx, sz, TORNADO.grondRond, s.maaiveld);

      // Het object voor het beeld, met een vaste pool blokken.
      const pool = [];
      for (let i = 0; i < TORNADO.maxBlokken; i++) {
        pool.push({ x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, kleur: null, s: 0.7, rot: 0,
          a: 0, rad: 0, da: 0, vy: 0, rf: 1, links: 0, fase: 0, vx: 0, vz: 0, leeft: 0 });
      }
      // Begin aan een willekeurige rand.
      let x, z;
      const e = Math.floor(Math.random() * 4), u = Math.random();
      if (e === 0) { x = 1; z = 1 + u * (sz - 3); } else if (e === 1) { x = sx - 2; z = 1 + u * (sz - 3); }
      else if (e === 2) { z = 1; x = 1 + u * (sx - 3); } else { z = sz - 2; x = 1 + u * (sx - 3); }
      const bodem = s.grond[Math.floor(z) * sx + Math.floor(x)] || s.maaiveld;
      const t = s.t = { x, z, px: x, pz: z, bodem, hoogte: TORNADO.hoogte, rOnder: TORNADO.rOnder, rBoven: TORNADO.rBoven,
        topX: x, topZ: z, draai: 1, blokken: pool, nBlokken: 0 };
      s.hoek = 0; s.doelX = x; s.doelZ = z; s.nieuwDoel = true; s.tikken = 0;
      s.lijst = Array.from({ length: TORNADO.maxPerWijziging }, () => [0, 0, 0, 0]);
      s.uit = [];
      s.wachtB = new Uint16Array(TORNADO.maxPerWijziging);
      s.wachtI = new Uint32Array(TORNADO.maxPerWijziging);
      s.nWacht = 0;
      s.vang = false; s.vangTicks = 0; s.vangHoek = 0; s.vangDoel = 0;
      s.laatsteWeg = -1e9; s.immuunTot = -1;
      s.gemeld = false;
      s.verwijderd = 0;   // teller, voor tests
      ctx.effecten?.tornado?.(t);
      ctx.lucht?.tint(TORNADO.tint, 0.9, 1);
    },

    tick(ctx, s) {
      const w = ctx.world, t = s.t, fx = ctx.effecten;
      const [sx, sy, sz] = w.size;
      s.tikken++;

      // --- Pad ---
      t.px = t.x; t.pz = t.z;
      const dxd = s.doelX - t.x, dzd = s.doelZ - t.z;
      if (s.nieuwDoel || dxd * dxd + dzd * dzd < TORNADO.doelKlaar * TORNADO.doelKlaar) kiesDoel(ctx, s);
      let verschil = Math.atan2(s.doelZ - t.z, s.doelX - t.x) - s.hoek;
      verschil = Math.atan2(Math.sin(verschil), Math.cos(verschil));
      const m = TORNADO.draaiMax * DEG;
      s.hoek += Math.max(-m, Math.min(m, verschil)) + Math.sin(s.tikken * 0.07) * TORNADO.slinger * DEG;
      t.x = Math.max(1, Math.min(sx - 2, t.x + Math.cos(s.hoek) * TORNADO.snelheid));
      t.z = Math.max(1, Math.min(sz - 2, t.z + Math.sin(s.hoek) * TORNADO.snelheid));
      // De voet volgt de grond (laagste dak in de buurt, zie grondKaart), niet het dak: anders springt hij op elk gebouw.
      const gx = Math.floor(t.x), gz = Math.floor(t.z);
      if (gx >= 0 && gz >= 0 && gx < sx && gz < sz) t.bodem += (s.grond[gz * sx + gx] - t.bodem) * TORNADO.bodemVolg;
      t.topX += (t.x - Math.cos(s.hoek) * TORNADO.topAchter - t.topX) * TORNADO.topVolg;
      t.topZ += (t.z - Math.sin(s.hoek) * TORNADO.topAchter - t.topZ) * TORNADO.topVolg;

      // --- Opzuigen ---
      zuig(ctx, s, t, w, sx, sy, sz, fx);
      if (s.tikken % TORNADO.elkeTicks === 0 && s.nWacht) {
        const uit = s.uit;
        uit.length = 0;
        for (let k = 0; k < s.nWacht; k++) {
          const e = s.lijst[k];
          uit.push(e);
          // Pas nu (het blok staat er nog) wordt het een rondvliegend blok, of kruimels als de pool vol is.
          if (t.nBlokken >= TORNADO.maxBlokken) fx?.kruimels?.(e[0], e[1], e[2], 4);
          else nieuwBlok(t, w, s.wachtB[k], e[0] + 0.5, e[1] + 0.5, e[2] + 0.5);
        }
        ctx.change(uit, { settle: TORNADO.bezinken });
        s.nWacht = 0;
      }

      // --- Rondvliegende blokken ---
      blokken(s, t, w, sx, sy, sz, fx);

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
      ctx.lucht?.tint(null);
      if (s.t) s.t.nBlokken = 0;
      s.vang = false;
    },
  };
}

// Een nieuw doel: 30% een kolom bij de speler, anders een willekeurige kolom waar iets staat.
function kiesDoel(ctx, s) {
  const w = ctx.world, [sx, , sz] = w.size;
  s.nieuwDoel = false;
  const p = ctx.player();
  if (p && !p.dead && Math.random() < TORNADO.doelBijSpeler) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * TORNADO.doelStraal;
    const x = Math.floor(p.pos.x + Math.cos(a) * r), z = Math.floor(p.pos.z + Math.sin(a) * r);
    if (w.roofAt(x, z)) { s.doelX = x + 0.5; s.doelZ = z + 0.5; return; }
  }
  for (let k = 0; k < 20; k++) {
    const x = Math.floor(Math.random() * sx), z = Math.floor(Math.random() * sz);
    if (w.roofAt(x, z)) { s.doelX = x + 0.5; s.doelZ = z + 0.5; return; }
  }
  s.doelX = Math.random() * sx; s.doelZ = Math.random() * sz;
}

// Per tick `pogingen` willekeurige cellen in de cilinder rond de trechter (van de grond tot het dak): elk blok dat weg mag,
// gaat mee. Omdat de kans per blok gelijk is, sloopt hij muren, vloeren en daken even hard en slaat hij dwars door een
// gebouw heen (eerst zocht hij vanaf een willekeurige hoogte omlaag naar het eerste blok, dan bleef er veel staan).
function zuig(ctx, s, t, w, sx, sy, sz, fx) {
  const blocks = w.blocks, mag = s.mag, lijst = s.lijst, area = sx * sz;
  for (let k = 0; k < TORNADO.pogingen && s.nWacht < TORNADO.maxPerWijziging; k++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * TORNADO.zuigBoven;
    const bx = Math.floor(t.x + Math.cos(a) * r), bz = Math.floor(t.z + Math.sin(a) * r);
    if (bx < 0 || bz < 0 || bx >= sx || bz >= sz) continue;
    const c = bz * sx + bx;
    const lo = Math.max(0, s.grond[c] - TORNADO.maaiveldMarge);
    const hi = Math.min(w.roof[c], sy, Math.floor(t.bodem + t.hoogte));
    if (hi <= lo) continue;
    const y = lo + Math.floor(Math.random() * (hi - lo));
    const i = y * area + c, b = blocks[i];
    if (!mag[b]) continue;
    // Straal en middelpunt op die hoogte (de trechter buigt en wordt naar boven breder).
    const h = y - t.bodem, f = clamp01(h / t.hoogte);
    const lim = TORNADO.zuigOnder + (TORNADO.zuigBoven - TORNADO.zuigOnder) * clamp01(h / TORNADO.zuigHoogte);
    const cx = t.x + (t.topX - t.x) * f, cz = t.z + (t.topZ - t.z) * f;
    const ddx = bx + 0.5 - cx, ddz = bz + 0.5 - cz;
    if (ddx * ddx + ddz * ddz > lim * lim) continue;
    let dubbel = false;
    for (let j = 0; j < s.nWacht; j++) if (s.wachtI[j] === i) { dubbel = true; break; }
    if (dubbel) continue;
    s.wachtI[s.nWacht] = i;
    s.wachtB[s.nWacht] = b;
    const e = lijst[s.nWacht++];
    e[0] = bx; e[1] = y; e[2] = bz; e[3] = 0;
    s.verwijderd++;
  }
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

// Laagste dak (> 0) binnen ±r kolommen, per kolom. Kolommen zonder iets in de buurt krijgen `standaard`.
function grondKaart(roof, sx, sz, r, standaard) {
  const tmp = new Uint16Array(sx * sz), uit = new Uint16Array(sx * sz), GEEN = 65535;
  for (let z = 0; z < sz; z++)
    for (let x = 0; x < sx; x++) {
      let m = GEEN;
      for (let k = Math.max(0, x - r); k <= Math.min(sx - 1, x + r); k++) { const d = roof[z * sx + k]; if (d > 0 && d < m) m = d; }
      tmp[z * sx + x] = m;
    }
  for (let z = 0; z < sz; z++)
    for (let x = 0; x < sx; x++) {
      let m = GEEN;
      for (let k = Math.max(0, z - r); k <= Math.min(sz - 1, z + r); k++) { const d = tmp[k * sx + x]; if (d < m) m = d; }
      uit[z * sx + x] = m === GEEN ? standaard : m;
    }
  return uit;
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
