/**
 * Wie is JSON - de speelborden.
 *
 * Elk thema bouwt met een vaste seed een willekeurige scène op (2000 x 1250):
 *   ground   - alles wat plat op de grond ligt (getekend vóór de mensen)
 *   objects  - dingen met hoogte; die worden samen met de mensen op y gesorteerd, zodat iemand achter
 *              een kraam of boom half verdwijnt (net als in een echte zoekplaat)
 *   overlay  - lucht, lichten, sneeuw, tint van het tijdstip (over alles heen)
 *   zones    - waar mensen mogen staan (en lopen in de wandelronde), met een dichtheid
 * Thema's hebben elk hun eigen palet, objecten en indeling, plus een willekeurig tijdstip.
 */

'use strict';

const { shade, n1, drawFigure, randomPerson } = require('./art');

const W = 2000;
const H = 1250;

// =====================================================
// BASIS
// =====================================================
function newScene(r, key) {
  return { r, key, defs: [], ground: [], objects: [], overlay: [], zones: [], extras: [], lights: [], anims: [], style: 'normal', walkRects: null };
}

function obj(S, y, svg, block, cover) {
  S.objects.push({ y, svg, block: block || null, cover: cover || null });
}

/**
 * Bewegend onderdeel. Wordt los van de plaat gerenderd en in de browser bewogen (zie web/wieisjson.html).
 *   box [x0, y0, w, h] in bordcoördinaten, svg in diezelfde coördinaten.
 *   spin    - draait om pivot (px, py), periode in ms (negatief = andersom)
 *   orbit   - het ankerpunt loopt over een ellips (cx, cy, rx, ry) vanaf hoek ang0; het plaatje blijft rechtop (bob = op en neer)
 *   bob     - zweeft heen en weer (ax, ay), draait (rot, rad) en rekt (sy) om (px, py)
 *   slide   - schuift in een rechte lijn (dx, dy) en begint dan opnieuw (phase = 0..1); buiten het bord wordt afgeknipt
 */
function anim(S, box, svg, params) {
  S.anims.push({ x0: Math.floor(box[0]), y0: Math.floor(box[1]), w: Math.ceil(box[2]), h: Math.ceil(box[3]), svg, ...params });
}

const shadow = (x, y, rx, ry, op = 0.18) => `<ellipse cx="${n1(x)}" cy="${n1(y)}" rx="${n1(rx)}" ry="${n1(ry)}" fill="#000" opacity="${op}"/>`;
const rect = (x, y, w, h, fill, extra = '') => `<rect x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${n1(h)}" fill="${fill}"${extra ? ` ${extra}` : ''}/>`;
const circle = (x, y, rad, fill, extra = '') => `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(rad)}" fill="${fill}"${extra ? ` ${extra}` : ''}/>`;
const path = (d, fill, extra = '') => `<path d="${d}" fill="${fill}"${extra ? ` ${extra}` : ''}/>`;

// Willekeurige vlekjes op de grond, voor wat textuur
function speckle(S, count, colors, area = [0, 0, W, H], size = [6, 22], op = [0.25, 0.6]) {
  const { r } = S;
  const parts = [];
  for (let i = 0; i < count; i++) {
    const x = r.range(area[0], area[2]), y = r.range(area[1], area[3]);
    const rx = r.range(size[0], size[1]);
    parts.push(`<ellipse cx="${n1(x)}" cy="${n1(y)}" rx="${n1(rx)}" ry="${n1(rx * r.range(0.3, 0.6))}" fill="${r.pick(colors)}" opacity="${n1(r.range(op[0], op[1]) * 100) / 100}"/>`);
  }
  S.ground.push(parts.join(''));
}

// Zigzag- of golflijn
function wavy(x0, x1, y, amp, step, r) {
  let d = `M${x0} ${n1(y)}`;
  for (let x = x0; x < x1; x += step) d += `Q${n1(x + step / 2)} ${n1(y + (r ? r.range(-amp, amp) : amp))} ${n1(x + step)} ${n1(y)}`;
  return d;
}

// =====================================================
// OBJECTEN
// =====================================================
function tree(S, x, y, s = 1, kind = 'round', opts = {}) {
  const { r } = S;
  const greens = opts.greens || ['#3f8f3a', '#4fa544', '#357a32', '#5bb04e'];
  let svg = shadow(x + 6 * s, y, 22 * s, 6 * s, 0.2);
  if (kind === 'pine') {
    const g1 = opts.snow ? '#2f6b4a' : '#2f6b3a', g2 = opts.snow ? '#3a7d58' : '#3b8044';
    svg += rect(x - 2.6 * s, y - 12 * s, 5.2 * s, 12 * s, '#6b4226');
    for (let i = 0; i < 3; i++) {
      const top = y - (30 + i * 14) * s, half = (20 - i * 5) * s, base = y - (8 + i * 14) * s;
      svg += path(`M${n1(x)} ${n1(top - 8 * s)}L${n1(x + half)} ${n1(base)}L${n1(x - half)} ${n1(base)}Z`, i % 2 ? g2 : g1);
      if (opts.snow) svg += path(`M${n1(x)} ${n1(top - 8 * s)}L${n1(x + half * 0.45)} ${n1(top + 4 * s)}Q${n1(x)} ${n1(top + 1 * s)} ${n1(x - half * 0.45)} ${n1(top + 4 * s)}Z`, '#f4f8fb');
    }
    obj(S, y, svg, [x - 6 * s, y - 4 * s, x + 6 * s, y + 3 * s], [x - 20 * s, y - 80 * s, x + 20 * s, y]);
    return;
  }
  if (kind === 'palm') {
    svg += path(`M${n1(x - 2.5 * s)} ${n1(y)}Q${n1(x - 6 * s)} ${n1(y - 40 * s)} ${n1(x + 4 * s)} ${n1(y - 70 * s)}L${n1(x + 8 * s)} ${n1(y - 69 * s)}Q${n1(x)} ${n1(y - 40 * s)} ${n1(x + 3 * s)} ${n1(y)}Z`, '#9a6a3a');
    const cx = x + 6 * s, cy = y - 70 * s;
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI + (i / 6) * Math.PI + r.range(-0.15, 0.15);
      const ex = cx + Math.cos(a) * 30 * s, ey = cy + Math.sin(a) * 14 * s + 10 * s;
      svg += path(`M${n1(cx)} ${n1(cy)}Q${n1((cx + ex) / 2)} ${n1(cy - 14 * s)} ${n1(ex)} ${n1(ey)}Q${n1((cx + ex) / 2)} ${n1(cy - 4 * s)} ${n1(cx)} ${n1(cy)}Z`, i % 2 ? '#3f9a3a' : '#2f7d33');
    }
    svg += circle(cx - 2 * s, cy + 3 * s, 2.6 * s, '#6b4a2a') + circle(cx + 2.4 * s, cy + 3.6 * s, 2.6 * s, '#6b4a2a');
    obj(S, y, svg, [x - 6 * s, y - 4 * s, x + 6 * s, y + 3 * s], [x - 26 * s, y - 90 * s, x + 34 * s, y]);
    return;
  }
  svg += path(`M${n1(x - 3 * s)} ${n1(y)}L${n1(x - 2.2 * s)} ${n1(y - 26 * s)}H${n1(x + 2.2 * s)}L${n1(x + 3 * s)} ${n1(y)}Z`, '#6b4226');
  const blobs = [[0, -44, 17], [-11, -36, 12], [11, -36, 12], [-6, -52, 11], [7, -51, 11]];
  const base = r.pick(greens);
  for (const [dx, dy, rad] of blobs) svg += circle(x + dx * s, y + dy * s, rad * s, base);
  svg += circle(x - 5 * s, y - 50 * s, 7 * s, shade(base, 0.18), 'opacity=".8"');
  svg += circle(x + 7 * s, y - 33 * s, 8 * s, shade(base, -0.18), 'opacity=".7"');
  if (opts.fruit) for (let i = 0; i < 6; i++) svg += circle(x + r.range(-14, 14) * s, y + r.range(-54, -32) * s, 1.8 * s, opts.fruit);
  obj(S, y, svg, [x - 6 * s, y - 4 * s, x + 6 * s, y + 3 * s], [x - 22 * s, y - 64 * s, x + 22 * s, y]);
}

function bush(S, x, y, s = 1, color = '#4a9a3f') {
  const { r } = S;
  let svg = shadow(x, y, 16 * s, 4 * s);
  for (let i = 0; i < 5; i++) svg += circle(x + (i - 2) * 6 * s, y - (7 + r.range(0, 5)) * s, (7 + r.range(0, 3)) * s, i % 2 ? color : shade(color, -0.12));
  if (r.chance(0.4)) for (let i = 0; i < 5; i++) svg += circle(x + r.range(-12, 12) * s, y - r.range(6, 14) * s, 1.4 * s, r.pick(['#f2f2ee', '#ffd23f', '#e8508a']));
  obj(S, y, svg, [x - 15 * s, y - 6 * s, x + 15 * s, y + 2 * s], [x - 16 * s, y - 18 * s, x + 16 * s, y]);
}

function bench(S, x, y, s = 1, color = '#8a5a34') {
  const dark = shade(color, -0.3);
  const svg = shadow(x, y, 16 * s, 3 * s)
    + rect(x - 14 * s, y - 16 * s, 28 * s, 3 * s, color) + rect(x - 14 * s, y - 12 * s, 28 * s, 2.5 * s, color)
    + rect(x - 15 * s, y - 8 * s, 30 * s, 3.4 * s, shade(color, 0.1))
    + rect(x - 12 * s, y - 5 * s, 2 * s, 5 * s, dark) + rect(x + 10 * s, y - 5 * s, 2 * s, 5 * s, dark);
  obj(S, y, svg, [x - 15 * s, y - 5 * s, x + 15 * s, y + 2 * s], [x - 15 * s, y - 17 * s, x + 15 * s, y]);
}

function lamp(S, x, y, s = 1, color = '#2f3439') {
  const svg = shadow(x, y, 5 * s, 1.6 * s) + rect(x - 1.2 * s, y - 52 * s, 2.4 * s, 52 * s, color)
    + path(`M${n1(x - 6 * s)} ${n1(y - 52 * s)}L${n1(x - 3 * s)} ${n1(y - 60 * s)}H${n1(x + 3 * s)}L${n1(x + 6 * s)} ${n1(y - 52 * s)}Z`, color)
    + rect(x - 4 * s, y - 52 * s, 8 * s, 2.4 * s, '#ffe8a0');
  obj(S, y, svg, [x - 3, y - 3, x + 3, y + 2], [x - 6 * s, y - 60 * s, x + 6 * s, y]);
  S.lights.push([x, y - 50 * s, 60 * s]);
}

function parasol(S, x, y, s = 1, c1 = '#d94b3d', c2 = '#f2f2ee') {
  const top = y - 40 * s, rad = 26 * s;
  let svg = `<ellipse cx="${n1(x + 10 * s)}" cy="${n1(y + 2)}" rx="${n1(rad)}" ry="${n1(rad * 0.32)}" fill="#000" opacity=".15"/>`;
  svg += rect(x - 0.9 * s, top, 1.8 * s, 40 * s, '#e8e2d6');
  const segs = 8;
  for (let i = 0; i < segs; i++) {
    const a0 = Math.PI + (i / segs) * Math.PI, a1 = Math.PI + ((i + 1) / segs) * Math.PI;
    const x0 = x + Math.cos(a0) * rad, y0 = top + 8 * s + Math.sin(a0) * 2 * s;
    const x1 = x + Math.cos(a1) * rad, y1 = top + 8 * s + Math.sin(a1) * 2 * s;
    svg += path(`M${n1(x)} ${n1(top - 8 * s)}L${n1(x0)} ${n1(y0)}Q${n1((x0 + x1) / 2)} ${n1(y0 + 4 * s)} ${n1(x1)} ${n1(y1)}Z`, i % 2 ? c1 : c2);
  }
  svg += circle(x, top - 8 * s, 1.6 * s, '#e8e2d6');
  obj(S, y, svg, [x - 3, y - 3, x + 3, y + 2], [x - rad, top - 10 * s, x + rad, y]);
}

function towel(S, x, y, w, h, c1, c2, rot) {
  S.ground.push(`<g transform="rotate(${n1(rot)} ${n1(x)} ${n1(y)})">${rect(x - w / 2, y - h / 2, w, h, c1, 'rx="2"')}${rect(x - w / 2, y - h / 6, w, h / 3, c2)}${rect(x - w / 2, y - h / 2, w, 3, '#fff', 'opacity=".6"')}${rect(x - w / 2, y + h / 2 - 3, w, 3, '#fff', 'opacity=".6"')}</g>`);
}

const GOODS = {
  fruit: ['#d8262c', '#f2a13a', '#7dc242', '#f3d23a', '#9b2c5c'],
  veg: ['#3f9a3a', '#e8792a', '#7a3a8a', '#d8262c', '#c9c44a'],
  flowers: ['#e8508a', '#f3d23a', '#f2f2ee', '#d94b3d', '#7a4fbf', '#ff9a3c'],
  cheese: ['#f3c623', '#e8b830', '#f7d860'],
  fish: ['#b9c6cf', '#9aa8b2', '#d8e0e6'],
  clothes: ['#3d6fd9', '#d94b3d', '#2f9e5b', '#f3c623', '#24262b', '#1fb5a8', '#7b3fb8'],
  candy: ['#ff8ac0', '#ffd23f', '#7fd3ff', '#b28cff', '#ffffff'],
  snack: ['#e8b830', '#c97a2a', '#f2e6c0']
};

function stall(S, x, y, w, c1, c2, goodsKey = 'fruit', seller = true) {
  const { r } = S;
  const goods = GOODS[goodsKey];
  let svg = shadow(x + w / 2, y + 2, w / 2 + 6, 6);
  svg += rect(x + 3, y - 52, 2.6, 52, '#5a4030') + rect(x + w - 5.6, y - 52, 2.6, 52, '#5a4030');
  svg += rect(x, y - 26, w, 8, shade('#a0784f', 0.1));
  // Waren op de toonbank
  for (let gx = x + 6; gx < x + w - 6; gx += 7) {
    for (let row = 0; row < 2; row++) {
      const color = r.pick(goods);
      if (goodsKey === 'clothes') svg += rect(gx - 2.5, y - 32 + row * 2, 5, 7, color, 'rx="1"');
      else if (goodsKey === 'cheese') svg += `<ellipse cx="${n1(gx)}" cy="${n1(y - 26 - row * 3)}" rx="3.6" ry="2.4" fill="${color}" stroke="${shade(color, -0.25)}" stroke-width=".6"/>`;
      else if (goodsKey === 'fish') svg += `<ellipse cx="${n1(gx)}" cy="${n1(y - 25 - row * 3)}" rx="3.6" ry="1.4" fill="${color}"/>`;
      else svg += circle(gx + (row ? 3.5 : 0), y - 25 - row * 3, 2.6, color);
    }
  }
  svg += rect(x, y - 18, w, 18, '#8a6340') + rect(x, y - 18, w, 3, '#a8805a') + rect(x + 4, y - 13, w - 8, 10, '#7a5536');
  // Luifel met strepen
  const top = y - 62, stripes = Math.max(4, Math.round(w / 14));
  for (let i = 0; i < stripes; i++) {
    const sx = x - 6 + (i * (w + 12)) / stripes, sw = (w + 12) / stripes;
    svg += path(`M${n1(sx + 3)} ${top}H${n1(sx + sw + 3)}L${n1(sx + sw)} ${top + 14}H${n1(sx)}Z`, i % 2 ? c1 : c2);
    svg += path(`M${n1(sx)} ${top + 14}H${n1(sx + sw)}Q${n1(sx + sw / 2)} ${top + 21} ${n1(sx)} ${top + 14}Z`, i % 2 ? c1 : c2);
  }
  obj(S, y, svg, [x - 2, y - 30, x + w + 2, y + 3], [x - 6, top, x + w + 6, y]);
  if (seller) S.extras.push({ x: x + r.range(14, w - 14), y: y - 20, behind: true });
}

function fountain(S, x, y, rx) {
  const ry = rx * 0.42;
  let svg = `<ellipse cx="${x}" cy="${y}" rx="${rx + 6}" ry="${ry + 4}" fill="#000" opacity=".15"/>`;
  svg += `<ellipse cx="${x}" cy="${y - 6}" rx="${rx}" ry="${ry}" fill="#9a958a"/><ellipse cx="${x}" cy="${y - 10}" rx="${rx}" ry="${ry}" fill="#c9c2b4"/>`;
  svg += `<ellipse cx="${x}" cy="${y - 10}" rx="${rx - 8}" ry="${ry - 5}" fill="#4aa3d1"/><ellipse cx="${x - rx * 0.3}" cy="${y - 13}" rx="${rx * 0.3}" ry="${ry * 0.25}" fill="#bfe8ff" opacity=".5"/>`;
  svg += rect(x - 6, y - 52, 12, 42, '#b8b0a2') + `<ellipse cx="${x}" cy="${y - 52}" rx="20" ry="6" fill="#c9c2b4"/>`;
  anim(S, [x - 40, y - 84, 80, 74], `<path d="M${x} ${y - 58}Q${x - 26} ${y - 80} ${x - 34} ${y - 16}M${x} ${y - 58}Q${x + 26} ${y - 80} ${x + 34} ${y - 16}M${x} ${y - 58}V${y - 74}" fill="none" stroke="#bfe8ff" stroke-width="3" opacity=".8"/>`,
    { type: 'bob', px: x, py: y - 16, period: 1100, phase: S.r.range(0, 6), ax: 0, ay: 0, rot: 0.03, sy: 0.07 });
  obj(S, y, svg, [x - rx - 4, y - ry - 12, x + rx + 4, y + 4], [x - rx, y - 80, x + rx, y]);
}

function domeTent(S, x, y, s = 1, color = '#e87d2f') {
  const dark = shade(color, -0.25);
  const svg = shadow(x, y, 30 * s, 7 * s)
    + path(`M${n1(x - 28 * s)} ${n1(y)}Q${n1(x - 26 * s)} ${n1(y - 36 * s)} ${n1(x)} ${n1(y - 38 * s)}Q${n1(x + 26 * s)} ${n1(y - 36 * s)} ${n1(x + 28 * s)} ${n1(y)}Z`, color)
    + path(`M${n1(x - 28 * s)} ${n1(y)}Q${n1(x - 6 * s)} ${n1(y - 30 * s)} ${n1(x + 28 * s)} ${n1(y)}`, 'none', `stroke="${dark}" stroke-width="${n1(1.4 * s)}"`)
    + path(`M${n1(x - 28 * s)} ${n1(y)}Q${n1(x + 6 * s)} ${n1(y - 30 * s)} ${n1(x + 28 * s)} ${n1(y)}`, 'none', `stroke="${dark}" stroke-width="${n1(1.4 * s)}"`)
    + path(`M${n1(x - 9 * s)} ${n1(y)}Q${n1(x)} ${n1(y - 26 * s)} ${n1(x + 9 * s)} ${n1(y)}Z`, shade(color, -0.45));
  obj(S, y, svg, [x - 28 * s, y - 14 * s, x + 28 * s, y + 3], [x - 28 * s, y - 38 * s, x + 28 * s, y]);
}

function foodTruck(S, x, y, s = 1, color = '#d94b3d') {
  const w = 120 * s, h = 58 * s;
  const svg = shadow(x + w / 2, y + 2, w / 2 + 8, 7)
    + rect(x, y - h, w, h - 8 * s, color, `rx="${n1(6 * s)}"`)
    + rect(x + 8 * s, y - h + 10 * s, w - 40 * s, 22 * s, '#2a2f36', `rx="${n1(2 * s)}"`)
    + rect(x + 10 * s, y - h + 12 * s, w - 44 * s, 18 * s, '#ffe8a0', 'opacity=".55"')
    + path(`M${n1(x + 4 * s)} ${n1(y - h + 8 * s)}H${n1(x + w - 28 * s)}L${n1(x + w - 24 * s)} ${n1(y - h - 4 * s)}H${n1(x)}Z`, shade(color, 0.3))
    + rect(x + w - 26 * s, y - h + 6 * s, 20 * s, 16 * s, '#bfe3f2', `rx="${n1(2 * s)}"`)
    + rect(x + 6 * s, y - h + 34 * s, w - 36 * s, 4 * s, '#c9c2b4')
    + circle(x + 24 * s, y - 6 * s, 8 * s, '#24262b') + circle(x + w - 24 * s, y - 6 * s, 8 * s, '#24262b')
    + circle(x + 24 * s, y - 6 * s, 3 * s, '#9aa0a8') + circle(x + w - 24 * s, y - 6 * s, 3 * s, '#9aa0a8');
  obj(S, y, svg, [x - 2, y - 20 * s, x + w + 2, y + 3], [x, y - h - 4 * s, x + w, y]);
}

function speaker(S, x, y, s = 1) {
  let svg = shadow(x, y, 18 * s, 4 * s);
  for (let i = 0; i < 3; i++) {
    svg += rect(x - 16 * s, y - (i + 1) * 26 * s, 32 * s, 25 * s, '#1c1e22', `rx="${n1(2 * s)}"`);
    svg += circle(x, y - (i + 0.5) * 26 * s, 8 * s, '#3a3f46') + circle(x, y - (i + 0.5) * 26 * s, 3 * s, '#111');
  }
  obj(S, y, svg, [x - 17 * s, y - 8, x + 17 * s, y + 3], [x - 16 * s, y - 78 * s, x + 16 * s, y]);
}

function dixi(S, x, y, color = '#2f6fd4') {
  const svg = shadow(x, y, 14, 3) + rect(x - 12, y - 46, 24, 46, color, 'rx="2"') + path(`M${x - 13} ${y - 46}Q${x} ${y - 54} ${x + 13} ${y - 46}Z`, shade(color, 0.25))
    + rect(x - 8, y - 40, 16, 36, shade(color, -0.12), 'rx="1.5"') + circle(x + 5, y - 22, 1.2, '#f2f2ee') + rect(x - 4, y - 38, 8, 3, '#4cd47b');
  obj(S, y, svg, [x - 13, y - 8, x + 13, y + 3], [x - 13, y - 54, x + 13, y]);
}

function bin(S, x, y, color = '#3b6b3a') {
  const svg = shadow(x, y, 7, 2) + path(`M${x - 6} ${y - 18}H${x + 6}L${x + 5} ${y}H${x - 5}Z`, color) + rect(x - 7, y - 20, 14, 3, shade(color, -0.25), 'rx="1"');
  obj(S, y, svg, [x - 6, y - 4, x + 6, y + 2], [x - 7, y - 20, x + 7, y]);
}

function fence(S, x0, x1, y, color = '#c9c2b4') {
  let svg = rect(x0, y - 16, x1 - x0, 2, color) + rect(x0, y - 7, x1 - x0, 2, color);
  for (let x = x0; x <= x1; x += 6) svg += rect(x, y - 16, 1.4, 16, color);
  obj(S, y, svg, [x0, y - 3, x1, y + 2], [x0, y - 16, x1, y]);
}

function balloons(S, x, y, s = 1) {
  const { r } = S;
  let svg = '';
  const colors = ['#d8262c', '#f3c623', '#3d6fd9', '#2f9e5b', '#e8508a', '#e87d2f', '#7a4fbf'];
  for (let i = 0; i < 9; i++) {
    const bx = x + r.range(-16, 16) * s, by = y - r.range(54, 80) * s;
    svg += path(`M${n1(x)} ${n1(y - 30 * s)}L${n1(bx)} ${n1(by + 6 * s)}`, 'none', 'stroke="#555" stroke-width=".5"');
    svg += `<ellipse cx="${n1(bx)}" cy="${n1(by)}" rx="${n1(5 * s)}" ry="${n1(6 * s)}" fill="${r.pick(colors)}"/>`;
    svg += circle(bx - 1.6 * s, by - 2 * s, 1.2 * s, '#fff', 'opacity=".5"');
  }
  anim(S, [x - 26 * s, y - 94 * s, 52 * s, 66 * s], svg, { type: 'bob', px: x, py: y - 30 * s, period: 2600, phase: r.range(0, 6), ax: 1.5, ay: 0, rot: 0.1, sy: 0 });
  return '';
}

function cart(S, x, y, color = '#f2f2ee', umbrella = ['#e8508a', '#f2f2ee'], extra = '') {
  const svg = shadow(x, y, 26, 5)
    + rect(x - 22, y - 30, 44, 22, color, 'rx="3"') + rect(x - 22, y - 30, 44, 4, shade(color, -0.15))
    + circle(x - 14, y - 6, 6, '#24262b') + circle(x + 14, y - 6, 6, '#24262b') + circle(x - 14, y - 6, 2, '#ccc') + circle(x + 14, y - 6, 2, '#ccc')
    + rect(x - 0.8, y - 70, 1.6, 40, '#ccc')
    + path(`M${x - 28} ${y - 62}Q${x} ${y - 88} ${x + 28} ${y - 62}Z`, umbrella[0])
    + path(`M${x - 10} ${y - 66}Q${x} ${y - 88} ${x + 10} ${y - 66}Z`, umbrella[1]) + extra;
  obj(S, y, svg, [x - 24, y - 12, x + 24, y + 3], [x - 28, y - 88, x + 28, y]);
}

function windbreak(S, x, y, w, c1, c2) {
  let svg = shadow(x + w / 2, y + 2, w / 2, 3);
  const panels = Math.max(3, Math.round(w / 20));
  for (let i = 0; i < panels; i++) {
    const px = x + (i * w) / panels;
    svg += rect(px, y - 22, w / panels, 20, i % 2 ? c1 : c2);
    svg += rect(px - 0.8, y - 26, 1.6, 26, '#8a6340');
  }
  svg += rect(x + w - 0.8, y - 26, 1.6, 26, '#8a6340');
  obj(S, y, svg, [x, y - 4, x + w, y + 2], [x, y - 26, x + w, y]);
}

function sandcastle(S, x, y, s = 1) {
  const c = '#d9b46a', d = '#c49a52';
  const svg = shadow(x, y, 18 * s, 4 * s) + rect(x - 16 * s, y - 12 * s, 32 * s, 12 * s, c)
    + rect(x - 18 * s, y - 22 * s, 9 * s, 22 * s, d) + rect(x + 9 * s, y - 22 * s, 9 * s, 22 * s, d) + rect(x - 6 * s, y - 28 * s, 12 * s, 16 * s, c)
    + path(`M${n1(x - 2 * s)} ${n1(y - 28 * s)}V${n1(y - 38 * s)}L${n1(x + 6 * s)} ${n1(y - 35 * s)}L${n1(x)} ${n1(y - 32 * s)}`, '#d94b3d', 'stroke="#555" stroke-width=".6"')
    + rect(x - 3 * s, y - 8 * s, 6 * s, 8 * s, '#8a6a3a');
  obj(S, y, svg, [x - 18 * s, y - 6 * s, x + 18 * s, y + 2], [x - 18 * s, y - 38 * s, x + 18 * s, y]);
}

function lifeguard(S, x, y) {
  const svg = shadow(x, y, 26, 6)
    + path(`M${x - 20} ${y}L${x - 12} ${y - 60}M${x + 20} ${y}L${x + 12} ${y - 60}M${x - 17} ${y - 20}H${x + 17}M${x - 15} ${y - 40}H${x + 15}`, 'none', 'stroke="#f2f2ee" stroke-width="3"')
    + rect(x - 18, y - 84, 36, 26, '#d94b3d', 'rx="2"') + rect(x - 14, y - 80, 28, 10, '#f2f2ee')
    + path(`M${x - 24} ${y - 84}L${x} ${y - 100}L${x + 24} ${y - 84}Z`, '#f2f2ee') + rect(x + 22, y - 112, 1.6, 30, '#555')
    + path(`M${x + 23.6} ${y - 112}L${x + 40} ${y - 106}L${x + 23.6} ${y - 100}Z`, '#d94b3d');
  obj(S, y, svg, [x - 22, y - 6, x + 22, y + 3], [x - 24, y - 112, x + 40, y]);
}

function trainSvg(r, x0, x1, y, color, stripe) {
  let svg = '';
  const carW = 300;
  for (let x = x0; x < x1; x += carW + 8) {
    const w = Math.min(carW, x1 - x);
    if (w < 80) break;
    svg += shadow(x + w / 2, y + 2, w / 2, 6);
    svg += rect(x, y - 70, w, 66, color, 'rx="10"') + rect(x, y - 30, w, 8, stripe);
    svg += rect(x, y - 74, w, 8, shade(color, -0.15), 'rx="4"');
    for (let wx = x + 16; wx < x + w - 30; wx += 34) {
      svg += rect(wx, y - 62, 26, 22, '#2a3442', 'rx="3"');
      // Hoofden achter de ramen (lijken op mensen, maar zijn het niet)
      if (r.chance(0.45)) {
        const hx = wx + r.range(7, 19), skin = r.pick(['#f6d3b3', '#e0ac7e', '#a8714a', '#6b4026', '#e8b48a']);
        svg += circle(hx, y - 46, 4.4, skin) + path(`M${n1(hx - 4.6)} ${y - 47}Q${n1(hx)} ${y - 54} ${n1(hx + 4.6)} ${y - 47}Z`, r.pick(['#1c1410', '#5a3b22', '#c08a45', '#f3c623', '#d94b3d']));
        svg += rect(hx - 6, y - 41, 12, 3, r.pick(['#3d6fd9', '#1fb5a8', '#d94b3d', '#24262b', '#7b3fb8']));
      }
      svg += rect(wx + 2, y - 60, 8, 18, '#fff', 'opacity=".12"');
    }
    svg += rect(x + w - 26, y - 62, 18, 52, shade(color, -0.2), 'rx="2"');
  }
  return svg;
}

function trainCars(S, x0, x1, y, color, stripe) {
  obj(S, y, trainSvg(S.r, x0, x1, y, color, stripe), [x0, y - 30, x1, y + 3], [x0, y - 74, x1, y]);
}

// Trein die over een leeg spoor voorbijkomt (en na een pauze weer)
function passingTrain(S, y, color, stripe) {
  const { r } = S;
  const len = r.range(900, 1400), speed = r.range(220, 320), gap = r.range(1500, 3500);
  const ltr = r.chance(0.5);
  const x0 = ltr ? -len - 20 : W + 20;
  const dist = (W + len + 40 + gap) * (ltr ? 1 : -1);
  anim(S, [x0, y - 78, len, 84], trainSvg(r, x0, x0 + len, y, color, stripe), { type: 'slide', dx: dist, dy: 0, period: Math.abs(dist) / speed * 1000, phase: r.range(0, 1) });
}

// Losse figuur (geen speler: niet aanklikbaar als JSON) voor bewegende onderdelen
function figureAt(x, y, spec, s) {
  return shadow(x, y, 8 * s, 2.4 * s) + `<g transform="translate(${n1(x)} ${n1(y)}) scale(${s.toFixed(3)})">${drawFigure(spec)}</g>`;
}
const persp = y => 0.84 + 0.28 * (y / H);

// Meeuwen die rondjes vliegen
function gulls(S, n, area, color = '#f2f2ee') {
  const { r } = S;
  for (let i = 0; i < n; i++) {
    const rx = r.range(60, 220), ry = r.range(25, 90);
    const cx = r.range(area[0] + rx, area[2] - rx), cy = r.range(area[1] + ry, area[3] - ry);
    const ang0 = r.range(0, Math.PI * 2), x = cx + Math.cos(ang0) * rx, y = cy + Math.sin(ang0) * ry;
    const svg = path(`M${n1(x - 8)} ${n1(y)}Q${n1(x - 4)} ${n1(y - 5)} ${n1(x)} ${n1(y)}Q${n1(x + 4)} ${n1(y - 5)} ${n1(x + 8)} ${n1(y)}`, 'none', `stroke="${color}" stroke-width="1.8"`);
    anim(S, [x - 10, y - 7, 20, 10], svg, { type: 'orbit', cx, cy, rx, ry, ang0, period: (r.chance(0.5) ? 1 : -1) * r.range(7000, 15000), bob: 4 });
  }
}

function table(S, x, y, round = true, color = '#c9a27a', chairColor = '#d94b3d') {
  const chair = (cx, cy) => rect(cx - 5, cy - 14, 10, 3, chairColor, 'rx="1"') + rect(cx - 5, cy - 9, 10, 2.5, shade(chairColor, -0.2)) + rect(cx - 4.6, cy - 7, 1.4, 7, '#555') + rect(cx + 3.2, cy - 7, 1.4, 7, '#555');
  let svg = shadow(x, y, round ? 26 : 34, 7);
  svg += chair(x - 12, y - 14) + chair(x + 12, y - 14);
  if (round) svg += `<ellipse cx="${x}" cy="${y - 16}" rx="20" ry="8" fill="${color}"/><ellipse cx="${x}" cy="${y - 17.5}" rx="20" ry="8" fill="${shade(color, 0.12)}"/>`;
  else svg += rect(x - 30, y - 24, 60, 12, shade(color, 0.12), 'rx="2"') + rect(x - 30, y - 13, 60, 3, color);
  svg += rect(x - 1.4, y - 10, 2.8, 10, '#555');
  const { r } = S;
  for (let i = 0; i < 3; i++) if (r.chance(0.7)) svg += `<ellipse cx="${n1(x + r.range(-12, 12))}" cy="${n1(y - 18 + r.range(-2, 2))}" rx="3.4" ry="1.6" fill="#f2f2ee"/>` + circle(x + r.range(-10, 10), y - 19, 1.4, r.pick(['#d8262c', '#f3c623', '#7dc242', '#8a5a34']));
  svg += chair(x - 18, y + 2) + chair(x + 18, y + 2);
  obj(S, y, svg, [x - 28, y - 22, x + 28, y + 4], [x - 30, y - 26, x + 30, y + 4]);
}

function vending(S, x, y, color = '#d94b3d') {
  const { r } = S;
  let svg = shadow(x, y, 16, 3) + rect(x - 14, y - 62, 28, 62, color, 'rx="2"') + rect(x - 11, y - 58, 16, 40, '#2a3442');
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) svg += rect(x - 10 + j * 5, y - 56 + i * 10, 4, 7, r.pick(['#f3c623', '#d94b3d', '#3d6fd9', '#2f9e5b', '#f2f2ee']));
  svg += rect(x + 7, y - 56, 5, 16, '#cfcfcf') + rect(x - 10, y - 12, 18, 6, '#111');
  obj(S, y, svg, [x - 15, y - 8, x + 15, y + 3], [x - 14, y - 62, x + 14, y]);
}

function plant(S, x, y, s = 1) {
  let svg = shadow(x, y, 10 * s, 2.5 * s) + path(`M${n1(x - 8 * s)} ${n1(y - 14 * s)}H${n1(x + 8 * s)}L${n1(x + 6 * s)} ${n1(y)}H${n1(x - 6 * s)}Z`, '#b8643a');
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI / 2 + (i - 3) * 0.38;
    svg += `<ellipse cx="${n1(x + Math.cos(a) * 12 * s)}" cy="${n1(y - 14 * s + Math.sin(a) * 16 * s)}" rx="${n1(3.5 * s)}" ry="${n1(9 * s)}" transform="rotate(${n1(a * 180 / Math.PI + 90)} ${n1(x + Math.cos(a) * 12 * s)} ${n1(y - 14 * s + Math.sin(a) * 16 * s)})" fill="${i % 2 ? '#3f8f3a' : '#2f7a33'}"/>`;
  }
  obj(S, y, svg, [x - 8 * s, y - 5 * s, x + 8 * s, y + 2], [x - 14 * s, y - 34 * s, x + 14 * s, y]);
}

function caravan(S, x, y, color = '#f2efe6') {
  const svg = shadow(x + 55, y + 2, 64, 7) + rect(x, y - 54, 110, 46, color, 'rx="14"') + rect(x, y - 30, 110, 6, '#3d8fd9')
    + rect(x + 14, y - 46, 30, 14, '#5a6b7a', 'rx="3"') + rect(x + 58, y - 46, 30, 14, '#5a6b7a', 'rx="3"') + rect(x + 92, y - 44, 12, 34, shade(color, -0.12), 'rx="2"')
    + circle(x + 40, y - 6, 8, '#24262b') + circle(x + 40, y - 6, 3, '#9aa0a8') + path(`M${x} ${y - 14}L${x - 18} ${y - 8}`, 'none', 'stroke="#555" stroke-width="2.4"');
  obj(S, y, svg, [x - 2, y - 18, x + 112, y + 3], [x - 18, y - 54, x + 110, y]);
}

function campfire(S, x, y) {
  let svg = '';
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    svg += `<ellipse cx="${n1(x + Math.cos(a) * 12)}" cy="${n1(y + Math.sin(a) * 5)}" rx="4" ry="3" fill="#8a8f96"/>`;
  }
  svg += path(`M${x - 9} ${y + 1}L${x + 9} ${y - 5}M${x - 9} ${y - 5}L${x + 9} ${y + 1}`, 'none', 'stroke="#6b4226" stroke-width="3.4" stroke-linecap="round"');
  const flame = path(`M${x - 7} ${y - 2}Q${x - 8} ${y - 14} ${x - 1} ${y - 22}Q${x + 1} ${y - 12} ${x + 4} ${y - 16}Q${x + 9} ${y - 8} ${x + 7} ${y - 2}Z`, '#ff8a2a')
    + path(`M${x - 3} ${y - 2}Q${x - 4} ${y - 9} ${x} ${y - 14}Q${x + 4} ${y - 8} ${x + 3} ${y - 2}Z`, '#ffe066');
  anim(S, [x - 12, y - 28, 24, 28], flame, { type: 'bob', px: x, py: y - 2, period: 420, phase: S.r.range(0, 6), ax: 0.8, ay: 0, rot: 0.08, sy: 0.16 });
  obj(S, y, svg, [x - 16, y - 7, x + 16, y + 7], [x - 16, y - 22, x + 16, y + 7]);
  S.lights.push([x, y - 8, 70, '#ffb050']);
}

function logSeat(S, x, y) {
  const svg = shadow(x, y + 1, 16, 3) + rect(x - 15, y - 7, 30, 7, '#7a4a2a', 'rx="3.5"') + `<ellipse cx="${x + 15}" cy="${y - 3.5}" rx="2.4" ry="3.5" fill="#c99a6a"/>`;
  obj(S, y, svg, [x - 15, y - 4, x + 15, y + 2], [x - 15, y - 7, x + 15, y]);
}

function picnicTable(S, x, y, color = '#9a6a3a') {
  const svg = shadow(x, y, 32, 6) + rect(x - 30, y - 6, 60, 4, shade(color, -0.1)) + rect(x - 26, y - 22, 52, 9, color) + rect(x - 26, y - 22, 52, 2, shade(color, 0.2))
    + rect(x - 22, y - 13, 3, 13, shade(color, -0.3)) + rect(x + 19, y - 13, 3, 13, shade(color, -0.3)) + rect(x - 30, y - 30, 60, 4, shade(color, -0.1));
  obj(S, y, svg, [x - 30, y - 30, x + 30, y + 2], [x - 30, y - 30, x + 30, y]);
}

function container(S, x, y, w, color, stack = 1) {
  let svg = shadow(x + w / 2, y + 2, w / 2 + 6, 6);
  for (let i = 0; i < stack; i++) {
    const top = y - (i + 1) * 46, c = i === 0 ? color : S.r.pick(['#d94b3d', '#3d6fd9', '#2f9e5b', '#e87d2f', '#f3c623', '#7a4fbf', '#8a8f96', '#1fb5a8']);
    svg += rect(x, top, w, 45, c) + rect(x, top, w, 4, shade(c, 0.2));
    for (let rx = x + 6; rx < x + w - 4; rx += 7) svg += rect(rx, top + 6, 2, 36, shade(c, -0.2));
    svg += rect(x + w - 16, top + 6, 2, 36, '#2a2a2a', 'opacity=".4"');
  }
  obj(S, y, svg, [x - 2, y - 30, x + w + 2, y + 3], [x, y - stack * 46, x + w, y]);
}

function crates(S, x, y) {
  const { r } = S;
  let svg = shadow(x + 12, y, 18, 4);
  const box = (bx, by) => rect(bx, by - 14, 16, 14, '#b88a52') + path(`M${bx} ${by - 14}L${bx + 16} ${by}M${bx + 16} ${by - 14}L${bx} ${by}`, 'none', 'stroke="#8a6340" stroke-width="1.2"') + rect(bx, by - 14, 16, 14, 'none', 'stroke="#8a6340" stroke-width="1.2"');
  svg += box(x, y) + box(x + 17, y);
  if (r.chance(0.6)) svg += box(x + 8, y - 14);
  obj(S, y, svg, [x - 2, y - 8, x + 34, y + 2], [x, y - 28, x + 34, y]);
}

function bollard(S, x, y) {
  const svg = shadow(x, y, 5, 1.6) + rect(x - 3.4, y - 10, 6.8, 10, '#2a2f36', 'rx="2"') + `<ellipse cx="${x}" cy="${y - 10}" rx="4.6" ry="1.8" fill="#3a3f46"/>`;
  obj(S, y, svg, [x - 4, y - 3, x + 4, y + 2], [x - 5, y - 12, x + 5, y]);
}

function snowman(S, x, y, s = 1) {
  const { r } = S;
  const svg = shadow(x, y, 14 * s, 3.5 * s) + circle(x, y - 10 * s, 11 * s, '#f7fafc') + circle(x, y - 27 * s, 8 * s, '#f7fafc') + circle(x, y - 40 * s, 6 * s, '#f7fafc')
    + circle(x - 2 * s, y - 41 * s, 0.9 * s, '#222') + circle(x + 2 * s, y - 41 * s, 0.9 * s, '#222') + path(`M${n1(x)} ${n1(y - 39 * s)}L${n1(x + 6 * s)} ${n1(y - 38 * s)}L${n1(x)} ${n1(y - 37.6 * s)}Z`, '#f28a2a')
    + rect(x - 6 * s, y - 34 * s, 12 * s, 2.6 * s, r.pick(['#d94b3d', '#2f9e5b', '#3d6fd9'])) + circle(x, y - 27 * s, 1 * s, '#222') + circle(x, y - 23 * s, 1 * s, '#222')
    + rect(x - 4.4 * s, y - 52 * s, 8.8 * s, 8 * s, '#24262b') + rect(x - 6.6 * s, y - 45 * s, 13.2 * s, 1.6 * s, '#24262b')
    + path(`M${n1(x - 8 * s)} ${n1(y - 28 * s)}L${n1(x - 17 * s)} ${n1(y - 36 * s)}M${n1(x + 8 * s)} ${n1(y - 28 * s)}L${n1(x + 17 * s)} ${n1(y - 34 * s)}`, 'none', `stroke="#6b4226" stroke-width="${n1(1.4 * s)}"`);
  obj(S, y, svg, [x - 11 * s, y - 5 * s, x + 11 * s, y + 2], [x - 17 * s, y - 52 * s, x + 17 * s, y]);
}

function chalet(S, x, y, w, color = '#8a5a34', roof = '#5a3a24', snow = true) {
  const h = 46;
  let svg = shadow(x + w / 2, y + 2, w / 2 + 6, 6) + rect(x, y - h, w, h, color);
  for (let ly = y - h + 6; ly < y; ly += 6) svg += rect(x, ly, w, 1, shade(color, -0.2));
  svg += rect(x + 10, y - h + 10, w - 20, 16, '#2a2018') + rect(x + 12, y - h + 12, w - 24, 12, '#ffe8a0', 'opacity=".55"');
  svg += rect(x + 6, y - h + 26, w - 12, 4, shade(color, 0.15));
  svg += path(`M${x - 8} ${y - h}L${x + w / 2} ${y - h - 30}L${x + w + 8} ${y - h}Z`, roof);
  if (snow) svg += path(`M${x - 8} ${y - h}L${x + w / 2} ${y - h - 30}L${x + w + 8} ${y - h}L${x + w + 2} ${y - h + 3}L${x + w / 2} ${y - h - 24}L${x - 2} ${y - h + 3}Z`, '#f4f8fb');
  obj(S, y, svg, [x - 2, y - 24, x + w + 2, y + 3], [x - 8, y - h - 30, x + w + 8, y]);
  S.extras.push({ x: x + w / 2 + S.r.range(-w / 4, w / 4), y: y - 22, behind: true });
}

function slide(S, x, y) {
  const svg = shadow(x + 10, y, 30, 6) + path(`M${x - 18} ${y}V${y - 48}M${x - 6} ${y}V${y - 48}`, 'none', 'stroke="#9aa0a8" stroke-width="2.4"')
    + path(`M${x - 18} ${y - 12}H${x - 6}M${x - 18} ${y - 24}H${x - 6}M${x - 18} ${y - 36}H${x - 6}`, 'none', 'stroke="#9aa0a8" stroke-width="1.6"')
    + rect(x - 20, y - 50, 16, 4, '#d94b3d') + path(`M${x - 6} ${y - 48}Q${x + 14} ${y - 40} ${x + 22} ${y - 4}H${x + 30}Q${x + 20} ${y - 46} ${x - 6} ${y - 52}Z`, '#f3c623');
  obj(S, y, svg, [x - 20, y - 6, x + 30, y + 2], [x - 20, y - 52, x + 30, y]);
}

function swing(S, x, y) {
  const svg = shadow(x, y, 30, 5) + path(`M${x - 28} ${y}L${x - 22} ${y - 50}L${x - 16} ${y}M${x + 28} ${y}L${x + 22} ${y - 50}L${x + 16} ${y}M${x - 22} ${y - 50}H${x + 22}`, 'none', 'stroke="#d94b3d" stroke-width="2.6"')
    + path(`M${x - 12} ${y - 50}V${y - 14}M${x - 4} ${y - 50}V${y - 14}M${x + 4} ${y - 50}V${y - 16}M${x + 12} ${y - 50}V${y - 16}`, 'none', 'stroke="#777" stroke-width=".8"')
    + rect(x - 13, y - 14, 10, 2.4, '#24262b') + rect(x + 3, y - 16, 10, 2.4, '#24262b');
  obj(S, y, svg, [x - 28, y - 4, x + 28, y + 2], [x - 28, y - 50, x + 28, y]);
}

function ferrisWheel(S, cx, baseY, rad) {
  const { r } = S;
  const cy = baseY - rad - 30;
  const period = 42000;
  let svg = shadow(cx, baseY, rad * 0.7, 14);
  svg += path(`M${cx - rad * 0.55} ${baseY}L${cx} ${cy}L${cx + rad * 0.55} ${baseY}`, 'none', 'stroke="#c9c2b4" stroke-width="7"');
  svg += rect(cx - 50, baseY - 20, 100, 20, '#3d6fd9', 'rx="3"') + rect(cx - 46, baseY - 26, 92, 6, '#f3c623');
  obj(S, baseY, svg, [cx - rad * 0.6, baseY - 24, cx + rad * 0.6, baseY + 4], [cx - rad - 14, cy - rad - 14, cx + rad + 14, baseY]);
  // Het wiel zelf draait; de gondels hangen aan het rad en blijven rechtop
  const n = 16, colors = ['#d94b3d', '#f3c623', '#3d6fd9', '#2f9e5b', '#e8508a', '#e87d2f', '#7a4fbf', '#1fb5a8'];
  let rim = circle(cx, cy, rad, 'none', 'stroke="#f2f2ee" stroke-width="5"') + circle(cx, cy, rad * 0.88, 'none', 'stroke="#d94b3d" stroke-width="2"');
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.1;
    const gx = cx + Math.cos(a) * rad, gy = cy + Math.sin(a) * rad;
    rim += path(`M${cx} ${cy}L${n1(gx)} ${n1(gy)}`, 'none', 'stroke="#f2f2ee" stroke-width="1.6"');
    let g = circle(gx, gy, 3, '#ffe8a0');
    g += rect(gx - 12, gy + 4, 24, 18, colors[i % colors.length], 'rx="5"') + rect(gx - 9, gy + 6, 18, 8, '#2a3442', 'rx="2"') + path(`M${n1(gx)} ${n1(gy)}V${n1(gy + 4)}`, 'none', 'stroke="#555" stroke-width="1.4"');
    if (r.chance(0.5)) g += circle(gx + r.range(-4, 4), gy + 11, 2.6, r.pick(['#f6d3b3', '#a8714a', '#e0ac7e']));
    anim(S, [gx - 14, gy - 5, 28, 30], g, { type: 'orbit', cx, cy, rx: rad, ry: rad, ang0: a, period, bob: 0 });
  }
  rim += circle(cx, cy, 12, '#9aa0a8') + circle(cx, cy, 5, '#555');
  anim(S, [cx - rad - 6, cy - rad - 6, rad * 2 + 12, rad * 2 + 12], rim, { type: 'spin', px: cx, py: cy, period });
  for (let i = 0; i < 8; i++) S.lights.push([cx + Math.cos(i / 8 * Math.PI * 2) * rad, cy + Math.sin(i / 8 * Math.PI * 2) * rad, 30, '#ffd070']);
}

function carousel(S, cx, baseY, rad) {
  const { r } = S;
  const ry = rad * 0.32;
  let svg = `<ellipse cx="${cx}" cy="${baseY}" rx="${rad + 10}" ry="${ry + 6}" fill="#000" opacity=".2"/>`;
  svg += `<ellipse cx="${cx}" cy="${baseY - 4}" rx="${rad}" ry="${ry}" fill="#8a3b2a"/><ellipse cx="${cx}" cy="${baseY - 10}" rx="${rad}" ry="${ry}" fill="#c9a27a"/>`;
  const poles = 10;
  for (let i = 0; i < poles; i++) {
    const a = (i / poles) * Math.PI * 2;
    const px = cx + Math.cos(a) * rad * 0.82, py = baseY - 10 + Math.sin(a) * ry * 0.8;
    let horse = rect(px - 1.2, py - 70, 2.4, 70, '#f3c623');
    const hy = py - 26 - r.range(0, 10);
    horse += path(`M${n1(px - 12)} ${n1(hy)}Q${n1(px)} ${n1(hy - 6)} ${n1(px + 12)} ${n1(hy)}L${n1(px + 14)} ${n1(hy - 8)}L${n1(px + 10)} ${n1(hy - 10)}L${n1(px + 9)} ${n1(hy - 3)}Q${n1(px)} ${n1(hy - 10)} ${n1(px - 10)} ${n1(hy - 3)}Z`, r.pick(['#f2f2ee', '#f3c623', '#c97a2a', '#24262b']));
    horse += path(`M${n1(px - 9)} ${n1(hy)}V${n1(hy + 8)}M${n1(px + 9)} ${n1(hy)}V${n1(hy + 8)}`, 'none', 'stroke="#555" stroke-width="1.4"');
    anim(S, [px - 16, py - 74, 32, 86], horse, { type: 'orbit', cx, cy: baseY - 10, rx: rad * 0.82, ry: ry * 0.8, ang0: a, period: -9000, bob: 3 });
  }
  svg += rect(cx - 10, baseY - 92, 20, 82, '#d94b3d');
  const top = baseY - 92, segs = 12;
  for (let i = 0; i < segs; i++) {
    const x0 = cx - rad - 6 + (i * (2 * rad + 12)) / segs, x1 = cx - rad - 6 + ((i + 1) * (2 * rad + 12)) / segs;
    svg += path(`M${cx} ${top - 50}L${n1(x0)} ${top}L${n1(x1)} ${top}Z`, i % 2 ? '#d94b3d' : '#f2f2ee');
    svg += path(`M${n1(x0)} ${top}H${n1(x1)}Q${n1((x0 + x1) / 2)} ${top + 10} ${n1(x0)} ${top}Z`, i % 2 ? '#f2f2ee' : '#d94b3d');
  }
  svg += circle(cx, top - 52, 5, '#f3c623');
  obj(S, baseY, svg, [cx - rad, baseY - ry - 10, cx + rad, baseY + ry - 4], [cx - rad - 6, top - 56, cx + rad + 6, baseY]);
  S.lights.push([cx, top - 10, 120, '#ffd070']);
}

function canalHouses(S, y0, height) {
  const { r } = S;
  let svg = '';
  let x = -20;
  const bricks = ['#8a3b2a', '#a0522d', '#6b2f24', '#c9a27a', '#3b3b3b', '#efe4cc', '#7a3a2a', '#5a4a3a', '#b8643a'];
  while (x < W + 20) {
    const w = r.range(80, 130), h = height - r.range(0, 70), c = r.pick(bricks);
    const top = y0 + height - h;
    svg += rect(x, top, w, h, c);
    const gable = r.pick(['step', 'bell', 'neck', 'flat']);
    if (gable === 'step') svg += path(`M${n1(x)} ${n1(top)}V${n1(top - 10)}H${n1(x + w * 0.15)}V${n1(top - 20)}H${n1(x + w * 0.3)}V${n1(top - 30)}H${n1(x + w * 0.7)}V${n1(top - 20)}H${n1(x + w * 0.85)}V${n1(top - 10)}H${n1(x + w)}V${n1(top)}Z`, c);
    else if (gable === 'bell') svg += path(`M${n1(x)} ${n1(top)}Q${n1(x + w * 0.2)} ${n1(top - 6)} ${n1(x + w * 0.25)} ${n1(top - 26)}Q${n1(x + w * 0.5)} ${n1(top - 44)} ${n1(x + w * 0.75)} ${n1(top - 26)}Q${n1(x + w * 0.8)} ${n1(top - 6)} ${n1(x + w)} ${n1(top)}Z`, c);
    else if (gable === 'neck') svg += path(`M${n1(x)} ${n1(top)}H${n1(x + w * 0.25)}V${n1(top - 30)}H${n1(x + w * 0.75)}V${n1(top)}H${n1(x + w)}Z`, c) + path(`M${n1(x + w * 0.25)} ${n1(top - 30)}Q${n1(x + w * 0.5)} ${n1(top - 44)} ${n1(x + w * 0.75)} ${n1(top - 30)}Z`, '#f2efe6');
    svg += rect(x, top, w, 3, '#f2efe6', 'opacity=".7"');
    const cols = Math.max(2, Math.floor(w / 30));
    for (let wy = top + 14; wy < y0 + height - 50; wy += 36) {
      for (let i = 0; i < cols; i++) {
        const wx = x + (w / cols) * (i + 0.5) - 8;
        svg += rect(wx - 2, wy - 2, 20, 26, '#f2efe6') + rect(wx, wy, 16, 22, r.chance(0.2) ? '#ffe8a0' : '#3a4a5a') + path(`M${n1(wx + 8)} ${wy}V${wy + 22}M${n1(wx)} ${wy + 11}H${n1(wx + 16)}`, 'none', 'stroke="#f2efe6" stroke-width="1.4"');
      }
    }
    svg += rect(x + w / 2 - 9, y0 + height - 40, 18, 40, r.pick(['#2f4b2a', '#3a2418', '#1f3a5f', '#6b1f1f']), 'rx="2"');
    x += w;
  }
  S.ground.push(svg);
}

function garland(S, x0, y0, x1, y1, sag, kind = 'flags') {
  const { r } = S;
  const colors = ['#d94b3d', '#f3c623', '#3d6fd9', '#2f9e5b', '#e8508a', '#e87d2f', '#f2f2ee'];
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2 + sag;
  let svg = path(`M${n1(x0)} ${n1(y0)}Q${n1(mx)} ${n1(my + sag)} ${n1(x1)} ${n1(y1)}`, 'none', 'stroke="#333" stroke-width="1"');
  const n = Math.round(Math.hypot(x1 - x0, y1 - y0) / 18);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const x = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * mx + t * t * x1;
    const y = (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * (my + sag) + t * t * y1;
    if (kind === 'flags') svg += path(`M${n1(x - 5)} ${n1(y)}H${n1(x + 5)}L${n1(x)} ${n1(y + 11)}Z`, r.pick(colors));
    else {
      svg += circle(x, y + 2, 2.6, r.pick(['#ffd23f', '#ff6b5a', '#7fd3ff', '#9cff8a', '#ffb0e0']));
      S.lights.push([x, y + 2, 14, '#ffe08a']);
    }
  }
  S.overlay.push(svg);
}

// =====================================================
// EXTRA OBJECTEN & DIEREN (nieuwe thema's)
// =====================================================
function signpost(S, x, y, s = 1, accent = '#d94b3d') {
  const svg = shadow(x, y, 7 * s, 2 * s)
    + rect(x - 1.6 * s, y - 46 * s, 3.2 * s, 46 * s, '#8a6340')
    + rect(x - 14 * s, y - 57 * s, 28 * s, 17 * s, accent, `rx="${n1(2 * s)}"`)
    + circle(x, y - 48.5 * s, 4.2 * s, '#f2f2ee')
    + rect(x - 8 * s, y - 69 * s, 16 * s, 3 * s, '#6b4226', 'rx="1"')
    + rect(x - 8 * s, y - 63 * s, 10 * s, 3 * s, '#6b4226', 'rx="1"');
  obj(S, y, svg, [x - 2 * s, y - 4 * s, x + 2 * s, y + 2], [x - 14 * s, y - 70 * s, x + 14 * s, y]);
}

function rock(S, x, y, s = 1, color = '#8a8f96') {
  const d = shade(color, -0.18), l = shade(color, 0.2);
  const svg = shadow(x, y, 15 * s, 4 * s)
    + path(`M${n1(x - 15 * s)} ${n1(y)}Q${n1(x - 17 * s)} ${n1(y - 12 * s)} ${n1(x - 4 * s)} ${n1(y - 18 * s)}Q${n1(x + 8 * s)} ${n1(y - 20 * s)} ${n1(x + 16 * s)} ${n1(y - 7 * s)}Q${n1(x + 13 * s)} ${n1(y + 1)} ${n1(x + 7 * s)} ${n1(y)}Z`, color)
    + path(`M${n1(x - 10 * s)} ${n1(y - 9 * s)}Q${n1(x - 2 * s)} ${n1(y - 16 * s)} ${n1(x + 6 * s)} ${n1(y - 13 * s)}Q${n1(x + 1 * s)} ${n1(y - 8 * s)} ${n1(x - 4 * s)} ${n1(y - 6 * s)}Z`, l, 'opacity=".5"')
    + path(`M${n1(x + 4 * s)} ${n1(y - 2 * s)}L${n1(x + 13 * s)} ${n1(y - 6 * s)}`, 'none', `stroke="${d}" stroke-width="${n1(1.4 * s)}"`);
  obj(S, y, svg, [x - 13 * s, y - 6 * s, x + 13 * s, y + 2], [x - 17 * s, y - 20 * s, x + 17 * s, y]);
}

function butterflies(S, n, area = [0, 0, W, H], colors = ['#f3c623', '#e8508a', '#7fd3ff', '#f2f2ee', '#ff9a3c', '#9cff8a']) {
  const { r } = S;
  for (let i = 0; i < n; i++) {
    const x = r.range(area[0], area[2]), y = r.range(area[1], area[3]);
    const c = r.pick(colors);
    const svg = path(`M${n1(x)} ${n1(y)}Q${n1(x - 7)} ${n1(y - 7)} ${n1(x - 8)} ${n1(y + 1)}Q${n1(x - 4)} ${n1(y + 3)} ${n1(x)} ${n1(y)}Z`, c, 'opacity=".9"')
      + path(`M${n1(x)} ${n1(y)}Q${n1(x + 7)} ${n1(y - 7)} ${n1(x + 8)} ${n1(y + 1)}Q${n1(x + 4)} ${n1(y + 3)} ${n1(x)} ${n1(y)}Z`, c, 'opacity=".8"')
      + path(`M${n1(x)} ${n1(y)}v3`, 'none', 'stroke="#3b2a1e" stroke-width=".7"');
    anim(S, [x - 10, y - 9, 20, 16], svg, { type: 'bob', px: x, py: y, period: r.range(1400, 2600), phase: r.range(0, 6), ax: r.range(18, 55), ay: r.range(8, 26), rot: 0.25, sy: 0.3 });
  }
}

// --- Dieren (allemaal bewegend, voor de dierentuin en de boerderij) ---
function giraffe(S, x, y, s = 1, flip = false) {
  const { r } = S;
  let body = '';
  body += rect(-16, -42, 4, 42, '#d9a441') + rect(-9, -42, 4, 42, '#d9a441') + rect(7, -42, 4, 42, '#c99436') + rect(14, -42, 4, 42, '#c99436');
  body += rect(-16, -3, 4.5, 3, '#5a3a24') + rect(-9, -3, 4.5, 3, '#5a3a24') + rect(7, -3, 4.5, 3, '#5a3a24') + rect(14, -3, 4.5, 3, '#5a3a24');
  body += '<ellipse cx="0" cy="-50" rx="19" ry="11" fill="#e6b24a"/>';
  body += path('M9 -57L15 -96L23 -94L18 -54Z', '#e6b24a');
  body += path('M10 -58L15 -97L18 -96L14 -57Z', '#8a5a2a');
  body += '<ellipse cx="23" cy="-97" rx="8" ry="5" fill="#e6b24a"/><ellipse cx="29" cy="-95" rx="4.4" ry="3.6" fill="#f0c56a"/>';
  body += circle(24, -99, 1.1, '#2a1d14') + '<ellipse cx="20" cy="-102" rx="2.6" ry="1.6" fill="#c99436"/>';
  body += path('M20 -103v-5M25 -102v-5', 'none', 'stroke="#5a3a24" stroke-width="1.4" stroke-linecap="round"') + circle(20, -108, 1.4, '#5a3a24') + circle(25, -107, 1.4, '#5a3a24');
  body += path('M-18 -54q-8 6 -4 16', 'none', 'stroke="#c99436" stroke-width="1.6" stroke-linecap="round"') + circle(-21, -37, 1.8, '#8a5a2a');
  for (let i = 0; i < 9; i++) body += `<ellipse cx="${n1(r.range(-13, 13))}" cy="${n1(r.range(-57, -44))}" rx="${n1(r.range(2, 4))}" ry="${n1(r.range(1.6, 3))}" fill="#9a6428"/>`;
  for (let i = 0; i < 4; i++) body += circle(r.range(14, 20), r.range(-88, -64), r.range(1.2, 2.2), '#9a6428');
  const svg = shadow(x, y, 20 * s, 5 * s, 0.18) + `<g transform="translate(${n1(x)} ${n1(y)}) scale(${flip ? -s : s} ${s})">${body}</g>`;
  anim(S, [x - 36 * s, y - 114 * s, 72 * s, 118 * s], svg, { type: 'bob', px: x, py: y, period: r.range(3400, 5200), phase: r.range(0, 6), ax: 0, ay: 0, rot: 0.016, sy: 0.008 });
}

function zebra(S, x, y, s = 1, flip = false) {
  const { r } = S;
  let body = '';
  body += rect(-15, -30, 3.6, 30, '#f2f2ee') + rect(-9, -30, 3.6, 30, '#f2f2ee') + rect(7, -30, 3.6, 30, '#e8e8e2') + rect(13, -30, 3.6, 30, '#e8e8e2');
  body += rect(-15, -3, 4.2, 3, '#24262b') + rect(-9, -3, 4.2, 3, '#24262b') + rect(7, -3, 4.2, 3, '#24262b') + rect(13, -3, 4.2, 3, '#24262b');
  body += '<ellipse cx="0" cy="-39" rx="18" ry="10" fill="#f2f2ee"/>';
  body += path('M8 -45L15 -66L23 -64L17 -41Z', '#f2f2ee');
  body += '<ellipse cx="23" cy="-67" rx="7" ry="4.6" fill="#f2f2ee"/><ellipse cx="28" cy="-64.6" rx="3.6" ry="2.8" fill="#e8e8e2"/>';
  body += circle(24, -69, 1, '#2a1d14') + path('M14 -67v-3M17 -66v-3', 'none', 'stroke="#f2f2ee" stroke-width="1.6" stroke-linecap="round"');
  for (let i = 0; i < 7; i++) {
    const sx = r.range(-13, 12);
    body += path(`M${n1(sx)} -46q${n1(r.range(-2, 2))} 7 ${n1(r.range(-1.5, 1.5))} 14`, 'none', 'stroke="#24262b" stroke-width="2.4" stroke-linecap="round"');
  }
  for (let i = 0; i < 3; i++) body += path(`M${n1(13 + i * 3)} ${n1(-62 + i * 5)}l4 4`, 'none', 'stroke="#24262b" stroke-width="2" stroke-linecap="round"');
  body += path('M-17 -42q-7 5 -3 14', 'none', 'stroke="#24262b" stroke-width="1.6" stroke-linecap="round"') + path('M-19 -28l-2 6', 'none', 'stroke="#24262b" stroke-width="1.6" stroke-linecap="round"');
  body += path('M9 -47L15 -67L18 -66L13 -46Z', '#24262b');
  const svg = shadow(x, y, 18 * s, 4.6 * s, 0.18) + `<g transform="translate(${n1(x)} ${n1(y)}) scale(${flip ? -s : s} ${s})">${body}</g>`;
  anim(S, [x - 32 * s, y - 76 * s, 64 * s, 80 * s], svg, { type: 'bob', px: x, py: y, period: r.range(2800, 4600), phase: r.range(0, 6), ax: 0, ay: 0, rot: 0.018, sy: 0.008 });
}

function elephant(S, x, y, s = 1, flip = false) {
  let body = '';
  body += rect(-23, -33, 11, 33, '#7b828a', 'rx="3"') + rect(-7, -33, 11, 33, '#7b828a', 'rx="3"') + rect(11, -33, 11, 33, '#858c94', 'rx="3"');
  body += '<ellipse cx="0" cy="-44" rx="27" ry="21" fill="#8a9199"/>';
  body += '<ellipse cx="-2" cy="-51" rx="17" ry="10" fill="#949ba3" opacity=".5"/>';
  body += path('M-26 -48q-8 5 -5 16', 'none', 'stroke="#7b828a" stroke-width="2" stroke-linecap="round"') + circle(-31, -31, 2, '#6b727a');
  body += '<ellipse cx="14" cy="-52" rx="11" ry="15" fill="#747b83"/><circle cx="25" cy="-52" r="15" fill="#8a9199"/>';
  body += path('M35 -48q12 8 7 22q-2 9 -10 12q-3 -1 -1 -5q6 -3 7 -9q3 -11 -7 -16Z', '#8a9199');
  body += path('M33 -42l9 3', 'none', 'stroke="#f2efe6" stroke-width="2.4" stroke-linecap="round"');
  body += circle(30, -55, 1.5, '#24262b') + circle(30.4, -55.4, 0.4, '#fff');
  for (const tx of [-22, -6, 12]) body += circle(tx + 4, -1.4, 1.8, '#d9d4cc');
  const svg = shadow(x, y, 28 * s, 6 * s, 0.2) + `<g transform="translate(${n1(x)} ${n1(y)}) scale(${flip ? -s : s} ${s})">${body}</g>`;
  anim(S, [x - 46 * s, y - 72 * s, 92 * s, 76 * s], svg, { type: 'bob', px: x, py: y, period: S.r.range(3800, 5600), phase: S.r.range(0, 6), ax: 0, ay: 0, rot: 0.012, sy: 0.008 });
}

function penguin(S, x, y, s = 1, flip = false) {
  let body = '';
  body += '<ellipse cx="0" cy="-21" rx="10" ry="19" fill="#24262b"/>';
  body += '<ellipse cx="2" cy="-18" rx="6.6" ry="14" fill="#f5f5f2"/>';
  body += '<ellipse cx="-9" cy="-22" rx="2.8" ry="9" fill="#1a1c20" transform="rotate(18 -9 -22)"/><ellipse cx="10" cy="-22" rx="2.8" ry="9" fill="#1a1c20" transform="rotate(-18 10 -22)"/>';
  body += '<ellipse cx="2" cy="-34" rx="6.4" ry="5" fill="#f5f5f2"/>';
  body += circle(-0.4, -35.6, 1, '#24262b') + circle(4.4, -35.6, 1, '#24262b');
  body += path('M1 -33l6 2l-6 2z', '#f2a13a');
  body += '<ellipse cx="-4" cy="-1.6" rx="4" ry="1.8" fill="#f2a13a"/><ellipse cx="4" cy="-1.6" rx="4" ry="1.8" fill="#f2a13a"/>';
  const svg = shadow(x, y, 10 * s, 3 * s, 0.18) + `<g transform="translate(${n1(x)} ${n1(y)}) scale(${flip ? -s : s} ${s})">${body}</g>`;
  anim(S, [x - 18 * s, y - 46 * s, 36 * s, 50 * s], svg, { type: 'bob', px: x, py: y, period: S.r.range(1600, 2800), phase: S.r.range(0, 6), ax: 2, ay: 0, rot: 0.05, sy: 0.03 });
}

function flamingo(S, x, y, s = 1, flip = false) {
  const { r } = S;
  let body = '';
  const leg = flip ? 1 : -1;
  body += path(`M${-2 * leg} -30L${-3 * leg} -1M${3 * leg} -30L${4 * leg} -1`, 'none', 'stroke="#e8798e" stroke-width="1.5" stroke-linecap="round"');
  body += path(`M${-3 * leg} -1l-4 1M${4 * leg} -1l4 1`, 'none', 'stroke="#e8798e" stroke-width="1.3" stroke-linecap="round"');
  body += '<ellipse cx="0" cy="-35" rx="12" ry="7" fill="#f08aa8"/><ellipse cx="-1" cy="-37" rx="8" ry="4" fill="#f7a8be" opacity=".7"/>';
  body += path('M5 -37Q12 -40 10 -48Q9 -54 14 -58', 'none', 'stroke="#f08aa8" stroke-width="3.2" stroke-linecap="round"');
  body += circle(14, -59, 3.2, '#f08aa8');
  body += path('M17 -59l6 2l-5 2z', '#24262b');
  body += circle(14.6, -60, 0.8, '#24262b');
  body += path('-6 -35q5 4 11 1', 'none', 'stroke="#d96a88" stroke-width="1.4" stroke-linecap="round"');
  const svg = shadow(x, y, 10 * s, 2.6 * s, 0.16) + `<g transform="translate(${n1(x)} ${n1(y)}) scale(${flip ? -s : s} ${s})">${body}</g>`;
  anim(S, [x - 20 * s, y - 66 * s, 40 * s, 70 * s], svg, { type: 'bob', px: x, py: y, period: r.range(2000, 3600), phase: r.range(0, 6), ax: 0, ay: 0, rot: 0.04, sy: 0.02 });
}

function chicken(S, x, y, s = 1, flip = false) {
  const c = S.r.pick(['#f2efe6', '#d9a441', '#c97a2a', '#8a5a34']);
  let body = '';
  body += path('M-3 -4v3.5M2 -4v3.5', 'none', 'stroke="#f2a13a" stroke-width="1.3"');
  body += `<ellipse cx="0" cy="-12" rx="9" ry="8" fill="${c}"/>`;
  body += `<ellipse cx="-2" cy="-12" rx="5" ry="4.4" fill="${shade(c, -0.12)}" opacity=".6"/>`;
  body += circle(6.5, -20, 4.4, c) + path('M7 -24.5q1 -3 2.4 -0.8q1.6 -2.6 2 0.6Z', '#d94b3d');
  body += path('M10.6 -20l3.4 1.4l-3.4 1.4z', '#f2a13a') + circle(7.8, -21, 0.8, '#2a1d14');
  body += path('M-9 -13l-5 -3l1 5z', shade(c, -0.2));
  const svg = shadow(x, y, 8 * s, 2.2 * s, 0.16) + `<g transform="translate(${n1(x)} ${n1(y)}) scale(${flip ? -s : s} ${s})">${body}</g>`;
  anim(S, [x - 16 * s, y - 30 * s, 32 * s, 34 * s], svg, { type: 'bob', px: x, py: y, period: S.r.range(900, 1500), phase: S.r.range(0, 6), ax: 1.5, ay: 0, rot: 0.08, sy: 0.05 });
}

function cow(S, x, y, s = 1, flip = false) {
  const { r } = S;
  let body = '';
  body += rect(-19, -20, 4.4, 20, '#f2f2ee') + rect(-12, -20, 4.4, 20, '#f2f2ee') + rect(8, -20, 4.4, 20, '#e8e8e2') + rect(15, -20, 4.4, 20, '#e8e8e2');
  body += rect(-19, -3, 4.8, 3, '#24262b') + rect(-12, -3, 4.8, 3, '#24262b') + rect(8, -3, 4.8, 3, '#24262b') + rect(15, -3, 4.8, 3, '#24262b');
  body += '<ellipse cx="0" cy="-33" rx="23" ry="15" fill="#f2f2ee"/>';
  for (let i = 0; i < 4; i++) body += `<ellipse cx="${n1(r.range(-16, 14))}" cy="${n1(r.range(-42, -24))}" rx="${n1(r.range(4, 8))}" ry="${n1(r.range(3, 6))}" fill="#24262b"/>`;
  body += '<ellipse cx="25" cy="-40" rx="9" ry="10" fill="#f2f2ee"/><ellipse cx="31" cy="-36" rx="5" ry="4" fill="#f0b8b4"/>';
  body += circle(27, -43, 1.1, '#2a1d14');
  body += path('M20 -49q-2 -5 1 -7M29 -49q2 -5 -1 -7', 'none', 'stroke="#e8d29a" stroke-width="2" stroke-linecap="round"');
  body += '<ellipse cx="20" cy="-42" rx="3" ry="4.6" fill="#e8e8e2"/>';
  body += '<ellipse cx="-4" cy="-20" rx="4.4" ry="3.4" fill="#f0b8b4"/><ellipse cx="0" cy="-19.6" rx="1" ry="0.8" fill="#e8a0a0"/>';
  body += path('M-23 -37q-7 6 -4 14', 'none', 'stroke="#24262b" stroke-width="1.6" stroke-linecap="round"') + circle(-27, -21, 1.8, '#24262b');
  const svg = shadow(x, y, 23 * s, 5.2 * s, 0.18) + `<g transform="translate(${n1(x)} ${n1(y)}) scale(${flip ? -s : s} ${s})">${body}</g>`;
  anim(S, [x - 34 * s, y - 54 * s, 72 * s, 58 * s], svg, { type: 'bob', px: x, py: y, period: r.range(3600, 5400), phase: r.range(0, 6), ax: 0, ay: 0, rot: 0.014, sy: 0.01 });
}

function sheep(S, x, y, s = 1, flip = false) {
  const { r } = S;
  let body = '';
  body += path('M-10 -12v11M-7 -2h5M7 -12v11M4 -2h5', 'none', 'stroke="#3b3b3b" stroke-width="2.6" stroke-linecap="round"');
  for (let i = 0; i < 8; i++) body += `<circle cx="${n1(r.range(-14, 14))}" cy="${n1(r.range(-30, -16))}" r="${n1(r.range(5.5, 8))}" fill="${i % 2 ? '#f2efe6' : '#e8e4da'}"/>`;
  body += '<ellipse cx="18" cy="-27" rx="6.4" ry="7.4" fill="#3b3b3b"/><ellipse cx="14" cy="-28" rx="3.4" ry="2.4" fill="#4a4a4a" transform="rotate(-25 14 -28)"/>';
  body += circle(20, -29, 1.1, '#f2f2ee') + path('M21 -25q2 2 4 0', 'none', 'stroke="#24262b" stroke-width="1"');
  const svg = shadow(x, y, 17 * s, 4 * s, 0.18) + `<g transform="translate(${n1(x)} ${n1(y)}) scale(${flip ? -s : s} ${s})">${body}</g>`;
  anim(S, [x - 26 * s, y - 38 * s, 56 * s, 42 * s], svg, { type: 'bob', px: x, py: y, period: r.range(2200, 3800), phase: r.range(0, 6), ax: 1, ay: 0, rot: 0.02, sy: 0.02 });
}

function duckAnim(S, x, y, s = 1) {
  const { r } = S;
  const svg = `<ellipse cx="${n1(x)}" cy="${n1(y)}" rx="${n1(7 * s)}" ry="${n1(4.4 * s)}" fill="#f2efe6"/>`
    + circle(x + 5 * s, y - 3.6 * s, 3 * s, r.chance(0.5) ? '#2f7a33' : '#f2efe6')
    + path(`M${n1(x + 7.6 * s)} ${n1(y - 3.6 * s)}l${n1(3.6 * s)} ${n1(1.2 * s)}l${n1(-3.6 * s)} ${n1(1.2 * s)}z`, '#f2a13a')
    + path(`M${n1(x - 7 * s)} ${n1(y - 4 * s)}l${n1(-4 * s)} ${n1(-2.4 * s)}l${n1(1 * s)} ${n1(3.4 * s)}z`, '#e8e2d6');
  anim(S, [x - 14 * s, y - 10 * s, 28 * s, 18 * s], svg, { type: 'bob', px: x, py: y, period: r.range(6000, 12000), phase: r.range(0, 6), ax: r.range(10, 26) * s, ay: r.range(2, 5) * s, rot: 0, sy: 0 });
}

// --- Themapropjes ---
function loungeChair(S, x, y, color = '#1fb5a8') {
  const svg = shadow(x, y, 28, 4) + rect(x - 24, y - 14, 44, 10, '#f2efe6', 'rx="3"')
    + path(`M${x + 14} ${y - 12}L${x + 26} ${y - 32}L${x + 20} ${y - 34}L${x + 8} ${y - 14}Z`, '#c9c2b4')
    + rect(x - 21, y - 17, 34, 5, color, 'rx="2"') + rect(x - 4, y - 17, 7, 5, '#f2f2ee')
    + rect(x - 22, y - 4, 2.4, 4, '#6b4226') + rect(x + 14, y - 4, 2.4, 4, '#6b4226');
  obj(S, y, svg, [x - 24, y - 8, x + 20, y + 2], [x - 26, y - 36, x + 28, y]);
}

function shopFront(S, x, w, kind, accent) {
  const { r } = S;
  const y0 = 24, y1 = 232, base = '#2a2320';
  let svg = rect(x, y0, w, y1 - y0, '#3a302a') + rect(x + 4, y0 + 4, w - 8, y1 - y0 - 8, accent);
  svg += rect(x + 6, y0 + 6, w - 12, 40, '#f2efe6', 'rx="4"') + rect(x + 16, y0 + 14, w * 0.36, 7, base, 'rx="3"') + rect(x + 16, y0 + 25, w * 0.24, 5, shade(base, 0.3), 'rx="2"');
  const winX = x + 16, winY = y0 + 56, winW = w - 88, winH = 98;
  svg += rect(winX - 3, winY - 3, winW + 6, winH + 6, '#8a6340', 'rx="3"');
  svg += rect(winX, winY, winW, winH, '#bfe3f2') + rect(winX, winY, winW, winH / 2, '#fff', 'opacity=".18"');
  svg += rect(winX, winY + winH - 24, winW, 24, shade(accent, -0.25)) + rect(winX + winW / 2 - 1, winY, 2, winH, '#8a6340');
  // Etalage per soort winkel
  if (kind === 'bakkerij') {
    for (let i = 0; i < 4; i++) svg += `<ellipse cx="${n1(winX + 22 + i * 30)}" cy="${winY + 62}" rx="12" ry="6" fill="${i % 2 ? '#c9802a' : '#e8b830'}"/><ellipse cx="${n1(winX + 22 + i * 30)}" cy="${winY + 58}" rx="8" ry="3.4" fill="#f3d68a"/>`;
    for (let i = 0; i < 3; i++) svg += rect(winX + 26 + i * 40, winY + 30, 20, 10, '#b86a2a', 'rx="3"');
  } else if (kind === 'kleding') {
    const cs = ['#d94b3d', '#3d6fd9', '#f3c623', '#2f9e5b', '#e8508a', '#7a4fbf'];
    for (let i = 0; i < 4; i++) {
      const cx = winX + 20 + i * ((winW - 40) / 3);
      svg += path(`M${n1(cx - 9)} ${winY + 38}L${n1(cx + 9)} ${winY + 38}L${n1(cx + 4)} ${winY + 30}L${n1(cx + 18)} ${winY + 38}L${n1(cx + 14)} ${winY + 48}L${n1(cx + 8)} ${winY + 44}V${winY + 76}H${n1(cx - 8)}V${winY + 44}L${n1(cx - 14)} ${winY + 48}L${n1(cx - 18)} ${winY + 38}L${n1(cx - 4)} ${winY + 30}Z`, r.pick(cs));
    }
  } else if (kind === 'speelgoed') {
    for (let i = 0; i < 6; i++) svg += rect(winX + 16 + i * 15, winY + 70 - (i % 3) * 12, 12, 12, r.pick(['#d94b3d', '#f3c623', '#3d6fd9', '#2f9e5b', '#e8508a']), 'rx="2"');
    svg += circle(winX + winW - 34, winY + 60, 12, '#f2f2ee', 'stroke="#d94b3d" stroke-width="3"') + path(`M${winX + winW - 44} ${winY + 60}h20M${winX + winW - 34} ${winY + 50}v20`, 'none', 'stroke="#3d6fd9" stroke-width="2"');
    for (let i = 0; i < 3; i++) svg += `<ellipse cx="${n1(winX + 26 + i * 26)}" cy="${winY + 34}" rx="6" ry="4" fill="${r.pick(['#e8508a', '#f3c623', '#1fb5a8'])}"/>`;
  } else if (kind === 'electronica') {
    svg += rect(winX + 20, winY + 30, 46, 30, '#2a3442', 'rx="3"') + rect(winX + 24, winY + 34, 38, 22, '#4aa3d1') + rect(winX + 80, winY + 38, 18, 32, '#24262b', 'rx="3"') + rect(winX + 83, winY + 42, 12, 20, '#5ec8ff') + rect(winX + 112, winY + 30, 34, 46, '#24262b', 'rx="4"') + rect(winX + 116, winY + 35, 26, 36, '#1fb5a8');
    for (let i = 0; i < 4; i++) svg += circle(winX + 32 + i * 34, winY + 78, 4, r.pick(['#d94b3d', '#f3c623', '#2f9e5b', '#3d6fd9']));
  } else if (kind === 'boeken') {
    const cs = ['#d94b3d', '#3d6fd9', '#f3c623', '#2f9e5b', '#7a4fbf', '#e87d2f', '#1fb5a8', '#e8508a'];
    for (let row = 0; row < 2; row++) for (let i = 0; i < 9; i++) svg += rect(winX + 10 + i * 17, winY + 26 + row * 34, 13, 28, r.pick(cs), 'rx="1"');
  } else if (kind === 'bloemen') {
    for (let i = 0; i < 5; i++) {
      const px = winX + 20 + i * 30, pc = r.pick(['#d94b3d', '#e8508a', '#f3c623', '#7a4fbf', '#ff9a3c']);
      svg += rect(px - 7, winY + 62, 14, 16, '#b8643a', 'rx="2"') + path(`M${px} ${winY + 62}V${winY + 42}`, 'none', 'stroke="#2f7a33" stroke-width="1.6"');
      for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; svg += circle(px + Math.cos(a) * 6, winY + 40 + Math.sin(a) * 6, 4, pc); }
      svg += circle(px, winY + 40, 2.6, '#f3d23a');
    }
  } else {
    for (let i = 0; i < 5; i++) {
      const jx = winX + 18 + i * 30;
      svg += rect(jx, winY + 44, 22, 38, '#f2efe6', 'rx="4" opacity=".65"') + rect(jx + 2, winY + 30, 18, 10, '#d94b3d', 'rx="2"');
      for (let k = 0; k < 6; k++) svg += circle(jx + 5 + (k % 3) * 6, winY + 52 + Math.floor(k / 3) * 10, 2.4, r.pick(['#e8508a', '#f3c623', '#3d6fd9', '#2f9e5b', '#ff9a3c']));
    }
  }
  // Deur
  const dx = x + w - 64;
  svg += rect(dx - 3, 138, 54, 94, '#6b4226', 'rx="3"') + rect(dx, 142, 48, 88, '#3a302a') + rect(dx + 8, 152, 32, 40, '#bfe3f2', 'opacity=".85"') + circle(dx + 40, 196, 2.4, '#f3c623');
  // Luifel
  const st = 8, aw = w - 16;
  for (let i = 0; i < st; i++) {
    const sx = x + 8 + (i * aw) / st;
    svg += path(`M${n1(sx)} 200H${n1(sx + aw / st + 1)}L${n1(sx + aw / st + 1)} 220Q${n1(sx + aw / (st * 2))} 227 ${n1(sx)} 220Z`, i % 2 ? accent : '#f2efe6');
  }
  S.ground.push(svg);
  return { x: winX, y: winY, w: winW, h: winH };
}

function bigClock(S, cx, cy, rad) {
  S.ground.push(circle(cx, cy, rad + 8, '#2f3439') + circle(cx, cy, rad, '#f2efe6', 'stroke="#f3c623" stroke-width="5"'));
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    S.ground.push(path(`M${n1(cx + Math.cos(a) * rad * 0.82)} ${n1(cy + Math.sin(a) * rad * 0.82)}L${n1(cx + Math.cos(a) * rad * 0.92)} ${n1(cy + Math.sin(a) * rad * 0.92)}`, 'none', 'stroke="#2f3439" stroke-width="2"'));
  }
  const hand = (len, wid, color) => `<path d="M${cx} ${cy}V${cy - len}" fill="none" stroke="${color}" stroke-width="${wid}" stroke-linecap="round"/>`;
  anim(S, [cx - rad, cy - rad, rad * 2, rad * 2], hand(rad * 0.72, 3.4, '#24262b'), { type: 'spin', px: cx, py: cy, period: 60000 });
  anim(S, [cx - rad, cy - rad, rad * 2, rad * 2], hand(rad * 0.46, 5, '#24262b'), { type: 'spin', px: cx, py: cy, period: 720000 });
  S.ground.push(circle(cx, cy, 4.4, '#d94b3d'));
}

function statue(S, x, y, s = 1, color = '#e8e2d6') {
  const d = shade(color, -0.22);
  let svg = shadow(x, y, 20 * s, 5 * s);
  svg += rect(x - 16 * s, y - 12 * s, 32 * s, 12 * s, '#8a7a5a') + rect(x - 19 * s, y - 16 * s, 38 * s, 5 * s, '#a08f6c');
  const top = y - 16 * s;
  svg += path(`M${x - 10 * s} ${top}L${x - 7 * s} ${top - 40 * s}H${x + 7 * s}L${x + 10 * s} ${top}Z`, color);
  svg += circle(x, top - 47 * s, 7 * s, color) + path(`M${x - 7 * s} ${top - 52 * s}Q${x} ${top - 60 * s} ${x + 7 * s} ${top - 52 * s}`, color, `stroke="${d}" stroke-width="${n1(1.2 * s)}"`);
  svg += path(`M${x + 6 * s} ${top - 38 * s}L${x + 20 * s} ${top - 48 * s}`, 'none', `stroke="${color}" stroke-width="${n1(5 * s)}" stroke-linecap="round"`);
  svg += path(`M${x - 7 * s} ${top - 30 * s}Q${x - 12 * s} ${top - 18 * s} ${x - 9 * s} ${top - 6 * s}`, 'none', `stroke="${d}" stroke-width="${n1(1.2 * s)}"`);
  obj(S, y, svg, [x - 16 * s, y - 10 * s, x + 16 * s, y + 2], [x - 22 * s, y - 62 * s, x + 24 * s, y]);
}

function displayCase(S, x, y, kind = 0) {
  const { r } = S;
  let svg = shadow(x, y, 26, 5) + rect(x - 24, y - 24, 48, 24, '#6b4a34', 'rx="3"') + rect(x - 26, y - 30, 52, 7, '#8a6340', 'rx="2"');
  svg += rect(x - 25, y - 76, 50, 48, '#bfe8ff', 'rx="4"', 'opacity=".32"') + rect(x - 25, y - 76, 50, 48, 'none', 'stroke="#f2f6f8" stroke-width="2"') + path(`M${x - 20} ${y - 70}L${x - 4} ${y - 70}` , 'none', 'stroke="#fff" stroke-width="2" opacity=".7"');
  if (kind % 4 === 0) svg += `<ellipse cx="${x}" cy="${y - 54}" rx="9" ry="13" fill="#c9a27a"/><ellipse cx="${x}" cy="${y - 66}" rx="6" ry="4" fill="#b88a52"/><path d="M${x - 7} ${y - 59}h14M${x} ${y - 67}v21" stroke="#8a5a34" stroke-width="1" fill="none"/>`;
  else if (kind % 4 === 1) svg += path(`M${x - 10} ${y - 56}L${x} ${y - 68}L${x + 10} ${y - 56}L${x + 6} ${y - 42}H${x - 6}Z`, '#7fd3ff', 'opacity=".9"') + circle(x - 3, y - 56, 2.4, '#fff', 'opacity=".6"');
  else if (kind % 4 === 2) svg += path(`M${x - 10} ${y - 46}Q${x - 8} ${y - 62} ${x} ${y - 56}Q${x + 8} ${y - 62} ${x + 10} ${y - 46}Z`, '#d9b06a') + circle(x - 3, y - 52, 1.6, '#24262b') + circle(x + 3, y - 52, 1.6, '#24262b');
  else svg += circle(x, y - 56, 10, '#f3c623') + path(`M${x - 6} ${y - 60}l3 4l3 -6l3 6l3 -4`, 'none', 'stroke="#b88a16" stroke-width="1.4"');
  obj(S, y, svg, [x - 24, y - 12, x + 24, y + 2], [x - 26, y - 78, x + 26, y]);
  if (r.chance(0.5)) S.lights.push([x, y - 54, 34, '#ffe7a0']);
}

function solarSystem(S, cx, cy) {
  const { r } = S;
  let base = circle(cx, cy, 15, '#f3c623') + circle(cx - 3, cy - 3, 5, '#ffe88a', 'opacity=".7"');
  for (let i = 0; i < 26; i++) base += circle(cx + r.range(-300, 300), cy + r.range(-80, 80), r.range(0.7, 1.7), '#fff', `opacity="${n1(r.range(0.25, 0.65))}"`);
  S.ground.push(base);
  const planets = [
    [58, 18, 4200, 3, '#c9b48a'],
    [95, 26, 6500, 4.2, '#e8b830'],
    [135, 35, 9000, 5, '#3d8fd9'],
    [176, 43, 12000, 4.2, '#d94b3d'],
    [222, 52, 17000, 7, '#d9a066'],
    [268, 60, 23000, 6, '#e8d29a']
  ];
  for (const [rx, ry, period, rad, color] of planets) {
    S.ground.push(`<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="none" stroke="#f2efe6" stroke-width="1.2" opacity=".35"/>`);
    const ang0 = r.range(0, Math.PI * 2), x = cx + Math.cos(ang0) * rx, y = cy + Math.sin(ang0) * ry;
    let svg = circle(x, y, rad, color) + circle(x - rad * 0.3, y - rad * 0.3, rad * 0.35, '#fff', 'opacity=".35"');
    if (color === '#e8d29a') svg += `<ellipse cx="${x}" cy="${y}" rx="${rad * 1.7}" ry="${rad * 0.45}" fill="none" stroke="#f3e3b5" stroke-width="1.6" transform="rotate(-18 ${x} ${y})"/>`;
    anim(S, [x - rad * 2, y - rad * 2, rad * 4, rad * 4], svg, { type: 'orbit', cx, cy, rx, ry, ang0, period, bob: 0 });
  }
}

function dinoSkeleton(S, x, y, s = 1) {
  const base = y;
  const top = y - 26 * s;
  const bone = '#f6f1e4', dark = '#8a7a5a', shadowBone = '#4a4030';
  const stroke2 = (d, w, c) => path(d, 'none', `stroke="${c}" stroke-width="${n1(w * s)}" stroke-linecap="round" stroke-linejoin="round"`);
  let body = shadow(x, base, 195 * s, 11 * s);
  body += rect(x - 196 * s, base - 26 * s, 392 * s, 26 * s, '#2f2a25', 'rx="4"')
    + rect(x - 200 * s, base - 30 * s, 400 * s, 8 * s, '#c9a227', 'rx="3"')
    + rect(x - 176 * s, base - 20 * s, 352 * s, 4 * s, '#4a4238')
    + rect(x - 30 * s, base - 20 * s, 60 * s, 6 * s, '#c9a227', 'rx="2"');
  // Ruggenwervels en ribben
  const spineD = `M${n1(x - 112 * s)} ${n1(top - 82 * s)}Q${n1(x - 30 * s)} ${n1(top - 142 * s)} ${n1(x + 62 * s)} ${n1(top - 108 * s)}`;
  body += stroke2(spineD, 17, shadowBone) + stroke2(spineD, 12, bone);
  for (let i = 0; i < 8; i++) {
    const t = i / 7;
    const rx = x - 84 * s + i * 19 * s;
    const ry = top - 94 * s - Math.sin(t * Math.PI) * 22 * s;
    body += `<ellipse cx="${n1(rx)}" cy="${n1(ry)}" rx="${n1(9 * s)}" ry="${n1(11 * s)}" fill="${bone}"/>` + circle(rx, ry, 2.6 * s, dark);
    const rib = `M${n1(rx)} ${n1(ry + 8 * s)}Q${n1(rx - 13 * s)} ${n1(top - 58 * s)} ${n1(rx - 2 * s)} ${n1(top - 34 * s)}`;
    body += stroke2(rib, 6.5, shadowBone) + stroke2(rib, 4, bone);
  }
  // Poten met gewrichten en voeten
  for (const [hx, hw] of [[-78, 17], [-50, 15], [30, 15], [58, 17]]) {
    const hpx = x + hx * s, hpy = top - 46 * s, kx = x + (hx - 4) * s, ky = top - 20 * s;
    const legD = `M${n1(hpx)} ${n1(hpy)}L${n1(kx)} ${n1(ky)}L${n1(x + (hx + 6) * s)} ${n1(top - 2 * s)}`;
    body += stroke2(legD, hw * 0.28, shadowBone) + stroke2(legD, hw * 0.17, bone);
    body += circle(hpx, hpy, 4.5 * s, bone) + circle(kx, ky, 4 * s, bone);
    body += `<ellipse cx="${n1(x + (hx + 8) * s)}" cy="${n1(top - 2 * s)}" rx="${n1(9 * s)}" ry="${n1(4 * s)}" fill="${bone}"/>`;
  }
  // Bekken
  body += `<ellipse cx="${n1(x - 104 * s)}" cy="${n1(top - 78 * s)}" rx="${n1(22 * s)}" ry="${n1(13 * s)}" fill="${bone}" transform="rotate(-18 ${n1(x - 104 * s)} ${n1(top - 78 * s)})"/>`
    + circle(x - 104 * s, top - 78 * s, 5 * s, dark);
  obj(S, base, body, [x - 226 * s, base - 200 * s, x + 226 * s, base + 70 * s], [x - 230 * s, base - 200 * s, x + 230 * s, base + 8]);
  // Schedel en nek (bewegen op en neer)
  const hx = x + 136 * s, hy = top - 120 * s;
  const neckD = `M${n1(x + 50 * s)} ${n1(top - 104 * s)}Q${n1(x + 86 * s)} ${n1(top - 140 * s)} ${n1(hx - 18 * s)} ${n1(hy + 2 * s)}`;
  let head = stroke2(neckD, 18, shadowBone) + stroke2(neckD, 13, bone);
  head += `<ellipse cx="${n1(hx)}" cy="${n1(hy)}" rx="${n1(34 * s)}" ry="${n1(20 * s)}" fill="${bone}"/>`;
  head += path(`M${n1(hx + 18 * s)} ${n1(hy - 6 * s)}L${n1(hx + 70 * s)} ${n1(hy + 6 * s)}L${n1(hx + 64 * s)} ${n1(hy + 22 * s)}L${n1(hx + 14 * s)} ${n1(hy + 16 * s)}Z`, bone);
  head += path(`M${n1(hx + 10 * s)} ${n1(hy + 20 * s)}L${n1(hx + 58 * s)} ${n1(hy + 28 * s)}L${n1(hx + 46 * s)} ${n1(hy + 40 * s)}L${n1(hx + 6 * s)} ${n1(hy + 34 * s)}Z`, shade(bone, -0.18));
  head += path(`M${n1(hx - 20 * s)} ${n1(hy - 18 * s)}Q${n1(hx - 34 * s)} ${n1(hy - 26 * s)} ${n1(hx - 36 * s)} ${n1(hy - 12 * s)}L${n1(hx - 22 * s)} ${n1(hy - 4 * s)}Z`, dark);
  head += circle(hx + 4 * s, hy - 5 * s, 6.5 * s, '#24262b') + circle(hx + 2.5 * s, hy - 7 * s, 1.8 * s, '#fff');
  for (let i = 0; i < 6; i++) head += path(`M${n1(hx + 22 * s + i * 7 * s)} ${n1(hy + 12 * s)}l${n1(3 * s)} ${n1(13 * s)}l${n1(4 * s)} ${n1(-12 * s)}Z`, '#fff', 'stroke="#c9bfa8" stroke-width=".6"');
  anim(S, [x + 34 * s, top - 196 * s, 190 * s, 164 * s], head, { type: 'bob', px: x + 50 * s, py: top - 104 * s, period: 3600, phase: S.r.range(0, 6), ax: 0, ay: 0, rot: 0.055, sy: 0.02 });
  // Staart (zwiept)
  const tailD = `M${n1(x - 112 * s)} ${n1(top - 82 * s)}Q${n1(x - 156 * s)} ${n1(top - 68 * s)} ${n1(x - 188 * s)} ${n1(top - 36 * s)}Q${n1(x - 202 * s)} ${n1(top - 20 * s)} ${n1(x - 210 * s)} ${n1(top - 6 * s)}`;
  let tail = stroke2(tailD, 12, shadowBone) + stroke2(tailD, 7, bone);
  for (let i = 0; i < 4; i++) {
    const tt = 0.3 + i * 0.18;
    tail += circle(x + (-112 - tt * 100) * s, top + (-82 + tt * 70 + 4) * s, (3.4 - i * 0.4) * s, bone);
  }
  anim(S, [x - 232 * s, top - 104 * s, 156 * s, 132 * s], tail, { type: 'bob', px: x - 112 * s, py: top - 82 * s, period: 2600, phase: S.r.range(0, 6), ax: 0, ay: 0, rot: 0.07, sy: 0 });
}

function sculpture(S, x, y) {
  const cy = y - 92;
  let ped = shadow(x, y, 24, 5) + rect(x - 20, y - 46, 40, 46, '#8a7a5a') + rect(x - 24, y - 50, 48, 6, '#a08f6c') + rect(x - 16, y - 12, 32, 4, '#6b5a3a');
  obj(S, y, ped, [x - 20, y - 12, x + 20, y + 2], [x - 22, y - 50, x + 22, y]);
  const cyc = y - 88;
  let art = circle(x, cyc, 26, 'none', 'stroke="#f3c623" stroke-width="7"') + circle(x - 6, cyc - 4, 18, 'none', 'stroke="#1fb5a8" stroke-width="6"') + path(`M${x} ${cyc - 38}L${x + 14} ${cyc}L${x} ${cyc + 36}L${x - 14} ${cyc}Z`, '#d94b3d', 'opacity=".85"');
  anim(S, [x - 58, cyc - 58, 116, 116], art, { type: 'spin', px: x, py: cyc, period: 9000 });
}

function windmill(S, x, y, s = 1) {
  const hubY = y - 150 * s;
  let tower = shadow(x, y, 26 * s, 6 * s)
    + path(`M${n1(x - 22 * s)} ${n1(y)}L${n1(x - 14 * s)} ${n1(y - 150 * s)}H${n1(x + 14 * s)}L${n1(x + 22 * s)} ${n1(y)}Z`, '#d9c59a')
    + path(`M${n1(x - 15 * s)} ${n1(y)}L${n1(x - 10 * s)} ${n1(y - 150 * s)}H${n1(x + 2 * s)}L${n1(x + 4 * s)} ${n1(y)}Z`, '#c4ad7f', 'opacity=".55"');
  for (const ly of [-50, -100]) tower += rect(x - 18 * s + (ly / -150) * 6 * s, y + ly * s, 36 * s - (ly / -150) * 12 * s, 2.4 * s, '#8a7a5a');
  tower += rect(x - 9 * s, y - 34 * s, 18 * s, 34 * s, '#6b4226', 'rx="2"') + circle(x + 4 * s, y - 20 * s, 1.6 * s, '#f3c623');
  tower += rect(x - 8 * s, y - 112 * s, 16 * s, 16 * s, '#bfe3f2', 'rx="1.5"') + path(`M${x} ${y - 112 * s}V${y - 96 * s}M${x - 8 * s} ${y - 104 * s}H${x + 8 * s}`, 'none', 'stroke="#8a6340" stroke-width="1.4"');
  tower += path(`M${n1(x - 16 * s)} ${n1(y - 150 * s)}L${n1(x)} ${n1(y - 170 * s)}L${n1(x + 16 * s)} ${n1(y - 150 * s)}Z`, '#8a3b2a');
  obj(S, y, tower, [x - 22 * s, y - 10 * s, x + 22 * s, y + 2], [x - 24 * s, y - 172 * s, x + 24 * s, y]);
  let blades = '';
  for (let i = 0; i < 4; i++) {
    blades += `<g transform="rotate(${i * 90} ${n1(x)} ${n1(hubY)})">`
      + path(`M${n1(x)} ${n1(hubY)}L${n1(x + 84 * s)} ${n1(hubY - 8 * s)}L${n1(x + 84 * s)} ${n1(hubY + 8 * s)}Z`, '#f2efe6')
      + path(`M${n1(x + 14 * s)} ${n1(hubY)}H${n1(x + 82 * s)}M${n1(x + 30 * s)} ${n1(hubY - 7 * s)}L${n1(x + 38 * s)} ${n1(hubY + 7 * s)}M${n1(x + 54 * s)} ${n1(hubY - 8 * s)}L${n1(x + 60 * s)} ${n1(hubY + 8 * s)}`, 'none', 'stroke="#8a6340" stroke-width="1.4"') + '</g>';
  }
  blades += circle(x, hubY, 6 * s, '#6b4226') + circle(x, hubY, 2.4 * s, '#f3c623');
  anim(S, [x - 94 * s, hubY - 94 * s, 188 * s, 188 * s], blades, { type: 'spin', px: x, py: hubY, period: -11000 });
}

function barn(S, x, y, w = 420, color = '#b33a2e') {
  const h = 150;
  const dark = shade(color, -0.22), trim = '#f2efe6';
  let svg = shadow(x + w / 2, y + 2, w / 2 + 10, 10)
    + rect(x, y - h, w, h, color) + rect(x, y - h, w, 5, shade(color, 0.18));
  svg += path(`M${x - 18} ${y - h}L${x + w * 0.18} ${y - h - 56}H${x + w * 0.82}L${x + w + 18} ${y - h}Z`, '#6b2a20');
  svg += path(`M${x - 18} ${y - h}L${x + w * 0.18} ${y - h - 56}H${x + w * 0.82}L${x + w + 18} ${y - h}Z`, 'none', `stroke="${dark}" stroke-width="3"`);
  for (let i = 1; i < 8; i++) svg += rect(x + (i * w) / 8, y - h, 1.6, h, shade(color, -0.12), 'opacity=".6"');
  svg += rect(x + w * 0.34, y - h + 16, w * 0.32, 44, '#3a2418', 'rx="2"') + rect(x + w * 0.36, y - h + 19, w * 0.28, 38, '#ffe8a0', 'opacity=".35"');
  svg += path(`M${x + w * 0.5} ${y - h + 20}V${y - h + 56}`, 'none', 'stroke="#f2efe6" stroke-width="3"');
  const doorW = w * 0.34, dx = x + (w - doorW) / 2;
  svg += rect(dx, y - 86, doorW, 86, shade(color, -0.32)) + rect(dx, y - 86, doorW, 5, trim);
  for (const ox of [dx + 4, dx + doorW / 2]) {
    const ow = doorW / 2 - 6;
    svg += path(`M${n1(ox)} ${y - 80}H${n1(ox + ow)}V${y - 6}H${n1(ox)}Z`, 'none', `stroke="${trim}" stroke-width="4"`);
    svg += path(`M${n1(ox)} ${y - 80}L${n1(ox + ow)} ${y - 6}M${n1(ox + ow)} ${y - 80}L${n1(ox)} ${y - 6}`, 'none', `stroke="${trim}" stroke-width="3"`);
  }
  svg += circle(x + w * 0.5, y - 44, 4, '#f3c623');
  obj(S, y, svg, [x - 4, y - 30, x + w + 4, y + 3], [x - 18, y - h - 58, x + w + 18, y]);
  S.extras.push({ x: x + w * 0.5 + S.r.range(-w * 0.3, w * 0.3), y: y - 26, behind: true });
}

function hayBale(S, x, y, s = 1) {
  const svg = shadow(x, y, 18 * s, 4 * s) + rect(x - 16 * s, y - 20 * s, 32 * s, 20 * s, '#d9b45a', `rx="${n1(4 * s)}"`)
    + `<ellipse cx="${n1(x - 16 * s)}" cy="${n1(y - 10 * s)}" rx="${n1(5 * s)}" ry="${n1(10 * s)}" fill="#c9a24a"/>`
    + path(`M${n1(x - 12 * s)} ${n1(y - 14 * s)}H${n1(x + 12 * s)}M${n1(x - 12 * s)} ${n1(y - 7 * s)}H${n1(x + 12 * s)}`, 'none', 'stroke="#b8903a" stroke-width="1.4"');
  obj(S, y, svg, [x - 16 * s, y - 6 * s, x + 16 * s, y + 2], [x - 20 * s, y - 22 * s, x + 18 * s, y]);
}

function tractorSvg(x, y, s = 1) {
  let svg = shadow(x + 26 * s, y, 32 * s, 5 * s);
  svg += circle(x - 8 * s, y - 13 * s, 13 * s, '#24262b') + circle(x - 8 * s, y - 13 * s, 6 * s, '#9aa0a8');
  svg += circle(x + 28 * s, y - 8 * s, 8 * s, '#24262b') + circle(x + 28 * s, y - 8 * s, 3.4 * s, '#9aa0a8');
  svg += rect(x - 26 * s, y - 36 * s, 60 * s, 22 * s, '#d94b3d', `rx="${n1(5 * s)}"`) + rect(x + 6 * s, y - 56 * s, 24 * s, 24 * s, '#3d6fd9', `rx="${n1(3 * s)}"`)
    + rect(x + 10 * s, y - 52 * s, 16 * s, 14 * s, '#bfe3f2', `rx="${n1(2 * s)}"`)
    + path(`M${n1(x + 30 * s)} ${n1(y - 56 * s)}V${n1(y - 68 * s)}`, 'none', 'stroke="#555" stroke-width="2.4"') + rect(x + 27 * s, y - 71 * s, 6 * s, 3 * s, '#333')
    + rect(x - 28 * s, y - 40 * s, 16 * s, 3 * s, '#f3c623')
    + rect(x - 22 * s, y - 32 * s, 4 * s, 30 * s, '#b33a2e');
  // Bestuurder
  svg += circle(x + 18 * s, y - 54 * s, 5 * s, '#f6d3b3') + path(`M${n1(x + 13 * s)} ${n1(y - 56 * s)}Q${n1(x + 18 * s)} ${n1(y - 62 * s)} ${n1(x + 23 * s)} ${n1(y - 56 * s)}Z`, '#f3c623');
  return svg;
}

// =====================================================
// THEMA'S
// =====================================================
const THEMES = {};

THEMES.strand = {
  name: 'Strand',
  build(S) {
    const { r } = S;
    S.style = 'beach';
    const seaY = r.range(170, 240);
    S.defs.push('<linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1f6fa8"/><stop offset="1" stop-color="#46b3d9"/></linearGradient>');
    S.ground.push(rect(0, 0, W, H, '#f0d9a2'));
    speckle(S, 260, ['#e6c98c', '#f7e6bc', '#dcbd7e'], [0, seaY + 40, W, H]);
    S.ground.push(rect(0, seaY - 10, W, 80, '#dcc189'));
    S.ground.push(rect(0, 0, W, seaY, 'url(#sea)'));
    S.ground.push(path(`${wavy(0, W, seaY, 7, 60, r)}V${n1(seaY - 14)}H0Z`, '#46b3d9'));
    let waves = '';
    for (let i = 0; i < 14; i++) {
      const y = r.range(20, seaY - 30), x = r.range(0, W - 200);
      waves += path(wavy(x, x + r.range(80, 220), y, 3, 20), 'none', 'stroke="#fff" stroke-width="1.6" opacity=".35"');
    }
    waves += path(wavy(0, W, seaY + 2, 6, 40, r), 'none', 'stroke="#fff" stroke-width="4" opacity=".85"');
    waves += path(wavy(0, W, seaY + 10, 4, 50, r), 'none', 'stroke="#fff" stroke-width="2" opacity=".5"');
    anim(S, [-30, 0, W + 60, seaY + 30], waves, { type: 'bob', px: W / 2, py: seaY, period: 7000, phase: 0, ax: 14, ay: 2, rot: 0, sy: 0 });
    // Zwemmers en drijfbanden in zee
    let swim = '';
    for (let i = 0; i < 18; i++) {
      const x = r.range(40, W - 40), y = r.range(40, seaY - 25);
      if (r.chance(0.35)) swim += `<ellipse cx="${n1(x)}" cy="${n1(y)}" rx="10" ry="4" fill="none" stroke="${r.pick(['#d94b3d', '#f3c623', '#e8508a', '#f2f2ee'])}" stroke-width="4"/>`;
      swim += circle(x, y - 2, 4.4, r.pick(['#f6d3b3', '#e0ac7e', '#a8714a', '#6b4026'])) + path(`M${n1(x - 4.6)} ${n1(y - 3)}Q${n1(x)} ${n1(y - 10)} ${n1(x + 4.6)} ${n1(y - 3)}Z`, r.pick(['#1c1410', '#5a3b22', '#c08a45', '#e2c27a']));
      swim += path(`M${n1(x - 8)} ${n1(y + 2)}Q${n1(x)} ${n1(y + 5)} ${n1(x + 8)} ${n1(y + 2)}`, 'none', 'stroke="#fff" stroke-width="1.2" opacity=".6"');
      anim(S, [x - 16, y - 12, 32, 20], swim, { type: 'bob', px: x, py: y, period: r.range(2200, 3600), phase: r.range(0, 6), ax: r.range(2, 8), ay: 1.6, rot: 0.06, sy: 0 });
      swim = '';
    }
    for (let i = r.int(2, 3); i > 0; i--) {
      const y = r.range(50, seaY - 40), sail = r.pick(['#f2f2ee', '#d94b3d', '#f3c623', '#3d6fd9']);
      const ltr = r.chance(0.5), x = ltr ? -60 : W + 60;
      const boat = path(`M${x - 26} ${y - 4}H${x + 26}L${x + 18} ${y + 6}H${x - 18}Z`, '#f2f2ee') + rect(x - 1, y - 52, 2, 48, '#6b4a2a')
        + path(`M${x + 2} ${y - 50}L${x + 2} ${y - 8}H${x + 30}Z`, sail) + path(`M${x - 2} ${y - 44}L${x - 2} ${y - 8}H${x - 20}Z`, shade(sail, -0.1));
      const dist = (W + 120 + r.range(200, 900)) * (ltr ? 1 : -1);
      anim(S, [x - 30, y - 54, 62, 62], boat, { type: 'slide', dx: dist, dy: 0, period: Math.abs(dist) / r.range(25, 45) * 1000, phase: r.range(0, 1) });
    }
    gulls(S, r.int(5, 8), [0, 0, W, seaY + 300]);

    const colors = [['#d94b3d', '#f2f2ee'], ['#3d6fd9', '#f2f2ee'], ['#f3c623', '#e87d2f'], ['#2f9e5b', '#f3c623'], ['#e8508a', '#f2f2ee'], ['#1fb5a8', '#f2f2ee'], ['#7a4fbf', '#f3c623']];
    for (let i = 0; i < r.int(22, 32); i++) {
      const x = r.range(40, W - 40), y = r.range(seaY + 140, H - 30);
      const [c1, c2] = r.pick(colors);
      towel(S, x + r.range(-30, 30), y + r.range(6, 22), r.range(40, 52), r.range(20, 24), r.pick(['#d94b3d', '#3d6fd9', '#f3c623', '#e8508a', '#2f9e5b', '#1fb5a8', '#f2f2ee']), r.pick(['#f2f2ee', '#24262b', '#f3c623']), r.range(-25, 25));
      parasol(S, x, y, r.range(0.9, 1.15), c1, c2);
    }
    for (let i = 0; i < r.int(6, 11); i++) {
      const [c1, c2] = r.pick(colors);
      windbreak(S, r.range(20, W - 140), r.range(seaY + 120, H - 20), r.range(70, 130), c1, c2);
    }
    for (let i = 0; i < r.int(4, 7); i++) sandcastle(S, r.range(40, W - 40), r.range(seaY + 60, seaY + 220), r.range(0.8, 1.2));
    lifeguard(S, r.range(200, W - 200), seaY + r.range(100, 150));
    for (let i = 0; i < r.int(1, 2); i++) cart(S, r.range(100, W - 100), r.range(seaY + 260, H - 60), '#f2f2ee', ['#3d6fd9', '#f2f2ee']);
    let balls = '';
    for (let i = 0; i < 6; i++) {
      const x = r.range(40, W - 40), y = r.range(seaY + 60, H - 20);
      balls += circle(x, y, 6, '#f2f2ee') + path(`M${n1(x - 6)} ${n1(y)}A6 6 0 0 1 ${n1(x)} ${n1(y - 6)}V${n1(y)}Z`, '#d94b3d') + path(`M${n1(x + 6)} ${n1(y)}A6 6 0 0 1 ${n1(x)} ${n1(y + 6)}V${n1(y)}Z`, '#3d6fd9');
    }
    S.ground.push(balls);
    for (let i = 0; i < r.int(3, 6); i++) tree(S, r.range(30, W - 30), H - r.range(0, 30), r.range(0.9, 1.2), 'palm');
    S.zones.push({ x0: 0, y0: seaY + 8, x1: W, y1: seaY + 80, d: 1.8 });
    S.zones.push({ x0: 0, y0: seaY + 80, x1: W, y1: H, d: 1.2 });
    // In zee (ondiep) staan ook mensen tot hun knieën; die tekenen we als "pootjebaders" op het natte zand
  }
};

THEMES.markt = {
  name: 'Markt',
  build(S) {
    const { r } = S;
    S.style = 'normal';
    const top = 210;
    S.defs.push('<pattern id="cobble" width="22" height="14" patternUnits="userSpaceOnUse"><rect width="22" height="14" fill="#a99a86"/><rect x="1" y="1" width="9" height="5.4" rx="2.4" fill="#bcae99"/><rect x="12" y="1" width="9" height="5.4" rx="2.4" fill="#b4a690"/><rect x="-4" y="8" width="9" height="5.4" rx="2.4" fill="#b4a690"/><rect x="6.5" y="8" width="9" height="5.4" rx="2.4" fill="#c2b49f"/><rect x="17.5" y="8" width="9" height="5.4" rx="2.4" fill="#bcae99"/></pattern>');
    S.ground.push(rect(0, 0, W, H, 'url(#cobble)'));
    S.ground.push(rect(0, 0, W, top, '#8fb8d8'));
    canalHouses(S, 0, top);
    S.ground.push(rect(0, top, W, 10, '#7d705e'));
    speckle(S, 80, ['#8a7d6a', '#c9bca8'], [0, top + 10, W, H], [10, 40], [0.15, 0.3]);
    const rows = [r.range(400, 450), r.range(690, 740), r.range(980, 1030)];
    const goodsKeys = Object.keys(GOODS).filter(k => k !== 'candy' && k !== 'snack');
    const awnings = [['#d94b3d', '#f2f2ee'], ['#2f9e5b', '#f2f2ee'], ['#3d6fd9', '#f2f2ee'], ['#f3c623', '#d94b3d'], ['#e87d2f', '#f2f2ee'], ['#7a4fbf', '#f2f2ee'], ['#1fb5a8', '#f2f2ee']];
    const plazaRow = r.int(0, 2), plazaX = r.range(600, 1400);
    rows.forEach((ry, ri) => {
      let x = r.range(30, 90);
      while (x < W - 160) {
        const w = r.range(140, 210);
        if (ri === plazaRow && x + w > plazaX - 160 && x < plazaX + 160) { x = plazaX + 170; continue; }
        const [c1, c2] = r.pick(awnings);
        stall(S, x, ry + r.range(-8, 8), w, c1, c2, r.pick(goodsKeys));
        x += w + r.range(40, 90);
      }
    });
    fountain(S, plazaX, rows[plazaRow] + 10, 80);
    for (let i = 0; i < 9; i++) lamp(S, r.range(40, W - 40), r.pick(rows) + r.range(80, 140));
    for (let i = 0; i < 6; i++) bin(S, r.range(40, W - 40), r.pick(rows) + r.range(60, 160), '#2f4b2a');
    let pigeons = '';
    for (let i = 0; i < 26; i++) {
      const x = r.range(20, W - 20), y = r.range(top + 30, H - 10);
      pigeons += `<ellipse cx="${n1(x)}" cy="${n1(y)}" rx="4" ry="2.4" fill="#8a8f96"/>` + circle(x + 3.4, y - 1.8, 1.6, '#6b7078');
    }
    S.ground.push(pigeons);
    S.zones.push({ x0: 0, y0: top + 30, x1: W, y1: H, d: 1.75 });
    // Drukte bij de kramen (vlak ervoor) en rond de fontein; zones tellen op
    for (const ry of rows) S.zones.push({ x0: 0, y0: ry + 12, x1: W, y1: ry + 95, d: 2.6 });
    S.zones.push({ x0: plazaX - 200, y0: rows[plazaRow] - 120, x1: plazaX + 200, y1: rows[plazaRow] + 120, d: 2.2, ellipse: { cx: plazaX, cy: rows[plazaRow], rx: 200, ry: 120 } });
  }
};

THEMES.festival = {
  name: 'Festival',
  build(S) {
    const { r } = S;
    S.style = 'summer';
    S.ground.push(rect(0, 0, W, H, '#6fae4a'));
    let stripes = '';
    for (let x = 0; x < W; x += 120) stripes += rect(x, 0, 60, H, '#7ab955', 'opacity=".6"');
    S.ground.push(stripes);
    const cx = r.range(800, 1200), stageW = r.range(700, 860), stageY = 300;
    S.ground.push(`<ellipse cx="${n1(cx)}" cy="${stageY + 260}" rx="${n1(stageW * 0.75)}" ry="260" fill="#a88a5a" opacity=".65"/>`);
    speckle(S, 160, ['#5e9a3e', '#86c460', '#9a7d50'], [0, 0, W, H]);
    // Podium
    let st = rect(cx - stageW / 2 - 20, 0, stageW + 40, stageY - 30, '#1a1c20');
    st += `<rect x="${n1(cx - stageW * 0.3)}" y="40" width="${n1(stageW * 0.6)}" height="150" rx="4" fill="url(#screen)"/>`;
    S.defs.push('<linearGradient id="screen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff3d9a"/><stop offset=".5" stop-color="#7a4fff"/><stop offset="1" stop-color="#2fd6ff"/></linearGradient>');
    st += path(`M${n1(cx - stageW / 2 - 20)} 20H${n1(cx + stageW / 2 + 20)}M${n1(cx - stageW / 2 - 10)} 0V${stageY - 30}M${n1(cx + stageW / 2 + 10)} 0V${stageY - 30}`, 'none', 'stroke="#9aa0a8" stroke-width="5"');
    for (let i = 0; i < 12; i++) st += circle(cx - stageW / 2 + 20 + (i * (stageW - 40)) / 11, 26, 6, r.pick(['#ffd23f', '#ff3d9a', '#2fd6ff', '#9cff8a']));
    st += rect(cx - stageW / 2, stageY - 50, stageW, 50, '#2a2d33') + rect(cx - stageW / 2, stageY - 50, stageW, 5, '#4a4f58');
    S.ground.push(st);
    // Band op het podium (geen gewone spelers)
    for (let i = 0; i < 4; i++) S.extras.push({ x: cx - stageW * 0.3 + i * stageW * 0.2 + r.range(-20, 20), y: stageY - 52, stage: true });
    speaker(S, cx - stageW / 2 - 50, stageY, 1.3);
    speaker(S, cx + stageW / 2 + 50, stageY, 1.3);
    fence(S, cx - stageW / 2 - 80, cx + stageW / 2 + 80, stageY + 40);
    for (let i = 0; i < 5; i++) {
      const beamX = cx - stageW / 2 + (i + 0.5) * stageW / 5, len = r.range(560, 700), off = r.range(-100, 100);
      const beam = path(`M${n1(beamX)} 30L${n1(beamX + off - 60)} ${n1(30 + len)}H${n1(beamX + off + 60)}Z`, r.pick(['#ff3d9a', '#2fd6ff', '#ffd23f', '#9cff8a']), 'opacity=".1"');
      anim(S, [beamX - 165, 28, 330, len + 4], beam, { type: 'bob', px: beamX, py: 30, period: r.range(4200, 7500), phase: r.range(0, 6), ax: 0, ay: 0, rot: r.range(0.18, 0.32), sy: 0 });
    }
    // Foodtrucks rechts, dixi's links, bar
    const truckColors = ['#d94b3d', '#3d6fd9', '#f3c623', '#2f9e5b', '#e87d2f', '#7a4fbf', '#1fb5a8'];
    for (let y = 470; y < H - 40; y += r.range(170, 220)) foodTruck(S, W - r.range(150, 190), y, 1, r.pick(truckColors));
    for (let i = 0; i < r.int(5, 8); i++) dixi(S, 40 + i * 30, H - r.range(40, 60), r.pick(['#2f6fd4', '#2f9e5b', '#d94b3d']));
    // Bartent
    const bx = r.range(80, 300), by = r.range(520, 760);
    obj(S, by, shadow(bx + 100, by + 2, 120, 10) + rect(bx, by - 60, 200, 60, '#f2f2ee') + path(`M${bx - 10} ${by - 60}L${bx + 50} ${by - 110}L${bx + 100} ${by - 60}L${bx + 150} ${by - 110}L${bx + 210} ${by - 60}Z`, '#e9e5dc') + rect(bx + 10, by - 34, 180, 34, '#8a6340') + rect(bx + 10, by - 34, 180, 4, '#a8805a'), [bx - 4, by - 40, bx + 204, by + 3], [bx - 10, by - 110, bx + 210, by]);
    S.extras.push({ x: bx + 60, y: by - 30, behind: true }, { x: bx + 140, y: by - 30, behind: true });
    for (let i = 0; i < 10; i++) bin(S, r.range(60, W - 260), r.range(380, H - 30), r.pick(['#3b6b3a', '#d94b3d', '#3d6fd9']));
    for (let i = 0; i < 3; i++) garland(S, r.range(0, 400), r.range(330, 900), r.range(1300, W), r.range(330, 900), r.range(20, 60), 'flags');
    S.zones.push({ x0: cx - stageW * 0.6, y0: stageY + 50, x1: cx + stageW * 0.6, y1: stageY + 380, d: 2.8 });
    S.zones.push({ x0: 0, y0: stageY + 50, x1: W, y1: H, d: 0.95 });
  }
};

THEMES.kermis = {
  name: 'Kermis',
  build(S) {
    const { r } = S;
    S.style = 'normal';
    S.defs.push('<pattern id="tiles" width="40" height="40" patternUnits="userSpaceOnUse"><rect width="40" height="40" fill="#8f8a84"/><rect x="1" y="1" width="18" height="18" fill="#99948d"/><rect x="21" y="21" width="18" height="18" fill="#99948d"/><rect x="21" y="1" width="18" height="18" fill="#938e87"/><rect x="1" y="21" width="18" height="18" fill="#938e87"/></pattern>');
    S.ground.push(rect(0, 0, W, H, 'url(#tiles)'));
    S.ground.push(rect(0, 0, W, 120, '#7aa6c9'));
    let skyline = '';
    for (let x = 0; x < W; x += r.range(40, 90)) skyline += rect(x, r.range(40, 90), r.range(40, 90), 90, '#5f86a6');
    S.ground.push(skyline + rect(0, 110, W, 10, '#6b6762'));
    const left = r.chance(0.5);
    const fwX = left ? r.range(280, 420) : r.range(1580, 1720);
    ferrisWheel(S, fwX, 560, 220);
    carousel(S, left ? r.range(1450, 1650) : r.range(350, 550), 470, 140);
    // Botsauto's
    const rx0 = left ? r.range(1200, 1350) : r.range(120, 260), ry0 = r.range(780, 860), rw = 520, rh = 300;
    let rink = rect(rx0, ry0, rw, rh, '#3a3f46') + rect(rx0, ry0, rw, rh, 'none', 'stroke="#f3c623" stroke-width="6"');
    for (let i = 0; i < 9; i++) {
      const cxp = rx0 + r.range(40, rw - 40), cyp = ry0 + r.range(40, rh - 30), c = r.pick(['#d94b3d', '#3d6fd9', '#2f9e5b', '#f3c623', '#e8508a']);
      rink += `<ellipse cx="${n1(cxp)}" cy="${n1(cyp)}" rx="20" ry="13" fill="${c}"/>` + `<ellipse cx="${n1(cxp)}" cy="${n1(cyp - 2)}" rx="14" ry="8" fill="${shade(c, 0.25)}"/>` + rect(cxp - 0.6, cyp - 40, 1.2, 38, '#888') + circle(cxp, cyp - 6, 3.6, r.pick(['#f6d3b3', '#a8714a', '#e0ac7e']));
    }
    S.ground.push(rink);
    S.ground.push(rect(rx0 - 10, ry0 - 70, rw + 20, 14, '#d94b3d'));
    for (let x = rx0 - 10; x < rx0 + rw + 10; x += 30) S.ground.push(rect(x, ry0 - 70, 15, 14, '#f2f2ee'));
    obj(S, ry0 + rh + 2, rect(rx0 - 6, ry0 + rh - 14, rw + 12, 16, '#f3c623'), [rx0 - 10, ry0 - 60, rx0 + rw + 10, ry0 + rh + 6], [rx0, ry0 + rh - 14, rx0 + rw, ry0 + rh + 2]);
    const awnings = [['#d94b3d', '#f2f2ee'], ['#f3c623', '#d94b3d'], ['#e8508a', '#f2f2ee'], ['#3d6fd9', '#f3c623'], ['#7a4fbf', '#f2f2ee']];
    for (let i = 0; i < r.int(5, 8); i++) {
      const [c1, c2] = r.pick(awnings);
      stall(S, r.range(80, W - 260), r.range(640, 1180), r.range(130, 180), c1, c2, r.pick(['candy', 'snack', 'snack']));
    }
    for (let i = 0; i < r.int(2, 3); i++) {
      const x = r.range(100, W - 100), y = r.range(650, H - 40);
      cart(S, x, y, '#f2f2ee', ['#ff8ac0', '#f2f2ee'], balloons(S, x + 30, y - 10, 1));
    }
    for (let i = 0; i < 6; i++) lamp(S, r.range(60, W - 60), r.range(600, H - 30));
    for (let i = 0; i < 4; i++) garland(S, r.range(0, 900), r.range(560, 700), r.range(1100, W), r.range(560, 700), r.range(10, 40), 'lights');
    S.zones.push({ x0: 0, y0: 160, x1: W, y1: H, d: 1.35 });
  }
};

THEMES.ijsbaan = {
  name: 'IJsbaan',
  build(S) {
    const { r } = S;
    S.style = 'winter';
    S.ground.push(rect(0, 0, W, H, '#eef3f7'));
    speckle(S, 140, ['#dbe6ee', '#ffffff', '#cfdde8'], [0, 0, W, H], [20, 60], [0.4, 0.8]);
    const cx = r.range(900, 1100), cy = r.range(660, 740), rx = r.range(560, 680), ry = r.range(270, 330);
    S.defs.push('<radialGradient id="ice" cx=".5" cy=".4" r=".7"><stop offset="0" stop-color="#e6f6fd"/><stop offset="1" stop-color="#9fd2ea"/></radialGradient>');
    let rink = `<ellipse cx="${n1(cx)}" cy="${n1(cy + 8)}" rx="${n1(rx + 14)}" ry="${n1(ry + 12)}" fill="#c43d3d"/><ellipse cx="${n1(cx)}" cy="${n1(cy)}" rx="${n1(rx + 10)}" ry="${n1(ry + 8)}" fill="#f2f2ee"/>`;
    rink += `<ellipse cx="${n1(cx)}" cy="${n1(cy)}" rx="${n1(rx)}" ry="${n1(ry)}" fill="url(#ice)"/>`;
    for (let i = 0; i < 40; i++) {
      const a = r.range(0, Math.PI * 2), k = r.range(0.2, 0.9);
      const x = cx + Math.cos(a) * rx * k, y = cy + Math.sin(a) * ry * k;
      rink += path(`M${n1(x)} ${n1(y)}q${n1(r.range(-60, 60))} ${n1(r.range(-14, 14))} ${n1(r.range(-120, 120))} ${n1(r.range(-10, 10))}`, 'none', 'stroke="#fff" stroke-width="1.2" opacity=".7"');
    }
    S.ground.push(rink);
    const dir = r.chance(0.5) ? 1 : -1;
    for (let i = r.int(12, 18); i > 0; i--) {
      const k = r.range(0.4, 0.88), ang0 = r.range(0, Math.PI * 2);
      const x = cx + Math.cos(ang0) * rx * k, y = cy + Math.sin(ang0) * ry * k, s = persp(y);
      anim(S, [x - 11 * s, y - 45 * s, 22 * s, 49 * s], figureAt(x, y, randomPerson(r, 'winter'), s), { type: 'orbit', cx, cy, rx: rx * k, ry: ry * k, ang0, period: dir * r.range(15000, 26000), bob: 0 });
    }
    const hutColors = ['#8a5a34', '#a0522d', '#6b4226', '#9a3b2a'];
    let x = r.range(30, 100);
    while (x < W - 160) {
      const w = r.range(120, 170);
      chalet(S, x, r.range(250, 290), w, r.pick(hutColors), r.pick(['#4a2a1a', '#3a3a3a', '#7a2a1a']));
      x += w + r.range(50, 120);
    }
    for (let i = 0; i < r.int(14, 22); i++) {
      const side = r.int(0, 3);
      const px = side === 0 ? r.range(20, 200) : side === 1 ? r.range(W - 200, W - 20) : r.range(20, W - 20);
      const py = side === 2 ? r.range(40, 200) : side === 3 ? r.range(H - 60, H) : r.range(320, H);
      const dx = (px - cx) / (rx + 40), dy = (py - cy) / (ry + 40);
      if (dx * dx + dy * dy < 1.2) continue;
      tree(S, px, py, r.range(0.9, 1.3), 'pine', { snow: true });
    }
    for (let i = 0; i < r.int(3, 5); i++) {
      const px = r.chance(0.5) ? r.range(40, cx - rx - 40) : r.range(cx + rx + 40, W - 40);
      snowman(S, px, r.range(400, H - 30), r.range(0.9, 1.2));
    }
    for (let i = 0; i < 6; i++) lamp(S, r.chance(0.5) ? r.range(30, cx - rx - 20) : r.range(cx + rx + 20, W - 30), r.range(360, H - 20));
    garland(S, 0, r.range(330, 380), W, r.range(330, 380), 30, 'lights');
    let snow = '';
    for (let i = 0; i < 420; i++) snow += circle(r.range(0, W), r.range(0, H), r.range(0.8, 2.6), '#fff', `opacity="${n1(r.range(0.5, 0.95))}"`);
    S.overlay.push(snow);
    S.zones.push({ x0: cx - rx, y0: cy - ry, x1: cx + rx, y1: cy + ry, d: 1.25, ellipse: { cx, cy, rx: rx - 20, ry: ry - 16 } });
    S.zones.push({ x0: 0, y0: 310, x1: W, y1: H, d: 0.8, notEllipse: { cx, cy, rx: rx + 26, ry: ry + 22 } });
  }
};

THEMES.station = {
  name: 'Station',
  build(S) {
    const { r } = S;
    S.style = 'normal';
    S.ground.push(rect(0, 0, W, H, '#7d756c'));
    // Muur met ramen en posters
    let wall = rect(0, 0, W, 130, '#c9b48a') + rect(0, 120, W, 12, '#8a7a5a');
    for (let x = 30; x < W; x += 160) {
      wall += rect(x, 20, 90, 70, '#9cc4dc', 'rx="40"') + path(`M${x + 45} 20V90M${x} 60H${x + 90}`, 'none', 'stroke="#f2efe6" stroke-width="3"');
      wall += rect(x + 104, 40, 40, 56, r.pick(['#d94b3d', '#3d6fd9', '#f3c623', '#2f9e5b', '#e8508a']), 'rx="2"') + rect(x + 108, 46, 32, 20, '#fff', 'opacity=".5"');
    }
    S.ground.push(wall);
    // Perrons en sporen
    const bands = [[140, 330], [450, 690], [810, 1040], [1160, 1250]];
    const tracks = [[330, 450], [690, 810], [1040, 1160]];
    let ground = '';
    for (const [a, b] of tracks) {
      ground += rect(0, a, W, b - a, '#6b645c');
      for (let x = 0; x < W; x += 16) ground += rect(x, a + 26, 7, b - a - 52, '#5a3a24', 'opacity=".8"');
      ground += rect(0, a + 36, W, 5, '#b8bec6') + rect(0, b - 41, W, 5, '#b8bec6');
    }
    for (const [a, b] of bands) {
      ground += rect(0, a, W, b - a, '#b5b0a8') + rect(0, a, W, 6, '#e8e4dc');
      if (b < H) ground += rect(0, b - 14, W, 8, '#f3c623') + rect(0, b - 6, W, 6, '#e8e4dc');
      if (a > 140) ground += rect(0, a + 6, W, 8, '#f3c623');
    }
    S.ground.push(ground);
    speckle(S, 100, ['#a8a39b', '#c2bdb5'], [0, 140, W, H], [8, 30], [0.2, 0.4]);
    // Treinen op een paar sporen
    const trainColors = [['#f3c623', '#2f4b9c'], ['#d94b3d', '#f2f2ee'], ['#3d6fd9', '#f3c623'], ['#2f9e5b', '#f2f2ee']];
    // Eén spoor (soms twee) is vrij: daar rijdt af en toe een trein voorbij
    const passIdx = r.int(0, tracks.length - 1);
    tracks.forEach(([, b], i) => {
      const [c, s] = r.pick(trainColors);
      if (i === passIdx) return passingTrain(S, b - 22, c, s);
      if (!r.chance(0.6)) return r.chance(0.5) ? passingTrain(S, b - 22, c, s) : null;
      const start = r.chance(0.5) ? -40 : r.range(200, 800);
      trainCars(S, start, Math.min(W + 40, start + r.range(900, 1700)), b - 22, c, s);
    });
    // Perronmeubilair
    for (const [a, b] of bands) {
      if (b - a < 150) continue;
      const mid = (a + b) / 2;
      for (let x = r.range(80, 200); x < W - 60; x += r.range(220, 320)) {
        obj(S, mid + 14, shadow(x, mid + 14, 10, 3) + rect(x - 5, mid - 110, 10, 124, '#5a6b7a') + rect(x - 8, mid + 6, 16, 8, '#4a5a6a'), [x - 7, mid + 6, x + 7, mid + 16], [x - 8, mid - 110, x + 8, mid + 14]);
        if (r.chance(0.5)) bench(S, x + r.range(40, 80), mid + r.range(-20, 40), 1.1, '#3d6fd9');
        else if (r.chance(0.5)) {
          const vx = x + r.range(40, 90), vy = mid + r.range(-10, 30);
          obj(S, vy, shadow(vx, vy, 12, 3) + rect(vx - 10, vy - 46, 20, 46, '#f3c623', 'rx="2"') + rect(vx - 7, vy - 42, 14, 12, '#2a3442') + rect(vx - 5, vy - 24, 10, 3, '#24262b'), [vx - 10, vy - 5, vx + 10, vy + 2], [vx - 10, vy - 46, vx + 10, vy]);
        } else bin(S, x + r.range(30, 60), mid + r.range(-20, 30), '#5a6b7a');
      }
      const clockX = r.range(300, W - 300);
      obj(S, a + 40, rect(clockX - 2, a - 50, 4, 90, '#2f3439') + circle(clockX, a - 56, 14, '#f2f2ee', 'stroke="#2f3439" stroke-width="3"') + path(`M${clockX} ${a - 56}V${a - 66}M${clockX} ${a - 56}L${clockX + 7} ${a - 52}`, 'none', 'stroke="#222" stroke-width="1.6"'), [clockX - 3, a + 36, clockX + 3, a + 42], [clockX - 14, a - 70, clockX + 14, a + 40]);
    }
    for (const [a, b] of bands) S.zones.push({ x0: 0, y0: a + 40, x1: W, y1: b - 14, d: b - a < 150 ? 2 : 1.85 });
  }
};

THEMES.camping = {
  name: 'Camping',
  build(S) {
    const { r } = S;
    S.style = 'summer';
    S.ground.push(rect(0, 0, W, H, '#79b351'));
    speckle(S, 220, ['#6aa246', '#8cc462', '#5e9a3e'], [0, 0, W, H], [20, 60], [0.3, 0.6]);
    const lakeLeft = r.chance(0.5);
    const lx = lakeLeft ? r.range(180, 320) : r.range(1680, 1820), ly = r.range(380, 800), lrx = r.range(220, 300), lry = r.range(200, 300);
    let lake = `<ellipse cx="${n1(lx)}" cy="${n1(ly)}" rx="${n1(lrx + 16)}" ry="${n1(lry + 14)}" fill="#c9b48a"/>`;
    lake += `<ellipse cx="${n1(lx)}" cy="${n1(ly)}" rx="${n1(lrx)}" ry="${n1(lry)}" fill="#3f8fc2"/><ellipse cx="${n1(lx - lrx * 0.2)}" cy="${n1(ly - lry * 0.3)}" rx="${n1(lrx * 0.5)}" ry="${n1(lry * 0.3)}" fill="#5aaad6" opacity=".6"/>`;
    for (let i = 0; i < 10; i++) {
      const a = r.range(0, Math.PI * 2), k = r.range(0.3, 0.85);
      lake += `<ellipse cx="${n1(lx + Math.cos(a) * lrx * k)}" cy="${n1(ly + Math.sin(a) * lry * k)}" rx="7" ry="3.6" fill="#4f9a3f"/>`;
    }
    for (let i = 0; i < 3; i++) {
      const bx = lx + r.range(-lrx * 0.5, lrx * 0.5), by = ly + r.range(-lry * 0.5, lry * 0.5);
      lake += `<ellipse cx="${n1(bx)}" cy="${n1(by)}" rx="30" ry="7" fill="${r.pick(['#d94b3d', '#f3c623', '#2f9e5b'])}"/><ellipse cx="${n1(bx)}" cy="${n1(by - 1)}" rx="22" ry="4" fill="#5a3a24"/>`;
    }
    for (let i = 0; i < 30; i++) {
      const a = r.range(0, Math.PI * 2);
      const x = lx + Math.cos(a) * lrx * 1.02, y = ly + Math.sin(a) * lry * 1.02;
      lake += path(`M${n1(x)} ${n1(y)}v-14M${n1(x + 3)} ${n1(y)}v-10M${n1(x - 3)} ${n1(y)}v-11`, 'none', 'stroke="#4f7a2f" stroke-width="1.6"');
    }
    S.ground.push(lake);
    S.ground.push(path(`M${n1(r.range(600, 1400))} 0C${n1(r.range(400, 1600))} 400 ${n1(r.range(400, 1600))} 800 ${n1(r.range(600, 1400))} ${H}`, 'none', 'stroke="#d8c39a" stroke-width="46" opacity=".9"'));
    const lakeBlock = [lx - lrx - 20, ly - lry - 20, lx + lrx + 20, ly + lry + 20];
    const free = (x, y, pad = 60) => !(x > lakeBlock[0] - pad && x < lakeBlock[2] + pad && y > lakeBlock[1] - pad && y < lakeBlock[3] + pad);
    const tentColors = ['#e87d2f', '#2f9e5b', '#3d6fd9', '#d94b3d', '#f3c623', '#7a4fbf', '#1fb5a8', '#8a8f96'];
    for (let i = 0; i < r.int(28, 38); i++) {
      const x = r.range(60, W - 60), y = r.range(80, H - 30);
      if (free(x, y)) domeTent(S, x, y, r.range(1.1, 1.5), r.pick(tentColors));
    }
    for (let i = 0; i < r.int(3, 5); i++) {
      const x = r.range(60, W - 200), y = r.range(120, H - 30);
      if (free(x, y, 140)) caravan(S, x, y, r.pick(['#f2efe6', '#e8e0c8', '#dfe8ee']));
    }
    for (let i = 0; i < r.int(4, 6); i++) {
      const x = r.range(100, W - 100), y = r.range(140, H - 60);
      if (!free(x, y)) continue;
      campfire(S, x, y);
      logSeat(S, x - 30, y + 26);
      logSeat(S, x + 32, y - 18);
    }
    for (let i = 0; i < r.int(3, 6); i++) {
      const x = r.range(80, W - 80), y = r.range(100, H - 40);
      if (free(x, y)) picnicTable(S, x, y);
    }
    for (let i = 0; i < r.int(26, 38); i++) {
      const x = r.range(20, W - 20), y = r.range(30, H);
      if (free(x, y, 30)) tree(S, x, y, r.range(1.1, 1.7), r.chance(0.35) ? 'pine' : 'round');
    }
    S.zones.push({ x0: 0, y0: 60, x1: W, y1: H, d: 0.95, notRect: lakeBlock });
  }
};

THEMES.kantine = {
  name: 'Kantine',
  build(S) {
    const { r } = S;
    S.style = 'indoor';
    const a = r.pick([['#e8e2d6', '#d6cfc0'], ['#dfe6ea', '#c9d3d9'], ['#efe0c8', '#dcc8a8']]);
    S.defs.push(`<pattern id="floor" width="48" height="48" patternUnits="userSpaceOnUse"><rect width="48" height="48" fill="${a[0]}"/><rect width="24" height="24" fill="${a[1]}"/><rect x="24" y="24" width="24" height="24" fill="${a[1]}"/></pattern>`);
    S.ground.push(rect(0, 0, W, H, 'url(#floor)'));
    const wallC = r.pick(['#4a6b8a', '#6b4a6b', '#3f6b5a', '#8a5a3a']);
    let wall = rect(0, 0, W, 170, wallC) + rect(0, 160, W, 12, shade(wallC, -0.3));
    for (let x = 40; x < W; x += 220) wall += rect(x, 24, 160, 100, '#bfe3f2', 'rx="4"') + path(`M${x + 80} 24V124M${x} 74H${x + 160}`, 'none', `stroke="${shade(wallC, 0.3)}" stroke-width="4"`) + rect(x + 6, 30, 50, 88, '#fff', 'opacity=".25"');
    S.ground.push(wall);
    // Uitgiftebalie
    const cy = 300;
    let counter = shadow(W / 2, cy + 2, 760, 10) + rect(260, cy - 50, W - 520, 50, '#9aa0a8') + rect(260, cy - 56, W - 520, 8, '#c9cfd6');
    for (let x = 280; x < W - 300; x += 46) counter += rect(x, cy - 64, 38, 10, '#2a2f36', 'rx="2"') + `<ellipse cx="${x + 19}" cy="${cy - 62}" rx="14" ry="3.6" fill="${r.pick(['#e8b830', '#c97a2a', '#7dc242', '#d8262c', '#f2e6c0'])}"/>`;
    obj(S, cy, counter, [250, cy - 60, W - 250, cy + 4], [260, cy - 70, W - 260, cy]);
    for (let i = 0; i < 4; i++) S.extras.push({ x: r.range(320, W - 320), y: cy - 54, behind: true });
    for (let i = 0; i < 4; i++) vending(S, 40 + i * 34, r.range(260, 300), r.pick(['#d94b3d', '#3d6fd9', '#2f9e5b', '#24262b']));
    const chairColor = r.pick(['#d94b3d', '#3d6fd9', '#f3c623', '#2f9e5b', '#e87d2f']);
    for (let y = 440; y < H - 40; y += r.range(150, 190)) {
      for (let x = r.range(120, 220); x < W - 100; x += r.range(190, 260)) {
        if (r.chance(0.82)) table(S, x + r.range(-20, 20), y + r.range(-15, 15), r.chance(0.5), r.pick(['#c9a27a', '#e8e2d6', '#8a6340']), chairColor);
      }
    }
    for (let i = 0; i < 8; i++) plant(S, r.chance(0.5) ? r.range(20, 80) : r.range(W - 80, W - 20), r.range(360, H - 20), r.range(1, 1.4));
    for (let i = 0; i < 5; i++) bin(S, r.range(60, W - 60), r.range(360, H - 20), r.pick(['#2f9e5b', '#3d6fd9', '#f3c623']));
    S.zones.push({ x0: 0, y0: cy + 30, x1: W, y1: H, d: 1.45 });
  }
};

THEMES.haven = {
  name: 'Haven',
  build(S) {
    const { r } = S;
    S.style = 'normal';
    const quay = r.range(560, 640);
    S.defs.push('<linearGradient id="water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f6f8f"/><stop offset="1" stop-color="#1d4b66"/></linearGradient>');
    S.ground.push(rect(0, 0, W, H, 'url(#water)'));
    let waves = '';
    for (let i = 0; i < 40; i++) {
      const x = r.range(0, W), y = r.range(quay + 30, H);
      waves += path(wavy(x, x + r.range(40, 140), y, 3, 16), 'none', 'stroke="#fff" stroke-width="1.4" opacity=".25"');
    }
    S.ground.push(rect(0, 0, W, quay, '#a8a39b') + rect(0, quay - 12, W, 16, '#6b6762'));
    speckle(S, 120, ['#9a958d', '#b8b3ab'], [0, 0, W, quay - 20], [10, 40], [0.2, 0.4]);
    S.ground.push(waves);
    let lines = '';
    for (let x = 0; x < W; x += 260) lines += rect(x, 280, 120, 6, '#f3c623', 'opacity=".7"');
    S.ground.push(lines);
    // Steigers het water in
    const piers = [];
    let px = r.range(60, 200);
    while (px < W - 160) {
      const pw = r.range(70, 110), ph = r.range(300, 560);
      let pier = rect(px, quay - 4, pw, ph, '#9a6a3a');
      for (let y = quay; y < quay + ph; y += 10) pier += rect(px, y, pw, 1.4, '#6b4226');
      for (let y = quay + 40; y < quay + ph; y += 80) pier += rect(px - 4, y, 6, 10, '#4a2f1a') + rect(px + pw - 2, y, 6, 10, '#4a2f1a');
      S.ground.push(pier);
      piers.push([px, quay, px + pw, quay + ph]);
      // Boot naast de steiger
      const side = r.chance(0.5) ? -1 : 1, bl = r.range(140, 240), bx = side < 0 ? px - bl - 16 : px + pw + 16, by = quay + r.range(60, ph - 20);
      const c = r.pick(['#d94b3d', '#f2f2ee', '#3d6fd9', '#2f9e5b', '#f3c623']);
      if (bx > 0 && bx + bl < W) {
        anim(S, [bx - 10, by - 50, bl + 24, 76], `<ellipse cx="${n1(bx + bl / 2)}" cy="${n1(by + 4)}" rx="${n1(bl / 2 + 6)}" ry="18" fill="#000" opacity=".2"/>` + path(`M${n1(bx)} ${n1(by - 20)}H${n1(bx + bl)}Q${n1(bx + bl + 10)} ${n1(by - 20)} ${n1(bx + bl - 20)} ${n1(by + 12)}H${n1(bx + 16)}Z`, c) + rect(bx + 6, by - 20, bl - 10, 6, shade(c, -0.25)) + rect(bx + bl * 0.3, by - 46, bl * 0.35, 26, '#f2efe6', 'rx="3"') + rect(bx + bl * 0.34, by - 40, bl * 0.27, 8, '#5a6b7a'), { type: 'bob', px: bx + bl / 2, py: by, period: r.range(2600, 4200), phase: r.range(0, 6), ax: 1.5, ay: 2.5, rot: 0.025, sy: 0 });
      }
      px += pw + r.range(240, 380);
    }
    const ccol = ['#d94b3d', '#3d6fd9', '#2f9e5b', '#e87d2f', '#f3c623', '#7a4fbf', '#8a8f96', '#1fb5a8', '#9a3b3b'];
    for (let y = 120; y < quay - 120; y += r.range(130, 170)) {
      let x = r.range(20, 120);
      while (x < W - 200) {
        if (r.chance(0.7)) {
          const w = r.chance(0.5) ? 150 : 210;
          container(S, x, y, w, r.pick(ccol), r.int(1, 3));
          x += w + r.range(60, 140);
        } else x += r.range(120, 200);
      }
    }
    for (let x = 30; x < W; x += r.range(90, 160)) bollard(S, x, quay - 16);
    for (let i = 0; i < r.int(5, 9); i++) crates(S, r.range(40, W - 80), r.range(100, quay - 30));
    gulls(S, r.int(10, 14), [0, 0, W, H]);
    S.zones.push({ x0: 0, y0: 70, x1: W, y1: quay - 22, d: 1.65 });
    for (const [x0, y0, x1, y1] of piers) S.zones.push({ x0: x0 + 10, y0: y0 + 20, x1: x1 - 10, y1: y1 - 6, d: 2.6 });
  }
};

THEMES.park = {
  name: 'Stadspark',
  build(S) {
    const { r } = S;
    S.style = 'summer';
    S.ground.push(rect(0, 0, W, H, '#74b04e'));
    speckle(S, 200, ['#68a344', '#86c25e', '#5e9a3e'], [0, 0, W, H], [20, 70], [0.3, 0.6]);
    for (let i = 0; i < 3; i++) {
      const pts = [r.range(-100, W + 100), r.range(-50, 100), r.range(0, W), r.range(300, 900), r.range(0, W), r.range(300, 900), r.range(-100, W + 100), H + 50];
      const d = `M${n1(pts[0])} ${n1(pts[1])}C${n1(pts[2])} ${n1(pts[3])} ${n1(pts[4])} ${n1(pts[5])} ${n1(pts[6])} ${n1(pts[7])}`;
      S.ground.push(path(d, 'none', 'stroke="#c9b48a" stroke-width="56"') + path(d, 'none', 'stroke="#ddc9a0" stroke-width="44"'));
    }
    const px = r.range(500, 1500), py = r.range(400, 850), prx = r.range(200, 280), pry = r.range(110, 160);
    let pond = `<ellipse cx="${n1(px)}" cy="${n1(py)}" rx="${n1(prx + 12)}" ry="${n1(pry + 10)}" fill="#8a8f7a"/><ellipse cx="${n1(px)}" cy="${n1(py)}" rx="${n1(prx)}" ry="${n1(pry)}" fill="#4a9ac8"/>`;
    const ducks = [];
    for (let i = 0; i < 9; i++) {
      const left = i % 2 === 0, k = r.range(0.3, 0.7);
      const dx = px + (left ? -1 : 1) * (40 + prx * 0.5 * k), dy = py + r.range(-0.6, 0.6) * pry * (1 - k * 0.6);
      const duck = `<ellipse cx="${n1(dx)}" cy="${n1(dy)}" rx="5" ry="3.4" fill="#f2efe6"/>` + circle(dx + 4, dy - 3, 2.4, r.chance(0.5) ? '#2f7a33' : '#f2efe6') + path(`M${n1(dx + 6)} ${n1(dy - 3)}l3 1-3 1z`, '#f2a13a');
      ducks.push([dx, dy, duck, Math.min(prx * 0.25, 50)]);
    }
    pond += rect(px - 20, py - pry - 10, 40, pry * 2 + 20, '#9a6a3a') + rect(px - 22, py - pry - 10, 4, pry * 2 + 20, '#6b4226') + rect(px + 18, py - pry - 10, 4, pry * 2 + 20, '#6b4226');
    S.ground.push(pond);
    for (const [dx, dy, duck, ax] of ducks) anim(S, [dx - 7, dy - 7, 18, 12], duck, { type: 'bob', px: dx, py: dy, period: r.range(9000, 16000), phase: r.range(0, 6), ax: r.range(ax * 0.5, ax), ay: r.range(3, 8), rot: 0, sy: 0 });
    const pondBlock = [px - prx - 10, py - pry - 10, px + prx + 10, py + pry + 10];
    const free = (x, y, pad = 30) => !(x > pondBlock[0] - pad && x < pondBlock[2] + pad && y > pondBlock[1] - pad && y < pondBlock[3] + pad);
    for (let i = 0; i < r.int(9, 14); i++) {
      const x = r.range(60, W - 60), y = r.range(60, H - 30);
      if (!free(x, y, 40)) continue;
      const c1 = r.pick(['#d94b3d', '#3d6fd9', '#f3c623', '#e8508a', '#2f9e5b']);
      let blanket = `<g transform="rotate(${n1(r.range(-20, 20))} ${n1(x)} ${n1(y)})">${rect(x - 32, y - 20, 64, 40, c1)}`;
      for (let k = -24; k < 32; k += 16) blanket += rect(x + k, y - 20, 8, 40, '#f2f2ee', 'opacity=".55"');
      blanket += '</g>' + rect(x + 10, y - 12, 14, 9, '#b88a52', 'rx="2"') + circle(x - 12, y + 4, 3, '#d8262c');
      S.ground.push(blanket);
    }
    for (let i = 0; i < r.int(5, 8); i++) {
      const x = r.range(60, W - 60), y = r.range(60, H - 30);
      if (!free(x, y)) continue;
      let flowers = `<ellipse cx="${n1(x)}" cy="${n1(y)}" rx="46" ry="18" fill="#6b4a2a"/>`;
      for (let k = 0; k < 24; k++) flowers += circle(x + r.range(-40, 40), y + r.range(-14, 14), 2.6, r.pick(['#e8508a', '#f3c623', '#d94b3d', '#f2f2ee', '#7a4fbf']));
      S.ground.push(flowers);
    }
    const playX = r.chance(0.5) ? r.range(150, 450) : r.range(1550, 1850), playY = r.range(850, 1100);
    S.ground.push(rect(playX - 90, playY - 60, 180, 120, '#e8d29a', 'rx="12"'));
    slide(S, playX - 40, playY + 10);
    swing(S, playX + 50, playY - 10);
    for (let i = 0; i < r.int(26, 38); i++) {
      const x = r.range(20, W - 20), y = r.range(20, H);
      if (free(x, y, 50)) tree(S, x, y, r.range(1.1, 1.8), 'round', r.chance(0.15) ? { fruit: '#d8262c' } : {});
    }
    for (let i = 0; i < r.int(8, 12); i++) {
      const x = r.range(60, W - 60), y = r.range(60, H - 20);
      if (free(x, y)) bench(S, x, y, 1.1, r.pick(['#8a5a34', '#2f4b2a', '#3d6fd9']));
    }
    for (let i = 0; i < r.int(4, 7); i++) {
      const x = r.range(40, W - 40), y = r.range(40, H - 20);
      if (free(x, y)) bush(S, x, y, r.range(0.9, 1.4));
    }
    cart(S, r.range(200, W - 200), r.range(300, H - 60), '#f2f2ee', ['#f3c623', '#f2f2ee']);
    for (let i = 0; i < r.int(2, 4); i++) {
      const kx = r.range(140, W - 140), ky = r.range(60, 400), c = r.pick(['#d94b3d', '#f3c623', '#3d6fd9', '#e8508a']);
      let kites = path(`M${n1(kx)} ${n1(ky - 20)}L${n1(kx + 14)} ${n1(ky)}L${n1(kx)} ${n1(ky + 26)}L${n1(kx - 14)} ${n1(ky)}Z`, c) + path(`M${n1(kx)} ${n1(ky - 20)}V${n1(ky + 26)}M${n1(kx - 14)} ${n1(ky)}H${n1(kx + 14)}`, 'none', 'stroke="#333" stroke-width=".8"');
      const sh = r.range(250, 400);
      kites += path(`M${n1(kx)} ${n1(ky + 26)}q${n1(r.range(-60, 60))} ${n1(r.range(120, 200))} ${n1(r.range(-120, 120))} ${n1(sh)}`, 'none', 'stroke="#333" stroke-width=".6" opacity=".6"');
      anim(S, [kx - 140, ky - 24, 280, sh + 56], kites, { type: 'bob', px: kx, py: ky + 26 + sh, period: r.range(3000, 5000), phase: r.range(0, 6), ax: 10, ay: 6, rot: 0.06, sy: 0 });
    }
    S.zones.push({ x0: 0, y0: 40, x1: W, y1: H, d: 1.05, notRect: pondBlock });
  }
};

THEMES.dierentuin = {
  name: 'Dierentuin',
  build(S) {
    const { r } = S;
    S.style = 'summer';
    S.ground.push(rect(0, 0, W, H, '#77b455'));
    speckle(S, 240, ['#66a347', '#87c464', '#5d993f'], [0, 0, W, H], [20, 70], [0.3, 0.6]);
    const pathC = '#dcc89e', edge = '#c4ad7f';
    S.ground.push(rect(0, 555, W, 195, pathC) + rect(0, 555, W, 7, edge) + rect(0, 743, W, 7, edge));
    S.ground.push(rect(835, 0, 330, H, pathC) + rect(835, 0, 7, H, edge) + rect(1158, 0, 7, H, edge));
    S.ground.push(rect(0, 1135, W, 115, pathC) + rect(0, 1135, W, 7, edge));
    speckle(S, 90, ['#cbb587', '#e8d5ab'], [0, 565, W, 740], [8, 30], [0.2, 0.4]);
    // Hagen langs de bovenrand, met een gat voor het middenpad
    let hedge = rect(0, 112, 835, 24, '#4f8f3a') + rect(1165, 112, W - 1165, 24, '#4f8f3a');
    for (let x = 12; x < W; x += 30) {
      if (x > 820 && x < 1180) continue;
      hedge += circle(x, 112, 12, '#5a9a44');
    }
    S.ground.push(hedge);
    for (let i = 0; i < 12; i++) {
      const x = r.chance(0.5) ? r.range(30, 800) : r.range(1200, W - 30);
      if (i < 8) tree(S, x, r.range(35, 105), r.range(1.0, 1.5), r.chance(0.3) ? 'pine' : 'round');
      else bush(S, x, r.range(40, 104), r.range(1, 1.5));
    }

    // --- Savanne (linksboven) ---
    S.ground.push(rect(70, 155, 700, 385, '#dcc07e'));
    speckle(S, 70, ['#d1b36c', '#e6cc8c'], [70, 155, 770, 540], [8, 26], [0.25, 0.5]);
    S.ground.push('<ellipse cx="150" cy="232" rx="62" ry="33" fill="#c4ad7f"/><ellipse cx="150" cy="230" rx="53" ry="26" fill="#4aa3d1"/><ellipse cx="138" cy="224" rx="22" ry="8" fill="#bfe8ff" opacity=".5"/>');
    S.ground.push(rect(68, 155, 5, 385, '#8a5a34') + rect(767, 155, 5, 385, '#8a5a34'));
    giraffe(S, 320, 500, 1.0);
    giraffe(S, 600, 478, 0.86, true);
    zebra(S, 455, 520, 0.92);
    zebra(S, 200, 505, 0.82, true);
    rock(S, 520, 445, 1.0, '#b7a58a');
    rock(S, 690, 505, 0.85, '#b7a58a');
    rock(S, 390, 480, 0.65, '#b7a58a');
    tree(S, 708, 512, 1.25, 'round', { greens: ['#7e9a3a', '#8fae46', '#6f8a2f'] });
    tree(S, 470, 470, 0.95, 'round', { greens: ['#8a9a3a', '#9aae46', '#77902f'] });
    bush(S, 100, 525, 1.0, '#8a9a4a');
    bush(S, 280, 420, 0.8, '#8a9a4a');
    let grass = '';
    for (let i = 0; i < 26; i++) {
      const gx = r.range(90, 750), gy = r.range(170, 520);
      grass += path(`M${n1(gx)} ${n1(gy)}l-3 -8M${n1(gx)} ${n1(gy)}l1 -10M${n1(gx)} ${n1(gy)}l4 -7`, 'none', 'stroke="#b8a85a" stroke-width="1.4"');
    }
    S.ground.push(grass);
    fence(S, 70, 770, 540, '#8a5a34');

    // --- Olifanten (rechtsboven) ---
    S.ground.push(rect(1230, 155, 700, 385, '#b9b06c'));
    speckle(S, 70, ['#a9a05c', '#c9c07c'], [1230, 155, 1930, 540], [10, 30], [0.25, 0.5]);
    S.ground.push('<ellipse cx="1760" cy="440" rx="85" ry="42" fill="#a08f6c"/><ellipse cx="1760" cy="437" rx="72" ry="33" fill="#6b5a3a"/><ellipse cx="1740" cy="430" rx="28" ry="10" fill="#8a7a52" opacity=".6"/>');
    S.ground.push(rect(1228, 155, 5, 385, '#8a5a34') + rect(1927, 155, 5, 385, '#8a5a34'));
    elephant(S, 1450, 490, 1.0);
    elephant(S, 1690, 420, 0.82, true);
    rock(S, 1300, 480, 1.0, '#9a958a');
    rock(S, 1860, 320, 0.9, '#9a958a');
    rock(S, 1560, 520, 0.75, '#9a958a');
    tree(S, 1285, 300, 1.2, 'palm');
    tree(S, 1885, 450, 1.15, 'palm');
    tree(S, 1500, 290, 1.0, 'round', { greens: ['#6f9a4a', '#7fae56', '#5e8a3a'] });
    bush(S, 1330, 520, 1.1, '#7f9a4a');
    hayBale(S, 1470, 525, 1.15);
    fence(S, 1230, 1930, 540, '#8a5a34');

    // --- Pinguinrots (linksonder) ---
    S.ground.push(rect(70, 800, 700, 320, '#dbeaf2'));
    speckle(S, 80, ['#cfe0ea', '#ffffff', '#c2d6e2'], [70, 800, 770, 1120], [14, 40], [0.35, 0.7]);
    S.ground.push('<ellipse cx="430" cy="1010" rx="200" ry="85" fill="#b8c6cf"/><ellipse cx="430" cy="1005" rx="185" ry="74" fill="#4aa3d1"/><ellipse cx="380" cy="990" rx="70" ry="24" fill="#bfe8ff" opacity=".45"/>');
    for (const [ix, iy, ir] of [[330, 970, 26], [510, 1040, 32], [560, 990, 22], [270, 1035, 20]]) S.ground.push(`<ellipse cx="${ix}" cy="${iy}" rx="${ir}" ry="${ir * 0.45}" fill="#f2f8fb"/>`);
    S.ground.push(rect(68, 800, 5, 320, '#8a8f96') + rect(767, 800, 5, 320, '#8a8f96'));
    penguin(S, 240, 900, 1.05); penguin(S, 320, 1060, 1.0, true); penguin(S, 470, 910, 0.95);
    penguin(S, 590, 1040, 1.08, true); penguin(S, 680, 930, 0.92); penguin(S, 560, 1080, 0.88);
    rock(S, 160, 1040, 1.2, '#8a9aa8'); rock(S, 690, 1020, 1.0, '#8a9aa8'); rock(S, 680, 860, 0.85, '#8a9aa8');
    rock(S, 120, 880, 0.9, '#b8c6cf'); rock(S, 520, 920, 0.7, '#b8c6cf');
    S.ground.push('<path d="M560 940Q600 880 660 910L650 930Q605 908 575 956Z" fill="#f2f8fb" opacity=".9"/>');
    for (let i = 0; i < 12; i++) {
      const gx = r.range(90, 750), gy = r.range(820, 1090);
      S.ground.push(path(`M${n1(gx)} ${n1(gy)}l-3 -7M${n1(gx)} ${n1(gy)}l3 -7`, 'none', 'stroke="#c2d6e2" stroke-width="1.3"'));
    }
    fence(S, 70, 770, 1120, '#8a8f96');

    // --- Flamingovijver (rechtsonder) ---
    S.ground.push(rect(1230, 800, 700, 320, '#7fb455'));
    speckle(S, 60, ['#6fa246', '#8fc464'], [1230, 800, 1930, 1120], [18, 46], [0.25, 0.5]);
    S.ground.push('<ellipse cx="1580" cy="990" rx="280" ry="106" fill="#c9b48a"/><ellipse cx="1580" cy="988" rx="262" ry="94" fill="#3f8fc2"/><ellipse cx="1510" cy="962" rx="100" ry="30" fill="#5aaad6" opacity=".5"/><ellipse cx="1580" cy="982" rx="72" ry="26" fill="#d9bd7a"/>');
    let reeds = '';
    for (let i = 0; i < 34; i++) {
      const a = r.range(0, Math.PI * 2);
      const x = 1580 + Math.cos(a) * 266, y = 988 + Math.sin(a) * 98;
      reeds += path(`M${n1(x)} ${n1(y)}v-14M${n1(x + 3)} ${n1(y)}v-10M${n1(x - 3)} ${n1(y)}v-11`, 'none', 'stroke="#4f7a2f" stroke-width="1.6"');
    }
    S.ground.push(reeds + rect(1228, 800, 5, 320, '#8a5a34') + rect(1927, 800, 5, 320, '#8a5a34'));
    flamingo(S, 1420, 1040, 1.05); flamingo(S, 1510, 1060, 0.95, true); flamingo(S, 1640, 930, 1.0);
    flamingo(S, 1730, 1010, 1.1, true); flamingo(S, 1560, 950, 0.85); flamingo(S, 1830, 1060, 0.98);
    flamingo(S, 1370, 930, 0.9, true); flamingo(S, 1900, 950, 0.88);
    for (let i = 0; i < 9; i++) {
      const lx = 1580 + r.range(-160, 160), ly = 988 + r.range(-60, 60);
      S.ground.push(`<ellipse cx="${n1(lx)}" cy="${n1(ly)}" rx="12" ry="6" fill="#4f9a3f"/>` + circle(lx, ly - 1, 2.2, '#f2f2ee'));
    }
    tree(S, 1320, 940, 1.1, 'palm'); tree(S, 1580, 984, 0.85, 'palm'); bush(S, 1870, 860, 1.2, '#6a9a4a'); bush(S, 1280, 1090, 0.9, '#6a9a4a');
    fence(S, 1230, 1930, 1120, '#8a5a34');

    // --- Paden: bankjes, borden, kramen, lampen ---
    for (let i = 0; i < 6; i++) {
      const bx = [190, 520, 880, 1120, 1500, 1840][i], by = [575, 575, 760, 760, 575, 575][i];
      bench(S, bx, by, 1.1, r.pick(['#8a5a34', '#2f4b2a', '#3d6fd9']));
    }
    signpost(S, 810, 550, 1.0, '#2f9e5b');
    signpost(S, 1190, 550, 1.0, '#e87d2f');
    signpost(S, 810, 770, 1.0, '#3d6fd9');
    signpost(S, 1190, 770, 1.0, '#d94b3d');
    for (let i = 0; i < 7; i++) {
      const lx = [60, 760, 830, 1170, 1240, 1600, 1940][i], ly = [590, 725, 590, 590, 725, 590, 725][i];
      lamp(S, lx, ly, 0.95);
    }
    for (let i = 0; i < 8; i++) {
      const bx = r.chance(0.5) ? r.range(20, 810) : r.range(1190, W - 20), by = r.range(565, 735);
      bin(S, bx, by, r.pick(['#3b6b3a', '#d94b3d', '#3d6fd9']));
    }
    cart(S, 340, 700, '#f2f2ee', ['#3d6fd9', '#f2f2ee']);
    cart(S, 1630, 610, '#f2f2ee', ['#e8508a', '#f2f2ee'], balloons(S, 1660, 600, 1));
    stall(S, 1260, 725, 170, '#f3c623', '#d94b3d', 'snack');
    stall(S, 520, 610, 150, '#2f9e5b', '#f2f2ee', 'fruit');
    for (let i = 0; i < 9; i++) {
      const fx = r.chance(0.5) ? r.range(20, 800) : r.range(1200, W - 20);
      const fy = r.chance(0.5) ? r.range(30, 100) : r.range(1150, 1235);
      let bed = `<ellipse cx="${n1(fx)}" cy="${n1(fy)}" rx="30" ry="10" fill="#6b4a2a"/>`;
      for (let k = 0; k < 14; k++) bed += circle(fx + r.range(-24, 24), fy + r.range(-7, 7), 2.2, r.pick(['#e8508a', '#f3c623', '#d94b3d', '#f2f2ee', '#7a4fbf']));
      S.ground.push(bed);
    }
    garland(S, 838, 178, 1162, 178, 20, 'flags');
    gulls(S, 4, [0, 0, W, 260]);
    butterflies(S, 14, [0, 150, W, H]);

    S.zones.push({ x0: 845, y0: 125, x1: 1155, y1: H, d: 3.0 });
    S.zones.push({ x0: 0, y0: 565, x1: W, y1: 740, d: 3.2 });
    S.zones.push({ x0: 0, y0: 1145, x1: W, y1: 1240, d: 2.6 });
  }
};

THEMES.zwembad = {
  name: 'Zwembad',
  build(S) {
    const { r } = S;
    S.style = 'beach';
    S.defs.push('<pattern id="pooltiles" width="64" height="64" patternUnits="userSpaceOnUse"><rect width="64" height="64" fill="#e6edf1"/><rect x="1" y="1" width="30" height="30" rx="4" fill="#d7e3ea"/><rect x="33" y="33" width="30" height="30" rx="4" fill="#d7e3ea"/></pattern>');
    S.ground.push(rect(0, 0, W, H, 'url(#pooltiles)'));
    // Muur met hoge ramen en planten
    let wall = rect(0, 0, W, 202, '#2f8496') + rect(0, 190, W, 14, '#1f5f6c') + rect(0, 0, W, 10, '#236b79');
    for (let x = 40; x < W; x += 240) {
      wall += rect(x, 26, 150, 116, '#bfe8ff', 'rx="48"') + rect(x + 6, 32, 138, 104, '#d9f2ff', 'rx="42"', 'opacity=".6"');
      wall += path(`M${x + 100} 130Q${x + 92} 86 ${x + 108} 62M${x + 104} 78Q${x + 84} 74 ${x + 80} 90M${x + 104} 84Q${x + 126} 78 ${x + 130} 94`, 'none', 'stroke="#3f8f6a" stroke-width="4" stroke-linecap="round"');
    }
    for (let x = 0; x < W; x += 320) wall += rect(x, 0, 18, 202, '#f2efe6') + rect(x - 4, 186, 26, 16, '#d6cfc0');
    S.ground.push(wall);
    S.defs.push('<linearGradient id="poolwater" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f8fb8"/><stop offset="1" stop-color="#57c0dd"/></linearGradient>');
    // Groot bad
    S.ground.push(rect(372, 312, 1256, 646, '#f2efe6', 'rx="30"') + rect(382, 322, 1236, 626, '#c9d6dc', 'rx="26"') + rect(390, 330, 1220, 610, 'url(#poolwater)', 'rx="22"'));
    for (const ly of [440, 540, 640]) {
      S.ground.push(path(`M408 ${ly}H896`, 'none', 'stroke="#f2f2ee" stroke-width="2" opacity=".55"'));
      for (let x = 428; x < 890; x += 42) S.ground.push(circle(x, ly, 4.4, x % 84 < 42 ? '#e8508a' : '#f3c623'));
    }
    for (let i = 0; i < 6; i++) {
      const tx = r.range(420, 1550), ty = r.range(380, 900);
      S.ground.push(`<circle cx="${n1(tx)}" cy="${n1(ty)}" r="16" fill="none" stroke="#bfe8ff" stroke-width="2" opacity=".25"/>`);
    }
    // Golven
    let waves = '';
    for (let i = 0; i < 16; i++) {
      const y = r.range(360, 900), x = r.range(410, 1420);
      waves += path(wavy(x, x + r.range(60, 180), y, 3, 18), 'none', 'stroke="#fff" stroke-width="1.8" opacity=".35"');
    }
    anim(S, [395, 365, 1210, 560], waves, { type: 'bob', px: 1000, py: 650, period: 6500, phase: 0, ax: 10, ay: 2.5, rot: 0, sy: 0 });
    // Zwemmers
    for (let i = 0; i < 22; i++) {
      const x = r.range(450, 1560), y = r.range(400, 890);
      const skin = r.pick(['#f6d3b3', '#e0ac7e', '#a8714a', '#6b4026', '#e8b48a']);
      let sw = '';
      if (r.chance(0.4)) sw += `<ellipse cx="${n1(x)}" cy="${n1(y + 3)}" rx="13" ry="5" fill="none" stroke="${r.pick(['#d94b3d', '#f3c623', '#e8508a', '#f2f2ee'])}" stroke-width="4"/>`;
      sw += circle(x, y - 2, 4.6, skin) + path(`M${n1(x - 4.8)} ${n1(y - 3)}Q${n1(x)} ${n1(y - 11)} ${n1(x + 4.8)} ${n1(y - 3)}Z`, r.pick(['#1c1410', '#5a3b22', '#c08a45', '#e2c27a', '#24262b']));
      sw += path(`M${n1(x - 10)} ${n1(y + 4)}Q${n1(x)} ${n1(y + 8)} ${n1(x + 10)} ${n1(y + 4)}`, 'none', 'stroke="#f2f2ee" stroke-width="1.4" opacity=".6"');
      anim(S, [x - 20, y - 16, 40, 28], sw, { type: 'bob', px: x, py: y, period: r.range(2200, 3800), phase: r.range(0, 6), ax: r.range(6, 18), ay: 2.4, rot: 0.06, sy: 0 });
    }
    // Dobbers en een bal
    for (let i = 0; i < 6; i++) {
      const x = r.range(460, 1540), y = r.range(400, 880);
      const c = r.pick(['#e8508a', '#f3c623', '#f2f2ee', '#2f9e5b', '#7a4fbf']);
      const ring = `<ellipse cx="${n1(x)}" cy="${n1(y)}" rx="15" ry="7" fill="none" stroke="${c}" stroke-width="5"/><ellipse cx="${n1(x - 4)}" cy="${n1(y - 2)}" rx="5" ry="2" fill="#fff" opacity=".45"/>`;
      anim(S, [x - 24, y - 12, 48, 24], ring, { type: 'bob', px: x, py: y, period: r.range(3800, 6200), phase: r.range(0, 6), ax: r.range(14, 30), ay: r.range(3, 7), rot: 0.12, sy: 0 });
    }
    {
      const bx = r.range(600, 1400), by = r.range(450, 800);
      const ball = circle(bx, by, 10, '#f2f2ee') + path(`M${bx - 10} ${by}A10 10 0 0 1 ${bx} ${by - 10}V${by}Z`, '#d94b3d') + path(`M${bx + 10} ${by}A10 10 0 0 1 ${bx} ${by + 10}V${by}Z`, '#3d6fd9');
      anim(S, [bx - 30, by - 26, 60, 52], ball, { type: 'bob', px: bx, py: by, period: 2600, phase: r.range(0, 6), ax: 26, ay: 16, rot: 0.25, sy: 0 });
    }
    // Grote opblaasfiguren
    {
      const fx = r.range(560, 860), fy = r.range(680, 840);
      const swan = `<ellipse cx="${fx}" cy="${fy}" rx="28" ry="13" fill="none" stroke="#f08aa8" stroke-width="10"/>`
        + path(`M${fx + 22} ${fy - 4}Q${fx + 30} ${fy - 18} ${fx + 24} ${fy - 32}`, 'none', 'stroke="#f08aa8" stroke-width="7" stroke-linecap="round"')
        + circle(fx + 22, fy - 35, 8, '#f08aa8') + path(`M${fx + 28} ${fy - 35}l9 3l-8 4z`, '#f2a13a') + circle(fx + 24, fy - 37, 1.4, '#24262b');
      anim(S, [fx - 44, fy - 52, 92, 74], swan, { type: 'bob', px: fx, py: fy, period: 5200, phase: r.range(0, 6), ax: 24, ay: 5, rot: 0.08, sy: 0 });
    }
    {
      const fx = r.range(1120, 1480), fy = r.range(480, 680);
      let croc = `<ellipse cx="${fx}" cy="${fy}" rx="40" ry="11" fill="#2f9e5b"/><ellipse cx="${fx - 46}" cy="${fy - 2}" rx="18" ry="5" fill="#2f9e5b"/>`;
      croc += `<ellipse cx="${fx + 44}" cy="${fy - 3}" rx="20" ry="9" fill="#2f9e5b"/><ellipse cx="${fx + 58}" cy="${fy + 1}" rx="14" ry="6" fill="#3fae4a"/>`;
      for (let i = 0; i < 5; i++) croc += `<path d="M${fx - 24 + i * 13} ${fy - 10}l5 -8l5 8z" fill="#1f7a43"/>`;
      for (let i = 0; i < 4; i++) croc += circle(fx + 50 + i * 6, fy + 2, 1.6, '#f2f2ee');
      croc += circle(fx + 48, fy - 6, 2.2, '#fff') + circle(fx + 48, fy - 6, 1, '#24262b');
      anim(S, [fx - 76, fy - 32, 164, 64], croc, { type: 'bob', px: fx, py: fy, period: 4600, phase: r.range(0, 6), ax: 26, ay: 4, rot: 0.04, sy: 0 });
    }
    {
      const fx = r.range(1000, 1320), fy = r.range(760, 880);
      let donut = `<ellipse cx="${fx}" cy="${fy}" rx="30" ry="14" fill="none" stroke="#f3c623" stroke-width="11"/><ellipse cx="${fx}" cy="${fy}" rx="30" ry="14" fill="none" stroke="#e8792a" stroke-width="4" stroke-dasharray="9 11"/>`;
      for (let i = 0; i < 5; i++) donut += `<rect x="${fx - 22 + i * 10}" y="${fy - 10 + (i % 2) * 4}" width="6" height="2.4" rx="1" fill="${['#e8508a', '#3d6fd9', '#f2f2ee', '#2f9e5b'][i % 4]}" transform="rotate(${i * 24 - 30} ${fx} ${fy})"/>`;
      anim(S, [fx - 46, fy - 30, 92, 56], donut, { type: 'bob', px: fx, py: fy, period: 5800, phase: r.range(0, 6), ax: 20, ay: 4, rot: 0.12, sy: 0 });
    }
    // Grote glijbaan rechtsboven
    let slideSvg = path('M1770 118C1680 150 1720 260 1600 330Q1520 372 1470 408', 'none', 'stroke="#c9c2b4" stroke-width="34" stroke-linecap="round"');
    slideSvg += path('M1770 118C1680 150 1720 260 1600 330Q1520 372 1470 408', 'none', 'stroke="#f3c623" stroke-width="26" stroke-linecap="round"');
    slideSvg += path('M1768 122C1684 154 1720 258 1602 326Q1524 366 1476 400', 'none', 'stroke="#bfe8ff" stroke-width="7" stroke-linecap="round" opacity=".7"');
    slideSvg += rect(1740, 60, 60, 70, '#8a6340', 'rx="4"') + rect(1756, 46, 28, 22, '#f3c623', 'rx="3"') + path('M1748 130V312M1790 130V286', 'none', 'stroke="#8a6340" stroke-width="6"') + rect(1740, 296, 16, 10, '#6b4226') + rect(1784, 272, 16, 10, '#6b4226');
    S.ground.push(slideSvg);
    anim(S, [1430, 360, 110, 90], path('M1470 402q-22 22 -40 6M1482 410q-8 26 14 24M1460 418q4 20 -18 18', 'none', 'stroke="#f2f8fb" stroke-width="4" stroke-linecap="round" opacity=".85"') , { type: 'bob', px: 1470, py: 405, period: 700, phase: 1, ax: 2, ay: 0, rot: 0.05, sy: 0.06 });
    // Duikplanken
    for (const [dx, dir] of [[660, 1], [1180, -1]]) {
      const board = shadow(dx, 336, 34, 4) + rect(dx - 8, 314, 16, 22, '#c9c2b4') + rect(dx - 44 * dir, 300, 88, 7, '#3d6fd9', 'rx="3"') + rect(dx - 44 * dir, 300, 88, 2, '#f2f2ee');
      obj(S, 336, board, [dx - 10, 312, dx + 10, 338], [dx - 46, 296, dx + 46, 336]);
    }
    // Ligbedden en parasols op het dek
    const chairColors = ['#1fb5a8', '#e8508a', '#f3c623', '#3d6fd9', '#d94b3d', '#7a4fbf'];
    for (let i = 0; i < 7; i++) {
      const lx = 420 + i * 190 + r.range(-20, 20), ly = r.range(1050, 1110);
      loungeChair(S, lx, ly, chairColors[i % chairColors.length]);
      towel(S, lx - 26, ly + 16, 44, 18, r.pick(['#d94b3d', '#3d6fd9', '#f3c623', '#2f9e5b']), '#f2f2ee', r.range(-12, 12));
    }
    for (const [px, py, c1, c2] of [[220, 1080, '#d94b3d', '#f2f2ee'], [1760, 1020, '#f3c623', '#2f7a33'], [1880, 760, '#3d6fd9', '#f2f2ee'], [120, 700, '#e8508a', '#f2f2ee']]) parasol(S, px, py, 1.2, c1, c2);
    lifeguard(S, 280, 326);
    lifeguard(S, 1720, 326);
    cart(S, 320, 1020, '#f2f2ee', ['#d94b3d', '#f2f2ee']);
    for (let i = 0; i < 4; i++) vending(S, 44 + i * 34, 420, r.pick(['#d94b3d', '#3d6fd9', '#2f9e5b', '#24262b']));
    for (let i = 0; i < 8; i++) {
      const side = r.int(0, 3);
      const px = side === 0 ? r.range(20, 340) : side === 1 ? r.range(1660, W - 20) : r.range(30, W - 30);
      const py = side === 2 ? r.range(220, 300) : side === 3 ? r.range(1160, 1230) : r.range(380, 920);
      if (side === 0 || side === 1) plant(S, px, py, r.range(1.4, 2.0));
      else bench(S, px, py, 1.1, r.pick(['#8a5a34', '#3d6fd9']));
    }
    for (let i = 0; i < 5; i++) bin(S, r.range(40, W - 40), r.pick([250, 1010, 1190]), r.pick(['#2f9e5b', '#3d6fd9', '#f3c623']));
    garland(S, 0, 34, W, 34, 22, 'lights');
    S.zones.push({ x0: 0, y0: 204, x1: W, y1: 320, d: 2.3 });
    S.zones.push({ x0: 0, y0: 950, x1: W, y1: 1245, d: 2.25 });
    S.zones.push({ x0: 0, y0: 330, x1: 380, y1: 940, d: 2.15 });
    S.zones.push({ x0: 1620, y0: 330, x1: W, y1: 940, d: 2.15 });
  }
};

THEMES.winkelcentrum = {
  name: 'Winkelcentrum',
  build(S) {
    const { r } = S;
    S.style = 'indoor';
    S.defs.push('<pattern id="mallfloor" width="72" height="72" patternUnits="userSpaceOnUse"><rect width="72" height="72" fill="#e2ddd4"/><rect x="1" y="1" width="34" height="34" fill="#efebe3"/><rect x="37" y="37" width="34" height="34" fill="#efebe3"/></pattern>');
    S.ground.push(rect(0, 0, W, H, 'url(#mallfloor)'));
    // Bovenrand (plafond + lichtjes)
    S.ground.push(rect(0, 0, W, 26, '#1f2328'));
    for (let x = 40; x < W; x += 120) S.ground.push(circle(x, 14, 6, '#ffe8a0') + circle(x, 14, 12, '#ffe8a0', 'opacity=".18"'));
    S.ground.push(rect(0, 232, W, 14, '#c9c2b4') + rect(0, 246, W, 4, '#8a8478'));
    const shops = [
      ['bakkerij', '#b8643a'], ['kleding', '#3d6fd9'], ['speelgoed', '#e8508a'],
      ['electronica', '#2f7f8f'], ['boeken', '#7a4fbf'], ['bloemen', '#2f9e5b']
    ];
    let toyWin = null;
    shops.forEach(([kind, accent], i) => {
      const win = shopFront(S, 40 + i * 316, 296, kind, accent);
      if (kind === 'speelgoed') toyWin = win;
    });
    // Grote hangklok
    bigClock(S, 978, 116, 44);
    // Speelgoedtreintje in de etalage
    if (toyWin) {
      const tx = toyWin.x + 8, ty = toyWin.y + toyWin.h - 30;
      let trein = rect(tx, ty - 18, 34, 14, '#d94b3d', 'rx="3"') + rect(tx + 10, ty - 25, 14, 8, '#3d6fd9', 'rx="2"') + circle(tx + 8, ty - 3, 4, '#24262b') + circle(tx + 27, ty - 3, 4, '#24262b');
      trein += rect(tx + 40, ty - 14, 24, 10, '#f3c623', 'rx="2"') + circle(tx + 46, ty - 3, 3.4, '#24262b') + circle(tx + 58, ty - 3, 3.4, '#24262b');
      trein += path(`M${tx + 2} ${ty - 22}q4 -6 8 0M${tx + 20} ${ty - 22}q4 -6 8 0`, 'none', 'stroke="#f2f2ee" stroke-width="2" stroke-linecap="round"');
      anim(S, [tx - 4, toyWin.y + toyWin.h - 34, toyWin.w - 8, 34], trein, { type: 'slide', dx: toyWin.w - 84, dy: 0, period: 7200, phase: r.range(0, 1) });
    }
    // Draaiend reclamebord boven de winkels
    {
      const sx = 1300, sy = 198;
      const tag = path(`M${sx - 20} ${sy - 20}H${sx + 4}L${sx + 22} ${sy}L${sx + 4} ${sy + 20}H${sx - 20}Z`, '#d94b3d') + circle(sx - 10, sy, 5, '#f2f2ee') + rect(sx - 2, sy - 3, 14, 6, '#f3c623', 'rx="2"');
      anim(S, [sx - 30, sy - 30, 60, 60], tag, { type: 'spin', px: sx, py: sy, period: 7200 });
    }
    // Plein rond de fontein
    S.ground.push(circle(1000, 640, 190, '#d4cec2') + circle(1000, 640, 168, '#e6e0d5') + circle(1000, 640, 190, 'none', 'stroke="#b8b0a2" stroke-width="3"'));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      S.ground.push(circle(1000 + Math.cos(a) * 180, 640 + Math.sin(a) * 180, 6, '#f3c623'));
    }
    fountain(S, 1000, 650, 88);
    // Kramen en karren
    stall(S, 280, 900, 160, '#2f9e5b', '#f2f2ee', 'flowers');
    stall(S, 1140, 1010, 170, '#e8508a', '#f2f2ee', 'candy');
    stall(S, 1600, 660, 150, '#3d6fd9', '#f2f2ee', 'clothes');
    stall(S, 180, 470, 150, '#b8643a', '#f2f2ee', 'cheese');
    cart(S, 600, 520, '#f2f2ee', ['#f3c623', '#f2f2ee'], balloons(S, 630, 510, 1));
    cart(S, 1420, 880, '#f2f2ee', ['#d94b3d', '#f2f2ee']);
    // Plantenbakken, bankjes, borden, prullenbakken
    for (let i = 0; i < 6; i++) {
      const px = [320, 1680, 520, 1480, 880, 1120][i], py = [330, 330, 760, 760, 900, 900][i];
      plant(S, px, py, r.range(2.0, 2.4));
    }
    for (let i = 0; i < 5; i++) {
      const bx = [760, 1240, 420, 1580, 1000][i], by = [590, 590, 1040, 1120, 800][i];
      bench(S, bx, by, 1.15, r.pick(['#8a5a34', '#2f4b2a', '#3d6fd9', '#d94b3d']));
    }
    signpost(S, 790, 880, 1.0, '#3d6fd9');
    signpost(S, 1210, 880, 1.0, '#e87d2f');
    vending(S, 1840, 420, '#d94b3d'); vending(S, 1874, 420, '#3d6fd9');
    for (let i = 0; i < 7; i++) bin(S, r.chance(0.5) ? r.range(40, 240) : r.range(1760, W - 40), r.range(300, 1200), r.pick(['#2f9e5b', '#3d6fd9', '#d94b3d']));
    for (let i = 0; i < 4; i++) {
      const px = r.range(60, W - 60), py = r.range(280, 1220);
      if (Math.abs(px - 1000) < 220 && Math.abs(py - 640) < 180) continue;
      let bed = `<ellipse cx="${n1(px)}" cy="${n1(py)}" rx="46" ry="16" fill="#6b4a2a"/>`;
      for (let k = 0; k < 18; k++) bed += circle(px + r.range(-38, 38), py + r.range(-11, 11), 2.6, r.pick(['#e8508a', '#f3c623', '#d94b3d', '#f2f2ee', '#7a4fbf']));
      S.ground.push(bed);
    }
    garland(S, 0, 150, W, 150, 24, 'lights');
    S.zones.push({ x0: 0, y0: 252, x1: W, y1: 1240, d: 1.35 });
    S.zones.push({ x0: 0, y0: 252, x1: W, y1: 420, d: 0.85 });
    S.zones.push({ x0: 740, y0: 500, x1: 1260, y1: 800, d: 0.95, ellipse: { cx: 1000, cy: 650, rx: 260, ry: 150 } });
  }
};

THEMES.museum = {
  name: 'Museum',
  build(S) {
    const { r } = S;
    S.style = 'indoor';
    S.defs.push('<pattern id="marble" width="96" height="96" patternUnits="userSpaceOnUse"><rect width="96" height="96" fill="#e2dccf"/><rect x="1" y="1" width="46" height="46" fill="#eee9de"/><rect x="49" y="49" width="46" height="46" fill="#eee9de"/><path d="M8 18q20 -8 38 6M58 70q18 -10 26 2" stroke="#cfc7b8" stroke-width="1.2" fill="none" opacity=".5"/></pattern>');
    S.ground.push(rect(0, 0, W, H, 'url(#marble)'));
    S.ground.push(rect(0, 238, W, 14, '#b8ab92') + rect(0, 252, W, 6, '#8a7f6b'));
    // Wand
    let wall = rect(0, 0, W, 240, '#d6cdbc') + rect(0, 0, W, 14, '#b8ab92') + rect(0, 198, W, 42, '#8a7f6b');
    for (let x = 40; x < W; x += 380) {
      wall += rect(x - 14, 0, 28, 240, '#c4b9a4') + rect(x - 20, 0, 40, 16, '#b8ab92') + rect(x - 18, 196, 36, 44, '#a89c85') + path(`M${x - 6} 20V190M${x + 6} 20V190`, 'none', 'stroke="#b0a48e" stroke-width="2"');
    }
    S.ground.push(wall);
    // Schilderijen aan de muur
    const paint = (x, y, w, h, mode) => {
      const cs = [['#8fb8d8', '#7ab955', '#f3c623'], ['#e8b48a', '#8a3b2a', '#f2efe6'], ['#7a4fbf', '#e8508a', '#f3c623'], ['#2f6f8f', '#bfe3f2', '#f2f2ee']][mode % 4];
      let s = rect(x - 7, y - 7, w + 14, h + 14, '#b88a16', 'rx="2"') + rect(x - 3, y - 3, w + 6, h + 6, '#f3c623') + rect(x, y, w, h, cs[0]);
      if (mode % 3 === 0) s += path(`M${x} ${y + h}L${x + w * 0.3} ${y + h * 0.45}L${x + w * 0.55} ${y + h * 0.7}L${x + w * 0.75} ${y + h * 0.35}L${x + w} ${y + h}Z`, cs[1]) + circle(x + w * 0.78, y + h * 0.22, h * 0.1, cs[2]);
      else if (mode % 3 === 1) s += circle(x + w * 0.5, y + h * 0.42, h * 0.22, cs[1]) + path(`M${x + w * 0.2} ${y + h}Q${x + w * 0.5} ${y + h * 0.55} ${x + w * 0.8} ${y + h}Z`, cs[2]);
      else for (let i = 0; i < 5; i++) s += rect(x + w * (0.12 + i * 0.17), y + h * (0.2 + (i % 2) * 0.25), w * 0.12, h * 0.45, i % 2 ? cs[1] : cs[2]);
      return s;
    };
    S.ground.push(paint(70, 46, 120, 110, 0) + paint(230, 64, 90, 90, 1) + paint(360, 40, 130, 120, 2));
    S.ground.push(paint(1510, 44, 120, 110, 3) + paint(1670, 62, 90, 92, 0) + paint(1800, 42, 130, 118, 1));
    // Zonnestelsel aan het plafond (midden boven de wand)
    solarSystem(S, 1000, 122);
    // Kleden en rode loper-touwen rond de dino
    S.ground.push('<ellipse cx="1000" cy="585" rx="278" ry="178" fill="#463f35"/><ellipse cx="1000" cy="585" rx="258" ry="162" fill="none" stroke="#c9a227" stroke-width="3" opacity=".65"/><ellipse cx="1000" cy="585" rx="232" ry="144" fill="none" stroke="#8a7a5a" stroke-width="2" stroke-dasharray="10 8" opacity=".6"/>');
    S.ground.push('<ellipse cx="1000" cy="585" rx="312" ry="198" fill="none" stroke="#8a2a2a" stroke-width="4" stroke-dasharray="2 12"/>');
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2, px = 1000 + Math.cos(a) * 312, py = 585 + Math.sin(a) * 198;
      S.ground.push(rect(px - 3, py - 28, 6, 28, '#c9a227') + circle(px, py - 31, 5, '#f3c623'));
    }
    // Dinosaurus
    dinoSkeleton(S, 1000, 650, 1.0);
    // Draaiend kunstwerk en beelden
    sculpture(S, 360, 760);
    statue(S, 560, 500, 1.1);
    statue(S, 1440, 500, 1.0, '#c4c9d0');
    statue(S, 1760, 1040, 1.2);
    statue(S, 260, 1000, 1.1, '#d2c7b4');
    // Slinger (Foucault)
    {
      const px = 1640, py = 18;
      S.ground.push(`<ellipse cx="${px}" cy="340" rx="118" ry="58" fill="#d4cec2"/><ellipse cx="${px}" cy="340" rx="98" ry="46" fill="none" stroke="#b88a16" stroke-width="4"/>`);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2, sx = px + Math.cos(a) * 108, sy = 340 + Math.sin(a) * 52;
        S.ground.push(rect(sx - 2.5, sy - 24, 5, 24, '#c9a227') + circle(sx, sy - 27, 4, '#f3c623'));
      }
      let pend = path(`M${px} ${py}V${py + 300}`, 'none', 'stroke="#8a7a5a" stroke-width="2.4"') + circle(px, py + 302, 13, '#c9a227') + circle(px - 4, py + 298, 4, '#fff', 'opacity=".4"');
      anim(S, [px - 56, py, 112, 334], pend, { type: 'bob', px, py, period: 3400, phase: 0, ax: 0, ay: 0, rot: 0.13, sy: 0 });
    }
    // Vitrines
    const cases = [[170, 560, 0], [170, 760, 1], [1860, 660, 2], [1860, 880, 3], [700, 980, 1], [1320, 990, 0], [460, 1120, 2], [1540, 1130, 3]];
    cases.forEach(([cx, cy, k]) => displayCase(S, cx, cy, k));
    // Sarcofaag
    {
      const sx = 1650, sy = 760;
      let sarc = shadow(sx, sy, 34, 6) + rect(sx - 32, sy - 26, 64, 26, '#2f2b28', 'rx="3"') + rect(sx - 24, sy - 64, 48, 44, '#c9a227', 'rx="10"') + rect(sx - 16, sy - 58, 32, 14, '#8a6a12', 'rx="5"') + circle(sx, sy - 46, 9, '#f3c623') + path(`M${sx - 8} ${sy - 48}h4M${sx + 4} ${sy - 48}h4`, 'none', 'stroke="#3a2a10" stroke-width="1.8"') + path(`M${sx - 18} ${sy - 32}h36M${sx - 14} ${sy - 28}h28`, 'none', 'stroke="#8a6a12" stroke-width="2"');
      obj(S, sy, sarc, [sx - 30, sy - 18, sx + 30, sy + 2], [sx - 32, sy - 66, sx + 32, sy]);
    }
    // Balie, bankjes, planten
    {
      const dx0 = 1000, dy0 = 1170;
      let desk = shadow(dx0, dy0, 130, 8) + rect(dx0 - 120, dy0 - 54, 240, 54, '#8a6340') + rect(dx0 - 126, dy0 - 62, 252, 10, '#c9a27a') + rect(dx0 - 30, dy0 - 92, 60, 30, '#24262b', 'rx="3"') + rect(dx0 - 24, dy0 - 86, 48, 18, '#bfe3f2') + path(`M${dx0 - 70} ${dy0 - 60}V${dy0 - 80}M${dx0 + 70} ${dy0 - 60}V${dy0 - 80}`, 'none', 'stroke="#c9a227" stroke-width="4"');
      obj(S, dy0, desk, [dx0 - 124, dy0 - 20, dx0 + 124, dy0 + 4], [dx0 - 126, dy0 - 96, dx0 + 126, dy0]);
      S.extras.push({ x: dx0 - 50, y: dy0 - 30, behind: true }, { x: dx0 + 40, y: dy0 - 30, behind: true });
    }
    for (let i = 0; i < 6; i++) {
      const bx = [440, 1560, 760, 1240, 220, 1820][i], by = [620, 620, 1120, 1120, 1160, 580][i];
      bench(S, bx, by, 1.1, r.pick(['#8a5a34', '#3d6fd9', '#7a4fbf']));
    }
    for (const [px, py] of [[70, 400], [1930, 400], [760, 300], [1240, 300], [110, 850], [1890, 1140]]) plant(S, px, py, r.range(1.5, 2.1));
    for (let i = 0; i < 6; i++) bin(S, r.pick([80, 1920, 720, 1280]), r.range(320, 720), '#3b3b3b');
    S.zones.push({ x0: 0, y0: 258, x1: W, y1: 1240, d: 1.5 });
    S.zones.push({ x0: 700, y0: 430, x1: 1300, y1: 830, d: 0.85, ellipse: { cx: 1000, cy: 640, rx: 320, ry: 210 } });
    S.zones.push({ x0: 250, y0: 650, x1: 470, y1: 870, d: 0.6 });
    S.zones.push({ x0: 1500, y0: 700, x1: 1790, y1: 860, d: 0.5 });
  }
};

THEMES.boerderij = {
  name: 'Boerderij',
  build(S) {
    const { r } = S;
    S.style = 'normal';
    S.ground.push(rect(0, 0, W, H, '#7fb554'));
    speckle(S, 240, ['#6fa246', '#8fc460', '#619b40'], [0, 0, W, H], [20, 70], [0.3, 0.6]);
    // Horizon bovenin met akkers en tractorbaan
    let fields = rect(0, 0, W, 130, '#9cc45a');
    const fc = ['#d9b45a', '#c9a24a', '#9cc45a', '#e8d27a', '#8fbf52'];
    for (let x = 0; x < W; x += 130) {
      const c = fc[Math.floor(x / 130) % fc.length];
      fields += rect(x, 0, 126, 72, c) + rect(x, 0, 2, 72, shade(c, -0.15));
      for (let k = 0; k < 5; k++) fields += rect(x + 12 + k * 24, 4, 3, 64, shade(c, -0.12), 'opacity=".55"');
    }
    fields += rect(0, 72, W, 58, '#79b455') + rect(0, 86, W, 30, '#c9a26a') + rect(0, 86, W, 4, '#b08a52') + rect(0, 112, W, 4, '#b08a52');
    for (let x = 40; x < W; x += 110) fields += path(`M${x} 116q20 -6 40 0q20 6 40 0`, 'none', 'stroke="#4f8f3a" stroke-width="2"');
    S.ground.push(fields);
    // Tractor op de baan
    {
      const x0 = -80, ty = 104;
      const svg = tractorSvg(x0, ty, 0.8);
      anim(S, [x0 - 40, ty - 66, 100, 72], svg, { type: 'slide', dx: W + 160, dy: 0, period: 34000, phase: r.range(0.1, 0.8) });
    }
    // Boerderij, silo en erf
    S.ground.push(rect(80, 430, 720, 176, '#d2ae72') + rect(80, 430, 720, 5, '#c09a5e'));
    speckle(S, 50, ['#c49f64', '#e0bf85'], [90, 440, 790, 600], [10, 30], [0.2, 0.4]);
    barn(S, 140, 444, 460, '#b33a2e');
    {
      const sx = 660, sy = 444;
      let silo = shadow(sx, sy, 32, 6) + rect(sx - 27, sy - 150, 54, 150, '#d6d2c8') + path(`M${sx - 29} ${sy - 150}Q${sx} ${sy - 196} ${sx + 29} ${sy - 150}Z`, '#9aa0a8') + rect(sx - 27, sy - 118, 54, 6, '#b8b4aa') + rect(sx - 27, sy - 72, 54, 6, '#b8b4aa') + rect(sx - 5, sy - 150, 10, 150, '#c4c0b6', 'opacity=".5"') + rect(sx - 8, sy - 34, 16, 34, '#8a8478', 'rx="2"');
      obj(S, sy, silo, [sx - 27, sy - 12, sx + 27, sy + 2], [sx - 30, sy - 194, sx + 30, sy]);
    }
    hayBale(S, 660, 580, 1.1); hayBale(S, 604, 592, 0.95); hayBale(S, 85, 470, 1.0);
    crates(S, 720, 585);
    // Windmolen en kippenhok rechtsboven
    windmill(S, 1840, 520, 1.0);
    S.ground.push(rect(1350, 350, 330, 175, '#d2ae72') + rect(1350, 350, 330, 4, '#b08a52'));
    S.ground.push(rect(1350, 518, 330, 5, '#8a5a34'));
    {
      const cx = 1410, cy = 430;
      let coop = shadow(cx + 30, cy + 2, 46, 7) + rect(cx, cy - 56, 86, 54, '#c9a27a') + path(`M${cx - 6} ${cy - 56}L${cx + 43} ${cy - 88}L${cx + 92} ${cy - 56}Z`, '#8a3b2a') + rect(cx + 28, cy - 34, 28, 30, '#5a4030', 'rx="3"') + rect(cx + 34, cy - 50, 14, 12, '#2a2018') + rect(cx - 12, cy - 66, 3, 14, '#6b4226');
      obj(S, cy, coop, [cx - 4, cy - 18, cx + 90, cy + 4], [cx - 6, cy - 90, cx + 92, cy]);
    }
    for (let i = 0; i < 7; i++) {
      const cx = r.range(1390, 1650), cy = r.range(398, 508);
      chicken(S, cx, cy, r.range(1.0, 1.3), r.chance(0.5));
    }
    // Moestuin in het midden boven
    S.ground.push(rect(880, 180, 400, 250, '#6b4a2a', 'rx="8"'));
    let veg = '';
    for (let row = 0; row < 5; row++) {
      const y = 205 + row * 45;
      veg += rect(900, y - 10, 360, 20, '#8a5a34', 'rx="6"');
      for (let x = 920; x < 1250; x += 34) {
        const c = r.pick(['#3f9a3a', '#e8792a', '#7dc242', '#d8262c', '#f3d23a']);
        if (row % 2) veg += `<ellipse cx="${x}" cy="${y}" rx="10" ry="7" fill="${c}"/><ellipse cx="${x - 2}" cy="${y - 2}" rx="4" ry="2.4" fill="#fff" opacity=".3"/>`;
        else veg += circle(x, y - 4, 6, c) + path(`M${x} ${y + 2}q-10 -4 -6 -10M${x} ${y + 2}q10 -4 6 -10`, 'none', 'stroke="#3f8f3a" stroke-width="2"');
      }
    }
    S.ground.push(veg);
    // Weide linksonder
    S.ground.push(rect(50, 800, 630, 300, '#91c660'));
    speckle(S, 50, ['#84b955', '#a0d26e'], [50, 800, 680, 1100], [14, 40], [0.25, 0.5]);
    S.ground.push(rect(48, 800, 5, 300, '#8a5a34') + rect(677, 800, 5, 300, '#8a5a34'));
    cow(S, 210, 1060, 1.0); cow(S, 560, 1055, 0.9, true); cow(S, 430, 920, 0.82);
    sheep(S, 340, 1070, 1.0); sheep(S, 130, 940, 0.9, true); sheep(S, 590, 920, 0.85); sheep(S, 470, 1010, 0.9, true);
    hayBale(S, 600, 870, 1.1); hayBale(S, 92, 1050, 0.9);
    // Vijver met eendjes middenonder
    {
      const px = 1020, py = 970, prx = 168, pry = 88;
      S.ground.push(`<ellipse cx="${px}" cy="${py}" rx="${prx + 16}" ry="${pry + 14}" fill="#c9b48a"/><ellipse cx="${px}" cy="${py}" rx="${prx}" ry="${pry}" fill="#3f8fc2"/><ellipse cx="${px - 40}" cy="${py - 24}" rx="${prx * 0.45}" ry="${pry * 0.3}" fill="#5aaad6" opacity=".55"/>`);
      for (let i = 0; i < 18; i++) {
        const a = r.range(0, Math.PI * 2), x = px + Math.cos(a) * prx * 1.02, y = py + Math.sin(a) * pry * 1.02;
        S.ground.push(path(`M${n1(x)} ${n1(y)}v-14M${n1(x + 3)} ${n1(y)}v-10M${n1(x - 3)} ${n1(y)}v-11`, 'none', 'stroke="#4f7a2f" stroke-width="1.6"'));
      }
      for (let i = 0; i < 4; i++) S.ground.push(`<ellipse cx="${n1(px + r.range(-100, 100))}" cy="${n1(py + r.range(-50, 50))}" rx="11" ry="5" fill="#4f9a3f"/>`);
      for (let i = 0; i < 6; i++) duckAnim(S, px + r.range(-100, 100), py + r.range(-45, 45), r.range(0.9, 1.2));
    }
    // Boomgaard rechtsonder
    S.ground.push(rect(1360, 800, 580, 300, '#8fc45e'));
    speckle(S, 50, ['#82b852', '#a0d26e'], [1360, 800, 1940, 1100], [14, 40], [0.25, 0.5]);
    for (let i = 0; i < 9; i++) {
      const tx = [1430, 1580, 1730, 1870, 1490, 1650, 1800, 1530, 1860][i];
      const ty = [910, 895, 915, 900, 1050, 1060, 1035, 835, 1010][i];
      tree(S, tx, ty, r.range(1.25, 1.55), 'round', { fruit: r.chance(0.65) ? '#d8262c' : undefined });
    }
    for (let i = 0; i < 3; i++) {
      const hx = 1850 - i * 0 + r.range(-20, 20), hy = 940 + i * 26;
      S.ground.push(rect(hx - 14, hy - 24, 28, 24, '#f3c623', 'rx="3"') + rect(hx - 16, hy - 30, 32, 7, '#d9a92a', 'rx="2"') + rect(hx - 4, hy - 6, 8, 6, '#3a2418') + circle(hx, hy - 12, 3, '#3a2418'));
    }
    fence(S, 1360, 1940, 1100, '#f2efe6');
    // Padden, paden en hekjes
    S.ground.push(rect(0, 600, W, 125, '#c9a26a') + rect(0, 600, W, 6, '#b08a52') + rect(0, 719, W, 6, '#b08a52'));
    S.ground.push(rect(700, 725, 160, 515, '#c9a26a') + rect(700, 725, 6, 515, '#b08a52') + rect(854, 725, 6, 515, '#b08a52'));
    S.ground.push(rect(1220, 725, 120, 515, '#c9a26a') + rect(1220, 725, 6, 515, '#b08a52') + rect(1334, 725, 6, 515, '#b08a52'));
    S.ground.push(rect(0, 1120, W, 130, '#c9a26a') + rect(0, 1120, W, 6, '#b08a52'));
    speckle(S, 120, ['#b8925c', '#d9b47e'], [0, 605, W, 1240], [8, 26], [0.2, 0.4]);
    for (let i = 0; i < 8; i++) {
      const px = r.range(20, 690), py = r.range(610, 712);
      if (i < 5) crates(S, px, py);
      else {
        let b = `<ellipse cx="${n1(px)}" cy="${n1(py)}" rx="20" ry="10" fill="#b88a52"/>`;
        for (let k = 0; k < 5; k++) b += circle(px + r.range(-12, 12), py - r.range(2, 14), 5, r.pick(['#e8792a', '#d8262c', '#7dc242']));
        S.ground.push(b);
      }
    }
    hayBale(S, 760, 720, 1.1); hayBale(S, 860, 1140, 1.0);
    fence(S, 50, 680, 1100, '#8a5a34');
    stall(S, 1520, 604, 160, '#d94b3d', '#f2f2ee', 'veg');
    // Waslijn bij de schuur
    {
      const ly = 396;
      let line = path(`M612 ${ly}Q720 ${ly + 20} 824 ${ly}`, 'none', 'stroke="#555" stroke-width="1.6"');
      const cs = ['#d94b3d', '#3d6fd9', '#f2f2ee', '#f3c623', '#2f9e5b', '#e8508a'];
      for (let i = 0; i < 6; i++) {
        const t = (i + 1) / 7, x = 612 + t * 212, y = ly + Math.sin(t * Math.PI) * 10;
        line += path(`M${n1(x - 8)} ${n1(y)}H${n1(x + 8)}L${n1(x + 6)} ${n1(y + 22)}H${n1(x - 6)}Z`, cs[i]);
      }
      anim(S, [596, ly - 10, 244, 56], line, { type: 'bob', px: 612, py: ly, period: 3000, phase: r.range(0, 6), ax: 0, ay: 0, rot: 0.025, sy: 0 });
      obj(S, 430, shadow(826, 430, 5, 2) + rect(824, 350, 4, 80, '#8a6340') + rect(816, 344, 20, 6, '#6b4226'), [822, 426, 830, 432], [816, 342, 836, 430]);
    }
    signpost(S, 690, 760, 0.95, '#2f9e5b');
    signpost(S, 1340, 760, 0.95, '#e87d2f');
    for (let i = 0; i < 5; i++) lamp(S, [240, 780, 1480, 660, 1880][i], [590, 1140, 1140, 590, 1150][i], 0.95);
    for (let i = 0; i < 5; i++) bench(S, [320, 1020, 1680, 130, 1880][i], [1140, 1170, 1170, 1160, 760][i], 1.05, r.pick(['#8a5a34', '#2f4b2a', '#3d6fd9']));
    for (let i = 0; i < 6; i++) {
      const px = r.range(20, W - 20), py = r.range(740, 1090);
      if ((px > 700 && px < 1340) || !r.chance(0.6)) continue;
      if ((px < 690 && py > 790) || (px > 1350 && py > 790)) continue;
      let bed = `<ellipse cx="${n1(px)}" cy="${n1(py)}" rx="38" ry="13" fill="#6b4a2a"/>`;
      for (let k = 0; k < 18; k++) bed += circle(px + r.range(-30, 30), py + r.range(-9, 9), 2.6, r.pick(['#e8508a', '#f3c623', '#d94b3d', '#f2f2ee', '#7a4fbf']));
      S.ground.push(bed);
    }
    garland(S, 834, 158, 1166, 158, 22, 'flags');
    gulls(S, 4, [0, 0, W, 420], '#2f3439');
    butterflies(S, 16, [0, 130, W, H]);

    S.zones.push({ x0: 100, y0: 456, x1: 800, y1: 595, d: 3.2 });
    S.zones.push({ x0: 0, y0: 605, x1: W, y1: 718, d: 3.7 });
    S.zones.push({ x0: 1350, y0: 548, x1: 1930, y1: 595, d: 2.8 });
    S.zones.push({ x0: 860, y0: 490, x1: 1280, y1: 595, d: 2.8 });
    S.zones.push({ x0: 708, y0: 725, x1: 852, y1: 1240, d: 3.0 });
    S.zones.push({ x0: 1228, y0: 725, x1: 1332, y1: 1240, d: 2.8 });
    S.zones.push({ x0: 0, y0: 1128, x1: W, y1: 1240, d: 3.2 });
  }
};

// Tijdstip van de dag: dag (geen tint), gouden uur of avond (met lichtjes)
const TIMES = [
  { key: 'dag', name: 'overdag', weight: 5 },
  { key: 'goud', name: 'gouden uur', weight: 2 },
  { key: 'avond', name: 'avond', weight: 1.4 }
];

function applyTime(S, time) {
  if (time.key === 'goud') {
    S.overlay.push(rect(0, 0, W, H, '#ff9a3c', 'opacity=".13"'));
  } else if (time.key === 'avond') {
    S.defs.push('<radialGradient id="glow"><stop offset="0" stop-color="#ffe7a0" stop-opacity=".55"/><stop offset="1" stop-color="#ffe7a0" stop-opacity="0"/></radialGradient>');
    S.defs.push('<radialGradient id="glowfire"><stop offset="0" stop-color="#ffb050" stop-opacity=".55"/><stop offset="1" stop-color="#ffb050" stop-opacity="0"/></radialGradient>');
    S.overlay.push(rect(0, 0, W, H, '#1b2350', 'opacity=".3"'));
    S.overlay.push(S.lights.map(([x, y, rad, color]) => circle(x, y, rad, color === '#ffb050' ? 'url(#glowfire)' : 'url(#glow)')).join(''));
  }
}

function buildScene(themeKey, r) {
  const theme = THEMES[themeKey];
  const S = newScene(r, themeKey);
  theme.build(S);
  const time = r.weighted(TIMES.map(t => [t, t.weight]));
  applyTime(S, time);
  return { ...S, themeName: theme.name, time };
}

module.exports = {
  W,
  H,
  THEMES,
  THEME_KEYS: Object.keys(THEMES),
  buildScene
};
