// Vleermuis (Minecraft-achtig): klein bruin lijf, kop met oren, twee vleugels die snel klapperen (as 'x' = opzij zwaaien).
// Kijkrichting +x. Vleugels draaien om de lengteas (draaipunt aan de zijkant van het lijf); de rechter vleugel heeft een negatieve
// amplitude, zodat ze samen op en neer gaan. Gebruikt door js/rampen/vleermuizen.js; de ramp zet tempo (±30 rad/s) en schaal.

import { registreerSoort, stil } from '../wezens.js';

const BRUIN = [92, 64, 46], DONKER = [66, 52, 50], RIB = [86, 66, 60], OOR = [128, 84, 80], OOG = [200, 40, 40], BUIK = [118, 90, 70];

function lijf(v) {
  v.vul(BRUIN, 0.07);
  if (v.vlak === 'ny') v.vul(BUIK, 0.06);
}
function kop(v) {
  v.vul(BRUIN, 0.07);
  if (v.vlak === 'px') {
    v.pix(0, 1, OOG, 0); v.pix(v.w - 1, 1, OOG, 0);   // rode oogjes
    v.pix(1, 3, DONKER, 0); v.pix(2, 3, DONKER, 0);   // snuitje
  }
}
function oor(v) { v.vul(OOR, 0.06); }
function vleugel(v) {
  v.vul(DONKER, 0.06);
  // Botten van de vleugel: lichtere lijnen van het lijf naar de punt.
  if (v.vlak === 'py' || v.vlak === 'ny') for (let y = 0; y < v.h; y++) if (y % 3 === 1) for (let x = 0; x < v.w; x++) v.pix(x, y, RIB, 0.05);
}

const vleugelDeel = z => ({
  naam: 'vleugel', maat: [6, 1, 12], midden: [0, 3.5, z * 8], draaipunt: [0, 3.5, z * 2],
  as: 'x', zwaai: [z < 0 ? 0.95 : -0.95, 0], verf: vleugel,
});

export const VLEERMUIS = registreerSoort('vleermuis', {
  delen: [
    stil('lijf', [6, 4, 4], [0, 2, 0], lijf),
    stil('kop', [4, 4, 4], [4.5, 3.5, 0], kop),
    stil('oor', [1, 2, 1], [4.5, 6.5, -1.5], oor),
    stil('oor', [1, 2, 1], [4.5, 6.5, 1.5], oor),
    vleugelDeel(-1),
    vleugelDeel(1),
  ],
});
