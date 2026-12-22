// Extra effectpools voor ctx.effecten (zie effecten.js): gloed (additieve lichtvlekken), schokgolfringen, sfeerdeeltjes
// rond de camera en de paddenstoelwolk van de Atoombom. Alles instanced met een vaste bovengrens, 0 draw calls als het
// uit staat, geen lampen en niet in de diepte voor GTAO. Na het aanmaken geen allocaties per frame.
// Zicht gaat voor: gloed en wolken vervagen vlak bij de camera, niets vult het scherm.

import * as THREE from '/vendor/three/three.module.js';

const dyn = (n, maat) => new THREE.InstancedBufferAttribute(new Float32Array(n * maat), maat).setUsage(THREE.DynamicDrawUsage);

function basis(mesh, order) {
  mesh.frustumCulled = false;
  mesh.userData.noAO = true;
  mesh.renderOrder = order;
  return mesh;
}

function upload(attr, n) {
  attr.clearUpdateRanges(); attr.addUpdateRange(0, n * attr.itemSize); attr.needsUpdate = true;
}

// ---------- Gloed: lichtvlek die altijd naar de camera kijkt ----------
// Grootte hooguit de helft van de afstand (in het beeld dus begrensd) en uitgefaded als je er in staat.
const GLOED_VERTEX = `
attribute vec4 aKleur;
varying vec4 vKleur;
varying vec2 vUv;
void main() {
  vUv = uv * 2.0 - 1.0;
  float s = instanceMatrix[0].x;
  vec4 mv = viewMatrix * vec4(instanceMatrix[3].xyz, 1.0);
  float d = length(mv.xyz);
  vKleur = aKleur;
  vKleur.a *= smoothstep(0.15, 0.9, d / max(s, 0.01));
  mv.xy += position.xy * min(s, d * 0.6);
  gl_Position = projectionMatrix * mv;
}`;
const GLOED_FRAG = `
varying vec4 vKleur;
varying vec2 vUv;
void main() {
  float f = max(0.0, 1.0 - length(vUv));
  // Voorvermenigvuldigd: licht optellen en de achtergrond een beetje wegduwen, zodat je het ook tegen een lichte lucht ziet.
  float a = vKleur.a * smoothstep(0.0, 0.75, f);
  gl_FragColor = vec4(vKleur.rgb * a, a);
}`;

export class Gloed {
  constructor(max) {
    this.max = max;
    this.n = 0;
    const f = () => new Float32Array(max);
    this.d = { x: f(), y: f(), z: f(), age: f(), dur: f(), s0: f(), s1: f(), r: f(), g: f(), b: f(), a: f() };
    const geo = new THREE.PlaneGeometry(1, 1);
    this.kleur = dyn(max, 4);
    geo.setAttribute('aKleur', this.kleur);
    this.mesh = basis(new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({
      vertexShader: GLOED_VERTEX, fragmentShader: GLOED_FRAG, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, fog: false, toneMapped: false,
    }), max), 7);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 1;
    this.c = new THREE.Color();
  }

  // dur 0 = alleen dit frame (voor een gloed die aan iets vastzit, zoals de kop van een meteoor).
  add(x, y, z, s0, s1, dur, kleur, alpha = 1) {
    if (this.n >= this.max) return;
    const i = this.n++, d = this.d, c = this.c.setHex(kleur);
    d.x[i] = x; d.y[i] = y; d.z[i] = z; d.s0[i] = s0; d.s1[i] = s1; d.age[i] = 0; d.dur[i] = dur; d.a[i] = alpha;
    d.r[i] = c.r; d.g[i] = c.g; d.b[i] = c.b;
  }

  update(dt) {
    const d = this.d, m = this.mesh.instanceMatrix.array, k = this.kleur.array;
    let n = 0, weg = 0;   // n: wat blijft, weg: getekend maar niet bewaard (dur 0) komt achteraan
    const totaal = this.n;
    for (let i = 0; i < totaal; i++) {
      const eenmalig = d.dur[i] <= 0;
      const age = eenmalig ? 0 : d.age[i] + dt;
      if (!eenmalig && age >= d.dur[i]) continue;
      const t = eenmalig ? 0 : age / d.dur[i];
      const slot = n + weg, o = slot * 16;
      const s = d.s0[i] + (d.s1[i] - d.s0[i]) * t;
      m[o] = s; m[o + 1] = 0; m[o + 2] = 0; m[o + 3] = 0; m[o + 4] = 0; m[o + 5] = s; m[o + 6] = 0; m[o + 7] = 0;
      m[o + 8] = 0; m[o + 9] = 0; m[o + 10] = s; m[o + 11] = 0; m[o + 12] = d.x[i]; m[o + 13] = d.y[i]; m[o + 14] = d.z[i]; m[o + 15] = 1;
      k[slot * 4] = d.r[i]; k[slot * 4 + 1] = d.g[i]; k[slot * 4 + 2] = d.b[i]; k[slot * 4 + 3] = d.a[i] * (1 - t * t);
      if (eenmalig) { weg++; continue; }
      d.x[n] = d.x[i]; d.y[n] = d.y[i]; d.z[n] = d.z[i]; d.s0[n] = d.s0[i]; d.s1[n] = d.s1[i];
      d.age[n] = age; d.dur[n] = d.dur[i]; d.r[n] = d.r[i]; d.g[n] = d.g[i]; d.b[n] = d.b[i]; d.a[n] = d.a[i];
      n++;
    }
    this.n = n;
    const zichtbaar = n + weg;
    this.mesh.count = zichtbaar;
    this.mesh.visible = zichtbaar > 0;
    if (zichtbaar) { upload(this.mesh.instanceMatrix, zichtbaar); upload(this.kleur, zichtbaar); }
  }
}

// ---------- Schokgolfringen: een platte ring die snel uitdijt ----------
const RING_VERTEX = `
attribute vec4 aKleur;
varying vec4 vKleur;
varying vec2 vUv;
#include <fog_pars_vertex>
void main() {
  vUv = uv * 2.0 - 1.0;
  vKleur = aKleur;
  vec4 mvPosition = viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const RING_FRAG = `
varying vec4 vKleur;
varying vec2 vUv;
#include <fog_pars_fragment>
void main() {
  float d = length(vUv);
  float a = smoothstep(0.35, 0.9, d) * (1.0 - smoothstep(0.9, 1.0, d));
  if (a <= 0.001) discard;
  gl_FragColor = vec4(vKleur.rgb, vKleur.a * a);
  #include <fog_fragment>
}`;

export class Ringen {
  constructor(max) {
    this.max = max;
    this.n = 0;
    const f = () => new Float32Array(max);
    this.d = { x: f(), y: f(), z: f(), age: f(), dur: f(), s: f(), r: f(), g: f(), b: f(), a: f() };
    const geo = new THREE.PlaneGeometry(2, 2);
    geo.rotateX(-Math.PI / 2);
    this.kleur = dyn(max, 4);
    geo.setAttribute('aKleur', this.kleur);
    this.mesh = basis(new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      vertexShader: RING_VERTEX, fragmentShader: RING_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
    }), max), 6);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 1;
    this.c = new THREE.Color();
  }

  add(x, y, z, straal, dur, kleur, alpha) {
    if (this.n >= this.max) return;
    const i = this.n++, d = this.d, c = this.c.setHex(kleur);
    d.x[i] = x; d.y[i] = y; d.z[i] = z; d.s[i] = straal; d.age[i] = 0; d.dur[i] = dur; d.a[i] = alpha;
    d.r[i] = c.r; d.g[i] = c.g; d.b[i] = c.b;
  }

  update(dt) {
    const d = this.d, m = this.mesh.instanceMatrix.array, k = this.kleur.array;
    let n = 0;
    for (let i = 0; i < this.n; i++) {
      const age = d.age[i] + dt;
      if (age >= d.dur[i]) continue;
      d.x[n] = d.x[i]; d.y[n] = d.y[i]; d.z[n] = d.z[i]; d.s[n] = d.s[i]; d.age[n] = age; d.dur[n] = d.dur[i];
      d.r[n] = d.r[i]; d.g[n] = d.g[i]; d.b[n] = d.b[i]; d.a[n] = d.a[i];
      const t = age / d.dur[n], s = d.s[n] * (0.15 + 0.85 * (1 - (1 - t) * (1 - t) * (1 - t))), o = n * 16;
      m[o] = s; m[o + 1] = 0; m[o + 2] = 0; m[o + 3] = 0; m[o + 4] = 0; m[o + 5] = 1; m[o + 6] = 0; m[o + 7] = 0;
      m[o + 8] = 0; m[o + 9] = 0; m[o + 10] = s; m[o + 11] = 0; m[o + 12] = d.x[n]; m[o + 13] = d.y[n]; m[o + 14] = d.z[n]; m[o + 15] = 1;
      k[n * 4] = d.r[n]; k[n * 4 + 1] = d.g[n]; k[n * 4 + 2] = d.b[n]; k[n * 4 + 3] = d.a[n] * (1 - t);
      n++;
    }
    this.n = n;
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (n) { upload(this.mesh.instanceMatrix, n); upload(this.kleur, n); }
  }
}

// ---------- Sfeer: deeltjes om je heen, zodat je een ramp ook voelt als je niet naar de bron kijkt ----------
// Een kubus rond de camera; de deeltjes staan vast in de wereld en lopen rond. Alles in de vertex shader.
// kleur/kleur2, snel: snelheid (blokken/s), maat (blokken), streep: hoe langgerekt, gloei: additief.
export const SFEER = {
  sintel: { kleur: 0xff6a14, kleur2: 0xffc23a, snel: [0.7, 1.3, 0.3], maat: 0.09, streep: 1.3, alpha: 0.95, n: 220, gloei: true },
  as:     { kleur: 0x4a4644, kleur2: 0x8b8580, snel: [0.8, -1.2, 0.4], maat: 0.07, streep: 1, alpha: 0.75, n: 260, gloei: false },
  gruis:  { kleur: 0x5c4a36, kleur2: 0x9a8566, snel: [0, -6, 0], maat: 0.07, streep: 3, alpha: 0.85, n: 220, gloei: false },
  mot:    { kleur: 0x9a35e0, kleur2: 0xd58bff, snel: [0.3, 0.5, -0.2], maat: 0.1, streep: 1, alpha: 0.85, n: 150, gloei: true },
  wither: { kleur: 0x111114, kleur2: 0x3b3540, snel: [0.2, -0.6, 0.2], maat: 0.09, streep: 1.2, alpha: 0.7, n: 140, gloei: false },
  spat:   { kleur: 0xa8c8ff, kleur2: 0xffffff, snel: [3.2, -2.6, 1.1], maat: 0.09, streep: 3, alpha: 0.8, n: 260, gloei: false },
  hitte:  { kleur: 0xff4a00, kleur2: 0xff9a10, snel: [0.4, 2.2, 0.2], maat: 0.09, streep: 2, alpha: 0.95, n: 220, gloei: false },
  zweef:  { kleur: 0x6a3cff, kleur2: 0xb48cff, snel: [0, 3.2, 0], maat: 0.07, streep: 5, alpha: 0.9, n: 220, gloei: false },
  zweefblok: { kleur: 0x8a5cff, kleur2: 0xf0e8ff, snel: [0.1, 0.9, -0.1], maat: 0.2, streep: 0.5, alpha: 0.9, n: 90, gloei: false },
};
const SFEER_MAX = 260;
const SFEER_BOX = [30, 16, 30];
const SFEER_VERTEX = `
attribute vec4 aZaad;
uniform float uTime;
uniform vec3 uSnel;
uniform float uMaat;
uniform float uStreep;
uniform float uAlpha;
uniform sampler2D uDakKaart;   // per kolom de hoogte van het dak (world.roof)
uniform vec2 uMapMaat;
uniform float uDak;            // 1 = alleen onder de open lucht
varying float vA;
varying float vT;
varying vec2 vUv;
void main() {
  vUv = uv * 2.0 - 1.0;
  vec3 box = vec3(${SFEER_BOX.map(v => v.toFixed(1)).join(', ')});
  vec3 v = uSnel * (0.7 + 0.6 * aZaad.w);
  vec3 p = aZaad.xyz * box + v * uTime;
  p.x += sin(uTime * 1.3 + aZaad.w * 40.0) * 0.6;
  p.z += cos(uTime * 1.1 + aZaad.w * 23.0) * 0.6;
  p = mod(p - cameraPosition + box * 0.5, box) - box * 0.5;
  vec3 e = abs(p) / (box * 0.5);
  vA = uAlpha * (1.0 - smoothstep(0.7, 1.0, max(e.x, max(e.y, e.z)))) * smoothstep(2.0, 5.5, length(p));
  vT = fract(aZaad.w * 7.0);
  vec3 w = p + cameraPosition;
  if (uDak > 0.5 && w.x >= 0.0 && w.z >= 0.0 && w.x < uMapMaat.x && w.z < uMapMaat.y &&
      w.y < texture2D(uDakKaart, (floor(w.xz) + 0.5) / uMapMaat).r * 255.0) vA = 0.0;
  vec4 mv = viewMatrix * vec4(w, 1.0);
  vec2 r = (viewMatrix * vec4(v, 0.0)).xy;
  r = length(r) > 0.01 ? normalize(r) : vec2(0.0, 1.0);
  float s = uMaat * (0.6 + 0.8 * aZaad.w);
  mv.xy += r * position.y * s * uStreep * 2.0 + vec2(r.y, -r.x) * position.x * s * 2.0;
  gl_Position = projectionMatrix * mv;
}`;
const SFEER_FRAG = `
uniform vec3 uKleur;
uniform vec3 uKleur2;
varying float vA;
varying float vT;
varying vec2 vUv;
void main() {
  float a = vA * (1.0 - smoothstep(0.75, 1.0, max(abs(vUv.x), abs(vUv.y))));   // blokjes, zoals Minecraft
  if (a <= 0.01) discard;
  gl_FragColor = vec4(mix(uKleur, uKleur2, vT), a);
}`;

class SfeerLaag {
  constructor(zaad, gedeeld) {
    this.id = null; this.soort = null; this.nu = 0; this.doel = 0; this.rest = 0;
    this.uni = {
      uTime: { value: 0 }, uSnel: { value: new THREE.Vector3() }, uMaat: { value: 0.1 }, uStreep: { value: 1 }, uAlpha: { value: 0 },
      uKleur: { value: new THREE.Color() }, uKleur2: { value: new THREE.Color() }, uDak: { value: 1 }, ...gedeeld,
    };
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.setAttribute('aZaad', zaad);
    this.mesh = basis(new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({
      uniforms: this.uni, vertexShader: SFEER_VERTEX, fragmentShader: SFEER_FRAG, transparent: true, depthWrite: false,
      side: THREE.DoubleSide, fog: false, toneMapped: false,
    }), SFEER_MAX), 6.5);
    this.mesh.count = 1;
  }
}

export class Sfeer {
  constructor(lagen = 3) {
    const z = new Float32Array(SFEER_MAX * 4);
    for (let i = 0; i < z.length; i++) z[i] = Math.random();
    const zaad = new THREE.InstancedBufferAttribute(z, 4);
    const open = new THREE.DataTexture(new Uint8Array(1), 1, 1, THREE.RedFormat);
    open.needsUpdate = true;
    this.dak = { uDakKaart: { value: open }, uMapMaat: { value: new THREE.Vector2(1, 1) } };
    this.kaart = null; this.kaartTijd = 0;
    this.lagen = Array.from({ length: lagen }, () => new SfeerLaag(zaad, this.dak));
    this.meshes = this.lagen.map(l => l.mesh);
  }

  // id: wie erom vraagt (een ramp); soort: zie SFEER, null = uit; sterkte 0..1; duur in s (dan vanzelf uit).
  zet(id, soort, sterkte = 1, duur = Infinity) {
    let laag = this.lagen.find(l => l.id === id);
    const s = soort && SFEER[soort];
    if (!s || sterkte <= 0) { if (laag) laag.doel = 0; return; }
    if (!laag) laag = this.lagen.find(l => l.id === null);
    if (!laag) return;   // alle lagen bezet (meer dan drie rampen met sfeer): overslaan
    laag.id = id; laag.doel = Math.min(1, sterkte); laag.rest = duur;
    if (laag.soort === soort) return;
    laag.soort = soort;
    const u = laag.uni;
    u.uDak.value = soort === 'gruis' ? 0 : 1;   // gruis valt ook binnen van het plafond
    u.uSnel.value.set(...s.snel); u.uMaat.value = s.maat; u.uStreep.value = s.streep;
    u.uKleur.value.setHex(s.kleur); u.uKleur2.value.setHex(s.kleur2);
    laag.mesh.material.blending = s.gloei ? THREE.AdditiveBlending : THREE.NormalBlending;
  }

  // De dakhoogte per kolom als textuur (hooguit 2× per seconde bijgewerkt, buffer hergebruikt).
  dakKaart(world) {
    const roof = world?.roof;
    if (!roof) return;
    const [sx, , sz] = world.size;
    if (!this.kaart || this.kaart.image.width !== sx || this.kaart.image.height !== sz) {
      this.kaart?.dispose();
      this.kaart = new THREE.DataTexture(new Uint8Array(sx * sz), sx, sz, THREE.RedFormat);
      this.kaart.unpackAlignment = 1;
      this.dak.uDakKaart.value = this.kaart;
      this.dak.uMapMaat.value.set(sx, sz);
    }
    const d = this.kaart.image.data;
    for (let i = 0; i < d.length; i++) d[i] = Math.min(255, roof[i]);
    this.kaart.needsUpdate = true;
  }

  wis() {
    this.kaartTijd = 0;
    for (const l of this.lagen) { l.id = l.soort = null; l.nu = l.doel = 0; l.mesh.visible = false; }
  }

  update(dt, kwaliteit, world) {
    this.kaartTijd -= dt;
    if (this.kaartTijd <= 0 && this.lagen.some(l => l.id !== null)) { this.kaartTijd = 0.5; this.dakKaart(world); }
    for (const l of this.lagen) {
      if (l.id === null) { if (l.mesh.visible) l.mesh.visible = false; continue; }
      l.rest -= dt;
      if (l.rest <= 0) l.doel = 0;
      l.nu += (l.doel - l.nu) * Math.min(1, dt * 2);
      if (l.doel === 0 && l.nu < 0.02) { l.id = l.soort = null; l.nu = 0; l.mesh.visible = false; continue; }
      const s = SFEER[l.soort];
      l.uni.uTime.value += dt;
      l.uni.uAlpha.value = s.alpha * Math.min(1, l.nu * 1.5);
      l.mesh.count = Math.max(1, Math.round(s.n * kwaliteit * (0.35 + 0.65 * l.nu)));
      l.mesh.visible = true;
    }
  }
}

// ---------- Paddenstoelwolk (Atoombom) ----------
// Blokjes (Minecraft-stijl) die alleen op de videokaart bewegen: een voet en stofgolf die over de map rollen, een steel
// die opschiet en een gesloten, rollende hoed. Van geelwit via oranje en donkerrood naar grijs; na DUUR weg. De voet
// blijft binnen de map. Ondoorzichtig (alleen aan het eind en vlak bij de camera doorzichtig), dus geen sorteerfouten.
export const PADDENSTOEL = { max: 3200, duur: 18 };
const PADDO_VERTEX = `
attribute vec4 aZaad;    // x: hoek, y: plek in de doorsnede (gelijkmatig verdeeld), z, w: toeval
attribute float aDeel;   // 0..1: < 0.18 voet, < 0.40 steel, verder hoed
uniform float uT;
uniform vec3 uPos;
uniform vec2 uMaat;      // straal van de hoed, hoogte van de hoed
uniform vec2 uMap;       // grootte van de map (x, z)
uniform float uGrof;     // grotere blokjes als er minder zijn
varying vec3 vKleur;
varying float vA;
#include <fog_pars_vertex>
void main() {
  float R = uMaat.x, H = uMaat.y;
  float op = 1.0 - exp(-uT * 0.5);          // stijgen: na 3 s op ±78%
  float breed = 1.0 - exp(-uT * 0.65);
  float a = aZaad.x * 6.2832;
  vec3 c; float s; float heet;
  if (aDeel < 0.18) {
    float r = R * (0.25 + 1.35 * (1.0 - exp(-uT * 0.9))) * (0.55 + 0.5 * sqrt(aZaad.y));
    c = vec3(cos(a) * r, aZaad.z * aZaad.z * R * 0.15 * (1.3 - aZaad.y), sin(a) * r);
    s = R * (0.045 + 0.035 * aZaad.w);
    heet = exp(-uT * 0.8) * 0.8;
  } else if (aDeel < 0.40) {
    float f = aZaad.y;
    float r = R * 0.3 * (1.0 + 1.1 * pow(1.0 - f, 4.0) + 0.7 * pow(f, 5.0)) * (0.85 + 0.25 * aZaad.z);
    float b = a + uT * 0.5 + f * 2.0;
    c = vec3(cos(b) * r, f * H * op, sin(b) * r);
    s = R * (0.11 + 0.04 * aZaad.w);
    heet = exp(-uT * 0.27) * (0.95 - 0.35 * f);
  } else {
    // Doorsnede van boven-midden (0) over de rand naar onder-midden (1); de blokjes rollen erlangs.
    float p = fract(aZaad.y + uT * 0.035);
    float hoek = p * 3.14159;
    float bult = 1.0 + 0.13 * sin(a * 5.0 + 1.3) * sin(hoek * 5.0) + (aZaad.z - 0.5) * 0.14;
    float r = sin(hoek) * R * bult * (0.3 + 0.7 * breed);
    float y = cos(hoek) * R * (cos(hoek) > 0.0 ? 0.62 : 0.24) * bult * (0.4 + 0.6 * breed);
    c = vec3(cos(a) * r, H * op + y, sin(a) * r);
    s = R * (0.11 + 0.055 * aZaad.w);
    heet = exp(-uT * 0.24) * (p > 0.55 ? 1.0 : 0.35 + 0.65 * p);
  }
  float eind = smoothstep(0.7, 1.0, uT / ${PADDENSTOEL.duur.toFixed(1)});
  s *= smoothstep(0.0, 0.6, uT) * uGrof * (1.0 - 0.5 * eind);
  vec3 w = uPos + c;
  // Voet en stofgolf blijven op de map.
  if (aDeel < 0.18 && (w.x < 0.0 || w.z < 0.0 || w.x > uMap.x || w.z > uMap.y)) s = 0.0;
  w += position * s;
  float licht = normal.y > 0.5 ? 1.0 : normal.y < -0.5 ? 0.55 : abs(normal.x) > 0.5 ? 0.82 : 0.68;
  float h = heet + (aZaad.w - 0.5) * 0.3;
  vec3 grijs = mix(vec3(0.07, 0.055, 0.05), vec3(0.27, 0.24, 0.22), aZaad.z);
  vec3 k = mix(grijs, vec3(0.30, 0.055, 0.015), smoothstep(0.12, 0.34, h));
  k = mix(k, vec3(1.0, 0.27, 0.01), smoothstep(0.38, 0.6, h));
  k = mix(k, vec3(1.0, 0.72, 0.12), smoothstep(0.68, 0.88, h));
  // Gloeiende delen hebben weinig schaduw.
  vKleur = k * mix(licht, 1.0, smoothstep(0.4, 0.8, h));
  vec4 mvPosition = viewMatrix * vec4(w, 1.0);
  vA = (1.0 - eind) * smoothstep(2.0, 10.0, -mvPosition.z);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const PADDO_FRAG = `
varying vec3 vKleur;
varying float vA;
#include <fog_pars_fragment>
void main() {
  if (vA <= 0.02) discard;
  gl_FragColor = vec4(vKleur, vA);
  #include <fog_fragment>
}`;

export class Paddenstoel {
  constructor() {
    const max = PADDENSTOEL.max;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const zaad = new Float32Array(max * 4), deel = new Float32Array(max);
    const frac = v => v - Math.floor(v);
    for (let i = 0; i < max; i++) {
      // Eerst per deel oplopend tellen, zodat elk deel zelf gelijkmatig bedekt is (ook met minder blokjes).
      deel[i] = frac(i * 0.381966);
      zaad[i * 4] = frac(i * 0.618034); zaad[i * 4 + 1] = frac(i * 0.754878 + 0.1);
      zaad[i * 4 + 2] = Math.random(); zaad[i * 4 + 3] = Math.random();
    }
    geo.setAttribute('aZaad', new THREE.InstancedBufferAttribute(zaad, 4));
    geo.setAttribute('aDeel', new THREE.InstancedBufferAttribute(deel, 1));
    this.uni = {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uT: { value: 0 }, uPos: { value: new THREE.Vector3() }, uMaat: { value: new THREE.Vector2(20, 50) },
      uMap: { value: new THREE.Vector2(128, 128) }, uGrof: { value: 1 },
    };
    this.mesh = basis(new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({
      uniforms: this.uni, vertexShader: PADDO_VERTEX, fragmentShader: PADDO_FRAG, transparent: true, depthWrite: true, fog: false,
    }), max), 3);
    this.mesh.count = 1;
    this.t = Infinity;
  }

  start(x, y, z, straal, hoogte, kwaliteit, mapX, mapZ) {
    const q = Math.max(0.45, kwaliteit);
    this.t = 0;
    this.uni.uT.value = 0;
    this.uni.uPos.value.set(x, y, z);
    this.uni.uMaat.value.set(straal, hoogte);
    this.uni.uMap.value.set(mapX, mapZ);
    this.uni.uGrof.value = 1 / Math.sqrt(q);
    this.mesh.count = Math.round(PADDENSTOEL.max * q);
    this.mesh.visible = true;
  }

  wis() { this.t = Infinity; this.mesh.visible = false; }

  update(dt) {
    this.t += dt;
    if (this.t >= PADDENSTOEL.duur) { this.mesh.visible = false; return; }
    this.uni.uT.value = this.t;
    this.mesh.visible = true;
  }
}
