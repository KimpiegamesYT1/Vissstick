// De skins uit de shop als blokkige 3D-hoofddeksels op de kop van andere spelers (js/spelers.js). Alleen beeld: geen
// hitbox, geen voordeel, en welke skin iemand draagt bepaalt de server (modules/skins.js). De 2D-art boven de
// profielfoto staat in web/skins.js; de id's zijn dezelfde.
//
//   const hoed = maakHoofddeksel(skin);   // Mesh, of null bij geen of een onbekende skin. Kind van de kop maken.
//   toonHoofddeksel(hoed, geest, mark);   // toeschouwer: doorzichtig; gevolgde speler: ná het silhouet van de kop
//   beweegHoofddeksel(hoed, t);           // alleen het aureool beweegt (rustig op en neer), t in seconden
//   hoed.userData.hoogte                  // blokken boven de kop (zo ver moet het naamkaartje omhoog)
//   ruimHoofddekselsOp();                 // gedeelde geometrie en materialen vrijgeven
//
// Eén geometrie per skin met kleuren per hoekpunt: 1 draw call per zichtbare drager. Maten in "kop-pixels" van 1/32 blok:
// de kop is x en z -8..8 en y 0..16 (draaipunt = nek), het gezicht zit op z = -8.
//
// Nieuwe skin: een functie in MODELLEN erbij (en de art in web/skins.js). scripts/disasters/test-hoofddeksels.js
// controleert dat elke skin uit modules/skins.js er een heeft.

import * as THREE from '/vendor/three/three.module.js';

const PIXEL = 0.5 / 16, KOP_TOP = 16;

// ---------- Blokjes samenvoegen ----------

// Hoeken per vlak (tegen de klok in van buiten gezien), met de helderheid voor modellen zonder lamplicht.
const VLAKKEN = [
  { n: [1, 0, 0], p: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], licht: 0.8 },
  { n: [-1, 0, 0], p: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], licht: 0.8 },
  { n: [0, 1, 0], p: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], licht: 1 },
  { n: [0, -1, 0], p: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], licht: 0.6 },
  { n: [0, 0, 1], p: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], licht: 0.9 },
  { n: [0, 0, -1], p: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], licht: 0.9 },
];

function bouwer(eigenLicht = false) {
  const pos = [], nor = [], kleur = [], index = [], c = new THREE.Color();
  return {
    // Blok van (x0,y0,z0) tot (x1,y1,z1) in kop-pixels; a < 1 = doorzichtig (alleen bij het aureool).
    blok(x0, y0, z0, x1, y1, z1, hex, a = 1) {
      c.setHex(hex);   // hex is sRGB, hoekpuntkleuren zijn lineair: setHex rekent dat om
      for (const v of VLAKKEN) {
        const i = pos.length / 3, l = eigenLicht ? v.licht : 1;
        for (const [px, py, pz] of v.p) {
          pos.push((px ? x1 : x0) * PIXEL, (py ? y1 : y0) * PIXEL, (pz ? z1 : z0) * PIXEL);
          nor.push(...v.n);
          if (eigenLicht) kleur.push(c.r * l, c.g * l, c.b * l, a); else kleur.push(c.r, c.g, c.b);
        }
        index.push(i, i + 1, i + 2, i, i + 2, i + 3);
      }
    },
    klaar() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(kleur, eigenLicht ? 4 : 3));
      g.setIndex(index);
      return g;
    },
  };
}

// ---------- De modellen ----------

const MODELLEN = {
  // Gestreepte kegel in treden, witte pluizenrand, gele pompon; een beetje scheef zoals in de shop.
  feest() {
    const b = bouwer(), ROZE = 0xff4f8b, GEEL = 0xffd23f, TURKOOIS = 0x3fd0c9, WIT = 0xffffff;
    // rand: pluisjes rondom
    b.blok(-6, 16, -6, 6, 17, 6, WIT);
    for (const [x, z] of [[-6.4, -6.4], [-1.2, -6.8], [4, -6.4], [-6.4, 4], [-1.2, 4.4], [4, 4], [-6.8, -1.2], [4.4, -1.2]])
      b.blok(x, 16, z, x + 2.4, 17.8, z + 2.4, WIT);
    // kegel: roze met twee gele strepen
    let y = 17;
    [5.4, 4.7, 4, 3.3, 2.6, 1.9, 1.2].forEach((r, i) => { b.blok(-r, y, -r, r, y + 1.8, r, i === 1 || i === 4 ? GEEL : ROZE); y += 1.8; });
    // stippen op de voorkant en opzij
    b.blok(-2.4, 21, -4.4, -0.8, 22.6, -4, TURKOOIS);
    b.blok(0.6, 24.6, -3, 2, 26, -2.6, TURKOOIS);
    b.blok(-4.4, 21, 0.5, -4, 22.6, 2.1, TURKOOIS);
    b.blok(4, 21, -2.1, 4.4, 22.6, -0.5, TURKOOIS);
    b.blok(-2.1, y - 0.4, -2.1, 2.1, y + 3.6, 2.1, GEEL);
    b.blok(-1.4, y + 2, -2.5, 0, y + 3.2, -2.1, 0xfff6c8);
    const g = b.klaar();
    g.translate(0, -16 * PIXEL, 0); g.rotateZ(-0.12); g.translate(0.02, 16 * PIXEL, 0);
    return g;
  },

  // Kaki hoed: brede rand vlak boven de ogen, bol met groene band, een visje en een kunstvlieg.
  visser() {
    const b = bouwer(), KAKI = 0xd9c58a, RAND = 0xa08a4c, BAND = 0x2f6b4a, VIS = 0x3fd0c9, VIN = 0x2fb6c9;
    b.blok(-11.5, 12.4, -11.5, 11.5, 14, 11.5, RAND);
    b.blok(-10, 14, -10, 10, 14.6, 10, KAKI);
    b.blok(-8.6, 14.4, -8.6, 8.6, 19.6, 8.6, KAKI);
    b.blok(-7.2, 19.6, -7.2, 7.2, 21.8, 7.2, KAKI);
    b.blok(-9, 14.4, -9, 9, 17, 9, BAND);
    // visje op de voorkant (kop naar links, staart naar rechts)
    b.blok(-3, 17.4, -9.8, 3, 20.6, -8.6, VIS);
    b.blok(3, 18.2, -9.5, 4.4, 19.8, -8.8, VIN);
    b.blok(4.4, 17.2, -9.5, 5.6, 20.8, -8.8, VIN);
    b.blok(-2, 19, -10.1, -0.8, 20.2, -9.8, 0x0e2a30);
    // vlieg: veren opzij met een haakje
    b.blok(-9.8, 16, -5, -9, 22.5, -3.4, 0xe0513f);
    b.blok(-10.2, 16.5, -3.4, -9.4, 21, -2, 0xffd23f);
    b.blok(-9.8, 14.8, -4.6, -9.2, 16, -4, 0xc9ced6);
    return b.klaar();
  },

  // Twee rode hoorns vooraan op het hoofd, eerst naar buiten en dan omhoog, met een lichtere punt.
  duivel() {
    const b = bouwer(), DONKER = 0x9c0f20, ROOD = 0xd92436, LICHT = 0xee3344, PUNT = 0xff7a6b;
    for (const s of [-1, 1]) {
      const h = (x0, y0, z0, x1, y1, z1, k) => b.blok(Math.min(x0 * s, x1 * s), y0, z0, Math.max(x0 * s, x1 * s), y1, z1, k);
      h(2.5, 15.6, -7, 7.5, 18, -2, DONKER);
      h(4.5, 18, -6.5, 9, 20.5, -2.5, ROOD);
      h(6.5, 20.5, -6, 10, 23, -3, ROOD);
      h(7.5, 23, -5.6, 10, 25.5, -3.4, LICHT);
      h(7.8, 25.5, -5.2, 9.6, 28, -3.8, PUNT);
    }
    return b.klaar();
  },

  // Zwevende gouden ring met een zachte gloed eromheen. Eigen licht (geeft zelf licht), dus geen lampen nodig.
  aureool() {
    const b = bouwer(true), GOUD = 0xffe27a, HELDER = 0xfff6c8, DIEP = 0xe0a825;
    const N = 20, R = 7.6, Y = 22;
    const stuk = i => { const a = i / N * Math.PI * 2; return [Math.round(Math.cos(a) * R * 2) / 2, Math.round(Math.sin(a) * R * 2) / 2]; };
    for (let i = 0; i < N; i++) {
      const [x, z] = stuk(i);
      b.blok(x - 1.4, Y, z - 1.4, x + 1.4, Y + 1.8, z + 1.4, i % 5 === 0 ? HELDER : i % 5 === 3 ? DIEP : GOUD);
    }
    for (let i = 0; i < N; i++) {   // gloed: na de ring, zodat hij eroverheen mengt
      const [x, z] = stuk(i);
      b.blok(x - 2.2, Y - 0.8, z - 2.2, x + 2.2, Y + 2.6, z + 2.2, GOUD, 0.13);
    }
    const g = b.klaar();
    // iets achterover, zodat je ook van voren een ring ziet en geen streep
    g.translate(0, -(Y + 1) * PIXEL, 0); g.rotateX(-0.28); g.translate(0, (Y + 1) * PIXEL, 0);
    return g;
  },

  // Gouden band met acht punten, bolletjes op de hoge punten en rode, blauwe en groene stenen.
  kroon() {
    const b = bouwer(), GOUD = 0xffc83d, LICHT = 0xffe27a, DIEP = 0xe3a21f;
    const ROOD = 0xe0283a, BLAUW = 0x4d8dff, GROEN = 0x3fd07b;
    // band (hol: vier wanden) met een donkere onderrand
    for (const [x0, z0, x1, z1] of [[-8.8, -8.8, 8.8, -7], [-8.8, 7, 8.8, 8.8], [-8.8, -7, -7, 7], [7, -7, 8.8, 7]]) {
      b.blok(x0, 14.8, z0, x1, 19.5, z1, GOUD);
      b.blok(x0 - 0.2, 14.6, z0 - 0.2, x1 + 0.2, 16, z1 + 0.2, DIEP);
    }
    // punten: hoeken en midden van elke zijde
    for (const [x, z] of [[-7.9, -7.9], [0, -7.9], [7.9, -7.9], [-7.9, 0], [7.9, 0], [-7.9, 7.9], [0, 7.9], [7.9, 7.9]]) {
      const hoog = x === 0 || z === 0 ? 3 : 0;   // midden van de zijde steekt hoger uit (zoals de shopkroon)
      b.blok(x - 1.6, 19.5, z - 0.9 - (z ? 0 : 0.7), x + 1.6, 21.5, z + 0.9 + (z ? 0 : 0.7), GOUD);
      b.blok(x - 0.9, 21.5, z - 0.9, x + 0.9, 23.5 + hoog, z + 0.9, GOUD);
      b.blok(x - 1.2, 23.5 + hoog, z - 1.2, x + 1.2, 25.6 + hoog, z + 1.2, LICHT);
    }
    // stenen
    b.blok(-1.8, 16, -9.4, 1.8, 19, -8.8, ROOD);
    b.blok(-6, 16.4, -9.3, -3.8, 18.6, -8.8, BLAUW);
    b.blok(3.8, 16.4, -9.3, 6, 18.6, -8.8, GROEN);
    b.blok(-1.6, 16.2, 8.8, 1.6, 18.8, 9.4, BLAUW);
    b.blok(-9.4, 16.2, -1.6, -8.8, 18.8, 1.6, GROEN);
    b.blok(8.8, 16.2, -1.6, 9.4, 18.8, 1.6, ROOD);
    return b.klaar();
  },
};

// Geeft zelf licht: geen lampschaduw, doorzichtige gloed, zweeft, en niet in de diepte voor GTAO (geen donkere rand).
const GLOEIT = new Set(['aureool']);

// ---------- Gedeeld beheer ----------

export const HOOFDDEKSELS = Object.keys(MODELLEN);
export const heeftHoofddeksel = skin => typeof skin === 'string' && Object.hasOwn(MODELLEN, skin);

const geos = new Map();    // skin -> BufferGeometry
const mats = new Map();    // "gloed|stand" -> materiaal
function materiaal(gloed, stand) {
  const sleutel = `${gloed}|${stand}`;
  let m = mats.get(sleutel);
  if (!m) {
    const o = { vertexColors: true };
    if (gloed) o.transparent = true;
    if (stand === 'geest') Object.assign(o, { transparent: true, opacity: 0.45, depthWrite: false });
    // Gevolgde speler: in de doorzichtige ronde, na het silhouet van de kop, zodat dat de hoed niet geel kleurt.
    if (stand === 'mark') o.transparent = true;
    m = gloed ? new THREE.MeshBasicMaterial(o) : new THREE.MeshLambertMaterial(o);
    mats.set(sleutel, m);
  }
  return m;
}

export function maakHoofddeksel(skin) {
  if (!heeftHoofddeksel(skin)) return null;
  let geo = geos.get(skin);
  if (!geo) {
    geo = MODELLEN[skin]();
    geo.computeBoundingBox(); geo.computeBoundingSphere();
    geos.set(skin, geo);
  }
  const gloed = GLOEIT.has(skin);
  const mesh = new THREE.Mesh(geo, materiaal(gloed, 'gewoon'));
  mesh.name = `hoofddeksel-${skin}`;
  mesh.userData = { skin, gloed, stand: 'gewoon', noAO: gloed, hoogte: geo.boundingBox.max.y - KOP_TOP * PIXEL };
  return mesh;
}

export function toonHoofddeksel(mesh, geest, mark) {
  const stand = geest ? 'geest' : mark ? 'mark' : 'gewoon', u = mesh.userData;
  if (u.stand === stand) return;
  u.stand = stand;
  u.noAO = u.gloed || geest;
  mesh.material = materiaal(u.gloed, stand);
  mesh.renderOrder = stand === 'mark' ? 18 : 0;   // silhouet van de kop = 17 (spelers.js), naamkaartje = 20
}

export function beweegHoofddeksel(mesh, t) {
  if (mesh.userData.gloed) mesh.position.y = Math.sin(t * 2.1) * 0.025;
}

export function ruimHoofddekselsOp() {
  for (const g of geos.values()) g.dispose();
  for (const m of mats.values()) m.dispose();
  geos.clear(); mats.clear();
}
