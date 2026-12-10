// Kind-proces: past de browser-delen bij de server-delen en bij disasters.html.
//   - elke ramp in rampen/*.js heeft een geldig ramp-object (id = bestandsnaam, naam, tekst, kleur, start/tick);
//   - heeft de ramp een bestand in rampen/server/, dan heeft het browser-deel `server:`, en andersom;
//   - elke ramp is geïmporteerd en geregistreerd in disasters.html.
import fs from 'node:fs';
import path from 'node:path';
import { BROWSER_RAMPEN, BROWSER_FOUTEN, serverBestanden, vangMeldingen } from './nep.mjs';
vangMeldingen();
const REPO = path.resolve(import.meta.dirname, '../../..');
const checks = [];
const check = (naam, ok, uitleg = '') => checks.push([naam, !!ok, ok ? '' : String(uitleg)]);
const html = fs.readFileSync(path.join(REPO, 'web/disasters.html'), 'utf8');
const geregistreerd = new Set([...html.matchAll(/rampen\.register\((\w+)\(/g)].map(m => m[1]));
const KLEUREN = ['wit', 'grijs', 'rood', 'oranje', 'geel', 'groen', 'blauw', 'paars', 'cyaan'];
const server = new Set(serverBestanden());

for (const { bestand, fout } of BROWSER_FOUTEN) check(`${bestand}: browser-deel laadt`, false, fout);
const ids = new Set();
for (const r of BROWSER_RAMPEN) {
  const d = r.maak();
  const n = r.bestand;
  check(`${n}: id = bestandsnaam`, d.id === n, `id is '${d.id}'`);
  check(`${n}: id is uniek`, !ids.has(d.id), 'komt dubbel voor');
  ids.add(d.id);
  check(`${n}: naam en tekst`, typeof d.naam === 'string' && d.naam && typeof d.tekst === 'string', 'naam/tekst ontbreekt');
  check(`${n}: kleur is een HUD-kleur`, KLEUREN.includes(d.kleur), `kleur ${JSON.stringify(d.kleur)}`);
  check(`${n}: start en tick`, typeof d.start === 'function' && typeof d.tick === 'function', 'start/tick ontbreekt');
  check(`${n}: geregistreerd in disasters.html`, geregistreerd.has(r.maak.name) && html.includes(`/disasters/js/rampen/${n}.js`), `rampen.register(${r.maak.name}()) of de import ontbreekt`);
  if (server.has(n)) check(`${n}: browser-deel heeft server:`, !!d.server, `rampen/server/${n}.js bestaat, maar de ramp heeft geen server: maakServer(…)`);
  else check(`${n}: server: hoort bij een server-deel`, !d.server, `ramp heeft server:, maar rampen/server/${n}.js bestaat niet`);
  if (d.server) check(`${n}: server heeft start en tick`, typeof d.server.start === 'function' && typeof d.server.tick === 'function', `heeft: ${Object.keys(d.server)}`);
}
for (const f of server) check(`${f}: server-deel heeft een browser-ramp`, ids.has(f), `geen rampen/${f}.js met een ramp`);
const voorbij = [...geregistreerd].filter(f => !BROWSER_RAMPEN.some(r => r.maak.name === f));
check('disasters.html registreert alleen bestaande rampen', !voorbij.length, `onbekend: ${voorbij}`);
console.log(JSON.stringify({ checks }));
process.exit(0);
