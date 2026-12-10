// Test de Zuurregen-animatie (server-deel): een blok barst eerst 3 stappen en wordt daarna pas weggehaald.
//   node scripts/disasters/test-zuurregen.js
// De browser tekent die stappen (world.markeerBlok); hier controleren we de berichten en de volgorde.
(async () => {
  const { ZUURREGEN, maakServer } = await import('../../web/disasters/js/rampen/server/zuurregen.js');

  let fout = 0;
  const check = (naam, ok, extra = '') => {
    console.log(`${ok ? 'ok  ' : 'FOUT'} ${naam}${extra ? ` (${extra})` : ''}`);
    if (!ok) fout++;
  };

  // Eén kolom, één blok dat met één dosis al genoeg zuur heeft. random = 0 raakt steeds die kolom.
  const size = [1, 4, 1];
  const blocks = new Uint8Array(4); blocks[1] = 1;
  const info = [{ air: true }, { material: { sterkte: 0.001 } }];
  const world = { size, blocks, roof: new Uint16Array([2]), info };
  const berichten = [], changes = [];
  const ctx = {
    world, tps: 20, random: () => 0,
    zend: m => berichten.push(m),
    change: l => { changes.push(l); for (const [x, y, z, b] of l) blocks[(y * size[2] + z) * size[0] + x] = b; },
  };

  const srv = maakServer(), s = {};
  srv.start(ctx, s);
  const kodes = [];
  let toestand = null;
  const ticks = 3 * ZUURREGEN.kraakPerStap + ZUURREGEN.flushElke + 2;
  for (let tick = 1; tick <= ticks; tick++) {
    srv.tick(ctx, s);
    for (const m of berichten) if (m.m) kodes.push(...m.m.map(v => [tick, v & 7]));
    berichten.length = 0;
    if (tick === 2) toestand = srv.toestand(ctx, s);
  }

  check('3 barststappen en dan breken', [1, 2, 3, 4].every(k => kodes.some(([, code]) => code === k)), kodes.map(([t, c]) => `${t}:${c}`).join(' '));
  check('de stappen komen in volgorde', (() => {
    const codes = kodes.map(([, c]) => c);
    return codes.indexOf(1) < codes.indexOf(2) && codes.indexOf(2) < codes.indexOf(3) && codes.indexOf(3) < codes.indexOf(4);
  })(), kodes.map(([, c]) => c).join(','));
  check('pas na stap 3 wordt het blok weggehaald', changes.length === 1 && changes[0].length === 1
    && kodes.find(([, c]) => c === 4)?.[0] > kodes.find(([, c]) => c === 3)?.[0],
    `changes ${JSON.stringify(changes)}, laatste ${JSON.stringify(kodes.at(-1))}`);
  check('toestand() voor laatkomers geeft de barst', Array.isArray(toestand?.m) && (toestand.m[0] & 7) === 1, JSON.stringify(toestand));

  console.log(fout ? `\n${fout} fout(en)` : '\nalles goed');
  process.exit(fout ? 1 : 0);
})();
