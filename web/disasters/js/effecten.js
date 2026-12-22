// Effecten voor rampen (ctx.effecten): de knal (wolkjes zoals Minecraft), rook en brokstukken van een explosie,
// vallende TNT, en het schudden van de camera.
//
// Zuinig: alle knalwolkjes samen zijn één InstancedMesh, net als de rook, de brokstukken, de TNT, de vonken, de bliksemstralen,
// de gloed en de schokgolfringen (gloed.js): een vast aantal draw calls, hoeveel explosies er ook tegelijk zijn, en 0 als er
// niets is (dan staan ze onzichtbaar). Versiering schaalt mee met `kwaliteit` (0..1) en laat ruimte vrij in de pools voor
// waarschuwingen. Geen lampen, geen schaduw, niet in de diepte voor GTAO. De CPU schrijft per frame alleen een positie, grootte en leeftijd per bol.
// De shaders worden bij het laden al gecompileerd (zie de pagina), zodat de eerste knal niet hapert.

import * as THREE from '/vendor/three/three.module.js';
import { Gloed, Ringen, Sfeer, Paddenstoel } from './gloed.js';
import { Bevinggolf } from './bevinggolf.js';
import { Laserbeeld } from './laserbeeld.js';
import { Kettingbeeld } from './kettingbeeld.js';

export const EFFECT = {
  maxKnal: 200,     // knalwolkjes
  maxRook: 260,
  maxBrok: 200,
  knalPerKnal: 16,  // witte wolkjes die kort na elkaar opploppen (zoals de explosie-deeltjes in Minecraft)
  knalDuur: [0.3, 0.6],
  knalSpreiding: 0.25,  // s: zo lang na de knal kan een wolkje nog opploppen
  rookPerKnal: 8,
  rookDuur: [0.8, 1.5],
  brokkenPerKnal: 18,   // hooguit zoveel brokstukken per knal (uit de blokken die weg gaan)
  brokDuur: [1, 1.8],
  schudAfstand: 2.5,    // × de straal: alleen vlakbij schudt het beeld
  maxSpetter: 400,      // spetters (water en lava dat opspat)
  spetterDuur: [0.6, 1.1],
  maxVonk: 800,         // vonken (waarschuwing van de Bliksem, spoor van meteoren, sintels)
  vonkDuur: [0.5, 1],
  maxStralen: 4,        // bliksemstralen tegelijk
  stukken: 24,          // stukjes per straal (kartelig)
  stralHoogte: 60,      // blokken boven het inslagpunt waar de straal begint
  stralDuur: 0.5,       // s zichtbaar; flikkert 2× (10 dec 2026: was 0,25 s, te kort om te zien)
  stralDikte: 0.5,
  takken: 3,            // zijtakken per bliksemstraal
  takStukken: 6,
  maxGloed: 128,        // lichtvlekken (gloed.js): knal, meteoorkop en -spoor, bliksem, schedels
  maxRing: 14,          // schokgolfringen
  decoVonk: 0.5,        // versiering (knal, draken, ...) vult de vonken-pool hooguit tot dit deel
  decoRook: 0.7,        // en de rook-pool tot dit deel
  rokendeBrokken: 4,    // zoveel brokstukken per knal trekken een rooksliert
  maxMeteoor: 8,        // meteoren tegelijk (Meteorenregen)
  meteoorGrootte: 1.6,  // blokken
  spoorVonken: 45,      // vonken per seconde per meteoor
  spoorRook: 12,         // rookpluimen per seconde per meteoor
  sintelMax: 0.7,       // sintels (Meteorenregen) nemen hooguit dit deel van de vonken-pool in
  schudMeteoor: 1,      // sterkte van het schudden bij een meteorinslag vlakbij (0..1)
  schudDichtbij: 1,     // extra schok als je er vlak bij staat (zie schudden)
  maxTornadoBlok: 160,  // rondvliegende blokken in de Tornado
  stofDeeltjes: 300,    // stofdeeltjes in de trechter (baan in de shader)
  trechterSegmenten: [40, 24],   // rond, omhoog (genoeg om te buigen)
  voetStofPerSec: 16,   // rookpluimen per seconde rond de voet van de tornado (uit de rook-pool)
  maxBarriere: 1024,    // barrièredeeltjes (waarschuwing van de Stormloop): de hele sleepsleuf, 5 hoog; ze blijven tot de
                        // kudde langs is, dus lopend zet je er meer neer (15 dec 2026, was 512)
  barriereGrootte: 0.8, // blokken
  stofRoodMax: 0.6,     // rood stof neemt hooguit dit deel van de vonken-pool in
  maxWind: 160,         // stofstreepjes en blaadjes rond de camera
  windBox: [36, 12, 36], // blokken: de kubus rond de camera waarin ze voorbij waaien (±18, ±6)
};


const VERTEX = `
attribute float aLife;
attribute float aSeed;
attribute float aKleur;   // 0 = standaard (grijs), 1 = bruin stof (alleen de rook-pool schrijft dit)
varying float vLife;
varying float vKleur;
varying float vUp;
varying float vFace;   // 1 = naar de camera gericht, 0 = rand
#include <fog_pars_vertex>
void main() {
  vec3 p = position;
  // Bobbelig in plaats van een gladde bol.
  float n = sin(p.x * 5.0 + aSeed * 6.3) * sin(p.y * 4.0 + aSeed * 3.1) * sin(p.z * 5.0 + aSeed * 1.7)
          + 0.5 * sin(p.x * 11.0 + aSeed * 2.3) * sin(p.y * 9.0 + aSeed * 5.1) * sin(p.z * 10.0 + aSeed * 4.2);
  p *= 1.0 + 0.2 * n;
  vLife = aLife;
  vKleur = aKleur;
  vUp = normal.y * 0.5 + 0.5;
  vFace = abs(normalize(normalMatrix * normal).z);
  vec4 mvPosition = viewMatrix * modelMatrix * instanceMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const KNAL_FRAG = `
varying float vLife;
varying float vUp;
varying float vFace;
#include <fog_pars_fragment>
void main() {
  // Zoals de explosie-deeltjes in Minecraft: eerst wit (een tikje warm), dan steeds grijzer en weg.
  vec3 c = mix(vec3(1.0, 0.97, 0.9), vec3(0.42, 0.41, 0.4), smoothstep(0.0, 0.85, vLife)) * (0.8 + 0.25 * vUp);
  // Heel even een hete kern: geel aan de bovenkant, oranje onderaan.
  c = mix(mix(vec3(0.95, 0.3, 0.02), vec3(1.0, 0.78, 0.18), vUp), c, smoothstep(0.12, 0.6, vLife));
  float a = (1.0 - smoothstep(0.55, 1.0, vLife)) * smoothstep(0.0, 0.3, vFace);
  gl_FragColor = vec4(min(c, vec3(1.0)), a);
  #include <fog_fragment>
}`;

const ROOK_FRAG = `
varying float vLife;
varying float vKleur;
varying float vUp;
varying float vFace;
#include <fog_pars_fragment>
void main() {
  // Eerst donker en roetig, daarna lichter grijs; boven lichter dan onder.
  vec3 c = mix(vec3(0.25, 0.24, 0.23), vec3(0.45, 0.44, 0.43), smoothstep(0.0, 0.7, vLife)) * (0.65 + 0.5 * vUp);
  // Bruin stof (aKleur = 1, ±0x8a7356): lichter, warmer en iets doorzichtiger dan rook.
  vec3 bruin = mix(vec3(0.36, 0.29, 0.21), vec3(0.54, 0.45, 0.34), smoothstep(0.0, 0.5, vLife)) * (0.75 + 0.4 * vUp);
  float vuur = step(1.5, vKleur), stof = clamp(vKleur, 0.0, 1.0) * (1.0 - vuur);
  c = mix(c, bruin, stof);
  // Vuurrook (aKleur = 2): begint oranje gloeiend (onderkant het felst) en koelt af tot donkere rook.
  c = mix(c, mix(vec3(1.0, 0.72, 0.2), vec3(0.85, 0.22, 0.03), vUp), vuur * (1.0 - smoothstep(0.05, 0.45, vLife)));
  float a = mix(0.75, 0.55, stof) * (1.0 - vLife * vLife) * smoothstep(0.0, 0.1, vLife) * smoothstep(0.0, 0.55, vFace);
  gl_FragColor = vec4(c, a);
  #include <fog_fragment>
}`;

// Een groep bollen in één InstancedMesh, met per bol een eigen leeftijd.
class Bollen {
  // metKleur: een kleurvlag per bol (aKleur, 0..1) voor de rook-pool; de knal heeft hem niet nodig.
  constructor(max, material, geo, metKleur = false) {
    this.max = max;
    this.n = 0;
    // Per bol: positie, snelheid, leeftijd, duur, grootte begin/eind.
    this.d = { x: new Float32Array(max), y: new Float32Array(max), z: new Float32Array(max),
      vx: new Float32Array(max), vy: new Float32Array(max), vz: new Float32Array(max),
      age: new Float32Array(max), dur: new Float32Array(max), s0: new Float32Array(max), s1: new Float32Array(max), seed: new Float32Array(max),
      k: metKleur ? new Float32Array(max) : null };
    const g = geo.clone();
    this.life = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    this.seed = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aLife', this.life);
    g.setAttribute('aSeed', this.seed);
    this.kleur = null;
    if (metKleur) {
      this.kleur = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('aKleur', this.kleur);
    }
    this.mesh = new THREE.InstancedMesh(g, material, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.userData.noAO = true;
    this.mesh.count = 0;
  }

  // wacht: zoveel seconden later pas zichtbaar worden.
  // kleur: 0 = standaard, 1 = bruin stof (alleen met metKleur).
  add(x, y, z, vx, vy, vz, dur, s0, s1, wacht = 0, kleur = 0) {
    if (this.n >= this.max) return;   // vol: deze bol overslaan
    const i = this.n++, d = this.d;
    d.x[i] = x; d.y[i] = y; d.z[i] = z; d.vx[i] = vx; d.vy[i] = vy; d.vz[i] = vz;
    d.age[i] = -wacht; d.dur[i] = dur; d.s0[i] = s0; d.s1[i] = s1; d.seed[i] = Math.random();
    if (d.k) d.k[i] = kleur;
  }

  update(dt, rise) {
    const d = this.d, m = this.mesh.instanceMatrix.array, life = this.life.array, seed = this.seed.array;
    const dk = d.k, kl = this.kleur ? this.kleur.array : null;
    let n = 0;
    for (let i = 0; i < this.n; i++) {
      const age = d.age[i] + dt;
      if (age >= d.dur[i]) continue;   // op: valt weg (de rest schuift op)
      const t = Math.max(0, age) / d.dur[i];   // negatieve leeftijd: wacht nog (onzichtbaar, grootte 0)
      const drag = Math.exp(-dt * 3);
      const vx = d.vx[i] * drag, vy = d.vy[i] * drag + rise * dt, vz = d.vz[i] * drag;
      const x = d.x[i] + vx * dt, y = d.y[i] + vy * dt, z = d.z[i] + vz * dt;
      // Compact houden: bol i naar plek n.
      d.x[n] = x; d.y[n] = y; d.z[n] = z; d.vx[n] = vx; d.vy[n] = vy; d.vz[n] = vz;
      d.age[n] = age; d.dur[n] = d.dur[i]; d.s0[n] = d.s0[i]; d.s1[n] = d.s1[i]; d.seed[n] = d.seed[i];
      if (dk) { dk[n] = dk[i]; kl[n] = dk[n]; }
      const s = age < 0 ? 0 : d.s0[n] + (d.s1[n] - d.s0[n]) * (1 - (1 - t) * (1 - t) * (1 - t));   // snel groot, dan rustig
      const o = n * 16;
      m[o] = s; m[o + 1] = 0; m[o + 2] = 0; m[o + 3] = 0;
      m[o + 4] = 0; m[o + 5] = s; m[o + 6] = 0; m[o + 7] = 0;
      m[o + 8] = 0; m[o + 9] = 0; m[o + 10] = s; m[o + 11] = 0;
      m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
      life[n] = t; seed[n] = d.seed[n];
      n++;
    }
    this.n = n;
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (n) {
      this.mesh.instanceMatrix.clearUpdateRanges(); this.mesh.instanceMatrix.addUpdateRange(0, n * 16); this.mesh.instanceMatrix.needsUpdate = true;
      this.life.clearUpdateRanges(); this.life.addUpdateRange(0, n); this.life.needsUpdate = true;
      this.seed.clearUpdateRanges(); this.seed.addUpdateRange(0, n); this.seed.needsUpdate = true;
      if (kl) { this.kleur.clearUpdateRanges(); this.kleur.addUpdateRange(0, n); this.kleur.needsUpdate = true; }
    }
  }
}

// Brokstukken: kleine blokjes in de kleur van de blokken die weg gingen. Vallen, stuiteren op de blokken en krimpen weg.
// Eén InstancedMesh met een gewoon Lambert-materiaal (kleur per stuk), dus belicht zoals de rest.
class Brokken {
  constructor(max, world) {
    this.max = max;
    this.world = world;
    this.n = 0;
    const f = () => new Float32Array(max);
    this.d = { x: f(), y: f(), z: f(), vx: f(), vy: f(), vz: f(), age: f(), dur: f(), s: f(), rx: f(), ry: f(), wx: f(), wy: f(), r: f(), g: f(), b: f(), rook: f() };
    const geo = new THREE.BoxGeometry(1, 1, 1);
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial(), max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.userData.noAO = true;
    this.mesh.count = 1;
    this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.m = new THREE.Matrix4();
    this.p = new THREE.Vector3(); this.sc = new THREE.Vector3();
  }

  // rook: 1 = trekt tijdens het vliegen een rooksliert.
  add(x, y, z, vx, vy, vz, dur, size, color, rook = 0) {
    if (this.n >= this.max) return;
    const i = this.n++, d = this.d;
    d.rook[i] = rook;
    d.x[i] = x; d.y[i] = y; d.z[i] = z; d.vx[i] = vx; d.vy[i] = vy; d.vz[i] = vz;
    d.age[i] = 0; d.dur[i] = dur; d.s[i] = size;
    d.rx[i] = Math.random() * 6; d.ry[i] = Math.random() * 6; d.wx[i] = (Math.random() - 0.5) * 16; d.wy[i] = (Math.random() - 0.5) * 16;
    // Iets donkerder en met wat variatie, zodat het niet één egale kleur is.
    const k = 0.7 + Math.random() * 0.25;
    d.r[i] = color.r * k; d.g[i] = color.g * k; d.b[i] = color.b * k;
  }

  // Zit er een vast blok op (x, y, z)?
  vast(x, y, z) {
    const w = this.world, [sx, sy, sz] = w.size;
    const bx = Math.floor(x), by = Math.floor(y), bz = Math.floor(z);
    if (bx < 0 || by < 0 || bz < 0 || bx >= sx || by >= sy || bz >= sz) return false;
    return w.isSolidFull[w.blocks[(by * sz + bz) * sx + bx]] === 1;
  }

  update(dt, fx) {
    const d = this.d, arr = this.mesh.instanceMatrix.array, col = this.mesh.instanceColor.array;
    const { q, e, m, p, sc } = this;
    let n = 0;
    for (let i = 0; i < this.n; i++) {
      const age = d.age[i] + dt;
      if (age >= d.dur[i]) continue;
      let x = d.x[i], y = d.y[i], z = d.z[i], vx = d.vx[i], vy = d.vy[i] - 28 * dt, vz = d.vz[i];
      let wx = d.wx[i], wy = d.wy[i];
      const h = d.s[i] * 0.5;
      // Per as bewegen en terugkaatsen tegen vaste blokken.
      if (this.vast(x + vx * dt + Math.sign(vx) * h, y, z)) vx *= -0.3; else x += vx * dt;
      if (this.vast(x, y, z + vz * dt + Math.sign(vz) * h)) vz *= -0.3; else z += vz * dt;
      if (this.vast(x, y + vy * dt - h, z) && vy < 0) {
        y = Math.floor(y + vy * dt - h) + 1 + h;
        vy = vy < -3 ? -vy * 0.3 : 0;
        vx *= 0.55; vz *= 0.55; wx *= 0.5; wy *= 0.5;
      } else if (this.vast(x, y + vy * dt + h, z) && vy > 0) vy = 0;
      else y += vy * dt;
      d.x[n] = x; d.y[n] = y; d.z[n] = z; d.vx[n] = vx; d.vy[n] = vy; d.vz[n] = vz;
      d.age[n] = age; d.dur[n] = d.dur[i]; d.s[n] = d.s[i];
      d.rx[n] = d.rx[i] + wx * dt; d.ry[n] = d.ry[i] + wy * dt; d.wx[n] = wx; d.wy[n] = wy;
      d.r[n] = d.r[i]; d.g[n] = d.g[i]; d.b[n] = d.b[i]; d.rook[n] = d.rook[i];
      const t = age / d.dur[n];
      if (fx && d.rook[n] && t < 0.7 && Math.floor(age * 14) !== Math.floor((age - dt) * 14) && vx * vx + vy * vy + vz * vz > 9 &&
        fx.rook.n < fx.rook.max * EFFECT.decoRook) fx.rook.add(x, y, z, 0, 0.2, 0, 0.55, 0.14, 0.42 * (1 - t));
      const s = d.s[n] * (t > 0.75 ? 1 - (t - 0.75) / 0.25 : 1);   // het laatste kwart wegkrimpen
      q.setFromEuler(e.set(d.rx[n], d.ry[n], 0));
      m.compose(p.set(x, y, z), q, sc.set(s, s, s));
      m.toArray(arr, n * 16);
      col[n * 3] = d.r[n]; col[n * 3 + 1] = d.g[n]; col[n * 3 + 2] = d.b[n];
      n++;
    }
    this.n = n;
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (n) {
      this.mesh.instanceMatrix.clearUpdateRanges(); this.mesh.instanceMatrix.addUpdateRange(0, n * 16); this.mesh.instanceMatrix.needsUpdate = true;
      this.mesh.instanceColor.clearUpdateRanges(); this.mesh.instanceColor.addUpdateRange(0, n * 3); this.mesh.instanceColor.needsUpdate = true;
    }
  }
}

// TNT-blokken (TNT-regen): de ramp houdt de lijst bij (20 ticks/s), hier tekenen we ze vloeiend tussen de ticks
// (vorige → huidige stand), in één InstancedMesh. Textuur: een klein pixelplaatje (zijkant links, bovenkant rechts).
// Knipperen = wit oplichten (om de 5 ticks).
const TNT_VERTEX = `
attribute float aFlash;
varying vec2 vUv;
varying float vFlash;
varying float vShade;
#include <fog_pars_vertex>
void main() {
  vShade = normal.y > 0.5 ? 1.0 : normal.y < -0.5 ? 0.5 : abs(normal.x) > 0.5 ? 0.8 : 0.68;
  vUv = vec2(uv.x * 0.5 + (abs(normal.y) > 0.5 ? 0.5 : 0.0), uv.y);
  vFlash = aFlash;
  vec4 mvPosition = viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const TNT_FRAG = `
uniform sampler2D uMap;
varying vec2 vUv;
varying float vFlash;
varying float vShade;
#include <fog_pars_fragment>
void main() {
  vec3 c = texture2D(uMap, vUv).rgb * vShade * 1.15;
  gl_FragColor = vec4(mix(c, vec3(1.0), vFlash * 0.75), 1.0);
  #include <fog_fragment>
}`;

function tntTexture() {
  const cv = document.createElement('canvas');
  cv.width = 32; cv.height = 16;
  const g = cv.getContext('2d');
  // Zijkant: rood met donkere streepjes, een witte band met "TNT".
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const band = y >= 4 && y <= 11;
    g.fillStyle = band ? ((x + y) % 7 ? '#ece7df' : '#d9d3ca') : (x % 4 === 0 ? '#8e2219' : (y % 5 ? '#c93a2b' : '#b23326'));
    g.fillRect(x, y, 1, 1);
  }
  const L = { T: ['###', '.#.', '.#.', '.#.', '.#.'], N: ['#..#', '##.#', '#.##', '#..#', '#..#'] };
  let ox = 2;
  for (const ch of 'TNT') {
    L[ch].forEach((row, r) => [...row].forEach((c, k) => { if (c === '#') { g.fillStyle = '#1d1b1b'; g.fillRect(ox + k, 5 + r + 0.5 | 0, 1, 1); } }));
    ox += L[ch][0].length + 1;
  }
  // Bovenkant: grijs met rode rand en een donker gat voor de lont.
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const rand = x === 0 || y === 0 || x === 15 || y === 15;
    g.fillStyle = rand ? '#b23326' : ((x * 3 + y * 5) % 7 ? '#a5a19b' : '#8f8b85');
    g.fillRect(16 + x, y, 1, 1);
  }
  g.fillStyle = '#2a2420'; g.fillRect(16 + 6, 6, 4, 4);
  const tex = new THREE.CanvasTexture(cv);
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

class TntBlokken {
  constructor(max) {
    this.max = max;
    this.lijst = null;
    const geo = new THREE.BoxGeometry(0.98, 0.98, 0.98);
    geo.translate(0, 0.49, 0);   // stand = midden van de onderkant
    this.flash = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aFlash', this.flash);
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uMap: { value: tntTexture() } },
      vertexShader: TNT_VERTEX, fragmentShader: TNT_FRAG, fog: true,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 1;
  }

  update(alpha) {
    const l = this.lijst, m = this.mesh.instanceMatrix.array, f = this.flash.array;
    const n = l ? Math.min(l.length, this.max) : 0;
    for (let i = 0; i < n; i++) {
      const t = l[i], o = i * 16;
      m[o] = 1; m[o + 1] = 0; m[o + 2] = 0; m[o + 3] = 0;
      m[o + 4] = 0; m[o + 5] = 1; m[o + 6] = 0; m[o + 7] = 0;
      m[o + 8] = 0; m[o + 9] = 0; m[o + 10] = 1; m[o + 11] = 0;
      m[o + 12] = t.px + (t.x - t.px) * alpha; m[o + 13] = t.py + (t.y - t.py) * alpha; m[o + 14] = t.pz + (t.z - t.pz) * alpha; m[o + 15] = 1;
      // Knipperen zoals primed TNT in Minecraft: om de 5 ticks wit, de hele val lang.
      f[i] = Math.floor(t.leeftijd / 5) % 2 === 1 ? 1 : 0;
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (n) {
      this.mesh.instanceMatrix.clearUpdateRanges(); this.mesh.instanceMatrix.addUpdateRange(0, n * 16); this.mesh.instanceMatrix.needsUpdate = true;
      this.flash.clearUpdateRanges(); this.flash.addUpdateRange(0, n); this.flash.needsUpdate = true;
    }
  }
}


// Meteoren (Meteorenregen): de ramp houdt de lijst bij (20 ticks/s: x, y, z, px, py, pz, leeftijd, sd), hier tekenen we
// ze vloeiend tussen de ticks, draaiend, in één InstancedMesh. Textuur: donkere steen met gloeiende oranje barsten
// (16×16, pixels in code). De barsten zijn "emissive" in de shader (niet belicht, zonder tonemapping en zonder mist),
// zodat de meteoor ook ver weg en tegen de lucht gloeit. Het spoor (vonken en rook) komt uit de gedeelde pools.
function meteoorTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 16;
  const g = cv.getContext('2d');
  let seed = 7;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const stoom = ['#3a2a24', '#443229', '#2e221d', '#4c3a30', '#38291f'];
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { g.fillStyle = stoom[(rnd() * stoom.length) | 0]; g.fillRect(x, y, 1, 1); }
  // Barsten: een paar dwalende lijntjes oranje met een gele kern.
  for (let k = 0; k < 9; k++) {
    let x = (rnd() * 16) | 0, y = (rnd() * 16) | 0, dx = rnd() < 0.5 ? 1 : -1, dy = rnd() < 0.5 ? 1 : -1;
    for (let i = 0; i < 9; i++) {
      g.fillStyle = i % 3 === 1 ? '#ffc23a' : '#ff6a14';
      g.fillRect(((x % 16) + 16) % 16, ((y % 16) + 16) % 16, 1, 1);
      if (rnd() < 0.5) x += dx; else y += dy;
      if (rnd() < 0.15) { dx = -dx; }
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const METEOOR_VERTEX = `
attribute float aPuls;
varying vec2 vUv;
varying float vShade;
varying float vPuls;
void main() {
  vShade = normal.y > 0.5 ? 1.0 : normal.y < -0.5 ? 0.5 : abs(normal.x) > 0.5 ? 0.8 : 0.68;
  vUv = uv;
  vPuls = aPuls;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
}`;
const METEOOR_FRAG = `
uniform sampler2D uMap;
varying vec2 vUv;
varying float vShade;
varying float vPuls;
void main() {
  vec3 c = texture2D(uMap, vUv).rgb;
  float gloed = step(0.45, c.r) * step(c.b * 2.0, c.r);
  vec3 steen = c * vShade * 1.3;
  vec3 vuur = c * (1.8 + 0.5 * vPuls);
  gl_FragColor = vec4(mix(steen, vuur, gloed), 1.0);
}`;

class MeteoorBlokken {
  constructor(max) {
    this.max = max;
    this.lijst = null;
    this.puls = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    const geo = new THREE.BoxGeometry(1, 1, 1);
    geo.setAttribute('aPuls', this.puls);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: meteoorTexture() } },
      vertexShader: METEOOR_VERTEX, fragmentShader: METEOOR_FRAG, fog: false, toneMapped: false,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.userData.noAO = true;
    this.mesh.count = 1;
    this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.m = new THREE.Matrix4();
    this.p = new THREE.Vector3(); this.sc = new THREE.Vector3();
  }

  // alpha: tussen de ticks; dt: seconden sinds het vorige frame (voor het spoor).
  update(alpha, dt, fx) {
    const l = this.lijst, arr = this.mesh.instanceMatrix.array, pu = this.puls.array;
    const n = l ? Math.min(l.length, this.max) : 0;
    const { q, e, m, p, sc } = this;
    const S = EFFECT.meteoorGrootte;
    sc.set(S, S, S);
    for (let i = 0; i < n; i++) {
      const t = l[i];
      const x = t.px + (t.x - t.px) * alpha, y = t.py + (t.y - t.py) * alpha, z = t.pz + (t.z - t.pz) * alpha;
      const a = (t.leeftijd + alpha) * 0.09, sd = t.sd || 0;
      q.setFromEuler(e.set(a * 1.3 + sd * 6.28, a + sd * 3, a * 0.7 + sd * 9));
      m.compose(p.set(x, y, z), q, sc).toArray(arr, i * 16);
      pu[i] = 0.5 + 0.5 * Math.sin((t.leeftijd + alpha) * 0.5 + sd * 20);
      // Gloeiende kop (alleen dit frame).
      fx.gloed.add(x, y, z, 6 + pu[i], 0, 0, 0xffb018, 0.7);
      fx.gloed.add(x, y, z, 3.2, 0, 0, 0xffe860, 0.85);
      // Spoor: vonken en rook achter de meteoor (tegen de vliegrichting in), zoveel als dt toelaat.
      if (dt > 0) {
        const vx = t.x - t.px, vy = t.y - t.py, vz = t.z - t.pz;
        let k = dt * EFFECT.spoorVonken; k = Math.floor(k) + (Math.random() < k % 1 ? 1 : 0);
        while (k-- > 0) {
          const b = Math.random() * 1.2 * (alpha || 1) + 0.3;
          fx.vonk.add(x - vx * b * 0.9 + (Math.random() - 0.5) * 1.2, y - vy * b * 0.9 + (Math.random() - 0.5) * 1.2, z - vz * b * 0.9 + (Math.random() - 0.5) * 1.2,
            -vx * 2 + (Math.random() - 0.5) * 1.5, -vy * 2 + (Math.random() - 0.5) * 1.5, -vz * 2 + (Math.random() - 0.5) * 1.5,
            0.5 + Math.random() * 0.6, 0.3 + Math.random() * 0.4, Math.random() < 0.4 ? 0xffc23a : 0xff6a14);
        }
        // Vurige staart: lichtvlekken die achterblijven en krimpen.
        k = dt * 24 * fx.kwaliteit; k = Math.floor(k) + (Math.random() < k % 1 ? 1 : 0);
        while (k-- > 0) {
          const b = 0.4 + Math.random() * 0.8;
          fx.gloed.add(x - vx * b, y - vy * b, z - vz * b, 3.4, 0.4, 0.45 + Math.random() * 0.2, Math.random() < 0.4 ? 0xffd828 : 0xffa008, 0.75);
        }
        k = dt * EFFECT.spoorRook; k = Math.floor(k) + (Math.random() < k % 1 ? 1 : 0);
        while (k-- > 0) {
          fx.rook.add(x - vx * 1.5 + (Math.random() - 0.5) * 0.8, y - vy * 1.5 + (Math.random() - 0.5) * 0.8, z - vz * 1.5 + (Math.random() - 0.5) * 0.8,
            (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6,
            1 + Math.random() * 0.8, 0.5, 1.2 + Math.random() * 0.6, 0);
        }
      }
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (n) {
      this.mesh.instanceMatrix.clearUpdateRanges(); this.mesh.instanceMatrix.addUpdateRange(0, n * 16); this.mesh.instanceMatrix.needsUpdate = true;
      this.puls.clearUpdateRanges(); this.puls.addUpdateRange(0, n); this.puls.needsUpdate = true;
    }
  }
}

// Vonken: kleine gloeiende blokjes die opstijgen en wegkrimpen (waarschuwing van de Bliksem). Eén InstancedMesh met een
// MeshBasicMaterial (onbelicht = gloeit), kleur per vonk. Geen lampen.
class Vonken {
  constructor(max) {
    this.max = max;
    this.n = 0;
    const f = () => new Float32Array(max);
    this.d = { x: f(), y: f(), z: f(), vx: f(), vy: f(), vz: f(), age: f(), dur: f(), s: f(), r: f(), g: f(), b: f(), zw: f() };
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ toneMapped: false }), max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.userData.noAO = true;
    this.mesh.count = 1;
    this.c = new THREE.Color();
  }

  // zw: zwaartekracht (blokken/s²), 0 = zweeft door.
  add(x, y, z, vx, vy, vz, dur, size, kleur, zw = 0) {
    if (this.n >= this.max) return;
    const i = this.n++, d = this.d, c = this.c.setHex(kleur);
    d.x[i] = x; d.y[i] = y; d.z[i] = z; d.vx[i] = vx; d.vy[i] = vy; d.vz[i] = vz;
    d.age[i] = 0; d.dur[i] = dur; d.s[i] = size;
    d.r[i] = c.r; d.g[i] = c.g; d.b[i] = c.b; d.zw[i] = zw;
  }

  update(dt) {
    const d = this.d, m = this.mesh.instanceMatrix.array, col = this.mesh.instanceColor.array;
    let n = 0;
    for (let i = 0; i < this.n; i++) {
      const age = d.age[i] + dt;
      if (age >= d.dur[i]) continue;
      const vy = d.vy[i] - d.zw[i] * dt;
      const x = d.x[i] + d.vx[i] * dt, y = d.y[i] + vy * dt, z = d.z[i] + d.vz[i] * dt;
      d.x[n] = x; d.y[n] = y; d.z[n] = z; d.vx[n] = d.vx[i]; d.vy[n] = vy; d.vz[n] = d.vz[i]; d.zw[n] = d.zw[i];
      d.age[n] = age; d.dur[n] = d.dur[i]; d.s[n] = d.s[i]; d.r[n] = d.r[i]; d.g[n] = d.g[i]; d.b[n] = d.b[i];
      const t = age / d.dur[n];
      const s = d.s[n] * (1 - t * t);   // krimpt langzaam, dan snel weg
      const o = n * 16;
      m[o] = s; m[o + 1] = 0; m[o + 2] = 0; m[o + 3] = 0;
      m[o + 4] = 0; m[o + 5] = s; m[o + 6] = 0; m[o + 7] = 0;
      m[o + 8] = 0; m[o + 9] = 0; m[o + 10] = s; m[o + 11] = 0;
      m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
      col[n * 3] = d.r[n]; col[n * 3 + 1] = d.g[n]; col[n * 3 + 2] = d.b[n];
      n++;
    }
    this.n = n;
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (n) {
      this.mesh.instanceMatrix.clearUpdateRanges(); this.mesh.instanceMatrix.addUpdateRange(0, n * 16); this.mesh.instanceMatrix.needsUpdate = true;
      this.mesh.instanceColor.clearUpdateRanges(); this.mesh.instanceColor.addUpdateRange(0, n * 3); this.mesh.instanceColor.needsUpdate = true;
    }
  }
}

// Spetters (water en lava dat opspat): druppeltjes die omhoog en opzij vliegen, met zwaartekracht neervallen en
// verdwijnen zodra ze een blok of vloeistof raken (of na korte tijd). Zelfde opzet als de vonken: één InstancedMesh.
class Spetters extends Vonken {
  constructor(max, world) {
    super(max);
    this.world = world;
  }

  update(dt) {
    const d = this.d, m = this.mesh.instanceMatrix.array, col = this.mesh.instanceColor.array;
    const w = this.world, [sx, sy, sz] = w.size, blocks = w.blocks, solid = w.isSolidFull, water = w.isWater, info = w.info;
    let n = 0;
    for (let i = 0; i < this.n; i++) {
      const age = d.age[i] + dt;
      if (age >= d.dur[i]) continue;
      const vy = d.vy[i] - 22 * dt;
      const x = d.x[i] + d.vx[i] * dt, y = d.y[i] + vy * dt, z = d.z[i] + d.vz[i] * dt;
      // Weg bij een vast blok, of bij vloeistof zodra het druppeltje neerwaarts valt (vanaf de oppervlakte omhoog mag).
      const bx = Math.floor(x), by = Math.floor(y), bz = Math.floor(z);
      if (bx >= 0 && by >= 0 && bz >= 0 && bx < sx && by < sy && bz < sz) {
        const b = blocks[(by * sz + bz) * sx + bx];
        if (solid[b] === 1 || (vy < 0 && (water[b] === 1 || info[b].lava))) continue;
      } else if (by < 0) continue;
      d.x[n] = x; d.y[n] = y; d.z[n] = z; d.vx[n] = d.vx[i]; d.vy[n] = vy; d.vz[n] = d.vz[i];
      d.age[n] = age; d.dur[n] = d.dur[i]; d.s[n] = d.s[i]; d.r[n] = d.r[i]; d.g[n] = d.g[i]; d.b[n] = d.b[i];
      const t = age / d.dur[n];
      const s = d.s[n] * (t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1);
      const o = n * 16;
      m[o] = s; m[o + 1] = 0; m[o + 2] = 0; m[o + 3] = 0;
      m[o + 4] = 0; m[o + 5] = s * 1.4; m[o + 6] = 0; m[o + 7] = 0;
      m[o + 8] = 0; m[o + 9] = 0; m[o + 10] = s; m[o + 11] = 0;
      m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
      col[n * 3] = d.r[n]; col[n * 3 + 1] = d.g[n]; col[n * 3 + 2] = d.b[n];
      n++;
    }
    this.n = n;
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (n) {
      this.mesh.instanceMatrix.clearUpdateRanges(); this.mesh.instanceMatrix.addUpdateRange(0, n * 16); this.mesh.instanceMatrix.needsUpdate = true;
      this.mesh.instanceColor.clearUpdateRanges(); this.mesh.instanceColor.addUpdateRange(0, n * 3); this.mesh.instanceColor.needsUpdate = true;
    }
  }
}

// Bliksemstralen: een kartelige straal van hoog in de lucht naar het inslagpunt, van dunne blokjes (stukken) in één
// InstancedMesh met een MeshBasicMaterial (fel wit-blauw, onbelicht; zonder tonemapping en mist, zodat hij ook tegen
// een lichte lucht en hoog in de lucht fel blijft). Het kartelpad wordt één keer bij het aanmaken van
// de straal in vaste arrays gezet; daarna schrijft update alleen matrices (en alleen zolang er een straal is).
class Stralen {
  constructor(max, stukken) {
    this.max = max;
    this.hoofd = stukken;
    stukken += EFFECT.takken * EFFECT.takStukken;
    this.stukken = stukken;
    this.n = 0;   // stralen
    // Per straal: leeftijd en per stuk begin- en eindpunt (6 getallen).
    this.age = new Float32Array(max);
    this.pad = new Float32Array(max * stukken * 6);
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: false }), max * stukken);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.userData.noAO = true;
    this.mesh.count = 1;
    // Blauwe gloedmantel om de straal heen (additief, dezelfde stukken maar dikker).
    this.mantel = new THREE.InstancedMesh(this.mesh.geometry, new THREE.MeshBasicMaterial({
      color: 0x4a7dff, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
    }), max * stukken);
    this.mantel.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mantel.frustumCulled = false;
    this.mantel.userData.noAO = true;
    this.mantel.count = 1;
    this.q = new THREE.Quaternion(); this.m = new THREE.Matrix4();
    this.p = new THREE.Vector3(); this.sc = new THREE.Vector3(); this.dir = new THREE.Vector3();
    this.omhoog = new THREE.Vector3(0, 1, 0);
  }

  add(x, y, z) {
    if (this.n >= this.max) {   // vol: de oudste straal weg (schuif op)
      this.pad.copyWithin(0, this.stukken * 6, this.max * this.stukken * 6);
      this.age.copyWithin(0, 1, this.max);
      this.n--;
    }
    const k = this.hoofd, pad = this.pad, o = this.n * this.stukken * 6;
    let ox = 0, oz = 0, px = x, py = y + EFFECT.stralHoogte, pz = z;
    for (let i = 0; i < k; i++) {
      const f = (i + 1) / k;   // 0 boven .. 1 op het inslagpunt
      // Willekeurig zijwaarts kronkelen; naar de grond toe weer terug naar het inslagpunt.
      ox += (Math.random() - 0.5) * 3.2; oz += (Math.random() - 0.5) * 3.2;
      const taper = i === k - 1 ? 0 : Math.min(1, (k - 1 - i) / 5);
      const nx = x + ox * taper, ny = y + EFFECT.stralHoogte * (1 - f), nz = z + oz * taper;
      const j = o + i * 6;
      pad[j] = px; pad[j + 1] = py; pad[j + 2] = pz; pad[j + 3] = nx; pad[j + 4] = ny; pad[j + 5] = nz;
      px = nx; py = ny; pz = nz;
    }
    // Zijtakken: vanaf een punt op de hoofdstraal schuin naar buiten en omlaag, dood in de lucht.
    let j = o + k * 6;
    for (let t = 0; t < EFFECT.takken; t++) {
      const van = o + (3 + Math.floor(Math.random() * (k - 9))) * 6, hoek = Math.random() * 6.2832;
      let tx = pad[van], ty = pad[van + 1], tz = pad[van + 2];
      for (let i = 0; i < EFFECT.takStukken; i++, j += 6) {
        const nx = tx + Math.cos(hoek) * 1.5 + (Math.random() - 0.5) * 2, ny = ty - 0.8 - Math.random() * 2,
          nz = tz + Math.sin(hoek) * 1.5 + (Math.random() - 0.5) * 2;
        pad[j] = tx; pad[j + 1] = ty; pad[j + 2] = tz; pad[j + 3] = nx; pad[j + 4] = ny; pad[j + 5] = nz;
        tx = nx; ty = ny; tz = nz;
      }
    }
    this.age[this.n++] = 0;
  }

  update(dt) {
    const m = this.mesh.instanceMatrix.array, k = this.stukken, pad = this.pad;
    const { q, p, sc, dir, omhoog } = this;
    const duur = EFFECT.stralDuur;
    let n = 0, stukken = 0;
    for (let b = 0; b < this.n; b++) {
      const age = this.age[b] + dt;
      if (age >= duur) continue;   // op (de rest schuift op)
      if (n !== b) { pad.copyWithin(n * k * 6, b * k * 6, (b + 1) * k * 6); }
      this.age[n] = age;
      const t = age / duur;
      // Flikkeren: aan, uit, aan, uit, aan (2× onderbroken); aan het eind dunner.
      const aan = t < 0.2 || (t >= 0.34 && t < 0.58) || t >= 0.7;
      if (aan) {
        const dik = EFFECT.stralDikte * (t > 0.7 ? 1 - (t - 0.7) / 0.3 * 0.6 : 1);
        const o = n * k * 6;
        for (let i = 0; i < k; i++) {
          const j = o + i * 6;
          dir.set(pad[j + 3] - pad[j], pad[j + 4] - pad[j + 1], pad[j + 5] - pad[j + 2]);
          const len = dir.length() || 1;
          dir.multiplyScalar(1 / len);
          q.setFromUnitVectors(omhoog, dir);
          p.set((pad[j] + pad[j + 3]) * 0.5, (pad[j + 1] + pad[j + 4]) * 0.5, (pad[j + 2] + pad[j + 5]) * 0.5);
          const d = i < this.hoofd ? dik : dik * 0.4;
          sc.set(d, len + d, d);   // een tikje langer, zodat de stukken op elkaar aansluiten
          this.m.compose(p, q, sc).toArray(m, stukken * 16);
          this.m.compose(p, q, sc.set(d * 3.5, len + d, d * 3.5)).toArray(this.mantel.instanceMatrix.array, stukken * 16);
          stukken++;
        }
      }
      n++;
    }
    this.n = n;
    this.mesh.count = this.mantel.count = stukken;
    this.mesh.visible = this.mantel.visible = stukken > 0;
    if (stukken) {
      this.mesh.instanceMatrix.clearUpdateRanges(); this.mesh.instanceMatrix.addUpdateRange(0, stukken * 16); this.mesh.instanceMatrix.needsUpdate = true;
      this.mantel.instanceMatrix.clearUpdateRanges(); this.mantel.instanceMatrix.addUpdateRange(0, stukken * 16); this.mantel.instanceMatrix.needsUpdate = true;
    }
  }
}

// Willekeurige richting, met een voorkeur voor omhoog (up: 0 = rondom, 1 = alleen bovenste helft).
function richting(up) {
  const a = Math.random() * Math.PI * 2;
  const e = 2 * up - 1 + Math.random() * (2 - 2 * up);   // hoogte van de richting, tussen 2·up − 1 en 1
  const h = Math.sqrt(Math.max(0, 1 - e * e));
  return [Math.cos(a) * h, e, Math.sin(a) * h];
}


// Tornado: de trechter is twee open kegels (binnen en buiten) met een eigen shader. De vertex shader buigt de kegel
// (het midden schuift met f² van de voet naar de top) en zet de straal; de fragment shader tekent spiraalstrepen van stof
// (3D-ruis op cos/sin van de hoek, dus zonder naad), die rond en omhoog schuiven, binnen en buiten tegen elkaar in.
// Eigen "mist": fog uit, zodat je hem van ver ziet. Alles per vertex/pixel op de GPU; de CPU zet alleen uniforms.
const TORNADO_GLSL = `
uniform float uTime;
uniform vec3 uVoet;      // voet (x, y, z)
uniform vec2 uTop;       // top (x, z) zoals de ramp die geeft
uniform vec3 uMaat;      // hoogte, straal onder, straal boven
uniform float uDraai;
// Hoogtefractie f (0..1) -> straal en middelpunt (buigt: de top loopt achter).
float trechterR(float f) { return uMaat.y + (uMaat.z - uMaat.y) * pow(f, 1.35); }
vec2 trechterMidden(float f) { float k = f * f; return uVoet.xz + (uTop - uVoet.xz) * k; }
`;
const TRECHTER_VERTEX = `
uniform float uSchaal;   // laag: binnen kleiner dan buiten
varying float vF;
varying float vHoek;
varying float vRand;
${TORNADO_GLSL}
void main() {
  float f = clamp(position.y + 0.5, 0.0, 1.0);
  vec2 d = normalize(position.xz + 1e-5);
  vec2 c = trechterMidden(f);
  float r = trechterR(f) * uSchaal;
  vec3 w = vec3(c.x + d.x * r, uVoet.y + f * uMaat.x, c.y + d.y * r);
  vF = f;
  vHoek = atan(d.y, d.x);
  vec3 n = normalize(vec3(d.x, -0.15, d.y));
  vRand = abs(dot(n, normalize(cameraPosition - w)));
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
const TRECHTER_FRAG = `
uniform float uLaag;     // +1 buiten, -1 binnen: draairichting en snelheid
uniform float uDichtheid;
varying float vF;
varying float vHoek;
varying float vRand;
${TORNADO_GLSL}
float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vn(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
void main() {
  // Spiraal: de hoek draait mee met de tijd en loopt omhoog op (kurkentrekker); ruis schuift omhoog.
  float a = vHoek + uDraai * uLaag * (uTime * 1.6 + vF * 3.0);
  vec3 p = vec3(cos(a), sin(a), 0.0) * 2.2 + vec3(0.0, 0.0, vF * 9.0 - uTime * 2.2 * (uLaag > 0.0 ? 1.0 : 1.4));
  float n = vn(p) * 0.65 + vn(p * 2.3 + 7.0) * 0.35;
  float streep = smoothstep(0.25, 0.8, n);
  vec3 licht = vec3(0.27, 0.24, 0.20), donker = vec3(0.10, 0.09, 0.075);
  vec3 c = mix(donker, licht, streep) * (uLaag > 0.0 ? 1.0 : 0.82);
  // Zachte rand (kijkhoek), zachte onder- en bovenkant.
  float a0 = (0.3 + 0.65 * streep) * smoothstep(0.0, 0.5, vRand) * smoothstep(0.0, 0.07, vF) * (1.0 - smoothstep(0.88, 1.0, vF));
  gl_FragColor = vec4(c, a0 * uDichtheid);
}`;

// Stofdeeltjes in de trechter: kleine billboards. Per deeltje een zaadje (hoogtefase, straal, hoekfase, snelheid); de
// baan (omhoog kruipen, rond draaien, buigen met de trechter) rekent de vertex shader uit uit het zaadje en uTime.
const STOF_VERTEX = `
attribute vec4 aZaad;
varying float vA;
varying float vT;
${TORNADO_GLSL}
void main() {
  float f = fract(aZaad.x + uTime * (0.02 + 0.03 * aZaad.w));
  float r = trechterR(f) * (0.3 + 0.95 * aZaad.y);
  float a = aZaad.z * 6.2832 + uDraai * uTime * (1.8 + 2.0 * aZaad.w) / (0.6 + 0.25 * r);
  vec2 c = trechterMidden(f);
  vec3 w = vec3(c.x + cos(a) * r, uVoet.y + f * uMaat.x, c.y + sin(a) * r);
  vec4 mv = viewMatrix * vec4(w, 1.0);
  float s = 0.35 + 0.5 * aZaad.w;
  mv.xy += position.xy * s;
  vA = smoothstep(0.0, 0.06, f) * (1.0 - smoothstep(0.85, 1.0, f));
  vT = aZaad.w;
  gl_Position = projectionMatrix * mv;
}`;
const STOF_FRAG = `
varying float vA;
varying float vT;
void main() {
  gl_FragColor = vec4(mix(vec3(0.12, 0.10, 0.08), vec3(0.28, 0.24, 0.19), vT), 0.6 * vA);
}`;

class Tornado {
  constructor(max, stof, seg, blokMax) {
    this.t = null;
    this.tijd = 0;
    const uni = {
      uTime: { value: 0 }, uVoet: { value: new THREE.Vector3(0, 0, 0) }, uTop: { value: new THREE.Vector2(0, 0) },
      uMaat: { value: new THREE.Vector3(45, 2.5, 13) }, uDraai: { value: 1 }, uDichtheid: { value: 1 },
    };
    this.uni = uni;
    const geo = new THREE.CylinderGeometry(1, 1, 1, seg[0], seg[1], true);
    const mk = (laag, schaal, order) => {
      const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
        uniforms: { ...uni, uLaag: { value: laag }, uSchaal: { value: schaal } },
        vertexShader: TRECHTER_VERTEX, fragmentShader: TRECHTER_FRAG,
        transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
      }));
      m.frustumCulled = false; m.userData.noAO = true; m.renderOrder = order;
      return m;
    };
    this.buiten = mk(1, 1, 3);
    this.binnen = mk(-1, 0.72, 3.1);
    // Stof: quads met een zaadje per deeltje, één keer gevuld.
    const q = new THREE.PlaneGeometry(1, 1);
    const zaad = new Float32Array(stof * 4);
    for (let i = 0; i < stof * 4; i++) zaad[i] = Math.random();
    q.setAttribute('aZaad', new THREE.InstancedBufferAttribute(zaad, 4));
    this.stof = new THREE.InstancedMesh(q, new THREE.ShaderMaterial({
      uniforms: uni, vertexShader: STOF_VERTEX, fragmentShader: STOF_FRAG, transparent: true, depthWrite: false, fog: false,
    }), stof);
    this.stof.frustumCulled = false; this.stof.userData.noAO = true; this.stof.renderOrder = 3.2;
    this.stof.count = 1;
    // Rondvliegende blokken (Lambert met kleur per blok, zoals de brokstukken).
    this.blokMax = blokMax;
    this.blok = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), blokMax);
    this.blok.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.blok.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(blokMax * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.blok.frustumCulled = false; this.blok.userData.noAO = true;
    this.blok.count = 1;
    this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.m = new THREE.Matrix4();
    this.p = new THREE.Vector3(); this.sc = new THREE.Vector3();
    this.meshes = [this.buiten, this.binnen, this.stof, this.blok];
    this.voetRest = 0;
  }

  // Zichtbaar zolang er een tornado is (of nog niet gecompileerd).
  zet(aan) { for (const m of this.meshes) m.visible = aan; }

  update(dt, alpha, fx) {
    const t = this.t;
    if (!t) { if (this.buiten.visible) this.zet(false); return; }
    if (!this.buiten.visible) this.zet(true);
    this.tijd += dt;
    const u = this.uni;
    u.uTime.value = this.tijd;
    const vx = t.px + (t.x - t.px) * alpha, vz = t.pz + (t.z - t.pz) * alpha;
    u.uVoet.value.set(vx, t.bodem, vz);
    u.uTop.value.set(vx + (t.topX - t.x), vz + (t.topZ - t.z));   // de top verschuift mee met het gladgemaakte midden
    u.uMaat.value.set(t.hoogte, t.rOnder, t.rBoven);
    u.uDraai.value = t.draai;
    this.stof.count = EFFECT.stofDeeltjes;
    // Blokken: positie tussen de ticks, tollend (rotatie uit het zaadje plus de tijd).
    const n = Math.min(t.nBlokken | 0, this.blokMax);
    const arr = this.blok.instanceMatrix.array, col = this.blok.instanceColor.array;
    const { q, e, m, p, sc } = this;
    for (let i = 0; i < n; i++) {
      const b = t.blokken[i], r = b.rot, w = this.tijd;
      q.setFromEuler(e.set(r + w * (1.5 + (r * 7) % 2.5), r * 1.7 + w * (1.1 + (r * 5) % 2), r * 2.3 + w * 0.9));
      m.compose(p.set(b.px + (b.x - b.px) * alpha, b.py + (b.y - b.py) * alpha, b.pz + (b.z - b.pz) * alpha), q, sc.set(b.s, b.s, b.s));
      m.toArray(arr, i * 16);
      col[i * 3] = b.kleur.r; col[i * 3 + 1] = b.kleur.g; col[i * 3 + 2] = b.kleur.b;
    }
    this.blok.count = n;
    this.blok.visible = n > 0;
    if (n) {
      this.blok.instanceMatrix.clearUpdateRanges(); this.blok.instanceMatrix.addUpdateRange(0, n * 16); this.blok.instanceMatrix.needsUpdate = true;
      this.blok.instanceColor.clearUpdateRanges(); this.blok.instanceColor.addUpdateRange(0, n * 3); this.blok.instanceColor.needsUpdate = true;
    }
    // Stofwolk rond de voet: grijze rookpluimen die rond de voet draaien (de rook-pool heeft een vaste kleur).
    if (dt > 0 && fx.rook.n < fx.rook.max * 0.6) {
      this.voetRest += dt * EFFECT.voetStofPerSec;
      while (this.voetRest >= 1) {
        this.voetRest--;
        const a = Math.random() * 6.283, r = t.rOnder * (0.6 + Math.random() * 1.6);
        const ca = Math.cos(a), sa = Math.sin(a), v = 3 + Math.random() * 3;
        fx.rook.add(vx + ca * r, t.bodem + 0.3, vz + sa * r, -sa * v * t.draai + ca * 0.8, 0.8 + Math.random() * 1.2, ca * v * t.draai + sa * 0.8,
          1 + Math.random() * 0.8, 0.9, 2.2 + Math.random() * 1.4, 0);
      }
    }
  }
}

// Wind rond de camera (Tornado): stofstreepjes en donkergroene blaadjes die in een kubus rond de camera opduiken, kort
// meewaaien en weer vervagen. Elk streepje leeft ±0,6-1,4 s; per leven kiest de shader een nieuwe plek (hash van het zaadje
// en het levensnummer) en de richting op die plek: een spiraal naar de tornado toe en eromheen (naar binnen plus langs de
// draairichting, dichtbij ook omhoog), zoals lucht die een wervelwind in stroomt. Dus waar je ook staat, de strepen wijzen
// naar de tornado. 0 CPU per instantie; het aantal en de felheid volgen de sterkte (instanties boven de sterkte doen niet mee).
const WIND_VERTEX = `
attribute vec4 aZaad;    // x, y, z: zaadje, w = soort/snelheid
attribute vec2 aZaad2;   // sterkte-drempel, fase
uniform float uTime;
uniform vec3 uCam;
uniform vec3 uBox;
uniform vec2 uMidden;    // midden van de tornado (x, z)
uniform float uDraai;    // draairichting (1 of -1)
uniform float uSterkte;  // 0..1 (vloeiend)
varying float vA;
varying float vBlad;
varying float vT;
vec3 hash3(vec3 p) { return fract(sin(vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)))) * 43758.5453); }
void main() {
  float blad = step(aZaad.w, 0.22);
  float leven = mix(0.6, 1.4, fract(aZaad.w * 13.0));
  float c = uTime / leven + aZaad2.y;
  float nr = floor(c), t = fract(c);
  vec3 start = uCam + (hash3(aZaad.xyz * 17.0 + nr) - 0.5) * uBox;
  // Richting op de startplek: naar binnen en rond, dichtbij steiler rond en omhoog.
  vec2 r = start.xz - uMidden;
  float d = max(length(r), 0.5);
  vec2 in2 = -r / d, rond = vec2(-in2.y, in2.x) * -uDraai;
  float dicht = 1.0 - smoothstep(6.0, 40.0, d);
  vec3 rich = normalize(vec3(in2 * mix(0.7, 0.45, dicht) + rond * mix(0.7, 0.95, dicht), 0.05 + 0.35 * dicht));
  float snel = mix(6.0, 22.0, uSterkte) * (0.75 + 0.5 * fract(aZaad.w * 7.0));
  vec3 w = start + rich * snel * t * leven;
  w.y += blad * sin(uTime * 3.0 + aZaad2.y * 6.28) * 0.6;
  vec3 naarCam = normalize(cameraPosition - w);
  vec3 breed = normalize(cross(rich, naarCam) + 1e-5);
  // Streepje: lang (sterker = langer), heel dun; blaadje: klein en bijna vierkant.
  float lang = mix(mix(0.8, 2.6, uSterkte) * (0.6 + 0.8 * aZaad.w), 0.4, blad), dun = mix(0.045, 0.35, blad);
  vec3 pos = w + rich * position.x * lang + breed * position.y * dun;
  vec3 e = abs(w - uCam) / (uBox * 0.5);
  float rand = 1.0 - smoothstep(0.6, 1.0, max(e.x, max(e.y, e.z)));
  vA = rand * sin(3.14159 * t) * step(1.0 - uSterkte, aZaad2.x) * (0.3 + 0.7 * uSterkte);
  vBlad = blad; vT = aZaad.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(pos, 1.0);
}`;
const WIND_FRAG = `
varying float vA;
varying float vBlad;
varying float vT;
void main() {
  vec3 c = vBlad > 0.5 ? vec3(0.08, 0.17, 0.06) * (0.8 + 0.6 * vT) : vec3(0.66, 0.62, 0.54);
  gl_FragColor = vec4(c, vBlad > 0.5 ? min(1.0, vA * 1.4) : vA * 0.5);
}`;

class Wind {
  constructor(max, box) {
    this.max = max;
    this.sterkte = 0; this.doel = 0; this.tijd = 0;
    this.midden = new THREE.Vector2(); this.draai = { value: 1 };
    const q = new THREE.PlaneGeometry(1, 1);
    const z4 = new Float32Array(max * 4), z2 = new Float32Array(max * 2);
    for (let i = 0; i < max; i++) {
      z4[i * 4] = Math.random(); z4[i * 4 + 1] = Math.random(); z4[i * 4 + 2] = Math.random(); z4[i * 4 + 3] = Math.random();
      z2[i * 2] = (i + 0.5) / max;   // drempel: gelijkmatig, dus het aantal volgt de sterkte rechtstreeks
      z2[i * 2 + 1] = Math.random();
    }
    q.setAttribute('aZaad', new THREE.InstancedBufferAttribute(z4, 4));
    q.setAttribute('aZaad2', new THREE.InstancedBufferAttribute(z2, 2));
    this.uni = {
      uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(...box) },
      uMidden: { value: this.midden }, uDraai: this.draai, uSterkte: { value: 0 },
    };
    this.mesh = new THREE.InstancedMesh(q, new THREE.ShaderMaterial({
      uniforms: this.uni, vertexShader: WIND_VERTEX, fragmentShader: WIND_FRAG,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    }), max);
    this.mesh.frustumCulled = false; this.mesh.userData.noAO = true; this.mesh.renderOrder = 6;
    this.mesh.count = 1;
  }

  update(dt, cam) {
    // Vloeiend in- en uitfaden (ongeveer 0,5 s).
    this.sterkte += (this.doel - this.sterkte) * Math.min(1, dt * 4);
    if (this.doel === 0 && this.sterkte < 0.01) this.sterkte = 0;
    const s = this.sterkte;
    this.mesh.visible = s > 0;
    if (!s) return;
    this.tijd += dt;
    this.uni.uTime.value = this.tijd;
    this.uni.uSterkte.value = s;
    this.uni.uCam.value.copy(cam);
    this.mesh.count = this.max;
  }
}

// Barrièredeeltjes (Stormloop): zoals de barrier-particle in Minecraft, een rood rondje met een schuine streep op een
// transparante achtergrond (16×16 pixels, in code). Een billboard: de vertex shader zet het vlak in het camerabeeld
// (positie uit de instance-matrix, grootte uit de schaal), dus het kijkt altijd naar de camera. Eén InstancedMesh met
// vaste bovengrens; per stuk een leeftijd (kort infaden, licht pulseren, aan het eind uitfaden). Onbelicht en zonder
// tonemapping, dus fel rood; wel met mist. Transparante pixels vallen weg met discard, daarom mag de diepte aan.
function barriereTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 16;
  const g = cv.getContext('2d');
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const d = Math.hypot(x - 7.5, y - 7.5);
    const ring = d <= 7.6 && d >= 5.4;
    const streep = d < 7.6 && Math.abs((x - 7.5) - (y - 7.5)) < 1.6;   // van linksboven naar rechtsonder
    if (!ring && !streep) continue;
    g.fillStyle = (d > 6.9 || (streep && !ring && Math.abs((x - 7.5) - (y - 7.5)) > 1.0)) ? '#c41414' : '#ff2a2a';
    g.fillRect(x, y, 1, 1);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  return tex;
}
const BARRIERE_VERTEX = `
attribute float aAlpha;
varying vec2 vUv;
varying float vAlpha;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vAlpha = aAlpha;
  float s = instanceMatrix[0].x;   // grootte (de CPU zet de schaal in de matrix)
  vec4 mvPosition = viewMatrix * modelMatrix * vec4(instanceMatrix[3].xyz, 1.0);
  mvPosition.xy += position.xy * s;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const BARRIERE_FRAG = `
uniform sampler2D uMap;
varying vec2 vUv;
varying float vAlpha;
#include <fog_pars_fragment>
void main() {
  vec4 t = texture2D(uMap, vUv);
  if (t.a < 0.5) discard;
  gl_FragColor = vec4(t.rgb * 1.1, vAlpha);
  #include <fog_fragment>
}`;

class Barrieres {
  constructor(max) {
    this.max = max;
    this.n = 0;
    const f = () => new Float32Array(max);
    this.d = { x: f(), y: f(), z: f(), age: f(), dur: f(), seed: f() };
    this.alpha = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.setAttribute('aAlpha', this.alpha);
    this.mesh = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uMap: { value: barriereTexture() } },
      vertexShader: BARRIERE_VERTEX, fragmentShader: BARRIERE_FRAG,
      transparent: true, depthWrite: true, side: THREE.DoubleSide, fog: true, toneMapped: false,
    }), max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.userData.noAO = true;
    this.mesh.renderOrder = 5.5;
    this.mesh.count = 1;
  }

  add(x, y, z, dur) {
    if (this.n >= this.max) return;
    const i = this.n++, d = this.d;
    d.x[i] = x; d.y[i] = y; d.z[i] = z; d.age[i] = 0; d.dur[i] = dur; d.seed[i] = Math.random() * 6.283;
  }

  update(dt) {
    const d = this.d, m = this.mesh.instanceMatrix.array, al = this.alpha.array;
    let n = 0;
    for (let i = 0; i < this.n; i++) {
      const age = d.age[i] + dt, dur = d.dur[i];
      if (age >= dur) continue;   // op (de rest schuift op)
      d.x[n] = d.x[i]; d.y[n] = d.y[i]; d.z[n] = d.z[i]; d.age[n] = age; d.dur[n] = dur; d.seed[n] = d.seed[i];
      // Infaden in 0,15 s, uitfaden in de laatste 0,5 s (of de helft van een korte duur), ertussen licht pulseren.
      const uit = Math.min(0.5, dur * 0.5);
      const f = Math.min(1, age / 0.15) * Math.min(1, (dur - age) / uit);
      const s = EFFECT.barriereGrootte * (0.6 + 0.4 * f) * (1 + 0.07 * Math.sin(age * 7 + d.seed[i]));
      const o = n * 16;
      m[o] = s; m[o + 1] = 0; m[o + 2] = 0; m[o + 3] = 0;
      m[o + 4] = 0; m[o + 5] = s; m[o + 6] = 0; m[o + 7] = 0;
      m[o + 8] = 0; m[o + 9] = 0; m[o + 10] = s; m[o + 11] = 0;
      m[o + 12] = d.x[n]; m[o + 13] = d.y[n]; m[o + 14] = d.z[n]; m[o + 15] = 1;
      al[n] = Math.min(1, f * (0.85 + 0.15 * Math.sin(age * 7 + d.seed[i])));
      n++;
    }
    this.n = n;
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (n) {
      this.mesh.instanceMatrix.clearUpdateRanges(); this.mesh.instanceMatrix.addUpdateRange(0, n * 16); this.mesh.instanceMatrix.needsUpdate = true;
      this.alpha.clearUpdateRanges(); this.alpha.addUpdateRange(0, n); this.alpha.needsUpdate = true;
    }
  }
}

export class Effecten {
  // Andere wereld (nieuwe ronde of andere map): alle lopende effecten weg, verder alles hergebruiken (geen nieuwe shaders).
  zetWereld(world) {
    this.world = this.brok.world = this.spetter.world = world;
    // Losse deeltjes weg (TNT, meteoren, tornado en wind horen bij rampen: die stoppen vóór het wisselen).
    for (const d of [this.knal, this.rook, this.brok, this.vonk, this.spetter, this.straal, this.barriereBeeld, this.gloed, this.ringen]) d.n = 0;
    this.sfeerBeeld.wis();
    this.paddo.wis();
    this.schud = 0;
  }

  constructor(camera, world) {
    this.camera = camera;
    this.group = new THREE.Group();
    const geo = new THREE.IcosahedronGeometry(1, 2);
    const knal = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      vertexShader: VERTEX, fragmentShader: KNAL_FRAG,
      transparent: true, depthWrite: false, fog: true,
    });
    const rook = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      vertexShader: VERTEX, fragmentShader: ROOK_FRAG,
      transparent: true, depthWrite: false, fog: true,
    });
    this.knal = new Bollen(EFFECT.maxKnal, knal, geo);
    this.rook = new Bollen(EFFECT.maxRook, rook, geo, true);
    this.brok = new Brokken(EFFECT.maxBrok, world);
    this.tntBlokken = new TntBlokken(192);   // TNT-regen: 80, in de eindfase 160
    this.vonk = new Vonken(EFFECT.maxVonk);
    this.spetter = new Spetters(EFFECT.maxSpetter, world);
    this.meteoorBlokken = new MeteoorBlokken(EFFECT.maxMeteoor);
    this.straal = new Stralen(EFFECT.maxStralen, EFFECT.stukken);
    this.tornadoBeeld = new Tornado(EFFECT.maxTornadoBlok, EFFECT.stofDeeltjes, EFFECT.trechterSegmenten, EFFECT.maxTornadoBlok);
    this.windBeeld = new Wind(EFFECT.maxWind, EFFECT.windBox);
    this.barriereBeeld = new Barrieres(EFFECT.maxBarriere);
    this.gloed = new Gloed(EFFECT.maxGloed);
    this.ringen = new Ringen(EFFECT.maxRing);
    this.sfeerBeeld = new Sfeer();
    this.paddo = new Paddenstoel();
    this.golfBeeld = new Bevinggolf();
    this.laserBeeld = new Laserbeeld();
    this.kettingBeeld = new Kettingbeeld();
    this.kwaliteit = 1;   // 0..1: hoeveel versiering (de pagina zet dit per kwaliteitsniveau)
    this.knal.mesh.renderOrder = 5;
    this.rook.mesh.renderOrder = 4;
    // Zichtbaar tot de pagina de shaders gecompileerd heeft; de eerste update verbergt ze.
    this.knal.mesh.count = this.rook.mesh.count = 1;
    this.group.add(this.gloed.mesh, this.ringen.mesh, ...this.sfeerBeeld.meshes, this.paddo.mesh, ...this.golfBeeld.meshes, ...this.laserBeeld.meshes, ...this.kettingBeeld.meshes, this.straal.mantel, ...this.tornadoBeeld.meshes, this.windBeeld.mesh, this.barriereBeeld.mesh, this.vonk.mesh, this.spetter.mesh, this.straal.mesh, this.tntBlokken.mesh, this.meteoorBlokken.mesh, this.brok.mesh, this.rook.mesh, this.knal.mesh);
    geo.dispose();
    this.world = world;
    this.schud = 0;   // 0..1, de pagina laat de camera ermee schudden en dooft het zelf uit
    this.klank = null;    // Regie van de geluidsengine (js/klank/regie.js); de pagina koppelt hem, in Node blijft hij leeg
    this.klaar = false;   // de pagina zet dit op true als de shaders gecompileerd zijn; tot dan niets verbergen
  }

  // Knal zoals in Minecraft: witte wolkjes die kort na elkaar opploppen, grijs worden en weg zijn, en wat rook.
  // Daarbij een lichtflits op de plek zelf, een schokgolfring, wegspattende sintels en inslagstof. Vlakbij schudt het
  // beeld flink, verder weg alleen bij grotere knallen en zachtjes.
  explosie(x, y, z, straal = 4) {
    this.klank?.explosie(x, y, z, straal);
    const r = straal, kw = this.kwaliteit;
    const wolken = Math.round(EFFECT.knalPerKnal * (0.4 + 0.6 * kw));
    for (let k = 0; k < wolken; k++) {
      // Willekeurig in de bol (het eerste wolkje in het midden), iets naar buiten drijvend.
      const [dx, dy, dz] = richting(0.3), afst = k === 0 ? 0 : r * (0.25 + Math.random() * 0.65);
      const dur = EFFECT.knalDuur[0] + Math.random() * (EFFECT.knalDuur[1] - EFFECT.knalDuur[0]);
      this.knal.add(x + dx * afst, y + dy * afst * 0.7, z + dz * afst, dx * 1.5, dy * 1.5 + 0.5, dz * 1.5,
        dur, r * 0.15, r * (0.28 + Math.random() * 0.2), k === 0 ? 0 : Math.random() * EFFECT.knalSpreiding);
    }
    const rook = Math.round(EFFECT.rookPerKnal * (0.4 + 0.6 * kw));
    for (let k = 0; k < rook; k++) {
      const [dx, dy, dz] = richting(0.5), sp = r * (0.5 + Math.random());
      const dur = EFFECT.rookDuur[0] + Math.random() * (EFFECT.rookDuur[1] - EFFECT.rookDuur[0]);
      // De helft begint als vuur.
      this.rook.add(x + dx * r * 0.4, y + dy * r * 0.3, z + dz * r * 0.4, dx * sp, dy * sp * 0.6, dz * sp,
        dur, r * 0.15, r * (0.3 + Math.random() * 0.2), 0.1 + Math.random() * 0.2, k % 2 ? 2 : 0);
    }
    if (this.gloed.n < 16) {   // veel knallen tegelijk tellen niet op tot een waas
      this.gloed.add(x, y + 0.8, z, r * 2.4, r * 4, 0.4, 0xffa010, 0.85);
      this.gloed.add(x, y + 0.8, z, r * 1.4, r * 2.2, 0.2, 0xffe890, 1);
    }
    if (r >= 1.5 && this.ringen.n < 8) this.ring(x, y + 0.15, z, r * 2.8, 0.55, 0xffd9a0, 0.95);
    this.sintelregen(x, y, z, Math.round(r * 6), r * 2.6);
    this.stofring(x, y - Math.min(1.5, r * 0.35), z, r, Math.round(10 * kw));
    // Een rookkolom die blijft hangen.
    if (r >= 2.5 && this.rook.n < this.rook.max * EFFECT.decoRook) {
      for (let k = 0; k < Math.round(3 * kw); k++) {
        this.rook.add(x + (Math.random() - 0.5) * r * 0.6, y + k * r * 0.35, z + (Math.random() - 0.5) * r * 0.6,
          0, 1.2 + k * 0.8, 0, 2.4 + Math.random(), r * 0.25, r * 0.55, 0.3 + k * 0.1);
      }
    }
    const c = this.camera.position;
    const d = Math.hypot(c.x - x, c.y - y, c.z - z);
    this.schud = Math.max(this.schud, Math.min(1, 1.2 - d / (r * EFFECT.schudAfstand)) * Math.min(1, r / 3));
    this.trilling(x, y, z, r * 9, 0.4 * Math.min(1, r / 4));
  }

  // Zware inslag (meteoor): knal plus een tweede ring, een grote gloed die even nagloeit en donkere rook die blijft staan.
  inslag(x, y, z, straal = 4) {
    this.klank?.inslag(x, y, z);
    const r = straal, kw = this.kwaliteit;
    this.ring(x, y + 0.6, z, r * 4, 0.8, 0xffb860, 0.5);
    this.gloed.add(x, y + 1, z, r * 4.5, r * 3, 0.7, 0xffa414, 0.75);
    this.gloed.add(x, y + 0.5, z, r * 2, r * 1, 2.2, 0xffb818, 0.6);
    this.sintelregen(x, y + 0.5, z, 24, r * 4, 0xffc23a);
    for (let k = 0; k < Math.round(6 * kw) && this.rook.n < this.rook.max * EFFECT.decoRook; k++) {
      this.rook.add(x + (Math.random() - 0.5) * r, y + k * 0.7, z + (Math.random() - 0.5) * r,
        0, 0.8 + k * 0.55, 0, 2.5 + Math.random() * 1.5, r * 0.25, r * (0.4 + Math.random() * 0.25), k * 0.08, k < 3 ? 2 : 0);
    }
  }

  // Schokgolfring over de grond.
  ring(x, y, z, straal, duur = 0.5, kleur = 0xffffff, alpha = 0.5) { this.ringen.add(x, y, z, straal, duur, kleur, alpha); }

  // Lichtvlek; duur 0 = alleen dit frame. Eind: grootte aan het eind (standaard gelijk).
  flits(x, y, z, grootte, kleur, duur = 0.25, alpha = 0.8, eind = grootte) { this.gloed.add(x, y, z, grootte, eind, duur, kleur, alpha); }

  // Wegspattende sintels die met een boog neervallen.
  sintelregen(x, y, z, n = 16, snelheid = 10, kleur = 0xff8a1a) {
    const v = this.vonk;
    n = Math.round(Math.min(n, 40) * this.kwaliteit);
    for (let k = 0; k < n && v.n < v.max * EFFECT.decoVonk; k++) {
      const [dx, dy, dz] = richting(0.45), sp = snelheid * (0.4 + Math.random() * 0.8);
      v.add(x, y, z, dx * sp, dy * sp + 2, dz * sp, 0.5 + Math.random() * 0.9, 0.16 + Math.random() * 0.22,
        k % 3 === 0 ? 0xffe27a : kleur, 16);
    }
  }

  // Bruin stof dat rondom over de grond wegschiet.
  stofring(x, y, z, straal = 4, n = 10) {
    for (let k = 0; k < n && this.rook.n < this.rook.max * EFFECT.decoRook; k++) {
      const a = (k + Math.random() * 0.6) / n * 6.2832, ca = Math.cos(a), sa = Math.sin(a), sp = straal * (2.6 + Math.random());
      this.rook.add(x + ca * straal * 0.4, y + 0.3, z + sa * straal * 0.4, ca * sp, 0, sa * sp,
        0.9 + Math.random() * 0.7, straal * 0.18, straal * 0.48, 0, 1);
    }
  }

  // Opschietende stofzuil (Aardbeving, Zinkgat).
  stofzuil(x, y, z, hoogte = 6) {
    for (let k = 0; k < 3 && this.rook.n < this.rook.max * EFFECT.decoRook; k++) {
      this.rook.add(x + (Math.random() - 0.5), y + 0.3, z + (Math.random() - 0.5),
        (Math.random() - 0.5) * 1.5, hoogte * (0.8 + k * 0.7), (Math.random() - 0.5) * 1.5,
        1.2 + Math.random() * 0.8, 0.5, 1.8 + Math.random(), k * 0.05, 1);
    }
  }

  // Vlammenzuil (Zonnevlam): vuurrook die omhoog schiet.
  vuurzuil(x, y, z, hoogte = 8) {
    this.klank?.vuurzuil(x, y, z);
    for (let k = 0; k < 6 && this.rook.n < this.rook.max * EFFECT.decoRook; k++) {
      this.rook.add(x + (Math.random() - 0.5), y + 0.3, z + (Math.random() - 0.5),
        (Math.random() - 0.5) * 2, hoogte * (0.5 + k * 0.55), (Math.random() - 0.5) * 2,
        1 + Math.random() * 0.8, 0.8, 2.6 - k * 0.2, k * 0.04, 2);
    }
  }

  // Versiering-vonk met eigen snelheid: alleen zolang er ruimte is (waarschuwingen gaan voor).
  decoVonk(x, y, z, vx, vy, vz, duur, maat, kleur, zwaarte = 0) {
    if (this.vonk.n < this.vonk.max * EFFECT.decoVonk) this.vonk.add(x, y, z, vx, vy, vz, duur, maat, kleur, zwaarte);
  }

  // Trilling die met de afstand afneemt (zonder de extra schok vlakbij van schudden()).
  trilling(x, y, z, bereik, sterkte) {
    const c = this.camera.position;
    const f = 1 - Math.hypot(c.x - x, c.y - y, c.z - z) / bereik;
    if (f > 0) this.schud = Math.max(this.schud, f * sterkte);
  }

  // Deeltjes om de speler heen (gloed.js, SFEER); soort null = uit.
  sfeer(id, soort, sterkte = 1, duur = Infinity) { this.sfeerBeeld.zet(id, soort, sterkte, duur); }

  // Aardbeving: { golven, tegels } dat de ramp elke tick bijwerkt (bevinggolf.js), of null = weg.
  beving(beeld) { this.golfBeeld.beeld = beeld || null; }

  // Laserveger (laserbeeld.js) en Aan de ketting (kettingbeeld.js): het beeld dat de ramp elke tick bijwerkt, of null = weg.
  laser(beeld) { this.laserBeeld.beeld = beeld || null; }
  ketting(beeld) { this.kettingBeeld.beeld = beeld || null; }

  // Paddenstoelwolk (Atoombom) met gloed op de plek zelf. (x, y, z) = grondvlak onder de steel.
  paddenstoel(x, y, z, straal, hoogte) {
    this.klank?.paddenstoel(x, y, z);
    const [sx, , sz] = this.world.size;
    this.paddo.start(x, y, z, straal, hoogte, this.kwaliteit, sx, sz);
    this.gloed.add(x, y + 8, z, straal * 3.5, straal * 2, 1.4, 0xffd040, 0.9);
    this.gloed.add(x, y + hoogte * 0.7, z, straal * 2.5, straal * 3.5, 4, 0xffa018, 0.35);
    this.sintelregen(x, y + 3, z, 40, straal * 1.5);
  }

  // Brokstukken uit de blokken die weg gaan: lijst[van..] = [[x, y, z, ...], ...] (nog vóór het weghalen).
  brokken(x, y, z, straal, lijst, van = 0) {
    if (lijst.length > van) this.klank?.brokken(this.world, x, y, z, lijst, van);
    const w = this.world, [sx, , sz] = w.size;
    const n = lijst.length - van, neem = Math.min(n, EFFECT.brokkenPerKnal);
    for (let k = 0; k < neem; k++) {
      const [bx, by, bz] = lijst[van + Math.floor(Math.random() * n)];
      const info = w.info[w.blocks[(by * sz + bz) * sx + bx]];
      if (!info || info.air) continue;
      const px = bx + 0.5, py = by + 0.5, pz = bz + 0.5;
      let dx = px - x, dy = py - y, dz = pz - z;
      const l = Math.hypot(dx, dy, dz) || 1;
      dx /= l; dy /= l; dz /= l;
      const sp = 5 + Math.random() * 7 * (1.2 - l / (straal * 1.2));
      const rook = k < EFFECT.rokendeBrokken * this.kwaliteit ? 1 : 0;
      this.brok.add(px, py, pz, dx * sp + (Math.random() - 0.5) * 3, Math.abs(dy) * sp + 5 + Math.random() * 6, dz * sp + (Math.random() - 0.5) * 3,
        EFFECT.brokDuur[0] + Math.random() * (EFFECT.brokDuur[1] - EFFECT.brokDuur[0]), 0.2 + Math.random() * 0.25, info.color, rook);
    }
  }

  // Een blok dat afbrokkelt (Brekende grond): een paar kleine stukjes in de kleur van het blok die er rustig
  // uit vallen, geen knal. Aanroepen terwijl het blok er nog staat (de kleur komt van het blok).
  kruimels(bx, by, bz, n = 7) {
    this.klank?.kruimels(this.world, bx, by, bz, n);
    const w = this.world, [sx, , sz] = w.size;
    const info = w.info[w.blocks[(by * sz + bz) * sx + bx]];
    if (!info || info.air) return;
    for (let k = 0; k < n; k++) {
      this.brok.add(bx + 0.15 + Math.random() * 0.7, by + 0.3 + Math.random() * 0.6, bz + 0.15 + Math.random() * 0.7,
        (Math.random() - 0.5) * 2.5, 1 + Math.random() * 2.5, (Math.random() - 0.5) * 2.5,
        0.6 + Math.random() * 0.6, 0.12 + Math.random() * 0.12, info.color);
    }
  }

  // Weggezakte blokken (Zinkgat): een paar stukjes die bijna recht naar beneden vallen, in de kleur van het blok.
  // lijst[van..] = [[x, y, z, ...], ...] (nog vóór het weghalen); hooguit `max` stukjes.
  vallen(lijst, van = 0, max = 4) {
    const w = this.world, [sx, , sz] = w.size, n = lijst.length - van;
    for (let k = 0; k < Math.min(n, max); k++) {
      const [bx, by, bz] = lijst[van + Math.floor(Math.random() * n)];
      const info = w.info[w.blocks[(by * sz + bz) * sx + bx]];
      if (!info || info.air) continue;
      this.brok.add(bx + 0.2 + Math.random() * 0.6, by + 0.3 + Math.random() * 0.4, bz + 0.2 + Math.random() * 0.6,
        (Math.random() - 0.5) * 1.2, -Math.random() * 1.5, (Math.random() - 0.5) * 1.2,
        EFFECT.brokDuur[0] + Math.random() * (EFFECT.brokDuur[1] - EFFECT.brokDuur[0]), 0.15 + Math.random() * 0.2, info.color);
    }
  }

  // Vonken (waarschuwing van de Bliksem): n kleine gloeiende blokjes die vanaf (x, y, z) opstijgen en wegkrimpen. kleur: hex.
  vonken(x, y, z, n = 4, kleur = 0xffe14a) {
    for (let k = 0; k < n; k++) {
      this.vonk.add(x + (Math.random() - 0.5) * 1.2, y + Math.random() * 0.4, z + (Math.random() - 0.5) * 1.2,
        (Math.random() - 0.5) * 0.8, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 0.8,
        EFFECT.vonkDuur[0] + Math.random() * (EFFECT.vonkDuur[1] - EFFECT.vonkDuur[0]), 0.08 + Math.random() * 0.08, kleur);
    }
  }

  // Spetters (water of lava dat opspat): n druppeltjes vanaf (x, y, z) die omhoog en opzij vliegen en neervallen.
  // kleur: hex (water 0x3f76e4, lava 0xff7a1a). Verdwijnen bij het raken van een blok of vloeistof.
  spetters(x, y, z, n = 8, kleur = 0x3f76e4) {
    this.klank?.spetters(x, y, z, n, kleur);
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.2832, v = 0.6 + Math.random() * 2.2;
      this.spetter.add(x + (Math.random() - 0.5) * 0.5, y, z + (Math.random() - 0.5) * 0.5,
        Math.cos(a) * v, 3 + Math.random() * 4, Math.sin(a) * v,
        EFFECT.spetterDuur[0] + Math.random() * (EFFECT.spetterDuur[1] - EFFECT.spetterDuur[0]), 0.08 + Math.random() * 0.08, kleur);
    }
  }

  // Een klein rookpluimpje dat recht omhoog drijft (Zonnevlam: een blok dat in de zon brandt).
  rookje(x, y, z) {
    this.rook.add(x + (Math.random() - 0.5) * 0.6, y + 0.1, z + (Math.random() - 0.5) * 0.6,
      (Math.random() - 0.5) * 0.3, 1 + Math.random() * 0.6, (Math.random() - 0.5) * 0.3,
      1 + Math.random() * 0.6, 0.2, 0.75 + Math.random() * 0.3, 0);
  }

  // Bliksem: een kartelige straal van hoog in de lucht naar (x, y, z), 0,5 s zichtbaar en flikkert 2×.
  bliksem(x, y, z) {
    this.klank?.bliksem(x, y, z);
    this.straal.add(x, y, z);
    // Lokale gloed: op de inslag en langs de straal (zo zie je hem ook vanuit je ooghoek), een ring en vonken.
    this.gloed.add(x, y + 1, z, 14, 9, 0.45, 0x6a92ff, 0.85);
    this.gloed.add(x, y + 0.6, z, 5, 2, 0.3, 0xeaf2ff, 1);
    this.gloed.add(x, y + 18, z, 22, 18, 0.35, 0x5a7cff, 0.35);
    this.gloed.add(x, y + 45, z, 40, 30, 0.45, 0x6a8cff, 0.35);
    this.ring(x, y + 0.2, z, 8, 0.45, 0xcfe0ff, 0.7);
    this.sintelregen(x, y + 0.5, z, 22, 12, 0x9fc4ff);
    this.trilling(x, y, z, 45, 0.5);
  }

  // TNT-regen: de lijst met TNT ({ x, y, z, px, py, pz, leeftijd }) die de ramp bijhoudt, of null.
  tnt(lijst) { this.tntBlokken.lijst = lijst; }

  // Meteorenregen: de lijst met meteoren ({ x, y, z, px, py, pz, leeftijd, sd }) die de ramp bijhoudt, of null.
  meteoren(lijst) { this.meteoorBlokken.lijst = lijst; }

  // Tornado: het object `t` dat de ramp elke tick bijwerkt (zie docs/disasters/plan-tornado.md), of null = weg.
  // Het beeld leest het elk frame (x/z en px/pz vloeiend met alpha), dus de ramp hoeft het niet opnieuw aan te roepen.
  tornado(t) { this.tornadoBeeld.t = t || null; }

  // Wind rond de camera (Tornado): (x, z) = midden van de tornado, draai = draairichting, sterkte 0..1 (0 = uit). De
  // strepen waaien op hun eigen plek in een spiraal naar dat midden toe. Wordt onthouden tot de volgende aanroep (per tick).
  wind(x, z, draai, sterkte) {
    const w = this.windBeeld;
    w.midden.set(x, z); w.draai.value = draai < 0 ? -1 : 1;
    w.doel = Math.max(0, Math.min(1, sterkte || 0));
  }

  // Gloeiende sintels die rustig omlaag dwarrelen, in een vierkant van ±r rond (x, z), tussen y en y + r/2 (zelfde pool
  // als de vonken, met een vaste bovengrens zodat het spoor van de meteoren er altijd bij kan).
  sintels(x, y, z, r, n = 3) {
    const v = this.vonk, w = this.world, [sx, , sz] = w.size;
    for (let k = 0; k < n && v.n < v.max * EFFECT.sintelMax; k++) {
      const px = x + (Math.random() * 2 - 1) * r, py = y + Math.random() * r * 0.5, pz = z + (Math.random() * 2 - 1) * r;
      // Niet binnen: onder een dak geen sintels.
      if (w.roof && px >= 0 && pz >= 0 && px < sx && pz < sz && py < w.roof[Math.floor(pz) * sx + Math.floor(px)]) continue;
      v.add(px, py, pz,
        (Math.random() - 0.5) * 0.8 + 0.4, -(0.8 + Math.random() * 1.2), (Math.random() - 0.5) * 0.8,
        2.5 + Math.random() * 2, 0.14 + Math.random() * 0.14, Math.random() < 0.3 ? 0xffc23a : 0xff6a14);
    }
  }

  // Barrièredeeltje (Stormloop): een rood rondje met een streep, ±0,8 blok, kijkt altijd naar de camera; `duur` seconden.
  barriere(x, y, z, duur = 3) { this.barriereBeeld.add(x, y, z, Math.max(0.2, duur)); }

  // Rood stof (waarschuwing van de Stormloop): kleine rode vonkjes die bijna niet opstijgen en met (vx, vz) meedrijven.
  // Zelfde pool als de vonken, hooguit stofRoodMax van de pool.
  stofRood(x, y, z, vx = 0, vz = 0) {
    const v = this.vonk;
    if (v.n >= v.max * EFFECT.stofRoodMax) return;
    v.add(x + (Math.random() - 0.5) * 0.6, y + Math.random() * 0.4, z + (Math.random() - 0.5) * 0.6,
      vx + (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.2, vz + (Math.random() - 0.5) * 0.6,
      0.8 + Math.random() * 0.6, 0.08 + Math.random() * 0.06, Math.random() < 0.5 ? 0xd81e1e : 0x9e1010);
  }

  // Bruine stofwolk (Stormloop): een laag pluimpje uit de rook-pool (kleurvlag = bruin) dat met (vx, vz) meedrijft.
  stofwolk(x, y, z, vx = 0, vz = 0) {
    this.rook.add(x + (Math.random() - 0.5) * 0.8, y + 0.2 + Math.random() * 0.3, z + (Math.random() - 0.5) * 0.8,
      vx + (Math.random() - 0.5) * 0.8, -0.3 + (Math.random() - 0.5) * 0.3, vz + (Math.random() - 0.5) * 0.8,
      1 + Math.random() * 0.6, 0.6, 1.6, 0, 1);
  }

  // Licht schudden door een inslag verder weg (Meteorenregen): tot `bereik` blokken, hooguit `sterkte`.
  schudden(x, y, z, bereik = 40, sterkte = EFFECT.schudMeteoor) {
    const c = this.camera.position;
    const d = Math.hypot(c.x - x, c.y - y, c.z - z);
    // Wortel: ook op een flinke afstand voel je het nog (op de helft van het bereik ±70%). Vlakbij komt er een flinke
    // schok bij (f⁴): tot 2, dus 4× zo heftig als een gewone knal (de pagina schudt met schud²) en ±1,2 s lang.
    const f = Math.max(0, 1 - d / bereik);
    this.schud = Math.max(this.schud, (Math.sqrt(f) + EFFECT.schudDichtbij * f ** 4) * sterkte);
  }

  // alpha: hoe ver we tussen de vorige en de volgende ramp-tick zijn (0..1), voor vloeiend vallen.
  update(dt, alpha = 1) {
    if (!this.klaar) return;
    this.tornadoBeeld.update(dt, alpha, this);
    this.sfeerBeeld.update(dt, this.kwaliteit, this.world);
    if (this.paddo.mesh.visible) this.paddo.update(dt);
    if (this.golfBeeld.beeld || this.golfBeeld.vast.visible) this.golfBeeld.update(alpha, this.camera, this.world, this.kwaliteit);
    if (this.laserBeeld.beeld || this.laserBeeld.vast.visible) this.laserBeeld.update(dt, alpha);
    if (this.kettingBeeld.beeld || this.kettingBeeld.vast.visible) this.kettingBeeld.update(dt, alpha, this.camera);
    this.windBeeld.update(dt, this.camera.position);
    if (this.barriereBeeld.n || this.barriereBeeld.mesh.visible) this.barriereBeeld.update(dt);
    if (this.tntBlokken.lijst || this.tntBlokken.mesh.visible) this.tntBlokken.update(alpha);
    if (this.meteoorBlokken.lijst || this.meteoorBlokken.mesh.visible) this.meteoorBlokken.update(alpha, this.meteoorBlokken.lijst ? dt : 0, this);
    if (this.knal.n || this.knal.mesh.visible) this.knal.update(dt, 0);
    if (this.rook.n || this.rook.mesh.visible) this.rook.update(dt, 1.2);
    if (this.brok.n || this.brok.mesh.visible) this.brok.update(dt, this);
    if (this.vonk.n || this.vonk.mesh.visible) this.vonk.update(dt);
    if (this.spetter.n || this.spetter.mesh.visible) this.spetter.update(dt);
    if (this.straal.n || this.straal.mesh.visible) this.straal.update(dt);
    // Als laatste: de rest mag dit frame nog lichtvlekken en ringen toevoegen.
    if (this.gloed.n || this.gloed.mesh.visible) this.gloed.update(dt);
    if (this.ringen.n || this.ringen.mesh.visible) this.ringen.update(dt);
  }
}
