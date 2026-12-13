// Vuurwerkshow na het spel (fase 'uitslag', alleen als er winnaars zijn). Puur beeld: iedere browser toont zijn eigen show.
//
// Zuinig: alle deeltjes (raketsporen, sterren, nagloei) zijn één THREE.Points met vaste buffers (maxDeeltjes), één draw call,
// en 0 draw calls als er geen vuurwerk is (de mesh staat dan onzichtbaar). Geen allocaties per frame: raketten en deeltjes
// zitten in vaste Float32Array's, de CPU schrijft per frame alleen positie, kleur (al maal helderheid, additief) en grootte.
//
// Show (duur s): raketten schieten met een spoor van vonken omhoog vanaf plekken rond en op de map en vóór de camera, en
// ontploffen in verschillende vormen (grote en kleine bol, dubbele bol, ster, ring, creeper-gezicht, knetter, treurwilg) met
// een fade naar een tweede kleur. De show bouwt op en eindigt in een salvo van veel tegelijk.
// Geluid (als geluid meegegeven is): gesynthetiseerd met WebAudio op het volume van de volumeknop, zacht.

import * as THREE from '/vendor/three/three.module.js';

export const VUURWERK = {
  duur: 8,              // s: lengte van de show (de uitslagfase duurt 8 s); er wordt tot ~2 s eerder nog gelanceerd
  maxDeeltjes: 6000,
  maxRaketten: 40,
  hoogteBoven: [24, 58],   // blokken boven het dak waarop raketten ontploffen
  vlucht: [0.9, 1.35],     // s: opstijgtijd van een raket
  geluidPerSec: 14,        // hooguit zoveel geluiden per seconde
};

const VERTEX = `
attribute vec3 aKleur;   // al maal helderheid (voorvermenigvuldigd)
attribute float aGrootte;
uniform float uSchaal;   // pixels per blok op afstand 1
varying vec3 vKleur;
void main() {
  vKleur = aKleur;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aGrootte * 1.6 * uSchaal / max(0.5, -mv.z), 2.0, 64.0);
}`;

const FRAGMENT = `
varying vec3 vKleur;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float d = length(p) * 2.0;
  if (d > 1.0) discard;
  float g = pow(1.0 - d, 1.6) * 1.1 + step(d, 0.3) * 1.0;   // zachte gloed met een felle kern
  // Voorvermenigvuldigd: de kleur telt erbij op (gloed, 's nachts) maar bedekt ook een beetje (zichtbaar tegen een lichte daglucht).
  float a = clamp(max(vKleur.r, max(vKleur.g, vKleur.b)), 0.0, 1.0) * clamp(g, 0.0, 1.0) * 0.85;
  gl_FragColor = vec4(vKleur * g, a);
}`;

// Kleurparen [begin, eind]: de ster begint in de eerste kleur en wordt (vloeiend) de tweede.
const PALET = [
  [0xff2a2a, 0xffc040], [0x33aaff, 0xffffff], [0x44ff55, 0xf4ff55], [0xff44ee, 0x5566ff],
  [0xffa400, 0xff2200], [0xffffff, 0x55ccff], [0xaa44ff, 0xff66aa], [0x22ffcc, 0x2266ff], [0xffe040, 0xffffff],
];

const CREEPER = [
  '11111111',
  '11111111',
  '10011001',
  '10011001',
  '11100111',
  '11000011',
  '11000011',
  '11011011',
];

const TYPES = ['bol', 'bol', 'klein', 'ster', 'ring', 'dubbel', 'knetter', 'wilg', 'creeper', 'ster', 'bol'];

const _c = new THREE.Color();
const _dir = new THREE.Vector3();
const GOUD = [1, 0.62, 0.18], ROOD = [0.6, 0.1, 0.02], KOP = [1, 1, 0.85], KOP2 = [1, 0.7, 0.3], WIT = [1, 1, 1], WILG1 = [1, 0.8, 0.35], WILG2 = [1, 0.3, 0.05];

export class Vuurwerk {
  constructor(geluid = null) {
    this.geluid = geluid;
    const N = VUURWERK.maxDeeltjes, f = () => new Float32Array(N);
    // Deeltjes (struct-of-arrays). vlag: 1 = twinkelt, 2 = laat een spoor achter.
    this.d = { x: f(), y: f(), z: f(), vx: f(), vy: f(), vz: f(), age: f(), dur: f(), size: f(), r1: f(), g1: f(), b1: f(), r2: f(), g2: f(), b2: f(), drag: f(), grav: f(), seed: f(), vlag: new Uint8Array(N) };
    this.n = 0;
    const pos = new Float32Array(N * 3), kleur = new Float32Array(N * 3), grootte = new Float32Array(N);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aKleur', new THREE.BufferAttribute(kleur, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aGrootte', new THREE.BufferAttribute(grootte, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setDrawRange(0, 1);
    this.pos = pos; this.kl = kleur; this.gr = grootte; this.geo = geo;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uSchaal: { value: 600 } }, vertexShader: VERTEX, fragmentShader: FRAGMENT,
      transparent: true, depthWrite: false, depthTest: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, fog: false, toneMapped: false,
    });
    this.punten = new THREE.Points(geo, this.mat);
    this.punten.frustumCulled = false;
    this.punten.renderOrder = 8;
    this.punten.userData.noAO = true;
    this.group = new THREE.Group();
    this.group.add(this.punten);   // zichtbaar tot de eerste update: de pagina compileert de shader dan al bij het laden

    // Raketten
    const R = VUURWERK.maxRaketten, g = () => new Float32Array(R);
    this.r = { actief: new Uint8Array(R), type: new Uint8Array(R), pal: new Uint8Array(R), x0: g(), y0: g(), z0: g(), x1: g(), y1: g(), z1: g(), t: g(), vlucht: g(), spoor: g(), groot: g() };
    this.actief = false;
    this.t = 0;
    this.volgende = 0;
    this.finale = false;
    this.world = null; this.camera = null;
    this.ms = 0; this.frames = 0; this.msMax = 0;   // meting
    this.geluidTeller = 0; this.geluidVenster = 0;
    this.ruis = null;
  }

  // Start een show boven de map. Meteen opnieuw starten zet de show terug op nul.
  start(world, camera) {
    if (!world) return;
    this.world = world; this.camera = camera || this.camera;
    this.t = 0; this.volgende = 0.15; this.finale = false;
    this.r.actief.fill(0);
    this.n = 0;
    this.actief = true;
    this.ms = 0; this.frames = 0; this.msMax = 0;
    const [sx, sy, sz] = world.size;
    this.cx = sx / 2; this.cz = sz / 2;
    // Hoogte van de dakrand: ruim boven de daken (world.roof is de hoogste blok per kolom).
    let hoog = 0;
    const roof = world.roof;
    for (let i = 0; i < roof.length; i += 7) if (roof[i] > hoog) hoog = roof[i];
    this.dak = Math.max(hoog, sy * 0.5) + 6;
    this.straal = Math.max(sx, sz) * 0.55;
    this.punten.visible = true;
  }

  // Meteen stoppen: alles weg, niets meer tekenen.
  stop() {
    this.actief = false;
    this.n = 0;
    this.r.actief.fill(0);
    this.punten.visible = false;
    this.geo.setDrawRange(0, 0);
  }

  dispose() {
    this.stop();
    this.group.removeFromParent();
    this.geo.dispose();
    this.mat.dispose();
  }

  // ---------- deeltjes ----------

  deeltje(x, y, z, vx, vy, vz, dur, size, k1, k2, drag, grav, vlag) {
    if (this.n >= VUURWERK.maxDeeltjes) return;
    const i = this.n++, d = this.d;
    d.x[i] = x; d.y[i] = y; d.z[i] = z; d.vx[i] = vx; d.vy[i] = vy; d.vz[i] = vz;
    d.age[i] = 0; d.dur[i] = dur; d.size[i] = size;
    d.r1[i] = k1[0]; d.g1[i] = k1[1]; d.b1[i] = k1[2];
    d.r2[i] = k2[0]; d.g2[i] = k2[1]; d.b2[i] = k2[2];
    d.drag[i] = drag; d.grav[i] = grav; d.vlag[i] = vlag; d.seed[i] = Math.random();
  }

  // hex → [r, g, b] (lineair, zoals Color), in een vaste tabel zodat er per frame niets aangemaakt wordt.
  static kleur(hex) {
    // Rechtstreeks de schermkleur (de shader doet geen kleurruimteomzetting): anders worden ze veel te donker.
    return [(hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255];
  }

  // ---------- vormen ----------

  // Hoeveel deeltjes er nog bij mogen (de pool nooit helemaal vullen: raketsporen moeten blijven kunnen).
  ruimte() { return VUURWERK.maxDeeltjes - 500 - this.n; }

  // Bol (Fibonacci): n punten gelijk verdeeld, straal r (blokken), met drag zodat de bol "uitwaaiert" en daarna zakt.
  bol(x, y, z, n, r, k1, k2, dur, drag, grav, twinkel, spoor) {
    const hoek = Math.PI * (3 - Math.sqrt(5)), v0 = r * drag;
    for (let i = 0; i < n; i++) {
      const dy = 1 - (i + 0.5) * 2 / n, rr = Math.sqrt(1 - dy * dy), a = i * hoek;
      const v = v0 * (0.93 + Math.random() * 0.14);
      this.deeltje(x, y, z, Math.cos(a) * rr * v, dy * v, Math.sin(a) * rr * v, dur * (0.85 + Math.random() * 0.3), 3.2 + Math.random() * 1.2, k1, k2,
        drag, grav, (Math.random() < twinkel ? 1 : 0) | (Math.random() < spoor ? 2 : 0));
    }
  }

  // Een vlak met willekeurige stand: u en v zijn twee loodrechte eenheidsvectoren.
  vlak(u, v, nx, ny, nz) {
    // normaal n → u, v
    let ax = Math.abs(ny) < 0.9 ? 0 : 1, ay = Math.abs(ny) < 0.9 ? 1 : 0;
    let ux = ay * nz, uy = -ax * nz, uz = ax * ny - ay * nx;
    const l = Math.hypot(ux, uy, uz) || 1;
    ux /= l; uy /= l; uz /= l;
    u[0] = ux; u[1] = uy; u[2] = uz;
    v[0] = ny * uz - nz * uy; v[1] = nz * ux - nx * uz; v[2] = nx * uy - ny * ux;
  }

  willekeurigeNormaal(n) {
    const a = Math.random() * Math.PI * 2, c = Math.random() * 2 - 1, s = Math.sqrt(1 - c * c);
    n[0] = Math.cos(a) * s; n[1] = c; n[2] = Math.sin(a) * s;
  }

  ring(x, y, z, n, r, k1, k2, dur, drag, grav, normaal) {
    const u = [0, 0, 0], v = [0, 0, 0];
    this.vlak(u, v, normaal[0], normaal[1], normaal[2]);
    const v0 = r * drag;
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2, c = Math.cos(a) * v0, s = Math.sin(a) * v0;
      this.deeltje(x, y, z, u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s, dur * (0.9 + Math.random() * 0.2), 3.6, k1, k2, drag, grav, i & 1);
    }
  }

  ster(x, y, z, r, k1, k2, dur, drag, grav, normaal) {
    const u = [0, 0, 0], v = [0, 0, 0];
    this.vlak(u, v, normaal[0], normaal[1], normaal[2]);
    const v0 = r * drag, punten = 5, perRand = 9, nHoek = punten * 2;
    for (let h = 0; h < nHoek; h++) {
      const a0 = h / nHoek * Math.PI * 2 - Math.PI / 2, a1 = (h + 1) / nHoek * Math.PI * 2 - Math.PI / 2;
      const r0 = h % 2 ? 0.42 : 1, r1 = h % 2 ? 1 : 0.42;
      for (let j = 0; j < perRand; j++) {
        const f = j / perRand;
        const px = (Math.cos(a0) * r0) * (1 - f) + (Math.cos(a1) * r1) * f, py = (Math.sin(a0) * r0) * (1 - f) + (Math.sin(a1) * r1) * f;
        const c = px * v0, s = py * v0;
        this.deeltje(x, y, z, u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s, dur * (0.9 + Math.random() * 0.2), 4, k1, k2, drag, grav, 0);
      }
    }
    // gloeiend hart
    for (let i = 0; i < 12; i++) this.deeltje(x, y, z, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 5, dur * 0.7, 4, k2, k2, 1.5, grav, 1);
  }

  // Creeper-gezicht: 8×8 blokjes (groen, met gaten voor ogen en mond), naar de camera gekeerd.
  creeper(x, y, z, cel) {
    const cam = this.camera ? this.camera.position : null;
    let nx = cam ? cam.x - x : 0, nz = cam ? cam.z - z : 1;
    const l = Math.hypot(nx, nz) || 1;
    nx /= l; nz /= l;
    const ux = nz, uz = -nx;   // horizontaal in het vlak
    const k1 = Vuurwerk.kleur(0x55ff44), k2 = Vuurwerk.kleur(0x118822), drag = 1.4, v0 = cel * drag;
    for (let ry = 0; ry < 8; ry++) for (let rx = 0; rx < 8; rx++) {
      if (CREEPER[ry][rx] !== '1') continue;
      const px = (rx - 3.5) * v0, py = (3.5 - ry) * v0;
      for (let q = 0; q < 2; q++) {
        const jx = (Math.random() - 0.5) * v0 * 0.7, jy = (Math.random() - 0.5) * v0 * 0.7;
        this.deeltje(x, y, z, ux * (px + jx), py + jy, uz * (px + jx), 2.4 + Math.random() * 0.3, 5, k1, k2, drag, 1.5, q);
      }
    }
  }

  // Alles in één knal op (x, y, z): flits, vorm, en geluid.
  ontplof(x, y, z, type, pal, groot) {
    const [c1, c2] = PALET[pal % PALET.length];
    const k1 = Vuurwerk.kleur(c1), k2 = Vuurwerk.kleur(c2);
    const wit = WIT, s = groot;
    const ruim = this.ruimte();
    if (ruim < 60) return;
    const f = Math.min(1, ruim / 700);   // pool bijna vol: kleinere bollen
    this.deeltje(x, y, z, 0, 0, 0, 0.25, 34 * s, wit, k1, 1, 0, 0);   // de flits
    const nrm = [0, 0, 0];
    switch (type) {
      case 'bol': this.bol(x, y, z, Math.floor(230 * f * s), 23 * s, k1, k2, 2.5, 1.7, 7, 0.35, 0); break;
      case 'klein': this.bol(x, y, z, Math.floor(110 * f), 11 * s, k1, k2, 2, 1.9, 5, 0.2, 0); break;
      case 'dubbel': {
        this.bol(x, y, z, Math.floor(170 * f), 24 * s, k1, k2, 2.6, 1.7, 7, 0.3, 0);
        const k3 = Vuurwerk.kleur(PALET[(pal + 3) % PALET.length][0]);
        this.bol(x, y, z, Math.floor(90 * f), 12 * s, k3, k1, 2.2, 1.7, 6, 0.2, 0);
        break;
      }
      case 'ster': this.willekeurigeNormaal(nrm); this.ster(x, y, z, 17 * s, k1, k2, 2.3, 1.5, 4, nrm); break;
      case 'ring': {
        this.willekeurigeNormaal(nrm);
        this.ring(x, y, z, Math.floor(80 * f), 21 * s, k1, k2, 2.4, 1.6, 4, nrm);
        this.ring(x, y, z, Math.floor(40 * f), 11 * s, k2, k1, 2.2, 1.6, 4, nrm);
        break;
      }
      case 'knetter': this.bol(x, y, z, Math.floor(150 * f), 17 * s, wit, GOUD, 3.4, 1.4, 5, 1, 0); break;
      case 'wilg': this.bol(x, y, z, Math.floor(120 * f), 16 * s, WILG1, WILG2, 3.8, 1.1, 8, 0.4, 0.3); break;
      case 'creeper': this.creeper(x, y, z, 2.6 * s); break;
    }
    this.geluidKnal(x, y, z, type === 'klein' ? 0.5 : 1, type === 'knetter');
  }

  // ---------- raketten ----------

  lanceer(type, pal, doel) {
    const r = this.r;
    let i = 0;
    while (i < VUURWERK.maxRaketten && r.actief[i]) i++;
    if (i >= VUURWERK.maxRaketten) return;
    const w = this.world, dak = this.dak, cam = this.camera;
    let tx, tz, sx, sz;
    const hoek = Math.random() * Math.PI * 2;
    if (doel === 'camera' && cam) {
      // Vóór de camera (horizontaal), zodat je het ziet waar je ook kijkt.
      cam.getWorldDirection(_dir);
      let fx = _dir.x, fz = _dir.z;
      const l = Math.hypot(fx, fz);
      if (l < 0.2) { fx = this.cx - cam.position.x; fz = this.cz - cam.position.z; }
      const l2 = Math.hypot(fx, fz) || 1;
      fx /= l2; fz /= l2;
      const afstand = 45 + Math.random() * 35, zij = (Math.random() - 0.5) * 70;
      tx = cam.position.x + fx * afstand - fz * zij;
      tz = cam.position.z + fz * afstand + fx * zij;
      sx = tx + (Math.random() - 0.5) * 8; sz = tz + (Math.random() - 0.5) * 8;
    } else if (doel === 'boven') {
      tx = this.cx + (Math.random() - 0.5) * w.size[0] * 0.8; tz = this.cz + (Math.random() - 0.5) * w.size[2] * 0.8;
      sx = tx + (Math.random() - 0.5) * 6; sz = tz + (Math.random() - 0.5) * 6;
    } else {
      // Rond de map: de ring waar de raketten vandaan komen, ontploffen iets naar binnen.
      sx = this.cx + Math.cos(hoek) * this.straal * 1.05; sz = this.cz + Math.sin(hoek) * this.straal * 1.05;
      tx = this.cx + Math.cos(hoek) * this.straal * (0.5 + Math.random() * 0.4); tz = this.cz + Math.sin(hoek) * this.straal * (0.5 + Math.random() * 0.4);
    }
    const ty = Math.max(dak, cam ? cam.position.y + 14 : 0) + VUURWERK.hoogteBoven[0] + Math.random() * (VUURWERK.hoogteBoven[1] - VUURWERK.hoogteBoven[0]);
    r.actief[i] = 1; r.type[i] = Math.max(0, TYPES.indexOf(type)); r.pal[i] = pal;
    r.x0[i] = sx; r.y0[i] = Math.max(0, Math.min(2, dak * 0.1)); r.z0[i] = sz; r.x1[i] = tx; r.y1[i] = ty; r.z1[i] = tz;
    r.t[i] = 0; r.spoor[i] = 0; r.groot[i] = 1;
    r.vlucht[i] = VUURWERK.vlucht[0] + Math.random() * (VUURWERK.vlucht[1] - VUURWERK.vlucht[0]);
    this.geluidFluit(sx, r.y0[i], sz);
  }

  plan(dt) {
    const T = VUURWERK.duur, eind = T - 2.0, t = this.t;
    if (t > eind) return;
    this.volgende -= dt;
    // Opbouw: eerst een rakets per halve seconde, dan sneller; vanaf 60 % het salvo.
    while (this.volgende <= 0) {
      const f = t / eind;
      const doel = () => (Math.random() < 0.5 ? 'camera' : Math.random() < 0.5 ? 'boven' : 'rond');
      if (f < 0.58) {
        const aantal = f < 0.15 ? 1 : f < 0.4 ? 2 : 3;
        for (let k = 0; k < aantal; k++) this.lanceer(TYPES[Math.floor(Math.random() * TYPES.length)], Math.floor(Math.random() * PALET.length), doel());
        this.volgende += 0.62 - f * 0.55;
      } else {
        // Finale: veel tegelijk, dicht op elkaar.
        if (!this.finale) {
          this.finale = true;
          const gelijk = ['bol', 'dubbel', 'ster', 'bol', 'ring', 'wilg', 'knetter', 'creeper'];
          for (let k = 0; k < 8; k++) this.lanceer(gelijk[k], k * 2, k < 4 ? 'camera' : 'rond');
        }
        const aantal = 3;
        for (let k = 0; k < aantal; k++) this.lanceer(TYPES[Math.floor(Math.random() * TYPES.length)], Math.floor(Math.random() * PALET.length), doel());
        this.volgende += 0.2;
      }
    }
  }

  // ---------- geluid ----------

  // Zachte, gesynthetiseerde knallen. Gebruikt de AudioContext en de volumeknop van Geluid (geluid.uit).
  geluidMag() {
    const g = this.geluid, ctx = g?.ctx;
    if (!ctx || ctx.state !== 'running' || !g.volume || !g.uit) return null;
    const nu = performance.now();
    if (nu - this.geluidVenster > 1000) { this.geluidVenster = nu; this.geluidTeller = 0; }
    if (this.geluidTeller >= VUURWERK.geluidPerSec) return null;
    this.geluidTeller++;
    return ctx;
  }

  ruisBuffer(ctx) {
    if (!this.ruis) {
      const n = ctx.sampleRate | 0, b = ctx.createBuffer(1, n, ctx.sampleRate), a = b.getChannelData(0);
      for (let i = 0; i < n; i++) a[i] = Math.random() * 2 - 1;
      this.ruis = b;
    }
    return this.ruis;
  }

  // Volume hangt af van de afstand tot de camera.
  afstandsVolume(x, y, z) {
    const c = this.camera?.position;
    if (!c) return 0.5;
    const d = Math.hypot(c.x - x, c.y - y, c.z - z);
    return Math.max(0.15, Math.min(1, 60 / (d + 20)));
  }

  geluidFluit(x, y, z) {
    const ctx = this.geluidMag();
    if (!ctx) return;
    const nu = ctx.currentTime, v = 0.07 * this.afstandsVolume(x, y, z);
    const bron = ctx.createBufferSource(); bron.buffer = this.ruisBuffer(ctx);
    const filter = ctx.createBiquadFilter(); filter.type = 'bandpass'; filter.Q.value = 2.5;
    filter.frequency.setValueAtTime(500, nu); filter.frequency.exponentialRampToValueAtTime(2600, nu + 0.9);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, nu); gain.gain.linearRampToValueAtTime(v, nu + 0.15); gain.gain.exponentialRampToValueAtTime(0.0001, nu + 1);
    bron.connect(filter).connect(gain).connect(this.geluid.uit);
    bron.start(nu, Math.random() * 0.5, 1.1);
  }

  geluidKnal(x, y, z, kracht, knetter) {
    const ctx = this.geluidMag();
    if (!ctx) return;
    const nu = ctx.currentTime + 0.05 + Math.random() * 0.04, v = 0.32 * kracht * this.afstandsVolume(x, y, z);
    // Knal: ruis door een zakkend laagdoorlaatfilter + een lage plof.
    const bron = ctx.createBufferSource(); bron.buffer = this.ruisBuffer(ctx);
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3200, nu); filter.frequency.exponentialRampToValueAtTime(180, nu + 0.45);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(v, nu); gain.gain.exponentialRampToValueAtTime(0.0001, nu + 0.55);
    bron.connect(filter).connect(gain).connect(this.geluid.uit);
    bron.start(nu, Math.random() * 0.4, 0.6);
    const osc = ctx.createOscillator(); osc.type = 'sine';
    osc.frequency.setValueAtTime(110, nu); osc.frequency.exponentialRampToValueAtTime(38, nu + 0.4);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(v * 0.9, nu); g2.gain.exponentialRampToValueAtTime(0.0001, nu + 0.45);
    osc.connect(g2).connect(this.geluid.uit);
    osc.start(nu); osc.stop(nu + 0.5);
    if (knetter) {
      // Knetter: een paar kleine tikjes achter elkaar.
      for (let i = 0; i < 6; i++) {
        const t0 = nu + 0.35 + i * 0.11 + Math.random() * 0.08;
        const b = ctx.createBufferSource(); b.buffer = this.ruisBuffer(ctx);
        const fl = ctx.createBiquadFilter(); fl.type = 'highpass'; fl.frequency.value = 3000;
        const gg = ctx.createGain();
        gg.gain.setValueAtTime(v * 0.25, t0); gg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.04);
        b.connect(fl).connect(gg).connect(this.geluid.uit);
        b.start(t0, Math.random() * 0.5, 0.05);
      }
    }
  }

  // ---------- frame ----------

  update(dt) {
    if (!this.actief && this.n === 0) {
      if (this.punten.visible) { this.punten.visible = false; this.geo.setDrawRange(0, 0); }
      return;
    }
    const t0 = performance.now();
    if (dt > 0.1) dt = 0.1;
    if (this.actief) {
      this.t += dt;
      this.plan(dt);
      this.raketten(dt);
      if (this.t > VUURWERK.duur + 3) this.actief = false;
    }
    this.deeltjes(dt);
    const ms = performance.now() - t0;
    this.ms += ms; this.frames++; if (ms > this.msMax) this.msMax = ms;
  }

  raketten(dt) {
    const r = this.r, N = VUURWERK.maxRaketten;
    for (let i = 0; i < N; i++) {
      if (!r.actief[i]) continue;
      const t = r.t[i] += dt, u = Math.min(1, t / r.vlucht[i]);
      const e = 1 - (1 - u) * (1 - u);   // snel weg, trager naar de top
      const wob = Math.sin(t * 17 + i) * 0.6 * (1 - u);
      const x = r.x0[i] + (r.x1[i] - r.x0[i]) * e + wob, y = r.y0[i] + (r.y1[i] - r.y0[i]) * e, z = r.z0[i] + (r.z1[i] - r.z0[i]) * e + wob * 0.7;
      // Spoor van vonken (goud/oranje) en de felle kop.
      r.spoor[i] += dt * 110;
      const spoorKleur = GOUD;
      while (r.spoor[i] >= 1 && this.n < VUURWERK.maxDeeltjes - 200) {
        r.spoor[i] -= 1;
        this.deeltje(x, y, z, (Math.random() - 0.5) * 3, -2 - Math.random() * 3, (Math.random() - 0.5) * 3, 0.45 + Math.random() * 0.5, 1.6 + Math.random() * 0.8, spoorKleur, ROOD, 2.5, 9, 1);
      }
      if (this.n < VUURWERK.maxDeeltjes) this.deeltje(x, y, z, 0, 0, 0, 0.06, 4, KOP, KOP2, 0, 0, 0);
      if (u >= 1) {
        r.actief[i] = 0;
        this.ontplof(x, y, z, TYPES[r.type[i]], r.pal[i], r.groot[i]);
      }
    }
  }

  deeltjes(dt) {
    const d = this.d, pos = this.pos, kl = this.kl, gr = this.gr;
    let n = this.n;
    for (let i = 0; i < n;) {
      const age = d.age[i] + dt, dur = d.dur[i];
      if (age >= dur) {   // weg: de laatste neemt de plek in
        n--;
        if (i !== n) this.kopieer(n, i);
        continue;
      }
      d.age[i] = age;
      const damp = 1 / (1 + d.drag[i] * dt);
      d.vx[i] *= damp; d.vz[i] *= damp; d.vy[i] = d.vy[i] * damp - d.grav[i] * dt;
      const x = d.x[i] += d.vx[i] * dt, y = d.y[i] += d.vy[i] * dt, z = d.z[i] += d.vz[i] * dt;
      const t = age / dur;
      // Spoor van een sprankelende ster (treurwilg): af en toe een klein vonkje dat achterblijft.
      const vlag = d.vlag[i];
      if ((vlag & 2) && n < VUURWERK.maxDeeltjes - 300 && Math.random() < dt * 9 && t > 0.1 && t < 0.9) {
        const j = n++;
        d.x[j] = x; d.y[j] = y; d.z[j] = z; d.vx[j] = (Math.random() - 0.5) * 2; d.vy[j] = -1; d.vz[j] = (Math.random() - 0.5) * 2;
        d.age[j] = 0; d.dur[j] = 0.6 + Math.random() * 0.5; d.size[j] = 1.8;
        d.r1[j] = d.r2[j] = 1; d.g1[j] = d.g2[j] = 0.55; d.b1[j] = d.b2[j] = 0.12;
        d.drag[j] = 1; d.grav[j] = 6; d.vlag[j] = 1; d.seed[j] = Math.random();
      }
      // Kleur: eerste kleur, daarna vloeiend naar de tweede (tussen 35 % en 65 % van het leven).
      let m = (t - 0.35) / 0.3; m = m < 0 ? 0 : m > 1 ? 1 : m * m * (3 - 2 * m);
      // Helderheid: snel aan, daarna langzaam doven; twinkelen doet de nagloei flikkeren.
      let b = t < 0.6 ? 1 : (1 - t) / 0.4;
      b = b * (age < 0.1 ? 1.6 - age * 6 : 1);
      if (vlag & 1) {
        const s = d.seed[i];
        b *= t < 0.3 ? 1 : (Math.sin(age * (22 + s * 26) + s * 90) > -0.15 ? 1 : 0.08);
      }
      const o = i * 3;
      pos[o] = x; pos[o + 1] = y; pos[o + 2] = z;
      kl[o] = (d.r1[i] + (d.r2[i] - d.r1[i]) * m) * b;
      kl[o + 1] = (d.g1[i] + (d.g2[i] - d.g1[i]) * m) * b;
      kl[o + 2] = (d.b1[i] + (d.b2[i] - d.b1[i]) * m) * b;
      gr[i] = d.size[i] * (1 - 0.35 * t);
      i++;
    }
    this.n = n;
    const cam = this.camera;
    if (cam) this.mat.uniforms.uSchaal.value = (window.innerHeight * Math.min(window.devicePixelRatio || 1, 2)) * 0.5 / Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2);
    this.punten.visible = n > 0;
    this.geo.setDrawRange(0, n);
    if (n) {
      const a = this.geo.attributes;
      for (const k of ['position', 'aKleur']) { a[k].clearUpdateRanges(); a[k].addUpdateRange(0, n * 3); a[k].needsUpdate = true; }
      a.aGrootte.clearUpdateRanges(); a.aGrootte.addUpdateRange(0, n); a.aGrootte.needsUpdate = true;
    }
  }

  kopieer(van, naar) {
    const d = this.d;
    for (const k in d) d[k][naar] = d[k][van];
  }

  // Gemiddelde en maximale updatetijd (ms) sinds de start.
  meting() { return { gemiddeld: this.frames ? this.ms / this.frames : 0, max: this.msMax, frames: this.frames, deeltjes: this.n }; }
}
