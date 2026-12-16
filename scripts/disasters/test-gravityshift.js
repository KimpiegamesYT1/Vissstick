// Test Gravity Shift: server-deel (duur, berichten, toestand, zelf stoppen, geen wereldwijzigingen), de Player-modus
// in player.js (zweven, spatie omlaag, shift/sneak omhoog, snelheidsgrenzen, botsingen, water/ladder/lava, grond,
// veilige landing, respawn, dood, modifiers en normale natuurkunde onveranderd) en het browser-deel in de nep-browser.
//   node scripts/disasters/test-gravityshift.js
const path = require('path');
const { spawnSync } = require('child_process');
const { pathToFileURL } = require('url');
const { Player, collisionTable, PLAYER } = require('../../web/disasters/js/player.js');
const { MATERIALS, M } = require('../../modules/disasters/world/materials');
const { maakServer, GRAVITYSHIFT, id } = require('../../web/disasters/js/rampen/server/gravityshift.js');

let ok = 0;
const check = (naam, v, uitleg = '') => {
  if (!v) { console.log(`FOUT ${naam}${uitleg ? `: ${uitleg}` : ''}`); process.exitCode = 1; }
  else { console.log(`ok   ${naam}`); ok++; }
};
const dicht = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

// ---------- 1. Server-deel ----------
{
  check('id = gravityshift', id === 'gravityshift');
  const [a, b] = GRAVITYSHIFT.duur;
  check('duur 25-35 s (500-700 ticks)', a === 500 && b === 700, `${a}-${b}`);
  const berichten = [];
  let wijzigingen = 0;
  const spelers = [{ id: 'a', naam: 'a', levend: true, pos: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, grond: true, sluip: false } }];
  const sctx = {
    world: { blocks: new Uint16Array(8) }, tps: 20, random: () => 0, spelers: () => spelers,
    change() { wijzigingen++; }, zend: m => berichten.push(JSON.parse(JSON.stringify(m))),
    zendNaar() {}, zendAls() {}, naloop() {}, dood() {}, teleporteer() {}, bijEinde() {},
  };
  const srv = maakServer(), s = {};
  srv.start(sctx, s);
  check('random 0 -> 500 ticks', s.duur === 500 && s.nu === 0, `${s.duur}/${s.nu}`);
  check('startbericht { duur }', berichten.length === 1 && berichten[0].duur === 500 && Object.keys(berichten[0]).length === 1, JSON.stringify(berichten));
  check('toestand { duur, nu }', JSON.stringify(srv.toestand(sctx, s)) === '{"duur":500,"nu":0}');
  let klaar = false;
  for (let i = 0; i < 499; i++) if (srv.tick(sctx, s, (i + 1) / 20) === 'klaar') klaar = true;
  check('na 499 ticks nog niet klaar', !klaar && s.nu === 499);
  check('toestand telt mee', srv.toestand(sctx, s).nu === 499);
  const uit = srv.tick(sctx, s, 25);
  check('na 500 ticks klaar', uit === 'klaar' && s.nu === 500);
  check('einde-bericht', berichten.length === 2 && berichten[1].einde === true, JSON.stringify(berichten));
  check('geen blokwijzigingen', wijzigingen === 0);
  check('berichten klein', JSON.stringify(berichten).length < 80, JSON.stringify(berichten));
  const sHi = {};
  srv.start({ ...sctx, random: () => 0.999999, zend() {} }, sHi);
  check('random ~1 -> 700 ticks (35 s)', sHi.duur === 700, String(sHi.duur));
  const sStop = {};
  srv.start(sctx, sStop);
  srv.stop(sctx, sStop);
  check('stop ruimt server-state op', sStop.duur === 0 && sStop.nu === 0);
}

// ---------- 2. Player-natuurkunde ----------
{
  const header = { markers: {}, materials: MATERIALS, palette: [
    [0, 0, 'vol', ''], [M.steen, 0x8f8f8f, 'vol', 'steen'], [M.water, 0x3a66d0, 'vol', 'water'],
    [M.ladder, 0, 'ladder:n', 'ladder'], [M.lava, 0xee4411, 'vol', 'lava'], [M.slijm, 0x88cc55, 'vol', 'slijm'],
  ] };
  const table = collisionTable(header);
  const maakSpeler = (getBlock, x, y, z, yaw = 0) => {
    const w = { version: 0, header, size: [64, 64, 64], getBlock };
    const p = new Player(w, table);
    p.pos = { x, y, z }; p.prev = { ...p.pos };
    return p;
  };
  const vlak = (x, y, z) => (y <= 0 ? 1 : 0);
  const metPlafond = (x, y, z) => (y <= 0 || y >= 10 ? 1 : 0);
  const metMuur = (x, y, z) => (y <= 0 || (x >= 40 && y >= 1 && y <= 60) ? 1 : 0);
  const metPlatform = (x, y, z) => (y <= 0 && x <= 9 ? 1 : 0);
  const metWater = (x, y, z) => (y <= 0 ? 1 : y <= 12 ? 2 : 0);
  const metLadder = (x, y, z) => (y <= 0 ? 1 : (x === 10 && z === 10 && y >= 1 && y <= 30 ? 3 : 0));
  const metLava = (x, y, z) => (y <= 0 ? 1 : y <= 12 ? 4 : 0);
  const totStilstand = (p, max = 400) => {
    for (let i = 0; i < max && !p.onGround; i++) p.tick({ yaw: 0 });
    return p.onGround;
  };

  // Normale modus: vlag uit, standaard zweeft niet.
  {
    const p = maakSpeler(vlak, 10, 10, 10);
    check('standaard staat Gravity Shift uit', p.gravityShift === false && p.zachteLanding === false);
    const y0 = p.pos.y;
    for (let i = 0; i < 10; i++) p.tick({ yaw: 0 });
    check('zonder vlag: gewone zwaartekracht (valt)', p.pos.y < y0 - 0.5 && p.vel.y < 0, `y ${p.pos.y} vel ${p.vel.y}`);
    p.pos.y = 1.0001; p.pos.x = 10; p.pos.z = 10; p.vel = { x: 0, y: 0, z: 0 }; p.prev = { ...p.pos };
    for (let i = 0; i < 4; i++) p.tick({ yaw: 0 });
    const yg = p.pos.y;
    p.tick({ yaw: 0, jump: true });
    check('zonder vlag: spatie springt omhoog', p.pos.y > yg + 0.3 && p.vel.y > 0.25, `dy ${(p.pos.y - yg).toFixed(3)} vel ${p.vel.y}`);
    p.tick({ yaw: 0, jump: true });
    const yj = p.pos.y;
    p.pos = { x: 10, y: 1.0001, z: 10 }; p.prev = { ...p.pos }; p.vel = { x: 0, y: 0, z: 0 }; p.onGround = true; p.sprinting = false;
    for (let i = 0; i < 30; i++) p.tick({ yaw: 0, forward: 1, sneak: true });
    const sneekSnelheid = Math.hypot(p.vel.x, p.vel.z) * PLAYER.tps;
    p.pos = { x: 10, y: 1.0001, z: 10 }; p.prev = { ...p.pos }; p.vel = { x: 0, y: 0, z: 0 }; p.onGround = true; p.sprinting = false;
    for (let i = 0; i < 30; i++) p.tick({ yaw: 0, forward: 1 });
    const loopSnelheid = Math.hypot(p.vel.x, p.vel.z) * PLAYER.tps;
    check('zonder vlag: sluipen vertraagt horizontaal', sneekSnelheid < loopSnelheid * 0.5, `${sneekSnelheid.toFixed(2)} tegen ${loopSnelheid.toFixed(2)}`);
    const rand = maakSpeler(metPlatform, 9.6, 1.0001, 10);
    rand.onGround = true;
    for (let i = 0; i < 80; i++) rand.tick({ yaw: -Math.PI / 2, forward: 1, sneak: true });
    check('zonder vlag: sluipen beschermt tegen de rand', rand.onGround && rand.pos.x < 10.4, `x ${rand.pos.x.toFixed(2)} onGround ${rand.onGround}`);
    const q = maakSpeler(vlak, 10, 30, 10);
    check('zonder vlag: val van 30 blokken doet schade', totStilstand(q) && q.health < 20, `hp ${q.health}`);
  }

  // Zweven in de lucht.
  {
    const p = maakSpeler(vlak, 10, 10, 10);
    p.gravityShift = true;
    for (let i = 0; i < 40; i++) p.tick({ yaw: 0 });
    check('zweeft: blijft in de lucht hangen', dicht(p.pos.y, 10, 1e-9) && dicht(p.vel.y, 0) && !p.onGround && p.health === 20, `y ${p.pos.y} vel ${p.vel.y} hp ${p.health}`);
  }

  // Spatie omlaag, sluipen/shift omhoog, snelheidsgrenzen.
  {
    const p = maakSpeler(vlak, 10, 30, 10);
    p.gravityShift = true;
    const y0 = p.pos.y;
    for (let i = 0; i < 40; i++) p.tick({ yaw: 0, jump: true });
    const daal = y0 - p.pos.y;
    check('spatie laat omlaag gaan (geen sprong)', daal > 4 && p.pos.y < y0 && dicht(p.vel.y, -PLAYER.gsMaxNeer), `daalde ${daal.toFixed(2)} vel ${p.vel.y}`);
    check('daalsnelheid is begrensd', p.vel.y >= -PLAYER.gsMaxNeer - 1e-9 && daal <= 40 * PLAYER.gsMaxNeer + 1e-6, `${p.vel.y}`);

    const q = maakSpeler(vlak, 10, 10, 10);
    q.gravityShift = true;
    const q0 = q.pos.y;
    for (let i = 0; i < 40; i++) q.tick({ yaw: 0, sneak: true });
    const stijg = q.pos.y - q0;
    check('sluipen laat omhoog gaan', stijg > 4 && dicht(q.vel.y, PLAYER.gsMaxOp), `steeg ${stijg.toFixed(2)} vel ${q.vel.y}`);
    check('stijgsnelheid is begrensd en redelijk', q.vel.y <= PLAYER.gsMaxOp + 1e-9 && stijg > 3 && stijg < 12, `${stijg.toFixed(2)} blok in 2 s`);

    const r = maakSpeler(vlak, 10, 10, 10), r2 = maakSpeler(vlak, 10, 10, 10);
    r.gravityShift = true; r2.gravityShift = true;
    for (let i = 0; i < 40; i++) { r.tick({ yaw: 0, sprint: true, forward: 1 }); r2.tick({ yaw: 0, forward: 1 }); }
    check('shift (sprint) laat ook omhoog gaan', r.pos.y > 18 && dicht(r.vel.y, PLAYER.gsMaxOp), `y ${r.pos.y}`);
    check('in Gravity Shift wordt niet horizontaal gesprint', r.sprinting === false && dicht(r.vel.z, r2.vel.z, 1e-9) && Math.abs(r.vel.z) > 0.1, `${r.vel.z} tegen ${r2.vel.z}`);
    check('verticale invoer telt mee voor invoerTicks', r.invoerTicks === 40, String(r.invoerTicks));

    const b = maakSpeler(vlak, 10, 10, 10);
    b.gravityShift = true;
    for (let i = 0; i < 20; i++) b.tick({ yaw: 0, jump: true, sneak: true });
    check('spatie en sluipen samen: je blijft hangen', dicht(b.pos.y, 10, 1e-9) && dicht(b.vel.y, 0), `y ${b.pos.y} vel ${b.vel.y}`);
  }

  // Loslaten: snelheid dempt naar 0 en je blijft op hoogte.
  {
    const p = maakSpeler(vlak, 10, 10, 10);
    p.gravityShift = true;
    for (let i = 0; i < 10; i++) p.tick({ yaw: 0, sneak: true });
    const yTop = p.pos.y;
    for (let i = 0; i < 60; i++) p.tick({ yaw: 0 });
    const drift = p.pos.y - yTop;
    const yStil = p.pos.y;
    for (let i = 0; i < 60; i++) p.tick({ yaw: 0 });
    check('zonder invoer zweef je: kleine drift en daarna stil', drift > 0 && drift < 1 && dicht(p.pos.y, yStil) && dicht(p.vel.y, 0), `drift ${drift.toFixed(3)} vel ${p.vel.y}`);
  }

  // Wegslingeren: snelheid blijft begrensd en trilt niet.
  {
    const p = maakSpeler(vlak, 10, 30, 10);
    p.gravityShift = true;
    p.knockback(0, 10, 0);
    let maxOp = -Infinity, minNeer = Infinity;
    for (let i = 0; i < 60; i++) {
      p.tick({ yaw: 0, jump: i % 2 === 0, sneak: i % 2 === 1 });
      maxOp = Math.max(maxOp, p.vel.y); minNeer = Math.min(minNeer, p.vel.y);
      if (!Number.isFinite(p.pos.x + p.pos.y + p.pos.z)) break;
    }
    check('wegslingeren blijft begrensd', maxOp <= PLAYER.gsMaxOp + 1e-9 && minNeer >= -PLAYER.gsMaxNeer - 1e-9, `${minNeer.toFixed(2)}..${maxOp.toFixed(2)}`);
    p.vel.y = -5;
    p.tick({ yaw: 0 });
    check('extreme valsnelheid wordt direct begrensd', p.vel.y >= -PLAYER.gsMaxNeer - 1e-9, String(p.vel.y));
  }

  // Grond en plafond.
  {
    const p = maakSpeler(vlak, 10, 1.0001, 10);
    p.gravityShift = true;
    for (let i = 0; i < 4; i++) p.tick({ yaw: 0 });
    check('op de grond staan zonder invoer', p.onGround && p.pos.y > 0.99 && p.pos.y < 1.01 && dicht(p.vel.y, 0), `y ${p.pos.y} onGround ${p.onGround}`);
    for (let i = 0; i < 40; i++) p.tick({ yaw: 0, jump: true });
    check('op de grond duwt spatie niet door de vloer', p.onGround && dicht(p.pos.y, 1) && dicht(p.vel.y, 0) && p.health === 20 && p.fallDistance === 0, `y ${p.pos.y} vel ${p.vel.y}`);
    for (let i = 0; i < 20; i++) p.tick({ yaw: 0, sneak: true });
    check('vanaf de grond stijg je met sluipen', p.pos.y > 2 && !p.onGround && p.vel.y > 0, `y ${p.pos.y}`);

    const c = maakSpeler(metPlafond, 10, 8, 10);
    c.gravityShift = true;
    let maxY = 0, hoofdEvents = 0;
    for (let i = 0; i < 100; i++) {
      c.tick({ yaw: 0, sneak: true });
      maxY = Math.max(maxY, c.pos.y);
      hoofdEvents += c.takeEvents().filter(e => e.type === 'hoofd').length;
    }
    for (let i = 0; i < 60; i++) {
      c.tick({ yaw: 0, sneak: true });
      maxY = Math.max(maxY, c.pos.y);
      hoofdEvents += c.takeEvents().filter(e => e.type === 'hoofd').length;
    }
    const top = 10 - PLAYER.height;
    check('plafond: hoofd stopt tegen het plafond, niet erdoor', maxY <= top + 1e-5 && dicht(c.pos.y, top, 1e-4), `y ${c.pos.y} max ${maxY} top ${top}`);
    check('plafond: geen trillen en niet elke tick geluid', !c.onGround && dicht(c.vel.y, 0) && hoofdEvents <= 2 && c.takeEvents().length === 0, `hoofd-events ${hoofdEvents}`);
    let minY = Infinity, maxYY = -Infinity;
    for (let i = 0; i < 40; i++) { c.tick({ yaw: 0, sneak: true }); minY = Math.min(minY, c.pos.y); maxYY = Math.max(maxYY, c.pos.y); }
    check('plafond: hoogte stabiel', maxYY - minY < 1e-9);
  }

  // Horizontaal: normale invoer, geen sluipvertraging, geen randbeveiliging, muur stopt netjes.
  {
    const a = maakSpeler(vlak, 10, 20, 10), b = maakSpeler(vlak, 10, 20, 10);
    a.gravityShift = true; b.gravityShift = true;
    for (let i = 0; i < 40; i++) { a.tick({ yaw: -Math.PI / 2, forward: 1 }); b.tick({ yaw: -Math.PI / 2, forward: 1, sneak: true }); }
    check('horizontaal niet vertraagd door sluipen (zelfde snelheid)', dicht(a.vel.x, b.vel.x, 1e-9) && dicht(a.pos.x - 10, b.pos.x - 10, 1e-9), `${a.vel.x} tegen ${b.vel.x}`);
    check('sluipen stijgt wel terwijl je vooruit vliegt', b.pos.y > 20 + 4 && dicht(a.pos.y, 20), `b ${b.pos.y} a ${a.pos.y}`);

    const e = maakSpeler(metPlatform, 9.6, 1.0001, 10);
    e.gravityShift = true;
    e.onGround = true;
    for (let i = 0; i < 80; i++) e.tick({ yaw: -Math.PI / 2, forward: 1, sneak: true });
    check('randbeveiliging uit: je vliegt van de rand af', e.pos.x > 12 && !dicht(e.pos.y, 1), `x ${e.pos.x.toFixed(2)} y ${e.pos.y.toFixed(2)}`);

    const w = maakSpeler(metMuur, 35, 5, 10);
    w.gravityShift = true;
    let maxX = 0;
    for (let i = 0; i < 120; i++) {
      w.tick({ yaw: -Math.PI / 2, forward: 1, sneak: true });
      maxX = Math.max(maxX, w.pos.x);
      if (!Number.isFinite(w.pos.x + w.pos.y + w.pos.z)) break;
    }
    check('muur: stopt op 0,3 blok van de muur, nooit erdoor', maxX <= 40 - PLAYER.half + 1e-6 && w.pos.x > 39 && dicht(w.vel.x, 0), `max x ${maxX.toFixed(3)} eind ${w.pos.x.toFixed(3)}`);
  }

  // Water, lava en ladders.
  {
    const p = maakSpeler(metWater, 10, 8, 10);
    p.gravityShift = true;
    p.tick({ yaw: 0 });
    check('water: inLiquid klopt', p.inLiquid && !p.inLava);
    for (let i = 0; i < 40; i++) p.tick({ yaw: 0 });
    check('in water zweef je ook (geen zinken)', dicht(p.pos.y, 8, 1e-9) && dicht(p.vel.y, 0) && p.air < PLAYER.maxAir, `y ${p.pos.y} vel ${p.vel.y} adem ${p.air}`);

    const d = maakSpeler(metWater, 10, 8, 10);
    d.gravityShift = true;
    for (let i = 0; i < 20; i++) d.tick({ yaw: 0, jump: true });
    check('in water duwt spatie omlaag (niet zwemmen omhoog)', d.pos.y < 8 - 2 && d.inLiquid && d.vel.y < 0, `y ${d.pos.y}`);
    const u = maakSpeler(metWater, 10, 8, 10);
    u.gravityShift = true;
    for (let i = 0; i < 20; i++) u.tick({ yaw: 0, sneak: true });
    check('in water duwt sluipen omhoog', u.pos.y > 8 + 2 && u.inLiquid && u.vel.y > 0, `y ${u.pos.y}`);

    const l = maakSpeler(metLava, 10, 8, 10);
    l.gravityShift = true;
    l.tick({ yaw: 0 });
    check('lava: lava raakt je nog steeds', l.inLava && l.health < 20 && l.burning > 0, `hp ${l.health} burn ${l.burning}`);
    const l0 = l.pos.y;
    for (let i = 0; i < 10; i++) l.tick({ yaw: 0 });
    check('lava: zweeft met omgekeerde besturing', dicht(l.pos.y, l0, 1e-9), `y ${l.pos.y}`);
    for (let i = 0; i < 20; i++) l.tick({ yaw: 0, sneak: true });
    check('lava: met sluipen kun je omhoog weg', l.pos.y > l0 + 2, `y ${l.pos.y}`);

    const k = maakSpeler(metLadder, 10.5, 5, 10.5);
    k.gravityShift = true;
    k.tick({ yaw: 0 });
    check('ladder: onLadder klopt', k.onLadder);
    const yl = k.pos.y;
    for (let i = 0; i < 5; i++) k.tick({ yaw: 0, jump: true });
    check('ladder: spatie gaat omlaag (niet klimmen)', k.pos.y < yl - 0.2 && k.onLadder, `dy ${(k.pos.y - yl).toFixed(2)}`);
    const yl2 = k.pos.y;
    for (let i = 0; i < 20; i++) k.tick({ yaw: 0, sneak: true });
    check('ladder: sluipen gaat omhoog', k.pos.y > yl2 + 2 && k.onLadder, `dy ${(k.pos.y - yl2).toFixed(2)}`);
  }

  // Valschade, void en de veilige landing na het stoppen.
  {
    const p = maakSpeler(vlak, 10, 30, 10);
    p.gravityShift = true;
    for (let i = 0; i < 400 && !p.onGround; i++) p.tick({ yaw: 0, jump: true });
    check('valschade: omlaag duwen met spatie doet geen valschade', p.onGround && p.health === 20 && !p.events.some(e => e.cause === 'val'), `hp ${p.health}`);
    check('valschade: fallDistance blijft 0 tijdens Gravity Shift', p.fallDistance === 0);

    const v = maakSpeler(() => 0, 10, -25, 10);
    v.gravityShift = true;
    for (let i = 0; i < 80 && !v.dead; i++) v.tick({ yaw: 0, jump: true });
    check('void: doodt ook tijdens Gravity Shift', v.dead && v.events.some(e => e.type === 'dood' && e.cause === 'void'), `y ${v.pos.y} dead ${v.dead}`);

    const s = maakSpeler(vlak, 10, 30, 10);
    s.gravityShift = true;
    for (let i = 0; i < 10; i++) s.tick({ yaw: 0 });
    s.stopGravityShift();
    check('stoppen: vlag uit, zachte landing aan', !s.gravityShift && s.zachteLanding && s.fallDistance === 0);
    let maxVal = 0, ticks = 0;
    for (; ticks < 400 && !s.onGround; ticks++) {
      s.tick({ yaw: 0 });
      maxVal = Math.max(maxVal, -s.vel.y);
    }
    check('stoppen hoog in de lucht: begrensde daalsnelheid', s.onGround && maxVal <= PLAYER.gsValSnelheid + 1e-6 && ticks > 20, `max val ${maxVal.toFixed(3)} in ${ticks} ticks`);
    check('stoppen hoog in de lucht: geen valschade en landing veilig', s.health === 20 && !s.events.some(e => e.cause === 'val') && s.events.some(e => e.type === 'land' && e.val === 0) && !s.zachteLanding, `hp ${s.health}`);
    check('na de landing valt de modus weg (geen blijvende valbescherming)', (() => {
      // Een gewone val daarna doet weer schade (de vlag staat uit).
      const r = maakSpeler(vlak, 10, 30, 10);
      for (let i = 0; i < 250 && !r.onGround; i++) r.tick({ yaw: 0 });
      return r.health < 20;
    })());

    const g = maakSpeler(vlak, 10, 1.0001, 10);
    g.gravityShift = true;
    for (let i = 0; i < 4; i++) g.tick({ yaw: 0 });
    g.stopGravityShift();
    check('stoppen op de grond: geen zachte landing nodig', !g.gravityShift && !g.zachteLanding && g.onGround);

    const vv = maakSpeler(() => 0, 10, -20, 10);
    vv.gravityShift = true;
    for (let i = 0; i < 5; i++) vv.tick({ yaw: 0 });
    vv.stopGravityShift();
    for (let i = 0; i < 300 && !vv.dead; i++) vv.tick({ yaw: 0 });
    check('veilige landing beschermt niet tegen de leegte', vv.dead && vv.events.some(e => e.cause === 'void'));
  }

  // Dood, respawn, resetHealth en andere modifiers.
  {
    const p = maakSpeler(vlak, 10, 20, 10);
    p.gravityShift = true;
    p.dead = true;
    const y0 = p.pos.y;
    for (let i = 0; i < 10; i++) p.tick({ yaw: 0 });
    check('dood: Gravity Shift doet niets (valt gewoon)', p.pos.y < y0 - 0.5, `y ${p.pos.y}`);
    p.dead = false; p.resetHealth();
    check('resetHealth zet Gravity Shift en zachte landing uit', p.gravityShift === false && p.zachteLanding === false);
    p.gravityShift = true; p.zachteLanding = true; p.snelheid = 1.15; p.sprong = 1.2; p.rampImmuun = true;
    p.spawn([10, 1, 10]);
    check('spawn zet de modus en modifiers terug', !p.gravityShift && !p.zachteLanding && p.snelheid === 1 && p.sprong === 1 && !p.rampImmuun);
    p.dead = false; p.gravityShift = true; p.onGround = false; p.pos = { x: 10, y: 20, z: 10 }; p.prev = { ...p.pos }; p.vel = { x: 0, y: 0, z: 0 };
    p.dead = true;
    p.stopGravityShift();
    check('stopGravityShift bij dood: geen zachte landing', !p.gravityShift && !p.zachteLanding);

    const mod = maakSpeler(metLava, 10, 8, 10);
    mod.gravityShift = true; mod.rampImmuun = true; mod.snelheid = 1.15;
    mod.tick({ yaw: 0, sneak: true });
    check('modifiers blijven staan en rampImmuun werkt', mod.rampImmuun && mod.snelheid === 1.15 && mod.health === 20 && mod.gravityShift, `hp ${mod.health} immuun ${mod.rampImmuun}`);
    check('snelheid-modifier versnelt ook omhoog', dicht(mod.vel.y, Math.min(PLAYER.gsMaxOp, PLAYER.gsOp * 1.15)), String(mod.vel.y));
    mod.rampImmuun = false;
    mod.resetHealth();
    check('resetHealth herstelt modifiers', mod.snelheid === 1 && !mod.rampImmuun && !mod.gravityShift);
  }
}

// ---------- 3. Browser-deel (loader + nep-browser) ----------
{
  const REPO = path.resolve(__dirname, '../..');
  const load = path.join(__dirname, 'test/registreer.mjs');
  const nep = pathToFileURL(path.join(__dirname, 'test/nep.mjs')).href;
  const code = `
import { maakBrowser, maakRandom, TPS, vangMeldingen, meldingen } from ${JSON.stringify(nep)};
const checks = [];
const check = (naam, v, uitleg = '') => checks.push([naam, !!v, v ? '' : String(uitleg)]);
Math.random = maakRandom(4242);
vangMeldingen();
const b = maakBrowser({ zaad: 7 });
let melding = '';
const origMeld = b.manager.ctx.melding;
b.manager.ctx.melding = (tekst, stay) => { melding = JSON.stringify(tekst); origMeld(tekst, stay); };
const p = b.speler;
const blokkenVoor = b.world.blocks.slice();
const warningsVoor = meldingen.length;

b.manager.start('gravityshift');
const entry = b.manager.active.get('gravityshift');
check('browser: ramp gestart', b.manager.isActive('gravityshift') && !!entry);
const s = entry.state;
check('browser: kent de duur van de server', Number.isFinite(s.duur) && s.duur >= 500 && s.duur <= 700, s.duur);
check('browser: Player-modus meteen aan', p.gravityShift === true && p.zachteLanding === false && p.fallDistance === 0);
check('browser: startmelding met uitleg', /GRAVITY SHIFT!/i.test(melding) && /Spatie/i.test(melding) && /Shift/i.test(melding), melding);
check('browser: lucht getint', b.lucht.staat.tintKleur === 0x9b8cff && b.lucht.staat.tintMate > 0.05 && b.lucht.staat.tintMate < 0.3, JSON.stringify(b.lucht.staat));
const balk = JSON.stringify(entry.def.balk(b.manager.ctx, s));
check('browser: actiebalk met uitleg en resterende tijd', /GRAVITY SHIFT/.test(balk) && /Spatie/.test(balk) && /Shift/.test(balk) && /nog \\d+ s/.test(balk), balk);
const restVoor = s.nu;

// In de ramp laat de Player echt zweven en omgekeerd sturen.
p.teleport(p.pos.x, p.pos.y, p.pos.z);
const y0 = p.pos.y;
for (let i = 0; i < 12; i++) { p.tick({ yaw: 0, sneak: true }); b.manager.update(1 / TPS); }
check('browser: speler stijgt met sluipen tijdens de ramp', p.gravityShift && p.pos.y > y0 + 1, p.pos.y + ' vs ' + y0);
const y1 = p.pos.y;
for (let i = 0; i < 12; i++) { p.tick({ yaw: 0, jump: true }); b.manager.update(1 / TPS); }
check('browser: speler daalt met spatie tijdens de ramp', p.pos.y < y1 - 1 && p.gravityShift, p.pos.y + ' vs ' + y1);
check('browser: timer loopt', s.nu > restVoor, s.nu + ' vs ' + restVoor);
check('browser: geen blokken veranderd', Buffer.compare(Buffer.from(b.world.blocks.buffer), Buffer.from(blokkenVoor.buffer)) === 0);
check('browser: geen schendingen', !b.world.schendingen.length, b.world.schendingen[0]);
check('browser: geen console.warn/error', meldingen.length === warningsVoor, meldingen.slice(0, 3).join(' | '));

// Dood: modus uit en geen balk; na respawn (resetHealth + tick) weer aan.
p.dead = true;
b.manager.update(1 / TPS);
check('browser: dood -> modus uit', p.gravityShift === false && p.zachteLanding === false);
check('browser: dood -> geen actiebalk', entry.def.balk(b.manager.ctx, s) === null);
p.resetHealth();
check('browser: resetHealth zet modus uit', p.gravityShift === false);
b.manager.update(1 / TPS);
check('browser: na respawn weer zweven zolang de ramp loopt', p.gravityShift === true);

// Natuurlijk einde: de server stuurt { einde: true } en stopt de ramp zelf.
p.onGround = false; p.pos.y += 20; p.prev = { ...p.pos }; p.vel = { x: 0, y: 0, z: 0 };
entry.sstate.duur = entry.sstate.nu + 3;
for (let k = 0; k < 12 && b.manager.isActive('gravityshift'); k++) b.manager.update(1 / TPS);
check('browser: einde-bericht getoond', /zwaartekracht is terug/i.test(melding), melding);
check('browser: ramp stopt zichzelf', !b.manager.isActive('gravityshift'));
check('browser: stop zet modus uit en geeft zachte landing', p.gravityShift === false && p.zachteLanding === true);
check('browser: tint weg bij stop', b.lucht.staat.tintKleur === null, String(b.lucht.staat.tintKleur));

// Handmatig stoppen terwijl je in de lucht hangt; en stoppen op de grond.
const b2 = maakBrowser({ zaad: 9 });
b2.manager.start('gravityshift');
b2.speler.pos.y += 15; b2.speler.prev = { ...b2.speler.pos }; b2.speler.vel = { x: 0, y: 0, z: 0 }; b2.speler.onGround = false; b2.speler.inLiquid = false; b2.speler.onLadder = false;
b2.manager.stop('gravityshift');
check('browser: stoppen in de lucht -> veilige landing', !b2.speler.gravityShift && b2.speler.zachteLanding && b2.lucht.staat.tintKleur === null);
const b3 = maakBrowser({ zaad: 11 });
b3.speler.onGround = true;
b3.manager.start('gravityshift');
b3.manager.stop('gravityshift');
check('browser: stoppen op de grond -> geen zachte landing', !b3.speler.gravityShift && !b3.speler.zachteLanding);

// Twee keer starten/stoppen en stopAll.
const b4 = maakBrowser({ zaad: 13 });
let fout4 = null;
try {
  for (let i = 0; i < 2; i++) {
    b4.manager.start('gravityshift');
    for (let k = 0; k < 20; k++) b4.manager.update(1 / TPS);
    b4.manager.stop('gravityshift');
    check('browser: ronde ' + (i + 1) + ' opgeruimd', !b4.speler.gravityShift && !b4.manager.isActive('gravityshift') && b4.lucht.staat.tintKleur === null);
  }
  b4.manager.start('gravityshift');
  b4.manager.stopAll();
  check('browser: stopAll ruimt op', !b4.speler.gravityShift && !b4.manager.isActive('gravityshift') && b4.lucht.staat.tintKleur === null);
} catch (e) { fout4 = e; }
check('browser: start/stop zonder fout', !fout4, fout4?.stack || fout4);
console.log(JSON.stringify({ checks }));
`;
  const r = spawnSync(process.execPath, ['--import', load, '--input-type=module', '-e', code], { cwd: REPO, encoding: 'utf8', timeout: 60000 });
  let uit = null;
  try { uit = JSON.parse((r.stdout || '').trim().split('\n').reverse().find(l => l.startsWith('{'))); } catch { /* hieronder */ }
  if (!uit) {
    check('browser-test liep', false, `exit ${r.status}: ${(r.stderr || r.stdout || '').slice(-1000)}`);
  } else {
    for (const [naam, v, uitleg] of uit.checks) check(naam, v, uitleg);
  }
}

if (process.exitCode) console.log(`Gravity Shift-test: ${ok} ok, minstens één fout`);
else console.log(`Gravity Shift-test: alle ${ok} controles ok`);
