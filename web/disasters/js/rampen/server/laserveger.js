// Laserveger, server-deel (plan-rampen-server.md). Zonder Three.js: draait op de server en in de oefenmodus in de browser.
// Uitleg van de ramp zelf: ../laserveger.js.
// Hier: wanneer, waarvandaan en met welke balken er geveegd wordt, op welke verdiepingen spelers staan, en het snijden in
// muren (alleen via ctx.change). Of een balk jou raakt, rekent de browser uit voor de eigen speler.
//
// Verloop: 4 s waarschuwing, dan een veeg over het hele bebouwde deel van de map (±10 s), kort rust, en opnieuw uit een andere
// richting. Veeg 1 is één lage balk, veeg 2 één hoge, daarna 1 of 2 en vanaf de vijfde ook 3 balken achter elkaar. Binnen
// één veeg gaan alle balken dezelfde kant op met dezelfde snelheid: de tijd ertussen is overal op de map gelijk. De volgende
// veeg vertrekt pas als de vorige van de map af is, dus er komen nooit balken van twee kanten.
//
// Alle verdiepingen: de zuilen richten op elke verdieping waar iemand staat. Elke speler heeft dus een balk op de hoogte van zijn
// eigen vloer (de browser rekent met zijn echte vloer, hier alleen de lijst voor het beeld en voor het snijden).
//
// Snijden: een balk snijdt alleen stukken MUUR weg op de eigen hoogte: een breekbaar blok met lucht aan een kant waar de balk
// langs komt en een vast blok erboven. Daar kan dus niemand op staan: er verdwijnt nooit een vloer, trap of rand, en niets waar water of
// lava tegenaan ligt. Vaste grenzen: maxPerBalk en maxBlokken voor het hele potje.
//
// Berichten server -> browser (sctx.zend, naar ontvang van ../laserveger.js):
//   { start: 1, g: [x0, z0, x1, z1, y0, y1] }     het deel van de map waar geveegd wordt
//   { v: [nr, as, kant, w, snelheid, tussen, [soort, …]] }   een veeg: as 0 = langs x, 1 = langs z; kant 1 = van laag naar hoog;
//        de eerste balk vertrekt over w ticks (min = al onderweg), de volgende steeds `tussen` ticks later. Altijd minstens
//        `waarschuwing` ticks vooraf: komt het bericht later aan, dan komt de hele veeg voor jou later. Wat je ziet raakt je.
//   { l: [y, …] }                                 verdiepingen waar nu spelers staan (alleen als het verandert)
//   { f: 1 }                                      eindfase
// toestand(): start, l, f en de veeg die nu loopt.

import { veranderbaar, vormen } from '../voeten.js';
import { intensiteit } from '../../intensiteit.js';

export const id = 'laserveger';

export const BALK = { laag: 0, hoog: 1 };

export const LASER = {
  // Balken (hoogte boven de vloer waar je op staat)
  laag: 0.45, hoog: 1.65, dik: 0.1,
  staand: 1.8, sluipend: 1.5,   // trefhoogte: de botsing van de speler zelf blijft altijd 1,8
  ruim: 0.75,               // kun je minder hoog springen dan dit (laag plafond), dan zakt de lage balk en telt elk sprongetje
  marge: 4,                 // ticks voor en na het passeren waarin je goed staan al genoeg is
  roep: 10,                 // zoveel ticks vooraf klinkt "SPRING NU!" of "BUK NU!"
  rust: 12,                 // ticks na een treffer waarin een volgende balk je niet raakt
  schade: 4,                // halve hartjes: 2 hartjes
  duwUit: 0.16, duwOp: 0.32,
  // Vegen (ticks, blokken per tick)
  waarschuwing: 80,
  duur: 200, snelheid: [0.45, 0.6],   // een veeg duurt ±10 s, binnen deze snelheden (9-12 blok/s)
  tussen: 36,               // tussen twee balken van dezelfde veeg (1,8 s)
  pauze: [10, 50],          // rust voor de volgende waarschuwing (gedeeld door de intensiteit)
  overlap: 40,              // de waarschuwing begint zoveel ticks voordat de laatste balk van de map af is
  kansTwee: 0.65, kansDrie: 0.35, drieVanaf: 4,
  eindSnel: 1.25, eindTussen: 28, eindMax: 0.7,
  aanloop: 3,               // blokken buiten het gebied waar de zuilen staan
  // Verdiepingen
  maxLagen: 8, laagApart: 1.5, lagenElke: 10,
  // Snijden
  maxPerBalk: 40, maxBlokken: 520, stuk: 5, snijElke: 4, maxPerKeer: 14, bezinken: 60,
  doodVenster: 4,           // s: een val binnen deze tijd na een treffer telt als Laserveger
};

// Per bloksoort: 1 = vast (iets waar je op kunt staan of tegenaan loopt).
function dicht(w) {
  const vorm = vormen(w);
  return Uint8Array.from(w.info, (b, i) => !b.air && b.material?.vast && vorm[i].length ? 1 : 0);
}

export function maakServer() {
  return {
    start(ctx, s) {
      const w = ctx.world, [MX, MY, MZ] = w.size;
      s.t = 0; s.nr = 0; s.u = intensiteit(ctx); s.eind = false;
      s.kan = veranderbaar(w); s.dicht = dicht(w);
      s.nat = Uint8Array.from(w.info, b => (b.water || b.lava ? 1 : 0));
      let x0 = MX, z0 = MZ, x1 = 0, z1 = 0, y0 = MY, y1 = 0;
      for (let z = 0; z < MZ; z++) for (let x = 0; x < MX; x++) {
        const r = w.roof[z * MX + x];
        if (!r) continue;
        if (x < x0) x0 = x; if (x >= x1) x1 = x + 1; if (z < z0) z0 = z; if (z >= z1) z1 = z + 1;
        if (r < y0) y0 = r; if (r > y1) y1 = r;
      }
      if (x1 <= x0 || z1 <= z0) { x0 = z0 = y0 = 0; x1 = MX; z1 = MZ; y1 = MY; }
      s.g = [x0, z0, x1, z1, y0, y1];
      s.veeg = null; s.volgende = 1; s.vorige = -1;
      s.vloer = new Map(); s.lagen = [];
      s.werk = []; s.snij = []; s.gesneden = 0;
      ctx.zend({ start: 1, g: s.g });
    },

    // Laatste 20 s: sneller, en elke veeg drie balken. Een veeg die al aangekondigd is blijft zoals hij was.
    eindfase(ctx, s) {
      if (s.eind) return;
      s.eind = true;
      if (s.veeg && s.t < s.veeg.klaar) s.volgende = Math.min(s.volgende, s.veeg.klaar - LASER.waarschuwing + 10);
      ctx.zend({ f: 1 });
    },

    tick(ctx, s) {
      s.t++;
      if (s.t % LASER.lagenElke === 1) lagen(ctx, s);
      if (s.t >= s.volgende) nieuweVeeg(ctx, s);
      if (s.werk.length) zoekMuren(ctx, s, s.werk.shift());   // één verdieping per tick
      if (s.t % LASER.snijElke === 0) snijden(ctx, s);
    },

    toestand(ctx, s) {
      const v = s.veeg;
      return { start: 1, g: s.g, l: s.lagen, ...(s.eind && { f: 1 }), ...(v && s.t < v.klaar && { v: veegBericht(s, v) }) };
    },

    stop(ctx, s) {
      if (!s.werk) return;
      s.werk.length = s.snij.length = 0; s.vloer.clear();
    },
  };
}

const veegBericht = (s, v) => [v.nr, v.as, v.kant, v.t - s.t, Math.round(v.snel * 1000) / 1000, v.tussen, v.soorten];

// Zoveel blokken legt een balk af: het gebied plus de aanloop aan beide kanten.
export const veegLengte = (g, as) => (as ? g[3] - g[1] : g[2] - g[0]) + 2 * LASER.aanloop;

function nieuweVeeg(ctx, s) {
  const L = LASER, rnd = ctx.random;
  let kies = Math.floor(rnd() * 4);
  if (kies === s.vorige) kies = (kies + 1 + Math.floor(rnd() * 3)) % 4;   // nooit twee keer dezelfde kant achter elkaar
  s.vorige = kies;
  const as = kies >> 1, kant = kies & 1 ? 1 : -1, lang = veegLengte(s.g, as), nr = ++s.nr;
  let snel = Math.min(L.snelheid[1], Math.max(L.snelheid[0], lang / L.duur));
  if (s.eind) snel = Math.min(L.eindMax, snel * L.eindSnel);
  let n = 1;
  if (s.eind) n = 3;
  else if (nr > 2 && rnd() < L.kansTwee * s.u) n = nr > L.drieVanaf && rnd() < L.kansDrie * s.u ? 3 : 2;
  const soorten = [];
  if (nr <= 2 && !s.eind) soorten.push(nr === 1 ? BALK.laag : BALK.hoog);   // eerst leren: één laag, dan één hoog
  else {
    for (let i = 0; i < n; i++) soorten.push(rnd() < 0.5 ? BALK.laag : BALK.hoog);
    if (n > 1 && soorten.every(k => k === soorten[0])) soorten[n - 1] = 1 - soorten[0];   // altijd wisselen
  }
  const tussen = s.eind ? L.eindTussen : L.tussen;
  const v = { nr, as, kant, t: s.t + L.waarschuwing, snel, tussen, soorten };
  v.klaar = v.t + (n - 1) * tussen + Math.ceil(lang / snel);
  s.veeg = v;
  s.volgende = v.klaar - (s.eind ? L.waarschuwing - 10 : L.overlap) + Math.round((s.eind ? 0 : L.pauze[0] + rnd() * (L.pauze[1] - L.pauze[0])) / s.u);
  ctx.zend({ v: veegBericht(s, v) });
  lagen(ctx, s);
  soorten.forEach((soort, i) => {
    let mag = Math.min(L.maxPerBalk, L.maxBlokken - s.gesneden - s.snij.length);
    if (mag <= 0) return;
    mag = Math.max(1, Math.ceil(mag / Math.max(1, s.lagen.length)));
    for (const y of s.lagen) s.werk.push({ v, soort, start: v.t + i * tussen, y: Math.floor(y + 0.05) + (soort === BALK.laag ? 0 : 1), mag });
  });
}

// De vloeren waar nu iemand staat (wie springt houdt zijn laatste vloer), dichtbij elkaar samengevoegd.
function lagen(ctx, s) {
  const L = LASER, nu = [], gezien = new Set();
  for (const p of ctx.spelers()) {
    gezien.add(p.id);
    if (p.pos.grond || !s.vloer.has(p.id) || p.pos.y < s.vloer.get(p.id) - 3) s.vloer.set(p.id, p.pos.y);
    const y = s.vloer.get(p.id);
    if (y > 0) nu.push(y);
  }
  for (const k of s.vloer.keys()) if (!gezien.has(k)) s.vloer.delete(k);
  nu.sort((a, b) => a - b);
  const groepen = [];
  for (const y of nu) {
    const g = groepen[groepen.length - 1];
    if (g && y - g.y < L.laagApart) g.n++; else groepen.push({ y, n: 1 });
  }
  if (groepen.length > L.maxLagen) { groepen.sort((a, b) => b.n - a.n); groepen.length = L.maxLagen; groepen.sort((a, b) => a.y - b.y); }
  const uit = groepen.map(g => Math.round(g.y * 100) / 100);
  if (uit.join() === s.lagen.join()) return;
  s.lagen = uit;
  ctx.zend({ l: uit });
}

// Stukken muur op hoogte y die deze balk gaat doorsnijden, met de tick waarop hij daar is.
function zoekMuren(ctx, s, { v, soort, start, y, mag }) {
  const w = ctx.world, [MX, MY, MZ] = w.size, [x0, z0, x1, z1] = s.g, rnd = ctx.random;
  if (y < 1 || y + 1 >= MY) return;
  const laag = MX * MZ, b = w.blocks, langs = v.as ? MX : 1, dwars = v.as ? 1 : MX, lijst = [];
  const muur = (x, z) => {
    if (x <= 0 || z <= 0 || x >= MX - 1 || z >= MZ - 1) return false;
    const i = (y * MZ + z) * MX + x;
    if (!s.kan[b[i]] || !s.dicht[b[i + laag]]) return false;   // erboven vast: hier staat niemand op
    if (s.dicht[b[i - langs]] && s.dicht[b[i + langs]]) return false;   // midden in een berg of dikke muur
    return !(s.nat[b[i - 1]] || s.nat[b[i + 1]] || s.nat[b[i - MX]] || s.nat[b[i + MX]] || s.nat[b[i + laag]]);
  };
  for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) if (muur(x, z)) lijst.push(z * MX + x);
  const gekozen = new Set();
  for (let poging = 0; poging < 60 && lijst.length && gekozen.size < mag; poging++) {
    let c = lijst[Math.floor(rnd() * lijst.length)];
    for (let k = 0; k < LASER.stuk && gekozen.size < mag; k++, c += dwars) {
      if (!muur(c % MX, Math.floor(c / MX))) break;
      gekozen.add(c);
    }
  }
  const lo = (v.as ? z0 : x0) - LASER.aanloop, hi = (v.as ? z1 : x1) + LASER.aanloop;
  for (const c of gekozen) {
    if (s.gesneden + s.snij.length >= LASER.maxBlokken) break;
    const x = c % MX, z = Math.floor(c / MX), p = (v.as ? z : x) + 0.5;
    s.snij.push({ t: start + (v.kant > 0 ? p - lo : hi - p) / v.snel, x, y, z, id: b[(y * MZ + z) * MX + x] });
  }
  s.snij.sort((p, q) => p.t - q.t);
}

function snijden(ctx, s) {
  if (!s.snij.length || s.snij[0].t > s.t) return;
  const w = ctx.world, lijst = [];
  while (s.snij.length && s.snij[0].t <= s.t && lijst.length < LASER.maxPerKeer) {
    const c = s.snij.shift();
    // Nog steeds een muur (een andere ramp kan er geweest zijn)?
    if (w.getBlock(c.x, c.y, c.z) === c.id && s.dicht[w.getBlock(c.x, c.y + 1, c.z)]) lijst.push([c.x, c.y, c.z, 0]);
  }
  if (!lijst.length) return;
  s.gesneden += lijst.length;
  ctx.change(lijst, { settle: LASER.bezinken });
}
