// Beeld van Aan de ketting (rampen/ketting.js): de lichtende schakels tussen twee maatjes en het zwevende ankerblok.
// Onderdeel van ctx.effecten (effecten.ketting(beeld)).
//
// Schakels zijn blokjes die om en om een kwartslag gedraaid zijn. De ketting hangt door als er ruimte over is en staat
// recht als hij strak is; de kleur loopt van groen via geel naar rood en vlak voor het strak staan knippert hij. Jouw eigen
// ketting schemert door muren heen, zodat je altijd ziet waar je maatje is. Vlak bij je eigen ogen begint hij op heuphoogte,
// zodat hij niet door het beeld loopt.
//
// Twee draw calls (gewoon en de doorschijn achter muren), vaste bovengrens, 0 als er geen ketting is, geen allocaties per frame.

import * as THREE from '/vendor/three/three.module.js';

export const KETTINGBEELD = { max: 480, schakel: 0.42, perPaar: 40, perPaarVer: 18, dik: 0.15, ver: 70, heup: 0.85, anker: 0.8, zweef: 1.1 };

const VERTEX = `
attribute vec4 aKleur;   // kleur, eigen ketting (1) of die van een ander (0); 2 = ankerblok
varying vec3 vPlek;
varying vec4 vKleur;
varying float vLicht;
varying float vVer;
void main() {
  vPlek = position; vKleur = aKleur;
  vec3 n = normalize(mat3(instanceMatrix) * normal);
  vLicht = 0.72 + 0.28 * n.y + 0.1 * abs(n.x);
  vec4 w = instanceMatrix * vec4(position, 1.0);
  vVer = distance(w.xyz, cameraPosition);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const frag = door => `
varying vec3 vPlek;
varying vec4 vKleur;
varying float vLicht;
varying float vVer;
void main() {
  vec3 p = abs(vPlek), c = vKleur.rgb;
  ${door ? `if (vKleur.a < 0.5 || (vKleur.a > 1.5 && vKleur.a < 1.8)) discard;   // alleen je eigen ketting en anker
  gl_FragColor = vec4(c, 0.4 * (1.0 - smoothstep(20.0, 70.0, vVer) * 0.5));` : `
  if (vKleur.a > 1.5) {
    // Anker: donker blok met lichtende randen en een kruis.
    float a = max(min(p.x, p.y), max(min(p.y, p.z), min(p.x, p.z)));
    float licht = max(step(0.4, a), step(min(min(max(p.x, p.y), max(p.y, p.z)), max(p.x, p.z)), 0.14));
    c = mix(vec3(0.16, 0.18, 0.24) * vLicht, c, licht);
  } else {
    // Schakel: lichte rand, donker hart, zodat het een oog lijkt.
    float hart = step(p.x, 0.28) * step(max(p.y, p.z), 0.5) * step(min(p.y, p.z), 0.22);
    c = mix(c * (0.75 + 0.35 * vLicht), c * 0.35, hart * 0.8);
  }
  gl_FragColor = vec4(min(c, vec3(1.0)), 1.0);`}
}`;

export class Kettingbeeld {
  constructor() {
    const max = KETTINGBEELD.max;
    this.beeld = null;   // { paren: Map, punt(id), ik, t }, van de ramp
    this.n = 0; this.tijd = 0;
    const dyn = maat => new THREE.InstancedBufferAttribute(new Float32Array(max * maat), maat).setUsage(THREE.DynamicDrawUsage);
    this.plek = dyn(16); this.kleur = dyn(4);
    const geo = new THREE.BoxGeometry(1, 1, 1);
    geo.setAttribute('aKleur', this.kleur);
    const maak = (door, order) => {
      const mat = new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: frag(door), transparent: door, depthWrite: !door, ...(door && { depthFunc: THREE.GreaterDepth }) });
      const m = new THREE.InstancedMesh(geo, mat, max);
      m.instanceMatrix = this.plek; m.frustumCulled = false; m.renderOrder = order; m.count = 1; m.userData.noAO = true;
      return m;
    };
    this.vast = maak(false, 0); this.door = maak(true, 8);
    this.meshes = [this.vast, this.door];
  }

  // Blokje met midden (x, y, z) en drie assen (al op maat).
  zet(x, y, z, ax, ay, az, bx, by, bz, cx, cy, cz, r, g, b, eigen) {
    if (this.n >= KETTINGBEELD.max) return;
    const o = this.n * 16, m = this.plek.array, k = this.n * 4, c = this.kleur.array;
    m[o] = ax; m[o + 1] = ay; m[o + 2] = az; m[o + 3] = 0; m[o + 4] = bx; m[o + 5] = by; m[o + 6] = bz; m[o + 7] = 0;
    m[o + 8] = cx; m[o + 9] = cy; m[o + 10] = cz; m[o + 11] = 0; m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
    c[k] = r; c[k + 1] = g; c[k + 2] = b; c[k + 3] = eigen;
    this.n++;
  }

  // Van (x0, y0, z0) naar (x1, y1, z1), met `lengte` blokken ketting ertussen.
  keten(x0, y0, z0, x1, y1, z1, lengte, max, r, g, b, eigen) {
    const K = KETTINGBEELD, dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, d = Math.hypot(dx, dy, dz);
    if (d < 0.3) return;
    // Doorhangen: wat er aan ketting over is, begrensd zodat hij niet door de vloer zakt.
    const door = Math.min(0.75, Math.sqrt(Math.max(0, lengte - d)) * 0.35), n = Math.min(max, Math.max(2, Math.ceil(d / K.schakel))), h = Math.hypot(dx, dz);
    // Dwars op de ketting: zij (plat) en op.
    const zx = h > 0.01 ? -dz / h : 1, zz = h > 0.01 ? dx / h : 0;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, zak = door * 4 * t * (1 - t);
      let ax = dx, ay = dy - door * 4 * (1 - 2 * t), az = dz;
      const l = Math.hypot(ax, ay, az) || 1; ax /= l; ay /= l; az /= l;
      const ox = ay * zz, oy = az * zx - ax * zz, oz = -ay * zx;   // op = langs × zij
      const lang = d / n * 1.12, breed = K.dik * (i & 1 ? 1 : 0.45), dik = K.dik * (i & 1 ? 0.45 : 1);
      this.zet(x0 + dx * t, y0 + dy * t - zak, z0 + dz * t, ax * lang, ay * lang, az * lang, ox * dik, oy * dik, oz * dik, zx * breed, 0, zz * breed, r, g, b, eigen);
    }
  }

  update(dt, alpha, camera) {
    const d = this.beeld, K = KETTINGBEELD, cam = camera.position;
    this.n = 0; this.tijd = (this.tijd + dt) % 1000;
    if (d?.paren.size) {
      // Eerst de eigen ketting (die moet altijd passen), dan de anderen.
      for (let ronde = 0; ronde < 2; ronde++) for (const q of d.paren.values()) {
        const eigen = d.ik != null && (q.a === d.ik || q.b === d.ik);
        if (eigen !== (ronde === 0)) continue;
        const a = d.punt(q.a);
        let bx, by, bz;
        if (!a) continue;
        const x0 = a.x, y0 = a.y + K.heup, z0 = a.z;
        if (q.anker) {
          const k = q.anker, zweef = Math.sin(this.tijd * 2) * 0.12;
          bx = k.px + (k.x - k.px) * alpha; by = k.py + (k.y - k.py) * alpha + K.zweef + zweef; bz = k.pz + (k.z - k.pz) * alpha;
          if (Math.hypot(bx - cam.x, bz - cam.z) < K.ver) {
            const c = Math.cos(this.tijd * 0.8) * K.anker, s = Math.sin(this.tijd * 0.8) * K.anker;
            this.zet(bx, by, bz, c, 0, s, 0, K.anker, 0, -s, 0, c, 0.35, 0.9, 1, eigen ? 2 : 1.6);
          }
        } else {
          const b = d.punt(q.b);
          if (!b) continue;
          bx = b.x; by = b.y + K.heup; bz = b.z;
        }
        if (!eigen && Math.hypot((x0 + bx) / 2 - cam.x, (z0 + bz) / 2 - cam.z) > K.ver) continue;
        // Groen → geel → rood; nog niet vast: blauw en knipperend, zodat je je maatje alvast ziet.
        const v = Math.hypot(bx - x0, by - y0, bz - z0) / (q.lengte || 10), knip = 0.5 + 0.5 * Math.sin(this.tijd * (q.strak >= 0 ? 18 : 7));
        let r = 0.2, g = 1, b = 0.45;
        if (!q.vast) { r = 0.25 + 0.3 * knip; g = 0.6 + 0.3 * knip; b = 1; }
        else if (q.strak >= 0 || v > 1) { r = 1; g = 0.1 + 0.35 * knip; b = 0.08; }
        else if (v > 0.65) { const f = Math.min(1, (v - 0.65) / 0.3); r = 1; g = 0.95 - 0.45 * f; b = 0.12; }
        else if (v > 0.45) { const f = (v - 0.45) / 0.2; r = 0.2 + 0.8 * f; g = 1; b = 0.45 - 0.33 * f; }
        if (q.schok !== undefined && d.t - q.schok < 8) { r = g = 1; b = 0.7; }
        this.keten(x0, y0, z0, bx, by, bz, q.lengte || 10, eigen ? K.perPaar : K.perPaarVer, r, g, b, eigen ? 1 : 0);
      }
    }
    const n = this.n;
    for (const m of this.meshes) { m.count = n; m.visible = n > 0; }
    if (n) for (const a of [this.plek, this.kleur]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
  }
}
