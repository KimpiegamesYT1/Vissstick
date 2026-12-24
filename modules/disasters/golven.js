/**
 * Disasters: de golven tijdens het spel, zoals Hypixel (plan-multiplayer.md §11; onderzoek.md hoofdstuk 2, 4b en 7b).
 *
 * Keuzes van de gebruiker (10 dec 2026):
 *  - 3 golven. Sinds 13 dec 2026 zoals Hypixel (forum-onderzoek.md, developer): elke golf duurt willekeurig 50-80 s,
 *    dus een spel 2:35-4:05 (golf 1 meteen bij de start; 15 dec 2026, was 5 s adempauze). planGolven() rekent dat uit vóór het spel begint,
 *    de lobby zet de speltijd erop. Met een vaste speltijd (tests, devserver) gelden de oude momenten: golf 1 meteen,
 *    golf 2 tussen 30 en 60 s, golf 3 tussen 100 en 130 s.
 *  - Per golf altijd 1 primaire ramp en 75% kans op 1 secundaire; golf 1 altijd allebei (15 dec 2026).
 *  - Duur zoals de wiki: de meeste rampen blijven tot het einde; De vloer is lava, Zonnevlam, Black-out, Disco! en
 *    Vissstick zegt alleen tot de volgende golf; Atoombom, Aan de grond en Vleermuizen stoppen zelf.
 *  - Nooit samen: zie NOOIT_SAMEN (Hypixel plus wat elkaar tegenspreekt).
 *  - PvP-rampen alleen met genoeg levende spelers (PVP_MIN; Hypixel heeft hogere minimums, wij lager omdat er vaak
 *    weinig spelers zijn): Zuivering en Weerwolf 4, Hete aardappel 3, Wisselen 2 en ook Aan de ketting 2 (24 dec 2026: alleen aan een anker
 *    lopen was niet leuk). Weerwolf nooit in golf 3 (Hypixel).
 *  - Laatste 20 s: de eindfase. Elke ramp die aan staat wordt heftiger (server.eindfase in rampen/server/*.js:
 *    Overstroming stijgt door, regens 2× zoveel, draken sneller, ...; 15 dec 2026), en de browsers krijgen een melding.
 *  - Geen ramp twee keer in één spel.
 *  - Een golf wordt als geheel gekozen: genoeg te doen, en rampen in de golf die bij ze past (druk.js, rampkeuze.md; 24 dec 2026).
 *  - Zet de beheerder de golven halverwege het spel aan, dan slaan we de golven die al voorbij zijn over
 *    (hooguit één golf per tick): geen inhaalslag van twee golven tegelijk.
 *
 * Los van de lobby en van de klok (tick(nu) in ms), zodat test-golven.js duizenden spellen snel kan doorrekenen.
 * Welke rampen primair/secundair zijn, staat maar op één plek: `soort:` in het browser-deel (js/rampen/<id>.js).
 */

const fs = require('fs');
const path = require('path');
const { pastInGolf } = require('./druk');

const GOLVEN = {
  aantal: 3,                                  // golven per spel
  eersteNa: 0,                                // s na de start: golf 1 (meteen na het aftellen; was 5)
  duur: [50, 80],                             // s per golf (willekeurig), zoals Hypixel
  momenten: [[0, 0], [30, 60], [100, 130]],   // alleen bij een vaste speltijd: s na de start, [vroegst, laatst] per golf
  kansSecundair: 0.75,
  altijdSecundairInGolf: [1],                 // golven met altijd een secundaire ramp (15 dec 2026: golf 1 altijd 2 rampen)
  eindfase: 20,                               // s voor het einde
};

// Hoe lang een ramp blijft (de rest: 'blijvend', tot het einde van het spel).
const DUUR = {
  vloerlava: 'golf', zonnevlam: 'golf', blackout: 'golf', disco: 'golf', vissstickzegt: 'golf',
  atoombom: 'zelf', aandegrond: 'zelf', vleermuizen: 'zelf',
  heteaardappel: 'zelf', zuivering: 'zelf', wisselen: 'golf', weerwolf: 'zelf',
  ketting: 'golf',
};

// Paren die nooit tegelijk aan staan.
// Rampen die om andere spelers vragen (PvP). Alleen spelen: die komen niet (zie kiesGolf).
const PVP_RAMPEN = new Set(['heteaardappel', 'zuivering', 'wisselen', 'weerwolf']);
// Minimum aantal levende spelers per ramp (PvP en Aan de ketting), en golven waarin een ramp nooit komt.
const PVP_MIN = { ketting: 2, zuivering: 4, weerwolf: 4, heteaardappel: 3, wisselen: 2 };
const NIET_IN_GOLF = { weerwolf: [3] };

/** De golven van één spel vooraf: { momenten: [s na de start], speltijd: s }. */
function planGolven(random = Math.random, cfg = GOLVEN) {
  const momenten = [];
  let t = cfg.eersteNa;
  for (let g = 0; g < cfg.aantal; g++) {
    momenten.push(t);
    t += cfg.duur[0] + random() * (cfg.duur[1] - cfg.duur[0]);
  }
  return { momenten, speltijd: Math.round(t) };
}

const NOOIT_SAMEN = [
  ['overstroming', 'vloerlava'],   // Hypixel: lava in water wordt obsidiaan, dan werken ze allebei niet
  ['draken', 'withers'],           // Hypixel: twee vliegende jagers
  ['roodlicht', 'disco'],          // stilstaan en bewegen tegelijk: altijd schade
  ['roodlicht', 'vissstickzegt'],  // "spring" of "draai een rondje" tijdens rood licht
  ['roodlicht', 'stormloop'],      // spelers: stilstaan terwijl een kudde op je af komt
  ['roodlicht', 'vloerlava'],      // forum: stilstaan op een blok dat lava wordt
  ['roodlicht', 'earthquake'],     // over een bevingsgolf moet je springen; rood licht straft dat
  ['roodlicht', 'brekendegrond'],  // net als lava: stilstaan laat je blok na 2,25 s wegvallen, bewegen kost 3 hartjes
  ['roodlicht', 'bliksem'],        // wie 3 s stilstaat krijgt de volgende inslag zeker
  ['roodlicht', 'heteaardappel'],  // de drager moet iemand tikken; rood licht straft bewegen
  ['vissstickzegt', 'earthquake'], // "Spring!" zonder "Vissstick zegt" of "Sluip" precies als er een golf komt
  ['vloerlava', 'brekendegrond'],  // allebei het blok onder je voeten (en dezelfde markering)
  // PvP-rampen (Hete aardappel, Zuivering, Wisselen, Weerwolf).
  ['zuivering', 'roodlicht'],      // PvP vraagt om bewegen/slaan; rood licht straft bewegen
  ['weerwolf', 'zuivering'],       // twee PvP-modi door elkaar (de wolf is immuun voor Zuivering-schade)
  ['weerwolf', 'heteaardappel'],   // twee PvP-modi; de aardappel komt niet door rampImmuun
  ['weerwolf', 'roodlicht'],       // de wolf moet jagen; rood licht straft bewegen
  ['wisselen', 'vloerlava'],       // onderzoek 7b: je wordt op een blok gezet dat lava wordt
  ['wisselen', 'zinkgat'],         // wisselen bij/boven een gat geeft val- of leegtedoden
  ['wisselen', 'overstroming'],    // wisselen in diep/stijgend water is niet te overzien
  // Laserveger: springen of bukken op het juiste moment.
  ['laserveger', 'earthquake'],    // twee keer "SPRING NU!" door elkaar, en het lijkt op elkaar
  ['laserveger', 'aandegrond'],    // niet kunnen springen
  ['laserveger', 'gravityshift'],  // zwevend raakt geen balk je
  ['laserveger', 'roodlicht'],     // springen moet, bewegen mag niet
  ['laserveger', 'vissstickzegt'], // tegenstrijdige opdrachten "spring" en "sluip"
  // Aan de ketting: je wordt getrokken en moet bij je maatje blijven.
  ['ketting', 'wisselen'],         // wisselen breekt elke ketting
  ['ketting', 'weerwolf'],         // vast aan de wolf, of de wolf die niet kan jagen
  ['ketting', 'zuivering'],        // vast aan wie jou slaat
  ['ketting', 'heteaardappel'],    // niet weg kunnen van wie je tikt
  ['ketting', 'tornado'],          // allebei trekken ze aan je; de tornado tilt een heel paar mee
  ['ketting', 'vleermuizen'],      // de vleermuizen duwen je steeds weg van je maatje
  ['ketting', 'roodlicht'],        // de trek telt als bewegen
  ['ketting', 'gravityshift'],     // zwevend met omgedraaide besturing aan een ketting is niet te sturen
];

const RAMPEN_DIR = path.join(__dirname, '../../web/disasters/js/rampen');

/** soort per ramp-id uit `soort: 'primair' | 'secundair'` in het browser-deel. Onbekend → niet in de golven. */
function leesSoorten(ids) {
  const uit = {};
  for (const id of ids) {
    try {
      const m = /soort:\s*'(primair|secundair)'/.exec(fs.readFileSync(path.join(RAMPEN_DIR, `${id}.js`), 'utf8'));
      if (m) uit[id] = m[1];
    } catch { /* geen browser-deel */ }
  }
  return uit;
}

const BOTST = new Set(NOOIT_SAMEN.flatMap(([a, b]) => [`${a}+${b}`, `${b}+${a}`]));
function botst(a, b) { return BOTST.has(`${a}+${b}`); }

/**
 * Welke rampen in deze golf komen.
 * @param {object} o
 * @param {Record<string, 'primair'|'secundair'>} o.soorten
 * @param {Set<string>} o.actief   wat nu aan staat (de golframpen van de vorige golf zijn al gestopt)
 * @param {Set<string>} o.gehad    wat dit spel al aan stond (komt niet terug)
 * @param {boolean|number} [o.pvp] aantal levende spelers voor de PvP-rampen (true = genoeg, false = geen PvP)
 * @param {number} [o.golf]        nummer van de golf (1..3), voor NIET_IN_GOLF
 * @param {(id, erbij: string[]) => number} [o.gewicht]  kans van een ramp naast wat al aan staat of net gekozen is
 *        (balans.js); alleen binnen de regels hierboven. Zonder gewicht heeft elke ramp evenveel kans.
 * @returns {string[]}
 */
function kiesGolf({ soorten, actief, gehad, random = Math.random, kansSecundair = GOLVEN.kansSecundair, uit = () => false, pvp = true, golf = 0, gewicht = null }) {
  const spelers = pvp === true ? Infinity : pvp === false ? 0 : pvp;
  const pvpMag = id => spelers >= (PVP_MIN[id] ?? (PVP_RAMPEN.has(id) ? 2 : 0));
  const mag = id => !gehad.has(id) && !actief.has(id) && !uit(id) && pvpMag(id) && !NIET_IN_GOLF[id]?.includes(golf) &&
    ![...actief].some(a => botst(a, id));
  // De golf als geheel: alle toegestane keuzes (primair, of primair + secundair) wegen op hoe vaak elke ramp mag komen
  // (gewicht) en of er samen met wat al aan staat genoeg gebeurt (druk.js). Zo krijgt een rustige ramp een drukke erbij.
  const al = [...actief], ids = soort => Object.keys(soorten).filter(id => soorten[id] === soort && mag(id));
  const metSecundair = GOLVEN.altijdSecundairInGolf.includes(golf) || random() < kansSecundair;
  const eerste = ids('primair'), tweede = metSecundair ? ids('secundair') : [];
  const keuzes = [], w = [];
  const erbij = (keuze, g) => { keuzes.push(keuze); w.push(g * pastInGolf(keuze, al, golf)); };
  for (const p of eerste) {
    const g = gewicht ? gewicht(p, al) : 1, past = tweede.filter(s => !botst(p, s));
    if (!past.length) erbij([p], g);
    for (const s of past) erbij([p, s], g * (gewicht ? gewicht(s, [...al, p]) : 1));
  }
  if (!eerste.length) for (const s of tweede) erbij([s], gewicht ? gewicht(s, al) : 1);
  if (!keuzes.length) return [];
  let r = random() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < keuzes.length; i++) if ((r -= w[i]) < 0) return keuzes[i];
  return keuzes[keuzes.length - 1];
}

class Golven {
  /**
   * @param {object} o
   * @param {{ start(id), stop(id), active: Map, gehad: string[], eindfase() }} o.rampen  ServerRampen
   * @param {Record<string, string>} o.soorten
   * @param {number} o.speltijd   s
   * @param {object} [o.cfg]      overschrijft GOLVEN
   * @param {(nr, van, ids) => void} [o.opGolf]
   * @param {(id) => boolean} [o.uit]   ramp kan niet op deze map
   * @param {() => boolean|number} [o.pvp]  aantal levende spelers voor PvP-rampen (of true/false)
   * @param {{ momenten: number[] }} [o.plan]  uit planGolven(); zonder plan de vaste momenten uit cfg
   * @param {(id, erbij: string[]) => number} [o.gewicht]  zie kiesGolf (zelflerende balans, het hele spel hetzelfde)
   */
  constructor({ rampen, soorten, speltijd, cfg = {}, random = Math.random, opGolf = () => {}, opEindfase = () => {}, uit = () => false, pvp = () => true, plan = null, gewicht = null, log = () => {} }) {
    this.rampen = rampen; this.soorten = soorten; this.speltijd = speltijd; this.plan = plan;
    this.cfg = { ...GOLVEN, ...cfg }; this.random = random; this.opGolf = opGolf; this.opEindfase = opEindfase; this.uit = uit; this.pvp = pvp; this.gewicht = gewicht; this.log = log;
    this.nr = 0; this.momenten = []; this.eind = 0; this.eindfaseGedaan = false;
    this.golfRampen = [];   // rampen met duur 'golf' van de huidige golf
  }

  get van() { return this.momenten.length; }

  start(nu) {
    this.momenten = this.plan ? this.plan.momenten.map(s => nu + s * 1000)
      : this.cfg.momenten.map(([a, b]) => nu + (a + this.random() * (b - a)) * 1000);
    this.eind = nu + this.speltijd * 1000;
    this.nr = 0; this.eindfaseGedaan = false; this.golfRampen = [];
  }

  /** De volgende golf nu (testmenu). */
  nuVolgende(nu) { if (this.nr < this.van) { this.momenten[this.nr] = nu; this.tick(nu); } }

  tick(nu) {
    // Hooguit één golf per tick. Een golf waarvan het moment al voorbij is (de beheerder zette de golven later
    // aan) halen we niet met terugwerkende kracht in: we schuiven op naar de laatste die nu hoort en doen die.
    if (this.nr < this.van && nu >= this.momenten[this.nr]) {
      while (this.nr < this.van - 1 && nu >= this.momenten[this.nr + 1]) this.nr++;
      this.golf();
    }
    if (!this.eindfaseGedaan && this.eind && nu >= this.eind - this.cfg.eindfase * 1000) {
      this.eindfaseGedaan = true;
      this.rampen.eindfase();
      this.opEindfase(this.cfg.eindfase);
    }
  }

  golf() {
    this.nr++;
    for (const id of this.golfRampen) this.rampen.stop(id);
    this.golfRampen = [];
    const pvp = this.pvp();
    const ids = kiesGolf({ soorten: this.soorten, actief: new Set(this.rampen.active.keys()), gehad: new Set(this.rampen.gehad),
      random: this.random, kansSecundair: this.cfg.kansSecundair, uit: this.uit, pvp, golf: this.nr, gewicht: this.gewicht });
    this.opGolf(this.nr, this.van, ids);
    for (const id of ids) {
      if (!this.rampen.start(id)) continue;
      if (DUUR[id] === 'golf') this.golfRampen.push(id);
    }
    this.log(`golf ${this.nr}/${this.van}${pvp === true || pvp >= 2 ? '' : ' (solo: geen PvP)'}: ${ids.join(', ') || 'niets'}`);
  }
}

module.exports = { Golven, kiesGolf, planGolven, leesSoorten, botst, GOLVEN, DUUR, NOOIT_SAMEN, PVP_RAMPEN, PVP_MIN, NIET_IN_GOLF };
