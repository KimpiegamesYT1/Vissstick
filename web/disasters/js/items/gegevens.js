// Items: ALLE getallen op één plek, voor server en browser (docs/disasters/items.md). Zonder Three.js.
// Tijden in seconden, schade en genezing in halve hartjes, afstanden in blokken, snelheden in blokken per tick.

export const REGELS = {
  slots: 9,
  // Verschijnen. Tussen twee items: basis / wortel(levende spelers), met een ondergrens; zo krijgt een speler alleen
  // genoeg te doen en ligt het bij 20 spelers niet vol.
  eersteNa: 6, tussen: 19, tussenMin: 4, spreiding: 0.25,
  tegelijk: [4, 10],        // hooguit zoveel liggen er: 3 + aantal spelers / 3, binnen deze grenzen
  maxGrond: 32,             // vaste bovengrens, met wat spelers lieten vallen erbij
  // Verdwijnen (Hypixel: niet zolang iemand binnen 20 blokken en 1,5 blok hoogte is).
  blijft: 45, blijftMax: 100, houdVast: [20, 1.5], gevallenBlijft: 25,
  nietNaast: 6,             // geen item vlak naast een speler (niet kamperen op een plek)
  ideaal: 25,               // van drie vrije plekken die waarvan de dichtste speler ongeveer zo ver weg is
  // Oppakken.
  bereik: 1.0, onder: 0.6, boven: 1.9, eigenWacht: 1.5,
  // Gebruiken.
  tussenGebruik: 0.25, reik: 4.5,
  laatVallen: 5,            // hooguit zoveel stapels bij je dood
  maxPads: 12, maxVlucht: 24,
};

// soort: hoe het werkt. max: zoveel mag je er dragen. stapel: samen in één vakje, geeft: aantal per keer oppakken.
// kans: gewicht per niveau van de plek (1 = bereikbaar, 3 = lastig). alleen: komt alleen als die ramp aan staat.
// hulp: geschat hoeveel van een leven één keer gebruiken redt (kleding zonder slijtage: één keer aantrekken). ALLEEN voor de
//   zelflerende balans, zodat een ramp niet te makkelijk lijkt doordat spelers zich genazen (balans-meting.js).
// bij: gewicht × 3 als een van die rampen aan staat. cd: wachttijd na gebruik. duur: hoe lang het effect werkt.
export const ITEMS = {
  genezing:    { naam: 'Geneesdrank', hulp: 0.4, kleur: 'rood', soort: 'drank', max: 2, cd: 12, heel: 8, kans: [5, 8, 13] },
  snelheid:    { naam: 'Snelheidsdrank', hulp: 0.1, kleur: 'cyaan', soort: 'drank', max: 2, cd: 1, duur: 20, kans: [11, 8, 5] },
  sprong:      { naam: 'Springdrank', hulp: 0.1, kleur: 'groen', soort: 'drank', max: 2, cd: 1, duur: 20, kans: [9, 8, 5], bij: ['aandegrond'] },
  onzichtbaar: { naam: 'Onzichtbaarheidsdrank', hulp: 0.15, kleur: 'grijs', soort: 'drank', max: 1, cd: 1, duur: 15, kans: [3, 6, 8], bij: ['zombies', 'withers', 'vleermuizen'] },
  vuurvast:    { naam: 'Vuurdrank', hulp: 0.3, kleur: 'oranje', soort: 'drank', max: 1, cd: 1, duur: 12, kans: [4, 6, 7], bij: ['vloerlava', 'zonnevlam', 'meteoren'] },
  melk:        { naam: 'Emmer melk', hulp: 0.15, kleur: 'wit', soort: 'drank', max: 1, cd: 1, duur: 15, kans: [3, 3, 2], bij: ['blackout', 'drunk', 'withers'] },
  waterbak:    { naam: 'Emmer water', hulp: 0.1, kleur: 'blauw', soort: 'plaats', max: 2, cd: 1, kans: [8, 8, 7] },
  lanceer:     { naam: 'Lanceerplatform', hulp: 0.1, kleur: 'groen', soort: 'plaats', max: 2, cd: 1, kans: [5, 8, 8] },
  boot:        { naam: 'Boot', hulp: 0.3, kleur: 'geel', soort: 'boot', max: 1, cd: 1, duur: 25, kans: [14, 12, 10], alleen: ['overstroming'] },
  parel:       { naam: 'Teleportparel', hulp: 0.25, kleur: 'cyaan', soort: 'gooi', max: 2, cd: 2, kans: [3, 7, 13] },
  sneeuwbal:   { naam: 'Sneeuwballen', hulp: 0.01, kleur: 'wit', soort: 'gooi', max: 16, stapel: true, geeft: 8, cd: 0.25, kans: [11, 8, 5], bij: ['draken', 'zombies', 'vleermuizen'] },
  gooitnt:     { naam: 'Gooi-TNT', hulp: 0.03, kleur: 'rood', soort: 'gooi', max: 2, cd: 2, kans: [6, 7, 6], bij: ['zombies'] },
  zwaard:      { naam: 'Stenen zwaard', hulp: 0.02, kleur: 'grijs', soort: 'zwaard', max: 1, slijt: 12, extra: 2, kans: [2, 3, 3], bij: ['zombies', 'zuivering', 'weerwolf'] },
  veiligheidshelm: { naam: 'Veiligheidshelm', hulp: 0.08, kleur: 'geel', soort: 'draag', plek: 'hoofd', max: 1, slijt: 10, kans: [4, 6, 8], bij: ['zuurregen', 'aambeeldregen'] },
  veerlaarzen: { naam: 'Veerlaarzen', hulp: 0.25, kleur: 'wit', soort: 'draag', plek: 'voeten', max: 1, slijt: 4, kans: [4, 6, 8] },
  flippers:    { naam: 'Flippers', hulp: 0.2, kleur: 'blauw', soort: 'draag', plek: 'voeten', max: 1, kans: [12, 12, 10], alleen: ['overstroming'] },
  goudhelm:    { naam: 'Gouden helm', hulp: 0.05, kleur: 'geel', soort: 'draag', plek: 'hoofd', max: 1, goud: 0.05, kans: [3, 3, 2] },
  goudborst:   { naam: 'Gouden borstplaat', hulp: 0.11, kleur: 'geel', soort: 'draag', plek: 'borst', max: 1, goud: 0.11, kans: [2, 3, 3] },
  goudbroek:   { naam: 'Gouden broek', hulp: 0.08, kleur: 'geel', soort: 'draag', plek: 'benen', max: 1, goud: 0.08, kans: [3, 3, 2] },
  goudlaarzen: { naam: 'Gouden laarzen', hulp: 0.04, kleur: 'geel', soort: 'draag', plek: 'voeten', max: 1, goud: 0.04, kans: [3, 2, 2] },
  willekeurig: { naam: 'Verrassing', kleur: 'paars', soort: 'verrassing', max: 1, kans: [5, 6, 6] },
};
export const SOORTEN = Object.keys(ITEMS);
// Wat je bij het oppakken leest, achter de naam.
export const DOET = {
  genezing: '4 hartjes erbij', snelheid: 'sneller rennen', sprong: '2 blokken hoog springen', onzichtbaar: 'monsters zien je even niet',
  vuurvast: 'lava en vuur doen geen pijn', melk: 'weg met blindheid en dronkenschap', waterbak: 'breek je val of blus lava', lanceer: 'schiet je de lucht in',
  boot: 'varen op het water', parel: 'je landt waar hij landt', sneeuwbal: 'jaag monsters weg', gooitnt: 'ontploft na 2 tellen', zwaard: 'hou vast en sla harder',
  veiligheidshelm: 'tegen zuur en aambeelden', veerlaarzen: 'zacht landen', flippers: 'sneller zwemmen',
  goudhelm: 'minder schade', goudborst: 'minder schade', goudbroek: 'minder schade', goudlaarzen: 'minder schade', willekeurig: 'wat zou het zijn?',
};
// Kleur van de naam, van de lichtstraal boven het item en van het effect.
export const KLEUR = { rood: '#ff6b61', cyaan: '#5fd6f5', groen: '#7be35c', grijs: '#c3cad6', oranje: '#ffa548', wit: '#ffffff', blauw: '#6cb0ff', geel: '#ffd84a', paars: '#c48bff' };
export const PLEKKEN = ['hoofd', 'borst', 'benen', 'voeten'];

// Wat de effecten doen (browser: js/items/speler.js).
export const EFFECT = {
  snelheid: 1.3, maxSnelheid: 1.4,   // samen met Hete aardappel of Weerwolf nooit meer dan maxSnelheid
  sprong: 1.32, maxSprong: 1.45,     // ±2,1 blok hoog
  zwem: 1.7,                         // flippers
  val: 0.2,                          // veerlaarzen: dit deel van de valschade blijft over
  zuurSlijt: 1,                      // veiligheidshelm: slijtage per tik zuur; een aambeeld maakt hem in één keer stuk
  bootSnelheid: 0.32, bootStuk: 0.2, // blokken per tick; zoveel snelheid in één tick kwijt = de boot breekt
  bootLand: 1,                       // s buiten het water: de boot breekt
};
// Schade waar goud niets tegen doet (zoals pantser in Minecraft), en wat brand of lava is.
export const GEEN_PANTSER = new Set(['val', 'void', 'verdronken', 'overstroming', 'zuurregen', 'wither', 'test', 'atoombom', 'roodlicht', 'disco', 'vissstickzegt']);
export const BRAND = new Set(['lava', 'vuur']);

export const LANCEER = { omhoog: 1.55, leeft: 60, wacht: 0.6, straal: 0.55, vrij: 6 };   // ±14 blokken hoog, zonder valschade daarna; vrij: zoveel lucht moet erboven zijn
export const VLUCHT = {
  parel:     { snel: 1.5, zwaar: 0.03, demp: 0.99, leeft: 5 },
  sneeuwbal: { snel: 1.5, zwaar: 0.03, demp: 0.99, leeft: 3 },
  gooitnt:   { snel: 0.75, zwaar: 0.04, demp: 0.98, leeft: 2 },     // leeft = de lont
};
export const DUW = { sneeuwbal: 0.42, omhoog: 0.24, wacht: 1 };      // wacht: s dat dezelfde speler niet opnieuw geduwd wordt
// Gooi-TNT sloopt nooit blokken (spelers breken niets). Anderen krijgen alleen schade als een PvP-ramp aan staat.
export const TNT = { straal: 3, schade: 7, kracht: 1.0, krachtAnder: 0.5 };
export const PVP_RAMPEN = ['zuivering', 'weerwolf'];
// Zombies, withers en vleermuizen zien een onzichtbare speler niet (Hypixel). Is iedereen die nog leeft onzichtbaar, dan
// verraadt om de beurt één speler zich: s opgemerkt, daarna s rust. Zo is het nooit onkwetsbaarheid.
export const OPGEMERKT = { duur: 2, rust: 2 };
// Passieve dingen die een ramp per speler uit kan zetten (server.itemMag, zie logica.js).
export const PASSIEF = ['lanceer', 'veerlaarzen', 'snelheid', 'sprong', 'boot', 'flippers'];

// Eén tick vlucht voor o = { x, y, z, vx, vy, vz }; dezelfde som op de server en in de browser.
export function vliegStap(o, soort) {
  const v = VLUCHT[soort];
  o.x += o.vx; o.y += o.vy; o.z += o.vz;
  o.vx *= v.demp; o.vy = o.vy * v.demp - v.zwaar; o.vz *= v.demp;
}
// Afstand van punt (x, y, z) tot het lijnstuk a → b ([x, y, z]), voor wat er langs een wezen vliegt.
export function afstandLijn(x, y, z, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = dx * dx + dy * dy + dz * dz;
  const t = l ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / l)) : 0;
  return Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y, a[2] + dz * t - z);
}
export const kijk = (yaw, pitch) => { const c = Math.cos(pitch); return [-Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c]; };
