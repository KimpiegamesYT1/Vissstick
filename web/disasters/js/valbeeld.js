// Vallende blokken: het BEELD (alleen in de browser). De logica (wat valt, waar het landt, het neerzetten) draait als
// server-deel in js/valblokken.js; dit bestand luistert naar die berichten (ctx.luister('valblokken', …)), rekent de
// val met dezelfde stap() na en tekent alle blokken in één InstancedMesh met de textures uit de atlas van de wereld
// (boven/zijkant/onder per blok, zoals in de chunks). Een blok dat hier al landt, blijft op die plek hangen tot de
// server zegt dat het geland is (dan komt het echte blok via de blokwijziging).

import * as THREE from '/vendor/three/three.module.js';
import { stap, VALBLOK } from './valblokken.js';

const VERTEX = `
attribute vec4 aTop;
attribute vec4 aZij;
attribute vec4 aOnder;
attribute vec3 aKTop;
attribute vec3 aKZij;
attribute vec3 aKOnder;
varying vec2 vUv;
varying vec3 vKleur;
varying float vShade;
#include <fog_pars_vertex>
void main() {
  bool boven = normal.y > 0.5, onder = normal.y < -0.5;
  vec4 r = boven ? aTop : onder ? aOnder : aZij;
  vKleur = boven ? aKTop : onder ? aKOnder : aKZij;
  vUv = r.xy + uv * r.zw;
  vShade = boven ? 1.0 : onder ? 0.5 : abs(normal.x) > 0.5 ? 0.8 : 0.68;
  vec4 mvPosition = viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const FRAG = `
uniform sampler2D uMap;
varying vec2 vUv;
varying vec3 vKleur;
varying float vShade;
#include <fog_pars_fragment>
void main() {
  gl_FragColor = vec4(texture2D(uMap, vUv).rgb * vKleur * vShade, 1.0);
  #include <fog_fragment>
}`;

export class ValBeeld {
  // ctx: rampen.ctx (voor ctx.luister); effecten: voor de groep in de scene en de kruimels bij het landen.
  constructor(world, effecten, ctx) {
    this.world = world;
    this.effecten = effecten;
    this.lijst = [];
    this.acc = 0;
    this.tps = ctx?.tps || 20;
    const max = this.max = VALBLOK.max;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    geo.translate(0, 0.5, 0);   // onderkant op y = 0 (zoals t.y in de logica)
    const at = n => new THREE.InstancedBufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage);
    this.attr = { aTop: at(4), aZij: at(4), aOnder: at(4), aKTop: at(3), aKZij: at(3), aKOnder: at(3) };
    for (const [k, a] of Object.entries(this.attr)) geo.setAttribute(k, a);
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uMap: { value: world.atlas.texture } },
      vertexShader: VERTEX, fragmentShader: FRAG, fog: true,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.userData.noAO = true;
    this.mesh.count = 0;
    this.mesh.visible = false;
    effecten?.group.add(this.mesh);
    ctx?.luister?.('valblokken', b => this.ontvang(b));
  }

  get aantal() { return this.lijst.length; }

  ontvang(b) {
    if (!b) return;
    if (b.toestand) { this.lijst.length = 0; b = b.toestand; }
    const n = b.n;
    if (Array.isArray(n)) {
      for (let i = 0; i + 7 < n.length; i += 8) {
        if (this.lijst.length >= this.max) break;
        const t = { nr: n[i], x: n[i + 1], y: n[i + 2], z: n[i + 3], vx: n[i + 4], vy: n[i + 5], vz: n[i + 6], blok: n[i + 7], y0: n[i + 2],
          px: 0, py: 0, pz: 0, land: 0, lx: 0, ly: 0, lz: 0, hang: 0, rx: (Math.random() - 0.5) * 0.3, rz: (Math.random() - 0.5) * 0.3 };
        if (!this.world.info[t.blok]) continue;
        // De server deed in dezelfde tick al één stap: wij ook, dan lopen we gelijk.
        if (!b.toestand) stap(t, this.world, this.world.isSolidFull);
        t.px = t.x; t.py = t.y; t.pz = t.z;
        this.lijst.push(t);
      }
    }
    if (Array.isArray(b.l) && b.l.length) {
      const weg = new Set(b.l);
      let j = 0;
      for (const t of this.lijst) {
        if (weg.has(t.nr)) { this.klink(t); this.effecten?.kruimels?.(Math.floor(t.x), Math.floor(t.y) - 1, Math.floor(t.z), 3); continue; }
        this.lijst[j++] = t;
      }
      this.lijst.length = j;
    }
    this.vulKenmerken();
  }

  /** De dreun bij het landen, één keer per blok (hier geland of door de server gemeld, wat het eerst komt). */
  klink(t) { if (!t.geklonken) { t.geklonken = true; this.effecten?.klank?.landt?.(this.world, t.blok, t.x, t.y, t.z, t.y0 - t.y); } }

  // Textuur en kleur per instantie (alleen als de lijst verandert).
  vulKenmerken() {
    const a = this.attr, info = this.world.info;
    const n = Math.min(this.lijst.length, this.max);
    for (let i = 0; i < n; i++) {
      const fd = info[this.lijst[i].blok].faceData;
      if (!fd) continue;
      const zet = (attr, kattr, f) => {
        attr.array.set([f.u0, f.v0, f.du, f.dv], i * 4);
        kattr.array.set([f.r, f.g, f.b], i * 3);
      };
      zet(a.aTop, a.aKTop, fd[2]); zet(a.aZij, a.aKZij, fd[0]); zet(a.aOnder, a.aKOnder, fd[3]);
    }
    for (const k in a) { a[k].clearUpdateRanges(); a[k].addUpdateRange(0, n * a[k].itemSize); a[k].needsUpdate = true; }
  }

  // Elke frame: in vaste ticks (zoals de server) vallen, en tekenen tussen twee ticks in.
  update(dt) {
    const l = this.lijst;
    if (!l.length) { if (this.mesh.visible) { this.mesh.visible = false; this.mesh.count = 0; } return; }
    const w = this.world, solid = w.isSolidFull;
    this.acc += Math.min(dt, 0.25);
    const tik = 1 / this.tps;
    let weg = false;
    while (this.acc >= tik) {
      this.acc -= tik;
      for (const t of l) {
        if (t.land) { t.px = t.x; t.py = t.y; t.pz = t.z; if (++t.hang > this.tps * 2) weg = t.weg = true; continue; }
        stap(t, w, solid);
        if (t.land) this.klink(t);
        if (t.y < -20) weg = t.weg = true;
      }
    }
    if (weg) { let j = 0; for (const t of l) if (!t.weg) l[j++] = t; l.length = j; this.vulKenmerken(); }
    const a = this.acc / tik, m = this.mesh.instanceMatrix.array, n = Math.min(l.length, this.max);
    for (let i = 0; i < n; i++) {
      const t = l[i], o = i * 16;
      // Een klein beetje kantelen tijdens de vlucht (niet tollen: het blijft een blok dat valt).
      const k = t.land ? 0 : 1, cx = Math.cos(t.rx * k), sx = Math.sin(t.rx * k), cz = Math.cos(t.rz * k), sz = Math.sin(t.rz * k);
      m[o] = cz; m[o + 1] = sz; m[o + 2] = 0; m[o + 3] = 0;
      m[o + 4] = -sz * cx; m[o + 5] = cz * cx; m[o + 6] = sx; m[o + 7] = 0;
      m[o + 8] = sz * sx; m[o + 9] = -cz * sx; m[o + 10] = cx; m[o + 11] = 0;
      m[o + 12] = t.px + (t.x - t.px) * a; m[o + 13] = t.py + (t.y - t.py) * a; m[o + 14] = t.pz + (t.z - t.pz) * a; m[o + 15] = 1;
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (n) { this.mesh.instanceMatrix.clearUpdateRanges(); this.mesh.instanceMatrix.addUpdateRange(0, n * 16); this.mesh.instanceMatrix.needsUpdate = true; }
  }

  dispose() {
    this.lijst.length = 0;
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
