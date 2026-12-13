// Laadt een .vdm-map in de browser (zie modules/disasters/world/mapFormat.js voor het formaat).

export async function loadMap(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Map laden mislukt (${res.status})`);
  const raw = new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const magic = String.fromCharCode(...raw.subarray(0, 4));
  if (magic !== 'VDM2') throw new Error('Geen geldig mapbestand');
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const len = view.getUint32(4, true);
  const header = JSON.parse(new TextDecoder().decode(raw.subarray(8, 8 + len)));
  const start = 8 + len;
  const blocks = new Uint16Array((raw.length - start) / 2);
  for (let i = 0; i < blocks.length; i++) blocks[i] = view.getUint16(start + i * 2, true);
  extraBlokken(header);
  return { header, blocks };
}

// Blokken die rampen neerzetten maar die niet in elke map staan (De vloer is lava: lava en obsidiaan; stromend water/lava: ook cobble).
// Komen achteraan in het palet; header.blok geeft hun nummers. Moet vóór VoxelWorld en collisionTable gebeuren.
export function extraBlokken(header) {
  const mat = key => header.materials.findIndex(m => m.key === key);
  const nodig = {
    lava: [mat('lava'), 0xffffff, 'vol', 'lava'],
    obsidiaan: [mat('onbreekbaar'), 0x241a33, 'vol', 'obsidiaan'],
    cobble: [mat('steen'), 0x8a8a8a, 'vol', 'cobble'],   // water op gestroomde lava (js/stroming.js)
  };
  header.blok = {};
  for (const [naam, entry] of Object.entries(nodig)) {
    let i = header.palette.findIndex(p => p[0] === entry[0] && p[1] === entry[1] && p[2] === entry[2] && p[3] === entry[3]);
    if (i < 0) i = header.palette.push(entry) - 1;
    header.blok[naam] = i;
  }
}
