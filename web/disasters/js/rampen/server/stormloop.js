// Stormloop, server-deel (plan-rampen-server.md): ritme, waarschuwing, de kudde (route en plek) en het slopen. Zonder
// Three.js: draait op de server en in de oefenmodus in de browser. Uitleg van de ramp zelf: ../stormloop.js.
// Berichten naar de browsers (sctx.zend):
//   { w: [richting, y0, ticks] }     waarschuwing begint (richting = index in RICHT, ticks = tot de kudde loopt)
//   { k: { d, y, a, n, s: [soort], q: [dwars], r: [achter] } }   de kudde loopt: een keer de route en de plekken over de
//                                    breedte. De voorkant is bij a (blokken, begint op -startVoor) en loopt 0,6 blok per
//                                    tick: de browser rekent de plek van elk dier zelf (voorspelbaar, geen berichten per tick)
//   { einde: 1 }                     de kudde is weg
// toestand() geeft hetzelfde bericht (w of k, met de huidige a) aan wie later binnenkomt.

export const id = 'stormloop';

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
  onder: 2,                 // blokken onder y0 die meedoen (y0 − 2 …)
  boven: 2,                 // blokken boven y0 die meedoen (… y0 + 2); samen 5 hoog
  kansLaag: [0.35, 0.7, 1, 0.7, 0.35],   // kans per laag (van onder naar boven) dat een blok breekt:
                            // het midden gaat helemaal weg, de boven- en onderrand rafelen
  kiesSpeler: 0.5,          // kans dat y0 de voeten van een speler is
  kiesPogingen: 20,
  // Slopen in stroken
  strook: 16,               // kolommen breed
  minLijnen: 4,             // een strook gaat pas met zoveel lijnen (verderop van de spelers)
  minLijnenDichtbij: 1,     // en met zoveel lijnen binnen `dichtbij` van een speler
  dichtbij: 32, voorrangDichtbij: 4,
  maxWacht: 8,              // een strook wacht hooguit zoveel lijnen (dan gaat hij zeker voor)
  maxLijnenPerWijziging: 12,
  bezinken: 20,
  brokken: 6,
  // Speler (browser)
  duw: 1.2, duwOmhoog: 0.7, schade: 4, immuun: 1,
  treffer: 0.5,             // marge (blokken) langs de looprichting bij het passeren
  laag: [-0.5, 1.8],        // t.o.v. y0: het lijf raakt deze laag
  doodTijd: 8,              // s na een treffer dat val/void op de Stormloop komt
  // Waarschuwing (browser)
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
export const RICHT = [
  { as: 0, tek: 1, dx: 1, dz: 0, hoek: 0, naam: 'oosten' },
  { as: 0, tek: -1, dx: -1, dz: 0, hoek: Math.PI, naam: 'westen' },
  { as: 1, tek: 1, dx: 0, dz: 1, hoek: Math.PI / 2, naam: 'zuiden' },
  { as: 1, tek: -1, dx: 0, dz: -1, hoek: -Math.PI / 2, naam: 'noorden' },
];
const rond = x => Math.round(x * 100) / 100;

export function maakServer() {
  return {
    start(ctx, s) {
      const w = ctx.world, [sx, , sz] = w.size;
      s.mag = Uint8Array.from(w.info, b => {
        const st = b.material?.sterkte;
        return !b.air && !b.material?.vloeibaar && st > 0 && st !== Infinity ? 1 : 0;
      });
      s.plant = Uint8Array.from(w.info, b => b.plant ? 1 : 0);
      const maxL = Math.max(sx, sz) + 8, maxN = 128;
      s.dwars = new Float32Array(maxN);
      s.achter = new Float32Array(maxN);
      s.soort = new Uint8Array(maxN);
      s.n = 0;
      const maxStroken = Math.ceil(Math.max(sx, sz) / S.strook);
      s.sLijn = Array.from({ length: maxStroken }, () => new Uint16Array(maxL));
      s.sN = new Int32Array(maxStroken);
      s.sEerste = new Int32Array(maxStroken);
      const perWijz = S.strook * S.maxLijnenPerWijziging * (S.onder + S.boven + 2);
      s.pool = Array.from({ length: perWijz }, () => [0, 0, 0, 0]);
      s.nPool = 0;
      s.uit = [];
      s.fase = 'wacht';          // wacht, waarschuwing, loop, uitrollen
      s.tikken = 0;
      s.volgende = Math.round(S.eersteWacht * ctx.tps);
      s.dirNr = 0; s.dir = RICHT[0]; s.y0 = 1; s.a = 0; s.lijnen = 0; s.L = 0; s.W = 0; s.nStroken = 0;
      s.loopStart = 0;
      s.verwijderd = 0; s.wijzigingen = 0;   // tellers, voor tests
    },

    tick(ctx, s) {
      s.tikken++;
      if (s.fase === 'wacht') {
        if (s.tikken >= s.volgende) beginWaarschuwing(ctx, s);
      } else if (s.fase === 'waarschuwing') {
        if (s.tikken >= s.loopStart) beginLoop(ctx, s);
      } else if (s.fase === 'loop') {
        loop(ctx, s);
      } else if (s.fase === 'uitrollen') {
        if (!sloop(ctx, s, null, true)) s.fase = 'wacht';
      }
    },

    toestand(ctx, s) {
      if (s.fase === 'waarschuwing') return { w: [s.dirNr, s.y0, Math.max(0, s.loopStart - s.tikken)] };
      if (s.fase === 'loop') return kuddeBericht(s);
      return null;
    },

    stop(ctx, s) {
      // Wachtende stroken in één keer slopen.
      if (s.fase === 'loop' || s.fase === 'uitrollen') {
        const w = ctx.world, uit = [];
        for (let i = 0; i < s.sN.length; i++) {
          if (s.sN[i] > 0) verzamel(s, w, i, s.sN[i], uit, true, ctx.random);
        }
        if (uit.length) { s.verwijderd += uit.length; s.wijzigingen++; ctx.change(uit, { settle: S.bezinken }); }
        s.sN.fill(0);
      }
      if (s.fase !== 'wacht') ctx.zend({ einde: 1 });
      s.fase = 'wacht';
    },
  };
}

const rnd = (ctx, [a, b]) => a + ctx.random() * (b - a);

function beginWaarschuwing(ctx, s) {
  const w = ctx.world, [sx, sy, sz] = w.size;
  s.dirNr = Math.floor(ctx.random() * 4);
  s.dir = RICHT[s.dirNr];
  s.y0 = kiesHoogte(ctx, w, ctx.spelers(), sx, sy, sz);
  s.fase = 'waarschuwing';
  s.loopStart = s.tikken + Math.round(S.waarschuwing * ctx.tps);
  s.volgende = s.tikken + Math.round(rnd(ctx, S.tussen) * ctx.tps);
  ctx.zend({ w: [s.dirNr, s.y0, s.loopStart - s.tikken] });
}

function kiesHoogte(ctx, w, spelers, sx, sy, sz) {
  const klem = y => Math.max(S.onder, Math.min(sy - S.boven - 1, y));
  const speler = spelers.length ? spelers[Math.floor(ctx.random() * spelers.length)] : null;
  if (speler && ctx.random() < S.kiesSpeler) return klem(Math.floor(speler.pos.y));
  const blocks = w.blocks, info = w.info, vast = w.isSolidFull;
  for (let k = 0; k < S.kiesPogingen; k++) {
    const x = Math.floor(ctx.random() * sx), z = Math.floor(ctx.random() * sz);
    const dak = w.roof[z * sx + x];
    if (dak < 2) continue;
    const y = 1 + Math.floor(ctx.random() * Math.min(dak, sy - 2));
    if (info[blocks[(y * sz + z) * sx + x]].air && vast[blocks[((y - 1) * sz + z) * sx + x]]) return klem(y);
  }
  if (speler) return klem(Math.floor(speler.pos.y));
  const x = Math.floor(ctx.random() * sx), z = Math.floor(ctx.random() * sz);
  return klem(w.roof[z * sx + x] || 1);
}

function kuddeBericht(s) {
  const n = s.n, so = new Array(n), q = new Array(n), r = new Array(n);
  for (let i = 0; i < n; i++) { so[i] = s.soort[i]; q[i] = rond(s.dwars[i]); r[i] = rond(s.achter[i]); }
  return { k: { d: s.dirNr, y: s.y0, a: rond(s.a), n, s: so, q, r } };
}

function beginLoop(ctx, s) {
  const [sx, , sz] = ctx.world.size, d = s.dir;
  const L = d.as === 0 ? sx : sz, W = d.as === 0 ? sz : sx;
  s.L = L; s.W = W;
  s.a = -S.startVoor; s.lijnen = 0;
  s.nStroken = Math.ceil(W / S.strook);
  s.sN.fill(0);
  let n = 0;
  for (let c = S.afstand / 2; c < W && n < 128; c += S.afstand) {
    const r = ctx.random();
    s.soort[n] = r < S.kans[0] ? 0 : r < S.kans[0] + S.kans[1] ? 1 : 2;
    s.dwars[n] = Math.max(0.3, Math.min(W - 0.3, c + (ctx.random() * 2 - 1) * S.zijwaarts));
    s.achter[n] = ctx.random() * S.verspring;
    n++;
  }
  s.n = n;
  s.fase = 'loop';
  ctx.zend(kuddeBericht(s));
}

function loop(ctx, s) {
  const d = s.dir;
  s.a += S.snelheid;
  // Lijnen die de voorkant nu passeert: in de wachtrij van elke strook.
  while (s.lijnen < s.L && s.a >= s.lijnen + 0.5) {
    const cel = d.tek > 0 ? s.lijnen : s.L - 1 - s.lijnen;
    for (let i = 0; i < s.nStroken; i++) {
      if (s.sN[i] === 0) s.sEerste[i] = s.tikken;
      s.sLijn[i][s.sN[i]++] = cel;
    }
    s.lijnen++;
  }
  sloop(ctx, s, null, false);
  if (s.a - S.verspring > s.L + S.startVoor) {
    ctx.zend({ einde: 1 });
    s.n = 0;
    s.fase = 'uitrollen';
  }
}

// --- Slopen in stroken ---

// Kiest hooguit één strook en slooopt die. `alles`: geen minimum aan lijnen (na de laatste lijn). Geeft true als er nog iets wacht.
function sloop(ctx, s, _x, alles) {
  let beste = -1, score = -1;
  const d = s.dir, tik = s.tikken, W = s.W;
  let rest = false, spelers = null;
  for (let i = 0; i < s.nStroken; i++) {
    const n = s.sN[i];
    if (!n) continue;
    rest = true;
    const zeker = n >= S.maxWacht;
    const kan = alles || zeker || n >= S.minLijnen;
    if (!kan && n < S.minLijnenDichtbij) continue;
    let dicht = false;
    if (!alles && s.fase === 'loop') {
      if (!spelers) spelers = ctx.spelers();
      const lo = i * S.strook, hi = Math.min(W, lo + S.strook);
      for (let j = 0; j < spelers.length && !dicht; j++) {
        const p = spelers[j].pos;
        const pw = d.as === 0 ? p.z : p.x, langs = d.as === 0 ? p.x : p.z;
        const pa = d.tek > 0 ? langs : s.L - langs;
        const dw = pw < lo ? lo - pw : pw > hi ? pw - hi : 0;
        dicht = Math.hypot(dw, pa - s.a) <= S.dichtbij;
      }
    }
    if (!(kan || (dicht && n >= S.minLijnenDichtbij))) continue;
    const sc = (tik - s.sEerste[i] + 1) * (dicht ? S.voorrangDichtbij : 1) + (zeker ? 1e6 : 0);
    if (sc > score) { score = sc; beste = i; }
  }
  if (beste < 0) return rest;
  const n = Math.min(s.sN[beste], S.maxLijnenPerWijziging);
  const uit = s.uit;
  s.nPool = 0;
  verzamel(s, ctx.world, beste, n, uit, false, ctx.random);
  // De afgehandelde lijnen verdwijnen uit de wachtrij.
  const rij = s.sLijn[beste], over = s.sN[beste] - n;
  if (over > 0) rij.copyWithin(0, n, n + over);
  s.sN[beste] = over;
  s.sEerste[beste] = tik;
  if (uit.length) {
    s.verwijderd += uit.length;
    s.wijzigingen++;
    ctx.change(uit, { settle: S.bezinken });
  }
  return rest || over > 0;
}

// Vult `uit` met de te slopen cellen van de eerste n lijnen van een strook. De sleepspoor is `onder` + `boven` + 1
// blokken hoog rond y0; per laag breekt een kans (kansLaag), zodat de boven- en onderrand rafelen en niet elk blok
// verdwijnt. Een plant bovenop gaat mee als de bovenste laag van die kolom weg is.
function verzamel(s, w, strook, n, uit, nieuw, rnd) {
  uit.length = 0;
  const [sx, sy, sz] = w.size, d = s.dir, blocks = w.blocks, mag = s.mag, plant = s.plant;
  const lo = strook * S.strook, hi = Math.min(s.W, lo + S.strook), rij = s.sLijn[strook];
  const y0 = s.y0, yMin = Math.max(0, y0 - S.onder), yTop = y0 + S.boven, yEnd = Math.min(sy, yTop + 1);
  const kans = S.kansLaag;
  for (let j = 0; j < n; j++) {
    const cel = rij[j];
    for (let dw = lo; dw < hi; dw++) {
      const x = d.as === 0 ? cel : dw, z = d.as === 0 ? dw : cel;
      if (x < 0 || z < 0 || x >= sx || z >= sz) continue;
      let topWeg = false;
      for (let y = yMin; y < yEnd; y++) {
        const b = blocks[(y * sz + z) * sx + x];
        if (!mag[b]) continue;
        if (rnd() >= kans[y - yMin]) continue;
        zet(s, uit, x, y, z, nieuw);
        if (y === yTop) topWeg = true;
      }
      if (topWeg && yEnd < sy && plant[blocks[(yEnd * sz + z) * sx + x]]) zet(s, uit, x, yEnd, z, nieuw);
    }
  }
}

function zet(s, uit, x, y, z, nieuw) {
  let e;
  if (!nieuw && s.nPool < s.pool.length) e = s.pool[s.nPool++]; else e = [0, 0, 0, 0];
  e[0] = x; e[1] = y; e[2] = z; e[3] = 0;
  uit.push(e);
}
