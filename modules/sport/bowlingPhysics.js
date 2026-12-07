/**
 * Bowlen: natuurkunde van één worp, van bovenaf gezien (x = zijwaarts, + = rechts vanaf de speler;
 * z = de baan af, in meters). De server rekent elke worp één keer door en stuurt het hele verloop
 * (bal + kegels) naar iedereen, zodat alle spelers precies dezelfde worp zien. De browser speelt het af.
 *
 * Maten volgen een echte baan: 18,29 m van de foullijn tot kegel 1, 1,05 m breed, kegels 30,5 cm uit elkaar.
 *
 * ── Het model in het kort ──────────────────────────────────────────────────────────────────────────
 * BAL: massa 7 kg. Naast de snelheid v houdt de bal zijn draaiing bij als "oppervlaktesnelheid" u
 * (de snelheid die de bal zou hebben als hij puur rolde). Het verschil v - u is de slip; wrijving met
 * de baan (μ hangt af van de olie: voorin glad, achterin stroef) duwt de slip naar nul. Zo krijg je vanzelf
 * de drie fases: SKID op de olie, HOOK na de olie, ROLL als de slip op is. Effect (spin) geeft u een
 * zijwaartse component: + = de bal haakt naar rechts (pocket = tussen kegel 1 en 2),
 * - = haakt naar links (pocket = tussen kegel 1 en 3). Een langzamere bal heeft meer tijd en haakt meer.
 * KEGELS: 1,5 kg, rechtop, wiebelend, vallend (kantelmodel om de rand van de voet: valt pas voorbij ~10°),
 * of liggend (rollen dwars op hun as, schuiven langs hun as, draaien om de verticale as). Botsingen
 * gebruiken de echte vorm als "capsule" (een kantelende kegel steekt met zijn kop uit en neemt buren mee).
 * Kegels kaatsen tegen de zijwanden (kickbacks) en het achterdoek, vallen in de goot of de put.
 *
 * ── Uitvoer van simulate() ─────────────────────────────────────────────────────────────────────────
 * Bestaande velden (ongewijzigd van betekenis):
 *   ids        number[]     kegelnummers (0..9) van de kegels die in deze worp meedoen, in volgorde
 *   ball       number[]     x,z per SAMPLE (1/30 s) vanaf t = 0
 *   pinStart   number       sample-index waarop `pins` begint (-1 = er bewoog geen kegel)
 *   pins       number[]     per sample vanaf pinStart, per kegel in ids-volgorde: x,z van de VOET van de kegel
 *                           (het onderste punt; bij een liggende kegel het voeteinde)
 *   fall       {pin,t,dir}[] moment (s) waarop een kegel onherroepelijk omvalt en de valrichting
 *                           (rad, atan2(dx, dz): 0 = de baan af, +π/2 = naar rechts)
 *   gutterAt   number|null  tijd waarop de bal in de goot viel
 *   hitAt      number|null  tijd van de eerste bal-kegel botsing
 *   duration   number       lengte van de worp (s)
 *   knocked    number[]     kegelnummers die om zijn
 *   after      ({x,z}|null)[10]  staande kegels na de worp (verschoven kegels blijven op hun nieuwe plek)
 *   input      {x, angle, power, spin, speed}  de gebruikte (begrensde) invoer; speed in m/s
 *
 * Nieuwe OPTIONELE velden (de client moet ze mogen missen):
 *   pinsTilt   number[]     zelfde indeling als `pins` (vanaf pinStart, per kegel in ids-volgorde), maar 3 getallen
 *                           per kegel: tilt, dir, y
 *                             tilt = hoek van de kegelas met de verticaal in rad (0 = rechtop, π/2 = ligt plat)
 *                             dir  = richting waarin de kop wijst, rad, atan2(dx, dz) zoals fall.dir
 *                                    (bij een liggende kegel: de richting voet → kop over de vloer)
 *                             y    = hoogte van de voet boven het kegeldek in m (> 0 = kegel vliegt/springt op)
 *                           De kegelas loopt dus vanaf de voet (pins x,z ; hoogte y) in de richting
 *                           (sin(tilt)·sin(dir), cos(tilt), sin(tilt)·cos(dir))  [x, omhoog, z], lengte 0,381 m.
 *                           Een liggende kegel rust op zijn buik: teken hem iets op (≈ 0,06 m) i.p.v. y = 0 als
 *                           je de voet als draaipunt gebruikt. tilt/dir afgerond op 0,01 rad, y op 0,001 m.
 *   pinsRoll   number[]     zelfde indeling als `pins`, 1 getal per kegel: rolhoek (rad) van een liggende kegel om
 *                           zijn eigen lengteas (opgeteld rollen; 0 voor staande kegels), afgerond op 0,01.
 *   ballRoll   number[]     per SAMPLE (zelfde index als `ball`) de oppervlaktesnelheid van de draaiing ux,uz (m/s):
 *                           de bal draait om de horizontale as loodrecht op (ux,uz), met hoeksnelheid |u|/BALL_R,
 *                           zó dat de onderkant van de bal stil zou staan als hij met snelheid (ux,uz) rolde.
 *                           Tijdens de skid-fase is |u| kleiner dan de balsnelheid en wijst u schuin opzij
 *                           (dat is het effect); bij de roll-fase is u gelijk aan de balsnelheid. Afgerond op 0,01.
 *   ballPhase  number[]     per SAMPLE: 0 = skid, 1 = hook, 2 = roll, 3 = goot, 4 = put (bal weg)
 *   events     number[]     vlakke lijst van vijftallen [t, type, kracht, x, z] voor geluid/effecten, op tijd
 *                           gesorteerd (max ~160 stuks):
 *                             t      tijd in s (0,001)
 *                             type   0 = bal raakt kegel, 1 = kegel raakt kegel, 2 = kegel raakt zijwand/kickback,
 *                                    3 = kegel klapt op het dek (landt plat of stuitert), 4 = kegel valt in de put,
 *                                    5 = bal valt in de put, 6 = kegel valt in de goot
 *                             kracht 0..1 (ruwweg botssnelheid / 10 m/s)
 *                             x, z   plaats (m, 0,01)
 *
 * Exports voor de config: AIM.maxAngle / MAX_ANGLE (6°), SPEED {min 4,2, max 10,6 m/s} met speedFor(power) lineair.
 * TUNE = afstelling (alleen voor benchmarks).
 *
 * Determinisme: alle willekeur komt uit de meegegeven rand(); met dezelfde rand-reeks is de uitkomst gelijk.
 */

'use strict';

const LANE = {
  halfWidth: 0.527,      // halve baanbreedte
  gutter: 0.235,         // breedte van een goot
  headPinZ: 18.29,       // foullijn → kegel 1
  deckZ: 18.0,           // vanaf hier: het kegeldek
  pitZ: 19.25,           // daarachter valt alles in de put
  startZ: 0.4,           // waar de bal neerkomt
  oilEndZ: 12.8          // tot hier is de baan geolied (40 ft): daarna pakt het effect
};
const BALL_R = 0.108;
const PIN_R = 0.06;
const PIN_H = 0.381;
const SAMPLE = 1 / 30;

// Mikken en kracht (exporteren zodat getConfig() het doorgeeft)
const AIM = { maxAngle: 6 };
const SPEED = { min: 4.2, max: 10.6 };   // m/s bij power 0 en power 1; ideaal ≈ 7,5–9 m/s

const G = 9.81;
const BALL_M = 7;
const PIN_M = 1.5;
// Afstelling (exporteerd als TUNE zodat het benchmarkscript eraan kan draaien; niet wijzigen tijdens een worp)
const K = {
  spinSurface: 2.0, // zijwaartse oppervlaktesnelheid (m/s) bij effect 1
  fwdRoll: 0.35, // deel van de voorwaartse rol dat de bal al heeft bij het loslaten
  muOil: 0.01,
  muDry: 0.24,
  muOilEdge: 0.12,       // wrijving op de olie helemaal aan de rand
  oilWideX: 0.1,         // tot hier vanaf het midden ligt de volle olie
  rollDrag: 0.08, // rolweerstand (m/s²)
  deflect: 1.0,         // extra zijwaartse afbuiging van de bal per m/s onder deflectV
  deflectV: 6.4,
  deflectFast: 1.0,      // ... per m/s boven deflectFastV
  deflectFastV: 7.4,
  deflectSkid: 0.6,      // ... per eenheid slip (|v-u|/v) bij de eerste kegel
  deflectAngle: 0.06,    // ... per graad invalshoek onder angleIdeal
  angleIdeal: 5,
  lift: 0.06, // opspringen van een geraakte kegel (m/s omhoog per m/s boven 3 m/s)
  liftHard: 0.25, // ... en extra boven K.liftHardV: zulke kegels vliegen over hun buren
  liftHardV: 11,
  pinE: 0.4, // stuit kegel-kegel
  pinEVar: 0.8,          // spreiding daarvan (kegels zijn niet allemaal gelijk: hout, lak, slijtage)
  kickE: 0.25, // stuit tegen de kickbacks
  ballPinE: 0.68,        // stuit bal-kegel
  ballNoise: 0.35,       // willekeur in het raakvlak bal-kegel (rad)
  pinNoise: 0.5,        // willekeur in het raakvlak kegel-kegel (rad)
  pinFric: 0.25,         // wrijving langs het raakvlak kegel-kegel
  lieAlong: 2.6,         // remming (m/s²) van een liggende kegel langs zijn as (schuiven)
  lieAcross: 1.1,        // ... en dwars op zijn as (rollen)
  tiltK: 0.45,           // deel van een stoot dat de kegel laat kantelen (de rest verschuift hem)
  rackJitter: 0.03,      // het rek staat nooit op de millimeter (m, totale breedte)
  standFric: 3.2         // remming van een staande, schuivende kegel
};

// Kegelvorm
const PIN_COM = 0.145;                       // hoogte zwaartepunt
const PIN_BASE = 0.026;                      // straal van de voet
const TIP = Math.atan2(PIN_BASE, PIN_COM);   // kantelhoek waarboven de kegel valt (~10°)
const I_BASE = 0.047;                        // traagheid om de rand van de voet (kg m²)
const GRAV_TILT = PIN_M * G * Math.hypot(PIN_COM, PIN_BASE) / I_BASE;
const I_YAW = PIN_M * PIN_H * PIN_H / 12;
const SEG0 = 0.06, SEG1 = 0.3;               // stuk van de as dat meedoet bij botsingen (vanaf de voet)
const LIE_C = 0.16;                          // zwaartepunt van een liggende kegel vanaf de voet
const LYING = 1.42;                          // vanaf deze kanteling ligt hij

const DT = 1 / 700;
const MAX_T = 8;

// Kegel 1 voorop, dan 2-3, 4-5-6, 7-8-9-10 (van links naar rechts gezien vanaf de speler)
const ROW = 0.2639;
const SPACING = 0.1524;
const PIN_SPOTS = [
  [0, 0],
  [-1, 1], [1, 1],
  [-2, 2], [0, 2], [2, 2],
  [-3, 3], [-1, 3], [1, 3], [3, 3]
].map(([col, row]) => ({ x: col * SPACING, z: LANE.headPinZ + row * ROW }));

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const r3 = v => Math.round(v * 1000) / 1000;
const r2 = v => Math.round(v * 100) / 100;

/** Volledig rek kegels */
function fullRack() {
  return PIN_SPOTS.map(p => ({ x: p.x, z: p.z }));
}

/** Hoe snel de bal gaat bij een kracht van 0..1 (m/s) */
function speedFor(power) {
  return SPEED.min + (SPEED.max - SPEED.min) * clamp(power, 0, 1);
}

/**
 * Wrijving bal-baan op plek (x, z). Een "house shot": voorin veel olie in het midden en minder naar de randen
 * (een bal die te ver naar buiten gaat vindt eerder grip en haakt terug, een bal die te ver naar binnen gaat
 * glijdt langer door), na de olie overal droog.
 */
function muAt(x, z) {
  const ax = Math.abs(x);
  let oil = K.muOil;
  if (ax > K.oilWideX) {
    const k = Math.min(1, (ax - K.oilWideX) / (LANE.halfWidth - K.oilWideX));
    oil += (K.muOilEdge - K.muOil) * k * k;
  }
  if (z < LANE.oilEndZ - 1.5) return oil;
  if (z > LANE.oilEndZ + 0.5) return K.muDry;
  const k = (z - (LANE.oilEndZ - 1.5)) / 2;
  return oil + (K.muDry - oil) * k * k * (3 - 2 * k);
}

/**
 * Rekent een worp door.
 * @param {{x: number, angle: number, power: number, spin: number}} input  startplek (m), richting (graden, + = naar rechts), kracht 0..1, effect -1..1
 * @param {({x: number, z: number}|null)[]} rack  de 10 kegels, null = er staat er geen
 * @param {() => number} rand  0..1
 */
function simulate(input, rack, rand = Math.random) {
  const num = v => (Number.isFinite(v) ? v : 0);
  const maxX = LANE.halfWidth - BALL_R;
  const inX = clamp(num(input.x), -maxX, maxX);
  const inAngle = clamp(num(input.angle), -AIM.maxAngle, AIM.maxAngle);
  const inPower = clamp(num(input.power), 0, 1);
  const spin = clamp(num(input.spin), -1, 1);
  const angle = inAngle * Math.PI / 180;
  const speed = speedFor(inPower);
  const fx = Math.sin(angle), fz = Math.cos(angle);   // vooruit
  const sx = fz, sz = -fx;                            // rechts daarvan
  const fwdRoll = K.fwdRoll * speed;
  const side = spin * K.spinSurface;
  const ball = {
    x: inX, z: LANE.startZ,
    vx: fx * speed, vz: fz * speed,
    ux: fx * fwdRoll + sx * side, uz: fz * fwdRoll + sz * side,
    gutter: false, pit: false, gutterAt: null, hitAt: null, rolling: false
  };

  const pins = [];
  rack.forEach((spot, i) => {
    if (!spot) return;
    // Het pinsetter-apparaat zet een kegel nooit op de millimeter neer
    const jx = (rand() - 0.5) * K.rackJitter, jz = (rand() - 0.5) * K.rackJitter;
    pins.push({
      i, x: spot.x + jx, z: spot.z + jz, vx: 0, vz: 0, y: 0, vy: 0,
      tx: 0, tz: 0, wx: 0, wz: 0,                // kanteling (vector) en kantelsnelheid
      lying: false, dx: 0, dz: 1, yaw: 0, roll: 0, // liggend: as-richting, draaisnelheid, rolhoek
      down: false, fell: false, pit: false, pitTime: 0, out: false
    });
  });

  const fall = [];
  const ev = [];
  const ballTrack = [], ballRoll = [], ballPhase = [];
  const pinTrack = [], pinTilt = [], pinRollT = [];
  let pinStart = null;
  let t = 0;
  let nextSample = 0;
  let quietFor = 0;
  const wall = LANE.halfWidth + LANE.gutter;
  const backWall = LANE.pitZ + 0.65;

  function event(type, strength, x, z) {
    const s = clamp(strength, 0, 1);
    if (s < 0.03) return;
    // Bundel kort op elkaar volgende gelijke geluiden
    for (let k = ev.length - 1; k >= 0 && t - ev[k][0] < 0.02; k--) {
      if (ev[k][1] === type && Math.hypot(ev[k][3] - x, ev[k][4] - z) < 0.3) { ev[k][2] = Math.max(ev[k][2], s); return; }
    }
    if (ev.length < 160) ev.push([t, type, s, x, z]);
  }

  function knock(p) {
    if (p.fell) return;
    p.fell = true;
    let d;
    if (p.lying) d = Math.atan2(p.dx, p.dz);
    else {
      const th = Math.hypot(p.tx, p.tz);
      if (th > 0.01) d = Math.atan2(p.tx, p.tz);
      else if (Math.hypot(p.vx, p.vz) > 0.01) d = Math.atan2(p.vx, p.vz);
      else d = (rand() - 0.5) * 2;
    }
    fall.push({ pin: p.i, t: r3(t), dir: r3(d) });
  }

  // De kegel gaat liggen
  function layDown(p) {
    const th = Math.hypot(p.tx, p.tz);
    let dx = 0, dz = 1;
    if (th > 1e-6) { dx = p.tx / th; dz = p.tz / th; }
    const w = p.wx * dx + p.wz * dz;   // kantelsnelheid waarmee hij neerklapt
    p.lying = true;
    p.down = true;
    p.dx = dx; p.dz = dz;
    // Positie: zwaartepunt; snelheid krijgt wat van de val mee
    p.x += dx * LIE_C; p.z += dz * LIE_C;
    p.vx += dx * w * 0.08 + p.wx * 0.02; p.vz += dz * w * 0.08 + p.wz * 0.02;
    const perpW = p.wx * -dz + p.wz * dx;
    p.yaw = perpW * 0.6 + (rand() - 0.5) * 2;
    p.tx = dx * Math.PI / 2; p.tz = dz * Math.PI / 2;
    p.wx = 0; p.wz = 0;
    if (p.y < 0.05 && Math.abs(w) > 1.5) p.vy = Math.max(p.vy, 0.06 * Math.abs(w));
    knock(p);
    event(3, Math.abs(w) / 14 + 0.15, p.x, p.z);
  }

  // Botsstuk van een kegel: twee punten met hun hoogte en afstand vanaf de voet
  function seg(p, out) {
    if (p.lying) {
      out.ax = p.x - p.dx * (LIE_C - 0.03); out.az = p.z - p.dz * (LIE_C - 0.03);
      out.bx = p.x + p.dx * (PIN_H - 0.03 - LIE_C); out.bz = p.z + p.dz * (PIN_H - 0.03 - LIE_C);
      out.ha = 0.06; out.hb = 0.05;
      return out;
    }
    const th = Math.hypot(p.tx, p.tz);
    const s = th > 1e-6 ? Math.sin(th) / th : 1;
    const c = Math.cos(th);
    out.ax = p.x + p.tx * s * SEG0; out.az = p.z + p.tz * s * SEG0;
    out.bx = p.x + p.tx * s * SEG1; out.bz = p.z + p.tz * s * SEG1;
    out.ha = SEG0 * c + p.y; out.hb = SEG1 * c + p.y;
    return out;
  }

  // Dichtstbijzijnde punt op stuk a-b bij punt q → parameter 0..1
  function nearestOnSeg(ax, az, bx, bz, qx, qz) {
    const ex = bx - ax, ez = bz - az;
    const l2 = ex * ex + ez * ez;
    if (l2 < 1e-10) return 0;
    return clamp(((qx - ax) * ex + (qz - az) * ez) / l2, 0, 1);
  }

  // Kortste verbinding tussen twee stukken (benadering met een paar iteraties)
  function segSeg(A, B, res) {
    let u = 0.5, v = 0.5;
    for (let k = 0; k < 3; k++) {
      const px = A.ax + (A.bx - A.ax) * u, pz = A.az + (A.bz - A.az) * u;
      v = nearestOnSeg(B.ax, B.az, B.bx, B.bz, px, pz);
      const qx = B.ax + (B.bx - B.ax) * v, qz = B.az + (B.bz - B.az) * v;
      u = nearestOnSeg(A.ax, A.az, A.bx, A.bz, qx, qz);
    }
    res.u = u; res.v = v;
    res.px = A.ax + (A.bx - A.ax) * u; res.pz = A.az + (A.bz - A.az) * u;
    res.qx = B.ax + (B.bx - B.ax) * v; res.qz = B.az + (B.bz - B.az) * v;
    return res;
  }

  // Snelheid van een punt (px,pz) op kegel p, op afstand l langs de as
  function pointVel(p, px, pz, l, o) {
    if (p.lying) {
      const rx = px - p.x, rz = pz - p.z;
      o.x = p.vx - p.yaw * rz; o.z = p.vz + p.yaw * rx;
    } else {
      const c = Math.cos(Math.hypot(p.tx, p.tz));
      o.x = p.vx + p.wx * l * c; o.z = p.vz + p.wz * l * c;
    }
    return o;
  }

  // Omgekeerde effectieve massa van kegel p in richting n op dat punt
  function invMass(p, px, pz, nx, nz, l, h) {
    if (p.lying) {
      const rx = px - p.x, rz = pz - p.z;
      const tq = rx * nz - rz * nx;
      return 1 / PIN_M + tq * tq / I_YAW;
    }
    const c = Math.cos(Math.hypot(p.tx, p.tz));
    return 1 / PIN_M + K.tiltK * (l * c) * h / I_BASE;
  }

  // Stoot J (vector) op kegel p in punt (px,pz), op hoogte h
  function applyImpulse(p, jx, jz, px, pz, h, lift) {
    if (p.lying) {
      p.vx += jx / PIN_M; p.vz += jz / PIN_M;
      const rx = px - p.x, rz = pz - p.z;
      p.yaw += (rx * jz - rz * jx) / I_YAW;
    } else {
      p.vx += jx / PIN_M; p.vz += jz / PIN_M;
      const k = K.tiltK * clamp(h - p.y, 0.03, 0.34) / I_BASE;
      p.wx += jx * k; p.wz += jz * k;
    }
    if (lift) {
      // Hard geraakte kegels komen los van het dek; heel hard geraakte vliegen over hun buren heen
      const dv = Math.hypot(jx, jz) / PIN_M;
      const vy = (K.lift * Math.max(0, dv - 3) + K.liftHard * Math.max(0, dv - K.liftHardV)) * lift;
      if (vy > p.vy) p.vy = vy;
    }
  }

  const SA = {}, SB = {}, RES = {}, VA = {}, VB = {};

  // Bal tegen kegel
  function ballPin(p) {
    if (p.y > 0.22) return;
    seg(p, SA);
    const u = nearestOnSeg(SA.ax, SA.az, SA.bx, SA.bz, ball.x, ball.z);
    const px = SA.ax + (SA.bx - SA.ax) * u, pz = SA.az + (SA.bz - SA.az) * u;
    let nx = px - ball.x, nz = pz - ball.z;
    const dist = Math.hypot(nx, nz);
    const min = BALL_R + PIN_R;
    if (dist >= min || dist < 1e-9) return;
    nx /= dist; nz /= dist;
    // Een beetje kegelgeluk: het raakvlak is nooit perfect
    // (bij een schampende tik is het geluk groter dan bij een volle treffer)
    const bsp = Math.hypot(ball.vx, ball.vz) || 1;
    const glance = Math.abs(ball.vx * nz - ball.vz * nx) / bsp;
    const w = (rand() - 0.5) * K.ballNoise * (0.25 + 0.75 * glance);
    const cw = Math.cos(w), sw = Math.sin(w);
    [nx, nz] = [nx * cw - nz * sw, nx * sw + nz * cw];
    const l = p.lying ? 0 : SEG0 + (SEG1 - SEG0) * u;
    const h = p.lying ? 0.05 : 0.108;
    const imP = invMass(p, px, pz, nx, nz, l, h);
    const imB = 1 / BALL_M;
    // Uit elkaar schuiven
    const pen = min - dist;
    ball.x -= nx * pen * imB / (imB + imP); ball.z -= nz * pen * imB / (imB + imP);
    p.x += nx * pen * imP / (imB + imP); p.z += nz * pen * imP / (imB + imP);
    pointVel(p, px, pz, l, VA);
    const rel = (VA.x - ball.vx) * nx + (VA.z - ball.vz) * nz;
    if (rel >= 0) return;
    const j = -(1 + K.ballPinE) * rel / (imB + imP);
    // "Drive": hoe goed de bal door de kegels heen blijft gaan. Dat wordt bij de eerste aanraking vastgelegd:
    //  - een trage bal wordt harder opzij gekaatst (de kegels staan nog op het dek en tegen hun buren),
    //  - een te harde bal die nog slipt heeft geen grip en drijft af,
    //  - een bal die recht binnenkomt (weinig invalshoek naar het midden van het rek) wordt makkelijk opzij geduwd,
    //    een bal die met 4–6° de pocket in haakt blijft doorrollen.
    if (ball.drive === undefined) {
      const bs = Math.hypot(ball.vx, ball.vz);
      const slip = Math.hypot(ball.vx - ball.ux, ball.vz - ball.uz) / Math.max(bs, 1);
      // (vol op kegel 1 telt niet: die bal gaat sowieso recht door het midden)
      const side = Math.abs(ball.x) < 0.03 ? 0 : Math.sign(ball.x);
      const into = side ? Math.atan2(-side * ball.vx, ball.vz) * 180 / Math.PI : K.angleIdeal;   // graden richting het midden
      ball.drive = !side ? 1 : 1 + K.deflect * Math.max(0, K.deflectV - bs) + K.deflectFast * Math.max(0, bs - K.deflectFastV) +
        K.deflectSkid * slip + K.deflectAngle * Math.max(0, K.angleIdeal - into);
    }
    // Alleen het zijwaartse deel van de stoot op de bal wordt versterkt
    let jbx = -j * nx * imB, jbz = -j * nz * imB;
    if (!p.lying) {
      const bs = Math.hypot(ball.vx, ball.vz) || 1;
      const fx = ball.vx / bs, fz = ball.vz / bs;
      const along = jbx * fx + jbz * fz;
      jbx = along * fx + (jbx - along * fx) * ball.drive;
      jbz = along * fz + (jbz - along * fz) * ball.drive;
    }
    ball.vx += jbx; ball.vz += jbz;
    applyImpulse(p, j * nx, j * nz, px, pz, h, 1);
    if (ball.hitAt === null) ball.hitAt = r3(t);
    event(0, -rel / 10, px, pz);
  }

  // Kegel tegen kegel
  function pinPin(a, b) {
    if (Math.abs(a.y - b.y) > 0.3) return;
    seg(a, SA); seg(b, SB);
    segSeg(SA, SB, RES);
    let nx = RES.qx - RES.px, nz = RES.qz - RES.pz;
    const dist = Math.hypot(nx, nz);
    const min = 2 * PIN_R - 0.004;
    if (dist >= min) return;
    if (dist < 1e-9) { nx = b.x - a.x || 1e-3; nz = b.z - a.z; } else { nx /= dist; nz /= dist; }
    const nl = Math.hypot(nx, nz); nx /= nl; nz /= nl;
    const w = (rand() - 0.5) * K.pinNoise;
    const cw = Math.cos(w), sw = Math.sin(w);
    [nx, nz] = [nx * cw - nz * sw, nx * sw + nz * cw];
    const la = a.lying ? 0 : SEG0 + (SEG1 - SEG0) * RES.u;
    const lb = b.lying ? 0 : SEG0 + (SEG1 - SEG0) * RES.v;
    const ha = SA.ha + (SA.hb - SA.ha) * RES.u, hb = SB.ha + (SB.hb - SB.ha) * RES.v;
    // De hoogte van het raakpunt: de laagste van de twee bepaalt waar de staande kegel geraakt wordt
    const h = Math.max(0.04, Math.min(Math.max(ha, hb), 0.32));
    const ia = invMass(a, RES.px, RES.pz, nx, nz, la, h);
    const ib = invMass(b, RES.qx, RES.qz, nx, nz, lb, h);
    const pen = min - dist;
    a.x -= nx * pen * ia / (ia + ib); a.z -= nz * pen * ia / (ia + ib);
    b.x += nx * pen * ib / (ia + ib); b.z += nz * pen * ib / (ia + ib);
    pointVel(a, RES.px, RES.pz, la, VA);
    pointVel(b, RES.qx, RES.qz, lb, VB);
    const rel = (VB.x - VA.x) * nx + (VB.z - VA.z) * nz;
    if (rel >= 0) return;
    const j = -(1 + K.pinE + (rand() - 0.5) * K.pinEVar) * rel / (ia + ib);
    // Wrijving langs het raakvlak: een schampende kegel neemt de ander wat mee opzij
    const tx = -nz, tz = nx;
    const relT = (VB.x - VA.x) * tx + (VB.z - VA.z) * tz;
    const jt = clamp(-relT / (ia + ib) * 0.5, -K.pinFric * j, K.pinFric * j);
    const Jx = j * nx + jt * tx, Jz = j * nz + jt * tz;
    applyImpulse(a, -Jx, -Jz, RES.px, RES.pz, h, 0.5);
    applyImpulse(b, Jx, Jz, RES.qx, RES.qz, h, 0.5);
    event(1, -rel / 8, (RES.px + RES.qx) / 2, (RES.pz + RES.qz) / 2);
  }

  function stepBall() {
    if (ball.pit) return;
    if (!ball.gutter) {
      const cx = ball.vx - ball.ux, cz = ball.vz - ball.uz;
      const c = Math.hypot(cx, cz);
      const f = muAt(ball.x, ball.z) * G * DT;
      if (c > 3.5 * f) {
        ball.vx -= cx / c * f; ball.vz -= cz / c * f;
        ball.ux += cx / c * f * 2.5; ball.uz += cz / c * f * 2.5;
        ball.rolling = false;
      } else {
        ball.vx -= cx * 2 / 7; ball.vz -= cz * 2 / 7;
        ball.ux = ball.vx; ball.uz = ball.vz;
        ball.rolling = true;
      }
    }
    const sp = Math.hypot(ball.vx, ball.vz);
    if (sp > 0) {
      const k = Math.max(0, sp - K.rollDrag * DT) / sp;
      ball.vx *= k; ball.vz *= k;
      if (ball.rolling || ball.gutter) { ball.ux *= k; ball.uz *= k; }
    }
    ball.x += ball.vx * DT;
    ball.z += ball.vz * DT;
    if (!ball.gutter && Math.abs(ball.x) > LANE.halfWidth) {
      ball.gutter = true;
      ball.gutterAt = r3(t);
      ball.x = Math.sign(ball.x) * (LANE.halfWidth + LANE.gutter / 2);
      ball.vx = 0;
      ball.vz = Math.max(ball.vz, 1.5);
      ball.ux = 0; ball.uz = ball.vz;
    }
    if (ball.z > LANE.pitZ) {
      ball.pit = true;
      event(5, Math.hypot(ball.vx, ball.vz) / 9, ball.x, ball.z);
    }
  }

  function stepPin(p) {
    if (p.pit) return;
    const overGutter = Math.abs(p.x) > LANE.halfWidth;
    const inPit = p.z > LANE.pitZ;
    // Hoogte (opspringen)
    if (p.y > 0 || p.vy > 0) {
      p.vy -= G * DT;
      p.y += p.vy * DT;
      if (p.y <= 0) {
        if (p.vy < -0.6) event(3, -p.vy / 4, p.x, p.z);
        p.y = 0;
        p.vy = p.vy < -0.6 ? -p.vy * 0.25 : 0;
      }
    }
    const onFloor = p.y <= 0.002;
    // Wrijving met het dek
    if (onFloor) {
      if (p.lying) {
        // Langs de as schuift hij, dwars erop rolt hij
        const along = p.vx * p.dx + p.vz * p.dz;
        const ax = p.vx - along * p.dx, az = p.vz - along * p.dz;
        const across = Math.hypot(ax, az);
        const nAlong = Math.sign(along) * Math.max(0, Math.abs(along) - K.lieAlong * DT);
        const nAcross = Math.max(0, across - K.lieAcross * DT);
        const k = across > 1e-9 ? nAcross / across : 0;
        p.roll += (across * DT) / 0.05 * Math.sign(ax * p.dz - az * p.dx || 1);
        p.vx = nAlong * p.dx + ax * k; p.vz = nAlong * p.dz + az * k;
        p.yaw *= Math.max(0, 1 - 4 * DT);
        p.yaw = Math.sign(p.yaw) * Math.max(0, Math.abs(p.yaw) - 1.5 * DT);
      } else {
        const sp = Math.hypot(p.vx, p.vz);
        if (sp > 0) {
          const k = Math.max(0, sp - K.standFric * DT) / sp;
          // De voet remt af: de kegel kantelt in de richting waarin hij schuift
          const tip = Math.min(sp, K.standFric * DT) / sp;
          p.wx += p.vx * tip * 0.6 * PIN_M * PIN_COM / I_BASE;
          p.wz += p.vz * tip * 0.6 * PIN_M * PIN_COM / I_BASE;
          p.vx *= k; p.vz *= k;
        }
      }
    } else if (p.lying) {
      p.roll += Math.hypot(p.vx, p.vz) * DT / 0.08;
    }
    // Kantelen
    if (!p.lying && (p.tx || p.tz || p.wx || p.wz)) {
      let th = Math.hypot(p.tx, p.tz);
      let dx, dz;
      if (th > 1e-6) { dx = p.tx / th; dz = p.tz / th; } else {
        const w = Math.hypot(p.wx, p.wz) || 1; dx = p.wx / w; dz = p.wz / w;
      }
      const acc = onFloor ? GRAV_TILT * Math.sin(th - TIP) : 0;
      p.wx += dx * acc * DT; p.wz += dz * acc * DT;
      const damp = Math.max(0, 1 - 0.6 * DT);
      p.wx *= damp; p.wz *= damp;
      p.tx += p.wx * DT; p.tz += p.wz * DT;
      const th2 = Math.hypot(p.tx, p.tz);
      if ((p.tx * dx + p.tz * dz) <= 0 || th2 < 1e-4) {
        // Terug op zijn voet: klap, en misschien een kleine wiebel naar de andere kant
        const w = Math.hypot(p.wx, p.wz);
        if (onFloor && w > 1.2) event(3, w / 25, p.x, p.z);
        p.tx = 0; p.tz = 0;
        if (w > 0.9) { p.wx *= -0.22; p.wz *= -0.22; } else { p.wx = 0; p.wz = 0; }
      } else {
        // Is hij voorbij het punt van geen terugkeer (en nog steeds aan het vallen)?
        const wOut = p.wx * p.tx / th2 + p.wz * p.tz / th2;
        if (!p.fell && th2 > TIP + 0.25 && wOut > 0) knock(p);
        if (th2 >= LYING) layDown(p);
      }
    }
    // Liggende kegel draait om zijn as
    if (p.lying && p.yaw) {
      const a = p.yaw * DT;
      const c = Math.cos(a), s = Math.sin(a);
      [p.dx, p.dz] = [p.dx * c - p.dz * s, p.dx * s + p.dz * c];
    }
    p.x += p.vx * DT;
    p.z += p.vz * DT;
    // Zijwanden (kickbacks) en het achterdoek
    if (Math.abs(p.x) > wall - PIN_R && p.x * p.vx > 0) {
      event(2, Math.abs(p.vx) / 7, p.x, p.z);
      p.x = Math.sign(p.x) * (wall - PIN_R);
      p.vx = -p.vx * K.kickE;
      p.vz *= 0.7;
      if (p.lying) p.yaw += (rand() - 0.5) * 8;
      else { p.wx = -p.wx * 0.5 + Math.sign(p.x) * -2; }
    }
    if (p.z > backWall - PIN_R && p.vz > 0) {
      event(2, p.vz / 9, p.x, p.z);
      p.z = backWall - PIN_R;
      p.vz = -p.vz * 0.3;   // het doek is zacht
      p.vx *= 0.6;
    }
    if (p.z < LANE.deckZ - 0.6 && p.vz < 0) { p.vz = -p.vz * 0.3; }
    // In de goot of de put
    if (overGutter && !p.out && onFloor) {
      p.out = true; p.down = true;
      if (!p.lying) { if (!p.tx && !p.tz) { p.tx = Math.sign(p.x) * 0.3; } layDown(p); }
      knock(p);
      event(6, Math.hypot(p.vx, p.vz) / 5 + 0.2, p.x, p.z);
    }
    if (inPit) {
      p.down = true;
      knock(p);
      p.pitTime += DT;
      if (p.pitTime > 0.12 && p.z > LANE.pitZ + 0.05) {
        p.pit = true;
        event(4, Math.hypot(p.vx, p.vz) / 6 + 0.2, p.x, p.z);
      }
    } else p.pitTime = 0;
  }

  const isMoving = p => p.vx || p.vz || p.wx || p.wz || p.tx || p.tz || p.vy || p.y || p.yaw;

  while (t < MAX_T) {
    stepBall();
    for (const p of pins) stepPin(p);

    if (!ball.pit && !ball.gutter && ball.z > LANE.headPinZ - 0.5) {
      for (const p of pins) if (!p.pit) ballPin(p);
    }
    for (let a = 0; a < pins.length; a++) {
      const pa = pins[a];
      if (pa.pit) continue;
      const ma = isMoving(pa);
      for (let b = a + 1; b < pins.length; b++) {
        const pb = pins[b];
        if (pb.pit || (!ma && !isMoving(pb))) continue;
        if (Math.abs(pa.x - pb.x) > 0.6 || Math.abs(pa.z - pb.z) > 0.6) continue;
        pinPin(pa, pb);
      }
    }

    t += DT;
    if (t >= nextSample) {
      nextSample += SAMPLE;
      ballTrack.push(r3(ball.x), r3(ball.z));
      ballRoll.push(r2(ball.ux), r2(ball.uz));
      const c = Math.hypot(ball.vx - ball.ux, ball.vz - ball.uz);
      ballPhase.push(ball.pit ? 4 : ball.gutter ? 3 : ball.rolling || c < 0.05 ? 2 : muAt(0, ball.z) > K.muOil * 1.5 ? 1 : 0);
      if (pinStart === null && pins.some(isMoving)) pinStart = ballTrack.length / 2 - 1;
      if (pinStart !== null) {
        for (const p of pins) {
          let fx = p.x, fz = p.z;
          if (p.lying) { fx -= p.dx * LIE_C; fz -= p.dz * LIE_C; }
          pinTrack.push(r3(fx), r3(fz));
          const th = p.lying ? Math.PI / 2 : Math.hypot(p.tx, p.tz);
          const dir = p.lying ? Math.atan2(p.dx, p.dz) : (th > 1e-4 ? Math.atan2(p.tx, p.tz) : 0);
          pinTilt.push(r2(th), r2(dir), r3(p.y - (p.out ? 0.06 : 0) - (p.pit ? 0.3 : 0)));
          pinRollT.push(r2(p.lying ? p.roll : 0));
        }
      }
    }

    const still = pins.every(p => p.pit || (Math.hypot(p.vx, p.vz) < 0.03 && Math.hypot(p.wx, p.wz) < 0.05 &&
      Math.abs(p.yaw) < 0.2 && p.y <= 0 && (p.lying || p.down || Math.hypot(p.tx, p.tz) < TIP)));
    const ballDone = ball.pit || Math.hypot(ball.vx, ball.vz) < 0.05;
    quietFor = ballDone && still ? quietFor + DT : 0;
    if (quietFor > 0.4) break;
  }

  // Wat ligt er om? (en staande kegels die toch nog ver kantelen tellen ook)
  for (const p of pins) if (!p.down && !p.pit && Math.hypot(p.tx, p.tz) > TIP) { p.down = true; knock(p); }
  const knocked = pins.filter(p => p.down || p.pit).map(p => p.i);
  const after = Array(10).fill(null);
  for (const p of pins) if (!p.down && !p.pit) after[p.i] = { x: r3(p.x), z: r3(p.z) };

  ev.sort((a, b) => a[0] - b[0]);
  const events = [];
  for (const e of ev) events.push(r3(e[0]), e[1], r2(e[2]), r2(e[3]), r2(e[4]));

  return {
    ids: pins.map(p => p.i),
    ball: ballTrack,
    pinStart: pinStart === null ? -1 : pinStart,
    pins: pinTrack,
    fall,
    gutterAt: ball.gutterAt,
    hitAt: ball.hitAt,
    duration: r3(t),
    knocked,
    after,
    input: { x: r3(inX), angle: r3(inAngle), power: r3(inPower), spin: r3(spin), speed: r3(speed) },
    pinsTilt: pinTilt,
    pinsRoll: pinRollT,
    ballRoll,
    ballPhase,
    events
  };
}

module.exports = { TUNE: K, MAX_ANGLE: AIM.maxAngle, LANE, BALL_R, PIN_R, PIN_H, PIN_SPOTS, SAMPLE, AIM, SPEED, fullRack, simulate, speedFor };
