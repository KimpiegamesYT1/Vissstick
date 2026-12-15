// Blokkige wezens (koe, varken, schaap; later zombie, vleermuis, draak) zoals in Minecraft, uit een paar boxen per soort.
//
// Per soort één InstancedMesh (één draw call, geen als er geen zijn). De geometrie is alle boxen van die soort samen; de
// loopanimatie zit in de vertex shader (CPU schrijft alleen een matrix en aLoop per dier).
//
// Ruimte van een wezen (lokaal): voeten op y = 0, het midden van het lijf op x = 0 en z = 0, KIJKRICHTING = +x.
//   x = vooruit/achteruit, y = omhoog, z = opzij. Maten zijn in pixels (1 pixel = 1/16 blok, zoals Minecraft).
//
// Richting in de wereld: hoek 0 = +x, de hoek draait tegen de klok in van boven gezien. Het wezen kijkt dus naar
// (cos hoek, sin hoek) in x/z, en een kudde zet gewoon hoek = Math.atan2(dz, dx).
//   Let op: Three's rotatie om de y-as is voor +x -> +z een NEGATIEVE hoek (Ry(t) draait +x naar (cos t, -sin t) in x/z).
//   Daarom staat in update() de quaternion op -hoek om y. Wie zelf een matrix bouwt, moet dat ook doen.
//
// Een deel (box) in SOORTEN[naam].delen:
//   { naam, maat: [x, y, z], midden: [x, y, z], draaipunt: [x, y, z], as: 'x' | 'z', zwaai: [amplitude (rad), fase], verf }
//   - midden: het midden van de box in lokale ruimte (pixels); draaipunt: het punt waar het deel om draait (heup, schouder).
//   - as 'z': draait om de zijas, dus zwaait naar voren/achteren (poten, armen vooruit, kop knikt).
//     as 'x': draait om de lengteas, dus zwaait naar opzij (vleugels van een vleermuis of draak).
//   - hoek = amplitude * sin(uTijd * tempo + fase van het wezen + fase van het deel); tempo 0 = stilstaan.
//   - verf(v): tekent één vlak in de atlas (zie maakVerf). Vlakken: 'px' (voor), 'nx' (achter), 'py' (boven),
//     'ny' (onder), 'pz' en 'nz' (zijkanten).
// Een nieuwe soort is dus alleen nieuwe data (zombie: armen as 'z' vooruit gedraaid en benen; vleermuis: vleugels as 'x').

import * as THREE from '/vendor/three/three.module.js';

const PX = 1 / 16;
const ATLAS_BREEDTE = 128;
const VLAKKEN = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];   // zelfde volgorde als THREE.BoxGeometry (6 vertices per vlak, non-indexed)

// ---------- Pixeltekenen ----------

function hash(a, b, c) {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// v: { vlak, w, h, zaad, pix, vul, blok }
//   pix(x, y, [r,g,b], ruis = 0.05)  één pixel met een beetje ruis in de helderheid
//   vul([r,g,b], ruis = 0.05)        het hele vlak
//   blok(x, y, grootte)              0..1 vaste ruis per blokje van grootte x grootte pixels (voor vlekken)
export function maakVerf(data, tegel, vlak, zaad) {
  const { x: ox, y: oy, w, h } = tegel;
  const v = {
    vlak, w, h, zaad,
    pix(x, y, k, ruis = 0.05) {
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      const f = 1 + (hash(x, y, zaad + 7) - 0.5) * 2 * ruis;
      const o = ((oy + y) * ATLAS_BREEDTE + ox + x) * 4;
      data[o] = k[0] * f; data[o + 1] = k[1] * f; data[o + 2] = k[2] * f; data[o + 3] = 255;
    },
    vul(k, ruis = 0.05) { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) v.pix(x, y, k, ruis); },
    blok(x, y, g) { return hash(Math.floor(x / g), Math.floor(y / g), zaad); },
  };
  return v;
}

export const zijkant = v => v.vlak !== 'py' && v.vlak !== 'ny';

// Twee ogen op een voorvlak: (wit, donker) op rij y, met x1 de linkerkant en x2 de rechterkant (gespiegeld).
export function ogen(v, y, x1, x2) {
  v.pix(x1, y, WIT, 0); v.pix(x1 + 1, y, OOG, 0);
  v.pix(x2, y, WIT, 0); v.pix(x2 - 1, y, OOG, 0);
}

// ---------- Kleuren ----------

const WIT = [236, 236, 230], OOG = [28, 26, 34];
const KOE_BRUIN = [96, 64, 40], KOE_ZWART = [36, 32, 30], KOE_HOORN = [222, 216, 192], KOE_SNUIT = [214, 184, 162];
const KOE_ROZE = [226, 150, 160], KOE_HOEF = [64, 54, 48];
const VARKEN = [240, 162, 172], VARKEN_SNUIT = [222, 124, 136], VARKEN_NEUS = [138, 70, 82], VARKEN_HOEF = [204, 126, 140];
const WOL = [236, 236, 232], WOL_SCHAAD = [214, 214, 208], SCHAAP_HUID = [188, 168, 148], SCHAAP_HOEF = [96, 84, 74];

// ---------- Verf per deel ----------

// Koe: bruin met zwarte en witte vlekken.
function koeVlekken(v) {
  for (let y = 0; y < v.h; y++) for (let x = 0; x < v.w; x++) {
    const n = v.blok(x, y, 3);
    v.pix(x, y, n > 0.76 ? WIT : n > 0.58 ? KOE_ZWART : KOE_BRUIN, 0.06);
  }
}
function koeKop(v) {
  v.vul(KOE_BRUIN, 0.06);
  if (v.vlak === 'px') {
    ogen(v, 3, 1, v.w - 2);
    for (let x = 3; x < 5; x++) for (let y = 0; y < 2; y++) v.pix(x, y, WIT, 0.03);   // witte bles boven op de neus
  } else if (zijkant(v)) {
    for (let y = 0; y < v.h; y++) for (let x = 0; x < v.w; x++) if (v.blok(x, y, 3) > 0.72) v.pix(x, y, WIT, 0.05);
  }
}
function koeHoorn(v) { v.vul(KOE_HOORN, 0.05); }
function koeSnuit(v) {
  v.vul(KOE_SNUIT, 0.04);
  if (v.vlak === 'px') { v.pix(1, 1, VARKEN_NEUS, 0); v.pix(v.w - 2, 1, VARKEN_NEUS, 0); }
}
function koeUier(v) { v.vul(KOE_ROZE, 0.05); }
function koePoot(v) {
  koeVlekken(v);
  if (zijkant(v)) for (let y = v.h - 2; y < v.h; y++) for (let x = 0; x < v.w; x++) v.pix(x, y, KOE_HOEF, 0.05);
}

// Varken: roze, snuit donkerroze met neusgaten.
function varkenLijf(v) { v.vul(VARKEN, 0.045); }
function varkenKop(v) {
  v.vul(VARKEN, 0.045);
  if (v.vlak === 'px') ogen(v, 3, 1, v.w - 2);
}
function varkenSnuit(v) {
  v.vul(VARKEN_SNUIT, 0.04);
  if (v.vlak === 'px') { v.pix(0, 1, VARKEN_NEUS, 0); v.pix(v.w - 1, 1, VARKEN_NEUS, 0); }
}
function varkenPoot(v) {
  v.vul(VARKEN, 0.045);
  if (zijkant(v)) for (let x = 0; x < v.w; x++) v.pix(x, v.h - 1, VARKEN_HOEF, 0.04);
}

// Schaap: witte lichtgevlekte wol, grijsbeige kop en poten.
function schaapWol(v) {
  v.vul(WOL, 0.05);
  for (let y = 0; y < v.h; y++) for (let x = 0; x < v.w; x++) if (v.blok(x, y, 2) > 0.8) v.pix(x, y, WOL_SCHAAD, 0.04);
}
function schaapKop(v) {
  v.vul(SCHAAP_HUID, 0.05);
  if (v.vlak === 'px') ogen(v, 2, 1, v.w - 2);
}
function schaapPoot(v) {
  v.vul(SCHAAP_HUID, 0.05);
  if (zijkant(v)) for (let y = v.h - 2; y < v.h; y++) for (let x = 0; x < v.w; x++) v.pix(x, y, SCHAAP_HOEF, 0.05);
}

// ---------- De soorten ----------

// Vier poten: voor- en achterpoten lopen tegengesteld (galop); links en rechts een klein beetje uit de pas.
// x en z: afstand van het midden tot het midden van een poot; hoogte: pootlengte (het draaipunt is de heup bovenaan).
// wol: een wolblok om het bovenste stuk van elke poot (schaap).
export function poten({ x, z, b = 4, hoogte, verf, amp = 0.85, wol = null }) {
  const uit = [];
  for (const [sx, sz, fase] of [[1, -1, 0], [1, 1, 0.35], [-1, -1, Math.PI], [-1, 1, Math.PI + 0.35]]) {
    uit.push({ naam: 'poot', maat: [b, hoogte, b], midden: [sx * x, hoogte / 2, sz * z],
      draaipunt: [sx * x, hoogte, sz * z], as: 'z', zwaai: [amp, fase], verf });
    if (wol) uit.push({ naam: 'pootwol', maat: [b + 1, 5, b + 1], midden: [sx * x, hoogte - 2.5, sz * z],
      draaipunt: [sx * x, hoogte, sz * z], as: 'z', zwaai: [amp, fase], verf: wol });
  }
  return uit;
}

// De kop knikt licht mee met de galop (om de nek), alle delen van de kop met dezelfde zwaai.
const KOP = [0.12, 1.1];
export function kopdeel(naam, maat, midden, nek, verf) {
  return { naam, maat, midden, draaipunt: nek, as: 'z', zwaai: KOP, verf };
}
export const stil = (naam, maat, midden, verf) => ({ naam, maat, midden, draaipunt: midden, as: 'z', zwaai: [0, 0], verf });

export const SOORT_NAMEN = ['koe', 'varken', 'schaap'];

export const SOORTEN = {
  koe: {
    delen: [
      stil('lijf', [18, 10, 12], [0, 17, 0], koeVlekken),                    // lijf 12 breed, 10 hoog, 18 lang
      kopdeel('kop', [6, 8, 8], [11, 20, 0], [8, 19, 0], koeKop),             // kop 8 x 8 x 6
      kopdeel('hoorn', [1, 3, 1], [11, 25.5, -4.5], [8, 19, 0], koeHoorn),
      kopdeel('hoorn', [1, 3, 1], [11, 25.5, 4.5], [8, 19, 0], koeHoorn),
      kopdeel('snuit', [1, 3, 6], [14.5, 17.5, 0], [8, 19, 0], koeSnuit),
      stil('uier', [4, 2, 4], [-4, 11, 0], koeUier),
      ...poten({ x: 5.5, z: 4, hoogte: 12, verf: koePoot }),                  // poten 4 x 12 x 4
    ],
  },
  varken: {
    delen: [
      stil('lijf', [16, 8, 10], [0, 10, 0], varkenLijf),                      // lijf 10 x 8 x 16
      kopdeel('kop', [8, 8, 8], [11, 11, 0], [7, 11, 0], varkenKop),          // kop 8 x 8 x 8
      kopdeel('snuit', [1, 3, 4], [15.5, 9.5, 0], [7, 11, 0], varkenSnuit),
      ...poten({ x: 5.5, z: 3, hoogte: 6, verf: varkenPoot, amp: 0.95 }),     // poten 4 x 6 x 4
    ],
  },
  schaap: {
    delen: [
      stil('wol', [18, 11, 12], [0, 17.5, 0], schaapWol),                     // wollig lijf
      kopdeel('kop', [8, 6, 6], [12, 20, 0], [9, 19, 0], schaapKop),
      kopdeel('kopwol', [6, 3, 6], [10.5, 24, 0], [9, 19, 0], schaapWol),
      ...poten({ x: 5.5, z: 4, hoogte: 12, verf: schaapPoot, wol: schaapWol }),
    ],
  },
};

// Hoogte (blokken) van elke soort, handig voor wie ze op een vloer wil zetten.
function zetHoogte(s) { s.hoogte = Math.max(...s.delen.map(d => d.midden[1] + d.maat[1] / 2)) * PX; }
for (const s of Object.values(SOORTEN)) zetHoogte(s);

// Een soort uit een eigen bestand (js/soorten/<naam>.js) aanmelden. Dat bestand roept dit bovenaan (bij het laden) aan, dus
// vóór new Wezens(): de constructor maakt meshes voor alle soorten die dan bekend zijn. Geeft de index in SOORT_NAMEN terug
// (dat getal gaat in kudde.soort). Een soort die nooit getoond wordt kost niets per frame (mesh.visible = false).
export function registreerSoort(naam, soort) {
  const i = SOORT_NAMEN.indexOf(naam);
  if (i >= 0) return i;
  zetHoogte(soort);
  SOORTEN[naam] = soort;
  SOORT_NAMEN.push(naam);
  return SOORT_NAMEN.length - 1;
}

// ---------- Geometrie en atlas per soort ----------

function bouwSoort(delen) {
  // 1. Elk vlak van elk deel krijgt een tegel in de atlas (planken van links naar rechts).
  const tegels = [];
  let x = 0, y = 0, rij = 0;
  for (const d of delen) {
    const [bx, by, bz] = d.maat;
    const mt = { px: [bz, by], nx: [bz, by], py: [bx, bz], ny: [bx, bz], pz: [bx, by], nz: [bx, by] };
    for (const vlak of VLAKKEN) {
      const [w, h] = mt[vlak];
      if (x + w > ATLAS_BREEDTE) { x = 0; y += rij + 1; rij = 0; }
      tegels.push({ x, y, w, h });
      x += w + 1; rij = Math.max(rij, h);
    }
  }
  const hoogteAtlas = y + rij;

  // 2. Tekenen.
  const data = new Uint8ClampedArray(ATLAS_BREEDTE * hoogteAtlas * 4);
  delen.forEach((d, di) => VLAKKEN.forEach((vlak, vi) => {
    const t = tegels[di * 6 + vi];
    d.verf(maakVerf(data, t, vlak, di * 6 + vi + 1));
  }));
  const cv = document.createElement('canvas');
  cv.width = ATLAS_BREEDTE; cv.height = hoogteAtlas;
  cv.getContext('2d').putImageData(new ImageData(data, ATLAS_BREEDTE, hoogteAtlas), 0, 0);
  const map = new THREE.CanvasTexture(cv);
  map.magFilter = THREE.NearestFilter; map.minFilter = THREE.NearestFilter; map.generateMipmaps = false;
  map.colorSpace = THREE.SRGBColorSpace;

  // 3. Alle boxen samen in één geometrie.
  const pos = [], nor = [], uv = [], dp = [], zw = [], as = [], md = [];
  delen.forEach((d, di) => {
    const b = new THREE.BoxGeometry(d.maat[0] * PX, d.maat[1] * PX, d.maat[2] * PX).toNonIndexed();
    const p = b.attributes.position, n = b.attributes.normal, t = b.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const tg = tegels[di * 6 + Math.floor(i / 6)];
      pos.push(p.getX(i) + d.midden[0] * PX, p.getY(i) + d.midden[1] * PX, p.getZ(i) + d.midden[2] * PX);
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      // Een halve tegelpixel-inset (0,02) tegen doorlekken van het buurvlak; v loopt omhoog, het canvas omlaag.
      uv.push((tg.x + 0.02 + t.getX(i) * (tg.w - 0.04)) / ATLAS_BREEDTE,
        1 - (tg.y + 0.02 + (1 - t.getY(i)) * (tg.h - 0.04)) / hoogteAtlas);
      dp.push(d.draaipunt[0] * PX, d.draaipunt[1] * PX, d.draaipunt[2] * PX);
      zw.push(d.zwaai[0], d.zwaai[1]);
      as.push(d.as === 'z' ? 1 : 0);
      md.push(d.midden[0] * PX, d.midden[1] * PX, d.midden[2] * PX);   // voor de omlijning (markeer)
    }
    b.dispose();
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aDraaipunt', new THREE.Float32BufferAttribute(dp, 3));
  geo.setAttribute('aZwaai', new THREE.Float32BufferAttribute(zw, 2));
  geo.setAttribute('aAs', new THREE.Float32BufferAttribute(as, 1));
  geo.setAttribute('aMidden', new THREE.Float32BufferAttribute(md, 3));
  return { geo, map };
}

// ---------- Shader ----------

const KOP_GLSL = `
uniform float uTijd;
attribute vec3 aDraaipunt;
attribute vec2 aZwaai;
attribute float aAs;
attribute vec2 aLoop;   // x: fase van het wezen, y: tempo (0 = stil)
attribute float aRood;  // 0..1: kleur naar rood mengen (klap, doodsanimatie); 0 voor kuddes zonder kudde.rood
varying float vRood;
float wezenHoek() {
  return aLoop.y > 0.0 ? aZwaai.x * sin(uTijd * aLoop.y + aLoop.x + aZwaai.y) : 0.0;
}
// Draait v om het punt p over hoek a: as 0 = x (zijwaarts zwaaien), as 1 = z (voor/achter zwaaien).
vec3 wezenDraai(vec3 v, vec3 p, float a, float as) {
  vec3 d = v - p;
  float c = cos(a), s = sin(a);
  d = as < 0.5 ? vec3(d.x, c * d.y - s * d.z, s * d.y + c * d.z) : vec3(c * d.x - s * d.y, s * d.x + c * d.y, d.z);
  return p + d;
}
`;

function maakMateriaal(map, tijd) {
  const mat = new THREE.MeshLambertMaterial({ map });
  mat.onBeforeCompile = shader => {
    shader.uniforms.uTijd = tijd;
    shader.vertexShader = KOP_GLSL + shader.vertexShader
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
  objectNormal = wezenDraai(objectNormal, vec3(0.0), wezenHoek(), aAs);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  transformed = wezenDraai(transformed, aDraaipunt, wezenHoek(), aAs);
  vRood = aRood;`);
    shader.fragmentShader = 'varying float vRood;\n' + shader.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.1, 0.08), vRood * 0.65);`);
  };
  mat.customProgramCacheKey = () => 'vissstick-wezens';
  return mat;
}

// Omlijning van één gemarkeerd wezen (markeer): dezelfde boxen en dezelfde loopanimatie, maar elke box `uDik` groter
// (per as, vanaf het midden van de box). xray = false: alleen de achterkanten, ondoorzichtig → een rand om het lijf waar
// je het ziet. xray = true: de boxen zelf, alleen waar er iets VOOR zit (GreaterDepth), doorzichtig → silhouet door muren.
function maakOmlijning(tijd, kleur, xray) {
  const mat = new THREE.MeshBasicMaterial({ color: kleur, side: xray ? THREE.FrontSide : THREE.BackSide, fog: false,
    transparent: xray, opacity: xray ? 0.35 : 1, depthWrite: false, depthFunc: xray ? THREE.GreaterDepth : THREE.LessEqualDepth });
  const dik = { value: xray ? 0 : 0.045 };
  mat.onBeforeCompile = shader => {
    shader.uniforms.uTijd = tijd;
    shader.uniforms.uDik = dik;
    shader.vertexShader = KOP_GLSL + 'attribute vec3 aMidden;\nuniform float uDik;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  transformed += sign(transformed - aMidden) * uDik;
  transformed = wezenDraai(transformed, aDraaipunt, wezenHoek(), aAs);
  vRood = aRood;`);
  };
  mat.customProgramCacheKey = () => 'vissstick-omlijning-' + (xray ? 'x' : 'r');
  return mat;
}

// ---------- Wezens ----------

export class Wezens {
  // max: hoogstens zoveel dieren per soort (vooraf gemaakt, daarboven wordt genegeerd).
  constructor({ max = 128 } = {}) {
    this.max = max;
    this.group = new THREE.Group();
    this.klaar = false;   // de pagina zet dit op true als de shaders gecompileerd zijn; tot dan staat er per soort 1 onschuldig dier
    this.kuddes = new Map();
    this.uTijd = { value: 0 };
    this.tel = new Int32Array(SOORT_NAMEN.length);
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion();
    this.pos = new THREE.Vector3(); this.schaal = new THREE.Vector3();
    this.loopArr = [];
    this.mark = null;          // markeer(): { id, i, kleur }
    this.kleurTmp = new THREE.Color();
    this.roodArr = [];
    this.roodVuil = false;   // stond er vorig frame rood in de buffers (dan nog één keer nullen)
    this.meshes = SOORT_NAMEN.map(naam => {
      const { geo, map } = bouwSoort(SOORTEN[naam].delen);
      const loop = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2);
      loop.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aLoop', loop);
      this.loopArr.push(loop.array);
      const rood = new THREE.InstancedBufferAttribute(new Float32Array(max), 1);
      rood.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aRood', rood);
      this.roodArr.push(rood.array);
      const mesh = new THREE.InstancedMesh(geo, maakMateriaal(map, this.uTijd), max);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.castShadow = false; mesh.receiveShadow = false;
      // Wezens horen WEL in de diepte voor GTAO. Sloeg je ze over, dan rekende GTAO de schaduw van de muur of
      // vloer erachter uit en tekende die over het wezen heen, zodat het doorzichtig leek. Eén instanced mesh per
      // soort kost in de dieptepass maar één draw call.
      mesh.userData.noAO = false;
      // Eén dier ver onder de map en piepklein, zodat de shader meecompileert zonder dat je iets ziet.
      this.pos.set(0, -1000, 0); this.q.identity(); this.schaal.set(0.001, 0.001, 0.001);
      mesh.setMatrixAt(0, this.m.compose(this.pos, this.q, this.schaal));
      mesh.count = 1;
      mesh.visible = true;
      this.group.add(mesh);
      return mesh;
    });
  }

  // Een kudde tonen (id: 'stormloop', later 'draken', ...), of null = weg.
  // kudde = { n, soort: Uint8Array (index in SOORT_NAMEN), x, y, z, px, py, pz, hoek, schaal, fase, tempo: Float32Array }
  //   y = onderkant van de poten; hoek = looprichting (0 = +x, tegen de klok in van boven gezien: atan2(dz, dx)).
  //   Optioneel kantel: Float32Array, de neus omhoog (+) of omlaag (-) in radialen, om de zijas (voor vliegende wezens).
  //   Optioneel rood: Float32Array 0..1, per wezen de kleur naar rood mengen (klap, dood). Kost niets zonder kudde.rood.
  //   Optioneel rol: Float32Array in radialen, het wezen kantelt om zijn lengteas (x) naar opzij (omvallen); wordt niet met
  //   kantel gecombineerd. De draaiing is om de voeten: leg zelf een stukje op y bij zodat het wezen niet in de grond zakt.
  zet(id, kudde) {
    if (kudde) this.kuddes.set(id, kudde); else this.kuddes.delete(id);
  }

  // Eén wezen markeren met een omlijning (toeschouwer: de gekozen speler), of markeer(null) = geen.
  // id = de kudde, i = de index in die kudde. Kleur: hex. Kost twee extra draw calls, alleen als er iets gemarkeerd is.
  markeer(id, i = 0, kleur = 0xffd23f) {
    this.mark = id ? { id, i, kleur } : null;
  }

  // De twee omlijningsmeshes voor soort s (bij het eerste gebruik): eigen geometrie die de boxen deelt, met eigen
  // aLoop/aRood voor één exemplaar.
  omlijning(s) {
    this.omlijn ||= [];
    if (this.omlijn[s]) return this.omlijn[s];
    const bron = this.meshes[s].geometry, geo = new THREE.BufferGeometry();
    for (const naam of ['position', 'normal', 'uv', 'aDraaipunt', 'aZwaai', 'aAs', 'aMidden']) geo.setAttribute(naam, bron.attributes[naam]);
    geo.setAttribute('aLoop', new THREE.InstancedBufferAttribute(new Float32Array(2), 2));
    geo.setAttribute('aRood', new THREE.InstancedBufferAttribute(new Float32Array(1), 1));
    const paar = [false, true].map(xray => {
      const me = new THREE.InstancedMesh(geo, maakOmlijning(this.uTijd, 0xffd23f, xray), 1);
      me.frustumCulled = false; me.castShadow = me.receiveShadow = false;
      me.userData.noAO = true;
      me.renderOrder = xray ? 17 : 0;
      me.visible = false;
      this.group.add(me);
      return me;
    });
    return (this.omlijn[s] = paar);
  }

  // Elk frame. alpha: hoever we tussen de vorige en de huidige ramp-tick zijn (0..1).
  update(dt, alpha = 1) {
    this.uTijd.value += dt;
    if (!this.klaar) return;
    const { tel, m, q, pos, schaal, meshes, max } = this;
    tel.fill(0);
    const loopArr = this.loopArr, roodArr = this.roodArr;
    // Gemarkeerd wezen: onthouden waar het staat (in de lus hieronder), daarna de omlijning erop zetten.
    const mark = this.mark && this.kuddes.get(this.mark.id) ? (this.markTmp ||= { m: new THREE.Matrix4() }) : null;
    if (mark) { mark.k = this.kuddes.get(this.mark.id); mark.i = this.mark.i; mark.s = -1; }
    let heeftRood = false;
    for (const k of this.kuddes.values()) if (k.rood) { heeftRood = true; break; }
    const roodSchrijf = heeftRood || this.roodVuil;
    for (const k of this.kuddes.values()) {
      for (let i = 0; i < k.n; i++) {
        const s = k.soort[i], idx = tel[s];
        if (idx >= max) continue;
        tel[s] = idx + 1;
        pos.set(k.px[i] + (k.x[i] - k.px[i]) * alpha, k.py[i] + (k.y[i] - k.py[i]) * alpha, k.pz[i] + (k.z[i] - k.pz[i]) * alpha);
        // Draaien om y over -hoek (zie de uitleg bovenaan): quaternion (0, sin(t/2), 0, cos(t/2)) met t = -hoek.
        const h = -k.hoek[i] * 0.5;
        if (k.rol && k.rol[i] !== 0) {
          // Omvallen: eerst rollen om de lengteas (x), dan draaien om y: q = qy * qx.
          const t = k.rol[i] * 0.5, sy = Math.sin(h), cy = Math.cos(h), sx = Math.sin(t), cx = Math.cos(t);
          q.set(cy * sx, sy * cx, -sy * sx, cy * cx);
        } else if (k.kantel && k.kantel[i] !== 0) {
          // Eerst kantelen om de lokale z-as (neus = +x omhoog), dan draaien om y: q = qy * qz.
          const t = k.kantel[i] * 0.5, sy = Math.sin(h), cy = Math.cos(h), sz = Math.sin(t), cz = Math.cos(t);
          q.set(sy * sz, sy * cz, cy * sz, cy * cz);
        } else q.set(0, Math.sin(h), 0, Math.cos(h));
        const sc = k.schaal[i];
        schaal.set(sc, sc, sc);
        meshes[s].setMatrixAt(idx, m.compose(pos, q, schaal));
        if (mark && mark.k === k && mark.i === i) { mark.s = s; mark.m.copy(m); mark.fase = k.fase[i]; mark.tempo = k.tempo[i]; }
        loopArr[s][idx * 2] = k.fase[i];
        loopArr[s][idx * 2 + 1] = k.tempo[i];
        if (roodSchrijf) roodArr[s][idx] = k.rood ? k.rood[i] : 0;
      }
    }
    for (let s = 0; s < meshes.length; s++) {
      const me = meshes[s], n = tel[s];
      me.count = n;
      me.visible = n > 0;
      if (n > 0) {
        me.instanceMatrix.clearUpdateRanges(); me.instanceMatrix.addUpdateRange(0, n * 16); me.instanceMatrix.needsUpdate = true;
        const l = me.geometry.attributes.aLoop;
        l.clearUpdateRanges(); l.addUpdateRange(0, n * 2); l.needsUpdate = true;
        if (roodSchrijf) {
          const r = me.geometry.attributes.aRood;
          r.clearUpdateRanges(); r.addUpdateRange(0, n); r.needsUpdate = true;
        }
      }
    }
    this.roodVuil = heeftRood;
    // Omlijning: alleen op de soort van het gemarkeerde wezen.
    if (this.omlijn) for (let s = 0; s < this.omlijn.length; s++) if (this.omlijn[s] && (!mark || mark.s !== s)) for (const me of this.omlijn[s]) me.visible = false;
    if (mark && mark.s >= 0) {
      for (const me of this.omlijning(mark.s)) {
        me.setMatrixAt(0, mark.m); me.instanceMatrix.needsUpdate = true;
        const l = me.geometry.attributes.aLoop;
        l.array[0] = mark.fase; l.array[1] = mark.tempo; l.needsUpdate = true;
        if (!me.material.color.equals(this.kleurTmp.setHex(this.mark.kleur))) me.material.color.setHex(this.mark.kleur);
        me.count = 1; me.visible = true;
      }
    }
  }

  // Meshes uit de scene en geheugen vrij.
  weg() {
    for (const me of this.meshes) {
      me.removeFromParent();
      me.material.map.dispose();
      me.material.dispose();
      me.geometry.dispose();
      me.dispose?.();
    }
    this.kuddes.clear();
  }
}
