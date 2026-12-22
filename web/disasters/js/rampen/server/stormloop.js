// Stormloop, server-deel (plan-rampen-server.md): ritme, waarschuwing, de kudde (route en plek) en het slopen. Zonder
// Three.js: draait op de server en in de oefenmodus in de browser. Uitleg van de ramp zelf: ../stormloop.js.
// Berichten naar de browsers (sctx.zend):
//   { w: [richting, y0, ticks] }     waarschuwing begint (richting = index in RICHT, ticks = tot de kudde loopt)
//   { k: { d, y, a, n, s: [soort], q: [dwars], r: [achter], h: [hoogte] } }   de kudde loopt: een keer de route en de
//                                    plekken over de breedte. De voorkant is bij a (blokken, begint op -startVoor) en loopt 0,6 blok per
//                                    tick: de browser rekent de plek van elk dier zelf (voorspelbaar, geen berichten per tick)
//   { knal: [x, y, z, …] }          explosies van de TNT-golf (beeld; alleen dicht bij een speler)
//   { einde: 1 }                     de kudde is weg
// toestand() geeft hetzelfde bericht (w of k, met de huidige a) aan wie later binnenkomt.
// Een paar gesloopte blokken (±2,5%, hooguit 3 per wijziging) worden vooruit weggeslingerd en landen verderop als echt
// blok (js/valblokken.js, gooi()).

import { bereik, EXPLOSIE } from '../../explosie.js';
import { valEnkele, valAantal } from '../../valblokken.js';
import { intensiteit } from '../../intensiteit.js';

export const id = 'stormloop';

export const STORMLOOP = {
  eersteWacht: 2,           // s na de start tot de eerste waarschuwing
  tussen: [18, 22],         // s van het begin van de ene waarschuwing tot de volgende
  waarschuwing: 3,          // s
  snelheid: 0.6,            // blokken per tick (12 blok/s)
  startVoor: 3,             // blokken buiten de map waar de voorkant begint
  afstand: 1.5,             // blokken tussen de dieren over de breedte
  verspring: 1.5,           // de voorkant van een dier ligt 0-1,5 blok achter de voorste lijn
  kans: [0.4, 0.3, 0.3],    // koe, varken, schaap
  tempo: 14, schaalVar: 0.05, hup: 0.12,
  onder: 2,                 // blokken onder y0 die meedoen (y0 − 2 …)
  boven: 2,                 // blokken boven y0 die meedoen (… y0 + 2); samen 5 hoog
  perPlek: 3,               // dieren per plek over de breedte; elk op een willekeurige hoogte in de 5 lagen
  // Slopen als een TNT-golf: per lijn een paar kleine explosies op blokken in de 5 lagen.
  vallen: 0.025, vallenMax: 3,   // deel van de gesloopte blokken dat als echt blok vooruit weggeslingerd wordt (js/valblokken.js)
  knal: 3.4,                // straal van elke explosie (TNT is 4)
  knalPerStrook: 4,         // explosies per lijn per strook van 16 kolommen
  knalPogingen: 8,          // proberen een blok in de band te vinden voor het middelpunt
  knalBereik: 40,           // alleen explosies binnen zoveel blokken van een speler naar de browser
  knalMax: 6,               // hooguit zoveel explosies per bericht (beeld)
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
  bordNa: 1,                // s dat de bordjes nog blijven staan nadat de kudde voorbij is (15 dec 2026)
  stofSnelheid: 2,
  // Gedreun: [afstand, sterkte], verder weg schudMin
  schud: [[8, 1.3], [20, 0.6], [40, 0.25]], schudMin: 0.1,
  wolken: 6, wolkenDichtbij: 20, wolkenAchter: 6, wolkSnelheid: 4,
  melding: 3,
};

const S = STORMLOOP;
// Richtingen: +x, -x, +z, -z. as 0 = langs x, 1 = langs z; tekens.
// Een paar gesloopte blokken vooruit wegslingeren (in de looprichting, omhoog): ze landen verderop als echt blok.
// Vóór ctx.change aanroepen (de blokken staan dan nog).
function gooi(ctx, s, lijst) {
  const d = s.dir, rnd = ctx.random;
  valEnkele(ctx, lijst, valAantal(ctx, lijst.length, S.vallen, S.vallenMax), () => [
    d.dx * (0.3 + rnd() * 0.3) + (rnd() - 0.5) * 0.15, 0.25 + rnd() * 0.25, d.dz * (0.3 + rnd() * 0.3) + (rnd() - 0.5) * 0.15]);
}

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
      // Hoe ver een explosie in dit materiaal komt (× de straal); 0 = lucht, vloeistof of onbreekbaar.
      s.bereik = Float32Array.from(w.info, b => b.air || b.material?.vloeibaar ? 0 : bereik(b.material?.sterkte) || 0);
      const maxL = Math.max(sx, sz) + 8, maxN = 256;
      s.dwars = new Float32Array(maxN);
      s.achter = new Float32Array(maxN);
      s.soort = new Uint8Array(maxN);
      s.dy = new Float32Array(maxN);      // hoogte van elk dier t.o.v. y0 (de 5 lagen)
      s.n = 0;
      const maxStroken = Math.ceil(Math.max(sx, sz) / S.strook);
      s.sLijn = Array.from({ length: maxStroken }, () => new Uint16Array(maxL));
      s.sN = new Int32Array(maxStroken);
      s.sEerste = new Int32Array(maxStroken);
      const perWijz = S.strook * S.maxLijnenPerWijziging * (S.onder + S.boven + 2);
      s.pool = Array.from({ length: perWijz }, () => [0, 0, 0, 0]);
      s.nPool = 0;
      s.uit = [];
      s.centers = new Int32Array(S.knalPerStrook * 3);   // middelpunten van de explosies van deze wijziging
      s.knalLijst = [];                                   // dezelfde punten, voor het beeldbericht
      s.gezien = new Set();                               // blokken van deze wijziging (geen dubbele)
      s.fase = 'wacht';          // wacht, waarschuwing, loop, uitrollen
      s.tikken = 0;
      s.volgende = Math.round(S.eersteWacht * ctx.tps);
      s.dirNr = 0; s.dir = RICHT[0]; s.y0 = 1; s.a = 0; s.lijnen = 0; s.L = 0; s.W = 0; s.nStroken = 0;
      s.loopStart = 0;
      s.verwijderd = 0; s.wijzigingen = 0;   // tellers, voor tests
    },

    // Laatste 20 s van het spel (golven.js, eindfase): heftiger. 15 dec 2026.
    eindfase(ctx, s) {   // kuddes 2× zo snel achter elkaar; wacht er een, dan komt die binnen 2 s
      s.eind = true;
      if (s.fase === 'wacht') s.volgende = Math.min(s.volgende, s.tikken + 2 * ctx.tps);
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
      // Wachtende stroken in één keer slopen (per strook een eigen lijst: verzamel() maakt de lijst leeg).
      if (s.fase === 'loop' || s.fase === 'uitrollen') {
        const w = ctx.world, totaal = [];
        s.knalLijst.length = 0;
        for (let i = 0; i < s.sN.length; i++) {
          if (!s.sN[i]) continue;
          const uit = [];
          verzamel(s, w, i, s.sN[i], uit, true, ctx.random);
          for (const e of uit) totaal.push(e);
        }
        if (totaal.length) {
          stuurKnal(ctx, s);
          gooi(ctx, s, totaal);
          s.verwijderd += totaal.length; s.wijzigingen++;
          ctx.change(totaal, { settle: S.bezinken });
        }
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
  s.volgende = s.tikken + Math.round(rnd(ctx, S.tussen) * ctx.tps / (s.eind ? 2 : 1) / intensiteit(ctx));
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
  const n = s.n, so = new Array(n), q = new Array(n), r = new Array(n), h = new Array(n);
  for (let i = 0; i < n; i++) { so[i] = s.soort[i]; q[i] = rond(s.dwars[i]); r[i] = rond(s.achter[i]); h[i] = rond(s.dy[i]); }
  return { k: { d: s.dirNr, y: s.y0, a: rond(s.a), n, s: so, q, r, h } };
}

function beginLoop(ctx, s) {
  const [sx, , sz] = ctx.world.size, d = s.dir;
  const L = d.as === 0 ? sx : sz, W = d.as === 0 ? sz : sx;
  s.L = L; s.W = W;
  s.a = -S.startVoor; s.lijnen = 0;
  s.nStroken = Math.ceil(W / S.strook);
  s.sN.fill(0);
  let n = 0;
  for (let c = S.afstand / 2; c < W && n + S.perPlek <= 256; c += S.afstand) {
    for (let q = 0; q < S.perPlek; q++) {
      const r = ctx.random();
      s.soort[n] = r < S.kans[0] ? 0 : r < S.kans[0] + S.kans[1] ? 1 : 2;
      s.dwars[n] = Math.max(0.3, Math.min(W - 0.3, c + (ctx.random() * 2 - 1) * S.afstand * 0.5));
      s.achter[n] = ctx.random() * S.verspring;
      s.dy[n] = -S.onder + ctx.random() * (S.onder + S.boven);   // overal en nergens in de 5 lagen
      n++;
    }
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
  s.knalLijst.length = 0;
  verzamel(s, ctx.world, beste, n, uit, false, ctx.random);
  // De afgehandelde lijnen verdwijnen uit de wachtrij.
  const rij = s.sLijn[beste], over = s.sN[beste] - n;
  if (over > 0) rij.copyWithin(0, n, n + over);
  s.sN[beste] = over;
  s.sEerste[beste] = tik;
  if (uit.length) {
    stuurKnal(ctx, s);
    gooi(ctx, s, uit);
    s.verwijderd += uit.length;
    s.wijzigingen++;
    ctx.change(uit, { settle: S.bezinken });
  }
  return rest || over > 0;
}

// Vult `uit` met de te slopen cellen van de eerste n lijnen van een strook, als een TNT-golf: per lijn een paar
// explosiepunten op blokken in de 5 hoge band (y0 − onder … y0 + boven), en elk blok binnen de straal van zo'n
// explosie gaat weg (met een rafelige rand, zoals een echte explosie). De dieren vullen die band, dus je ziet de
// gaten ontstaan waar ze langskomen. Een plant bovenop gaat mee als de bovenste laag van die kolom weg is.
function verzamel(s, w, strook, n, uit, nieuw, rnd) {
  uit.length = 0;
  const [sx, sy, sz] = w.size, d = s.dir, blocks = w.blocks, mag = s.mag, plant = s.plant, bereikT = s.bereik;
  const lo = strook * S.strook, hi = Math.min(s.W, lo + S.strook), rij = s.sLijn[strook];
  const y0 = s.y0, yMin = Math.max(0, y0 - S.onder), yTop = Math.min(sy - 1, y0 + S.boven);
  const centers = s.centers, gezien = s.gezien;
  gezien.clear();
  for (let j = 0; j < n; j++) {
    const cel = rij[j];
    // Een paar explosiepunten, elk op een blok dat weg mag (anders ontploft hij in de lucht).
    let nc = 0;
    for (let q = 0; q < S.knalPerStrook; q++) {
      for (let poging = 0; poging < S.knalPogingen; poging++) {
        const dw = lo + Math.floor(rnd() * Math.max(1, hi - lo));
        const x = d.as === 0 ? cel : dw, z = d.as === 0 ? dw : cel;
        if (x < 0 || z < 0 || x >= sx || z >= sz) continue;
        const y = yMin + Math.floor(rnd() * (yTop - yMin + 1));
        if (!mag[blocks[(y * sz + z) * sx + x]]) continue;
        centers[nc++] = x; centers[nc++] = y; centers[nc++] = z;
        s.knalLijst.push(x, y, z);
        break;
      }
    }
    if (!nc) continue;
    for (let dw = lo; dw < hi; dw++) {
      const x = d.as === 0 ? cel : dw, z = d.as === 0 ? dw : cel;
      if (x < 0 || z < 0 || x >= sx || z >= sz) continue;
      let topWeg = false;
      for (let y = yMin; y <= yTop; y++) {
        const i = (y * sz + z) * sx + x, b = blocks[i];
        if (!mag[b]) continue;
        const lim = S.knal * bereikT[b];
        if (!lim) continue;
        const rr = lim * (1 - EXPLOSIE.rafel * rnd());
        let weg = false;
        for (let k = 0; k < nc; k += 3) {
          const dx = x - centers[k], dy = y - centers[k + 1], dz = z - centers[k + 2];
          if (dx * dx + dy * dy + dz * dz <= rr * rr) { weg = true; break; }
        }
        if (!weg || gezien.has(i)) continue;
        gezien.add(i);
        zet(s, uit, x, y, z, nieuw);
        if (y === yTop) topWeg = true;
      }
      if (topWeg && yTop + 1 < sy && plant[blocks[((yTop + 1) * sz + z) * sx + x]]) zet(s, uit, x, yTop + 1, z, nieuw);
    }
  }
}

// Explosies voor het beeld: alleen de punten dicht bij een speler (verder zie je ze toch niet) en hooguit `knalMax`.
function stuurKnal(ctx, s) {
  const l = s.knalLijst;
  if (!l.length) return;
  const spelers = ctx.spelers();
  if (!spelers.length) return;
  const uit = [];
  for (let k = 0; k < l.length && uit.length < S.knalMax * 3; k += 3) {
    const x = l[k], y = l[k + 1], z = l[k + 2];
    for (const p of spelers) {
      if (Math.abs(p.pos.x - x) <= S.knalBereik && Math.abs(p.pos.z - z) <= S.knalBereik && Math.abs(p.pos.y - y) <= S.knalBereik) {
        uit.push(x, y, z); break;
      }
    }
  }
  if (uit.length) ctx.zend({ knal: uit });
}

function zet(s, uit, x, y, z, nieuw) {
  let e;
  if (!nieuw && s.nPool < s.pool.length) e = s.pool[s.nPool++]; else e = [0, 0, 0, 0];
  e[0] = x; e[1] = y; e[2] = z; e[3] = 0;
  uit.push(e);
}
