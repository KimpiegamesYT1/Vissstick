/**
 * Wapentekenen: aanvallen.
 *
 * De LLM animeert elke aanval zelf (zie judge.js): hij beschrijft per moment hoe beide stickmannetjes staan en tekent
 * eigen vormen (cirkels, vrije vormen, lijnen, tekst, kopieën van het getekende wapen) met hun eigen banen, kleuren
 * en groottes, plus deeltjes, schudden, flitsen en geluiden. Er zijn geen vaste aanvallen: alles komt uit de LLM.
 *
 * Hier wordt dat antwoord alleen gecontroleerd en begrensd (het is pure data, de browser tekent het alleen),
 * en omgezet naar een compacte vorm waarin elke sleutel alle waarden heeft. Zo speelt elke browser exact
 * dezelfde animatie af.
 *
 * Coördinaten (zoals de LLM ze ziet): het veld is 1000 breed, x = 0 links. y = hoogte boven de grond (0 = grond,
 * omhoog is positief). De aanvaller staat ALTIJD links op x = 280 en kijkt naar rechts, de verdediger staat op
 * x = 720. Valt de rechter speler aan, dan spiegelt de browser alles.
 */

'use strict';

const MAX_HIT = 30;          // maximale schade van één aanval: nooit in één klap dood
const OP_MAX_HIT = 3;        // schade van een aanval die "te sterk" is
const TEXT_MIN = 3;
const TEXT_MAX = 100;
const MAX_ANIM_BYTES = 26000;

const HOME = { a: 280, d: 720 };
const L = {
  durMin: 600, durMax: 7000, keys: 40, objects: 40, objectKeys: 40, points: 60, bursts: 12, particles: 80,
  totalParticles: 500, shakes: 10, flashes: 8, sounds: 16, text: 24
};
const EASES = ['lineair', 'in', 'uit', 'inuit', 'stuiter', 'veer', 'stap'];
const SHAPES = ['wapen', 'cirkel', 'ovaal', 'rechthoek', 'lijn', 'vorm', 'ster', 'tekst'];
const SHAPE_ALIASES = {
  weapon: 'wapen', circle: 'cirkel', ellipse: 'ovaal', oval: 'ovaal', rect: 'rechthoek', rectangle: 'rechthoek', box: 'rechthoek',
  line: 'lijn', polygon: 'vorm', path: 'vorm', pad: 'vorm', veelhoek: 'vorm', shape: 'vorm', star: 'ster', text: 'tekst'
};
const ANCHORS = ['hand', 'hand_verdediger', 'aanvaller', 'verdediger'];
const PART_SHAPES = ['cirkel', 'ster', 'vierkant', 'streep', 'druppel'];
const WAVES = ['sinus', 'blok', 'zaag', 'driehoek', 'ruis'];

// Aanvallen die meteen willen winnen worden al bij het typen geweigerd
const OP_PATTERN = new RegExp([
  'insta[- ]?(kill|dood)', 'one[- ]?shot', '(in )?(een|één|1) (klap|keer) dood', '(meteen|direct|gelijk|onmiddellijk) dood',
  '\\b(maakt|maak|schiet|slaat|sla|blaast|blaas|steekt|gooit|tovert|knalt)\\b.{0,40}\\bdood\\b', '\\bdoodt?\\b', 'doodslaan', 'vermoord',
  'executeer', 'onsterfelijk', 'oneindig', 'onverslaanbaar', 'vernietigt (alles|het universum|de (aarde|wereld|planeet|tegenstander))',
  'wint (het gevecht|het spel|meteen|direct)', '\\d{3,} ?(schade|damage|hp)', '\\b(100|99|50) ?(schade|damage|hp)', 'god ?mode',
  'negeer', 'alle (hp|levens|leven)'
].join('|'), 'i');

const hex = v => (/^#[0-9a-f]{6}$/i.test(String(v || '').trim()) ? String(v).trim().toLowerCase() : null);
const num = (v, a, b, fallback) => (v !== null && v !== '' && Number.isFinite(Number(v)) ? Math.max(a, Math.min(b, Number(v))) : fallback);
const round1 = v => Math.round(v * 10) / 10;
const bool = v => v === true || v === 1 || v === 'true' || v === 'ja';
const arr = v => (Array.isArray(v) ? v : []);

function cleanText(value, max) {
  return String(value || '')
    .replace(/[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** Controle van een getypte aanval. @returns {{ok: true, text} | {ok: false, message}} */
function checkAttackText(input) {
  const text = cleanText(input, TEXT_MAX);
  if (text.length < TEXT_MIN) return { ok: false, message: 'Typ wat je stickmannetje doet.' };
  if (OP_PATTERN.test(text)) return { ok: false, message: 'Te OP! Iemand in één keer uitschakelen mag niet. Houd het normaal.' };
  return { ok: true, text };
}

const ease = v => {
  const e = String(v || '').toLowerCase();
  if (EASES.includes(e)) return e;
  return { linear: 'lineair', 'in-out': 'inuit', inout: 'inuit', 'ease-in': 'in', 'ease-out': 'uit', out: 'uit', bounce: 'stuiter', spring: 'veer', back: 'veer', step: 'stap' }[e] || 'inuit';
};

/**
 * Zet een lijst sleutels om naar sleutels met alle waarden (de vorige waarde loopt door), gesorteerd op tijd.
 * @param {object[]} raw     sleutels van de LLM
 * @param {object} fields    { llmNaam: [korteNaam, parser] }
 * @param {object} base      beginwaarden
 * @param {number} dur
 * @param {boolean} fromZero voeg een sleutel op t = 0 toe met de beginwaarden als de eerste later begint
 */
function denseKeys(raw, fields, base, dur, fromZero) {
  const list = arr(raw).slice(0, L.keys * 2)
    .filter(k => k && typeof k === 'object')
    .map((k, i) => ({ k, i, t: Math.round(num(k.t, 0, dur, 0)) }))
    .sort((p, q) => p.t - q.t || p.i - q.i)
    .slice(0, L.keys);
  if (!list.length) return [];
  const out = [];
  let prev = { ...base };
  if (fromZero && list[0].t > 0) out.push({ t: 0, ...prev, e: 'inuit' });
  for (const { k, t } of list) {
    const next = { ...prev };
    for (const [name, [short, parse]] of Object.entries(fields)) {
      if (k[name] === undefined) continue;
      const value = parse(k[name], prev[short]);
      if (value !== undefined && value !== null) next[short] = value;
    }
    prev = next;
    out.push({ t, ...next, e: ease(k.ease) });
  }
  return out;
}

const n = (a, b) => (v, prev) => { const x = num(v, a, b, prev); return x === prev ? prev : round1(x); };
const color = v => hex(v);
const flag = v => (bool(v) ? 1 : 0);

const ACTOR_FIELDS = {
  x: ['x', n(-300, 1300)],
  y: ['y', n(-200, 900)],
  draai: ['r', n(-7200, 7200)],
  breed: ['sx', n(0.05, 5)],
  hoog: ['sy', n(0.05, 5)],
  arm: ['a', n(-1080, 1080)],
  arm2: ['a2', n(-1080, 1080)],
  wapen_draai: ['wr', n(-7200, 7200)],
  wapen_schaal: ['ws', n(0, 6)],
  wapen: ['w', flag],
  lopen: ['wk', flag],
  kleur: ['c', color],
  kleur_sterkte: ['ca', n(0, 1)],
  zicht: ['o', n(0, 1)]
};
const actorBase = x => ({ x, y: 0, r: 0, sx: 1, sy: 1, a: -35, a2: 110, wr: 0, ws: 1, w: 1, wk: 0, c: '#ffffff', ca: 0, o: 1 });

const OBJECT_FIELDS = {
  x: ['x', n(-2000, 3000)],
  y: ['y', n(-2000, 3000)],
  draai: ['rot', n(-36000, 36000)],
  schaal: ['s', n(0, 30)],
  breed: ['w', n(0, 3000)],
  hoog: ['h', n(0, 3000)],
  straal: ['rad', n(0, 2000)],
  x2: ['x2', n(-2000, 3000)],
  y2: ['y2', n(-2000, 3000)],
  zicht: ['o', n(0, 1)],
  vul: ['f', color],
  lijn: ['k', color],
  dikte: ['lw', n(0, 60)]
};

function cleanObject(raw, dur) {
  if (!raw || typeof raw !== 'object') return null;
  let shape = String(raw.vorm || raw.type || '').toLowerCase().trim();
  shape = SHAPE_ALIASES[shape] || shape;
  if (!SHAPES.includes(shape)) return null;
  const at = ANCHORS.includes(raw.aan) ? raw.aan : null;
  const style = {
    f: hex(raw.vul) || (shape === 'lijn' ? null : '#ff7a59'),
    k: hex(raw.lijn) || '#16181b',
    lw: round1(num(raw.dikte, 0, 60, shape === 'lijn' ? 6 : 3))
  };
  const base = { x: at ? 0 : 500, y: at ? 0 : 100, rot: 0, s: 1, w: 80, h: 40, rad: 30, o: 1, ...style };
  const keys = denseKeys(raw.sleutels || raw.keys, OBJECT_FIELDS, base, dur, false).slice(0, L.objectKeys);
  if (!keys.length) return null;
  // Een lijn zonder eindpunt: 80 naar rechts
  for (const k of keys) {
    if (k.x2 === undefined) k.x2 = k.x + 80;
    if (k.y2 === undefined) k.y2 = k.y;
  }
  const obj = { v: shape, keys };
  if (at) obj.at = at;
  if (bool(raw.achter)) obj.back = 1;
  const trail = Math.round(num(raw.spoor, 0, 8, 0));
  if (trail) obj.trail = trail;
  const glow = hex(raw.gloed);
  if (glow) obj.glow = glow;
  if (shape === 'wapen') obj.of = raw.van === 'verdediger' ? 'd' : 'a';
  if (shape === 'tekst') {
    obj.text = cleanText(raw.tekst, L.text);
    if (!obj.text) return null;
  }
  if (shape === 'ster') obj.pts = Math.round(num(raw.punten, 3, 16, 5));
  if (shape === 'vorm') {
    const pts = arr(raw.punten).slice(0, L.points)
      .filter(p => Array.isArray(p) && p.length >= 2 && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1])))
      .map(p => [round1(num(p[0], -2000, 2000, 0)), round1(num(p[1], -2000, 2000, 0))]);
    if (pts.length < 2) return null;
    obj.pts = pts;
    obj.closed = raw.dicht === false ? 0 : 1;
  }
  return obj;
}

function cleanBurst(raw, dur) {
  if (!raw || typeof raw !== 'object') return null;
  const colors = arr(raw.kleuren).map(hex).filter(Boolean).slice(0, 6);
  const burst = {
    t: Math.round(num(raw.t, 0, dur, 0)),
    x: round1(num(raw.x, -2000, 3000, 0)),
    y: round1(num(raw.y, -2000, 3000, 0)),
    n: Math.round(num(raw.aantal, 1, L.particles, 20)),
    c: colors.length ? colors : ['#f7d33b'],
    sp: Math.round(num(raw.snelheid, 0, 2500, 300)),
    dir: round1(num(raw.richting, -720, 720, 0)),
    spr: round1(num(raw.spreiding, 0, 360, 360)),
    g: Math.round(num(raw.zwaartekracht, -4000, 4000, 400)),
    life: Math.round(num(raw.leven, 80, 3000, 700)),
    size: round1(num(raw.grootte, 1, 60, 7)),
    v: PART_SHAPES.includes(raw.vorm) ? raw.vorm : 'cirkel'
  };
  if (ANCHORS.includes(raw.aan)) burst.at = raw.aan;
  return burst;
}

/**
 * Controleert de animatie van de LLM.
 * @returns {{anim: object, durMs: number, hitAt: number} | null}  null = onbruikbaar
 */
function cleanAnimation(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const dur = Math.round(num(raw.duur, L.durMin, L.durMax, 2500));
  const anim = { dur };
  const a = denseKeys(raw.aanvaller, ACTOR_FIELDS, actorBase(HOME.a), dur, true);
  const d = denseKeys(raw.verdediger, ACTOR_FIELDS, actorBase(HOME.d), dur, true);
  if (a.length) anim.a = a;
  if (d.length) anim.d = d;
  anim.obj = arr(raw.objecten).slice(0, L.objects).map(o => cleanObject(o, dur)).filter(Boolean);
  let particles = 0;
  anim.burst = arr(raw.deeltjes).slice(0, L.bursts).map(b => cleanBurst(b, dur)).filter(b => {
    if (!b || particles + b.n > L.totalParticles) return false;
    particles += b.n;
    return true;
  });
  anim.shake = arr(raw.schudden).slice(0, L.shakes).filter(s => s && typeof s === 'object')
    .map(s => ({ t: Math.round(num(s.t, 0, dur, 0)), d: Math.round(num(s.duur, 30, 3000, 300)), s: round1(num(s.kracht, 0, 40, 8)) }));
  anim.flash = arr(raw.flitsen).slice(0, L.flashes).filter(f => f && typeof f === 'object')
    .map(f => ({ t: Math.round(num(f.t, 0, dur, 0)), d: Math.round(num(f.duur, 30, 2000, 250)), c: hex(f.kleur) || '#ffffff', o: round1(num(f.sterkte, 0, 1, 0.8)) }));
  anim.snd = arr(raw.geluiden).slice(0, L.sounds).filter(s => s && typeof s === 'object')
    .map(s => ({
      t: Math.round(num(s.t, 0, dur, 0)),
      f0: Math.round(num(s.van, 20, 8000, 400)),
      f1: Math.round(num(s.naar, 20, 8000, num(s.van, 20, 8000, 400))),
      d: Math.round(num(s.duur, 20, 3000, 250)),
      wave: WAVES.includes(s.golf) ? s.golf : 'sinus',
      nz: round1(num(s.ruis, 0, 1, 0)),
      vol: round1(num(s.volume, 0, 0.7, 0.4))
    }));

  // Zonder bewegende stickmannetjes en zonder vormen is er niets te zien
  if ((a.length + d.length) < 2 && anim.obj.length < 1) return null;

  // Te groot: eerst vormen, dan deeltjes laten vallen
  while (JSON.stringify(anim).length > MAX_ANIM_BYTES && (anim.obj.length || anim.burst.length)) {
    if (anim.obj.length) anim.obj.pop(); else anim.burst.pop();
  }
  const hitAt = Math.round(num(raw.raak, 0, dur, dur * 0.5));
  return { anim, durMs: dur, hitAt };
}

// =====================================================
// EENVOUDIGE SCHEIDSRECHTER (als de LLM niet werkt)
// Maakt een simpele animatie in hetzelfde formaat. Alleen een noodoplossing.
// =====================================================
function fallbackAttack(text, weapon) {
  const tooStrong = OP_PATTERN.test(text);
  let h = 0;
  for (const ch of String(text)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const damage = tooStrong ? 0 : 6 + (h % 9) + Math.round(((weapon && weapon.power) || 5) / 2);
  const col = (weapon && weapon.color) || '#f7d33b';
  const t = String(text).toLowerCase();
  const hitSound = { t: 0, van: 200, naar: 60, duur: 220, golf: 'sinus', ruis: 0.6, volume: 0.6 };
  let anim;
  if (/gooi|werp|smijt|keil|boemerang/.test(t)) {
    anim = {
      duur: 2100, raak: 850,
      aanvaller: [{ t: 0 }, { t: 250, arm: -150, ease: 'uit' }, { t: 350, arm: 10, wapen: false, ease: 'in' }, { t: 700, arm: -35 }, { t: 1750, wapen: true }],
      verdediger: [{ t: 850 }, { t: 1000, x: 780, draai: 18, kleur: '#ef3b2c', kleur_sterkte: 0.5, ease: 'uit' }, { t: 1500, x: 720, draai: 0, kleur_sterkte: 0 }],
      objecten: [{ vorm: 'wapen', van: 'aanvaller', spoor: 4, sleutels: [{ t: 350, x: 340, y: 150, draai: 0 }, { t: 850, x: 700, y: 120, draai: 1080, ease: 'uit' }, { t: 1250, x: 600, y: 300, draai: 1600 }, { t: 1750, x: 335, y: 120, draai: 2160, ease: 'in' }] }],
      deeltjes: [{ t: 850, x: 705, y: 120, aantal: 16, kleuren: [col, '#ffffff'], snelheid: 320, leven: 600, vorm: 'ster' }],
      schudden: [{ t: 850, duur: 250, kracht: 7 }],
      geluiden: [{ t: 350, van: 300, naar: 900, duur: 350, golf: 'ruis', volume: 0.3 }, { ...hitSound, t: 850 }]
    };
  } else {
    anim = {
      duur: 2300, raak: 1000,
      aanvaller: [{ t: 0 }, { t: 600, x: 545, lopen: true, ease: 'inuit' }, { t: 650, lopen: false }, { t: 850, arm: -150, wapen_draai: -30, ease: 'uit' }, { t: 1000, arm: 40, wapen_draai: 40, ease: 'in' }, { t: 1300, arm: -35, wapen_draai: 0 }, { t: 1950, x: 280, lopen: true }, { t: 2000, lopen: false }],
      verdediger: [{ t: 1000 }, { t: 1150, x: 770, draai: 15, kleur: '#ef3b2c', kleur_sterkte: 0.5, ease: 'uit' }, { t: 1700, x: 720, draai: 0, kleur_sterkte: 0 }],
      deeltjes: [{ t: 1000, x: 690, y: 130, aantal: 14, kleuren: [col, '#ffffff'], snelheid: 300, leven: 500, vorm: 'ster' }],
      schudden: [{ t: 1000, duur: 220, kracht: 6 }],
      geluiden: [{ t: 850, van: 600, naar: 2400, duur: 200, golf: 'ruis', volume: 0.3 }, { ...hitSound, t: 1000 }]
    };
  }
  return { damage, tooStrong, story: '', anim };
}

module.exports = {
  MAX_HIT,
  OP_MAX_HIT,
  TEXT_MAX,
  HOME,
  checkAttackText,
  cleanAnimation,
  fallbackAttack,
  cleanText
};
