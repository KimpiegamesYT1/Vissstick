// Test: ladders, water/onderwater en valschade (player.js).
//   node scripts/disasters/test-ladder.js
//
// Waarom: spelers vonden ladders te sterk, vooral in combinatie met water. De klimsnelheid blijft gewoon 0,118 per
// tick (~2,35 blok/s); de echte fix is:
// 1. Bij Overstroming worden alleen luchtblokken water; een ladder blijft staan. Zo'n ladder midden in het water
//    moet voor de speler als nat tellen (verdrinken, vloedschade, vertragen), niet als droog luchtgat.
// Daarnaast blijven de gewone ladderregels werken: klimmen, sluipen, zakken, de sprong bovenaan (ook bij Aan de
// grond), automatisch klimmen tegen de ladder, vallen langs een ladder opvangen en veilig zijn boven lava.
(async () => {
  const { Player, collisionTable, PLAYER } = require('../../web/disasters/js/player.js');
  const { MATERIALS, M } = require('../../modules/disasters/world/materials.js');
  const { overstroming } = await import('../../web/disasters/js/rampen/overstroming.js');

  let ok = 0, fout = 0;
  const check = (naam, v, extra = '') => {
    console.log(`${v ? 'ok  ' : 'FOUT'} ${naam}${extra ? ` (${extra})` : ''}`);
    if (v) ok++; else fout++;
  };

  const header = { markers: {}, materials: MATERIALS, palette: [
    [0, 0, 'vol', ''], [M.steen, 0, 'vol', 'steen'], [M.water, 0, 'vol', 'water'],
    [M.ladder, 0, 'ladder:n', 'ladder'], [M.lava, 0, 'vol', 'lava'],
  ] };
  const table = collisionTable(header);
  const wereld = getBlock => ({ version: 0, header, size: [16, 32, 16], getBlock });
  const maak = (getBlock, x, y, z) => {
    const w = wereld(getBlock);
    const p = new Player(w, table);
    p.pos = { x, y, z }; p.prev = { ...p.pos };
    return p;
  };
  // Standaardtestwereld: steen t/m y=0, ladderkolom op x=4,z=4.
  const metLadder = (extra = () => 0, tot = 20) => (x, y, z) => {
    if (y <= 0) return 1;
    if (x === 4 && z === 4 && y >= 1 && y <= tot) return 3;
    return extra(x, y, z);
  };

  // ---------- 1. Klimmen, sluipen, zakken en de sprong bovenaan ----------
  {
    const p = maak(metLadder(), 4.5, 5, 4.5);
    const y0 = p.pos.y;
    for (let i = 0; i < 20; i++) p.tick({ yaw: 0, jump: true });
    const omhoog = p.pos.y - y0;
    check('klimt ~2,35 blok/s (0,118 per tick)', omhoog > 2.30 && omhoog <= 2.40, `${omhoog.toFixed(3)} blok in 20 ticks`);
    check('droge ladder is niet nat', p.onLadder && !p.inLiquid && !p.eyeInLiquid);
  }
  {
    const p = maak(metLadder(), 4.5, 10, 4.5);
    for (let i = 0; i < 20; i++) p.tick({ yaw: 0, sneak: true });
    check('sluipen houdt je op de ladder', Math.abs(p.pos.y - 10) < 1e-6, `y ${p.pos.y.toFixed(3)}`);
  }
  {
    const p = maak(metLadder(), 4.5, 10, 4.5);
    for (let i = 0; i < 20; i++) p.tick({ yaw: 0 });
    const zak = 10 - p.pos.y;
    check('zonder invoer zak je hooguit ladderFall per tick', zak > 2 && zak <= 20 * PLAYER.ladderFall + 1e-6, `${zak.toFixed(3)} blok in 20 ticks`);
  }
  {
    // Bovenaan de ladder (ladder t/m y=5): springen geeft een gewone sprong; midden op de ladder niet.
    const kort = metLadder(() => 0, 5);
    const boven = maak(kort, 4.5, 5, 4.5), y0 = boven.pos.y;
    boven.tick({ yaw: 0, jump: true });
    check('sprong bovenaan de ladder', boven.pos.y - y0 > 0.3, `${(boven.pos.y - y0).toFixed(3)}`);
    const midden = maak(kort, 4.5, 2, 4.5), y1 = midden.pos.y;
    midden.tick({ yaw: 0, jump: true });
    check('midden op de ladder klim je gewoon (0,118)', Math.abs((midden.pos.y - y1) - PLAYER.climb) < 1e-6, `${(midden.pos.y - y1).toFixed(3)}`);
    const gegrond = maak(kort, 4.5, 5, 4.5);
    gegrond.springenUit = true;
    const y2 = gegrond.pos.y;
    gegrond.tick({ yaw: 0, jump: true });
    check('sprong bovenaan werkt ook bij Aan de grond', gegrond.pos.y - y2 > 0.3, `${(gegrond.pos.y - y2).toFixed(3)}`);
  }
  {
    // Tegen de muur achter de ladder lopen klimt automatisch omhoog (zonder springen).
    const w = metLadder((x, y, z) => (x === 5 && z === 4 && y <= 20 ? 1 : 0));
    const p = maak(w, 4.5, 5, 4.5), y0 = p.pos.y;
    for (let i = 0; i < 40; i++) p.tick({ yaw: -Math.PI / 2, forward: 1 });
    check('tegen de ladder duwen klimt automatisch', p.pos.y - y0 > 2, `${(p.pos.y - y0).toFixed(2)} blok in 40 ticks`);
  }

  // ---------- 2. Vallen langs/op een ladder ----------
  {
    const p = maak(metLadder(), 4.5, 40, 4.5);
    for (let i = 0; i < 500 && !p.onGround; i++) p.tick({ yaw: 0 });
    check('langs een ladder vallen vangt je val op (geen schade)', p.onGround && p.health === 20 && !p.events.some(e => e.cause === 'val'), `hp ${p.health}`);
  }
  {
    const p = maak(metLadder(), 5.5, 40, 4.5);
    for (let i = 0; i < 500 && !p.onGround; i++) p.tick({ yaw: 0 });
    check('naast de ladder vallen doet gewoon schade', p.onGround && p.health < 20 && p.events.some(e => e.cause === 'val'), `hp ${p.health}`);
  }

  // ---------- 3. Ladder in water/onderwater (de oude droge-bubbelbug) ----------
  {
    // Overstromingswereld: alle lucht t/m y=10 is water, behalve de ladderkolom zelf (die blijft ladder).
    const onder = metLadder((x, y) => (y >= 1 && y <= 10 ? 2 : 0));
    const p = maak(onder, 4.5, 5, 4.5);
    p.tick({ yaw: 0, sneak: true });
    check('ladder onder water telt als nat', p.onLadder && p.inLiquid && p.eyeInLiquid);
    check('adem loopt leeg op een ladder onder water', p.air === PLAYER.maxAir - 1, `adem ${p.air}`);
    for (let i = 0; i < 319; i++) p.tick({ yaw: 0, sneak: true });
    const verdronken = p.events.find(e => e.cause === 'verdronken');
    check('je verdrinkt op een ladder onder water', p.health < 20 && !!verdronken && !p.dead, `hp ${p.health} na 16 s`);
  }
  {
    // Overstroming: vloedwater dat de ladder raakt doet gewoon schade (eerder niet, want de laddercell was "droog").
    const onder = metLadder((x, y) => (y >= 1 && y <= 10 ? 2 : 0));
    const p = maak(onder, 4.5, 5, 4.5);
    p.tick({ yaw: 0, sneak: true });
    const ramp = overstroming(), s = { level: 10, hurt: 0 };
    ramp.tick({ player: () => p }, s);
    check('vloedwater raakt de speler op een ladder', p.health === 19 && p.events.some(e => e.cause === 'overstroming'), `hp ${p.health}`);
  }
  {
    // Hoofd boven water, benen op een natte ladder: wel nat/waterdrag, maar geen adem kwijt.
    const half = metLadder((x, y) => (x >= 5 && y >= 1 && y <= 4 ? 2 : 0));
    const p = maak(half, 4.5, 4.2, 4.5);
    for (let i = 0; i < 5; i++) p.tick({ yaw: 0, sneak: true });
    check('alleen de benen in water: niet verdrinken', p.inLiquid && !p.eyeInLiquid && p.air === PLAYER.maxAir, `adem ${p.air}`);
  }
  {
    // Klimmen in water is niet sneller dan op een droge ladder (en dus niet sneller dan zwemmen omhoog).
    const nat = maak(metLadder((x, y) => (y >= 1 && y <= 10 ? 2 : 0)), 4.5, 5, 4.5);
    const droog = maak(metLadder(), 4.5, 5, 4.5);
    const yN = nat.pos.y, yD = droog.pos.y;
    for (let i = 0; i < 20; i++) { nat.tick({ yaw: 0, jump: true }); droog.tick({ yaw: 0, jump: true }); }
    const klimNat = nat.pos.y - yN, klimDroog = droog.pos.y - yD;
    check('klimmen in water is niet sneller dan droog', nat.inLiquid && klimNat <= klimDroog + 1e-6 && Math.abs(klimNat - PLAYER.climb * 20) < 0.02, `${klimNat.toFixed(3)} tegen ${klimDroog.toFixed(3)}`);
  }

  // ---------- 4. Ladder boven lava blijft veilig; een ladder in lava niet ----------
  {
    const boven = maak((x, y, z) => (y === 0 ? 4 : (x === 4 && z === 4 && y >= 1 && y <= 20 ? 3 : 0)), 4.5, 1, 4.5);
    for (let i = 0; i < 20; i++) boven.tick({ yaw: 0, sneak: true });
    check('ladder boven lava: niet in lava en geen brand', !boven.inLiquid && !boven.inLava && boven.health === 20 && boven.burning === 0, `hp ${boven.health}`);
  }
  {
    const inLava = maak(metLadder((x, y) => (y >= 1 && y <= 10 ? 4 : 0)), 4.5, 5, 4.5);
    inLava.tick({ yaw: 0, sneak: true });
    check('ladder in lava: lava raakt je wel', inLava.inLiquid && inLava.inLava && inLava.health < 20 && inLava.burning > 0, `hp ${inLava.health}`);
  }

  console.log(fout ? `\n${fout} fout(en)` : `\ntest-ladder: ${ok} controles ok`);
  process.exit(fout ? 1 : 0);
})();
