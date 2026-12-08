// Effecten voor rampen (ctx.effecten): nu de vuurbal en rookwolk van een explosie, en het schudden van de camera.
//
// Zuinig: alle vuurballen samen zijn één InstancedMesh, alle rookwolken ook: hooguit 2 draw calls, hoeveel
// explosies er ook tegelijk zijn, en 0 als er niets is (dan staan ze onzichtbaar). Geen lampen, geen schaduw,
// niet in de diepte voor GTAO. De CPU schrijft per frame alleen een positie, grootte en leeftijd per bol.
// De shaders worden bij het laden al gecompileerd (zie de pagina), zodat de eerste knal niet hapert.

import * as THREE from '/vendor/three/three.module.js';

export const EFFECT = {
  maxVuur: 24,
  maxRook: 160,
  vuurDuur: 0.55,   // s
  rookDuur: [2, 3.2],
  rookPerKnal: 12,
  schudAfstand: 7,  // × de straal: verder weg schudt het niet meer
};

const VERTEX = `
attribute float aLife;
attribute float aSeed;
varying float vLife;
varying float vUp;
varying float vFace;   // 1 = naar de camera gericht, 0 = rand
#include <fog_pars_vertex>
void main() {
  vec3 p = position;
  // Bobbelig in plaats van een gladde bol.
  float n = sin(p.x * 5.0 + aSeed * 6.3) * sin(p.y * 4.0 + aSeed * 3.1) * sin(p.z * 5.0 + aSeed * 1.7);
  p *= 1.0 + 0.22 * n;
  vLife = aLife;
  vUp = normal.y * 0.5 + 0.5;
  vFace = abs(normalize(normalMatrix * normal).z);
  vec4 mvPosition = viewMatrix * modelMatrix * instanceMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const VUUR_FRAG = `
varying float vLife;
varying float vUp;
varying float vFace;
void main() {
  // Fel (boven 1, zodat het na de tone mapping nog gloeit): wit-geel, dan oranje, dan donkerrood en weg.
  // Het midden is het heetst, de rand roder en doorzichtiger.
  vec3 hot = vec3(2.6, 2.2, 1.2), mid = vec3(2.2, 0.7, 0.08), end = vec3(0.5, 0.08, 0.02);
  float t = clamp(vLife + (1.0 - vFace) * 0.45, 0.0, 1.0);
  vec3 c = t < 0.3 ? mix(hot, mid, t / 0.3) : mix(mid, end, (t - 0.3) / 0.7);
  float a = clamp(1.3 * (1.0 - vLife * vLife), 0.0, 1.0) * smoothstep(0.0, 0.45, vFace);
  gl_FragColor = vec4(c * (0.8 + 0.35 * vUp), a);
}`;

const ROOK_FRAG = `
varying float vLife;
varying float vUp;
varying float vFace;
#include <fog_pars_fragment>
void main() {
  // Eerst donker en roetig, daarna lichter grijs; boven lichter dan onder.
  vec3 c = mix(vec3(0.11, 0.10, 0.09), vec3(0.36, 0.35, 0.34), smoothstep(0.05, 0.6, vLife)) * (0.65 + 0.5 * vUp);
  float a = 0.9 * (1.0 - vLife * vLife) * smoothstep(0.0, 0.1, vLife) * smoothstep(0.0, 0.55, vFace);
  gl_FragColor = vec4(c, a);
  #include <fog_fragment>
}`;

// Een groep bollen in één InstancedMesh, met per bol een eigen leeftijd.
class Bollen {
  constructor(max, material, geo) {
    this.max = max;
    this.n = 0;
    // Per bol: positie, snelheid, leeftijd, duur, grootte begin/eind.
    this.d = { x: new Float32Array(max), y: new Float32Array(max), z: new Float32Array(max),
      vx: new Float32Array(max), vy: new Float32Array(max), vz: new Float32Array(max),
      age: new Float32Array(max), dur: new Float32Array(max), s0: new Float32Array(max), s1: new Float32Array(max), seed: new Float32Array(max) };
    const g = geo.clone();
    this.life = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    this.seed = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aLife', this.life);
    g.setAttribute('aSeed', this.seed);
    this.mesh = new THREE.InstancedMesh(g, material, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.userData.noAO = true;
    this.mesh.count = 0;
  }

  add(x, y, z, vx, vy, vz, dur, s0, s1) {
    if (this.n >= this.max) return;   // vol: deze bol overslaan
    const i = this.n++, d = this.d;
    d.x[i] = x; d.y[i] = y; d.z[i] = z; d.vx[i] = vx; d.vy[i] = vy; d.vz[i] = vz;
    d.age[i] = 0; d.dur[i] = dur; d.s0[i] = s0; d.s1[i] = s1; d.seed[i] = Math.random();
  }

  update(dt, rise) {
    const d = this.d, m = this.mesh.instanceMatrix.array, life = this.life.array, seed = this.seed.array;
    let n = 0;
    for (let i = 0; i < this.n; i++) {
      const age = d.age[i] + dt;
      if (age >= d.dur[i]) continue;   // op: valt weg (de rest schuift op)
      const t = age / d.dur[i];
      const drag = Math.exp(-dt * 3);
      const vx = d.vx[i] * drag, vy = d.vy[i] * drag + rise * dt, vz = d.vz[i] * drag;
      const x = d.x[i] + vx * dt, y = d.y[i] + vy * dt, z = d.z[i] + vz * dt;
      // Compact houden: bol i naar plek n.
      d.x[n] = x; d.y[n] = y; d.z[n] = z; d.vx[n] = vx; d.vy[n] = vy; d.vz[n] = vz;
      d.age[n] = age; d.dur[n] = d.dur[i]; d.s0[n] = d.s0[i]; d.s1[n] = d.s1[i]; d.seed[n] = d.seed[i];
      const s = d.s0[n] + (d.s1[n] - d.s0[n]) * (1 - (1 - t) * (1 - t) * (1 - t));   // snel groot, dan rustig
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
    }
  }
}

export class Effecten {
  constructor(camera) {
    this.camera = camera;
    this.group = new THREE.Group();
    const geo = new THREE.IcosahedronGeometry(1, 2);
    const vuur = new THREE.ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: VUUR_FRAG,
      transparent: true, depthWrite: false, fog: false,
    });
    const rook = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      vertexShader: VERTEX, fragmentShader: ROOK_FRAG,
      transparent: true, depthWrite: false, fog: true,
    });
    this.vuur = new Bollen(EFFECT.maxVuur, vuur, geo);
    this.rook = new Bollen(EFFECT.maxRook, rook, geo);
    this.vuur.mesh.renderOrder = 5;
    this.rook.mesh.renderOrder = 4;
    // Zichtbaar tot de pagina de shaders gecompileerd heeft; de eerste update verbergt ze.
    this.vuur.mesh.count = this.rook.mesh.count = 1;
    this.group.add(this.rook.mesh, this.vuur.mesh);
    geo.dispose();
    this.schud = 0;   // 0..1, de pagina laat de camera ermee schudden en dooft het zelf uit
    this.klaar = false;   // de pagina zet dit op true als de shaders gecompileerd zijn; tot dan niets verbergen
  }

  // Vuurbal + rookwolk in (x, y, z), en schudden naar de afstand tot de camera.
  explosie(x, y, z, straal = 3) {
    const r = straal;
    this.vuur.add(x, y, z, 0, 0, 0, EFFECT.vuurDuur, r * 0.35, r * 1.05);
    for (let k = 0; k < 2; k++) {
      const a = Math.random() * Math.PI * 2;
      this.vuur.add(x + Math.cos(a) * r * 0.35, y + r * 0.15, z + Math.sin(a) * r * 0.35, 0, 0, 0, EFFECT.vuurDuur * 0.8, r * 0.2, r * 0.6);
    }
    for (let k = 0; k < EFFECT.rookPerKnal; k++) {
      const a = Math.random() * Math.PI * 2, e = Math.random() * 0.9 + 0.1;
      const ux = Math.cos(a) * Math.sqrt(1 - e * e), uz = Math.sin(a) * Math.sqrt(1 - e * e);
      const sp = r * (1.4 + Math.random() * 1.6);
      const dur = EFFECT.rookDuur[0] + Math.random() * (EFFECT.rookDuur[1] - EFFECT.rookDuur[0]);
      this.rook.add(x + ux * r * 0.3, y + e * r * 0.3, z + uz * r * 0.3, ux * sp, e * sp * 0.6, uz * sp, dur, r * 0.3, r * (0.55 + Math.random() * 0.35));
    }
    const c = this.camera.position;
    const d = Math.hypot(c.x - x, c.y - y, c.z - z);
    this.schud = Math.max(this.schud, Math.min(1, 1.15 - d / (r * EFFECT.schudAfstand)) * Math.min(1, r / 3));
  }

  update(dt) {
    if (!this.klaar) return;
    if (this.vuur.n || this.vuur.mesh.visible) this.vuur.update(dt, 0);
    if (this.rook.n || this.rook.mesh.visible) this.rook.update(dt, 1.6);
  }
}
