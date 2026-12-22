// Tekent de chunks van de blokwereld in een paar grote buffers ("pagina's") in plaats van één mesh per chunk per soort.
// Dat waren 350 tot 530 meshes, en three.js is per mesh per pass (beeld, GTAO-diepte, schaduw) meer tijd kwijt dan de
// videokaart aan het tekenen zelf. Nu is het één tekenopdracht per pagina (WEBGL_multi_draw), met de zichtbare chunks als
// lijst van stukken. Elke chunk heeft een vast vak in een pagina; herbouwen schrijft alleen dat vak.
//
// Een pagina doet zich voor als THREE.BatchedMesh (isBatchedMesh), want alleen daarvoor roept three.js multiDraw aan.
// De matrix per onderdeel die daarbij hoort is hier altijd de eenheidsmatrix (chunks staan al in wereldcoördinaten):
// zonderBatchMatrix() haalt die uit de shader. Elk materiaal op een pagina moet daar doorheen, ook dat van de schaduw en GTAO.
import * as THREE from '/vendor/three/three.module.js';

const PAGINA = 65536;       // hoeken per pagina: de indexen passen dan in 16 bits
const VAK = 64;             // vakken op hele veelvouden, met wat speling: een chunk die iets groeit blijft op zijn plek

const _vp = new THREE.Matrix4(), _frustum = new THREE.Frustum(), _bol = new THREE.Sphere(), _lijst = [];
const opVoor = (a, b) => a.z - b.z, opAchter = (a, b) => b.z - a.z;

// Tijdens de dieptepass van GTAO doen chunks verder dan `afstand` blokken van `punt` niet mee (null = geen grens).
let aoPunt = null, aoAfstand = 0;
export function zetAoGrens(punt, afstand = 0) { aoPunt = punt; aoAfstand = afstand; }

export function zonderBatchMatrix(mat) {
  const eerder = mat.onBeforeCompile, sleutel = mat.customProgramCacheKey();
  mat.onBeforeCompile = (shader, renderer) => {
    eerder.call(mat, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <batching_pars_vertex>', '')
      .replace('#include <batching_vertex>', '#ifdef USE_BATCHING\nconst mat4 batchingMatrix = mat4(1.0);\n#endif');
  };
  mat.customProgramCacheKey = () => sleutel + '+chunkpagina';
  return mat;
}

class ChunkPagina extends THREE.Mesh {
  constructor(soort, cap) {
    super(new THREE.BufferGeometry(), soort.materiaal);
    this.isBatchedMesh = true;
    this._matricesTexture = this._indirectTexture = this._colorsTexture = null;
    this._multiDrawStarts = new Int32Array(16); this._multiDrawCounts = new Int32Array(16); this._multiDrawCount = 0;
    this.soort = soort;
    this.vakken = new Map();    // chunkKey -> vak
    this.frustumCulled = false; // per chunk, zie kies()
    this.matrixAutoUpdate = false;
    this.castShadow = soort.schaduw;
    this.receiveShadow = soort.ontvangt;
    this.renderOrder = soort.volgorde;
    if (soort.diepte) this.customDepthMaterial = soort.diepte;
    this.userData.noAO = soort.geenAO;
    this.maak(cap);
  }

  maak(cap) {
    const oud = this.cap ? this.geometry : null, geo = new THREE.BufferGeometry();
    const attr = (naam, k) => {
      const a = new THREE.BufferAttribute(new Float32Array(cap * k), k);
      if (oud) a.array.set(oud.attributes[naam].array);
      geo.setAttribute(naam, a.onUpload(klaarMetUpload));
    };
    attr('position', 3); attr('normal', 3); attr('color', 3); attr('uv', 2);
    if (this.soort.water) attr('wdata', 2);
    const idx = new (cap > 65536 ? Uint32Array : Uint16Array)(cap * 1.5);   // alles is vierhoeken: 6 indexen per 4 hoeken
    if (oud) idx.set(oud.index.array);
    geo.setIndex(new THREE.BufferAttribute(idx, 1).onUpload(klaarMetUpload));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
    // Vrije stukken [begin, eind) in hoeken, op volgorde.
    if (oud) this.geef(this.cap, cap); else this.vrij = [[0, cap]];
    this.cap = cap;
    this.geometry = geo;
    oud?.dispose();
  }

  neem(n) {
    for (let i = 0; i < this.vrij.length; i++) {
      const v = this.vrij[i];
      if (v[1] - v[0] < n) continue;
      const begin = v[0];
      v[0] += n;
      if (v[0] === v[1]) this.vrij.splice(i, 1);
      return begin;
    }
    return -1;
  }

  geef(begin, eind) {
    const v = this.vrij;
    let i = 0;
    while (i < v.length && v[i][0] < begin) i++;
    v.splice(i, 0, [begin, eind]);
    if (i + 1 < v.length && v[i + 1][0] === eind) { v[i][1] = v[i + 1][1]; v.splice(i + 1, 1); }
    if (i > 0 && v[i - 1][1] === begin) { v[i - 1][1] = v[i][1]; v.splice(i, 1); }
  }

  // Zet de hoeken van `buf` (MeshBuf uit world.js) in het vak.
  schrijf(vak, buf) {
    const a = this.geometry.attributes, n = buf.n, s = vak.begin;
    const deel = (attr, bron, k) => { attr.array.set(bron.subarray(0, n * k), s * k); attr.addUpdateRange(s * k, n * k); attr.needsUpdate = true; };
    deel(a.position, buf.pos, 3); deel(a.normal, buf.nrm, 3); deel(a.color, buf.col, 3); deel(a.uv, buf.uv, 2);
    if (a.wdata) deel(a.wdata, buf.wd, 2);
    const index = this.geometry.index, doel = index.array, bron = buf.idx, i0 = s * 1.5;
    for (let i = 0; i < buf.ni; i++) doel[i0 + i] = bron[i] + s;
    index.addUpdateRange(i0, buf.ni); index.needsUpdate = true;
    vak.n = n; vak.ni = buf.ni;
    // Bol om de chunk (midden van het kader), voor weglaten buiten beeld en voor de tekenvolgorde.
    const p = buf.pos;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < n * 3; i += 3) {
      const x = p[i], y = p[i + 1], z = p[i + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    vak.x = (x0 + x1) / 2; vak.y = (y0 + y1) / 2; vak.zc = (z0 + z1) / 2;
    let r2 = 0;
    for (let i = 0; i < n * 3; i += 3) {
      const dx = p[i] - vak.x, dy = p[i + 1] - vak.y, dz = p[i + 2] - vak.zc, d = dx * dx + dy * dy + dz * dz;
      if (d > r2) r2 = d;
    }
    vak.r = Math.sqrt(r2);
    this.midden();
  }

  // Midden van de pagina: three.js zet de pagina's daarmee van voor naar achter (of andersom).
  midden() {
    const c = this.geometry.boundingSphere.center.set(0, 0, 0);
    for (const v of this.vakken.values()) { c.x += v.x; c.y += v.y; c.z += v.zc; }
    if (this.vakken.size) c.divideScalar(this.vakken.size);
    this.visible = this.vakken.size > 0;
  }

  // De chunks die `camera` ziet, dichtbij eerst (dekkend: minder dubbel tekenwerk) of ver weg eerst (doorzichtig).
  kies(camera, volgorde) {
    _vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_vp, camera.coordinateSystem, camera.reversedDepth);
    const e = _vp.elements;
    let n = 0;
    for (const v of this.vakken.values()) {
      _bol.center.set(v.x, v.y, v.zc); _bol.radius = v.r;
      if (!_frustum.intersectsSphere(_bol)) continue;
      if (aoPunt && _bol.center.distanceTo(aoPunt) - v.r > aoAfstand) continue;
      v.z = e[2] * v.x + e[6] * v.y + e[10] * v.zc;
      _lijst[n++] = v;
    }
    _lijst.length = n;
    if (volgorde) _lijst.sort(volgorde);
    if (this._multiDrawStarts.length < n) { this._multiDrawStarts = new Int32Array(n * 2); this._multiDrawCounts = new Int32Array(n * 2); }
    const bytes = this.geometry.index.array.BYTES_PER_ELEMENT;
    for (let i = 0; i < n; i++) { this._multiDrawStarts[i] = _lijst[i].begin * 1.5 * bytes; this._multiDrawCounts[i] = _lijst[i].ni; }
    this._multiDrawCount = n;
  }

  onBeforeRender(renderer, scene, camera) { this.kies(camera, this.soort.doorzichtig ? opAchter : opVoor); }
  onBeforeShadow(renderer, object, camera, schaduwCamera) { this.kies(schaduwCamera, null); }
}
function klaarMetUpload() { this.clearUpdateRanges(); }

// Alle pagina's van één soort (dekkend, glas, water, ...). opties: materiaal, diepte (schaduwmateriaal), schaduw, ontvangt,
// doorzichtig, volgorde (renderOrder), geenAO, water (extra hoekgegevens).
// Doorzichtige soorten staan in één pagina die meegroeit: alleen zo kan alles van achter naar voren getekend worden.
export class ChunkSoort {
  constructor(group, opties) {
    this.group = group;
    this.paginas = [];
    this.waar = new Map();      // chunkKey -> pagina
    Object.assign(this, opties);
  }

  zet(key, buf) {
    let pagina = this.waar.get(key), vak = pagina?.vakken.get(key);
    if (!vak || buf.n > vak.cap) {
      if (vak) this.weg(key);
      const cap = Math.ceil((buf.n + VAK / 2) / VAK) * VAK;
      let begin = -1;
      for (pagina of this.paginas) if ((begin = pagina.neem(cap)) >= 0) break;
      if (begin < 0) {
        if (this.doorzichtig && this.paginas.length) pagina.maak(Math.max(pagina.cap * 2, pagina.cap + cap));
        else {
          pagina = new ChunkPagina(this, Math.max(this.doorzichtig ? PAGINA / 4 : PAGINA, cap));
          this.paginas.push(pagina);
          this.group.add(pagina);
        }
        begin = pagina.neem(cap);
      }
      vak = { begin, cap, n: 0, ni: 0, x: 0, y: 0, zc: 0, r: 0, z: 0 };
      pagina.vakken.set(key, vak);
      this.waar.set(key, pagina);
    }
    pagina.schrijf(vak, buf);
  }

  weg(key) {
    const pagina = this.waar.get(key);
    if (!pagina) return;
    const vak = pagina.vakken.get(key);
    pagina.geef(vak.begin, vak.begin + vak.cap);
    pagina.vakken.delete(key);
    this.waar.delete(key);
    pagina.midden();
  }

  dispose() {
    for (const p of this.paginas) { p.removeFromParent(); p.geometry.dispose(); }
    this.paginas.length = 0; this.waar.clear();
  }
}
