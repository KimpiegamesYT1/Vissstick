// Zombie-apocalyps, server-deel (plan-multiplayer.md stap 6): golven, spawnen, het stroomveld, lopen, springen, slopen en
// wie een zombie raakt. Zonder Three.js: draait op de server (modules/disasters/rampen.js laadt deze map vanzelf) en in de
// oefenmodus in de browser. Uitleg van het gedrag en het browser-deel: ../zombies.js.
//
// Berichten naar de browsers (sctx.zend, tenzij anders):
//   { p: 'base64', t: tick }   10× per seconde: alle zombies, 8 bytes per zombie (zie pak()): nr, x, y, z, kijkrichting,
//                              loopt, ligt (dood). Bij 36 zombies ±0,45 kB per bericht (±4,5 kB/s); zonder zombies niets.
//   { klap: nr }               zombie nr is geslagen: rood oplichten (beeld voor iedereen)
//   { golf: n }                een nieuwe golf komt eraan (melding)
//   { kr: [x, y, z, …] }       blokken die zombies net gesloopt hebben (kruimels; de blokken zelf gaan via sctx.change)
//   zendNaar(id, { raak: nr, wie: id, x, z })   zombie nr (op x, z) slaat speler id: schade en zetje rekent zijn browser
// Van de browsers (ontvang): { sla: nr }: deze speler slaat zombie nr (gecontroleerd: leeft hij, staat hij dichtbij genoeg
// volgens zijn serverpositie).

import { maakVeld } from '../../zombieveld.js';

export const id = 'zombies';

export const ZOMBIES = {
  max: 36,                  // plafond van zombies tegelijk
  start: 5, golfTussen: 14, golfBasis: 3, golfGroei: 1, golfMax: 8,   // startgroep, tijd tussen golven, golfgrootte
  eersteWacht: 1.5,         // s tot de eerste spawn
  spawnAfstand: [16, 32], spawnPogingen: 4, spawnOmhoog: 7, spawnOmlaag: 10,
  tempo: [0.07, 0.1],       // blokken per tick (1,4-2 blok/s)
  springen: 0.5, zwaartekracht: 0.08, demping: 0.98, wrijving: 0.6,
  breed: 0.3, hoog: 1.95,
  sloopTijd: [30, 46],      // ticks per blok (1,5-2,3 s)
  sloopRaster: 4,           // elke zoveel ticks hooguit één sctx.change
  bezinken: 10,
  schade: 3, aanvalWacht: 20, aanvalBereik: 0.85, duw: 0.45, duwOmhoog: 0.28,
  hp: 4, klapDuw: 0.85, klapOmhoog: 0.36,
  slaBereik: 5,             // blokken (vlak) tussen speler en zombie volgens de server: verder weg telt een klap niet
                            // (slaan reikt 3, plus de vertraging van het beeld en van de positie van de speler)
  flits: 8,                 // ticks rood na een klap (0,4 s)
  verdoofd: 7,              // ticks na een klap zonder te lopen
  omval: 12, doodDuur: 22,  // ticks tot de zombie ligt, en tot hij verdwijnt
  nabij: 4.5,               // dichterbij dan dit (en op gelijke hoogte): rechtstreeks op de speler af
  veldBudget: 700,          // knopen per tick voor het stroomveld (±0,3 ms; met 20 spelers ±30k knopen = ±2 s per veld)
  veldStraal: 30,
  duwAfstand: 0.7,
  ververs: 12,              // kijkrichting draait zo snel (fractie per tick)
  loopTempo: 12,
  zendElke: 2,              // ticks tussen twee positieberichten (10× per seconde)
};

// Positiebericht: 8 bytes per zombie. x en z in 1/64 blok, y + 16 in 1/64 blok (u16, little endian),
// kijkrichting in 64 stappen (bits 0-5), loopt (bit 6), ligt/dood (bit 7).
export const PAK = { bytes: 8, schaal: 64, yOnder: 16 };

const S = ZOMBIES;
const TWEEPI = 6.2832;
const MAXSPELERS = 64;

export function maakServer() {
  return {
    start(ctx, s) {
      const w = ctx.world, n = S.max;
      const rnd = ([a, b]) => a + ctx.random() * (b - a);
      s.rnd = rnd;
      // Per bloktype: 0 vrij, 1 slopbaar, 2 hard (voor botsing en voor het stroomveld).
      s.kind = Uint8Array.from(w.info, b => {
        if (b.air || b.material?.vloeibaar || b.water || b.plant) return 0;
        const st = b.material?.sterkte;
        return st > 0 && st !== Infinity ? 1 : 2;
      });
      s.veld = maakVeld(w, s.kind, S.veldStraal);
      s.doelen = new Float64Array(MAXSPELERS * 3);   // spelerposities voor het veld
      s.u3 = new Int32Array(3);
      s.nr = new Uint8Array(n);                     // vast nummer per zombie (voor de browsers; de index schuift bij haal())
      s.volgendNr = 0;
      s.dX = new Float32Array(n); s.dY = new Float32Array(n); s.dZ = new Float32Array(n);   // doel: dichtstbijzijnde speler
      s.heeftDoel = new Uint8Array(n);
      s.tx = new Int32Array(n); s.ty = new Int32Array(n); s.tz = new Int32Array(n);   // doelcel uit het veld
      s.heeftT = new Uint8Array(n);
      s.cel = new Int32Array(n).fill(-1);          // cel waarvoor het doel gekozen is
      s.geblokt = new Uint8Array(n);
      s.veldTimer = new Uint8Array(n);             // > 0: ook dichtbij het veld volgen (rechtdoor kwam niet verder)
      s.verdoofd = new Uint8Array(n);
      s.dood = new Uint8Array(n);                  // 0 = levend, anders ticks sinds de doodsklap
      s.levend = 0;
      s.n = 0;
      s.x = new Float32Array(n); s.y = new Float32Array(n); s.z = new Float32Array(n);
      s.vx = new Float32Array(n); s.vy = new Float32Array(n); s.vz = new Float32Array(n);   // vx/vz: alleen zetjes (klappen)
      s.tempo = new Float32Array(n);
      s.hp = new Int8Array(n);
      s.wacht = new Uint8Array(n);                // aanvalspauze
      s.grond = new Uint8Array(n);
      s.sleutel = new Int32Array(n).fill(-1);     // cel die gesloopt wordt
      s.teller = new Uint16Array(n);              // ticks gesloopt aan die cel
      s.duur = new Uint16Array(n);                // wanneer klaar
      s.hoek = new Float32Array(n);               // kijkrichting (beeld, maar hier gerekend: zo ziet iedereen hetzelfde)
      s.loopt = new Uint8Array(n);                // loopanimatie aan (beeld)
      s.lijst = [s.x, s.y, s.z, s.vx, s.vy, s.vz, s.tempo, s.hp, s.wacht, s.grond, s.sleutel, s.teller, s.duur,
        s.tx, s.ty, s.tz, s.heeftT, s.cel, s.geblokt, s.veldTimer, s.verdoofd, s.dood, s.nr,
        s.dX, s.dY, s.dZ, s.heeftDoel, s.hoek, s.loopt];
      s.pool = Array.from({ length: n * 2 }, () => [0, 0, 0, 0]);
      s.nPool = 0;
      s.uit = [];
      s.pakket = new Uint8Array(n * PAK.bytes);
      s.gezonden = 0;                             // aantal zombies in het laatste positiebericht
      s.slaTik = new Map();                       // spelerId -> tick van zijn laatste klap (één klap per tick)
      s.tikken = 0;
      s.spawnWacht = Math.round(S.eersteWacht * ctx.tps);
      s.volgendeGolf = s.spawnWacht + Math.round(S.golfTussen * ctx.tps);
      s.nogSpawnen = S.start;
      s.golf = 0;
      s.gespawnd = 0; s.gesloopt = 0; s.wijzigingen = 0; s.verslagen = 0; s.raken = 0;   // tellers, voor tests
    },

    tick(ctx, s) {
      s.tikken++;
      const sp = ctx.spelers();
      const w = ctx.world;
      veldBeheer(s, sp);
      spawnen(ctx, s, sp);
      // Elke zombie kiest om de 4 ticks (gespreid) de dichtstbijzijnde levende speler; zonder spelers het laatste doel.
      if (sp.length) for (let i = s.tikken & 3; i < s.n; i += 4) kiesDoel(s, i, sp);
      const uit = s.uit; uit.length = 0; s.nPool = 0;
      const n = s.n;
      for (let i = 0; i < n; i++) beweeg(s, w, i, uit);
      if (n > 1 && (s.tikken & 1) === 0) duwen(s);
      if (sp.length) for (let i = 0; i < n; i++) aanval(ctx, s, i, sp);
      // Voltooide blokken in één keer weg, op het raster.
      if (uit.length && s.tikken % S.sloopRaster === 0) {
        const kr = new Array(uit.length * 3);
        for (let j = 0; j < uit.length; j++) { kr[j * 3] = uit[j][0]; kr[j * 3 + 1] = uit[j][1]; kr[j * 3 + 2] = uit[j][2]; }
        s.gesloopt += uit.length; s.wijzigingen++;
        ctx.zend({ kr });   // eerst: de kruimels krijgen de kleur van het blok dat er dan nog staat
        ctx.change(uit, { settle: S.bezinken });
        s.veld.vuil = true;
        uit.length = 0; s.nPool = 0;
      }
      verwijderOnder(s);
      if (s.tikken % S.zendElke === 0 && (s.n || s.gezonden)) ctx.zend({ p: pak(s), t: s.tikken });
    },

    ontvang(ctx, s, spelerId, m) {
      if (!Number.isInteger(m?.sla) || !s.nr) return;
      if (s.slaTik.get(spelerId) === s.tikken) return;   // hooguit één klap per tick per speler
      let p = null;
      for (const q of ctx.spelers()) if (q.id === spelerId) { p = q; break; }
      if (!p || p.levend === false) return;
      let i = -1;
      for (let j = 0; j < s.n; j++) if (s.nr[j] === m.sla) { i = j; break; }
      if (i < 0 || s.dood[i] > 0) return;
      if (Math.hypot(s.x[i] - p.pos.x, s.z[i] - p.pos.z) > S.slaBereik || Math.abs(s.y[i] - p.pos.y) > 4) return;
      s.slaTik.set(spelerId, s.tikken);
      klap(s, i, p.pos.x, p.pos.z);
      ctx.zend({ klap: s.nr[i] });
    },

    toestand(ctx, s) {
      if (!s.nr) return null;
      return { p: pak(s), t: s.tikken, golf: s.golf };
    },

    stop(ctx, s) { s.n = 0; },
  };
}

// --- Bericht ---

// Alle zombies als base64 (8 bytes per zombie, zie PAK). Base64 is ±3× kleiner dan een JSON-lijst met getallen.
function pak(s) {
  const b = s.pakket, n = s.n, sc = PAK.schaal;
  const u16 = (o, v) => { v = Math.max(0, Math.min(65535, Math.round(v * sc))); b[o] = v & 255; b[o + 1] = v >> 8; };
  for (let i = 0; i < n; i++) {
    const o = i * PAK.bytes;
    b[o] = s.nr[i];
    u16(o + 1, s.x[i]); u16(o + 3, s.y[i] + PAK.yOnder); u16(o + 5, s.z[i]);
    const h = Math.round(s.hoek[i] / TWEEPI * 64) & 63;
    b[o + 7] = h | (s.loopt[i] ? 64 : 0) | (s.dood[i] > 0 ? 128 : 0);
  }
  s.gezonden = n;
  let str = '';
  for (let i = 0; i < n * PAK.bytes; i++) str += String.fromCharCode(b[i]);
  return btoa(str);
}

// --- Wereld ---

function vast(w, s, x, y, z) {
  const [sx, sy, sz] = w.size;
  if (x < 0 || z < 0 || x >= sx || z >= sz) return true;
  if (y < 0 || y >= sy) return false;
  return s.kind[w.blocks[(y * sz + z) * sx + x]] > 0;
}

// Het stroomveld bijhouden: elke tick een stukje bouwen, en een nieuwe bouw starten als een speler ver verplaatst is
// (of er een speler bij kwam of af ging). Doelen zijn alle levende spelers tegelijk (zie zombieveld.js).
function veldBeheer(s, sp) {
  const v = s.veld;
  v.nu = s.tikken;
  if (v.bouwt >= 0) { v.stap(S.veldBudget); return; }
  if (!sp.length || (s.tikken & 3) !== 0) return;
  const n = Math.min(sp.length, MAXSPELERS);
  let nodig = v.lees < 0 || n !== v.nDoelen || (v.vuil && s.tikken - v.leesTik > 30) || s.tikken - v.leesTik > 200;
  for (let j = 0; !nodig && j < n; j++) { const p = sp[j].pos; if (!v.dichtbij(p.x - 0.5, p.y, p.z - 0.5, 2.5)) nodig = true; }
  if (!nodig) return;
  const d = s.doelen;
  for (let j = 0; j < n; j++) { const p = sp[j].pos; d[j * 3] = p.x; d[j * 3 + 1] = p.y; d[j * 3 + 2] = p.z; }
  if (!v.begin(d, n)) v.leesTik = s.tikken;   // geen grond onder de spelers: later opnieuw
}

// Zombie i jaagt op de dichtstbijzijnde levende speler.
function kiesDoel(s, i, sp) {
  let beste = Infinity, b = null;
  for (let j = 0; j < sp.length; j++) {
    const p = sp[j].pos, dx = p.x - s.x[i], dy = p.y - s.y[i], dz = p.z - s.z[i], d = dx * dx + dz * dz + dy * dy * 4;
    if (d < beste) { beste = d; b = p; }
  }
  if (!b) return;
  s.dX[i] = b.x; s.dY[i] = b.y; s.dZ[i] = b.z; s.heeftDoel[i] = 1;
}

// Botst de doos met voeten (x, y, z) met een blok?
function raakt(w, s, x, y, z) {
  const x0 = Math.floor(x - S.breed), x1 = Math.floor(x + S.breed), z0 = Math.floor(z - S.breed), z1 = Math.floor(z + S.breed);
  const y0 = Math.floor(y + 1e-4), y1 = Math.floor(y + S.hoog - 1e-4);
  for (let cy = y0; cy <= y1; cy++) for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) if (vast(w, s, cx, cy, cz)) return true;
  return false;
}

// --- Spawnen ---

// Golven zoals vroeger; elke zombie verschijnt op `spawnAfstand` van een willekeurige levende speler.
function spawnen(ctx, s, sp) {
  if (s.tikken >= s.volgendeGolf) {
    s.nogSpawnen += Math.min(S.golfMax, S.golfBasis + s.golf * S.golfGroei);
    s.golf++;
    s.volgendeGolf = s.tikken + Math.round(S.golfTussen * ctx.tps);
    ctx.zend({ golf: s.golf });
  }
  if (s.tikken < s.spawnWacht || s.nogSpawnen <= 0 || s.n >= S.max || !sp.length) return;
  const w = ctx.world, [sx, sy, sz] = w.size;
  for (let poging = 0; poging < S.spawnPogingen; poging++) {
    const p = sp[Math.floor(ctx.random() * sp.length)].pos;
    const hoek = ctx.random() * TWEEPI, r = s.rnd(S.spawnAfstand);
    const x = Math.floor(p.x + Math.cos(hoek) * r), z = Math.floor(p.z + Math.sin(hoek) * r);
    if (x < 1 || z < 1 || x >= sx - 1 || z >= sz - 1) continue;
    const top = Math.min(sy - 3, Math.floor(p.y) + S.spawnOmhoog), bodem = Math.max(1, Math.floor(p.y) - S.spawnOmlaag);
    for (let y = top; y >= bodem; y--) {
      if (vast(w, s, x, y - 1, z) && !vast(w, s, x, y, z) && !vast(w, s, x, y + 1, z)) {
        const i = nieuweZombie(ctx, s, x + 0.5, y, z + 0.5);
        if (i >= 0) kiesDoel(s, i, sp);
        s.nogSpawnen--;
        if (s.n >= S.max || s.nogSpawnen <= 0) return;
        break;
      }
      if (vast(w, s, x, y, z)) break;   // gevangen onder een dak: andere plek
    }
  }
}

// Hier ontstaat een zombie (ook de plek om aan te sluiten als een speler een zombie wordt, zie ../zombies.js).
// Geeft de index, of -1 als het plafond bereikt is.
export function nieuweZombie(ctx, s, x, y, z) {
  if (s.n >= S.max) return -1;
  const i = s.n++;
  // Een vrij nummer (rondgaand, zodat een net verdwenen zombie niet meteen hetzelfde nummer krijgt).
  for (;;) {
    const nr = s.volgendNr; s.volgendNr = (s.volgendNr + 1) & 255;
    let bezet = false;
    for (let j = 0; j < i; j++) if (s.nr[j] === nr) { bezet = true; break; }
    if (!bezet) { s.nr[i] = nr; break; }
  }
  s.x[i] = x; s.y[i] = y; s.z[i] = z; s.vx[i] = s.vy[i] = s.vz[i] = 0;
  s.tempo[i] = s.rnd(S.tempo); s.hp[i] = S.hp; s.wacht[i] = 10; s.grond[i] = 0;
  s.sleutel[i] = -1; s.teller[i] = 0; s.cel[i] = -1; s.heeftT[i] = 0; s.geblokt[i] = 0; s.veldTimer[i] = 0;
  s.verdoofd[i] = 0; s.dood[i] = 0; s.heeftDoel[i] = 0; s.loopt[i] = 0;
  s.hoek[i] = ctx.random() * TWEEPI;
  s.gespawnd++;
  return i;
}

// --- Beweging ---

function beweeg(s, w, i, uit) {
  let x = s.x[i], y = s.y[i], z = s.z[i];
  const dood = s.dood[i] > 0, sp = s.tempo[i];
  const [sx, , sz] = w.size;
  const fx = Math.floor(x), fy = Math.floor(y + 1e-4), fz = Math.floor(z);
  let ux = 0, uz = 0, loopt = false, nabij = false, hasT = false, spring = false;

  // 1. Waarheen? Dichtbij rechtstreeks op de speler af, anders de volgende cel uit het stroomveld.
  if (!dood) {
    if (s.verdoofd[i] > 0) s.verdoofd[i]--;
    else if (s.heeftDoel[i]) {
      let ax = s.dX[i] - x, az = s.dZ[i] - z;
      const pd = Math.hypot(ax, az);
      if (s.veldTimer[i] > 0) s.veldTimer[i]--;
      nabij = pd < S.nabij && Math.abs(s.dY[i] - y) < 1.6 && s.veldTimer[i] === 0;
      if (!nabij) {
        const sl = (fy * sz + fz) * sx + fx;
        if (s.grond[i] && sl !== s.cel[i]) {
          s.cel[i] = sl;
          const c = s.veld.kies(fx, fy, fz, s.u3);
          s.heeftT[i] = c === 1 ? 1 : 0;
          if (c === 1) { s.tx[i] = s.u3[0]; s.ty[i] = s.u3[1]; s.tz[i] = s.u3[2]; }
        }
        if (s.heeftT[i]) { hasT = true; ax = s.tx[i] + 0.5 - x; az = s.tz[i] + 0.5 - z; }
      }
      const d = Math.hypot(ax, az);
      if (d > (hasT ? 0.03 : 0.5)) { ux = ax / d; uz = az / d; loopt = true; }
      // Opstap naar een hogere cel (zonder slopen): springen zodra we er vlakbij zijn.
      if (hasT && s.grond[i] && s.ty[i] > fy && d < 1.15 && s.veld.kind(s.tx[i], s.ty[i], s.tz[i]) === 0 && s.veld.kind(s.tx[i], s.ty[i] + 1, s.tz[i]) === 0) spring = true;
    }
  }

  // 2. Horizontaal, per as (met zetjes van klappen erbij).
  const mx = ux * sp + s.vx[i], mz = uz * sp + s.vz[i];
  s.vx[i] *= S.wrijving; s.vz[i] *= S.wrijving;
  if (Math.abs(s.vx[i]) < 0.005) s.vx[i] = 0;
  if (Math.abs(s.vz[i]) < 0.005) s.vz[i] = 0;
  let gedaan = 0;
  if (mx !== 0 && !raakt(w, s, x + mx, y, z)) { x += mx; gedaan += Math.abs(mx); }
  if (mz !== 0 && !raakt(w, s, x, y, z + mz)) { z += mz; gedaan += Math.abs(mz); }

  // 3. Vast: springen of slopen.
  if (loopt && gedaan < sp * 0.35) {
    let cx = 0, cy = -1, cz = 0;
    if (hasT) {
      cx = s.tx[i]; cz = s.tz[i];
      if (s.veld.kind(cx, s.ty[i] + 1, cz) === 1) cy = s.ty[i] + 1; else if (s.veld.kind(cx, s.ty[i], cz) === 1) cy = s.ty[i];
      if (cy < 0 && s.ty[i] > fy) spring = true;
    } else {
      // Rechtdoor: de cel vlak voor ons (grootste as).
      const asX = Math.abs(ux) >= Math.abs(uz);
      cx = Math.floor(x + (asX ? Math.sign(ux) * (S.breed + 0.3) : 0)); cz = Math.floor(z + (asX ? 0 : Math.sign(uz) * (S.breed + 0.3)));
      const fy2 = Math.floor(y + 1e-4);
      if (vast(w, s, cx, fy2, cz) && !vast(w, s, cx, fy2 + 1, cz) && !vast(w, s, cx, fy2 + 2, cz) && !vast(w, s, Math.floor(x), fy2 + 2, Math.floor(z))) spring = true;
      else if (!nabij) {
        if (vast(w, s, cx, fy2 + 1, cz)) cy = fy2 + 1; else if (vast(w, s, cx, fy2, cz)) cy = fy2;
      } else if (++s.geblokt[i] > 8) { s.veldTimer[i] = 40; s.cel[i] = -1; s.geblokt[i] = 0; }
    }
    if (cy >= 0 && cx >= 0 && cz >= 0 && cx < sx && cz < sz && cy < w.size[1]) {
      const sl = (cy * sz + cz) * sx + cx;
      if (s.sleutel[i] !== sl) { s.sleutel[i] = sl; s.teller[i] = 0; s.duur[i] = Math.round(s.rnd(S.sloopTijd)); }
      else if (++s.teller[i] >= s.duur[i]) {
        if (s.kind[w.blocks[sl]] === 1) {
          const e = s.nPool < s.pool.length ? s.pool[s.nPool++] : [0, 0, 0, 0];
          e[0] = cx; e[1] = cy; e[2] = cz; e[3] = 0;
          uit.push(e);
        }
        s.teller[i] = 0;   // wacht tot de wijziging door is; daarna is de cel leeg en gaat de zombie door
        s.duur[i] = Math.round(s.rnd(S.sloopTijd));
      }
    } else {
      s.sleutel[i] = -1;
      if (hasT && !spring && ++s.geblokt[i] > 20) { s.cel[i] = -1; s.geblokt[i] = 0; }   // klem: opnieuw kiezen
    }
  } else { s.sleutel[i] = -1; if (s.geblokt[i] > 0 && loopt) s.geblokt[i]--; }
  if (spring && s.grond[i]) { s.vy[i] = S.springen; s.grond[i] = 0; }

  // 4. Verticaal.
  let vy = (s.vy[i] - S.zwaartekracht) * S.demping;
  const ny = y + vy;
  if (raakt(w, s, x, ny, z)) {
    if (vy < 0) { y = Math.floor(ny + 1e-4) + 1; s.grond[i] = 1; }
    vy = 0;
  } else { y = ny; s.grond[i] = 0; }
  s.vy[i] = vy;

  s.x[i] = x; s.y[i] = y; s.z[i] = z;
  if (s.wacht[i] > 0) s.wacht[i]--;

  // 5. Kijkrichting en loopanimatie (gaan mee in het positiebericht); de doodsklok tikt.
  if (loopt) {
    const doel = Math.atan2(uz, ux);
    let dh = doel - s.hoek[i];
    dh -= Math.round(dh / TWEEPI) * TWEEPI;
    s.hoek[i] += dh * (1 / S.ververs * 3);
  }
  s.loopt[i] = !dood && gedaan > sp * 0.35 ? 1 : 0;
  if (dood) s.dood[i]++;
}

// Zombies duwen elkaar licht uit elkaar.
function duwen(s) {
  const n = s.n, x = s.x, z = s.z, m = S.duwAfstand;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const dx = x[j] - x[i], dz = z[j] - z[i];
    if (dx > m || dx < -m || dz > m || dz < -m) continue;
    const d = Math.hypot(dx, dz);
    if (d >= m) continue;
    if (Math.abs(s.y[i] - s.y[j]) > 1.5) continue;
    const f = d > 0.001 ? (m - d) * 0.2 / d : 0.05, fx = d > 0.001 ? dx * f : f, fz = d > 0.001 ? dz * f : 0;
    x[i] -= fx; z[i] -= fz; x[j] += fx; z[j] += fz;
  }
}

// Zombie i slaat de eerste speler binnen bereik; diens browser rekent schade en zetje (zendNaar).
function aanval(ctx, s, i, sp) {
  if (s.wacht[i] > 0 || s.dood[i] > 0 || s.verdoofd[i] > 0) return;
  for (let j = 0; j < sp.length; j++) {
    const p = sp[j].pos, dx = p.x - s.x[i], dz = p.z - s.z[i];
    if (Math.abs(dx) > S.aanvalBereik || Math.abs(dz) > S.aanvalBereik) continue;
    if (p.y > s.y[i] + S.hoog || p.y + 1.8 < s.y[i]) continue;
    s.wacht[i] = S.aanvalWacht;
    s.raken++;
    ctx.zendNaar(sp[j].id, { raak: s.nr[i], wie: sp[j].id, x: Math.round(s.x[i] * 100) / 100, z: Math.round(s.z[i] * 100) / 100 });
    return;
  }
}

// Zombie i wordt geslagen door een speler op (px, pz).
function klap(s, i, px, pz) {
  let dx = s.x[i] - px, dz = s.z[i] - pz;
  const d = Math.hypot(dx, dz) || 1;
  dx /= d; dz /= d;
  s.vx[i] = dx * S.klapDuw; s.vz[i] = dz * S.klapDuw; s.vy[i] = S.klapOmhoog; s.grond[i] = 0;
  s.verdoofd[i] = S.verdoofd; s.sleutel[i] = -1;
  if (--s.hp[i] <= 0) {   // omvallen; het rookwolkje komt pas als hij ligt (browser, als hij uit het bericht verdwijnt)
    s.dood[i] = 1;
    s.verslagen++;
  }
}

// Zombie i weg (de laatste neemt zijn plek in).
function haal(s, i) {
  const l = --s.n;
  if (i !== l) for (const a of s.lijst) a[i] = a[l];
}

// Verdwijnen: de doodsanimatie is af of de zombie viel uit de wereld.
function verwijderOnder(s) {
  let levend = 0;
  for (let i = s.n - 1; i >= 0; i--) if (s.dood[i] >= S.doodDuur || s.y[i] < -8) haal(s, i);
  for (let i = 0; i < s.n; i++) if (s.dood[i] === 0) levend++;
  s.levend = levend;
}
