// Sierblokken: Minecraft-blokken die de converter eerst wegliet (deuren, fakkels, borden, rails enzovoort).
// Ze krijgen materiaal sier, sierhout (brandbaar) of sierlicht: niet vast, dus geen botsing en geen dak.
// vertaal(naam, eigenschappen, hulp) geeft { material, color, shape, tex } of null (toch weglaten).
// Vormen: web/disasters/js/siervormen.js; texturen: web/disasters/js/atlas.js.

const KANT = { north: 'n', south: 's', east: 'e', west: 'w' };
const ROT = ['s', 'w', 'n', 'e'];   // Minecraft-rotatie 0..15: 0 = zuid, 4 = west, 8 = noord, 12 = oost
const rot = p => ROT[Math.round((Number(p.rotation) || 0) / 4) % 4];
const IJZER = 0xc9c9cf, DONKER = 0x56565c, STEENKLEUR = 0x8f8f8f, WIT = 0xffffff;

function vertaal(name, p, { M, hout, verf }) {
  const uit = (material, color, shape, tex) => ({ material, color, shape, tex });
  const sier = (color, shape, tex) => uit(M.sier, color, shape, tex);
  const brand = (color, shape, tex) => uit(M.sierhout, color, shape, tex);
  const licht = (color, shape, tex) => uit(M.sierlicht, color, shape, tex);
  const kant = KANT[p.facing] || 'n';
  const houtKleur = hout(name);
  let m;

  if (/_door$/.test(name)) {
    const tex = p.half === 'upper' ? 'deur_boven' : 'deur_onder', shape = `deur:${kant}:${p.hinge === 'right' ? 'r' : 'l'}`;
    return name === 'iron_door' || /copper/.test(name) ? sier(IJZER, shape, tex) : brand(houtKleur, shape, tex);
  }
  if (/fence_gate$/.test(name)) return brand(houtKleur, `poort:${kant}`, 'planken');
  if (/^(soul_)?(wall_)?torch$|^redstone_(wall_)?torch$/.test(name)) {
    const shape = name.includes('wall_') ? `fakkel:${kant}` : 'fakkel:staand';
    const tex = (name.includes('wall_') ? 'fakkel_muur' : 'fakkel') + (name.startsWith('redstone') ? '_rood' : name.startsWith('soul') ? '_blauw' : '');
    return name.startsWith('redstone') ? sier(WIT, shape, tex) : licht(WIT, shape, tex);
  }
  if (/_hanging_sign$/.test(name)) return brand(houtKleur, `bord:muur:${kant}`, 'bordje');
  if (/_wall_sign$/.test(name)) return brand(houtKleur, `bord:muur:${kant}`, 'bordje');
  if (/_sign$/.test(name)) return brand(houtKleur, `bord:staand:${rot(p)}`, 'bordje');
  if ((m = name.match(/^(.+?)_(wall_)?banner$/))) return brand(verf(m[1]), m[2] ? `banner:muur:${kant}` : `banner:staand:${rot(p)}`, 'wol');
  if (/_(head|skull)$/.test(name) && name !== 'piston_head') {
    const tex = /skeleton/.test(name) ? 'schedel' : /zombie/.test(name) ? 'hoofd_zombie' : /creeper/.test(name) ? 'hoofd_creeper' : /dragon|wither/.test(name) ? 'hoofd_donker' : 'hoofd';
    return sier(WIT, /_wall_/.test(name) ? `hoofd:muur:${kant}` : 'hoofd:staand', tex);
  }
  if (/cauldron$/.test(name)) return name === 'cauldron' ? sier(DONKER, 'ketel:leeg', 'ketel') : sier(DONKER, 'ketel:vol', /lava/.test(name) ? 'ketel_lava' : 'ketel_water');
  if (/rail$/.test(name)) {
    const s = p.shape || 'north_south';
    const bocht = { south_east: 'se', south_west: 'sw', north_west: 'nw', north_east: 'ne' }[s];
    const langs = /east_west|ascending_(east|west)/.test(s) ? 'ow' : 'nz';
    const soort = name === 'powered_rail' ? '_goud' : name === 'detector_rail' || name === 'activator_rail' ? '_rood' : '';
    return sier(WIT, 'rail', bocht ? `rail_${bocht}` : `rail_${langs}${soort}`);
  }
  if (/pressure_plate$/.test(name)) {
    if (/heavy_weighted/.test(name)) return sier(IJZER, 'plaat', 'glad');
    if (/light_weighted/.test(name)) return sier(0xf0cf4e, 'plaat', 'glad');
    if (/stone|blackstone/.test(name)) return sier(STEENKLEUR, 'plaat', 'glad');
    return brand(houtKleur, 'plaat', 'planken');
  }
  const vlak = p.face === 'floor' ? 'vloer' : p.face === 'ceiling' ? 'plafond' : 'muur';
  if (/_button$/.test(name)) return /stone|blackstone/.test(name) ? sier(STEENKLEUR, `knop:${vlak}:${kant}`, 'glad') : brand(houtKleur, `knop:${vlak}:${kant}`, 'planken');
  if (name === 'lever') return sier(WIT, `hendel:${vlak}:${kant}`, 'hendel');
  if (name === 'tripwire_hook') return sier(WIT, `knop:muur:${kant}`, 'hendel');
  if (name === 'snow') return sier(0xf8fafa, `sneeuw:${p.layers || 1}`, 'glad');
  if (name === 'cobweb') return brand(WIT, 'plant', 'web');
  if (name === 'sugar_cane') return brand(0x9bc46a, 'plant', 'riet');
  if (name === 'vine') {
    const zij = ['north', 'east', 'south', 'west'].filter(k => p[k] === 'true').map(k => KANT[k]).join('');
    return brand(0x6fa046, `rank:${zij}${p.up === 'true' ? 'u' : ''}`, 'rank');
  }
  if (name === 'brewing_stand') return sier(WIT, 'brouw', 'brouwstandaard');
  if (name === 'cake') return sier(WIT, 'taart', 'taart');
  if (/^(soul_)?lantern$/.test(name)) return licht(WIT, p.hanging === 'true' ? 'lantaarn:hang' : 'lantaarn:staand', name === 'lantern' ? 'lantaarn' : 'lantaarn_blauw');
  if (/chain$/.test(name)) return sier(DONKER, `ketting:${p.axis || 'y'}`, 'metaal');
  if (name === 'end_rod') return licht(0xfff4e0, `staaf:${/east|west/.test(p.facing) ? 'x' : /north|south/.test(p.facing) ? 'z' : 'y'}`, 'glad');
  if (/candle$/.test(name)) return sier(name === 'candle' ? 0xe8d9a8 : verf(name.replace(/_candle$/, '')), 'kaars', 'glad');
  if (name === 'hopper') return sier(DONKER, 'trechter', 'metaal');
  if (name === 'daylight_detector') return sier(WIT, 'sensor', 'daglichtsensor');
  if (name === 'repeater' || name === 'comparator') return sier(WIT, 'rail', 'redstoneplaat');
  return null;   // redstone-draad, struikeldraad, vuur, light en structure_void blijven weg
}

module.exports = { vertaal };
