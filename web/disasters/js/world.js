// Blokkenwereld voor Three.js: houdt de blokken bij en bouwt per chunk (16³) meshes
// met alleen de zichtbare vlakken, textures uit de atlas en ambient occlusion in de hoeken.
// Veranderen er blokken (applyChanges), dan worden alleen het licht eromheen en de betrokken chunks opnieuw berekend.

import * as THREE from '/vendor/three/three.module.js';
import { shapeBoxes } from './shapes.js';
import { createAtlas } from './atlas.js';
import { CUTOUT, lightProps, computeLight, lightRegion, relight } from './light.js';

export const CHUNK = 16;
const SETTLE = 150, MAX_WAIT = 1500;   // ms, zie update()
// Soorten meshes die schaduw werpen. Planten niet (dunne kruisjes geven streepjes); bladeren laten gevlekt licht door.
const SHADOW_KINDS = ['opaque', 'cutout', 'leaves', 'glow'];

// Per richting: normaal + 4 hoeken (tegen de klok in, van buiten gezien: linksonder, rechtsonder, rechtsboven, linksboven).
const FACES = [
  { n: [1, 0, 0], c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
  { n: [-1, 0, 0], c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { n: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [0, 0, 1], c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { n: [0, 0, -1], c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
];
for (const f of FACES) {
  const axis = (a, b) => [0, 1, 2].find(i => a[i] !== b[i]);
  f.axis = f.n.findIndex(v => v !== 0);
  f.ra = axis(f.c[0], f.c[1]); f.rs = f.c[1][f.ra] - f.c[0][f.ra];
  f.ua = axis(f.c[0], f.c[3]); f.us = f.c[3][f.ua] - f.c[0][f.ua];
  f.kind = f.n[1] > 0 ? 'top' : f.n[1] < 0 ? 'bottom' : 'side';
}
const AO_LEVELS = [0.3, 0.52, 0.76, 1];
// Vaste schaduw per kant (zoals in Minecraft): geeft blokranden diepte, ook waar geen zon komt.
const FACE_SHADE = [0.8, 0.8, 1, 0.6, 0.9, 0.9];
const LAMP_TINT = new THREE.Color(1.0, 0.82, 0.6);

// Helderheid uit daglicht (0..15) en lamplicht (0..15). Binnen iets donkerder dan buiten, maar altijd goed te zien.
function lightColor(sky, lamp, glow) {
  if (glow) return new THREE.Color(1, 1, 1);
  const s = 0.5 + 0.5 * Math.pow(sky / 15, 1.4);
  const l = Math.pow(lamp / 15, 1.8) * 1.5;
  return new THREE.Color(
    Math.max(s, l * LAMP_TINT.r),
    Math.max(s, l * LAMP_TINT.g),
    Math.max(s, l * LAMP_TINT.b),
  );
}
const WHITE = new THREE.Color(1, 1, 1);

// Water: Lambert (dus zon, schaduw en mist zoals de rest) met daarbovenop
// - kleine bewegende rimpels, berekend uit de wereldpositie (geen texture, dus geen naden in de atlas),
// - weerkaatsing van de lucht als je er schuin op kijkt (fresnel) en een glans van de zon,
//   allebei alleen waar daglicht komt (wdata.y), zodat water binnen niet gaat glimmen,
// - doorzichtigheid per hoek (wdata.x): ondiep water helderder, zijkanten bijna doorzichtig.
function waterMaterial(uniforms) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec2 wdata;
varying vec2 vWData;
varying vec3 vWPos;
varying vec3 vWNrm;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vWData = wdata;
vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vWNrm = normal;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uSky;
varying vec2 vWData;
varying vec3 vWPos;
varying vec3 vWNrm;
// Hoogte van de rimpels op een punt (een paar golven door elkaar), plus de helling ervan.
vec3 ripples(vec2 p) {
  float t = uTime;
  vec2 d1 = vec2(0.8, 0.6), d2 = vec2(-0.5, 0.85), d3 = vec2(0.95, -0.3);
  float a1 = dot(p, d1) * 2.3 + t * 1.4, a2 = dot(p, d2) * 3.1 - t * 1.1, a3 = dot(p, d3) * 5.7 + t * 2.2;
  float h = sin(a1) * 0.5 + sin(a2) * 0.35 + sin(a3) * 0.15;
  vec2 g = d1 * cos(a1) * 1.15 + d2 * cos(a2) * 1.08 + d3 * cos(a3) * 0.85;
  return vec3(h, g);
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
bool wTop = abs(vWNrm.y) > 0.5;
vec3 wr = ripples(wTop ? vWPos.xz : vec2(vWPos.x + vWPos.z, vWPos.y * 0.6 + uTime * 0.8));
diffuseColor.rgb *= 0.93 + 0.07 * wr.x;
diffuseColor.a = vWData.x;`)
      .replace('#include <opaque_fragment>', `{
  float sky = vWData.y * vWData.y;
  vec3 V = normalize(cameraPosition - vWPos);
  vec3 N = normalize(vWNrm);
  if (wTop) N = normalize(vec3(-wr.y * 0.06, 1.0, -wr.z * 0.06)) * sign(vWNrm.y);
  if (!gl_FrontFacing) N = -N;
  float fres = 0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  if (wTop && gl_FrontFacing) {
    outgoingLight = mix(outgoingLight, uSky * mix(0.55, 1.0, sky), fres * mix(0.35, 0.8, sky));
    diffuseColor.a = mix(diffuseColor.a, 0.95, fres * 0.6);
    float spec = pow(max(dot(N, normalize(uSunDir + V)), 0.0), 180.0) * sky;
    outgoingLight += vec3(1.0, 0.95, 0.82) * spec * 1.6;
    diffuseColor.a = max(diffuseColor.a, spec);
  }
}
#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'vissstick-water';
  return mat;
}

export class VoxelWorld {
  constructor({ header, blocks }) {
    this.header = header;
    this.size = header.size;
    this.blocks = blocks;
    this.group = new THREE.Group();
    this.chunks = new Map();
    // Chunks die opnieuw gebouwd moeten worden: key -> { first, last } (wanneer voor het eerst / laatst gemarkeerd).
    this.dirty = new Map();
    this.shadowSig = new Map();   // key -> handtekening van de vormen die schaduw werpen
    this.shadowDirty = false;     // is er iets veranderd dat schaduw werpt? (zie takeShadowDirty)
    this.version = 0;   // telt op bij elke verandering van de wereld
    this.atlas = createAtlas();

    const mats = header.materials;
    this.info = header.palette.map(([matId, color, shape, tex], i) => {
      const m = mats[matId] || {};
      const boxes = shapeBoxes(shape);
      const full = shape === 'vol';
      const kind = i === 0 ? null
        : m.vloeibaar && matId !== 15 ? 'water'
          : m.lichtgevend ? 'glow'
            : shape === 'plant' ? 'plant'
              : tex === 'bladeren' ? 'leaves'
                : CUTOUT.has(tex) ? 'cutout'
              : m.doorzichtig ? 'glass' : 'opaque';
      return {
        air: i === 0,
        material: m,
        color: new THREE.Color().setHex(color),
        shape, boxes, full,
        plant: shape === 'plant',
        kind,
        faces: { top: this.atlas.faceTex(tex, 'top'), side: this.atlas.faceTex(tex, 'side'), bottom: this.atlas.faceTex(tex, 'bottom') },
        // Dekt een buurvlak volledig af (dan hoeft dat vlak niet getekend te worden)?
        occludes: i !== 0 && full && kind === 'opaque' && !!m.vast,
        ...lightProps(mats, header.palette[i], i),
        water: kind === 'water',
        solidFull: i !== 0 && full && !!m.vast,
      };
    });

    const map = this.atlas.texture;
    // Tijd, zonrichting en luchtkleur voor het water (de pagina zet ze elke frame).
    this.waterUniforms = {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSky: { value: new THREE.Color(0xa9cdea) },
    };
    this.materials = {
      opaque: new THREE.MeshLambertMaterial({ map, vertexColors: true }),
      cutout: new THREE.MeshLambertMaterial({ map, vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide }),
      // forceSinglePass: anders tekent three.js doorzichtig + dubbelzijdig in twee passes en zoekt het per mesh,
      // per frame twee keer het shaderprogramma opnieuw op (material.needsUpdate). Dat kostte veel fps zodra er
      // veel chunks met water of glas in beeld zijn (bijv. tijdens een overstroming).
      glass: new THREE.MeshLambertMaterial({ map, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }),
      water: waterMaterial(this.waterUniforms),
      glow: new THREE.MeshBasicMaterial({ map, vertexColors: true }),
    };
    this.materials.plant = this.materials.cutout;
    this.materials.leaves = this.materials.cutout;
    this.leafDepth = leafDepthMaterial(map);

    this.computeLight();

    this.chunkCount = this.size.map(s => Math.ceil(s / CHUNK));
    for (let cy = 0; cy < this.chunkCount[1]; cy++)
      for (let cz = 0; cz < this.chunkCount[2]; cz++)
        for (let cx = 0; cx < this.chunkCount[0]; cx++) this.dirty.set(this.chunkKey(cx, cy, cz), { first: -Infinity, last: -Infinity });
  }

  inside(x, y, z) {
    return x >= 0 && y >= 0 && z >= 0 && x < this.size[0] && y < this.size[1] && z < this.size[2];
  }

  getBlock(x, y, z) {
    if (!this.inside(x, y, z)) return 0;
    return this.blocks[(y * this.size[2] + z) * this.size[0] + x];
  }

  setBlock(x, y, z, value) {
    return this.applyChanges([[x, y, z, value]]);
  }

  // Zet een lijst blokken neer of haalt ze weg: [[x, y, z, blok], ...] (blok 0 = lucht).
  // Alleen rampen veranderen de wereld (spelers slopen zelf niets).
  // Daarna wordt het licht rond de veranderingen opnieuw berekend en worden alleen de chunks
  // waar een blok of het licht veranderde (plus de buren bij een rand) opnieuw gebouwd, verspreid over de frames (update).
  // Geeft het gebied terug dat veranderde ({x0..z1}), of null als er niets veranderde.
  // settle: zoveel ms wachten met herbouwen na de laatste wijziging in een chunk (zie update); een ramp die
  // in veel kleine stappen werkt (overstroming) kiest langer, zodat elke chunk maar één keer opnieuw gebouwd wordt.
  applyChanges(changes, { settle = SETTLE } = {}) {
    const [sx, , sz] = this.size;
    const box = { x0: Infinity, y0: Infinity, z0: Infinity, x1: -1, y1: -1, z1: -1 };
    const touched = [];
    for (const [x, y, z, value] of changes) {
      if (!this.inside(x, y, z) || !this.info[value]) continue;
      const i = (y * sz + z) * sx + x;
      if (this.blocks[i] === value) continue;
      this.blocks[i] = value;
      touched.push(i);
      if (x < box.x0) box.x0 = x; if (x > box.x1) box.x1 = x;
      if (y < box.y0) box.y0 = y; if (y > box.y1) box.y1 = y;
      if (z < box.z0) box.z0 = z; if (z > box.z1) box.z1 = z;
    }
    if (!touched.length) return null;
    const lit = relight(this.size, this.blocks, this.info, this.sky, this.lamp, lightRegion(this.size, box));
    for (const i of touched) this.markAround(i, settle);
    for (const i of lit) this.markAround(i, settle);
    this.version++;
    return box;
  }

  // Markeert de chunk(s) van blok i en van zijn buren (vlakken, AO en licht van een hoek kijken één blok verder).
  markAround(i, settle = SETTLE) {
    const [sx, , sz] = this.size;
    const x = i % sx, z = Math.floor(i / sx) % sz, y = Math.floor(i / (sx * sz));
    const [nx, ny, nz] = this.chunkCount;
    const now = performance.now();
    const cxa = Math.max(0, Math.floor((x - 1) / CHUNK)), cxb = Math.min(nx - 1, Math.floor((x + 1) / CHUNK));
    const cya = Math.max(0, Math.floor((y - 1) / CHUNK)), cyb = Math.min(ny - 1, Math.floor((y + 1) / CHUNK));
    const cza = Math.max(0, Math.floor((z - 1) / CHUNK)), czb = Math.min(nz - 1, Math.floor((z + 1) / CHUNK));
    for (let cy = cya; cy <= cyb; cy++)
      for (let cz = cza; cz <= czb; cz++)
        for (let cx = cxa; cx <= cxb; cx++) {
          const key = this.chunkKey(cx, cy, cz);
          const d = this.dirty.get(key);
          if (d) { d.last = now; d.settle = Math.max(d.settle, settle); } else this.dirty.set(key, { first: now, last: now, settle });
        }
  }

  chunkKey(cx, cy, cz) { return `${cx},${cy},${cz}`; }

  // Bouwt maximaal `budget` chunks opnieuw, en stopt eerder als dat al `ms` milliseconden duurt
  // (minstens één chunk), zodat een grote verandering niet één frame blokkeert.
  // Een chunk die net nog gemarkeerd is, wacht even (SETTLE ms): een ramp die blok voor blok of tegel voor tegel
  // werkt, raakt dezelfde chunk vaak een paar keer achter elkaar; zo wordt hij één keer gebouwd in plaats van elke tick.
  // Langer dan MAX_WAIT ms wachten doet hij nooit. Geeft het aantal opnieuw gebouwde chunks terug.
  update(budget = Infinity, ms = Infinity) {
    if (!this.dirty.size) return 0;
    const now = performance.now();
    let n = 0;
    for (const [key, d] of this.dirty) {
      if (n >= budget || (n > 0 && performance.now() - now >= ms)) break;
      if (now - d.last < (d.settle ?? SETTLE) && now - d.first < MAX_WAIT) continue;
      n++;
      this.dirty.delete(key);
      const [cx, cy, cz] = key.split(',').map(Number);
      this.buildChunk(key, cx, cy, cz);
    }
    return n;
  }

  // Is er sinds de vorige vraag iets veranderd dat schaduw werpt? Alleen dan hoeft de schaduwkaart opnieuw
  // (water en een andere lichtkleur veranderen de schaduw niet).
  takeShadowDirty() {
    const d = this.shadowDirty;
    this.shadowDirty = false;
    return d;
  }

  occludesAt(x, y, z) {
    return this.info[this.getBlock(x, y, z)].occludes;
  }

  // Licht per blok (0..15) voor de hele wereld, zie light.js (na veranderingen: alleen lokaal, zie applyChanges).
  computeLight() {
    const { sky, lamp } = computeLight(this.size, this.blocks, this.info);
    this.sky = sky;
    this.lamp = lamp;
  }

  lightAt(x, y, z) {
    if (!this.inside(x, y, z)) return [15, 0];
    const i = (y * this.size[2] + z) * this.size[0] + x;
    return [this.sky[i], this.lamp[i]];
  }

  buildChunk(key, cx, cy, cz) {
    const old = this.chunks.get(key);
    if (old) {
      for (const mesh of old) { this.group.remove(mesh); mesh.geometry.dispose(); }
      this.chunks.delete(key);
    }

    const buffers = {};
    const buf = kind => buffers[kind] || (buffers[kind] = { pos: [], nrm: [], col: [], uv: [], idx: [], wd: [] });
    const x0 = cx * CHUNK, y0 = cy * CHUNK, z0 = cz * CHUNK;
    const x1 = Math.min(x0 + CHUNK, this.size[0]), y1 = Math.min(y0 + CHUNK, this.size[1]), z1 = Math.min(z0 + CHUNK, this.size[2]);
    const color = new THREE.Color();
    const p = [0, 0, 0];

    for (let y = y0; y < y1; y++)
      for (let z = z0; z < z1; z++)
        for (let x = x0; x < x1; x++) {
          const id = this.getBlock(x, y, z);
          if (!id) continue;
          const b = this.info[id];
          const target = buf(b.kind);
          // Kleine variatie per blok, zodat grote vlakken niet egaal ogen.
          const noise = 0.94 + 0.06 * hash3(x, y, z);

          if (b.plant) { this.emitPlant(target, b, x, y, z, noise); continue; }


          // Water: bovenkant iets lager als er geen water boven zit.
          let boxes = b.boxes;
          if (b.water && !this.info[this.getBlock(x, y + 1, z)].water) boxes = [[0, 0, 0, 1, 0.875, 1]];

          for (const box of boxes) {
            for (let f = 0; f < 6; f++) {
              const F = FACES[f];
              const a = F.axis, n = F.n;
              const onBoundary = n[a] > 0 ? box[a + 3] === 1 : box[a] === 0;
              if (onBoundary) {
                const nb = this.getBlock(x + n[0], y + n[1], z + n[2]);
                const nbInfo = this.info[nb];
                if (nbInfo.occludes) continue;
                if (b.full && nb === id && (b.kind === 'glass' || b.water)) continue; // glas tegen glas, water tegen water
                if (b.water && (nbInfo.water || nbInfo.solidFull)) continue;
              }

              // Per hoek: ambient occlusion (alleen volle blokken) en zacht licht uit de laag vóór het vlak.
              const ao = [1, 1, 1, 1];
              const lit = [], skyAt = [];
              const t = [0, 1, 2].filter(i => n[i] === 0);
              // Vlak binnen het blok (bijv. trede van een trap): licht van het blok zelf, tenzij dat zelf licht tegenhoudt.
              const frontOwn = b.water || (!onBoundary && !b.blocksLight);
              const bx = frontOwn ? x : x + n[0], by = frontOwn ? y : y + n[1], bz = frontOwn ? z : z + n[2];
              for (let v = 0; v < 4; v++) {
                const corner = F.c[v];
                const s1 = corner[t[0]] ? 1 : -1, s2 = corner[t[1]] ? 1 : -1;
                const o1 = [0, 0, 0], o2 = [0, 0, 0];
                o1[t[0]] = s1; o2[t[1]] = s2;
                const side1 = this.occludesAt(bx + o1[0], by + o1[1], bz + o1[2]);
                const side2 = this.occludesAt(bx + o2[0], by + o2[1], bz + o2[2]);
                const cor = this.occludesAt(bx + o1[0] + o2[0], by + o1[1] + o2[1], bz + o1[2] + o2[2]);
                if (b.full && b.kind === 'opaque') ao[v] = AO_LEVELS[side1 && side2 ? 0 : 3 - (side1 + side2 + cor)];
                // Gemiddelde van de (niet-dichte) blokken rond deze hoek.
                const [s0, l0] = this.lightAt(bx, by, bz);
                let sSum = s0, lSum = l0, cnt = 1;
                if (!side1) { const [a, c] = this.lightAt(bx + o1[0], by + o1[1], bz + o1[2]); sSum += a; lSum += c; cnt++; }
                if (!side2) { const [a, c] = this.lightAt(bx + o2[0], by + o2[1], bz + o2[2]); sSum += a; lSum += c; cnt++; }
                if (!cor && !(side1 && side2)) { const [a, c] = this.lightAt(bx + o1[0] + o2[0], by + o1[1] + o2[1], bz + o1[2] + o2[2]); sSum += a; lSum += c; cnt++; }
                lit.push(lightColor(sSum / cnt, lSum / cnt, b.kind === 'glow'));
                skyAt.push(sSum / cnt / 15);
              }

              // Water: bovenvlak doorzichtiger naarmate het ondieper is, zijkanten en onderkant licht (geen blauwe muren).
              let wAlpha = 0, wDark = 1;
              if (b.water) {
                if (n[1] > 0) {
                  let d = 1;
                  while (d < 6 && this.info[this.getBlock(x, y - d, z)].water) d++;
                  wAlpha = Math.min(0.82, 0.42 + 0.08 * d);
                  wDark = 1.08 - 0.06 * d;
                } else wAlpha = n[1] < 0 ? 0.3 : 0.24;
              }

              const ft = b.faces[F.kind];
              const r = ft.rect;
              const baseColor = ft.color !== undefined ? color.setHex(ft.color).clone() : ft.tint ? b.color : WHITE;
              const base = target.pos.length / 3;
              for (let v = 0; v < 4; v++) {
                const corner = F.c[v];
                for (let i = 0; i < 3; i++) p[i] = corner[i] ? box[i + 3] : box[i];
                target.pos.push(x + p[0], y + p[1], z + p[2]);
                target.nrm.push(n[0], n[1], n[2]);
                const u = F.rs > 0 ? p[F.ra] : 1 - p[F.ra];
                const vv = F.us > 0 ? p[F.ua] : 1 - p[F.ua];
                target.uv.push(r.u0 + u * (r.u1 - r.u0), r.v0 + vv * (r.v1 - r.v0));
                color.copy(baseColor).multiplyScalar(noise * ao[v] * FACE_SHADE[f]).multiply(lit[v]);
                if (b.water) {
                  // Water: vlakke kleur (zonder vaste schaduw per kant), daglicht apart voor de glans.
                  color.copy(baseColor).multiplyScalar(wDark).multiply(lit[v]);
                  target.wd.push(wAlpha, skyAt[v]);
                }
                target.col.push(color.r, color.g, color.b);
              }
              // Diagonaal zo kiezen dat de AO niet scheef oogt.
              if (ao[0] + ao[2] < ao[1] + ao[3]) target.idx.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
              else target.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
            }
          }
        }

    // Handtekening van de vormen die schaduw werpen: gelijk = schaduwkaart hoeft niet opnieuw.
    let sig = 0;
    for (const kind of SHADOW_KINDS) {
      const pos = buffers[kind]?.pos;
      if (!pos) continue;
      sig += pos.length * 7919;
      for (let i = 0; i < pos.length; i++) sig = (sig + pos[i] * ((i % 13) + 1)) % 1e9;
    }
    if (this.shadowSig.get(key) !== sig) { this.shadowSig.set(key, sig); this.shadowDirty = true; }

    const meshes = [];
    for (const [kind, data] of Object.entries(buffers)) {
      if (!data.idx.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(data.pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(data.nrm, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(data.col, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(data.uv, 2));
      if (kind === 'water') geo.setAttribute('wdata', new THREE.Float32BufferAttribute(data.wd, 2));
      geo.setIndex(data.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(data.idx, 1) : new THREE.Uint16BufferAttribute(data.idx, 1));
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, this.materials[kind]);
      mesh.castShadow = SHADOW_KINDS.includes(kind);
      mesh.receiveShadow = kind !== 'glow';
      // Chunks staan op hun plek (geen verplaatsing): scheelt per frame het doorrekenen van honderden matrices.
      mesh.matrixAutoUpdate = false;
      if (kind === 'leaves') mesh.customDepthMaterial = this.leafDepth;
      // Doorzichtig spul telt niet mee voor de schaduw in hoeken (GTAO), anders worden ruiten en water vlekkerig.
      mesh.userData.noAO = kind === 'glass' || kind === 'water' || kind === 'plant';
      if (kind === 'glass') mesh.renderOrder = 1;
      if (kind === 'water') mesh.renderOrder = 2;
      this.group.add(mesh);
      meshes.push(mesh);
    }
    if (meshes.length) this.chunks.set(key, meshes);
  }

  // Plant: twee diagonale vlakken in een kruis.
  emitPlant(target, b, x, y, z, noise) {
    const r = b.faces.side.rect;
    const [sk, lp] = this.lightAt(x, y, z);
    const c = (b.faces.side.tint ? b.color : WHITE).clone().multiplyScalar(noise).multiply(lightColor(sk, lp, false));
    const quads = [[[0.15, 0.15], [0.85, 0.85]], [[0.15, 0.85], [0.85, 0.15]]];
    for (const [[ax, az], [bx, bz]] of quads) {
      const base = target.pos.length / 3;
      const pts = [[ax, 0, az], [bx, 0, bz], [bx, 0.9, bz], [ax, 0.9, az]];
      const uvs = [[0, 0], [1, 0], [1, 0.9], [0, 0.9]];
      for (let v = 0; v < 4; v++) {
        target.pos.push(x + pts[v][0], y + pts[v][1], z + pts[v][2]);
        target.nrm.push(0, 1, 0);
        target.uv.push(r.u0 + uvs[v][0] * (r.u1 - r.u0), r.v0 + uvs[v][1] * (r.v1 - r.v0));
        target.col.push(c.r, c.g, c.b);
      }
      target.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }

  stats() {
    let triangles = 0, meshes = 0;
    for (const list of this.chunks.values()) for (const m of list) { meshes++; triangles += m.geometry.index.count / 3; }
    return { triangles, meshes };
  }
}

// Schaduw van bladeren: naast de gaten in de texture valt een deel van de bladeren willekeurig weg
// (in vakjes van 1/4 blok), zodat er gevlekt zonlicht door een boom valt in plaats van één donkere vlek.
function leafDepthMaterial(map) {
  const mat = new THREE.MeshDepthMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide });
  mat.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLeafPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLeafPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLeafPos;')
      .replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
        vec3 cell = floor(vLeafPos * 4.0 + 0.001);
        if (fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453) < 0.45) discard;`);
  };
  mat.customProgramCacheKey = () => 'leafDepth';
  return mat;
}

function hash3(x, y, z) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
