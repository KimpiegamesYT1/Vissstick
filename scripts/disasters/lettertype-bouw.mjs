// Bouwt web/disasters/js/lettertype.js: de contouren van Lilita One (OFL, zie web/disasters/lettertype/OFL.txt)
// als SVG-paden, zodat titels op elke schaal scherp zijn zonder dat de pagina een webfont hoeft te laden
// (de CSP staat geen data:-fonts toe). Gebruik: node scripts/disasters/lettertype-bouw.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const hier = path.dirname(fileURLToPath(import.meta.url));
const wortel = path.join(hier, '..', '..');
const b = fs.readFileSync(path.join(wortel, 'web/disasters/lettertype/LilitaOne-Regular.ttf'));
const u16 = o => b.readUInt16BE(o), i16 = o => b.readInt16BE(o), u32 = o => b.readUInt32BE(o);

const tab = {};
for (let i = 0; i < u16(4); i++) { const o = 12 + i * 16; tab[b.toString('latin1', o, o + 4)] = u32(o + 8); }
const upm = u16(tab.head + 18), locaLang = i16(tab.head + 50), nGlyph = u16(tab.maxp + 4), nHM = u16(tab.hhea + 34);
const asc = i16(tab.hhea + 4), desc = i16(tab.hhea + 6);
const loca = i => locaLang ? u32(tab.loca + i * 4) : u16(tab.loca + i * 2) * 2;

// cmap formaat 4
const cmap = {};
{
  let o = tab.cmap; const n = u16(o + 2); let sub = 0;
  for (let i = 0; i < n; i++) { const pid = u16(o + 4 + i * 8), eid = u16(o + 6 + i * 8); if (pid === 3 && eid === 1) sub = o + u32(o + 8 + i * 8); }
  const sc = u16(sub + 6) / 2, ends = sub + 14, starts = ends + sc * 2 + 2, deltas = starts + sc * 2, ranges = deltas + sc * 2;
  for (let s = 0; s < sc; s++) {
    for (let c = u16(starts + s * 2); c <= u16(ends + s * 2) && c < 0xffff; c++) {
      const ro = u16(ranges + s * 2); let g;
      if (ro === 0) g = (c + i16(deltas + s * 2)) & 0xffff;
      else { g = u16(ranges + s * 2 + ro + (c - u16(starts + s * 2)) * 2); if (g) g = (g + i16(deltas + s * 2)) & 0xffff; }
      cmap[c] = g;
    }
  }
}
const adv = g => u16(tab.hmtx + Math.min(g, nHM - 1) * 4);

// Eenvoudige glyph → pad (quadratische bochten); samengestelde glyphs slaan we over (we gebruiken alleen ASCII).
function pad(g) {
  const s = tab.glyf + loca(g), e = tab.glyf + loca(g + 1);
  if (e <= s) return '';
  const nc = i16(s);
  if (nc < 0) return '';
  const ends = Array.from({ length: nc }, (_, i) => u16(s + 10 + i * 2));
  const np = ends[nc - 1] + 1, il = u16(s + 10 + nc * 2);
  let o = s + 12 + nc * 2 + il;
  const fl = [];
  while (fl.length < np) { const f = b[o++]; fl.push(f); if (f & 8) { let r = b[o++]; while (r--) fl.push(f); } }
  const lees = (kort, zelfde) => {
    const v = []; let x = 0;
    for (let i = 0; i < np; i++) {
      const f = fl[i];
      if (f & kort) { const d = b[o++]; x += f & zelfde ? d : -d; }
      else if (!(f & zelfde)) { x += i16(o); o += 2; }
      v.push(x);
    }
    return v;
  };
  const xs = lees(2, 16), ys = lees(4, 32);
  const f1 = n => +n.toFixed(0);
  let d = '', start = 0;
  for (const end of ends) {
    const p = [];
    for (let i = start; i <= end; i++) p.push({ x: xs[i], y: -ys[i], on: !!(fl[i] & 1) });
    start = end + 1;
    // begin op een oncurve punt (zo nodig een tussenpunt)
    let k = p.findIndex(q => q.on), pts;
    if (k < 0) { const a = p[0], c = p[p.length - 1]; pts = [{ x: (a.x + c.x) / 2, y: (a.y + c.y) / 2, on: true }, ...p]; }
    else pts = [...p.slice(k), ...p.slice(0, k)];
    d += `M${f1(pts[0].x)} ${f1(pts[0].y)}`;
    let i = 1; const n = pts.length;
    const zichtbaar = j => pts[j % n];
    while (i <= n) {
      const q = zichtbaar(i);
      if (q.on) { if (i < n) d += `L${f1(q.x)} ${f1(q.y)}`; i++; }
      else {
        const nx = zichtbaar(i + 1);
        const ex = nx.on ? nx : { x: (q.x + nx.x) / 2, y: (q.y + nx.y) / 2 };
        d += `Q${f1(q.x)} ${f1(q.y)} ${f1(ex.x)} ${f1(ex.y)}`;
        i += nx.on ? 2 : 1;
      }
    }
    d += 'Z';
  }
  return d;
}

const glyphs = {};
for (let c = 32; c < 127; c++) { const g = cmap[c] || 0; glyphs[String.fromCharCode(c)] = [adv(g), pad(g)]; }
const uit = `// Gegenereerd door scripts/disasters/lettertype-bouw.mjs uit Lilita One (SIL OFL 1.1, © Juan Montoreano;
// licentie: web/disasters/lettertype/OFL.txt). Niet met de hand bewerken.
// Per teken: [breedte, SVG-pad] in eenheden van ${upm} per em; y wijst naar beneden, basislijn op y = 0.
export const EM = ${upm}, STIJG = ${asc}, DAAL = ${desc};
export const GLYPHS = ${JSON.stringify(glyphs)};
`;
fs.writeFileSync(path.join(wortel, 'web/disasters/js/lettertype.js'), uit);
console.log('klaar', uit.length, 'bytes; upm', upm, 'asc', asc, 'desc', desc);
