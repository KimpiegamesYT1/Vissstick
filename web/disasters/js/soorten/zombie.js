// Soort 'zombie' voor js/wezens.js (Zombie-apocalyps): zoals in Minecraft een mensachtig wezen met groene kop en handen,
// blauw shirt, paarse broek, armen recht vooruit en benen die lopen (as 'z'). Maten in pixels; voeten op y = 0, kijkrichting +x.
// Lijf 4 x 12 x 8, kop 8 x 8 x 8, benen 4 x 12 x 4, armen 12 (vooruit) x 4 x 4: samen 32 pixels = 2 blokken.
// Wordt bij het laden aangemeld, dus vóór new Wezens() (disasters.html importeert js/rampen/zombies.js, en dat importeert dit).

import { registreerSoort, ogen, zijkant, stil } from '../wezens.js';

const HUID = [88, 140, 58], HUID_DONKER = [66, 108, 44];
const SHIRT = [44, 142, 160], SHIRT_DONKER = [32, 112, 130];
const BROEK = [74, 56, 150], BROEK_DONKER = [54, 40, 112];
const HAAR = [58, 92, 40], MOND = [38, 56, 28], SCHOEN = [46, 46, 56];

function kop(v) {
  v.vul(HUID, 0.07);
  if (v.vlak === 'px') {
    ogen(v, 3, 1, v.w - 2);
    for (let x = 2; x < v.w - 2; x++) v.pix(x, 5, MOND, 0.04);                 // mond
    v.pix(3, 4, HUID_DONKER, 0.04); v.pix(4, 4, HUID_DONKER, 0.04);           // neus
  } else if (v.vlak === 'py') v.vul(HAAR, 0.08);
  else if (zijkant(v)) for (let x = 0; x < v.w; x++) v.pix(x, 0, HAAR, 0.06);
}
function lijf(v) {
  v.vul(SHIRT, 0.06);
  for (let y = 0; y < v.h; y++) for (let x = 0; x < v.w; x++) if (v.blok(x, y, 2) > 0.85) v.pix(x, y, SHIRT_DONKER, 0.04);
  if (v.vlak === 'px') for (let y = 8; y < v.h; y++) for (let x = 0; x < v.w; x++) v.pix(x, y, SHIRT_DONKER, 0.05);   // gerafelde onderrand
}
// Arm: de hand (voor, +x) is groen, de rest mouw. Het vlak is 12 x 4; x loopt over de lengte.
function arm(v) {
  v.vul(SHIRT, 0.06);
  if (v.vlak === 'px') { v.vul(HUID, 0.07); return; }
  if (v.vlak === 'nx') { v.vul(SHIRT, 0.06); return; }
  if (v.vlak === 'ny') { v.vul(SHIRT_DONKER, 0.06); return; }
  for (let y = 0; y < v.h; y++) for (let x = v.w - 5; x < v.w; x++) v.pix(x, y, HUID, 0.07);
}
function been(v) {
  v.vul(BROEK, 0.06);
  for (let y = 0; y < v.h; y++) for (let x = 0; x < v.w; x++) if (v.blok(x, y, 2) > 0.85) v.pix(x, y, BROEK_DONKER, 0.04);
  if (zijkant(v)) for (let y = v.h - 2; y < v.h; y++) for (let x = 0; x < v.w; x++) v.pix(x, y, SCHOEN, 0.05);
}

const heup = (z, fase) => ({ naam: 'been', maat: [4, 12, 4], midden: [0, 6, z], draaipunt: [0, 12, z], as: 'z', zwaai: [0.85, fase], verf: been });
// Arm recht vooruit, een heel klein beetje op en neer (schouder op y = 24).
const schouder = (z, fase) => ({ naam: 'arm', maat: [12, 4, 4], midden: [8, 22, z], draaipunt: [2, 22, z], as: 'z', zwaai: [0.06, fase], verf: arm });

export const ZOMBIE = registreerSoort('zombie', {
  delen: [
    stil('lijf', [4, 12, 8], [0, 18, 0], lijf),
    stil('kop', [8, 8, 8], [0, 28, 0], kop),
    heup(-2, 0), heup(2, Math.PI),
    schouder(-6, 0), schouder(6, 0.8),
  ],
});
