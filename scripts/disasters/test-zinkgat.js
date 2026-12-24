// Test het Zinkgat op een vlakke, zelfgemaakte wereld (deterministisch en snel).
//   node scripts/disasters/test-zinkgat.js
//
// Waarom: het gat moet klein beginnen en rustig groeien, en elk blok dat bovenaan een kolom verdwijnt moet eerst
// barsten (de waarschuwing uit de wiki). Met een bol met een vast, diep middelpunt sloeg het gat in één keer een veel
// te grote schijf weg: de barsten waren dan nooit op tijd in beeld. Deze test houdt dat tegen.
(async () => {
  const { maakServer, ZINKGAT: Z } = await import('../../web/disasters/js/rampen/server/zinkgat.js');

  let fout = 0;
  const check = (naam, ok, extra = '') => {
    console.log(`${ok ? 'ok  ' : 'FOUT'} ${naam}${extra ? ` (${extra})` : ''}`);
    if (!ok) fout++;
  };

  // Vlakke wereld: steen van y = 0 tot en met y = 19, lucht erboven.
  const sx = 96, sy = 30, sz = 96, grond = 20;
  const blocks = new Uint8Array(sx * sy * sz);
  for (let y = 0; y < grond; y++) for (let i = 0; i < sx * sz; i++) blocks[y * sx * sz + i] = 1;
  const info = [
    { air: true, boxes: [] },
    { boxes: [[0, 0, 0, 1, 1, 1]], material: { vast: true, vloeibaar: false, sterkte: 10 } },
  ];
  const roof = new Uint16Array(sx * sz).fill(grond);
  const w = { size: [sx, sy, sz], blocks, info, roof };

  const berichten = [], gewijzigd = [];
  const ctx = {
    world: w, tps: 20, random: () => 0.5,
    zend: m => berichten.push(m),
    change: lijst => { for (const [x, y, z, blok] of lijst) { const i = (y * sz + z) * sx + x; if (w.blocks[i] !== blok) { w.blocks[i] = blok; gewijzigd.push(i); } } },
  };
  const srv = maakServer(), s = {};
  srv.start(ctx, s);

  check('het middelpunt ligt in het midden', s.c.x === 48.5 && s.c.z === 48.5, `${s.c.x}, ${s.c.z}`);
  check('het gat begint klein', Math.abs(s.max - Z.gatBoven) < 1e-6 && s.a <= 1, `a ${s.a}, max ${s.max}`);
  check('bij de start is er nog niets weg', gewijzigd.length === 0, `${gewijzigd.length} blokken`);

  // Het gat aan het oppervlak: kolommen waarvan het bovenste blok (y = 19) weg is.
  const openR = y => {
    let r = 0;
    for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++)
      if (w.blocks[y * sx * sz + z * sx + x] === 0) r = Math.max(r, Math.hypot(x + 0.5 - s.c.x, z + 0.5 - s.c.z));
    return r;
  };

  const barst = new Set();       // blokindexen met een barst die de browser al te zien kreeg
  const bovenaan = new Set();
  for (let c = 0; c < sx * sz; c++) bovenaan.add(c);
  let topWeg = 0, topGewaarschuwd = 0;
  const groei = [];
  for (let k = 0; k < 130 * 20; k++) {
    for (const m of berichten.splice(0)) if (m.m) for (const v of m.m) if (v & 7) barst.add(Math.floor(v / 8));
    gewijzigd.length = 0;
    srv.tick(ctx, s);
    for (const i of gewijzigd) {
      const y = Math.floor(i / (sx * sz)), c = i % (sx * sz);
      if (y === 19 && bovenaan.has(c)) {
        bovenaan.delete(c);
        topWeg++;
        if (barst.has(i)) topGewaarschuwd++;
      }
    }
    if (k % 20 === 0) groei.push(openR(19));
  }

  check('na 1 s is het gat ±1', groei[1] <= 2, `straal ${groei[1].toFixed(1)}`);
  check('het gat groeit gelijkmatig (nergens een sprong)', groei.every((r, i) => i === 0 || r >= groei[i - 1] - 0.01), '');
  check('na ~5 s is het gat nog klein', groei[5] < 4, `straal ${groei[5].toFixed(1)} na 5 s`);
  const na40 = Z.start + 40 * Z.snelheid;
  check(`na ~40 s is het gat ±${na40.toFixed(0)}`, Math.abs(groei[40] - na40) < 1.5, `straal ${groei[40].toFixed(1)} na 40 s`);
  check(`aan het eind is het gat boven ±${Z.gatBoven}`, Math.abs(openR(19) - Z.gatBoven) < 1, `straal ${openR(19).toFixed(1)}`);
  check(`aan het eind is de bodem ook open (±${Z.gatBoven})`, Math.abs(openR(0) - Z.gatBoven) < 1.5, `straal ${openR(0).toFixed(1)}`);
  check('de ramp groeit niet meer na het eind', s.a === s.max, `a ${s.a}`);

  // Eindfase: de server zegt dat het gat 2x zo snel groeit; het browser-deel moet dan dezelfde straal houden.
  {
    const srv2 = maakServer(), s2 = {}, uit = [];
    const w2 = { size: [sx, sy, sz], blocks: new Uint8Array(sx * sy * sz).fill(1, 0, sx * sz * grond), info, roof };
    const ctx2 = { world: w2, tps: 20, random: () => 0.5, zend: m => uit.push(m), change: () => {} };
    srv2.start(ctx2, s2);
    const { zinkgat } = await import('../../web/disasters/js/rampen/zinkgat.js');
    let ringen = 0;
    const def = zinkgat(), b = {}, ctxB = { tps: 20, player: () => null, effecten: { ring() { ringen++; }, kruimels() {} }, world: { size: [sx, sy, sz], markeerBlok() {}, blokMarkering: { aan() {}, uit() {}, bijwerken() {} } } };
    def.start(ctxB, b);
    let ergst = 0;
    for (let k = 0; k < 900; k++) {
      if (k === 400) srv2.eindfase(ctx2, s2);
      for (const m of uit.splice(0)) def.ontvang(ctxB, b, m);
      srv2.tick(ctx2, s2); def.tick(ctxB, b);
      ergst = Math.max(ergst, Math.abs(b.a - s2.a));
    }
    const tijdens = ringen;
    while (b.a < b.max) def.tick(ctxB, b);
    ringen = 0;
    for (let k = 0; k < 200; k++) def.tick(ctxB, b);
    check('de stofring pulst tijdens het groeien en stopt daarna', tijdens > 10 && ringen === 0, `${tijdens} tijdens, ${ringen} erna`);
    check('eindfase: browser en server houden dezelfde straal', ergst < 0.05 && srv2.toestand(ctx2, s2).groei === 2, `verschil ${ergst.toFixed(3)}, straal ${s2.a.toFixed(1)}`);
  }

  // Elk bovenste blok moet eerst minstens één keer gebarsten zijn (het eerste blok valt samen met de start weg).
  const deel = topGewaarschuwd / Math.max(1, topWeg);
  check('bovenste blokken barsten vóór ze weg zijn', deel >= 0.98, `${topGewaarschuwd} van ${topWeg} (${(100 * deel).toFixed(1)}%)`);

  // De snelle lokale licht-update (world.js/light.js, gebruikt voor het weghalen van blokken) moet exact dezelfde
  // dag- en lamplichten geven als een volledige herberekening. Kleine kamer met dak, vloer, een lamp en glas/water.
  const { computeLight, lightRegion, updateLight } = await import('../../web/disasters/js/light.js');
  const gx = 24, gy = 16, gz = 24, gsize = [gx, gy, gz];
  const gb = new Uint8Array(gx * gy * gz);
  const gi = (x, y, z) => (y * gz + z) * gx + x;
  for (let z = 0; z < gz; z++) for (let x = 0; x < gx; x++) {
    for (let y = 0; y < 4; y++) gb[gi(x, y, z)] = 1;                 // vloer
    if (x === 0 || z === 0 || x === gx - 1 || z === gz - 1) for (let y = 4; y < 12; y++) gb[gi(x, y, z)] = 1;  // muren
    gb[gi(x, 12, z)] = 1;                                             // dak
  }
  gb[gi(5, 5, 5)] = 2;                                                // lamp
  gb[gi(10, 5, 10)] = 3;                                              // dempend blok (glas/water)
  const gprops = [
    { blocksLight: false, lightCost: 1, emits: 0 },
    { blocksLight: true, lightCost: 1, emits: 0 },
    { blocksLight: false, lightCost: 1, emits: 15 },
    { blocksLight: false, lightCost: 2, emits: 0 },
  ];
  let { sky: gsky, lamp: glamp } = computeLight(gsize, gb, gprops);
  const lichtProef = (naam, weg, alleenWeg) => {
    const changed = [], box = { x0: Infinity, y0: Infinity, z0: Infinity, x1: -1, y1: -1, z1: -1 };
    for (const [x, y, z, blok] of weg) {
      const i = gi(x, y, z);
      gb[i] = blok; changed.push(i);
      if (x < box.x0) box.x0 = x; if (x > box.x1) box.x1 = x;
      if (y < box.y0) box.y0 = y; if (y > box.y1) box.y1 = y;
      if (z < box.z0) box.z0 = z; if (z > box.z1) box.z1 = z;
    }
    updateLight(gsize, gb, gprops, gsky, glamp, lightRegion(gsize, box), changed, alleenWeg);
    const ref = computeLight(gsize, gb, gprops);
    let ds = 0, dl = 0;
    for (let i = 0; i < gb.length; i++) { if (ref.sky[i] !== gsky[i]) ds++; if (ref.lamp[i] !== glamp[i]) dl++; }
    check(naam, ds === 0 && dl === 0, `daglicht ${ds}, lamplicht ${dl} verschillen`);
  };
  lichtProef('licht-update bij weghalen = volledige herberekening', [
    [8, 12, 8, 0], [9, 12, 8, 0], [8, 12, 9, 0], [10, 12, 10, 0],       // gaten in het dak
    [10, 5, 10, 0],                                                     // dempend blok weg
  ], true);
  lichtProef('licht-update bij lamp weghalen = volledige herberekening', [[5, 5, 5, 0]], true);
  lichtProef('licht-update bij plaatsen = volledige herberekening', [
    [5, 5, 5, 2], [10, 5, 10, 3], [3, 5, 3, 1], [4, 5, 3, 1], [8, 12, 8, 1],
  ], false);

  console.log(fout ? `\n${fout} fout(en)` : '\nalles goed');
  process.exit(fout ? 1 : 0);
})();
