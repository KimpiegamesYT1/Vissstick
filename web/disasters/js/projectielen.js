// Projectielen (gedeeld, eerst voor de Withers): kleine schedels die rechtdoor vliegen, tegen een blok of de speler ontploffen
// en dat via een terugroep melden. Zonder allocaties per tick: alles zit in vooraf gemaakte typed arrays.
// - Eén InstancedMesh (één draw call; verborgen zolang er geen projectiel is), één materiaal, kleurtint per exemplaar (blauw).
// - Beweging per ramp-tick, het tekenen interpoleert per frame (onBeforeRender, vanaf de tijd van de laatste tick).
// - Botsing: de baan van de tick (twee meetpunten) tegen world.isSolidFull, en een doos rond de speler.
// - zichtlijn(): goedkope DDA door het blokrooster, ook bruikbaar voor wezens die iets moeten "zien".

import * as THREE from '/vendor/three/three.module.js';

// Is de lijn van (ax, ay, az) naar (bx, by, bz) vrij van vaste blokken? Hooguit `max` stappen (daarna: vrij).
export function zichtlijn(world, ax, ay, az, bx, by, bz, max = 96) {
  const solid = world.isSolidFull, blocks = world.blocks, [sx, sy, sz] = world.size;
  let x = Math.floor(ax), y = Math.floor(ay), z = Math.floor(az);
  const ex = Math.floor(bx), ey = Math.floor(by), ez = Math.floor(bz);
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const stx = Math.sign(dx), sty = Math.sign(dy), stz = Math.sign(dz);
  const tdx = stx ? Math.abs(1 / dx) : Infinity, tdy = sty ? Math.abs(1 / dy) : Infinity, tdz = stz ? Math.abs(1 / dz) : Infinity;
  let tx = stx ? (stx > 0 ? x + 1 - ax : ax - x) * tdx : Infinity;
  let ty = sty ? (sty > 0 ? y + 1 - ay : ay - y) * tdy : Infinity;
  let tz = stz ? (stz > 0 ? z + 1 - az : az - z) * tdz : Infinity;
  for (let n = 0; n < max && (x !== ex || y !== ey || z !== ez); n++) {
    if (tx < ty && tx < tz) { x += stx; tx += tdx; } else if (ty < tz) { y += sty; ty += tdy; } else { z += stz; tz += tdz; }
    if (x < 0 || y < 0 || z < 0 || x >= sx || y >= sy || z >= sz) continue;
    if (solid[blocks[(y * sz + z) * sx + x]]) return false;
  }
  return true;
}

export const PROJECTIEL = {
  max: 24,          // tegelijk
  grootte: 0.5,     // blokken
  leven: 160,       // ticks (8 s), daarna weg zonder knal
  raakX: 0.55, raakOnder: -0.3, raakBoven: 2.05,   // doos rond de speler (blokken, t.o.v. de voeten)
  rand: 6,          // blokken buiten de map waarna hij verdwijnt
};

// Schedeltextuur: donkergrijs met lichte ogen en een mond (op alle zijden hetzelfde; hij draait niet).
function maakTextuur() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 8;
  const g = cv.getContext('2d');
  g.fillStyle = '#3a3a40'; g.fillRect(0, 0, 8, 8);
  g.fillStyle = '#26262b';
  for (const [x, y] of [[0, 0], [5, 1], [2, 6], [7, 4], [3, 3]]) g.fillRect(x, y, 1, 1);
  g.fillStyle = '#14141a'; g.fillRect(1, 2, 2, 2); g.fillRect(5, 2, 2, 2); g.fillRect(2, 6, 4, 1);
  g.fillStyle = '#e4e4ee'; g.fillRect(1, 2, 1, 1); g.fillRect(6, 2, 1, 1);
  const t = new THREE.CanvasTexture(cv);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Projectielen {
  // opties: { groep (THREE.Object3D), max, grootte, bijInslag(x, y, z, blauw, opSpeler) }
  constructor({ groep, max = PROJECTIEL.max, grootte = PROJECTIEL.grootte, bijInslag }) {
    this.max = max; this.n = 0; this.bijInslag = bijInslag;
    this.x = new Float32Array(max); this.y = new Float32Array(max); this.z = new Float32Array(max);
    this.px = new Float32Array(max); this.py = new Float32Array(max); this.pz = new Float32Array(max);
    this.vx = new Float32Array(max); this.vy = new Float32Array(max); this.vz = new Float32Array(max);
    this.blauw = new Uint8Array(max); this.leven = new Int32Array(max);
    this.tTick = 0;
    this.geo = new THREE.BoxGeometry(grootte, grootte, grootte);
    this.mat = new THREE.MeshBasicMaterial({ map: maakTextuur() });
    const mesh = this.mesh = new THREE.InstancedMesh(this.geo, this.mat, max);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3);
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = false;
    mesh.userData.noAO = true;
    const a = mesh.instanceMatrix.array;
    for (let i = 0; i < max; i++) { a[i * 16] = a[i * 16 + 5] = a[i * 16 + 10] = a[i * 16 + 15] = 1; }
    mesh.count = 0; mesh.visible = false;
    mesh.onBeforeRender = () => this.teken();
    groep.add(mesh);
  }

  // Een projectiel afvuren (snelheid in blokken per tick). Geeft false als alles vol zit.
  schiet(x, y, z, vx, vy, vz, blauw = false) {
    const i = this.n;
    if (i >= this.max) return false;
    this.x[i] = this.px[i] = x; this.y[i] = this.py[i] = y; this.z[i] = this.pz[i] = z;
    this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    this.blauw[i] = blauw ? 1 : 0; this.leven[i] = PROJECTIEL.leven;
    const c = this.mesh.instanceColor.array;
    if (blauw) { c[i * 3] = 0.45; c[i * 3 + 1] = 0.7; c[i * 3 + 2] = 1.8; } else { c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = 1; }
    this.n++;
    this.mesh.count = this.n; this.mesh.visible = true;
    this.mesh.instanceColor.needsUpdate = true;
    this.tTick = performance.now();
    this.teken();
    return true;
  }

  // Eén ramp-tick: bewegen en botsen. p: de speler (of null/dood).
  tick(world, p) {
    const solid = world.isSolidFull, blocks = world.blocks, [sx, sy, sz] = world.size, R = PROJECTIEL.rand;
    const levend = p && !p.dead;
    const hx = PROJECTIEL.raakX, o = PROJECTIEL.raakOnder, b = PROJECTIEL.raakBoven;
    for (let i = this.n - 1; i >= 0; i--) {
      this.px[i] = this.x[i]; this.py[i] = this.y[i]; this.pz[i] = this.z[i];
      const x = this.x[i] + this.vx[i], y = this.y[i] + this.vy[i], z = this.z[i] + this.vz[i];
      const mx = (this.px[i] + x) * 0.5, my = (this.py[i] + y) * 0.5, mz = (this.pz[i] + z) * 0.5;
      this.x[i] = x; this.y[i] = y; this.z[i] = z;
      let inslag = false, opSpeler = false;
      if (--this.leven[i] <= 0 || y < -R || y > sy + R || x < -R || z < -R || x > sx + R || z > sz + R) { this.weg(i); continue; }
      // Speler: het middelpunt of het eindpunt van de tick binnen de doos.
      if (levend) {
        const qx = p.pos.x, qy = p.pos.y, qz = p.pos.z;
        if ((Math.abs(x - qx) < hx && Math.abs(z - qz) < hx && y > qy + o && y < qy + b) ||
          (Math.abs(mx - qx) < hx && Math.abs(mz - qz) < hx && my > qy + o && my < qy + b)) { inslag = opSpeler = true; }
      }
      if (!inslag) {
        const ex = Math.floor(x), ey = Math.floor(y), ez = Math.floor(z);
        if (ex >= 0 && ey >= 0 && ez >= 0 && ex < sx && ey < sy && ez < sz && solid[blocks[(ey * sz + ez) * sx + ex]]) inslag = true;
        else {
          const fx = Math.floor(mx), fy = Math.floor(my), fz = Math.floor(mz);
          if (fx >= 0 && fy >= 0 && fz >= 0 && fx < sx && fy < sy && fz < sz && solid[blocks[(fy * sz + fz) * sx + fx]]) inslag = true;
        }
      }
      if (inslag) {
        // Op de plek van de laatste vrije stand ontploffen (niet diep in de muur): het begin van deze tick.
        const bl = this.blauw[i];
        const ix = opSpeler ? x : this.px[i], iy = opSpeler ? y : this.py[i], iz = opSpeler ? z : this.pz[i];
        this.weg(i);
        this.bijInslag(ix, iy, iz, bl === 1, opSpeler);
      }
    }
    this.tTick = performance.now();
  }

  // Slot i verwijderen (het laatste schuift erin).
  weg(i) {
    const l = --this.n;
    if (i !== l) {
      this.x[i] = this.x[l]; this.y[i] = this.y[l]; this.z[i] = this.z[l];
      this.px[i] = this.px[l]; this.py[i] = this.py[l]; this.pz[i] = this.pz[l];
      this.vx[i] = this.vx[l]; this.vy[i] = this.vy[l]; this.vz[i] = this.vz[l];
      this.blauw[i] = this.blauw[l]; this.leven[i] = this.leven[l];
      const c = this.mesh.instanceColor.array;
      c[i * 3] = c[l * 3]; c[i * 3 + 1] = c[l * 3 + 1]; c[i * 3 + 2] = c[l * 3 + 2];
      this.mesh.instanceColor.needsUpdate = true;
    }
    this.mesh.count = l;
    if (l === 0) this.mesh.visible = false;
  }

  // Alles weg (einde van de ramp).
  wis() { this.n = 0; this.mesh.count = 0; this.mesh.visible = false; }

  // Per frame: de plek tussen de vorige en de huidige tick.
  teken() {
    const n = this.n;
    if (!n) return;
    const a = Math.min(1, (performance.now() - this.tTick) / 50), m = this.mesh.instanceMatrix, arr = m.array;
    for (let i = 0; i < n; i++) {
      const o = i * 16;
      arr[o + 12] = this.px[i] + (this.x[i] - this.px[i]) * a;
      arr[o + 13] = this.py[i] + (this.y[i] - this.py[i]) * a;
      arr[o + 14] = this.pz[i] + (this.z[i] - this.pz[i]) * a;
    }
    m.clearUpdateRanges(); m.addUpdateRange(0, n * 16); m.needsUpdate = true;
  }

  // Mesh uit de scene en geheugen vrij.
  verwijder() {
    this.mesh.removeFromParent();
    this.mat.map.dispose(); this.mat.dispose(); this.geo.dispose(); this.mesh.dispose?.();
  }
}
