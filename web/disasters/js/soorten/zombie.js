// Soorten voor Zombie-apocalyps: de gewone zombie, de varianten (speler, vuur, knockback, TNT) en de kip van een
// chicken jockey. Zoals in Minecraft een mensachtig wezen met groene kop en handen, blauw shirt, paarse broek, armen
// recht vooruit en benen die lopen (as 'z'). Maten in pixels; voeten op y = 0, kijkrichting +x.
// Lijf 4 x 12 x 8, kop 8 x 8 x 8, benen 4 x 12 x 4, armen 12 (vooruit) x 4 x 4: samen 32 pixels = 2 blokken.
// Een baby en een reus zijn dezelfde zombie op een andere schaal (kudde.schaal); die hebben geen eigen model.
// Wordt bij het laden aangemeld, dus vóór new Wezens() (disasters.html importeert js/rampen/zombies.js, en dat importeert dit).

import { registreerSoort, ogen, zijkant, stil } from '../wezens.js';

const HUID = [88, 140, 58], HUID_DONKER = [66, 108, 44];
const SHIRT = [44, 142, 160], SHIRT_DONKER = [32, 112, 130];
const BROEK = [74, 56, 150], BROEK_DONKER = [54, 40, 112];
const HAAR = [58, 92, 40], MOND = [38, 56, 28], SCHOEN = [46, 46, 56];

// ---------- Verf, per variant in te stellen ----------

// Gewone zombiekop. `speler` maakt er een menselijk hoofd van (voor de speler-zombie).
function kopVerf(huid, huidDonker, haar, speler = false) {
  return v => {
    v.vul(huid, 0.07);
    if (v.vlak === 'px') {
      if (speler) {
        ogen(v, 3, 1, v.w - 2);
        v.pix(1, 1, [236, 236, 230], 0); v.pix(v.w - 2, 1, [236, 236, 230], 0);   // oogwit
        v.pix(1, 2, [70, 96, 180], 0); v.pix(v.w - 2, 2, [70, 96, 180], 0);       // blauwe ogen
        v.pix(3, 4, huidDonker, 0.04); v.pix(4, 4, huidDonker, 0.04);              // neus
        for (let x = 2; x < v.w - 2; x++) v.pix(x, 6, [122, 76, 60], 0.05);       // mond
      } else {
        ogen(v, 3, 1, v.w - 2);
        for (let x = 2; x < v.w - 2; x++) v.pix(x, 5, MOND, 0.04);                 // mond
        v.pix(3, 4, huidDonker, 0.04); v.pix(4, 4, huidDonker, 0.04);                // neus
      }
    } else if (v.vlak === 'py') v.vul(haar, 0.08);
    else if (zijkant(v)) for (let x = 0; x < v.w; x++) v.pix(x, 0, haar, 0.06);
  };
}

function lijfVerf(shirt, shirtDonker) {
  return v => {
    v.vul(shirt, 0.06);
    for (let y = 0; y < v.h; y++) for (let x = 0; x < v.w; x++) if (v.blok(x, y, 2) > 0.85) v.pix(x, y, shirtDonker, 0.04);
    if (v.vlak === 'px') for (let y = 8; y < v.h; y++) for (let x = 0; x < v.w; x++) v.pix(x, y, shirtDonker, 0.05);   // gerafelde onderrand
  };
}

// Arm: de hand (voor, +x) is groen, de rest mouw. Het vlak is 12 x 4; x loopt over de lengte.
function armVerf(shirt, shirtDonker, huid) {
  return v => {
    v.vul(shirt, 0.06);
    if (v.vlak === 'px') { v.vul(huid, 0.07); return; }
    if (v.vlak === 'nx') { v.vul(shirt, 0.06); return; }
    if (v.vlak === 'ny') { v.vul(shirtDonker, 0.06); return; }
    for (let y = 0; y < v.h; y++) for (let x = v.w - 5; x < v.w; x++) v.pix(x, y, huid, 0.07);
  };
}

function beenVerf(broek, broekDonker) {
  return v => {
    v.vul(broek, 0.06);
    for (let y = 0; y < v.h; y++) for (let x = 0; x < v.w; x++) if (v.blok(x, y, 2) > 0.85) v.pix(x, y, broekDonker, 0.04);
    if (zijkant(v)) for (let y = v.h - 2; y < v.h; y++) for (let x = 0; x < v.w; x++) v.pix(x, y, SCHOEN, 0.05);
  };
}

const heup = (z, fase, verf) => ({ naam: 'been', maat: [4, 12, 4], midden: [0, 6, z], draaipunt: [0, 12, z], as: 'z', zwaai: [0.85, fase], verf });
// Arm recht vooruit, een heel klein beetje op en neer (schouder op y = 24).
const schouder = (z, fase, verf) => ({ naam: 'arm', maat: [12, 4, 4], midden: [8, 22, z], draaipunt: [2, 22, z], as: 'z', zwaai: [0.06, fase], verf });

function maakDelen(o = {}) {
  const huid = o.huid || HUID, huidDonker = o.huidDonker || HUID_DONKER;
  const shirt = o.shirt || SHIRT, shirtDonker = o.shirtDonker || SHIRT_DONKER;
  const broek = o.broek || BROEK, broekDonker = o.broekDonker || BROEK_DONKER;
  const haar = o.haar || HAAR;
  return [
    stil('lijf', [4, 12, 8], [0, 18, 0], lijfVerf(shirt, shirtDonker)),
    stil('kop', [8, 8, 8], [0, 28, 0], kopVerf(huid, huidDonker, haar, o.speler)),
    heup(-2, 0, beenVerf(broek, broekDonker)), heup(2, Math.PI, beenVerf(broek, broekDonker)),
    schouder(-6, 0, armVerf(shirt, shirtDonker, huid)), schouder(6, 0.8, armVerf(shirt, shirtDonker, huid)),
    ...(o.extra || []),
  ];
}

export const ZOMBIE = registreerSoort('zombie', { delen: maakDelen() });

// Speler-zombie: een gewone zombie met een menselijk hoofd (de speler die doodging).
const SPELER_HUID = [214, 166, 128], SPELER_HUID_DONKER = [186, 136, 102], SPELER_HAAR = [62, 44, 30];
export const SPELERZOMBIE = registreerSoort('spelerzombie', {
  delen: maakDelen({ huid: SPELER_HUID, huidDonker: SPELER_HUID_DONKER, haar: SPELER_HAAR, speler: true }),
});

// Vuurzombie: verschroeide huid en een blaze rod (Fire Aspect) in de rechterhand.
function staafVerf(v) {
  for (let y = 0; y < v.h; y++) for (let x = 0; x < v.w; x++) {
    const warm = (x + y) % 3 === 0;
    v.pix(x, y, warm ? [255, 196, 60] : [226, 116, 28], 0.05);
  }
}
export const VUURZOMBIE = registreerSoort('vuurzombie', {
  delen: maakDelen({
    huid: [82, 120, 50], huidDonker: [60, 92, 38], haar: [44, 56, 30],
    shirt: [116, 48, 34], shirtDonker: [86, 34, 26], broek: [60, 40, 34], broekDonker: [44, 28, 24],
    extra: [stil('staaf', [2, 11, 2], [14, 27, -6], staafVerf)],
  }),
});

// Knockback-zombie: een vis (Knockback II) in de linkerhand.
function visVerf(v) {
  v.vul([126, 170, 190], 0.06);
  if (v.vlak === 'py') v.vul([196, 214, 220], 0.05);
  if (v.vlak === 'px') { v.pix(0, Math.floor(v.h / 2), [40, 50, 60], 0); }   // bek
}
export const KNOCKBACKZOMBIE = registreerSoort('knockbackzombie', {
  delen: maakDelen({ extra: [stil('vis', [7, 2, 3], [16, 22, 6], visVerf)] }),
});

// TNT-zombie: een TNT-blok op het hoofd. De browser laat hem bij zijn dood ontploffen (server-deel).
function tntVerf(v) {
  v.vul([196, 58, 46], 0.05);
  const mid = Math.floor(v.h / 2);
  for (let y = mid - 1; y <= mid + 1; y++) for (let x = 0; x < v.w; x++) v.pix(x, y, [236, 232, 218], 0.02);
  if (v.vlak === 'px') {
    // "TNT" in witte blokjes op de band.
    const letters = [[1, 0], [2, 0], [1, 1], [1, 2], [4, 0], [5, 0], [6, 0], [5, 1], [4, 2], [6, 2], [8, 0], [9, 0], [10, 0], [8, 1], [9, 1], [10, 1], [8, 2], [9, 2], [10, 2]];
    for (const [x, dy] of letters) v.pix(x + 1, mid - 1 + dy, [236, 232, 218], 0);
  }
}
export const TNTZOMBIE = registreerSoort('tntzombie', {
  delen: maakDelen({ extra: [stil('tnt', [10, 10, 10], [0, 37, 0], tntVerf)] }),
});

// ---------- Kip (chicken jockey) ----------

const KIP_WIT = [238, 236, 228], KIP_GRIJS = [214, 210, 200], KIP_SNavel = [226, 166, 46], KIP_KAM = [196, 48, 42];

function kipLijf(v) {
  v.vul(KIP_WIT, 0.05);
  if (v.vlak === 'py') v.vul(KIP_GRIJS, 0.04);
}
function kipKop(v) {
  v.vul(KIP_WIT, 0.05);
  if (v.vlak === 'px') { v.pix(1, 2, [40, 36, 32], 0); v.pix(2, 2, [40, 36, 32], 0); }
}
function kipSnavel(v) { v.vul(KIP_SNavel, 0.04); }
function kipKam(v) { v.vul(KIP_KAM, 0.05); }
function kipPootVerf(v) { v.vul(KIP_SNavel, 0.04); }
function kipVleugel(v) {
  v.vul(KIP_GRIJS, 0.05);
  for (let y = v.h - 2; y < v.h; y++) for (let x = 0; x < v.w; x++) v.pix(x, y, [196, 192, 184], 0.04);
}

const kipPoot = (z, fase) => ({ naam: 'poot', maat: [1, 4, 1], midden: [0, 2, z], draaipunt: [0, 4, z], as: 'z', zwaai: [0.55, fase], verf: kipPootVerf });
const kipVleugelDeel = (z, fase) => ({ naam: 'vleugel', maat: [1, 5, 4], midden: [0, 8, z], draaipunt: [0, 11, z], as: 'z', zwaai: [0.12, fase], verf: kipVleugel });

export const KIP = registreerSoort('kip', {
  delen: [
    stil('lijf', [6, 8, 6], [0, 7, 0], kipLijf),
    stil('kop', [4, 6, 3], [4, 12, 0], kipKop),
    stil('snavel', [1, 2, 2], [6.5, 12, 0], kipSnavel),
    stil('kam', [1, 2, 3], [4, 15.5, 0], kipKam),
    stil('lel', [1, 2, 1], [6.5, 10.5, 0], kipKam),
    stil('staart', [2, 3, 3], [-3.5, 10, 0], kipLijf),
    kipPoot(-2, 0), kipPoot(2, Math.PI),
    kipVleugelDeel(-3.5, 0), kipVleugelDeel(3.5, 0.8),
  ],
});
