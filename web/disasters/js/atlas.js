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

// Sprieten van lang gras: vaste plekken, zodat onder- en bovenhelft op elkaar aansluiten.
// h = totale lengte over beide helften (in pixels, 32 = twee blokken).
const HOOG_GRAS = [[1, 22, 0.1], [2, 29, -0.05], [4, 25, 0.12], [5, 31, 0.02], [7, 27, -0.1], [8, 30, 0.06],
  [10, 24, -0.08], [11, 28, 0.1], [13, 26, -0.04], [14, 30, -0.12], [3, 18, -0.15], [9, 20, 0.15], [12, 17, 0.08]];
function hoogGras(px, r, boven) {
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) px(x, y, 0, 0);
  for (const [x0, h, lean] of HOOG_GRAS) {
    let x = x0;
    for (let k = 0; k < h; k++) {
      const t = k / h;
      // Pas na 16 pixels in de bovenhelft; buigen pas in het bovenste deel.
      if (k > 12) x += lean * (0.4 + t);
      const y = boven ? 31 - k : 15 - k;
      if (y < 0 || y > 15) continue;
      const v = 130 + t * 115 + r() * 12;
      px(Math.round(x), y, v, 255);
      if (t < 0.25) px(Math.round(x) + 1, y, v - 20, 255);
    }
  }
}

// Elke tekenfunctie krijgt een setter px(x, y, grijs 0..255 | [r,g,b], alpha?) en een random-functie.
const TILES = {
  // Glad: zachte afschuining zoals gladde steen in Minecraft (licht boven/links, donkerder onder/rechts).
  glad(px, r) { for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) px(x, y, 238 + r() * 10 - (x === 0 || y === 0 ? 4 : 0) - (x === 15 || y === 15 ? 12 : 0)); },
  // Beton: bijna egaal, heel fijne korrel (zoals in Minecraft).
  beton(px, r) { for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) px(x, y, 244 + r() * 8 - (r() < 0.04 ? 6 : 0)); },
  kwarts(px, r) { for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) px(x, y, 244 + r() * 11 - (y === 15 ? 12 : 0)); },
  klei(px, r) { for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) px(x, y, 226 + r() * 22 - (r() < 0.06 ? 20 : 0)); },
  // Volledig doorzichtig: voor barrier-vloeren en grenzen (materiaal 'onzichtbaar', zie materials.js).
  onzichtbaar(px) { for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) px(x, y, 0, 0); },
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
  // Grasblok bovenop: plukjes in een paar tinten (zoals Minecraft), lichte puntjes en donkere schaduwplekjes.
  gras(px, r) {
    const tint = [168, 190, 206, 222, 238];
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const golf = Math.sin(x * 1.9 + y * 0.7) + Math.cos(y * 1.6 - x * 0.9);
      let v = tint[Math.max(0, Math.min(4, Math.floor(2 + golf * 0.8 + (r() - 0.5) * 2.2)))];
      if (r() < 0.05) v = 150;
      px(x, y, v + r() * 6);
    }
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
  // Laag gras: dichte bos sprieten die onderaan donker en breder zijn en naar boven licht en spits uitlopen.
  plant(px, r) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) px(x, y, 0, 0);
    const sprieten = [];
    for (let i = 0; i < 11; i++) sprieten.push({ x: 1 + (i * 13 / 10) + (r() - 0.5) * 1.5, h: 5 + r() * 10, lean: (r() - 0.5) * 0.35 });
    sprieten.sort((a, b) => b.h - a.h);   // lange eerst, korte ervoor
    for (const s of sprieten) {
      let x = s.x;
      for (let k = 0; k < s.h; k++) {
        const y = 15 - k, t = k / s.h;
        const v = 140 + t * 105 + r() * 12;
        px(Math.round(x), y, v, 255);
        if (t < 0.35) px(Math.round(x) + 1, y, v - 22, 255);   // dikkere voet
        x += s.lean * (0.5 + t);                                // buigt naar de punt toe meer door
      }
    }
  },
  // Lang gras (twee blokken hoog): dezelfde sprieten lopen van de onderste helft door in de bovenste.
  hoog_gras_onder(px, r) { hoogGras(px, r, false); },
  hoog_gras_boven(px, r) { hoogGras(px, r, true); },
  // Niet getint:
  // Onderkant van hoge bloemen (rozenstruik, pioen, sering, zonnebloem): bladerige stelen, niet getint.
  bloemstruik(px, r) {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) px(x, y, 0, 0);
    for (const sx of [4, 7, 11]) for (let y = 0; y < 16; y++) px(sx + (y % 5 === 0 ? 1 : 0), y, [62 * (0.9 + r() * 0.15), 128, 44], 255);
    for (let i = 0; i < 26; i++) {
      const x = 1 + r() * 13 | 0, y = r() * 15 | 0, c = r() < 0.4 ? [52, 104, 36] : [78, 150, 52];
      px(x, y, c, 255); px(x + 1, y, c.map(v => v * 0.9), 255); if (r() < 0.5) px(x, y + 1, c.map(v => v * 0.85), 255);
    }
  },
  // Zijkant grasblok: aarde met steentjes, en een rafelige graslaag die per kolom 2-5 pixels overhangt.
  gras_zijkant(px, r) {
    const over = [3, 4, 3, 2, 3, 6, 4, 3, 3, 2, 4, 5, 3, 2, 3, 4];   // vaste rafelrand, met een paar langere druppels
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const v = r();
      if (y < over[x]) {
        const rand = y === over[x] - 1;   // onderste graspixel iets donkerder
        const g = rand ? 0.8 : 0.92 + v * 0.16;
        px(x, y, [102 * g, 160 * g, 66 * g]);
        continue;
      }
      const steen = r() < 0.07, donker = r() < 0.1;
      const d = steen ? [150, 140, 128] : donker ? [96, 68, 46] : [128 + v * 22, 92 + v * 16, 64 + v * 12];
      px(x, y, d);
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
// Bloemen: elk een eigen vorm (klaproos, tulp, allium, paardenbloem, korenbloem, margriet), steel met blaadjes.
const STEEL = [62, 128, 44], BLAD = [78, 150, 52], BLAD_DONKER = [52, 104, 36];
function bloem(px, r, top, bloemblad) {
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) px(x, y, 0, 0);
  for (let y = top; y < 16; y++) px(7, y, STEEL.map(c => c * (0.9 + r() * 0.15)), 255);
  // Blaadjes onderaan de steel.
  for (const [x, y, c] of [[6, 13, BLAD], [5, 12, BLAD], [4, 12, BLAD_DONKER], [8, 11, BLAD], [9, 10, BLAD], [10, 10, BLAD_DONKER], [6, 14, BLAD_DONKER], [8, 12, BLAD_DONKER]]) px(x, y, c, 255);
  bloemblad((x, y, c, f = 1) => px(x, y, c.map(v => v * f * (0.92 + r() * 0.1)), 255));
}
const BLOEMEN = {
  // Klaproos: vier ronde rode blaadjes met een zwart hartje.
  rood: [7, (p) => {
    const c = [205, 38, 34];
    for (let y = 2; y <= 7; y++) for (let x = 4; x <= 10; x++) {
      const d = (x - 7) ** 2 + (y - 4.5) ** 2;
      if (d <= 9.5 && !((x === 4 || x === 10) && (y === 2 || y === 7))) p(x, y, c, x === 4 || y === 7 || x === 10 ? 0.8 : 1);
    }
    p(7, 4, [30, 26, 22]); p(7, 5, [40, 30, 24]); p(6, 4, [150, 26, 22]);
  }],
  // Roze tulp: komvormige kelk.
  roze: [7, (p) => {
    const c = [242, 150, 190];
    for (let y = 2; y <= 7; y++) for (let x = 5; x <= 9; x++) {
      if (y === 2 && (x === 6 || x === 8)) continue;
      if (y === 7 && (x === 5 || x === 9)) continue;
      p(x, y, c, x === 5 || x === 9 ? 0.82 : y === 2 ? 1.05 : 1);
    }
    p(7, 3, c, 0.75); p(7, 4, c, 0.8);
  }],
  // Allium: paarse bol van bolletjes op een lange steel.
  paars: [6, (p) => {
    const c = [176, 98, 214];
    for (let y = 0; y <= 6; y++) for (let x = 4; x <= 10; x++) {
      const d = (x - 7) ** 2 + (y - 3) ** 2;
      if (d <= 10) p(x, y, c, (x + y) % 2 ? 1.08 : 0.82);
    }
  }],
  // Paardenbloem: klein rond geel hoofdje.
  geel: [8, (p) => {
    const c = [252, 220, 48];
    for (let y = 2; y <= 8; y++) for (let x = 4; x <= 10; x++) {
      const d = (x - 7) ** 2 + (y - 5) ** 2;
      if (d <= 9.5) p(x, y, c, (x * 3 + y) % 4 === 0 ? 0.85 : d < 2 ? 1.05 : y >= 7 ? 0.84 : 0.97);
    }
  }],
  // Korenbloem: stekelige blauwe bloem met donker midden.
  blauw: [8, (p) => {
    const c = [74, 118, 236];
    for (const [x, y] of [[7, 1], [5, 2], [9, 2], [4, 4], [10, 4], [5, 6], [9, 6], [7, 7]]) p(x, y, c, 0.85);
    for (let y = 2; y <= 6; y++) for (let x = 5; x <= 9; x++) if (Math.abs(x - 7) + Math.abs(y - 4) <= 3) p(x, y, c, 1.05);
    p(7, 4, [40, 50, 120]);
  }],
  // Margriet: witte blaadjes rond een geel hart.
  wit: [8, (p) => {
    const c = [248, 248, 244];
    for (let y = 1; y <= 7; y++) for (let x = 4; x <= 10; x++) {
      const d = (x - 7) ** 2 + (y - 4) ** 2;
      if (d <= 10.5 && !(x !== 7 && y !== 4 && d > 5.5)) p(x, y, c, d > 5 ? 0.9 : 1);
    }
    for (const [x, y] of [[5, 2], [9, 2], [5, 6], [9, 6]]) p(x, y, c, 0.85);
    for (const [x, y] of [[7, 4], [6, 4], [8, 4], [7, 3], [7, 5]]) p(x, y, [240, 196, 40], x === 7 && y === 4 ? 0.85 : 1);
  }],
};
for (const [kleur, [top, blad]] of Object.entries(BLOEMEN)) TILES['bloem_' + kleur] = (px, r) => bloem(px, r, top, blad);

// ---------- Eigen texturen voor blokken die eerst op een algemene tile vielen ----------
// Welke tile een paletregel krijgt, hangt af van vorm en kleur (zie toonTex). Alleen het beeld: het palet,
// het licht en de botsing blijven zoals ze zijn.
const vul = (px, f) => { for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) f(x, y); };
const kader = (x, y) => x === 0 || y === 0 || x === 15 || y === 15;
Object.assign(TILES, {
  // IJzeren tralies: spijlen met drie dwarsverbindingen, verder open (ruim de helft dicht, anders verdwijnen ze ver weg).
  tralies(px, r) {
    const spijl = v => v % 6 === 1 || v % 6 === 2;   // 1-2, 7-8, 13-14
    vul(px, (x, y) => {
      const dwars = y < 2 || y > 13 || y === 7 || y === 8;
      if (!spijl(x) && !dwars) return px(x, y, 0, 0);
      px(x, y, (spijl(x) ? (x % 6 === 1 ? 236 : 170) : (y === 0 || y === 7 || y === 14 ? 214 : 156)) + r() * 10);
    });
  },
  // IJzeren luik: plaat met rand, vier verzonken vakken en klinknagels.
  luik_ijzer(px, r) {
    vul(px, (x, y) => {
      const vx = (x >= 3 && x <= 6) || (x >= 9 && x <= 12), vy = (y >= 3 && y <= 6) || (y >= 9 && y <= 12);
      let v = kader(x, y) ? (x === 15 || y === 15 ? 150 : 250) : 208 + r() * 10;
      if (vx && vy) v = (x === 3 || x === 9 || y === 3 || y === 9) ? 90 : (x === 6 || x === 12 || y === 6 || y === 12) ? 232 : 128 + r() * 10;
      if ((x === 1 || x === 14) && (y === 1 || y === 14)) v = 120;
      px(x, y, v);
    });
  },
  // Houten luik: lijst rondom, staande planken en twee donkere ijzeren banden.
  luik_hout(px, r) {
    vul(px, (x, y) => {
      let v = 214 + Math.sin(y * 0.9 + (x >> 2) * 2) * 6 + r() * 12;
      if (x % 4 === 0) v = 165;
      if (x < 2 || x > 13 || y < 2 || y > 13) v = (x === 0 || y === 0) ? 250 : (x === 15 || y === 15) ? 150 : 228 + r() * 10;
      if ((y === 4 || y === 11) && x > 1 && x < 14) v = x % 4 === 2 ? 190 : 112;
      px(x, y, v);
    });
  },
  // Ton/kist (kisten, tonnen, werkbanken): planken met een ijzeren band en een sluiting.
  krat(px, r) {
    vul(px, (x, y) => {
      const v = 0.9 + r() * 0.14;
      let c = y % 4 === 3 ? [92, 62, 36] : [158, 114, 68];
      if (x === 0 || x === 15) c = [104, 72, 42];
      if (y === 0) c = [182, 138, 86];
      if (y === 15) c = [80, 52, 30];
      if (y === 5 || y === 6) c = y === 5 ? [112, 112, 120] : [72, 72, 80];
      if (x >= 7 && x <= 8 && y >= 5 && y <= 9) c = y === 5 ? [226, 226, 232] : [170, 170, 180];
      px(x, y, c.map(k => k * v));
    });
  },
  // Bloempot: lichte rand boven (rij 10-11: de pot is 6 pixels hoog) en een donkere voet.
  pot(px, r) {
    vul(px, (x, y) => px(x, y, (y === 10 ? 252 : y === 11 ? 232 : y === 12 ? 150 : y === 15 ? 160 : 208) + r() * 12 - (x === 5 ? -14 : x === 10 ? 26 : 0)));
  },
  pot_boven(px, r) {
    vul(px, (x, y) => {
      const rand = x <= 5 || x >= 10 || y <= 5 || y >= 10;
      px(x, y, rand ? [178 + r() * 14, 106, 74] : [72 + r() * 26, 48 + r() * 16, 32]);
    });
  },
  // Rood bed: deken met een omgeslagen laken, en op de zijkant houten pootjes (bed is 9 pixels hoog).
  bed(px, r) {
    vul(px, (x, y) => {
      const k = 0.92 + r() * 0.12;
      const c = kader(x, y) ? [118, 30, 30] : (x + y * 2) % 7 === 0 ? [186, 54, 50] : [168, 44, 42];
      px(x, y, c.map(v => v * k));
    });
  },
  bed_zij(px, r) {
    vul(px, (x, y) => {
      const k = 0.92 + r() * 0.12;
      let c = [168, 44, 42];
      if (y === 7) c = [232, 228, 220];
      else if (y === 8) c = [204, 62, 56];
      else if (y >= 12) c = (x < 3 || x > 12) ? [116, 80, 46] : y === 12 ? [152, 112, 68] : [44, 30, 22];
      px(x, y, c.map(v => v * k));
    });
  },
  // Lamp in het plafond: melkglas in een metalen lijst met een kruis.
  lamp(px, r) {
    vul(px, (x, y) => {
      let v = 250 - Math.hypot(x - 7.5, y - 7.5) * 3 + r() * 6;
      if (x === 7 || x === 8 || y === 7 || y === 8) v = 214;
      if (x < 2 || x > 13 || y < 2 || y > 13) v = kader(x, y) ? 140 : 176;
      px(x, y, v);
    });
  },
  gloeisteen(px, r) {
    const pts = Array.from({ length: 11 }, () => [r() * T, r() * T, r()]);
    vul(px, (x, y) => {
      let d = 1e9, k = 0;
      for (const [a, b, c] of pts) for (const ox of [-T, 0, T]) for (const oy of [-T, 0, T]) { const e = Math.hypot(x - a - ox, y - b - oy); if (e < d) { d = e; k = c; } }
      px(x, y, d > 2.4 ? 168 + r() * 20 : k > 0.55 ? 255 : 218 + r() * 22);
    });
  },
  zeelantaarn(px, r) {
    vul(px, (x, y) => {
      const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
      px(x, y, kader(x, y) ? 180 : d > 4.5 ? ((x + y) % 5 < 2 ? 205 : 232) + r() * 12 : d > 3.5 ? 212 : 248 + r() * 7);
    });
  },
  pompoen(px, r) { vul(px, (x, y) => px(x, y, (x % 5 === 0 ? 165 : x % 5 === 1 ? 216 : 242) + r() * 13 - (y === 0 || y === 15 ? 30 : 0))); },
  pompoen_boven(px, r) {
    vul(px, (x, y) => {
      const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
      px(x, y, d < 2 ? [98, 118 + r() * 24, 46] : [190 + r() * 16 - (Math.floor(d) % 3 ? 0 : 34), 116 - (Math.floor(d) % 3 ? 0 : 20), 28]);
    });
  },
  // Lantaarnpompoen: uitgesneden gezicht dat licht geeft.
  lantaarnpompoen(px, r) {
    const G = ['..oo......oo..', '.oooo....oooo.', '..............', '......oo......', '..............', 'o.oo.oooo.oo.o', 'oooooooooooooo', '..oo.oooo.oo..'];
    vul(px, (x, y) => {
      const open = G[y - 4]?.[x - 1] === 'o';
      px(x, y, open ? [255, 224 + r() * 24, 112] : [(x % 5 === 0 ? 150 : 205) + r() * 14, x % 5 === 0 ? 84 : 122, 28]);
    });
  },
  meloen(px, r) { vul(px, (x, y) => px(x, y, ((x + (r() < 0.3 ? 1 : 0)) % 5 < 2 ? 168 : 242) + r() * 13)); },
  meloen_boven(px, r) { vul(px, (x, y) => px(x, y, (Math.floor(Math.hypot(x - 7.5, y - 7.5)) % 3 === 0 ? 180 : 232) + r() * 18)); },
  cactus(px, r) {
    vul(px, (x, y) => px(x, y, x === 0 || x === 15 ? 150 : (x % 4 === 2) ? ((y + x) % 5 === 0 ? 255 : 172) : 222 + r() * 20));
  },
  cactus_boven(px, r) {
    vul(px, (x, y) => px(x, y, kader(x, y) ? 160 : (Math.floor(Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5))) % 2 ? 232 : 196) + r() * 14));
  },
  netherrack(px, r) {
    vul(px, (x, y) => {
      const g = Math.sin(x * 1.3 + Math.sin(y * 0.9) * 2) + Math.cos(y * 1.7 - x * 0.5);
      px(x, y, (g > 0.8 ? 250 : g < -0.9 ? 150 : 205) + r() * 30);
    });
  },
  paddenstoel_bruin(px, r) { vul(px, (x, y) => px(x, y, (r() < 0.09 ? 200 : 228) + r() * 16)); },
  paddenstoel_rood(px, r) {
    const stip = [[3, 3, 2], [11, 2, 1.4], [8, 8, 2.4], [2, 12, 1.4], [13, 12, 2]];
    vul(px, (x, y) => {
      const wit = stip.some(([a, b, s]) => Math.abs(x - a) + Math.abs(y - b) <= s);
      px(x, y, wit ? [226 + r() * 14, 218, 204] : [164 + r() * 18, 46, 38]);
    });
  },
  hooi_boven(px, r) {
    vul(px, (x, y) => px(x, y, (Math.floor(Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5))) % 3 === 2 ? 168 : 214) + r() * 40));
  },
  // Plantje in een bloempot (world.js zet het klein bovenop elke pot).
  potplant(px, r) {
    vul(px, (x, y) => px(x, y, 0, 0));
    for (let y = 8; y < T; y++) px(7, y, [84, 112, 50], 255);
    for (let i = 0; i < 46; i++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r());
      const x = Math.round(7.5 + Math.cos(a) * d * 6), y = Math.round(6 + Math.sin(a) * d * 5);
      const k = 0.85 + r() * 0.3 - (y > 8 ? 0.15 : 0);
      px(x, y, [74 * k, 148 * k, 52 * k], 255); px(x + 1, y, [60 * k, 124 * k, 42 * k], 255); px(x, y + 1, [52 * k, 104 * k, 36 * k], 255);
    }
  },
});

// ---------- Texturen voor sierblokken (siervormen.js). Geschilderd in blokruimte: de vorm knipt eruit wat hij toont. ----------
const leeg = px => vul(px, (x, y) => px(x, y, 0, 0));
const HOUT_STOK = [132, 98, 58];
function fakkel(px, r, boven, vlam, stok) {   // boven = rij waar de vlam begint
  // De hele breedte: de zijkant van een wandfakkel kijkt naar kolommen aan de rand (die waren leeg, dus zwart).
  vul(px, (x, y) => px(x, y, y < boven + 2 ? vlam[(x + y) % 2] : y === boven + 2 ? stok.map(c => c * 0.45) : stok.map(c => c * (x % 2 ? 1 : 0.75) * (0.9 + r() * 0.15))));
}
const VLAM = [[255, 240, 150], [255, 170, 40]], VLAM_R = [[255, 90, 60], [200, 30, 20]], VLAM_B = [[170, 245, 255], [60, 190, 220]];
function rail(px, r, spoor, bocht) {
  leeg(px);
  const hout = [128, 92, 54], staal = [176, 176, 184];
  if (bocht) {   // kwartcirkel rond de hoek in `bocht` (bijv. 'se' = rechtsonder)
    const cx = bocht[1] === 'e' ? 16 : 0, cy = bocht[0] === 's' ? 16 : 0;
    vul(px, (x, y) => {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy), a = Math.abs(Math.atan2(y + 0.5 - cy, x + 0.5 - cx)) * 6;
      if (d > 2 && d < 14 && (a % 2) < 0.9) px(x, y, hout, 255);
      if (Math.abs(d - 3.5) < 1 || Math.abs(d - 12.5) < 1) px(x, y, staal.map(c => c * (0.9 + r() * 0.15)), 255);
    });
    return;
  }
  for (let y = 1; y < T; y += 4) for (let x = 1; x < 15; x++) { px(x, y, hout, 255); px(x, y + 1, hout.map(c => c * 0.75), 255); }
  for (let y = 0; y < T; y++) for (const x of [3, 12]) { px(x, y, spoor || staal, 255); px(x + 1, y, (spoor || staal).map(c => c * 0.7), 255); }
}
const draai = tekenaar => (px, r) => { const p = []; tekenaar((x, y, v, a) => { if (x >= 0 && y >= 0 && x < T && y < T) p[y * T + x] = [v, a]; }, r); vul(px, (x, y) => { const q = p[x * T + y]; if (q) px(x, y, q[0], q[1]); }); };
Object.assign(TILES, {
  stam_liggend(px, r) { for (let y = 0; y < T; y++) { const basis = 185 + r() * 40; for (let x = 0; x < T; x++) px(x, y, basis + r() * 25 - (r() < 0.12 ? 40 : 0)); } },
  deur_boven(px, r) {
    vul(px, (x, y) => {
      const raam = y >= 2 && y <= 9 && ((x >= 3 && x <= 6) || (x >= 9 && x <= 12));
      let v = (x < 2 || x > 13 || y < 2 ? 214 : 232) + r() * 14 - (x % 4 === 0 ? 30 : 0);
      if (raam && y > 2) return px(x, y, 0, 0);
      px(x, y, raam ? 140 : v);
    });
  },
  deur_onder(px, r) {
    vul(px, (x, y) => {
      let v = 228 + r() * 14 - (x % 4 === 0 ? 34 : 0) - (y === 4 || y === 12 ? 50 : 0) - (y === 15 ? 40 : 0);
      if (x >= 11 && x <= 12 && y >= 1 && y <= 3) v = 80;   // klink; niet op de smalle kant (de laatste 3 kolommen)
      px(x, y, v);
    });
  },
  bordje(px, r) { vul(px, (x, y) => px(x, y, (y === 0 || y === 8 ? 250 : y % 4 === 3 ? 196 : 228) + r() * 14)); },
  fakkel(px, r) { fakkel(px, r, 6, VLAM, HOUT_STOK); },
  fakkel_muur(px, r) { fakkel(px, r, 3, VLAM, HOUT_STOK); },
  fakkel_rood(px, r) { fakkel(px, r, 6, VLAM_R, HOUT_STOK); },
  fakkel_muur_rood(px, r) { fakkel(px, r, 3, VLAM_R, HOUT_STOK); },
  fakkel_blauw(px, r) { fakkel(px, r, 6, VLAM_B, HOUT_STOK); },
  fakkel_muur_blauw(px, r) { fakkel(px, r, 3, VLAM_B, HOUT_STOK); },
  ketel(px, r) { vul(px, (x, y) => px(x, y, (y < 2 ? 250 : y > 12 ? 170 : 208) + r() * 22)); },
  ketel_boven(px, r) { vul(px, (x, y) => px(x, y, x < 2 || x > 13 || y < 2 || y > 13 ? [112 + r() * 20, 112, 120] : [26 + r() * 10, 26, 30])); },
  ketel_water(px, r) { vul(px, (x, y) => px(x, y, x < 2 || x > 13 || y < 2 || y > 13 ? [112 + r() * 20, 112, 120] : [52, 100 + r() * 24, 200 + r() * 30])); },
  ketel_lava(px, r) { vul(px, (x, y) => px(x, y, x < 2 || x > 13 || y < 2 || y > 13 ? [112 + r() * 20, 112, 120] : [240, 110 + r() * 90, 30])); },
  rail_nz(px, r) { rail(px, r); },
  rail_ow: draai((px, r) => rail(px, r)),
  rail_nz_goud(px, r) { rail(px, r, [236, 196, 70]); },
  rail_ow_goud: draai((px, r) => rail(px, r, [236, 196, 70])),
  rail_nz_rood(px, r) { rail(px, r, [190, 70, 60]); },
  rail_ow_rood: draai((px, r) => rail(px, r, [190, 70, 60])),
  rail_se(px, r) { rail(px, r, null, 'se'); }, rail_sw(px, r) { rail(px, r, null, 'sw'); },
  rail_ne(px, r) { rail(px, r, null, 'ne'); }, rail_nw(px, r) { rail(px, r, null, 'nw'); },
  web(px) {
    leeg(px);
    for (let i = 0; i < T; i++) for (const [x, y] of [[i, i], [15 - i, i], [7, i], [i, 7]]) px(x, y, 232, 255);
    for (const s of [3, 6]) for (let i = -s; i <= s; i++) { const j = s - Math.abs(i); for (const [x, y] of [[7 + i, 7 - j], [7 + i, 7 + j]]) px(x, y, 215, 255); }
  },
  riet(px, r) {
    leeg(px);
    for (const x0 of [3, 8, 12]) for (let y = 0; y < T; y++) { const v = y % 6 === x0 % 6 ? 160 : 225 + r() * 25; px(x0, y, v, 255); px(x0 + 1, y, v - 40, 255); if (y % 7 === 3) px(x0 - 1, y, v, 255); }
  },
  rank(px, r) {
    vul(px, (x, y) => { const blad = Math.sin(x * 1.3 + Math.sin(y * 0.8) * 2) + Math.cos(y * 1.1 - x * 0.5) + r() - 0.5; if (blad > 0.25) px(x, y, 150 + r() * 100, 255); else px(x, y, 0, 0); });
  },
  brouwstandaard(px, r) {
    vul(px, (x, y) => {
      if (y >= 14) return px(x, y, [96 + r() * 20, 96, 102]);
      if (x === 7 || x === 8) return px(x, y, [236, 190, 80]);
      px(x, y, y >= 6 && y <= 12 ? (y < 8 ? [200, 220, 232] : [170, 90, 190]) : [130, 130, 138]);
    });
  },
  taart(px, r) { vul(px, (x, y) => px(x, y, y < 10 || y === 8 ? [244, 240, 232] : y === 10 && x % 3 ? [244, 240, 232] : [176 + r() * 20, 108, 60])); },
  taart_boven(px, r) { vul(px, (x, y) => px(x, y, (x % 5 === 2 && y % 5 === 2) ? [200, 40, 40] : [240 + r() * 12, 236, 228])); },
  lantaarn(px, r) { vul(px, (x, y) => px(x, y, x === 5 || x === 10 || y < 9 || y === 15 || y === 10 ? [72, 74, 84] : [255, 214 + r() * 30, 112])); },
  lantaarn_blauw(px, r) { vul(px, (x, y) => px(x, y, x === 5 || x === 10 || y < 9 || y === 15 || y === 10 ? [72, 74, 84] : [130, 232 + r() * 20, 244])); },
  lantaarn_kap(px, r) { vul(px, (x, y) => px(x, y, [66 + r() * 10, 70, 80])); },
  lantaarn_onder(px) { vul(px, (x, y) => px(x, y, Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)) > 2 ? [72, 74, 84] : [255, 228, 130])); },
  lantaarn_blauw_onder(px) { vul(px, (x, y) => px(x, y, Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)) > 2 ? [72, 74, 84] : [150, 238, 246])); },
  // Lampen (vormen in siervormen.js). Rij 0 is de bovenkant; waar niets van de vorm zit maakt de kleur niet uit.
  kroon(px, r) {   // ketting, kaarsen met een vlam en een koperen ring
    vul(px, (x, y) => px(x, y, y < 4 ? (y % 2 ? [92, 74, 40] : [140, 112, 58]) : y === 4 ? [255, 246, 190] : y === 5 ? [255, 190, 84] : y < 9 ? [236, 222, 190]
      : y === 9 ? [196 + r() * 14, 146, 62] : [138, 98, 40]));
  },
  kroon_boven(px) { vul(px, (x, y) => px(x, y, (x < 4 || x > 11 || y < 4 || y > 11) ? [255, 240, 170] : [150, 110, 48])); },
  hanglamp(px) { vul(px, (x, y) => px(x, y, y < 6 ? [40, 42, 48] : y < 8 ? [58, 60, 68] : y === 10 ? [255, 226, 160] : y < 11 ? [50, 52, 60] : [255, 244, 212])); },
  hanglamp_onder(px) { vul(px, (x, y) => px(x, y, Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)) > 4 ? [120, 104, 78] : [255, 246, 220])); },
  tl(px) { vul(px, (x, y) => px(x, y, 255)); },
  wandlamp(px, r) { vul(px, (x, y) => px(x, y, y > 9 ? [168 + r() * 16, 124, 54] : y === 4 || y === 9 || x === 5 || x === 10 ? [196, 148, 70] : [255, 226 + r() * 14, 150])); },
  wandlamp_boven(px) { vul(px, (x, y) => px(x, y, [255, 232, 160])); },
  kooilamp(px) { vul(px, (x, y) => px(x, y, y < 2 || x === 4 || x === 11 ? 84 : x === 7 || y === 5 || x === 5 ? 132 : 255)); },
  daglichtsensor(px, r) { vul(px, (x, y) => px(x, y, x % 5 === 0 || y % 5 === 0 || y > 10 ? [128 + r() * 18, 98, 60] : [176 + r() * 20, 190, 204])); },
  redstoneplaat(px, r) { vul(px, (x, y) => { const stip = (x === 5 || x === 10) && y >= 4 && y <= 11; px(x, y, stip ? [190, 40, 30] : [170 + r() * 14, 170, 172]); }); },
  hendel(px, r) { vul(px, (x, y) => px(x, y, (x === 7 || x === 8) && y < 13 ? HOUT_STOK : [132 + r() * 30, 132, 136])); },
  hoofd(px, r) { kopTegel(px, r, [198, 150, 112], [78, 52, 34], [54, 70, 130]); },
  hoofd_zombie(px, r) { kopTegel(px, r, [96, 140, 82], [56, 88, 48], [20, 24, 20]); },
  hoofd_creeper(px, r) { kopTegel(px, r, [100, 172, 84], [86, 152, 74], [16, 24, 16]); },
  hoofd_donker(px, r) { kopTegel(px, r, [52, 48, 56], [30, 28, 34], [220, 220, 230]); },
  schedel(px, r) { kopTegel(px, r, [196, 196, 188], [176, 176, 170], [44, 44, 46]); },
  potcactus(px, r) { leeg(px); for (let y = 4; y < T; y++) for (let x = 6; x <= 9; x++) px(x, y, [70, x === 6 || x === 9 ? 112 : 142 + r() * 20, 46], 255); },
  potpaddenstoel(px, r) { leeg(px); for (let y = 10; y < T; y++) for (const x of [7, 8]) px(x, y, [222, 214, 196], 255); for (let y = 6; y < 10; y++) for (let x = 3 + (y === 6 ? 2 : 0); x <= 12 - (y === 6 ? 2 : 0); x++) px(x, y, (x + y) % 5 === 0 ? [236, 230, 220] : [178 + r() * 20, 48, 40], 255); },
});
// Kop van 8×8 (kolommen 4..11); haar boven, ogen en mond op een vaste hoogte, voor kop op de grond en aan de muur.
function kopTegel(px, r, huid, haar, oog) {
  vul(px, (x, y) => px(x, y, (y < 7 || (y < 10 && (x < 5 || x > 10)) ? haar : huid).map(c => c * (0.92 + r() * 0.12))));
  for (const x of [5, 6, 9, 10]) px(x, 10, x === 6 || x === 9 ? oog : [236, 236, 236]);
  for (let x = 6; x <= 9; x++) px(x, 13, huid.map(c => c * 0.55));
}
// Bed: kussen aan de kant van het hoofd (bovenaanzicht, rij 0 = noord, kolom 0 = west).
for (const d of 'nesw') TILES['bed_kop_' + d] = (px, r) => vul(px, (x, y) => {
  const t = d === 'n' ? y : d === 's' ? 15 - y : d === 'w' ? x : 15 - x, s = d === 'n' || d === 's' ? x : y;
  const kussen = t >= 1 && t <= 6 && s >= 2 && s <= 13;
  px(x, y, (kussen ? (t === 6 || s === 2 || s === 13 ? [206, 206, 214] : [238, 238, 242]) : t === 8 ? [232, 228, 220] : [168, 44, 42]).map(c => c * (0.93 + r() * 0.1)));
});

const DOOR_KLEUR = {   // tex|kleur uit het palet -> eigen tile
  'licht|fff0c8': 'lamp', 'licht|f2d48a': 'gloeisteen', 'licht|d6ece4': 'zeelantaarn', 'licht|9fe6db': 'zeelantaarn',
  'pilaar|c07a1e': 'pompoen', 'pilaar|d98a2b': 'lantaarnpompoen', 'pilaar|6f9022': 'meloen',
  'paddenstoel|956f51': 'paddenstoel_bruin', 'paddenstoel|a23a30': 'paddenstoel_rood',
  'steen|6e3634': 'netherrack', 'steen|4f7d35': 'cactus', 'steen|241a33': 'obsidiaan',
};
// Tile die je ziet bij een paletregel. Het palet zelf (en daarmee licht en botsing) verandert niet.
export function toonTex(color, shape, tex) {
  if (shape.startsWith('ruit') && tex === 'metaal') return 'tralies';
  if (shape.startsWith('luik')) return tex === 'metaal' ? 'luik_ijzer' : tex === 'planken' ? 'luik_hout' : tex;
  if (shape === 'pot') return 'pot';
  if (shape === 'bed' || shape.startsWith('bed:')) {   // alle bedden in de maps zijn rood
    const kop = tex.startsWith('kussen_');
    return color !== 0x902e2a ? 'wol' : kop ? 'bed_kop_' + tex.slice(7) : 'bed';
  }
  if (tex === 'planken' && color === 0x8a6440 && shape === 'vol') return 'krat';
  return DOOR_KLEUR[`${tex}|${color.toString(16).padStart(6, '0')}`] || tex;
}

const UNTINTED = new Set(['gras_zijkant', 'bloemstruik', 'boekenkast', 'ladder', 'lava', 'obsidiaan', 'bloem_rood', 'bloem_roze', 'bloem_paars', 'bloem_geel', 'bloem_blauw', 'bloem_wit', 'onzichtbaar',
  'krat', 'pot_boven', 'bed', 'bed_zij', 'pompoen_boven', 'lantaarnpompoen', 'paddenstoel_rood', 'potplant', 'potcactus', 'potpaddenstoel',
  ...Object.keys(TILES).filter(n => /^(fakkel|rail_|ketel_|brouw|taart|lantaarn|kroon|hanglamp|wandlamp|daglicht|redstone|hendel|hoofd|schedel|bed_kop)/.test(n))]);

// Andere texture voor boven/onder/zijkant: { top, side, bottom } met optionele vaste kleur.
const FACE_TEX = {
  gras: { top: { tile: 'gras' }, side: { tile: 'gras_zijkant' }, bottom: { tile: 'aarde', color: 0x8a6244 } },
  stam: { top: { tile: 'stam_top' }, bottom: { tile: 'stam_top' } },
  pilaar: { top: { tile: 'kwarts' }, bottom: { tile: 'kwarts' } },
  boekenkast: { top: { tile: 'planken' }, bottom: { tile: 'planken' } },
  hooi: { top: { tile: 'hooi_boven' }, bottom: { tile: 'hooi_boven' } },
  krat: { top: { tile: 'planken', color: 0x8a6440 }, bottom: { tile: 'planken', color: 0x8a6440 } },
  pot: { top: { tile: 'pot_boven' } },
  bed: { side: { tile: 'bed_zij' }, bottom: { tile: 'planken', color: 0x8a6440 } },
  pompoen: { top: { tile: 'pompoen_boven' }, bottom: { tile: 'pompoen_boven' } },
  lantaarnpompoen: { top: { tile: 'pompoen_boven' }, bottom: { tile: 'pompoen_boven' } },
  meloen: { top: { tile: 'meloen_boven' }, bottom: { tile: 'meloen_boven' } },
  cactus: { top: { tile: 'cactus_boven' }, bottom: { tile: 'cactus_boven' } },
  ketel: { top: { tile: 'ketel_boven' } },
  ketel_water: { side: { tile: 'ketel', color: 0x56565c } },
  ketel_lava: { side: { tile: 'ketel', color: 0x56565c } },
  taart: { top: { tile: 'taart_boven' } },
  lantaarn: { top: { tile: 'lantaarn_kap' }, bottom: { tile: 'lantaarn_onder' } },
  lantaarn_blauw: { top: { tile: 'lantaarn_kap' }, bottom: { tile: 'lantaarn_blauw_onder' } },
  kroon: { top: { tile: 'kroon_boven' }, bottom: { tile: 'kroon_boven' } },
  hanglamp: { bottom: { tile: 'hanglamp_onder' } },
  wandlamp: { top: { tile: 'wandlamp_boven' }, bottom: { tile: 'wandlamp_boven' } },
};
for (const d of 'nesw') FACE_TEX['bed_kop_' + d] = { side: { tile: 'bed_zij' }, bottom: { tile: 'planken', color: 0x8a6440 } };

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
