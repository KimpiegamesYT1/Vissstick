// De worker waarin de NPC's van Disasters leven (zie index.js en team.mjs): 20 ticks per seconde, los van de bot.
import { parentPort } from 'node:worker_threads';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import './registreer.mjs';

const { decodeMap } = createRequire(import.meta.url)('../world/mapFormat');
const MAPS = path.resolve(import.meta.dirname, '../../../web/disasters/maps');
const log = tekst => parentPort.postMessage(['log', `NPC's: ${tekst}`]);

let ids = [], plek = new Uint8Array(0);
const { Team } = await import('./team.mjs');
const team = new Team({
  log,
  laadMap: id => { if (!/^[a-z0-9-]+$/.test(id)) throw new Error(`map ${id}`); return decodeMap(fs.readFileSync(path.join(MAPS, `${id}.vdm`))); },
  stuur: {
    klaar: ronde => parentPort.postMessage(['klaar', ronde]),
    positie(id, b) { if (plek.length < (ids.length + 1) * 11) { const n = new Uint8Array((ids.length + 8) * 11); n.set(plek); plek = n; } plek.set(b, ids.length * 11); ids.push(id); },
    bericht: (id, m) => parentPort.postMessage(['bericht', id, m]),
    herstel: () => parentPort.postMessage(['herstel']),
  },
});

parentPort.on('message', ([soort, a, b]) => {
  if (soort === 'stand') team.stand(a);
  else if (soort === 'alle') team.alle(a);
  else if (soort === 'naar') team.naar(a, b);
  else if (soort === 'blokken') team.blokken(a);
  else if (soort === 'plekken') team.plekken(a);
});

// Vaste ticks van 50 ms. Loopt hij achter (drukke machine), dan hooguit twee ticks tegelijk inhalen.
let fouten = 0, volgende = performance.now();
setInterval(() => {
  const nu = performance.now();
  if (nu - volgende > 200) volgende = nu - 50;
  for (let k = 0; k < 2 && volgende <= nu; k++) {
    volgende += 50;
    try { team.tik(); } catch (e) { if (++fouten <= 5) log(e.stack || e.message); if (fouten > 200) throw e; }
    if (ids.length) { parentPort.postMessage(['plekken', ids, plek.slice(0, ids.length * 11)]); ids = []; }
  }
}, 10);
