// Aan de ketting, server-deel (plan-rampen-server.md). Zonder Three.js: draait op de server en in de oefenmodus in de browser.
// Uitleg van de ramp zelf: ../ketting.js.
// De server beslist wie aan wie vastzit, hoe lang de ketting is, wanneer hij strak staat, wie een schok krijgt en wanneer hij
// breekt. Het trekken zelf rekent elke browser uit voor de eigen speler: gewone snelheid met gewone botsing, dus de server
// ziet gewoon lopen (MAX_STAP en de muur blijven even streng) en de server verplaatst niemand.
//
// Paren: iedereen met de dichtstbijzijnde vrije speler. Blijft er één over, dan krijgt die een zwevend ankerblok dat langs beloopbare
// plekken door de map trekt. Wie alleen speelt (of als enige over is) krijgt niets: dan stopt de ramp (24 dec 2026).
// Bewust geen drietal: met twee maatjes kun je tegelijk twee kanten op getrokken
// worden. Komt er later iemand vrij, dan wordt het anker geruild voor een echt maatje.
//
// Strak: verder uit elkaar dan de ketting lang is. Na `schokNa` een schok, daarna elke `schokElke`, en na `breekNa` breekt hij.
// Een schok krijgt alleen wie NIET naar zijn maatje toe gaat, dus een onwillig of afwezig maatje kost jou niets zolang
// jij terugloopt; en de browser laat hem nooit dodelijk zijn. Breken gebeurt ook bij dood, een verbroken verbinding, een
// teleport of als het maatje onbereikbaar ver weg is. Daarna na een paar seconden een nieuw maatje.
//
// Hangen: wie in de lucht hangt met niets binnen `diep` blokken onder zich, terwijl zijn maatje vaste grond heeft. Dan telt strak niet.
// Klimmen kan altijd zelf (browser), dus ook met een maatje dat niets doet; na `hangMax` breekt de ketting.
//
// Berichten server -> browser (sctx.zend, naar ontvang van ../ketting.js):
//   { start: 1, L }                          lengte van een gewone ketting
//   { p: [[nr, a, b, naamA, naamB, w, L0], …] }   nieuwe paren (b = '' is een anker); over w ticks zit hij vast (min = al vast), eerst
//                                            L0 lang en dan elke tick `krimp` korter tot L
//   { v: [nr, L0] }                          nu vast; L0 is zo lang als jullie op dit moment uit elkaar zijn
//   { weg: [nr, reden] }                     gebroken: zie REDEN
//   { L }                                    nieuwe lengte (eindfase): elke tick `krimp` korter tot L
//   { a: [nr, x, y, z] }                     het anker gaat naar deze plek (voeten)
//   { s: [nr, strak] }                       staat strak sinds `strak` ticks; -1 = weer los
//   { k: [nr, id, …] }                       schok voor deze spelers
//   { h: [nr, id] }                          id hangt aan de ketting ('' = niet meer)   { r: [nr, id] }  id is gered
// toestand(): start, L, en van alle paren p, a, s en h.

import { vormen } from '../voeten.js';

export const id = 'ketting';

export const REDEN = { strak: 1, dood: 2, weg: 3, teleport: 4, hangt: 5, nieuw: 6, alleen: 7 };

export const KETTING = {
  lengte: 10, eindLengte: 6, krimp: 0.05,   // blokken; krimpen met 1 blok/s
  waarschuwing: 100,        // ticks vooraf zie je wie je maatje is
  alleenNa: 20,             // ticks met minder dan twee spelers: dan stopt de ramp
  // Strak
  speling: 0.4,             // zoveel verder dan de lengte telt als strak (de veer rekt altijd iets)
  schokNa: 60, schokElke: 40, breekNa: 160,
  schade: 2, schokVanaf: 4, // 1 hartje; met 2 hartjes of minder doet de schok niets meer
  terugWeg: 0.8,            // wie in de laatste seconde zoveel blokken naar zijn maatje toe ging krijgt geen schok
  teVer: 8,                 // verder dan lengte + dit: onbereikbaar, breekt meteen
  sprong: 4,                // blokken in één tick: een teleport
  // Hangen
  diep: 4, hangMax: 300, reddingNa: 15,
  // Nieuw maatje
  opnieuw: 100, opnieuwStrak: 160, ankerWacht: 40, maxAnkers: 10,
  paarVer: 40,              // verder uit elkaar (hoogte telt dubbel) worden twee spelers geen paar: dan ieder een anker
  // Anker
  ankerSnel: 10,            // ticks per blok (2 blok/s; lopen is 4,3)
  ankerStraal: 14, ankerCellen: 700, ankerRust: [30, 80],
  // Trekken (browser-deel; blokken per tick)
  trekGrond: 0.05, trekGrondMax: 0.17, trekLucht: 0.05, trekLuchtMax: 0.14, rem: 0.35,
  volg: 0.35,               // het maatje wordt zo snel gevolgd: vertraagde, schokkerige posities worden glad
  schrap: 0.4,              // sluipen: je zet je schrap
  klim: 0.11,               // 2,2 blok/s: zelf (spring ingedrukt), en nog eens zoveel als je maatje sluipt
  doodVenster: 4,
};

export function maakServer() {
  return {
    start(ctx, s) {
      const w = ctx.world, vorm = vormen(w);
      s.t = 0; s.nr = 0; s.L = s.doelL = KETTING.lengte;
      s.dicht = Uint8Array.from(w.info, (b, i) => !b.air && b.material?.vast && vorm[i].length ? 1 : 0);
      s.nat = Uint8Array.from(w.info, b => (b.water || b.lava ? 1 : 0));
      s.paren = []; s.los = new Map(); s.stand = new Map();
      ctx.zend({ start: 1, L: s.L });
      volgSpelers(ctx, s);
      for (const k of s.stand.keys()) s.los.set(k, 0);
      koppel(ctx, s, true);
    },

    eindfase(ctx, s) {
      s.doelL = KETTING.eindLengte;
      ctx.zend({ L: s.doelL });
    },

    tick(ctx, s) {
      s.t++;
      if (s.L > s.doelL) s.L = Math.max(s.doelL, s.L - KETTING.krimp);
      volgSpelers(ctx, s);
      s.alleen = s.stand.size < 2 ? (s.alleen || 0) + 1 : 0;
      if (s.alleen >= KETTING.alleenNa) return 'klaar';
      for (let i = s.paren.length - 1; i >= 0; i--) bekijk(ctx, s, s.paren[i]);
      if (s.t % 10 === 0) koppel(ctx, s, false);
    },

    // Items (js/items/logica.js): een parel hooguit zo ver als de ketting reikt, en geen lanceerplatform.
    itemMag(ctx, s, { wie, soort, naar }) {
      const q = s.paren?.find(k => k.a === wie || k.b === wie);
      if (!q || s.t < q.t0) return true;
      if (soort === 'lanceer') return 'De ketting houdt je vast';
      if (!Array.isArray(naar)) return true;
      const m = ander(s, q, wie);
      return !m || Math.hypot(naar[0] - m.x, naar[1] - m.y, naar[2] - m.z) <= lengte(s, q) + 0.5 || 'Te ver van je maatje';
    },

    toestand(ctx, s) {
      return { start: 1, L: s.L, ...(s.doelL !== s.L && { doel: s.doelL }), p: s.paren.map(q => paarBericht(s, q)),
        aa: s.paren.filter(q => q.anker).map(ankerBericht), ss: s.paren.filter(q => q.isStrak).map(q => [q.nr, q.strak]),
        hh: s.paren.filter(q => q.hangt).map(q => [q.nr, q.hangt]) };
    },

    stop(ctx, s) {
      if (!s.paren) return;
      s.paren.length = 0; s.los.clear(); s.stand.clear();
    },
  };
}

const r2 = v => Math.round(v * 100) / 100;
const paarBericht = (s, q) => [q.nr, q.a, q.b, q.naamA, q.naamB, q.t0 - s.t, r2(q.L0)];
const ankerBericht = q => [q.nr, r2(q.anker.x), r2(q.anker.y), r2(q.anker.z)];
export const lengteOp = (L, L0, sinds) => Math.max(L, L0 - Math.max(0, sinds) * KETTING.krimp);
const lengte = (s, q) => lengteOp(s.L, q.L0, s.t - q.t0);
const ander = (s, q, wie) => (wie === q.a ? (q.b ? s.stand.get(q.b) : q.anker) : s.stand.get(q.a));

// Waar iedereen is, met een geheugen van 1 s (loopt hij naar zijn maatje toe?).
function volgSpelers(ctx, s) {
  for (const p of ctx.spelers()) {
    const { x, y, z } = p.pos;
    if (![x, y, z].every(Number.isFinite)) continue;
    let q = s.stand.get(p.id);
    if (!q) s.stand.set(p.id, q = { x, y, z, spoor: [], sprong: false });
    q.sprong = Math.hypot(x - q.x, y - q.y, z - q.z) > KETTING.sprong;
    q.x = x; q.y = y; q.z = z; q.naam = p.naam; q.grond = !!p.pos.grond; q.weg = !!p.weg; q.gezien = s.t;
    if (s.t % 5 === 0) { q.spoor.push([x, y, z]); if (q.spoor.length > 4) q.spoor.shift(); }
  }
  for (const [k, q] of s.stand) if (q.gezien !== s.t) { s.stand.delete(k); s.los.delete(k); }
}

// ---------- Eén paar per tick ----------

function bekijk(ctx, s, q) {
  const K = KETTING, a = s.stand.get(q.a), b = q.b ? s.stand.get(q.b) : q.anker;
  if (!a || !b) return breek(ctx, s, q, REDEN.dood);
  if (a.weg || b.weg) return breek(ctx, s, q, REDEN.weg);
  if (q.anker && samen(s) < 2) return breek(ctx, s, q, REDEN.alleen);
  if (q.anker) anker(ctx, s, q, a);
  if (s.t < q.t0) return;
  const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  if (!q.vast) {
    q.vast = true;
    if (q.anker && d > s.L) {   // weggelopen tijdens de waarschuwing: het anker komt bij je
      const n = nieuwAnker(ctx, s, a);
      if (!n) return breek(ctx, s, q, REDEN.teleport);
      q.anker = n; n.volgende = s.t + K.ankerSnel;
      ctx.zend({ a: ankerBericht(q) });
      return;
    }
    if (d > K.paarVer * 1.5) return breek(ctx, s, q, REDEN.teleport);
    q.L0 = Math.max(s.L, d + 1);
    ctx.zend({ v: [q.nr, r2(q.L0)] });
  }
  const L = lengte(s, q);
  if (d > L + 2 && (a.sprong || b.sprong)) return breek(ctx, s, q, REDEN.teleport);

  const hangt = hangAan(ctx, s, a, b) ? q.a : q.b && hangAan(ctx, s, b, a) ? q.b : '';
  if (hangt) {
    if (++q.hangT >= K.hangMax) return breek(ctx, s, q, REDEN.hangt);
    if (q.hangT === 5) { q.hangt = hangt; ctx.zend({ h: [q.nr, hangt] }); }
  } else if (q.hangT) {
    const wie = q.hangt && s.stand.get(q.hangt);
    // Even geen vaste grond bij het maatje (een sprongetje) is nog geen redding: pas als hij zelf weer staat.
    if (!wie || wie.grond || q.hangT < 5) {
      if (wie?.grond && q.hangT >= K.reddingNa) ctx.zend({ r: [q.nr, q.hangt] });
      if (q.hangt) ctx.zend({ h: [q.nr, ''] });
      q.hangT = 0; q.hangt = '';
    }
  }

  if (!q.hangT && d > L + K.teVer) return breek(ctx, s, q, REDEN.strak);
  if (!q.hangT && d > L + K.speling) {
    q.strak++;
    if (!q.isStrak && q.strak >= 4) { q.isStrak = true; ctx.zend({ s: [q.nr, q.strak] }); }
    if (q.strak >= K.breekNa) return breek(ctx, s, q, REDEN.strak);
    if (q.strak >= K.schokNa && (q.strak - K.schokNa) % K.schokElke === 0) {
      const wie = [];
      if (!komtTerug(a, b)) wie.push(q.a);
      if (q.b && !komtTerug(b, a)) wie.push(q.b);
      if (wie.length) ctx.zend({ k: [q.nr, ...wie] });
    }
  } else if (q.strak) {
    // Even los telt langzaam terug, zodat om de tel strak en los trekken niets oplevert.
    q.strak = q.hangT ? 0 : Math.max(0, q.strak - 4);
    if (q.isStrak) { q.isStrak = false; ctx.zend({ s: [q.nr, -1] }); }
  }
}

// Ging p de laatste seconde naar m toe?
function komtTerug(p, m) {
  const o = p.spoor[0];
  if (!o) return false;
  const dx = m.x - o[0], dy = m.y - o[1], dz = m.z - o[2], l = Math.hypot(dx, dy, dz) || 1;
  return ((p.x - o[0]) * dx + (p.y - o[1]) * dy + (p.z - o[2]) * dz) / l >= KETTING.terugWeg;
}

// Hangt p boven niets terwijl m hoger staat en grond heeft?
function hangAan(ctx, s, p, m) {
  if (p.grond || m.y < p.y + 0.9) return false;
  return !bodem(ctx, s, p, KETTING.diep) && (m.vast || m.grond || bodem(ctx, s, m, 2));
}
function bodem(ctx, s, p, diep) {
  const w = ctx.world, y = Math.floor(p.y + 0.01);
  for (const dx of [-0.3, 0.3]) for (const dz of [-0.3, 0.3]) for (let k = 0; k <= diep; k++) {
    const b = w.getBlock(Math.floor(p.x + dx), y - k, Math.floor(p.z + dz));
    if (s.dicht[b] || s.nat[b]) return true;
  }
  return false;
}

function breek(ctx, s, q, reden) {
  s.paren.splice(s.paren.indexOf(q), 1);
  ctx.zend({ weg: [q.nr, reden] });
  const wacht = reden === REDEN.nieuw ? 0 : reden === REDEN.strak || reden === REDEN.hangt ? KETTING.opnieuwStrak : KETTING.opnieuw;
  for (const k of [q.a, q.b]) if (k && s.stand.has(k)) s.los.set(k, s.t + wacht);
}

// ---------- Koppelen ----------

function koppel(ctx, s, begin) {
  const K = KETTING;
  const bezet = new Set(s.paren.flatMap(q => [q.a, q.b]));
  for (const k of s.stand.keys()) if (!bezet.has(k) && !s.los.has(k)) s.los.set(k, s.t + K.opnieuw);   // teruggekomen
  let vrij = [...s.los].filter(([k, t]) => t <= s.t && s.stand.has(k) && !s.stand.get(k).weg).map(([k]) => k);
  if (!vrij.length) return;
  const nieuw = [];
  const paar = (a, b) => {
    const p = s.stand.get(a), m = b ? s.stand.get(b) : null, q = { nr: ++s.nr, a, b: b || '', naamA: naam(p), naamB: m ? naam(m) : 'het anker', t0: s.t + K.waarschuwing, L0: s.L,
      strak: 0, isStrak: false, hangT: 0, hangt: '', anker: null, vast: false };
    if (!m && !(q.anker = nieuwAnker(ctx, s, p))) return;
    s.los.delete(a); s.los.delete(b);
    s.paren.push(q); nieuw.push(q);
  };
  // Steeds de twee die het dichtst bij elkaar zijn (hoogte telt dubbel: trappen zijn een omweg).
  const af = [];
  for (let i = 0; i < vrij.length; i++) for (let j = i + 1; j < vrij.length; j++) {
    const p = s.stand.get(vrij[i]), m = s.stand.get(vrij[j]);
    const d = ver(p, m);
    if (d <= K.paarVer) af.push([d + ctx.random() * 3, vrij[i], vrij[j]]);
  }
  af.sort((p, q) => p[0] - q[0]);
  for (const [, a, b] of af) if (s.los.has(a) && s.los.has(b)) paar(a, b);
  vrij = vrij.filter(k => s.los.has(k));
  for (const over of vrij) {
    const eenzaam = s.paren.find(q => q.anker && !q.hangT && !nieuw.includes(q) && ver(s.stand.get(over), s.stand.get(q.a)) <= K.paarVer);
    if (eenzaam) {   // een echt maatje is leuker dan een blok
      breek(ctx, s, eenzaam, REDEN.nieuw);
      paar(over, eenzaam.a);
    } else if (samen(s) >= 2 && (begin || s.t >= s.los.get(over) + K.ankerWacht) && s.paren.filter(q => q.anker).length < K.maxAnkers) paar(over, null);
  }
  if (!nieuw.length) return;
  ctx.zend({ p: nieuw.map(q => paarBericht(s, q)) });
  for (const q of nieuw) if (q.anker) ctx.zend({ a: ankerBericht(q) });
}
const samen = s => { let n = 0; for (const p of s.stand.values()) if (!p.weg) n++; return n; };   // wie er nu echt is
const ver = (p, m) => Math.hypot(p.x - m.x, 2 * (p.y - m.y), p.z - m.z);
const naam = p => String(p.naam ?? '?').slice(0, 24);

// ---------- Het ankerblok ----------

// Hoogte van de voeten op een droge vloer in kolom (x, z), hooguit 1 hoger of 3 lager dan y; -1 = geen.
function vloer(ctx, s, x, z, y) {
  const w = ctx.world, [MX, MY, MZ] = w.size;
  if (x < 1 || z < 1 || x >= MX - 1 || z >= MZ - 1) return -1;
  for (let yy = Math.min(MY - 2, y + 1); yy >= Math.max(1, y - 3); yy--) {
    const onder = w.getBlock(x, yy - 1, z), a = w.getBlock(x, yy, z), b = w.getBlock(x, yy + 1, z);
    if (s.dicht[onder] && !s.dicht[a] && !s.dicht[b] && !s.nat[a] && !s.nat[b]) return yy;
  }
  return -1;
}

function nieuwAnker(ctx, s, p) {
  const x = Math.floor(p.x), z = Math.floor(p.z), y0 = Math.floor(p.y + 0.5);
  for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2], [1, 1], [-1, -1], [0, 0]]) {
    const y = vloer(ctx, s, x + dx, z + dz, y0);
    if (y >= 0) return { x: x + dx + 0.5, y, z: z + dz + 0.5, vast: true, grond: true, pad: [], volgende: s.t + KETTING.waarschuwing };
  }
  return null;
}

function anker(ctx, s, q, p) {
  const K = KETTING, a = q.anker;
  if (s.t < a.volgende || s.t < q.t0) return;
  // Staat de ketting strak (hij trekt je dan zacht mee) of hang je eraan, dan wacht het anker.
  if (q.hangT || q.strak || Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z) > lengte(s, q) + K.speling) { a.volgende = s.t + 5; return; }
  const c = a.pad.shift();
  if (c && vloer(ctx, s, c[0], c[2], c[1]) === c[1]) {
    a.x = c[0] + 0.5; a.y = c[1]; a.z = c[2] + 0.5; a.volgende = s.t + K.ankerSnel;
    ctx.zend({ a: ankerBericht(q) });
    return;
  }
  a.pad = route(ctx, s, a);
  a.volgende = s.t + Math.round(K.ankerRust[0] + ctx.random() * (K.ankerRust[1] - K.ankerRust[0]));
}

// Een wandeling naar een willekeurige bereikbare plek, minstens 6 stappen ver als dat kan.
function route(ctx, s, a) {
  const K = KETTING, MX = ctx.world.size[0], x0 = Math.floor(a.x), z0 = Math.floor(a.z);
  const cel = [[x0, Math.round(a.y), z0, -1, 0]], gezien = new Set([z0 * MX + x0]);
  for (let i = 0; i < cel.length && cel.length < K.ankerCellen; i++) {
    const [x, y, z, , n] = cel[i];
    for (let k = 0; k < 4; k++) {
      const xx = x + (k === 0 ? 1 : k === 1 ? -1 : 0), zz = z + (k === 2 ? 1 : k === 3 ? -1 : 0), kol = zz * MX + xx;
      if (gezien.has(kol) || Math.hypot(xx - x0, zz - z0) > K.ankerStraal) continue;
      const yy = vloer(ctx, s, xx, zz, y);
      if (yy < 0) continue;
      gezien.add(kol); cel.push([xx, yy, zz, i, n + 1]);
    }
  }
  const ver = cel.filter(c => c[4] >= 6), uit = [];
  let c = (ver.length ? ver : cel)[Math.floor(ctx.random() * (ver.length || cel.length))];
  while (c && c[3] >= 0) { uit.unshift(c.slice(0, 3)); c = cel[c[3]]; }
  return uit;
}
