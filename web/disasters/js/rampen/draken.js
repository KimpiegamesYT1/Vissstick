// Draken (#3), zoals bij Hypixel (Dragons): "3 Ender Dragons fly around the map, destroying blocks in their path and dealing
// damage (1.5-3 hearts) plus heavy knockback to players they hit. Persistent." Zie docs/disasters/plan-draken.md.
// - Drie draken vliegen (blijvend, tot de ramp stopt) rond over de hele map; af en toe duikt er eentje kort op een speler af
//   en klimt daarna weer. Vlieggedrag zoals in het onderzoek: versnellen naar het doel, trager in een scherpe bocht,
//   grote bochten (ze kunnen buiten de map komen), constante verticale draaisnelheid (begrensd).
// - Slopen: een bal rond het lijf en een kleinere rond de kop, in kleine porties via ctx.change.
// - Speler: lijf of kop raakt -> 3-6 schade (1,5-3 hartjes), veel knockback in de vliegrichting, 1,5 s immuun. Vleugels doen niets.
// - Het beeld: ctx.wezens.zet('draken', k), de soort 'draak' staat in js/soorten/draak.js. k.y is het lijfmidden.
//
// Wat draait waar (plan-rampen-server.md): het VLIEGEN, de DUIKEN (doel: het dichtstbijzijnde van sctx.spelers()) en het
// SLOPEN staan in het server-deel (./server/draken.js, zonder Three.js). Hier (browser-deel) staat alleen:
// - ontvang: { p: [x, y, z, yaw, pitch, ...] } 10× per seconde (5 getallen per draak): de browser tekent ±100 ms in het
//   verleden tussen twee van die berichten in; { b: [x, y, z, ...] }: blokken die weg gaan, voor de brokstukken.
// - tick: de schade en knockback aan de eigen speler (uit de getekende posities), het schudden van het scherm.

// De import registreert ook de soort (vóór new Wezens()).
import { DRAAK, DRAAK_SCHAAL } from '../soorten/draak.js';
import { DRAKEN, maakServer } from './server/draken.js';

export { DRAKEN };

const S = DRAKEN;
const rnd = ([a, b]) => a + Math.random() * (b - a);
const PI2 = Math.PI * 2;
const hoekVerschil = d => { d %= PI2; return d > Math.PI ? d - PI2 : d < -Math.PI ? d + PI2 : d; };
const VERTRAGING = 100;   // ms achter de server tekenen: dan liggen er bijna altijd twee berichten om tussen te zitten
const nu = () => performance.now();

export function draken() {
  return {
    id: 'draken',
    naam: 'Draken',
    soort: 'primair',
    kleur: 'rood',
    tekst: '3 draken slopen de map!',

    server: maakServer(),

    start(ctx, s) {
      const N = S.aantal;
      s.k = {
        n: 0, soort: new Uint8Array(N).fill(DRAAK),
        x: new Float32Array(N), y: new Float32Array(N), z: new Float32Array(N),
        px: new Float32Array(N), py: new Float32Array(N), pz: new Float32Array(N),
        hoek: new Float32Array(N), schaal: new Float32Array(N).fill(DRAAK_SCHAAL), fase: new Float32Array(N),
        tempo: new Float32Array(N).fill(S.wiekTempo), kantel: new Float32Array(N),
      };
      for (let i = 0; i < N; i++) s.k.fase[i] = Math.random() * 6.2832;
      s.snaps = [];   // ontvangen posities: { t (ms), p: [x, y, z, yaw, pitch, ...] }, oudste eerst
      s.tikken = 0; s.immuunTot = -1; s.laatsteTreffer = -1e9; s.treffers = 0;
      ctx.wezens?.zet?.('draken', s.k);
      ctx.effecten?.sfeer?.('draken', 'mot', 0.7);
    },

    ontvang(ctx, s, m) {
      if (m.duik !== undefined && m.duik === ctx.ikId?.()) ctx.melding?.([['DUIK! ', 'rood'], ['Een draak komt op je af, ga opzij!', 'geel']], 2, 'ui_opdracht');
      if (Array.isArray(m.p) && m.p.length >= S.aantal * 5) {
        const snaps = s.snaps;
        snaps.push({ t: nu(), p: m.p });
        if (snaps.length > 6) snaps.shift();
        if (!s.k.n) { s.k.n = S.aantal; volg(s, nu(), true); }
      }
      if (Array.isArray(m.b) && m.b.length >= 3 && ctx.effecten?.brokken) {
        const lijst = [];
        for (let j = 0; j + 2 < m.b.length; j += 3) lijst.push([m.b[j], m.b[j + 1], m.b[j + 2], 0]);
        const [x, y, z] = lijst[0];
        ctx.effecten.brokken(x + 0.5, y + 0.5, z + 0.5, S.brokkenStraal, lijst, 0);
        ctx.effecten.sintelregen?.(x + 0.5, y + 0.5, z + 0.5, 10, 9, 0xbe46ff);
      }
    },

    tick(ctx, s) {
      s.tikken++;
      if (!s.k.n) return;
      volg(s, nu(), false);
      if (ctx.effecten?.decoVonk) spoor(ctx, s);
      const p = ctx.player();
      if (p && !p.dead) for (let i = 0; i < s.k.n; i++) raak(ctx, s, i, p);
    },

    // Een dood door een val of de leegte kort na een treffer komt op rekening van de Draken.
    oorzaak(ctx, s, cause) {
      if (cause !== 'val' && cause !== 'void') return null;
      if (!s) return null;
      return s.tikken - s.laatsteTreffer <= S.doodTijd * ctx.tps ? 'draken' : null;
    },

    stop(ctx, s) {
      ctx.wezens?.zet?.('draken', null);
      ctx.effecten?.sfeer?.('draken', null);
      if (s.k) s.k.n = 0;
    },
  };
}

// Zet de getekende plek van elke draak op de interpolatie van de ontvangen berichten op (nu - VERTRAGING). De Wezens-klasse
// tekent tussen px en x in (alpha), dus px wordt de vorige plek.
function volg(s, nuMs, eerste) {
  const k = s.k, sn = s.snaps, T = nuMs - VERTRAGING;
  if (!sn.length) return;
  let a = sn[0], b = sn[0];
  for (let j = 0; j < sn.length; j++) {
    if (sn[j].t <= T) { a = sn[j]; b = sn[j + 1] || sn[j]; } else if (j === 0) { a = b = sn[0]; break; }
  }
  const f = b.t > a.t ? Math.min(1, Math.max(0, (T - a.t) / (b.t - a.t))) : 0;
  for (let i = 0; i < k.n; i++) {
    const o = i * 5;
    k.px[i] = eerste ? 0 : k.x[i]; k.py[i] = eerste ? 0 : k.y[i]; k.pz[i] = eerste ? 0 : k.z[i];
    k.x[i] = a.p[o] + (b.p[o] - a.p[o]) * f;
    k.y[i] = a.p[o + 1] + (b.p[o + 1] - a.p[o + 1]) * f;
    k.z[i] = a.p[o + 2] + (b.p[o + 2] - a.p[o + 2]) * f;
    k.hoek[i] = a.p[o + 3] + hoekVerschil(b.p[o + 3] - a.p[o + 3]) * f;
    k.kantel[i] = a.p[o + 4] + (b.p[o + 4] - a.p[o + 4]) * f;
    if (eerste) { k.px[i] = k.x[i]; k.py[i] = k.y[i]; k.pz[i] = k.z[i]; }
  }
}

// --- Beeld ---
// Elke draak trekt een paars spoor, gloeit licht en blaast stof op als hij laag over de blokken scheert.
function spoor(ctx, s) {
  const k = s.k, fx = ctx.effecten, w = ctx.world, [sx, , sz] = w.size;
  for (let i = 0; i < k.n; i++) {
    const hx = Math.cos(k.hoek[i]), hz = Math.sin(k.hoek[i]);
    fx.flits(k.x[i], k.y[i] - 1.5, k.z[i], 10, 0x8a20e0, 0.15, 0.25);
    for (let j = 0; j < 4; j++) {
      fx.decoVonk(k.x[i] - hx * (2 + j) + (Math.random() - 0.5) * 2, k.y[i] + (Math.random() - 0.5) * 1.5, k.z[i] - hz * (2 + j) + (Math.random() - 0.5) * 2,
        (Math.random() - 0.5) * 1.5, -0.5 - Math.random(), (Math.random() - 0.5) * 1.5, 1 + Math.random(), 0.22 + Math.random() * 0.26,
        Math.random() < 0.4 ? 0xe59bff : 0xbe46ff);
    }
    if ((s.tikken + i) % 3) continue;
    const x = Math.floor(k.x[i]), z = Math.floor(k.z[i]);
    if (x < 0 || z < 0 || x >= sx || z >= sz || !w.roof) continue;
    const top = w.roof[z * sx + x];
    if (top > 0 && k.y[i] - top < 9) fx.stofwolk(k.x[i], top, k.z[i], -hx * 3, -hz * 3);
  }
}

// --- Speler ---

function raak(ctx, s, i, p) {
  const k = s.k, fx = ctx.effecten;
  const cx = k.x[i], cy = k.y[i], cz = k.z[i];
  const px = p.pos.x, py = p.pos.y + 0.9, pz = p.pos.z;
  const d = Math.hypot(px - cx, py - cy, pz - cz);
  if (fx && typeof fx.schud === 'number' && d < S.schudAfstand) fx.schud = Math.max(fx.schud, S.schud * (1 - d / S.schudAfstand));
  if (s.tikken < s.immuunTot || d > 12) return;
  // Vliegrichting uit yaw en pitch.
  const cp = Math.cos(k.kantel[i]), hx = cp * Math.cos(k.hoek[i]), hy = Math.sin(k.kantel[i]), hz = cp * Math.sin(k.hoek[i]);
  const kx = cx + hx * S.kopVoor, ky = cy + hy * S.kopVoor, kz = cz + hz * S.kopVoor;
  if (d > S.lijfRaak && Math.hypot(px - kx, py - ky, pz - kz) > S.kopRaak) return;
  // Weggeslingerd in de vliegrichting, een beetje weg van het lijf.
  let ax = px - cx, az = pz - cz;
  const l = Math.hypot(ax, az) || 1;
  ax /= l; az /= l;
  const hl = Math.hypot(hx, hz) || 1;
  p.knockback((hx / hl * 0.9 + ax * 0.5) * S.duw, S.duwOmhoog, (hz / hl * 0.9 + az * 0.5) * S.duw);
  p.damage(rnd(S.schade), 'draken');
  s.laatsteTreffer = s.tikken;
  s.immuunTot = s.tikken + Math.round(S.immuun * ctx.tps);
  s.treffers++;
}
