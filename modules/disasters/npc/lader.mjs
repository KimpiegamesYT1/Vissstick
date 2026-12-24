// Loader voor de NPC-worker: de browserbestanden van Disasters in gewoon Node laden, zonder Three.js.
//   /disasters/js/…    → web/disasters/js/…
//   /vendor/three/…    → een lege namaak (alles bestaat, niets doet iets): NPC's hebben geen beeld nodig, en three.js
//                        zelf zou alleen geheugen kosten. De namen komen uit de bestanden zelf (THREE.<naam>), dus een
//                        nieuwe ramp of een nieuw wezen werkt vanzelf.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const WEB = path.resolve(import.meta.dirname, '../../../web');
const NAMAAK = 'npc-namaak:three';

export function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith('/vendor/three/')) return { url: NAMAAK, shortCircuit: true };
  if (specifier.startsWith('/disasters/')) return nextResolve(pathToFileURL(path.join(WEB, specifier)).href, context);
  return nextResolve(specifier, context);
}

export function load(url, context, nextLoad) {
  if (url !== NAMAAK) return nextLoad(url, context);
  const namen = new Set();
  const zoek = dir => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) zoek(p);
      else if (e.name.endsWith('.js')) for (const m of fs.readFileSync(p, 'utf8').matchAll(/\bTHREE\.([A-Za-z_]\w*)/g)) namen.add(m[1]);
    }
  };
  zoek(path.join(WEB, 'disasters/js'));
  const bron = `const niets = new Proxy(function () {}, {
  get: (d, k) => (k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? function* () {} : k === 'prototype' ? d.prototype : niets),
  set: () => true, apply: () => niets, construct: () => niets,
});
${[...namen].map(n => `export const ${n} = niets;`).join('\n')}
export default niets;`;
  return { format: 'module', source: bron, shortCircuit: true };
}
