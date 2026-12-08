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
  return { header, blocks };
}
