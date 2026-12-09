// Markeerblokken: speciale Minecraft-blokken die de converter uit de map haalt en in de header zet.
// Gekozen blokken zijn creatief-only (niet te vinden in gewone bouwwerken, niet in de bronwereld).
const MARKER_BLOCKS = {
  'minecraft:barrier': 'vloed',            // laag = vloedhoogte
  'minecraft:command_block': 'spawn',      // spawnpunt (voeten op het blok)
  'minecraft:structure_block': 'powerup',  // plek voor een powerup
  'minecraft:jigsaw': 'midden',            // centraal spawnpunt in multiplayer (voeten op het blok)
};

// found: { vloed: [y,...], spawn: [[x,y,z],...], powerup: [[x,y,z],...], midden: [[x,y,z],...] } in mapcoördinaten (blokken).
// Geeft { vloed: getal|undefined, spawns: [[x,y,z]], powerups: [[x,y,z]], midden: [x,y,z]|undefined }.
// Midden: voeten op het blok (zoals spawn); bij meerdere jigsaws het gemiddelde (afgerond op het midden van een blok).
// Vloed: de meest voorkomende y (de laag die de meeste barriers heeft); bij gelijkstand de hoogste.
function resolveMarkers(found) {
  let vloed;
  if (found.vloed.length) {
    const count = new Map();
    for (const y of found.vloed) count.set(y, (count.get(y) || 0) + 1);
    let best = -1;
    for (const [y, n] of count) if (n > best || (n === best && y > vloed)) { best = n; vloed = y; }
  }
  const sort = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
  return {
    vloed,
    // Spawn: voeten op het blok, midden van het blok => y + 1.
    spawns: found.spawn.map(([x, y, z]) => [x + 0.5, y + 1, z + 0.5]).sort(sort),
    powerups: found.powerup.map(p => p.slice()).sort(sort),
    midden: middenVan(found.midden || []),
  };
}

function middenVan(lijst) {
  if (!lijst.length) return undefined;
  const gem = i => Math.floor(lijst.reduce((a, p) => a + p[i], 0) / lijst.length);
  return [gem(0) + 0.5, gem(1) + 1, gem(2) + 0.5];
}

module.exports = { MARKER_BLOCKS, resolveMarkers };
