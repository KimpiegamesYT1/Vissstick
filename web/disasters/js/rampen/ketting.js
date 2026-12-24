// Aan de ketting: je zit met een lichtende ketting vast aan een maatje (hooguit 10 blokken, in de eindfase 6).
// - Loop je te ver uit elkaar, dan trekt de ketting jullie naar elkaar toe. Blijf je 3 s strak staan, dan krijgt wie niet terugloopt een
//   schok (1 hartje, nooit dodelijk); na 8 s breekt de ketting en krijg je even later een nieuw maatje.
// - HANGEN: valt je maatje van een rand, dan houdt de ketting hem boven de leegte. Hij klimt zelf omhoog met de springtoets; het maatje
//   boven trekt mee op door te sluipen (dubbel zo snel). Wie op een rand staat wordt er nooit overheen getrokken.
// - Met een oneven aantal krijgt wie overblijft een zwevend ankerblok dat rustig door de map trekt. Ook daaraan kun je hangen.
//   Speel je alleen, dan komt de ramp niet; ben je als enige over, dan stopt hij (24 dec 2026).
//
// Trekken. Elke browser trekt alleen aan de eigen speler: een zachte veer op p.vel (blokken per tick), met demping. De gewone
// botsing van de speler doet de rest, dus je komt nooit in een blok. Het maatje wordt glad gevolgd (KETTING.volg), zodat late of
// onregelmatige posities geen schokken geven: bij 300 ms vertraging trekt hij hooguit iets later. Geen harde grens, want die
// gaat bij vertraging juist trillen.
// Veilig: een trek die je van een rand (dieper dan 3 blokken) of in lava zou brengen vervalt; dan zet je je schrap.
//
// Wie aan wie vastzit, strak, schokken en breken beslist de server: ./server/ketting.js (KETTING). Beeld: js/kettingbeeld.js.
// Nooit samen (golven.js): Wisselen, Weerwolf, Zuivering, Hete aardappel, Tornado, Vleermuizen, Rood licht en Gravity Shift.

import { KETTING, REDEN, lengteOp, maakServer } from './server/ketting.js';

export { KETTING };

export function ketting() {
  return {
    id: 'ketting',
    naam: 'Aan de ketting',
    soort: 'secundair',
    kleur: 'cyaan',
    tekst: 'Blijf bij je maatje!',
    // Zelfde teksten als de DOOD-tabel in disasters.html.
    doodsberichten: ['werd meegesleurd aan de ketting', 'had het verkeerde maatje aan de ketting', 'was de zwakste schakel van de ketting'],

    server: maakServer(),

    start(ctx, s) {
      s.gestart = false; s.t = 0; s.L = s.doelL = KETTING.lengte;
      s.paren = new Map();    // nr -> { nr, a, b, naamA, naamB, t0, L0, strak, hangt, anker }
      s.eigen = null;         // het paar van de eigen speler
      s.doel = null;          // glad gevolgde plek van je maatje (voeten)
      s.afstand = 0;
      s.hang = null;          // { n, zonder, gat } als je zelf aan de ketting hangt
      s.getrokken = -1e9;
      s.beeld = { paren: s.paren, punt: k => punt(ctx, k), ik: null, t: 0 };
      ctx.effecten?.ketting?.(s.beeld);
    },

    ontvang(ctx, s, b) {
      if (!b) return;
      if (b.start) {
        s.gestart = true; s.paren.clear(); s.eigen = null; s.doel = null; s.hang = null;
        if (b.L > 0) s.L = s.doelL = b.L;
        if (b.doel > 0) s.doelL = b.doel;
      } else if (b.L > 0) {
        s.doelL = b.L;
        ctx.hud?.message?.([['AAN DE KETTING! ', 'cyaan'], ['De ketting wordt korter!', 'geel']]);
      }
      if (!s.gestart) return;
      if (Array.isArray(b.p)) for (const q of b.p) nieuwPaar(ctx, s, q);
      for (const [nr, x, y, z] of lijst(b.a, b.aa)) {
        const q = s.paren.get(nr);
        if (!q) continue;
        if (q.anker) Object.assign(q.anker, { nx: x, ny: y, nz: z });
        else q.anker = { x, y, z, px: x, py: y, pz: z, nx: x, ny: y, nz: z };
      }
      if (Array.isArray(b.v)) { const q = s.paren.get(b.v[0]); if (q) { q.L0 = b.v[1]; q.t0 = Math.min(q.t0, s.t); } }
      for (const [nr, strak] of lijst(b.s, b.ss)) { const q = s.paren.get(nr); if (q) q.strak = strak; }
      for (const [nr, wie] of lijst(b.h, b.hh)) hangt(ctx, s, s.paren.get(nr), wie);
      if (Array.isArray(b.k)) schok(ctx, s, b.k);
      if (Array.isArray(b.r)) gered(ctx, s, b.r);
      if (Array.isArray(b.weg)) gebroken(ctx, s, b.weg);
    },

    tick(ctx, s) {
      if (!s.gestart) return;
      s.t++; s.beeld.t = s.t;
      if (s.L > s.doelL) s.L = Math.max(s.doelL, s.L - KETTING.krimp);
      for (const q of s.paren.values()) {
        q.lengte = lengteOp(s.L, q.L0, s.t - q.t0); q.vast = s.t >= q.t0;
        if (q.strak >= 0) q.strak++;
        const a = q.anker;
        if (a) { a.px = a.x; a.py = a.y; a.pz = a.z; a.x += (a.nx - a.x) * 0.15; a.y += (a.ny - a.y) * 0.15; a.z += (a.nz - a.z) * 0.15; }
      }
      const p = ctx.player(), q = s.eigen;
      s.beeld.ik = p && !p.dead ? ctx.ikId?.() : null;
      if (!p || p.dead || !q) { s.hang = null; s.doel = null; return; }
      const m = maatje(ctx, s, q);
      if (!m) { s.hang = null; return; }   // (nog) geen positie van je maatje: niet trekken
      // Glad volgen; een grote sprong (teleport, eerste keer) meteen.
      const d = s.doel;
      if (!d || Math.hypot(m.x - d.x, m.y - d.y, m.z - d.z) > 6) s.doel = { x: m.x, y: m.y, z: m.z };
      else for (const k of ['x', 'y', 'z']) d[k] += (m[k] - d[k]) * KETTING.volg;
      s.doel.sluip = m.sluip; s.doel.vast = !!q.anker;
      s.afstand = Math.hypot(s.doel.x - p.pos.x, s.doel.y - p.pos.y, s.doel.z - p.pos.z);
      if (!q.vast || p.gravityShift && s.afstand < q.lengte) { s.hang = null; return; }
      trek(ctx, s, p, q);
    },

    balk(ctx, s) {
      if (!s.gestart) return null;
      const p = ctx.player(), q = s.eigen;
      if (!p || p.dead) return [['AAN DE KETTING ', 'cyaan']];
      if (!q) return [['KETTING LOS! ', 'cyaan'], ['Zo krijg je een nieuw maatje', 'grijs']];
      const naam = maatNaam(ctx, q), pijl = s.doel ? richting(p, s.doel) : '';
      if (!q.vast) return [['AAN DE KETTING! ', 'cyaan'], [`${naam} ${pijl}`, 'geel'], [` vast over ${Math.ceil((q.t0 - s.t) / 20)}`, 'wit']];
      if (s.hang) return [['JE HANGT! ', 'rood'], ['Houd SPRING ingedrukt om te klimmen', 'geel']];
      if (q.hangt && q.hangt !== ctx.ikId?.()) return [[`${naam} HANGT! `, 'rood'], ['Houd SLUIPEN ingedrukt en trek op', 'geel']];
      const wijs = `${Math.round(s.afstand)}/${Math.round(q.lengte)}`;
      if (q.strak >= 0) {
        const over = Math.ceil((KETTING.schokNa - q.strak) / 20);
        return [['STRAK! ', 'rood'], [`Ga naar ${naam} ${pijl}`, 'geel'], [over > 0 ? ` schok over ${over}` : ' SCHOK!', 'rood']];
      }
      return [['KETTING ', 'cyaan'], [`${naam} ${pijl} `, 'wit'], [wijs, s.afstand > q.lengte * 0.7 ? 'geel' : 'groen']];
    },

    // Een val of de leegte vlak nadat de ketting aan je trok (of terwijl je hing) komt op rekening van de ketting.
    oorzaak(ctx, s, cause) {
      if (cause !== 'val' && cause !== 'void') return null;
      return s?.gestart && s.t - s.getrokken <= KETTING.doodVenster * ctx.tps ? 'ketting' : null;
    },

    stop(ctx, s) {
      ctx.effecten?.ketting?.(null);
      s.gestart = false; s.paren.clear(); s.eigen = s.doel = s.hang = null;
    },
  };
}

// Eén bericht of (voor laatkomers) een lijst ervan.
const lijst = (een, meer) => [...(Array.isArray(een) ? [een] : []), ...(Array.isArray(meer) ? meer : [])];

// De voeten van speler k zoals jij hem ziet, of null.
function punt(ctx, k) {
  if (k === ctx.ikId?.()) { const p = ctx.player(); return p ? p.renderPos() : null; }
  const m = ctx.andere?.positie?.(k);
  return m && !m.geest ? m : null;
}
const maatje = (ctx, s, q) => (q.anker ? q.anker : q.b ? punt(ctx, q.a === ctx.ikId?.() ? q.b : q.a) : null);
const maatNaam = (ctx, q) => (q.a === ctx.ikId?.() ? q.naamB : q.naamA);

function richting(p, m) {
  const dx = m.x - p.pos.x, dz = m.z - p.pos.z, yaw = p.invoer?.yaw || 0;
  if (Math.hypot(dx, dz) < 1.5) return m.y > p.pos.y + 2 ? '▲' : m.y < p.pos.y - 2 ? '▼' : '';
  const a = Math.atan2(Math.cos(yaw) * dx - Math.sin(yaw) * dz, -Math.sin(yaw) * dx - Math.cos(yaw) * dz);
  return '↑↗→↘↓↙←↖'[(Math.round(a / (Math.PI / 4)) + 8) % 8];
}

// ---------- Berichten ----------

function nieuwPaar(ctx, s, [nr, a, b, naamA, naamB, w, L0]) {
  const q = { nr, a, b, naamA, naamB, t0: s.t + w, L0, strak: -1, hangt: '', anker: null, lengte: L0, vast: w <= 0 };
  s.paren.set(nr, q);
  const ik = ctx.ikId?.(), p = ctx.player();
  if (a !== ik && b !== ik) return;
  s.eigen = q; s.doel = null; s.hang = null;
  if (!p || p.dead) return;
  ctx.hud?.title?.([['Je zit vast aan ', 'wit'], [maatNaam(ctx, q), 'geel']], b ? 'Blijf bij elkaar, en red elkaar van een val' : 'Loop mee met het zwevende blok', { fadeIn: 0.2, stay: 2, fadeOut: 0.4 });
}

function gebroken(ctx, s, [nr, reden]) {
  const q = s.paren.get(nr);
  if (!q) return;
  s.paren.delete(nr);
  const van = q.b ? punt(ctx, q.a) : q.anker;
  if (van) ctx.effecten?.vonken?.(van.x, van.y + 1, van.z, 8, 0x7fe8ff);
  if (van) ctx.effecten?.klank?.los('kettingbreuk', van.x, van.y + 1, van.z);
  if (s.eigen !== q) return;
  const naam = maatNaam(ctx, q);
  s.eigen = null; s.doel = null; s.hang = null;
  if (reden === REDEN.nieuw) return;   // meteen een nieuw maatje
  const zin = { [REDEN.dood]: `${naam} is er niet meer`, [REDEN.weg]: `${naam} is weg`, [REDEN.teleport]: 'Te ver uit elkaar', [REDEN.hangt]: 'Te lang gehangen', [REDEN.alleen]: 'Je bent alleen over' }[reden] || 'Te lang strak';
  ctx.melding?.([['De ketting breekt! ', 'cyaan'], [zin, 'wit']], 2);
}

function schok(ctx, s, [nr, ...wie]) {
  const q = s.paren.get(nr), p = ctx.player(), fx = ctx.effecten;
  if (!q) return;
  q.schok = s.t;
  for (const k of wie) { const m = punt(ctx, k); if (m) { fx?.vonken?.(m.x, m.y + 1, m.z, 8, 0xffe14a); fx?.klank?.los('schok', m.x, m.y + 1, m.z); } }
  if (q !== s.eigen || !p || p.dead || !wie.includes(ctx.ikId?.()) || p.health <= KETTING.schokVanaf) return;
  p.damage(KETTING.schade, 'ketting');
}

function hangt(ctx, s, q, wie) {
  if (!q) return;
  q.hangt = wie;
  if (wie && q === s.eigen && wie !== ctx.ikId?.()) ctx.melding?.([[`${maatNaam(ctx, q)} HANGT! `, 'rood'], ['Houd SLUIPEN ingedrukt!', 'geel']], 1.2, 'ui_opdracht');
}

function gered(ctx, s, [nr, wie]) {
  const q = s.paren.get(nr);
  if (!q) return;
  const wieNaam = wie === q.a ? q.naamA : q.naamB, held = wie === q.a ? q.naamB : q.naamA, m = punt(ctx, wie);
  if (m) { ctx.effecten?.vonken?.(m.x, m.y + 1, m.z, 14, 0x8dff8a); ctx.effecten?.ring?.(m.x, m.y + 0.2, m.z, 4, 0.6, 0x8dff8a, 0.7); }
  ctx.hud?.message?.([[held, 'geel'], [' hield ', 'wit'], [wieNaam, 'geel'], [' vast boven de afgrond!', 'wit']]);
  if (q === s.eigen) ctx.melding?.([['GERED! ', 'groen'], [wie === ctx.ikId?.() ? `Bedank ${held}` : `${wieNaam} staat weer`, 'wit']], 2, 'ui_goed');
}

// ---------- Trekken ----------

const vast = (p, x0, y0, z0, x1, y1, z1) => p.boxesIn(x0, y0, z0, x1, y1, z1).some(c => c[4] < 9000);   // zonder de onzichtbare muur
const grondOnder = (p, q, diep) => vast(p, q.x - 0.3, q.y - diep, q.z - 0.3, q.x + 0.3, q.y + 0.05, q.z + 0.3);

// Zou een trek in deze richting je van een rand of in lava brengen?
function onveilig(p, ux, uz) {
  const { x, y, z } = p.pos, lucht = p.onGround ? 0 : 1.3;
  for (const v of [0.45, 0.9]) {
    const px = x + ux * v, pz = z + uz * v;
    if (vast(p, px - 0.05, y + 0.65, pz - 0.05, px + 0.05, y + 1.7, pz + 0.05)) return false;   // een muur: daar stop je vanzelf
    if (p.vloeistof(Math.floor(px), Math.floor(y - 0.5), Math.floor(pz)) & 2) return true;
    if (!vast(p, px - 0.05, y - 3.2 - lucht, pz - 0.05, px + 0.05, y + 0.65, pz + 0.05)) return true;
  }
  return false;
}

function trek(ctx, s, p, q) {
  const K = KETTING, m = s.doel, v = p.vel, pos = p.pos;
  const dx = m.x - pos.x, dy = m.y - pos.y, dz = m.z - pos.z, d = Math.hypot(dx, dy, dz) || 1, h = Math.hypot(dx, dz);
  const los = !p.onGround && !p.onLadder && !p.inLiquid && !p.gravityShift;
  // Aan de ketting hangen: niets onder je, en je maatje staat hoger en stevig.
  if (los && dy > (s.hang ? -1.2 : 0.9) && (s.hang || d > q.lengte) && !grondOnder(p, pos, s.hang ? 0.6 : K.diep)) {
    const steun = m.vast || grondOnder(p, m, 1.7);
    if (steun && !s.hang) s.hang = { n: 0, zonder: 0, gat: null };
    if (s.hang && (steun || ++s.hang.zonder < 10)) { if (steun) s.hang.zonder = 0; hang(ctx, s, p, m, dx, dy, dz, h); return; }
  }
  s.hang = null;
  const over = d - q.lengte;
  if (over <= 0) return;
  const ux = dx / d, uy = dy / d, uz = dz / d;
  if (p.onGround) {
    if (h < 0.5) return;
    const hx = dx / h, hz = dz / h;
    if (onveilig(p, hx, hz)) return;
    const k = Math.min(K.trekGrondMax, over * K.trekGrond) * (p.sneaking ? K.schrap : 1);
    v.x += hx * k; v.z += hz * k;
    s.getrokken = s.t;
    // Tegen een opstapje aan getrokken: een sprongetje, anders blijf je achter elk blok haken.
    if (over > 1.5 && p.pushing && !p.sneaking && !p.springenUit) v.y = Math.max(v.y, 0.42);
    return;
  }
  // In de lucht, op een ladder of in het water: de snelheid van je maatje af dempen en een zachte trek.
  const uit = -(v.x * ux + v.y * uy + v.z * uz), rem = uit > 0 ? uit * Math.min(K.rem, over * 0.3) : 0, k = Math.min(K.trekLuchtMax, over * K.trekLucht) + rem;
  const zij = h > 0.3 && !p.gravityShift && onveilig(p, dx / h, dz / h) ? 0 : 1;
  v.x += ux * k * zij; v.z += uz * k * zij; v.y += uy * k;
  s.getrokken = s.t;
}

// Kun je hier recht omhoog tot boven de vloer van je maatje?
const kolomVrij = (p, x, z, y1) => !vast(p, x - 0.31, p.pos.y + 0.05, z - 0.31, x + 0.31, y1, z + 0.31);

// De dichtstbijzijnde plek opzij waar je wel recht omhoog kunt (met een vrije weg erheen), of null.
function zoekGat(p, m) {
  const { x, y, z } = p.pos, y1 = m.y + 2;
  let beste = null, kost = Infinity;
  for (let k = 0; k < 16; k++) {
    const a = k * Math.PI / 8, ca = Math.cos(a), sa = Math.sin(a);
    for (let r = 0.5; r <= 12; r += 0.5) {
      const xx = x + ca * r, zz = z + sa * r, c = r + 0.3 * Math.hypot(m.x - xx, m.z - zz);
      if (vast(p, xx - 0.31, y + 0.05, zz - 0.31, xx + 0.31, y + 1.75, zz + 0.31)) break;
      if (!kolomVrij(p, xx, zz, y1)) continue;
      if (c < kost) { kost = c; beste = { x: xx, z: zz }; }
      break;
    }
  }
  return beste;
}

// De ketting draagt je: rustig hangen, en omhoog als jij of je maatje eraan trekt. Hangt er iets boven je (de rand waar je maatje
// op staat), dan eerst een stukje opzij. Boven zijn vloer zwaai je naar hem toe.
function hang(ctx, s, p, m, dx, dy, dz, h) {
  const K = KETTING, v = p.vel, g = s.hang;
  p.fallDistance = 0; s.getrokken = s.t;
  const boven = dy < -0.15, klim = (p.invoer?.jump ? K.klim : 0) + (m.sluip || m.vast ? K.klim : 0);
  let doel = boven ? (0.4 + dy) * 0.2 : Math.min(klim, (0.5 + dy) * 0.25);   // rustig over de rand, niet erlangs schieten
  if (klim && !boven && g.n++ % 8 === 0) g.gat = kolomVrij(p, p.pos.x, p.pos.z, m.y + 2) ? g.gat && { x: p.pos.x, z: p.pos.z } : zoekGat(p, m);
  if (g.gat && !boven) {
    const gx = g.gat.x - p.pos.x, gz = g.gat.z - p.pos.z, l = Math.hypot(gx, gz);
    if (l > 0.15) { v.x += gx / l * Math.min(0.03, l * 0.05); v.z += gz / l * Math.min(0.03, l * 0.05); }
    if (l < 1) { v.x *= 0.7; v.z *= 0.7; }
    if (p.sweep(p.aabb(), 0, 0.3, 0).dy < 0.05) doel = 0;
  } else if (boven && h > 0.6) { v.x += dx / h * 0.03; v.z += dz / h * 0.03; }
  else if (!boven) { v.x *= 0.92; v.z *= 0.92; }   // uitzwaaien
  v.y += (doel - v.y - 0.08) * K.rem + 0.08;   // + 0,08: de zwaartekracht van deze tick
}
