// Test de Bliksem-waarschuwing (browser-deel): vonken op het doel en, binnen 12 blokken, één melding in de actiebalk.
//   node scripts/disasters/test-bliksem.js
// De flitsduur zelf staat in js/effecten.js (EFFECT.stralDuur); die is hier niet te laden zonder Three.
(async () => {
  const { bliksem } = await import('../../web/disasters/js/rampen/bliksem.js');

  let fout = 0;
  const check = (naam, ok, extra = '') => {
    console.log(`${ok ? 'ok  ' : 'FOUT'} ${naam}${extra ? ` (${extra})` : ''}`);
    if (!ok) fout++;
  };

  const world = { size: [100, 20, 100], roof: new Uint16Array(100 * 100).fill(10) };
  const maakCtx = (x, z) => {
    const uit = { vonken: 0, meldingen: [] };
    return { uit, ctx: {
      world, tps: 20, player: () => ({ pos: { x, y: 12, z }, dead: false }),
      effecten: { vonken: () => uit.vonken++ }, lucht: { tint() {} },
      melding: (tekst, stay) => uit.meldingen.push({ tekst, stay }),
    } };
  };

  // Dichtbij: binnen 12 blokken één melding, en vonken op het doel.
  {
    const { ctx, uit } = maakCtx(10, 10);
    const ramp = bliksem(), s = {};
    ramp.start(ctx, s);
    ramp.ontvang(ctx, s, { plan: [14, 10, 20] });
    for (let i = 0; i < 19; i++) ramp.tick(ctx, s);
    check('dichtbij: vonken als waarschuwing', uit.vonken > 0, `${uit.vonken}`);
    check('dichtbij: precies één melding', uit.meldingen.length === 1, `${uit.meldingen.length}`);
    check('dichtbij: de melding zegt BLIKSEM', JSON.stringify(uit.meldingen[0]?.tekst).includes('BLIKSEM'), JSON.stringify(uit.meldingen[0]));
    check('dichtbij: de melding blijft tot de inslag', uit.meldingen[0]?.stay >= 1, `${uit.meldingen[0]?.stay}`);
  }

  // Ver weg: geen melding (de vonken zijn er wel).
  {
    const { ctx, uit } = maakCtx(10, 10);
    const ramp = bliksem(), s = {};
    ramp.start(ctx, s);
    ramp.ontvang(ctx, s, { plan: [60, 60, 20] });
    for (let i = 0; i < 19; i++) ramp.tick(ctx, s);
    check('ver weg: geen melding', uit.meldingen.length === 0, `${uit.meldingen.length}`);
    check('ver weg: wel vonken', uit.vonken > 0, `${uit.vonken}`);
  }

  // Twee inslagen in de wachtrij: de melding van de eerste verdwijnt netjes bij het opschuiven.
  {
    const { ctx, uit } = maakCtx(10, 10);
    const ramp = bliksem(), s = {};
    ramp.start(ctx, s);
    ramp.ontvang(ctx, s, { plan: [12, 10, 4] });    // dichtbij, slaat snel in
    ramp.ontvang(ctx, s, { plan: [14, 10, 20] });   // ook dichtbij
    for (let i = 0; i < 19; i++) ramp.tick(ctx, s);
    check('twee inslagen: één melding per inslag', uit.meldingen.length === 2, `${uit.meldingen.length}`);
  }

  console.log(fout ? `\n${fout} fout(en)` : '\nalles goed');
  process.exit(fout ? 1 : 0);
})();
