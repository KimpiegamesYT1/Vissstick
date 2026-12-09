// Eigen pixel-art textures (16×16), in de browser getekend in één atlas.
// Getinte textures zijn grijs en krijgen hun kleur van het blok (vertexkleur);
// niet-getinte textures (TINT = false) hebben hun eigen kleuren.

import * as THREE from '/vendor/three/three.module.js';

const T = 16;          // pixels per tile
const PAD = 8;         // rand rondom tegen kleurbloeding bij mipmaps
const CELL = T + PAD * 2;
const COLS = 8;

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

// Elke tekenfunctie krijgt een setter px(x, y, grijs 0..255 | [r,g,b], alpha?) en een random-functie.
const TILES = {
  // Glad: zachte afschuining zoals gladde steen in Minecraft (licht boven/links, donkerder onder/rechts).
  glad(px, r) { for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) px(x, y, 238 + r() * 10 - (x === 0 || y === 0 ? 4 : 0) - (x === 15 || y === 15 ? 12 : 0)); },
  // Beton: bijna egaal, heel fijne korrel (zoals in Minecraft).
  beton(px, r) { for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) px(x, y, 244 + r() * 8 - (r() < 0.04 ? 6 : 0)); },
  kwarts(px, r) { for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) px(x, y, 244 + r() * 11 - (y === 15 ? 12 : 0)); },
  klei(px, r) { for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) px(x, y, 226 + r() * 22 - (r() < 0.06 ? 20 : 0)); },
  steen(px, r) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) px(x, y, 205 + r() * 40);
    for (let i = 0; i < 7; i++) { const x = r() * 15 | 0, y = r() * 15 | 0; px(x, y, 165); px(x + 1, y, 180); }
  },
  cobble(px, r) {
    const pts = Array.from({ length: 9 }, () => [r() * T, r() * T, 190 + r() * 60]);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      let d1 = 1e9, d2 = 1e9, c = 0;
      for (const [px2, py, shade] of pts) for (const ox of [-T, 0, T]) for (const oy of [-T, 0, T]) {
        const d = (x - px2 - ox) ** 2 + (y - py - oy) ** 2;
        if (d < d1) { d2 = d1; d1 = d; c = shade; } else if (d < d2) d2 = d;
      }
      px(x, y, Math.sqrt(d2) - Math.sqrt(d1) < 1.1 ? 150 : c - r() * 15);
    }
  },
  // Stenen bakstenen: twee rijen met lichtere voegen en lichte bovenrand per steen.
  stenen(px, r) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const row = y >> 3, joint = row === 0 ? x === 15 : x === 7;
      const mortar = y % 8 === 7 || joint;
      px(x, y, mortar ? 188 : 222 + r() * 22 + (y % 8 === 0 ? 8 : 0));
    }
  },
  baksteen(px, r) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const row = y >> 2, joint = (x + (row % 2) * 4) % 8 === 7;
      const mortar = y % 4 === 3 || joint;
      px(x, y, mortar ? [205, 200, 192] : 200 + r() * 45);
    }
  },
  // Planken: vier planken van 4 pixels met een donkere onderrand, houtnerf en korte verspringende voegen.
  planken(px, r) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const board = y >> 2, ly = y % 4;
      const end = (x + board * 5) % 16 === 0;
      const grain = Math.sin((x + board * 6) * 0.7 + board * 2) * 5 + (r() < 0.12 ? -9 : 0);
      let v = 232 + grain + r() * 10;
      if (ly === 0) v += 6;
      if (ly === 3) v = 198 + r() * 6;
      if (end) v = 205;
      px(x, y, v);
    }
  },
  stam(px, r) {
    for (let x = 0; x < T; x++) {
      const base = 185 + r() * 40;
      for (let y = 0; y < T; y++) px(x, y, base + r() * 25 - (r() < 0.12 ? 40 : 0));
    }
  },
  stam_top(px, r) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
      px(x, y, d > 6.5 ? 170 : (Math.floor(d) % 2 ? 215 : 240) + r() * 12);
    }
  },
  // Wol: zachte vezelstructuur zonder harde lijnen.
  wol(px, r) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const fiber = ((x * 3 + y * 5) % 7 === 0 ? -9 : 0) + ((x + y * 2) % 5 === 0 ? 5 : 0);
      px(x, y, 232 + r() * 16 + fiber);
    }
  },
  // Glas zoals Minecraft: lichte rand, verder helder, met een paar schuine glansstreepjes linksboven.
  glas(px) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const edge = x === 0 || y === 0 || x === 15 || y === 15;
      if (edge) { px(x, y, x === 15 || y === 15 ? 205 : 245, 255); continue; }
      const streak = (x === 2 && y === 5) || (x === 3 && y === 4) || (x === 4 && y === 3) || (x === 2 && y === 7) || (x === 3 && y === 6) || (x === 4 && y === 5) || (x === 5 && y === 4) || (x === 6 && y === 3) || (x === 13 && y === 11) || (x === 12 && y === 12);
      px(x, y, 255, streak ? 150 : 28);
    }
  },
  aarde(px, r) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) px(x, y, 190 + r() * 55 - (r() < 0.1 ? 40 : 0));
  },
  gras(px, r) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) px(x, y, 200 + r() * 50);
  },
  // Slijm zoals Minecraft: lichte buitenlaag met een donkere rand en een kleinere, donkerdere kubus erin.
  slijm(px, r) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const rand = x === 0 || y === 0 || x === 15 || y === 15;
      const kern = x >= 3 && x <= 12 && y >= 3 && y <= 12;
      const kernRand = kern && (x === 3 || y === 3 || x === 12 || y === 12);
      let v = rand ? 200 : kernRand ? 185 : kern ? 212 + r() * 8 : 246 + r() * 9;
      if ((x === 2 && y === 2) || (x === 4 && (y === 4 || y === 5)) || (x === 5 && y === 4)) v = 255;
      px(x, y, v);
    }
  },
  zand(px, r) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) px(x, y, 228 + r() * 27 - (r() < 0.05 ? 25 : 0));
  },
  bladeren(px, r) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const hole = r() < 0.16;
      px(x, y, 150 + r() * 100, hole ? 0 : 255);
    }
  },
  water(px, r) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) px(x, y, 215 + Math.sin((x + y * 0.5) * 0.8) * 18 + r() * 14);
  },
  // Metaal: gladde plaat met een lichte rand en een subtiele schaduwrand (zoals het ijzerblok).
  metaal(px, r) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      let v = 232 + r() * 8;
      if (x === 0 || y === 0) v = 250;
      else if (x === 15 || y === 15) v = 190;
      else if (x === 1 || y === 1) v = 242;
      else if (x === 14 || y === 14) v = 215;
      px(x, y, v);
    }
  },
  pilaar(px, r) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) px(x, y, (x % 4 === 0 ? 205 : 240) + r() * 12);
  },
  zandsteen(px, r) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const band = y < 3 ? 248 : y > 12 ? 205 : 230;
      px(x, y, band + r() * 10 - (y === 3 || y === 12 ? 20 : 0));
    }
  },
  prismarine(px, r) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) px(x, y, 200 + Math.sin(x * 0.7 + y * 0.4) * 25 + r() * 25);
  },
  ijs(px, r) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) px(x, y, (x - y * 2) % 11 === 0 ? 255 : 225 + r() * 15);
  },
  licht(px, r) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const d = Math.abs(x - 7.5) + Math.abs(y - 7.5);
      px(x, y, (d < 4 || d > 11 ? 255 : 225) - r() * 10);
    }
  },
  paddenstoel(px, r) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) px(x, y, 210 + r() * 30);
    for (let i = 0; i < 6; i++) { const x = r() * 14 | 0, y = r() * 14 | 0; for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) px(x + dx, y + dy, 255); }
  },
  hooi(px, r) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) px(x, y, (y === 4 || y === 11) ? 160 : 205 + r() * 45);
  },
  spons(px, r) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) px(x, y, 228 + r() * 20);
    for (let i = 0; i < 10; i++) { const x = r() * 15 | 0, y = r() * 15 | 0; px(x, y, 160); px(x + 1, y, 185); }
  },
  plant(px, r) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) px(x, y, 0, 0);
    for (let i = 0; i < 7; i++) {
      let x = 1 + r() * 14, lean = (r() - 0.5) * 0.5;
      const h = 6 + r() * 9;
      for (let y = 15; y > 15 - h; y--) { px(Math.round(x), y, 190 + r() * 60, 255); x += lean; }
    }
  },
  // Niet getint:
  gras_zijkant(px, r) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const fringe = y < 3 || (y < 5 && r() < 0.5);
      const v = r();
      px(x, y, fringe ? [96 + v * 30, 150 + v * 30, 60 + v * 20] : [125 + v * 30, 90 + v * 22, 62 + v * 18]);
    }
  },
  boekenkast(px, r) {
    const colors = [[150, 40, 40], [40, 70, 140], [60, 110, 50], [160, 130, 50], [110, 60, 120], [140, 90, 50]];
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      if (y === 0 || y === 15 || y === 7 || y === 8 || x === 0 || x === 15) { px(x, y, [150 + r() * 20, 112 + r() * 15, 70]); continue; }
      const book = colors[(x * 7 + (y > 7 ? 3 : 0)) % colors.length];
      const s = 0.8 + ((x * 13 + y) % 3) * 0.1;
      px(x, y, (y === 1 || y === 9) && x % 3 === 0 ? [50, 35, 25] : book.map(c => c * s));
    }
  },
  // Massief donker hout: de vorm komt uit de kaders in shapes.js (staanders + sporten).
  ladder(px, r) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const v = 0.85 + r() * 0.15 - (y % 4 === 0 ? 0.12 : 0);
      px(x, y, [128 * v, 84 * v, 44 * v]);
    }
  },
  lava(px, r) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const v = Math.sin(x * 0.8 + Math.cos(y * 0.6) * 2) * 0.5 + 0.5;
      px(x, y, [230 + v * 25, 90 + v * 90 + r() * 20, 20 + v * 30]);
    }
  },
  // Obsidiaan: bijna zwart met paarse vlekjes (zoals Minecraft).
  obsidiaan(px, r) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const vlek = Math.sin(x * 1.7 + y * 0.9) + Math.cos(y * 1.3 - x * 0.6) > 1.2 || r() < 0.06;
      const v = 0.85 + r() * 0.3;
      px(x, y, vlek ? [70 * v, 45 * v, 105 * v] : [26 * v, 18 * v, 38 * v]);
    }
  },
};
for (const [kleur, rgb] of Object.entries({ rood: [200, 40, 40], roze: [240, 140, 180], paars: [170, 90, 200], geel: [250, 215, 50], blauw: [70, 120, 230], wit: [245, 245, 240] })) {
  TILES['bloem_' + kleur] = (px, r) => {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) px(x, y, 0, 0);
    for (let y = 6; y < 16; y++) px(7 + (y % 3 === 0 ? 1 : 0), y, [60, 120, 45], 255);
    px(6, 11, [70, 140, 50], 255); px(9, 10, [70, 140, 50], 255);
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      px(7 + dx, 4 + dy, (dx || dy) ? rgb.map(c => c * (0.85 + r() * 0.15)) : [250, 220, 80], 255);
    }
  };
}

const UNTINTED = new Set(['gras_zijkant', 'boekenkast', 'ladder', 'lava', 'obsidiaan', 'bloem_rood', 'bloem_roze', 'bloem_paars', 'bloem_geel', 'bloem_blauw', 'bloem_wit']);

// Andere texture voor boven/onder/zijkant: { top, side, bottom } met optionele vaste kleur.
const FACE_TEX = {
  gras: { top: { tile: 'gras' }, side: { tile: 'gras_zijkant' }, bottom: { tile: 'aarde', color: 0x8a6244 } },
  stam: { top: { tile: 'stam_top' }, bottom: { tile: 'stam_top' } },
  pilaar: { top: { tile: 'kwarts' }, bottom: { tile: 'kwarts' } },
  boekenkast: { top: { tile: 'planken' }, bottom: { tile: 'planken' } },
};

export function createAtlas() {
  const names = Object.keys(TILES);
  const rows = Math.ceil(names.length / COLS);
  const size = { w: COLS * CELL, h: 2 ** Math.ceil(Math.log2(rows * CELL)) };
  const canvas = document.createElement('canvas');
  canvas.width = size.w; canvas.height = size.h;
  const ctx = canvas.getContext('2d');
  const tile = document.createElement('canvas');
  tile.width = tile.height = T;
  const tctx = tile.getContext('2d');
  const rects = {};

  names.forEach((name, i) => {
    const img = tctx.createImageData(T, T);
    const r = rng(i * 7919 + 17);
    const px = (x, y, v, a = 255) => {
      if (x < 0 || y < 0 || x >= T || y >= T) return;
      const o = (y * T + x) * 4;
      const [cr, cg, cb] = Array.isArray(v) ? v : [v, v, v];
      img.data[o] = Math.max(0, Math.min(255, cr));
      img.data[o + 1] = Math.max(0, Math.min(255, cg));
      img.data[o + 2] = Math.max(0, Math.min(255, cb));
      img.data[o + 3] = a;
    };
    TILES[name](px, r);
    tctx.putImageData(img, 0, 0);
    const cx = (i % COLS) * CELL, cy = Math.floor(i / COLS) * CELL;
    // Tile 3×3 herhalen in de cel: de rand rondom bevat dan de herhaling (naadloos).
    ctx.save();
    ctx.beginPath(); ctx.rect(cx, cy, CELL, CELL); ctx.clip();
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) ctx.drawImage(tile, cx + PAD + ox * T, cy + PAD + oy * T);
    ctx.restore();
    // UV-rechthoek (v loopt van onder naar boven in WebGL).
    rects[name] = {
      u0: (cx + PAD) / size.w, u1: (cx + PAD + T) / size.w,
      v0: 1 - (cy + PAD + T) / size.h, v1: 1 - (cy + PAD) / size.h,
    };
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  // Dichtbij scherpe pixels, op afstand vloeiend uitgemiddeld (anders flikkeren dunne voegen en lijken ze dubbel).
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.anisotropy = 16;

  // Texture + kleur per kant voor een blok: kind = 'top' | 'side' | 'bottom'.
  function faceTex(tex, kind) {
    const special = FACE_TEX[tex] && FACE_TEX[tex][kind];
    const name = special ? special.tile : (rects[tex] ? tex : 'steen');
    return { rect: rects[name], tint: !UNTINTED.has(name), color: special && special.color };
  }

  return { texture, faceTex, canvas };
}
