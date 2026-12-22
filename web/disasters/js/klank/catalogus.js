// Catalogus van de geluidsengine: per geluid hoe hard, hoe ver en hoe vaak. De klank zelf staat in recepten.js.
//   db    sterkte van dichtbij (dB t.o.v. vol); alle recepten zijn vooraf op dezelfde luidheid gebracht
//   ref   tot deze afstand (blokken = meters) blijft het even hard; daarna ±6 dB per verdubbeling
//   ver   buiten deze afstand is het niet te horen (en wordt het niet gestart)
//   n     aantal varianten
//   lus   doorlopend geluid (motor.lus)
//   vlak  stereo rond de luisteraar in plaats van op een plek; `bed` = omgeving (wijkt voor harde knallen)
//   tegelijk, tussen   hooguit zoveel stemmen, en minstens zoveel ms tussen twee starts
//   prio  hoger wint als alle stemmen bezet zijn (naast de sterkte)

const D = { db: -8, ref: 4, ver: 60, n: 3, lus: false, vlak: false, bed: false, tegelijk: 4, tussen: 40, prio: 1 };
const maak = l => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, { ...D, ...v }]));
const breuk = { db: -11, ref: 3, ver: 46, n: 4, tegelijk: 5, tussen: 45, prio: 0.6 };
const lusje = { lus: true, n: 1, tegelijk: 4, tussen: 0 };
const bed = { lus: true, vlak: true, bed: true, n: 1, tegelijk: 1, tussen: 0, ver: Infinity, prio: 3 };
// Menu en meldingen: buiten de wereld om (geen galm, niet dof onder water), altijd verstaanbaar.
const ui = { ui: true, n: 1, tegelijk: 2, tussen: 60, prio: 9 };

export const CATALOGUS = maak({
  breuk_steen: breuk, breuk_hout: breuk, breuk_glas: { ...breuk, db: -13 }, breuk_metaal: { ...breuk, db: -14, n: 3 }, breuk_aarde: breuk,
  breuk_zand: { ...breuk, db: -15 }, breuk_blad: { ...breuk, db: -17 }, breuk_zacht: { ...breuk, db: -14, n: 2 },

  explosie: { db: 0, ref: 9, ver: 190, n: 4, tegelijk: 6, tussen: 55, prio: 4 },
  explosie_ver: { db: -3, ref: 45, ver: 420, n: 3, tegelijk: 4, tussen: 110, prio: 2 },
  meteoorinslag: { db: 1.5, ref: 13, ver: 320, n: 3, tegelijk: 4, tussen: 90, prio: 5 },
  atoombom: { db: 3, vlak: true, ver: Infinity, n: 1, tegelijk: 1, tussen: 3000, prio: 10 },

  donder_dichtbij: { db: 2, ref: 11, ver: 400, n: 4, tegelijk: 4, tussen: 150, prio: 6 },
  donder_rol: { db: -10, vlak: true, ver: Infinity, n: 3, tegelijk: 2, tussen: 4500, prio: 6 },
  donder_ver: { db: -9, ref: 160, ver: 900, n: 3, tegelijk: 3, tussen: 500, prio: 2 },
  spanning: { ...lusje, db: -14, ref: 3, ver: 26, tegelijk: 3 },
  regen: { ...bed, db: -15 }, wind: { ...bed, db: -23 }, storm: { ...bed, db: -17 },
  tornado: { ...lusje, db: 0, ref: 16, ver: 260, tegelijk: 1, prio: 6 },

  beving: { ...bed, db: -3 },
  aardkraak: { db: -1, ref: 14, ver: 220, n: 3, tegelijk: 3, tussen: 250, prio: 4 },
  instorting: { db: -4, ref: 8, ver: 110, n: 3, tegelijk: 3, tussen: 120, prio: 3 },
  grondschuif: { ...lusje, db: -7, ref: 7, ver: 80, tegelijk: 3, prio: 3 },

  plons: { db: -10, ref: 4, ver: 60, n: 4 }, water: { ...lusje, db: -21, ref: 3, ver: 26, tegelijk: 2 }, vloed: { ...bed, db: -14 },
  onderwater: { ...bed, db: -13, prio: 5 }, bubbels: { db: -16, n: 4 }, zwemslag: { db: -17, n: 4 },

  vuur: { ...lusje, db: -11, ref: 3.5, ver: 44, prio: 1.5 }, vlamstoot: { db: -7, ref: 6, ver: 80, n: 3 },
  sis: { db: -17, ref: 3, ver: 34, n: 3, tussen: 90 }, lava: { ...lusje, db: -14, ref: 3.5, ver: 34, tegelijk: 3 }, lavaplof: { db: -13, ref: 3, ver: 36, n: 3, tussen: 110 },

  meteoorvlucht: { ...lusje, db: -2, ref: 11, ver: 170, prio: 3 }, suis: { ...lusje, db: -13, ref: 4, ver: 45, tegelijk: 3 },
  valwind: { ...bed, bed: false, db: -9 }, lont: { ...lusje, db: -14, ref: 3, ver: 34 },
  aambeeld: { db: -4, ref: 7, ver: 110, n: 4, tegelijk: 5, tussen: 60, prio: 3 },

  sirene: { ...bed, bed: false, db: -13, prio: 5 }, laser: { ...lusje, db: -7, ref: 5, ver: 75, prio: 4 },
  stroomuitval: { db: -8, n: 1 }, rinkel: { db: -18, ref: 3, ver: 24, n: 4, tussen: 130 }, kettingbreuk: { db: -9, ref: 4, ver: 50 },
  schok: { db: -11, ref: 3, ver: 36 }, zoef: { db: -22, n: 4, tussen: 120 }, verplaats: { db: -10, ref: 4, ver: 55, n: 2 },
  hartslag: { db: -15, n: 2, tegelijk: 1, tussen: 300 }, klap: { db: -12, ref: 3, ver: 36, n: 4, tussen: 60 },
  stap_zand: { db: -19, n: 5, tussen: 80 },

  pijl: { db: -19, ref: 8, ver: 170, tussen: 70 }, vuurwerkknal: { db: -9, ref: 16, ver: 320, n: 4, tegelijk: 6, tussen: 55, prio: 2 },
  vuurwerkknetter: { db: -15, ref: 14, ver: 260, n: 2, tussen: 90 },

  draakbrul: { db: -2, ref: 14, ver: 240, n: 4, tegelijk: 3, tussen: 400, prio: 5 }, draakvleugel: { ...lusje, db: -8, ref: 7, ver: 75, tegelijk: 3, prio: 2 },
  witherkreun: { db: -6, ref: 9, ver: 130, tegelijk: 3, tussen: 400, prio: 3 }, witherschot: { db: -7, ref: 7, ver: 120, prio: 3 },
  zombie: { db: -10, ref: 3.5, ver: 48, n: 6, tegelijk: 5, tussen: 130, prio: 1.5 },
  weerwolfhuil: { db: -6, ref: 20, ver: 400, n: 2, tegelijk: 1, tussen: 2000, prio: 5 }, grom: { db: -9, ref: 4, ver: 42, tussen: 500, prio: 3 },
  vleermuis: { db: -17, ref: 3.5, ver: 44, n: 5, tegelijk: 6, tussen: 60 },
  koe: { db: -10, ref: 6, ver: 90, tussen: 160 }, varken: { db: -11, ref: 5, ver: 75, tussen: 160 }, schaap: { db: -11, ref: 6, ver: 85, tussen: 160 },
  hoeven: { ...lusje, db: -2, ref: 12, ver: 130, tegelijk: 2, prio: 5 },

  ui_klik: { ...ui, db: -19 }, ui_zweef: { ...ui, db: -31, tussen: 45 }, ui_vak: { ...ui, db: -24, n: 2, tussen: 30 }, ui_kies: { ...ui, db: -15 }, ui_stem: { ...ui, db: -23, tussen: 120 },
  ui_open: { ...ui, db: -21 }, ui_dicht: { ...ui, db: -22 },
  ui_melding: { ...ui, db: -19, tussen: 500 }, ui_bericht: { ...ui, db: -21, tussen: 250 }, ui_goed: { ...ui, db: -14 }, ui_fout: { ...ui, db: -15, tussen: 250 }, ui_opdracht: { ...ui, db: -13, tussen: 200 },
  ui_aftel: { ...ui, db: -15, tussen: 300 }, ui_start: { ...ui, db: -9 }, ui_golf: { ...ui, db: -10, tussen: 1500 }, ui_ramp: { ...ui, db: -8, tussen: 1200 }, ui_alarm: { ...ui, db: -11, tussen: 1200 },
  ui_rood: { ...ui, db: -10 }, ui_groen: { ...ui, db: -11 }, ui_dood: { ...ui, db: -9 }, ui_winst: { ...ui, db: -9 }, ui_verlies: { ...ui, db: -11 },

  blokdreun: { db: -9, ref: 4, ver: 60, n: 4, tegelijk: 6, tussen: 35, prio: 1.5 }, scheer: { db: -5, ref: 4, ver: 40, n: 4, tegelijk: 3, tussen: 180, prio: 5 },
  oorpiep: { ...ui, db: -35, tussen: 14000, tegelijk: 1, prio: 3 },
  explosie_water: { db: -1, ref: 10, ver: 150, tussen: 90, prio: 4 }, waterzuil: { db: -3, ref: 10, ver: 160, tussen: 120, prio: 4 },
  stoom: { db: -11, ref: 4, ver: 50, tussen: 140, prio: 2 }, vuurstorm: { ...lusje, db: -3, ref: 13, ver: 150, tegelijk: 1, prio: 4 },
  dak_hout: { ...lusje, db: -14, ref: 3, ver: 26, tegelijk: 1, prio: 2 }, dak_metaal: { ...lusje, db: -14, ref: 3, ver: 26, tegelijk: 1, prio: 2 }, dak_steen: { ...lusje, db: -18, ref: 3, ver: 22, tegelijk: 1, prio: 2 },

  zee: { ...bed, db: -20 }, machine: { ...bed, db: -22 }, ventilatie: { ...bed, db: -24 }, gangwind: { ...bed, db: -20 }, kabel: { ...bed, db: -23 }, krekel: { ...bed, db: -33 },
  houtkraak: { db: -17, ref: 5, ver: 50, n: 5, tussen: 900, prio: 0.8 }, staalkraak: { db: -14, ref: 9, ver: 90, n: 4, tussen: 2500, prio: 0.8 },
  vogel: { db: -23, ref: 9, ver: 90, n: 7, tussen: 700, prio: 0.5 }, meeuw: { db: -19, ref: 14, ver: 130, n: 4, tussen: 1500, prio: 0.5 },

  item_pak: { db: -14, ref: 3, ver: 24 }, item_genees: { db: -13, n: 2 }, item_gooi: { db: -17, ref: 3, ver: 26, n: 4 }, item_raak: { db: -13, ref: 3, ver: 32, n: 4 },
  item_parel: { db: -11, ref: 4, ver: 45 }, item_lanceer: { db: -9, ref: 5, ver: 50, n: 2 },

  disco: { ...bed, bed: false, db: -13, prio: 6 },

  galm_buiten: { n: 1 }, galm_binnen: { n: 1 },
});

/** Materiaal (materials.js, key) → breukgeluid. */
export const BREUK = {
  steen: 'breuk_steen', baksteen: 'breuk_steen', klei: 'breuk_steen', kwarts: 'breuk_steen', zandsteen: 'breuk_steen', onbreekbaar: 'breuk_steen',
  hout: 'breuk_hout', ladder: 'breuk_hout', sierhout: 'breuk_hout', glas: 'breuk_glas', ijs: 'breuk_glas', licht: 'breuk_glas', sierlicht: 'breuk_glas',
  metaal: 'breuk_metaal', aarde: 'breuk_aarde', gras: 'breuk_aarde', zand: 'breuk_zand',
  bladeren: 'breuk_blad', plant: 'breuk_blad', sier: 'breuk_blad', wol: 'breuk_zacht', zacht: 'breuk_zacht', slijm: 'breuk_zacht',
};

/** Wat er vóór een ramp al klaargezet wordt (de rest komt vanzelf als het nodig is). */
export const RAMP_GELUIDEN = {
  bliksem: ['donder_dichtbij', 'donder_rol', 'storm', 'regen', 'spanning', 'donder_ver'], meteoren: ['meteoorinslag', 'meteoorvlucht', 'explosie_ver', 'vuur', 'scheer'],
  tntregen: ['explosie', 'lont', 'explosie_ver'], atoombom: ['sirene', 'atoombom', 'explosie_ver'], aambeeldregen: ['aambeeld', 'suis', 'scheer'],
  zuurregen: ['regen', 'sis'], overstroming: ['vloed', 'onderwater', 'plons', 'zwemslag', 'bubbels', 'explosie_water'], vloerlava: ['lava', 'lavaplof', 'sis'],
  zonnevlam: ['vlamstoot', 'vuur'], tornado: ['tornado', 'storm', 'valwind', 'scheer'], earthquake: ['beving', 'aardkraak', 'grondschuif', 'instorting', 'blokdreun'],
  zinkgat: ['blokdreun', 'grondschuif', 'aardkraak', 'breuk_aarde'], brekendegrond: ['breuk_steen', 'breuk_aarde', 'breuk_hout'], laserveger: ['laser', 'schok'],
  ketting: ['rinkel', 'kettingbreuk', 'schok'], draken: ['draakbrul', 'draakvleugel'], withers: ['witherkreun', 'witherschot', 'explosie'],
  zombies: ['zombie', 'klap', 'explosie'], vleermuizen: ['vleermuis'], stormloop: ['hoeven', 'koe', 'varken', 'schaap', 'explosie'],
  weerwolf: ['weerwolfhuil', 'grom', 'klap'], wisselen: ['verplaats'], heteaardappel: ['lont', 'explosie'], blackout: ['stroomuitval'],
  halfleven: ['hartslag'], disco: ['disco'], roodlicht: ['ui_rood', 'ui_groen'], zuivering: ['klap'], gravityshift: ['verplaats'],
};
/**
 * Sfeer per map (header.id). wind: sterkte van de wind; lus: [naam, buiten, binnen] sterkte op die plek;
 * los: [naam, min, max seconden ertussen, 'dier' = zwijgt tijdens een ramp].
 */
export const SFEER = {
  'oil-rig': { wind: 1.1, lus: [['zee', 1, 0.7], ['machine', 0.7, 1]], los: [['staalkraak', 9, 26], ['meeuw', 10, 28, 'dier']] },
  'crouse-ship': { wind: 0.8, lus: [['zee', 1, 0.7]], los: [['houtkraak', 3, 10], ['meeuw', 9, 26, 'dier']] },
  paradise: { wind: 0.5, lus: [['zee', 0.8, 0.35], ['krekel', 1, 0.4]], los: [['vogel', 2.5, 8, 'dier']] },
  castle: { wind: 0.9, lus: [['gangwind', 0.35, 1.2]], los: [['vogel', 9, 24, 'dier'], ['houtkraak', 16, 40]] },
  'area-51': { wind: 0.7, lus: [['ventilatie', 0.25, 1.2]], los: [['staalkraak', 30, 70]] },
  gondola: { wind: 1.4, lus: [['kabel', 1, 0.4]], los: [['staalkraak', 14, 36], ['vogel', 12, 32, 'dier']] },
  monoroal: { wind: 1.35, lus: [['kabel', 0.8, 0.35]], los: [['staalkraak', 16, 40], ['vogel', 14, 34, 'dier']] },
  complex: { wind: 0.7, lus: [['ventilatie', 0, 0.55]], los: [['vogel', 5, 15, 'dier']] },
};
/** Altijd meteen klaarzetten na de eerste klik. */
export const BASIS = ['ui_klik', 'ui_zweef', 'ui_kies', 'ui_vak', 'galm_buiten', 'galm_binnen', 'wind', 'explosie', 'breuk_steen', 'valwind', 'stap_zand', 'plons',
  'ui_open', 'ui_dicht', 'ui_stem', 'ui_aftel', 'ui_start', 'ui_ramp', 'ui_golf', 'ui_melding', 'ui_bericht', 'ui_fout', 'ui_goed', 'ui_dood', 'item_pak', 'item_gooi', 'item_raak', 'klap', 'blokdreun'];
