// Aardbeving (Earthquake), server-deel (plan-rampen-server.md). Zonder Three.js: draait op de server en in de
// oefenmodus in de browser. Uitleg van de ramp zelf: ../earthquake.js.
// Hier: wanneer en waar de golven beginnen, de scheuren, de instortingen en het breken van blokken (alleen via
// ctx.change). Alles wat ertoe doet gebruikt ctx.random. Of een golf jou raakt, rekent de browser uit voor de eigen speler.
//
// Tijdlijn (20 ticks/s; intensiteit 1), vast vanaf de start (s.plan):
//   0 s      gerommel; de eerste golf is al aangekondigd
//   4 s      hoofdschok: golf 1 vertrekt vanaf het epicentrum, de hoofdscheur loopt twee kanten op
//   17-59 s  vijf naschokken met steeds minder rust ertussen: golf plus zijscheur, 8-13 blokken van een levende speler
//   69 s     finale: drie golven achter elkaar vanaf het epicentrum, de hoofdscheur zakt verder uit
//   ±85 s    'klaar' (de laatste golf is dan van de map af)
//   vanaf 7 s de hele tijd door instortingen bij spelers: plafond, vloer/balkon of een verzakking van de grond
// eindfase() (laatste 20 s van het spel) haalt de finale naar voren.
//
// Berichten server -> browser (sctx.zend, naar ontvang van ../earthquake.js):
//   { start: 1, x, y, z, w, duur }       epicentrum, w = ticks tot de hoofdschok, duur = ticks tot het einde
//   { g: [[nr, x, y, z, w, schade], …] } golven: ze vertrekken over w ticks (min = al onderweg) vanaf (x, z) met `golfSnelheid`.
//                                         Altijd minstens `aankondiging` ticks vooraf, dus een late boodschap verschuift de
//                                         golf voor die speler als geheel: wat je ziet, is wat je raakt.
//   { f: 1 | 2 | 4, x, y, z, d }         hoofdschok | naschok | finale begint; d = ticks tot de rust
//   { f: 3 }                             rust
//   { i: [nr, soort, w, x, y, z, …] }    instorting over w ticks; daarna per kolom het onderste blok. soort: zie SOORT
//   { v: [nr, y] }                       een laag van instorting nr (hoogte y) breekt nu af
//   { m: [kode, …] }                     barsten: kode = blokindex × 8 + 0 weg | 1..3 barst | 4 breekt nu (voeten.js),
//                                         altijd vóór ctx.change
// toestand(): alles hierboven zoals het nu is (g: lijst, i: lijst van instortingen), plus nu, f, d en het midden bx/by/bz.
//
// Zuinig: plannen gebeurt alleen bij een gebeurtenis (scheur, instorting) en zoekt alleen rond die plek; per tick lopen
// alleen de kolommen die nu barsten. Vaste grenzen: maxBlokken, maxInstortingen, maxTegelijk.

import { veranderbaar, vormen, maakKode } from '../voeten.js';
import { valLos } from '../../valblokken.js';
import { intensiteit } from '../../intensiteit.js';

export const id = 'earthquake';

export const SOORT = { plafond: 0, vloer: 1, verzakking: 2 };

export const EARTHQUAKE = {
  // Golven
  golfSnelheid: 0.6,        // blokken per tick (12 blok/s)
  golfMarge: 4,             // ticks voor en na het passeren waarin los van de grond zijn al genoeg is (sprong = ±12 ticks,
                            // dus je hebt ±1 s om te springen)
  golfRust: 12,             // ticks na een golf waarin een tweede golf je niet raakt (twee golven tegelijk is niet eerlijk)
  aankondiging: 50,         // ticks (2,5 s) dat een golf minstens vooraf bekend is
  schadeHoofd: 3, schadeGolf: 2,   // halve hartjes; negen golven niet ontwijken = 19 van de 20
  golfOp: 0.5, golfUit: 0.16,      // opgeworpen: blokken per tick omhoog en van het epicentrum af
  // Tijdlijn (ticks)
  waarschuwing: 80,
  tussen: [260, 240, 220, 200, 180],   // rust vóór elke naschok (van begin tot begin)
  tussenFinale: 200,
  finaleGolven: 3, finaleTussen: 45,
  staart: 240,              // na de laatste golf: zo lang doet hij over de langste map
  // Scheuren
  stapTijd: 5,              // ticks per blok langs de hoofdscheur (4 blok/s)
  barstTijd: 10,            // ticks per barststap van het bovenste blok (1,5 s waarschuwing)
  diepTijd: 2, kloofTijd: 1,   // dieper in dezelfde kolom gaat het sneller
  padLengte: 36,
  breedte: [[4, 2], [9, 1.5], [16, 1], [25, 0.5], [99, 0]],   // tot en met stap k: halve breedte (5, 4, 3, 2, 1 blok breed)
  diepte: 6, diepteElke: 6, // 6 diep in het midden, elke 6 stappen 1 minder: via de uiteinden loop je er weer uit
  nasLengte: [14, 20], nasDiepte: 4, nasStapTijd: 3,
  nasAfstand: [8, 13], nasVrij: 5,   // zo ver van een speler begint een naschok; nooit dichter dan nasVrij bij iemand
  // Instortingen
  instortVanaf: 140, instortTussen: [70, 110],   // ticks; gedeeld door √spelers (hooguit 2) en de intensiteit
  instortTijd: 15,          // ticks per barststap (2,25 s waarschuwing)
  instortStraal: [1.4, 2.3],
  instortSchade: 5, instortRand: 0.8,   // geraakt als je kader binnen de rand (blokken rond een vallend blok) staat
  maxInstortingen: 36, maxTegelijk: 5,
  // Grenzen
  maxBlokken: 1800,         // meer blokken haalt de ramp nooit weg
  vrijStraal: 9, vrijCellen: 16,   // na een scheur of instorting houdt iedereen minstens zoveel bereikbare plekken over
  bezinken: 60,             // ms voor de chunks (settle)
  valKans: 0.08, maxVal: 24, valUit: [0.1, 0.26], valOp: [0.15, 0.32],   // brokken die uit de scheur opvliegen
  // Beeld (browser-deel)
  schudRommel: 0.3, schudHoofd: 0.75, schudNaschok: 0.6, schudGolf: 0.5,   // de pagina schudt met het kwadraat
  tint: 0x8b7b66, tintMate: 0.35,
  kruimels: 5,
  doodVenster: 4,           // s: een val/leegte binnen deze tijd na een golf of breuk dichtbij telt als Aardbeving
};

// Per bloksoort: 1 = vast, je kunt erop staan (lucht heeft in het palet ook een vorm, dus niet alleen naar de vorm kijken).
export function dichtTabel(w) {
  const vorm = vormen(w);
  return Uint8Array.from(w.info, (b, i) => !b.air && b.material?.vast && vorm[i].length ? 1 : 0);
}

export function maakServer() {
  return {
    start(ctx, s) {
      const w = ctx.world, E = EARTHQUAKE, rnd = ctx.random;
      s.t = 0;
      s.mx = w.size[0];
      s.u = intensiteit(ctx);
      s.kan = veranderbaar(w);
      s.dicht = dichtTabel(w);
      s.taken = []; s.pos = 0; s.lopend = []; s.bezet = new Set();
      s.aantal = 0; s.valGedaan = 0;
      s.m = []; s.change = [];
      s.golven = []; s.golfNr = 0;
      s.stort = []; s.stortNr = 0; s.beurt = new Map();

      s.epi = kiesEpicentrum(ctx, s);
      s.hoek = rnd() * Math.PI * 2;
      s.hoofd = hoofdScheur(ctx, s);

      s.plan = [{ t: E.waarschuwing, f: 1 }];
      let t = E.waarschuwing;
      E.tussen.forEach((g, q) => { t += g; s.plan.push({ t, f: 2, q: q + 1 }); });
      zetFinale(s, t + E.tussenFinale);
      s.planPos = 0; s.golfPos = 0;
      s.stortVolgende = E.instortVanaf;
      s.fase = 0; s.faseTot = E.waarschuwing; s.schokC = s.epi;

      ctx.zend({ start: 1, ...s.epi, w: E.waarschuwing, duur: s.eind });
      kondigAan(ctx, s);
    },

    // Laatste 20 s van het spel (golven.js): de finale nu, als die nog moest komen.
    eindfase(ctx, s) {
      const f = s.plan[s.plan.length - 1], t = s.t + EARTHQUAKE.aankondiging + 2;
      if (s.t < s.plan[0].t || f.t <= t) return;
      // Een al aangekondigde naschok gaat gewoon door; wat nog niet aangekondigd is vervalt.
      s.plan.length = Math.max(s.planPos, s.golfPos);
      const vorige = s.plan[s.plan.length - 1];
      zetFinale(s, Math.max(t, vorige.t + EARTHQUAKE.finaleTussen));
    },

    tick(ctx, s) {
      const E = EARTHQUAKE;
      s.t++;
      kondigAan(ctx, s);
      while (s.planPos < s.plan.length && s.t >= s.plan[s.planPos].t) begin(ctx, s, s.plan[s.planPos++]);
      if (s.fase !== 0 && s.fase !== 3 && s.t >= s.faseTot) { s.fase = 3; ctx.zend({ f: 3 }); }
      while (s.golven.length && s.t - s.golven[0].t > E.staart) s.golven.shift();

      if (s.t >= s.stortVolgende) {
        const n = Math.max(1, ctx.spelers().length);
        const [a, b] = E.instortTussen;
        s.stortVolgende = s.t + Math.max(12, Math.round((a + ctx.random() * (b - a)) / Math.min(2, Math.sqrt(n)) / s.u));
        if (s.stortNr < Math.round(E.maxInstortingen * s.u) && s.stort.length < E.maxTegelijk && s.t < s.eind - E.staart
          && !instorting(ctx, s)) s.stortVolgende = s.t + 20;   // geen goede plek: zo nog eens
      }

      breek(ctx, s);
      if (s.t >= s.eind) return 'klaar';
    },

    toestand(ctx, s) {
      const [MX, , MZ] = ctx.world.size, m = [], c = s.schokC;
      for (const k of s.lopend) if (k.stap >= 1 && k.stap <= 3) m.push(maakKode((k.ys[k.k] * MZ + k.z) * MX + k.x, k.stap));
      return {
        start: 1, ...s.epi, w: EARTHQUAKE.waarschuwing, duur: s.eind,
        nu: s.t, f: s.fase, d: s.fase === 3 ? 0 : Math.max(0, s.faseTot - s.t), bx: c.x, by: c.y, bz: c.z, m,
        g: s.golven.map(g => golfBericht(s, g)),
        i: s.stort.map(b => stortBericht(s, b)),
      };
    },

    stop(ctx, s) {
      // De blokken blijven zoals ze zijn; de browser ruimt zijn markeringen zelf op.
      if (!s.taken) return;
      s.taken.length = s.lopend.length = s.m.length = s.change.length = s.golven.length = s.stort.length = 0;
      s.bezet.clear(); s.beurt.clear();
    },
  };
}

// ---------- Tijdlijn ----------

function zetFinale(s, t) {
  const E = EARTHQUAKE;
  s.plan.push({ t, f: 4 });
  s.eind = t + (E.finaleGolven - 1) * E.finaleTussen + E.staart;
}

const golfBericht = (s, g) => [g.nr, r1(g.x), r1(g.y), r1(g.z), g.t - s.t, g.schade];
const stortBericht = (s, b) => [b.nr, b.soort, b.t - s.t, ...b.cellen];
const r1 = v => Math.round(v * 10) / 10;

// Golven die binnen `aankondiging` ticks vertrekken gaan naar de browsers. Pas dan kiest een naschok zijn plek (waar de
// spelers nu zijn) en liggen de scheur en zijn starttijd vast.
function kondigAan(ctx, s) {
  const E = EARTHQUAKE;
  while (s.golfPos < s.plan.length && (s.golfPos === 0 || s.t >= s.plan[s.golfPos].t - E.aankondiging)) {
    const p = s.plan[s.golfPos++], uit = [];
    if (p.f === 2) naschok(ctx, s, p); else p.c = s.epi;
    const n = p.f === 4 ? E.finaleGolven : 1;
    for (let k = 0; k < n; k++) {
      const g = { nr: ++s.golfNr, x: p.c.x, y: p.c.y, z: p.c.z, t: p.t + k * E.finaleTussen, schade: p.f === 1 ? E.schadeHoofd : E.schadeGolf };
      s.golven.push(g); uit.push(golfBericht(s, g));
    }
    ctx.zend({ g: uit });
  }
}

function begin(ctx, s, p) {
  const E = EARTHQUAKE;
  let tot = p.t + 60;
  // Pas nu plannen, op de wereld zoals die is (een andere ramp kan er al aan gezeten hebben) en met de spelers waar ze nu zijn.
  const dak = c => ctx.world.roof[c.z * s.mx + c.x] - 1;
  if (p.f === 1) for (const c of vrijeCellen(ctx, s, s.hoofd)) {
    const t0 = p.t + c.k * E.stapTijd;
    if (kolom(ctx, s, c.x, c.z, dak(c), t0, c.diep)) tot = Math.max(tot, t0 + 60);
  }
  if (p.f === 4) {
    // De randen van het brede deel storten in, van binnen naar buiten: de scheur wordt daar twee blokken breder.
    for (const c of vrijeCellen(ctx, s, s.rand)) kolom(ctx, s, c.x, c.z, dak(c), p.t + c.k * 3, c.diep);
    tot = p.t + (E.finaleGolven - 1) * E.finaleTussen + 60;
    s.stortVolgende = Math.min(s.stortVolgende, s.t + 5);
  }
  s.taken = s.taken.slice(s.pos).sort((a, b) => a.t0 - b.t0); s.pos = 0;
  s.fase = p.f; s.faseTot = tot; s.schokC = p.c;
  ctx.zend({ f: p.f, x: r1(p.c.x), y: p.c.y, z: r1(p.c.z), d: tot - s.t });
}

// ---------- Scheuren ----------

function kiesEpicentrum(ctx, s) {
  const w = ctx.world, [MX, MY, MZ] = w.size, rnd = ctx.random, spelers = ctx.spelers();
  let x0 = MX, z0 = MZ, x1 = 0, z1 = 0;
  for (let z = 0; z < MZ; z++) for (let x = 0; x < MX; x++)
    if (w.roof[z * MX + x]) { if (x < x0) x0 = x; if (x >= x1) x1 = x + 1; if (z < z0) z0 = z; if (z >= z1) z1 = z + 1; }
  if (x1 <= x0 || z1 <= z0) { x0 = 0; z0 = 0; x1 = MX; z1 = MZ; }
  // In het middelste deel van de map: het epicentrum is het middelpunt van de ramp.
  const mx = Math.floor((x1 - x0) * 0.28), mz = Math.floor((z1 - z0) * 0.28);
  // Van de willekeurige kandidaten de vlakste met de dikste grond: daar is de scheur een kloof en niet alleen een kapot dak.
  let cx = (x0 + x1) >> 1, cz = (z0 + z1) >> 1, beste = -1, gezien = 0;
  for (let k = 0; k < 200 && gezien < 30; k++) {
    const x = x0 + mx + Math.floor(rnd() * Math.max(1, x1 - x0 - 2 * mx)), z = z0 + mz + Math.floor(rnd() * Math.max(1, z1 - z0 - 2 * mz));
    const top = w.roof[z * MX + x] - 1;
    if (top < 1 || top >= MY || !s.kan[w.blocks[(top * MZ + z) * MX + x]]) continue;
    if (k < 150 && spelers.some(p => Math.hypot(p.pos.x - x, p.pos.z - z) < 7)) continue;
    gezien++;
    let score = rnd() * 6;
    for (let dz = -6; dz <= 6; dz += 3) for (let dx = -6; dx <= 6; dx += 3) {
      const xx = x + dx, zz = z + dz, kol = zz * MX + xx, t = xx < 0 || zz < 0 || xx >= MX || zz >= MZ ? 0 : w.roof[kol] - 1;
      if (t < 4 || Math.abs(t - top) > 1) continue;
      for (let d = 0; d < 5; d++) if (s.kan[w.blocks[(t - d) * MX * MZ + kol]]) score += 0.4;
    }
    if (score > beste) { beste = score; cx = x; cz = z; }
  }
  return { x: cx + 0.5, y: Math.max(1, w.roof[cz * MX + cx] || 1), z: cz + 0.5 };
}

// De kolommen van de hoofdscheur: twee zigzaggende armen, breed en diep bij het epicentrum. Sluit een ligging iemand op,
// dan een andere richting. s.rand: de kolommen ernaast die in de finale meegaan.
function hoofdScheur(ctx, s) {
  const E = EARTHQUAKE, w = ctx.world, [MX, , MZ] = w.size, rnd = ctx.random;
  let cellen = [];
  for (let poging = 0; poging < 6; poging++) {
    if (poging) s.hoek += Math.PI / 6;
    cellen = []; s.rand = [];
    const gehad = new Set(), px = -Math.sin(s.hoek), pz = Math.cos(s.hoek);
    for (const kant of [1, -1]) {
      const basis = s.hoek + (kant < 0 ? Math.PI : 0);
      let x = Math.floor(s.epi.x), z = Math.floor(s.epi.z);
      for (let k = 0; k <= E.padLengte; k++) {
        if (k) { const [dx, dz] = stapRichting(basis + (rnd() * 2 - 1) * 0.7); x += dx; z += dz; }
        if (x < 0 || z < 0 || x >= MX || z >= MZ || !w.roof[z * MX + x]) break;
        const h = E.breedte.find(b => k <= b[0])[1], diep = Math.max(1, E.diepte - Math.floor(k / E.diepteElke));
        for (let j = -h - 1; j <= h + 1; j += 0.5) {
          const xx = Math.round(x + px * j), zz = Math.round(z + pz * j);
          if (xx < 0 || zz < 0 || xx >= MX || zz >= MZ || gehad.has(zz * MX + xx)) continue;
          if (Math.abs(j) > h) { if (k <= 16) s.rand.push({ x: xx, z: zz, k, diep: Math.max(1, diep - 3) }); continue; }   // finale
          gehad.add(zz * MX + xx);
          cellen.push({ x: xx, z: zz, k, diep: Math.abs(j) >= 1.5 ? Math.max(1, diep - 2) : diep });   // schuine wanden
        }
      }
    }
    s.rand = s.rand.filter(c => !gehad.has(c.z * MX + c.x));
    if (iedereenVrij(ctx, s, cellen)) break;
  }
  return cellen;
}

function stapRichting(a) {
  const dx = Math.round(Math.cos(a)), dz = Math.round(Math.sin(a));
  return [dx, dz];   // |cos| of |sin| is altijd ≥ 0,7: nooit allebei 0
}

// Een naschok begint 8-13 blokken van een levende speler en loopt ruwweg op hem af, over de verdieping waar hij staat.
function naschok(ctx, s, p) {
  const E = EARTHQUAKE, w = ctx.world, [MX, , MZ] = w.size, rnd = ctx.random, spelers = ctx.spelers();
  p.c = s.epi;
  if (!spelers.length) return;
  let beste = null;
  for (let poging = 0; poging < 14; poging++) {
    const doel = spelers[Math.floor(rnd() * spelers.length)].pos, a = rnd() * Math.PI * 2;
    const r = E.nasAfstand[0] + rnd() * (E.nasAfstand[1] - E.nasAfstand[0]);
    let x = Math.floor(doel.x + Math.cos(a) * r), z = Math.floor(doel.z + Math.sin(a) * r);
    if (spelers.some(q => Math.hypot(q.pos.x - x - 0.5, q.pos.z - z - 0.5) < E.nasVrij)) continue;
    let y = vloerBij(ctx, s, x, z, Math.floor(doel.y + 0.5), 5);
    if (y < 0) continue;
    const c = { x: x + 0.5, y, z: z + 0.5 };
    const basis = Math.atan2(doel.z - z, doel.x - x) + (rnd() * 2 - 1) * 0.5;
    const lengte = Math.round((E.nasLengte[0] + rnd() * (E.nasLengte[1] - E.nasLengte[0])) * s.u), cellen = [], gehad = new Set();
    for (let k = 0; k < lengte; k++) {
      if (k) { const [dx, dz] = stapRichting(basis + (rnd() * 2 - 1) * 0.75); x += dx; z += dz; }
      const y2 = vloerBij(ctx, s, x, z, y, 3);
      if (y2 < 0) break;
      y = y2;
      for (let j = 0; j < (k < 7 ? 2 : 1); j++) {   // de eerste stukken twee breed
        const xx = x + (j && Math.abs(Math.cos(basis)) < 0.7 ? 1 : 0), zz = z + (j && Math.abs(Math.cos(basis)) >= 0.7 ? 1 : 0);
        if (xx >= MX || zz >= MZ || gehad.has(zz * MX + xx)) continue;
        const yy = j ? vloerBij(ctx, s, xx, zz, y, 2) : y;
        if (yy < 1) continue;
        gehad.add(zz * MX + xx);
        cellen.push({ x: xx, z: zz, y: yy - 1, k, diep: Math.max(1, E.nasDiepte - Math.floor(k / 4)) });
      }
    }
    if (cellen.length < 5) continue;
    if (!beste || cellen.length > beste.cellen.length) beste = { c, cellen };
    if (cellen.length >= lengte && iedereenVrij(ctx, s, cellen)) { beste = { c, cellen, vrij: true }; break; }
  }
  if (!beste) return;
  p.c = beste.c;
  for (const c of beste.vrij ? beste.cellen : vrijeCellen(ctx, s, beste.cellen))
    kolom(ctx, s, c.x, c.z, c.y, p.t + c.k * E.nasStapTijd, c.diep);
  s.taken = s.taken.slice(s.pos).sort((a, b) => a.t0 - b.t0); s.pos = 0;
}

// Sluit deze scheur iemand op, dan blijft hij 5 blokken bij die spelers vandaan.
const vrijeCellen = (ctx, s, cellen) => {
  const spelers = opgesloten(ctx, s, cellen);
  if (!spelers.length) return cellen;
  return cellen.filter(c => !spelers.some(p => Math.hypot(p.pos.x - c.x - 0.5, p.pos.z - c.z - 0.5) < 5));
};

// Eén kolom in de planning: vanaf y hooguit `diep` aaneengesloten breekbare blokken omlaag. Hooguit één taak per kolom
// tegelijk: world.markeerBlok kent één barst per kolom.
function kolom(ctx, s, x, z, y, t0, diep, barst = EARTHQUAKE.barstTijd, stort = null) {
  const w = ctx.world, [MX, MY, MZ] = w.size;
  if (x < 0 || z < 0 || x >= MX || z >= MZ || y < 0 || y >= MY) return null;
  const key = z * MX + x;
  if (s.bezet.has(key)) return null;
  const ys = [], ids = [];
  for (let yy = y; yy >= 0 && ys.length < diep; yy--) {
    const b = w.blocks[(yy * MZ + z) * MX + x];
    if (!s.kan[b]) break;
    ys.push(yy); ids.push(b);
  }
  if (!ys.length || s.aantal + ys.length > EARTHQUAKE.maxBlokken) return null;
  s.aantal += ys.length;
  s.bezet.add(key);
  const taak = { x, z, ys, ids, k: 0, stap: 0, volgende: t0, t0, barst, stort };
  s.taken.push(taak);
  return taak;
}

// ---------- Instortingen ----------

// Bij de speler die het langst niets kreeg. Eerst een plafond boven hem, dan de vloer onder hem, anders zakt de grond.
function instorting(ctx, s) {
  const E = EARTHQUAKE, rnd = ctx.random, spelers = ctx.spelers();
  if (!spelers.length) return false;
  let p = spelers[0], laagst = Infinity;
  for (const q of spelers) { const b = (s.beurt.get(q.id) ?? -1) + rnd() * 0.5; if (b < laagst) { laagst = b; p = q; } }
  s.beurt.set(p.id, s.t);
  const w = ctx.world, [MX, , MZ] = w.size;
  const eerst = rnd() < 0.75 ? 0 : 1;   // af en toe de vloer terwijl er ook een plafond is
  for (let poging = 0; poging < 18; poging++) {
    const soort = Math.min(2, eerst + Math.floor(poging / 6));
    const a = rnd() * Math.PI * 2, r = soort === SOORT.verzakking ? 1.5 + rnd() * 3 : rnd() * 3.5;
    const cx = Math.floor(p.pos.x + Math.cos(a) * r), cz = Math.floor(p.pos.z + Math.sin(a) * r);
    if (cx < 0 || cz < 0 || cx >= MX || cz >= MZ) continue;
    const y0 = plek(ctx, s, soort, cx, cz, p.pos.y);
    if (y0 < 0) continue;
    const straal = E.instortStraal[0] + rnd() * (E.instortStraal[1] - E.instortStraal[0]), n = Math.ceil(straal), cellen = [];
    for (let dz = -n; dz <= n; dz++) for (let dx = -n; dx <= n; dx++) {
      const x = cx + dx, z = cz + dz;
      if (Math.hypot(dx, dz) > straal || x < 0 || z < 0 || x >= MX || z >= MZ || s.bezet.has(z * MX + x)) continue;
      const y = plek(ctx, s, soort, x, z, p.pos.y);
      if (y >= 0 && Math.abs(y - y0) <= 1) cellen.push({ x, y, z });
    }
    if (cellen.length < 5 || !iedereenVrij(ctx, s, cellen)) continue;
    const laag = MX * MZ, b = { nr: ++s.stortNr, soort, t: s.t + 1 + 3 * E.instortTijd, cellen: [], rest: 0, y: -1 };
    for (const c of cellen) {
      // Eén laag barst (wat je ziet: de onderkant van het plafond, de bovenkant van de vloer); ligt er nog een laag achter,
      // dan breekt die in dezelfde tick mee. Een verzakking gaat laag voor laag, twee diep.
      const taak = kolom(ctx, s, c.x, c.z, c.y, s.t + 1, soort === SOORT.verzakking ? 2 : 1, E.instortTijd, b);
      if (!taak) continue;
      const y2 = soort === SOORT.plafond ? c.y + 1 : c.y - 1;
      if (soort !== SOORT.verzakking && y2 < w.size[1] && s.kan[w.blocks[y2 * laag + c.z * MX + c.x]]) { taak.mee = y2; s.aantal++; }
      b.cellen.push(c.x, c.y, c.z); b.rest++;
    }
    if (!b.rest) { s.stortNr--; continue; }
    s.taken = s.taken.slice(s.pos).sort((q, v) => q.t0 - v.t0); s.pos = 0;
    s.stort.push(b);
    ctx.zend({ i: stortBericht(s, b) });
    return true;
  }
  return false;
}

// Het blok in kolom (x, z) dat voor deze soort instorting zou breken, gezien vanaf iemand op hoogte py; -1 = kan niet.
function plek(ctx, s, soort, x, z, py) {
  const w = ctx.world, [MX, MY, MZ] = w.size, laag = MX * MZ, k0 = z * MX + x, b = w.blocks, voet = Math.floor(py + 0.5);
  if (soort === SOORT.plafond) {
    for (let y = voet + 2; y < Math.min(MY, voet + 16); y++) {
      const id = b[y * laag + k0];
      if (!s.dicht[id]) continue;
      if (!s.kan[id]) return -1;
      // Hooguit twee dik, anders valt er geen dak naar beneden maar een stuk toren.
      return y + 2 < MY && s.dicht[b[(y + 1) * laag + k0]] && s.dicht[b[(y + 2) * laag + k0]] ? -1 : y;
    }
    return -1;
  }
  const y = vloerBij(ctx, s, x, z, voet, 2) - 1;
  if (y < 0 || !s.kan[b[y * laag + k0]]) return -1;
  if (soort === SOORT.verzakking) return y;
  // Vloer of balkon: hooguit twee dik met minstens 3 lucht eronder.
  let onder = y - 1;
  if (onder >= 0 && s.dicht[b[onder * laag + k0]]) { if (!s.kan[b[onder * laag + k0]]) return -1; onder--; }
  if (onder < 3) return -1;
  for (let k = 0; k < 3; k++) if (s.dicht[b[(onder - k) * laag + k0]]) return -1;
  return y;
}

// ---------- Bereikbaarheid ----------

// Hoogte van de voeten op de vloer in kolom (x, z) het dichtst bij y (hooguit `ver` hoger of lager); -1 = geen.
function vloerBij(ctx, s, x, z, y, ver) {
  const w = ctx.world, [MX, MY, MZ] = w.size;
  if (x < 0 || z < 0 || x >= MX || z >= MZ) return -1;
  const laag = MX * MZ, k0 = z * MX + x, b = w.blocks, d = s.dicht;
  for (let k = 0; k <= 2 * ver; k++) {
    const yy = y + (k & 1 ? -((k + 1) >> 1) : k >> 1);
    if (yy < 1 || yy + 1 >= MY) continue;
    if (d[b[(yy - 1) * laag + k0]] && !d[b[yy * laag + k0]] && !d[b[(yy + 1) * laag + k0]]) return yy;
  }
  return -1;
}

const iedereenVrij = (ctx, s, cellen) => !opgesloten(ctx, s, cellen).length;

// De spelers in de buurt die te weinig bereikbare plekken overhouden als deze kolommen (en alles wat al gepland is) wegvallen.
function opgesloten(ctx, s, cellen) {
  const MX = ctx.world.size[0], weg = new Set();
  for (const c of cellen) weg.add(c.z * MX + c.x);
  return ctx.spelers().filter(p => {
    if (!cellen.some(c => Math.abs(c.x - p.pos.x) < EARTHQUAKE.vrijStraal && Math.abs(c.z - p.pos.z) < EARTHQUAKE.vrijStraal)) return false;
    return bereikbaar(ctx, s, p.pos, weg) < EARTHQUAKE.vrijCellen;
  });
}

// Zoveel plekken buiten `weg` (en buiten alles wat al barst) kan iemand op pos bereiken, hooguit vrijCellen.
export function bereikbaar(ctx, s, pos, weg) {
  const E = EARTHQUAKE, MX = ctx.world.size[0], x0 = Math.floor(pos.x), z0 = Math.floor(pos.z);
  const y0 = vloerBij(ctx, s, x0, z0, Math.floor(pos.y + 0.5), 3);
  if (y0 < 0) return Infinity;   // in de lucht, in het water of op een ladder: niet te zeggen
  const rij = [x0, y0, z0], gezien = new Set([z0 * MX + x0]);
  let n = 0;
  for (let i = 0; i < rij.length; i += 3) {
    const x = rij[i], y = rij[i + 1], z = rij[i + 2], key = z * MX + x;
    if (!weg.has(key) && !s.bezet.has(key) && ++n >= E.vrijCellen) return n;
    for (let k = 0; k < 4; k++) {
      const xx = x + (k === 0 ? 1 : k === 1 ? -1 : 0), zz = z + (k === 2 ? 1 : k === 3 ? -1 : 0), kk = zz * MX + xx;
      if (Math.abs(xx - x0) > E.vrijStraal || Math.abs(zz - z0) > E.vrijStraal || gezien.has(kk)) continue;
      const yy = vloerBij(ctx, s, xx, zz, y, 3);
      if (yy < 0 || yy > y + 1) continue;   // hooguit één blok omhoog (springen), drie omlaag
      gezien.add(kk);
      rij.push(xx, yy, zz);
    }
  }
  return n;
}

// ---------- Breken ----------

// Kolommen die bezig zijn: barst 1 → 2 → 3 → breken, dan het volgende blok in dezelfde kolom.
function breek(ctx, s) {
  const w = ctx.world, [MX, MY, MZ] = w.size, rnd = ctx.random, E = EARTHQUAKE, m = s.m, wijzig = s.change, lopend = s.lopend;
  m.length = 0; wijzig.length = 0;
  while (s.pos < s.taken.length && s.taken[s.pos].t0 <= s.t) lopend.push(s.taken[s.pos++]);
  let j = 0;
  for (let idx = 0; idx < lopend.length; idx++) {
    const k = lopend[idx];
    if (s.t < k.volgende) { lopend[j++] = k; continue; }
    const y = k.ys[k.k], x = k.x, z = k.z, i = (y * MZ + z) * MX + x;
    if (w.blocks[i] !== k.ids[k.k]) {   // een andere ramp was ons voor: barst weg en deze kolom stopt
      if (k.stap) m.push(maakKode(i, 0));
      klaar(s, k);
      continue;
    }
    if (k.stap < 3) {
      m.push(maakKode(i, ++k.stap));
      k.volgende = s.t + (k.k ? E.diepTijd : k.barst);
      lopend[j++] = k;
      continue;
    }
    m.push(maakKode(i, 4));
    if (k.stort) {
      if (k.stort.y !== y) { k.stort.y = y; ctx.zend({ v: [k.stort.nr, y] }); }
      if (k.stort.soort !== SOORT.verzakking) valLos(ctx, x, y, z, 0, 0, 0);
      if (k.mee !== undefined) {
        const j2 = (k.mee * MZ + z) * MX + x;
        if (s.kan[w.blocks[j2]]) { valLos(ctx, x, k.mee, z, 0, 0, 0); m.push(maakKode(j2, 4)); wijzig.push([x, k.mee, z, 0]); }
      }
    } else if (s.valGedaan < E.maxVal && rnd() < E.valKans) {
      const a = Math.atan2(z + 0.5 - s.epi.z, x + 0.5 - s.epi.x) + (rnd() - 0.5), sp = E.valUit[0] + rnd() * (E.valUit[1] - E.valUit[0]);
      if (valLos(ctx, x, y, z, Math.cos(a) * sp, E.valOp[0] + rnd() * (E.valOp[1] - E.valOp[0]), Math.sin(a) * sp)) s.valGedaan++;
    }
    wijzig.push([x, y, z, 0]);
    // Planten of ander spul zonder vorm erbovenop gaan mee (anders zweven ze).
    const top = k.mee > y ? k.mee : y;
    for (let yy = top + 1; yy < MY && yy <= top + 2; yy++) {
      const b = w.blocks[(yy * MZ + z) * MX + x];
      if (!b || s.dicht[b] || w.info[b].water || w.info[b].lava) break;
      wijzig.push([x, yy, z, 0]);
    }
    k.stap = 0;
    if (++k.k >= k.ys.length) klaar(s, k);
    else { k.volgende = s.t + E.kloofTijd; lopend[j++] = k; }
  }
  lopend.length = j;
  if (m.length) ctx.zend({ m: m.slice() });                         // barsten eerst ...
  if (wijzig.length) ctx.change(wijzig, { settle: E.bezinken });    // ... dan de blokken
}

function klaar(s, k) {
  s.bezet.delete(k.z * s.mx + k.x);
  if (k.stort && --k.stort.rest <= 0) s.stort.splice(s.stort.indexOf(k.stort), 1);
}
