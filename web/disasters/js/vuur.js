// Vuur dat zich verspreidt (gedeeld, ctx.vuur). Zie docs/disasters/plan-meteoren.md.
//
// Wat brandt is een BLOK (geen vuurblok in de lucht). Brandbaar (material.brandbaar) brandt 4-7 s en is daarna weg,
// wol/bladeren/planten 2-4 s. Niet-brandbaar (steen, aarde) brandt 1,5-3 s en dooft dan (het blok blijft). Lucht, vloeistof
// en onbreekbaar branden nooit. Brandend vuur probeert elke ±0,5 s een buur in 3x3x3 aan te steken (voorkeur omhoog).
// Water naast of boven het blok blust. De speler kan vuur uitslaan met een klik (straal van 5 blokken uit het oog).
// Wie in de vlammen staat gaat in brand (player.ontsteek) en krijgt 1 hart per seconde.
//
// Zuinig: alles in vooraf gealloceerde typed arrays (hooguit MAX brandende blokken), geen allocaties in het gewone pad van
// tick(). Het beeld is één InstancedMesh (één draw call, 0 instanties en onzichtbaar zonder vuur) die zijn eigen
// vuurtextuur in de shader laat opstijgen. Geen lampen.

import * as THREE from '/vendor/three/three.module.js';

export const VUUR = {
  max: 320,                  // brandende blokken tegelijk, hooguit
  duur: [[180, 300], [100, 160], [80, 140]],   // ticks: brandbaar 9–15 s, snel brandbaar (wol, bladeren, plant) 5–8 s, niet-brandbaar 4–7 s
  snel: ['wol', 'bladeren', 'plant'],     // materialen die sneller vlam vatten en opbranden
  spreidElke: [8, 13],       // ticks tussen twee pogingen van een brandend blok (±0,5 s)
  kansOmhoog: 0.45,          // kans dat de gekozen buur boven het blok ligt
  kans: [0.35, 0.6],         // kans dat een brandbare buur vlam vat: normaal, snel brandbaar
  weg: 6,                    // hooguit zoveel opgebrande blokken per tick weghalen ...
  wegAfstand: 8,             // ... en alleen binnen zoveel blokken van het eerste
  bezinken: 300,             // ms (settle) voor de chunks
  kruimels: 2,               // stukjes per blok vlak voor het weghalen
  bereik: 5,                 // blokken: hoe ver een klik reikt
  speler: { brand: 60, schade: 2, elke: 20 },   // ticks nabranden, schade (halve hartjes) per `elke` ticks in de vlammen
  rook: 0.04, vonk: 0.06,    // kans per brandend blok per tick op een rookje / vonk (rook ≤3, vonken ≤3 per tick)
  rookMax: 3, vonkMax: 3,
  scan: 8192,                // kandidaten voor ontsteekRond
};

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
  constructor(world, effecten) {
    this.world = world;
    this.effecten = effecten;
    this.aantal = 0;
    const M = VUUR.max;
    this.n = 0;
    this.bx = new Int16Array(M); this.by = new Int16Array(M); this.bz = new Int16Array(M);
    this.idx = new Int32Array(M);              // blokindex in world.blocks
    this.blok = new Uint16Array(M);            // bloksoort bij het aansteken (verandert het, dan is het vuur weg)
    this.timer = new Int16Array(M);            // ticks tot opbranden of doven
    this.spreid = new Int16Array(M);           // ticks tot de volgende poging
    this.klaar = new Uint8Array(M);            // 1 = opgebrand, wacht op weghalen
    this.oorzaak = new Uint8Array(M);          // index in this.oorzaken
    this.seed = new Float32Array(M);
    this.oorzaken = [];
    const [sx, sy, sz] = world.size;
    this.sx = sx; this.sy = sy; this.sz = sz;
    this.slot = new Uint16Array(sx * sy * sz); // blokindex -> slot + 1 (0 = brandt niet): voorkomt dubbel aansteken

    // Tabellen per bloksoort uit het palet.
    const info = world.info;
    this.soort = Uint8Array.from(info, b => {   // 0 = nooit, 1 = brandbaar, 2 = snel brandbaar, 3 = niet-brandbaar
      const m = b.material;
      if (b.air || !m || m.vloeibaar || m.sterkte === Infinity) return 0;
      if (!m.brandbaar) return 3;
      return VUUR.snel.includes(m.key) ? 2 : 1;
    });
    this.vast = Uint8Array.from(info, b => b.material?.vast ? 1 : 0);
    this.zonderVorm = Uint8Array.from(info, b => !b.air && !b.boxes.length && !b.water ? 1 : 0);   // plant e.d.: gaat mee

    this.tikken = 0;
    this.kliksVorig = -1;
    this.schadeTeller = 0;
    this.ctx = null;
    this.rookRest = 0; this.vonkRest = 0;
    this.wegSlots = new Int32Array(VUUR.weg);
    this.wegLijst = [];
    for (let k = 0; k < VUUR.weg * 2; k++) this.wegLijst.push([0, 0, 0, 0]);
    this.lijst = [];
    this.kand = new Int32Array(VUUR.scan);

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

  // ---------- Hulp ----------

  oorzaakIndex(o) {
    let i = this.oorzaken.indexOf(o);
    if (i < 0) { if (this.oorzaken.length < 255) { this.oorzaken.push(o); i = this.oorzaken.length - 1; } else i = 255; }
    return i;
  }

  waterNaast(x, y, z) {
    const w = this.world, b = w.blocks, W = w.isWater, sx = this.sx, sy = this.sy, sz = this.sz;
    const i = (y * sz + z) * sx + x;
    return (x > 0 && W[b[i - 1]] === 1) || (x < sx - 1 && W[b[i + 1]] === 1) || (z > 0 && W[b[i - sx]] === 1) || (z < sz - 1 && W[b[i + sx]] === 1)
      || (y > 0 && W[b[i - sx * sz]] === 1) || (y < sy - 1 && W[b[i + sx * sz]] === 1);
  }

  luchtNaast(x, y, z) {
    const b = this.world.blocks, sx = this.sx, sy = this.sy, sz = this.sz;
    const i = (y * sz + z) * sx + x;
    return (x > 0 && b[i - 1] === 0) || (x < sx - 1 && b[i + 1] === 0) || (z > 0 && b[i - sx] === 0) || (z < sz - 1 && b[i + sx] === 0)
      || (y > 0 && b[i - sx * sz] === 0) || (y < sy - 1 && b[i + sx * sz] === 0);
  }

  binnen(x, y, z) { return x >= 0 && y >= 0 && z >= 0 && x < this.sx && y < this.sy && z < this.sz; }

  // Interne versie van ontsteek: `oi` is de index van de oorzaak.
  steekAan(x, y, z, oi, perTick = false) {
    if (this.n >= VUUR.max || !this.binnen(x, y, z)) return false;
    const i = (y * this.sz + z) * this.sx + x;
    if (this.slot[i]) return false;
    const id = this.world.blocks[i], soort = this.soort[id];
    if (!soort || this.waterNaast(x, y, z)) return false;
    const s = this.n++;
    const d = VUUR.duur[soort - 1];
    this.bx[s] = x; this.by[s] = y; this.bz[s] = z; this.idx[s] = i; this.blok[s] = id;
    this.timer[s] = d[0] + ((Math.random() * (d[1] - d[0] + 1)) | 0);
    this.spreid[s] = 1 + ((Math.random() * VUUR.spreidElke[1]) | 0);
    this.klaar[s] = 0; this.oorzaak[s] = oi; this.seed[s] = Math.random();
    this.slot[i] = s + 1;
    this.aantal = this.n;
    this.vuil = true;
    if (!perTick && this.n === 1 && this.ctx) this.kliksVorig = this.ctx.player?.()?.kliks ?? -1;
    return true;
  }

  // Slot s weghalen (het laatste slot schuift erin).
  vrij(s) {
    const last = --this.n;
    this.slot[this.idx[s]] = 0;
    if (s !== last) {
      this.bx[s] = this.bx[last]; this.by[s] = this.by[last]; this.bz[s] = this.bz[last];
      this.idx[s] = this.idx[last]; this.blok[s] = this.blok[last]; this.timer[s] = this.timer[last];
      this.spreid[s] = this.spreid[last]; this.klaar[s] = this.klaar[last]; this.oorzaak[s] = this.oorzaak[last];
      this.seed[s] = this.seed[last];
      this.slot[this.idx[s]] = s + 1;
    }
    this.aantal = this.n;
    this.vuil = true;
  }

  // ---------- API ----------

  brandt(x, y, z) {
    if (!this.binnen(x, y, z)) return false;
    return this.slot[(y * this.sz + z) * this.sx + x] !== 0;
  }

  // Eén blok aansteken. false: lucht, vloeistof, onbreekbaar, water ernaast, vol of al brandend.
  ontsteek(x, y, z, oorzaak) {
    return this.steekAan(Math.floor(x), Math.floor(y), Math.floor(z), this.oorzaakIndex(oorzaak));
  }

  // n blokken met lucht ernaast binnen straal r aansteken (voor inslagen). Geeft het aantal terug dat vlam vatte.
  ontsteekRond(x, y, z, r, n, oorzaak) {
    const cx = Math.floor(x), cy = Math.floor(y), cz = Math.floor(z), R = Math.ceil(r), r2 = r * r;
    const w = this.world, b = w.blocks, sx = this.sx, sz = this.sz, kand = this.kand;
    let m = 0;
    for (let yy = Math.max(0, cy - R); yy <= Math.min(this.sy - 1, cy + R) && m < kand.length; yy++)
      for (let zz = Math.max(0, cz - R); zz <= Math.min(sz - 1, cz + R); zz++)
        for (let xx = Math.max(0, cx - R); xx <= Math.min(sx - 1, cx + R); xx++) {
          const dx = xx + 0.5 - x, dy = yy + 0.5 - y, dz = zz + 0.5 - z;
          if (dx * dx + dy * dy + dz * dz > r2) continue;
          const i = (yy * sz + zz) * sx + xx;
          if (!this.soort[b[i]] || this.slot[i] || !this.luchtNaast(xx, yy, zz)) continue;
          if (m < kand.length) kand[m++] = i;
        }
    const oi = this.oorzaakIndex(oorzaak), sxz = sx * sz;
    let gelukt = 0;
    while (m > 0 && gelukt < n && this.n < VUUR.max) {
      const k = (Math.random() * m) | 0, i = kand[k];
      kand[k] = kand[--m];
      const yy = (i / sxz) | 0, rest = i - yy * sxz, zz = (rest / sx) | 0, xx = rest - zz * sx;
      if (this.steekAan(xx, yy, zz, oi)) gelukt++;
    }
    return gelukt;
  }

  wis() {
    for (let s = 0; s < this.n; s++) this.slot[this.idx[s]] = 0;
    this.n = 0; this.aantal = 0; this.vuil = true;
    this.kliksVorig = -1; this.schadeTeller = 0;
  }

  // ---------- Tikken (20/s) ----------

  tick(ctx) {
    this.ctx = ctx;
    const p = ctx.player?.();
    // Klik: vuur uitslaan (ook de teller bijhouden als er niets brandt).
    if (p) {
      if (this.kliksVorig < 0) this.kliksVorig = p.kliks;
      else if (p.kliks > this.kliksVorig) { this.kliksVorig = p.kliks; if (this.n && !p.dead) this.uitslaan(p); }
    }
    if (!this.n) { if (this.schadeTeller > 0) this.schadeTeller--; return; }

    const w = this.world, blocks = w.blocks, sx = this.sx, sy = this.sy, sz = this.sz;
    let klaarN = 0;
    for (let s = this.n - 1; s >= 0; s--) {
      const i = this.idx[s];
      if (blocks[i] !== this.blok[s]) { this.vrij(s); continue; }   // het blok is door iets anders veranderd of weg
      if (!this.klaar[s] && --this.timer[s] <= 0) {
        if (this.soort[this.blok[s]] === 3) { this.vrij(s); continue; }   // niet-brandbaar: dooft, het blok blijft
        this.klaar[s] = 1;
      }
      if (this.klaar[s]) klaarN++;
      if (--this.spreid[s] > 0) continue;
      this.spreid[s] = VUUR.spreidElke[0] + ((Math.random() * (VUUR.spreidElke[1] - VUUR.spreidElke[0] + 1)) | 0);
      const x = this.bx[s], y = this.by[s], z = this.bz[s];
      if (this.waterNaast(x, y, z)) { this.vrij(s); continue; }   // water blust
      // Eén willekeurige buur in 3x3x3, vaak boven.
      let dx, dy, dz;
      if (Math.random() < VUUR.kansOmhoog) { dy = 1; dx = ((Math.random() * 3) | 0) - 1; dz = ((Math.random() * 3) | 0) - 1; }
      else do { dx = ((Math.random() * 3) | 0) - 1; dy = ((Math.random() * 3) | 0) - 1; dz = ((Math.random() * 3) | 0) - 1; } while (!(dx | dy | dz));
      const tx = x + dx, ty = y + dy, tz = z + dz;
      if (!this.binnen(tx, ty, tz)) continue;
      const ti = (ty * sz + tz) * sx + tx, so = this.soort[blocks[ti]];
      if ((so !== 1 && so !== 2) || this.slot[ti] || Math.random() >= VUUR.kans[so - 1]) continue;
      if (!this.luchtNaast(tx, ty, tz)) continue;
      this.steekAan(tx, ty, tz, this.oorzaak[s], true);   // water naast: steekAan weigert
    }
    if (!this.n) return;

    if (klaarN) this.haalWeg(ctx);
    if (p && !p.dead && this.n) this.speler(p);
    else if (this.schadeTeller > 0) this.schadeTeller--;
    this.effectjes();
    this.tikken++;
  }

  // Opgebrande blokken weghalen: één ctx.change, hooguit VUUR.weg, alleen binnen VUUR.wegAfstand van het eerste.
  haalWeg(ctx) {
    const fx = this.effecten, blocks = this.world.blocks, sx = this.sx, sy = this.sy, sz = this.sz;
    const ws = this.wegSlots, lijst = this.lijst;
    let nw = 0, nl = 0, ax = 0, ay = 0, az = 0;
    for (let s = 0; s < this.n && nw < VUUR.weg; s++) {
      if (!this.klaar[s]) continue;
      const x = this.bx[s], y = this.by[s], z = this.bz[s];
      if (nw === 0) { ax = x; ay = y; az = z; }
      else if (Math.abs(x - ax) > VUUR.wegAfstand || Math.abs(y - ay) > VUUR.wegAfstand || Math.abs(z - az) > VUUR.wegAfstand) continue;
      ws[nw++] = s;
      fx?.kruimels(x, y, z, VUUR.kruimels);
      let e = this.wegLijst[nl++]; e[0] = x; e[1] = y; e[2] = z; e[3] = 0; lijst[nl - 1] = e;
      // Een plant of iets anders zonder vorm erbovenop gaat mee (anders zweeft hij).
      if (y + 1 < sy && this.zonderVorm[blocks[((y + 1) * sz + z) * sx + x]]) {
        e = this.wegLijst[nl++]; e[0] = x; e[1] = y + 1; e[2] = z; e[3] = 0; lijst[nl - 1] = e;
      }
    }
    if (!nw) return;
    lijst.length = nl;
    ctx.change(lijst, { settle: VUUR.bezinken });
    // Slots vrijgeven van hoog naar laag (het laatste slot schuift erin, dus zo blijven de overige nummers kloppen).
    for (let a = 1; a < nw; a++) { const v = ws[a]; let b = a - 1; while (b >= 0 && ws[b] < v) { ws[b + 1] = ws[b]; b--; } ws[b + 1] = v; }
    for (let a = 0; a < nw; a++) this.vrij(ws[a]);
  }

  // Straal uit het oog van de speler (DDA, bereik blokken): het eerste brandende blok of vaste blok. Brandend = geblust.
  uitslaan(p) {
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
      if (this.binnen(x, y, z)) {
        const i = (y * this.sz + z) * this.sx + x, s = this.slot[i];
        if (s) { this.vrij(s - 1); return true; }
        if (this.vast[blocks[i]]) return false;
      }
      let t;
      if (tX <= tY && tX <= tZ) { t = tX; x += sX; tX += tdX; }
      else if (tY <= tZ) { t = tY; y += sY; tY += tdY; }
      else { t = tZ; z += sZ; tZ += tdZ; }
      if (t > VUUR.bereik) return false;
    }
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
        if (c === 0 && vast[this.blok[s]]) continue;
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
