/**
 * Versie van Disasters: één korte hash van alle bestanden die de browser en server samen gebruiken
 * (disasters.html, js-modules, maps/previews, geluiden en de servermodules). De server zet die in elke toestand en in
 * een <meta name="disasters-versie"> in de pagina. Een open tabblad dat na een update nog oude modules in het
 * geheugen heeft, ziet het verschil en kan veilig herladen (zie js/net.js en disasters.html). Dezelfde versie staat
 * in de URL (?v=) van maps, previews en geluiden, zodat die lang gecachet mogen worden.
 *
 * Eén keer per proces berekend (bij het starten): daarna verandert de versie niet meer, ook al wordt er
 * tijdens het draaien iets aan een bestand aangeraakt. Een herstart na een update geeft een nieuwe versie.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const REPO = path.join(__dirname, '..', '..');
const MAP_DIR = path.join(REPO, 'web', 'disasters', 'maps');
const AUDIO_DIR = path.join(REPO, 'web', 'disasters', 'audio');

let versie = null;

function jsBestanden(dir, uit) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) jsBestanden(p, uit);
    else if (/\.(js|mjs|cjs)$/.test(e.name)) uit.push(p);
  }
}

function berekenVersie() {
  if (versie) return versie;
  const bestanden = [path.join(REPO, 'web', 'disasters.html')];
  for (const e of fs.readdirSync(MAP_DIR, { withFileTypes: true })) {
    if (e.isFile() && /\.(vdm|webp)$/.test(e.name)) bestanden.push(path.join(MAP_DIR, e.name));
  }
  try {
    for (const e of fs.readdirSync(AUDIO_DIR, { withFileTypes: true })) {
      if (e.isFile() && e.name.endsWith('.ogg')) bestanden.push(path.join(AUDIO_DIR, e.name));
    }
  } catch { /* map met geluiden ontbreekt: geen probleem */ }
  jsBestanden(path.join(REPO, 'web', 'disasters', 'js'), bestanden);
  jsBestanden(path.join(REPO, 'modules', 'disasters'), bestanden);
  // Vaste volgorde (padnamen), zodat de hash alleen van de inhoud afhangt.
  const relatief = [...new Set(bestanden.map(p => path.relative(REPO, p).split(path.sep).join('/')))].sort();
  const h = crypto.createHash('sha1');
  for (const rel of relatief) {
    let data;
    try { data = fs.readFileSync(path.join(REPO, rel)); } catch { continue; }
    h.update(rel); h.update('\0'); h.update(String(data.length)); h.update('\0'); h.update(data);
  }
  versie = h.digest('hex').slice(0, 12);
  return versie;
}

module.exports = { berekenVersie };
