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

  // Elk bovenste blok moet eerst minstens één keer gebarsten zijn (het eerste blok valt samen met de start weg).
  const deel = topGewaarschuwd / Math.max(1, topWeg);
  check('bovenste blokken barsten vóór ze weg zijn', deel >= 0.98, `${topGewaarschuwd} van ${topWeg} (${(100 * deel).toFixed(1)}%)`);

  console.log(fout ? `\n${fout} fout(en)` : '\nalles goed');
  process.exit(fout ? 1 : 0);
})();
