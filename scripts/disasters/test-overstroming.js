// Test de schade van de Overstroming in de browser (js/rampen/overstroming.js), met de echte speler-natuurkunde:
//   node scripts/disasters/test-overstroming.js
// Waarom: aan het oppervlak zwemmen bobt de speler om de paar ticks boven water. Met een teller die per droge
// tick terug naar 0 ging, kreeg je daar nooit schade (het water raakte je wel). Nu loopt de teller door.
(async () => {
  const { overstroming, OVERSTROMING } = await import('../../web/disasters/js/rampen/overstroming.js');
  const { Player } = await import('../../web/disasters/js/player.js');

  let fout = 0;
  const check = (naam, ok, extra = '') => {
    console.log(`${ok ? 'ok  ' : 'FOUT'} ${naam}${extra ? ` (${extra})` : ''}`);
    if (!ok) fout++;
  };

  // Platte testwereld: steen t/m y=24, water y=25..39 (bovenste waterlaag 39, peil 40 = eerste droge laag).
  const LEVEL = 40;
  const world = {
    version: 0, header: { markers: {} }, size: [41, 60, 41],
    getBlock(x, y, z) {
      if (x < 0 || z < 0 || x > 40 || z > 40 || y < 0) return 0;
      if (y === 44 && x >= 15 && x <= 25 && z >= 15 && z <= 25) return 1;   // plateau boven water (droge kant)
      return y <= 24 ? 1 : y <= LEVEL - 1 ? 2 : 0;
    },
  };
  // botsingstabel zoals collisionTable() hem maakt: lucht, steen (vast blok) en water (vloeibaar, geen botsing)
  const steen = [{ 0: 0, 1: 0, 2: 0, 3: 1, 4: 1, 5: 1, tall: false, bouncy: false }];
  const table = [
    { boxes: [], mat: 'lucht' },
    { boxes: steen, mat: 'steen' },
    { boxes: [], liquid: true, mat: 'water' },
  ];

  const ramp = overstroming();
  const ctx = p => ({ player: () => p });
  const maakSpeler = y => {
    const p = new Player(world, table);
    p.pos = { x: 20, y, z: 20 };
    p.unstick();
    return p;
  };
  // 1 tick speler + 1 tick ramp, zoals de pagina ze per frame afwisselt.
  const tik = (p, s, n, invoer = {}) => {
    for (let i = 0; i < n; i++) { p.tick({ yaw: 0, jump: false, ...invoer }); ramp.tick(ctx(p), s); }
  };
  const start = p => { const s = { level: 0, hurt: 0 }; ramp.start(ctx(p), s); s.level = LEVEL; return s; };

  // 1. Zwemmen aan het oppervlak (kop om de paar ticks boven water): moet schade geven, net als diep.
  {
    const p = maakSpeler(LEVEL - 1.5), s = start(p);
    let nat = 0;
    for (let i = 0; i < 100; i++) { p.tick({ yaw: 0, jump: true }); if (p.inLiquid) nat++; ramp.tick(ctx(p), s); }
    check('aan het oppervlak zwemmen kost schade', p.health < 20, `hp ${p.health} na 5 s (${nat}/100 ticks nat, y ${p.pos.y.toFixed(2)})`);
    check('ongeveer ½ hart per 0,5 s (2 hart/s)', p.health <= 12 && p.health >= 8, `hp ${p.health} na 5 s`);
  }

  // 2. Diep onder water: dezelfde snelheid.
  {
    const p = maakSpeler(30), s = start(p);
    tik(p, s, 100);
    check('diep onder water: ook 2 hart/s', p.health <= 12 && p.health >= 8, `hp ${p.health} na 5 s`);
  }

  // 3. Droog op de kant: geen schade, en de teller blijft op 0.
  {
    const p = maakSpeler(45), s = start(p);
    tik(p, s, 100);
    check('droog op de kant: geen schade', p.health === 20 && s.hurt === 0, `hp ${p.health}, hurt ${s.hurt}, y ${p.pos.y.toFixed(2)}`);
  }

  // 4. Water dat hoger ligt dan de vloed (fontein): geen schade.
  {
    const p = maakSpeler(LEVEL + 3), s = start(p);
    for (let i = 0; i < 100; i++) { p.inLiquid = true; p.pos.y = LEVEL + 3; ramp.tick(ctx(p), s); }
    check('hoger water (fontein): geen schade', p.health === 20, `hp ${p.health}`);
  }

  // 5. Eén keer met een randje in het water en er meteen weer uit: één keer ½ hart, daarna niets.
  {
    const p = maakSpeler(45), s = start(p);
    p.inLiquid = true; p.pos.y = LEVEL - 0.2; ramp.tick(ctx(p), s);
    check('een randje water kost meteen ½ hart (zoals Hypixel)', p.health === 19, `hp ${p.health}`);
    p.pos = { x: 20, y: 45, z: 20 };
    p.inLiquid = false;
    p.vel = { x: 0, y: 0, z: 0 };
    tik(p, s, 100);
    check('daarna op de kant geen schade meer', p.health === 19, `hp ${p.health}, y ${p.pos.y.toFixed(2)}`);
  }

  check('tempo staat in de constante', OVERSTROMING.schade === 1 && OVERSTROMING.schadeElke === 10,
    `schade ${OVERSTROMING.schade} per ${OVERSTROMING.schadeElke} ticks`);

  console.log(fout ? `\n${fout} fout(en)` : '\nalles goed');
  process.exit(fout ? 1 : 0);
})();
