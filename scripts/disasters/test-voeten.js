// Test de blokken onder je voeten (js/rampen/voeten.js) en de twee rampen die ervan afhangen.
//   node scripts/disasters/test-voeten.js
//
// Sta je op de naad tussen twee blokken, dan dragen beide blokken je: De vloer is lava én Brekende grond moeten ze
// allebei doen (op een hoekpunt vier). Binnen één blok blijft het er één. Zo kun je niet op de rand blijven staan
// terwijl er maar één blok verandert, en breekt er ook niets als het dichtstbijzijnde blok niet veranderbaar is.
(async () => {
  const { blokkenOnderVoeten } = await import('../../web/disasters/js/rampen/voeten.js');
  const { maakServer: maakLava } = await import('../../web/disasters/js/rampen/server/vloerlava.js');
  const { maakServer: maakGrond } = await import('../../web/disasters/js/rampen/server/brekendegrond.js');

  let fout = 0;
  const check = (naam, ok, extra = '') => {
    console.log(`${ok ? 'ok  ' : 'FOUT'} ${naam}${extra ? ` (${extra})` : ''}`);
    if (!ok) fout++;
  };

  const sx = 20, sy = 10, sz = 20;
  function maakWereld() {
    const blocks = new Uint8Array(sx * sy * sz).fill(1);   // alles steen (palet 1)
    const info = [
      { air: true, boxes: [] },
      { boxes: [[0, 0, 0, 1, 1, 1]], material: { vast: true, vloeibaar: false, sterkte: 10 } },
    ];
    const w = {
      size: [sx, sy, sz], blocks, info,
      inside: (x, y, z) => x >= 0 && z >= 0 && y >= 0 && x < sx && z < sz && y < sy,
      getBlock: (x, y, z) => w.inside(x, y, z) ? blocks[(y * sz + z) * sx + x] : 0,
    };
    return w;
  }
  // Voeten op 5.0 = bovenkant van de stenen laag y = 4.
  const speler = (x, z) => ({ pos: { x, y: 5.0, z, grond: true } });
  const plekken = (w, p) => blokkenOnderVoeten(w, p).map(b => `${b.x},${b.z}`).sort();

  // ---------- 1. blokkenOnderVoeten: één blok, op een naad twee, op een hoekpunt vier ----------
  {
    const w = maakWereld();
    check('midden van één blok: één blok', JSON.stringify(plekken(w, speler(10.5, 10.5))) === JSON.stringify(['10,10']),
      plekken(w, speler(10.5, 10.5)).join(' | '));
    check('op een naad: twee blokken', JSON.stringify(plekken(w, speler(10.0, 10.5))) === JSON.stringify(['10,10', '9,10']),
      plekken(w, speler(10.0, 10.5)).join(' | '));
    check('op een hoekpunt: vier blokken', plekken(w, speler(10.0, 10.0)).length === 4, plekken(w, speler(10.0, 10.0)).join(' | '));
  }

  // ---------- 2. De vloer is lava: op een naad kleuren beide blokken ----------
  {
    const w = maakWereld(), s = {}, berichten = [];
    const ctx = { world: w, spelers: () => [speler(10.0, 10.5)], zend: m => berichten.push(m), change() {} };
    const srv = maakLava();
    srv.start(ctx, s);
    srv.tick(ctx, s);
    check('lava: twee blokken op de naad', s.blokken.size === 2, `${s.blokken.size}`);
  }

  // ---------- 3. Brekende grond: op een naad barsten en breken beide blokken ----------
  {
    const w = maakWereld(), s = {}, gewijzigd = [];
    const ctx = { world: w, spelers: () => [speler(10.0, 10.5)], zend() {}, change: l => gewijzigd.push(...l) };
    const srv = maakGrond();
    srv.start(ctx, s);
    srv.tick(ctx, s);
    check('brekende grond: twee blokken barsten op de naad', s.blokken.size === 2, `${s.blokken.size}`);
    for (let i = 0; i < 3 * 15; i++) srv.tick(ctx, s);
    check('brekende grond: beide blokken breken', gewijzigd.length === 2, `${gewijzigd.length}: ${gewijzigd.map(b => `${b[0]},${b[2]}`).join(' | ')}`);
  }

  console.log(fout ? `\n${fout} fout(en)` : '\nalles goed');
  process.exit(fout ? 1 : 0);
})();
