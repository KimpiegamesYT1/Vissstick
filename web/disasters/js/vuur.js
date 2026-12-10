// Vuur dat zich verspreidt (gedeeld, ctx.vuur): het BEELD in de browser. Zie docs/disasters/plan-meteoren.md.
//
// De logica (aansteken, verspreiden, opbranden, blussen) zit in js/vuurlogica.js en draait als server-deel: online op de
// server, in de oefenmodus hier (via de rampen die vuur maken, met sctx.naloop). Deze klasse houdt alleen bij WELKE
// blokken branden, uit de berichten van dat deel (ctx.luister('vuur', …): aan/uit/weg, zie vuurlogica.js; voor wie later
// binnenkomt via ontvang() van de ramp: zetAlles). Hij verandert nooit zelf blokken en tikt de logica niet.
// Wat hier gebeurt:
// - vlammen tekenen (één InstancedMesh, één draw call, 0 instanties en onzichtbaar zonder vuur; de shader laat zijn eigen
//   vuurtextuur opstijgen), rookjes, vonken en kruimels vlak voordat een opgebrand blok weggaat. Geen lampen.
// - de eigen speler: wie in de vlammen staat gaat in brand (player.ontsteek) en krijgt 1 hart per seconde.
// - vuur uitslaan met een klik (straal van 5 blokken uit het oog): het blok gaat als { vuurUit: blokindex } via
//   ctx.naarServer naar de rampen die het vuur aanstaken; dat deel controleert de afstand en blust (vuurOntvang).
//
// Zuinig: alles in vooraf gealloceerde typed arrays (hooguit VUUR.max brandende blokken), geen allocaties in het gewone pad
// van tick().

import * as THREE from '/vendor/three/three.module.js';
import { VUUR, vuurVan } from './vuurlogica.js';

export { VUUR };

const VERTEX = `
attribute float aSeed;
varying vec2 vUv;
varying float vSeed;
void main() {
  vUv = uv;
  vSeed = aSeed;
  vec4 voet = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  // Van ver iets groter (om de voet), zodat een flinke brand over de map te zien blijft.
  float k = 1.0 + 0.9 * clamp((distance(voet.xyz, cameraPosition) - 24.0) / 70.0, 0.0, 1.0);
  wp.xyz = voet.xyz + (wp.xyz - voet.xyz) * k;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

// Pixelvlammen: een ruistexture (16x16) schuift omhoog; waar de ruis plus de hoogte boven een drempel komt, is er vlam.
// Onderin vol, naar boven steeds meer tongen, bovenin niets. Kleur van rood (rand) naar geel (kern), zoals Minecraft.
const FRAG = `
uniform sampler2D uMap;
uniform float uTime;
varying vec2 vUv;
varying float vSeed;
void main() {
  float v = vUv.y, u = vUv.x;
  float stap = floor(uTime * 9.0 + vSeed * 16.0) / 16.0;
  float n = texture2D(uMap, vec2(u + floor(vSeed * 16.0) / 16.0, v - stap)).r;
  float e = abs(u - 0.5) * 2.0;
  float val = n * 0.8 + (1.0 - v) * 0.9 - e * e * 0.45;
  if (val < 0.8) discard;
  float t = val - 0.8;
  vec3 c = t > 0.55 ? vec3(1.0, 0.95, 0.55) : t > 0.32 ? vec3(1.0, 0.74, 0.12) : t > 0.12 ? vec3(1.0, 0.45, 0.04) : vec3(0.82, 0.14, 0.02);
  gl_FragColor = vec4(c * 1.15, 1.0);
}`;

// 16x16 ruis: grove waarden (4x4 raster, zacht) plus pixelruis, zodat er blokkerige tongen ontstaan.
function ruisTexture() {
  const data = new Uint8Array(16 * 16 * 4);
  let s = 12345;
  const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const g = new Float32Array(16);
  for (let i = 0; i < 16; i++) g[i] = rnd();
  const smooth = t => t * t * (3 - 2 * t);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const gx = x / 4, gy = y / 4, x0 = Math.floor(gx), y0 = Math.floor(gy), fx = smooth(gx - x0), fy = smooth(gy - y0);
    const a = g[(y0 & 3) * 4 + (x0 & 3)], b = g[(y0 & 3) * 4 + ((x0 + 1) & 3)], c = g[((y0 + 1) & 3) * 4 + (x0 & 3)], d = g[((y0 + 1) & 3) * 4 + ((x0 + 1) & 3)];
    const v = Math.min(1, Math.max(0, (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy + (rnd() - 0.5) * 0.45));
    const o = (y * 16 + x) * 4;
    data[o] = data[o + 1] = data[o + 2] = Math.round(v * 255); data[o + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, 16, 16, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

// Twee gekruiste (diagonale) vlakken van 1 breed en 1 hoog, voet op y = 0, midden op x/z = 0.
function vlamGeometrie() {
  const geo = new THREE.BufferGeometry();
  const h = 0.5;
  geo.setAttribute('position', new THREE.Float32BufferAttribute([
    -h, 0, -h, h, 0, h, h, 1, h, -h, 1, -h,
    h, 0, -h, -h, 0, h, -h, 1, h, h, 1, -h], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1], 2));
  geo.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  return geo;
}

export class Vuur {
  // ctx: rampen.ctx (voor ctx.luister, ctx.naarServer en ctx.online).
  constructor(world, effecten, ctx = null) {
    this.world = world;
    this.effecten = effecten;
    this.aantal = 0;
    const M = VUUR.max;
    this.n = 0;
    this.bx = new Int16Array(M); this.by = new Int16Array(M); this.bz = new Int16Array(M);
    this.idx = new Int32Array(M);              // blokindex in world.blocks
    this.oorzaak = new Uint8Array(M);          // index in this.oorzaken
    this.seed = new Float32Array(M);
    this.oorzaken = [];
    const [sx, sy, sz] = world.size;
    this.sx = sx; this.sy = sy; this.sz = sz;
    this.slot = new Uint16Array(sx * sy * sz); // blokindex -> slot + 1 (0 = brandt niet)
    this.vast = Uint8Array.from(world.info, b => b.material?.vast ? 1 : 0);

    this.kliksVorig = -1;
    this.schadeTeller = 0;
    this.rookRest = 0; this.vonkRest = 0;
    this.ctx = ctx;
    // { toestand } = alles wat nu brandt (laatkomer, ook als de ramp al uit is); anders aan/uit/weg.
    ctx?.luister?.('vuur', b => (b?.toestand ? this.zetAlles(b.toestand) : this.ontvang(b)));

    // Beeld.
    this.t = 0;
    this.herbouwTijd = 0;
    this.vuil = true;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: ruisTexture() }, uTime: { value: 0 } },
      vertexShader: VERTEX, fragmentShader: FRAG,
      side: THREE.DoubleSide, toneMapped: false,
    });
    const geo = vlamGeometrie();
    this.seedAttr = new THREE.InstancedBufferAttribute(new Float32Array(M), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aSeed', this.seedAttr);
    this.mesh = new THREE.InstancedMesh(geo, this.mat, M);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.userData.noAO = true;
    this.mesh.renderOrder = 6;
    // Tot de pagina de shaders gecompileerd heeft (effecten.klaar) blijft er één (onzichtbaar kleine) instantie staan.
    this.mesh.instanceMatrix.array.fill(0);
    this.mesh.count = 1;
    this.mesh.visible = true;
    if (effecten?.group) effecten.group.add(this.mesh);
  }

  // De wereld gaat weg (nieuwe ronde/map): het vlambeeld uit de scène halen. Anders blijft de oude InstancedMesh met de
  // brandende blokken van de vorige map staan (die wordt niet meer getikt) en zie je op de verse map overal vuur.
  dispose() {
    this.n = 0; this.aantal = 0;
    this.mesh.removeFromParent();
    this.mesh.dispose();
    this.mesh.geometry.dispose();
    this.mat.dispose();
    this.mat.uniforms.uMap.value?.dispose();
  }

  // ---------- Wat brandt (van het server-deel) ----------

  oorzaakIndex(o) {
    let i = this.oorzaken.indexOf(o);
    if (i < 0) { if (this.oorzaken.length < 255) { this.oorzaken.push(o); i = this.oorzaken.length - 1; } else i = 255; }
    return i;
  }

  aan(i, oi) {
    if (this.n >= VUUR.max || !(i >= 0 && i < this.slot.length) || this.slot[i]) return;
    if (!this.n) this.kliksVorig = this.ctx?.player?.()?.kliks ?? -1;   // oudere kliks tellen niet
    const s = this.n++, sxz = this.sx * this.sz;
    const y = (i / sxz) | 0, rest = i - y * sxz, z = (rest / this.sx) | 0;
    this.bx[s] = rest - z * this.sx; this.by[s] = y; this.bz[s] = z; this.idx[s] = i;
    this.oorzaak[s] = oi; this.seed[s] = Math.random();
    this.slot[i] = s + 1;
    this.aantal = this.n;
    this.vuil = true;
  }

  // Blok i brandt niet meer (het laatste slot schuift erin).
  uit(i) {
    const s1 = i >= 0 && i < this.slot.length ? this.slot[i] : 0;
    if (!s1) return;
    const s = s1 - 1, last = --this.n;
    this.slot[i] = 0;
    if (s !== last) {
      this.bx[s] = this.bx[last]; this.by[s] = this.by[last]; this.bz[s] = this.bz[last];
      this.idx[s] = this.idx[last]; this.oorzaak[s] = this.oorzaak[last]; this.seed[s] = this.seed[last];
      this.slot[this.idx[s]] = s + 1;
    }
    this.aantal = this.n;
    this.vuil = true;
  }

  // Bericht van de vuurlogica: { aan: { oorzaak: [i, …] }, uit: [i, …], weg: [i, …] }.
  ontvang(b) {
    if (!b) return;
    if (b.aan) for (const o in b.aan) {
      const oi = this.oorzaakIndex(o), l = b.aan[o];
      if (Array.isArray(l)) for (let k = 0; k < l.length; k++) this.aan(l[k], oi);
    }
    if (Array.isArray(b.uit)) for (let k = 0; k < b.uit.length; k++) this.uit(b.uit[k]);
    if (Array.isArray(b.weg)) {
      const fx = this.effecten, sxz = this.sx * this.sz;
      for (let k = 0; k < b.weg.length; k++) {
        const i = b.weg[k];
        this.uit(i);
        // Kruimels vlak voor het weghalen (het blok staat er nog: de blokken komen na dit bericht).
        if (fx && i >= 0 && i < this.slot.length) {
          const y = (i / sxz) | 0, rest = i - y * sxz, z = (rest / this.sx) | 0;
          fx.kruimels(rest - z * this.sx, y, z, VUUR.kruimels);
        }
      }
    }
  }

  // Alles wat brandt in één keer (toestand voor wie later binnenkomt of herlaadt): { oorzaak: [i, …] }.
  zetAlles(t) {
    this.wis();
    if (t && typeof t === 'object') this.ontvang({ aan: t });
  }

  brandt(x, y, z) {
    if (x < 0 || y < 0 || z < 0 || x >= this.sx || y >= this.sy || z >= this.sz) return false;
    return this.slot[(y * this.sz + z) * this.sx + x] !== 0;
  }

  wis() {
    for (let s = 0; s < this.n; s++) this.slot[this.idx[s]] = 0;
    this.n = 0; this.aantal = 0; this.vuil = true;
    this.kliksVorig = -1; this.schadeTeller = 0;
  }

  // ---------- Tikken (20/s, alleen de eigen speler en het beeld) ----------

  tick(ctx) {
    this.ctx = ctx;
    const p = ctx.player?.();
    // Klik: vuur uitslaan (ook de teller bijhouden als er niets brandt).
    if (p) {
      if (this.kliksVorig < 0) this.kliksVorig = p.kliks;
      else if (p.kliks > this.kliksVorig) { this.kliksVorig = p.kliks; if (this.n && !p.dead) this.uitslaan(ctx, p); }
    }
    if (!this.n) { if (this.schadeTeller > 0) this.schadeTeller--; return; }
    if (p && !p.dead) this.speler(p);
    else if (this.schadeTeller > 0) this.schadeTeller--;
    this.effectjes();
  }

  // Straal uit het oog van de speler (DDA, bereik blokken): het eerste brandende blok of vaste blok. Een brandend blok
  // gaat naar het server-deel van de rampen die het vuur aanstaken; dat blust het (en stuurt `uit` naar iedereen).
  uitslaan(ctx, p) {
    const yaw = p.invoer?.yaw ?? 0, pitch = p.pitch ?? 0, cp = Math.cos(pitch);
    const dx = -Math.sin(yaw) * cp, dy = Math.sin(pitch), dz = -Math.cos(yaw) * cp;
    const ox = p.pos.x, oy = p.pos.y + (p.sneaking ? 1.27 : 1.62), oz = p.pos.z;
    let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
    const sX = dx > 0 ? 1 : -1, sY = dy > 0 ? 1 : -1, sZ = dz > 0 ? 1 : -1;
    const tdX = dx ? Math.abs(1 / dx) : Infinity, tdY = dy ? Math.abs(1 / dy) : Infinity, tdZ = dz ? Math.abs(1 / dz) : Infinity;
    let tX = dx ? ((dx > 0 ? x + 1 - ox : ox - x) * tdX) : Infinity;
    let tY = dy ? ((dy > 0 ? y + 1 - oy : oy - y) * tdY) : Infinity;
    let tZ = dz ? ((dz > 0 ? z + 1 - oz : oz - z) * tdZ) : Infinity;
    const blocks = this.world.blocks;
    for (;;) {
      if (x >= 0 && y >= 0 && z >= 0 && x < this.sx && y < this.sy && z < this.sz) {
        const i = (y * this.sz + z) * this.sx + x;
        if (this.slot[i]) { this.blus(ctx, i); return true; }
        if (this.vast[blocks[i]]) return false;
      }
      let t;
      if (tX <= tY && tX <= tZ) { t = tX; x += sX; tX += tdX; }
      else if (tY <= tZ) { t = tY; y += sY; tY += tdY; }
      else { t = tZ; z += sZ; tZ += tdZ; }
      if (t > VUUR.bereik) return false;
    }
  }

  // Blok i blussen: naar het server-deel van elke ramp die hier vuur aanstak (de oorzaak is de id van de ramp; een ramp
  // die niet meer aan staat negeert het). Oefenmodus zonder actieve ramp: rechtstreeks in de vuurlogica hier.
  blus(ctx, i) {
    for (let k = 0; k < this.oorzaken.length; k++) ctx.naarServer?.(this.oorzaken[k], { vuurUit: i });
    if (!ctx.online) { const v = vuurVan(this.world); if (v?.slot[i]) v.sla(i); }
  }

  // Speler in de vlammen: de vlamcel is de lucht (niet-vaste cel) boven of naast een brandend blok (of het blok zelf als het niet vast is).
  speler(p) {
    if (this.schadeTeller > 0) this.schadeTeller--;
    if (p.inLiquid) return;
    const px = p.pos.x, py = p.pos.y, pz = p.pos.z, h = 0.3;
    const x0 = px - h, x1 = px + h, y0 = py, y1 = py + 1.8, z0 = pz - h, z1 = pz + h;
    const blocks = this.world.blocks, vast = this.vast, sx = this.sx, sy = this.sy, sz = this.sz;
    for (let s = 0; s < this.n; s++) {
      const x = this.bx[s], y = this.by[s], z = this.bz[s];
      if (x1 < x - 1 || x0 > x + 2 || z1 < z - 1 || z0 > z + 2 || y1 < y - 1 || y0 > y + 2) continue;
      // Cellen: het blok zelf (als niet vast), boven, en de vier zijden.
      for (let c = 0; c < 6; c++) {
        let cx = x, cy = y, cz = z;
        if (c === 1) cy++; else if (c === 2) cx--; else if (c === 3) cx++; else if (c === 4) cz--; else if (c === 5) cz++;
        if (x1 <= cx || x0 >= cx + 1 || y1 <= cy || y0 >= cy + 1 || z1 <= cz || z0 >= cz + 1) continue;
        if (c > 0 && (cx < 0 || cy < 0 || cz < 0 || cx >= sx || cy >= sy || cz >= sz || vast[blocks[(cy * sz + cz) * sx + cx]])) continue;
        if (c === 0 && vast[blocks[this.idx[s]]]) continue;
        const o = this.oorzaken[this.oorzaak[s]];
        p.ontsteek(VUUR.speler.brand, o);
        if (this.schadeTeller <= 0) { this.schadeTeller = VUUR.speler.elke; p.damage(VUUR.speler.schade, o); }
        return;
      }
    }
  }

  // Af en toe een rookje en een vonk (samen hooguit ±6 per tick).
  effectjes() {
    const fx = this.effecten;
    if (!fx) return;
    const n = this.n;
    this.rookRest = Math.min(VUUR.rookMax, this.rookRest + n * VUUR.rook);
    this.vonkRest = Math.min(VUUR.vonkMax, this.vonkRest + n * VUUR.vonk);
    while (this.rookRest >= 1) {
      this.rookRest--;
      const s = (Math.random() * n) | 0;
      fx.rookje(this.bx[s] + 0.5, this.by[s] + 1.1, this.bz[s] + 0.5);
    }
    while (this.vonkRest >= 1) {
      this.vonkRest--;
      const s = (Math.random() * n) | 0;
      fx.vonken?.(this.bx[s] + 0.5, this.by[s] + 1, this.bz[s] + 0.5, 1, 0xff9a2a);
    }
  }

  // ---------- Beeld ----------

  // Per brandend blok één vlam: boven op het blok als daar niets dekt, anders tegen een open zijkant.
  herbouw() {
    const w = this.world, blocks = w.blocks, occ = w.occ, sx = this.sx, sy = this.sy, sz = this.sz;
    const m = this.mesh.instanceMatrix.array, sd = this.seedAttr.array;
    for (let s = 0; s < this.n; s++) {
      const x = this.bx[s], y = this.by[s], z = this.bz[s], i = this.idx[s], r = this.seed[s];
      let px = x + 0.5, py = y + 1 - 0.02, pz = z + 0.5;
      const sh = 1.15 + 0.35 * r;
      if (y + 1 < sy && occ[blocks[i + sx * sz]]) {   // boven dicht: een open zijkant zoeken, te beginnen bij een willekeurige
        const start = (r * 4) | 0;
        for (let k = 0; k < 4; k++) {
          const d = (start + k) & 3, ddx = d === 0 ? -1 : d === 1 ? 1 : 0, ddz = d === 2 ? -1 : d === 3 ? 1 : 0;
          const nx = x + ddx, nz = z + ddz;
          if (nx < 0 || nz < 0 || nx >= sx || nz >= sz) continue;
          if (!occ[blocks[(y * sz + nz) * sx + nx]]) { px = x + 0.5 + ddx * 0.65; pz = z + 0.5 + ddz * 0.65; py = y; break; }
        }
      }
      const o = s * 16;
      m[o] = 1.0; m[o + 1] = 0; m[o + 2] = 0; m[o + 3] = 0;
      m[o + 4] = 0; m[o + 5] = sh; m[o + 6] = 0; m[o + 7] = 0;
      m[o + 8] = 0; m[o + 9] = 0; m[o + 10] = 1.0; m[o + 11] = 0;
      m[o + 12] = px; m[o + 13] = py; m[o + 14] = pz; m[o + 15] = 1;
      sd[s] = r;
    }
    const im = this.mesh.instanceMatrix;
    im.clearUpdateRanges(); im.addUpdateRange(0, this.n * 16); im.needsUpdate = true;
    this.seedAttr.clearUpdateRanges(); this.seedAttr.addUpdateRange(0, this.n); this.seedAttr.needsUpdate = true;
    this.vuil = false;
    this.herbouwTijd = 0;
  }

  update(dt) {
    const m = this.mesh;
    if (this.effecten && !this.effecten.klaar) return;   // shaders worden nog gecompileerd: de ene instantie blijft staan
    if (!this.n) {
      if (m.visible || m.count) { m.visible = false; m.count = 0; }
      return;
    }
    this.t = (this.t + dt) % 1000;
    this.mat.uniforms.uTime.value = this.t;
    this.herbouwTijd += dt;
    if (this.vuil || this.herbouwTijd > 0.5) this.herbouw();
    m.count = this.n;
    m.visible = true;
  }
}
