// Nagespeelde potjes voor de zelflerende balans (test-balans.js). GEEN echte spelersdata: elke ramp krijgt een verzonnen,
// verborgen dodelijkheid, en de balans ziet alleen wat de server ook zou meten (tijden en oorzaken).

const { kiesGolf, planGolven, DUUR } = require('../../../modules/disasters/golven');
const { gewichtVan, referentie, maakPlan, leer, volgendeStand, zaad, ZELF_DUUR, ONGELUK, MET_INTENSITEIT } = require('../../../modules/disasters/balans');

const normaalVerdeeld = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

/** Een verzonnen wereld. zwaarte = alles × zoveel, spreiding = hoe ver rampen uit elkaar liggen (log-schaal),
 *  werking = hoe sterk intensiteit de dodelijkheid verandert (1 = evenredig, zoals het model aanneemt). */
function maakWereld({ soorten, seed = 1, zwaarte = 1, spreiding = 0.5, werking = 1, golf = [0.8, 1, 1.25] }) {
  const r = zaad(seed), ref = referentie(soorten, 4), dodelijk = {}, samen = {};
  const ids = Object.keys(soorten);
  for (const id of ids) dodelijk[id] = ref.normaal[id] * zwaarte * Math.exp(normaalVerdeeld(r) * spreiding);
  for (let k = 0; k < 25; k++) samen[[ids[r() * ids.length | 0], ids[r() * ids.length | 0]].sort().join('+')] = Math.exp(normaalVerdeeld(r) * 0.5);
  return { soorten, dodelijk, samen, werking, golf, ref };
}

/** De golven van één potje, met de echte regels: { speltijd, rampen: [[id, van, tot, golf]] }. */
function kiesPotje(w, plan, n, r) {
  const { momenten, speltijd } = planGolven(r);
  const gehad = new Set(), rampen = [];
  momenten.forEach((nu, g) => {
    const actief = new Set(rampen.filter(a => a[2] > nu).map(a => a[0]));
    for (const id of kiesGolf({ soorten: w.soorten, actief, gehad, random: r, pvp: n, golf: g + 1, gewicht: plan && ((id2, erbij) => gewichtVan(plan, id2, erbij)) })) {
      rampen.push([id, nu, Math.min(speltijd, DUUR[id] === 'golf' ? momenten[g + 1] ?? speltijd : speltijd, nu + (ZELF_DUUR[id] ?? Infinity)), g + 1]);
      gehad.add(id);
    }
  });
  return { speltijd, rampen };
}

/** Echte (verborgen) kans per seconde op tijd t: [totaal, [[id, deel], …]]. */
function gevaar(w, plan, p, t, golfNr) {
  const aan = p.rampen.filter(a => a[1] <= t && a[2] > t);
  let samen = 1;
  for (let a = 0; a < aan.length; a++) for (let b = a + 1; b < aan.length; b++) samen *= w.samen[[aan[a][0], aan[b][0]].sort().join('+')] ?? 1;
  const f = w.golf[golfNr - 1] * samen;
  const delen = aan.map(a => [a[0], f * w.dodelijk[a[0]] * (plan?.intensiteit[a[0]] ?? 1) ** w.werking]);
  return [f * ONGELUK + delen.reduce((s, d) => s + d[1], 0), delen];
}
const golfOp = (p, t) => p.rampen.reduce((g, a) => (a[1] <= t ? Math.max(g, a[3]) : g), 1);

/** Speel één potje na. spelers = [vaardigheid, …] (1 = gewoon, 5 = gaat vijf keer zo snel dood). */
function speel(w, plan, spelers, r, op) {
  const p = kiesPotje(w, plan, spelers.length, r), uit = [];
  let eind = 0;
  for (const v of spelers) {
    let t = 0, dood = null;
    for (; t < p.speltijd && !dood; t++) {
      const [h, delen] = gevaar(w, plan, p, t, golfOp(p, t));
      if (r() >= 1 - Math.exp(-h * v)) continue;
      let k = r() * h;
      dood = 'val';
      for (const [id, d] of delen) if ((k -= d) < 0) { dood = r() < 0.6 ? id : 'val'; break; }   // 40% sterft 'door een val'
    }
    uit.push([Math.min(t, p.speltijd), dood]);
    eind = Math.max(eind, dood ? t : p.speltijd);
  }
  const intensiteit = {};
  for (const [id] of p.rampen) if (plan?.intensiteit[id] !== undefined) intensiteit[id] = plan.intensiteit[id];
  // Iedereen dood = potje eerder klaar.
  return { op, map: 'sim', n: spelers.length, speltijd: eind, rampen: p.rampen.filter(a => a[1] < eind).map(a => [a[0], a[1], Math.min(a[2], eind), a[3]]),
    spelers: uit.sort((a, b) => a[0] - b[0]), intensiteit };
}

/** Het echte verwachte deel overlevers van een gewone speler met dit plan (zonder dobbelruis van losse doden). */
function echteOverleving(w, plan, n = 5, potjes = 800, seed = 99) {
  const r = zaad(seed);
  let som = 0;
  for (let k = 0; k < potjes; k++) {
    const p = kiesPotje(w, plan, n, r);
    let H = 0;
    for (let t = 0; t < p.speltijd; t += 5) H += 5 * gevaar(w, plan, p, t, golfOp(p, t))[0];
    som += Math.exp(-H);
  }
  return som / potjes;
}

/** Een reeks potjes met leren ertussen. groep(k, r) geeft de vaardigheden van de spelers van potje k. */
function reeks(w, { potjes, groep, seed = 7, perAvond = 8, opPotje = () => {} }) {
  const r = zaad(seed), log = [];
  let stand = { u: {}, w: {} }, recent = [], model = leer([], w.soorten), plan = maakPlan(model, stand, recent), op = 1e12;
  for (let k = 0; k < potjes; k++) {
    op += k % perAvond ? 5 * 60e3 : 12 * 3600e3;
    const p = speel(w, plan, groep(k, r), r, op);
    log.push(p); if (log.length > 600) log.shift();
    recent = [p.rampen.map(a => a[0]), ...recent].slice(0, 3);
    model = leer(log, w.soorten);
    stand = volgendeStand(model, stand);
    plan = maakPlan(model, stand, recent);
    opPotje(k, p, stand, plan, model);
  }
  return { stand, plan, model, vast: maakPlan(model, stand, []) };
}

module.exports = { maakWereld, speel, reeks, echteOverleving, MET_INTENSITEIT };
