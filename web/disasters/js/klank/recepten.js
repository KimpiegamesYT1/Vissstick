// Recepten van de geluidsengine: hoe elk geluid is opgebouwd. recept(r, variant) → [mono] of [links, rechts], 48 kHz.
// Draait in werker.js. Welke geluiden er zijn, hoe hard en hoe ver ze klinken staat in catalogus.js (zelfde namen).

import { SR, leeg, wit, roze, bruin, dwaal, lp, hp, bp, vorm, slag, boog, punten, meng, schaal, verzadig, opPiek, uitloop,
  lus, tril, tik, strooi, bel, friedlander, donderkanaal, stem, echo, smeer, impuls } from './dsp.js';
import { MENU } from './menu.js';

const TAU = Math.PI * 2;
const stereo = maak => [maak(0), maak(1)];

// ---------- Materialen: brokken en breuk ----------

/** Eén steentje of brok dat ergens tegenaan tikt. maat 0 (gruis) .. 1 (kei). */
function steentje(x, t, maat, gain, r, toon = 0.5) {
  const f = 5200 * (0.16 ** maat) * r.tussen(0.75, 1.35);
  tik(x, t, f, 1.3, 0.0012 + maat * 0.004, gain * 1.6, r);
  tril(x, t, [[f * 0.72, 0.5, 0.018 + maat * 0.03], [f * 1.31, 0.35, 0.014 + maat * 0.02], [f * 2.07, 0.2, 0.01]], gain * toon);
  if (maat > 0.5) tril(x, t, [[r.tussen(90, 170), 1, 0.09], [r.tussen(190, 320), 0.6, 0.06]], gain * maat, 0.002);
}

/** Vallend puin: veel stukken die een paar keer stuiteren en steeds minder worden. */
function puin(sec, r, { stukken = 90, zwaar = 0.35, begin = 0, spreid = 0.4, toon = 0.3 } = {}) {   // toon: hoe hard elk steentje zelf klinkt
  const x = leeg(sec);
  for (let i = 0; i < stukken; i++) {
    const maat = r() ** (1 / Math.max(0.05, zwaar) * 0.6);
    let t = begin + r.exp(spreid), g = (0.15 + maat * 0.85) * r.tussen(0.3, 1), dt = r.tussen(0.07, 0.24);
    for (let k = 0; k < 6 && t < sec - 0.1; k++) { steentje(x, t, maat, g, r, toon); t += dt; dt *= r.tussen(0.5, 0.75); g *= r.tussen(0.35, 0.6); }
  }
  // Het schuiven van fijn gruis eronder.
  const s = hp(lp(roze(sec, r), 5200), 700), w = dwaal(sec, 24, r);
  meng(x, vorm(s, t => (t < begin ? 0 : Math.exp(-(t - begin) / (spreid * 1.6)) * w(t) ** 2)), 0.5);
  return x;
}

function breukSteen(r) {
  const x = leeg(1.1);
  let t = 0.001;
  const n = 3 + Math.floor(r() * 4);
  for (let i = 0; i < n; i++) {                            // de scheur: een paar knappen vlak na elkaar
    const g = i === 0 ? 1 : r.tussen(0.3, 0.8);
    tik(x, t, r.tussen(1400, 3600), 0.8, r.tussen(0.002, 0.006), g * 1.8, r);
    tril(x, t, [[r.tussen(110, 180), 0.9, 0.11], [r.tussen(260, 420), 0.7, 0.07], [r.tussen(700, 1200), 0.24, 0.03], [r.tussen(1800, 2900), 0.1, 0.018]], g, 0.0006);
    t += r.exp(0.016);
  }
  return [meng(x, puin(1.1, r, { stukken: 22, zwaar: 0.3, begin: 0.05, spreid: 0.13 }), 0.42)];
}

function breukHout(r) {
  const x = leeg(1), basis = r.tussen(0.8, 1.25);
  const plank = [[210, 1, 0.13], [385, 0.8, 0.11], [590, 0.6, 0.09], [930, 0.5, 0.06], [1480, 0.35, 0.045], [2350, 0.22, 0.03]]
    .map(([f, a, d]) => [f * basis * r.tussen(0.94, 1.06), a, d]);
  let t = 0.002, dt = r.tussen(0.02, 0.05);
  const voor = 2 + Math.floor(r() * 5);
  for (let i = 0; i < voor; i++) { tik(x, t, r.tussen(1800, 5200), 1.5, 0.0012, 0.5, r); tril(x, t, plank, 0.16); t += dt * r.tussen(0.5, 1.4); dt *= 0.7; }
  tik(x, t, 2300, 0.6, 0.006, 2.2, r); tril(x, t, plank, 1, 0.0003);          // de knap zelf
  strooi(t + 0.006, t + 0.3, u => 130 * Math.exp(-u / 0.09), u => {            // splinters
    tik(x, u, r.log(1500, 7000), 2, r.tussen(0.0006, 0.002), r() ** 2 * 1.3, r); tril(x, u, plank, r() ** 3 * 0.25);
  }, r);
  for (let i = 0; i < 4; i++) { const u = t + r.tussen(0.18, 0.6), g = r.tussen(0.1, 0.35), k = r.tussen(1.2, 2.2); tik(x, u, 1900, 1, 0.002, g, r); tril(x, u, plank.map(([f, a, d]) => [f * k, a, d * 0.8]), g, 0.0004); }
  return [x];
}

function glasscherf(x, t, r, g) {
  const f = r.log(1900, 7800), d = r.tussen(0.05, 0.38);
  tril(x, t, [[f, 1, d], [f * r.tussen(1.5, 1.9), 0.6, d * 0.7], [f * r.tussen(2.3, 3.1), 0.4, d * 0.45], [f * r.tussen(3.4, 4.4), 0.2, d * 0.3]], g * 0.5);
  tik(x, t, 8500, 0.8, 0.0006, g * 0.7, r);
}
function breukGlas(r) {
  const x = leeg(1.7);
  tik(x, 0.001, 4200, 0.5, 0.009, 3, r); tik(x, 0.003, 9000, 0.6, 0.016, 2, r);
  tril(x, 0.001, [[r.tussen(320, 520), 0.8, 0.05], [r.tussen(900, 1400), 0.6, 0.06]], 0.8);
  strooi(0.002, 0.12, 420, t => glasscherf(x, t, r, r() ** 2 * 0.6), r);         // de ruit valt uiteen
  strooi(0.16, 1.45, t => 85 * Math.exp(-t / 0.33), t => glasscherf(x, t, r, r() ** 1.7 * 0.55), r);   // scherven op de grond
  return [uitloop(x, 0.2)];
}

function breukMetaal(r) {
  const x = leeg(1.8), modi = [], b = r.tussen(150, 240);
  for (let i = 1; i < 26; i++) modi.push([b * i ** 1.32 * r.tussen(0.93, 1.07), 1 / i ** 0.55, r.tussen(0.5, 1.3) / (1 + i * 0.08)]);
  tik(x, 0.001, 2600, 0.5, 0.005, 2, r); tril(x, 0.001, modi, 0.5, 0.0002);
  for (let i = 0, t = 0.09; i < 4; i++, t += r.tussen(0.06, 0.2)) { const g = 0.4 * 0.6 ** i; tik(x, t, 3500, 1, 0.002, g, r); tril(x, t, modi, g * 0.35, 0.0003); }
  return [uitloop(x, 0.3)];
}

function breukAarde(r) {
  const x = leeg(0.8);
  meng(x, vorm(lp(bruin(0.35, r), 520), slag(0.004, 0.05)), 2);
  tril(x, 0.002, [[r.tussen(70, 110), 1, 0.12], [r.tussen(140, 200), 0.5, 0.08]], 0.9, 0.004);
  strooi(0.004, 0.6, t => 520 * Math.exp(-t / 0.12), t => tik(x, t, r.log(500, 3800), 0.9, r.tussen(0.0008, 0.004), r() ** 3 * 1.6, r), r);
  return [x];
}

function breukZand(r) {
  const x = vorm(hp(lp(roze(0.9, r), 7500), 900), t => slag(0.02, 0.17)(t) * 1.1);
  strooi(0, 0.7, t => 1500 * Math.exp(-t / 0.2), t => tik(x, t, r.log(1800, 8500), 1.4, 0.0009, r() ** 3 * 1.1, r), r);
  return [x];
}

function breukBlad(r) {
  const x = leeg(0.8);
  strooi(0, 0.6, t => 900 * Math.exp(-t / 0.16), t => tik(x, t, r.log(2400, 9500), 1.1, r.tussen(0.001, 0.005), r() ** 2.5, r), r);
  for (let i = 0; i < 5; i++) tik(x, r.tussen(0, 0.2), r.tussen(1100, 2600), 2.5, 0.002, 0.9, r);   // takjes
  return [x];
}

function breukZacht(r) {
  const x = vorm(lp(bruin(0.5, r), t => 900 * Math.exp(-t / 0.08) + 120), slag(0.006, 0.06));
  return [meng(x, vorm(bp(roze(0.5, r), 1500, 0.6), slag(0.01, 0.07)), 0.35)];
}

// ---------- Explosies ----------

/** Vuurbal: ruis waarvan het hoog in een paar tienden wegzakt, met onrustige sterkte (wervels). */
function vuurbal(sec, r, { hoog = 7000, laag = 130, zak = 0.16, uit = 0.45, onrust = 0.6 } = {}) {
  const w = dwaal(sec, 34, r);
  const x = hp(lp(roze(sec, r), t => laag + hoog * Math.exp(-t / zak), 0.6), 70);
  meng(x, bp(roze(sec, r), t => 260 + hoog * 0.22 * Math.exp(-t / (zak * 2)), 0.5), 0.8);   // het brullende midden
  return vorm(x, t => Math.min(1, t / 0.002) * Math.exp(-t / uit) * (1 - onrust + onrust * w(t) * 1.6));
}

function knal(sec, r, { kracht = 1, T = 0.016, uit = 0.5, drive = 1.8 } = {}) {
  const x = leeg(sec);
  const f = friedlander(sec, T * kracht, 0.9);
  meng(x, f, 5);
  meng(x, hp(f.slice(), 550), 1.9);                                                  // de scherpe rand
  meng(x, vuurbal(sec, r, { uit, zak: 0.15 * kracht, hoog: 3700, laag: 190 }), 3.1);
  tril(x, 0.002, [[68, 1, 0.34], [97, 0.9, 0.26], [151, 0.7, 0.17], [233, 0.45, 0.11]].map(([q, a, d]) => [q * r.tussen(0.93, 1.07), a, d]), 1.1, 0.002);   // het lijf van de klap
  // Grondstoot: de bodem veert na op een zakkende lage toon.
  let fase = 0; const g = leeg(sec);
  for (let i = 0; i < g.length; i++) { const t = i / SR; fase += TAU * (44 + 70 * Math.exp(-t / 0.07)) / SR / Math.sqrt(kracht); g[i] = Math.sin(fase) * Math.min(1, t / 0.006) * Math.exp(-t / (0.26 * kracht)); }
  meng(x, g, 0.6);
  // De vuurbal scheurt: losse korte knallen in de eerste kwart seconde.
  strooi(0.008, 0.3, t => 170 * Math.exp(-t / 0.1), t => tik(x, t, r.log(150, 1000), 0.5, r.tussen(0.003, 0.014), r() ** 2 * 2.4, r), r);
  smeer(x, r, { van: 0.018, tot: 0.55, sterk: 0.55, dof: 1000 });
  meng(x, vorm(lp(bruin(sec, r), 340), t => Math.min(1, t / 0.12) * Math.exp(-t / (uit * 1.5))), 2.4);   // nadreunen
  // Alleen de eerste paar honderdsten zijn helder; daarna is een knal dof. Na de verzadiging, want die maakt weer hoog bij.
  return lp(verzadig(opPiek(x), drive), t => 1500 + 5500 * Math.exp(-t / 0.1), 0.6);
}

function explosie(r) {
  const x = knal(2.6, r, { kracht: r.tussen(0.9, 1.15), uit: r.tussen(0.38, 0.5) });
  return [uitloop(meng(x, lp(puin(2.6, r, { stukken: 80, zwaar: 0.5, begin: 0.35, spreid: 0.45, toon: 0.1 }), 1800), 0.125), 0.4)];
}

function explosieVer(r) {
  const x = leeg(3.4), kan = donderkanaal(3.4, 40, 60, r, { golf: 0.014, zijtakken: 1 });
  meng(x, opPiek(lp(kan, 420)), 0.8);
  meng(x, vuurbal(3.4, r, { hoog: 900, laag: 170, zak: 0.35, uit: 0.6 }), 2.6);
  echo(x, r, { aantal: 9, tot: 1.1, sterk: 0.4, dof: 260 });
  return [uitloop(verzadig(opPiek(lp(x, 900)), 2), 0.8)];
}

function meteoorinslag(r) {
  const x = knal(4.2, r, { kracht: 1.55, T: 0.022, uit: 0.75, drive: 2.1 });
  meng(x, lp(puin(4.2, r, { stukken: 160, zwaar: 0.6, begin: 0.3, spreid: 0.8, toon: 0.14 }), 3000), 0.24);
  const sis = vorm(hp(roze(4.2, r), 2600), t => Math.min(1, t / 0.5) * Math.exp(-t / 1.3));   // gloeiend gesteente
  return [uitloop(meng(x, sis, 0.12), 0.8)];
}

function atoombom(r) {
  const S = 17, laag = bruin(S, r), w = dwaal(S, 5, r);
  // Beide kanalen delen de bas (die hoor je niet van opzij); het geruis en de weerkaatsingen verschillen.
  vorm(lp(laag, t => 130 + 260 * Math.exp(-t / 3)), t => Math.min(1, t / 0.05) * (0.5 + w(t) * 0.7) * Math.exp(-t / 4.6));
  const stoot = friedlander(S, 0.11, 0.6);
  return stereo(() => {
    const x = leeg(S);
    meng(x, stoot, 6); meng(x, hp(stoot.slice(), 900), 4); meng(x, laag, 2.6);
    meng(x, vuurbal(S, r, { hoog: 6500, laag: 260, zak: 1.1, uit: 2.6, onrust: 0.75 }), 3.6);
    meng(x, opPiek(donderkanaal(S, 180, 1500, r, { golf: 0.018, zijtakken: 5 })), 0.8, 0.35);   // de schok rolt over het land
    const wind = dwaal(S, 1.6, r);                                                              // de drukgolf trekt lucht mee terug
    meng(x, vorm(bp(roze(S, r), t => 260 + 420 * wind(t), 0.8), t => boog(S, 2.5, 9)(t) * (0.3 + wind(t))), 1.1);
    meng(x, puin(S, r, { stukken: 260, zwaar: 0.6, begin: 1.1, spreid: 2.6 }), 0.13);
    echo(x, r, { aantal: 10, tot: 1.6, sterk: 0.26, dof: 700 });
    return uitloop(verzadig(opPiek(x), 2.4), 4);
  });
}

// ---------- Onweer ----------

function donderDichtbij(r) {
  const S = 6.5;
  const kan = opPiek(donderkanaal(S, r.tussen(9, 20), r.tussen(1500, 2600), r, { golf: 0.0032, zijtakken: 6 }));
  const x = leeg(S);
  // Vlak voor de klap: het scheuren van de voorontladingen.
  strooi(0, 0.05, t => 900 + t * 26000, t => tik(x, t, r.log(900, 4200), 0.6, 0.0012, r() ** 2 * 0.9, r), r);
  const hoog = lp(hp(kan.slice(), 900), 6000);
  meng(x, vorm(kan, t => 1.1 + 0.6 * Math.exp(-t / 0.4)), 3, 0.028); meng(x, vorm(hoog, t => Math.exp(-t / 0.4)), 1.9, 0.028);
  meng(x, vorm(hp(lp(roze(S, r), 5000), 250), slag(0.001, 0.08)), 2.4, 0.03);
  meng(x, vorm(lp(bruin(S, r), t => 130 + 520 * Math.exp(-t / 1.1)), t => slag(0.03, 1.6)(t)), 0.42, 0.03);
  // De dreun die je in je borst voelt: een brede drukgolf en de grond die laag natrilt.
  meng(x, friedlander(S, 0.034, 0.7), 1.1, 0.03);
  tril(x, 0.034, [[41, 1.1, 1.7], [58, 1, 1.3], [83, 0.7, 0.9], [124, 0.4, 0.5]], 0.55, 0.003);
  lp(x, t => 600 + 8500 * Math.exp(-t / 0.35));
  echo(x, r, { aantal: 12, tot: 1.4, sterk: 0.3, dof: 900 });
  return [uitloop(verzadig(opPiek(x), 2.8), 2)];
}

/**
 * Het rollen na de klap: geluid van steeds verder en hoger in het kanaal, in golven die aanzwellen en wegebben, met de
 * nadruk op 35-150 Hz. Stereo en breed, want het komt uit de hele lucht; de laagste tonen zijn links en rechts gelijk.
 */
function donderRol(r) {
  const S = 14.5, golven = [];
  for (let t = 0.05; t < 10.5; t += r.tussen(0.6, 1.9)) golven.push([t, r.tussen(0.35, 1) * Math.exp(-t / 4.5), r.tussen(0.08, 0.35), r.tussen(0.5, 1.6)]);
  golven[0][1] = 1;
  const rol = t => golven.reduce((s, [t0, g, op, af]) => s + (t < t0 ? 0 : g * Math.min(1, (t - t0) / op) * Math.exp(-Math.max(0, t - t0 - op) / af)), 0);
  const brom = dwaal(S, 13, r);                                                       // het "rommelen" zelf: snelle, ongelijke stoten
  const diep = opPiek(vorm(lp(bruin(S, r), 105), t => rol(t) * (0.35 + 1.1 * brom(t) ** 1.5)));
  meng(diep, opPiek(lp(donderkanaal(S, 150, 3800, r, { golf: 0.019, zijtakken: 6 }), 130)), 0.7);
  return stereo(() => {
    const x = leeg(S), b2 = dwaal(S, 17, r);
    meng(x, diep, 1.15);
    meng(x, opPiek(vorm(lp(bruin(S, r), t => 300 + 500 * Math.exp(-t / 2.5)), t => rol(t) * (0.3 + 1.1 * b2(t) ** 1.5))), 1.1);
    meng(x, opPiek(vorm(bp(bruin(S, r), 230, 0.7), t => rol(t) * (0.2 + 1.2 * b2(t + 0.03) ** 2))), 0.8);   // zo hoor je het rollen ook op een laptop of telefoon
    meng(x, opPiek(lp(donderkanaal(S, r.tussen(90, 260), r.tussen(3000, 4600), r, { golf: 0.009, zijtakken: 8 }), t => 260 + 900 * Math.exp(-t / 2))), 1);
    echo(x, r, { aantal: 12, tot: 2.2, sterk: 0.3, dof: 420 });
    return uitloop(verzadig(opPiek(x), 2), 4);
  });
}

function donderVer(r) {
  const S = 12;
  const x = opPiek(lp(donderkanaal(S, r.tussen(350, 900), r.tussen(2600, 4200), r, { golf: 0.0065, zijtakken: 7 }), t => 200 + 800 * Math.exp(-t / 2.6)));
  const w = dwaal(S, 3.2, r);
  meng(x, vorm(lp(bruin(S, r), t => 120 + 200 * Math.exp(-t / 3)), t => boog(S, 0.5, 7)(t) * w(t) ** 1.5), 0.4);
  echo(x, r, { aantal: 14, tot: 2.4, sterk: 0.42, dof: 420 });
  return [uitloop(verzadig(opPiek(x), 1.9), 3)];
}

/** Opbouwende lading vlak voor een inslag: sproeiontlading (corona). */
function spanning(r) {
  const S = 2.6, x = vorm(hp(wit(S, r), 5200), t => 0.1 + 0.16 * (Math.sin(TAU * 100 * t) > 0.2 ? 1 : 0.15));
  strooi(0, S, 240, t => tik(x, t, r.log(2800, 11000), 1.2, r.tussen(0.0003, 0.0014), r() ** 4 * 5, r), r);
  return [lus(x, 0.3)];
}

// ---------- Weer ----------

/** Regen: losse druppels op een harde ondergrond, bellen in plassen en de verre druppels samen als ruis. */
function regen(r) {
  const S = 9;
  return stereo(() => {
    const w = dwaal(S, 0.7, r), x = leeg(S);
    meng(x, vorm(hp(lp(roze(S, r), 9500), 1100), t => 0.75 + 0.35 * w(t)), 0.5);
    meng(x, bp(roze(S, r), 520, 0.5), 0.16);
    strooi(0, S, 420, t => { const g = r() ** 5; tik(x, t, r.log(1400, 8500), 1.1, r.tussen(0.0008, 0.003), g * 2.6, r); }, r);
    strooi(0, S, 55, t => bel(x, t, r.log(0.0007, 0.0022), r() ** 3 * 0.32, 0.12), r);
    return lus(x, 0.8);
  });
}

function windlaag(S, r, { laag = 190, hoog = 620, vlaag = 0.35, q = 1.1, snijd = 0.25, romm = 1 } = {}) {
  const v = dwaal(S, vlaag, r), kl = dwaal(S, 2.3, r), sterk = t => 0.25 + 0.75 * v(t) ** 1.4 * (0.75 + 0.5 * kl(t));
  const x = vorm(bp(roze(S, r), t => laag + (hoog - laag) * sterk(t), q), sterk);
  meng(x, vorm(bp(roze(S, r), t => 1.9 * (laag + (hoog - laag) * sterk(t)), 3.5), t => sterk(t) ** 2), snijd);  // fluiten langs randen
  meng(x, vorm(lp(bruin(S, r), 110), t => sterk(t) ** 1.5), romm * 0.42);                                               // drukvlagen
  return x;
}
const wind = r => stereo(() => lus(windlaag(14, r, { laag: 150, hoog: 430, romm: 0.5, snijd: 0.08 }), 2));
const storm = r => stereo(() => {
  const x = windlaag(13, r, { laag: 220, hoog: 900, vlaag: 0.55, q: 0.9, snijd: 0.35, romm: 1.6 });
  return lus(meng(x, vorm(hp(roze(13, r), 2400), dwaal(13, 0.8, r)), 0.14), 2);       // takken en bladeren
});

/** Tornado: het bekende "goederentrein"-gebulder, een ronddraaiende bries en puin dat meeraast. */
function tornado(r) {
  const S = 9;
  const x = vorm(lp(bruin(S, r), 170), (d => t => 0.6 + 0.8 * d(t))(dwaal(S, 6, r)));
  schaal(x, 1.5);
  const d1 = dwaal(S, 11, r), rond = t => 0.62 + 0.38 * Math.sin(TAU * 1.4 * t + Math.sin(t * 2.1));
  meng(x, vorm(bp(roze(S, r), t => 230 + 90 * d1(t), 0.6), t => rond(t) * (0.6 + 0.6 * d1(t))), 3.4);
  const d2 = dwaal(S, 3, r);
  meng(x, vorm(bp(roze(S, r), t => 640 + 420 * d2(t), 1.6), t => 0.4 + 0.6 * d2(t)), 1.5);
  meng(x, vorm(hp(roze(S, r), 2300), t => rond(t + 0.3) ** 2), 0.6);
  strooi(0, S, 15, t => (r() < 0.6 ? steentje(x, t, r.tussen(0.3, 1), r() ** 2 * 0.7, r) : tril(x, t, [[r.tussen(180, 380), 1, 0.12], [r.tussen(500, 900), 0.6, 0.07]], r() ** 2 * 0.45, 0.0005)), r);
  return [lus(verzadig(opPiek(x), 2.4), 1)];
}

// ---------- Aarde ----------

/** Aardbeving: laag gerommel met schokken, en alles wat los zit rammelt mee. */
function beving(r) {
  const S = 10, schok = dwaal(S, 7, r), traag = dwaal(S, 0.8, r), kracht = t => (0.35 + 0.65 * traag(t)) * (0.45 + 0.9 * schok(t) ** 2);
  const bas = vorm(lp(bruin(S, r), 110), kracht);
  return stereo(() => {
    const x = leeg(S);
    meng(x, bas, 1.6);
    meng(x, vorm(bp(bruin(S, r), t => 120 + 90 * schok(t), 0.6), kracht), 2.4);
    meng(x, vorm(bp(roze(S, r), 420, 0.5), t => kracht(t) ** 2), 1.3);                 // schuivende grond
    strooi(0, S, t => 60 * kracht(t) ** 2 + 1, t => {
      const k = r();
      if (k < 0.55) steentje(x, t, r() * 0.8, r() ** 2 * 0.6, r);
      else if (k < 0.9) tril(x, t, [[r.tussen(260, 520), 1, 0.05], [r.tussen(700, 1300), 0.6, 0.03]], r() ** 2 * 0.5, 0.0004);
      else glasscherf(x, t, r, r() ** 2 * 0.05);
    }, r);
    return lus(verzadig(opPiek(x), 2.2), 1.2);
  });
}

/** De korst breekt: een diepe knal, scheuren die doorlopen en stenen die nastorten. */
function aardkraak(r) {
  const S = 3.6, x = leeg(S);
  tril(x, 0.004, [[38, 1.4, 0.9], [61, 1, 0.6], [97, 0.8, 0.35], [160, 0.5, 0.2]], 1.2, 0.002);
  let t = 0.003;
  for (let i = 0; i < 26 && t < 1.6; i++) {
    const g = r.tussen(0.25, 1) * Math.exp(-t / 0.8);
    tik(x, t, r.log(260, 2400), 0.7, r.tussen(0.004, 0.02), g * 2, r); tril(x, t, [[r.tussen(80, 190), 1, 0.12], [r.tussen(300, 700), 0.5, 0.05]], g * 0.6, 0.0008);
    t += r.exp(0.055);
  }
  meng(x, vorm(bp(bruin(S, r), t2 => 330 - 60 * t2, 1.2), (d => t2 => boog(S, 0.1, 2.6)(t2) * d(t2) ** 2)(dwaal(S, 38, r))), 5);   // wrijving: schuren
  meng(x, puin(S, r, { stukken: 110, zwaar: 0.6, begin: 0.25, spreid: 0.7 }), 0.4);
  return [uitloop(verzadig(opPiek(x), 2.6), 0.6)];
}

function instorting(r) {
  const S = 3.2, x = leeg(S);
  strooi(0.02, 0.9, t => 26 * Math.exp(-t / 0.4), t => {
    const g = r.tussen(0.3, 1);
    tril(x, t, [[r.tussen(55, 95), 0.7, 0.24], [r.tussen(120, 230), 0.9, 0.14], [r.tussen(300, 620), 0.6, 0.07]], g, 0.0015);
    tik(x, t, r.log(300, 1500), 0.6, r.tussen(0.006, 0.02), g * 1.6, r);
  }, r);
  meng(x, puin(S, r, { stukken: 150, zwaar: 0.6, begin: 0.02, spreid: 0.5 }), 0.6);
  meng(x, vorm(lp(bruin(S, r), 260), t => slag(0.08, 0.6)(t)), 1.4);
  return [uitloop(verzadig(opPiek(x), 2.4), 0.6)];
}

/** Zinkgat, aardgolf: grond die voortdurend wegglijdt. */
function grondschuif(r) {
  const S = 7, d = dwaal(S, 9, r), x = vorm(lp(bruin(S, r), 220), t => 0.5 + d(t));
  meng(x, vorm(bp(roze(S, r), t => 300 + 240 * d(t), 0.7), t => 0.4 + 0.8 * d(t)), 1.5);
  strooi(0, S, 90, t => steentje(x, t, r() ** 1.5, r() ** 2.5 * 1.1, r), r);
  return [lus(verzadig(opPiek(x), 1.8), 0.8)];
}

// ---------- Water ----------

function plons(r, groot = r() < 0.5) {
  const S = groot ? 2.2 : 1.3, x = leeg(S), m = groot ? 1 : 0.55;
  meng(x, vorm(lp(roze(S, r), t => 700 + 7500 * Math.exp(-t / (0.07 * m)), 0.6), slag(0.004, 0.09 * m)), 1.7);
  tril(x, 0.002, [[r.tussen(75, 115) / m, 1, 0.12]], 0.8, 0.004);
  // De holte klapt dicht: een paar grote bellen, daarna een wolk van kleine.
  for (let i = 0; i < (groot ? 9 : 4); i++) bel(x, r.tussen(0.05, 0.3) * m, r.log(0.007, 0.02), r.tussen(0.2, 0.55), 0.18);
  strooi(0.02, S * 0.75, t => 420 * m * Math.exp(-t / (0.22 * m)), t => bel(x, t, r.log(0.0009, 0.0065), r() ** 2 * 0.3, 0.1), r);
  meng(x, vorm(hp(roze(S, r), 1700), t => Math.min(1, t / 0.06) * Math.exp(-t / (0.3 * m))), 0.55);   // terugvallende druppels
  strooi(0.25 * m, S * 0.8, 38, t => { tik(x, t, r.log(2500, 8000), 1.3, 0.0015, r() ** 2 * 0.35, r); bel(x, t + 0.004, r.log(0.0008, 0.0025), r() ** 2 * 0.14); }, r);
  return [uitloop(x, 0.3)];
}

/** Stromend water: honderden bellen per seconde en bruisend schuim. druk 0..1: beekje → vloed. */
function stroom(S, r, druk) {
  const d = dwaal(S, 1.5, r), x = leeg(S);
  meng(x, vorm(bp(roze(S, r), t => 480 + 260 * d(t), 0.45), t => 0.55 + 0.6 * d(t)), 0.3 + druk * 1.5);
  meng(x, vorm(hp(lp(roze(S, r), 8500), 1800), t => 0.5 + 0.6 * d(t)), 0.12 + druk * 0.3);
  if (druk > 0.4) meng(x, vorm(lp(bruin(S, r), 140), t => 0.4 + d(t)), druk * 0.7);
  strooi(0, S, 210 + druk * 260, t => bel(x, t, r.log(0.0009, 0.004 + druk * 0.006), r() ** 3 * (0.42 - druk * 0.12), 0.09), r);
  return x;
}
const water = r => [lus(stroom(8, r, 0.05), 0.8)];
const vloed = r => stereo(() => lus(stroom(8, r, 0.8), 0.9));

function onderwater(r) {
  const S = 9;
  return stereo(() => {
    const d = dwaal(S, 0.6, r), x = vorm(lp(bruin(S, r), t => 260 + 180 * d(t)), t => 0.7 + 0.5 * d(t));
    schaal(x, 1.2);
    strooi(0, S, 2.2, t => { let u = t; for (let i = 0; i < 3 + r() * 7; i++) { bel(x, u, r.log(0.004, 0.013), r.tussen(0.04, 0.16), 0.22); u += r.exp(0.05); } }, r);
    return lus(lp(x, 1400), 1);
  });
}
function bubbels(r) {
  const x = leeg(1.1); let t = 0.01;
  for (let i = 0; i < 16; i++) { bel(x, t, r.log(0.0028, 0.011), r.tussen(0.3, 1), 0.25); t += r.exp(0.045); if (t > 0.85) break; }
  return [uitloop(lp(x, 2600), 0.15)];
}
function zwemslag(r) {
  const S = 0.9, x = vorm(bp(roze(S, r), t => 500 + 900 * Math.sin(Math.min(1, t / 0.5) * Math.PI), 0.6), boog(S, 0.2, 0.55));
  strooi(0.05, 0.7, 120, t => bel(x, t, r.log(0.0012, 0.006), r() ** 2 * 0.3, 0.12), r);
  return [x];
}

// ---------- Vuur, hitte, lava ----------

function knetter(x, van, tot, per, r, g = 1) {
  strooi(van, tot, per, t => {
    const k = r() ** 6, f = r.log(700, 5200);                                         // veel zachte tikjes, af en toe een harde knap
    tik(x, t, f, 0.9, r.tussen(0.0004, 0.0022), (0.12 + k * 3.2) * g, r);
    if (k > 0.25) { tril(x, t, [[r.tussen(320, 900), 0.7, 0.03], [f, 0.4, 0.012]], k * g); if (r() < 0.5) tik(x, t + r.tussen(0.004, 0.03), f * 1.3, 1, 0.001, k * g, r); }
  }, r);
}
function vuur(r) {
  const S = 9, d = dwaal(S, 5, r), e = dwaal(S, 1.1, r);
  const x = vorm(lp(bruin(S, r), t => 150 + 170 * d(t)), t => (0.35 + 0.9 * d(t)) * (0.6 + 0.6 * e(t)));
  schaal(x, 0.32);
  meng(x, vorm(bp(roze(S, r), 480, 0.5), t => 0.3 + d(t) * e(t)), 0.5);
  meng(x, vorm(hp(roze(S, r), 3600), t => 0.4 + 0.6 * e(t)), 0.12);
  knetter(x, 0, S, t => 14 + 46 * e(t) ** 2, r, 1.5);
  return [lus(x, 0.9)];
}
/** Een vlam die opschiet (Zonnevlam, ontbranden). */
function vlamstoot(r) {
  const S = 1.9, d = dwaal(S, 17, r), h = t => Math.min(1, t / 0.12) * Math.exp(-Math.max(0, t - 0.12) / 0.45);
  const x = vorm(lp(roze(S, r), t => 180 + 2600 * h(t), 0.7), t => h(t) * (0.45 + d(t)));
  schaal(x, 2);
  meng(x, vorm(lp(bruin(S, r), 220), h), 0.9);
  knetter(x, 0.15, 1.6, 26, r, 0.35);
  return [uitloop(verzadig(opPiek(x), 1.8), 0.4)];
}
function sis(r) {
  const S = 1.8, d = dwaal(S, 30, r);
  const x = vorm(hp(bp(wit(S, r), t => 6800 - 2200 * t, 0.5), 2200), t => Math.min(1, t / 0.015) * Math.exp(-t / 0.42) * (0.55 + 0.7 * d(t)));
  strooi(0, 1.2, t => 160 * Math.exp(-t / 0.4), t => bel(x, t, r.log(0.0007, 0.0024), r() ** 2 * 0.22), r);
  return [uitloop(x, 0.4)];
}
/** Taaie lava: grote bellen die langzaam opzwellen en openbarsten. */
function lavabel(x, t, r, g) {
  const f = r.tussen(70, 170), n = r.tussen(0.09, 0.2);
  const y = leeg(n * 2.4); let fase = 0;
  for (let i = 0; i < y.length; i++) { const u = i / SR; fase += TAU * f * (0.7 + 1.5 * (u / n) ** 2) / SR; y[i] = Math.sin(fase) * Math.min(1, u / n) ** 2 * (u > n ? Math.exp(-(u - n) / 0.025) : 1); }
  meng(x, y, g, t);
  tik(x, t + n, r.tussen(260, 700), 0.8, 0.012, g * 1.5, r);
}
function lava(r) {
  const S = 9, d = dwaal(S, 0.9, r), x = vorm(lp(bruin(S, r), 160), t => 0.4 + 0.6 * d(t));
  schaal(x, 0.45);
  strooi(0, S - 0.4, 4.5, t => lavabel(x, t, r, r.tussen(0.15, 0.6)), r);
  meng(x, vorm(hp(roze(S, r), 2800), t => 0.3 + d(t)), 0.07);
  knetter(x, 0, S, 5, r, 0.25);
  return [lus(x, 0.8)];
}
function lavaplof(r) {
  const x = leeg(1.3);
  for (let i = 0, t = 0; i < 4; i++, t += r.tussen(0.05, 0.2)) lavabel(x, t, r, i ? 0.4 : 1);
  meng(x, vorm(lp(roze(1.3, r), 900), slag(0.02, 0.12)), 0.6);
  return [uitloop(meng(x, sis(r)[0], 0.4, 0.06), 0.3)];
}

// ---------- Vallende dingen ----------

/** Meteoor in de lucht: brandend gesteente dat de lucht openscheurt. */
function meteoorvlucht(r) {
  const S = 5, d = dwaal(S, 24, r), e = dwaal(S, 4, r);
  const x = vorm(bp(roze(S, r), t => 330 + 200 * e(t), 0.5), t => 0.35 + 0.95 * d(t));
  schaal(x, 1.6);
  meng(x, vorm(lp(bruin(S, r), 240), t => 0.5 + e(t)), 0.8);
  meng(x, vorm(hp(roze(S, r), 2100), t => 0.25 + 0.7 * d(t) ** 2), 0.8);
  knetter(x, 0, S, 46, r, 0.7);
  return [lus(verzadig(opPiek(x), 2.2), 0.6)];
}
/** Zwaar voorwerp dat langs suist (aambeeld, vallend blok). */
function suis(r) {
  const S = 3, d = dwaal(S, 6, r), x = vorm(bp(roze(S, r), t => 620 + 240 * d(t), 2.2), t => 0.6 + 0.5 * d(t));
  meng(x, vorm(bp(roze(S, r), t => 1500 + 300 * d(t), 5), d), 0.35);
  return [lus(x, 0.5)];
}
/** Lucht langs je oren in een vrije val. */
function valwind(r) {
  const S = 6;
  return stereo(() => {
    const d = dwaal(S, 13, r), x = vorm(lp(roze(S, r), t => 700 + 900 * d(t)), t => 0.6 + 0.6 * d(t));
    return lus(hp(meng(x, vorm(lp(bruin(S, r), 150), t => d(t) ** 2), 0.6), 90), 0.7);
  });
}
function lont(r) {
  const S = 3.5, d = dwaal(S, 35, r), x = vorm(bp(wit(S, r), t => 1850 + 750 * d(t), 0.45), t => 0.35 + 0.65 * d(t) ** 1.5);
  strooi(0, S, 130, t => tik(x, t, r.log(700, 4200), 0.7, 0.0014, r() ** 3 * 2.2, r), r);
  return [lus(lp(x, 4000), 0.4)];
}
/** Aambeeld: massief staal, dus een heldere, lang doorklinkende klap met zwevende boventonen, plus de dreun in de grond. */
function aambeeld(r) {
  const S = 3, x = leeg(S), b = r.tussen(395, 450);
  const modi = [[1, 0.5, 1.1], [1.52, 0.7, 1.5], [2.18, 1, 1.9], [2.74, 0.75, 1.5], [3.61, 0.8, 1.2], [4.67, 0.6, 0.9], [5.9, 0.5, 0.7], [7.35, 0.4, 0.5], [9.1, 0.3, 0.35], [11.4, 0.22, 0.25], [14.2, 0.16, 0.16]]
    .flatMap(([k, a, d]) => [[b * k, a * 0.6, d], [b * k * r.tussen(1.002, 1.007), a * 0.4, d * 0.85]]);
  tik(x, 0.001, 3400, 0.4, 0.003, 2.6, r); tril(x, 0.001, modi, 0.42, 0.00006);
  tril(x, 0.001, [[52, 1.5, 0.32], [83, 1.1, 0.2], [140, 0.8, 0.12], [230, 0.5, 0.07]], 1, 0.0015);
  const t2 = r.tussen(0.1, 0.17); tik(x, t2, 2900, 0.7, 0.002, 0.7, r); tril(x, t2, modi, 0.12, 0.0001); tril(x, t2, [[90, 1, 0.12]], 0.4, 0.002);   // stuitert één keer
  meng(x, puin(S, r, { stukken: 45, zwaar: 0.35, begin: 0.04, spreid: 0.22 }), 0.4);
  return [uitloop(verzadig(opPiek(x), 1.6), 0.6)];
}

// ---------- Techniek ----------

/** Luchtalarm: twee gaatjesschijven (kleine terts uit elkaar) die een motor op toeren brengt en laat uitlopen. */
function sirene(r) {
  const S = 12.5, x = leeg(S), toer = punten([[0, 0.42], [4.2, 1], [7, 1], [11.6, 0.42], [12.5, 0.42]]);
  let a = 0, b = 0; const d = dwaal(S, 9, r), n = lp(hp(roze(S, r), 500), 4200);
  for (let i = 0; i < x.length; i++) {
    const t = i / SR, k = toer(t) * (1 + 0.004 * (d(t) - 0.5)), f = 415 * k;
    a += f / SR; b += f * 5 / 6 / SR; a -= a | 0; b -= b | 0;
    const g = p => { let s = 0; for (let h = 1; h <= 7; h++) s += Math.sin(TAU * h * p + h * 0.4) / h ** 1.15; return s; };
    x[i] = (g(a) + 0.85 * g(b)) * (0.18 + 0.82 * k * k) * 0.3 + n[i] * k * k * 0.25;
  }
  bp(x, 900, 0.35);                                                                    // de hoorn
  return [lus(verzadig(opPiek(x), 1.7), 0.9)];
}
/** Laserbalk: hoogspanning. Netbrom met boventonen en een sissende lichtboog die op 100 Hz meeklopt. */
function laser(r) {
  const S = 4, x = leeg(S), d = dwaal(S, 14, r);
  for (let i = 0; i < x.length; i++) {
    const t = i / SR; let s = 0;
    for (let h = 1; h <= 14; h++) s += Math.sin(TAU * 100 * h * t + h * h * 0.7) * (h & 1 ? 0.6 : 1) / h ** 0.8;
    x[i] = s * 0.17 * (0.75 + 0.4 * d(t));
  }
  const klop = t => 0.12 + Math.abs(Math.sin(TAU * 50 * t)) ** 6;
  const boogje = lp(hp(wit(S, r), 1900), 6500); for (let i = 0; i < boogje.length; i++) boogje[i] *= klop(i / SR) * (0.4 + 0.8 * d(i / SR));
  meng(x, boogje, 0.6);
  strooi(0, S, 40, t => tik(x, t, r.log(1500, 9000), 0.8, 0.001, r() ** 3 * 2.4, r), r);
  return [lus(verzadig(opPiek(x), 1.6), 0.3)];
}
function stroomuitval(r) {
  const S = 2.6, x = leeg(S);
  tik(x, 0.001, 1500, 0.5, 0.006, 2, r); tril(x, 0.001, [[88, 1, 0.3], [176, 0.7, 0.2], [410, 0.5, 0.12], [930, 0.3, 0.08]], 1, 0.0006);
  let f = 0; for (let i = 0; i < x.length; i++) {                                       // transformator die uitloopt
    const t = i / SR, k = Math.exp(-t / 0.7); f += 100 * k / SR;
    let s = 0; for (let h = 1; h < 9; h++) s += Math.sin(TAU * h * f) / h; x[i] += s * k * 0.3;
  }
  for (let i = 0; i < 26; i++) tik(x, r.exp(0.2), r.log(2500, 9000), 1, 0.001, r.tussen(0.2, 1), r);
  return [uitloop(x, 0.5)];
}
function schakels(x, t, r, g) {
  const f = r.log(1700, 4600), d = r.tussen(0.05, 0.16);
  tik(x, t, 5200, 0.7, 0.0008, g, r);
  tril(x, t, [[f, 1, d], [f * 1.58, 0.8, d * 0.8], [f * 2.24, 0.55, d * 0.6], [f * 3.1, 0.3, d * 0.4], [f * 0.41, 0.3, 0.04]], g * 0.5);
}
function rinkel(r) {
  const x = leeg(0.8);
  strooi(0, 0.5, t => 60 * Math.exp(-t / 0.22), t => schakels(x, t, r, r.tussen(0.15, 0.8)), r);
  return [x];
}
function kettingbreuk(r) {
  const x = leeg(1.8), modi = [610, 1020, 1690, 2540, 3700, 5300].map((f, i) => [f * r.tussen(0.95, 1.05), 1 / (1 + i * 0.25), 0.55 / (1 + i * 0.3)]);
  tik(x, 0.001, 3000, 0.4, 0.004, 2.6, r); tril(x, 0.001, modi, 0.7); tril(x, 0.001, [[120, 1, 0.08]], 1);
  strooi(0.05, 1.2, t => 48 * Math.exp(-t / 0.3), t => schakels(x, t, r, r.tussen(0.15, 0.7)), r);
  return [uitloop(x, 0.3)];
}
function schok(r) {
  const S = 0.6, x = leeg(S);
  for (let t = 0.002; t < 0.3; t += r.tussen(0.006, 0.018)) { tik(x, t, r.log(1800, 6500), 0.5, 0.0022, r.tussen(0.6, 1.7), r); tril(x, t, [[r.tussen(300, 800), 0.4, 0.01]], 1); }
  return [vorm(x, t => Math.exp(-t / 0.2))];
}
function zoef(r) {
  const S = 0.55, m = r.tussen(0.13, 0.19), h = t => Math.exp(-(((t - m) / 0.075) ** 2));
  const x = vorm(bp(roze(S, r), t => 380 + 1500 * h(t), 1.1), h);
  return [meng(x, vorm(hp(roze(S, r), 3000), h), 0.18)];
}
/** Verplaatst worden: lucht die in het gat stort. */
function verplaats(r) {
  const S = 1.3, x = vorm(bp(roze(S, r), t => 250 + 3200 * (t / 0.42) ** 3 * (t < 0.42 ? 1 : 0.2), 0.9), t => (t < 0.42 ? (t / 0.42) ** 3 : Math.exp(-(t - 0.42) / 0.07)));
  meng(x, friedlander(0.6, 0.008, 1), 0.8, 0.42); tril(x, 0.42, [[62, 1, 0.3], [105, 0.6, 0.2]], 0.7, 0.002);
  return [uitloop(x, 0.2)];
}
function hartslag(r) {
  const x = leeg(0.75), slagje = (t, g, f) => { tril(x, t, [[f, 1, 0.13], [f * 1.7, 0.5, 0.09], [f * 2.9, 0.2, 0.05]], g, 0.006); meng(x, vorm(lp(bruin(0.15, r), 170), slag(0.012, 0.03)), g * 1.2, t); };
  slagje(0.01, 1, 58); slagje(0.29, 0.7, 72);
  return [verzadig(opPiek(lp(x, 420)), 2.4)];
}
function klap(r) {
  const x = leeg(0.35);
  tril(x, 0.001, [[r.tussen(85, 125), 1.2, 0.09], [r.tussen(190, 260), 0.8, 0.05]], 1, 0.002);
  tik(x, 0.001, r.tussen(900, 1500), 0.6, 0.007, 2.4, r); tik(x, 0.002, 3400, 0.7, 0.003, 0.8, r);
  return [verzadig(opPiek(x), 1.6)];
}
function stapZand(r) {
  const S = 0.34, x = leeg(S), hak = r.tussen(0.09, 0.13);
  const druk = t => Math.exp(-(((t - 0.035) / 0.028) ** 2)) + 0.75 * Math.exp(-(((t - 0.035 - hak) / 0.04) ** 2));
  meng(x, vorm(hp(lp(roze(S, r), 6800), 650), druk), 0.55);
  strooi(0, S - 0.03, t => 2600 * druk(t) + 1, t => tik(x, t, r.log(1300, 7500), 1.3, 0.0009, r() ** 2.5 * 0.7, r), r);
  tril(x, 0.02, [[r.tussen(75, 100), 1, 0.05]], 0.35, 0.006);
  return [uitloop(x, 0.05)];
}

// ---------- Vuurwerk ----------

function pijl(r) {
  const S = 1.4, d = dwaal(S, 40, r), x = vorm(bp(roze(S, r), t => 900 + 1500 * t, 0.9), t => boog(S, 0.04, 1)(t) * (0.5 + 0.7 * d(t)));
  strooi(0, 1.1, 90, t => tik(x, t, r.log(1500, 6000), 1, 0.0012, r() ** 3 * 1.5 * (1 - t / 1.3), r), r);
  return [x];
}
function vuurwerkknal(r) {
  const x = knal(2.2, r, { kracht: 0.6, T: 0.007, uit: 0.17, drive: 1.6 });
  return [uitloop(smeer(x, r, { van: 0.05, tot: 1, sterk: 0.45, dof: 800 }), 0.5)];
}
function vuurwerkknetter(r) {
  const x = leeg(1.8);
  strooi(0.02, 1.5, t => 75 * Math.min(1, t / 0.15) * Math.exp(-t / 0.55) + 1, t => { tik(x, t, r.log(1300, 4800), 0.5, r.tussen(0.0015, 0.004), r.tussen(0.3, 1.3), r); }, r);
  return [uitloop(echo(x, r, { aantal: 6, tot: 0.4, sterk: 0.25, dof: 2500 }), 0.2)];
}

// ---------- Wezens ----------

const klank = (rij, k = 1) => () => rij.map(([f, b, g]) => [f * k, b, g]);
/** Tussen twee mondstanden bewegen: m(t) 0 = dicht, 1 = open. */
const mond = (dicht, open, m) => t => dicht.map(([f, b, g], i) => { const k = m(t), o = open[i]; return [f + (o[0] - f) * k, b + (o[1] - b) * k, g + (o[2] - g) * k]; });

function draakbrul(r) {
  const S = r.tussen(2.8, 3.8), k = r.tussen(0.9, 1.12), h = boog(S, 0.22, 1.5), m = punten([[0, 0.1], [0.35, 1], [S * 0.6, 0.85], [S, 0.15]]);
  const F = mond([[190, 90, 1], [520, 130, 0.6], [980, 200, 0.3], [1900, 400, 0.12]], [[430, 120, 1], [860, 160, 0.9], [1650, 280, 0.55], [2900, 500, 0.35]], m);
  const x = stem(S, r, { toon: punten([[0, 52 * k], [0.4, 88 * k], [S * 0.55, 74 * k], [S, 38 * k]]), sterkte: h, formanten: F, ruw: 0.95, lucht: 0.5 });
  meng(x, stem(S, r, { toon: punten([[0, 120 * k], [0.5, 235 * k], [S * 0.5, 190 * k], [S, 80 * k]]), sterkte: t => h(t) ** 2, formanten: F, ruw: 0.8, lucht: 0.3, beving: 0.03 }), 0.55);
  const d = dwaal(S, 32, r);
  meng(x, vorm(bp(roze(S, r), t => 500 + 900 * m(t), 0.6), t => h(t) * d(t)), 1.3);
  meng(x, vorm(lp(bruin(S, r), 180), h), 0.7);
  return [uitloop(verzadig(opPiek(x), 2.6), 0.5)];
}
/** Vleugels van een draak: bij elke slag een drukstoot en het klappen van leer. */
function draakvleugel(r) {
  const S = 6.4, x = leeg(S), per = 0.8;
  for (let t = 0.02; t < S - 0.2; t += per * r.tussen(0.95, 1.05)) {
    const g = r.tussen(0.75, 1), y = vorm(lp(roze(0.75, r), u => 130 + 900 * Math.exp(-(((u - 0.2) / 0.09) ** 2))), boog(0.75, 0.2, 0.45));
    meng(x, y, g * 1.6, t); meng(x, vorm(lp(bruin(0.6, r), 150), boog(0.6, 0.15, 0.4)), 0.9 * g, t + 0.04);
    tik(x, t + 0.21, 700, 0.5, 0.012, 0.6 * g, r);
  }
  return [lus(x, 0.4)];
}
function witherkreun(r) {
  const S = r.tussen(2.4, 3.2), h = boog(S, 0.5, 1.3), F = klank([[260, 70, 1], [610, 90, 0.7], [1250, 160, 0.3], [2600, 350, 0.16]]);
  const x = leeg(S);
  for (const [f, g] of [[61, 1], [92.5, 0.6], [43, 0.7]]) meng(x, stem(S, r, { toon: t => f * (1 + 0.1 * Math.sin(t * 2.3 + f) - 0.09 * t), sterkte: h, formanten: F, ruw: 0.7, lucht: 0.9, beving: 0.025 }), g);
  const d = dwaal(S, 22, r); meng(x, vorm(bp(roze(S, r), 1900, 1.2), t => h(t) * d(t)), 0.5);         // droge adem
  return [uitloop(verzadig(opPiek(x), 2.2), 0.5)];
}
function witherschot(r) {
  const S = 1.3, x = vorm(bp(roze(S, r), t => 260 + 2400 * Math.exp(-t / 0.13), 0.7), slag(0.012, 0.24));
  schaal(x, 1.8);
  meng(x, stem(S, r, { toon: t => 60 + 140 * Math.exp(-t / 0.12), sterkte: slag(0.01, 0.16), formanten: klank([[330, 90, 1], [900, 160, 0.7]]), ruw: 0.9, lucht: 0.8 }), 0.6);
  tril(x, 0.004, [[58, 1.2, 0.3], [95, 0.8, 0.18]], 0.9, 0.003);
  return [uitloop(verzadig(opPiek(x), 2), 0.3)];
}
function zombie(r) {
  const S = r.tussen(1.1, 2.3), k = r.tussen(0.82, 1.15), h = boog(S, 0.18, S * 0.5), a = r.tussen(78, 105), eind = r() < 0.4 ? 1.25 : 0.72;
  const m = punten([[0, 0], [S * r.tussen(0.25, 0.5), 1], [S, r() * 0.5]]);
  const F = mond([[330, 80, 1], [820, 110, 0.4], [2250, 220, 0.14], [3300, 350, 0.08]], [[620, 110, 1], [1080, 130, 0.75], [2450, 240, 0.28], [3500, 400, 0.14]], m);
  const x = stem(S, r, { toon: punten([[0, a], [S * 0.35, a * 1.18], [S, a * eind]]), sterkte: h, formanten: t => F(t).map(([f, b, g]) => [f * k, b, g]), ruw: r.tussen(0.6, 0.95), lucht: 0.55, beving: 0.022 });
  const d = dwaal(S, 26, r); meng(x, vorm(bp(roze(S, r), 1300 * k, 0.8), t => h(t) * d(t) ** 2), 0.5);        // slijm en adem
  return [uitloop(verzadig(opPiek(x), 1.8), 0.25)];
}
function weerwolfhuil(r) {
  const S = 5, x = stem(S, r, {
    toon: punten([[0, 170], [0.5, 330], [1.1, 455], [2.6, 440], [3.6, 395], [S, 210]]), sterkte: boog(S, 0.35, 2),
    formanten: mond([[420, 90, 1], [850, 120, 0.4], [2500, 300, 0.05]], [[560, 90, 1], [980, 130, 0.5], [2700, 300, 0.1]], punten([[0, 0], [1.2, 1], [3.4, 0.7], [S, 0]])),
    ruw: 0.06, lucht: 0.16, tril: [5.2, 0.007], beving: 0.006 });
  return [uitloop(echo(x, r, { aantal: 8, tot: 1.1, sterk: 0.16, dof: 1400 }), 1)];
}
function grom(r) {
  const S = r.tussen(1.5, 2.2), h = boog(S, 0.2, 0.9), d = dwaal(S, 9, r);
  const x = stem(S, r, { toon: t => 44 + 14 * d(t), sterkte: t => h(t) * (0.6 + 0.5 * d(t)), formanten: klank([[310, 80, 1], [760, 120, 0.8], [1500, 220, 0.5], [2700, 380, 0.3]]), ruw: 1, lucht: 0.7, beving: 0.03 });
  return [uitloop(verzadig(opPiek(x), 2.4), 0.3)];
}
function vleermuis(r) {
  const S = 0.75, x = leeg(S); let t = 0.02;
  for (let i = 0; i < 3 + r() * 6; i++) {                                              // tsjirpjes die in een paar ms omlaag schieten
    const n = r.tussen(0.012, 0.045), f0 = r.tussen(7500, 11500), f1 = f0 * r.tussen(0.45, 0.65), y = leeg(n); let p = 0;
    for (let j = 0; j < y.length; j++) { const u = j / y.length; p += TAU * f0 * (f1 / f0) ** u * (1 + 0.03 * Math.sin(u * 60)) / SR; y[j] = (Math.sin(p) + 0.3 * Math.sin(p * 1.5)) * Math.sin(Math.PI * u) ** 0.7; }
    meng(x, y, r.tussen(0.3, 1), t); t += n + r.tussen(0.02, 0.1); if (t > S - 0.1) break;
  }
  for (let u = 0.01; u < S - 0.08; u += r.tussen(0.055, 0.075)) meng(x, vorm(bp(roze(0.06, r), 850, 0.7), boog(0.06, 0.015, 0.04)), 0.5, u);   // vleugeltjes
  return [x];
}
function koe(r) {
  const S = r.tussen(1.4, 2.1), k = r.tussen(0.9, 1.12), m = punten([[0, 0], [0.45, 0.2], [0.75, 1], [S, 0.75]]);
  return [uitloop(verzadig(opPiek(stem(S, r, { toon: punten([[0, 105 * k], [0.5, 128 * k], [S * 0.6, 168 * k], [S, 112 * k]]), sterkte: boog(S, 0.18, 0.5),
    formanten: mond([[230, 60, 1], [900, 160, 0.12], [2100, 300, 0.05]], [[440, 90, 1], [790, 120, 0.7], [2350, 280, 0.16]], m), ruw: 0.32, lucht: 0.2, beving: 0.012 })), 1.7), 0.2)];
}
function varken(r) {
  const x = leeg(1.1); let t = 0.02;
  for (let i = 0; i < 2 + r() * 3; i++) {
    const n = r.tussen(0.13, 0.26), gil = r() < 0.25;
    meng(x, stem(n, r, { toon: u => (gil ? 620 : 88) * (1 + 0.5 * Math.sin(Math.PI * u / n)), sterkte: boog(n, 0.025, 0.09), formanten: klank([[380, 110, 1], [1150, 180, 0.8], [2500, 300, 0.45]]), ruw: 0.95, lucht: 1.1, beving: 0.04 }), r.tussen(0.6, 1), t);
    t += n + r.tussen(0.03, 0.12); if (t > 0.8) break;
  }
  return [verzadig(opPiek(x), 1.8)];
}
function schaap(r) {
  const S = r.tussen(0.8, 1.25), f = r.tussen(215, 310), w = t => 0.62 + 0.38 * Math.sin(TAU * 8.5 * t);
  return [verzadig(opPiek(stem(S, r, { toon: punten([[0, f * 0.92], [0.15, f * 1.08], [S, f * 0.86]]), sterkte: t => boog(S, 0.05, 0.25)(t) * w(t), tril: [8.5, 0.045],
    formanten: klank([[640, 110, 1], [1550, 170, 0.75], [2600, 260, 0.4], [3700, 400, 0.15]]), ruw: 0.35, lucht: 0.3 })), 1.5)];
}
/** Kudde in galop: honderden hoeven, dreunende grond. */
function hoeven(r) {
  const S = 6, bas = lp(bruin(S, r), 150), d = dwaal(S, 8, r);
  vorm(bas, t => 0.5 + d(t));
  const x = leeg(S); meng(x, bas, 0.3);
  for (let k = 0; k < 26; k++) {
    const per = r.tussen(0.4, 0.5), dicht = r() ** 3, g = 0.07 + dicht * 1.2, f = r.tussen(85, 160);
    for (let t = r() * per; t < S - 0.1; t += per * r.tussen(0.97, 1.03)) for (const o of [0, 0.075, 0.15, 0.27]) {   // galop: drie tellen en een sprong
      const u = t + o + r.gauss() * 0.006; if (u < 0) continue;
      tril(x, u, [[f, 1, 0.07], [f * 2.3, 0.5, 0.04]], g * 0.55, 0.002); tik(x, u, r.tussen(420, 1300), 0.7, 0.004, g * r.tussen(0.9, 2), r);
    }
  }
  meng(x, vorm(bp(roze(S, r), 900, 0.4), t => 0.4 + 0.6 * d(t)), 0.35);
  return [lus(verzadig(opPiek(x), 2), 0.5)];
}

// ---------- Overzicht ----------

export const RECEPTEN = {
  ...MENU,
  breuk_steen: breukSteen, breuk_hout: breukHout, breuk_glas: breukGlas, breuk_metaal: breukMetaal, breuk_aarde: breukAarde,
  breuk_zand: breukZand, breuk_blad: breukBlad, breuk_zacht: breukZacht,
  explosie, explosie_ver: explosieVer, meteoorinslag, atoombom,
  donder_dichtbij: donderDichtbij, donder_rol: donderRol, donder_ver: donderVer, spanning, regen, wind, storm, tornado,
  beving, aardkraak, instorting, grondschuif,
  plons, water, vloed, onderwater, bubbels, zwemslag,
  vuur, vlamstoot, sis, lava, lavaplof,
  meteoorvlucht, suis, valwind, lont, aambeeld,
  sirene, laser, stroomuitval, rinkel, kettingbreuk, schok, zoef, verplaats, hartslag, klap, stap_zand: stapZand,
  pijl, vuurwerkknal, vuurwerkknetter,
  draakbrul, draakvleugel, witherkreun, witherschot, zombie, weerwolfhuil, grom, vleermuis, koe, varken, schaap, hoeven,
  galm_buiten: r => stereo(() => impuls(2.4, 1.9, r, { voor: 0.018, dof: 2300, dofEind: 420, los: 40, losTot: 0.4, sterk: 0.5, staart: 0.7, opbouw: 0.12 })),
  galm_binnen: r => stereo(() => impuls(1.1, 0.75, r, { voor: 0.006, dof: 2400, dofEind: 700, los: 70, losTot: 0.11, sterk: 0.35 })),
};
