// Regen (voor Zuurregen, later ook andere weer-rampen): één mesh met een paar duizend strepen rond de camera,
// in één draw call. Alle beweging zit in de vertex shader (tijd + camerapositie), dus de CPU doet per frame niets:
// - elke streep heeft een vaste plek in een blok van 2B × H × 2B dat met de camera meeschuift (mod), zodat het
//   lijkt alsof de regen overal valt;
// - onder een dak valt geen regen: de shader leest de dakhoogte van de kolom (world.roof) uit een kleine texture
//   en knipt de streep daar af. Die texture wordt alleen opnieuw geüpload als de daken veranderen (hooguit 4× per s).
// Geen schaduw, niet in de diepte voor GTAO (userData.noAO), wel mist.

import * as THREE from '/vendor/three/three.module.js';

export const REGEN = {
  aantal: 5000,     // strepen
  half: 22,         // blokken: halve breedte van het blok rond de camera
  hoogte: 34,       // blokken: hoogte van het blok (de helft boven, de helft onder de camera)
  snelheid: 22,     // blokken per seconde
  lengte: 0.9,      // lengte van een streep
  breedte: 0.035,
  uploadElke: 250,  // ms: dakkaart hooguit zo vaak naar de videokaart
};

export class Regen {
  constructor(world) {
    this.world = world;
    const [sx, , sz] = world.size;
    this.roofData = new Float32Array(sx * sz);
    this.roofTex = new THREE.DataTexture(this.roofData, sx, sz, THREE.RedFormat, THREE.FloatType);
    this.roofTex.magFilter = this.roofTex.minFilter = THREE.NearestFilter;
    this.roofSeen = -1;
    this.lastUpload = 0;

    const n = REGEN.aantal;
    const seed = new Float32Array(n * 4 * 4), corner = new Float32Array(n * 4 * 2), idx = new Uint32Array(n * 6);
    let r = 12345;
    const rand = () => (r = (r * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < n; i++) {
      const s = [rand(), rand(), rand(), 0.85 + rand() * 0.3];
      for (let v = 0; v < 4; v++) {
        seed.set(s, (i * 4 + v) * 4);
        corner.set([v === 0 || v === 3 ? -0.5 : 0.5, v < 2 ? 0 : 1], (i * 4 + v) * 2);
      }
      idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 4 * 3), 3));   // niet gebruikt
    geo.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
    geo.setAttribute('corner', new THREE.BufferAttribute(corner, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));

    this.uniforms = {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uTime: { value: 0 },
      uRoof: { value: this.roofTex },
      uMap: { value: new THREE.Vector2(sx, sz) },
      uColor: { value: new THREE.Color(0x9ee86a) },
      uOpacity: { value: 0.55 },
      uBox: { value: new THREE.Vector3(REGEN.half, REGEN.hoogte, REGEN.snelheid) },
      uSize: { value: new THREE.Vector2(REGEN.breedte, REGEN.lengte) },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true, depthWrite: false, fog: true,
      vertexShader: `
attribute vec4 seed;
attribute vec2 corner;
uniform float uTime;
uniform sampler2D uRoof;
uniform vec2 uMap;
uniform vec3 uBox;
uniform vec2 uSize;
varying float vFade;
varying float vAlong;
#include <fog_pars_vertex>
void main() {
  float B = uBox.x, H = uBox.y;
  vec3 c = cameraPosition;
  vec3 w;
  w.x = c.x - B + mod(seed.x * 2.0 * B - (c.x - B), 2.0 * B);
  w.z = c.z - B + mod(seed.y * 2.0 * B - (c.z - B), 2.0 * B);
  float top = c.y + H * 0.5;
  float bottom = top - mod(seed.z * H + uTime * uBox.z * seed.w, H);
  // Dak: de streep stopt op de dakhoogte van zijn kolom (buiten de map is er geen dak).
  float roof = 0.0;
  ivec2 col = ivec2(floor(w.xz));
  if (col.x >= 0 && col.y >= 0 && float(col.x) < uMap.x && float(col.y) < uMap.y) roof = texelFetch(uRoof, col, 0).r;
  float y0 = max(bottom, roof);
  float y1 = bottom + uSize.y;
  vFade = 0.0;
  if (y1 <= y0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  w.y = mix(y0, y1, corner.y);
  // Breedte loodrecht op de kijkrichting (alleen om de verticale as draaien).
  vec2 d = w.xz - c.xz;
  float dist = length(d);
  vec2 side = dist > 0.001 ? vec2(-d.y, d.x) / dist : vec2(1.0, 0.0);
  w.xz += side * corner.x * uSize.x * (1.0 + dist * 0.04);
  vFade = 1.0 - smoothstep(B * 0.55, B * 0.95, dist);
  vAlong = corner.y;
  vec4 mvPosition = viewMatrix * vec4(w, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`,
      fragmentShader: `
uniform vec3 uColor;
uniform float uOpacity;
varying float vFade;
varying float vAlong;
#include <fog_pars_fragment>
void main() {
  float a = uOpacity * vFade * (0.35 + 0.65 * vAlong);
  if (a < 0.01) discard;
  gl_FragColor = vec4(uColor, a);
  #include <fog_fragment>
}`,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.userData.noAO = true;
    this.mesh.onBeforeRender = () => this.beforeRender();
  }

  beforeRender() {
    const now = performance.now();
    this.uniforms.uTime.value = now / 1000;
    const w = this.world;
    if (w.roofVersion !== this.roofSeen && now - this.lastUpload >= REGEN.uploadElke) {
      this.roofSeen = w.roofVersion;
      this.lastUpload = now;
      this.roofData.set(w.roof);
      this.roofTex.needsUpdate = true;
    }
  }

  setColor(hex, opacity) {
    this.uniforms.uColor.value.setHex(hex);
    if (opacity !== undefined) this.uniforms.uOpacity.value = opacity;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.roofTex.dispose();
  }
}
