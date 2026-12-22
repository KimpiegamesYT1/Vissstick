// Items in de wereld: zwevende items en alles wat gegooid is (één InstancedMesh), de lichtstralen en naamkaartjes erboven,
// lanceerplatforms en boten (elk één).
// Een mesh zonder exemplaren is onzichtbaar: zonder items kost dit 0 draw calls. Draaien en zweven gebeurt in de shader.
import * as THREE from '/vendor/three/three.module.js';
import { REGELS, ITEMS, SOORTEN, KLEUR, VLUCHT, vliegStap } from './gegevens.js';
import { icoonBlad } from './icoon.js';

// Naamkaartje boven elk item dat ergens ligt: altijd te zien, ook door muren en in de mist. Tot `vast` blokken echte grootte,
// daarna groeit het grotendeels mee met de afstand: van ver iets kleiner, grijzer en doorzichtiger, maar nog leesbaar.
const NAAM = { hoog: 0.3, vast: 5, macht: 0.84, boven: 1.12, breed: 512, regel: 64 };
function naamBlad() {   // alle namen onder elkaar in één plaatje; geeft per soort ook welk deel van de breedte gebruikt wordt
  const cv = document.createElement('canvas'), g = cv.getContext('2d'), { breed, regel } = NAAM;
  cv.width = breed; cv.height = regel * SOORTEN.length;
  g.font = '700 42px system-ui, "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  const deel = SOORTEN.map((s, i) => {
    const { naam, kleur } = ITEMS[s], w = Math.min(breed - 4, Math.ceil((g.measureText(naam)?.width || 200)) + 32), y = i * regel;
    g.fillStyle = 'rgba(58,62,70,.5)'; g.fillRect((breed - w) / 2, y + 2, w, regel - 4);
    g.lineWidth = 7; g.strokeStyle = 'rgba(0,0,0,.9)'; g.strokeText(naam, breed / 2, y + regel / 2 + 2, breed - 30);
    g.fillStyle = KLEUR[kleur]; g.fillText(naam, breed / 2, y + regel / 2 + 2, breed - 30);
    return w / breed;
  });
  return { cv, deel };
}

const STRAAL = { hoog: 4, breed: 0.9 };
const MAX = REGELS.maxGrond + REGELS.maxVlucht, LAGEN = 6, DIK = 1 / 14, MAX_BOOT = 24, TICK = 50;

// Het icoon als een stapeltje dunne platen: van opzij lijkt het massief, zoals een item in Minecraft.
function platen() {
  const pos = [], uv = [], norm = [], idx = [];
  for (let l = 0; l < LAGEN; l++) {
    const z = (l / (LAGEN - 1) - 0.5) * DIK, b = l * 4;
    pos.push(-0.5, -0.5, z, 0.5, -0.5, z, 0.5, 0.5, z, -0.5, 0.5, z);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    for (let k = 0; k < 4; k++) norm.push(0, 0.8, 0.6);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  g.setIndex(idx);
  return g;
}

// Blokjes [x, y, z, breed, hoog, diep, kleur] samen in één geometrie met kleuren per hoekpunt.
function blokjes(lijst) {
  const pos = [], norm = [], kl = [], idx = [], c = new THREE.Color();
  for (const [x, y, z, b, h, d, kleur] of lijst) {
    const g = new THREE.BoxGeometry(b, h, d), p = g.attributes.position, n = g.attributes.normal, begin = pos.length / 3;
    c.set(kleur);
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i) + x, p.getY(i) + y, p.getZ(i) + z); norm.push(n.getX(i), n.getY(i), n.getZ(i)); kl.push(c.r, c.g, c.b); }
    for (const i of g.index.array) idx.push(begin + i);
    g.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(kl, 3));
  g.setIndex(idx);
  return g;
}

export class ItemBeeld {
  constructor(scene, { effecten = () => null } = {}) {
    this.effecten = effecten;
    this.groep = new THREE.Group();
    scene.add(this.groep);
    this.tijd = { value: 0 };
    const tex = this.tex = new THREE.CanvasTexture(icoonBlad());
    tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.SRGBColorSpace;
    const mat = this.mat = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.3 });
    mat.onBeforeCompile = s => {
      s.uniforms.uTijd = this.tijd;
      // aItem: nummer van het icoon, fase, 1 = zweeft en draait (0 = gegooid: draait alleen), grootte
      s.vertexShader = `attribute vec4 aItem; uniform float uTijd;\n${s.vertexShader}`
        .replace('#include <uv_vertex>', `#include <uv_vertex>
          vec2 iUv = vec2((aItem.x + clamp(uv.x, 0.002, 0.998)) / ${SOORTEN.length}.0, uv.y);
          vMapUv = iUv; vEmissiveMapUv = iUv;`)
        .replace('#include <begin_vertex>', `float hk = uTijd * (aItem.z > 0.5 ? 1.6 : 9.0) + aItem.y;
          vec3 transformed = position * aItem.w;
          transformed.xz = mat2(cos(hk), sin(hk), -sin(hk), cos(hk)) * transformed.xz;
          transformed.y += aItem.z * (0.45 + 0.09 * sin(uTijd * 2.4 + aItem.y));`);
    };
    this.items = this.maak(platen(), mat, MAX);
    this.data = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.items.geometry.setAttribute('aItem', this.data);

    // Lichtstraal in de kleur van het item, zodat je van ver ziet dat er iets ligt. Eén vlak dat naar de camera draait;
    // gewone doorzichtigheid met mist, dus in de Black-out verraadt hij niets.
    const licht = this.lichtMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
    licht.onBeforeCompile = s => {
      s.uniforms.uTijd = this.tijd;
      s.vertexShader = `varying vec2 vStraal;\n${s.vertexShader}`.replace('#include <project_vertex>', `vStraal = vec2(position.x * 2.0, position.y);
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(0.0, position.y * ${STRAAL.hoog.toFixed(1)} + 0.02, 0.0, 1.0);
        mvPosition.x += position.x * ${STRAAL.breed.toFixed(2)};
        gl_Position = projectionMatrix * mvPosition;`);
      s.fragmentShader = `varying vec2 vStraal; uniform float uTijd;\n${s.fragmentShader}`.replace('#include <color_fragment>', `#include <color_fragment>
        float mid = 1.0 - abs(vStraal.x), af = 1.0 - vStraal.y;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), 0.55 * smoothstep(0.62, 0.95, mid));
        diffuseColor.a = (0.30 * mid * mid + 0.45 * smoothstep(0.62, 0.9, mid)) * af * sqrt(af) * (0.88 + 0.12 * sin(uTijd * 3.0));`);
    };
    const vlak = new THREE.PlaneGeometry(1, 1); vlak.translate(0, 0.5, 0);
    this.stralen = this.maak(vlak, licht, REGELS.maxGrond);
    this.kleur = SOORTEN.map(k => new THREE.Color(KLEUR[ITEMS[k].kleur]));
    this.stralen.setColorAt(0, this.kleur[0]);   // maakt instanceColor aan vóór het compileren

    const { cv, deel } = naamBlad();
    this.naamDeel = deel;
    const nt = this.naamTex = new THREE.CanvasTexture(cv); nt.colorSpace = THREE.SRGBColorSpace; nt.anisotropy = 4;
    const nm = this.naamMat = new THREE.MeshBasicMaterial({ map: nt, transparent: true, depthTest: false, depthWrite: false, fog: false, side: THREE.DoubleSide });
    nm.onBeforeCompile = s => {
      // aNaam: regel in het plaatje, deel van de breedte. Het vlak draait in de shader naar de camera.
      s.vertexShader = `attribute vec2 aNaam; varying float vVer;\n${s.vertexShader}`
        .replace('#include <uv_vertex>', `#include <uv_vertex>
          vMapUv = vec2(0.5 + (uv.x - 0.5) * aNaam.y, 1.0 - (aNaam.x + 1.0 - uv.y) / ${SOORTEN.length}.0);`)
        .replace('#include <project_vertex>', `vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(0.0, ${NAAM.boven.toFixed(2)}, 0.0, 1.0);
          vVer = smoothstep(6.0, 40.0, -mvPosition.z);
          float groot = ${NAAM.hoog.toFixed(2)} * pow(max(1.0, -mvPosition.z / ${NAAM.vast.toFixed(1)}), ${NAAM.macht.toFixed(2)});
          mvPosition.xy += vec2(position.x * aNaam.y * ${(NAAM.breed / NAAM.regel).toFixed(1)}, position.y) * groot;
          gl_Position = projectionMatrix * mvPosition;`);
      s.fragmentShader = `varying float vVer;\n${s.fragmentShader}`.replace('#include <map_fragment>', `#include <map_fragment>
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))), 0.55 * vVer);
          diffuseColor.a *= mix(0.9, 0.55, vVer);`);
    };
    const kaart = new THREE.PlaneGeometry(1, 1); kaart.translate(0, 0.5, 0);
    this.namen = this.maak(kaart, nm, REGELS.maxGrond);
    this.namen.renderOrder = 19;   // net onder de naamkaartjes van spelers
    this.naamData = new THREE.InstancedBufferAttribute(new Float32Array(REGELS.maxGrond * 2), 2).setUsage(THREE.DynamicDrawUsage);
    kaart.setAttribute('aNaam', this.naamData);

    this.kleurMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const poot = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => [x * 0.36, 0.05, z * 0.36, 0.14, 0.1, 0.14, 0x5c606a]);
    this.pads = this.maak(blokjes([[0, 0.15, 0, 0.92, 0.12, 0.92, 0x2f8f2a], [0, 0.22, 0, 0.8, 0.06, 0.8, 0x7bea5f],
      [0, 0.255, -0.12, 0.4, 0.02, 0.12, 0xf4fff0], [0, 0.255, 0.08, 0.4, 0.02, 0.12, 0xf4fff0], ...poot]), this.kleurMat, REGELS.maxPads);
    this.boten = this.maak(blokjes([[0, 0.06, 0, 0.9, 0.1, 1.5, 0x8a5c2c], [-0.5, 0.25, 0, 0.1, 0.4, 1.6, 0xb27a3e], [0.5, 0.25, 0, 0.1, 0.4, 1.6, 0xb27a3e],
      [0, 0.25, -0.8, 1.1, 0.4, 0.1, 0xc58d4c], [0, 0.25, 0.8, 1.1, 0.4, 0.1, 0xc58d4c],
      [-0.75, 0.42, 0.1, 0.5, 0.05, 0.07, 0xd7a566], [0.75, 0.42, 0.1, 0.5, 0.05, 0.07, 0xd7a566]]), this.kleurMat, MAX_BOOT);
    this.boten.castShadow = true;
    this.o = new THREE.Object3D();
    this.grond = new Map(); this.vlucht = []; this.nPads = 0; this.vuil = false;
  }

  maak(geo, mat, max) {
    const m = new THREE.InstancedMesh(geo, mat, max);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false; m.userData.noAO = true;
    m.count = 0; m.visible = false;
    this.groep.add(m);
    return m;
  }
  aantal(m, n) { m.count = n; m.visible = n > 0; if (n) m.instanceMatrix.needsUpdate = true; }

  zetItem(id, soort, x, y, z) { this.grond.set(id, { s: Math.max(0, SOORTEN.indexOf(soort)), x, y, z, f: (id * 2.4) % 6.28 }); this.vuil = true; }
  wegItem(id) { const i = this.grond.get(id); if (i) { this.grond.delete(id); this.vuil = true; } return i; }

  gooi([id, soort, x, y, z, vx, vy, vz]) {
    if (this.vlucht.length >= REGELS.maxVlucht || !VLUCHT[soort]) return;
    this.vlucht.push({ id, soort, s: SOORTEN.indexOf(soort), x, y, z, vx, vy, vz, px: x, py: y, pz: z, t: performance.now(), n: 0, max: (VLUCHT[soort].leeft + 1) * 20 });
  }
  wegVlucht(id) { const k = this.vlucht.findIndex(o => o.id === id); return k < 0 ? null : this.vlucht.splice(k, 1)[0]; }

  zetPads(lijst) {   // [[id, x, y, z], …]
    const n = this.nPads = Math.min(lijst.length, REGELS.maxPads), o = this.o;
    o.rotation.set(0, 0, 0);
    for (let i = 0; i < n; i++) { o.position.set(lijst[i][1], lijst[i][2], lijst[i][3]); o.updateMatrix(); this.pads.setMatrixAt(i, o.matrix); }
    this.aantal(this.pads, n);
  }
  zetBoten(lijst) {  // [{ x, y, z, yaw }, …], elke frame zolang er iemand vaart
    const n = Math.min(lijst.length, MAX_BOOT), o = this.o;
    for (let i = 0; i < n; i++) { const b = lijst[i]; o.position.set(b.x, b.y - 0.15, b.z); o.rotation.set(0, b.yaw, 0); o.updateMatrix(); this.boten.setMatrixAt(i, o.matrix); }
    if (n || this.boten.count) this.aantal(this.boten, n);
  }

  // Elke frame. solid(x, y, z): zit daar een vast blok? Dan wacht het gegooide item op de server (vluchtweg).
  update(nu, solid) {
    if (!this.items.count && !this.grond.size && !this.vlucht.length) return;
    this.tijd.value = (nu / 1000) % 1000;
    for (let k = this.vlucht.length - 1; k >= 0; k--) {
      const o = this.vlucht[k];
      while (nu - o.t >= TICK) {
        o.t += TICK; o.px = o.x; o.py = o.y; o.pz = o.z;
        if (solid(o.x + o.vx, o.y + o.vy, o.z + o.vz)) {
          if (o.soort === 'gooitnt' && !solid(o.x, o.y + o.vy, o.z)) { o.vx *= -0.3; o.vz *= -0.3; } else { o.vx *= 0.5; o.vz *= 0.5; o.vy = 0; if (o.soort !== 'gooitnt') o.vx = o.vz = 0; }
        } else vliegStap(o, o.soort);
        if (o.soort === 'gooitnt' && o.n % 4 === 0) this.effecten()?.vonken?.(o.x, o.y + 0.4, o.z, 1, 0xffb52e);
        if (++o.n > o.max) { this.vlucht.splice(k, 1); break; }
      }
    }
    if (!this.vuil && !this.vlucht.length && this.vloog === 0) return;
    const m = this.items.instanceMatrix.array, d = this.data.array;
    let i = 0;
    const zet = (x, y, z, s, f, zweef, maat) => {
      if (i >= MAX) return;
      const q = i * 16; m.fill(0, q, q + 16); m[q] = m[q + 5] = m[q + 10] = m[q + 15] = 1; m[q + 12] = x; m[q + 13] = y; m[q + 14] = z;
      d.set([s, f, zweef, maat], i * 4); i++;
    };
    for (const g of this.grond.values()) zet(g.x, g.y, g.z, g.s, g.f, 1, 0.72);
    for (const o of this.vlucht) { const a = Math.min(1, (nu - o.t) / TICK); zet(o.px + (o.x - o.px) * a, o.py + (o.y - o.py) * a, o.pz + (o.z - o.pz) * a, o.s, o.id, 0, o.soort === 'gooitnt' ? 0.6 : 0.35); }
    if (this.vuil) {
      let k = 0;
      for (const g of this.grond.values()) {
        if (k >= REGELS.maxGrond) break;
        const plek = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, g.x, g.y, g.z, 1];
        this.stralen.instanceMatrix.array.set(plek, k * 16); this.namen.instanceMatrix.array.set(plek, k * 16);
        this.naamData.setXY(k, g.s, this.naamDeel[g.s]);
        this.stralen.setColorAt(k++, this.kleur[g.s]);
      }
      this.aantal(this.stralen, k); this.stralen.instanceColor.needsUpdate = true;
      this.aantal(this.namen, k); this.naamData.needsUpdate = true;
    }
    this.vuil = false; this.vloog = this.vlucht.length;
    this.aantal(this.items, i);
    this.data.needsUpdate = true;
  }

  leeg() { this.grond.clear(); this.vlucht.length = 0; this.vuil = false; this.vloog = 0; for (const m of [this.items, this.stralen, this.namen, this.pads, this.boten]) this.aantal(m, 0); }
  weg() {
    this.leeg(); this.groep.removeFromParent();
    for (const m of [this.items, this.stralen, this.namen, this.pads, this.boten]) { m.geometry.dispose(); m.dispose(); }
    this.mat.dispose(); this.lichtMat.dispose(); this.naamMat.dispose(); this.naamTex.dispose(); this.kleurMat.dispose(); this.tex.dispose();
  }
}
