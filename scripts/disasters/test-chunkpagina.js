// Test: de chunkpagina's (web/disasters/js/chunkpagina.js): vakken overlappen nooit, vrije ruimte klopt, en na veel
// wijzigingen en herbouwen staat voor elke chunk precies hetzelfde in de buffers als bij een wereld die vers gebouwd is.
//   node scripts/disasters/test-chunkpagina.js
const { register } = require('node:module');
const { pathToFileURL } = require('node:url');
const path = require('path');
const zlib = require('zlib');
const fs = require('fs');

let ok = 0, fout = 0;
const check = (naam, v, extra = '') => { if (v) { ok++; return; } fout++; console.log(`FOUT ${naam}${extra ? ` (${extra})` : ''}`); };

register('./test/loader.mjs', { parentURL: pathToFileURL(__filename), data: {} });
(async () => {
  await import('./test/nep.mjs');   // nep-DOM (canvas voor de atlas)
  const { VoxelWorld } = await import(pathToFileURL(path.join(__dirname, '../../web/disasters/js/world.js')));
  const { extraBlokken } = await import(pathToFileURL(path.join(__dirname, '../../web/disasters/js/map.js')));
  const lees = naam => {
    const raw = zlib.gunzipSync(fs.readFileSync(path.join(__dirname, `../../web/disasters/maps/${naam}.vdm`)));
    const len = raw.readUInt32LE(4), header = JSON.parse(raw.subarray(8, 8 + len));
    const blocks = new Uint16Array((raw.length - 8 - len) / 2);
    for (let i = 0; i < blocks.length; i++) blocks[i] = raw.readUInt16LE(8 + len + i * 2);
    extraBlokken(header);
    return { header, blocks };
  };
  let zaad = 3;
  const rnd = () => { zaad = zaad + 0x6D2B79F5 | 0; let t = Math.imul(zaad ^ zaad >>> 15, 1 | zaad); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

  // Alles van de buffers van één wereld: 'soort chunk' -> hoeken en indexen (los van de plek in de pagina).
  const inhoud = w => {
    const uit = new Map();
    for (const [naam, soort] of Object.entries(w.soorten)) for (const p of soort.paginas) {
      const a = p.geometry.attributes, ix = p.geometry.index.array;
      for (const [key, v] of p.vakken) {
        const delen = Object.values(a).map(b => Buffer.from(b.array.slice(v.begin * b.itemSize, (v.begin + v.n) * b.itemSize).buffer));
        const idx = Buffer.from(Uint32Array.from(ix.subarray(v.begin * 1.5, v.begin * 1.5 + v.ni), q => q - v.begin).buffer);
        uit.set(`${naam} ${key}`, Buffer.concat([...delen, idx]));
      }
    }
    return uit;
  };
  // Vakken en vrije stukken van elke pagina samen: aaneengesloten van 0 tot het eind, zonder overlap.
  const sluitend = w => {
    for (const soort of Object.values(w.soorten)) for (const p of soort.paginas) {
      const st = [...p.vrij, ...[...p.vakken.values()].map(v => [v.begin, v.begin + v.cap])].sort((a, b) => a[0] - b[0]);
      let eind = 0;
      for (const [a, b] of st) { if (a !== eind || b <= a) return `gat of overlap bij ${a} (verwacht ${eind})`; eind = b; }
      if (eind !== p.cap) return `eindigt op ${eind} van ${p.cap}`;
      for (const v of p.vakken.values()) if (v.n > v.cap) return 'vak te klein';
    }
    return '';
  };

  const w = new VoxelWorld(lees('gondola'));
  w.update();
  check('na het bouwen sluiten de vakken aan', !sluitend(w), sluitend(w));
  const water = w.info.findIndex(b => b.water), aantal = w.info.length, [sx, sy, sz] = w.size;
  for (let k = 0; k < 40; k++) {
    const lijst = [], x = rnd() * sx | 0, y = rnd() * sy | 0, z = rnd() * sz | 0, r = 3 + (rnd() * 6 | 0);
    for (let i = 0; i < r; i++) for (let j = 0; j < r; j++) for (let l = 0; l < r; l++)
      lijst.push([x + i, y + j, z + l, k % 4 === 0 ? water : k % 4 === 1 ? 0 : rnd() < 0.4 ? 0 : rnd() * aantal | 0]);
    w.applyChanges(lijst, { settle: 0 });
    for (const d of w.dirty.values()) d.first = d.last = -1e9;
    w.update();
    const s = sluitend(w);
    if (s) { check(`wijziging ${k}: vakken sluiten aan`, false, s); break; }
  }
  check('vakken sluiten aan na 40 wijzigingen', !sluitend(w), sluitend(w));

  const vers = new VoxelWorld({ header: lees('gondola').header, blocks: w.blocks.slice() });
  vers.update();
  const a = inhoud(w), b = inhoud(vers);
  let anders = 0;
  for (const key of new Set([...a.keys(), ...b.keys()])) if (!a.get(key) || !b.get(key) || !a.get(key).equals(b.get(key))) anders++;
  check('herbouwde wereld = vers gebouwde wereld', anders === 0 && a.size > 100, `${anders} van ${b.size} stukken anders`);

  const driehoeken = w.stats().triangles;
  check('weinig tekenopdrachten', w.stats().meshes < 40, `${w.stats().meshes} pagina's voor ${driehoeken} driehoeken`);
  w.dispose();
  check('na dispose is alles weg', w.group.children.length === 0 && Object.values(w.soorten).every(s => !s.paginas.length));

  console.log(fout ? `\n${fout} fout(en)` : `alles goed (${ok} controles)`);
  process.exit(fout ? 1 : 0);
})();
