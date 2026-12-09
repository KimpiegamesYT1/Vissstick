// De draak (Minecraft-achtige enderdraak): zwart met paarse ogen, uit boxen. Wordt aangemeld bij het laden van dit bestand
// (rampen/draken.js importeert het), dus vóór new Wezens(). Het beeld is puur beeld: vliegen en schade zitten in de ramp.
//
// Het MIDDEN van het lijf ligt op de oorsprong (x = 0, y = 0, z = 0), niet op de voeten: een vliegend wezen kantelt om zijn
// lijf, dus kudde.y is de hoogte van het lijfmidden. Kijkrichting +x; de maten zijn in pixels en de ramp zet schaal DRAAK_SCHAAL.
// Vleugels: as 'x' (klapperen); links (z > 0) en rechts (z < 0) hebben tegengestelde amplitude, anders klapt de een omhoog
// terwijl de ander omlaag gaat. Kaak en staart zwaaien om de zijas.

import { registreerSoort, zijkant } from '../wezens.js';

export const DRAAK_SCHAAL = 2.4;
export const DRAAK_LENGTE = 21;   // pixels van het lijfmidden naar de neus

const ZWART = [30, 28, 36], ZWART2 = [22, 20, 28], BUIK = [52, 44, 62], PAARS = [190, 70, 255], TAND = [214, 206, 224];
const VLIES = [46, 38, 60], BOT = [24, 22, 30];

function huid(v) { v.vul(v.vlak === 'ny' ? BUIK : ZWART, 0.07); }
function schub(v) {
  v.vul(ZWART, 0.06);
  for (let y = 0; y < v.h; y++) for (let x = 0; x < v.w; x++) if (v.blok(x, y, 2) > 0.72) v.pix(x, y, ZWART2, 0.05);
}
function stekel(v) { v.vul(BOT, 0.08); }
function kop(v) {
  v.vul(ZWART, 0.07);
  if (v.vlak === 'px') { v.pix(1, 1, PAARS, 0); v.pix(v.w - 2, 1, PAARS, 0); v.pix(2, 5, BOT, 0); v.pix(v.w - 3, 5, BOT, 0); }
  if (zijkant(v) && (v.vlak === 'pz' || v.vlak === 'nz')) {
    // Het oog zit voorin (hoge x), een paar pixels breed en paars.
    for (let x = v.w - 5; x < v.w - 2; x++) for (let y = 2; y < 4; y++) v.pix(x, y, PAARS, 0.03);
  }
}
function snuit(v) {
  v.vul(ZWART2, 0.07);
  if (v.vlak === 'px') { v.pix(1, 1, BOT, 0); v.pix(v.w - 2, 1, BOT, 0); }
}
function kaak(v) {
  v.vul(ZWART2, 0.07);
  if (zijkant(v)) for (let x = 1; x < v.w; x += 3) v.pix(x, 0, TAND, 0.02);
}
function vleugelBot(v) { v.vul(BOT, 0.08); }
function vlies(v) {
  v.vul(VLIES, 0.06);
  for (let y = 0; y < v.h; y++) for (let x = 0; x < v.w; x++) if (v.blok(x, y, 3) > 0.8) v.pix(x, y, BOT, 0.05);
}

const stil = (naam, maat, midden, verf) => ({ naam, maat, midden, draaipunt: midden, as: 'z', zwaai: [0, 0], verf });
// Vleugeldeel op zijde zij (+1 = z > 0): draaipunt aan de schouder (z = ±7), zwaait om de x-as, links tegengesteld aan rechts.
const vleugel = (naam, maat, x, y, z0, zl, verf, amp = 0.55) => ({
  naam, maat, midden: [x, y, zl > 0 ? z0 + maat[2] / 2 : -(z0 + maat[2] / 2)], draaipunt: [0, y, 0], as: 'x',
  zwaai: [zl * amp, 0], verf });

export const DRAAK = registreerSoort('draak', {
  delen: [
    stil('lijf', [28, 12, 14], [0, 0, 0], huid),
    // Rugstekels
    stil('stekel', [3, 3, 2], [9, 7, 0], stekel), stil('stekel', [3, 3, 2], [1, 7, 0], stekel), stil('stekel', [3, 3, 2], [-7, 7, 0], stekel),
    // Hals en kop
    stil('hals', [10, 8, 8], [19, 2, 0], schub), stil('hals', [9, 7, 7], [27, 4, 0], schub),
    stil('kop', [12, 8, 10], [38, 5, 0], kop),
    stil('snuit', [8, 4, 6], [48, 4, 0], snuit),
    stil('hoorn', [2, 4, 2], [35, 11, -3.5], stekel), stil('hoorn', [2, 4, 2], [35, 11, 3.5], stekel),
    // Onderkaak: draait om het scharnier onder de kop (zwaait om de zijas, as 'z')
    { naam: 'kaak', maat: [18, 2, 8], midden: [41, 0.5, 0], draaipunt: [32, 1, 0], as: 'z', zwaai: [-0.22, 0.6], verf: kaak },
    // Staart: vier stukken die samen op en neer zwaaien
    { naam: 'staart', maat: [10, 7, 7], midden: [-19, 0, 0], draaipunt: [-14, 0, 0], as: 'z', zwaai: [0.1, 0], verf: schub },
    { naam: 'staart', maat: [10, 5, 5], midden: [-29, -1, 0], draaipunt: [-14, 0, 0], as: 'z', zwaai: [0.1, 0], verf: schub },
    { naam: 'staart', maat: [10, 4, 4], midden: [-39, -2, 0], draaipunt: [-14, 0, 0], as: 'z', zwaai: [0.1, 0], verf: schub },
    { naam: 'staart', maat: [8, 3, 3], midden: [-48, -3, 0], draaipunt: [-14, 0, 0], as: 'z', zwaai: [0.1, 0], verf: schub },
    // Vleugels: botarm (voorrand) en vlies erachter, links (+1) en rechts (-1)
    ...[1, -1].flatMap(zl => [
      vleugel('vleugelarm', [4, 3, 34], 3, 5, 7, zl, vleugelBot),
      vleugel('vlies', [16, 1, 32], -6, 4.5, 7, zl, vlies),
      vleugel('vleugelarm', [3, 2, 14], 3, 5, 41, zl, vleugelBot),
    ]),
  ],
});
