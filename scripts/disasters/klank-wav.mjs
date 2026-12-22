// Luister naar de geluidsengine van Disasters zonder het spel: schrijft WAV's (48 kHz, 32-bit float).
//   node scripts/disasters/klank-wav.mjs <uitvoermap> [naam ...]     zonder namen: alles, alle varianten
import fs from 'node:fs';
import path from 'node:path';
import { SR } from '../../web/disasters/js/klank/dsp.js';
import { bouw } from '../../web/disasters/js/klank/bouw.js';
import { CATALOGUS } from '../../web/disasters/js/klank/catalogus.js';

const [uit, ...namen] = process.argv.slice(2);
if (!uit) { console.error('Gebruik: node scripts/disasters/klank-wav.mjs <uitvoermap> [naam ...]'); process.exit(1); }
fs.mkdirSync(uit, { recursive: true });

function wav(kanalen) {
  const k = kanalen.length, n = kanalen[0].length, b = Buffer.alloc(44 + n * k * 4);
  b.write('RIFF', 0); b.writeUInt32LE(b.length - 8, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(3, 20); b.writeUInt16LE(k, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * k * 4, 28);
  b.writeUInt16LE(k * 4, 32); b.writeUInt16LE(32, 34); b.write('data', 36); b.writeUInt32LE(n * k * 4, 40);
  for (let i = 0, o = 44; i < n; i++) for (let c = 0; c < k; c++, o += 4) b.writeFloatLE(kanalen[c][i], o);
  return b;
}
for (const naam of namen.length ? namen : Object.keys(CATALOGUS)) for (let v = 0; v < CATALOGUS[naam].n; v++) {
  const t = performance.now(), kanalen = bouw(naam, v), ms = Math.round(performance.now() - t);
  fs.writeFileSync(path.join(uit, `${naam}_${v}.wav`), wav(kanalen));
  console.log(`${naam}_${v}`.padEnd(22), `${(kanalen[0].length / SR).toFixed(2)} s`, kanalen.length === 2 ? 'stereo' : 'mono  ', `${ms} ms`);
}
