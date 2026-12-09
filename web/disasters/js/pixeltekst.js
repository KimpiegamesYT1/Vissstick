// Blokletters in Minecraft-stijl: tekst wordt een SVG van pixels (5×7 per letter) met kleurverloop,
// donkere rand, 3D-schaduw en een lichtrandje. Gebruikt voor het logo en de grote titels in beeld.
// De SVG bevat alleen rechthoeken: de tekst zelf komt er nooit als HTML in.

const GLYPHS = {
  A: ['.XXX.', 'X...X', 'X...X', 'XXXXX', 'X...X', 'X...X', 'X...X'],
  B: ['XXXX.', 'X...X', 'X...X', 'XXXX.', 'X...X', 'X...X', 'XXXX.'],
  C: ['.XXXX', 'X....', 'X....', 'X....', 'X....', 'X....', '.XXXX'],
  D: ['XXXX.', 'X...X', 'X...X', 'X...X', 'X...X', 'X...X', 'XXXX.'],
  E: ['XXXXX', 'X....', 'X....', 'XXXX.', 'X....', 'X....', 'XXXXX'],
  F: ['XXXXX', 'X....', 'X....', 'XXXX.', 'X....', 'X....', 'X....'],
  G: ['.XXXX', 'X....', 'X....', 'X..XX', 'X...X', 'X...X', '.XXXX'],
  H: ['X...X', 'X...X', 'X...X', 'XXXXX', 'X...X', 'X...X', 'X...X'],
  I: ['XXX', '.X.', '.X.', '.X.', '.X.', '.X.', 'XXX'],
  J: ['....X', '....X', '....X', '....X', 'X...X', 'X...X', '.XXX.'],
  K: ['X...X', 'X..X.', 'X.X..', 'XX...', 'X.X..', 'X..X.', 'X...X'],
  L: ['X....', 'X....', 'X....', 'X....', 'X....', 'X....', 'XXXXX'],
  M: ['X...X', 'XX.XX', 'X.X.X', 'X...X', 'X...X', 'X...X', 'X...X'],
  N: ['X...X', 'XX..X', 'X.X.X', 'X..XX', 'X...X', 'X...X', 'X...X'],
  O: ['.XXX.', 'X...X', 'X...X', 'X...X', 'X...X', 'X...X', '.XXX.'],
  P: ['XXXX.', 'X...X', 'X...X', 'XXXX.', 'X....', 'X....', 'X....'],
  Q: ['.XXX.', 'X...X', 'X...X', 'X...X', 'X.X.X', 'X..X.', '.XX.X'],
  R: ['XXXX.', 'X...X', 'X...X', 'XXXX.', 'X.X..', 'X..X.', 'X...X'],
  S: ['.XXXX', 'X....', 'X....', '.XXX.', '....X', '....X', 'XXXX.'],
  T: ['XXXXX', '..X..', '..X..', '..X..', '..X..', '..X..', '..X..'],
  U: ['X...X', 'X...X', 'X...X', 'X...X', 'X...X', 'X...X', '.XXX.'],
  V: ['X...X', 'X...X', 'X...X', 'X...X', 'X...X', '.X.X.', '..X..'],
  W: ['X...X', 'X...X', 'X...X', 'X...X', 'X.X.X', 'XX.XX', 'X...X'],
  X: ['X...X', 'X...X', '.X.X.', '..X..', '.X.X.', 'X...X', 'X...X'],
  Y: ['X...X', 'X...X', '.X.X.', '..X..', '..X..', '..X..', '..X..'],
  Z: ['XXXXX', '....X', '...X.', '..X..', '.X...', 'X....', 'XXXXX'],
  0: ['.XXX.', 'X...X', 'X..XX', 'X.X.X', 'XX..X', 'X...X', '.XXX.'],
  1: ['.X.', 'XX.', '.X.', '.X.', '.X.', '.X.', 'XXX'],
  2: ['.XXX.', 'X...X', '....X', '...X.', '..X..', '.X...', 'XXXXX'],
  3: ['XXXX.', '....X', '....X', '.XXX.', '....X', '....X', 'XXXX.'],
  4: ['...X.', '..XX.', '.X.X.', 'X..X.', 'XXXXX', '...X.', '...X.'],
  5: ['XXXXX', 'X....', 'XXXX.', '....X', '....X', 'X...X', '.XXX.'],
  6: ['.XXX.', 'X....', 'X....', 'XXXX.', 'X...X', 'X...X', '.XXX.'],
  7: ['XXXXX', '....X', '...X.', '..X..', '.X...', '.X...', '.X...'],
  8: ['.XXX.', 'X...X', 'X...X', '.XXX.', 'X...X', 'X...X', '.XXX.'],
  9: ['.XXX.', 'X...X', 'X...X', '.XXXX', '....X', '....X', '.XXX.'],
  '!': ['X', 'X', 'X', 'X', 'X', '.', 'X'],
  '?': ['.XXX.', 'X...X', '....X', '...X.', '..X..', '.....', '..X..'],
  '.': ['.', '.', '.', '.', '.', '.', 'X'],
  ',': ['..', '..', '..', '..', '..', '.X', 'X.'],
  ':': ['.', 'X', '.', '.', '.', 'X', '.'],
  "'": ['X', 'X', '.', '.', '.', '.', '.'],
  '-': ['....', '....', '....', 'XXXX', '....', '....', '....'],
  ' ': ['..', '..', '..', '..', '..', '..', '..'],
};

const S = 8;       // grootte van één pixel (in SVG-eenheden)
const PAD = 10;    // ruimte voor de rand
const DEPTH = 4;   // diepte van de 3D-schaduw

// Kleur mengen: a → b met factor t (0..1), beide '#rrggbb'.
function mix(a, b, t) {
  const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

let uid = 0;

// Tekst → SVG-string. color: hoofdkleur ('#rrggbb'); stops: eigen verloop [[offset, kleur], ...] (overschrijft color);
// schade: aantal donkere puntjes (beschadigd uiterlijk).
export function pixelSvg(text, { color = '#ffd84a', stops, schade = 0 } = {}) {
  if (!/^#[0-9a-f]{6}$/i.test(color)) color = '#ffd84a';
  const chars = String(text).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
  const cells = [];
  let x = 0;
  for (const ch of chars) {
    const g = GLYPHS[ch] || GLYPHS['?'];
    g.forEach((row, r) => { for (let c = 0; c < row.length; c++) if (row[c] === 'X') cells.push([x + c, r]); });
    x += g[0].length + 1;
  }
  const w = Math.max(1, x - 1) * S + 2 * PAD + DEPTH, h = 7 * S + 2 * PAD + DEPTH;
  const id = `pt${++uid}`;
  const set = new Set(cells.map(([cx, cy]) => cx + ',' + cy));
  const d = cells.map(([cx, cy]) => `M${PAD + cx * S} ${PAD + cy * S}h${S}v${S}h-${S}z`).join('');
  const hl = cells.filter(([cx, cy]) => !set.has(cx + ',' + (cy - 1)))
    .map(([cx, cy]) => `M${PAD + cx * S} ${PAD + cy * S}h${S}v2h-${S}z`).join('');
  // Vaste "willekeur" zodat dezelfde tekst er altijd hetzelfde uitziet.
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const cr = Array.from({ length: Math.min(schade, cells.length) }, () => cells[Math.floor(rnd() * cells.length)])
    .map(([cx, cy]) => `M${PAD + cx * S + 3} ${PAD + cy * S + 3}h2v2h-2z`).join('');
  const st = stops || [[0, mix(color, '#ffffff', 0.6)], [0.35, mix(color, '#ffffff', 0.2)], [0.7, color], [1, mix(color, '#000000', 0.3)]];
  const rand = mix(stops ? stops[stops.length - 1][1] : color, '#000000', 0.85);
  const diep = mix(stops ? stops[stops.length - 1][1] : color, '#000000', 0.62);
  const ext = Array.from({ length: DEPTH }, (_, k) => `<use href="#${id}t" transform="translate(${k + 1} ${k + 1})"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" shape-rendering="crispEdges">
<defs><path id="${id}t" d="${d}"/><linearGradient id="${id}g" x1="0" y1="${PAD}" x2="0" y2="${PAD + 7 * S}" gradientUnits="userSpaceOnUse">
${st.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient></defs>
<g fill="${diep}" stroke="${rand}" stroke-width="3">${ext}</g>
<use href="#${id}t" fill="none" stroke="${rand}" stroke-width="4"/>
<use href="#${id}t" fill="url(#${id}g)"/>
<path d="${hl}" fill="#ffffff" opacity=".45"/>${cr ? `<path d="${cr}" fill="#000000" opacity=".3"/>` : ''}
</svg>`;
}

export const svgUrl = svg => `data:image/svg+xml,${encodeURIComponent(svg)}`;
