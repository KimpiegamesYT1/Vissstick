/**
 * Wie is JSON - een bord opbouwen en renderen.
 *
 * Het bord wordt op de server als SVG opgebouwd en met sharp (librsvg) naar WebP gerenderd.
 * De browser krijgt dus alleen pixels: wie JSON is staat nergens in de pagina, en een klik wordt
 * op de server nagekeken.
 *
 *   Zoekplaat   - één afbeelding met alles erop (mensen staan stil)
 *   Wandelronde - een achtergrond zonder lopers + een sprite sheet met alle lopers in willekeurige volgorde,
 *                 plus hun paden. Ook hier weet de browser niet welke sprite JSON is.
 */

'use strict';

const sharp = require('sharp');
const art = require('./art');
const { W, H, THEME_KEYS, buildScene } = require('./scenes');

const RENDER_SCALE = 2.5;        // achtergrond: 5000 x 3125 px, scherp bij inzoomen
const HD_SCALE = 4;             // daarna (alleen computers) een scherpere achtergrond: 8000 x 5000 px
const SPRITE_SCALE = 4;
const SPRITE = { cellW: 30, cellH: 50, originX: 15, originY: 47, cols: 16 };
const PERSPECTIVE = [0.84, 0.28]; // schaal = a + b * (y / H): achteraan iets kleiner
const LOOKALIKES = [6, 13];
const WALKERS = 130;           // wandelronde: iedereen loopt
const AMBIENT_WALKERS = 100;   // zoekplaat: een deel van het volk loopt ook rond (JSON staat stil)
const WALK_STATIC = 55;
const MIN_GAP_X = 7;
const MIN_GAP_Y = 4;
const DENSITY = 2.5;           // mensen per 10.000 px² = zone.d * DENSITY (de belangrijkste moeilijkheidsknop)

const scaleAt = y => PERSPECTIVE[0] + PERSPECTIVE[1] * (y / H);

function figureBox(x, y, s, kind) {
  if (kind === 'apple') return [x - 13 * s, y - 33 * s, x + 13 * s, y + 1];
  return [x - 9 * s, y - 42 * s, x + 9 * s, y + 1];
}

const overlaps = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
const inside = (x, y, b, pad = 0) => x > b[0] - pad && x < b[2] + pad && y > b[1] - pad && y < b[3] + pad;

function inZone(z, x, y) {
  if (x < z.x0 || x > z.x1 || y < z.y0 || y > z.y1) return false;
  if (z.ellipse) {
    const dx = (x - z.ellipse.cx) / z.ellipse.rx, dy = (y - z.ellipse.cy) / z.ellipse.ry;
    if (dx * dx + dy * dy > 1) return false;
  }
  if (z.notEllipse) {
    const dx = (x - z.notEllipse.cx) / z.notEllipse.rx, dy = (y - z.notEllipse.cy) / z.notEllipse.ry;
    if (dx * dx + dy * dy < 1) return false;
  }
  if (z.notRect && inside(x, y, z.notRect)) return false;
  return true;
}

function makeChecker(scene) {
  const blocks = scene.objects.filter(o => o.block).map(o => o.block);
  return {
    blocks,
    free(x, y) {
      if (x < 14 || x > W - 14 || y < 46 || y > H - 3) return false;
      for (const b of blocks) if (inside(x, y, b, 4)) return false;
      return true;
    },
    segmentFree(x0, y0, x1, y1) {
      const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 10);
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
        for (const b of blocks) if (inside(x, y, b, 6)) return false;
      }
      return true;
    }
  };
}

// Een plek is goed zichtbaar als er geen object vóór het bovenlijf hangt
function visible(scene, x, y, s, kind) {
  const box = figureBox(x, y, s, kind);
  const upper = [box[0] + 2, box[1], box[2] - 2, y - 13 * s];
  for (const o of scene.objects) {
    if (o.y > y && o.cover && overlaps(o.cover, upper)) return false;
  }
  return box[0] > 30 && box[2] < W - 30 && box[1] > 40 && y < H - 6;
}

function zoneArea(z) {
  let area = (z.x1 - z.x0) * (z.y1 - z.y0);
  if (z.ellipse) area = Math.PI * z.ellipse.rx * z.ellipse.ry;
  return area;
}

// =====================================================
// MENSEN NEERZETTEN
// =====================================================
function placeCrowd(scene, r, check, scale = DENSITY, max = 1500) {
  const people = [];
  const grid = new Map();
  const key = (gx, gy) => `${gx},${gy}`;
  const tooClose = (x, y) => {
    const gx = Math.floor(x / 20), gy = Math.floor(y / 20);
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        for (const p of grid.get(key(gx + i, gy + j)) || []) if (Math.abs(p.x - x) < MIN_GAP_X && Math.abs(p.y - y) < MIN_GAP_Y) return true;
      }
    }
    return false;
  };
  const add = p => {
    people.push(p);
    const k = key(Math.floor(p.x / 20), Math.floor(p.y / 20));
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(p);
  };
  for (const z of scene.zones) {
    const target = Math.round(zoneArea(z) * z.d / 10000 * scale);
    let placed = 0;
    for (let attempt = 0; attempt < target * 8 && placed < target && people.length < max; attempt++) {
      const x = r.range(z.x0, z.x1), y = r.range(z.y0, z.y1);
      if (!inZone(z, x, y) || !check.free(x, y) || tooClose(x, y)) continue;
      add({ x, y, s: scaleAt(y), spec: art.randomPerson(r, z.style || scene.style), flip: r.chance(0.5), zone: z });
      placed++;
    }
  }
  return people;
}

function pickSpot(people, scene, r, kind, avoid = []) {
  const candidates = r.shuffle(people.filter(p => p.spec.kind === 'crowd' && !p.fixed));
  for (const p of candidates) {
    if (!visible(scene, p.x, p.y, p.s, kind)) continue;
    if (avoid.some(a => Math.hypot(a.x - p.x, a.y - p.y) < 220)) continue;
    return p;
  }
  return candidates[0] || null;
}

// Niemand mag vóór JSON (of de Appelman) zijn bovenlijf verstoppen
function clearInFront(people, target) {
  const box = figureBox(target.x, target.y, target.s, target.spec.kind);
  const upper = [box[0] + 1, box[1], box[2] - 1, target.y - 12 * target.s];
  return people.filter(p => p === target || p.y <= target.y || !overlaps(figureBox(p.x, p.y, p.s, p.spec.kind), upper));
}

function extrasToPeople(scene, r) {
  return scene.extras.map(e => ({ x: e.x, y: e.y, s: scaleAt(e.y), spec: art.randomPerson(r, scene.style), flip: r.chance(0.5), fixed: true }));
}

// =====================================================
// WANDELPADEN
// =====================================================
function makePath(r, check, zone, start, durationMs, speedRange, pauseChance) {
  const pts = [[0, Math.round(start.x * 10) / 10, Math.round(start.y * 10) / 10]];
  let t = 0, x = start.x, y = start.y;
  // Sommige lopers staan eerst even stil
  if (r.chance(0.3)) { t += r.range(500, 4000); pts.push([Math.round(t), pts[0][1], pts[0][2]]); }
  while (t < durationMs) {
    let moved = false;
    for (let attempt = 0; attempt < 10; attempt++) {
      const dist = r.range(60, 340);
      const angle = r.range(0, Math.PI * 2);
      const tx = x + Math.cos(angle) * dist, ty = y + Math.sin(angle) * dist * 0.6;
      if (!inZone(zone, tx, ty) || !check.free(tx, ty) || !check.segmentFree(x, y, tx, ty)) continue;
      const speed = r.range(speedRange[0], speedRange[1]) * scaleAt(ty);
      t += (Math.hypot(tx - x, ty - y) / speed) * 1000;
      x = tx; y = ty;
      pts.push([Math.round(t), Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
      moved = true;
      break;
    }
    if (!moved || r.chance(pauseChance)) {
      t += r.range(700, moved ? 3200 : 2000);
      pts.push([Math.round(t), Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
    }
  }
  return pts;
}

/** Positie op tijdstip t (ms sinds het begin van het zoeken). Zelfde rekensom als in de browser. */
function posAt(pts, t) {
  if (t <= pts[0][0]) return { x: pts[0][1], y: pts[0][2] };
  for (let i = 1; i < pts.length; i++) {
    if (t <= pts[i][0]) {
      const [t0, x0, y0] = pts[i - 1], [t1, x1, y1] = pts[i];
      const k = t1 === t0 ? 1 : (t - t0) / (t1 - t0);
      return { x: x0 + (x1 - x0) * k, y: y0 + (y1 - y0) * k };
    }
  }
  const last = pts[pts.length - 1];
  return { x: last[1], y: last[2] };
}

// =====================================================
// OPBOUWEN
// =====================================================
/**
 * @param {number} seed
 * @param {{walking?: boolean, themeKey?: string, durationMs?: number}} opts
 */
function generateBoard(seed, opts = {}) {
  const r = art.rng(seed);
  const themeKey = opts.themeKey && THEME_KEYS.includes(opts.themeKey) ? opts.themeKey : r.pick(THEME_KEYS);
  const scene = buildScene(themeKey, r);
  const check = makeChecker(scene);
  const extras = extrasToPeople(scene, r);
  const board = { seed, themeKey, themeName: scene.themeName, time: scene.time.key, timeName: scene.time.name, mode: opts.walking ? 'walk' : 'static', width: W, height: H, scene };

  const hasApple = Boolean(opts.apple);
  const duration = opts.durationMs || 120000;
  const zones = scene.zones.filter(z => zoneArea(z) > 20000);
  const weights = zones.map(z => [z, zoneArea(z) * z.d]);
  const pickStart = zone => {
    for (let i = 0; i < 60; i++) {
      const x = r.range(zone.x0, zone.x1), y = r.range(zone.y0, zone.y1);
      if (inZone(zone, x, y) && check.free(x, y)) return { x, y };
    }
    return null;
  };
  const buildWalkers = specs => {
    const walkers = [];
    for (const item of specs) {
      let start = null, zone = null;
      for (let i = 0; i < 10 && !start; i++) {
        zone = r.weighted(weights);
        start = pickStart(zone);
      }
      if (!start) continue;
      const speed = item.role === 'apple' ? [34, 52] : [20, 42];
      walkers.push({ ...item, pts: makePath(r, check, zone, start, duration, speed, item.role === 'apple' ? 0.15 : 0.35) });
    }
    // Willekeurige volgorde: de plek in de sprite sheet zegt niets over wie het is
    return r.shuffle(walkers);
  };
  board.hasApple = hasApple;
  board.anims = scene.anims || [];

  if (!opts.walking) {
    let people = placeCrowd(scene, r, check).concat(extras);
    const json = pickSpot(people, scene, r, 'person');
    json.spec = art.jsonSpec();
    let apple = null;
    if (hasApple) {
      apple = pickSpot(people, scene, r, 'apple', [json]);
      apple.spec = { kind: 'apple' };
    }
    people = clearInFront(people, json);
    if (apple) people = clearInFront(people, apple);
    const lookalikes = [];
    for (let i = r.int(LOOKALIKES[0], LOOKALIKES[1]); i > 0; i--) {
      const p = pickSpot(people, scene, r, 'person', [json, apple, ...lookalikes].filter(Boolean));
      if (!p) break;
      p.spec = art.lookalikeSpec(r);
      lookalikes.push(p);
    }
    const ambient = [];
    for (let i = 0; i < AMBIENT_WALKERS; i++) ambient.push({ spec: art.randomPerson(r, scene.style), role: 'crowd' });
    board.walkers = buildWalkers(ambient);
    board.people = people;
    board.json = { x: json.x, y: json.y, s: json.s, box: figureBox(json.x, json.y, json.s, 'person') };
    board.apple = apple ? { x: apple.x, y: apple.y, s: apple.s, box: figureBox(apple.x, apple.y, apple.s, 'apple') } : null;
    board.lookalikes = lookalikes.map(p => figureBox(p.x, p.y, p.s, 'person'));
    board.crowd = people.length + board.walkers.length;
    return board;
  }

  // Wandelronde: lopers met paden + wat stilstaand volk op de achtergrond
  const specs = [{ spec: art.jsonSpec(), role: 'json' }];
  if (hasApple) specs.push({ spec: { kind: 'apple' }, role: 'apple' });
  for (let i = r.int(LOOKALIKES[0], LOOKALIKES[1]); i > 0; i--) specs.push({ spec: art.lookalikeSpec(r), role: 'lookalike' });
  while (specs.length < WALKERS) specs.push({ spec: art.randomPerson(r, scene.style), role: 'crowd' });

  const walkers = buildWalkers(specs);
  const staticPeople = placeCrowd(scene, r, check, 0.8);
  r.shuffle(staticPeople);
  board.walkers = walkers;
  board.people = staticPeople.slice(0, WALK_STATIC).concat(extras);
  board.jsonWalker = walkers.findIndex(w => w.role === 'json');
  board.appleWalker = walkers.findIndex(w => w.role === 'apple');
  board.lookalikeWalkers = walkers.map((w, i) => (w.role === 'lookalike' ? i : -1)).filter(i => i >= 0);
  board.crowd = walkers.length + board.people.length;
  return board;
}

/** Raakvlak van een loper op tijdstip t */
function walkerBox(board, index, t) {
  const w = board.walkers[index];
  const p = posAt(w.pts, t);
  const s = scaleAt(p.y);
  return figureBox(p.x, p.y, s, w.spec.kind === 'apple' ? 'apple' : 'person');
}

// =====================================================
// RENDEREN
// =====================================================
function figureSvg(p) {
  return `<g transform="translate(${art.n1(p.x)} ${art.n1(p.y)}) scale(${p.flip ? -p.s.toFixed(3) : p.s.toFixed(3)} ${p.s.toFixed(3)})">${art.drawFigure(p.spec)}</g>`;
}

function sceneSvg(board, { people = true, overlay = true, ground = true, objects = true } = {}) {
  const { scene } = board;
  const items = [];
  if (objects) for (const o of scene.objects) items.push([o.y, o.svg]);
  if (people) for (const p of board.people) items.push([p.y + 0.01, figureSvg(p)]);
  items.sort((a, b) => a[0] - b[0]);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>${scene.defs.join('')}</defs>`
    + (ground ? scene.ground.join('') : '')
    + items.map(i => i[1]).join('')
    + (overlay ? scene.overlay.join('') : '')
    + '</svg>';
}

function spriteSheetSvg(board) {
  const { cellW, cellH, originX, originY, cols } = SPRITE;
  const cells = board.walkers.length * 2;
  const rows = Math.ceil(cells / cols);
  let body = '';
  board.walkers.forEach((w, i) => {
    for (let frame = 0; frame < 2; frame++) {
      const c = i * 2 + frame;
      const x = (c % cols) * cellW + originX, y = Math.floor(c / cols) * cellH + originY;
      body += `<g transform="translate(${x} ${y})">${art.drawFigure(w.spec, frame)}</g>`;
    }
  });
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${cols * cellW}" height="${rows * cellH}" viewBox="0 0 ${cols * cellW} ${rows * cellH}">${body}</svg>`, rows };
}

// opacity="" op een los element laat librsvg per element een aparte laag maken (heel traag op 4000 px).
// fill-opacity/stroke-opacity geeft hetzelfde beeld zonder die extra laag.
function fastOpacity(svg) {
  return svg.replace(/<(path|rect|circle|ellipse)([^>]*?) opacity="([\d.]+)"([^>]*?)\/>/g, (m, tag, a, op, b) => {
    const attrs = a + b;
    const fill = /fill="none"/.test(attrs) ? '' : ` fill-opacity="${op}"`;
    const stroke = /stroke="/.test(attrs) ? ` stroke-opacity="${op}"` : '';
    return `<${tag}${a}${fill}${stroke}${b}/>`;
  });
}

function rasterize(svg, scale, quality = 85) {
  return sharp(Buffer.from(fastOpacity(svg)), { density: 72 * scale, limitInputPixels: false })
    .webp({ quality, alphaQuality: 90, effort: 2 })
    .toBuffer();
}

function animAtlas(anims) {
  const PAD = 3;
  const maxW = Math.max(2500, ...anims.map(a => a.w + PAD * 2));
  let x = 0, y = 0, rowH = 0, parts = '';
  const cells = [];
  for (const a of anims) {
    const cw = a.w + PAD * 2, ch = a.h + PAD * 2;
    if (x + cw > maxW) { x = 0; y += rowH; rowH = 0; }
    parts += `<g transform="translate(${x + PAD - a.x0} ${y + PAD - a.y0})">${a.svg}</g>`;
    const { svg, ...rest } = a;
    cells.push({ ...rest, u: x + PAD, v: y + PAD });
    x += cw; rowH = Math.max(rowH, ch);
  }
  const height = y + rowH;
  const defs = '';
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${maxW}" height="${height}" viewBox="0 0 ${maxW} ${height}">${defs}${parts}</svg>`, cells };
}

/**
 * Rendert de afbeeldingen van een bord: achtergrond (met stilstaand volk), voorgrond (lucht/tint),
 * een sprite sheet met alle lopers en een atlas met bewegende onderdelen (rad, carrousel, golven…).
 * @returns {Promise<{bg: Buffer, fg: Buffer|null, sprites: Buffer|null, anim: Buffer|null, meta: object}>}
 */
async function renderBoard(board) {
  const hasOverlay = board.scene.overlay.length > 0;
  const sheet = spriteSheetSvg(board);
  const atlas = board.anims.length ? animAtlas(board.anims) : null;
  const [bg, fg, sprites, anim] = await Promise.all([
    rasterize(sceneSvg(board, { overlay: false }), RENDER_SCALE, 85),
    hasOverlay ? rasterize(sceneSvg(board, { people: false, ground: false, objects: false }), RENDER_SCALE, 78) : Promise.resolve(null),
    rasterize(sheet.svg, SPRITE_SCALE, 90),
    atlas ? rasterize(atlas.svg, RENDER_SCALE, 88) : Promise.resolve(null)
  ]);
  return {
    bg, fg, sprites, anim,
    meta: {
      width: W, height: H, scale: RENDER_SCALE,
      sprite: { ...SPRITE, rows: sheet.rows, scale: SPRITE_SCALE },
      perspective: PERSPECTIVE,
      walkers: board.walkers.map((w, i) => ({ c: i * 2, pts: w.pts })),
      anims: atlas ? atlas.cells : [],
      animScale: RENDER_SCALE
    }
  };
}

/** Scherpere achtergrond, los gerenderd nadat het gewone bord al klaar staat */
function renderHd(board) {
  return rasterize(sceneSvg(board, { overlay: false }), HD_SCALE, 82);
}

module.exports = {
  renderHd,
  W,
  H,
  THEME_KEYS,
  PERSPECTIVE,
  generateBoard,
  renderBoard,
  walkerBox,
  posAt,
  scaleAt,
  inside
};
