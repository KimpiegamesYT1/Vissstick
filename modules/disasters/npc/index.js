/**
 * Disasters: NPC's (docs/disasters/npcs.md), het deel in het proces van de bot. Een NPC is een speler zonder browser: zijn
 * lijf en brein draaien in één aparte worker voor alle NPC's samen, zodat de bot en de rampen er nooit op wachten. De
 * worker bestaat alleen zolang er NPC's in de lobby staan.
 *
 * startNpcs(naar) geeft { stand, alle, naar, blokken, plekken, stop }: wat de lobby naar de NPC's stuurt, zoals naar een browser.
 * naar = { klaar(ronde), positie(id, buf), bericht(id, obj), herstel(), fout(tekst) }: wat er terugkomt.
 */
const path = require('path');
const { Worker } = require('worker_threads');

const NAMEN = ['Bram', 'Sanne', 'Daan', 'Lotte', 'Thijs', 'Fenna', 'Jesse', 'Noor', 'Ruben', 'Isa', 'Timo', 'Femke', 'Lars', 'Yara', 'Joris', 'Mila',
  'Stijn', 'Roos', 'Koen', 'Saar', 'Niels', 'Evi', 'Gijs', 'Puck', 'Jelle', 'Liv', 'Mees', 'Tess', 'Floor', 'Teun', 'Wout', 'Jip'];

/** n verschillende namen die nog niet in gebruik zijn. */
function kiesNamen(n, bezet = new Set(), random = Math.random) {
  const vrij = NAMEN.filter(x => !bezet.has(x)), uit = [];
  while (uit.length < n && vrij.length) uit.push(vrij.splice(Math.floor(random() * vrij.length), 1)[0]);
  for (let k = 2; uit.length < n; k++) { const x = `Speler ${k}`; if (!bezet.has(x)) uit.push(x); }
  return uit;
}

function startNpcs(naar, { log = () => {} } = {}) {
  const w = new Worker(path.join(__dirname, 'werker.mjs'), { execArgv: [], resourceLimits: { maxOldGenerationSizeMb: 192 } });
  let weg = false;
  const stuur = (soort, a, b) => { if (!weg) w.postMessage([soort, a, b]); };
  const kapot = tekst => { if (weg) return; weg = true; log(`NPC-worker gestopt: ${tekst}`); w.terminate().catch(() => {}); naar.fout(tekst); };
  w.on('message', ([soort, a, b]) => {
    if (weg) return;
    if (soort === 'plekken') { for (let k = 0; k < a.length; k++) naar.positie(a[k], b.subarray(k * 11, k * 11 + 11)); }
    else if (soort === 'bericht') naar.bericht(a, b);
    else if (soort === 'klaar') naar.klaar(a);
    else if (soort === 'herstel') naar.herstel();
    else if (soort === 'log') log(a);
  });
  w.on('error', e => kapot(e.stack || e.message));
  w.on('exit', code => kapot(`exit ${code}`));
  w.unref();   // houdt de bot niet open bij het afsluiten
  return {
    stand: o => stuur('stand', o),
    alle: o => stuur('alle', o),
    naar: (id, o) => stuur('naar', id, o),
    blokken: buf => stuur('blokken', new Uint8Array(buf)),   // een kopie: de browsers krijgen hetzelfde bericht
    plekken: l => stuur('plekken', l),
    stop() { if (weg) return; weg = true; w.terminate().catch(() => {}); },
  };
}

module.exports = { startNpcs, kiesNamen, NAMEN };
