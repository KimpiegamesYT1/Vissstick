/**
 * Disasters: de golven tijdens het spel, zoals Hypixel (plan-multiplayer.md §11; onderzoek.md hoofdstuk 2, 4b en 7b).
 *
 * Keuzes van de gebruiker (10 dec 2026):
 *  - 3 golven, spel 3:00. Golf 1 5 s na de start (adempauze, anders slaat de ramp meteen in), golf 2 tussen 30 en
 *    60 s, golf 3 tussen 100 en 130 s (willekeurig binnen het venster; Hypixel volgens de spelersgids).
 *  - Per golf altijd 1 primaire ramp en 75% kans op 1 secundaire.
 *  - Duur zoals de wiki: de meeste rampen blijven tot het einde; De vloer is lava, Zonnevlam, Black-out, Disco! en
 *    Vissstick zegt alleen tot de volgende golf; Atoombom, Aan de grond en Vleermuizen stoppen zelf.
 *  - Nooit samen: zie NOOIT_SAMEN (Hypixel plus wat elkaar tegenspreekt).
 *  - PvP-rampen (PVP_RAMPEN) alleen met minstens 2 levende spelers: alleen spelen moet ook leuk zijn.
 *  - Laatste 20 s: de eindfase (Overstroming stijgt door, rampen/server/overstroming.js).
 *  - Geen ramp twee keer in één spel.
 *  - Zet de beheerder de golven halverwege het spel aan, dan slaan we de golven die al voorbij zijn over
 *    (hooguit één golf per tick): geen inhaalslag van twee golven tegelijk.
 *
 * Los van de lobby en van de klok (tick(nu) in ms), zodat test-golven.js duizenden spellen snel kan doorrekenen.
 * Welke rampen primair/secundair zijn, staat maar op één plek: `soort:` in het browser-deel (js/rampen/<id>.js).
 */

const fs = require('fs');
const path = require('path');

const GOLVEN = {
  momenten: [[5, 5], [30, 60], [100, 130]],   // s na de start van het spel: [vroegst, laatst] per golf
  kansSecundair: 0.75,
  eindfase: 20,                               // s voor het einde
};

// Hoe lang een ramp blijft (de rest: 'blijvend', tot het einde van het spel).
const DUUR = {
  vloerlava: 'golf', zonnevlam: 'golf', blackout: 'golf', disco: 'golf', vissstickzegt: 'golf',
  atoombom: 'zelf', aandegrond: 'zelf', vleermuizen: 'zelf',
  heteaardappel: 'zelf', zuivering: 'zelf', wisselen: 'golf', weerwolf: 'zelf',
};

// Paren die nooit tegelijk aan staan.
// Rampen die om andere spelers vragen (PvP). Alleen spelen: die komen niet (zie kiesGolf).
const PVP_RAMPEN = new Set(['heteaardappel', 'zuivering', 'wisselen', 'weerwolf']);

const NOOIT_SAMEN = [
  ['overstroming', 'vloerlava'],   // Hypixel: lava in water wordt obsidiaan, dan werken ze allebei niet
  ['draken', 'withers'],           // Hypixel: twee vliegende jagers
  ['roodlicht', 'disco'],          // stilstaan en bewegen tegelijk: altijd schade
  ['roodlicht', 'vissstickzegt'],  // "spring" of "draai een rondje" tijdens rood licht
  ['roodlicht', 'stormloop'],      // spelers: stilstaan terwijl een kudde op je af komt
  ['vloerlava', 'brekendegrond'],  // allebei het blok onder je voeten (en dezelfde markering)
  // PvP-rampen (Hete aardappel, Zuivering, Wisselen, Weerwolf).
  ['zuivering', 'roodlicht'],      // PvP vraagt om bewegen/slaan; rood licht straft bewegen
  ['weerwolf', 'zuivering'],       // twee PvP-modi door elkaar (de wolf is immuun voor Zuivering-schade)
  ['weerwolf', 'heteaardappel'],   // twee PvP-modi; de aardappel komt niet door rampImmuun
  ['weerwolf', 'roodlicht'],       // de wolf moet jagen; rood licht straft bewegen
  ['wisselen', 'vloerlava'],       // onderzoek 7b: je wordt op een blok gezet dat lava wordt
  ['wisselen', 'zinkgat'],         // wisselen bij/boven een gat geeft val- of leegtedoden
  ['wisselen', 'overstroming'],    // wisselen in diep/stijgend water is niet te overzien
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

function botst(a, b) { return NOOIT_SAMEN.some(([x, y]) => (x === a && y === b) || (x === b && y === a)); }

/**
 * Welke rampen in deze golf komen.
 * @param {object} o
 * @param {Record<string, 'primair'|'secundair'>} o.soorten
 * @param {Set<string>} o.actief   wat nu aan staat (de golframpen van de vorige golf zijn al gestopt)
 * @param {Set<string>} o.gehad    wat dit spel al aan stond (komt niet terug)
 * @param {boolean} [o.pvp]        false: geen PvP-rampen (te weinig spelers)
 * @returns {string[]}
 */
function kiesGolf({ soorten, actief, gehad, random = Math.random, kansSecundair = GOLVEN.kansSecundair, uit = () => false, pvp = true }) {
  const gekozen = [];
  const mag = id => !gehad.has(id) && !actief.has(id) && !uit(id) && (pvp || !PVP_RAMPEN.has(id)) &&
    ![...actief, ...gekozen].some(a => botst(a, id));
  const trek = soort => {
    const lijst = Object.keys(soorten).filter(id => soorten[id] === soort && mag(id));
    return lijst.length ? lijst[Math.floor(random() * lijst.length)] : null;
  };
  const p = trek('primair');
  if (p) gekozen.push(p);
  if (random() < kansSecundair) { const s = trek('secundair'); if (s) gekozen.push(s); }
  return gekozen;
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
   * @param {() => boolean} [o.pvp]     mag er nu een PvP-ramp komen? (minstens 2 levende spelers)
   */
  constructor({ rampen, soorten, speltijd, cfg = {}, random = Math.random, opGolf = () => {}, uit = () => false, pvp = () => true, log = () => {} }) {
    this.rampen = rampen; this.soorten = soorten; this.speltijd = speltijd;
    this.cfg = { ...GOLVEN, ...cfg }; this.random = random; this.opGolf = opGolf; this.uit = uit; this.pvp = pvp; this.log = log;
    this.nr = 0; this.momenten = []; this.eind = 0; this.eindfaseGedaan = false;
    this.golfRampen = [];   // rampen met duur 'golf' van de huidige golf
  }

  get van() { return this.momenten.length; }

  start(nu) {
    this.momenten = this.cfg.momenten.map(([a, b]) => nu + (a + this.random() * (b - a)) * 1000);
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
    }
  }

  golf() {
    this.nr++;
    for (const id of this.golfRampen) this.rampen.stop(id);
    this.golfRampen = [];
    const pvp = this.pvp();
    const ids = kiesGolf({ soorten: this.soorten, actief: new Set(this.rampen.active.keys()), gehad: new Set(this.rampen.gehad),
      random: this.random, kansSecundair: this.cfg.kansSecundair, uit: this.uit, pvp });
    this.opGolf(this.nr, this.van, ids);
    for (const id of ids) {
      if (!this.rampen.start(id)) continue;
      if (DUUR[id] === 'golf') this.golfRampen.push(id);
    }
    this.log(`golf ${this.nr}/${this.van}${pvp ? '' : ' (solo: geen PvP)'}: ${ids.join(', ') || 'niets'}`);
  }
}

module.exports = { Golven, kiesGolf, leesSoorten, botst, GOLVEN, DUUR, NOOIT_SAMEN, PVP_RAMPEN };
