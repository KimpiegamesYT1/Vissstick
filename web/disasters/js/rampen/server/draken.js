// Draken, server-deel (plan-rampen-server.md): de banen, de duiken en het slopen. Zonder Three.js: draait op de server
// (modules/disasters/rampen.js laadt deze map vanzelf) en in de oefenmodus in de browser. Uitleg: ../draken.js.
//
// - 3 draken vliegen blijvend dwars over de HELE map, zoals op Hypixel: elke vlucht gaat door een willekeurig punt in de
//   map (op de hoogte van de daken daar, dus dwars door gebouwen heen) en eindigt buiten de map aan de overkant. Daar
//   maakt de draak een grote bocht en begint aan de volgende vlucht. Af en toe (om de 18-34 s, hooguit één tegelijk)
//   duikt een draak op een speler af (het dichtstbijzijnde doel uit sctx.spelers()) en vliegt daarna weer verder.
// - Een paar van de gesloopte blokken vallen als echt blok naar beneden (js/valblokken.js): de map vervormt.
// - Slopen: een bal rond het lijf en een kleinere rond de kop. Cellen komen in een wachtrij (typed array, geen dubbele);
//   elke `flushTikken` ticks (of elke tick als er veel ligt) gaat een kleine portie (`maxPerWijziging`) via sctx.change.
//   De porties zijn klein gehouden: in de browser kost applyChanges tijd (6-25 ms voor een grote sloop).
// - Berichten naar de browsers (sctx.zend), 10× per seconde:
//     { p: [x, y, z, yaw, pitch, ...] }   per draak 5 getallen (2 decimalen), in vaste volgorde; ook toestand()
//     { duik: spelerId }                  er begint een duik op deze speler (waarschuwing in zijn browser)
//     { b: [x, y, z, ...] }               een paar blokken die zo weg gaan (voor de brokstukken, vóór de blokwijziging)
// - De schade aan de speler rekent de browser (op de posities).

import { valLos } from '../../valblokken.js';
import { intensiteit } from '../../intensiteit.js';
import { afstandLijn } from '../../items/gegevens.js';

export const id = 'draken';

export const DRAKEN = {
  aantal: 3,
  // Vliegen
  snelheid: 0.5,            // blokken per tick (10 blok/s)
  duikSnelheid: 0.72,
  bocht: 0.05, duikBocht: 0.07, stijgBocht: 0.04,   // rad per tick (yaw en pitch)
  maxPitch: 0.75,
  versnel: 0.015,
  aankomst: 12,             // afstand tot het eindpunt waarop de volgende vlucht begint
  hoogteDak: [-6, 2],       // vlieghoogte rond het dak van het punt waar de vlucht door gaat (negatief: door het gebouw)
  rand: 8,                  // het punt waar de vlucht door gaat ligt minstens zoveel blokken van de rand
  minAfstand: 20,           // ... en minstens zo ver van de draak (anders is de richting toevallig)
  buiten: 14,               // het eindpunt van een vlucht ligt zoveel blokken buiten de map, aan de overkant
  uitMap: 40,               // verder dan dit buiten de map komt een draak niet (clamp van de plek)
  // Duiken (zeldzaam: de draken vliegen vooral rond; af en toe een korte duik)
  duikTussen: [18, 34],     // s tot de volgende duik van een draak (22 dec 2026, was 30-55)
  duikUitstel: [2, 5],      // s wachten als er al een ander duikt of als hij te dichtbij is
  duikVan: 18,              // alleen van minstens zo ver: dan zie je hem ±1,3 s aankomen
  duikMax: 4,               // s hooguit duiken
  duikKlaar: 4,             // afstand tot de speler waarop de duik klaar is
  maxDuikers: 1,
  // Slopen
  lijfStraal: 3.8, kopStraal: 2.8, kopVoor: 5.8,
  wachtrij: 3000, maxPerWijziging: 130, flushTikken: 3, flushMin: 260,
  bezinken: 10, brokkenStraal: 4, brokkenAantal: 4,
  vallen: 5, vallenVanaf: 12,   // per portie zoveel blokken als vallend blok (bij minder gesloopte blokken naar verhouding)
  // Speler (browser)
  lijfRaak: 2.7, kopRaak: 2.3,
  schade: [4, 4], duw:   /* altijd 2 hartjes (Hypixel sinds v0.2) */ 1.3, duwOmhoog: 0.65, immuun: 1.5,
  doodTijd: 8,
  // Beeld
  wiekTempo: 4.2,
  schud: 0.3, schudAfstand: 22,
  melding: 3,
  schrik: 6,                // s niet duiken nadat hij door een sneeuwbal of gooi-TNT geraakt is (items.md)
  // Netwerk
  zendElke: 2,              // ticks tussen twee positieberichten (10 per seconde)
};

const S = DRAKEN;
const klem = (v, a, b) => v < a ? a : v > b ? b : v;
const PI2 = Math.PI * 2;
const hoekVerschil = d => { d %= PI2; return d > Math.PI ? d - PI2 : d < -Math.PI ? d + PI2 : d; };
const r2 = v => Math.round(v * 100) / 100;
const ROND = 0, DUIK = 1, KLIM = 2, UIT = 3;   // ROND/KLIM: naar het punt P in de map; UIT: van P naar buiten

// Celverschuivingen van een bal met straal r, plat in een Int8Array (dx, dy, dz, ...).
function bal(r) {
  const l = [], n = Math.ceil(r);
  for (let dy = -n; dy <= n; dy++) for (let dz = -n; dz <= n; dz++) for (let dx = -n; dx <= n; dx++) {
    if (dx * dx + dy * dy + dz * dz <= r * r) l.push(dx, dy, dz);
  }
  return Int8Array.from(l);
}

export function maakServer() {
  return {
    start(sctx, s) {
      const w = sctx.world, [sx, sy, sz] = w.size, N = S.aantal;
      const rnd = ([a, b]) => a + sctx.random() * (b - a);
      s.rnd = rnd;
      s.mag = Uint8Array.from(w.info, b => {
        const st = b.material?.sterkte;
        return !b.air && !b.material?.vloeibaar && st > 0 && st !== Infinity ? 1 : 0;
      });
      s.markeer = new Uint8Array(w.blocks.length);
      s.rij = new Int32Array(S.wachtrij); s.nRij = 0;
      s.pool = Array.from({ length: S.maxPerWijziging }, () => [0, 0, 0, 0]);
      s.uit = [];
      s.lijfBal = bal(S.lijfStraal); s.kopBal = bal(S.kopStraal);
      s.n = N;
      s.x = new Float32Array(N); s.y = new Float32Array(N); s.z = new Float32Array(N);
      s.yaw = new Float32Array(N); s.pitch = new Float32Array(N); s.v = new Float32Array(N);
      s.tx = new Float32Array(N); s.ty = new Float32Array(N); s.tz = new Float32Array(N);
      s.mode = new Uint8Array(N); s.tot = new Int32Array(N); s.duikVolgende = new Int32Array(N); s.vluchtTot = new Int32Array(N);
      s.ex = new Float32Array(N); s.ez = new Float32Array(N);   // eindpunt van de vlucht (buiten de map)
      s.doel = new Array(N).fill(null);   // spelerId van wie er gedoken wordt
      s.hx = new Float32Array(N); s.hy = new Float32Array(N); s.hz = new Float32Array(N);   // vliegrichting (eenheidsvector)
      s.tikken = 0; s.laatsteFlush = 0;
      s.verwijderd = 0; s.wijzigingen = 0;   // tellers, voor tests
      s.spelers = [];
      const hoog = (sy * 0.55) | 0;
      for (let i = 0; i < N; i++) {
        // Aan een rand, buiten de map, op weg naar het midden.
        const kant = Math.floor(sctx.random() * 4), f = 0.2 + sctx.random() * 0.6;
        const x = kant === 0 ? -10 : kant === 1 ? sx + 10 : f * sx, z = kant === 2 ? -10 : kant === 3 ? sz + 10 : f * sz;
        s.x[i] = x; s.y[i] = hoog + sctx.random() * 6; s.z[i] = z;
        s.yaw[i] = Math.atan2(sz / 2 - z, sx / 2 - x); s.v[i] = S.snelheid;
        s.duikVolgende[i] = Math.round(rnd(S.duikTussen) * sctx.tps / intensiteit(sctx)) + i * 40;
        kiesDoel(sctx, s, i, false);
        s.hx[i] = Math.cos(s.yaw[i]); s.hz[i] = Math.sin(s.yaw[i]);
      }
      sctx.zend(positie(s));
    },

    // Laatste 20 s van het spel (golven.js, eindfase): 1,3× zo snel, 3× zo vaak duiken, twee tegelijk. 15 dec 2026.
    eindfase(sctx, s) {
      s.eind = true;
      for (let i = 0; i < s.n; i++) s.duikVolgende[i] = Math.min(s.duikVolgende[i], s.tikken + Math.round((2 + 3 * i) * sctx.tps));
    },

    tick(sctx, s) {
      s.tikken++;
      s.spelers = sctx.spelers();
      for (let i = 0; i < s.n; i++) {
        vlieg(sctx, s, i);
        sloop(sctx, s, i);
      }
      flush(sctx, s, false);
      if (s.tikken % S.zendElke === 0) sctx.zend(positie(s));
    },

    // Een sneeuwbal of gooi-TNT (items/logica.js) langs het stukje van → naar: de draak breekt zijn duik af en vliegt weg.
    // Een sneeuwbal raakt er één, TNT alle draken in de buurt (ook wie niet duikt, kiest dan een andere vlucht).
    projectiel(sctx, s, { soort, van, naar, straal }) {
      let raak = false;
      for (let i = 0; i < (s.n || 0); i++) {
        const lijf = afstandLijn(s.x[i], s.y[i], s.z[i], van, naar) - S.lijfRaak, k = S.kopVoor;
        const kop = afstandLijn(s.x[i] + s.hx[i] * k, s.y[i] + s.hy[i] * k, s.z[i] + s.hz[i] * k, van, naar) - S.kopRaak;
        if (Math.min(lijf, kop) > straal) continue;
        raak = true;
        if (s.mode[i] === DUIK || soort === 'gooitnt') kiesDoel(sctx, s, i, true);
        s.duikVolgende[i] = Math.max(s.duikVolgende[i], s.tikken + Math.round(S.schrik * sctx.tps));
        if (soort !== 'gooitnt') break;
      }
      return raak;
    },

    // Voor wie later binnenkomt of herlaadt: waar de draken nu zijn.
    toestand(sctx, s) { return s.x ? positie(s) : null; },

    stop(sctx, s) {
      if (s.rij) flush(sctx, s, true);
    },
  };
}

// De positiegegevens van alle draken: { p: [x, y, z, yaw, pitch, ...] }.
function positie(s) {
  const p = new Array(s.n * 5);
  for (let i = 0; i < s.n; i++) {
    p[i * 5] = r2(s.x[i]); p[i * 5 + 1] = r2(s.y[i]); p[i * 5 + 2] = r2(s.z[i]);
    p[i * 5 + 3] = r2(s.yaw[i]); p[i * 5 + 4] = r2(s.pitch[i]);
  }
  return { p };
}

// --- Vliegen ---

// Een nieuwe vlucht voor draak i: door een willekeurig punt P in de map, naar een eindpunt buiten de map aan de
// overkant (de lijn van de draak door P, doorgetrokken tot `buiten` blokken voorbij de rand). `hoog`: na een duik.
function kiesDoel(sctx, s, i, hoog) {
  const w = sctx.world, [sx, sy, sz] = w.size, m = Math.min(S.rand, sx / 4, sz / 4);
  let px = sx / 2, pz = sz / 2;
  for (let k = 0; k < 8; k++) {
    px = m + sctx.random() * (sx - 2 * m); pz = m + sctx.random() * (sz - 2 * m);
    if (Math.hypot(px - s.x[i], pz - s.z[i]) >= S.minAfstand) break;
  }
  // De hoogte volgt het dak van dit punt (de complex-map heeft twee niveaus), geen mediaan van de hele kaart.
  const dak = w.roof[(pz | 0) * sx + (px | 0)];
  const y = klem(dak + (hoog ? S.hoogteDak[1] : s.rnd(S.hoogteDak)), 4, sy - 4);
  let dx = px - s.x[i], dz = pz - s.z[i];
  const l = Math.hypot(dx, dz) || 1;
  dx /= l; dz /= l;
  if (l < 1) { const a = sctx.random() * PI2; dx = Math.cos(a); dz = Math.sin(a); }
  // Waar de lijn vanaf P de (vergrote) rechthoek verlaat.
  const b = S.buiten;
  const tx = dx > 1e-6 ? (sx + b - px) / dx : dx < -1e-6 ? (-b - px) / dx : Infinity;
  const tz = dz > 1e-6 ? (sz + b - pz) / dz : dz < -1e-6 ? (-b - pz) / dz : Infinity;
  const t = Math.min(tx, tz);
  // Eerst naar P (dan klopt de hoogte daar), daarna rechtdoor naar het eindpunt (vlieg: UIT).
  s.tx[i] = px; s.ty[i] = y; s.tz[i] = pz;
  s.ex[i] = px + dx * t; s.ez[i] = pz + dz * t;
  s.mode[i] = hoog ? KLIM : ROND;
  s.doel[i] = null;
  // Noodrem: komt hij er niet (bocht te krap), dan na deze tijd toch een nieuwe vlucht.
  s.vluchtTot[i] = s.tikken + Math.round(((l + t) / S.snelheid) * 1.5) + 3 * sctx.tps;
}

// Het dichtstbijzijnde levende doel bij draak i (of null).
function dichtstbij(s, i) {
  let best = null, bd = Infinity;
  for (const p of s.spelers) {
    const d = (p.pos.x - s.x[i]) ** 2 + (p.pos.y - s.y[i]) ** 2 + (p.pos.z - s.z[i]) ** 2;
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

function vlieg(sctx, s, i) {
  const w = sctx.world, [sx, sy, sz] = w.size;
  let mode = s.mode[i];
  const heeftSpeler = s.spelers.length > 0;

  if (mode === DUIK) {
    // Blijf de gekozen speler volgen; is die weg of dood, dan stopt de duik.
    let p = null;
    for (const q of s.spelers) if (q.id === s.doel[i]) { p = q; break; }
    if (!p) { mode = s.mode[i] = ROND; s.doel[i] = null; }
    else { s.tx[i] = p.pos.x; s.ty[i] = p.pos.y + 1; s.tz[i] = p.pos.z; }
  } else if (heeftSpeler && mode === ROND && s.tikken >= s.duikVolgende[i]) {
    let duikers = 0;
    for (let j = 0; j < s.n; j++) if (s.mode[j] === DUIK) duikers++;
    const p = dichtstbij(s, i);
    if (duikers < S.maxDuikers * (s.eind ? 2 : 1) && Math.hypot(p.pos.x - s.x[i], p.pos.y - s.y[i], p.pos.z - s.z[i]) >= S.duikVan) {
      sctx.zend({ duik: p.id });
      s.mode[i] = DUIK; mode = DUIK; s.doel[i] = p.id;
      s.tot[i] = s.tikken + Math.round(S.duikMax * sctx.tps);
      s.tx[i] = p.pos.x; s.ty[i] = p.pos.y + 1; s.tz[i] = p.pos.z;
      s.duikVolgende[i] = s.tikken + Math.round(s.rnd(S.duikTussen) * sctx.tps / (s.eind ? 3 : 1) / intensiteit(sctx));
    } else s.duikVolgende[i] = s.tikken + Math.round(s.rnd(S.duikUitstel) * sctx.tps);
  }

  const dx = s.tx[i] - s.x[i], dy = s.ty[i] - s.y[i], dz = s.tz[i] - s.z[i];
  const hor = Math.hypot(dx, dz), af = Math.hypot(hor, dy);
  if (mode === DUIK) {
    if (af < S.duikKlaar || s.tikken >= s.tot[i]) kiesDoel(sctx, s, i, true);
  } else if (s.tikken >= s.vluchtTot[i]) kiesDoel(sctx, s, i, false);
  else if (mode !== UIT && hor < S.aankomst) { s.tx[i] = s.ex[i]; s.tz[i] = s.ez[i]; mode = s.mode[i] = UIT; }   // door P: rechtdoor
  else if (mode === UIT && hor < S.aankomst) kiesDoel(sctx, s, i, false);   // buiten de map: grote bocht, volgende vlucht

  // Sturen: yaw naar het doel (begrensd), pitch naar de hoogte van het doel.
  const dyaw = hoekVerschil(Math.atan2(dz, dx) - s.yaw[i]);
  const maxB = mode === DUIK ? S.duikBocht : S.bocht;
  s.yaw[i] += klem(dyaw, -maxB, maxB);
  const wens = klem(Math.atan2(dy, Math.max(hor, 4)), -S.maxPitch, S.maxPitch);
  s.pitch[i] += klem(wens - s.pitch[i], -S.stijgBocht, S.stijgBocht);
  // Een scherpe bocht remt af.
  const basis = (mode === DUIK ? S.duikSnelheid : S.snelheid) * (s.eind ? 1.3 : 1);
  const doel = basis * (1 - 0.45 * Math.min(1, Math.abs(dyaw) / 1.2));
  s.v[i] += klem(doel - s.v[i], -S.versnel, S.versnel);

  const cp = Math.cos(s.pitch[i]), hx = cp * Math.cos(s.yaw[i]), hy = Math.sin(s.pitch[i]), hz = cp * Math.sin(s.yaw[i]);
  s.hx[i] = hx; s.hy[i] = hy; s.hz[i] = hz;
  const v = s.v[i], m = S.uitMap;
  s.x[i] = klem(s.x[i] + hx * v, -m, sx + m);
  s.y[i] = klem(s.y[i] + hy * v, 3, sy - 3);
  s.z[i] = klem(s.z[i] + hz * v, -m, sz + m);
}

// --- Slopen ---

// Zet de breekbare cellen van de ballen rond lijf en kop in de wachtrij (geen dubbele).
function sloop(sctx, s, i) {
  if (s.nRij >= S.wachtrij) return;
  const w = sctx.world, [sx, sy, sz] = w.size;
  verzamel(s, w.blocks, sx, sy, sz, Math.floor(s.x[i]), Math.floor(s.y[i]), Math.floor(s.z[i]), s.lijfBal);
  verzamel(s, w.blocks, sx, sy, sz, Math.floor(s.x[i] + s.hx[i] * S.kopVoor), Math.floor(s.y[i] + s.hy[i] * S.kopVoor),
    Math.floor(s.z[i] + s.hz[i] * S.kopVoor), s.kopBal);
}

function verzamel(s, blocks, sx, sy, sz, cx, cy, cz, bal) {
  if (cx < -3 || cz < -3 || cx > sx + 3 || cz > sz + 3) return;
  const mag = s.mag, mark = s.markeer, rij = s.rij;
  for (let j = 0; j < bal.length; j += 3) {
    const x = cx + bal[j], y = cy + bal[j + 1], z = cz + bal[j + 2];
    if (x < 0 || y < 1 || z < 0 || x >= sx || y >= sy || z >= sz) continue;
    const idx = (y * sz + z) * sx + x;
    if (!mag[blocks[idx]] || mark[idx]) continue;
    if (s.nRij >= S.wachtrij) return;
    mark[idx] = 1; rij[s.nRij++] = idx;
  }
}

// Hooguit één sctx.change per tick: een portie van de wachtrij (hooguit maxPerWijziging), als het lang genoeg geleden is
// of er veel ligt.
function flush(sctx, s, alles) {
  if (!s.nRij) return;
  if (!alles && s.tikken - s.laatsteFlush < S.flushTikken && s.nRij < S.flushMin) return;
  const w = sctx.world, [sx, , sz] = w.size, n = Math.min(s.nRij, S.maxPerWijziging), uit = s.uit, rij = s.rij;
  uit.length = 0;
  for (let j = 0; j < n; j++) {
    const idx = rij[j], e = s.pool[j];
    e[0] = idx % sx; e[1] = Math.floor(idx / (sx * sz)); e[2] = Math.floor(idx / sx) % sz; e[3] = 0;
    uit.push(e);
    s.markeer[idx] = 0;
  }
  s.nRij -= n;
  if (s.nRij) rij.copyWithin(0, n, n + s.nRij);
  s.laatsteFlush = s.tikken;
  s.verwijderd += n; s.wijzigingen++;
  // Een paar blokken voor de brokstukken in de browser (vóór de wijziging, zodat het blok er nog staat).
  const b = [], nb = Math.min(n, S.brokkenAantal);
  for (let j = 0; j < nb; j++) { const e = uit[Math.floor(sctx.random() * n)]; b.push(e[0], e[1], e[2]); }
  sctx.zend({ b });
  // Een paar blokken vallen als echt blok (vóór de wijziging: dan weten we nog wat ze waren). Met een zetje opzij.
  const nv = n >= S.vallenVanaf ? S.vallen : sctx.random() < n / S.vallenVanaf ? 1 : 0;
  for (let j = 0; j < nv; j++) {
    const e = uit[Math.floor(sctx.random() * n)], a = sctx.random() * PI2, v = 0.05 + sctx.random() * 0.15;
    valLos(sctx, e[0], e[1], e[2], Math.cos(a) * v, 0.05 + sctx.random() * 0.2, Math.sin(a) * v);
  }
  sctx.change(uit, { settle: S.bezinken });
}
