// Recepten voor plekken en situaties: de sfeer per map, regen op het dak, onder water, vlak langs je heen, stoom, de laser.
// Zelfde regels als recepten.js. Welke map wat krijgt staat in catalogus.js (SFEER), wanneer het klinkt in regie.js.

import { SR, leeg, roze, bruin, dwaal, lp, hp, bp, vorm, slag, boog, meng, schaal, verzadig, opPiek, uitloop, lus, tril, tik, strooi, bel, friedlander, smeer } from './dsp.js';

const TAU = Math.PI * 2;
const stereo = maak => [maak(0), maak(1)];

// ---------- Laser ----------

/** Laserbalk: diepe, zuivere tonen die langzaam tegen elkaar zweven, met een zachte gloed. Geen gepruttel: niets klopt op vaste maat. */
function laser(r) {
  const S = 6, x = leeg(S + 0.5), d = dwaal(S + 0.5, 1.3, r), e = dwaal(S + 0.5, 2.1, r);
  const tonen = [[87, 0.8], [87.6, 0.6], [130.5, 0.7], [131.4, 0.45], [174, 0.42], [175.1, 0.3], [261, 0.36], [262.3, 0.28], [348, 0.22], [349.5, 0.16], [522, 0.12]].map(([f, g]) => [f, g, r() * TAU]);
  for (let i = 0; i < x.length; i++) { const t = i / SR; let s = 0; for (const [f, g, p] of tonen) s += Math.sin(TAU * f * t + p + 0.5 * Math.sin(TAU * 0.4 * t + p)) * g; x[i] = s * (0.72 + 0.35 * d(t)); }
  meng(x, vorm(bp(roze(S + 0.5, r), t => 520 + 260 * e(t), 1.1), t => 0.5 + 0.6 * e(t)), 1.5);   // hete lucht rond de balk
  meng(x, vorm(bp(roze(S + 0.5, r), 1500, 0.8), t => d(t) ** 2), 0.28);
  return [lus(verzadig(opPiek(x), 1.15), 0.5)];
}

// ---------- Situaties ----------

/** Een los blok dat neerkomt: zware doffe dreun, en het nawiebelen. */
function blokdreun(r) {
  const x = leeg(0.75), k = r.tussen(0.85, 1.2);
  tril(x, 0.002, [[58 * k, 1.2, 0.2], [96 * k, 1, 0.13], [168 * k, 0.6, 0.08], [290 * k, 0.35, 0.05]], 1.1, 0.0015);
  tik(x, 0.002, 520 * k, 0.5, 0.009, 2, r); tik(x, 0.003, 1500, 0.6, 0.004, 0.7, r);
  const t = r.tussen(0.08, 0.14); tril(x, t, [[75 * k, 1, 0.1], [140 * k, 0.6, 0.06]], 0.35, 0.002); tik(x, t, 700, 0.6, 0.006, 0.5, r);
  strooi(0.01, 0.45, u => 160 * Math.exp(-u / 0.12), u => tik(x, u, r.log(500, 2400), 0.8, 0.003, r() ** 3 * 0.8, r), r);
  return [uitloop(verzadig(opPiek(x), 1.7), 0.1)];
}
/** Iets groots dat rakelings langs je hoofd schiet: aanzwellen, voorbij en meteen lager. */
function scheer(r) {
  const S = 0.95, m = r.tussen(0.3, 0.38), h = t => (t < m ? Math.exp(-(m - t) / 0.085) : Math.exp(-(t - m) / 0.13)), d = dwaal(S, 26, r);
  const x = vorm(bp(roze(S, r), t => (t < m ? 900 + 500 * h(t) : 420 + 980 * h(t)), 0.8), t => h(t) * (0.6 + 0.6 * d(t)));
  schaal(x, 1.6); meng(x, vorm(lp(bruin(S, r), 190), h), 1.1);
  return [uitloop(x, 0.15)];
}
/** Even een piep in je oren na een klap vlakbij. Heel zacht (catalogus.js) en niet te hoog. */
function oorpiep(r) {
  const S = 3.6, x = leeg(S); for (const [f, g] of [[2350, 1], [2362, 0.7], [3140, 0.25]]) { const p = r() * TAU; for (let i = 0; i < x.length; i++) x[i] += Math.sin(TAU * f * i / SR + p) * g; }
  return [uitloop(vorm(x, t => Math.min(1, t / 0.25) * Math.exp(-t / 1.1)), 1)];
}
/** Explosie onder water: een klap in je buik, de gasbel die een paar keer pulseert, en een wolk bellen. */
function explosieWater(r) {
  const S = 3.4, x = leeg(S); let t = 0.004, dt = r.tussen(0.2, 0.26), g = 1;
  meng(x, friedlander(0.4, 0.012, 1), 2.5);
  for (let i = 0; i < 4; i++) { tril(x, t, [[46, 1.3, 0.4], [71, 1, 0.28], [118, 0.5, 0.15]], g, 0.004); meng(x, vorm(lp(bruin(0.5, r), 260), slag(0.012, 0.12)), 1.6 * g, t); t += dt; dt *= 0.78; g *= 0.55; }
  for (let i = 0; i < 26; i++) bel(x, 0.15 + r.exp(0.5), r.log(0.008, 0.028), r.tussen(0.1, 0.35), 0.2);
  strooi(0.1, S - 0.5, u => 190 * Math.exp(-u / 0.8), u => bel(x, u, r.log(0.0025, 0.009), r() ** 2 * 0.22, 0.15), r);
  return [uitloop(verzadig(opPiek(lp(x, 1500)), 2), 0.8)];
}
/** Water dat door een inslag of explosie omhoog spuit en weer neerklettert. */
function waterzuil(r) {
  const S = 3.2, x = leeg(S), d = dwaal(S, 18, r);
  tril(x, 0.003, [[52, 1.3, 0.35], [84, 1, 0.22]], 1.2, 0.003);
  meng(x, vorm(lp(roze(S, r), t => 500 + 4200 * Math.exp(-t / 0.25), 0.6), t => Math.min(1, t / 0.03) * Math.exp(-t / 0.3)), 2.2);
  meng(x, vorm(bp(roze(S, r), 1300, 0.45), t => Math.exp(-(((t - 1.1) / 0.5) ** 2)) * (0.5 + 0.7 * d(t))), 1.3);                    // het neerkomen
  strooi(0.5, S - 0.4, t => 260 * Math.exp(-(((t - 1.2) / 0.5) ** 2)), t => bel(x, t, r.log(0.0018, 0.009), r() ** 2 * 0.3, 0.12), r);
  return [uitloop(verzadig(opPiek(x), 1.5), 0.6)];
}
/** Water op vuur of lava: een zware wolk stoom. */
function stoom(r) {
  const S = 2.6, d = dwaal(S, 22, r), x = vorm(bp(roze(S, r), t => 2500 - 1500 * Math.min(1, t / 1.6), 0.45), t => Math.min(1, t / 0.03) * Math.exp(-t / 0.65) * (0.55 + 0.6 * d(t)));
  schaal(x, 1.5); meng(x, vorm(lp(bruin(S, r), 330), slag(0.02, 0.35)), 0.8);
  strooi(0, 1.6, t => 90 * Math.exp(-t / 0.5), t => bel(x, t, r.log(0.002, 0.008), r() ** 2 * 0.35), r);                             // het kookt
  return [uitloop(x, 0.6)];
}
/** Vuur dat door de tornado wordt aangeblazen: laag, loeiend, in vlagen. */
function vuurstorm(r) {
  const S = 7, d = dwaal(S, 7, r), e = dwaal(S, 1.6, r), f = t => (0.4 + 0.8 * d(t)) * (0.5 + 0.7 * e(t));
  const x = vorm(lp(bruin(S, r), t => 190 + 260 * d(t)), f);
  meng(x, vorm(bp(roze(S, r), t => 420 + 480 * e(t), 0.6), f), 2.2); meng(x, vorm(hp(lp(roze(S, r), 5000), 1500), t => f(t) ** 2), 0.4);
  strooi(0, S, 26, t => tik(x, t, r.log(500, 2600), 0.7, 0.003, r() ** 3 * 2, r), r);
  return [lus(verzadig(opPiek(x), 1.8), 0.8)];
}

// ---------- Regen op het dak ----------

/** druppel(x, t, sterkte): zo klinkt één druppel op dit dak. */
const dakregen = (dicht, druppel, ruis, ruisFc) => r => {
  const S = 7, x = leeg(S), w = dwaal(S, 0.8, r);
  strooi(0, S - 0.1, dicht, t => druppel(x, t, r() ** 2.5, r), r);
  meng(x, vorm(bp(roze(S, r), ruisFc, 0.5), t => 0.7 + 0.4 * w(t)), ruis);
  return [lus(x, 0.6)];
};
const dakHout = dakregen(230, (x, t, g, r) => { tril(x, t, [[r.tussen(240, 420), 1, 0.045], [r.tussen(560, 900), 0.4, 0.025]], g, 0.0004); tik(x, t, 1300, 0.7, 0.0018, g * 0.8, r); }, 0.12, 700);
const dakMetaal = dakregen(210, (x, t, g, r) => { const f = r.tussen(330, 620); tril(x, t, [[f, 1, 0.1], [f * 1.62, 0.6, 0.07], [f * 2.71, 0.3, 0.045], [f * 4.1, 0.12, 0.03]], g * 0.8, 0.0003); tik(x, t, 1800, 0.7, 0.0015, g, r); }, 0.1, 900);
const dakSteen = dakregen(300, (x, t, g, r) => { tik(x, t, r.log(600, 2200), 0.7, 0.0025, g * 1.3, r); }, 0.2, 620);

// ---------- Maps ----------

/** Zee: brede golven die aanrollen, breken en terugtrekken, elk oor zijn eigen water. */
function zee(r) {
  const S = 19, golven = []; for (let t = 0.6; t < S - 1; t += r.tussen(3, 4.6)) golven.push([t, r.tussen(0.6, 1)]);
  const h = t => golven.reduce((s, [t0, g]) => { const u = ((t - t0) % S + S) % S, v = u > S - 2 ? u - S : u; return s + g * (v < 0 ? Math.exp(-((v / 0.9) ** 2)) : Math.exp(-v / 1.5)); }, 0);
  return stereo(k => {
    const u = t => h(t - k * 0.25), d = dwaal(S, 9, r), x = vorm(lp(roze(S, r), t => 380 + 1500 * u(t), 0.5), t => 0.22 + 0.8 * u(t));
    meng(x, vorm(lp(bruin(S, r), 210), t => 0.3 + 0.6 * u(t - 0.2)), 0.8);
    meng(x, vorm(hp(lp(roze(S, r), 6000), 1800), t => u(t - 0.5) ** 2 * (0.4 + 0.6 * d(t))), 0.3);
    return lus(x, 1.5);
  });
}
/** Kreunen van spanning in hout (schip) of staal (booreiland): vastzitten en doorschieten, steeds sneller en weer trager. */
function kraak(r, { van, tot, modi, sec, ruw }) {
  const S = r.tussen(...sec), x = leeg(S + 0.8), h = boog(S, S * 0.3, S * 0.5), w = dwaal(S, 3, r); let t = 0.02;
  while (t < S) { const f = van + (tot - van) * h(t) * (0.5 + 0.8 * w(t)), g = h(t) * r.tussen(0.5, 1); tril(x, t, modi.map(([q, a, d]) => [q * (1 + 0.06 * w(t)), a, d]), g * 0.3, 0.0008); tik(x, t, 700, 0.6, 0.003, g * ruw, r); t += r.tussen(0.8, 1.25) / Math.max(6, f); }
  return [uitloop(smeer(x, r, { van: 0.03, tot: 0.5, sterk: 0.4, dof: 900 }), 0.4)];
}
const houtkraak = r => { const k = r.tussen(0.8, 1.25); return kraak(r, { van: 9, tot: 60, sec: [0.8, 1.8], ruw: 0.5, modi: [[210 * k, 1, 0.05], [390 * k, 0.8, 0.04], [640 * k, 0.5, 0.03], [1050 * k, 0.25, 0.02]] }); };
const staalkraak = r => { const k = r.tussen(0.8, 1.2); return kraak(r, { van: 16, tot: 75, sec: [1.4, 2.8], ruw: 0.25, modi: [[71 * k, 1, 0.3], [118 * k, 0.9, 0.26], [203 * k, 0.6, 0.2], [331 * k, 0.35, 0.14], [540 * k, 0.12, 0.08]] }); };
/** Zware machines ver onder je: een rustige, ronde dreun. */
const machine = r => { const S = 9, d = dwaal(S, 0.5, r), p = [[49, 1], [49.4, 0.6], [73.5, 0.5], [98, 0.45], [147, 0.2], [196, 0.1]].map(([f, g]) => [f, g, r() * TAU]);
  return stereo(k => { const x = leeg(S); for (let i = 0; i < x.length; i++) { const t = i / SR; let s = 0; for (const [f, g, q] of p) s += Math.sin(TAU * f * t + q + k * 0.6) * g; x[i] = s * 0.3 * (0.8 + 0.3 * d(t)); } meng(x, lp(roze(S, r), 480), 0.5); return lus(x, 1); }); };
/** Ventilatie en tl-buizen in een laboratorium. */
const ventilatie = r => stereo(k => { const S = 9, d = dwaal(S, 0.6, r), x = vorm(lp(roze(S, r), t => 520 + 120 * d(t), 0.6), () => 1); meng(x, bp(roze(S, r), 230, 2), 0.7); const q = r() * TAU; for (let i = 0; i < x.length; i++) { const t = i / SR; x[i] += (Math.sin(TAU * 100 * t + q) + 0.5 * Math.sin(TAU * 200 * t + k) + 0.25 * Math.sin(TAU * 300 * t)) * 0.05; } return lus(x, 1); });
/** Holle wind door gangen en torens: de lucht laat de ruimte zelf zachtjes meezingen. */
const gangwind = r => stereo(() => { const S = 14, d = dwaal(S, 0.4, r), e = dwaal(S, 1.4, r), x = leeg(S); for (const [f, g, q] of [[118, 1, 7], [177, 0.7, 8], [262, 0.35, 9]]) meng(x, vorm(bp(roze(S, r), t => f * (1 + 0.07 * e(t)), q), t => (0.2 + d(t)) * (0.6 + 0.5 * e(t))), g * 3); meng(x, vorm(lp(roze(S, r), 420), t => 0.3 + 0.6 * d(t)), 0.5); return lus(x, 2); });
/** Gespannen kabels die in de wind zingen. */
const kabel = r => stereo(k => { const S = 13, d = dwaal(S, 0.5, r), x = leeg(S), l = [[92, 1], [138.4, 0.6], [184.9, 0.45], [277, 0.2]].map(([f, g]) => [f * (1 + k * 0.003), g, r() * TAU, dwaal(S, 0.7, r)]); for (let i = 0; i < x.length; i++) { const t = i / SR; let s = 0; for (const [f, g, p, v] of l) s += Math.sin(TAU * f * t + p) * g * v(t) ** 2; x[i] = s * (0.25 + 0.9 * d(t)); } meng(x, vorm(bp(roze(S, r), 340, 1), t => 0.2 + d(t)), 0.9); return lus(x, 2); });

/** Fluittoon van een vogel: t0, duur, van en naar Hz, met een trillertje. */
function fluit(x, t0, sec, f0, f1, g, { tr = 0, trHz = 30, bol = 0 } = {}) {
  const n = Math.round(sec * SR), o = Math.round(t0 * SR); let p = 0;
  for (let i = 0; i < n && o + i < x.length; i++) { const u = i / n, t = i / SR; p += TAU * (f0 + (f1 - f0) * u + bol * Math.sin(Math.PI * u)) * (1 + tr * Math.sin(TAU * trHz * t)) / SR; x[o + i] += (Math.sin(p) + 0.12 * Math.sin(2 * p)) * Math.sin(Math.PI * u) ** 0.8 * g; }
}
function vogel(r) {
  const x = leeg(2.4), f = r.tussen(1700, 2900), soort = Math.floor(r() * 3); let t = 0.03;
  if (soort === 0) for (let i = 0; i < 3 + r() * 3; i++) { fluit(x, t, 0.13, f * 1.15, f * 0.9, r.tussen(0.6, 1), { bol: f * 0.12 }); t += 0.13 + r.tussen(0.07, 0.16); }
  else if (soort === 1) { fluit(x, t, 0.3, f * 0.8, f, 0.9); fluit(x, t + 0.36, 0.5, f * 0.95, f * 0.7, 1, { tr: 0.03, trHz: 22 }); }
  else for (let i = 0; i < 9 + r() * 6; i++) { fluit(x, t, 0.055, f * 0.85, f * 1.1, 0.4 + 0.6 * Math.sin(Math.PI * Math.min(1, i / 10))); t += 0.095; }
  return [uitloop(lp(smeer(x, r, { van: 0.04, tot: 0.7, sterk: 0.3, dof: 3500 }), 5200), 0.4)];
}
/** Meeuw: hese, dalende roepen. */
function meeuw(r) {
  const x = leeg(2.8), f = r.tussen(720, 900); let t = 0.03;
  for (let i = 0; i < 2 + r() * 4; i++) { const n = i ? r.tussen(0.22, 0.32) : 0.5, y = leeg(n), w = dwaal(n, 45, r); let p = 0; for (let j = 0; j < y.length; j++) { const u = j / y.length; p += TAU * f * (0.8 + 0.5 * Math.sin(Math.PI * u ** 0.6)) * (1 + 0.03 * w(j / SR)) / SR; y[j] = (Math.sin(p) + 0.6 * Math.sin(2 * p) + 0.3 * Math.sin(3 * p)) * Math.sin(Math.PI * u) ** 0.6 * (0.7 + 0.5 * w(j / SR)); } meng(x, y, r.tussen(0.6, 1), t); t += n + r.tussen(0.06, 0.16); if (t > 2.1) break; }
  return [uitloop(smeer(lp(x, 3600), r, { van: 0.05, tot: 0.7, sterk: 0.35, dof: 1600 }), 0.4)];
}
/** Krekels in de verte: korte tjirpjes, elk beestje op zijn eigen plek. */
const krekel = r => stereo(() => { const S = 9, x = leeg(S); for (let k = 0; k < 7; k++) { const f = r.tussen(3000, 3900), g = r.tussen(0.15, 1) ** 1.5, per = r.tussen(0.55, 0.95); for (let t = r() * per; t < S - 0.2; t += per * r.tussen(0.96, 1.05)) for (let i = 0; i < 3; i++) fluit(x, t + i * 0.034, 0.024, f, f * 0.98, g); } return lus(meng(x, bp(roze(S, r), 900, 0.4), 0.05), 0.5); });

export const OMGEVING = {
  laser, blokdreun, scheer, oorpiep, explosie_water: explosieWater, waterzuil, stoom, vuurstorm,
  dak_hout: dakHout, dak_metaal: dakMetaal, dak_steen: dakSteen,
  zee, houtkraak, staalkraak, machine, ventilatie, gangwind, kabel, vogel, meeuw, krekel,
};
