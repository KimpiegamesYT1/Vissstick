// Ons eigen blokkenpalet voor Disasters. Minecraft is alleen het bouwgereedschap:
// elk Minecraft-blok wordt vertaald naar
//   material: gedrag (sterkte, brandbaar, ...)
//   color:    kleur (vermenigvuldigd met de texture)
//   shape:    vorm, zie web/disasters/js/shapes.js (vol, onder, trap:n:onder:straight, ruit:1010, ...)
//   tex:      texture, zie web/disasters/js/atlas.js (planken, steen, glas, ...)
//
// sterkte: hoe lang een blok zuur, explosies enz. weerstaat (1 = gemiddeld, Infinity = onbreekbaar)

const sier = require('./sier');

const MATERIALS = [
  { id: 0, key: 'lucht', vast: false },
  { id: 1, key: 'steen', sterkte: 3, vast: true },
  { id: 2, key: 'baksteen', sterkte: 3, vast: true },
  { id: 3, key: 'klei', sterkte: 4, vast: true },        // terracotta: sterk, zoals bij Hypixel
  { id: 4, key: 'metaal', sterkte: 6, vast: true },
  { id: 5, key: 'kwarts', sterkte: 5, vast: true },
  { id: 6, key: 'zandsteen', sterkte: 2, vast: true },
  { id: 7, key: 'hout', sterkte: 1, vast: true, brandbaar: true },
  { id: 8, key: 'wol', sterkte: 0.5, vast: true, brandbaar: true },
  { id: 9, key: 'glas', sterkte: 0.5, vast: true, doorzichtig: true },
  { id: 10, key: 'aarde', sterkte: 1, vast: true },
  { id: 11, key: 'gras', sterkte: 1, vast: true },
  { id: 12, key: 'zand', sterkte: 1, vast: true },
  { id: 13, key: 'bladeren', sterkte: 0.3, vast: true, doorzichtig: true, brandbaar: true },
  { id: 14, key: 'water', vast: false, vloeibaar: true, doorzichtig: true },
  { id: 15, key: 'lava', vast: false, vloeibaar: true },
  { id: 16, key: 'ladder', sterkte: 0.5, vast: false, klimbaar: true, brandbaar: true, doorzichtig: true },
  { id: 17, key: 'ijs', sterkte: 1, vast: true, glad: true },
  { id: 18, key: 'onbreekbaar', sterkte: Infinity, vast: true },
  { id: 19, key: 'zacht', sterkte: 0.7, vast: true, brandbaar: true }, // spons, hooi, paddenstoel, meloen
  { id: 20, key: 'licht', sterkte: 1, vast: true, lichtgevend: true },
  { id: 21, key: 'slijm', sterkte: 1, vast: true, stuiterend: true },
  { id: 22, key: 'plant', sterkte: 0.1, vast: false, doorzichtig: true, brandbaar: true },
  // Onzichtbaar maar wel vast: voor kaarten die met barrier-blokken een vloer of grens maken (bijv. Hide & Seek-maps).
  { id: 23, key: 'onzichtbaar', sterkte: Infinity, vast: true, doorzichtig: true },
  // Sierblokken (zie sier.js): niet vast (geen botsing), houden geen regen tegen, tellen voor rampen als planten.
  { id: 24, key: 'sier', sterkte: 0.1, vast: false, doorzichtig: true, sier: true },
  { id: 25, key: 'sierhout', sterkte: 0.1, vast: false, doorzichtig: true, sier: true, brandbaar: true },
  { id: 26, key: 'sierlicht', sterkte: 0.1, vast: false, doorzichtig: true, sier: true, lichtgevend: true },
];
const M = Object.fromEntries(MATERIALS.map(m => [m.key, m.id]));

const DYES = {
  white: 0xe9ecec, orange: 0xf07613, magenta: 0xbd44b3, light_blue: 0x3aafd9, yellow: 0xf8c627,
  lime: 0x70b919, pink: 0xed8dac, gray: 0x3e4447, light_gray: 0x8e8e86, cyan: 0x158991,
  purple: 0x792aac, blue: 0x35399d, brown: 0x724728, green: 0x546d1b, red: 0xa12722, black: 0x141519,
};
// Echte Minecraft-terracotta (gedempt, niet de felle verfkleur).
const TERRACOTTA = {
  white: 0xd1b2a1, orange: 0xa15325, magenta: 0x95586c, light_blue: 0x716c89, yellow: 0xba8524,
  lime: 0x677535, pink: 0xa14e4e, gray: 0x392a23, light_gray: 0x876b62, cyan: 0x575b5b,
  purple: 0x764656, blue: 0x4a3b5b, brown: 0x4d3323, green: 0x4c532a, red: 0x8e3c2e, black: 0x251610,
};

// Dempt een kleur: verzadiging omlaag (naar het grijs van dezelfde helderheid).
function calm(c, factor) {
  const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
  const l = r * 0.3 + g * 0.59 + b * 0.11;
  const f = v => Math.max(0, Math.min(255, Math.round(l + (v - l) * factor)));
  return (f(r) << 16) | (f(g) << 8) | f(b);
}

// Kleur per soort gekleurd blok. Wol en beton zijn minder fel dan de ruwe verfkleur.
const DYE_COLOR = {
  wol: (d, c) => calm(c, 0.8),
  klei: d => TERRACOTTA[d],
  glazuur: (d, c) => calm(mix(c, 0xffffff, 0.1), 0.85),
  poeder: (d, c) => calm(mix(c, 0xffffff, 0.15), 0.8),
  beton: (d, c) => calm(c, 0.88),
  glas: (d, c) => mix(calm(c, 0.85), 0xffffff, 0.3),
  shulker: (d, c) => calm(c, 0.85),
};
// Exact dezelfde formules als hierboven, maar voor het omzetten van bestaande mapbestanden
// (kleur oud -> nieuw) zonder de bronwereld.
const DYE_OLD = {
  wol: c => c,
  klei: c => mix(c, 0x8a5a44, 0.45),
  glazuur: c => mix(c, 0xffffff, 0.1),
  poeder: c => mix(c, 0xffffff, 0.15),
  beton: c => c,
  glas: c => mix(c, 0xffffff, 0.3),
  shulker: c => c,
};

const DYE_RE = new RegExp('^(' + Object.keys(DYES).sort((a, b) => b.length - a.length).join('|') + ')_');

const WOODS = {
  oak: 0xb8945f, spruce: 0x735532, birch: 0xd7c185, jungle: 0xb88764, acacia: 0xa8643a,
  dark_oak: 0x4a3220, mangrove: 0x773636, cherry: 0xe3b3ac, bamboo: 0xc9b35a, crimson: 0x6a344b, warped: 0x2b6963,
};
const WOOD_RE = new RegExp('^(' + Object.keys(WOODS).sort((a, b) => b.length - a.length).join('|') + ')_');

function mix(a, b, t) {
  const r = ((a >> 16) & 255) * (1 - t) + ((b >> 16) & 255) * t;
  const g = ((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t;
  const bl = (a & 255) * (1 - t) + (b & 255) * t;
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(bl);
}

// Klein, niet vast of puur decoratie: wordt een sierblok zonder botsing (sier.js), of anders weggelaten.
// Deuren en hekpoorten staan dan altijd open, zodat doorgangen open zijn.
const DROP = /(button|pressure_plate|sign|banner|torch|^(soul_)?lantern$|^(soul_)?fire$|rail|lever|tripwire|cobweb|_head$|_skull$|_door$|fence_gate|cake|brewing_stand|^redstone(_wire)?$|repeater|comparator|^snow$|sugar_cane|kelp|seagrass|^string$|^light$|structure_void|daylight_detector|hopper|cauldron|candle|chain$|end_rod|vine)/;

// Planten: kruisvormig, met bloemkleur.
const FLOWERS = [
  [/rose_bush|poppy|red_tulip/, 'bloem_rood'], [/peony|pink_tulip/, 'bloem_roze'], [/lilac|allium/, 'bloem_paars'],
  [/dandelion|sunflower/, 'bloem_geel'], [/blue_orchid|cornflower/, 'bloem_blauw'],
  [/azure_bluet|oxeye_daisy|white_tulip|lily_of_the_valley/, 'bloem_wit'], [/orange_tulip/, 'bloem_geel'],
];
const TALL_FLOWER = /^(rose_bush|peony|lilac|sunflower)$/;
const PLANT = /^(short_grass|tall_grass|grass|fern|large_fern|dead_bush|bamboo|.*_sapling|bush|brown_mushroom|red_mushroom|lily_pad|small_dripleaf|azalea|flowering_azalea|spore_blossom|glow_lichen|sea_pickle|wheat|carrots|potatoes|beetroots)$/;

// Vaste blokken: [patroon, materiaal, kleur, texture]
const SPECIFIC = [
  [/^smooth_stone(_slab)?$/, M.steen, 0xa6a6a6, 'glad'],
  [/^stone(_slab|_stairs)?$/, M.steen, 0x8f8f8f, 'steen'],
  [/mossy_cobblestone/, M.steen, 0x7a8a6a, 'cobble'],
  [/cobblestone/, M.steen, 0x8a8a8a, 'cobble'],
  [/stone_brick/, M.steen, 0x8b8b8b, 'stenen'],
  [/polished_andesite/, M.steen, 0x8a8d8b, 'glad'],
  [/andesite/, M.steen, 0x8a8a8a, 'steen'],
  [/polished_diorite/, M.steen, 0xc8c8c8, 'glad'],
  [/diorite/, M.steen, 0xc4c4c4, 'steen'],
  [/polished_granite/, M.steen, 0x9a6b57, 'glad'],
  [/granite/, M.steen, 0x9a6b57, 'steen'],
  [/deepslate|tuff|blackstone|basalt/, M.steen, 0x4f4f52, 'steen'],
  [/end_stone/, M.steen, 0xdbde9e, 'steen'],
  [/nether_brick/, M.baksteen, 0x3a1d20, 'baksteen'],
  [/^netherrack$/, M.steen, 0x6e3634, 'steen'],
  [/^brick/, M.baksteen, 0xa05a48, 'baksteen'],
  [/^terracotta$/, M.klei, 0x985e43, 'klei'],
  [/^clay$/, M.klei, 0xa0a6b4, 'klei'],
  [/quartz_pillar/, M.kwarts, 0xece6de, 'pilaar'],
  [/quartz/, M.kwarts, 0xece6de, 'kwarts'],
  [/smooth_red_sandstone/, M.zandsteen, 0xb06a35, 'glad'],
  [/red_sandstone/, M.zandsteen, 0xb06a35, 'zandsteen'],
  [/smooth_sandstone/, M.zandsteen, 0xd8cb9b, 'glad'],
  [/sandstone/, M.zandsteen, 0xd8cb9b, 'zandsteen'],
  [/dark_prismarine/, M.steen, 0x3d6b59, 'prismarine'],
  [/prismarine_brick/, M.steen, 0x6bb3a6, 'stenen'],
  [/prismarine/, M.steen, 0x6aa89a, 'prismarine'],
  [/^iron_bars$/, M.metaal, 0xb8b8b8, 'metaal'],
  [/^iron_block$|^anvil|chipped_anvil|damaged_anvil|iron_trapdoor/, M.metaal, 0xdcdcdc, 'metaal'],
  [/^gold_block$/, M.metaal, 0xf0cf4e, 'metaal'],
  [/^diamond_block$/, M.metaal, 0x66d9d0, 'metaal'],
  [/^emerald_block$/, M.metaal, 0x3ec65f, 'metaal'],
  [/copper/, M.metaal, 0xc06a4e, 'metaal'],
  [/^coal_block$/, M.steen, 0x1d1d1d, 'steen'],
  [/^lapis_block$/, M.steen, 0x1d4a8c, 'steen'],
  [/^(obsidian|crying_obsidian|bedrock|barrier)$/, M.onbreekbaar, 0x241a33, 'steen'],
  [/^sea_lantern$/, M.licht, 0xd6ece4, 'licht'],
  [/^beacon$/, M.licht, 0x9fe6db, 'licht'],
  [/glowstone|shroomlight|froglight|redstone_lamp/, M.licht, 0xf2d48a, 'licht'],
  [/^glass(_pane)?$|^tinted_glass$/, M.glas, 0xf2fbff, 'glas'],
  [/packed_ice|blue_ice|^ice$/, M.ijs, 0x9ec0f4, 'ijs'],
  [/^snow_block$|powder_snow/, M.ijs, 0xf8fafa, 'glad'],
  [/^(dirt|coarse_dirt|rooted_dirt|mud|farmland|dirt_path)$/, M.aarde, 0x8a6244, 'aarde'],
  [/^(grass_block|podzol|mycelium|moss_block)$/, M.gras, 0x7fae55, 'gras'],
  [/^cactus$/, M.gras, 0x4f7d35, 'steen'],
  [/^(sand|suspicious_sand)$/, M.zand, 0xdbcfa3, 'zand'],
  [/^red_sand$/, M.zand, 0xb86d3a, 'zand'],
  [/^gravel$/, M.zand, 0x857f7c, 'cobble'],
  [/leaves/, M.bladeren, 0x578a3c, 'bladeren'],
  [/^water$|bubble_column/, M.water, 0x3a66d0, 'water'],
  [/^lava$/, M.lava, 0xffffff, 'lava'],
  [/^ladder$|scaffolding/, M.ladder, 0xb08850, 'ladder'],
  [/^brown_mushroom_block$/, M.zacht, 0x956f51, 'paddenstoel'],
  [/^red_mushroom_block$/, M.zacht, 0xa23a30, 'paddenstoel'],
  [/^mushroom_stem$/, M.zacht, 0xcbc4b9, 'glad'],
  [/sponge/, M.zacht, 0xbfb852, 'spons'],
  [/^hay_block$/, M.zacht, 0xbf9d30, 'hooi'],
  [/^melon$/, M.zacht, 0x6f9022, 'pilaar'],
  [/pumpkin/, M.zacht, 0xc07a1e, 'pilaar'],
  [/^jack_o_lantern$/, M.licht, 0xd98a2b, 'pilaar'],
  [/^slime_block$|honey_block/, M.slijm, 0x78b568, 'slijm'],
  [/bookshelf/, M.hout, 0xb8945f, 'boekenkast'],
  [/^(note_block|jukebox|crafting_table|chest|trapped_chest|barrel|loom|cartography_table|fletching_table|smithing_table|composter)$/, M.hout, 0x8a6440, 'planken'],
  [/^(furnace|blast_furnace|smoker|dispenser|dropper|observer|piston|sticky_piston|stonecutter)$/, M.steen, 0x8a8a8a, 'cobble'],
  [/^flower_pot$|^potted_/, M.klei, 0x9c5a3c, 'klei'],
  [/^moss_carpet$/, M.gras, 0x6a9e4a, 'gras'],
  [/^bone_block$/, M.steen, 0xd9d4b8, 'glad'],
  [/^calcite$/, M.steen, 0xdcdcd2, 'glad'],
  [/^petrified_oak_slab$/, M.hout, 0x9a7a52, 'planken'],
  [/^(raw_iron|raw_copper|raw_gold|netherite)_block$/, M.metaal, 0xb09a7a, 'metaal'],
  [/^(grindstone|spawner|ender_chest|dripstone_block|pointed_dripstone)$/, M.steen, 0x6f6f72, 'steen'],
  [/^(beehive|bee_nest|lectern|campfire|soul_campfire)$/, M.hout, 0x8a6440, 'planken'],
];

const bit = v => (v === 'true' || v === 'low' || v === 'tall' ? '1' : '0');
const sides = p => bit(p.north) + bit(p.east) + bit(p.south) + bit(p.west);

// Vorm van een blok uit naam + eigenschappen.
function shapeOf(name, p) {
  if (name.endsWith('_slab')) return p.type === 'top' ? 'boven' : p.type === 'double' ? 'vol' : 'onder';
  if (name.endsWith('_stairs')) return `trap:${(p.facing || 'north')[0]}:${p.half === 'top' ? 'boven' : 'onder'}:${p.shape || 'straight'}`;
  if (name.endsWith('_carpet')) return 'tapijt';
  if (name.endsWith('_bed')) return `bed:${(p.facing || 'north')[0]}`;
  if (name === 'ladder') return `ladder:${(p.facing || 'north')[0]}`;
  if (name.endsWith('trapdoor')) return `luik:${p.half === 'top' ? 'boven' : 'onder'}:${p.open === 'true' ? 'open' : 'dicht'}:${(p.facing || 'north')[0]}`;
  if (name.endsWith('glass_pane') || name === 'iron_bars') return `ruit:${sides(p)}`;
  if (name.endsWith('_fence')) return `hek:${sides(p)}`;
  if (name.endsWith('_wall')) return `muur:${sides(p)}`;
  if (name === 'flower_pot' || name.startsWith('potted_')) return 'pot';
  return 'vol';
}

// Plantje in een bloempot.
function potPlant(plant) {
  if (/poppy|red_tulip|rose/.test(plant)) return 'rood';
  if (/dandelion|torchflower|orange_tulip/.test(plant)) return 'geel';
  if (/daisy|white_tulip|lily|azure/.test(plant)) return 'wit';
  if (/orchid|cornflower/.test(plant)) return 'blauw';
  if (/allium|pink/.test(plant)) return 'roze';
  if (/cactus/.test(plant)) return 'cactus';
  if (/mushroom|fungus/.test(plant)) return 'paddenstoel';
  return 'groen';
}

// Vertaalt een Minecraft-blok naar { material, color, shape, tex } of null (weglaten).
// Onbekende blokken worden steen en komen in `unknown` terecht.
function translate(fullName, props = {}, unknown) {
  const name = fullName.replace(/^minecraft:/, '');
  // Waterplanten (kelp, seagrass, koraalfans, sea pickle) zitten in Minecraft in hetzelfde blok als het
  // water (waterlogged). Ons palet kan dat niet, en als we de plant weglaten valt er een gat in het
  // wateroppervlak. Daarom wordt zo'n blok water; de plant zelf is alleen decoratie.
  if (/^(kelp|kelp_plant|seagrass|tall_seagrass|sea_pickle|bubble_column|.*_coral_fan|.*_coral_wall_fan)$/.test(name)) {
    return { material: M.water, color: 0x3a66d0, shape: 'vol', tex: 'water' };
  }
  if (DROP.test(name)) {
    const verf = kleur => calm(DYES[kleur] ?? DYES.white, 0.85);
    const hout = n => WOODS[n.match(WOOD_RE)?.[1]] ?? WOODS.oak;
    return sier.vertaal(name, props, { M, hout, verf });
  }

  const potted = name.startsWith('potted_');
  // Hoge planten (twee blokken): eigen texture per helft.
  const boven = props.half === 'upper';
  if (name === 'cobweb' || name === 'sugar_cane') return sier.vertaal(name, props, { M });
  if (!potted && PLANT.test(name)) {
    const tex = /^(tall_grass|large_fern)$/.test(name) ? (boven ? 'hoog_gras_boven' : 'hoog_gras_onder') : 'plant';
    return { material: M.plant, color: 0x72a24a, shape: 'plant', tex };
  }
  if (!potted && !boven && TALL_FLOWER.test(name)) return { material: M.plant, color: 0xffffff, shape: 'plant', tex: 'bloemstruik' };
  if (!potted) for (const [re, tex] of FLOWERS) if (re.test(name)) return { material: M.plant, color: 0xffffff, shape: 'plant', tex };

  const shape = shapeOf(name, props);

  const dye = name.match(DYE_RE);
  if (dye) {
    const c = DYES[dye[1]];
    const rest = name.slice(dye[0].length);
    const col = k => DYE_COLOR[k](dye[1], c);
    if (rest === 'bed' && props.part === 'head') return { material: M.wol, color: col('wol'), shape, tex: `kussen_${(props.facing || 'north')[0]}` };
    if (/^wool|^bed|^carpet/.test(rest)) return { material: M.wol, color: col('wol'), shape, tex: 'wol' };
    if (/^glazed_terracotta/.test(rest)) return { material: M.klei, color: col('glazuur'), shape, tex: 'stenen' };
    if (/^terracotta/.test(rest)) return { material: M.klei, color: col('klei'), shape, tex: 'klei' };
    if (/^concrete_powder/.test(rest)) return { material: M.zand, color: col('poeder'), shape, tex: 'zand' };
    if (/^concrete/.test(rest)) return { material: M.steen, color: col('beton'), shape, tex: 'beton' };
    if (/^stained_glass/.test(rest)) return { material: M.glas, color: col('glas'), shape, tex: 'glas' };
    if (/^shulker_box/.test(rest)) return { material: M.steen, color: col('shulker'), shape, tex: 'glad' };
  }

  // Een pot onthoudt welke plant erin stond (world.js zet hem erbovenop).
  if (potted || name === 'flower_pot') return { material: M.klei, color: 0x9c5a3c, shape, tex: `pot_${potted ? potPlant(name.slice(7)) : 'leeg'}` };

  for (const [re, material, color, tex] of SPECIFIC) {
    if (re.test(name)) return { material, color, shape, tex };
  }

  // Gestript hout (ongeschilde stam zonder schors) komt vaak als bouwmateriaal voor.
  const gestript = name.startsWith('stripped_');
  const wood = (gestript ? name.slice('stripped_'.length) : name).match(WOOD_RE);
  if (wood) {
    const c = WOODS[wood[1]];
    if (gestript) return { material: M.hout, color: mix(c, 0xffffff, 0.08), shape, tex: 'planken' };
    if (/(log|_wood|stem|hyphae)$/.test(name)) return { material: M.hout, color: mix(c, 0x000000, 0.2), shape, tex: props.axis === 'x' || props.axis === 'z' ? `stam_${props.axis}` : 'stam' };
    if (/(planks|stairs|slab|fence|trapdoor)$/.test(name)) return { material: M.hout, color: c, shape, tex: 'planken' };
  }
  if (name === 'nether_brick_fence') return { material: M.baksteen, color: 0x3a1d20, shape, tex: 'baksteen' };

  if (unknown) unknown.set(name, (unknown.get(name) || 0) + 1);
  return { material: M.steen, color: 0x8a8a8a, shape, tex: 'steen' };
}

module.exports = { MATERIALS, M, translate, DYES, DYE_OLD, DYE_COLOR, calm };
