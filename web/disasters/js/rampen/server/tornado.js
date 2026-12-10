// Tornado, server-deel (plan-rampen-server.md): het pad van de trechter en welke blokken hij opzuigt en weghaalt. Zonder
// Three.js: draait op de server (modules/disasters/rampen.js laadt deze map vanzelf) en in de oefenmodus in de browser.
// Uitleg van de ramp zelf: ../tornado.js.
// - Pad: begint aan de rand van de map, trekt van doel naar doel (30% een kolom bij een willekeurige levende speler,
//   sctx.spelers()), draait hooguit 3 graden per tick met een lichte slinger. De voet volgt de grond, de top loopt achter.
// - Opzuigen: per tick 60 willekeurige cellen in een cilinder rond de trechter; elke 4 ticks één sctx.change met hooguit 40 blokken.
// Berichten naar de browser (sctx.zend), samen hooguit 10 per seconde, ±1 kB/s plus ±3 kB/s bij zwaar opzuigen:
//   { p: [x, z, bodem, topX, topZ] }   de trechter (elke 2 ticks, 2 decimalen); de browser tekent ±100 ms achter, tussen twee updates in
//   { w: [x, y, z, blok, ...] }        de blokken die net weggehaald zijn (platte lijst van 4), de browser laat ze meevliegen
// toestand(): { p } voor wie later binnenkomt.

export const id = 'tornado';

export const TORNADO = {
  snelheid: 0.12,           // blokken per tick (2,4 blok/s)
  draaiMax: 3,              // graden per tick naar het doel
  slinger: 0.9,             // graden: lichte slinger in de baan
  doelBijSpeler: 0.3,       // kans dat het doel bij de speler ligt
  doelStraal: 12,
  doelKlaar: 2,             // doel bereikt binnen dit
  hoogte: 45, rOnder: 2.5, rBoven: 13,
  bodemVolg: 0.1,           // aandeel per tick dat de voet naar de grond onder het midden gaat
  topAchter: 6,             // blokken dat de top achter het midden aanloopt
  topVolg: 0.05,
  zuigOnder: 4, zuigBoven: 5.5, zuigHoogte: 30,   // straal van de cilinder: onderaan, op `zuigHoogte` boven de voet
  pogingen: 60,             // willekeurige cellen per tick in de cilinder (alleen een opzoeking per cel)
  maaiveldMarge: 2,
  grondRond: 6,             // kolommen: de ondergrens is het laagste dak binnen dit vierkant, min maaiveldMarge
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
      // Maaiveld: de mediaan van de daken (kolommen met dak > 0).
      let n = 0;
      const tmp = new Uint16Array(w.roof.length);
      for (let c = 0; c < w.roof.length; c++) if (w.roof[c] > 0) tmp[n++] = w.roof[c];
      const sorted = tmp.subarray(0, n).sort();
      s.maaiveld = n ? sorted[n >> 1] : 0;
      // Ondergrens per kolom: het laagste dak in een vierkant van ±grondRond kolommen (de grond tussen de gebouwen),
      // zodat hij gebouwen sloopt en een geul maakt, maar niet tot de leegte graaft. Eén mediaan voor de hele map werkt
      // niet bij maps met hoogteverschil (dan zuigt hij in het lage deel niets op). Min-filter in x en daarna in z.
      s.grond = grondKaart(w.roof, sx, sz, TORNADO.grondRond, s.maaiveld);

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
      t.x = Math.max(1, Math.min(sx - 2, t.x + Math.cos(s.hoek) * TORNADO.snelheid));
      t.z = Math.max(1, Math.min(sz - 2, t.z + Math.sin(s.hoek) * TORNADO.snelheid));
      // De voet volgt de grond (laagste dak in de buurt, zie grondKaart), niet het dak: anders springt hij op elk gebouw.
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
        weg = new Array(s.nWacht * 4);
        for (let k = 0; k < s.nWacht; k++) {
          const e = s.lijst[k];
          uit.push(e);
          weg[k * 4] = e[0]; weg[k * 4 + 1] = e[1]; weg[k * 4 + 2] = e[2]; weg[k * 4 + 3] = s.wachtB[k];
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
function kiesDoel(sctx, s) {
  const w = sctx.world, [sx, , sz] = w.size, rand = sctx.random;
  s.nieuwDoel = false;
  const sp = sctx.spelers();
  if (sp.length && rand() < TORNADO.doelBijSpeler) {
    const p = sp[Math.floor(rand() * sp.length)].pos;
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * TORNADO.doelStraal;
    const x = Math.floor(p.x + Math.cos(a) * r), z = Math.floor(p.z + Math.sin(a) * r);
    if (w.roofAt(x, z)) { s.doelX = x + 0.5; s.doelZ = z + 0.5; return; }
  }
  for (let k = 0; k < 20; k++) {
    const x = Math.floor(rand() * sx), z = Math.floor(rand() * sz);
    if (w.roofAt(x, z)) { s.doelX = x + 0.5; s.doelZ = z + 0.5; return; }
  }
  s.doelX = rand() * sx; s.doelZ = rand() * sz;
}

// Per tick `pogingen` willekeurige cellen in de cilinder rond de trechter (van de grond tot het dak): elk blok dat weg mag,
// gaat mee. Omdat de kans per blok gelijk is, sloopt hij muren, vloeren en daken even hard en slaat hij dwars door een
// gebouw heen (eerst zocht hij vanaf een willekeurige hoogte omlaag naar het eerste blok, dan bleef er veel staan).
function zuig(sctx, s, t, w, sx, sy, sz) {
  const blocks = w.blocks, mag = s.mag, lijst = s.lijst, area = sx * sz, rand = sctx.random;
  for (let k = 0; k < TORNADO.pogingen && s.nWacht < TORNADO.maxPerWijziging; k++) {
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

// Laagste dak (> 0) binnen ±r kolommen, per kolom. Kolommen zonder iets in de buurt krijgen `standaard`.
function grondKaart(roof, sx, sz, r, standaard) {
  const tmp = new Uint16Array(sx * sz), uit = new Uint16Array(sx * sz), GEEN = 65535;
  for (let z = 0; z < sz; z++)
    for (let x = 0; x < sx; x++) {
      let m = GEEN;
      for (let k = Math.max(0, x - r); k <= Math.min(sx - 1, x + r); k++) { const d = roof[z * sx + k]; if (d > 0 && d < m) m = d; }
      tmp[z * sx + x] = m;
    }
  for (let z = 0; z < sz; z++)
    for (let x = 0; x < sx; x++) {
      let m = GEEN;
      for (let k = Math.max(0, z - r); k <= Math.min(sz - 1, z + r); k++) { const d = tmp[k * sx + x]; if (d < m) m = d; }
      uit[z * sx + x] = m === GEEN ? standaard : m;
    }
  return uit;
}

