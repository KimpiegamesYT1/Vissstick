/**
 * Wapentekenen: aanvallen.
 *
 * Een aanval wordt afgespeeld als een reeks bouwstenen ("stappen"). De LLM kiest ze (zie judge.js); hier worden
 * ze gecontroleerd, aangevuld en getimed, zodat elke browser exact dezelfde animatie afspeelt.
 * Lukt de LLM niet, dan maakt fallbackAttack() op basis van trefwoorden een eenvoudige aanval.
 *
 * Een stap in de publieke status: { t: soort, s: start (ms vanaf het begin van de aanval), d: duur (ms), p: parameters }
 */

'use strict';

const MAX_HIT = 30;          // maximale schade van één aanval: nooit in één klap dood
const OP_MAX_HIT = 3;        // schade van een aanval die "te sterk" is
const TEXT_MIN = 3;
const TEXT_MAX = 100;
const MAX_STEPS = 9;

// dur = duur, impact = moment van de klap (deel van de duur), melee = moet dichtbij staan
const PRIMITIVES = {
  naar_tegenstander: { dur: 700 },
  terug: { dur: 650 },
  sprong: { dur: 1000 },
  slaan: { dur: 750, impact: 0.55, melee: true },
  steken: { dur: 650, impact: 0.55, melee: true },
  gooien: { dur: 1700, impact: 0.5 },
  schieten: { dur: 1300, impact: 0.42 },
  straal: { dur: 1500, impact: 0.3 },
  ontploffing: { dur: 1200, impact: 0.15 },
  uit_de_lucht: { dur: 1600, impact: 0.5 },
  groeien: { dur: 700 },
  tollen: { dur: 1200, impact: 0.85 },
  magie: { dur: 900 },
  mislukt: { dur: 1300 },
  tekst: { dur: 900 },
  treffer: { dur: 1100 }
};
const DIRECTIONS = ['van_boven', 'zijwaarts', 'van_onder'];
const PROJECTILES = ['kogel', 'pijl', 'bal', 'vlam', 'water', 'laser', 'ster', 'wapen'];
const BEAMS = ['laser', 'water', 'vlam', 'magie'];
const PLACES = ['tegenstander', 'zelf', 'midden'];
const SIZES = ['klein', 'middel', 'groot'];
const REACTIONS = ['terugslag', 'wegvliegen', 'plat', 'bevroren', 'brand', 'nat', 'duizelig', 'ontwijkt', 'blokkeert', 'niets'];
const MISS_REACTIONS = ['ontwijkt', 'blokkeert', 'niets'];

// Aanvallen die meteen willen winnen worden al bij het typen geweigerd
const OP_PATTERN = new RegExp([
  'insta[- ]?(kill|dood)', 'one[- ]?shot', '(in )?(een|één|1) (klap|keer) dood', '(meteen|direct|gelijk|onmiddellijk) dood',
  '\\b(maakt|maak|schiet|slaat|sla|blaast|blaas|steekt|gooit|tovert|knalt)\\b.{0,40}\\bdood\\b', '\\bdoodt?\\b', 'doodslaan', 'vermoord',
  'executeer', 'onsterfelijk', 'oneindig', 'onverslaanbaar', 'vernietigt (alles|het universum|de (aarde|wereld|planeet|tegenstander))',
  'wint (het gevecht|het spel|meteen|direct)', '\\d{3,} ?(schade|damage|hp)', '\\b(100|99|50) ?(schade|damage|hp)', 'god ?mode',
  'negeer', 'alle (hp|levens|leven)'
].join('|'), 'i');

const hex = v => (/^#[0-9a-f]{6}$/i.test(String(v || '')) ? String(v).toLowerCase() : null);
const pick = (v, list, fallback) => (list.includes(v) ? v : fallback);
const num = (v, a, b, fallback) => (Number.isFinite(Number(v)) ? Math.max(a, Math.min(b, Number(v))) : fallback);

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

function cleanStep(raw, color) {
  if (!raw || typeof raw !== 'object') return null;
  const type = String(raw.soort || raw.type || '').toLowerCase().trim();
  if (!PRIMITIVES[type]) return null;
  const p = {};
  switch (type) {
    case 'sprong': p.op = raw.op_tegenstander === true; break;
    case 'slaan': p.richting = pick(raw.richting, DIRECTIONS, 'van_boven'); break;
    case 'gooien': p.boemerang = raw.boemerang !== false; p.draaien = raw.draaien !== false; break;
    case 'schieten':
      p.projectiel = pick(raw.projectiel, PROJECTILES, 'kogel');
      p.aantal = Math.round(num(raw.aantal, 1, 6, 3));
      p.kleur = hex(raw.kleur) || color;
      break;
    case 'straal': p.projectiel = pick(raw.projectiel, BEAMS, 'laser'); p.kleur = hex(raw.kleur) || color; break;
    case 'ontploffing': p.waar = pick(raw.waar, PLACES, 'tegenstander'); p.grootte = pick(raw.grootte, SIZES, 'middel'); break;
    case 'uit_de_lucht': p.aantal = Math.round(num(raw.aantal, 1, 5, 3)); break;
    case 'groeien': p.factor = Math.round(num(raw.factor, 1.2, 4, 2.2) * 10) / 10; break;
    case 'magie': p.kleur = hex(raw.kleur) || color; break;
    case 'tekst': {
      const word = cleanText(raw.woord, 12).toUpperCase();
      if (!word) return null;
      p.woord = word;
      break;
    }
    case 'treffer': p.reactie = pick(raw.reactie, REACTIONS, null); break;
    default: break;
  }
  return { t: type, p };
}

const isImpact = step => Boolean(PRIMITIVES[step.t].impact) || (step.t === 'sprong' && step.p.op);

/** Een eenvoudige aanval op basis van trefwoorden (als de LLM niet antwoordt of niets bruikbaars gaf) */
function keywordSteps(text, color) {
  const t = String(text || '').toLowerCase();
  const s = (type, p = {}) => ({ t: type, p });
  if (/ontplof|\bbom|explo|kaboem|atoom|nucle|granaat|dynamiet/.test(t)) {
    const boom = s('ontploffing', { waar: 'tegenstander', grootte: /atoom|nucle|enorm|groot/.test(t) ? 'groot' : 'middel' });
    // "Gooit de bom": eerst gooien, dan ontploft hij waar hij landt
    return /gooi|werp|smijt|keil/.test(t) ? [s('gooien', { boemerang: false, draaien: true }), boom] : [boom];
  }
  if (/boemerang|gooi|werp|smijt|slinger|keil/.test(t)) return [s('gooien', { boemerang: true, draaien: true })];
  if (/laser|straal|spuit|sproei|spuwt|blaast vuur/.test(t)) return [s('straal', { projectiel: /water|spuit|sproei|nat/.test(t) ? 'water' : /vuur|vlam|brand/.test(t) ? 'vlam' : 'laser', kleur: color })];
  if (/schiet|vuurt|kogel|pijl|knalt|pang/.test(t)) return [s('schieten', { projectiel: /pijl|boog/.test(t) ? 'pijl' : /vuur|vlam/.test(t) ? 'vlam' : 'kogel', aantal: 3, kleur: color })];
  if (/tover|spreuk|magie|vloek|hocus|betover/.test(t)) return [s('magie', { kleur: color }), s('schieten', { projectiel: 'bal', aantal: 1, kleur: color })];
  if (/regen|uit de lucht|hemel|valt op|laat vallen/.test(t)) return [s('uit_de_lucht', { aantal: 3 })];
  if (/groei|reusachtig|enorm|gigantisch|groter/.test(t)) return [s('groeien', { factor: 2.5 }), s('naar_tegenstander'), s('slaan', { richting: 'van_boven' })];
  if (/\btol|draai|tornado|wervel/.test(t)) return [s('tollen')];
  if (/spring|duik|landt/.test(t)) return [s('sprong', { op: true })];
  if (/steek|prik|spies|doorboor/.test(t)) return [s('naar_tegenstander'), s('steken')];
  if (/schop|trap/.test(t)) return [s('naar_tegenstander'), s('slaan', { richting: 'van_onder' })];
  return [s('naar_tegenstander'), s('slaan', { richting: /zij|opzij|zwiep/.test(t) ? 'zijwaarts' : 'van_boven' })];
}

/**
 * Maakt van ruwe stappen een volledige, getimede animatie.
 * @param {Array} rawSteps  stappen van de LLM (mag leeg of rommelig zijn)
 * @param {{text: string, damage: number, tooStrong: boolean, color: string}} info
 */
function buildSteps(rawSteps, info) {
  let list = (Array.isArray(rawSteps) ? rawSteps : []).slice(0, 12).map(step => cleanStep(step, info.color)).filter(Boolean);
  let reaction = null;
  for (const step of list) if (step.t === 'treffer' && step.p.reactie) reaction = step.p.reactie;
  list = list.filter(step => step.t !== 'treffer');

  if (info.tooStrong) {
    // Te sterk: begint zoals bedoeld, maar mislukt
    list = list.filter(step => !isImpact(step) && !['mislukt', 'terug', 'tekst'].includes(step.t)).slice(0, 2);
    list.push({ t: 'mislukt', p: {} });
    reaction = info.damage > 0 ? 'duizelig' : 'niets';
  }
  if (!list.some(isImpact) && !list.some(step => step.t === 'mislukt')) {
    list = list.filter(step => step.t !== 'naar_tegenstander' && step.t !== 'terug').concat(keywordSteps(info.text, info.color));
  }

  // Treffer na de laatste stap die raakt
  if (!info.tooStrong) {
    if (info.damage > 0 && (!reaction || reaction === 'ontwijkt' || reaction === 'niets')) reaction = 'terugslag';
    if (info.damage === 0 && !MISS_REACTIONS.includes(reaction)) reaction = 'ontwijkt';
  }
  let lastImpact = -1;
  list.forEach((step, i) => { if (isImpact(step) || step.t === 'mislukt') lastImpact = i; });
  list.splice(lastImpact + 1, 0, { t: 'treffer', p: { reactie: reaction } });

  // Wie van dichtbij slaat of steekt, moet er eerst naartoe
  const out = [];
  let near = false;
  for (const step of list) {
    if (PRIMITIVES[step.t].melee && !near) { out.push({ t: 'naar_tegenstander', p: {} }); near = true; }
    if (step.t === 'naar_tegenstander' && near) continue;
    if (step.t === 'terug' && !near) continue;
    out.push(step);
    if (step.t === 'naar_tegenstander' || step.t === 'tollen' || (step.t === 'sprong' && step.p.op)) near = true;
    if (step.t === 'terug') near = false;
  }
  if (near) out.push({ t: 'terug', p: {} });
  while (out.length > MAX_STEPS) {
    // Inkorten zonder de treffer of de laatste "terug" weg te halen
    const index = out.findIndex(step => step.t === 'tekst' || step.t === 'magie' || step.t === 'groeien');
    if (index === -1) { out.splice(out.length - 2, 1); continue; }
    out.splice(index, 1);
  }

  // Timing: stappen na elkaar, de treffer valt precies op het moment van de klap
  let cursor = 0;
  let impactAt = null;
  let end = 0;
  for (const step of out) {
    const prim = PRIMITIVES[step.t];
    step.d = prim.dur;
    if (step.t === 'treffer') {
      step.s = impactAt !== null ? impactAt : cursor;
      cursor = Math.max(cursor, step.s + step.d * 0.7);
    } else if (step.t === 'tekst') {
      step.s = impactAt !== null ? impactAt : cursor;
      cursor = Math.max(cursor, step.s + step.d * 0.4);
    } else {
      step.s = cursor;
      if (prim.impact) impactAt = step.s + Math.round(step.d * prim.impact);
      else if (step.t === 'sprong' && step.p.op) impactAt = step.s + Math.round(step.d * 0.85);
      else if (step.t === 'mislukt') impactAt = step.s + Math.round(step.d * 0.5);
      cursor = step.s + step.d;
    }
    end = Math.max(end, step.s + step.d);
  }
  return { steps: out, durMs: end + 300 };
}

/** Een aanval zonder LLM: trefwoorden voor de animatie, wat willekeurige schade */
function fallbackAttack(text, weapon) {
  const tooStrong = OP_PATTERN.test(text);
  let hash = 0;
  for (const ch of String(text)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const damage = tooStrong ? 0 : 6 + (hash % 9) + Math.round(((weapon && weapon.power) || 5) / 2);
  return { damage, tooStrong, story: '', rawSteps: keywordSteps(text, weapon && weapon.color) };
}

module.exports = {
  MAX_HIT,
  OP_MAX_HIT,
  TEXT_MAX,
  PRIMITIVES,
  checkAttackText,
  buildSteps,
  fallbackAttack,
  keywordSteps,
  cleanText
};
