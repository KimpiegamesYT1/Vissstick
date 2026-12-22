// Recepten voor menu's, meldingen en items, en de muziek van Disco! (de enige muziek in het spel). Zelfde regels als
// recepten.js: recept(r, variant) → [mono] of [links, rechts]. Gemaakt van echte dingen (hout, glas, koper, trommels), zodat
// het bij de rest past; kort en niet schel, want je hoort ze vaak.

import { SR, leeg, wit, roze, lp, hp, bp, vorm, slag, boog, meng, verzadig, opPiek, uitloop, tril, tik, strooi, bel, friedlander, echo } from './dsp.js';

const TAU = Math.PI * 2;
const noot = m => 440 * 2 ** ((m - 69) / 12);

// ---------- Instrumenten ----------

/** Staafje van een marimba: warme houten toon. */
function hout(x, t, f, g, r, lang = 0.45) {
  tril(x, t, [[f, 1, lang], [f * 3.93, 0.22, lang * 0.3], [f * 9.2, 0.07, lang * 0.12]], g, 0.0003);
  tik(x, t, 900, 0.7, 0.003, g * 0.5, r);
}
/** Glazen klokje. */
function glas(x, t, f, g, lang = 0.9) { tril(x, t, [[f, 1, lang], [f * 1.004, 0.5, lang * 0.9], [f * 2.76, 0.22, lang * 0.45], [f * 5.4, 0.07, lang * 0.2]], g, 0.0002); }
/** Grote trommel. */
function trommel(x, t, f, g, r, lang = 0.7) {
  tril(x, t, [[f, 1, lang], [f * 1.59, 0.6, lang * 0.6], [f * 2.14, 0.4, lang * 0.45], [f * 2.65, 0.25, lang * 0.3]], g, 0.002);
  tik(x, t, 420, 0.6, 0.012, g * 1.6, r); tik(x, t, 1700, 0.7, 0.004, g * 0.5, r);
}
/** Koper (hoorn): hoe harder geblazen, hoe feller. vorm 0..1 over de duur. */
function koper(x, t0, sec, f, g, r, { op = 0.05, af = 0.2, fel = 1, zweef = 0.004 } = {}) {
  const h = boog(sec, op, af), n = Math.min(Math.round(sec * SR), x.length - Math.round(t0 * SR)), o = Math.round(t0 * SR);
  const K = Math.min(22, Math.floor(7000 / f)), fase = Float64Array.from({ length: K + 1 }, () => r() * TAU);
  let p = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR, e = h(t), helder = 0.45 + 0.42 * e * fel;
    p += TAU * f * (1 - 0.03 * Math.exp(-t / 0.03) + zweef * Math.sin(TAU * 5 * t) * Math.min(1, t)) / SR;
    let s = 0, a = 1; for (let k = 1; k <= K; k++) { s += Math.sin(p * k + fase[k]) * a; a *= helder; if (a < 0.004) break; }
    x[o + i] += s * e * g * 0.4;
  }
}

// ---------- Menu ----------

const kort = (sec, maak) => r => { const x = leeg(sec); maak(x, r); return [uitloop(x, 0.05)]; };

const klik = kort(0.22, (x, r) => {                          // een echte schakelaar: indrukken en terugveren
  tik(x, 0.001, 1700, 0.8, 0.0016, 1.3, r); tril(x, 0.001, [[410, 0.7, 0.03], [980, 0.4, 0.018], [2150, 0.15, 0.01]], 1);
  tik(x, 0.052, 2300, 0.8, 0.0012, 0.55, r); tril(x, 0.052, [[620, 0.35, 0.02]], 0.8);
});
const zweef = kort(0.22, (x, r) => { tik(x, 0.002, 1300, 0.9, 0.0018, 1, r); tril(x, 0.002, [[720, 0.5, 0.025]], 0.6); });
const vakje = kort(0.22, (x, r) => { hout(x, 0.002, 520 * r.tussen(0.97, 1.03), 1, r, 0.09); });
const kies = kort(0.7, (x, r) => { hout(x, 0.002, noot(64), 0.8, r); hout(x, 0.085, noot(71), 1, r, 0.55); });
const stemVanAnder = kort(0.5, (x, r) => { hout(x, 0.002, noot(67), 1, r, 0.3); });
const paneel = open => kort(0.5, (x, r) => {
  meng(x, vorm(bp(roze(0.4, r), t => (open ? 350 + 2600 * t : 1300 - 2400 * t), 0.8), boog(0.4, 0.09, 0.25)), 1.2);
  tril(x, open ? 0.12 : 0.17, [[open ? 210 : 150, 1, 0.09], [open ? 430 : 310, 0.5, 0.05]], 0.7, 0.002);
});

// ---------- Meldingen ----------

const melding = kort(1.1, x => { glas(x, 0.002, noot(74), 0.7, 0.6); glas(x, 0.1, noot(79), 0.8, 0.9); });
const bericht = kort(0.5, (x, r) => { hout(x, 0.002, noot(60), 0.9, r, 0.22); hout(x, 0.07, noot(55), 0.8, r, 0.3); });
const goed = kort(1.1, (x, r) => { [67, 72, 76].forEach((m, i) => { hout(x, 0.002 + i * 0.085, noot(m), 0.8, r, 0.5); glas(x, 0.002 + i * 0.085, noot(m + 12), 0.16, 0.6); }); });
const opdracht = kort(0.9, (x, r) => { for (const t of [0.002, 0.13]) { hout(x, t, noot(76), 1, r, 0.3); glas(x, t, noot(76), 0.3, 0.6); } });
function fout(r) {
  const x = leeg(0.75);
  koper(x, 0.002, 0.17, noot(51), 0.8, r, { op: 0.008, af: 0.05, fel: 1.15 }); koper(x, 0.21, 0.36, noot(46), 0.9, r, { op: 0.008, af: 0.16, fel: 1.15 });
  tril(x, 0.002, [[110, 1, 0.12]], 0.5, 0.002); tril(x, 0.21, [[85, 1, 0.16]], 0.6, 0.002);
  return [uitloop(verzadig(opPiek(lp(x, 2600)), 1.6), 0.1)];
}
const aftel = kort(0.4, (x, r) => { tril(x, 0.002, [[830, 1, 0.09], [1370, 0.5, 0.06], [2260, 0.2, 0.03]], 1); tik(x, 0.002, 1500, 0.7, 0.0025, 0.9, r); });   // houtblok
function start(r) {
  const x = leeg(2.4);
  for (const [m, g] of [[48, 1], [55, 0.8], [60, 0.7], [64, 0.5]]) koper(x, 0.01, 1.5, noot(m), 0.5 * g, r, { op: 0.03, af: 0.8, fel: 1.1 });
  trommel(x, 0.005, 72, 1.6, r, 1.1);
  echo(x, r, { aantal: 9, tot: 0.7, sterk: 0.2, dof: 1800 });
  return [uitloop(verzadig(opPiek(x), 1.7), 0.5)];
}
/** Nieuwe golf: twee stoten op een grote hoorn, met trommels. */
function golf(r) {
  const x = leeg(2.8);
  for (const [t, m, s] of [[0.01, 45, 0.42], [0.45, 52, 1.5]]) { koper(x, t, s, noot(m), 0.9, r, { op: 0.05, af: s * 0.5 }); koper(x, t, s, noot(m - 12) * 1.003, 0.6, r, { op: 0.06, af: s * 0.5, fel: 0.8 }); }
  trommel(x, 0.005, 68, 1.2, r, 0.8); trommel(x, 0.445, 62, 1.6, r, 1.2);
  echo(x, r, { aantal: 10, tot: 0.9, sterk: 0.22, dof: 1500 });
  return [uitloop(verzadig(opPiek(x), 1.8), 0.7)];
}
/** Een ramp begint: alles zuigt naar één zware, donkere klap met laag koper eronder. */
function ramp(r) {
  const x = leeg(3.2), T = 0.38;
  meng(x, vorm(bp(roze(T, r), t => 200 + 1500 * (t / T) ** 2, 0.8), t => (t / T) ** 3 * Math.min(1, (T - t) / 0.01)), 1.4);
  for (const [f, g] of [[36.7, 0.8], [55, 1], [55.4, 0.6], [82.4, 0.6], [116.5, 0.45]]) koper(x, T, 2.5, f, g * 0.75, r, { op: 0.02, af: 1.7, fel: 1.2, zweef: 0.002 });
  trommel(x, T, 58, 2.6, r, 1.4); meng(x, friedlander(0.5, 0.012, 1), 1.3, T);
  echo(x, r, { aantal: 12, tot: 1.1, sterk: 0.25, dof: 1000 });
  return [uitloop(verzadig(opPiek(x), 2.2), 1)];
}
/** Alarm: drie korte stoten op een scheepshoorn. */
function alarm(r) {
  const x = leeg(1.9);
  for (let i = 0; i < 3; i++) for (const m of [50, 56]) koper(x, 0.01 + i * 0.42, i < 2 ? 0.27 : 0.5, noot(m), 0.8, r, { op: 0.012, af: i < 2 ? 0.06 : 0.3, fel: 1.15, zweef: 0 });
  trommel(x, 0.005, 75, 0.9, r, 0.5);
  echo(x, r, { aantal: 8, tot: 0.6, sterk: 0.2, dof: 1600 });
  return [uitloop(verzadig(opPiek(lp(x, 3800)), 1.8), 0.3)];
}
function rood(r) {
  const x = leeg(0.9);
  for (const f of [98, 98.7, 147]) koper(x, 0.004, 0.55, f, 0.7, r, { op: 0.004, af: 0.12, fel: 1.25, zweef: 0 });
  trommel(x, 0.002, 80, 1.6, r, 0.4);
  return [uitloop(verzadig(opPiek(lp(x, 3000)), 2), 0.15)];
}
const groen = kort(1.1, (x, r) => { for (const [t, m] of [[0.002, 67], [0.1, 74]]) { hout(x, t, noot(m), 0.9, r, 0.5); glas(x, t, noot(m + 12), 0.25, 0.8); } });
/** Je bent dood: één slag op een grote klok, die wegzakt. */
function dood(r) {
  const x = leeg(4), f = 98;
  tril(x, 0.002, [[f / 2, 0.7, 3.4], [f, 1, 3], [f * 1.19, 0.6, 2.4], [f * 1.5, 0.35, 1.8], [f * 2, 0.6, 1.8], [f * 2.74, 0.3, 1.1], [f * 3.76, 0.2, 0.7], [f * 5.1, 0.1, 0.4]], 1, 0.0008);
  tik(x, 0.002, 900, 0.6, 0.006, 0.9, r); trommel(x, 0.002, 55, 0.9, r, 0.9);
  echo(x, r, { aantal: 10, tot: 0.9, sterk: 0.2, dof: 900 });
  return [uitloop(verzadig(opPiek(x), 1.4), 1.2)];
}
function winst(r) {
  const x = leeg(3.4);
  [[0.01, 0.16, [60]], [0.18, 0.16, [64]], [0.35, 0.16, [67]], [0.52, 1.9, [60, 64, 67, 72]]].forEach(([t, s, l]) => l.forEach(m => koper(x, t, s, noot(m), 0.62, r, { op: 0.015, af: s * 0.45, fel: 1.05 })));
  trommel(x, 0.005, 98, 0.8, r, 0.5); trommel(x, 0.52, 65.4, 1.8, r, 1.3);
  meng(x, vorm(hp(wit(1.8, r), 5000), slag(0.004, 0.42)), 0.22, 0.52);                                   // bekkens
  echo(x, r, { aantal: 10, tot: 0.8, sterk: 0.2, dof: 2200 });
  return [uitloop(verzadig(opPiek(x), 1.6), 0.8)];
}
function verlies(r) {
  const x = leeg(3);
  [[0.01, 0.42, 55], [0.42, 0.42, 51], [0.83, 1.6, 48]].forEach(([t, s, m]) => { koper(x, t, s, noot(m), 0.8, r, { op: 0.05, af: s * 0.55, fel: 0.75 }); koper(x, t, s, noot(m - 12), 0.5, r, { op: 0.05, af: s * 0.55, fel: 0.7 }); });
  trommel(x, 0.83, 60, 1.1, r, 1);
  echo(x, r, { aantal: 9, tot: 0.8, sterk: 0.2, dof: 1200 });
  return [uitloop(verzadig(opPiek(x), 1.4), 0.8)];
}

// ---------- Items ----------

/** Oppakken: het plopt los en glijdt in je tas. */
function pak(r) {
  const x = leeg(0.5), n = Math.round(0.07 * SR); let p = 0;
  for (let i = 0; i < n; i++) { const u = i / n; p += TAU * (260 + 620 * u * u) * r.tussen(0.999, 1.001) / SR; x[i + 40] += Math.sin(p) * Math.sin(Math.PI * Math.min(1, u * 1.02)) ** 0.6; }
  meng(x, vorm(bp(roze(0.3, r), t => 2400 - 4200 * t, 0.7), boog(0.3, 0.05, 0.2)), 0.55, 0.05);           // stof
  tril(x, 0.13, [[r.tussen(170, 210), 1, 0.07], [390, 0.4, 0.04]], 0.5, 0.002);
  return [uitloop(x, 0.06)];
}
/** Genezen: kurk eraf, drie slokken, en een warme gloed. */
function genees(r) {
  const x = leeg(2.4);
  tik(x, 0.002, 700, 1.5, 0.006, 1.8, r); tril(x, 0.002, [[430, 1, 0.05], [860, 0.4, 0.03]], 1);
  for (let k = 0; k < 3; k++) {
    const t = 0.2 + k * 0.25 + r.tussen(-0.01, 0.01), n = Math.round(0.11 * SR), o = Math.round(t * SR); let p = 0;
    for (let i = 0; i < n; i++) { const u = i / n; p += TAU * (150 + 330 * u ** 1.6) / SR; x[o + i] += Math.sin(p) * Math.sin(Math.PI * u) * 0.9; }
    meng(x, vorm(bp(roze(0.12, r), 700, 1), boog(0.12, 0.03, 0.06)), 0.7, t);
    for (let i = 0; i < 4; i++) bel(x, t + r() * 0.12, r.log(0.003, 0.007), 0.25);
  }
  [60, 67, 72, 76].forEach((m, i) => { const y = leeg(1.4), f = noot(m); for (let j = 0; j < y.length; j++) y[j] = Math.sin(TAU * f * j / SR) + 0.25 * Math.sin(TAU * f * 2.003 * j / SR); meng(x, vorm(y, boog(1.4, 0.18, 0.9)), 0.2, 0.86 + i * 0.05); });
  return [uitloop(x, 0.3)];
}
function gooi(r) {
  const S = 0.45, m = r.tussen(0.09, 0.12), h = t => Math.exp(-(((t - m) / 0.05) ** 2)) + 0.35 * Math.exp(-(((t - m - 0.09) / 0.09) ** 2));
  const x = vorm(bp(roze(S, r), t => 420 + 1300 * h(t), 1), h);
  tril(x, 0.03, [[130, 0.4, 0.06]], 0.25, 0.004);                                                         // je mouw en arm
  return [uitloop(x, 0.08)];
}
/** Sneeuwbal of parel die ergens tegenaan slaat: natte plof en rondvliegende kruimels. */
function raak(r) {
  const x = leeg(0.5);
  tril(x, 0.002, [[r.tussen(120, 160), 1, 0.07], [290, 0.5, 0.04]], 0.8, 0.002); tik(x, 0.002, 850, 0.5, 0.012, 2.2, r);
  strooi(0.004, 0.35, t => 900 * Math.exp(-t / 0.06), t => tik(x, t, r.log(1200, 5200), 1.1, 0.0012, r() ** 2 * 0.6, r), r);
  return [uitloop(x, 0.08)];
}
function parel(r) {
  const x = raak(r)[0], y = leeg(1.1); y.set(x);
  for (let i = 0; i < 7; i++) glas(y, 0.004 + r.exp(0.05), r.log(900, 2600), r.tussen(0.1, 0.3), r.tussen(0.15, 0.4));
  meng(y, vorm(bp(roze(0.7, r), t => 1700 * Math.exp(-t / 0.2) + 200, 1.4), boog(0.7, 0.05, 0.4)), 0.8, 0.02);
  return [uitloop(y, 0.2)];
}
/** Lanceerplatform: gespannen veer die losschiet, en de lucht die je meeneemt. */
function lanceer(r) {
  const S = 1.3, x = leeg(S); let p = 0;
  for (let i = 0; i < S * SR; i++) { const t = i / SR; p += TAU * (95 + 210 * (1 - Math.exp(-t / 0.12)) + 26 * Math.sin(TAU * 17 * t) * Math.exp(-t / 0.3)) / SR; x[i] += (Math.sin(p) + 0.4 * Math.sin(p * 2.02) + 0.2 * Math.sin(p * 3.05)) * Math.min(1, t / 0.002) * Math.exp(-t / 0.2); }
  tril(x, 0.002, [[88, 1.2, 0.2], [610, 0.3, 0.12], [1240, 0.2, 0.08]], 1, 0.001); tik(x, 0.002, 1400, 0.6, 0.005, 1.4, r);
  meng(x, vorm(bp(roze(1.1, r), t => 500 + 2300 * Math.exp(-(((t - 0.16) / 0.14) ** 2)), 0.8), boog(1.1, 0.07, 0.75)), 1.5, 0.02);
  return [uitloop(verzadig(opPiek(x), 1.4), 0.3)];
}

// ---------- Disco! ----------

/**
 * Eigen discotrack: 120 bpm, 16 maten (32 s) die precies rondlopen. Vier-op-de-vloer, hihat op de tegentel, handklap op 2 en
 * 4, octaafbas, wah-gitaar; de tweede helft krijgt de strijkers met de melodie. Alles wat over het eind heen klinkt, komt
 * vooraan terug, dus de lus heeft geen naad. DISCO.maat (rampen/server/disco.js) kleurt de tekst op dezelfde tel.
 */
function disco(r) {
  const TEL = SR / 2, MAAT = TEL * 4, N = MAAT * 16, L = new Float32Array(N), R = new Float32Array(N);
  const sL = new Float32Array(N), sR = new Float32Array(N);                                              // strijkers apart: die wijken voor de kick
  const zet = (l, k, b, g, op) => { const o = Math.round(op); for (let i = 0; i < b.length; i++) { const j = (o + i) % N, v = b[i] * g; l[j] += v; k[j] += v; } };
  const pan = (l, k, b, g, p, op) => { const o = Math.round(op), a = g * Math.cos((p + 1) * Math.PI / 4) * 1.414, c = g * Math.sin((p + 1) * Math.PI / 4) * 1.414; for (let i = 0; i < b.length; i++) { const j = (o + i) % N; l[j] += b[i] * a; k[j] += b[i] * c; } };
  const cache = new Map(), een = (s, maak) => { if (!cache.has(s)) cache.set(s, maak()); return cache.get(s); };
  // Zaagtand zonder vouwvervorming (polyBLEP).
  const zaag = (x, f, g) => { const d = f / SR; let p = r(); for (let i = 0; i < x.length; i++) { p += d; if (p >= 1) p -= 1; let v = 2 * p - 1; if (p < d) { const t = p / d; v -= t + t - t * t - 1; } else if (p > 1 - d) { const t = (p - 1) / d; v -= t * t + t + t + 1; } x[i] += v * g; } return x; };

  const kick = leeg(0.32); { let p = 0; for (let i = 0; i < kick.length; i++) { const t = i / SR; p += TAU * (50 + 130 * Math.exp(-t / 0.022)) / SR; kick[i] = Math.sin(p) * Math.exp(-t / 0.11); } tik(kick, 0, 2200, 0.7, 0.0018, 0.7, r); uitloop(kick, 0.05); }
  const klapper = leeg(0.35); for (const t of [0, 0.011, 0.021, 0.03]) meng(klapper, vorm(bp(wit(0.3 - t, r), 1350, 1), slag(0.0006, t < 0.03 ? 0.006 : 0.075)), t < 0.03 ? 1.2 : 1, t);
  const dicht = [0, 1, 2].map(() => vorm(hp(wit(0.07, r), 7500), slag(0.0006, 0.013))), open = uitloop(vorm(hp(wit(0.26, r), 6800), slag(0.001, 0.085)), 0.05);
  const bas = (m, lang) => een(`b${m},${lang}`, () => { const x = zaag(leeg(lang), noot(m), 0.6), f = noot(m); for (let i = 0; i < x.length; i++) x[i] += Math.sin(TAU * f * i / SR) * 0.7; return uitloop(vorm(lp(x, t => 260 + 1500 * Math.exp(-t / 0.06), 1.1), slag(0.003, 0.22)), 0.02); });
  const gitaar = (ak, open_, naam) => een(`g${naam}${open_}`, () => { const x = leeg(open_ ? 0.2 : 0.07); ak.forEach((m, i) => meng(x, vorm(zaag(leeg(x.length / SR - i * 0.003), noot(m + 12), 0.3), slag(0.001, open_ ? 0.09 : 0.018)), 1, i * 0.003)); return uitloop(hp(bp(x, open_ ? t => 750 + 1500 * Math.sin(Math.PI * Math.min(1, t / 0.16)) : 1300, 2.2), 350), 0.01); });
  const strijk = (m, lang, k) => een(`s${m},${lang},${k}`, () => { const x = leeg(lang + 0.25); for (const d of [-0.006, 0.0015, 0.005]) zaag(x, noot(m) * (1 + d * (k ? 1.1 : -1)), 0.2); return vorm(lp(x, 3400), boog(lang + 0.25, 0.06, 0.24)); });
  const blazer = (ak, naam) => een(`k${naam}`, () => { const x = leeg(0.3); for (const m of ak) koper(x, 0, 0.26, noot(m + 12), 0.3, r, { op: 0.012, af: 0.14, fel: 1.05, zweef: 0 }); return x; });

  const Am = [57, 60, 64, 67], D = [54, 57, 60, 64], F = [53, 57, 60, 64], G = [55, 59, 62, 65], E = [56, 59, 62, 64];
  const gang = [[Am, 33], [Am, 33], [D, 38], [D, 38], [F, 29], [G, 31], [Am, 33], [E, 28]];
  const melodie = [[[0, 76, 1.5], [1.5, 79, 0.5], [2, 81, 2]], [[0, 79, 1], [1, 76, 1], [2, 74, 0.5], [2.5, 76, 1.5]], [[0, 78, 1.5], [1.5, 76, 0.5], [2, 74, 2]], [[0, 76, 0.5], [0.5, 78, 0.5], [1, 81, 3]],
    [[0, 81, 1], [1, 79, 1], [2, 77, 1], [3, 76, 1]], [[0, 74, 1.5], [1.5, 76, 0.5], [2, 79, 2]], [[0, 76, 3], [3, 72, 1]], [[0, 71, 1], [1, 74, 1], [2, 76, 1], [3, 80, 1]]];
  const loopje = [[0, 0], [0.5, 12], [1, 0], [1.5, 12], [2, 0], [2.5, 12], [3, 7], [3.5, 12]], slagen = [0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0];

  for (let m = 0; m < 16; m++) {
    const o = m * MAAT, [ak, grond] = gang[m % 8], naam = m % 8, B = m >= 8;
    for (let t = 0; t < 4; t++) {
      if (m !== 15 || t < 3) zet(L, R, kick, 1, o + t * TEL);
      if (t % 2) pan(L, R, klapper, 0.62, 0.08, o + t * TEL);
      pan(L, R, open, 0.3, -0.25, o + (t + 0.5) * TEL);
      for (let k = 0; k < 4; k++) if (k !== 2) pan(L, R, dicht[(k + t) % 3], k ? 0.13 : 0.2, 0.3, o + (t + k / 4) * TEL + r.gauss() * 40);
    }
    for (const [t, i] of loopje) zet(L, R, bas(grond + 12 * (grond < 30 ? 1 : 0) + i, 0.24), i === 12 ? 0.42 : 0.55, o + t * TEL);
    for (let k = 0; k < 16; k++) pan(L, R, gitaar(ak, slagen[k], naam), slagen[k] ? 0.95 : 0.45, 0.55, o + k * TEL / 4 + (k % 2) * 260);
    if (m % 4 === 3) for (const t of [2.5, 3, 3.5].slice(B ? 1 : 0)) pan(L, R, blazer(ak, naam), 0.4, -0.45, o + t * TEL);
    for (const n of ak) { pan(sL, sR, strijk(n, 2, 0), B ? 0.085 : 0.06, -0.7, o); pan(sL, sR, strijk(n, 2, 1), B ? 0.085 : 0.06, 0.7, o); }
    if (B) for (const [t, n, d] of melodie[m - 8]) for (const k of [0, 1]) { pan(sL, sR, strijk(n, d / 2, k), 0.2, k ? 0.5 : -0.5, o + t * TEL); pan(sL, sR, strijk(n - 12, d / 2, k), 0.12, k ? -0.4 : 0.4, o + t * TEL); pan(sL, sR, strijk(n, d / 2, k), 0.05, k ? -0.8 : 0.8, o + (t + 0.75) * TEL); }
  }
  for (let k = 0; k < 6; k++) { const x = leeg(0.35); trommel(x, 0, [165, 165, 130, 130, 98, 98][k], 0.8, r, 0.3); pan(L, R, uitloop(x, 0.05), 0.5, 0.5 - k * 0.2, 15 * MAAT + (2.5 + k / 4) * TEL); }   // tomroffel naar het begin
  { const x = uitloop(vorm(hp(wit(1.6, r), 4200), slag(0.002, 0.4)), 0.3); pan(L, R, x, 0.26, -0.15, 0); pan(L, R, x, 0.26, 0.2, 8 * MAAT); }                                                                    // bekken
  for (let i = 0; i < N; i++) { const u = (i % TEL) / TEL, w = 0.45 + 0.55 * Math.min(1, u / 0.45); L[i] = Math.tanh((L[i] + sL[i] * w) * 0.75); R[i] = Math.tanh((R[i] + sR[i] * w) * 0.75); }
  return [L, R];
}

export const MENU = {
  ui_klik: klik, ui_zweef: zweef, ui_vak: vakje, ui_kies: kies, ui_stem: stemVanAnder, ui_open: paneel(true), ui_dicht: paneel(false),
  ui_melding: melding, ui_bericht: bericht, ui_goed: goed, ui_fout: fout, ui_opdracht: opdracht, ui_aftel: aftel, ui_start: start, ui_golf: golf, ui_ramp: ramp,
  ui_alarm: alarm, ui_rood: rood, ui_groen: groen, ui_dood: dood, ui_winst: winst, ui_verlies: verlies,
  item_pak: pak, item_genees: genees, item_gooi: gooi, item_raak: raak, item_parel: parel, item_lanceer: lanceer,
  disco,
};
