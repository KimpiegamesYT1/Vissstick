// Stormloop (#9), zoals bij Hypixel (Stampede): "A stampede of animals will come barreling through the map at high speed! ...
// Approximately every 20 seconds red dust and barrier particles will appear around the y-level the stampede will be at.
// After a short time, a line of animals spanning the width of the map travel horizontally across it, breaking blocks in their
// path and launching players ahead of them. Persistent." Zie docs/disasters/plan-stormloop.md.
// - Ritme: 2 s na de start de eerste waarschuwing (3 s), dan loopt de kudde (±10 s over de map). De volgende waarschuwing
//   begint 18-22 s na de vorige, nooit terwijl er nog een kudde loopt.
// - Richting: +x, -x, +z of -z; de rij beslaat de volle breedte. Hoogte y0: 50% de voeten van de speler, anders een plek waar je kunt staan.
// - Slopen: elke lijn die de voorkant passeert (y0 en y0 + 1, plus een plant erboven) wordt bij een strook van `strook` kolommen
//   gezet; per tick gaat hooguit één strook in één ctx.change (een wijziging kost vast ±3,5 ms, plus het licht).
// - Speler: weggeslingerd in de looprichting als de voorkant hem passeert (knockback, 1 s immuun); 2 hartjes alleen bij de
//   eerste treffer van een kudde (wie vooruit vliegt en weer wordt ingehaald, wordt alleen nog weggeslingerd).
// - Overal te merken: waarschuwingsstof en bordjes rond de speler, gedreun in stappen naar afstand, stofwolken achter de voorkant.
// - Het beeld: ctx.wezens.zet('stormloop', k) met k = het kudde-object (vooraf gemaakt, hergebruikt), null bij het einde.
// - Geen allocaties in het gewone pad: typed arrays en vooraf gemaakte lijsten.

export const STORMLOOP = {
  eersteWacht: 2,           // s na de start tot de eerste waarschuwing
  tussen: [18, 22],         // s van het begin van de ene waarschuwing tot de volgende
  waarschuwing: 3,          // s
  snelheid: 0.6,            // blokken per tick (12 blok/s)
  startVoor: 3,             // blokken buiten de map waar de voorkant begint
  afstand: 1.5,             // blokken tussen de dieren over de breedte
  verspring: 1.5,           // de voorkant van een dier ligt 0-1,5 blok achter de voorste lijn
  zijwaarts: 0.3,           // willekeurige verschuiving over de breedte
  kans: [0.4, 0.3, 0.3],    // koe, varken, schaap
  tempo: 14, schaalVar: 0.05, hup: 0.12,
  hoogte: 2,                // blokken die gesloopt worden (y0 en y0 + 1)
  kiesSpeler: 0.5,          // kans dat y0 de voeten van de speler is
  kiesPogingen: 20,
  // Slopen in stroken
  strook: 16,               // kolommen breed
  minLijnen: 4,             // een strook gaat pas met zoveel lijnen (verderop van de speler)
  minLijnenDichtbij: 1,     // en met zoveel lijnen binnen `dichtbij` van de speler
  dichtbij: 32, voorrangDichtbij: 4,
  maxWacht: 8,              // een strook wacht hooguit zoveel lijnen (dan gaat hij zeker voor)
  maxLijnenPerWijziging: 12,
  bezinken: 20,
  brokken: 6,
  // Speler
  duw: 1.2, duwOmhoog: 0.7, schade: 4, immuun: 1,
  treffer: 0.5,             // marge (blokken) langs de looprichting bij het passeren
  laag: [-0.5, 1.8],        // t.o.v. y0: het lijf raakt deze laag
  doodTijd: 8,              // s na een treffer dat val/void op de Stormloop komt
  // Waarschuwing
  stofStraal: 24, stofPerTick: 30, stofRand: 6,
  bordRaster: 6, bordStraal: 24,
  stofSnelheid: 2,
  // Gedreun: [afstand, sterkte], verder weg schudMin
  schud: [[8, 1.3], [20, 0.6], [40, 0.25]], schudMin: 0.1,
  wolken: 6, wolkenDichtbij: 20, wolkenAchter: 6, wolkSnelheid: 4,
  melding: 3,
};

const S = STORMLOOP;
// Richtingen: +x, -x, +z, -z. as 0 = langs x, 1 = langs z; tekens.
const RICHT = [
  { as: 0, tek: 1, dx: 1, dz: 0, hoek: 0, naam: 'oosten' },
  { as: 0, tek: -1, dx: -1, dz: 0, hoek: Math.PI, naam: 'westen' },
  { as: 1, tek: 1, dx: 0, dz: 1, hoek: Math.PI / 2, naam: 'zuiden' },
  { as: 1, tek: -1, dx: 0, dz: -1, hoek: -Math.PI / 2, naam: 'noorden' },
];
const PIJL = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
const WOORD = ['vooruit', 'rechtsvoor', 'rechts', 'rechtsachter', 'achter', 'linksachter', 'links', 'linksvoor'];
const rnd = ([a, b]) => a + Math.random() * (b - a);

export function stormloop() {
  return {
    id: 'stormloop',
    naam: 'Stormloop',
    soort: 'primair',
    kleur: 'oranje',
    tekst: 'Een kudde dieren stormt over de map!',

    start(ctx, s) {
      const w = ctx.world, [sx, , sz] = w.size;
      s.mag = Uint8Array.from(w.info, b => {
        const st = b.material?.sterkte;
        return !b.air && !b.material?.vloeibaar && st > 0 && st !== Infinity ? 1 : 0;
      });
      s.plant = Uint8Array.from(w.info, b => b.plant ? 1 : 0);
      const maxL = Math.max(sx, sz) + 8, maxN = 128;
      // Het kudde-object voor het beeld, vooraf gemaakt.
      s.k = {
        n: 0, soort: new Uint8Array(maxN),
        x: new Float32Array(maxN), y: new Float32Array(maxN), z: new Float32Array(maxN),
        px: new Float32Array(maxN), py: new Float32Array(maxN), pz: new Float32Array(maxN),
        hoek: new Float32Array(maxN), schaal: new Float32Array(maxN), fase: new Float32Array(maxN), tempo: new Float32Array(maxN),
      };
      s.dwars = new Float32Array(maxN);   // plek over de breedte
      s.achter = new Float32Array(maxN);  // hoever het dier achter de voorkant loopt
      const maxStroken = Math.ceil(Math.max(sx, sz) / S.strook);
      s.sLijn = Array.from({ length: maxStroken }, () => new Uint16Array(maxL));
      s.sN = new Int32Array(maxStroken);
      s.sEerste = new Int32Array(maxStroken);
      s.sKlaar = new Int32Array(maxStroken);     // aantal lijnen waar de voorkant al langs is, per strook geteld in s.sN
      const perWijz = S.strook * S.maxLijnenPerWijziging * (S.hoogte + 1);
      s.pool = Array.from({ length: perWijz }, () => [0, 0, 0, 0]);
      s.nPool = 0;
      s.uit = [];
      s.brokLijst = Array.from({ length: S.brokken }, () => null);
      s.bordGezet = new Uint8Array(Math.ceil(sx / S.bordRaster + 2) * Math.ceil(sz / S.bordRaster + 2));
      s.fase = 'wacht';          // wacht, waarschuwing, loop, uitrollen
      s.tikken = 0;
      s.volgende = Math.round(S.eersteWacht * ctx.tps);
      s.dir = RICHT[0]; s.y0 = 1; s.a = 0; s.pa = 0; s.lijnen = 0;
      s.loopStart = 0; s.nPlanning = 0;
      s.immuunTot = -1; s.laatsteTreffer = -1e9;
      s.verwijderd = 0; s.wijzigingen = 0;   // tellers, voor tests
      s.gemeld = false;
    },

    tick(ctx, s) {
      s.tikken++;
      const p = ctx.player();
      const levend = p && !p.dead;
      if (s.fase === 'wacht') {
        if (s.tikken >= s.volgende) beginWaarschuwing(ctx, s, p);
      } else if (s.fase === 'waarschuwing') {
        waarschuwen(ctx, s, p, levend);
        if (s.tikken >= s.loopStart) beginLoop(ctx, s);
      } else if (s.fase === 'loop') {
        loop(ctx, s, p, levend);
      } else if (s.fase === 'uitrollen') {
        if (!sloop(ctx, s, p, levend, true)) { s.fase = 'wacht'; }
      }
    },

    balk(ctx, s) {
      if (!s?.dir) return null;
      const p = ctx.player();
      if (s.fase === 'waarschuwing') {
        if (!p || p.dead) return [['STORMLOOP! ', 'rood'], ['Hoogte y ' + s.y0, 'wit']];
        const [pijl, woord] = relatief(p, -s.dir.dx, -s.dir.dz);
        return [['STORMLOOP! ', 'rood'], ['Hoogte y ' + s.y0, 'wit'], [' (jij: ' + Math.floor(p.pos.y) + ')', 'grijs'],
          [' · komt van ' + pijl + ' ' + woord, 'oranje']];
      }
      if (s.fase === 'loop' && p && !p.dead) {
        const af = s.pa - s.a;   // > 0: de voorkant moet je nog bereiken
        if (af < 0) return null;
        const [pijl] = relatief(p, -s.dir.dx, -s.dir.dz);
        return [['De kudde komt eraan! ', 'rood'], [pijl + ' ' + Math.round(af) + ' blokken', 'oranje']];
      }
      return null;
    },

    // Een dood door een val of de leegte kort na een treffer komt op rekening van de Stormloop.
    oorzaak(ctx, s, cause) {
      if (cause !== 'val' && cause !== 'void') return null;
      if (!s) return null;
      return s.tikken - s.laatsteTreffer <= S.doodTijd * ctx.tps ? 'stormloop' : null;
    },

    stop(ctx, s) {
      ctx.wezens?.zet?.('stormloop', null);
      if (s.k) s.k.n = 0;
      // Wachtende stroken in één keer slopen.
      if (s.fase === 'loop' || s.fase === 'uitrollen') {
        const w = ctx.world, uit = [];
        for (let i = 0; i < s.sN.length; i++) {
          if (s.sN[i] > 0) verzamel(s, w, i, s.sN[i], uit, true);
        }
        if (uit.length) { s.verwijderd += uit.length; s.wijzigingen++; ctx.change(uit, { settle: S.bezinken }); }
        s.sN.fill(0);
      }
      s.fase = 'wacht';
    },
  };
}

// Pijl en woord voor de richting (vx, vz) t.o.v. de kijkrichting van de speler (yaw: vooruit = (-sin, -cos)).
function relatief(p, vx, vz) {
  const yaw = p.invoer?.yaw;
  if (typeof yaw !== 'number') {
    const n = Math.abs(vx) > Math.abs(vz) ? (vx > 0 ? 'oosten' : 'westen') : (vz > 0 ? 'zuiden' : 'noorden');
    return ['', n];
  }
  const voor = -Math.sin(yaw) * vx - Math.cos(yaw) * vz;
  const rechts = Math.cos(yaw) * vx - Math.sin(yaw) * vz;
  const sector = (Math.round(Math.atan2(rechts, voor) / (Math.PI / 4)) + 8) % 8;
  return [PIJL[sector], WOORD[sector]];
}

// --- Waarschuwing ---

function beginWaarschuwing(ctx, s, p) {
  const w = ctx.world, [sx, sy, sz] = w.size;
  s.dir = RICHT[Math.floor(Math.random() * 4)];
  s.y0 = kiesHoogte(w, p, sx, sy, sz);
  s.fase = 'waarschuwing';
  s.loopStart = s.tikken + Math.round(S.waarschuwing * ctx.tps);
  s.volgende = s.tikken + Math.round(rnd(S.tussen) * ctx.tps);
  s.bordGezet.fill(0);
  s.gemeld = false;
  ctx.melding([['STORMLOOP! ', 'rood'], ['Een kudde dieren komt eraan op y ' + s.y0, 'wit']], S.melding);
}

function kiesHoogte(w, p, sx, sy, sz) {
  const klem = y => Math.max(1, Math.min(sy - S.hoogte - 1, y));
  const levend = p && !p.dead;
  if (levend && Math.random() < S.kiesSpeler) return klem(Math.floor(p.pos.y));
  const blocks = w.blocks, info = w.info, vast = w.isSolidFull;
  for (let k = 0; k < S.kiesPogingen; k++) {
    const x = Math.floor(Math.random() * sx), z = Math.floor(Math.random() * sz);
    const dak = w.roof[z * sx + x];
    if (dak < 2) continue;
    const y = 1 + Math.floor(Math.random() * Math.min(dak, sy - 2));
    if (info[blocks[(y * sz + z) * sx + x]].air && vast[blocks[((y - 1) * sz + z) * sx + x]]) return klem(y);
  }
  if (levend) return klem(Math.floor(p.pos.y));
  const x = Math.floor(Math.random() * sx), z = Math.floor(Math.random() * sz);
  return klem(w.roof[z * sx + x] || 1);
}

function isLucht(w, x, y, z) {
  const [sx, sy, sz] = w.size;
  if (x < 0 || y < 0 || z < 0 || x >= sx || y >= sy || z >= sz) return false;
  return w.info[w.blocks[(y * sz + z) * sx + x]].air;
}

function waarschuwen(ctx, s, p, levend) {
  const fx = ctx.effecten, w = ctx.world, [sx, , sz] = w.size, d = s.dir, y0 = s.y0;
  if (!fx) return;
  const vx = d.dx * S.stofSnelheid, vz = d.dz * S.stofSnelheid;
  if (levend) {
    const px = p.pos.x, pz = p.pos.z, R = S.stofStraal;
    // Rood stof in de laag y0 .. y0 + 2 rond de speler, alleen in luchtcellen.
    for (let k = 0; k < S.stofPerTick; k++) {
      const x = px + (Math.random() * 2 - 1) * R, z = pz + (Math.random() * 2 - 1) * R, y = y0 + Math.random() * 2;
      if (isLucht(w, Math.floor(x), Math.floor(y), Math.floor(z))) fx.stofRood?.(x, y, z, vx, vz);
    }
    // Bordjes in een raster rond de speler, één keer per rasterpunt.
    const g = S.bordRaster, gb = Math.ceil(sx / g + 2);
    const g0x = Math.ceil((px - S.bordStraal) / g), g1x = Math.floor((px + S.bordStraal) / g);
    const g0z = Math.ceil((pz - S.bordStraal) / g), g1z = Math.floor((pz + S.bordStraal) / g);
    for (let gz = g0z; gz <= g1z; gz++) for (let gx = g0x; gx <= g1x; gx++) {
      if (gx < 0 || gz < 0) continue;
      const sl = gz * gb + gx;
      if (s.bordGezet[sl]) continue;
      s.bordGezet[sl] = 1;
      const x = gx * g, z = gz * g;
      if (x >= sx || z >= sz) continue;
      if (isLucht(w, x, y0, z) && isLucht(w, x, y0 + 1, z)) fx.barriere?.(x + 0.5, y0 + 1, z + 0.5, S.waarschuwing);
    }
  }
  // Een lijn rood stof langs de startrand.
  const L = d.as === 0 ? sx : sz, W = d.as === 0 ? sz : sx;
  const rand = d.tek > 0 ? 0.5 : L - 0.5;
  for (let k = 0; k < S.stofRand; k++) {
    const dw = Math.random() * W, y = y0 + Math.random() * 2;
    if (d.as === 0) fx.stofRood?.(rand, y, dw, vx, vz); else fx.stofRood?.(dw, y, rand, vx, vz);
  }
}

// --- De kudde ---

function beginLoop(ctx, s) {
  const w = ctx.world, [sx, , sz] = w.size, d = s.dir, k = s.k;
  const L = d.as === 0 ? sx : sz, W = d.as === 0 ? sz : sx;
  s.L = L; s.W = W;
  s.a = -S.startVoor; s.aVorig = s.a; s.lijnen = 0;
  s.golfSchade = false;   // schade alleen bij de eerste treffer van een kudde, daarna alleen wegslingeren
  s.nStroken = Math.ceil(W / S.strook);
  s.sN.fill(0);
  let n = 0;
  for (let c = S.afstand / 2; c < W && n < 128; c += S.afstand) {
    const r = Math.random();
    k.soort[n] = r < S.kans[0] ? 0 : r < S.kans[0] + S.kans[1] ? 1 : 2;
    s.dwars[n] = Math.max(0.3, Math.min(W - 0.3, c + (Math.random() * 2 - 1) * S.zijwaarts));
    s.achter[n] = Math.random() * S.verspring;
    k.hoek[n] = d.hoek;
    k.schaal[n] = 1 + (Math.random() * 2 - 1) * S.schaalVar;
    k.fase[n] = Math.random() * 6.2832;
    k.tempo[n] = S.tempo * (0.9 + Math.random() * 0.2);
    n++;
  }
  k.n = n;
  zetDieren(s, k, true);
  ctx.wezens?.zet?.('stormloop', k);
  s.fase = 'loop';
  s.gemeld = false;
}

// Zet de plek van elk dier. Bij `eerst` ook de vorige plek (px, py, pz) gelijk.
function zetDieren(s, k, eerst) {
  const d = s.dir, L = s.L, y0 = s.y0, t = s.tikken;
  for (let i = 0; i < k.n; i++) {
    if (!eerst) { k.px[i] = k.x[i]; k.py[i] = k.y[i]; k.pz[i] = k.z[i]; }
    const a = s.a - s.achter[i], langs = d.tek > 0 ? a : L - a, dw = s.dwars[i];
    const x = d.as === 0 ? langs : dw, z = d.as === 0 ? dw : langs;
    const y = s.y0 + S.hup * Math.abs(Math.sin(t * 0.5 + k.fase[i]));
    k.x[i] = x; k.y[i] = y; k.z[i] = z;
    if (eerst) { k.px[i] = x; k.py[i] = y; k.pz[i] = z; }
  }
}

function loop(ctx, s, p, levend) {
  const k = s.k, d = s.dir, fx = ctx.effecten;
  s.aVorig = s.a;
  s.a += S.snelheid;
  zetDieren(s, k, false);

  // Lijnen die de voorkant nu passeert: in de wachtrij van elke strook.
  while (s.lijnen < s.L && s.a >= s.lijnen + 0.5) {
    const cel = d.tek > 0 ? s.lijnen : s.L - 1 - s.lijnen;
    for (let i = 0; i < s.nStroken; i++) {
      if (s.sN[i] === 0) s.sEerste[i] = s.tikken;
      s.sLijn[i][s.sN[i]++] = cel;
    }
    s.lijnen++;
  }

  // Speler: positie langs de looprichting.
  if (levend) {
    const langs = d.as === 0 ? p.pos.x : p.pos.z;
    s.pa = d.tek > 0 ? langs : s.L - langs;
    gedreun(s, p, fx);
    raak(ctx, s, p);
  }
  stof(s, p, levend, fx, ctx.world);
  sloop(ctx, s, p, levend, false);

  if (s.a - S.verspring > s.L + S.startVoor) {
    ctx.wezens?.zet?.('stormloop', null);
    k.n = 0;
    s.fase = 'uitrollen';
  }
}

// Gedreun naar de afstand tot de voorkant (in stappen).
function gedreun(s, p, fx) {
  if (!fx) return;
  const d = Math.hypot(s.pa - s.a, p.pos.y - s.y0);
  let q = S.schudMin;
  for (let i = 0; i < S.schud.length; i++) if (d <= S.schud[i][0]) { q = S.schud[i][1]; break; }
  fx.schud = Math.max(fx.schud, q);
}

function raak(ctx, s, p) {
  if (s.tikken < s.immuunTot) return;
  if (s.pa < s.aVorig - S.treffer || s.pa > s.a + S.treffer) return;
  const y = p.pos.y;
  if (y + 1.8 < s.y0 + S.laag[0] || y > s.y0 + S.laag[1]) return;
  const d = s.dir;
  p.knockback(d.dx * S.duw, S.duwOmhoog, d.dz * S.duw);
  if (!s.golfSchade) { p.damage(S.schade, 'stormloop'); s.golfSchade = true; }
  s.laatsteTreffer = s.tikken;
  s.immuunTot = s.tikken + S.immuun * ctx.tps;
}

// Stofwolken achter de voorkant, de helft binnen `wolkenDichtbij` van de speler.
function stof(s, p, levend, fx, w) {
  if (!fx?.stofwolk) return;
  const d = s.dir, vx = d.dx * S.wolkSnelheid, vz = d.dz * S.wolkSnelheid;
  for (let i = 0; i < S.wolken; i++) {
    const a = s.a - 1 - Math.random() * S.wolkenAchter, langs = d.tek > 0 ? a : s.L - a;
    if (langs < 0 || langs >= s.L) continue;
    let dw;
    if (levend && (i & 1)) {
      const pw = d.as === 0 ? p.pos.z : p.pos.x;
      dw = pw + (Math.random() * 2 - 1) * S.wolkenDichtbij;
      if (dw < 0 || dw >= s.W) continue;
    } else dw = Math.random() * s.W;
    const x = d.as === 0 ? langs : dw, z = d.as === 0 ? dw : langs, y = s.y0 + 0.3 + Math.random() * 1.2;
    if (levend && (i & 1) && Math.hypot(x - p.pos.x, z - p.pos.z) > S.wolkenDichtbij) continue;
    fx.stofwolk(x, y, z, vx, vz);
  }
}

// --- Slopen in stroken ---

// Kiest hooguit één strook en slooopt die. `alles`: geen minimum aan lijnen (na de laatste lijn). Geeft true als er nog iets wacht.
function sloop(ctx, s, p, levend, alles) {
  let beste = -1, score = -1;
  const d = s.dir, tik = s.tikken, W = s.W;
  let rest = false;
  for (let i = 0; i < s.nStroken; i++) {
    const n = s.sN[i];
    if (!n) continue;
    rest = true;
    let dicht = false;
    if (levend) {
      const lo = i * S.strook, hi = Math.min(W, lo + S.strook);
      const pw = d.as === 0 ? p.pos.z : p.pos.x;
      const dw = pw < lo ? lo - pw : pw > hi ? pw - hi : 0;
      dicht = Math.hypot(dw, s.pa - s.a) <= S.dichtbij;
    }
    const zeker = n >= S.maxWacht;
    if (!(alles || zeker || n >= S.minLijnen || (dicht && n >= S.minLijnenDichtbij))) continue;
    const sc = (tik - s.sEerste[i] + 1) * (dicht ? S.voorrangDichtbij : 1) + (zeker ? 1e6 : 0);
    if (sc > score) { score = sc; beste = i; }
  }
  if (beste < 0) return rest;
  const n = Math.min(s.sN[beste], S.maxLijnenPerWijziging);
  const uit = s.uit;
  s.nPool = 0;
  verzamel(s, ctx.world, beste, n, uit, false);
  // De afgehandelde lijnen verdwijnen uit de wachtrij.
  const rij = s.sLijn[beste], over = s.sN[beste] - n;
  if (over > 0) rij.copyWithin(0, n, n + over);
  s.sN[beste] = over;
  s.sEerste[beste] = tik;
  if (uit.length) {
    ctx.effecten && brokjes(ctx, s, uit);
    s.verwijderd += uit.length;
    s.wijzigingen++;
    ctx.change(uit, { settle: S.bezinken });
  }
  return rest || over > 0;
}

// Vult `uit` met de te slopen cellen van de eerste n lijnen van een strook.
function verzamel(s, w, strook, n, uit, nieuw) {
  uit.length = 0;
  const [sx, sy, sz] = w.size, d = s.dir, blocks = w.blocks, mag = s.mag, plant = s.plant;
  const lo = strook * S.strook, hi = Math.min(s.W, lo + S.strook), rij = s.sLijn[strook];
  const y0 = s.y0, yMax = Math.min(sy, y0 + S.hoogte);
  for (let j = 0; j < n; j++) {
    const cel = rij[j];
    for (let dw = lo; dw < hi; dw++) {
      const x = d.as === 0 ? cel : dw, z = d.as === 0 ? dw : cel;
      if (x < 0 || z < 0 || x >= sx || z >= sz) continue;
      for (let y = y0; y < yMax; y++) {
        if (mag[blocks[(y * sz + z) * sx + x]]) zet(s, uit, x, y, z, nieuw);
      }
      if (yMax < sy && plant[blocks[(yMax * sz + z) * sx + x]]) zet(s, uit, x, yMax, z, nieuw);
    }
  }
}

function zet(s, uit, x, y, z, nieuw) {
  let e;
  if (!nieuw && s.nPool < s.pool.length) e = s.pool[s.nPool++]; else e = [0, 0, 0, 0];
  e[0] = x; e[1] = y; e[2] = z; e[3] = 0;
  uit.push(e);
}

// Een paar brokstukken die in de looprichting wegvliegen (de blokken staan er nog).
function brokjes(ctx, s, uit) {
  const fx = ctx.effecten;
  if (!fx?.brokken) return;
  const d = s.dir, bl = s.brokLijst, n = Math.min(S.brokken, uit.length);
  for (let i = 0; i < n; i++) bl[i] = uit[Math.floor(Math.random() * uit.length)];
  bl.length = n;
  const e = bl[0];
  fx.brokken(e[0] + 0.5 - d.dx * 2, e[1] + 0.5, e[2] + 0.5 - d.dz * 2, 4, bl, 0);
}
