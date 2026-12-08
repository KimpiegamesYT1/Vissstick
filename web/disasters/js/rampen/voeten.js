// Gedeeld voor rampen die iets doen met het blok waar je op staat (De vloer is lava, Brekende grond).
// Zonder Three.js (world.js haalt MARK hier vandaan).

// Soorten markering per blok (world.markeerBlok): kleur (De vloer is lava) of barst (Brekende grond).
export const MARK = { kleur: 0, barst: 1 };

// Het ene blok waar de speler op staat: direct onder zijn midden, of (op een rand) het steunende blok onder zijn
// voeten dat het dichtst bij zijn midden ligt. Altijd maar één blok tegelijk; tapijt telt ook.
// Geeft { i, x, y, z, id } (i = blokindex) of null (in de lucht, of niets dat hem draagt).
export function blokOnderVoeten(w, p) {
  const [sx, , sz] = w.size, h = 0.3 - 0.02, y = Math.floor(p.pos.y - 0.01), voet = p.pos.y - y;
  let best = null, bestD = Infinity;
  for (const [dx, dz] of HOEKEN) {
    const x = Math.floor(p.pos.x + dx * h), z = Math.floor(p.pos.z + dz * h);
    if (!w.inside(x, y, z)) continue;
    const i = (y * sz + z) * sx + x, id = w.blocks[i];
    // Draagt dit blok de speler (de bovenkant van een van zijn vormen raakt de voeten)?
    if (!w.info[id].boxes.some(b => Math.abs(b[4] - voet) < 0.05)) continue;
    const d = Math.hypot(x + 0.5 - p.pos.x, z + 0.5 - p.pos.z);
    if (d < bestD) { bestD = d; best = { i, x, y, z, id }; }
  }
  return best;
}

const HOEKEN = [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]];

// Per bloksoort: kan een ramp dit blok veranderen of slopen? Vaste blokken met een botsingsvorm, niet onbreekbaar,
// geen vloeistof of plant.
export function veranderbaar(w) {
  return Uint8Array.from(w.info, b => !b.air && !b.plant && b.material?.vast && !b.material?.vloeibaar
    && b.material.sterkte > 0 && b.material.sterkte !== Infinity && b.boxes.length ? 1 : 0);
}
