// Kind-proces (met BLOKKEER_THREE=1, zie registreer.mjs): elk server-deel in web/disasters/js/rampen/server/ laadt zonder
// Three.js (ook indirect niet) en heeft `export const id` (= de bestandsnaam) en `export function maakServer`.
// Draai: BLOKKEER_THREE=1 node --import ./registreer.mjs zonderthree.mjs
import fs from 'node:fs';
import path from 'node:path';
const DIR = path.resolve(import.meta.dirname, '../../../web/disasters/js/rampen/server');
const checks = [];
const check = (naam, ok, uitleg = '') => checks.push([naam, !!ok, ok ? '' : String(uitleg)]);

const bestanden = fs.existsSync(DIR) ? fs.readdirSync(DIR).filter(n => n.endsWith('.js')).sort() : [];
check('er zijn server-delen', bestanden.length > 0, 'geen bestanden in rampen/server/');
const ids = new Map();
for (const f of bestanden) {
  const naam = f.slice(0, -3);
  let m = null;
  try { m = await import(`/disasters/js/rampen/server/${f}`); } catch (e) { check(`${naam}: laadt zonder Three.js`, false, e.message); continue; }
  check(`${naam}: laadt zonder Three.js`, true);
  check(`${naam}: export id = '${naam}'`, m.id === naam, `id is ${JSON.stringify(m.id)}`);
  check(`${naam}: export maakServer`, typeof m.maakServer === 'function', 'ontbreekt');
  if (typeof m.maakServer === 'function') {
    let s = null, fout = null;
    try { s = m.maakServer(); } catch (e) { fout = e; }
    check(`${naam}: maakServer() zonder opties werkt`, !fout, fout?.message);
    if (s) {
      check(`${naam}: server-deel heeft start en tick`, typeof s.start === 'function' && typeof s.tick === 'function', `heeft: ${Object.keys(s)}`);
    }
  }
  if (ids.has(m.id)) check(`${naam}: id is uniek`, false, `ook in ${ids.get(m.id)}`);
  ids.set(m.id, f);
}
console.log(JSON.stringify({ checks }));
process.exit(0);
