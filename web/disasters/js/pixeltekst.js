// Dikke, ronde titelletters (Lilita One, OFL) als SVG-paden: strak en scherp op elke schaal en devicePixelRatio,
// met kleurverloop, donkere rand en een harde schaduw, in de geest van de grote HUD-titels (.dh-title).
// De letters komen uit lettertype.js (contouren, geen webfont: de CSP staat geen data:-fonts toe).
// De SVG bevat alleen paden: de tekst zelf komt er nooit als HTML in.
import { GLYPHS } from './lettertype.js';

const SPATIE = 24;     // extra ruimte tussen letters (font-eenheden)
const RAND = 64;       // dikte van de donkere rand
const PAD = 70;        // ruimte rondom
const SCH = [46, 62];  // verschuiving van de harde schaduw
const TOP = -770, BOT = 130;   // hoogte van een regel: bovenkant hoofdletters tot onder de basislijn

// Kleur mengen: a → b met factor t (0..1), beide '#rrggbb'.
function mix(a, b, t) {
  const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

let uid = 0;

// Tekst → SVG-string. color: hoofdkleur ('#rrggbb'); stops: eigen verloop [[offset, kleur], ...] (overschrijft color).
// schade: bestaat nog voor oude aanroepers maar doet niets meer.
export function pixelSvg(text, { color = '#ffd84a', stops } = {}) {
  if (!/^#[0-9a-f]{6}$/i.test(color)) color = '#ffd84a';
  const chars = String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  let x = 0, d = '';
  for (const ch of chars) {
    const g = GLYPHS[ch] || GLYPHS['?'];
    if (g[1]) d += `<path d="${g[1]}" transform="translate(${x} 0)"/>`;
    x += g[0] + SPATIE;
  }
  x = Math.max(0, x - SPATIE);
  const w = x + 2 * PAD + SCH[0], h = BOT - TOP + 2 * PAD + SCH[1];
  const id = `pt${++uid}`;
  const st = stops || [[0, mix(color, '#ffffff', 0.55)], [0.4, mix(color, '#ffffff', 0.15)], [0.75, color], [1, mix(color, '#000000', 0.25)]];
  const basis = stops ? stops[stops.length - 1][1] : color;
  const rand = mix(basis, '#000000', 0.85);
  const diep = mix(basis, '#000000', 0.55);
  const zet = `<g id="${id}t" transform="translate(${PAD} ${PAD - TOP})">${d}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
<defs>${zet}<linearGradient id="${id}g" x1="0" y1="${TOP}" x2="0" y2="0" gradientUnits="userSpaceOnUse">
${st.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient></defs>
<g stroke-linejoin="round">
<use href="#${id}t" x="${SCH[0]}" y="${SCH[1]}" fill="${diep}" stroke="${rand}" stroke-width="${RAND * 2}"/>
<use href="#${id}t" fill="${rand}" stroke="${rand}" stroke-width="${RAND * 2}"/>
<use href="#${id}t" fill="url(#${id}g)"/>
</g></svg>`;
}

export const svgUrl = svg => `data:image/svg+xml,${encodeURIComponent(svg)}`;
