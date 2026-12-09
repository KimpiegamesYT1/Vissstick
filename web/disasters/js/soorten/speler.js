// Soort 'speler' voor js/wezens.js: het lijf van andere spelers in multiplayer (plan-multiplayer.md, stap 3).
// Blokkig poppetje zoals in Minecraft: lijf 4 x 12 x 8, armen en benen 4 x 12 x 4 (samen 24 pixels = 1,5 blok tot de nek).
// ZONDER kop: die tekent js/spelers.js per speler apart (eigen gezicht uit de Discord-profielfoto, en hij kijkt omhoog/omlaag).
// Voeten op y = 0, kijkrichting +x. Armen en benen zwaaien tegengesteld (as 'z'); tempo 0 = stilstaan.

import { registreerSoort, zijkant, stil } from '../wezens.js';

const SHIRT = [206, 118, 44], SHIRT_DONKER = [170, 92, 32];
const BROEK = [58, 60, 74], BROEK_DONKER = [44, 46, 58], SCHOEN = [36, 34, 38];
const HUID = [214, 166, 128];

function lijf(v) {
  v.vul(SHIRT, 0.05);
  for (let y = 0; y < v.h; y++) for (let x = 0; x < v.w; x++) if (v.blok(x, y, 2) > 0.86) v.pix(x, y, SHIRT_DONKER, 0.04);
  // Onderrand van het shirt iets donkerder, zodat het lijf niet in de broek overloopt.
  if (zijkant(v)) for (let x = 0; x < v.w; x++) v.pix(x, v.h - 1, SHIRT_DONKER, 0.03);
}
// Arm: bovenste 4 pixels mouw, daaronder huid; de onderkant is de hand.
function arm(v) {
  if (v.vlak === 'py') return v.vul(SHIRT, 0.05);
  if (v.vlak === 'ny') return v.vul(HUID, 0.05);
  v.vul(HUID, 0.05);
  for (let y = 0; y < 4; y++) for (let x = 0; x < v.w; x++) v.pix(x, y, SHIRT, 0.05);
}
function been(v) {
  v.vul(BROEK, 0.05);
  for (let y = 0; y < v.h; y++) for (let x = 0; x < v.w; x++) if (v.blok(x, y, 2) > 0.86) v.pix(x, y, BROEK_DONKER, 0.04);
  if (zijkant(v)) for (let y = v.h - 2; y < v.h; y++) for (let x = 0; x < v.w; x++) v.pix(x, y, SCHOEN, 0.05);
  if (v.vlak === 'ny') v.vul(SCHOEN, 0.04);
}

const heup = (z, fase) => ({ naam: 'been', maat: [4, 12, 4], midden: [0, 6, z], draaipunt: [0, 12, z], as: 'z', zwaai: [0.8, fase], verf: been });
const schouder = (z, fase) => ({ naam: 'arm', maat: [4, 12, 4], midden: [0, 18, z], draaipunt: [0, 22, z], as: 'z', zwaai: [0.7, fase], verf: arm });

export const SPELER = registreerSoort('speler', {
  delen: [
    stil('lijf', [4, 12, 8], [0, 18, 0], lijf),
    heup(-2, 0), heup(2, Math.PI),
    schouder(-6, Math.PI), schouder(6, 0),
  ],
});
