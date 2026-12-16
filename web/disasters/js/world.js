// Blokkenwereld voor Three.js: houdt de blokken bij en bouwt per chunk (16³) meshes
// met alleen de zichtbare vlakken, textures uit de atlas en ambient occlusion in de hoeken.
// Veranderen er blokken (applyChanges), dan worden alleen het licht eromheen en de betrokken chunks opnieuw berekend.

import * as THREE from '/vendor/three/three.module.js';
import { shapeBoxes } from './shapes.js';
import { createAtlas } from './atlas.js';
import { Decoraties } from './decoraties.js';
import { CUTOUT, lightProps, computeLight, lightRegion, updateLight } from './light.js';
import { MARK } from './rampen/voeten.js';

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
// buildChunk werkt op een kopie van de chunk met één blok rand eromheen (P³), zodat elke buur
// gewoon een vaste afstand in de array is: zonder grenscontroles, zonder tijdelijke objecten.
const P = CHUNK + 2, DX = 1, DY = P * P, DZ = P;
const AXIS_D = [DX, DY, DZ];
for (const f of FACES) {
  const axis = (a, b) => [0, 1, 2].find(i => a[i] !== b[i]);
  f.axis = f.n.findIndex(v => v !== 0);
  f.ra = axis(f.c[0], f.c[1]); f.rs = f.c[1][f.ra] - f.c[0][f.ra];
  f.ua = axis(f.c[0], f.c[3]); f.us = f.c[3][f.ua] - f.c[0][f.ua];
  f.kind = f.n[1] > 0 ? 'top' : f.n[1] < 0 ? 'bottom' : 'side';
  // Stap naar de buur vóór het vlak, en per hoek de stappen naar de twee zijburen (o1, o2) in de rand-array.
  f.nd = f.n[0] * DX + f.n[1] * DY + f.n[2] * DZ;
  const t = [0, 1, 2].filter(i => f.n[i] === 0);
  f.o1 = f.c.map(c => (c[t[0]] ? 1 : -1) * AXIS_D[t[0]]);
  f.o2 = f.c.map(c => (c[t[1]] ? 1 : -1) * AXIS_D[t[1]]);
}
const AO_LEVELS = [0.3, 0.52, 0.76, 1];
// Vaste schaduw per kant (zoals in Minecraft): geeft blokranden diepte, ook waar geen zon komt.
const FACE_SHADE = [0.8, 0.8, 1, 0.6, 0.9, 0.9];
const LAMP_TINT = new THREE.Color(1.0, 0.82, 0.6);

// Helderheid uit daglicht (0..15) en lamplicht (0..15). Binnen iets donkerder dan buiten, maar altijd goed te zien.
// Een hoek is het gemiddelde van 1..4 blokken: vooraf uitgerekend voor elke som (0..60) en elk aantal (1..4).
const LIGHT_S = new Float64Array(5 * 61), LIGHT_L = new Float64Array(5 * 61);
for (let cnt = 1; cnt <= 4; cnt++)
  for (let sum = 0; sum <= 60; sum++) {
    LIGHT_S[cnt * 61 + sum] = 0.5 + 0.5 * Math.pow(sum / cnt / 15, 1.4);
    LIGHT_L[cnt * 61 + sum] = Math.pow(sum / cnt / 15, 1.8) * 1.5;
  }
const WHITE = new THREE.Color(1, 1, 1);
const WATER_TOP = [[0, 0, 0, 1, 0.875, 1]];
const TMP_AO = new Float64Array(4), TMP_R = new Float64Array(4), TMP_G = new Float64Array(4), TMP_B = new Float64Array(4);
const TMP_SKY = new Float64Array(4), TMP_P = new Float64Array(3);
const PLANT_QUADS = [[[0.15, 0.15], [0.85, 0.85]], [[0.15, 0.85], [0.85, 0.15]]]
  .map(([[ax, az], [bx, bz]]) => [[ax, 0, az], [bx, 0, bz], [bx, 0.9, bz], [ax, 0.9, az]]);
const PLANT_UV = [[0, 0], [1, 0], [1, 0.9], [0, 0.9]];

// Herbruikbare vertexbuffers voor één soort mesh (groeien als het nodig is).
class MeshBuf {
  constructor() { this.n = 0; this.ni = 0; this.cap = 0; this.grow(4096); }
  grow(cap) {
    const copy = (a, k, T) => { const b = new T(cap * k); if (a) b.set(a.subarray(0, this.n * k)); return b; };
    this.pos = copy(this.pos, 3, Float32Array);
    this.nrm = copy(this.nrm, 3, Float32Array);
    this.col = copy(this.col, 3, Float32Array);
    this.uv = copy(this.uv, 2, Float32Array);
    this.wd = copy(this.wd, 2, Float32Array);
    const idx = new Uint32Array(cap * 1.5);
    if (this.idx) idx.set(this.idx.subarray(0, this.ni));
    this.idx = idx;
    this.cap = cap;
  }
  // Ruimte voor nog één vlak (4 hoeken); geeft het nummer van de eerste hoek.
  quad() {
    if (this.n + 4 > this.cap) this.grow(this.cap * 2);
    return this.n;
  }
  vert(x, y, z, nx, ny, nz, u, v, r, g, b) {
    const n = this.n++;
    this.pos[n * 3] = x; this.pos[n * 3 + 1] = y; this.pos[n * 3 + 2] = z;
    this.nrm[n * 3] = nx; this.nrm[n * 3 + 1] = ny; this.nrm[n * 3 + 2] = nz;
    this.uv[n * 2] = u; this.uv[n * 2 + 1] = v;
    this.col[n * 3] = r; this.col[n * 3 + 1] = g; this.col[n * 3 + 2] = b;
  }
  tri(a, b, c) { const i = this.ni; this.idx[i] = a; this.idx[i + 1] = b; this.idx[i + 2] = c; this.ni = i + 3; }
}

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
    this.shadowSinds = 0;         // ms-tijdstip waarop shadowDirty voor het eerst sinds de vorige update aan ging
    this.bouwde = false;          // is er deze frame een chunk gebouwd? (schaduwwerk niet op dezelfde frame)
    this.version = 0;   // telt op bij elke verandering van de wereld
    this.buildAvg = 2;  // ms: gemiddelde tijd om een chunk te bouwen (zie update)
    this.atlas = createAtlas();

    // Schilderijen, item frames en harnasstandaards uit de header (complex-maps hebben ze niet).
    this.decoraties = header.decoraties?.length
      ? new Decoraties({ decoraties: header.decoraties, size: this.size, group: this.group })
      : null;

    const mats = header.materials;
    this.info = header.palette.map(([matId, color, shape, tex], i) => {
      const m = mats[matId] || {};
      const boxes = shapeBoxes(shape);
      const full = shape === 'vol';
      const kind = i === 0 ? null
        : m.vloeibaar && matId !== 15 ? 'water'
          : m.lichtgevend || tex === 'lava' ? 'glow'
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
        lava: tex === 'lava',
        solidFull: i !== 0 && full && !!m.vast,
        // Houdt regen tegen (zuurregen, later ook bliksem/zon): alles behalve lucht en planten. Water ook.
        stopsRain: i !== 0 && shape !== 'plant',
      };
    });
    this.computeRoof();

    // Tabellen per bloksoort voor buildChunk (typed arrays zijn veel sneller op te zoeken dan objecten).
    this.occ = Uint8Array.from(this.info, b => b.occludes ? 1 : 0);
    this.isWater = Uint8Array.from(this.info, b => b.water ? 1 : 0);
    this.isSolidFull = Uint8Array.from(this.info, b => b.solidFull ? 1 : 0);
    // Per bloksoort en per kant: plek in de atlas en grondkleur.
    for (const b of this.info) {
      b.faceData = FACES.map(F => {
        const ft = b.faces[F.kind], r = ft.rect;
        const c = ft.color !== undefined ? new THREE.Color().setHex(ft.color) : ft.tint ? b.color : WHITE;
        return { u0: r.u0, du: r.u1 - r.u0, v0: r.v0, dv: r.v1 - r.v0, r: c.r, g: c.g, b: c.b };
      });
    }
    this.pad = { blocks: new Uint16Array(P * P * P), sky: new Uint8Array(P * P * P), lamp: new Uint8Array(P * P * P) };
    this.bufs = {};   // soort -> MeshBuf (hergebruikt bij elke chunk)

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
    // Markering (Atoombom: een kwart van de map kleurt geel → oranje → rood): één rechthoek in x/z die op de
    // videokaart wordt ingekleurd. Zit vanaf het laden in alle shaders (mate 0 = uit), dus aanzetten kost niets.
    this.markering = {
      uMarkBox: { value: new THREE.Vector4(0, 0, 0, 0) },        // x0, z0, x1, z1 (wereldcoördinaten)
      uMarkKleur: { value: new THREE.Color(0xffd84a) },
      uMarkMate: { value: 0 },                                    // 0..1
    };
    // Markering per blok (De vloer is lava: kleuren geel → oranje → rood; Brekende grond: barsten in 3 stappen).
    // Een kleine textuur met per kolom (x, z) één gemarkeerd blok: r = y + 1 (0 = geen), g = fase (0, 1, 2),
    // b = soort (0 kleur, 1 barst). Zit vanaf het laden in de shaders; uBlokAan telt hoeveel rampen hem gebruiken
    // (0 = uit, dan kost hij niets). Aanpassen: markeerBlok() en daarna blokMarkering.bijwerken().
    const [sx, , sz] = this.size;
    const data = new Uint8Array(sx * sz * 4);
    const tex = new THREE.DataTexture(data, sx, sz, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.magFilter = tex.minFilter = THREE.NearestFilter;
    tex.needsUpdate = true;
    const barst = new THREE.DataTexture(barstTextuur(), 16, 48, THREE.RedFormat, THREE.UnsignedByteType);
    barst.magFilter = barst.minFilter = THREE.NearestFilter;
    barst.needsUpdate = true;
    this.blokMarkering = {
      data, tex, veranderd: false,
      uniforms: {
        uBlokTex: { value: tex },
        uBlokMaat: { value: new THREE.Vector2(sx, sz) },
        uBlokAan: { value: 0 },
        uLavaKleuren: { value: [new THREE.Color(0xe8c23a), new THREE.Color(0xe8761e), new THREE.Color(0xa8302a)] },
        uBarstTex: { value: barst },
      },
      // Een ramp die markeert zet hem aan bij de start en uit bij het stoppen (twee rampen tegelijk kan).
      aan() { this.uniforms.uBlokAan.value++; },
      uit() { this.uniforms.uBlokAan.value = Math.max(0, this.uniforms.uBlokAan.value - 1); },
      // Pas aan het eind van een tick: hooguit één upload (±48 kB) per tick, en alleen als er iets veranderde.
      bijwerken() { if (this.veranderd) { this.veranderd = false; tex.needsUpdate = true; } },
    };
    for (const m of Object.values(this.materials)) markeerbaar(m, { ...this.markering, ...this.blokMarkering.uniforms });
    this.materials.plant = this.materials.cutout;
    this.materials.leaves = this.materials.cutout;
    this.leafDepth = leafDepthMaterial(map);

    this.computeLight();

    this.chunkCount = this.size.map(s => Math.ceil(s / CHUNK));
    for (let cy = 0; cy < this.chunkCount[1]; cy++)
      for (let cz = 0; cz < this.chunkCount[2]; cz++)
        for (let cx = 0; cx < this.chunkCount[0]; cx++) this.dirty.set(this.chunkKey(cx, cy, cz), { first: -Infinity, last: -Infinity });
  }

  // Alles van deze wereld van de videokaart halen (bij wisselen van map of een nieuwe ronde). Daarna niet meer gebruiken.
  dispose() {
    this.group.removeFromParent();
    this.decoraties?.dispose();
    this.decoraties = null;
    for (const meshes of this.chunks.values()) for (const m of meshes) if (!m.userData.gtaoOnly) m.geometry.dispose();
    this.chunks.clear();
    this.dirty.clear();
    this.group.clear();
    const mats = new Set(Object.values(this.materials));
    for (const m of mats) m.dispose();
    this.leafDepth.dispose();
    this.atlas.texture.dispose();
    this.blokMarkering.uniforms.uBlokTex.value.dispose();
    this.blokMarkering.uniforms.uBarstTex.value.dispose();
  }

  // Blok (x, y, z) krijgt markering `fase` (0..2), of geen markering meer (fase < 0). soort: MARK.kleur
  // (lavakleur 0 geel, 1 oranje, 2 rood) of MARK.barst (barst stap 1, 2, 3).
  // Eén gemarkeerd blok per kolom: een nieuw blok in dezelfde kolom vervangt het oude.
  markeerBlok(x, y, z, fase, soort = MARK.kleur) {
    const L = this.blokMarkering, i = (z * this.size[0] + x) * 4, d = L.data;
    if (fase < 0) { if (d[i] !== y + 1 || d[i + 2] !== soort) return; d[i] = d[i + 1] = d[i + 2] = d[i + 3] = 0; }
    else { d[i] = y + 1; d[i + 1] = fase; d[i + 2] = soort; d[i + 3] = 255; }
    L.veranderd = true;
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
    const lichtGewijzigd = [];   // blokken waarvan de licht-eigenschappen veranderden (voor de lokale licht-update)
    let alleenWeg = true;        // alleen naar lucht? (dan kan daglicht alleen stijgen: snelle licht-update)
    for (const [x, y, z, value] of changes) {
      if (!this.inside(x, y, z) || !this.info[value]) continue;
      const i = (y * sz + z) * sx + x;
      if (this.blocks[i] === value) continue;
      if (value !== 0) alleenWeg = false;
      const a = this.info[this.blocks[i]], b = this.info[value];
      if (a.blocksLight !== b.blocksLight || a.lightCost !== b.lightCost || a.emits !== b.emits) lichtGewijzigd.push(i);
      this.blocks[i] = value;
      touched.push(i);
      if (x < box.x0) box.x0 = x; if (x > box.x1) box.x1 = x;
      if (y < box.y0) box.y0 = y; if (y > box.y1) box.y1 = y;
      if (z < box.z0) box.z0 = z; if (z > box.z1) box.z1 = z;
    }
    if (!touched.length) return null;
    const cols = new Set();
    for (const i of touched) cols.add(i % (sx * sz));
    for (const c of cols) this.roofColumn(c);
    const lit = lichtGewijzigd.length
      ? updateLight(this.size, this.blocks, this.info, this.sky, this.lamp, lightRegion(this.size, box), lichtGewijzigd, alleenWeg)
      : [];
    const marked = new Set();   // chunks die al gemarkeerd zijn (veel blokken zitten in dezelfde chunk)
    const now = performance.now();
    for (const i of touched) this.markAround(i, settle, marked, now);
    for (const i of lit) this.markAround(i, settle, marked, now);
    this.version++;
    return box;
  }

  // Markeert de chunk(s) van blok i en van zijn buren (vlakken, AO en licht van een hoek kijken één blok verder).
  // marked: set met chunknummers die deze ronde al gemarkeerd zijn (dan overslaan).
  markAround(i, settle = SETTLE, marked = null, now = performance.now()) {
    const [sx, , sz] = this.size;
    const x = i % sx, z = Math.floor(i / sx) % sz, y = Math.floor(i / (sx * sz));
    const [nx, ny, nz] = this.chunkCount;
    const cxa = Math.max(0, Math.floor((x - 1) / CHUNK)), cxb = Math.min(nx - 1, Math.floor((x + 1) / CHUNK));
    const cya = Math.max(0, Math.floor((y - 1) / CHUNK)), cyb = Math.min(ny - 1, Math.floor((y + 1) / CHUNK));
    const cza = Math.max(0, Math.floor((z - 1) / CHUNK)), czb = Math.min(nz - 1, Math.floor((z + 1) / CHUNK));
    for (let cy = cya; cy <= cyb; cy++)
      for (let cz = cza; cz <= czb; cz++)
        for (let cx = cxa; cx <= cxb; cx++) {
          if (marked) {
            const c = (cy * nz + cz) * nx + cx;
            if (marked.has(c)) continue;
            marked.add(c);
          }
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
    this.bouwde = false;
    if (!this.dirty.size) return 0;
    const now = performance.now();
    let n = 0;
    for (const [key, d] of this.dirty) {
      // Stoppen als de volgende chunk (met een ruime schatting: chunks verschillen in grootte en er kan een
      // vuilnisophaling tussen zitten) niet meer binnen `ms` past; de eerste altijd. Zo bouwt één frame niet te veel
      // chunks achter elkaar en blijft de frametijd gelijkmatig.
      if (n >= budget || (n > 0 && performance.now() - now + Math.max(this.buildAvg * 1.8, 0.8) >= ms)) break;
      if (now - d.last < (d.settle ?? SETTLE) && now - d.first < MAX_WAIT) continue;
      n++;
      this.dirty.delete(key);
      const [cx, cy, cz] = key.split(',').map(Number);
      const t0 = performance.now();
      this.buildChunk(key, cx, cy, cz);
      this.buildAvg += (performance.now() - t0 - this.buildAvg) * 0.2;
    }
    return n;
  }

  // Is er sinds de vorige vraag iets veranderd dat schaduw werpt? Alleen dan hoeft de schaduwkaart opnieuw
  // (water en een andere lichtkleur veranderen de schaduw niet).
  // De schaduwkaart wordt pas ~80 ms na de eerste wijziging bijgewerkt, en niet op een frame waarin net een chunk
  // gebouwd is (dat maakt één frame dubbel zwaar: chunkbouw + een volledige schaduwpass). Loopt het bouwen door,
  // dan forceren we na 300 ms alsnog een update, zodat de schaduw niet oud blijft.
  takeShadowDirty() {
    if (!this.shadowDirty) return false;
    const sinds = performance.now() - this.shadowSinds;
    if (sinds < 80 || (this.bouwde && sinds < 300)) return false;
    this.shadowDirty = false;
    return true;
  }

  // Dakhoogte per kolom: roof[z * sx + x] = y + 1 van het hoogste blok dat regen tegenhoudt (0 = niets).
  // Wie hoger staat dan de dakhoogte van zijn kolom, staat onder de open hemel. roofVersion telt op bij elke verandering.
  computeRoof() {
    const [sx, , sz] = this.size;
    this.roof = new Uint16Array(sx * sz);
    this.roofVersion = 0;
    for (let c = 0; c < sx * sz; c++) this.roofColumn(c);
  }

  roofColumn(c) {
    const [sx, sy, sz] = this.size;
    let y = sy - 1;
    while (y >= 0 && !this.info[this.blocks[y * sx * sz + c]].stopsRain) y--;
    if (this.roof[c] !== y + 1) { this.roof[c] = y + 1; this.roofVersion++; }
  }

  roofAt(x, z) {
    if (x < 0 || z < 0 || x >= this.size[0] || z >= this.size[2]) return 0;
    return this.roof[z * this.size[0] + x];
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

  // Opwarmen tijdens het laden: een blok bovenop het midden een paar keer weghalen en terugzetten (de wereld is daarna
  // precies gelijk). Anders is de eerste echte wijziging (explosie, zuur) ~10 ms trager doordat de lichtcode nog koud is.
  warmLight(rondes = 6) {
    const [sx, , sz] = this.size;
    const x = sx >> 1, z = sz >> 1, top = this.roofAt(x, z);
    if (!top) return;
    const v = this.getBlock(x, top - 1, z);
    for (let k = 0; k < rondes; k++) { this.applyChanges([[x, top - 1, z, 0]]); this.applyChanges([[x, top - 1, z, v]]); }
  }

  lightAt(x, y, z) {
    if (!this.inside(x, y, z)) return [15, 0];
    const i = (y * this.size[2] + z) * this.size[0] + x;
    return [this.sky[i], this.lamp[i]];
  }

  // Kopieert de chunk plus één blok rand eromheen (blokken en licht) naar this.pad.
  // Buiten de map: lucht met vol daglicht (net als getBlock en lightAt).
  fillPad(x0, y0, z0) {
    const { blocks, sky, lamp } = this.pad;
    const [sx, sy, sz] = this.size;
    let k = 0;
    for (let y = y0 - 1; y <= y0 + CHUNK; y++)
      for (let z = z0 - 1; z <= z0 + CHUNK; z++) {
        const rowIn = y >= 0 && y < sy && z >= 0 && z < sz;
        const row = (y * sz + z) * sx;
        for (let x = x0 - 1; x <= x0 + CHUNK; x++, k++) {
          if (rowIn && x >= 0 && x < sx) {
            const i = row + x;
            blocks[k] = this.blocks[i]; sky[k] = this.sky[i]; lamp[k] = this.lamp[i];
          } else { blocks[k] = 0; sky[k] = 15; lamp[k] = 0; }
        }
      }
  }

  buildChunk(key, cx, cy, cz) {
    const old = this.chunks.get(key);
    if (old) {
      // De GTAO-dubbelganger van glas deelt zijn geometry met de glas-mesh: één keer opruimen is genoeg.
      for (const mesh of old) { this.group.remove(mesh); if (!mesh.userData.gtaoOnly) mesh.geometry.dispose(); }
      this.chunks.delete(key);
    }

    const x0 = cx * CHUNK, y0 = cy * CHUNK, z0 = cz * CHUNK;
    const x1 = Math.min(x0 + CHUNK, this.size[0]), y1 = Math.min(y0 + CHUNK, this.size[1]), z1 = Math.min(z0 + CHUNK, this.size[2]);
    this.fillPad(x0, y0, z0);
    const { blocks: pb, sky: ps, lamp: pl } = this.pad;
    const { occ, isWater, isSolidFull, info } = this;
    const used = [];
    const buf = kind => {
      let b = this.bufs[kind] || (this.bufs[kind] = new MeshBuf());
      if (!b.used) { b.used = true; b.n = b.ni = 0; used.push(kind); }
      return b;
    };
    const ao = TMP_AO, lr = TMP_R, lg = TMP_G, lb = TMP_B, skyAt = TMP_SKY, p = TMP_P;

    for (let y = y0; y < y1; y++)
      for (let z = z0; z < z1; z++)
        for (let x = x0; x < x1; x++) {
          const pi = ((y - y0 + 1) * P + (z - z0 + 1)) * P + (x - x0 + 1);
          const id = pb[pi];
          if (!id) continue;
          const b = info[id];
          const target = buf(b.kind);
          // Kleine variatie per blok, zodat grote vlakken niet egaal ogen.
          const noise = 0.94 + 0.06 * hash3(x, y, z);

          if (b.plant) { this.emitPlant(target, b, x, y, z, noise, ps[pi], pl[pi]); continue; }

          // Water: bovenkant iets lager als er geen water boven zit.
          let boxes = b.boxes;
          if (b.water && !isWater[pb[pi + DY]]) boxes = WATER_TOP;
          const aoOn = b.full && b.kind === 'opaque', glow = b.kind === 'glow';

          for (const box of boxes) {
            for (let f = 0; f < 6; f++) {
              const F = FACES[f];
              const a = F.axis, n = F.n;
              const onBoundary = n[a] > 0 ? box[a + 3] === 1 : box[a] === 0;
              if (onBoundary) {
                const nb = pb[pi + F.nd];
                if (occ[nb]) continue;
                if (b.full && nb === id && (b.kind === 'glass' || b.water || b.lava)) continue; // glas tegen glas, water tegen water, lava tegen lava
                if (b.water && (isWater[nb] || isSolidFull[nb])) continue;
              }

              // Per hoek: ambient occlusion (alleen volle blokken) en zacht licht uit de laag vóór het vlak.
              // Vlak binnen het blok (bijv. trede van een trap): licht van het blok zelf, tenzij dat zelf licht tegenhoudt.
              const frontOwn = b.water || (!onBoundary && !b.blocksLight);
              const bi = frontOwn ? pi : pi + F.nd;
              const s0 = ps[bi], l0 = pl[bi];
              for (let v = 0; v < 4; v++) {
                const d1 = F.o1[v], d2 = F.o2[v];
                const side1 = occ[pb[bi + d1]], side2 = occ[pb[bi + d2]], cor = occ[pb[bi + d1 + d2]];
                ao[v] = aoOn ? AO_LEVELS[side1 && side2 ? 0 : 3 - (side1 + side2 + cor)] : 1;
                // Gemiddelde van de (niet-dichte) blokken rond deze hoek.
                let sSum = s0, lSum = l0, cnt = 1;
                if (!side1) { sSum += ps[bi + d1]; lSum += pl[bi + d1]; cnt++; }
                if (!side2) { sSum += ps[bi + d2]; lSum += pl[bi + d2]; cnt++; }
                if (!cor && !(side1 && side2)) { sSum += ps[bi + d1 + d2]; lSum += pl[bi + d1 + d2]; cnt++; }
                if (glow) { lr[v] = lg[v] = lb[v] = 1; } else {
                  const s = LIGHT_S[cnt * 61 + sSum], l = LIGHT_L[cnt * 61 + lSum];
                  lr[v] = Math.max(s, l * LAMP_TINT.r); lg[v] = Math.max(s, l * LAMP_TINT.g); lb[v] = Math.max(s, l * LAMP_TINT.b);
                }
                skyAt[v] = sSum / cnt / 15;
              }

              // Water: bovenvlak doorzichtiger naarmate het ondieper is, zijkanten en onderkant licht (geen blauwe muren).
              let wAlpha = 0, wDark = 1;
              if (b.water) {
                if (n[1] > 0) {
                  let d = 1;
                  while (d < 6 && isWater[this.getBlock(x, y - d, z)]) d++;
                  wAlpha = Math.min(0.82, 0.42 + 0.08 * d);
                  wDark = 1.08 - 0.06 * d;
                } else wAlpha = n[1] < 0 ? 0.3 : 0.24;
              }

              const fd = b.faceData[f];
              const fs = FACE_SHADE[f];
              const base = target.quad();
              for (let v = 0; v < 4; v++) {
                const corner = F.c[v];
                for (let i = 0; i < 3; i++) p[i] = corner[i] ? box[i + 3] : box[i];
                const u = F.rs > 0 ? p[F.ra] : 1 - p[F.ra];
                const vv = F.us > 0 ? p[F.ua] : 1 - p[F.ua];
                if (b.water) {
                  // Water: vlakke kleur (zonder vaste schaduw per kant), daglicht apart voor de glans.
                  target.wd[target.n * 2] = wAlpha; target.wd[target.n * 2 + 1] = skyAt[v];
                  target.vert(x + p[0], y + p[1], z + p[2], n[0], n[1], n[2], fd.u0 + u * fd.du, fd.v0 + vv * fd.dv,
                    fd.r * wDark * lr[v], fd.g * wDark * lg[v], fd.b * wDark * lb[v]);
                } else {
                  const m = noise * ao[v] * fs;
                  target.vert(x + p[0], y + p[1], z + p[2], n[0], n[1], n[2], fd.u0 + u * fd.du, fd.v0 + vv * fd.dv,
                    fd.r * m * lr[v], fd.g * m * lg[v], fd.b * m * lb[v]);
                }
              }
              // Diagonaal zo kiezen dat de AO niet scheef oogt.
              if (ao[0] + ao[2] < ao[1] + ao[3]) { target.tri(base + 1, base + 2, base + 3); target.tri(base + 1, base + 3, base); }
              else { target.tri(base, base + 1, base + 2); target.tri(base, base + 2, base + 3); }
            }
          }
        }

    // Handtekening van de vormen die schaduw werpen: gelijk = schaduwkaart hoeft niet opnieuw.
    let sig = 0;
    for (const kind of SHADOW_KINDS) {
      const data = this.bufs[kind];
      if (!data?.used) continue;
      const pos = data.pos, len = data.n * 3;
      sig += len * 7919;
      for (let i = 0; i < len; i++) sig = (sig + pos[i] * ((i % 13) + 1)) % 1e9;
    }
    if (this.shadowSig.get(key) !== sig) {
      this.shadowSig.set(key, sig);
      if (!this.shadowDirty) this.shadowSinds = performance.now();
      this.shadowDirty = true;
      this.bouwde = true;
    }

    const meshes = [];
    for (const kind of used) {
      const data = this.bufs[kind];
      data.used = false;
      if (!data.ni) continue;
      const nv = data.n;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(data.pos.slice(0, nv * 3), 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(data.nrm.slice(0, nv * 3), 3));
      geo.setAttribute('color', new THREE.BufferAttribute(data.col.slice(0, nv * 3), 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(data.uv.slice(0, nv * 2), 2));
      if (kind === 'water') geo.setAttribute('wdata', new THREE.BufferAttribute(data.wd.slice(0, nv * 2), 2));
      const idx = data.idx.subarray(0, data.ni);
      geo.setIndex(nv > 65535 ? new THREE.BufferAttribute(idx.slice(), 1) : new THREE.BufferAttribute(new Uint16Array(idx), 1));
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, this.materials[kind]);
      mesh.castShadow = SHADOW_KINDS.includes(kind);
      mesh.receiveShadow = kind !== 'glow';
      // Chunks staan op hun plek (geen verplaatsing): scheelt per frame het doorrekenen van honderden matrices.
      mesh.matrixAutoUpdate = false;
      mesh.userData.chunk = true;   // blokwereld: mag in de dieptepass van GTAO ver weg vallen (zie disasters.html)
      if (kind === 'leaves') mesh.customDepthMaterial = this.leafDepth;
      // Doorzichtig spul telt niet mee voor de schaduw in hoeken (GTAO), anders worden ruiten en water vlekkerig.
      mesh.userData.noAO = kind === 'glass' || kind === 'water' || kind === 'plant';
      if (kind === 'glass') mesh.renderOrder = 1;
      if (kind === 'water') mesh.renderOrder = 2;
      this.group.add(mesh);
      meshes.push(mesh);
      // Glas moet de schaduw in hoeken (GTAO) erachter wél tegenhouden: anders rekent GTAO de hoeken van de kamer
      // achter de ruit uit en die schaduw zie je dan op de ruit. Deze onzichtbare dubbelganger (zelfde geometry,
      // geen eigen tekenwerk) is alleen zichtbaar in de dieptepass van GTAO (zie de haak in disasters.html) en
      // krijgt dus zelf geen AO.
      if (kind === 'glass') {
        const occluder = new THREE.Mesh(geo, this.materials.glass);
        occluder.visible = false;
        occluder.matrixAutoUpdate = false;   // staat net als de glas-mesh op zijn plek (geometry in wereldcoördinaten)
        occluder.userData.gtaoOnly = true;
        occluder.userData.chunk = true;
        this.group.add(occluder);
        meshes.push(occluder);
      }
    }
    if (meshes.length) this.chunks.set(key, meshes);
  }

  // Plant: twee diagonale vlakken in een kruis.
  emitPlant(target, b, x, y, z, noise, sky, lamp) {
    const r = b.faces.side.rect;
    const c = b.faces.side.tint ? b.color : WHITE;
    const s = LIGHT_S[61 + sky], l = LIGHT_L[61 + lamp];
    const cr = c.r * noise * Math.max(s, l * LAMP_TINT.r);
    const cg = c.g * noise * Math.max(s, l * LAMP_TINT.g);
    const cb = c.b * noise * Math.max(s, l * LAMP_TINT.b);
    for (const pts of PLANT_QUADS) {
      const base = target.quad();
      for (let v = 0; v < 4; v++) {
        const q = pts[v], t = PLANT_UV[v];
        target.vert(x + q[0], y + q[1], z + q[2], 0, 1, 0, r.u0 + t[0] * (r.u1 - r.u0), r.v0 + t[1] * (r.v1 - r.v0), cr, cg, cb);
      }
      target.tri(base, base + 1, base + 2); target.tri(base, base + 2, base + 3);
    }
  }

  stats() {
    let triangles = 0, meshes = 0;
    for (const list of this.chunks.values()) for (const m of list) {
      if (m.userData.gtaoOnly) continue;   // dubbelganger van glas voor GTAO, telt niet als mesh
      meshes++; triangles += m.geometry.index.count / 3;
    }
    return { triangles, meshes };
  }
}

// Schaduw van bladeren: naast de gaten in de texture valt een deel van de bladeren willekeurig weg
// (in vakjes van 1/4 blok), zodat er gevlekt zonlicht door een boom valt in plaats van één donkere vlek.
// Voegt de markering (zie VoxelWorld.markering) toe aan een materiaal: binnen de rechthoek krijgt het blok de
// kleur van de markering, met het licht en de textuur (helderheid) er nog in, zoals gekleurde terracotta.
function markeerbaar(mat, uniforms) {
  const eerder = mat.onBeforeCompile, sleutel = mat.customProgramCacheKey?.call(mat) ?? '';
  mat.onBeforeCompile = (shader, renderer) => {
    eerder.call(mat, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
varying vec3 vMarkWp;
varying vec3 vMarkCel;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vec3 markWp = (modelMatrix * vec4(transformed, 1.0)).xyz;
vMarkWp = markWp;
// Een klein stukje het blok in (tegen de normaal in): floor() geeft dan het blok waar dit vlak bij hoort.
// Klein, want tapijt is maar 1/16 dik.
vMarkCel = markWp - normalize(mat3(modelMatrix) * normal) * 0.01;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec4 uMarkBox;
uniform vec3 uMarkKleur;
uniform float uMarkMate;
uniform sampler2D uBlokTex;
uniform vec2 uBlokMaat;
uniform float uBlokAan;
uniform vec3 uLavaKleuren[3];
uniform sampler2D uBarstTex;
varying vec3 vMarkWp;
varying vec3 vMarkCel;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
if (uMarkMate > 0.0 && all(greaterThanEqual(vMarkWp.xz, uMarkBox.xy)) && all(lessThanEqual(vMarkWp.xz, uMarkBox.zw))) {
  float helder = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
  diffuseColor.rgb = mix(diffuseColor.rgb, uMarkKleur * (0.45 + 0.75 * helder), uMarkMate);
}
if (uBlokAan > 0.5) {
  vec3 cel = floor(vMarkCel);
  vec4 lm = texelFetch(uBlokTex, ivec2(clamp(cel.xz, vec2(0.0), uBlokMaat - 1.0)), 0);
  if (lm.a > 0.0 && abs(lm.r * 255.0 - 1.0 - cel.y) < 0.5) {
    float fase = lm.g * 255.0;
    if (lm.b < 0.5 / 255.0) {
      // Kleur (De vloer is lava).
      vec3 k = fase < 0.5 ? uLavaKleuren[0] : fase < 1.5 ? uLavaKleuren[1] : uLavaKleuren[2];
      float helder = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
      diffuseColor.rgb = mix(diffuseColor.rgb, k * (0.5 + 0.7 * helder), 0.94);
    } else {
      // Barst (Brekende grond): 16×16 pixels per vlak, zoals de blokken. Welk vlak: de kant waar de normaal heen wijst.
      vec3 n = abs(vMarkWp - vMarkCel), l = clamp(vMarkWp - cel, 0.0, 0.999);
      vec2 uv = n.y > n.x && n.y > n.z ? l.xz : n.x > n.z ? l.zy : l.xy;
      float b = texelFetch(uBarstTex, ivec2(floor(uv * 16.0)) + ivec2(0, 16 * int(fase + 0.5)), 0).r;
      diffuseColor.rgb *= 1.0 - 0.8 * b;
    }
  }
}`);
  };
  mat.customProgramCacheKey = () => sleutel + '+markering';
}

// Barsten zoals het breken van een blok in Minecraft: 3 stappen van 16×16 pixels onder elkaar (16 × 48), elke stap
// bouwt verder op de vorige. Dunne donkere lijnen die vanuit het midden uitwaaieren en zich vertakken. 0 = niets,
// 255 = barst (in de shader: donkerder). Vast patroon (eigen random met vaste start), dus elk blok barst hetzelfde.
function barstTextuur() {
  const out = new Uint8Array(16 * 48), grid = new Uint8Array(256);
  let seed = 11;
  const rnd = () => ((seed = Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9 | 0) >>> 0) / 4294967296;
  const zet = (x, y) => { const px = Math.floor(x), py = Math.floor(y); if (px >= 0 && py >= 0 && px < 16 && py < 16) grid[py * 16 + px] = 1; };
  // Hoofdtakken vanuit het midden, verdeeld over de rondte; per stap groeien ze verder en komen er zijtakken bij.
  const takken = [];
  for (let k = 0; k < 4; k++) takken.push({ x: 7.5, y: 7.5, a: k * Math.PI / 2 + rnd() * 1.2, punten: [] });
  const stappen = [{ groei: 3, zij: 0 }, { groei: 3, zij: 3 }, { groei: 4, zij: 5 }];
  stappen.forEach(({ groei, zij }, st) => {
    for (let k = 0; k < zij; k++) {
      // Zijtak: vanaf een punt op een bestaande tak, schuin weg.
      const ouder = takken[Math.floor(rnd() * takken.length)], van = ouder.punten[Math.floor(rnd() * ouder.punten.length)];
      if (van) takken.push({ x: van[0], y: van[1], a: ouder.a + (rnd() < 0.5 ? -1 : 1) * (0.7 + rnd() * 0.6), punten: [] });
    }
    for (const t of takken) for (let j = 0; j < groei; j++) {
      t.a += (rnd() - 0.5) * 0.6;
      t.x += Math.cos(t.a); t.y += Math.sin(t.a);
      zet(t.x, t.y); t.punten.push([t.x, t.y]);
    }
    for (let i = 0; i < 256; i++) out[st * 256 + i] = grid[i] ? 255 : 0;
  });
  return out;
}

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
