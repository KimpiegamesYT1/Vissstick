// DSP-kern van de geluidsengine van Disasters (docs/disasters/audio.md). Geen Web Audio en geen DOM: draait in een
// Web Worker (werker.js) en in Node (scripts/disasters/klank-wav.mjs, test-klank.js).
// Alles rekent op 48 kHz met Float32Array's. Natuurkundige modellen waar dat loont: modale trillingen (voorwerpen),
// N-golven langs een kronkelend kanaal (donder), Minnaert-bellen (water), stembron met formanten (wezens).

export const SR = 48000;
const TAU = Math.PI * 2;

/** Herhaalbare willekeur (mulberry32) met een paar verdelingen. */
export function maakToeval(zaad) {
  let a = (zaad >>> 0) || 1;
  const r = () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.tussen = (lo, hi) => lo + (hi - lo) * r();
  r.log = (lo, hi) => lo * (hi / lo) ** r();            // gelijkmatig over octaven
  r.gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(TAU * r());
  r.exp = gem => -Math.log(1 - r()) * gem;              // wachttijd tussen losse gebeurtenissen (Poisson)
  r.teken = () => (r() < 0.5 ? -1 : 1);
  return r;
}

export const leeg = sec => new Float32Array(Math.max(1, Math.round(sec * SR)));
const waarde = (v, t) => (typeof v === 'function' ? v(t) : v);

// ---------- Ruis ----------

export function wit(sec, r) {
  const x = leeg(sec);
  for (let i = 0; i < x.length; i++) x[i] = r() * 2 - 1;
  return x;
}

/** Roze ruis (−3 dB per octaaf), filter van Paul Kellet. */
export function roze(sec, r) {
  const x = leeg(sec);
  let a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0;
  for (let i = -4000; i < x.length; i++) {              // eerst inlopen: geen aanloopje aan het begin
    const w = r() * 2 - 1;
    a = 0.99886 * a + w * 0.0555179; b = 0.99332 * b + w * 0.0750759; c = 0.969 * c + w * 0.153852;
    d = 0.8665 * d + w * 0.3104856; e = 0.55 * e + w * 0.5329522; f = -0.7616 * f - w * 0.016898;
    if (i >= 0) x[i] = (a + b + c + d + e + f + g + w * 0.5362) * 0.14;
    g = w * 0.115926;
  }
  return x;
}

/**
 * Bruine ruis (−6 dB per octaaf) met een ondergrens rond 55 Hz: wat daaronder zit hoor je op geen enkele gewone speaker,
 * maar het vreet wel alle ruimte op (de verzadiging en de limiter reageren er dan op in plaats van op wat je hoort).
 */
export function bruin(sec, r) {
  const x = leeg(sec);
  let y = 0, laag = 0;
  for (let i = -8000; i < x.length; i++) {
    y = y * 0.9945 + (r() * 2 - 1) * 0.085;
    laag += (y - laag) * 0.0052;
    if (i >= 0) x[i] = y - laag;
  }
  return x;
}

/** Langzaam dwalende waarde 0..1 (ongeveer `hz` keer per seconde een nieuw doel), als functie van de tijd. */
export function dwaal(sec, hz, r) {
  const n = Math.ceil(sec * hz) + 4, p = Array.from({ length: n }, r);
  return t => {
    const q = Math.max(0, Math.min(n - 3.001, t * hz)), i = Math.floor(q), f = q - i, s = f * f * (3 - 2 * f);
    return p[i] + (p[i + 1] - p[i]) * s;
  };
}

// ---------- Filters ----------

/**
 * State-variable filter (TPT, stabiel bij snel bewegende frequentie), ter plekke. fc en q: getal of functie van de tijd.
 * soort: 'lp' | 'hp' | 'bp' (bp: 0 dB op de middenfrequentie).
 */
export function filter(x, soort, fc, q = 0.707) {
  let s1 = 0, s2 = 0, g = 0, k = 1, a1 = 0, a2 = 0, a3 = 0;
  const beweegt = typeof fc === 'function' || typeof q === 'function';
  for (let i = 0; i < x.length; i++) {
    if (i === 0 || (beweegt && (i & 15) === 0)) {
      const t = i / SR;
      g = Math.tan(Math.PI * Math.min(0.46, Math.max(5, waarde(fc, t)) / SR));
      k = 1 / Math.max(0.05, waarde(q, t));
      a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2;
    }
    const v0 = x[i], v3 = v0 - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + a3 * v3;
    s1 = 2 * v1 - s1; s2 = 2 * v2 - s2;
    x[i] = soort === 'lp' ? v2 : soort === 'bp' ? v1 * k : v0 - k * v1 - v2;
  }
  return x;
}
export const lp = (x, fc, q) => filter(x, 'lp', fc, q);
export const hp = (x, fc, q) => filter(x, 'hp', fc, q);
export const bp = (x, fc, q) => filter(x, 'bp', fc, q);

// ---------- Vorm en mengen ----------

/** Vermenigvuldig met een omhullende (functie van de tijd), stapsgewijs per 8 samples met lineaire tussenstappen. */
export function vorm(x, fn) {
  let a = fn(0);
  for (let i = 0; i < x.length; i += 8) {
    const b = fn((i + 8) / SR), d = (b - a) / 8, m = Math.min(8, x.length - i);
    for (let j = 0; j < m; j++) x[i + j] *= a + d * j;
    a = b;
  }
  return x;
}

/** Aanslag (sec) en daarna exponentieel uitdoven met tijdconstante tau. */
export const slag = (aan, tau) => t => (t < aan ? t / aan : Math.exp(-(t - aan) / tau));
/** Rustig op en neer: 0 → 1 in `op`, blijft, → 0 in de laatste `neer` seconden. */
export const boog = (sec, op, neer) => t => {
  const a = Math.min(1, t / op), b = Math.min(1, Math.max(0, (sec - t) / neer));
  return a * a * (3 - 2 * a) * b * b * (3 - 2 * b);
};
/** Lineair tussen punten [[t, w], …]. */
export const punten = l => t => {
  if (t <= l[0][0]) return l[0][1];
  for (let i = 1; i < l.length; i++) if (t < l[i][0]) {
    const [t0, a] = l[i - 1], [t1, b] = l[i], f = (t - t0) / (t1 - t0);
    return a + (b - a) * f * f * (3 - 2 * f);
  }
  return l[l.length - 1][1];
};

export function meng(doel, bron, gain = 1, bij = 0) {
  const o = Math.round(bij * SR), n = Math.min(bron.length, doel.length - o);
  for (let i = Math.max(0, -o); i < n; i++) doel[o + i] += bron[i] * gain;
  return doel;
}
export function schaal(x, g) { for (let i = 0; i < x.length; i++) x[i] *= g; return x; }

/** Zachte verzadiging, zoals een microfoon of versterker bij een harde knal; geeft bas ook boventonen (kleine speakers). */
export function verzadig(x, aandrijving) {
  hp(x, 38); opPiek(x);                                   // anders drukt onhoorbare subbas de rest weg
  const n = 1 / Math.tanh(aandrijving);
  for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * aandrijving) * n;
  return x;
}

export function piek(x) { let p = 0; for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > p) p = a; } return p; }
export const opPiek = (x, doel = 1) => schaal(x, doel / (piek(x) || 1));

/**
 * Kanalen samen op dezelfde luidheid: het luidste stukje van 60 ms op `doel` RMS, gemeten zoals een oor (bas telt minder,
 * 2-6 kHz meer; ruwweg K-weging). Pieken die daarbij boven `top` komen worden zacht afgerond in plaats van alles zachter.
 */
export function egaliseer(kanalen, { rond = false, doel = 0.2, top = 0.95 } = {}) {
  let hoogste = 0;
  const blok = Math.round(SR * 0.06);
  for (const x of kanalen) {
    if (rond) {   // een lus: het filter eerst laten inlopen op het eind, anders tikt de naad
      const n = Math.min(x.length, SR >> 1), y = new Float32Array(n + x.length);
      y.set(x.subarray(x.length - n)); y.set(x, n);
      x.set(hp(y, 28).subarray(n));
    } else hp(x, 28);
    const oor = hp(x.slice(), 130, 0.5), hoog = hp(x.slice(), 1800, 0.6);
    for (let i = 0; i < x.length; i += blok >> 1) {
      let s = 0; const e = Math.min(x.length, i + blok);
      for (let j = i; j < e; j++) { const v = oor[j] + hoog[j] * 0.5; s += v * v; }
      hoogste = Math.max(hoogste, Math.sqrt(s / blok));
    }
  }
  const g = Math.min(doel / (hoogste || 1), top * 2.2 / (Math.max(...kanalen.map(piek)) || 1)), knie = top * 0.6, rest = top - knie;
  for (const x of kanalen) for (let i = 0; i < x.length; i++) {
    const v = x[i] * g, a = Math.abs(v);
    x[i] = a <= knie ? v : Math.sign(v) * (knie + rest * Math.tanh((a - knie) / rest));
  }
  return kanalen;
}

/** Laatste stukje naar nul, zodat een geluid nooit met een tik ophoudt. */
export function uitloop(x, sec = 0.03) {
  const n = Math.min(x.length, Math.round(sec * SR));
  for (let i = 0; i < n; i++) x[x.length - 1 - i] *= i / n;
  return x;
}

/** Naadloze lus: het laatste stuk vloeit (gelijk vermogen) over in het begin. Geeft een korter fragment terug. */
export function lus(x, over = 0.5) {
  const o = Math.round(over * SR), n = x.length - o, uit = x.slice(0, n);
  for (let i = 0; i < o; i++) {
    const h = (i / o) * Math.PI / 2;
    uit[i] = x[i] * Math.sin(h) + x[n + i] * Math.cos(h);
  }
  return uit;
}

// ---------- Voorwerpen: modale synthese ----------

/**
 * Een voorwerp dat trilt: gedempte sinussen. modi: [[freq, sterkte, t60], …]. contact = duur van de aanraking (s): een
 * zachte of zware klap duurt langer en wekt minder hoge tonen op.
 */
export function tril(doel, bij, modi, gain = 1, contact = 0) {
  const o = Math.round(bij * SR);
  for (const [f, a, t60] of modi) {
    if (f > SR * 0.45 || f < 15) continue;
    const zacht = contact ? 1 / (1 + (f * contact * 2) ** 2) : 1;
    const w = TAU * f / SR, d = 6.9078 / (Math.max(0.002, t60) * SR), R = Math.exp(-d), c = 2 * R * Math.cos(w), R2 = R * R;
    const n = Math.min(doel.length - o, Math.ceil(t60 * 1.35 * SR));
    let y1 = 0, y2 = -Math.sin(w) / R * a * gain * zacht;
    for (let i = 0; i < n; i++) {
      const y = c * y1 - R2 * y2;
      if (o + i >= 0) doel[o + i] += y;
      y2 = y1; y1 = y;
    }
  }
  return doel;
}

/** Een heel kort ruisstootje (contact, breuk): bandruis rond f die in tau uitdooft. Snel: eigen filtertje. */
export function tik(doel, bij, f, q, tau, gain, r) {
  const o = Math.round(bij * SR), n = Math.min(doel.length - o, Math.ceil(tau * 7 * SR));
  const g = Math.tan(Math.PI * Math.min(0.45, f / SR)), k = 1 / q, a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2;
  const af = Math.exp(-1 / (tau * SR));
  let s1 = 0, s2 = 0, e = gain;
  for (let i = 0; i < n; i++) {
    const v3 = (r() * 2 - 1) * e - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + a3 * v3;
    s1 = 2 * v1 - s1; s2 = 2 * v2 - s2; e *= af;
    if (o + i >= 0) doel[o + i] += v1;
  }
}

/** Losse gebeurtenissen (Poisson) tussen van en tot: dichtheid(t) per seconde, maak(t). */
export function strooi(van, tot, dichtheid, maak, r) {
  // Per halve milliseconde optellen hoeveel gebeurtenissen er te verwachten zijn: zo klopt het ook als de dichtheid snel
  // verandert of bijna op nul begint.
  const stap = 0.0005;
  let nog = r.exp(1);
  for (let t = van; t < tot; t += stap) {
    nog -= Math.max(0, waarde(dichtheid, t - van)) * stap;
    while (nog <= 0) { maak(t + r() * stap); nog += r.exp(1); }
  }
}

// ---------- Water ----------

/**
 * Eén luchtbel in water: straal (m) bepaalt de toon (Minnaert, f ≈ 3,26 / r) en de demping; de toon loopt iets op omdat
 * de bel naar het oppervlak stijgt (van den Doel, 2005).
 */
export function bel(doel, bij, straal, gain, stijg = 0.1) {
  const f = 3.26 / straal, demp = 0.13 / straal + 0.0072 * straal ** -1.5;
  const o = Math.round(bij * SR), n = Math.min(doel.length - o, Math.ceil(6 / demp * SR));
  let fase = 0;
  for (let i = Math.max(0, -o); i < n; i++) {
    const t = i / SR;
    fase += TAU * f * (1 + stijg * demp * t) / SR;
    doel[o + i] += Math.sin(fase) * Math.exp(-demp * t) * Math.min(1, t * f * 0.7) * gain;
  }
}

// ---------- Schokgolven ----------

/** Friedlander-golf: de drukgolf van een explosie (plotse top, dan onderdruk). T = duur van de overdruk (s). */
export function friedlander(sec, T, b = 1) {
  const x = leeg(sec);
  for (let i = 0; i < x.length; i++) { const t = i / SR; x[i] = (1 - t / T) * Math.exp(-b * t / T) * Math.min(1, i / 3); }
  return x;
}

/**
 * Donder volgens Few en Ribner & Roy: het bliksemkanaal is een kronkelende lijn; elk stukje geeft een N-golf die na
 * afstand/343 s aankomt met sterkte 1/afstand. Knikken en stukken dwars op je kijklijn worden de losse klappen, de rest
 * het gerommel. afstand = meter tot de voet van het kanaal.
 */
export function donderkanaal(sec, afstand, hoogte, r, { golf = 0.006, zijtakken = 4 } = {}) {
  const n = Math.round(sec * SR), stap = 0.35, uit = new Float32Array(n);
  // Drie lengtes door elkaar: één vaste golflengte geeft een kamfilter, en dat hoor je als een toon.
  const lengtes = [0.68, 1, 1.5].map(k => Math.round(golf * k * SR)), pulsen = lengtes.map(() => new Float64Array(n + 2));
  let kort = Infinity;
  const lijnen = [];
  const loop = (x, y, z, dx, dy, dz, lang, sterk) => {
    const pts = []; let af = 0, soort = 0;
    while (af < lang && y >= 0) {
      const stuk = r.log(2.5, 26);
      soort = Math.floor(r() * 3);
      const k = 0.55;                                     // kronkel: gemiddeld ruim 16 graden per knik
      let ex = dx + r.gauss() * k, ey = dy + r.gauss() * k * 0.6, ez = dz + r.gauss() * k;
      const l = Math.hypot(ex, ey, ez) || 1; ex /= l; ey /= l; ez /= l;
      for (let s = 0; s < stuk; s += stap) {
        x += ex * stap; y += ey * stap; z += ez * stap;
        // Elk punt ergens willekeurig in zijn stapje: op vaste afstanden komen de golven regelmatig aan en fluit de donder.
        const j = (r() - 0.5) * stap, d = Math.hypot(x + ex * j, y + ey * j - 1.6, z + ez * j);
        if (d < kort) kort = d;
        pts.push(d, soort);
      }
      af += stuk;
    }
    lijnen.push([pts, sterk]);
    return [x, y, z];
  };
  loop(afstand, 0, 0, 0, 1, 0, hoogte, 1);
  for (let i = 0; i < zijtakken; i++) {
    const h = r.tussen(0.15, 0.8) * hoogte, a = r() * TAU;
    loop(afstand + r.gauss() * h * 0.2, h, r.gauss() * h * 0.2, Math.cos(a), -0.35, Math.sin(a), r.tussen(0.1, 0.4) * hoogte, 0.5);
  }
  for (const [pts, sterk] of lijnen) for (let q = 0; q < pts.length; q += 2) {
    const d = pts[q], puls = pulsen[pts[q + 1]], p = (d - kort) / 343 * SR + 40, i = p | 0;
    if (i >= n) continue;
    const g = sterk / Math.max(4, d), f = p - i;
    puls[i] += g * (1 - f); puls[i + 1] += g * f;
  }
  // Vouwen met een N-golf (van +1 recht naar −1): recursief, dus even snel als de lijst lang is.
  pulsen.forEach((puls, k) => { const T = lengtes[k]; let hoog = 0, som = 0; for (let i = 0; i < n; i++) {
    const p = puls[i], oud = i >= T ? puls[i - T] : 0;
    hoog = hoog - som * 2 / T + p + oud;                  // de helling van alle golven die nu lopen
    som += p - oud;
    uit[i] += hoog;
  } });
  return uit;
}

// ---------- Stemmen ----------

/**
 * Stem van een wezen: stembandpulsen (Rosenberg) met onregelmatigheid, door bewegende formanten.
 *   toon(t): grondtoon in Hz;  sterkte(t): 0..1;  formanten(t): [[f, bandbreedte, gain], …] (vast aantal)
 *   ruw 0..1: periodeverdubbeling en grillige sterkte (grom);  lucht 0..1: ruis in de adem;  tril: [Hz, diepte]
 */
export function stem(sec, r, { toon, sterkte, formanten, ruw = 0, lucht = 0.1, tril: beef = null, open = 0.62, beving = 0.012 }) {
  const n = Math.round(sec * SR), bron = new Float32Array(n);
  let fase = 1, dt = 0, amp = 1, vorig = 0, nr = 0, zweef = 0, adem = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    if (fase >= 1) {
      fase -= Math.floor(fase); nr++;
      zweef = zweef * 0.9 + r.gauss() * 0.1;
      let f = toon(t) * (1 + r.gauss() * beving * (1 + ruw * 3) + zweef * 0.05 * (0.3 + ruw));
      if (beef) f *= 1 + Math.sin(TAU * beef[0] * t) * beef[1];
      dt = Math.max(8, f) / SR;
      amp = (1 - ruw * 0.55 * (nr & 1)) * (1 + r.gauss() * (0.05 + ruw * 0.25));
    }
    const p = fase; fase += dt;
    const to = open * 0.66, tn = open * 0.34;
    const g = p < to ? 0.5 * (1 - Math.cos(Math.PI * p / to)) : p < open ? Math.cos(Math.PI / 2 * (p - to) / tn) : 0;
    adem += ((r() * 2 - 1) - adem) * 0.6;
    bron[i] = ((g - vorig) / Math.max(dt, 1e-4) * 0.16 * amp + adem * lucht * (0.35 + g * 0.9)) * sterkte(t);
    vorig = g;
  }
  const uit = leeg(sec), aantal = formanten(0).length;
  for (let k = 0; k < aantal; k++) {
    const x = bron.slice();
    bp(x, t => formanten(t)[k][0], t => { const [f, b] = formanten(t)[k]; return f / b; });
    vorm(x, t => formanten(t)[k][2]);
    meng(uit, x);
  }
  meng(uit, lp(bron, 160), 0.12);                         // borst
  return uit;
}

// ---------- Ruimte ----------

/** Vroege weerkaatsingen en een korte staart erbij (alleen in het geluid zelf; de echte galm doet de mixer). */
export function echo(x, r, { aantal = 6, tot = 0.35, sterk = 0.35, dof = 2500 } = {}) {
  const dofX = lp(x.slice(), dof);
  for (let i = 0; i < aantal; i++) {
    const t = r.tussen(0.012, tot);
    meng(x, dofX, sterk * (1 - t / tot * 0.8) * r.teken(), t);
  }
  return x;
}

/**
 * Uitgesmeerde weerkaatsing: honderden zwakke echo's op willekeurige tijden, steeds dichter en doffer. Losse, sterke echo's
 * vlak na een knal (echo()) versterken vaste tonen en klinken als een blik; dit niet.
 */
export function smeer(x, r, { van = 0.02, tot = 0.5, sterk = 0.5, dof = 900, aantal = 220 } = {}) {
  const bron = lp(x.slice(0, Math.min(x.length, Math.round(0.25 * SR))), dof), g = sterk / Math.sqrt(aantal) * 2.4;
  for (let i = 0; i < aantal; i++) { const u = r() ** 0.8; meng(x, bron, g * (1 - u) ** 1.5 * r.tussen(0.4, 1) * r.teken(), van + u * (tot - van)); }
  return x;
}

/** Impulsresponsie voor de galm: losse weerkaatsingen en een staart die in het hoog sneller uitdooft. */
export function impuls(sec, t60, r, { voor = 0.01, dof = 5000, dofEind = 900, los = 20, losTot = 0.12, staart = 1, opbouw = 0.02, sterk = 1 } = {}) {
  const x = wit(sec, r);
  vorm(x, t => (t < voor ? 0 : Math.min(1, (t - voor) / opbouw) * Math.exp(-6.9 * (t - voor) / t60) * staart * 0.25));
  for (let i = 0; i < los; i++) {
    const t = voor + r() ** 1.5 * losTot, k = Math.min(x.length - 1, Math.round(t * SR));
    x[k] += sterk * r.teken() * r.tussen(0.3, 1) * Math.exp(-3 * t / t60);
  }
  lp(x, t => dofEind + (dof - dofEind) * Math.exp(-t / (t60 * 0.25)));
  hp(x, 90);
  let e = 0; for (const v of x) e += v * v;
  return schaal(uitloop(x, sec * 0.2), 1 / Math.sqrt(e || 1));
}
