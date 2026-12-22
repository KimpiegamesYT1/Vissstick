// Beeld van de Aardbeving (rampen/earthquake.js): de golf die door de grond rolt en de gevarenplek onder een plafond dat gaat
// vallen. Onderdeel van ctx.effecten (effecten.beving(beeld)).
//
// De golf tilt de blokken van de vloer even op. Dicht bij de camera op de vloer van jouw verdieping, verder weg op de daken.
// Een muur houdt hem niet tegen en verbergt hem ook niet: wat achter iets zit, schemert er oranje doorheen, zodat je hem binnen
// ook ziet aankomen. Twee draw calls (vloerblokken en de doorschijn) met vaste bovengrens, 0 als er geen golf is, geen
// allocaties per frame. Alleen beeld: de blokken zelf veranderen niet.

import * as THREE from '/vendor/three/three.module.js';

export const GOLFBEELD = {
  max: 1500,
  dichtbij: 24,        // blokken rond de camera: elke vloertegel, op jouw verdieping
  ver: 85,             // daarna losse blokken op de daken, tot hier
  breed: 3.2,          // blokken van de voorkant tot de achterkant van de golf
  hoog: 0.6, hoogVer: 1.6,
  doorschijn: 0.42,
};

const VERTEX = `
attribute vec4 aKleur;   // rgb, w = gloed (0..1)
varying vec4 vKleur;
varying float vLicht;
varying float vVer;
#include <fog_pars_vertex>
void main() {
  vKleur = aKleur;
  vLicht = normal.y > 0.5 ? 1.0 : abs(normal.x) > 0.5 ? 0.62 : 0.5;
  vec4 mvPosition = viewMatrix * instanceMatrix * vec4(position, 1.0);
  vVer = -mvPosition.z;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const FRAG = `
varying vec4 vKleur;
varying float vLicht;
#include <fog_pars_fragment>
void main() {
  gl_FragColor = vec4(mix(vKleur.rgb * vLicht, vec3(1.0, 0.5, 0.06) * (0.55 + 0.45 * vLicht), vKleur.w), 1.0);
  #include <fog_fragment>
}`;
const DOOR_FRAG = `
varying vec4 vKleur;
varying float vVer;
void main() {
  float a = ${GOLFBEELD.doorschijn.toFixed(2)} * (0.45 + 0.55 * vKleur.w) * (1.0 - smoothstep(14.0, 24.0, vVer));
  if (a <= 0.01) discard;
  gl_FragColor = vec4(1.0, 0.45, 0.05, a);
}`;

export class Bevinggolf {
  constructor() {
    const max = GOLFBEELD.max;
    this.beeld = null;   // { golven: [{ x, z, r, pr }], tegels: [{ x, y, z, mate }] }, van de ramp
    this.n = 0;
    const dyn = (maat) => new THREE.InstancedBufferAttribute(new Float32Array(max * maat), maat).setUsage(THREE.DynamicDrawUsage);
    this.plek = dyn(16);
    this.kleur = dyn(4);
    const blok = new THREE.BoxGeometry(1, 1, 1).translate(0, -0.5, 0);   // y = 0 is de bovenkant
    const vlak = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const maak = (geo, mat, order) => {
      geo.setAttribute('aKleur', this.kleur);
      const m = new THREE.InstancedMesh(geo, mat, max);
      m.instanceMatrix = this.plek;
      m.frustumCulled = false; m.renderOrder = order; m.count = 1;
      return m;
    };
    const uniforms = () => THREE.UniformsUtils.clone(THREE.UniformsLib.fog);
    this.vast = maak(blok, new THREE.ShaderMaterial({ uniforms: uniforms(), vertexShader: VERTEX, fragmentShader: FRAG, fog: true }), 0);
    this.door = maak(vlak, new THREE.ShaderMaterial({
      uniforms: uniforms(), vertexShader: VERTEX, fragmentShader: DOOR_FRAG, fog: true,
      transparent: true, depthWrite: false, depthFunc: THREE.GreaterDepth, side: THREE.DoubleSide,
    }), 8);
    this.door.userData.noAO = true;   // de blokken zelf wel in de AO-diepte: anders schijnt de schaduw van de vloer erdoorheen
    this.meshes = [this.vast, this.door];
    this.stempel = new Int32Array(0); this.nr = 0;
    this.wereld = null; this.dicht = null;
  }

  zet(x, y, z, b, dik, r, g, bl, gloed) {
    if (this.n >= GOLFBEELD.max) return;
    const o = this.n * 16, m = this.plek.array, k = this.n * 4, c = this.kleur.array;
    m.fill(0, o, o + 16);
    m[o] = b; m[o + 5] = dik; m[o + 10] = b; m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
    c[k] = r; c[k + 1] = g; c[k + 2] = bl; c[k + 3] = gloed;
    this.n++;
  }

  // Hoogte van de voeten op de vloer bij `voet` in deze kolom (iets erboven tot een stuk eronder), of -1.
  vloer(w, kol, voet) {
    const [sx, sy, sz] = w.size, laag = sx * sz, b = w.blocks, d = this.dicht;
    for (let y = Math.min(sy - 2, voet + 3); y >= Math.max(1, voet - 14); y--)
      if (d[b[(y - 1) * laag + kol]] && !d[b[y * laag + kol]]) return y;
    return -1;
  }

  update(alpha, camera, w, kwaliteit) {
    const beeld = this.beeld;
    this.n = 0;
    if (beeld && w && (beeld.golven.length || beeld.tegels.length)) {
      const [sx, , sz] = w.size;
      if (this.wereld !== w) {
        this.wereld = w;
        this.dicht = Uint8Array.from(w.info, b => !b.air && b.material?.vast ? 1 : 0);
        this.stempel = new Int32Array(sx * sz); this.nr = 0;
      }
      for (const t of beeld.tegels) this.zet(t.x + 0.5, t.y + 0.05, t.z + 0.5, 0.96, 0.05, 0.75, 0.08, 0.02, 0.15 + 0.35 * t.mate);
      for (const g of beeld.golven) this.golf(g.x, g.z, g.pr + (g.r - g.pr) * alpha, camera.position, w, kwaliteit);
    }
    const n = this.n;
    for (const m of this.meshes) { m.count = n; m.visible = n > 0; }
    if (n) for (const a of [this.plek, this.kleur]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
  }

  golf(gx, gz, R, cam, w, kwaliteit) {
    const G = GOLFBEELD, [sx, , sz] = w.size, nr = ++this.nr, st = this.stempel, voet = Math.floor(cam.y - 1.3);
    if (R < 0.3) return;
    const stappen = Math.ceil(R * 2 * Math.PI / 0.7), elke = kwaliteit < 0.5 ? 3 : 1, laag = sx * sz;
    for (let i = 0; i < stappen; i++) {
      const a = i / stappen * 2 * Math.PI, ca = Math.cos(a), sa = Math.sin(a);
      const ver = Math.hypot(gx + ca * R - cam.x, gz + sa * R - cam.z);
      if (ver > G.ver || (ver > G.dichtbij && i % elke)) continue;
      for (let u = ver > G.dichtbij ? 1.2 : -0.3; u < G.breed; u += ver > G.dichtbij ? 9 : 0.7) {
        const x = Math.floor(gx + ca * (R - u)), z = Math.floor(gz + sa * (R - u));
        if (x < 0 || z < 0 || x >= sx || z >= sz) continue;
        const kol = z * sx + x;
        if (st[kol] === nr) continue;
        st[kol] = nr;
        const f = (R - Math.hypot(x + 0.5 - gx, z + 0.5 - gz) + 0.7) / (G.breed + 0.7);
        if (f <= 0 || f >= 1) continue;
        let y = ver > G.dichtbij ? -1 : this.vloer(w, kol, voet);
        if (y < 1) y = w.roof[kol];
        if (y < 1) continue;
        const op = Math.sin(f * Math.PI) * (ver > G.dichtbij ? G.hoogVer : G.hoog);
        const c = w.info[w.blocks[(y - 1) * laag + kol]]?.color;
        // De voorkant gloeit het felst: daar moet je overheen springen. Onder je voeten minder fel (vult anders het beeld).
        this.zet(x + 0.5, y + op, z + 0.5, 0.97, 1, c?.r ?? 0.4, c?.g ?? 0.35, c?.b ?? 0.3, (f < 0.4 ? 0.62 : 0.62 - (f - 0.4) * 0.9) * Math.min(1, 0.4 + ver / 10));
      }
    }
  }
}
