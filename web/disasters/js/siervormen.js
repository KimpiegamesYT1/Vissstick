// Vormen en steun van sierblokken (deuren, fakkels, borden, rails enzovoort). Sierblokken hebben materiaal 'sier…'
// (niet vast): geen botsing, houden geen regen tegen en tellen voor rampen als planten. Maten in 1/16 blok,
// opgegeven alsof het blok naar het noorden kijkt (dan zit het aan de zuidkant vast), zie shapes.js.

const TEGEN = { n: [0, 0, 1], s: [0, 0, -1], e: [-1, 0, 0], w: [1, 0, 0] };   // blok achter iets dat aan de muur hangt
const ONDER = [0, -1, 0], BOVEN = [0, 1, 0];

export function sierBoxes(shape, rotate) {
  const [kind, a, b, c] = shape.split(':');
  const r = (lijst, dir) => lijst.map(x => rotate(x, dir));
  switch (kind) {
    // a = richting, b = scharnier l/r. Zonder c is hij open (tegen de scharnierkant), met c = 'dicht' ligt hij plat aan de
    // achterkant. Welke het is bepaalt modules/disasters/world/deuren.js: in een looppad staat een deur altijd open.
    case 'deur': return r([c === 'dicht' ? [0, 0, 13, 16, 16, 16] : b === 'r' ? [13, 0, 0, 16, 16, 16] : [0, 0, 0, 3, 16, 16]], a);
    case 'poort': return r([[0, 4, 7, 2, 16, 9], [14, 4, 7, 16, 16, 9], [0, 6, 1, 2, 9, 7], [0, 12, 1, 2, 15, 7], [0, 6, 1, 2, 15, 3],
      [14, 6, 1, 16, 9, 7], [14, 12, 1, 16, 15, 7], [14, 6, 1, 16, 15, 3]], a);
    case 'fakkel': return a === 'staand' ? [[7, 0, 7, 9, 10, 9]] : r([[7, 3, 13, 9, 13, 15]], a);
    case 'bord': return a === 'muur' ? r([[0, 4, 14, 16, 12, 16]], b) : r([[7, 0, 7, 9, 8, 9], [0, 8, 7, 16, 16, 9]], b);
    case 'banner': return a === 'muur' ? r([[2, 0, 14.5, 14, 14, 15.5], [1, 14, 14, 15, 16, 16]], b)
      : r([[7, 0, 7, 9, 3, 9], [2, 3, 7.5, 14, 15, 8.5], [1, 15, 7, 15, 16, 9]], b);
    case 'hoofd': return a === 'muur' ? r([[4, 4, 8, 12, 12, 16]], b) : [[4, 0, 4, 12, 8, 12]];
    case 'ketel': return [[0, 3, 0, 16, 16, 2], [0, 3, 14, 16, 16, 16], [0, 3, 2, 2, 16, 14], [14, 3, 2, 16, 16, 14], [2, 3, 2, 14, a === 'vol' ? 13 : 4, 14],
      [0, 0, 0, 3, 3, 3], [13, 0, 0, 16, 3, 3], [0, 0, 13, 3, 3, 16], [13, 0, 13, 16, 3, 16]];
    case 'rail': case 'draad': return [[0, 0, 0, 16, 1, 16]];
    case 'plaat': return [[1, 0, 1, 15, 1, 15]];
    case 'knop': return a === 'vloer' ? r([[5, 0, 6, 11, 2, 10]], b) : a === 'plafond' ? r([[5, 14, 6, 11, 16, 10]], b) : r([[5, 6, 14, 11, 10, 16]], b);
    case 'hendel': return a === 'vloer' ? r([[5, 0, 4, 11, 3, 12], [7, 3, 6, 9, 10, 8]], b) : a === 'plafond' ? r([[5, 13, 4, 11, 16, 12], [7, 6, 8, 9, 13, 10]], b)
      : r([[5, 4, 13, 11, 12, 16], [7, 7, 8, 9, 9, 13]], b);
    case 'sneeuw': return [[0, 0, 0, 16, Math.max(1, Math.min(8, Number(a) || 1)) * 2, 16]];
    // Ranken: een dun vel tegen elke kant die in a staat (n, e, s, w, u = plafond).
    case 'rank': {
      const uit = a.split('').filter(k => k !== 'u').map(k => rotate([0, 0, 0.2, 16, 16, 0.7], k));
      if (a.includes('u') || !uit.length) uit.push([0, 15.3, 0, 16, 15.8, 16]);
      return uit;
    }
    case 'brouw': return [[1, 0, 1, 15, 2, 15], [7, 2, 7, 9, 14, 9], [2, 3, 6.5, 5, 10, 9.5], [11, 3, 6.5, 14, 10, 9.5]];
    case 'taart': return [[1, 0, 1, 15, 8, 15]];
    case 'lantaarn': return a === 'hang' ? [[5, 1, 5, 11, 8, 11], [6, 8, 6, 10, 10, 10], [7, 10, 7, 9, 16, 9]] : [[5, 0, 5, 11, 7, 11], [6, 7, 6, 10, 9, 10]];
    // Lampen (modules/disasters/world/lampen.js). Hangend aan het plafond:
    case 'kroon': return [[7, 11, 7, 9, 16, 9], [6, 4, 6, 10, 6, 10], [2, 5, 7, 14, 7, 9], [7, 5, 2, 9, 7, 14],
      [2, 7, 7, 4, 11, 9], [12, 7, 7, 14, 11, 9], [7, 7, 2, 9, 11, 4], [7, 7, 12, 9, 11, 14], [7, 6, 7, 9, 11, 9]];
    case 'hanglamp': return [[7.5, 10, 7.5, 8.5, 16, 8.5], [6, 8, 6, 10, 10, 10], [3, 5, 3, 13, 8, 13], [6, 4, 6, 10, 5, 10]];
    case 'tl': return a === 'x' ? [[0, 14, 6, 16, 16, 10]] : [[6, 14, 0, 10, 16, 16]];
    // Aan de muur, of (kooilamp) ook aan het plafond:
    case 'wandlamp': return r([[6, 3, 15, 10, 9, 16], [7, 4, 11, 9, 6, 15], [5, 6, 9, 11, 12, 15]], a);
    case 'kooilamp': return a === 'hang' ? [[4, 14, 4, 12, 16, 12], [5, 7, 5, 11, 14, 11]] : r([[4, 4, 14, 12, 12, 16], [5, 5, 8, 11, 11, 14]], a);
    case 'ketting': return a === 'x' ? [[0, 7, 7, 16, 9, 9]] : a === 'z' ? [[7, 7, 0, 9, 9, 16]] : [[7, 0, 7, 9, 16, 9]];
    case 'staaf': return a === 'x' ? [[0, 7, 7, 16, 9, 9]] : a === 'z' ? [[7, 7, 0, 9, 9, 16]] : [[7, 0, 7, 9, 16, 9], [6, 0, 6, 10, 1, 10]];
    case 'kaars': return [[7, 0, 7, 9, 6, 9]];
    case 'trechter': return [[0, 10, 0, 16, 16, 16], [4, 4, 4, 12, 10, 12], [6, 0, 6, 10, 4, 10]];
    case 'sensor': return [[0, 0, 0, 16, 6, 16]];
    default: return null;
  }
}

// Kant van een deur waar de klink zit (tegenover het scharnier): as 0 = x of 2 = z, en eind 0 of 1. Voor de texture.
export function klinkKant(shape) {
  const [, a, b, c] = shape.split(':');
  const [as, eind] = c === 'dicht' ? [0, b === 'r' ? 0 : 1] : [2, 0];   // kijkend naar het noorden
  switch (a) {
    case 'e': return { as: 2 - as, eind: as === 0 ? eind : 1 - eind };
    case 's': return { as, eind: 1 - eind };
    case 'w': return { as: 2 - as, eind: as === 0 ? 1 - eind : eind };
    default: return { as, eind };
  }
}

// Een hangende lamp met ':hx', ':hz' of ':hxz' achteraan hangt een half blok verder, op de naad tussen twee blokken: zo
// hangt hij ook bij een even breedte precies in het midden. Alleen het beeld schuift op; blok, licht en steun blijven.
export const schuifVan = (shape, as) => (/:h(x|z|xz)$/.exec(shape)?.[1].includes(as) ? 0.5 : 0);

// Richting van het blok dat dit sierblok draagt, of null (hangt nergens aan, of niet te zeggen).
export function steunVan(shape) {
  const [kind, a, b] = shape.split(':');
  switch (kind) {
    case 'deur': case 'rail': case 'draad': case 'plaat': case 'sneeuw': case 'brouw': case 'taart': case 'kaars': case 'sensor': return ONDER;
    case 'fakkel': return a === 'staand' ? ONDER : TEGEN[a];
    case 'kroon': case 'hanglamp': case 'tl': return BOVEN;
    case 'wandlamp': return TEGEN[a];
    case 'kooilamp': return a === 'hang' ? BOVEN : TEGEN[a];
    case 'bord': case 'banner': case 'hoofd': return a === 'muur' ? TEGEN[b] : ONDER;
    case 'knop': case 'hendel': return a === 'vloer' ? ONDER : a === 'plafond' ? BOVEN : TEGEN[b];
    case 'lantaarn': return a === 'hang' ? BOVEN : ONDER;
    case 'rank': return a[0] === 'u' || !a ? BOVEN : TEGEN[{ n: 's', s: 'n', e: 'w', w: 'e' }[a[0]]];
    default: return null;
  }
}

// Sierblokken die hun steun kwijt zijn door de wijzigingen in `gewijzigd` (blokindexen). Zet ze op lucht, roept
// weg(i, oudBlok) aan en kijkt door (bovenste helft van een deur, lantaarn onder een lantaarn). Server en browser
// gebruiken precies deze regel, zodat hun werelden gelijk blijven.
export function ruimLosseSier(wereld, gewijzigd, weg) {
  const [sx, sy, sz] = wereld.size, sxz = sx * sz, blocks = wereld.blocks, info = wereld.info;
  const rij = [...gewijzigd];
  for (let k = 0; k < rij.length; k++) {
    const i = rij[k], x = i % sx, z = ((i / sx) | 0) % sz, y = (i / sxz) | 0, drager = info[blocks[i]];
    if (drager.material?.vast && !drager.material.vloeibaar) continue;
    const buren = [y + 1 < sy ? i + sxz : -1, y > 0 ? i - sxz : -1, x + 1 < sx ? i + 1 : -1, x > 0 ? i - 1 : -1, z + 1 < sz ? i + sx : -1, z > 0 ? i - sx : -1];
    const stap = [sxz, -sxz, 1, -1, sx, -sx];
    for (let n = 0; n < 6; n++) {
      const j = buren[n];
      if (j < 0) continue;
      const b = info[blocks[j]];
      if (!b.steun) continue;
      const [dx, dy, dz] = b.steun;
      if (dy * sxz + dz * sx + dx !== -stap[n]) continue;          // dit blok steunt niet op i
      if (b.shape.startsWith('deur') && drager.shape?.startsWith('deur') && !drager.air) continue;   // bovenste helft op de onderste
      const oud = blocks[j];
      blocks[j] = 0;
      weg(j, oud);
      rij.push(j);
    }
  }
}
