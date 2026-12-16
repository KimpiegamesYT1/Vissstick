// Ons eigen mapformaat (.vdm), gzip-gecomprimeerd:
//   'VDM2' (4 bytes) | lengte header (uint32 LE) | header (JSON, utf8) | blokken (Uint16, little-endian)
//
// Blokken: twee bytes per blok = index in header.palette (0 = lucht).
// Volgorde: x loopt het snelst, dan z, dan y:  index = (y * sizeZ + z) * sizeX + x
//
// Optioneel: header.decoraties is een lijst schilderijen, item frames en harnasstandaards
// (zie scripts/disasters/convert.js); het veld ontbreekt als er geen decoraties in het gebied staan.

const zlib = require('zlib');

const MAGIC = 'VDM2';

function blockIndex(size, x, y, z) {
  return (y * size[2] + z) * size[0] + x;
}

function encodeMap(header, blocks) {
  const data = Buffer.alloc(blocks.length * 2);
  for (let i = 0; i < blocks.length; i++) data.writeUInt16LE(blocks[i], i * 2);
  const json = Buffer.from(JSON.stringify(header), 'utf8');
  const head = Buffer.alloc(8);
  head.write(MAGIC, 0, 'ascii');
  head.writeUInt32LE(json.length, 4);
  return zlib.gzipSync(Buffer.concat([head, json, data]), { level: 9 });
}

function decodeMap(buf) {
  if (!Buffer.isBuffer(buf) && !(buf instanceof Uint8Array)) throw new Error('Geen geldig mapbestand');
  const raw = zlib.gunzipSync(buf);
  if (raw.length < 8 || raw.toString('ascii', 0, 4) !== MAGIC) throw new Error('Geen geldig mapbestand');
  const len = raw.readUInt32LE(4);
  if (len > raw.length - 8) throw new Error('Mapbestand is te kort');
  let header;
  try { header = JSON.parse(raw.toString('utf8', 8, 8 + len)); }
  catch { throw new Error('Mapheader is geen geldige JSON'); }
  if (!header || typeof header !== 'object' || Array.isArray(header)) throw new Error('Geen geldige mapheader');
  if (!Array.isArray(header.size) || header.size.length !== 3 || !header.size.every(n => Number.isInteger(n) && n > 0)) {
    throw new Error('Mapheader heeft geen geldige grootte');
  }
  if (!Array.isArray(header.palette) || !header.palette.length) throw new Error('Mapheader heeft geen palet');
  const bytes = raw.subarray(8 + len);
  if (bytes.length % 2) throw new Error('Mapblokken hebben een oneven lengte');
  const verwacht = header.size[0] * header.size[1] * header.size[2];
  if (bytes.length !== verwacht * 2) throw new Error(`Map heeft ${bytes.length / 2} blokken, verwacht ${verwacht}`);
  const blocks = new Uint16Array(bytes.length / 2);
  for (let i = 0; i < blocks.length; i++) blocks[i] = bytes[i * 2] | (bytes[i * 2 + 1] << 8);
  return { header, blocks };
}

module.exports = { encodeMap, decodeMap, blockIndex, MAGIC };
