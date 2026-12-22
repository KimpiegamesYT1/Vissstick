// Tornado, server-deel (plan-rampen-server.md): het pad van de trechter en welke blokken hij opzuigt en weghaalt. Zonder
// Three.js: draait op de server (modules/disasters/rampen.js laadt deze map vanzelf) en in de oefenmodus in de browser.
// Uitleg van de ramp zelf: ../tornado.js.
// - Pad: begint aan de rand van de map, trekt van doel naar doel (30% een kolom bij een willekeurige levende speler,
//   sctx.spelers()), draait hooguit 3 graden per tick met een lichte slinger. De voet volgt de grond, de top loopt achter.
// - Opzuigen: per tick 60 willekeurige cellen in een cilinder rond de trechter; elke 4 ticks één sctx.change met hooguit 40 blokken.
//   Een paar daarvan (±8%, hooguit 3) worden eruit geslingerd en landen verderop als echt blok (js/valblokken.js).
// Berichten naar de browser (sctx.zend), samen hooguit 10 per seconde, ±1 kB/s plus ±3 kB/s bij zwaar opzuigen:
//   { p: [x, z, bodem, topX, topZ] }   de trechter (elke 2 ticks, 2 decimalen); de browser tekent ±100 ms achter, tussen twee updates in
//   { w: [x, y, z, blok, ...] }        de blokken die net weggehaald zijn (platte lijst van 4), de browser laat ze meevliegen
// toestand(): { p } voor wie later binnenkomt.

import { valEnkele, valAantal } from '../../valblokken.js';
import { intensiteit } from '../../intensiteit.js';

export const id = 'tornado';

export const TORNADO = {
  snelheid: 0.12,           // blokken per tick (2,4 blok/s)
  draaiMax: 3,              // graden per tick naar het doel
  slinger: 0.9,             // graden: lichte slinger in de baan
  doelBijSpeler: 0.3,       // kans dat het doel bij de speler ligt
  doelStraal: 12,
  doelMin: 0.4,             // een gewoon doel ligt minstens dit deel van de grootste kaartmaat verderop (kris-kros)
  doelKlaar: 2,             // doel bereikt binnen dit
  hoogte: 45, rOnder: 2.5, rBoven: 13,
  bodemVolg: 0.1,           // aandeel per tick dat de voet naar de grond onder het midden gaat
  topAchter: 6,             // blokken dat de top achter het midden aanloopt
  topVolg: 0.05,
  zuigOnder: 4, zuigBoven: 5.5, zuigHoogte: 30,   // straal van de cilinder: onderaan, op `zuigHoogte` boven de voet
  pogingen: 60,             // willekeurige cellen per tick in de cilinder (alleen een opzoeking per cel)
  maaiveldMarge: 2,
  terreinDeel: 0.05,        // een dakvlak groter dan dit deel van de kaart is terrein (straat/plateau), geen gebouw
  elkeTicks: 4, maxPerWijziging: 40, bezinken: 60,   // tot 200 blokken per seconde; een wijziging kost vast ±3,5 ms
  maxBlokken: 160,
  spiraalTicks: [30, 70],   // 1,5-3,5 s omhoog draaien
  spiraalHoek: [0.25, 0.4], spiraalOmhoog: [0.2, 0.35],
  weg: [0.6, 1],            // wegslingersnelheid
  zwaarte: 0.04,
  maxLevensduur: 400,
  trekBereik: 10, trekKracht: 0.45, draaiKracht: 0.5,
  vangStraal: 2.5, vangBaan: 2, vangOmhoog: 0.6, vangHoogte: [28, 36], vangDraai: 0.35, vangMaxTicks: 140,
  wegSnelheid: 1.1, wegOmhoog: 0.25,
  vallen: 0.08, vallenMax: 3,   // deel van de opgezogen blokken dat eruit geslingerd wordt en ergens als echt blok landt
  immuun: 2,                // s na het wegslingeren
  doodTijd: 10,             // s na het wegslingeren dat val/void op de Tornado komt
  tint: 0x5d635a,
  schudBereik: 30, schudMax: 1.3,
  meldBereik: 20, meldReset: 28, melding: 3,
  // Wind rond de speler in een paar stappen (afstand tot het midden -> sterkte), daartussen geleidelijk; ver weg niets.
  wind: [[6, 1], [18, 0.7], [35, 0.35], [55, 0.12], [70, 0]],
};

const DEG = Math.PI / 180;
const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const r2 = v => Math.round(v * 100) / 100;

export function maakServer() {
  return {
    start(sctx, s) {
      const w = sctx.world, [sx, , sz] = w.size;
      // Tabel "mag weg": geen lucht, vloeistof of onbreekbaar.
      s.mag = Uint8Array.from(w.info, b => {
        const st = b.material?.sterkte;
        return !b.air && !b.material?.vloeibaar && st > 0 && st !== Infinity ? 1 : 0;
      });
      // Maaiveld: de mediaan van de daken (kolommen met dak > 0), alleen als terugval voor een startkolom zonder dak.
      let n = 0;
      const tmp = new Uint16Array(w.roof.length);
      for (let c = 0; c < w.roof.length; c++) if (w.roof[c] > 0) tmp[n++] = w.roof[c];
      const sorted = tmp.subarray(0, n).sort();
      s.maaiveld = n ? sorted[n >> 1] : 0;
      // De grond onder de trechter: het terrein (grote dakvlakken) op zijn eigen hoogte, en elk gebouw op de grond
      // waar het op staat. Zo blijft hij niet op een dak staan maar slaat hij dwars door gebouwen heen (zie grondKaart).
      s.grond = grondKaart(w.roof, sx, sz, Math.max(400, Math.round(sx * sz * TORNADO.terreinDeel)));

      // Begin aan een willekeurige rand.
      let x, z;
      const e = Math.floor(sctx.random() * 4), u = sctx.random();
      if (e === 0) { x = 1; z = 1 + u * (sz - 3); } else if (e === 1) { x = sx - 2; z = 1 + u * (sz - 3); }
      else if (e === 2) { z = 1; x = 1 + u * (sx - 3); } else { z = sz - 2; x = 1 + u * (sx - 3); }
      const bodem = s.grond[Math.floor(z) * sx + Math.floor(x)] || s.maaiveld;
      s.t = { x, z, bodem, topX: x, topZ: z, hoogte: TORNADO.hoogte };
      s.hoek = 0; s.doelX = x; s.doelZ = z; s.nieuwDoel = true; s.tikken = 0;
      s.lijst = Array.from({ length: TORNADO.maxPerWijziging }, () => [0, 0, 0, 0]);
      s.uit = [];
      s.wachtB = new Uint16Array(TORNADO.maxPerWijziging);
      s.wachtI = new Uint32Array(TORNADO.maxPerWijziging);
      s.nWacht = 0;
      s.verwijderd = 0;   // teller, voor tests
      sctx.zend({ p: pos(s.t) });
    },

    // Laatste 20 s van het spel (golven.js, eindfase): heftiger. 15 dec 2026.
    eindfase(sctx, s) { s.eind = true; },   // sneller (1,8×) en 2× zoveel slopen

    tick(sctx, s) {
      const w = sctx.world, t = s.t;
      const [sx, sy, sz] = w.size;
      s.tikken++;

      // --- Pad ---
      const dxd = s.doelX - t.x, dzd = s.doelZ - t.z;
      if (s.nieuwDoel || dxd * dxd + dzd * dzd < TORNADO.doelKlaar * TORNADO.doelKlaar) kiesDoel(sctx, s);
      let verschil = Math.atan2(s.doelZ - t.z, s.doelX - t.x) - s.hoek;
      verschil = Math.atan2(Math.sin(verschil), Math.cos(verschil));
      const m = TORNADO.draaiMax * DEG;
      s.hoek += Math.max(-m, Math.min(m, verschil)) + Math.sin(s.tikken * 0.07) * TORNADO.slinger * DEG;
      const v = TORNADO.snelheid * (s.eind ? 1.8 : 1);
      t.x = Math.max(1, Math.min(sx - 2, t.x + Math.cos(s.hoek) * v));
      t.z = Math.max(1, Math.min(sz - 2, t.z + Math.sin(s.hoek) * v));
      // De voet volgt de grond onder de kolom (zie grondKaart), niet het dak: anders springt hij op elk gebouw.
      const gx = Math.floor(t.x), gz = Math.floor(t.z);
      if (gx >= 0 && gz >= 0 && gx < sx && gz < sz) t.bodem += (s.grond[gz * sx + gx] - t.bodem) * TORNADO.bodemVolg;
      t.topX += (t.x - Math.cos(s.hoek) * TORNADO.topAchter - t.topX) * TORNADO.topVolg;
      t.topZ += (t.z - Math.sin(s.hoek) * TORNADO.topAchter - t.topZ) * TORNADO.topVolg;

      // --- Opzuigen ---
      zuig(sctx, s, t, w, sx, sy, sz);
      let weg = null;
      if (s.tikken % TORNADO.elkeTicks === 0 && s.nWacht) {
        const uit = s.uit;
        uit.length = 0;
        // Een paar blokken vliegen eruit (naar buiten, langs de draairichting en omhoog) en landen verderop als echt
        // blok (js/valblokken.js). Die gaan niet mee in `w` (anders zie je ze twee keer).
        for (let k = 0; k < s.nWacht; k++) uit.push(s.lijst[k]);
        const rnd = sctx.random, los = new Set(valEnkele(sctx, uit, valAantal(sctx, s.nWacht, TORNADO.vallen, TORNADO.vallenMax), (bx, by, bz) => {
          let dx = bx + 0.5 - t.x, dz = bz + 0.5 - t.z;
          const l = Math.hypot(dx, dz) || 1;
          dx /= l; dz /= l;
          const uitw = 0.3 + rnd() * 0.25, rond = 0.25 + rnd() * 0.2;
          return [dx * uitw - dz * rond, 0.4 + rnd() * 0.3, dz * uitw + dx * rond];
        }));
        weg = [];
        for (let k = 0; k < s.nWacht; k++) {
          if (los.has(k)) continue;
          const e = s.lijst[k];
          weg.push(e[0], e[1], e[2], s.wachtB[k]);
        }
        sctx.change(uit, { settle: TORNADO.bezinken });
        s.nWacht = 0;
      }
      if (weg) sctx.zend({ p: pos(t), w: weg });
      else if (s.tikken % 2 === 0) sctx.zend({ p: pos(t) });
    },

    toestand(sctx, s) { return s.t ? { p: pos(s.t) } : null; },
  };
}

const pos = t => [r2(t.x), r2(t.z), r2(t.bodem), r2(t.topX), r2(t.topZ)];

// Een nieuw doel: 30% een kolom bij een willekeurige levende speler, anders een willekeurige kolom waar iets staat.
// Een nieuw doel: 30% een kolom bij een willekeurige levende speler, anders een willekeurige kolom ver weg (minstens
// `doelMin` × de grootste kaartmaat), zodat hij kris-kros over de hele map trekt en niet in één hoek blijft hangen.
function kiesDoel(sctx, s) {
  const w = sctx.world, [sx, , sz] = w.size, rand = sctx.random;
  s.nieuwDoel = false;
  const sp = sctx.spelers();
  if (sp.length && rand() < TORNADO.doelBijSpeler * intensiteit(sctx)) {
    const p = sp[Math.floor(rand() * sp.length)].pos;
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * TORNADO.doelStraal;
    const x = Math.floor(p.x + Math.cos(a) * r), z = Math.floor(p.z + Math.sin(a) * r);
    if (w.roofAt(x, z)) { s.doelX = x + 0.5; s.doelZ = z + 0.5; return; }
  }
  const min = TORNADO.doelMin * Math.max(sx, sz);
  let laatste = -1;
  for (let k = 0; k < 24; k++) {
    const x = Math.floor(rand() * sx), z = Math.floor(rand() * sz);
    if (!w.roofAt(x, z)) continue;
    laatste = z * sx + x;
    if (Math.hypot(x + 0.5 - s.t.x, z + 0.5 - s.t.z) >= min) { s.doelX = x + 0.5; s.doelZ = z + 0.5; return; }
  }
  if (laatste >= 0) { s.doelX = (laatste % sx) + 0.5; s.doelZ = ((laatste / sx) | 0) + 0.5; return; }
  s.doelX = rand() * sx; s.doelZ = rand() * sz;
}

// Per tick `pogingen` willekeurige cellen in de cilinder rond de trechter (van de grond tot het dak): elk blok dat weg mag,
// gaat mee. Omdat de kans per blok gelijk is, sloopt hij muren, vloeren en daken even hard en slaat hij dwars door een
// gebouw heen (eerst zocht hij vanaf een willekeurige hoogte omlaag naar het eerste blok, dan bleef er veel staan).
function zuig(sctx, s, t, w, sx, sy, sz) {
  const blocks = w.blocks, mag = s.mag, lijst = s.lijst, area = sx * sz, rand = sctx.random;
  for (let k = 0, n = TORNADO.pogingen * (s.eind ? 2 : 1); k < n && s.nWacht < TORNADO.maxPerWijziging; k++) {
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * TORNADO.zuigBoven;
    const bx = Math.floor(t.x + Math.cos(a) * r), bz = Math.floor(t.z + Math.sin(a) * r);
    if (bx < 0 || bz < 0 || bx >= sx || bz >= sz) continue;
    const c = bz * sx + bx;
    const lo = Math.max(0, s.grond[c] - TORNADO.maaiveldMarge);
    const hi = Math.min(w.roof[c], sy, Math.floor(t.bodem + t.hoogte));
    if (hi <= lo) continue;
    const y = lo + Math.floor(rand() * (hi - lo));
    const i = y * area + c, b = blocks[i];
    if (!mag[b]) continue;
    // Straal en middelpunt op die hoogte (de trechter buigt en wordt naar boven breder).
    const h = y - t.bodem, f = clamp01(h / t.hoogte);
    const lim = TORNADO.zuigOnder + (TORNADO.zuigBoven - TORNADO.zuigOnder) * clamp01(h / TORNADO.zuigHoogte);
    const cx = t.x + (t.topX - t.x) * f, cz = t.z + (t.topZ - t.z) * f;
    const ddx = bx + 0.5 - cx, ddz = bz + 0.5 - cz;
    if (ddx * ddx + ddz * ddz > lim * lim) continue;
    let dubbel = false;
    for (let j = 0; j < s.nWacht; j++) if (s.wachtI[j] === i) { dubbel = true; break; }
    if (dubbel) continue;
    s.wachtI[s.nWacht] = i;
    s.wachtB[s.nWacht] = b;
    const e = lijst[s.nWacht++];
    e[0] = bx; e[1] = y; e[2] = bz; e[3] = 0;
    s.verwijderd++;
  }
}

// De grond onder de trechter. De kaart heeft meestal meerdere niveaus (straat, plateau) met gebouwen erbovenop. Een
// simpele "laagste dak binnen r kolommen" ziet op brede gebouwen alleen dat gebouw, en dan blijft de voet op het dak
// staan en zuigt hij alleen de bovenste laagjes op. Daarom eerst de aaneengesloten dakvlakken (buren met een
// hoogteverschil van hooguit 2). De grote vlakken zijn het terrein (straat, plateau); die houden hun eigen hoogte,
// zodat de voet terrassen en hellingen volgt. Elk gebouw (een klein vlak) krijgt de hoogte van het dichtstbijzijnde
// terrein: de grond waar het op staat. Dat gaat via de buren tussen de vlakken, zodat een gebouw dat aan een ander
// gebouw vastzit (en nergens direct aan de straat) dezelfde grond krijgt. Ligt het gebouw lager dan die grond (een
// kuil in het plateau), dan is zijn eigen dak de grond.
export function grondKaart(roof, sx, sz, drempel) {
  const N = sx * sz, comp = new Int32Array(N).fill(-1), grootte = [], hoogte = [];
  const stack = new Int32Array(N);
  for (let s = 0; s < N; s++) {
    if (comp[s] !== -1 || !roof[s]) continue;
    const id = grootte.length;
    let sp = 0; stack[sp++] = s; comp[s] = id;
    const tel = new Map();
    while (sp) {
      const c = stack[--sp], h = roof[c], x = c % sx, z = (c / sx) | 0;
      tel.set(h, (tel.get(h) || 0) + 1);
      if (x > 0 && comp[c - 1] === -1 && roof[c - 1] && Math.abs(roof[c - 1] - h) <= 2) { comp[c - 1] = id; stack[sp++] = c - 1; }
      if (x < sx - 1 && comp[c + 1] === -1 && roof[c + 1] && Math.abs(roof[c + 1] - h) <= 2) { comp[c + 1] = id; stack[sp++] = c + 1; }
      if (z > 0 && comp[c - sx] === -1 && roof[c - sx] && Math.abs(roof[c - sx] - h) <= 2) { comp[c - sx] = id; stack[sp++] = c - sx; }
      if (z < sz - 1 && comp[c + sx] === -1 && roof[c + sx] && Math.abs(roof[c + sx] - h) <= 2) { comp[c + sx] = id; stack[sp++] = c + sx; }
    }
    let mh = 0, mn = -1, som = 0;
    for (const [h, k] of tel) { som += k; if (k > mn || (k === mn && h < mh)) { mh = h; mn = k; } }
    grootte.push(som); hoogte.push(mh);
  }
  const terrein = grootte.map(n => n >= drempel);
  if (grootte.length && !terrein.some(Boolean)) {   // kleine kaart zonder groot vlak: het grootste vlak is het terrein
    let grootste = 0;
    for (let i = 1; i < grootte.length; i++) if (grootte[i] > grootte[grootste]) grootste = i;
    terrein[grootste] = true;
  }
  // Welke vlakken raken elkaar? (alleen horizontale buren; een dakvlak is een bovenkant, geen 3D-volume)
  const buren = Array.from({ length: grootte.length }, () => []);
  const koppel = (a, b) => { buren[a].push(b); buren[b].push(a); };
  for (let c = 0; c < N; c++) {
    if (!roof[c] || comp[c] < 0) continue;
    const id = comp[c], x = c % sx, z = (c / sx) | 0;
    if (x < sx - 1 && roof[c + 1] && comp[c + 1] !== id) koppel(id, comp[c + 1]);
    if (z < sz - 1 && roof[c + sx] && comp[c + sx] !== id) koppel(id, comp[c + sx]);
  }
  // De grond van elk vlak: terrein = eigen hoogte; daarna van buiten naar binnen via de buren (BFS). Zo komt een
  // gebouw dat aan een ander gebouw vastzit ook op de grond uit, in plaats van op zijn eigen dak te blijven.
  const grond = new Int32Array(grootte.length).fill(-1), wacht = new Int32Array(grootte.length);
  let kop = 0, staart = 0;
  for (let id = 0; id < grootte.length; id++) if (terrein[id]) { grond[id] = hoogte[id]; wacht[staart++] = id; }
  while (kop < staart) {
    const id = wacht[kop++];
    for (const nb of buren[id]) if (grond[nb] === -1) { grond[nb] = grond[id]; wacht[staart++] = nb; }
  }
  const uit = new Uint16Array(N);
  for (let c = 0; c < N; c++) {
    if (!roof[c] || comp[c] < 0) continue;
    const id = comp[c];
    // Terrein volgt zijn eigen hoogte (terrassen/hellingen); een gebouw zakt naar de grond eronder, maar nooit
    // onder zijn eigen dak (een kuil in het plateau houdt zijn eigen bodem).
    uit[c] = terrein[id] ? roof[c] : Math.min(grond[id] >= 0 ? grond[id] : hoogte[id], roof[c]);
  }
  return uit;
}

