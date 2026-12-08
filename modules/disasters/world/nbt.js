// Minimale NBT-lezer (Minecraft Named Binary Tag, big-endian).
// Leest alleen; genoeg voor level.dat, regio-chunks en .schem-bestanden.

const TAG = {
  END: 0, BYTE: 1, SHORT: 2, INT: 3, LONG: 4, FLOAT: 5, DOUBLE: 6,
  BYTE_ARRAY: 7, STRING: 8, LIST: 9, COMPOUND: 10, INT_ARRAY: 11, LONG_ARRAY: 12,
};

function parseNbt(buf) {
  let pos = 0;

  function readPayload(type) {
    switch (type) {
      case TAG.BYTE: { const v = buf.readInt8(pos); pos += 1; return v; }
      case TAG.SHORT: { const v = buf.readInt16BE(pos); pos += 2; return v; }
      case TAG.INT: { const v = buf.readInt32BE(pos); pos += 4; return v; }
      case TAG.LONG: { const v = buf.readBigInt64BE(pos); pos += 8; return v; }
      case TAG.FLOAT: { const v = buf.readFloatBE(pos); pos += 4; return v; }
      case TAG.DOUBLE: { const v = buf.readDoubleBE(pos); pos += 8; return v; }
      case TAG.BYTE_ARRAY: {
        const len = buf.readInt32BE(pos); pos += 4;
        const v = buf.subarray(pos, pos + len); pos += len; return v;
      }
      case TAG.STRING: {
        const len = buf.readUInt16BE(pos); pos += 2;
        const v = buf.toString('utf8', pos, pos + len); pos += len; return v;
      }
      case TAG.LIST: {
        const itemType = buf.readInt8(pos); pos += 1;
        const len = buf.readInt32BE(pos); pos += 4;
        const list = new Array(Math.max(len, 0));
        for (let i = 0; i < len; i++) list[i] = readPayload(itemType);
        return list;
      }
      case TAG.COMPOUND: {
        const obj = {};
        for (;;) {
          const t = buf.readInt8(pos); pos += 1;
          if (t === TAG.END) return obj;
          const nameLen = buf.readUInt16BE(pos); pos += 2;
          const name = buf.toString('utf8', pos, pos + nameLen); pos += nameLen;
          obj[name] = readPayload(t);
        }
      }
      case TAG.INT_ARRAY: {
        const len = buf.readInt32BE(pos); pos += 4;
        const v = new Int32Array(len);
        for (let i = 0; i < len; i++) { v[i] = buf.readInt32BE(pos); pos += 4; }
        return v;
      }
      case TAG.LONG_ARRAY: {
        const len = buf.readInt32BE(pos); pos += 4;
        const v = new BigInt64Array(len);
        for (let i = 0; i < len; i++) { v[i] = buf.readBigInt64BE(pos); pos += 8; }
        return v;
      }
      default:
        throw new Error(`Onbekend NBT-type ${type} op positie ${pos - 1}`);
    }
  }

  const rootType = buf.readInt8(pos); pos += 1;
  if (rootType !== TAG.COMPOUND) throw new Error('NBT begint niet met een compound');
  const nameLen = buf.readUInt16BE(pos); pos += 2 + nameLen;
  return readPayload(TAG.COMPOUND);
}

module.exports = { parseNbt, TAG };
