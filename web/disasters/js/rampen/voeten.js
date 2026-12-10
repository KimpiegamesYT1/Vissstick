// Gedeeld voor rampen die iets doen met het blok waar je op staat (De vloer is lava, Brekende grond).
// Zonder Three.js (world.js haalt MARK hier vandaan; de server gebruikt dit ook, met een BlokWereld).

import { shapeBoxes } from '../shapes.js';

// Soorten markering per blok (world.markeerBlok): kleur (De vloer is lava) of barst (Brekende grond).
export const MARK = { kleur: 0, barst: 1 };

// Alle blokken die de speler dragen: onder zijn midden en onder de vier hoeken van zijn kader (zonder dubbelen).
// Binnen één blok is dat er één; sta je op een rand, dan twee (op een hoekpunt vier). Tapijt telt ook.
// Geeft [{ i, x, y, z, id }] (i = blokindex), leeg in de lucht of als niets hem draagt.
export function blokkenOnderVoeten(w, p) {
  const vorm = vormen(w);
  // Tot de rand van het kader (halve breedte 0,3), met een kleine marge zodat afronden net binnen een blok goed gaat.
  const [sx, , sz] = w.size, h = 0.3 - 0.001, y = Math.floor(p.pos.y - 0.01), voet = p.pos.y - y;
  const uit = [], gezien = new Set();
  for (const [dx, dz] of HOEKEN) {
    const x = Math.floor(p.pos.x + dx * h), z = Math.floor(p.pos.z + dz * h);
    if (!w.inside(x, y, z)) continue;
    const i = (y * sz + z) * sx + x;
    if (gezien.has(i)) continue;
    const id = w.blocks[i];
    // Draagt dit blok de speler (de bovenkant van een van zijn vormen raakt de voeten)?
    if (!vorm[id].some(b => Math.abs(b[4] - voet) < 0.05)) continue;
    gezien.add(i);
    uit.push({ i, x, y, z, id });
  }
  return uit;
}

// Het ene blok waar de speler op staat: direct onder zijn midden, of (op een rand) het steunende blok onder zijn
// voeten dat het dichtst bij zijn midden ligt. Geeft { i, x, y, z, id } (i = blokindex) of null (in de lucht, of niets
// dat hem draagt). Geen lijst: dit draait elke tick per speler (Brekende grond), dus zonder allocaties.
export function blokOnderVoeten(w, p) {
  const vorm = vormen(w);
  const [sx, , sz] = w.size, h = 0.3 - 0.02, y = Math.floor(p.pos.y - 0.01), voet = p.pos.y - y;
  let best = null, bestD = Infinity;
  for (const [dx, dz] of HOEKEN) {
    const x = Math.floor(p.pos.x + dx * h), z = Math.floor(p.pos.z + dz * h);
    if (!w.inside(x, y, z)) continue;
    const i = (y * sz + z) * sx + x, id = w.blocks[i];
    // Draagt dit blok de speler (de bovenkant van een van zijn vormen raakt de voeten)?
    if (!vorm[id].some(b => Math.abs(b[4] - voet) < 0.05)) continue;
    const d = Math.hypot(x + 0.5 - p.pos.x, z + 0.5 - p.pos.z);
    if (d < bestD) { bestD = d; best = { i, x, y, z, id }; }
  }
  return best;
}

const HOEKEN = [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]];

// Botsingskaders per paletnummer. VoxelWorld (browser) heeft ze in info[].boxes; een BlokWereld (server) niet, die
// rekenen we uit de vorm in het palet (één keer per wereld).
const vormCache = new WeakMap();
export function vormen(w) {
  if (w.info[0]?.boxes) return w.info.map(b => b.boxes);
  let v = vormCache.get(w.info);
  if (!v) vormCache.set(w.info, v = w.header.palette.map(([, , shape]) => shapeBoxes(shape)));
  return v;
}

// Markeringen onderweg van server naar browser: één getal per blok, i * 8 + soort, met soort 0 = weg, 1..3 = fase 0..2,
// 4 = het blok breekt nu (kruimels, daarna weg). i = blokindex.
export const maakKode = (i, kode) => i * 8 + kode;
export const leesKode = v => [Math.floor(v / 8), v & 7];

// Per bloksoort: kan een ramp dit blok veranderen of slopen? Vaste blokken met een botsingsvorm, niet onbreekbaar,
// geen vloeistof of plant.
export function veranderbaar(w) {
  const vorm = vormen(w);
  return Uint8Array.from(w.info, (b, i) => !b.air && !b.plant && b.material?.vast && !b.material?.vloeibaar
    && b.material.sterkte > 0 && b.material.sterkte !== Infinity && vorm[i].length ? 1 : 0);
}
