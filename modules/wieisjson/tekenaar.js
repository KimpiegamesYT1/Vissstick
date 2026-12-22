/**
 * Wie is JSON - SVG naar WebP in een apart, tijdelijk proces.
 *
 * Een bord is tot 8000 x 5000 pixels. Renderen in de bot zelf liet het geheugen van de bot na een paar rondes op ruim
 * 1,3 GB staan: librsvg vraagt honderden MB's in kleine stukjes en de allocator (glibc) geeft die daarna niet terug aan
 * het systeem. Een apart proces geeft bij het afsluiten alles terug. Het start bij de eerste afbeelding van een ronde
 * en stopt zodra het RUST_MS niets te doen heeft. Lukt het aparte proces niet, dan tekent de bot zelf (zoals vroeger).
 */

'use strict';

const { fork } = require('child_process');
const sharp = require('sharp');

const RUST_MS = 5000;
const MAX_MS = 60000;   // langer mag één afbeelding niet duren: dan zit het proces vast

function teken({ svg, density, quality }) {
  return sharp(Buffer.from(svg), { density, limitInputPixels: false })
    .webp({ quality, alphaQuality: 90, effort: 2 })
    .toBuffer();
}

let kind = null;        // { proces, taken: Map<nr, { taak, resolve, reject, timer }>, rust }
let taakNr = 0;

function startKind() {
  // execArgv leeg: --inspect en dergelijke van de bot horen niet bij dit proces
  const proces = fork(__filename, [], { serialization: 'advanced', execArgv: [], stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  const k = { proces, taken: new Map(), rust: null };
  let weg = false;
  const gestopt = () => {
    if (weg) return;
    weg = true;
    clearTimeout(k.rust);
    if (kind === k) kind = null;
    for (const t of k.taken.values()) {
      clearTimeout(t.timer);
      teken(t.taak).then(t.resolve, t.reject);
    }
    k.taken.clear();
  };
  proces.on('message', ({ nr, body, fout }) => {
    const t = k.taken.get(nr);
    if (!t) return;
    k.taken.delete(nr);
    clearTimeout(t.timer);
    if (fout) t.reject(new Error(fout));
    else t.resolve(Buffer.from(body.buffer, body.byteOffset, body.byteLength));
    if (!k.taken.size) {
      k.rust = setTimeout(() => { if (kind === k) kind = null; proces.kill(); }, RUST_MS);
      k.rust.unref();
    }
  });
  proces.on('error', error => { console.error('[WIEISJSON] Tekenproces:', error.message); gestopt(); });
  proces.on('exit', gestopt);
  // Het tekenproces mag de bot nooit openhouden
  proces.unref();
  proces.channel?.unref();
  return k;
}

/** Tekent een SVG en geeft de WebP als Buffer. */
function rasterize(svg, density, quality) {
  const taak = { svg, density, quality };
  return new Promise((resolve, reject) => {
    try {
      if (!kind) kind = startKind();
    } catch (error) {
      console.error('[WIEISJSON] Tekenproces start niet:', error.message);
      teken(taak).then(resolve, reject);
      return;
    }
    const k = kind;
    const nr = ++taakNr;
    clearTimeout(k.rust);
    const timer = setTimeout(() => {
      k.taken.delete(nr);
      reject(new Error('tekenen duurde te lang'));
      if (kind === k) kind = null;
      k.proces.kill('SIGKILL');
    }, MAX_MS);
    k.taken.set(nr, { taak, resolve, reject, timer });
    // Mislukt het versturen, dan stopt het proces ook: 'exit' tekent de openstaande taken alsnog in de bot
    k.proces.send({ nr, ...taak }, error => { if (error) k.proces.kill('SIGKILL'); });
  });
}

if (require.main === module) {
  process.on('message', async ({ nr, ...taak }) => {
    let antwoord;
    try { antwoord = { nr, body: await teken(taak) }; } catch (error) { antwoord = { nr, fout: error.message }; }
    if (process.connected) process.send(antwoord);
  });
  // De bot is weg: dit proces ook
  process.on('disconnect', () => process.exit(0));
}

module.exports = { rasterize };
