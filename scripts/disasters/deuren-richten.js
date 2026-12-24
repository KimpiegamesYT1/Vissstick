// Zet de deuren in bestaande kaarten goed (modules/disasters/world/deuren.js), zonder de bronwereld.
//   node scripts/disasters/deuren-richten.js [id ...] [--droogloop] [--map <map>]      (zonder id: alle kaarten)
const fs = require('fs');
const path = require('path');
const { decodeMap, encodeMap } = require('../../modules/disasters/world/mapFormat');
const { richtDeuren } = require('../../modules/disasters/world/deuren');

const args = process.argv.slice(2), m = args.indexOf('--map');
const MAPS = m >= 0 ? path.resolve(args.splice(m, 2)[1]) : path.join(__dirname, '../../web/disasters/maps');
const droog = args.includes('--droogloop'), gevraagd = args.filter(a => !a.startsWith('--'));

(async () => {
  const { collisionTable } = await import('../../web/disasters/js/player.js');
  const ids = gevraagd.length ? gevraagd : fs.readdirSync(MAPS).filter(n => n.endsWith('.vdm')).map(n => n.slice(0, -4));
  for (const id of ids) {
    const bestand = path.join(MAPS, `${id}.vdm`), kaart = decodeMap(fs.readFileSync(bestand)), voor = Uint16Array.from(kaart.blocks);
    const { gangen, ...tel } = richtDeuren(kaart, collisionTable(kaart.header));
    const anders = kaart.blocks.reduce((n, b, i) => n + (b !== voor[i]), 0);
    if (!droog && anders) fs.writeFileSync(bestand, encodeMap(kaart.header, kaart.blocks));
    console.log(id, JSON.stringify({ ...tel, blokkenAnders: anders }), gangen.map(g => g.join(' ')).join(' ; '));
  }
})().catch(e => { console.error(e.message); process.exit(1); });
