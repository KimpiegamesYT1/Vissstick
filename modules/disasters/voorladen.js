/**
 * Disasters: snel laden. Maakt van disasters.html een pagina die
 *  - in de importmap elke module naar `…?v=<versie>` wijst (ook de relatieve imports tussen modules en three.js), zodat de
 *    browser ze een jaar mag bewaren en er nooit oude en nieuwe modules door elkaar kunnen komen: een update geeft alle
 *    modules tegelijk een nieuwe URL;
 *  - met <link rel="modulepreload"> alle modules die de pagina nodig heeft meteen tegelijk ophaalt, in plaats van ze pas
 *    te ontdekken nadat de module die ze importeert binnen is (een waterval van een paar lagen diep).
 * Wordt één keer bij het starten van de webserver berekend (api/casinoWeb.js).
 */
const fs = require('fs');
const path = require('path');

const IMPORT = /(?:^|[;\n])\s*(?:import|export)\s[^'"()]*?from\s*['"]([^'"\n]+)['"]|(?:^|[;\n])\s*import\s*['"]([^'"\n]+)['"]|\bimport\(\s*['"]([^'"\n]+)['"]\s*\)/g;
const IMPORTMAP = /<script\s+type=["']importmap["']>[\s\S]*?<\/script>/i;

function jsUrls(dir, url, uit = new Map()) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) jsUrls(p, `${url}${e.name}/`, uit);
    else if (e.name.endsWith('.js')) uit.set(url + e.name, p);
  }
  return uit;
}

/** Alle modules die `code` (op adres `basis`) direct of indirect importeert, in de volgorde van ontdekken. */
function moduleGraaf(code, basis, bestanden) {
  const gezien = new Set();
  const rij = [[code, basis]];
  while (rij.length) {
    const [bron, van] = rij.shift();
    for (const m of bron.matchAll(IMPORT)) {
      const naam = m[1] || m[2] || m[3];
      let url;
      if (naam === 'three') url = '/vendor/three/three.module.js';
      else if (naam.startsWith('three/addons/')) url = `/vendor/three/addons/${naam.slice('three/addons/'.length)}`;
      else if (naam.startsWith('/') || naam.startsWith('.')) url = new URL(naam, `http://x${van}`).pathname;
      else continue;
      if (gezien.has(url) || !bestanden.has(url)) continue;
      gezien.add(url);
      try { rij.push([fs.readFileSync(bestanden.get(url), 'utf8'), url]); } catch { /* ontbreekt: de browser meldt het */ }
    }
  }
  return [...gezien];
}

/**
 * @param {string} html  disasters.html
 * @param {object} o
 * @param {string} o.versie         versie van de Disasters-bestanden (versie.js)
 * @param {string} o.jsDir          web/disasters/js
 * @param {Record<string,string>} o.vendor  naam onder /vendor/three/ -> bestand
 * @param {string} o.vendorVersie   versie van three.js
 */
function voorladen(html, { versie, jsDir, vendor, vendorVersie }) {
  if (!IMPORTMAP.test(html)) return html;
  const bestanden = jsUrls(jsDir, '/disasters/js/');
  for (const [naam, bestand] of Object.entries(vendor)) bestanden.set(`/vendor/three/${naam}`, bestand);
  const metVersie = url => `${url}?v=${encodeURIComponent(url.startsWith('/vendor/') ? vendorVersie : versie)}`;
  const imports = {};
  for (const url of bestanden.keys()) {
    imports[url] = metVersie(url);
    if (url.startsWith('/vendor/three/addons/')) imports[`three/addons/${url.slice('/vendor/three/addons/'.length)}`] = metVersie(url);
  }
  imports.three = metVersie('/vendor/three/three.module.js');
  const preload = moduleGraaf(html, '/disasters', bestanden)
    .map(url => `<link rel="modulepreload" href="${metVersie(url)}">`).join('\n');
  // De preloads moeten na de importmap staan: anders negeert de browser de importmap.
  return html.replace(IMPORTMAP, () => `<script type="importmap">\n${JSON.stringify({ imports })}\n</script>\n${preload}`);
}

module.exports = { voorladen, moduleGraaf };
