// Het beeld van de Aambeeldregen: alle vallende aambeelden in één InstancedMesh (één draw call, geen als er geen zijn).
// effecten.js is van de pagina; dit bestand hangt zijn eigen mesh aan ctx.effecten.group (die zit in de scene).
// Vloeiend tussen de ramp-ticks: de positie komt uit px/py/pz (vorige tick) en x/y/z (nu), de voortgang tussen twee
// ticks wordt in onBeforeRender uit de klok gehaald (geen koppeling met de pagina nodig).

import * as THREE from '/vendor/three/three.module.js';

const VERTEX = `
attribute vec3 aKleur;
varying vec3 vKleur;
varying vec2 vUv;
varying float vShade;
#include <fog_pars_vertex>
void main() {
  vShade = normal.y > 0.5 ? 1.0 : normal.y < -0.5 ? 0.5 : abs(normal.x) > 0.5 ? 0.8 : 0.68;
  vKleur = aKleur;
  vUv = uv;
  vec4 mvPosition = viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const FRAG = `
uniform sampler2D uMap;
varying vec3 vKleur;
varying vec2 vUv;
varying float vShade;
#include <fog_pars_fragment>
void main() {
  gl_FragColor = vec4(texture2D(uMap, vUv).rgb * vKleur * vShade * 1.15, 1.0);
  #include <fog_fragment>
}`;

// 16x16 pixelruis in grijs (zoals een Minecraft-texture), met een lichte rand bovenaan.
function ruis() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 16;
  const g = cv.getContext('2d');
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const v = 0.78 + ((x * 7 + y * 13 + x * y * 3) % 5) * 0.05 - (y === 0 ? 0.12 : 0);
    const c = Math.round(255 * Math.min(1, v));
    g.fillStyle = `rgb(${c},${c},${c})`;
    g.fillRect(x, y, 1, 1);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Vorm van een Minecraft-aambeeld (pixels van 1/16): voet, smalle taille, hals en brede bovenkant, onderkant op y = 0,
// midden op x/z = 0. Vier boxen samengevoegd in één geometrie, met een kleur per box.
const DELEN = [
  { van: [2, 0, 2], tot: [14, 4, 14], kleur: [0.30, 0.30, 0.32] },    // voet
  { van: [4, 4, 3], tot: [12, 5, 13], kleur: [0.27, 0.27, 0.29] },    // taille
  { van: [6, 5, 4], tot: [10, 10, 12], kleur: [0.24, 0.24, 0.26] },   // hals
  { van: [0, 10, 3], tot: [16, 16, 13], kleur: [0.20, 0.20, 0.22] },  // bovenkant (het donkerst)
];
function aambeeldGeometrie() {
  const pos = [], nor = [], uv = [], kl = [];
  for (const d of DELEN) {
    const b = new THREE.BoxGeometry((d.tot[0] - d.van[0]) / 16, (d.tot[1] - d.van[1]) / 16, (d.tot[2] - d.van[2]) / 16).toNonIndexed();
    const cx = (d.van[0] + d.tot[0]) / 32 - 0.5, cy = (d.van[1] + d.tot[1]) / 32, cz = (d.van[2] + d.tot[2]) / 32 - 0.5;
    const p = b.attributes.position, n = b.attributes.normal, t = b.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i) + cx, p.getY(i) + cy, p.getZ(i) + cz);
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      uv.push(t.getX(i), t.getY(i));
      kl.push(...d.kleur);
    }
    b.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aKleur', new THREE.Float32BufferAttribute(kl, 3));
  return geo;
}

export class Aambeelden {
  // lijst: array met { x, y, z, px, py, pz, draai } (wordt door de ramp bijgehouden); tps: ticks per seconde.
  constructor(group, lijst, tps = 20, max = 64) {
    this.lijst = lijst; this.tps = tps; this.max = max;
    this.tik = performance.now();   // moment van de laatste ramp-tick
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uMap: { value: ruis() } },
      vertexShader: VERTEX, fragmentShader: FRAG, fog: true,
    });
    this.mesh = new THREE.InstancedMesh(aambeeldGeometrie(), mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.mesh.onBeforeRender = () => this.bijwerken();
    this.group = group;
    group.add(this.mesh);
  }

  // De ramp roept dit aan na elke tick.
  // Ook de zichtbaarheid hier: een verborgen mesh wordt niet getekend en roept dus onBeforeRender niet aan.
  nieuweTick() {
    this.tik = performance.now();
    const n = Math.min(this.lijst.length, this.max);
    this.mesh.count = n;
    this.mesh.visible = n > 0;
  }

  bijwerken() {
    const l = this.lijst, m = this.mesh.instanceMatrix.array;
    const n = Math.min(l.length, this.max);
    const a = Math.min(1, Math.max(0, (performance.now() - this.tik) * this.tps / 1000));
    for (let i = 0; i < n; i++) {
      const t = l[i], o = i * 16, c = t.draai ? 0 : 1, s = t.draai ? 1 : 0;   // 0 of een kwartslag om de hoogteas
      m[o] = c; m[o + 1] = 0; m[o + 2] = -s; m[o + 3] = 0;
      m[o + 4] = 0; m[o + 5] = 1; m[o + 6] = 0; m[o + 7] = 0;
      m[o + 8] = s; m[o + 9] = 0; m[o + 10] = c; m[o + 11] = 0;
      m[o + 12] = t.px + (t.x - t.px) * a; m[o + 13] = t.py + (t.y - t.py) * a; m[o + 14] = t.pz + (t.z - t.pz) * a; m[o + 15] = 1;
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (n) { this.mesh.instanceMatrix.clearUpdateRanges(); this.mesh.instanceMatrix.addUpdateRange(0, n * 16); this.mesh.instanceMatrix.needsUpdate = true; }
  }

  // Mesh uit de scene en geheugen vrij.
  weg() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.uniforms.uMap.value.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose?.();
  }
}
