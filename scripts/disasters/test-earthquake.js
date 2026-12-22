// Test de Aardbeving (Earthquake) op een zelfgemaakte, vlakke wereld en op de echte testkaart.
//   node scripts/disasters/test-earthquake.js
//
// Waarom: de ramp moet deterministisch zijn (alleen ctx.random op de server), elk gebroken blok moet eerst drie
// barststappen krijgen (en de melding ervan vóór de blokwijziging), onbreekbare blokken/water/lava/planten mogen niet
// breken (een plant bovenop een vallend blok mag wel mee), het aantal blokken per seconde moet beheerst blijven en
// toestand() moet een laatkomer de juiste staande barsten geven. Daarna stopt de ramp vanzelf. Verder: golven ruim vooraf
// aangekondigd, instortingen met 2,25 s waarschuwing die niemand opsluiten, de eindfase, de intensiteit, en (test/golf.mjs, met
// het echte browser-deel en de echte speler) springen ontwijkt een golf, ook met vertraging, en stilstaan niet.
(async () => {
  const { maakServer, EARTHQUAKE: E } = await import('../../web/disasters/js/rampen/server/earthquake.js');
  const { veranderbaar } = await import('../../web/disasters/js/rampen/voeten.js');
  const { testKaarten } = require('./test/kaart');
  const { BlokWereld } = require('../../web/disasters/js/blokwereld.js');
  const { extraBlokken } = require('../../web/disasters/js/map.js');

  let fout = 0;
  const check = (naam, ok, extra = '') => {
    console.log(`${ok ? 'ok  ' : 'FOUT'} ${naam}${extra ? ` (${extra})` : ''}`);
    if (!ok) fout++;
  };
  const rndSeed = seed => {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  };

  // ---------- 1. Zelfgemaakte wereld: steen met onbreekbaar, water, lava, planten en een onbreekbare laag eronder ----------
  const sx = 80, sy = 24, sz = 80, grond = 10;
  const info = [
    { air: true, boxes: [], material: { vast: false } },
    { air: false, boxes: [[0, 0, 0, 1, 1, 1]], material: { vast: true, vloeibaar: false, sterkte: 3 }, water: false, lava: false, plant: false },
    { air: false, boxes: [[0, 0, 0, 1, 1, 1]], material: { vast: true, vloeibaar: false, sterkte: -1 }, water: false, lava: false, plant: false },   // onbreekbaar
    { air: false, boxes: [], material: { vast: false, vloeibaar: true }, plant: false, water: true, lava: false },
    { air: false, boxes: [], material: { vast: false, vloeibaar: false, sterkte: 0.1 }, plant: true, water: false, lava: false },
    { air: false, boxes: [], material: { vast: false, vloeibaar: true }, plant: false, water: false, lava: true },
  ];
  const maakTestWereld = () => {
    const blocks = new Uint16Array(sx * sy * sz);
    for (let y = 0; y < grond; y++) for (let i = 0; i < sx * sz; i++) blocks[y * sx * sz + i] = 1;
    const zet = (x, y, z, b) => { blocks[(y * sz + z) * sx + x] = b; };
    for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
      // Onbreekbare zuilen, water/lavaputjes en planten verspreid over het oppervlak.
      if ((x % 9 === 4 && z % 11 === 3) || (x % 13 === 1 && z % 7 === 5)) zet(x, grond - 1, z, 2);
      // Onbreekbare laag onder de bovenste steenlaag op sommige plekken (diepte 3 moet daar stoppen).
      if (x % 8 === 2 && z % 8 === 6) zet(x, grond - 2, z, 2);
      if (x % 17 === 8 && z % 17 === 8) { zet(x, grond - 1, z, 3); zet(x, grond, z, 3); }   // water
      if (x % 19 === 5 && z % 19 === 15) { zet(x, grond - 1, z, 5); zet(x, grond, z, 5); }   // lava
      if (x % 5 === 0 && z % 6 === 0) zet(x, grond, z, 4);                                      // plant op steen
    }
    const roof = new Uint16Array(sx * sz);
    for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
      let y = sy - 1;
      while (y >= 0 && (blocks[(y * sz + z) * sx + x] === 0 || blocks[(y * sz + z) * sx + x] === 4)) y--;
      roof[z * sx + x] = y + 1;
    }
    return { size: [sx, sy, sz], blocks, info, roof };
  };
  const kan = veranderbaar(maakTestWereld());

  function draai(wereld, zaad, { laatkomer = false } = {}) {
    const log = { berichten: [], events: [], changes: [], bytes: 0, toestand: null, toestandTick: -1 };
    const start = Array.from(wereld.blocks);
    let tick = 0;
    const ctx = {
      world: wereld, tps: 20, random: rndSeed(zaad),
      zend(m) {
        log.bytes += JSON.stringify(m).length;
        log.berichten.push({ tick, ...m });
        log.events.push({ soort: 'zend', tick, m });
        if (laatkomer && !log.toestand && Array.isArray(m.m) && m.m.some(v => (v & 7) === 2)) {
          log.toestand = srv.toestand(ctx, s);
          log.toestandTick = tick;
        }
      },
      change(lijst, opts) {
        log.events.push({ soort: 'change', tick, lijst: lijst.map(l => [...l]), opts: opts || {} });
        log.changes.push({ tick, lijst: lijst.map(l => [...l]), opts: opts || {} });
        for (const [x, y, z, b] of lijst) {
          if (wereld !== undefined && typeof wereld.applyChanges === 'function') wereld.applyChanges([[x, y, z, b]]);
          else if (x >= 0 && y >= 0 && z >= 0 && x < wereld.size[0] && y < wereld.size[1] && z < wereld.size[2]) {
            const i = (y * wereld.size[2] + z) * wereld.size[0] + x;
            wereld.blocks[i] = b;
            let yy = wereld.size[1] - 1;
            while (yy >= 0 && (wereld.blocks[(yy * wereld.size[2] + z) * wereld.size[0] + x] === 0 || wereld.blocks[(yy * wereld.size[2] + z) * wereld.size[0] + x] === 4)) yy--;
            wereld.roof[z * wereld.size[0] + x] = yy + 1;
          }
        }
      },
      naloop() {}, zendAls() {}, spelers() { return []; },
    };
    const srv = maakServer(), s = {};
    srv.start(ctx, s);
    let uit = null;
    for (let k = 0; k < 2000; k++) {
      tick = k + 1;
      uit = srv.tick(ctx, s);
      if (uit === 'klaar') break;
    }
    return { log, s, srv, ctx, tick, uit, start };
  }

  const A = draai(maakTestWereld(), 7, { laatkomer: true });
  const B = draai(maakTestWereld(), 7);
  const zelfde = B.log.changes.length === A.log.changes.length &&
    B.log.changes.every((c, i) => c.tick === A.log.changes[i].tick && JSON.stringify(c.lijst) === JSON.stringify(A.log.changes[i].lijst));
  check('deterministisch met dezelfde random', zelfde, `${A.log.changes.length} vs ${B.log.changes.length} changes`);
  check('de ramp stopt vanzelf', A.uit === 'klaar' && Math.abs(A.tick - A.s.eind) <= 1, `tick ${A.tick}, eind ${A.s.eind}`);

  // Barsten: elk gebroken blok had eerst 1, 2, 3 en kreeg code 4 in dezelfde tick als de blokwijziging.
  const fases = new Map();        // blokindex -> [kodes in volgorde]
  const breukTick = new Map();    // blokindex -> tick van code 4
  const wijzigTick = new Map();   // blokindex -> tick dat het naar 0 ging
  let foutOrde = 0, foutCode = 0, foutOnbreekbaar = 0, foutPlant = 0;
  const evenementen = A.log.events;
  for (let e = 0; e < evenementen.length; e++) {
    const ev = evenementen[e];
    if (ev.soort === 'zend' && Array.isArray(ev.m.m)) for (const v of ev.m.m) {
      const i = Math.floor(v / 8), kode = v & 7;
      if (kode >= 1 && kode <= 3) {
        if (!fases.has(i)) fases.set(i, []);
        fases.get(i).push(kode);
        if (!kan[A.start[i]]) foutCode++;
      }
      if (kode === 4) {
        breukTick.set(i, ev.tick);
        const lijst = fases.get(i) || [];
        if (lijst.join('') !== '123' || lijst.length !== 3) foutOrde++;
      }
    }
    if (ev.soort === 'change') {
      // code 4 moet in dezelfde tick en vóór deze change zijn verstuurd
      const zendErvoor = evenementen.slice(Math.max(0, e - 3), e).some(x => x.soort === 'zend' && x.tick === ev.tick && Array.isArray(x.m.m));
      for (const [x, y, z, b] of ev.lijst) {
        const i = (y * sz + z) * sx + x;
        const was = A.start[i];
        if (b === 0) {
          wijzigTick.set(i, ev.tick);
          if (was === 2 || was === 3 || was === 5) foutOnbreekbaar++;            // onbreekbaar/water/lava nooit weg
          if (was === 4) {
            // een plant mag alleen weg als het blok eronder in dezelfde of een eerdere tick weg is/gaat
            if (!wijzigTick.has(i - sx * sz)) foutPlant++;
          }
          if (kan[was] && breukTick.get(i) !== ev.tick) foutOrde++;
          if (!zendErvoor) foutOrde++;
        }
      }
    }
  }
  check('elk gebarsten blok: eerst barst 1 → 2 → 3', foutOrde === 0, `${foutOrde} fouten`);
  check('barsten alleen op breekbare blokken', foutCode === 0, `${foutCode} fouten`);
  check('onbreekbaar, water en lava blijven staan', foutOnbreekbaar === 0, `${foutOnbreekbaar} weggehaald`);
  check('planten breken alleen met hun blok mee', foutPlant === 0, `${foutPlant} planten zonder blok eronder`);

  // Balans: aantal blokken per seconde en totaal.
  const perSec = new Map();
  let gepland = 0;
  for (const c of A.log.changes) perSec.set(Math.floor(c.tick / 20), (perSec.get(Math.floor(c.tick / 20)) || 0) + c.lijst.length);
  for (const c of A.log.changes) gepland += c.lijst.length;
  const piek = Math.max(...perSec.values());
  check('niet te veel blokken in één seconde', piek <= 200, `piek ${piek}/s`);
  check('totaal onder de grens', gepland <= E.maxBlokken + 20, `${gepland} blokken (max ${E.maxBlokken} + planten)`);
  check('duur redelijk (80-90 s)', A.tick / 20 >= 80 && A.tick / 20 <= 90, `${(A.tick / 20).toFixed(1)} s`);

  // Toestand voor een laatkomer: de staande barsten kloppen met de fase in de berichten.
  check('toestand() voor een laatkomer', !!A.log.toestand && A.log.toestand.start === 1 && Number.isFinite(A.log.toestand.nu) && Array.isArray(A.log.toestand.m), A.log.toestand ? `tick ${A.log.toestand.nu}, ${A.log.toestand.m.length} barsten` : 'geen');
  if (A.log.toestand) {
    const t = A.log.toestandTick;
    const verwacht = new Map();
    for (const ev of evenementen) {
      if (ev.soort !== 'zend' || !Array.isArray(ev.m.m) || ev.tick > t) continue;
      for (const v of ev.m.m) {
        const i = Math.floor(v / 8), kode = v & 7;
        if (kode >= 1 && kode <= 3) verwacht.set(i, kode);
        else if (kode === 0 || kode === 4) verwacht.delete(i);
      }
    }
    let klopt = A.log.toestand.m.length === verwacht.size;
    const kol = new Map();
    for (const v of A.log.toestand.m) {
      const i = Math.floor(v / 8), kode = v & 7;
      if (verwacht.get(i) !== kode) klopt = false;
      const x = i % sx, z = Math.floor(i / sx) % sz;
      const k = z * sx + x;
      if (kol.has(k)) klopt = false;   // max één barst per kolom (world.markeerBlok)
      kol.set(k, i);
    }
    check('toestand(): staande barsten en fases kloppen', klopt, `${JSON.stringify(A.log.toestand.m).slice(0, 80)}`);
    check('toestand(): fase en resterende tijd', Number.isFinite(A.log.toestand.f) && Number.isFinite(A.log.toestand.d), `f ${A.log.toestand.f}, d ${A.log.toestand.d}`);
  }

  // ---------- 2. Echte testkaart (castle): balans en opruimen ----------
  const { kaart } = testKaarten();
  for (const zaad of [1, 2, 3]) {
    const k = kaart.laad(); extraBlokken(k.header);
    const w = new BlokWereld(k), kanEcht = veranderbaar(w);
    let tick = 0, piekEcht = 0, totEcht = 0, uit = null, perSeconde = new Map(), foutRamp = 0;
    let solidWeg = 0, msgs = 0, bytes = 0;
    const ctx = {
      world: w, tps: 20, random: rndSeed(zaad),
      zend(m) { msgs++; bytes += JSON.stringify(m).length; },
      change(lijst) {
        for (const [x, y, z, b] of lijst) {
          if (b === 0) {
            const i = (y * w.size[2] + z) * w.size[0] + x;
            const was = w.blocks[i];
            if (!kanEcht[was] && !w.info[was].plant && !w.info[was].air) foutRamp++;   // alleen breekbaar of plant
            if (kanEcht[was]) solidWeg++;
            if (w.applyChanges([[x, y, z, b]])) totEcht++;
          } else totEcht++;
        }
        totEcht = solidWeg;
        perSeconde.set(Math.floor(tick / 20), (perSeconde.get(Math.floor(tick / 20)) || 0) + lijst.length);
      },
      naloop() {}, zendAls() {}, spelers() { return []; },
    };
    const srv = maakServer(), s = {};
    srv.start(ctx, s);
    for (let i = 0; i < 2000; i++) { tick = i + 1; uit = srv.tick(ctx, s); if (uit === 'klaar') break; }
    piekEcht = Math.max(...perSeconde.values());
    const duur = tick / 20;
    check(`castle zaad ${zaad}: stopt zelf in 80-90 s`, uit === 'klaar' && duur >= 80 && duur <= 90, `${duur.toFixed(1)} s`);
    check(`castle zaad ${zaad}: beheerst aantal blokken`, solidWeg >= 20 && solidWeg <= E.maxBlokken && piekEcht <= 200, `${solidWeg} blokken, piek ${piekEcht}/s`);
    check(`castle zaad ${zaad}: alleen breekbare blokken of planten weg`, foutRamp === 0, `${foutRamp} fouten`);
    check(`castle zaad ${zaad}: weinig berichten`, bytes / duur < 1024, `${msgs} berichten, ${(bytes / duur / 1024).toFixed(2)} kB/s`);
  }

  // ---------- 3. Met spelers: golven, instortingen en uitwegen, op de testkaart ----------
  const { bereikbaar } = await import('../../web/disasters/js/rampen/server/earthquake.js');
  const { ServerRampen } = require('../../modules/disasters/rampen');
  const metSpelers = (zaad, { u = 1, eind = 0 } = {}) => {
    const r = new ServerRampen({ stuurAlle: m => { if (m.t === 'ramp' && m.id === 'earthquake') log.push([k, m.b]); }, stuurBlokken() {}, spelers: () => sp, random: rndSeed(zaad) });
    const log = [], sp = [];
    let k = 0;
    r.nieuweWereld(kaart.laad());
    r.intensiteit = { earthquake: u };
    for (let i = 0; i < 4; i++) { const q = r.world.header.spawns[(i * 3 + zaad) % r.world.header.spawns.length]; sp.push({ id: `p${i}`, levend: true, pos: { x: q[0], y: q[1], z: q[2], yaw: 0, pitch: 0 }, hoek: i }); }
    r.start('earthquake');
    const e = r.active.get('earthquake'), st = e.state, begin = r.world.blocks.reduce((a, b) => a + (b > 0), 0);
    const uit = { golven: new Map(), vroegst: Infinity, stort: 0, stortWacht: Infinity, laagBreuk: 0, opgesloten: 0, dichtbij: Infinity, tegelijk: 0, tijd: [] };
    while (r.active.has('earthquake') && k < 4000) {
      k++;
      for (const p of sp) {   // rondlopen op dezelfde vloer, zoals een speler die uitkijkt
        p.hoek += 0.04;
        const x = p.pos.x + Math.cos(p.hoek) * 0.2, z = p.pos.z + Math.sin(p.hoek) * 0.2, y = Math.round(p.pos.y);
        for (const yy of [y, y + 1, y - 1, y - 2]) if (st.dicht[r.world.getBlock(Math.floor(x), yy - 1, Math.floor(z))] && !st.dicht[r.world.getBlock(Math.floor(x), yy, Math.floor(z))] && !st.dicht[r.world.getBlock(Math.floor(x), yy + 1, Math.floor(z))]) { p.pos.x = x; p.pos.z = z; p.pos.y = yy; break; }
      }
      const n0 = log.length;
      if (eind && k === eind) r.eindfase();
      const vrij0 = sp.map(p => bereikbaar(e.ctx, st, p.pos, new Set()));
      const t0 = performance.now(); r.tick(); uit.tijd.push(performance.now() - t0);
      uit.tegelijk = Math.max(uit.tegelijk, st.stort.length);
      for (const [, b] of log.slice(n0)) {
        for (const [nr, x, , z, w] of (b.start ? [] : b.g || [])) {
          uit.golven.set(nr, k + w); uit.vroegst = Math.min(uit.vroegst, w);
          if (nr > 1) uit.dichtbij = Math.min(uit.dichtbij, ...sp.map(p => Math.hypot(p.pos.x - x, p.pos.z - z)));
        }
        if (b.i && !b.start) {
          uit.stort++; uit.stortWacht = Math.min(uit.stortWacht, b.i[2]);
          sp.forEach((p, i) => { if (vrij0[i] >= E.vrijCellen && bereikbaar(e.ctx, st, p.pos, new Set()) < E.vrijCellen) uit.opgesloten++; });
        }
      }
    }
    uit.duur = k / 20; uit.nr = st.golfNr; uit.weg = 1 - r.world.blocks.reduce((a, b) => a + (b > 0), 0) / begin;
    uit.tijd.sort((a, b) => a - b); uit.p95 = uit.tijd[Math.floor(uit.tijd.length * 0.95)];
    uit.over = st.taken.length + st.lopend.length + st.golven.length + st.stort.length + st.bezet.size;
    return uit;
  };
  for (const zaad of [1, 2]) for (const u of [0.75, 1, 1.3]) {
    const a = metSpelers(zaad, { u }), n = `spelers, zaad ${zaad}, intensiteit ${u}`;
    check(`${n}: negen golven, minstens 2,4 s vooraf bekend`, a.nr === 9 && a.golven.size === 8 && a.vroegst >= 48, `${a.nr} golven (de eerste bij de start), ${a.vroegst} ticks`);
    check(`${n}: instortingen, 2,25 s waarschuwing, hooguit ${E.maxTegelijk} tegelijk`, a.stort >= 12 && a.stort <= E.maxInstortingen * u + 1 && a.stortWacht >= 45 && a.tegelijk <= E.maxTegelijk, `${a.stort} keer, ${a.stortWacht} ticks, ${a.tegelijk} tegelijk`);
    check(`${n}: een instorting sluit niemand op`, a.opgesloten === 0, `${a.opgesloten} keer`);
    check(`${n}: naschokken nooit dichter dan ${E.nasVrij} blokken`, a.dichtbij >= E.nasVrij - 0.5, a.dichtbij.toFixed(1));
    check(`${n}: hooguit 2% van de map weg, alles opgeruimd, p95 < 1 ms`, a.weg < 0.02 && a.over === 0 && a.p95 < 1, `${(a.weg * 100).toFixed(2)}%, over ${a.over}, p95 ${a.p95.toFixed(2)} ms`);
  }
  const tussen = a => [...a.golven.values()].slice(-3);
  for (const eind of [200, 600, 1300]) {
    const a = metSpelers(3, { eind }), [g1, g2, g3] = tussen(a);
    check(`eindfase op ${eind / 20} s: de finale komt binnen 5 s`, g1 - eind > 45 && g1 - eind < 100 && g2 - g1 === E.finaleTussen && g3 - g2 === E.finaleTussen, `na ${((g1 - eind) / 20).toFixed(1)} s`);
  }

  // ---------- 4. De golf met een echte speler (test/golf.mjs, met de loader van de browsertests) ----------
  const path = require('path');
  const g = require('child_process').spawnSync(process.execPath, ['--import', path.join(__dirname, 'test/registreer.mjs'), path.join(__dirname, 'test/golf.mjs')], { encoding: 'utf8', timeout: 60000 });
  process.stdout.write(g.stdout);
  if (g.status !== 0) { console.log(`FOUT test/golf.mjs ${(g.stderr || '').slice(-800)}`); fout++; }

  console.log(fout ? `\n${fout} fout(en)` : '\nalles goed');
  process.exit(fout ? 1 : 0);
})();
