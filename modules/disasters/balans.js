/**
 * Disasters: de zelflerende balans, het rekenwerk (docs/disasters/balans.md). Geen database, geen klok, geen lobby:
 * potjes erin, model en plan eruit. Opslag en timing staan in balans-dienst.js, het meten in balans-meting.js.
 *
 * Model. Elke ramp die aan staat geeft een kans per seconde om dood te gaan; staan er meer aan, dan tellen die kansen op:
 *   kans/s = factor(golf) × factor(groepsgrootte) × factor(map) × (ongelukken + Σ normaal[ramp] × θ[ramp] × intensiteit[ramp])
 * θ = 1 betekent: precies zo dodelijk als we van deze ramp verwachten, 2 = twee keer zo dodelijk. Doordat we per seconde
 * rekenen dat spelers leven terwijl de ramp aan staat, krijgt een ramp in golf 3 niet de schuld (of de eer) van golf 1.
 * Een dood met de naam van een ramp telt vooral voor die ramp; een val of de leegte wordt verdeeld over wat er aan stond.
 *
 * Items helpen spelers (items.md). Per ramp staat in het potje hoeveel items er tijdens die ramp gebruikt zijn en hoeveel dat
 * ongeveer hielp. Dan verwachten we daar minder doden (itemFactor), dus een ramp lijkt niet te makkelijk omdat iedereen zich
 * genas. θ blijft zo de dodelijkheid zónder items, en potjes van vóór de items tellen gewoon mee. Bij het vooruitrekenen
 * telt de gemiddelde hulp wél mee (model.hulp): het doel geldt voor potjes zoals ze echt gespeeld worden.
 *
 * Voorzichtig bij weinig data: elke schatting begint bij het gemiddelde en telt mee alsof er al een paar verwachte doden
 * gezien zijn (KRIMP). Spelers in één potje lijken op elkaar en één avond met hetzelfde groepje ook, dus die tellen samen
 * minder zwaar (SAMENHANG, SESSIE). Oude potjes vervagen (HALVERING).
 *
 * Doel: gemiddeld 45% van de deelnemers haalt het einde; tussen 40 en 50% doen we niets, 35-55% vinden we goed.
 * Met 4 spelers is er dan in ±9 van de 10 potjes minstens één winnaar. Hypixel zit rond 60% potjes met een winnaar
 * (onderzoek.md), en 10+ overlevers van de 16 vonden spelers daar te makkelijk.
 */

const { kiesGolf, planGolven, GOLVEN, DUUR } = require('./golven');

const DOEL = { midden: 0.45, rust: [0.40, 0.50], band: [0.35, 0.55] };
const GRENS = {
  intensiteit: [0.75, 1.3],   // zelfde grenzen als web/disasters/js/intensiteit.js
  stap: 0.02, deel: 0.25,     // een kwart van het verschil, en hooguit zoveel verandert een intensiteit per meetellend potje
  rust: 0.04,                 // kleinere verschillen laten we staan (anders blijft hij om niets heen en weer gaan)
  gewicht: [0.5, 1.5],        // geleerd gewicht (1 = gewone kans)
  gewichtStap: 0.05, gewichtRust: 0.08,
  eigen: 0.25,                // log: zoveel mag een ramp van normaal afwijken zonder eigen bijstelling (±25%, rampen mogen verschillen)
  paar: [0.5, 1.15],          // factor per combinatie
  kans: [0.1, 1.5],           // gewicht inclusief afwisseling: nooit 0, dus elke ramp blijft langskomen
};
const VERS = [0.15, 0.4, 0.7];     // ramp was er vorig potje, het potje daarvoor, daarvoor (24 dec 2026 sterker, was 0,45 / 0,65 / 0,85)
const HALVERING = 150;             // potjes: zo oud = half gewicht
const KRIMP = { ramp: 5, niveau: 20, factor: 15, paar: 8 };   // in verwachte doden
const SAMENHANG = 0.15;            // 20 spelers in één potje tellen als ±5 losse spelers
const SESSIE = { pauze: 45 * 60e3, basis: 6, perSpeler: 3 };   // hooguit zoveel (losse) spelers-potjes per avond
const NAWERK = 5;                  // s na het stoppen telt een ramp nog mee (gaten, vallen)
const DIRECT = 0.7;                // deel van een dood op naam dat zeker voor die ramp is (de rest wordt verdeeld)
const ONGELUK = 0.0001;            // kans per seconde zonder rampen
const KLASSE = { primair: 1, secundair: 0.5 };
// Hoe lang rampen die zelf stoppen ongeveer duren (s), alleen voor het vooruitrekenen. Gemeten potjes gebruiken de echte tijden.
const ZELF_DUUR = { atoombom: 17, aandegrond: 30, vleermuizen: 60, heteaardappel: 30, wisselen: 45, drunk: 42, gravityshift: 30, earthquake: 85 };

/** Rampen waarvan het server-deel de intensiteit gebruikt (aantallen of tussentijden). De rest krijgt alleen gewicht. */
const MET_INTENSITEIT = new Set(['aambeeldregen', 'bliksem', 'draken', 'earthquake', 'laserveger', 'meteoren', 'overstroming', 'roodlicht',
  'stormloop', 'tntregen', 'tornado', 'vissstickzegt', 'vleermuizen', 'withers', 'zombies', 'zonnevlam', 'zuurregen']);

const klem = (v, [a, b]) => Math.min(b, Math.max(a, v));
const rond = (v, d = 3) => { const f = 10 ** d; return Math.round(v * f) / f; };
const paarSleutel = (a, b) => (a < b ? `${a}+${b}` : `${b}+${a}`);
const groep = n => (n <= 1 ? 0 : n <= 3 ? 1 : n <= 7 ? 2 : 3);
const GROEPEN = ['1', '2-3', '4-7', '8+'];
function zaad(n) { return () => { n |= 0; n = n + 0x6D2B79F5 | 0; let t = Math.imul(n ^ n >>> 15, 1 | n); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ---------- Vooruitrekenen ----------

/** Een vaste set voorbeeldpotjes volgens de echte golfregels, en hoe dodelijk elke ramp daarin normaal hoort te zijn. */
const cache = new Map();
function referentie(soorten, spelers = 4) {
  const sleutel = `${groep(spelers)}|${spelers >= 4 ? 4 : spelers}|${Object.keys(soorten).sort().map(id => id + soorten[id][0]).join()}`;
  if (cache.has(sleutel)) return cache.get(sleutel);
  const r = zaad(4711), potjes = [], duur = {}, keer = {};
  for (let k = 0; k < 300; k++) {
    const { momenten, speltijd } = planGolven(r);
    const gehad = new Set(), aan = [];   // { id, van, tot }
    for (let g = 0; g < momenten.length; g++) {
      const nu = momenten[g], volgende = momenten[g + 1] ?? speltijd;
      const actief = new Set(aan.filter(a => a.tot > nu).map(a => a.id));
      for (const id of kiesGolf({ soorten, actief, gehad, random: r, pvp: spelers, golf: g + 1 })) {
        const tot = Math.min(speltijd, DUUR[id] === 'golf' ? volgende : speltijd, nu + (ZELF_DUUR[id] ?? Infinity));
        aan.push({ id, van: nu, tot }); gehad.add(id);
        duur[id] = (duur[id] || 0) + tot - nu; keer[id] = (keer[id] || 0) + 1;
      }
    }
    const grenzen = [...new Set([0, ...momenten, ...aan.map(a => a.tot), speltijd])].sort((a, b) => a - b);
    const delen = [];
    for (let i = 0; i + 1 < grenzen.length; i++) {
      const van = grenzen[i], tot = grenzen[i + 1];
      delen.push({ duur: tot - van, golf: momenten.filter(m => m <= van).length - 1, ids: aan.filter(a => a.van <= van && a.tot >= tot).map(a => a.id) });
    }
    potjes.push({ delen, ids: [...gehad] });
  }
  // Een korte ramp mag per seconde wat gevaarlijker zijn dan een die drie golven blijft (wortel van de duur).
  const vorm = {};
  for (const id of Object.keys(soorten)) {
    const d = keer[id] ? duur[id] / keer[id] : (ZELF_DUUR[id] ?? 60);
    vorm[id] = KLASSE[soorten[id]] * Math.sqrt(130 / klem(d, [15, 130]));
  }
  let lo = 0, hi = 0.05;
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2, normaal = {};
    for (const id in vorm) normaal[id] = vorm[id] * m;
    if (voorspel({ potjes, normaal }) > DOEL.midden) lo = m; else hi = m;
  }
  const normaal = {};
  for (const id in vorm) normaal[id] = vorm[id] * lo;
  const uit = { potjes, normaal };
  cache.set(sleutel, uit);
  return uit;
}

/** Verwacht deel overlevers over de voorbeeldpotjes. keer(id) = θ × intensiteit; gewicht(id) = kans om gekozen te worden. */
function voorspel(ref, keer = () => 1, factorGolf = null, gewicht = null) {
  let som = 0, tot = 0;
  for (const p of ref.potjes) {
    let H = 0, g = 1;
    for (const d of p.delen) {
      let h = ONGELUK;
      for (const id of d.ids) h += ref.normaal[id] * keer(id);
      H += h * d.duur * (factorGolf ? factorGolf[d.golf] ?? 1 : 1);
    }
    if (gewicht) for (const id of p.ids) g *= gewicht(id);
    som += g * Math.exp(-H); tot += g;
  }
  return tot ? som / tot : 1;
}

// ---------- Leren ----------

/** Deel van de verwachte doden dat overblijft met de items die tijdens deze ramp gebruikt zijn (1 = geen items, minimaal 0,5). */
function itemFactor(p, id) {
  const h = Number(p.items?.ramp?.[id]?.[1]);
  return h > 0 ? 1 / (1 + Math.min(1, h / p.n)) : 1;
}

/** Eén gemeten potje in stukken waarin steeds dezelfde rampen aan staan: per stuk de geleefde spelers-seconden en de doden. */
function inStukken(p) {
  const eind = p.speltijd;
  const rampen = p.rampen.map(([id, van, tot, golf]) => ({ id, golf, van: Math.max(0, van), tot: Math.min(eind, tot >= eind ? eind : tot + NAWERK) })).filter(r => r.tot > r.van);
  const golfStart = [];
  for (const r of rampen) golfStart[r.golf - 1] = Math.min(golfStart[r.golf - 1] ?? Infinity, r.van);
  const grenzen = [...new Set([0, eind, ...rampen.flatMap(r => [r.van, r.tot])])].sort((a, b) => a - b);
  const stukken = [];
  for (let i = 0; i + 1 < grenzen.length; i++) {
    const van = grenzen[i], tot = grenzen[i + 1], laatste = i + 2 === grenzen.length;
    let T = 0;
    const doden = [];
    for (const [t, oorzaak] of p.spelers) {
      T += Math.max(0, Math.min(t, tot) - van);
      if (oorzaak && t >= van && (t < tot || (laatste && t >= tot))) doden.push(oorzaak);
    }
    if (!T && !doden.length) continue;
    let golf = 0;
    golfStart.forEach((s, g) => { if (s <= van) golf = g; });
    stukken.push({ T, doden, golf, ids: rampen.filter(r => r.van <= van && r.tot >= tot).map(r => r.id) });
  }
  return stukken;
}

/** Hoe zwaar elk potje telt (oud → licht, grote groep → minder dan evenredig, lange avond → begrensd). */
function potjeGewichten(potjes) {
  const n = potjes.length;
  const w = potjes.map((p, i) => 0.5 ** ((n - 1 - i) / HALVERING) / (1 + (p.n - 1) * SAMENHANG));
  for (let i = 0; i < n;) {
    let j = i, som = 0, spelers = 0;
    while (j < n && (j === i || potjes[j].op - potjes[j - 1].op < SESSIE.pauze)) { som += potjes[j].n / (1 + (potjes[j].n - 1) * SAMENHANG); spelers += potjes[j].n; j++; }
    const mag = SESSIE.basis + SESSIE.perSpeler * spelers / (j - i);
    if (som > mag) for (let k = i; k < j; k++) w[k] *= mag / som;
    i = j;
  }
  return w;
}

/**
 * @param {object[]} potjes  meetellende potjes, oud → nieuw: { op: ms, map, n, speltijd, rampen: [[id, van, tot, golf]],
 *                           spelers: [[s geleefd, oorzaak | null]], intensiteit: { id: u } }
 * @param {Record<string, 'primair'|'secundair'>} soorten
 */
function leer(potjes, soorten) {
  potjes = potjes.filter(p => p.n > 0 && p.speltijd > 0 && p.rampen.length);
  const gew = potjeGewichten(potjes), ids = Object.keys(soorten);
  let somN = 0, somW = 0;
  potjes.forEach((p, i) => { somN += gew[i] * p.n; somW += gew[i]; });
  const spelers = somW ? Math.max(1, Math.round(somN / somW)) : 4;
  const ref = referentie(soorten, spelers);
  const maps = [...new Set(potjes.map(p => p.map))];

  const stukken = [];
  let metHulp = 0, zonderHulp = 0;   // verwachte doden in potjes met items, met en zonder die hulp
  potjes.forEach((p, i) => {
    for (const s of inStukken(p)) {
      const wie = s.ids.filter(id => soorten[id]);
      const kaal = wie.map(id => ref.normaal[id] * (p.intensiteit?.[id] ?? 1)), basis = kaal.map((v, k) => v * itemFactor(p, wie[k]));
      if (p.items) kaal.forEach((v, k) => { zonderHulp += gew[i] * s.T * v; metHulp += gew[i] * s.T * basis[k]; });
      stukken.push({ ...s, ids: wie, w: gew[i], g: groep(p.n), m: maps.indexOf(p.map), basis });
    }
  });

  // Schatten in rondes: doden verdelen over de rampen die aan stonden → θ → opnieuw verdelen. Op nummers en getypte
  // rijen, want dit draait op de spelserver (600 potjes ±10 ms).
  const nr = new Map(ids.map((id, i) => [id, i])), N = ids.length;
  for (const s of stukken) { s.i = s.ids.map(id => nr.get(id)); s.di = s.doden.map(o => (s.ids.includes(o) ? nr.get(o) : -1)); }
  const th = new Float64Array(N).fill(1), O = new Float64Array(N), E = new Float64Array(N);
  let ongeluk = 1, niveau = 1;
  const f = { golf: Array(GOLVEN.aantal).fill(1), groep: Array(GROEPEN.length).fill(1), map: maps.map(() => 1) };
  const VELDEN = [['golf', 'golf'], ['groep', 'g'], ['map', 'm']];
  const cf = s => f.golf[s.golf] * f.groep[s.g] * f.map[s.m];
  const som = (s, t) => { let R = ONGELUK * ongeluk; for (let k = 0; k < s.i.length; k++) R += s.basis[k] * t[s.i[k]]; return R; };
  for (let ronde = 0; ronde < 12; ronde++) {
    O.fill(0); E.fill(0);
    let oOng = 0, eOng = 0, totO = 0, totE = 0;
    for (const s of stukken) {
      const c = cf(s) * s.w * s.T;
      for (let k = 0; k < s.i.length; k++) E[s.i[k]] += c * s.basis[k];
      eOng += c * ONGELUK;
      if (!s.di.length) continue;
      const R = som(s, th);
      for (const d of s.di) {
        let rest = s.w;
        if (d >= 0) { O[d] += rest * DIRECT; rest *= 1 - DIRECT; }
        for (let k = 0; k < s.i.length; k++) O[s.i[k]] += rest * s.basis[k] * th[s.i[k]] / R;
        oOng += rest * ONGELUK * ongeluk / R;
      }
    }
    for (let i = 0; i < N; i++) { totO += O[i]; totE += E[i]; }
    niveau = (totO + KRIMP.niveau) / (totE + KRIMP.niveau);
    for (let i = 0; i < N; i++) th[i] = (O[i] + KRIMP.ramp * niveau) / (E[i] + KRIMP.ramp);
    ongeluk = (oOng + 3) / (eOng + 3);
    // Omstandigheden: gekrompen naar 1 en gemiddeld 1, zodat ze het niveau van de rampen niet overnemen.
    for (const [naam, veld] of VELDEN) {
      const o = f[naam].map(() => 0), e = f[naam].map(() => 0);
      for (const s of stukken) { o[s[veld]] += s.w * s.di.length; e[s[veld]] += s.w * s.T * som(s, th) * cf(s) / f[naam][s[veld]]; }
      const nieuw = f[naam].map((_, i) => (o[i] + KRIMP.factor) / (e[i] + KRIMP.factor));
      const te = e.reduce((a, b) => a + b, 0);
      const gem = te ? nieuw.reduce((a, v, i) => a + v * e[i], 0) / te : 1;
      f[naam] = nieuw.map(v => v / gem);
    }
  }
  const theta = Object.fromEntries(ids.map((id, i) => [id, th[i]]));

  // Combinaties: gingen er samen meer of minder mensen dood dan de rampen los voorspellen?
  const paren = {};
  for (const s of stukken) {
    const R = som(s, th);
    for (let a = 0; a < s.ids.length; a++) for (let b = a + 1; b < s.ids.length; b++) {
      const p = paren[paarSleutel(s.ids[a], s.ids[b])] ||= { O: 0, E: 0 };
      p.O += s.w * s.doden.length; p.E += s.w * s.T * R * cf(s);
    }
  }
  for (const [k, p] of Object.entries(paren)) {
    const [a, b] = k.split('+');
    p.samen = (p.O + KRIMP.paar) / (p.E + KRIMP.paar);
    p.zeker = p.E / (p.E + KRIMP.paar);
    p.zwaar = p.samen * (theta[a] * ref.normaal[a] + theta[b] * ref.normaal[b]) / (ref.normaal[a] + ref.normaal[b]);
  }
  const zeker = Object.fromEntries(ids.map((id, i) => [id, E[i] / (E[i] + KRIMP.ramp)]));
  return { soorten, potjes: potjes.length, spelers, theta, zeker, niveau, ongeluk, paren, factor: f, maps, hulp: (metHulp + KRIMP.ramp) / (zonderHulp + KRIMP.ramp) };
}

// ---------- Plannen ----------

/** Nieuwe stand na één meetellend potje: per ramp intensiteit en gewicht, elk hooguit één kleine stap van de vorige. */
function volgendeStand(model, vorige = null) {
  const { theta, soorten } = model, ids = Object.keys(soorten);
  const ref = referentie(soorten, model.spelers), fg = model.factor.golf;
  const was = { u: vorige?.u || {}, w: vorige?.w || {} };
  // Per ramp een deel van de weg naar 'normaal' (alleen wie er duidelijk naast zit), en daarna samen omhoog of omlaag als
  // het geheel buiten het rustgebied valt. Alleen tot de rand van dat gebied: zo blijft hij niet heen en weer gaan.
  const eigen = id => { const x = Math.log(theta[id]); return -0.7 * Math.sign(x) * Math.max(0, Math.abs(x) - GRENS.eigen); };
  const wens = c => {
    const u = {};
    for (const id of ids) {
      let x = c + eigen(id);
      if (theta[id] < 0.7) x = Math.max(0, x);          // wat al weinig doet wordt nooit nog tammer,
      else if (theta[id] > 1.4) x = Math.min(0, x);     // en wat al dodelijk is nooit nog erger
      u[id] = MET_INTENSITEIT.has(id) ? klem(Math.exp(x), GRENS.intensiteit) : 1;
    }
    return u;
  };
  const hulp = model.hulp ?? 1;
  const kans = u => voorspel(ref, id => theta[id] * u[id] * hulp, fg);
  let c = 0;
  const p0 = kans(wens(0));
  if (p0 < DOEL.rust[0] || p0 > DOEL.rust[1]) {
    const naar = p0 < DOEL.rust[0] ? DOEL.rust[0] : DOEL.rust[1];
    let lo = -1, hi = 1;
    for (let i = 0; i < 20; i++) { c = (lo + hi) / 2; if (kans(wens(c)) > naar) lo = c; else hi = c; }
  }
  const doel = wens(c), u = {}, w = {};
  for (const id of ids) {
    if (!MET_INTENSITEIT.has(id)) continue;
    const oud = was.u[id] ?? 1, d = doel[id] - oud;
    u[id] = rond(klem(Math.abs(d) < GRENS.rust && !GRENS.intensiteit.includes(doel[id]) ? oud : oud + klem(d * GRENS.deel, [-GRENS.stap, GRENS.stap]), GRENS.intensiteit));
  }
  // Gewicht: wat ver van normaal blijft komt minder vaak; is het geheel te zwaar of te licht, dan helpt de keuze ook mee.
  const p1 = kans({ ...doel, ...u });
  const scheef = p1 < DOEL.rust[0] ? Math.min(1, (DOEL.rust[0] - p1) / 0.15) : p1 > DOEL.rust[1] ? -Math.min(1, (p1 - DOEL.rust[1]) / 0.15) : 0;
  const zwaar = id => Math.log(theta[id] * (u[id] ?? 1)), gem = ids.reduce((s, id) => s + zwaar(id), 0) / ids.length;
  for (const id of ids) {
    const x = zwaar(id);
    const naar = klem(Math.exp(-0.5 * Math.max(0, Math.abs(x) - 0.35) - 0.8 * scheef * (x - gem)), GRENS.gewicht);
    const oud = was.w[id] ?? 1;
    w[id] = Math.abs(naar - oud) < GRENS.gewichtRust ? oud : rond(klem(oud + klem((naar - oud) * GRENS.deel, [-GRENS.gewichtStap, GRENS.gewichtStap]), GRENS.gewicht));
  }
  return { u, w };
}

/** Factor per combinatie: goed uitgebalanceerde komen iets vaker, te tamme of te dodelijke minder. Onbekend = 1. */
function paarFactoren(model) {
  const uit = {};
  for (const [k, p] of Object.entries(model.paren)) {
    if (p.E < 2) continue;
    const y = Math.abs(Math.log(p.zwaar));
    const v = y <= 0.3 ? (p.E >= 4 ? GRENS.paar[1] : 1) : klem(Math.exp(-0.6 * (y - 0.3)), GRENS.paar);
    if (v !== 1) uit[k] = rond(v);
  }
  return uit;
}

/** Het plan voor één potje: bevroren, dus tijdens het potje verandert er niets. recent = [[rampen vorig potje], [daarvoor], …]. */
function maakPlan(model, stand, recent = []) {
  const kans = {};
  for (const id of Object.keys(model.soorten)) {
    const i = recent.slice(0, VERS.length).findIndex(r => r.includes(id));
    kans[id] = rond(klem((stand.w[id] ?? 1) * (i < 0 ? 1 : VERS[i]), GRENS.kans));
  }
  const ref = referentie(model.soorten, model.spelers);
  return Object.freeze({
    potjes: model.potjes, kans: Object.freeze(kans), intensiteit: Object.freeze({ ...stand.u }), paar: Object.freeze(paarFactoren(model)),
    voorspeld: rond(voorspel(ref, id => model.theta[id] * (stand.u[id] ?? 1) * (model.hulp ?? 1), model.factor.golf, id => stand.w[id] ?? 1)),
  });
}

/** Gewicht van ramp `id` als `erbij` al aan staat of net gekozen is (voor kiesGolf). Altijd > 0. */
function gewichtVan(plan, id, erbij) {
  let p = 1;
  for (const a of erbij) p *= plan.paar[paarSleutel(a, id)] ?? 1;
  return (plan.kans[id] ?? 1) * klem(p, [0.4, 1.3]);
}

/** Advies in gewone taal voor het rapport. */
function advies(model, stand, id) {
  if (model.zeker[id] < 0.4) return 'te weinig gegevens';
  const u = stand.u[id] ?? 1, x = model.theta[id] * u;
  const rand = MET_INTENSITEIT.has(id) ? (u >= GRENS.intensiteit[1] || u <= GRENS.intensiteit[0] ? ' (intensiteit zit al aan de grens: zelf aanpassen)' : '') : ' (alleen met de hand aan te passen)';
  if (x < 0.5) return `doet te weinig${rand}`;
  if (x > 1.9) return `te dodelijk${rand}`;
  return x < 0.7 ? 'aan de lichte kant' : x > 1.45 ? 'aan de zware kant' : 'goed';
}

module.exports = { itemFactor, leer, volgendeStand, maakPlan, gewichtVan, advies, referentie, voorspel, inStukken, potjeGewichten, paarSleutel, zaad,
  DOEL, GRENS, MET_INTENSITEIT, GROEPEN, NAWERK, ZELF_DUUR, ONGELUK };
