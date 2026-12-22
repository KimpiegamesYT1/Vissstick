// Beeld van de Laserveger (rampen/laserveger.js): de zuilen, de balken en het gevulde veld dat laat zien waar je NIET mag zijn.
// Onderdeel van ctx.effecten (effecten.laser(beeld)).
//
// Laag en hoog verschillen in vorm, niet alleen in kleur: laag is één dikke balk met een veld tot op de vloer en pijlen
// omhoog, hoog is een dubbele, onderbroken balk met een veld erboven en pijlen omlaag. Jouw eigen balk is fel en schemert door
// muren heen; de balken op andere verdiepingen zijn dun en vaag. Vlak bij de camera wordt het veld doorzichtig, dus het vult
// nooit het scherm.
//
// Twee draw calls (gewoon en de doorschijn achter muren), vaste bovengrens, 0 als er geen laser is, geen allocaties per frame.

import * as THREE from '/vendor/three/three.module.js';
import { LASER, BALK } from './rampen/server/laserveger.js';

export const LASERBEELD = { max: 128, veldHoog: 0.95, veldAnder: 0.3, doorschijn: 0.6, zuil: 1.6, zuilBoven: 9 };

// Soort per blokje (oneven = hoog): 0/1 balk, 2/3 veld, 4/5 zuil, 6/7 kop van de zuil, 8/9 het gordijn tussen de zuilen.
const VERTEX = `
attribute vec4 aSoort;   // soort, sterkte, eigen (1) of ander (0), lengte langs de balk
varying vec3 vPlek;      // -0,5..0,5 in het blokje
varying vec4 vSoort;
varying vec3 vWereld;
varying float vLicht;
void main() {
  vPlek = position; vSoort = aSoort;
  vLicht = normal.y > 0.5 ? 1.0 : abs(normal.x) > 0.5 ? 0.8 : 0.68;
  vec4 w = instanceMatrix * vec4(position, 1.0);
  // De balken van andere verdiepingen worden op afstand nooit dunner dan een paar pixels. Je eigen balk blijft precies zo dik.
  if (aSoort.x < 1.5 && aSoort.z < 0.9) w.xyz += normalize(mat3(instanceMatrix) * vec3(0.0, position.yz)) * distance(w.xyz, cameraPosition) * 0.0012;
  vWereld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const frag = door => `
uniform float uTijd;
varying vec3 vPlek;
varying vec4 vSoort;
varying vec3 vWereld;
varying float vLicht;
void main() {
  float vVer = distance(vWereld, cameraPosition);   // per pixel: de blokjes zijn zo lang als de map
  float soort = floor(vSoort.x + 0.5), hoog = mod(soort, 2.0), a = vSoort.y;
  vec3 kleur = mix(vec3(1.0, 0.06, 0.02), vec3(0.05, 0.42, 1.0), hoog), c = kleur;
  float langs = vPlek.x * vSoort.w;
  if (soort < 1.5) {
    float kern = 1.0 - smoothstep(0.1, 0.5, abs(vPlek.y));
    c = mix(kleur, vec3(1.0, 0.92, 0.85), kern * 0.75);
    if (hoog > 0.5 && fract(langs * 0.7 - uTijd * 0.5) > 0.72) discard;   // onderbroken
  } else if (soort < 3.5) {
    // Driehoeken in trapjes van 1/6: omhoog bij laag, omlaag bij hoog. Het veld is het dichtst bij de balk.
    float v = vPlek.y + 0.5, naar = hoog > 0.5 ? 1.0 - v : v;
    float hoogte = floor(naar * 6.0) / 6.0, loop = fract(uTijd * 1.4);
    float pijl = step(abs(fract(langs / mix(1.0, 1.6, hoog)) - 0.5), 0.34 * (1.0 - hoogte)) * step(0.12, naar) * step(naar, 0.92);
    a *= (0.16 + 0.2 * naar + pijl * (0.38 + 0.2 * step(loop, 0.5)));
    c = mix(kleur, vec3(1.0), pijl * 0.45);
    a *= smoothstep(0.9, 3.2, vVer);
  } else if (soort > 7.5) {
    // Gordijn: van ver zie je de hele muur aankomen, van dichtbij (binnen 12 blokken) blijft alleen de balk over.
    float lijn = step(0.8, fract(vWereld.y * 0.5 + uTijd * (hoog > 0.5 ? 1.5 : -1.5)));
    a *= (0.07 + 0.1 * lijn) * smoothstep(12.0, 34.0, vVer);
  } else {
    // Zuil: donkere blokken met een lichtende naad die omhoog loopt.
    float rand = step(0.42, abs(fract(vWereld.y) - 0.5));
    float naad = step(abs(vPlek.x), 0.16) + step(abs(vPlek.z), 0.16);
    float puls = 0.55 + 0.45 * step(0.5, fract(vWereld.y * 0.125 - uTijd * 0.9));
    c = vec3(0.13, 0.14, 0.18) * vLicht * (1.0 - 0.3 * rand);
    c = mix(c, kleur * 1.1, min(1.0, naad) * puls);
    if (soort > 5.5) c = mix(kleur, vec3(1.0), 0.35) * vLicht;
    a = 1.0;
  }
  ${door ? `if (soort > 3.5) discard;
  a *= ${LASERBEELD.doorschijn.toFixed(2)} * vSoort.z * (0.35 + 0.65 * (1.0 - smoothstep(12.0, 45.0, vVer)));` : ''}
  if (a <= 0.01) discard;
  gl_FragColor = vec4(min(c, vec3(1.0)), min(a, 1.0));
}`;

export class Laserbeeld {
  constructor() {
    const max = LASERBEELD.max;
    this.beeld = null;   // { gebied, balken, lagen, eigen, laag, zichtbaar }, van de ramp (rampen/laserveger.js)
    this.n = 0; this.tijd = 0;
    const dyn = maat => new THREE.InstancedBufferAttribute(new Float32Array(max * maat), maat).setUsage(THREE.DynamicDrawUsage);
    this.plek = dyn(16); this.soort = dyn(4);
    const geo = new THREE.BoxGeometry(1, 1, 1);
    geo.setAttribute('aSoort', this.soort);
    this.uniforms = { uTijd: { value: 0 } };
    const maak = (door, order) => {
      const mat = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERTEX, fragmentShader: frag(door), transparent: true, depthWrite: false,
        ...(door && { depthFunc: THREE.GreaterDepth }) });
      const m = new THREE.InstancedMesh(geo, mat, max);
      m.instanceMatrix = this.plek; m.frustumCulled = false; m.renderOrder = order; m.count = 1; m.userData.noAO = true;
      return m;
    };
    this.vast = maak(false, 9); this.door = maak(true, 8);
    this.meshes = [this.vast, this.door];
  }

  // Een blokje met midden (x, y, z). lang loopt langs de balk: as 0 veegt langs x, dus de balk zelf ligt langs z.
  zet(as, x, y, z, lang, hoog, dik, soort, sterk, eigen) {
    if (this.n >= LASERBEELD.max) return;
    const o = this.n * 16, m = this.plek.array, k = this.n * 4, c = this.soort.array;
    m.fill(0, o, o + 16);
    if (as) { m[o] = lang; m[o + 10] = dik; } else { m[o + 2] = lang; m[o + 8] = -dik; }   // gedraaid: de plaatselijke x is altijd langs de balk
    m[o + 5] = hoog; m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
    c[k] = soort; c[k + 1] = sterk; c[k + 2] = eigen; c[k + 3] = lang;
    this.n++;
  }

  balk(b, p, vloer, laagte, sterk, eigen) {
    const g = this.beeld.gebied, van = (b.as ? g[0] : g[1]) - 2, tot = (b.as ? g[2] : g[3]) + 2, lang = tot - van, m = (van + tot) / 2;
    const x = b.as ? m : p, z = b.as ? p : m, L = LASER, dik = eigen ? L.dik : 0.06, laag = b.soort === BALK.laag;
    const y = vloer + (laag ? laagte : L.hoog);
    if (laag) {
      this.zet(b.as, x, y, z, lang, dik * 1.6, dik * 1.6, 0, sterk, eigen);
      if (eigen || b.veegt) this.zet(b.as, x, vloer + y / 2 - vloer / 2, z, lang, Math.max(0.05, y - vloer), 0.03, 2, sterk, eigen);
    } else {
      this.zet(b.as, x, y, z, lang, dik, dik, 1, sterk, eigen);
      this.zet(b.as, x, y + 0.24, z, lang, dik * 0.7, dik * 0.7, 1, sterk, eigen);
      if (eigen || b.veegt) this.zet(b.as, x, y + LASERBEELD.veldHoog / 2, z, lang, LASERBEELD.veldHoog, 0.03, 3, sterk, eigen);
    }
  }

  update(dt, alpha) {
    const d = this.beeld;
    this.n = 0;
    this.tijd = (this.tijd + dt) % 1000;
    this.uniforms.uTijd.value = this.tijd;
    if (d?.gebied && d.balken.length) {
      const g = d.gebied, K = LASERBEELD;
      // Eerst de eigen balken en de zuilen (belangrijkst), daarna de rest tot de bovengrens.
      for (const b of d.balken) {
        const p = b.van + (b.naar - b.van) * alpha, sterk = b.veegt ? 1 : 0.3 + 0.25 * Math.sin(this.tijd * 9);
        if (d.zichtbaar) this.balk(b, p, d.eigen, d.laag, sterk, 1);
        const hoog = g[5] + K.zuilBoven - g[4], op = Math.min(1, b.op * 2.5), h = hoog * op * op * (3 - 2 * op), y0 = g[4] - 6;
        if (h <= 0.1) continue;
        const midden = b.as ? (g[0] + g[2]) / 2 : (g[1] + g[3]) / 2;
        this.zet(b.as, b.as ? midden : p, y0 + (h + 6) / 2, b.as ? p : midden, (b.as ? g[2] - g[0] : g[3] - g[1]) + 4, h + 6, 0.03, 8 + b.soort, sterk, 0);
        for (const kant of [0, 1]) {
          const q = kant ? (b.as ? g[2] : g[3]) + 2 : (b.as ? g[0] : g[1]) - 2, x = b.as ? q : p, z = b.as ? p : q;
          this.zet(b.as, x, y0 + (h + 6) / 2, z, K.zuil, h + 6, K.zuil, 4 + b.soort, 1, 0);
          this.zet(b.as, x, y0 + h + 6.5, z, K.zuil * 1.35, 1, K.zuil * 1.35, 6 + b.soort, 1, 0);
        }
      }
      for (const b of d.balken) {
        const p = b.van + (b.naar - b.van) * alpha;
        for (const y of d.lagen) if (!d.zichtbaar || Math.abs(y - d.eigen) > LASER.laagApart) this.balk(b, p, y, LASER.laag, b.veegt ? 0.75 : 0.25, d.zichtbaar ? 0 : 0.5);
      }
    }
    const n = this.n;
    for (const m of this.meshes) { m.count = n; m.visible = n > 0; }
    if (n) for (const a of [this.plek, this.soort]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
  }
}
