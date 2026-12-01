/**
 * Wie is JSON - personages (zelf getekende SVG).
 *
 * Iedereen wordt van voren getekend met de voeten op (0, 0), ongeveer 40 eenheden hoog.
 * JSON heeft een vaste outfit:
 *   - gele vissershoed (met donkere band)
 *   - turquoise jas met een witte { } op de borst
 *   - paarse broek, witte sneakers
 *   - ronde zwarte bril
 * De rest van de menigte gebruikt dezelfde kleuren los van elkaar, en er lopen altijd een paar
 * "nep-JSONs" rond die op één of twee punten verschillen. Zo valt hij op als je weet waar je op let,
 * maar blendt hij weg als je alleen naar één kleur zoekt.
 *
 * De Appelman is een wandelende appel: rood, rond, met een steeltje en een blaadje.
 */

'use strict';

// =====================================================
// WILLEKEUR (vaste seed, zodat een bord altijd hetzelfde wordt opgebouwd)
// =====================================================
function rng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const r = {
    next,
    range: (lo, hi) => lo + (hi - lo) * next(),
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: list => list[Math.floor(next() * list.length)],
    chance: p => next() < p,
    shuffle(list) {
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
      }
      return list;
    },
    weighted(entries) {
      let total = 0;
      for (const [, w] of entries) total += w;
      let roll = next() * total;
      for (const [value, w] of entries) {
        roll -= w;
        if (roll <= 0) return value;
      }
      return entries[entries.length - 1][0];
    }
  };
  return r;
}

const n1 = v => Math.round(v * 10) / 10;

// Kleur iets donkerder/lichter maken (#rrggbb)
function shade(hex, amount) {
  const num = parseInt(hex.slice(1), 16);
  const ch = shift => {
    const c = (num >> shift) & 255;
    return Math.max(0, Math.min(255, Math.round(amount < 0 ? c * (1 + amount) : c + (255 - c) * amount)));
  };
  return `#${((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1)}`;
}

// =====================================================
// JSON
// =====================================================
const JSON_LOOK = {
  hat: '#f3c623',
  hatBand: '#a8790c',
  jacket: '#1fb5a8',
  pants: '#7b3fb8',
  shoes: '#f5f5f2',
  skin: '#e8b48a',
  hair: '#5a3b22'
};

function jsonSpec() {
  return {
    kind: 'json',
    skin: JSON_LOOK.skin,
    hair: JSON_LOOK.hair,
    hairStyle: 'short',
    hat: { type: 'bucket', color: JSON_LOOK.hat, band: JSON_LOOK.hatBand },
    top: JSON_LOOK.jacket,
    topStyle: 'braces',
    sleeves: true,
    pants: JSON_LOOK.pants,
    legStyle: 'pants',
    shoes: JSON_LOOK.shoes,
    glasses: true,
    acc: null
  };
}

// Nep-JSON: dezelfde basis, maar minstens één van de drie hoofdkenmerken (hoed, jas met { }, broek) klopt niet
const LOOKALIKE_CHANGES = {
  hat: [
    s => { s.hat = { type: 'cap', color: JSON_LOOK.hat }; },
    s => { s.hat = { type: 'beanie', color: JSON_LOOK.hat, pom: true }; },
    s => { s.hat = { type: 'bucket', color: '#e8892a', band: '#8a4a10' }; },
    s => { s.hat = { type: 'bucket', color: '#9cc83e', band: '#5a7a1c' }; },
    s => { s.hat = { type: 'bucket', color: '#f2efe6', band: '#9a958a' }; },
    s => { s.hat = null; }
  ],
  jacket: [
    s => { s.topStyle = 'zip'; },
    s => { s.topStyle = 'plain'; },
    s => { s.top = '#2f9e5b'; },
    s => { s.top = '#3d8fd9'; },
    s => { s.top = '#2a6f9e'; s.topStyle = 'zip'; }
  ],
  pants: [
    s => { s.pants = '#2f4b7c'; },
    s => { s.pants = '#24262b'; },
    s => { s.pants = '#6b5a45'; },
    s => { s.pants = '#c94a8a'; },
    s => { s.legStyle = 'shorts'; s.pants = '#7b3fb8'; }
  ]
};

function lookalikeSpec(r) {
  const s = jsonSpec();
  s.kind = 'lookalike';
  const keys = r.shuffle(['hat', 'jacket', 'pants']);
  const changes = r.chance(0.7) ? 1 : 2;
  for (let i = 0; i < changes; i++) r.pick(LOOKALIKE_CHANGES[keys[i]])(s);
  if (r.chance(0.4)) s.glasses = false;
  if (r.chance(0.35)) s.skin = r.pick(SKINS);
  if (r.chance(0.35)) s.hair = r.pick(HAIRS);
  if (r.chance(0.2)) { s.acc = r.pick(['backpack', 'bag', 'scarf']); s.accColor = r.pick(ACC_COLORS); }
  return s;
}

// =====================================================
// MENIGTE
// =====================================================
const SKINS = ['#f6d3b3', '#eec29b', '#e0ac7e', '#c98e5f', '#a8714a', '#8a5634', '#6b4026', '#f1c7a5', '#e8b48a'];
const HAIRS = ['#1c1410', '#3b2a1e', '#5a3b22', '#8a5a2b', '#c08a45', '#e2c27a', '#a33b1f', '#6b6b6b', '#d9d4cc', '#2a2a35', '#5a3b22'];
const TOPS = [
  '#d94b3d', '#e87d2f', '#3d6fd9', '#2f9e5b', '#f2f2ee', '#24262b', '#7a4fbf', '#d9488f', '#5ec8ff', '#9c6b3f',
  '#c7c44a', '#4a5a7a', '#e6a7c2', '#8fbf5a', '#b23a48', '#f0d24a', '#2a9d8f', '#1fb5a8', '#ff9a8a', '#6d4c8f',
  '#3b8f6e', '#cfcfcf', '#1fb5a8', '#f3c623'
];
const PANTS = ['#2f4b7c', '#3b5f99', '#24262b', '#6b5a45', '#8a8f96', '#c9b48a', '#4a3b2e', '#1f3a5f', '#7b3fb8', '#5a5f66', '#7b3fb8', '#9a3b3b'];
const SHOES = ['#24262b', '#f5f5f2', '#7a4a2a', '#d94b3d', '#3d6fd9', '#5a5f66', '#f5f5f2'];
const HAT_COLORS = ['#f3c623', '#d94b3d', '#24262b', '#3d6fd9', '#f2f2ee', '#2f9e5b', '#e87d2f', '#7a4fbf', '#c9b48a', '#1fb5a8', '#d9488f', '#f3c623'];
const ACC_COLORS = ['#24262b', '#7a4a2a', '#d94b3d', '#3d6fd9', '#f3c623', '#2f9e5b', '#e6a7c2', '#8a8f96'];
const SWIM = ['#d94b3d', '#3d6fd9', '#f3c623', '#2f9e5b', '#d9488f', '#24262b', '#e87d2f', '#1fb5a8', '#7b3fb8'];

const STYLES = {
  normal: { hat: 0.42, shirtless: 0, shorts: 0.18, skirt: 0.1, scarf: 0.05, glasses: 0.2, acc: 0.3, winter: false },
  summer: { hat: 0.45, shirtless: 0.05, shorts: 0.45, skirt: 0.12, scarf: 0, glasses: 0.25, acc: 0.2, winter: false },
  beach: { hat: 0.4, shirtless: 0.45, shorts: 0.7, skirt: 0.05, scarf: 0, glasses: 0.3, acc: 0.1, winter: false },
  winter: { hat: 0.75, shirtless: 0, shorts: 0, skirt: 0.04, scarf: 0.45, glasses: 0.18, acc: 0.25, winter: true },
  indoor: { hat: 0.2, shirtless: 0, shorts: 0.15, skirt: 0.12, scarf: 0.04, glasses: 0.3, acc: 0.35, winter: false }
};

function randomHat(r, style) {
  const type = r.weighted(style.winter
    ? [['beanie', 6], ['cap', 1], ['bucket', 0.8], ['hood', 1.5], ['headband', 1]]
    : [['cap', 4], ['beanie', 2.2], ['bucket', 1.6], ['headband', 0.8], ['tophat', 0.25], ['hood', 0.6]]);
  const color = r.pick(HAT_COLORS);
  const hat = { type, color };
  if (type === 'bucket' || type === 'tophat') hat.band = shade(color, -0.35);
  if (type === 'beanie') hat.pom = r.chance(0.5);
  return hat;
}

function randomPerson(r, styleKey = 'normal') {
  const style = STYLES[styleKey] || STYLES.normal;
  const s = {
    kind: 'crowd',
    skin: r.pick(SKINS),
    hair: r.pick(HAIRS),
    hairStyle: r.weighted([['short', 5], ['long', 3], ['bun', 1.2], ['curly', 1.5], ['bald', 0.8], ['spiky', 1]]),
    hat: r.chance(style.hat) ? randomHat(r, style) : null,
    top: r.pick(TOPS),
    topStyle: r.weighted([['plain', 6], ['stripes', 1.5], ['zip', 1.5], ['logo', 1.2]]),
    sleeves: !r.chance(styleKey === 'summer' ? 0.35 : 0.1) || style.winter,
    pants: r.pick(PANTS),
    legStyle: 'pants',
    shoes: r.pick(SHOES),
    glasses: r.chance(style.glasses),
    acc: null
  };
  s.stripe = shade(s.top, s.top === '#f2f2ee' ? -0.4 : 0.45);
  if (r.chance(style.shorts)) s.legStyle = 'shorts';
  else if (r.chance(style.skirt)) s.legStyle = 'skirt';
  if (r.chance(style.shirtless)) {
    s.top = null;
    s.legStyle = 'trunks';
    s.pants = r.pick(SWIM);
    s.hat = r.chance(0.3) ? s.hat : null;
    if (r.chance(0.45)) s.swimTop = r.pick(SWIM);
  }
  if (style.winter && s.top) s.sleeves = true;
  if (r.chance(style.scarf)) { s.acc = 'scarf'; s.accColor = r.pick(ACC_COLORS.concat(HAT_COLORS)); }
  else if (r.chance(style.acc) && s.top) { s.acc = r.pick(['backpack', 'bag', 'backpack']); s.accColor = r.pick(ACC_COLORS); }

  // Niemand anders mag per ongeluk JSON zijn: gele vissershoed + turquoise jas is voorbehouden
  if (s.hat && s.hat.type === 'bucket' && s.hat.color === JSON_LOOK.hat && s.top === JSON_LOOK.jacket) {
    s.hat = { type: 'cap', color: JSON_LOOK.hat };
  }
  return s;
}

// =====================================================
// TEKENEN
// =====================================================
// Accolades { } op de jas van JSON
const BRACES = 'M-1.6 -24.4Q-2.7 -24.4 -2.7 -23.3V-22.3Q-2.7 -21.6 -3.5 -21.6Q-2.7 -21.6 -2.7 -20.9V-19.9Q-2.7 -18.8 -1.6 -18.8'
  + 'M1.6 -24.4Q2.7 -24.4 2.7 -23.3V-22.3Q2.7 -21.6 3.5 -21.6Q2.7 -21.6 2.7 -20.9V-19.9Q2.7 -18.8 1.6 -18.8';

function leg(x0, x1, dx, top = -15, bottom = -1) {
  return `M${x0} ${top}L${x1} ${top}L${n1(x1 + dx)} ${bottom}L${n1(x0 + dx)} ${bottom}Z`;
}

/**
 * Eén persoon, voeten op (0,0).
 * @param {object} s spec uit randomPerson/jsonSpec/lookalikeSpec
 * @param {number} frame 0 = stil, 1 = stap (benen en armen uit elkaar)
 */
function drawPerson(s, frame = 0) {
  const step = frame === 1 ? 2.4 : 0;
  const out = [];
  out.push('<ellipse cx="0" cy="0" rx="7.5" ry="2.2" fill="#000" opacity=".22"/>');

  // Benen
  const legL = leg(-4.4, -0.6, -step), legR = leg(0.6, 4.4, step);
  if (s.legStyle === 'pants') {
    out.push(`<path d="${legL}${legR}" fill="${s.pants}"/>`);
  } else {
    out.push(`<path d="${legL}${legR}" fill="${s.skin}"/>`);
    if (s.legStyle === 'shorts') out.push(`<path d="${leg(-4.6, -0.5, -step * 0.4, -15.4, -8.6)}${leg(0.5, 4.6, step * 0.4, -15.4, -8.6)}" fill="${s.pants}"/>`);
    if (s.legStyle === 'trunks') out.push(`<path d="M-4.8 -15.6H4.8L5 -11.2H0.6L0 -12.4L-0.6 -11.2H-5Z" fill="${s.pants}"/>`);
    if (s.legStyle === 'skirt') out.push(`<path d="M-5.6 -15.6H5.6L7 -8.4H-7Z" fill="${s.pants}"/>`);
  }
  // Schoenen
  out.push(`<path d="M${n1(-5.4 - step)} -2.4h4.8v2.3h-5.6q-.4 0 -.2 -.8z M${n1(0.6 + step)} -2.4h4.8q.8 0 .8 .8v1.5h-5.6z" fill="${s.shoes}"/>`);

  // Armen (achter de romp)
  const swing = frame === 1 ? 14 : 0;
  const sleeve = s.top && s.sleeves ? s.top : s.skin;
  const armL = `<g transform="rotate(${swing} -7.3 -25.6)"><rect x="-8.6" y="-26.4" width="2.6" height="11" rx="1.2" fill="${sleeve}"/><circle cx="-7.3" cy="-14.8" r="1.4" fill="${s.skin}"/></g>`;
  const armR = `<g transform="rotate(${-swing} 7.3 -25.6)"><rect x="6" y="-26.4" width="2.6" height="11" rx="1.2" fill="${sleeve}"/><circle cx="7.3" cy="-14.8" r="1.4" fill="${s.skin}"/></g>`;
  out.push(armL, armR);

  // Romp
  const torso = 'M-5.8 -27.2Q-6.7 -27.2 -6.7 -25.6L-6.2 -14H6.2L6.7 -25.6Q6.7 -27.2 5.8 -27.2Z';
  if (s.top) {
    out.push(`<path d="${torso}" fill="${s.top}"/>`);
    if (s.topStyle === 'stripes') out.push(`<path d="M-6.6 -23.6H6.6M-6.4 -20.2H6.4M-6.3 -16.8H6.3" stroke="${s.stripe}" stroke-width="1.3"/>`);
    if (s.topStyle === 'zip') out.push(`<path d="M0 -27V-14.2" stroke="${shade(s.top, -0.35)}" stroke-width=".7"/>`);
    if (s.topStyle === 'logo') out.push(`<circle cx="-2.6" cy="-23.4" r="1.2" fill="${s.stripe}"/>`);
    if (s.topStyle === 'braces') {
      out.push(`<path d="M-6.2 -15.4H6.2V-14H-6.2Z" fill="${shade(s.top, -0.3)}"/>`);
      out.push(`<path d="${BRACES}" fill="none" stroke="#fff" stroke-width=".85" stroke-linecap="round" stroke-linejoin="round"/>`);
      out.push(`<path d="M-2.6 -27.2L0 -25.4L2.6 -27.2" fill="none" stroke="${shade(s.top, -0.3)}" stroke-width=".8"/>`);
    }
  } else {
    out.push(`<path d="${torso}" fill="${s.skin}"/>`);
    if (s.swimTop) out.push(`<path d="M-5.6 -24.4H5.6V-21.6H-5.6Z" fill="${s.swimTop}"/>`);
    out.push(`<path d="M-2.4 -21.6Q0 -20.6 2.4 -21.6M0 -19V-16.6" fill="none" stroke="${shade(s.skin, -0.25)}" stroke-width=".5"/>`);
  }

  // Accessoires op de romp
  if (s.acc === 'backpack') out.push(`<path d="M-3.8 -27L-4 -16.4M3.8 -27L4 -16.4" stroke="${s.accColor}" stroke-width="1.4" stroke-linecap="round"/>`);
  if (s.acc === 'bag') out.push(`<path d="M-4.8 -27L4.8 -17.4" stroke="${s.accColor}" stroke-width="1.1"/><rect x="3.6" y="-18.6" width="4.6" height="4" rx=".8" fill="${s.accColor}"/>`);

  // Nek + hoofd
  out.push(`<rect x="-1.6" y="-28.8" width="3.2" height="2.4" fill="${s.skin}"/>`);
  if (s.acc === 'scarf') out.push(`<rect x="-4.6" y="-29" width="9.2" height="2.8" rx="1.2" fill="${s.accColor}"/><rect x="1.4" y="-27.2" width="2.4" height="6.4" rx=".8" fill="${s.accColor}"/>`);
  if (s.hairStyle === 'long' && !(s.hat && s.hat.type === 'hood')) {
    out.push(`<path d="M-5.4 -34V-25.4H-3.2V-31ZM5.4 -34V-25.4H3.2V-31Z" fill="${s.hair}"/>`);
  }
  if (s.hat && s.hat.type === 'hood') out.push(`<path d="M-6.4 -27.4Q-7.4 -38.8 0 -39Q7.4 -38.8 6.4 -27.4Z" fill="${s.top ? shade(s.top, -0.15) : s.hat.color}"/>`);
  out.push(`<circle cx="0" cy="-32.2" r="4.8" fill="${s.skin}"/>`);
  out.push('<circle cx="-1.7" cy="-32.3" r=".6" fill="#2a1d14"/><circle cx="1.7" cy="-32.3" r=".6" fill="#2a1d14"/>');
  out.push(`<path d="M-1.1 -30.2Q0 -29.5 1.1 -30.2" fill="none" stroke="${shade(s.skin, -0.4)}" stroke-width=".5" stroke-linecap="round"/>`);

  // Haar
  const hatCovers = s.hat && s.hat.type !== 'headband';
  switch (s.hairStyle) {
    case 'short':
    case 'long':
      out.push(`<path d="M-4.9 -32.5Q-5.3 -37.7 0 -37.5Q5.3 -37.7 4.9 -32.5Q4 -35.4 0 -35.5Q-4 -35.4 -4.9 -32.5Z" fill="${s.hair}"/>`);
      break;
    case 'bun':
      out.push(`<path d="M-4.9 -32.5Q-5.3 -37.7 0 -37.5Q5.3 -37.7 4.9 -32.5Q4 -35.4 0 -35.5Q-4 -35.4 -4.9 -32.5Z" fill="${s.hair}"/>`);
      if (!hatCovers) out.push(`<circle cx="0" cy="-38.8" r="2.3" fill="${s.hair}"/>`);
      break;
    case 'curly':
      out.push(`<g fill="${s.hair}"><circle cx="-3.8" cy="-34.4" r="2.1"/><circle cx="-1.4" cy="-36.4" r="2.2"/><circle cx="1.6" cy="-36.4" r="2.2"/><circle cx="3.9" cy="-34.4" r="2.1"/><circle cx="-4.8" cy="-32" r="1.5"/><circle cx="4.8" cy="-32" r="1.5"/></g>`);
      break;
    case 'spiky':
      out.push(`<path d="M-5 -32.6L-5.4 -36.6L-3.4 -35.6L-2.4 -38.6L-0.6 -36.2L1 -39L2.2 -36L4 -37.6L4.2 -35L5.6 -35.4L5 -32.6Q3.8 -35 0 -35.2Q-3.8 -35 -5 -32.6Z" fill="${s.hair}"/>`);
      break;
    default:
      break;
  }

  // Bril
  if (s.glasses) out.push('<g fill="none" stroke="#111" stroke-width=".7"><circle cx="-1.8" cy="-32.3" r="1.4"/><circle cx="1.8" cy="-32.3" r="1.4"/><path d="M-.4 -32.4H.4M-3.2 -32.6L-4.6 -33.2M3.2 -32.6L4.6 -33.2"/></g>');

  // Hoed
  if (s.hat) {
    const c = s.hat.color;
    switch (s.hat.type) {
      case 'bucket':
        out.push(`<ellipse cx="0" cy="-34.6" rx="7.4" ry="2" fill="${shade(c, -0.12)}"/>`);
        out.push(`<path d="M-4.4 -34.8L-3.7 -39.4Q0 -40.6 3.7 -39.4L4.4 -34.8Z" fill="${c}"/>`);
        out.push(`<path d="M-4.25 -36.4H4.25L4.45 -35H-4.45Z" fill="${s.hat.band || shade(c, -0.35)}"/>`);
        break;
      case 'cap':
        out.push(`<path d="M-5 -33.8Q-5.2 -39.2 0 -39.2Q5.2 -39.2 5 -33.8Z" fill="${c}"/>`);
        out.push(`<ellipse cx="0" cy="-33.6" rx="6" ry="1.5" fill="${shade(c, -0.25)}"/>`);
        out.push(`<circle cx="0" cy="-39" r=".7" fill="${shade(c, -0.25)}"/>`);
        break;
      case 'beanie':
        out.push(`<path d="M-5.2 -33.6Q-5.6 -40 0 -40.2Q5.6 -40 5.2 -33.6Z" fill="${c}"/>`);
        out.push(`<rect x="-5.5" y="-35.2" width="11" height="2" rx=".8" fill="${shade(c, -0.2)}"/>`);
        if (s.hat.pom) out.push(`<circle cx="0" cy="-40.6" r="1.7" fill="${shade(c, 0.35)}"/>`);
        break;
      case 'tophat':
        out.push(`<rect x="-3.8" y="-45" width="7.6" height="10" fill="${c}"/><rect x="-3.8" y="-37.6" width="7.6" height="1.6" fill="${s.hat.band || shade(c, -0.35)}"/>`);
        out.push(`<ellipse cx="0" cy="-35" rx="6.4" ry="1.4" fill="${shade(c, -0.1)}"/>`);
        break;
      case 'headband':
        out.push(`<rect x="-5" y="-36" width="10" height="1.5" rx=".6" fill="${c}"/>`);
        break;
      case 'hood':
        out.push(`<path d="M-5.6 -30Q-6.2 -38 0 -38.2Q6.2 -38 5.6 -30Q5 -36 0 -36.2Q-5 -36 -5.6 -30Z" fill="${s.top ? shade(s.top, -0.05) : c}"/>`);
        break;
      default:
        break;
    }
  }
  return out.join('');
}

/** De Appelman, voeten op (0,0), even groot als de romp van een mens */
function drawApple(frame = 0) {
  const step = frame === 1 ? 2.2 : 0;
  return [
    '<ellipse cx="0" cy="0" rx="7.5" ry="2.2" fill="#000" opacity=".22"/>',
    `<path d="M-2.6 -10L${n1(-3 - step)} -1M2.6 -10L${n1(3 + step)} -1" stroke="#2a1d14" stroke-width="1.5" stroke-linecap="round"/>`,
    `<ellipse cx="${n1(-3.6 - step)}" cy="-1.1" rx="2.4" ry="1.2" fill="#24262b"/><ellipse cx="${n1(3.6 + step)}" cy="-1.1" rx="2.4" ry="1.2" fill="#24262b"/>`,
    `<path d="M-9 -19L${frame ? -12.6 : -12} ${frame ? -15 : -13.6}M9 -19L${frame ? 12.6 : 12} ${frame ? -22 : -13.6}" stroke="#2a1d14" stroke-width="1.3" stroke-linecap="round"/>`,
    `<circle cx="${frame ? -12.6 : -12}" cy="${frame ? -15 : -13.6}" r="1.6" fill="#f5f5f2"/><circle cx="${frame ? 12.6 : 12}" cy="${frame ? -22 : -13.6}" r="1.6" fill="#f5f5f2"/>`,
    '<path d="M0 -27C-3 -30 -10.6 -28.6 -10.2 -19.8C-9.8 -12.2 -5.2 -9.2 -2.6 -9.6Q0 -10.4 2.6 -9.6C5.2 -9.2 9.8 -12.2 10.2 -19.8C10.6 -28.6 3 -30 0 -27Z" fill="#d8262c"/>',
    '<path d="M2.6 -9.6C5.2 -9.2 9.8 -12.2 10.2 -19.8C10.4 -24 8.6 -26.6 6 -27.6C8.4 -24 8.6 -14.4 2.6 -9.6Z" fill="#9e161c" opacity=".6"/>',
    '<ellipse cx="-5" cy="-23" rx="2.2" ry="3.4" fill="#fff" opacity=".35" transform="rotate(-20 -5 -23)"/>',
    '<path d="M0 -27Q.4 -30.4 1.8 -32" fill="none" stroke="#5a3a1e" stroke-width="1.4" stroke-linecap="round"/>',
    '<path d="M1.4 -30.4Q4.6 -33.6 7.6 -31.4Q4.6 -28.6 1.4 -30.4Z" fill="#3fae4a"/><path d="M1.6 -30.4Q4.6 -31.2 7.2 -31.4" stroke="#2a7a33" stroke-width=".4" fill="none"/>',
    '<circle cx="-3" cy="-20.4" r="1" fill="#2a1d14"/><circle cx="3" cy="-20.4" r="1" fill="#2a1d14"/>',
    '<circle cx="-2.7" cy="-20.8" r=".35" fill="#fff"/><circle cx="3.3" cy="-20.8" r=".35" fill="#fff"/>',
    '<path d="M-2.8 -17.2Q0 -14.8 2.8 -17.2" fill="none" stroke="#2a1d14" stroke-width=".8" stroke-linecap="round"/>'
  ].join('');
}

/** Teken een spec (mens of appel) */
function drawFigure(s, frame = 0) {
  return s.kind === 'apple' ? drawApple(frame) : drawPerson(s, frame);
}

// Hoogte (boven de voeten) en halve breedte, voor raakvlakken en overlap
const FIGURE_HEIGHT = 41;
const FIGURE_HALF_WIDTH = 8.5;

/** Groot portret voor de website (de "GEZOCHT" poster), of 'nep' = drie nep-JSONs met wat er niet klopt */
function posterSvg(which) {
  if (which === 'nep') {
    const fakes = [
      [s => { s.hat = { type: 'cap', color: JSON_LOOK.hat }; }, 'pet, geen hoed'],
      [s => { s.topStyle = 'zip'; }, 'geen { } op de jas'],
      [s => { s.pants = '#2f4b7c'; s.glasses = false; }, 'jeans en geen bril']
    ];
    const body = fakes.map(([change, label], i) => {
      const s = jsonSpec();
      change(s);
      const x = 50 + i * 100;
      return `<g transform="translate(${x} 128) scale(2.6)">${drawPerson(s)}</g>`
        + `<path d="M${x + 22} 22l16 16M${x + 38} 22l-16 16" stroke="#ef5b4c" stroke-width="5" stroke-linecap="round"/>`
        + `<text x="${x}" y="150" text-anchor="middle" font-family="system-ui,-apple-system,Segoe UI,Roboto,sans-serif" font-size="11" font-weight="700" fill="#eceae6">${label}</text>`;
    }).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 160" width="600" height="320"><rect width="300" height="160" rx="12" fill="#22262b"/>${body}</svg>`;
  }
  const isApple = which === 'apple';
  const figure = isApple ? drawApple(0) : drawPerson(jsonSpec(), 0);
  const bg = isApple ? ['#ffe7d6', '#ffc7a8'] : ['#d6f5f1', '#a9e3dc'];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 150" width="240" height="300">
<defs><radialGradient id="g" cx=".5" cy=".35" r=".75"><stop offset="0" stop-color="${bg[0]}"/><stop offset="1" stop-color="${bg[1]}"/></radialGradient></defs>
<rect width="120" height="150" rx="10" fill="url(#g)"/>
<g transform="translate(60 136) scale(3)">${figure}</g>
</svg>`;
}

module.exports = {
  rng,
  shade,
  n1,
  JSON_LOOK,
  jsonSpec,
  lookalikeSpec,
  randomPerson,
  drawPerson,
  drawApple,
  drawFigure,
  posterSvg,
  FIGURE_HEIGHT,
  FIGURE_HALF_WIDTH,
  SKINS,
  HAIRS,
  TOPS
};
