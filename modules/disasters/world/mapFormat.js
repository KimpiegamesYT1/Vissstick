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
  const raw = zlib.gunzipSync(buf);
  if (raw.toString('ascii', 0, 4) !== MAGIC) throw new Error('Geen geldig mapbestand');
  const len = raw.readUInt32LE(4);
  const header = JSON.parse(raw.toString('utf8', 8, 8 + len));
  const bytes = raw.subarray(8 + len);
  const blocks = new Uint16Array(bytes.length / 2);
  for (let i = 0; i < blocks.length; i++) blocks[i] = bytes[i * 2] | (bytes[i * 2 + 1] << 8);
  return { header, blocks };
}

module.exports = { encodeMap, decodeMap, blockIndex, MAGIC };
