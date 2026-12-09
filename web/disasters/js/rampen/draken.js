// Draken (#3), zoals bij Hypixel (Dragons): "3 Ender Dragons fly around the map, destroying blocks in their path and dealing
// damage (1.5-3 hearts) plus heavy knockback to players they hit. Persistent." Zie docs/disasters/plan-draken.md.
// - Drie draken vliegen (blijvend, tot de ramp stopt) tussen willekeurige punten in de map; elke draak duikt nu en dan op de
//   speler af en klimt daarna weer. Vlieggedrag zoals in het onderzoek: versnellen naar het doel, trager in een scherpe bocht,
//   grote bochten (ze kunnen buiten de map komen), constante verticale draaisnelheid (begrensd).
// - Slopen: een bal rond het lijf en een kleinere rond de kop. Cellen komen in een wachtrij (typed array, geen dubbele); hooguit
//   één ctx.change per `flushTikken` ticks, met hooguit `maxPerWijziging` blokken, net als tornado.js en stormloop.js.
// - Speler: lijf of kop raakt -> 3-6 schade (1,5-3 hartjes), veel knockback in de vliegrichting, 1,5 s immuun. Vleugels doen niets.
// - Het beeld: ctx.wezens.zet('draken', k), de soort 'draak' staat in js/soorten/draak.js. k.y is het lijfmidden.
// - Geen allocaties in het gewone pad: vooraf gemaakte typed arrays, pool voor de wijzigingen.

// De import registreert ook de soort (vóór new Wezens()).
import { DRAAK, DRAAK_SCHAAL } from '../soorten/draak.js';

export const DRAKEN = {
  aantal: 3,
  // Vliegen
  snelheid: 0.5,            // blokken per tick (10 blok/s)
  duikSnelheid: 0.72,
  bocht: 0.05, duikBocht: 0.07, stijgBocht: 0.04,   // rad per tick (yaw en pitch)
  maxPitch: 0.75,
  versnel: 0.015,
  aankomst: 8,              // afstand waarop het volgende punt gekozen wordt
  hoogteBoven: [3, 17],     // vlieghoogte boven het dak van het gekozen punt
  rand: 3,                  // punten in de map kiezen op minstens zoveel blokken van de rand
  uitMap: 24,               // verder dan dit buiten de map buigt het doel naar binnen (clamp van de plek)
  // Duiken
  duikTussen: [6, 11],      // s tot de volgende duik van een draak
  duikMax: 6,               // s hooguit duiken
  duikKlaar: 4,             // afstand tot de speler waarop de duik klaar is
  maxDuikers: 2,
  // Slopen
  lijfStraal: 2.4, kopStraal: 1.7, kopVoor: 5.8,
  wachtrij: 1600, maxPerWijziging: 400, flushTikken: 20, flushMin: 400,
  bezinken: 10, brokkenStraal: 4,
  // Speler
  lijfRaak: 2.7, kopRaak: 2.3,
  schade: [3, 6], duw: 1.3, duwOmhoog: 0.65, immuun: 1.5,
  doodTijd: 8,
  // Beeld
  wiekTempo: 4.2,
  schud: 0.3, schudAfstand: 22,
  melding: 3,
};

const S = DRAKEN;
const rnd = ([a, b]) => a + Math.random() * (b - a);
const klem = (v, a, b) => v < a ? a : v > b ? b : v;
const PI2 = Math.PI * 2;
const hoekVerschil = d => { d %= PI2; return d > Math.PI ? d - PI2 : d < -Math.PI ? d + PI2 : d; };
const ROND = 0, DUIK = 1, KLIM = 2;

// Celverschuivingen van een bal met straal r, plat in een Int8Array (dx, dy, dz, ...).
function bal(r) {
  const l = [], n = Math.ceil(r);
  for (let dy = -n; dy <= n; dy++) for (let dz = -n; dz <= n; dz++) for (let dx = -n; dx <= n; dx++) {
    if (dx * dx + dy * dy + dz * dz <= r * r) l.push(dx, dy, dz);
  }
  return Int8Array.from(l);
}

export function draken() {
  return {
    id: 'draken',
    naam: 'Draken',
    soort: 'primair',
    kleur: 'rood',
    tekst: '3 draken slopen de map!',

    start(ctx, s) {
      const w = ctx.world, [sx, sy, sz] = w.size, N = S.aantal;
      s.mag = Uint8Array.from(w.info, b => {
        const st = b.material?.sterkte;
        return !b.air && !b.material?.vloeibaar && st > 0 && st !== Infinity ? 1 : 0;
      });
      s.markeer = new Uint8Array(w.blocks.length);
      s.rij = new Int32Array(S.wachtrij); s.nRij = 0;
      s.pool = Array.from({ length: S.maxPerWijziging }, () => [0, 0, 0, 0]);
      s.uit = [];
      s.lijfBal = bal(S.lijfStraal); s.kopBal = bal(S.kopStraal);
      s.k = {
        n: N, soort: new Uint8Array(N).fill(DRAAK),
        x: new Float32Array(N), y: new Float32Array(N), z: new Float32Array(N),
        px: new Float32Array(N), py: new Float32Array(N), pz: new Float32Array(N),
        hoek: new Float32Array(N), schaal: new Float32Array(N).fill(DRAAK_SCHAAL), fase: new Float32Array(N),
        tempo: new Float32Array(N).fill(S.wiekTempo), kantel: new Float32Array(N),
      };
      const k = s.k;
      s.yaw = new Float32Array(N); s.pitch = new Float32Array(N); s.v = new Float32Array(N);
      s.tx = new Float32Array(N); s.ty = new Float32Array(N); s.tz = new Float32Array(N);
      s.mode = new Uint8Array(N); s.tot = new Int32Array(N); s.duikVolgende = new Int32Array(N);
      s.hx = new Float32Array(N); s.hy = new Float32Array(N); s.hz = new Float32Array(N);   // vliegrichting (eenheidsvector)
      s.tikken = 0; s.laatsteFlush = 0; s.immuunTot = -1; s.laatsteTreffer = -1e9;
      s.verwijderd = 0; s.wijzigingen = 0; s.treffers = 0;   // tellers, voor tests
      const hoog = (sy * 0.55) | 0;
      for (let i = 0; i < N; i++) {
        // Aan een rand, buiten de map, op weg naar het midden.
        const kant = Math.floor(Math.random() * 4), f = 0.2 + Math.random() * 0.6;
        const x = kant === 0 ? -10 : kant === 1 ? sx + 10 : f * sx, z = kant === 2 ? -10 : kant === 3 ? sz + 10 : f * sz;
        k.x[i] = x; k.y[i] = hoog + Math.random() * 6; k.z[i] = z;
        s.yaw[i] = Math.atan2(sz / 2 - z, sx / 2 - x); s.v[i] = S.snelheid;
        k.fase[i] = Math.random() * 6.2832;
        s.duikVolgende[i] = Math.round(rnd(S.duikTussen) * ctx.tps) + i * 40;
        kiesDoel(ctx, s, i, false);
        k.px[i] = k.x[i]; k.py[i] = k.y[i]; k.pz[i] = k.z[i];
        k.hoek[i] = s.yaw[i];
      }
      ctx.wezens?.zet?.('draken', k);
    },

    tick(ctx, s) {
      s.tikken++;
      const p = ctx.player(), levend = p && !p.dead, k = s.k, N = k.n;
      for (let i = 0; i < N; i++) {
        vlieg(ctx, s, i, p, levend);
        sloop(ctx, s, i);
        if (levend) raak(ctx, s, i, p);
      }
      flush(ctx, s, false);
    },

    // Een dood door een val of de leegte kort na een treffer komt op rekening van de Draken.
    oorzaak(ctx, s, cause) {
      if (cause !== 'val' && cause !== 'void') return null;
      if (!s) return null;
      return s.tikken - s.laatsteTreffer <= S.doodTijd * ctx.tps ? 'draken' : null;
    },

    stop(ctx, s) {
      ctx.wezens?.zet?.('draken', null);
      if (s.k) s.k.n = 0;
      if (s.rij) flush(ctx, s, true);
    },
  };
}

// --- Vliegen ---

// Kiest een nieuw doel voor draak i. `hoog`: na een duik, hoog en ver weg van de speler.
function kiesDoel(ctx, s, i, hoog) {
  const w = ctx.world, [sx, sy, sz] = w.size, m = S.rand;
  const x = m + Math.random() * (sx - 2 * m), z = m + Math.random() * (sz - 2 * m);
  // De hoogte volgt het dak van dit punt (de complex-map heeft twee niveaus), geen mediaan van de hele kaart.
  const dak = w.roof[(z | 0) * sx + (x | 0)];
  let y = dak + (hoog ? S.hoogteBoven[1] : rnd(S.hoogteBoven));
  s.tx[i] = x; s.ty[i] = klem(y, 4, sy - 4); s.tz[i] = z;
  s.mode[i] = hoog ? KLIM : ROND;
}

function beginDuik(ctx, s, i, p) {
  s.mode[i] = DUIK;
  s.tot[i] = s.tikken + Math.round(S.duikMax * ctx.tps);
  s.tx[i] = p.pos.x; s.ty[i] = p.pos.y + 1; s.tz[i] = p.pos.z;
  s.duikVolgende[i] = s.tikken + Math.round(rnd(S.duikTussen) * ctx.tps);
}

function vlieg(ctx, s, i, p, levend) {
  const k = s.k, w = ctx.world, [sx, sy, sz] = w.size;
  k.px[i] = k.x[i]; k.py[i] = k.y[i]; k.pz[i] = k.z[i];
  let mode = s.mode[i];

  if (mode === DUIK) {
    if (!levend) mode = s.mode[i] = ROND;
    else { s.tx[i] = p.pos.x; s.ty[i] = p.pos.y + 1; s.tz[i] = p.pos.z; }
  } else if (levend && mode === ROND && s.tikken >= s.duikVolgende[i]) {
    let duikers = 0;
    for (let j = 0; j < k.n; j++) if (s.mode[j] === DUIK) duikers++;
    if (duikers < S.maxDuikers) { beginDuik(ctx, s, i, p); mode = DUIK; }
    else s.duikVolgende[i] = s.tikken + 40;
  }

  const dx = s.tx[i] - k.x[i], dy = s.ty[i] - k.y[i], dz = s.tz[i] - k.z[i];
  const hor = Math.hypot(dx, dz), af = Math.hypot(hor, dy);
  if (mode === DUIK) {
    if (af < S.duikKlaar || s.tikken >= s.tot[i]) kiesDoel(ctx, s, i, true);
  } else if (af < S.aankomst) kiesDoel(ctx, s, i, false);

  // Sturen: yaw naar het doel (begrensd), pitch naar de hoogte van het doel.
  const dyaw = hoekVerschil(Math.atan2(dz, dx) - s.yaw[i]);
  const maxB = mode === DUIK ? S.duikBocht : S.bocht;
  s.yaw[i] += klem(dyaw, -maxB, maxB);
  const wens = klem(Math.atan2(dy, Math.max(hor, 4)), -S.maxPitch, S.maxPitch);
  s.pitch[i] += klem(wens - s.pitch[i], -S.stijgBocht, S.stijgBocht);
  // Een scherpe bocht remt af.
  const basis = mode === DUIK ? S.duikSnelheid : S.snelheid;
  const doel = basis * (1 - 0.45 * Math.min(1, Math.abs(dyaw) / 1.2));
  s.v[i] += klem(doel - s.v[i], -S.versnel, S.versnel);

  const cp = Math.cos(s.pitch[i]), hx = cp * Math.cos(s.yaw[i]), hy = Math.sin(s.pitch[i]), hz = cp * Math.sin(s.yaw[i]);
  s.hx[i] = hx; s.hy[i] = hy; s.hz[i] = hz;
  const v = s.v[i], m = S.uitMap;
  k.x[i] = klem(k.x[i] + hx * v, -m, sx + m);
  k.y[i] = klem(k.y[i] + hy * v, 3, sy - 3);
  k.z[i] = klem(k.z[i] + hz * v, -m, sz + m);
  k.hoek[i] = s.yaw[i];
  k.kantel[i] = s.pitch[i];
}

// --- Slopen ---

// Zet de breekbare cellen van de ballen rond lijf en kop in de wachtrij (geen dubbele).
function sloop(ctx, s, i) {
  if (s.nRij >= S.wachtrij) return;
  const k = s.k, w = ctx.world, [sx, sy, sz] = w.size;
  verzamel(s, w.blocks, sx, sy, sz, Math.floor(k.x[i]), Math.floor(k.y[i]), Math.floor(k.z[i]), s.lijfBal);
  verzamel(s, w.blocks, sx, sy, sz, Math.floor(k.x[i] + s.hx[i] * S.kopVoor), Math.floor(k.y[i] + s.hy[i] * S.kopVoor),
    Math.floor(k.z[i] + s.hz[i] * S.kopVoor), s.kopBal);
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

// Hooguit één ctx.change: alles wat wacht (eerste maxPerWijziging), als het lang genoeg geleden is of er veel ligt.
function flush(ctx, s, alles) {
  if (!s.nRij) return;
  if (!alles && s.tikken - s.laatsteFlush < S.flushTikken && s.nRij < S.flushMin) return;
  const w = ctx.world, [sx, , sz] = w.size, n = Math.min(s.nRij, S.maxPerWijziging), uit = s.uit, rij = s.rij;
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
  const fx = ctx.effecten;
  if (fx?.brokken) { const e = uit[0]; fx.brokken(e[0] + 0.5, e[1] + 0.5, e[2] + 0.5, S.brokkenStraal, uit, 0); }
  s.verwijderd += n; s.wijzigingen++;
  ctx.change(uit, { settle: S.bezinken });
}

// --- Speler ---

function raak(ctx, s, i, p) {
  const k = s.k, fx = ctx.effecten;
  const cx = k.x[i], cy = k.y[i], cz = k.z[i];
  const px = p.pos.x, py = p.pos.y + 0.9, pz = p.pos.z;
  const d = Math.hypot(px - cx, py - cy, pz - cz);
  if (fx && typeof fx.schud === 'number' && d < S.schudAfstand) fx.schud = Math.max(fx.schud, S.schud * (1 - d / S.schudAfstand));
  if (s.tikken < s.immuunTot || d > 12) return;
  const hx = cx + s.hx[i] * S.kopVoor, hy = cy + s.hy[i] * S.kopVoor, hz = cz + s.hz[i] * S.kopVoor;
  if (d > S.lijfRaak && Math.hypot(px - hx, py - hy, pz - hz) > S.kopRaak) return;
  // Weggeslingerd in de vliegrichting, een beetje weg van het lijf.
  let ax = px - cx, az = pz - cz;
  const l = Math.hypot(ax, az) || 1;
  ax /= l; az /= l;
  const hl = Math.hypot(s.hx[i], s.hz[i]) || 1;
  p.knockback((s.hx[i] / hl * 0.9 + ax * 0.5) * S.duw, S.duwOmhoog, (s.hz[i] / hl * 0.9 + az * 0.5) * S.duw);
  p.damage(rnd(S.schade), 'draken');
  s.laatsteTreffer = s.tikken;
  s.immuunTot = s.tikken + Math.round(S.immuun * ctx.tps);
  s.treffers++;
}
