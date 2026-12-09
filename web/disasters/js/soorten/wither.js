// Wither (voor de ramp Withers, js/rampen/withers.js): drie koppen op een schouderbalk, een ruggengraat met ribben en een staart,
// donkergrijs en bijna zwart, zoals in Minecraft. Kijkrichting +x, de onderkant van de staart op y = 0; breed over z.
// Meldt zichzelf aan bij js/wezens.js (registreerSoort): dit bestand moet dus geïmporteerd zijn vóór new Wezens().

import { registreerSoort, kopdeel, stil, ogen, zijkant } from '../wezens.js';

const BOT = [74, 74, 80], DONKER = [34, 34, 40], KOP = [58, 58, 64], KAAK = [20, 20, 24], OOG = [214, 214, 220];

function bot(v) {
  v.vul(BOT, 0.07);
  for (let y = 0; y < v.h; y++) for (let x = 0; x < v.w; x++) if (v.blok(x, y, 2) > 0.78) v.pix(x, y, DONKER, 0.05);
}
function rib(v) { v.vul(BOT, 0.08); }
function staart(v) { v.vul(DONKER, 0.1); }
// Hoofd: donkergrijs, op het voorvlak lichte ogen en een mond.
function hoofd(v) {
  v.vul(KOP, 0.07);
  if (v.vlak === 'px') {
    const w = v.w;
    for (let y = 2; y < 4 && y < v.h; y++) {
      v.pix(1, y, OOG, 0); v.pix(2, y, KAAK, 0);
      v.pix(w - 2, y, OOG, 0); v.pix(w - 3, y, KAAK, 0);
    }
    for (let x = 1; x < w - 1; x++) v.pix(x, v.h - 2, KAAK, 0.05);
  } else if (zijkant(v)) {
    for (let x = 0; x < v.w; x++) v.pix(x, v.h - 1, DONKER, 0.05);
  }
}

// Alle maten in pixels (1/16 blok). De balk ligt op y 21..24; de middelste kop is groter dan de twee zijkoppen.
const NEK = [0, 22.5, 0];
export const WITHER = registreerSoort('wither', {
  delen: [
    stil('staart', [3, 7, 3], [-1, 3.5, 0], staart),
    stil('ruggengraat', [3, 14, 3], [0, 14, 0], bot),
    stil('rib', [2, 2, 12], [-1, 19.5, 0], rib),
    stil('rib', [2, 2, 9], [-1, 16.5, 0], rib),
    stil('rib', [2, 2, 6], [-1, 13.5, 0], rib),
    stil('balk', [3, 3, 20], [0, 22.5, 0], bot),
    kopdeel('kop', [8, 8, 8], [1, 28, 0], NEK, hoofd),
    kopdeel('kop', [6, 6, 6], [0, 27, -8.5], NEK, hoofd),
    kopdeel('kop', [6, 6, 6], [0, 27, 8.5], NEK, hoofd),
  ],
});

