// Icoontjes van de items: eigen pixelart van 16 x 16 (geen bestanden van Mojang of Hypixel). Zonder Three.js.
// Eén teken per pixel; '.' is doorzichtig. Vormen die vaker voorkomen (fles, emmer) krijgen per item andere kleuren.
import { SOORTEN } from './gegevens.js';

const FLES = ['................', '......kkkk......', '......kbbk......', '......kBBk......', '......kggk......', '......kgwk......', '.....kg..gk.....', '....kg.ww.gk....',
  '...kgLlllllgk...', '...kLlwllllDk...', '...kLwllllDDk...', '...kLlllllDDk...', '...kDllllDDDk...', '....kDDDDDDk....', '.....kkkkkk.....', '................'];
const EMMER = ['................', '................', '...kkkkkkkkkk...', '..kLLLLLLLLLLk..', '..kLlllwwlllDk..', '..kmLLLLLLLLnk..', '..kwmmmmmmmnnk..', '..kwmmmmmmmnnk..',
  '...kwmmmmmnnk...', '...kwmmmmmnnk...', '...kwmmmmmnnk...', '....kwmmmnnk....', '....kwmmmnnk....', '....kkkkkkkk....', '................', '................'];
const BOL = ['................', '................', '.....kkkkkk.....', '....kLLLLllk....', '...kLwwLlllDk...', '..kLwwLlllllDk..', '..kLwLlllllDDk..', '..kLLlllllllDk..',
  '..kLlllllllDDk..', '..kllllllDlDDk..', '..klllllllDDDk..', '...klDllDDDDk...', '....kDDDDDDk....', '.....kkkkkk.....', '................', '................'];
const HELM = ['................', '................', '.....kkkkkk.....', '...kkLLLLllkk...', '..kLLwwLlllllk..', '..kLwLlllllllk..', '.kLLLlllllllDDk.', '.kLLllllllllDDk.',
  '.kLllkkkkkkllDk.', '.kLlk......klDk.', '.kLlk......klDk.', '.kkk........kkk.', '................', '................', '................', '................'];
const BORST = ['................', '..kkk......kkk..', '.kLLlk....klDDk.', '.kLlllkkkklllDk.', '.kLllllllllllDk.', '.kLlkLlllllkDDk.', '..kkkLwlllDkkk..', '....kLwlllDk....',
  '....kLllllDk....', '....kLllllDk....', '....kLllllDk....', '....kLlllDDk....', '....kDDDDDDk....', '.....kkkkkk.....', '................', '................'];
const BROEK = ['................', '...kkkkkkkkkk...', '...kLLLLlllDk...', '...kLwlllllDk...', '...kLwlllllDk...', '...kLlllDllDk...', '...kLllkklllk...', '...kLllkklDDk...',
  '...kLllkklDDk...', '...kLllkklDDk...', '...kLllkklDDk...', '...kLllkklDDk...', '...kDDDkkDDDk...', '...kkkkkkkkkk...', '................', '................'];
const LAARS = ['................', '................', '................', '..kkkk....kkkk..', '..kLlk....kLlk..', '..kLlk....kLlk..', '..kLlk....kLlk..', '..kLlDk...kLlDk.',
  '..kLlDk...kLlDk.', '.kLwllk..kLwllk.', '.kLlllk..kLlllk.', '.kDDDDk..kDDDDk.', '.kkkkkk..kkkkkk.', '................', '................', '................'];
const VEER = ['................', '................', '.w........w.....', 'wwkkkk...wwkkkk.', 'wwkLlk...wwkLlk.', '.wkLlk....wkLlk.', '..kLlk.....kLlk.', '..kLlDk....kLlDk',
  '..kLlDk....kLlDk', '.kLwllk...kLwllk', '.kLlllk...kLlllk', '.kDDDDk...kDDDDk', '.kkkkkk...kkkkkk', '................', '................', '................'];
const FLIP = ['................', '....kkk...kkk...', '....kLk...kLk...', '...kLlk..kLlk...', '...kLlk..kLlk...', '..kkkkkkkkkkkk..', '..kLlllkkLlllk..', '..kLDlDkkLDlDk..',
  '..kLDlDkkLDlDk..', '.kLlDlDkkLlDlDk.', '.kLlDlDkkLlDlDk.', '.kLlDlDkkLlDlDk.', '.kkLkLkkkkLkLkk.', '..k.k.k..k.k.k..', '................', '................'];
const TNT = ['.........oo.....', '........ow......', '.......kk.......', '..kkkkkkkkkkkk..', '..kLlLlLlLlLDk..', '..kLlLlLlLlLDk..', '..kLlLlLlLlLDk..', '..kwwwwwwwwwwk..',
  '..kwkkkwkwkkwk..', '..kwwkwwkkwkwk..', '..kwwwwwwwwwwk..', '..kLlLlLlLlLDk..', '..kLlLlLlLlLDk..', '..kLlLlLlLlLDk..', '..kkkkkkkkkkkk..', '................'];
const ZWAARD = ['.............kkk', '............kwLk', '...........kwLlk', '..........kwLlk.', '.........kwLlk..', '........kwLlk...', '.......kwLlk....', '..kk..kwLlk.....',
  '..kDkkwLlk......', '...kDDLlk.......', '....kDDk........', '...kbkDDk.......', '..kbBk.kDk......', 'kkbBk...kk......', 'kBBk............', 'kkkk............'];
const BOOT = ['................', '................', '................', '................', '.........b......', '........bb......', 'kk.....bb.....kk', 'kLkkkkbbkkkkkkLk',
  'kLllllBblllllDDk', 'kwLLLLLLLLLLLLDk', '.kLllllllllllDk.', '.kDlllllllllDDk.', '..kDDDDDDDDDDk..', '...kkkkkkkkkk...', '................', '................'];
const PAD = ['................', '.......ww.......', '......wwww......', '.....ww..ww.....', '.......ww.......', '......wwww......', '.....ww..ww.....', '................',
  '..kkkkkkkkkkkk..', '.kLLLLLLLLLLLLk.', 'kLlwwllllllwllDk', 'kLllllllllllllDk', 'kDDDDDDDDDDDDDDk', '.kmmkk....kknnk.', '..kk........kk..', '................'];
const VRAAG = ['................', '..kkkkkkkkkkkk..', '.kLLLLLLLLLLLDk.', '.kLllwwwwwlllDk.', '.kLlwwkkkwwllDk.', '.kLlkkk.kwwllDk.'.replace('.kwwl', 'lkwwl'), '.kLlllllwwkllDk.', '.kLllllwwklllDk.',
  '.kLllllwwllllDk.', '.kLllllkkllllDk.', '.kLllllwwllllDk.', '.kLllllwwllllDk.', '.kLllllkkllllDk.', '.kDDDDDDDDDDDDk.', '..kkkkkkkkkkkk..', '................'];

const K = '#15171c';
const p = (L, l, D, rest = {}) => ({ k: K, w: '#ffffff', L, l, D, ...rest });
const fles = (L, l, D) => [FLES, p(L, l, D, { b: '#c79a62', B: '#8d6334', g: '#d3e6ee' })];
const emmer = (L, l, D) => [EMMER, p(L, l, D, { m: '#b9bfc9', n: '#7e8591' })];
const goud = ['#fff09a', '#f7c532', '#b97d14'];
const KUNST = {
  genezing: fles('#ff8a8a', '#e8323c', '#9c1622'), snelheid: fles('#b4f4ff', '#3fc6ec', '#1b7ba6'), sprong: fles('#c8ff9a', '#5fd13a', '#2f8a1e'),
  onzichtbaar: fles('#f2f4fa', '#b3bccd', '#737d92'), vuurvast: fles('#ffd28a', '#f58a1f', '#b04c0c'),
  melk: emmer('#ffffff', '#f3f1ea', '#cfcabb'), waterbak: emmer('#8fc4ff', '#3a7df0', '#1f4fb0'),
  lanceer: [PAD, p('#b6ff9e', '#63d94f', '#2f8f2a', { m: '#8b8f99', n: '#5c606a' })], boot: [BOOT, p('#d7a566', '#a8733a', '#6f4820', { b: '#c79a62', B: '#6f4820', w: '#f0cd97' })],
  parel: [BOL, p('#6fe0cf', '#1d8f83', '#0b4a4c')], sneeuwbal: [BOL, p('#ffffff', '#e3eefb', '#a9bedb')],
  gooitnt: [TNT, p('#ff6a55', '#d8301f', '#9a1a10', { o: '#ffb52e' })], zwaard: [ZWAARD, p('#c3c7cf', '#8f949e', '#5c606a', { b: '#a8733a', B: '#6f4820', w: '#e9ebf0' })],
  veiligheidshelm: [HELM.map((r, i) => (i === 8 ? 'kLLLLLLLLLLLLLDk' : i === 9 ? '.kkkkkkkkkkkkkk.' : i > 9 ? '................' : i === 5 ? '..kLwLlkwwkllk..' : i === 6 ? '.kLLLllkwwkllDk.' : i === 7 ? '.kLLlllkkkkllDk.' : r)), p('#fff27a', '#ffd21a', '#c98d00', { w: '#fffbe0' })],
  veerlaarzen: [VEER, p('#f4f8ff', '#b9cbe6', '#7890b8')], flippers: [FLIP, p('#8fd4ff', '#2a8be0', '#14549c')],
  goudhelm: [HELM, p(...goud)], goudborst: [BORST, p(...goud)], goudbroek: [BROEK, p(...goud)], goudlaarzen: [LAARS, p(...goud)],
  willekeurig: [VRAAG, p('#d7a6ff', '#8f45d6', '#5a2496')],
};

/** Alle pixels van één icoon: teken(x, y, '#rrggbb'). */
export function pixels(soort, teken) {
  const [rijen, kleuren] = KUNST[soort] || KUNST.willekeurig;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const k = kleuren[rijen[y]?.[x]]; if (k) teken(x, y, k); }
}
/** Canvas met alle iconen naast elkaar (volgorde: SOORTEN), voor de wereld en de hotbar. */
export function icoonBlad() {
  const cv = document.createElement('canvas');
  cv.width = 16 * SOORTEN.length; cv.height = 16;
  const g = cv.getContext('2d');
  SOORTEN.forEach((s, i) => pixels(s, (x, y, k) => { g.fillStyle = k; g.fillRect(i * 16 + x, y, 1, 1); }));
  return cv;
}
export { KUNST };
