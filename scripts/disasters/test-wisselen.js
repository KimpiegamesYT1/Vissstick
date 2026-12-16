// Test Wisselen (Swappage): het server-deel en het browser-deel, deterministisch en zonder Three.js.
//   node scripts/disasters/test-wisselen.js
//
// 1. Server met 2, 3 en 5 spelers: er wordt echt gewisseld, de paren krijgen elkaars oude coördinaten, bij een oneven
//    aantal blijft er precies één speler staan en elk bericht is gewone JSON.
// 2. Alleen levende spelers met een veilige plek: dode spelers en spelers in de lucht (zonder wereld) worden nooit
//    verplaatst of als bestemming gebruikt. Met een wereld doen spelers die springen/zwemmen wel mee; boven lava of
//    de leegte niet.
// 3. De ramp stopt zelf na de duur (normaal binnen 45 s en na 3 wissels, met 5 s doodsvenster) en doet daarna niets
//    meer; toestand() geeft de resterende tijd voor laatkomers.
// 4. Eén speler (oefenmodus): geen wissel, geen teleport, wel netjes stoppen.
// 5. Browser-deel: titel, vonken bij de oude plekken, actiebalk met countdown en "Je bent van plek geruild!",
//    oorzaak() maakt van val/void binnen 5 s 'wisselen' (en daarna niet meer), en de tick stopt na de duur.
(async () => {
  const { WISSELEN, maakServer } = await import('../../web/disasters/js/rampen/server/wisselen.js');
  const { wisselen } = await import('../../web/disasters/js/rampen/wisselen.js');

  let fout = 0;
  const check = (naam, ok, extra = '') => {
    console.log(`${ok ? 'ok  ' : 'FOUT'} ${naam}${extra ? ` (${extra})` : ''}`);
    if (!ok) fout++;
  };
  const TPS = 20;

  // ---------- Nep-server: spelers met levende/grond-vlag, teleporten die de positie echt bijwerkt ----------
  function maakSctx(spelers, wereld = null) {
    const berichten = [], teleporten = [];
    return {
      berichten, teleporten,
      ctx: {
        tps: TPS,
        random: () => 0.5,   // vast: dezelfde shuffle en hetzelfde interval bij elke run
        world: wereld,
        spelers: () => spelers.map(p => ({ id: p.id, naam: p.id, levend: p.levend !== false,
          pos: { ...p.pos } })),
        zend: m => berichten.push(m),
        teleporteer(id, x, y, z) {
          teleporten.push([id, x, y, z]);
          const p = spelers.find(q => q.id === id);
          if (!p || p.levend === false) return false;
          p.pos = { ...p.pos, x, y, z };
          return true;
        },
      },
    };
  }

  function draai(srv, ctx, s, ticks) {
    for (let i = 1; i <= ticks; i++) {
      const uit = srv.tick(ctx, s, i / TPS);
      if (uit === 'klaar') return i;
    }
    return -1;
  }

  function jsonVeilig(v, diepte = 0) {
    if (diepte > 10) return false;
    if (v === undefined) return true;
    if (typeof v === 'function' || typeof v === 'symbol' || typeof v === 'bigint') return false;
    if (typeof v === 'number') return Number.isFinite(v);
    if (v === null || typeof v !== 'object') return true;
    if (ArrayBuffer.isView(v) || v instanceof Map || v instanceof Set || v instanceof Date) return false;
    if (Array.isArray(v)) return v.every(x => jsonVeilig(x, diepte + 1));
    if (Object.getPrototypeOf(v) !== Object.prototype && Object.getPrototypeOf(v) !== null) return false;
    return Object.values(v).every(x => jsonVeilig(x, diepte + 1));
  }

  const spelers = (n, y = 10) => Array.from({ length: n }, (_, i) => ({
    id: String.fromCharCode(97 + i), levend: true,
    pos: { x: i * 10, y, z: i * 10, grond: true },
  }));

  // ---------- 1. Twee spelers: echt wisselen met elkaars coördinaten ----------
  {
    const p = spelers(2);
    const { ctx, berichten, teleporten } = maakSctx(p);
    const srv = maakServer(), s = {};
    srv.start(ctx, s);
    check('start meldt de eerste wissel', berichten.length === 1 && berichten[0].start === 1 && berichten[0].rest === WISSELEN.eerste,
      JSON.stringify(berichten[0]));
    draai(srv, ctx, s, WISSELEN.eerste * TPS);
    const a = teleporten.find(t => t[0] === 'a'), b = teleporten.find(t => t[0] === 'b');
    check('2 spelers: er is echt gewisseld', teleporten.length === 2, `${teleporten.length} teleports`);
    check('a staat op de oude plek van b', !!a && a[1] === 10 && a[2] === 10 && a[3] === 10, JSON.stringify(a));
    check('b staat op de oude plek van a', !!b && b[1] === 0 && b[2] === 10 && b[3] === 0, JSON.stringify(b));
    check('de serverposities zijn bijgewerkt', p[0].pos.x === 10 && p[1].pos.x === 0);
    const w = berichten.find(m => m.wissel === 1);
    check('één wisselbericht met de oude plekken', !!w && Array.isArray(w.p) && w.p.length === 6, JSON.stringify(w));
    check('wisselbericht is JSON-veilig', berichten.every(m => jsonVeilig(m)));
    check('wisselbericht overleeft JSON', berichten.every(m => jsonVeilig(JSON.parse(JSON.stringify(m)))));
  }

  // ---------- 2. Drie spelers: twee wisselen, één blijft staan ----------
  {
    const p = spelers(3), voor = p.map(q => ({ ...q.pos }));
    const { ctx, teleporten } = maakSctx(p);
    const srv = maakServer(), s = {};
    srv.start(ctx, s);
    draai(srv, ctx, s, WISSELEN.eerste * TPS);
    const bewogen = new Set(teleporten.map(t => t[0]));
    const blijven = p.filter(q => !bewogen.has(q.id));
    check('3 spelers: precies twee teleports', teleporten.length === 2, `${teleporten.length}`);
    check('3 spelers: precies één blijft staan', blijven.length === 1, `${blijven.length}`);
    const i = p.indexOf(blijven[0]);
    check('3 spelers: de blijver staat nog op zijn oude plek', blijven[0].pos.x === voor[i].x && blijven[0].pos.z === voor[i].z);
    const oud = new Set(voor.map(q => `${q.x},${q.y},${q.z}`));
    check('3 spelers: elke bestemming is een oude plek', teleporten.every(t => oud.has(`${t[1]},${t[2]},${t[3]}`)));
  }

  // ---------- 3. Vijf spelers: vier wisselen, één blijft staan ----------
  {
    const p = spelers(5), voor = p.map(q => ({ ...q.pos }));
    const { ctx, teleporten } = maakSctx(p);
    const srv = maakServer(), s = {};
    srv.start(ctx, s);
    draai(srv, ctx, s, WISSELEN.eerste * TPS);
    const bewogen = new Set(teleporten.map(t => t[0]));
    const blijven = p.filter(q => !bewogen.has(q.id));
    check('5 spelers: vier teleports', teleporten.length === 4, `${teleporten.length}`);
    check('5 spelers: precies één blijft staan', blijven.length === 1, `${blijven.length}`);
    const i = p.indexOf(blijven[0]);
    check('5 spelers: de blijver staat nog op zijn oude plek', blijven[0].pos.x === voor[i].x && blijven[0].pos.z === voor[i].z);
    const oud = new Set(voor.map(q => `${q.x},${q.y},${q.z}`));
    check('5 spelers: elke bestemming is een oude plek', teleporten.every(t => oud.has(`${t[1]},${t[2]},${t[3]}`)));
    const dubbel = new Set(teleporten.map(t => `${t[1]},${t[2]},${t[3]}`));
    check('5 spelers: niemand naar dezelfde plek', dubbel.size === teleporten.length, `${dubbel.size} van ${teleporten.length}`);
  }

  // ---------- 4. Alleen levend en op de grond ----------
  {
    const p = [
      { id: 'a', levend: true, pos: { x: 0, y: 10, z: 0, grond: true } },
      { id: 'b', levend: true, pos: { x: 10, y: 10, z: 10, grond: true } },
      { id: 'c', levend: true, pos: { x: 20, y: 10, z: 20, grond: true } },
      { id: 'dood', levend: false, pos: { x: 30, y: 10, z: 30, grond: true } },
      { id: 'lucht', levend: true, pos: { x: 40, y: 30, z: 40, grond: false } },
    ];
    const { ctx, teleporten } = maakSctx(p);
    const srv = maakServer(), s = {};
    srv.start(ctx, s);
    draai(srv, ctx, s, WISSELEN.eerste * TPS);
    const ids = teleporten.map(t => t[0]);
    check('dode speler wordt niet verplaatst', !ids.includes('dood'));
    check('speler in de lucht wordt niet verplaatst', !ids.includes('lucht'));
    check('niemand wordt naar de dode of de luchtspeler gezet', teleporten.every(t =>
      !(t[1] === 30 && t[3] === 30) && !(t[1] === 40 && t[3] === 40)));
    check('van de drie op de grond wisselen er twee', teleporten.length === 2 && ids.every(id => ['a', 'b', 'c'].includes(id)),
      `${teleporten.length}: ${ids.join(',')}`);
  }

  // ---------- 4b. Springen/zwemmen boven veilige grond telt mee; lava en de leegte niet ----------
  {
    // Wereld: grond op y=9 (vast), lava in kolom x=20, niets in kolom x=30 (leegte), water in kolom x=40 (y=0..9),
    // en een hoge vloer op y=0 ver weg onder x=50 (te diep vallen).
    const info = [
      { air: true },
      { material: { vast: true }, solidFull: true },
      { water: true },
      { lava: true },
    ];
    const wereld = {
      size: [60, 20, 60], info,
      getBlock(x, y, z) {
        if (x < 0 || y < 0 || z < 0 || x >= 60 || y >= 20 || z >= 60) return 0;
        if (x === 20) return y === 9 ? 3 : 0;            // lava onder de speler
        if (x === 30) return 0;                           // leegte
        if (x === 40) return y <= 9 ? 2 : 0;              // water
        if (x === 50) return y === 0 ? 1 : 0;             // vloer 10+ blokken diep
        return y === 9 ? 1 : 0;                           // vaste grond voor de rest
      },
    };
    const p = [
      { id: 'a', levend: true, pos: { x: 0, y: 10, z: 0, grond: true } },
      { id: 'b', levend: true, pos: { x: 10, y: 11.5, z: 10, grond: false } },   // springt boven steen
    ];
    const { ctx, teleporten } = maakSctx(p, wereld);
    const srv = maakServer(), s = {};
    srv.start(ctx, s);
    draai(srv, ctx, s, WISSELEN.eerste * TPS);
    const ids = teleporten.map(t => t[0]);
    check('springer telt mee: beide spelers wisselen', teleporten.length === 2 && ids.includes('a') && ids.includes('b'),
      `${teleporten.length}: ${ids.join(',')}`);

    const q = [
      { id: 'a', levend: true, pos: { x: 0, y: 10, z: 0, grond: true } },
      { id: 'b', levend: true, pos: { x: 20, y: 10, z: 20, grond: false } },       // boven lava
      { id: 'c', levend: true, pos: { x: 30, y: 10, z: 30, grond: false } },       // boven de leegte
      { id: 'd', levend: true, pos: { x: 50, y: 10, z: 50, grond: false } },       // te diep vallen
      { id: 'e', levend: true, pos: { x: 40, y: 10, z: 40, grond: false } },       // zwemt in water
    ];
    const r = maakSctx(q, wereld);
    const srv2 = maakServer(), s2 = {};
    srv2.start(r.ctx, s2);
    draai(srv2, r.ctx, s2, WISSELEN.eerste * TPS);
    const ids2 = r.teleporten.map(t => t[0]);
    check('boven lava/leegte/te diep niet, zwemmer wel', ids2.length === 2 && !ids2.includes('b') && !ids2.includes('c')
      && !ids2.includes('d') && ids2.includes('e') && ids2.includes('a'), ids2.join(','));
    check('niemand naar lava, leegte of diepe val', r.teleporten.every(t => ![20, 30, 50].includes(Math.round(t[1]))),
      JSON.stringify(r.teleporten));
  }

  // ---------- 5. Duur, max 3 wissels, toestand voor laatkomers, daarna niets meer ----------
  {
    const p = spelers(2);
    const { ctx, berichten, teleporten } = maakSctx(p);
    const srv = maakServer(), s = {};
    srv.start(ctx, s);
    check('toestand bij de start: 5 s', JSON.stringify(srv.toestand(ctx, s)) === JSON.stringify({ rest: WISSELEN.eerste }),
      JSON.stringify(srv.toestand(ctx, s)));
    for (let i = 0; i < 50; i++) srv.tick(ctx, s, i / TPS);
    check('toestand telt af', srv.toestand(ctx, s).rest === 3, JSON.stringify(srv.toestand(ctx, s)));

    let stopOp = -1;
    for (let i = 51; i <= 2000; i++) {
      if (srv.tick(ctx, s, i / TPS) === 'klaar') { stopOp = i; break; }
    }
    const wissels = berichten.filter(m => m.wissel === 1);
    check('stopt zelf binnen 45 s', stopOp > 0 && stopOp <= WISSELEN.totaal * TPS, `tick ${stopOp}`);
    check('hooguit 3 wissels', wissels.length <= WISSELEN.max, `${wissels.length}`);
    check('en er is echt gewisseld', wissels.length >= 1 && teleporten.length >= 2, `${wissels.length} wissels`);
    check('toestand na het laatste bericht is 0 s', srv.toestand(ctx, s).rest === 0, JSON.stringify(srv.toestand(ctx, s)));
    const nBer = berichten.length, nTel = teleporten.length;
    for (let i = 0; i < 100; i++) srv.tick(ctx, s, (stopOp + i) / TPS);
    check('na het stoppen geen berichten of teleports meer', berichten.length === nBer && teleporten.length === nTel,
      `${berichten.length - nBer} berichten, ${teleporten.length - nTel} teleports`);
  }

  // ---------- 6. Eén speler (oefenmodus): niets te wisselen, wel netjes stoppen ----------
  {
    const p = spelers(1);
    const { ctx, berichten, teleporten } = maakSctx(p);
    const srv = maakServer(), s = {};
    srv.start(ctx, s);
    const stopOp = draai(srv, ctx, s, 2000);
    check('1 speler: geen wisselbericht', !berichten.some(m => m.wissel === 1));
    check('1 speler: geen teleport', teleporten.length === 0, `${teleporten.length}`);
    check('1 speler: stopt zelf binnen 45 s', stopOp > 0 && stopOp <= WISSELEN.totaal * TPS, `tick ${stopOp}`);
  }

  // ---------- 7. Browser-deel: titel, vonken, balk, oorzaak en de duur ----------
  {
    const ramp = wisselen();
    check('browser: id, naam, soort en kleur', ramp.id === 'wisselen' && ramp.naam === 'Wisselen'
      && ramp.soort === 'secundair' && ['wit', 'grijs', 'rood', 'oranje', 'geel', 'groen', 'blauw', 'paars', 'cyaan'].includes(ramp.kleur));
    check('browser: heeft een server-deel', !!ramp.server && typeof ramp.server.tick === 'function');

    const hud = { titels: [], title(a, b, o) { this.titels.push({ a, b, o }); } };
    const vonken = [];
    const effecten = { vonken(x, y, z, n, kleur) { vonken.push([x, y, z, n, kleur]); } };
    const speler = { dead: false, pos: { x: 1, y: 2, z: 3 } };
    const ctx = { tps: TPS, player: () => speler, hud, effecten, melding() {} };
    const s = {};
    ramp.start(ctx, s);
    for (let i = 0; i < WISSELEN.eerste * TPS; i++) ramp.tick(ctx, s);

    // De server heeft ons net verplaatst en stuurt daarna het wisselbericht (zoals online: eerst {t:'terug'}).
    speler.pos = { x: 10, y: 20, z: 30 };
    ramp.ontvang(ctx, s, { wissel: 1, rest: 17, p: [1, 2, 3, 10, 20, 30] });
    check('browser: titel WISSELEN!', hud.titels.some(t => t.a === 'WISSELEN!'), JSON.stringify(hud.titels.slice(-1)));
    check('browser: vonken bij beide oude plekken', vonken.length === 2
      && vonken[0][0] === 1 && vonken[1][0] === 10, JSON.stringify(vonken));
    check('browser: "Je bent van plek geruild!" in de balk', JSON.stringify(ramp.balk(ctx, s)).includes('Je bent van plek geruild!'));
    check('browser: na een eigen wissel geen "bleef staan"', ramp.ontvang && !JSON.stringify(ramp.balk(ctx, s)).includes('Jij bleef staan'));

    // Eigen speler bleef staan (oneven aantal of geen veilige plek): duidelijk zeggen dat dat zo is.
    const rampBlijf = wisselen(), sb = {};
    const spelerBlijf = { dead: false, pos: { x: 5, y: 10, z: 5 } };
    const hudBlijf = { titels: [], title(a, b, o) { this.titels.push({ a, b, o }); } };
    const ctxBlijf = { tps: TPS, player: () => spelerBlijf, hud: hudBlijf, effecten: { vonken() {} }, melding() {} };
    rampBlijf.start(ctxBlijf, sb);
    for (let i = 0; i < WISSELEN.eerste * TPS; i++) rampBlijf.tick(ctxBlijf, sb);
    rampBlijf.ontvang(ctxBlijf, sb, { wissel: 1, rest: 17, p: [1, 2, 3, 10, 20, 30] });
    check('browser: levende blijver ziet "Jij bleef staan!"',
      hudBlijf.titels.some(t => t.a === 'WISSELEN!' && t.b === 'Jij bleef staan!'));
    check('browser: balk zegt "Jij bleef staan!"', JSON.stringify(rampBlijf.balk(ctxBlijf, sb)).includes('Jij bleef staan!'));
    check('browser: oorzaak val binnen 5 s = wisselen', ramp.oorzaak(ctx, s, 'val', speler.pos) === 'wisselen');
    check('browser: lava telt niet', ramp.oorzaak(ctx, s, 'lava', speler.pos) === null);

    for (let i = 0; i < WISSELEN.doodVenster * TPS + 1; i++) ramp.tick(ctx, s);
    check('browser: oorzaak na 5 s niet meer', ramp.oorzaak(ctx, s, 'val', speler.pos) === null);

    ramp.ontvang(ctx, s, { start: 1, rest: 15 });
    check('browser: balk telt af ("Over 15 s")', JSON.stringify(ramp.balk(ctx, s)).includes('Over 15 s ruilen we weer'),
      JSON.stringify(ramp.balk(ctx, s)));

    const ramp2 = wisselen(), s2 = {};
    ramp2.start(ctx, s2);
    let klaar = false;
    for (let i = 0; i < WISSELEN.totaal * TPS; i++) if (ramp2.tick(ctx, s2) === 'klaar') { klaar = true; break; }
    check('browser: tick geeft klaar na de duur', klaar);

    // Zonder speler (dode of nog niet gespawnde speler) en zonder hud/effecten mag niets crashen.
    const leeg = { tps: TPS, player: () => null, hud: null, effecten: null };
    const ramp3 = wisselen(), s3 = {};
    ramp3.start(leeg, s3);
    for (let i = 0; i < 100; i++) ramp3.tick(leeg, s3);
    ramp3.ontvang(leeg, s3, { wissel: 1, rest: 10, p: [0, 0, 0, 1, 1, 1] });
    check('browser: zonder speler/hud geen fout', true);
  }

  console.log(fout ? `\n${fout} fout(en)` : '\nalles goed');
  process.exit(fout ? 1 : 0);
})();
