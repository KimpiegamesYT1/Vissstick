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
