// Zet elke deur in de stand die bij zijn plek past. Deuren botsen niet, dus dit gaat alleen over hoe het eruitziet.
// Bouwers gebruiken deuren vooral als paneel tegen een muur, als stoelrug of zijwaarts tegen de post van een doorgang.
// Zo'n deur hoort dicht: het paneel ligt dan plat aan de achterkant van zijn blok. Alleen een deur die echt dwars in een
// looppad staat gaat open, tegen de deurpost. Een deur sluit dus nooit een looppad af.
// Vormen (web/disasters/js/siervormen.js): deur:<richting>:<l|r> is open, met :dicht erachter is hij dicht.
//
// Aangeroepen door convert.js en aanvullen.js, en los door deuren-richten.js. Nog een keer draaien verandert niets.

const { blockIndex } = require('./mapFormat');

const VOOR = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
const STANDAARD = 'n:l';   // staat zo in de wereld als de richting ontbreekt
const HOOG = 1.8;

// botsing: collisionTable(header) uit web/disasters/js/player.js. Geeft { open, dicht, hersteld, gangen } terug.
function richtDeuren({ header, blocks }, botsing) {
  const { size, palette } = header, [sx, sy, sz] = size;
  const binnen = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < sx && y < sy && z < sz;
  const nr = (x, y, z) => (binnen(x, y, z) ? blocks[blockIndex(size, x, y, z)] : 0);
  const helft = (x, y, z) => { const p = palette[nr(x, y, z)]; return p[2].startsWith('deur') ? p[3] : null; };   // deur_onder, deur_boven of null
  const stand = (x, y, z) => palette[nr(x, y, z)][2].split(':').slice(1, 3).join(':');

  // Kan een speler midden in deze kolom staan, op de vloer van de deur of hooguit een blok hoger? Hoogte, of -1.
  const raakt = (x, y, z, laag, hoog) => {
    for (let k = Math.floor(laag); k < Math.ceil(hoog); k++) {
      for (const b of botsing[nr(x, y + k, z)].boxes) if (b[0] < 0.8 && b[3] > 0.2 && b[2] < 0.8 && b[5] > 0.2 && b[1] + k < hoog && b[4] + k > laag) return true;
    }
    return false;
  };
  const vrij = (x, y, z) => { for (const h of [0, 0.5, 1]) if (!raakt(x, y, z, h + 0.01, h + HOOG)) return h; return -1; };

  const nieuw = new Map(), index = new Map(palette.map((p, i) => [p.join('|'), i]));
  const zet = (x, y, z, vorm) => {
    const [materiaal, kleur, , tex] = palette[nr(x, y, z)], p = [materiaal, kleur, vorm, tex], sleutel = p.join('|');
    if (!index.has(sleutel)) index.set(sleutel, palette.push(p) - 1);
    nieuw.set(blockIndex(size, x, y, z), index.get(sleutel));
  };

  const tel = { open: 0, dicht: 0, hersteld: 0, gangen: [] };
  for (let y = 0; y < sy; y++) for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
    const deel = helft(x, y, z);
    if (!deel || (deel === 'deur_boven' && helft(x, y - 1, z) === 'deur_onder')) continue;   // de bovenste helft gaat met de onderste mee
    const heel = deel === 'deur_onder' && helft(x, y + 1, z) === 'deur_boven';
    let s = stand(x, y, z);
    if (heel && s !== stand(x, y + 1, z)) { tel.hersteld++; if (s === STANDAARD) s = stand(x, y + 1, z); }
    let [kant, scharnier] = s.split(':');

    const [vx, vz] = VOOR[kant], voor = vrij(x + vx, y, z + vz), achter = vrij(x - vx, y, z - vz);
    // Zijwaarts langs de deuren ernaast: staat er aan het eind een muur? Links gezien in de kijkrichting van de deur.
    const post = teken => {
      let i = 1;
      while (helft(x + vz * teken * i, y, z - vx * teken * i)) i++;
      return { muur: vrij(x + vz * teken * i, y, z - vx * teken * i) < 0, stap: i };
    };
    const links = post(1), rechts = post(-1), muren = links.muur + rechts.muur;
    // Een doorgang: voor en achter vrij, tussen twee posten. Met maar één post moet de vloer gelijk doorlopen,
    // anders is het de rug van een bank of stoel.
    const gang = heel && voor >= 0 && achter >= 0 && (muren === 2 || (muren === 1 && voor === 0 && achter === 0));
    if (gang && muren && links.stap !== rechts.stap) {   // dubbele deur: open naar de dichtstbijzijnde post
      const l = links.muur ? links.stap : Infinity, r = rechts.muur ? rechts.stap : Infinity;
      scharnier = l < r ? 'l' : 'r';
    } else if (gang && muren === 1) scharnier = links.muur ? 'l' : 'r';
    const vorm = `deur:${kant}:${scharnier}${gang ? '' : ':dicht'}`;
    zet(x, y, z, vorm);
    if (heel) zet(x, y + 1, z, vorm);
    tel[gang ? 'open' : 'dicht']++;
    if (gang) tel.gangen.push([x, y, z, vorm]);
  }
  for (const [i, b] of nieuw) blocks[i] = b;
  return tel;
}

module.exports = { richtDeuren };
