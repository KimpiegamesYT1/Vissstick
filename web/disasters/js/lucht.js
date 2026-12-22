// Lucht van Disasters: koepel met kleurverloop, gloed en zachte stralen rond de zon, een vierkante pixelzon en
// blokwolken met diepte. Alles zit in de shader van de koepel of in een paar kleine meshes: geen extra render-passes.

import * as THREE from '/vendor/three/three.module.js';

const STRAAL = 450;

// Koepel + zon. horizon = de mist-/achtergrondkleur (onder aan de koepel precies gelijk, dus geen rand).
// De pagina stuurt bij via material.color (blind/tint) en userData.tint (weer van rampen en de gloed van de zon).
export function maakLucht(zonRichting, horizon) {
  const uniforms = {
    uLuchtTint: { value: new THREE.Color() }, uLuchtMate: { value: 0 },
    uZon: { value: zonRichting.clone() },
    uGloed: { value: new THREE.Color(0xffe2a8) },
    uGloedSterkte: { value: 1 },      // 0 = geen gloed (zwaar weer), >1 = Zonnevlam
    uHorizon: { value: horizon.clone() },
    uLaag: { value: new THREE.Color(0x9fcaf4) }, uMidden: { value: new THREE.Color(0x5c9be4) }, uTop: { value: new THREE.Color(0x2f66bd) },
  };
  const mat = new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, depthWrite: false });
  mat.userData.tint = uniforms;
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = 'varying vec3 vRicht;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRicht = position;');
    sh.fragmentShader = `uniform vec3 uLuchtTint, uZon, uGloed, uHorizon, uLaag, uMidden, uTop;
uniform float uLuchtMate, uGloedSterkte;
varying vec3 vRicht;
` + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  {
    vec3 d = normalize(vRicht);
    float h = max(d.y, 0.0);
    vec3 lucht = mix(uHorizon, uLaag, smoothstep(0.0, 0.16, h));
    lucht = mix(lucht, uMidden, smoothstep(0.12, 0.45, h));
    lucht = mix(lucht, uTop, smoothstep(0.4, 1.0, h));
    float s = max(dot(d, uZon), 0.0);
    // Warme nevel langs de horizon aan de kant van de zon.
    float kant = max(dot(normalize(d.xz + 1e-5), normalize(uZon.xz)), 0.0);
    lucht = mix(lucht, vec3(1.0, 0.82, 0.6), pow(1.0 - h, 5.0) * kant * kant * 0.45 * min(uGloedSterkte, 1.0));
    // Gloed (breed, smal en een kern) en zachte stralen.
    vec3 t1 = normalize(cross(vec3(0.0, 1.0, 0.0), uZon)), t2 = cross(uZon, t1);
    float a = atan(dot(d, t2), dot(d, t1) + 1e-5);
    float stralen = (0.5 + 0.5 * sin(a * 11.0)) * (0.5 + 0.5 * sin(a * 7.0 + 1.7));
    lucht += uGloed * uGloedSterkte * (pow(s, 6.0) * 0.12 + pow(s, 40.0) * 0.22 + pow(s, 400.0) * 0.5 + stralen * pow(s, 18.0) * 0.22);
    diffuseColor.rgb *= lucht;
    diffuseColor.rgb = mix(diffuseColor.rgb, uLuchtTint * (0.55 + 0.7 * dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), uLuchtMate);
  }`);
  };
  const koepel = new THREE.Mesh(new THREE.SphereGeometry(STRAAL, 32, 16), mat);
  koepel.renderOrder = -1;
  // De lucht hoort niet in de diepte voor GTAO.
  koepel.userData.noAO = true;

  const zon = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshBasicMaterial({
    map: zonTextuur(), color: 0xfff6d0, fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  zon.position.copy(zonRichting).multiplyScalar(420);
  zon.lookAt(0, 0, 0);
  koepel.add(zon);
  return { koepel, zon };
}

// Vierkante zon zoals in Minecraft: witte kern, gele rand en twee ringen die uitdoven.
function zonTextuur() {
  const N = 16, data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const d = Math.floor(Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)));   // 0..7
    const [r, g, b, a] = d <= 2 ? [255, 255, 255, 255] : d <= 4 ? [255, 244, 196, 255] : d === 5 ? [255, 214, 120, 190] : d === 6 ? [255, 190, 90, 70] : [255, 180, 80, 26];
    data.set([r, g, b, a], (y * N + x) * 4);
  }
  const t = new THREE.DataTexture(data, N, N);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}

// ---------- Wolken ----------
// Blokwolken van twee lagen: een platte onderkant en een kleinere bult erbovenop. Alleen de buitenvlakken worden
// gebouwd, met een lichte bovenkant en een blauwgrijze onderkant; dat geeft diepte zonder lichtberekening.
// Eén mesh per wolk en één gedeeld materiaal (userData.materiaal, voor de weerkleur).
const CEL = 6, HOOG = 3;
const VLAKKEN = [   // richting, 4 hoeken (in cellen), kleur
  { n: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], k: 0xffffff },
  { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], k: 0xb9c8e2 },
  { n: [1, 0, 0], c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], k: 0xe6ecf6 },
  { n: [-1, 0, 0], c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], k: 0xd5deee },
  { n: [0, 0, 1], c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], k: 0xf4f4f6 },
  { n: [0, 0, -1], c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], k: 0xdde4f0 },
];

function wolkGeometrie(rand) {
  const w = 5 + Math.floor(rand() * 5), d = 4 + Math.floor(rand() * 4);
  const vol = new Set();
  const stempel = (laag, n) => {
    for (let i = 0; i < n; i++) {
      const bw = 2 + Math.floor(rand() * 3), bd = 2 + Math.floor(rand() * 2);
      const x0 = Math.floor(rand() * (w - bw + 1)), z0 = Math.floor(rand() * (d - bd + 1));
      for (let x = x0; x < x0 + bw; x++) for (let z = z0; z < z0 + bd; z++)
        if (laag === 0 || vol.has(`${x},0,${z}`)) vol.add(`${x},${laag},${z}`);
    }
  };
  stempel(0, 5);
  stempel(1, 3);
  const pos = [], col = [], idx = [], kleur = new THREE.Color();
  for (const sleutel of vol) {
    const [x, y, z] = sleutel.split(',').map(Number);
    for (const v of VLAKKEN) {
      if (vol.has(`${x + v.n[0]},${y + v.n[1]},${z + v.n[2]}`)) continue;
      const basis = pos.length / 3;
      kleur.setHex(v.k);
      for (const [cx, cy, cz] of v.c) { pos.push((x + cx) * CEL, (y + cy) * HOOG, (z + cz) * CEL); col.push(kleur.r, kleur.g, kleur.b); }
      idx.push(basis, basis + 1, basis + 2, basis, basis + 2, basis + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}

// center = midden van de map, hoogte = hoogte van de map. De pagina laat de kinderen overdrijven (langs x).
export function maakWolken(center, hoogte) {
  const groep = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9 });
  let v = 7;
  const rand = () => (v = (v * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 26; i++) {
    const wolk = new THREE.Mesh(wolkGeometrie(rand), mat);
    wolk.position.set(center.x + (rand() - 0.5) * 500, hoogte + 35 + rand() * 20, center.z + (rand() - 0.5) * 500);
    groep.add(wolk);
  }
  groep.userData.center = center;
  groep.userData.materiaal = mat;
  groep.userData.noAO = true;   // doorzichtig: niet in de diepte voor GTAO
  return groep;
}
