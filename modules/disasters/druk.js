/**
 * Disasters: hoeveel een ramp de spelers te doen geeft, en welke golf bij hem past (docs/disasters/rampkeuze.md).
 * golven.js kiest hiermee een golf als geheel, zodat er altijd genoeg gebeurt en een rustige ramp gezelschap krijgt.
 */

// [begin, later]: deel van de tijd dat je er iets mee moet, in de eerste 25 s en daarna (0 = niets, 1 = voortdurend).
// Gemeten met elke ramp alleen op alle 8 maps (24 dec 2026). Waar de opdracht zelf je bezighoudt ziet de meting te
// weinig (springen voor de laser, blijven bewegen); die waarden zijn een schatting en staan met een *.
const DRUK = {
  // Meteen en overal
  vloerlava: [0.9, 0.95], brekendegrond: [0.7, 0.75], vleermuizen: [0.85, 0.5], disco: [0.8, 0.8] /* * */,
  vissstickzegt: [0.7, 0.75] /* * */, laserveger: [0.6, 0.7] /* * */, roodlicht: [0.6, 0.65] /* * */,
  withers: [0.5, 0.65], zonnevlam: [0.5, 0.55], zuurregen: [0.4, 0.4], tntregen: [0.35, 0.4], bliksem: [0.35, 0.4],
  // Komt op gang
  zombies: [0.25, 0.6], overstroming: [0.25, 0.5], earthquake: [0.35, 0.45] /* * */, stormloop: [0.25, 0.35] /* * */,
  draken: [0.15, 0.3], zinkgat: [0.05, 0.4],
  // Vaak op een andere plek dan jij
  meteoren: [0.2, 0.25], aambeeldregen: [0.2, 0.25], tornado: [0.15, 0.15], atoombom: [0.25, 0] /* * */,
  // Hangt van de andere spelers af
  zuivering: [0.5, 0.4] /* * */, heteaardappel: [0.5, 0.2] /* * */, ketting: [0.15, 0.35] /* * */,
  wisselen: [0.35, 0.35] /* * */, weerwolf: [0.15, 0.2] /* * */,
  // Versterkers: alleen iets waard als er al gevaar is
  gravityshift: [0.3, 0.05] /* * */, drunk: [0.15, 0.1] /* * */, blackout: [0.1, 0.1] /* * */, halfleven: [0.05, 0.05], aandegrond: [0.05, 0.05],
};
const ONBEKEND = [0.3, 0.3];   // nieuwe ramp die hier nog niet staat

// Zoveel drukte wil een golf minstens: pakkend begin, dan opbouwen naar het eind.
const DOEL_DRUK = [0.6, 0.65, 0.75];
const MINST = 0.03;            // ook een te rustige golf houdt een kleine kans, zodat niets helemaal verdwijnt
const DEEL_BEGIN = 0.4;        // de eerste 25 s zijn ±40% van een golf

// Past een ramp bij deze golf? [golf 1, 2, 3], 1 = gewoon.
const GOLF_FACTOR = {
  overstroming: [1.4, 1, 0.4],     // het water heeft tijd nodig om te stijgen
  zombies: [1.3, 1, 0.7],          // elke 14 s een grotere groep
  zinkgat: [1, 1.2, 0.4],          // is pas na 75 s uitgegroeid
  halfleven: [0.4, 1, 1.4],        // spannend als er al veel aan staat
  zuivering: [0.2, 1, 1.3],        // de halve groep dood in golf 1 = lang toekijken
  heteaardappel: [0.4, 1, 1.2],    // idem, voor de drager
  weerwolf: [0.8, 1.6, 1],         // jaagt op één speler tegelijk; golf 3 mag niet (NIET_IN_GOLF)
  roodlicht: [0.6, 1.5, 1.5],      // blijft tot het einde aan: vanaf golf 1 wordt dat vermoeiend
};

/** Drukte van een golf (0-1): kans dat er op een willekeurig moment iets is. nieuw = begint nu, al = stond al aan. */
function drukVan(nieuw, al = []) {
  let begin = 1, later = 1;
  for (const id of nieuw) { const d = DRUK[id] || ONBEKEND; begin *= 1 - d[0]; later *= 1 - d[1]; }
  for (const id of al) { const d = (DRUK[id] || ONBEKEND)[1]; begin *= 1 - d; later *= 1 - d; }
  return DEEL_BEGIN * (1 - begin) + (1 - DEEL_BEGIN) * (1 - later);
}

/** Gewicht van deze keuze in deze golf: 1 als er genoeg gebeurt, snel minder als het rustiger is. */
function pastInGolf(nieuw, al, golf) {
  const doel = DOEL_DRUK[golf - 1];
  if (!doel) return 1;
  let g = Math.max(MINST, Math.min(1, drukVan(nieuw, al) / doel) ** 5);
  for (const id of nieuw) g *= GOLF_FACTOR[id]?.[golf - 1] ?? 1;
  return g;
}

module.exports = { DRUK, DOEL_DRUK, GOLF_FACTOR, drukVan, pastInGolf };
