// Loader-hooks voor de Disasters-tests (module.register): vertaalt de absolute imports van de browser naar bestanden.
//   /vendor/three/three.module.js     → het pakket 'three' (uit node_modules)
//   /vendor/three/addons/<pad>        → three/addons/<pad>
//   /disasters/js/…                   → web/disasters/js/…
// data.blokkeerThree = true: elke import van three (ook indirect) is een fout; voor de controle dat een server-deel
// zonder Three.js laadt.
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const WEB = path.resolve(import.meta.dirname, '../../../web');
let blokkeer = false;

export function initialize(data) { blokkeer = !!data?.blokkeerThree; }

export function resolve(specifier, context, nextResolve) {
  let s = specifier;
  if (s.startsWith('/vendor/three/addons/')) s = 'three/addons/' + s.slice('/vendor/three/addons/'.length);
  else if (s.startsWith('/vendor/three/')) s = 'three';
  else if (s.startsWith('/disasters/')) return nextResolve(pathToFileURL(path.join(WEB, s)).href, context);
  if (blokkeer && (s === 'three' || s.startsWith('three/'))) throw new Error(`server-deel importeert Three.js (${specifier}, vanuit ${context.parentURL || '?'})`);
  // three wordt altijd vanaf de repo gezocht (ook als de vraag uit web/ of een tijdelijke map komt).
  if (s === 'three' || s.startsWith('three/')) return nextResolve(s, { ...context, parentURL: import.meta.url });
  return nextResolve(s, context);
}
