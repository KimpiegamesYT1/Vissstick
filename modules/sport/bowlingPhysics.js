/**
 * Bowlen: natuurkunde van één worp, van bovenaf gezien (x = zijwaarts, z = de baan af, in meters).
 *
 * De server rekent elke worp één keer door en stuurt het hele verloop (bal + kegels) naar iedereen,
 * zodat alle spelers precies dezelfde worp en dezelfde kegels zien vallen. De browser speelt het alleen af
 * (en tekent er in 3D de hoogte, het rollen en het omvallen bij).
 *
 * Maten volgen een echte baan: 18,29 m van de foullijn tot de eerste kegel, 1,05 m breed, kegels 30,5 cm uit elkaar.
 */

'use strict';

const LANE = {
  halfWidth: 0.527,      // halve baanbreedte
  gutter: 0.235,         // breedte van een goot
  headPinZ: 18.29,       // foullijn → kegel 1
  deckZ: 18.0,           // vanaf hier: het kegeldek (een bal die hier van de baan rolt kan al kegels geraakt hebben)
  pitZ: 19.25,           // daarachter valt alles in de put
  startZ: 0.4,           // waar de bal neerkomt
  oilEndZ: 12.0          // tot hier is de baan geolied: daarna pakt het effect
};
const BALL_R = 0.108;
const PIN_R = 0.06;
const DOWN_R = 0.095;   // een liggende kegel is lang: hij veegt meer mee
const BALL_M = 6;
const PIN_M = 1.5;
const HOOK = 1.0;       // zijwaartse versnelling (m/s²) bij vol effect, na de olie
const DT = 1 / 600;
const SAMPLE = 1 / 30;
const MAX_T = 9;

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

/** Volledig rek kegels */
function fullRack() {
  return PIN_SPOTS.map(p => ({ x: p.x, z: p.z }));
}

/** Hoe snel de bal gaat bij een kracht van 0..1 */
function speedFor(power) {
  return 4.6 + 4.6 * clamp(power, 0, 1);
}

/**
 * Rekent een worp door.
 * @param {{x: number, angle: number, power: number, spin: number}} input  startplek (m), richting (graden, + = naar rechts), kracht 0..1, effect -1..1
 * @param {({x: number, z: number}|null)[]} rack  de 10 kegels, null = er staat er geen
 * @param {() => number} rand  0..1
 */
function simulate(input, rack, rand = Math.random) {
  const angle = clamp(input.angle, -8, 8) * Math.PI / 180;
  const speed = speedFor(input.power);
  const spin = clamp(input.spin, -1, 1);
  const ball = {
    x: clamp(input.x, -LANE.halfWidth + BALL_R, LANE.halfWidth - BALL_R), z: LANE.startZ,
    vx: Math.sin(angle) * speed, vz: Math.cos(angle) * speed,
    gutter: false, pit: false, gutterAt: null, hitAt: null
  };
  const pins = [];
  rack.forEach((spot, i) => {
    if (spot) pins.push({ i, x: spot.x, z: spot.z, x0: spot.x, z0: spot.z, vx: 0, vz: 0, down: false, pit: false });
  });

  const fall = [];
  const ballTrack = [];
  const pinTrack = [];
  let pinStart = null;
  let t = 0;
  let nextSample = 0;
  let quietFor = 0;

  function knock(p) {
    if (p.down) return;
    p.down = true;
    const sp = Math.hypot(p.vx, p.vz);
    fall.push({ pin: p.i, t: r3(t), dir: r3(sp > 0.01 ? Math.atan2(p.vx, p.vz) : (rand() - 0.5) * 2) });
  }

  function collide(a, b, ra, rb, ma, mb, e, noise) {
    let dx = b.x - a.x, dz = b.z - a.z;
    const dist = Math.hypot(dx, dz);
    const min = ra + rb;
    if (dist >= min || dist === 0) return false;
    let nx = dx / dist, nz = dz / dist;
    if (noise) {
      const w = (rand() - 0.5) * noise;
      const c = Math.cos(w), s = Math.sin(w);
      [nx, nz] = [nx * c - nz * s, nx * s + nz * c];
    }
    // Uit elkaar schuiven
    const push = (min - dist) / (1 / ma + 1 / mb);
    a.x -= nx * push / ma; a.z -= nz * push / ma;
    b.x += nx * push / mb; b.z += nz * push / mb;
    const rel = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
    if (rel >= 0) return true;
    const j = -(1 + e) * rel / (1 / ma + 1 / mb);
    a.vx -= j * nx / ma; a.vz -= j * nz / ma;
    b.vx += j * nx / mb; b.vz += j * nz / mb;
    return true;
  }

  const wall = LANE.halfWidth + LANE.gutter;
  while (t < MAX_T) {
    // Bal
    if (!ball.pit) {
      if (!ball.gutter) {
        const ramp = clamp((ball.z - LANE.oilEndZ + 3) / 4, 0, 1);
        ball.vx += spin * HOOK * ramp * DT;
      }
      const sp = Math.hypot(ball.vx, ball.vz);
      if (sp > 0) {
        const slow = Math.max(0, sp - 0.12 * DT) / sp;
        ball.vx *= slow; ball.vz *= slow;
      }
      ball.x += ball.vx * DT;
      ball.z += ball.vz * DT;
      if (!ball.gutter && Math.abs(ball.x) > LANE.halfWidth) {
        ball.gutter = true;
        ball.gutterAt = r3(t);
        ball.x = Math.sign(ball.x) * (LANE.halfWidth + LANE.gutter / 2);
        ball.vx = 0;
        ball.vz = Math.max(ball.vz, 1.5);
      }
      if (ball.z > LANE.pitZ) ball.pit = true;
    }

    // Kegels
    for (const p of pins) {
      if (p.pit) continue;
      const sp = Math.hypot(p.vx, p.vz);
      if (sp > 0) {
        const slow = Math.max(0, sp - (p.down ? 2.4 : 6) * DT) / sp;
        p.vx *= slow; p.vz *= slow;
      }
      p.x += p.vx * DT;
      p.z += p.vz * DT;
      if (Math.abs(p.x) > wall - PIN_R) {
        p.x = Math.sign(p.x) * (wall - PIN_R);
        p.vx = -p.vx * 0.55;
      }
      if (Math.abs(p.x) > LANE.halfWidth) knock(p);
      if (p.z > LANE.pitZ) { knock(p); p.pit = true; }
      if (!p.down && (Math.hypot(p.vx, p.vz) > 0.32 || Math.hypot(p.x - p.x0, p.z - p.z0) > 0.045)) knock(p);
    }

    // Botsingen: bal tegen kegels (een bal in de goot komt er niet meer bij)
    if (!ball.pit && !ball.gutter) {
      for (const p of pins) {
        if (p.pit || Math.abs(p.x) > LANE.halfWidth) continue;
        if (collide(ball, p, BALL_R, p.down ? DOWN_R : PIN_R, BALL_M, PIN_M, 0.7, 0.3)) {
          if (ball.hitAt === null) ball.hitAt = r3(t);
          knock(p);
        }
      }
    }
    // Kegels tegen elkaar
    for (let a = 0; a < pins.length; a++) {
      const pa = pins[a];
      if (pa.pit) continue;
      for (let b = a + 1; b < pins.length; b++) {
        const pb = pins[b];
        if (pb.pit) continue;
        const moving = pa.vx || pa.vz || pb.vx || pb.vz;
        if (!moving) continue;
        const va = Math.hypot(pa.vx, pa.vz), vb = Math.hypot(pb.vx, pb.vz);
        if (collide(pa, pb, pa.down ? DOWN_R : PIN_R, pb.down ? DOWN_R : PIN_R, PIN_M, PIN_M, 0.45, 0.5)) {
          // Een harde tik gooit de geraakte kegel om (een zachte duw laat hem wiebelen)
          if (Math.max(va, vb) > 0.9) { knock(pa); knock(pb); }
        }
      }
    }

    t += DT;
    if (t >= nextSample) {
      nextSample += SAMPLE;
      ballTrack.push(r3(ball.x), r3(ball.z));
      const moving = pins.some(p => p.vx || p.vz || p.down);
      if (pinStart === null && moving) pinStart = ballTrack.length / 2 - 1;
      if (pinStart !== null) for (const p of pins) pinTrack.push(r3(p.x), r3(p.z));
    }

    const still = pins.every(p => p.pit || Math.hypot(p.vx, p.vz) < 0.03);
    const ballDone = ball.pit || Math.hypot(ball.vx, ball.vz) < 0.05;
    quietFor = ballDone && still ? quietFor + DT : 0;
    if (quietFor > 0.5) break;
  }

  const knocked = pins.filter(p => p.down).map(p => p.i);
  const after = Array(10).fill(null);
  for (const p of pins) if (!p.down) after[p.i] = { x: r3(p.x), z: r3(p.z) };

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
    input: { x: r3(clamp(input.x, -LANE.halfWidth + BALL_R, LANE.halfWidth - BALL_R)), angle: r3(clamp(input.angle, -8, 8)), power: r3(clamp(input.power, 0, 1)), spin: r3(spin), speed: r3(speed) }
  };
}

module.exports = { LANE, BALL_R, PIN_R, PIN_SPOTS, SAMPLE, fullRack, simulate, speedFor };
