// Speelstijlen van de NPC's: iedereen overleeft op dezelfde manier (gevaar.mjs), maar wat hij doet als het rustig is verschilt
// per persoon. Zo lijken ze niet op elkaar. Elke NPC krijgt een stijl uit een geschud stapeltje, dus ze komen allemaal voor.
//
//   hoog    waar gaan zijn uitstapjes heen: 1 = zo hoog mogelijk, 0 = maakt niet uit, negatief = liever beneden
//   ver     0-1: hoe graag gaat hij ver weg
//   rust    [min, max] ticks tussen twee uitstapjes
//   ren     0-1: hoe vaak rent hij als het rustig is (anders wandelt hij)
//   hup     kans per tick op een sprintsprong op een recht stuk
//   pauze   [elke min, max, duur min, max] ticks: even stilstaan
//   gek     0-1: hoe vaak haalt hij een geintje uit, en grap: welke (spring, buk, draai, kijk), met gewicht
//   volg    loopt achter iemand aan (het liefst een echte speler)
//   ruimte  positief = blijft bij anderen uit de buurt, negatief = zoekt gezelschap
//   items   hoe graag wil hij items
//   moed    [min, max] vechten en risico's nemen
//   zorg    hoe zwaar telt gevaar (1 = gewoon); blijft dicht bij 1, want overleven willen ze allemaal
//   blik    hoeveel kijkt hij om zich heen onder het lopen (radialen)
//   vlucht  bij Gravity Shift: waar in de hoogte zweeft hij het liefst (0 = laag, 1 = boven de map)
const STIJLEN = {
  klimmer:     { hoog: 1.0, ver: 0.3, rust: [120, 320], ren: 0.8, hup: 0.10, pauze: [140, 340, 16, 40], gek: 0.25, grap: { spring: 2, kijk: 3 }, ruimte: 0, items: 0.9, moed: [0.4, 0.8], zorg: 1, blik: 0.25, vlucht: 0.95 },
  ontdekker:   { hoog: 0.35, ver: 1.0, rust: [10, 60], ren: 0.75, hup: 0.06, pauze: [240, 600, 10, 24], gek: 0.15, grap: { kijk: 4, spring: 1 }, ruimte: 0.3, items: 1, moed: [0.3, 0.7], zorg: 1, blik: 0.55, vlucht: 0.6 },
  haas:        { hoog: 0.2, ver: 0.8, rust: [0, 40], ren: 1, hup: 0.6, pauze: [500, 900, 6, 14], gek: 0.4, grap: { spring: 5, draai: 1 }, ruimte: 0, items: 1, moed: [0.4, 0.9], zorg: 0.95, blik: 0.1, vlucht: 0.5 },
  uitkijk:     { hoog: 0.85, ver: 0.1, rust: [400, 800], ren: 0.5, hup: 0.02, pauze: [60, 140, 24, 60], gek: 0.35, grap: { kijk: 6, buk: 2 }, ruimte: 0.6, items: 0.6, moed: [0.2, 0.5], zorg: 1.1, blik: 0.4, vlucht: 0.8 },
  meeloper:    { hoog: 0.1, ver: 0.2, rust: [60, 160], ren: 0.9, hup: 0.08, pauze: [160, 400, 10, 24], gek: 0.5, grap: { buk: 4, spring: 2, kijk: 1 }, volg: true, ruimte: -0.4, items: 0.9, moed: [0.3, 0.7], zorg: 1, blik: 0.15, vlucht: 0.4 },
  clown:       { hoog: 0.3, ver: 0.4, rust: [80, 240], ren: 0.7, hup: 0.3, pauze: [100, 260, 14, 40], gek: 1, grap: { draai: 4, buk: 4, spring: 3 }, ruimte: -0.5, items: 0.8, moed: [0.5, 1], zorg: 0.95, blik: 0.7, vlucht: 0.7 },
  verzamelaar: { hoog: 0.15, ver: 0.7, rust: [40, 120], ren: 0.9, hup: 0.06, pauze: [260, 600, 10, 20], gek: 0.1, grap: { kijk: 1 }, ruimte: 0.2, items: 2.2, moed: [0.3, 0.6], zorg: 1, blik: 0.35, vlucht: 0.3 },
  vechter:     { hoog: 0.1, ver: 0.3, rust: [60, 180], ren: 1, hup: 0.2, pauze: [300, 700, 8, 18], gek: 0.3, grap: { spring: 3, buk: 1 }, ruimte: -0.7, items: 1.2, moed: [0.85, 1], zorg: 0.95, blik: 0.1, vlucht: 0.35 },
  voorzichtig: { hoog: 0.05, ver: 0.2, rust: [160, 400], ren: 0.25, hup: 0, pauze: [90, 240, 14, 34], gek: 0.15, grap: { kijk: 5, buk: 1 }, ruimte: 0.8, items: 0.8, moed: [0.05, 0.3], zorg: 1.2, blik: 0.45, vlucht: 0.1 },
  wandelaar:   { hoog: 0.45, ver: 0.6, rust: [30, 120], ren: 0.1, hup: 0.01, pauze: [120, 320, 14, 36], gek: 0.2, grap: { kijk: 4, spring: 1 }, ruimte: 0, items: 0.9, moed: [0.2, 0.6], zorg: 1, blik: 0.5, vlucht: 0.5 },
};
export const NAMEN = Object.keys(STIJLEN);

/** Een stijl voor deze NPC, met kleine persoonlijke verschillen. stapel: gedeeld door het team, wordt vanzelf bijgevuld. */
export function kiesStijl(stapel, rnd) {
  if (!stapel.length) stapel.push(...NAMEN);
  const naam = stapel.splice(Math.floor(rnd() * stapel.length), 1)[0], s = STIJLEN[naam], om = (v, d) => v + (rnd() - 0.5) * 2 * d;
  const grap = Object.entries(s.grap).flatMap(([k, n]) => Array(n).fill(k));
  return { ...s, naam, grap, hoog: om(s.hoog, 0.12), ver: om(s.ver, 0.1), ren: om(s.ren, 0.08), hup: s.hup * (0.7 + rnd() * 0.6), vlucht: om(s.vlucht, 0.15),
    moed: s.moed[0] + rnd() * (s.moed[1] - s.moed[0]), blikTempo: 0.03 + rnd() * 0.05, draai: 0.2 + rnd() * 0.22 };
}
