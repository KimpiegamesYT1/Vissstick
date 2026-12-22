// Web Worker van de geluidsengine: rekent geluiden uit buiten de hoofddraad, zodat het spel niet hapert.
// Vraag: { nr, naam, variant } → antwoord: { nr, kanalen: [Float32Array, …] } of { nr, fout }.
import { bouw } from './bouw.js';

onmessage = e => {
  const { nr, naam, variant } = e.data;
  try {
    const kanalen = bouw(naam, variant);
    postMessage({ nr, kanalen }, kanalen.map(k => k.buffer));
  } catch (fout) { postMessage({ nr, fout: String(fout?.message || fout) }); }
};
