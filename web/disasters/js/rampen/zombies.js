// Zombie-apocalyps (#14), zoals bij Hypixel: "Zombies spawn and chase players, breaking blocks in their way. Players who die
// during this disaster become zombies themselves." Zie docs/disasters/plan-zombies.md.
// - Ritme: een startgroep, daarna elke `golfTussen` s een nieuwe golf die telkens iets groter is, tot het plafond `max`.
//   Zombies verschijnen op `spawnAfstand` blokken van de speler op een plek om te staan (in hetzelfde hoogtebereik).
// - Beweging: padvinden met één gedeeld stroomveld (js/zombieveld.js): Dijkstra vanaf de speler, gespreid over meerdere ticks,
//   met opstappen (1 blok), vallen (tot 3) en slopen als dure stap. Elke zombie kiest bij elke nieuwe cel de beste buurcel uit
//   dat veld. Dichtbij (< `nabij` blokken, op gelijke hoogte) lopen ze rechtstreeks op de speler af; zonder veld ook.
//   Een stap omhoog is een echte sprong (zwaartekracht, ook bij een rand). Staat er een muur in het pad dan slopen ze hem:
//   één blok tegelijk per zombie, elk blok duurt `sloopTijd` ticks. Voltooide blokken worden verzameld en elke `sloopRaster`
//   ticks in één ctx.change gezet (een wijziging kost vast ±3,5 ms).
// - Klap: de zombie licht ~0,4 s rood op (kudde.rood), vliegt terug en is even verdoofd; na `hp` klappen valt hij om
//   (kudde.rol, ~0,6 s, rood) en verdwijnt dan in een rookwolkje.
// - Botsing: een doos van 0,6 x 1,95 op een blokrooster (solide = niet lucht, niet vloeibaar, geen plant); zwaartekracht
//   zoals de speler. Zombies duwen elkaar licht uit elkaar (O(n²) maar n <= max).
// - Speler: raakt een zombie je dan schade (`schade`, doodsoorzaak 'zombies') en een zetje; per zombie `aanvalWacht` ticks pauze.
// - Slaan: via ctx.slaan; raak = zetje + 1 schade, na `hp` klappen valt de zombie weg (stof).
// - Het beeld: ctx.wezens.zet('zombies', k) met het kudde-object k (vooraf gemaakt); soort uit js/soorten/zombie.js.
// - Geen allocaties in het gewone pad: typed arrays en vooraf gemaakte lijsten.
// MULTIPLAYER (nog niet gebouwd): "wie doodgaat wordt zelf een zombie". Aansluiten kan met één functie in dit bestand:
//   nieuweZombie(s, x, y, z) is de plek waar een zombie ontstaat. Zodra er meerdere spelers zijn: bij een 'dood'-event van een
//   speler terwijl deze ramp loopt, roep je daar nieuweZombie(s, p.pos.x, p.pos.y, p.pos.z) aan. De zombies zoeken nu de enige
//   speler (ctx.player()); met meer spelers wordt dat per zombie de dichtstbijzijnde levende speler (één keer per paar ticks).

import { ZOMBIE } from '../soorten/zombie.js';
import { straalBox } from '../slaan.js';
import { maakVeld } from '../zombieveld.js';

export const ZOMBIES = {
  max: 36,                  // plafond van zombies tegelijk
  start: 5, golfTussen: 14, golfBasis: 3, golfGroei: 1, golfMax: 8,   // startgroep, tijd tussen golven, golfgrootte
  eersteWacht: 1.5,         // s tot de eerste spawn
  spawnAfstand: [16, 32], spawnPogingen: 4, spawnOmhoog: 7, spawnOmlaag: 10,
  tempo: [0.07, 0.1],       // blokken per tick (1,4-2 blok/s)
  springen: 0.5, zwaartekracht: 0.08, demping: 0.98, wrijving: 0.6,
  breed: 0.3, hoog: 1.95,
  sloopTijd: [30, 46],      // ticks per blok (1,5-2,3 s)
  sloopRaster: 4,           // elke zoveel ticks hooguit één ctx.change
  bezinken: 10,
  schade: 3, aanvalWacht: 20, aanvalBereik: 0.85, duw: 0.45, duwOmhoog: 0.28,
  hp: 4, klapDuw: 0.85, klapOmhoog: 0.36,
  flits: 8,                 // ticks rood na een klap (0,4 s)
  verdoofd: 7,              // ticks na een klap zonder te lopen
  omval: 12, doodDuur: 22,  // ticks tot de zombie ligt, en tot hij verdwijnt
  nabij: 4.5,               // dichterbij dan dit (en op gelijke hoogte): rechtstreeks op de speler af
  veldBudget: 300,          // knopen per tick voor het stroomveld
  veldStraal: 30,
  duwAfstand: 0.7,
  ververs: 12,              // kijkrichting draait zo snel (fractie per tick)
  loopTempo: 12,
};

const S = ZOMBIES;
const rnd = ([a, b]) => a + Math.random() * (b - a);

export function zombies() {
  return {
    id: 'zombies',
    naam: 'Zombie-apocalyps',
    soort: 'primair',
    kleur: 'groen',
    tekst: 'Zombies komen eraan!',

    start(ctx, s) {
      const w = ctx.world, n = S.max;
      // Per bloktype: 0 vrij, 1 slopbaar, 2 hard (voor botsing en voor het stroomveld).
      s.kind = Uint8Array.from(w.info, b => {
        if (b.air || b.material?.vloeibaar || b.water || b.plant) return 0;
        const st = b.material?.sterkte;
        return st > 0 && st !== Infinity ? 1 : 2;
      });
      s.veld = maakVeld(w, s.kind, S.veldStraal);
      s.u3 = new Int32Array(3);
      s.tx = new Int32Array(n); s.ty = new Int32Array(n); s.tz = new Int32Array(n);   // doelcel uit het veld
      s.heeftT = new Uint8Array(n);
      s.cel = new Int32Array(n).fill(-1);          // cel waarvoor het doel gekozen is
      s.geblokt = new Uint8Array(n);
      s.veldTimer = new Uint8Array(n);             // > 0: ook dichtbij het veld volgen (rechtdoor kwam niet verder)
      s.verdoofd = new Uint8Array(n);
      s.flits = new Uint8Array(n);
      s.dood = new Uint8Array(n);                  // 0 = levend, anders ticks sinds de doodsklap
      s.rolRichting = new Int8Array(n).fill(1);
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
      s.k = {
        n: 0, soort: new Uint8Array(n).fill(ZOMBIE),
        x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n),
        px: new Float32Array(n), py: new Float32Array(n), pz: new Float32Array(n),
        hoek: new Float32Array(n), schaal: new Float32Array(n).fill(1), fase: new Float32Array(n), tempo: new Float32Array(n),
        rood: new Float32Array(n), rol: new Float32Array(n),
      };
      s.lijst = [s.x, s.y, s.z, s.vx, s.vy, s.vz, s.tempo, s.hp, s.wacht, s.grond, s.sleutel, s.teller, s.duur,
        s.tx, s.ty, s.tz, s.heeftT, s.cel, s.geblokt, s.veldTimer, s.verdoofd, s.flits, s.dood, s.rolRichting,
        s.k.x, s.k.y, s.k.z, s.k.px, s.k.py, s.k.pz, s.k.hoek, s.k.fase, s.k.tempo, s.k.rood, s.k.rol];
      s.pool = Array.from({ length: n * 2 }, () => [0, 0, 0, 0]);
      s.nPool = 0;
      s.uit = [];
      s.tikken = 0;
      s.spawnWacht = Math.round(S.eersteWacht * ctx.tps);
      s.volgendeGolf = s.spawnWacht + Math.round(S.golfTussen * ctx.tps);
      s.nogSpawnen = S.start;
      s.golf = 0;
      s.laatsteX = 0; s.laatsteY = 0; s.laatsteZ = 0; s.heeftDoel = false;
      s.geslagen = -1; s.geslagenDist = Infinity;
      s.gespawnd = 0; s.gesloopt = 0; s.wijzigingen = 0; s.verslagen = 0;   // tellers, voor tests
      ctx.wezens?.zet?.('zombies', s.k);
      // Slaan: het dichtstbijzijnde zombielijf in de kijkrichting.
      ctx.slaan?.registreer('zombies', {
        raak(ox, oy, oz, dx, dy, dz) {
          let beste = Infinity; s.geslagen = -1;
          for (let i = 0; i < s.n; i++) {
            if (s.dood[i] > 0) continue;
            const a = straalBox(ox, oy, oz, dx, dy, dz, s.x[i], s.y[i] + S.hoog / 2, s.z[i], 0.4, S.hoog / 2, 0.4);
            if (a < beste) { beste = a; s.geslagen = i; }
          }
          return beste;
        },
        geraakt(c) { klap(c, s, s.geslagen); },
      });
    },

    tick(ctx, s) {
      s.tikken++;
      const p = ctx.player(), levend = p && !p.dead;
      if (levend) { s.laatsteX = p.pos.x; s.laatsteY = p.pos.y; s.laatsteZ = p.pos.z; s.heeftDoel = true; }
      const w = ctx.world;
      veldBeheer(s, p, levend);
      spawnen(ctx, s, p, levend);
      const uit = s.uit; uit.length = 0; s.nPool = 0;
      const n = s.n;
      for (let i = 0; i < n; i++) beweeg(ctx, s, w, i, p, levend, uit);
      if (n > 1 && (s.tikken & 1) === 0) duwen(s);
      if (levend) for (let i = 0; i < n; i++) aanval(s, i, p);
      // Voltooide blokken in één keer weg, op het raster.
      if (uit.length && s.tikken % S.sloopRaster === 0) {
        const fx = ctx.effecten;
        if (fx?.kruimels) for (let j = 0; j < uit.length; j++) fx.kruimels(uit[j][0], uit[j][1], uit[j][2], 5);
        s.gesloopt += uit.length; s.wijzigingen++;
        ctx.change(uit, { settle: S.bezinken });
        s.veld.vuil = true;
        uit.length = 0; s.nPool = 0;
      }
      verwijderOnder(s, ctx);
      zetBeeld(s);
    },

    balk(ctx, s) {
      if (!s?.k) return null;
      return [['ZOMBIES! ', 'rood'], [s.levend + ' zombie' + (s.levend === 1 ? '' : 's'), 'wit'], [' · sla ze weg', 'grijs']];
    },

    stop(ctx, s) {
      ctx.wezens?.zet?.('zombies', null);
      ctx.slaan?.weg('zombies');
      s.n = 0;
      if (s.k) s.k.n = 0;
    },
  };
}

// --- Wereld ---

function vast(w, s, x, y, z) {
  const [sx, sy, sz] = w.size;
  if (x < 0 || z < 0 || x >= sx || z >= sz) return true;
  if (y < 0 || y >= sy) return false;
  return s.kind[w.blocks[(y * sz + z) * sx + x]] > 0;
}

// Het stroomveld bijhouden: elke tick een stukje bouwen, en een nieuwe bouw starten als de speler ver verplaatst is.
function veldBeheer(s, p, levend) {
  const v = s.veld;
  v.nu = s.tikken;
  if (v.bouwt >= 0) { v.stap(S.veldBudget); return; }
  if (!levend || (s.tikken & 3) !== 0) return;
  const px = p.pos.x, py = p.pos.y, pz = p.pos.z;
  const nodig = v.lees < 0 || Math.abs(px - v.gx - 0.5) >= 2.5 || Math.abs(pz - v.gz - 0.5) >= 2.5 || Math.abs(py - v.gy) >= 2.5
    || (v.vuil && s.tikken - v.leesTik > 30) || s.tikken - v.leesTik > 200;
  if (nodig && !v.begin(px, py, pz)) v.leesTik = s.tikken;   // geen grond onder de speler: later opnieuw
}

// Botst de doos met voeten (x, y, z) met een blok?
function raakt(w, s, x, y, z) {
  const x0 = Math.floor(x - S.breed), x1 = Math.floor(x + S.breed), z0 = Math.floor(z - S.breed), z1 = Math.floor(z + S.breed);
  const y0 = Math.floor(y + 1e-4), y1 = Math.floor(y + S.hoog - 1e-4);
  for (let cy = y0; cy <= y1; cy++) for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) if (vast(w, s, cx, cy, cz)) return true;
  return false;
}

// --- Spawnen ---

function spawnen(ctx, s, p, levend) {
  if (s.tikken >= s.volgendeGolf) {
    s.nogSpawnen += Math.min(S.golfMax, S.golfBasis + s.golf * S.golfGroei);
    s.golf++;
    s.volgendeGolf = s.tikken + Math.round(S.golfTussen * ctx.tps);
    if (levend) ctx.melding([['ZOMBIES! ', 'rood'], ['Een nieuwe golf komt eraan', 'wit']], 2);
  }
  if (s.tikken < s.spawnWacht || s.nogSpawnen <= 0 || s.n >= S.max || !levend) return;
  const w = ctx.world, [sx, sy, sz] = w.size;
  for (let poging = 0; poging < S.spawnPogingen; poging++) {
    const hoek = Math.random() * 6.2832, r = rnd(S.spawnAfstand);
    const x = Math.floor(p.pos.x + Math.cos(hoek) * r), z = Math.floor(p.pos.z + Math.sin(hoek) * r);
    if (x < 1 || z < 1 || x >= sx - 1 || z >= sz - 1) continue;
    const top = Math.min(sy - 3, Math.floor(p.pos.y) + S.spawnOmhoog), bodem = Math.max(1, Math.floor(p.pos.y) - S.spawnOmlaag);
    for (let y = top; y >= bodem; y--) {
      if (vast(w, s, x, y - 1, z) && !vast(w, s, x, y, z) && !vast(w, s, x, y + 1, z)) {
        nieuweZombie(s, x + 0.5, y, z + 0.5);
        s.nogSpawnen--;
        if (s.n >= S.max || s.nogSpawnen <= 0) return;
        break;
      }
      if (vast(w, s, x, y, z)) break;   // gevangen onder een dak: andere plek
    }
  }
}

// Hier ontstaat een zombie (ook de plek om aan te sluiten als een speler een zombie wordt, zie bovenaan).
function nieuweZombie(s, x, y, z) {
  if (s.n >= S.max) return;
  const i = s.n++, k = s.k;
  s.x[i] = x; s.y[i] = y; s.z[i] = z; s.vx[i] = s.vy[i] = s.vz[i] = 0;
  s.tempo[i] = rnd(S.tempo); s.hp[i] = S.hp; s.wacht[i] = 10; s.grond[i] = 0;
  s.sleutel[i] = -1; s.teller[i] = 0; s.cel[i] = -1; s.heeftT[i] = 0; s.geblokt[i] = 0; s.veldTimer[i] = 0;
  s.verdoofd[i] = 0; s.flits[i] = 0; s.dood[i] = 0;
  k.rood[i] = 0; k.rol[i] = 0;
  k.px[i] = k.x[i] = x; k.py[i] = k.y[i] = y; k.pz[i] = k.z[i] = z;
  k.hoek[i] = Math.random() * 6.2832; k.fase[i] = Math.random() * 6.2832; k.tempo[i] = 0;
  s.gespawnd++;
}

// --- Beweging ---

function beweeg(ctx, s, w, i, p, levend, uit) {
  let x = s.x[i], y = s.y[i], z = s.z[i];
  const dood = s.dood[i] > 0, sp = s.tempo[i];
  const [sx, , sz] = w.size;
  const fx = Math.floor(x), fy = Math.floor(y + 1e-4), fz = Math.floor(z);
  let ux = 0, uz = 0, loopt = false, nabij = false, hasT = false, spring = false;

  // 1. Waarheen? Dichtbij rechtstreeks op de speler af, anders de volgende cel uit het stroomveld.
  if (!dood) {
    if (s.verdoofd[i] > 0) s.verdoofd[i]--;
    else if (s.heeftDoel) {
      let ax = s.laatsteX - x, az = s.laatsteZ - z;
      const pd = Math.hypot(ax, az);
      if (s.veldTimer[i] > 0) s.veldTimer[i]--;
      nabij = pd < S.nabij && Math.abs(s.laatsteY - y) < 1.6 && s.veldTimer[i] === 0;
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
  let mx = ux * sp + s.vx[i], mz = uz * sp + s.vz[i];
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
      if (s.sleutel[i] !== sl) { s.sleutel[i] = sl; s.teller[i] = 0; s.duur[i] = Math.round(rnd(S.sloopTijd)); }
      else if (++s.teller[i] >= s.duur[i]) {
        if (s.kind[w.blocks[sl]] === 1) {
          const e = s.nPool < s.pool.length ? s.pool[s.nPool++] : [0, 0, 0, 0];
          e[0] = cx; e[1] = cy; e[2] = cz; e[3] = 0;
          uit.push(e);
        }
        s.teller[i] = 0;   // wacht tot de wijziging door is; daarna is de cel leeg en gaat de zombie door
        s.duur[i] = Math.round(rnd(S.sloopTijd));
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

  // 5. Beeld: kijkrichting, loopanimatie, rood oplichten en omvallen.
  const k = s.k;
  k.px[i] = k.x[i]; k.py[i] = k.y[i]; k.pz[i] = k.z[i];
  if (loopt) {
    const doel = Math.atan2(uz, ux);
    let dh = doel - k.hoek[i];
    dh -= Math.round(dh / 6.2832) * 6.2832;
    k.hoek[i] += dh * (1 / S.ververs * 3);
  }
  k.tempo[i] = !dood && gedaan > sp * 0.35 ? S.loopTempo : 0;
  if (s.flits[i] > 0) s.flits[i]--;
  if (dood) {
    const t = Math.min(1, s.dood[i]++ / S.omval);
    k.rood[i] = 1;
    k.rol[i] = s.rolRichting[i] * 1.5708 * t * t * (3 - 2 * t);
  } else { k.rood[i] = s.flits[i] / S.flits; k.rol[i] = 0; }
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

function aanval(s, i, p) {
  if (s.wacht[i] > 0 || s.dood[i] > 0 || s.verdoofd[i] > 0) return;
  const dx = p.pos.x - s.x[i], dz = p.pos.z - s.z[i];
  if (Math.abs(dx) > S.aanvalBereik || Math.abs(dz) > S.aanvalBereik) return;
  if (p.pos.y > s.y[i] + S.hoog || p.pos.y + 1.8 < s.y[i]) return;
  const taken = p.damage(S.schade, 'zombies');
  s.wacht[i] = S.aanvalWacht;
  if (taken > 0) {
    const d = Math.hypot(dx, dz) || 1;
    p.knockback(dx / d * S.duw, S.duwOmhoog, dz / d * S.duw);
  }
}

// De speler slaat zombie i.
function klap(ctx, s, i) {
  if (i < 0 || i >= s.n || s.dood[i] > 0) return;
  const p = ctx.player();
  let dx = s.x[i] - p.pos.x, dz = s.z[i] - p.pos.z;
  const d = Math.hypot(dx, dz) || 1;
  dx /= d; dz /= d;
  s.vx[i] = dx * S.klapDuw; s.vz[i] = dz * S.klapDuw; s.vy[i] = S.klapOmhoog; s.grond[i] = 0;
  s.flits[i] = S.flits; s.verdoofd[i] = S.verdoofd; s.sleutel[i] = -1;
  if (--s.hp[i] <= 0) {   // omvallen; het rookwolkje komt pas als hij ligt (zie verwijderOnder)
    s.dood[i] = 1; s.rolRichting[i] = Math.random() < 0.5 ? -1 : 1;
    s.verslagen++;
  }
}

// Zombie i weg (de laatste neemt zijn plek in).
function haal(s, i) {
  const l = --s.n;
  if (i !== l) for (const a of s.lijst) a[i] = a[l];
}

// Verdwijnen: de doodsanimatie is af (rookwolkje) of de zombie viel uit de wereld.
function verwijderOnder(s, ctx) {
  const fx = ctx.effecten;
  let levend = 0;
  for (let i = s.n - 1; i >= 0; i--) {
    if (s.dood[i] >= S.doodDuur) {
      fx?.stofwolk?.(s.x[i], s.y[i] + 0.5, s.z[i], 0, 0);
      fx?.stofwolk?.(s.x[i], s.y[i] + 0.9, s.z[i], 0, 0);
      haal(s, i);
    } else if (s.y[i] < -8) haal(s, i);
  }
  for (let i = 0; i < s.n; i++) if (s.dood[i] === 0) levend++;
  s.levend = levend;
}

function zetBeeld(s) {
  const k = s.k, n = s.n;
  for (let i = 0; i < n; i++) {
    k.x[i] = s.x[i]; k.z[i] = s.z[i];
    k.y[i] = s.y[i] + (k.rol[i] !== 0 ? Math.abs(Math.sin(k.rol[i])) * 0.5 : 0);   // liggend: niet in de grond
  }
  k.n = n;
}
