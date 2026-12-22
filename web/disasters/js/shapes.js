// Vormen van blokken als lijst van kaders (boxes) in 1/16 blok: [x0, y0, z0, x1, y1, z1].
// Wordt gebruikt voor het tekenen en straks ook voor botsingen.
// 'plant' is geen kader maar een kruis van twee vlakken (zie world.js).

import { sierBoxes } from './siervormen.js';

const FULL = [[0, 0, 0, 16, 16, 16]];
const cache = new Map();

// Kader voor een richting (n/e/s/w), opgegeven alsof hij naar het noorden wijst.
function rotate(box, dir) {
  const [x0, y0, z0, x1, y1, z1] = box;
  switch (dir) {
    case 'e': return [16 - z1, y0, x0, 16 - z0, y1, x1];
    case 's': return [16 - x1, y0, 16 - z1, 16 - x0, y1, 16 - z0];
    case 'w': return [z0, y0, 16 - x1, z1, y1, 16 - x0];
    default: return box;
  }
}

function stairs(facing, half, form) {
  // Kwadranten van het hoge deel voor 'noord' (qx: 0 = west, qz: 0 = noord).
  const quads = {
    straight: [[0, 0], [1, 0]],
    outer_left: [[0, 0]], outer_right: [[1, 0]],
    inner_left: [[0, 0], [1, 0], [0, 1]], inner_right: [[0, 0], [1, 0], [1, 1]],
  }[form] || [[0, 0], [1, 0]];
  const top = half === 'boven';
  const boxes = [top ? [0, 8, 0, 16, 16, 16] : [0, 0, 0, 16, 8, 16]];
  const [y0, y1] = top ? [0, 8] : [8, 16];
  for (const [qx, qz] of quads) boxes.push(rotate([qx * 8, y0, qz * 8, qx * 8 + 8, y1, qz * 8 + 8], facing));
  return boxes;
}

function connected(bits, post, arm) {
  const boxes = [post];
  'nesw'.split('').forEach((dir, i) => { if (bits[i] === '1') for (const a of arm) boxes.push(rotate(a, dir)); });
  return boxes;
}

function build(shape) {
  const [kind, a, b, c] = shape.split(':');
  switch (kind) {
    case 'vol': return FULL;
    case 'onder': return [[0, 0, 0, 16, 8, 16]];
    case 'boven': return [[0, 8, 0, 16, 16, 16]];
    case 'tapijt': return [[0, 0, 0, 16, 1, 16]];
    case 'bed': return [[0, 0, 0, 16, 9, 16]];
    case 'pot': return [[5, 0, 5, 11, 6, 11]];
    case 'trap': return stairs(a, b, c);
    // Ladder en open luik zitten tegen de kant tegenover hun 'facing'.
    // Ladder: twee staanders en vier sporten die 3/16 van de muur afsteken (anders zie je hem amper).
    case 'ladder': return [
      [2, 0, 13, 4, 16, 16], [12, 0, 13, 14, 16, 16],
      ...[2, 6, 10, 14].map(y => [4, y, 14, 12, y + 1.5, 15.5]),
    ].map(b => rotate(b, a));
    case 'luik':
      if (b === 'open') return [rotate([0, 0, 13, 16, 16, 16], c)];
      return [a === 'boven' ? [0, 13, 0, 16, 16, 16] : [0, 0, 0, 16, 3, 16]];
    case 'ruit': return connected(a, [7, 0, 7, 9, 16, 9], [[7, 0, 0, 9, 16, 7]]);
    case 'hek': return connected(a, [6, 0, 6, 10, 16, 10], [[7, 6, 0, 9, 9, 6], [7, 12, 0, 9, 15, 6]]);
    case 'muur': return connected(a, [4, 0, 4, 12, 16, 12], [[5, 0, 0, 11, 14, 4]]);
    case 'plant': return [];
    default: return sierBoxes(shape, rotate) || FULL;
  }
}

export function shapeBoxes(shape) {
  let boxes = cache.get(shape);
  if (!boxes) {
    boxes = build(shape).map(bx => bx.map(v => v / 16));
    cache.set(shape, boxes);
  }
  return boxes;
}
