// Test de blokken onder je voeten (js/rampen/voeten.js) en de twee rampen die ervan afhangen.
//   node scripts/disasters/test-voeten.js
//
// Sta je op de naad tussen twee blokken, dan dragen beide blokken je. De vloer is lava en Brekende grond doen ze
// allebei, maar ÉÉN TEGELIJK (wens gebruiker 2026-12-13): eerst het ene, en als dat klaar is het andere. Zo kun je niet
// op de rand blijven staan, en gaan ze ook niet allemaal tegelijk.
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
      size: [sx, sy, sz], blocks, info, header: { blok: { lava: 0, obsidiaan: 0 } },   // (lava = lucht in deze nepwereld: telt dan niet meer als drager)
      inside: (x, y, z) => x >= 0 && z >= 0 && y >= 0 && x < sx && z < sz && y < sy,
      getBlock: (x, y, z) => w.inside(x, y, z) ? blocks[(y * sz + z) * sx + x] : 0,
    };
    return w;
  }
  const zet = (w, l) => { for (const [x, y, z, v] of l) w.blocks[(y * sz + z) * sx + x] = v; };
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

  // ---------- 2. De vloer is lava: op een naad eerst één blok, daarna het andere ----------
  {
    const w = maakWereld(), s = {}, berichten = [];
    const ctx = { world: w, spelers: () => [speler(10.0, 10.5)], zend: m => berichten.push(m), change: l => zet(w, l) };
    const srv = maakLava();
    srv.start(ctx, s);
    srv.tick(ctx, s);
    check('lava: op de naad eerst maar één blok', s.blokken.size === 1, `${s.blokken.size}`);
    const eerste = [...s.blokken.keys()][0];
    for (let i = 0; i < 200 && s.blokken.has(eerste); i++) srv.tick(ctx, s);
    srv.tick(ctx, s);
    check('lava: daarna het andere blok', s.blokken.size === 1 && !s.blokken.has(eerste), `${s.blokken.size}`);
  }

  // ---------- 3. Brekende grond: op een naad breken beide blokken, één na het andere ----------
  {
    const w = maakWereld(), s = {}, gewijzigd = [];
    const ctx = { world: w, spelers: () => [speler(10.0, 10.5)], zend() {}, change: l => { gewijzigd.push(...l); zet(w, l); } };
    const srv = maakGrond();
    srv.start(ctx, s);
    srv.tick(ctx, s);
    check('brekende grond: op de naad barst eerst maar één blok', s.blokken.size === 1, `${s.blokken.size}`);
    for (let i = 0; i < 3 * 15; i++) srv.tick(ctx, s);
    check('brekende grond: eerst breekt er één', gewijzigd.length === 1, `${gewijzigd.length}`);
    for (let i = 0; i < 4 * 15; i++) srv.tick(ctx, s);
    check('brekende grond: daarna breekt het andere ook', gewijzigd.length === 2, `${gewijzigd.length}: ${gewijzigd.map(b => `${b[0]},${b[2]}`).join(' | ')}`);
  }

  console.log(fout ? `\n${fout} fout(en)` : '\nalles goed');
  process.exit(fout ? 1 : 0);
})();
