// Stormloop (#9), zoals bij Hypixel (Stampede): "A stampede of animals will come barreling through the map at high speed! ...
// Approximately every 20 seconds red dust and barrier particles will appear around the y-level the stampede will be at.
// After a short time, a line of animals spanning the width of the map travel horizontally across it, breaking blocks in their
// path and launching players ahead of them. Persistent." Zie docs/disasters/plan-stormloop.md.
// - Ritme: 2 s na de start de eerste waarschuwing (3 s), dan loopt de kudde (±10 s over de map). De volgende waarschuwing
//   begint 18-22 s na de vorige, nooit terwijl er nog een kudde loopt.
// - Richting: +x, -x, +z of -z; de kudde beslaat de volle breedte, met per plek een paar dieren op willekeurige hoogtes
//   in de 5 lagen (y0 − 2 … y0 + 2), dus geen strakke rij maar overal en nergens. Hoogte y0: 50% de voeten van de speler,
//   anders een plek waar je kunt staan.
// - Slopen: een TNT-golf. Elke lijn die de voorkant passeert krijgt per strook van `strook` kolommen een paar kleine
//   explosies op blokken in de 5 lagen; alles binnen de straal vliegt weg (rafelige rand), dus je ziet gaten ontstaan
//   waar de dieren langskomen. Per tick gaat hooguit één strook in één ctx.change (een wijziging kost vast ±3,5 ms,
//   plus het licht); de explosies dicht bij de spelers gaan als bericht naar de browser voor het beeld.
// - Speler: weggeslingerd in de looprichting als de voorkant hem passeert (knockback, 1 s immuun); 2 hartjes alleen bij de
//   eerste treffer van een kudde (wie vooruit vliegt en weer wordt ingehaald, wordt alleen nog weggeslingerd).
// - Overal te merken: waarschuwingsstof en bordjes rond de speler, gedreun in stappen naar afstand, stofwolken achter de voorkant.
// - Het beeld: ctx.wezens.zet('stormloop', k) met k = het kudde-object (vooraf gemaakt, hergebruikt), null bij het einde.
// - Geen allocaties in het gewone pad: typed arrays en vooraf gemaakte lijsten.
//
// Wat draait waar (plan-rampen-server.md): het SERVER-deel (server/stormloop.js) bepaalt het ritme, de richting, de hoogte,
// de kudde (soort en plek over de breedte van elk dier) en slooopt de blokken (sctx.change). Berichten (zie daar): w =
// waarschuwing, k = de kudde loopt (een keer de route; de voorkant gaat 0,6 blok per tick, dus de browser rekent de plek
// zelf), einde. Dit BROWSER-deel tekent (ctx.wezens, stof, bordjes, gedreun), toont de actiebalk en rekent het geraakt
// worden uit voor de eigen speler (wegslingeren, schade een keer per kudde, doodsoorzaak). Brokstukken zijn alleen beeld.

import { STORMLOOP, RICHT, maakServer } from './server/stormloop.js';
import { explosieBeeld } from '../explosie.js';

export { STORMLOOP };

const S = STORMLOOP;
const PIJL = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
const WOORD = ['vooruit', 'rechtsvoor', 'rechts', 'rechtsachter', 'achter', 'linksachter', 'links', 'linksvoor'];

export function stormloop() {
  return {
    id: 'stormloop',
    naam: 'Stormloop',
    soort: 'primair',
    kleur: 'oranje',
    tekst: 'Een kudde dieren stormt over de map!',

    server: maakServer(),

    start(ctx, s) {
      const w = ctx.world, [sx, , sz] = w.size;
      const maxN = 256;
      // Het kudde-object voor het beeld, vooraf gemaakt.
      s.k = {
        n: 0, soort: new Uint8Array(maxN),
        x: new Float32Array(maxN), y: new Float32Array(maxN), z: new Float32Array(maxN),
        px: new Float32Array(maxN), py: new Float32Array(maxN), pz: new Float32Array(maxN),
        hoek: new Float32Array(maxN), schaal: new Float32Array(maxN), fase: new Float32Array(maxN), tempo: new Float32Array(maxN),
      };
      s.dwars = new Float32Array(maxN);   // plek over de breedte
      s.achter = new Float32Array(maxN);  // hoever het dier achter de voorkant loopt
      s.dy = new Float32Array(maxN);      // hoogte t.o.v. y0 (de 5 lagen)
      s.bordGezet = new Uint8Array(Math.ceil(sx / S.bordRaster + 2) * Math.ceil(sz / S.bordRaster + 2));
      s.brokLijst = Array.from({ length: S.brokken }, () => null);
      s.brokCel = Array.from({ length: S.brokken }, () => [0, 0, 0, 0]);
      s.fase = 'wacht';          // wacht, waarschuwing, loop
      s.tikken = 0;
      s.dir = RICHT[0]; s.y0 = 1; s.a = 0; s.pa = 0; s.L = 0; s.W = 0; s.aVorig = 0;
      s.warEind = 0;
      s.immuunTot = -1; s.laatsteTreffer = -1e9;
      s.golfSchade = false;
    },

    ontvang(ctx, s, m) {
      const w = ctx.world, [sx, , sz] = w.size;
      if (m.w) {
        s.dir = RICHT[m.w[0]] || RICHT[0]; s.y0 = m.w[1];
        s.fase = 'waarschuwing';
        s.warEind = s.tikken + m.w[2];
        s.bordGezet.fill(0);
        ctx.melding([['STORMLOOP! ', 'rood'], ['Een kudde dieren komt eraan op y ' + s.y0, 'wit']], S.melding);
      } else if (m.k) {
        const q = m.k, k = s.k, d = RICHT[q.d] || RICHT[0];
        s.dir = d; s.y0 = q.y;
        s.L = d.as === 0 ? sx : sz; s.W = d.as === 0 ? sz : sx;
        s.a = q.a; s.aVorig = q.a;
        s.golfSchade = false;
        const n = Math.min(q.n, 256);
        for (let i = 0; i < n; i++) {
          k.soort[i] = q.s[i]; s.dwars[i] = q.q[i]; s.achter[i] = q.r[i]; s.dy[i] = q.h ? q.h[i] : 0;
          k.hoek[i] = d.hoek;
          k.schaal[i] = 1 + (Math.random() * 2 - 1) * S.schaalVar;
          k.fase[i] = Math.random() * 6.2832;
          k.tempo[i] = S.tempo * (0.9 + Math.random() * 0.2);
        }
        k.n = n;
        zetDieren(s, k, true);
        ctx.wezens?.zet?.('stormloop', k);
        s.fase = 'loop';
      } else if (m.knal) {
        // De TNT-golf: kleine explosies waar de kudde door de blokken gaat (alleen beeld; de blokken komen van de server).
        for (let i = 0; i < m.knal.length; i += 3) explosieBeeld(ctx, m.knal[i], m.knal[i + 1], m.knal[i + 2], S.knal);
      } else if (m.einde) {
        eind(ctx, s);
      }
    },

    tick(ctx, s) {
      s.tikken++;
      const p = ctx.player();
      const levend = p && !p.dead;
      if (s.fase === 'waarschuwing') {
        waarschuwen(ctx, s, p, levend);
      } else if (s.fase === 'loop') {
        loop(ctx, s, p, levend);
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
      eind(ctx, s);
    },
  };
}

function eind(ctx, s) {
  ctx.wezens?.zet?.('stormloop', null);
  if (s.k) s.k.n = 0;
  s.fase = 'wacht';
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
    // Rood stof in de sleepspoor (y0 − onder … y0 + boven) rond de speler, alleen in luchtcellen.
    const yLaag = S.onder + S.boven + 1;
    for (let k = 0; k < S.stofPerTick; k++) {
      const x = px + (Math.random() * 2 - 1) * R, z = pz + (Math.random() * 2 - 1) * R, y = y0 - S.onder + Math.random() * yLaag;
      if (isLucht(w, Math.floor(x), Math.floor(y), Math.floor(z))) fx.stofRood?.(x, y, z, vx, vz);
    }
    // Bordjes: per rasterpunt een stapel over de hele sleepsleuf, alleen in luchtcellen.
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
      // Hoe lang: tot de kudde hier langs is (rest van de waarschuwing + de tijd die de voorkant nodig heeft om hier te
      // komen) plus `bordNa` s. Eerst was het een vaste 3 s vanaf het neerzetten: dan waren ze weg voor de kudde er was.
      const langs = d.as === 0 ? x + 0.5 : z + 0.5, af = d.tek > 0 ? langs : (d.as === 0 ? sx : sz) - langs;
      const duur = (Math.max(0, s.warEind - s.tikken) + (af + S.startVoor) / S.snelheid) / ctx.tps + S.bordNa;
      // Bordjes in de hele sleepsleuf (y0 − onder … y0 + boven), per laag alleen waar lucht is.
      for (let y = y0 - S.onder; y <= y0 + S.boven; y++) {
        if (isLucht(w, x, y, z)) fx.barriere?.(x + 0.5, y + 0.5, z + 0.5, duur);
      }
    }
  }
  // Een lijn rood stof langs de startrand.
  const L = d.as === 0 ? sx : sz, W = d.as === 0 ? sz : sx;
  const rand = d.tek > 0 ? 0.5 : L - 0.5;
  for (let k = 0; k < S.stofRand; k++) {
    const dw = Math.random() * W, y = y0 - S.onder + Math.random() * (S.onder + S.boven + 1);
    if (d.as === 0) fx.stofRood?.(rand, y, dw, vx, vz); else fx.stofRood?.(dw, y, rand, vx, vz);
  }
}

// --- De kudde ---

// Zet de plek van elk dier. Bij `eerst` ook de vorige plek (px, py, pz) gelijk.
function zetDieren(s, k, eerst) {
  const d = s.dir, L = s.L, y0 = s.y0, t = s.tikken;
  for (let i = 0; i < k.n; i++) {
    if (!eerst) { k.px[i] = k.x[i]; k.py[i] = k.y[i]; k.pz[i] = k.z[i]; }
    const a = s.a - s.achter[i], langs = d.tek > 0 ? a : L - a, dw = s.dwars[i];
    const x = d.as === 0 ? langs : dw, z = d.as === 0 ? dw : langs;
    const y = s.y0 + s.dy[i] + S.hup * Math.abs(Math.sin(t * 0.5 + k.fase[i]));
    k.x[i] = x; k.y[i] = y; k.z[i] = z;
    if (eerst) { k.px[i] = x; k.py[i] = y; k.pz[i] = z; }
  }
}

function loop(ctx, s, p, levend) {
  const k = s.k, d = s.dir, fx = ctx.effecten;
  s.aVorig = s.a;
  s.a += S.snelheid;
  zetDieren(s, k, false);

  // Speler: positie langs de looprichting.
  if (levend) {
    const langs = d.as === 0 ? p.pos.x : p.pos.z;
    s.pa = d.tek > 0 ? langs : s.L - langs;
    gedreun(s, p, fx);
    raak(ctx, s, p);
  }
  stof(s, p, levend, fx);
  brokjes(ctx, s, p, levend);

  // De server stuurt 'einde' ook; dit is dezelfde berekening, zodat het beeld niet langer doorloopt.
  if (s.a - S.verspring > s.L + S.startVoor) eind(ctx, s);
}

// Gedreun naar de afstand tot de voorkant (in stappen).
function gedreun(s, p, fx) {
  if (!fx) return;
  const d = Math.hypot(s.pa - s.a, p.pos.y - s.y0);
  let q = S.schudMin;
  for (let i = 0; i < S.schud.length; i++) if (d <= S.schud[i][0]) { q = S.schud[i][1]; break; }
  fx.schud = Math.max(fx.schud, q);
}

// Geraakt worden: de browser rekent dit voor de eigen speler uit de kuddepositie (schade een keer per kudde).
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
function stof(s, p, levend, fx) {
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

// Brokstukken bij de voorkant, alleen beeld: de browser weet niet welke blokken de server sloopt, dus kijkt hij zelf bij de
// speler (binnen `dichtbij`) welke blokken in de sleepspoor nog staan vlak achter de voorkant; om de 4 ticks een paar.
function brokjes(ctx, s, p, levend) {
  const fx = ctx.effecten;
  if (!fx?.brokken || !levend || (s.tikken & 3)) return;
  const w = ctx.world, [sx, sy, sz] = w.size, d = s.dir, bl = s.brokLijst;
  const langs = d.tek > 0 ? s.a : s.L - s.a;
  if (langs < 0 || langs >= s.L) return;
  const pw = d.as === 0 ? p.pos.z : p.pos.x;
  let n = 0;
  for (let i = 0; i < S.brokken * 2 && n < S.brokken; i++) {
    const dw = Math.floor(pw + (Math.random() * 2 - 1) * S.dichtbij);
    if (dw < 0 || dw >= s.W) continue;
    const x = d.as === 0 ? Math.floor(langs) : dw, z = d.as === 0 ? dw : Math.floor(langs);
    const y = s.y0 - S.onder + ((Math.random() * (S.onder + S.boven + 1)) | 0);
    if (x < 0 || z < 0 || y >= sy || x >= sx || z >= sz) continue;
    const b = w.blocks[(y * sz + z) * sx + x];
    if (!b || w.info[b].air || w.info[b].material?.vloeibaar) continue;
    const e = s.brokCel[n]; e[0] = x; e[1] = y; e[2] = z; e[3] = 0;
    bl[n++] = e;
  }
  if (!n) return;
  bl.length = n;
  const e = bl[0];
  fx.brokken(e[0] + 0.5 - d.dx * 2, e[1] + 0.5, e[2] + 0.5 - d.dz * 2, 4, bl, 0);
}
