// Test van het server-deel van Zombie-apocalyps (web/disasters/js/rampen/server/zombies.js), op de echte map.
//   node scripts/disasters/test-zombies.js
// - het positiebericht (base64, 9 bytes per zombie) komt goed terug (binnen 1/64 blok, met het type);
// - elk type heeft zijn eigen schaal, hp en schade; een verspreide golf staat ver van de spelers en niet op elkaars lip;
// - een speler die sterft wordt een speler-zombie op zijn laatste plek; een vuurzombie stuurt brand mee; een TNT-zombie
//   stuurt bij zijn dood een knal en haalt blokken weg;
// - een zombie jaagt op de dichtstbijzijnde speler en komt bij hem (ook via het gedeelde stroomveld met meerdere doelen);
// - een zombie die een speler raakt: zendNaar die speler met { raak, wie };
// - een klap ({ sla: nr }) van te ver weg of van een onbekende speler telt niet; dichtbij wel (hp omlaag, { klap } naar
//   iedereen), hooguit één per tick per speler; na `hp` klappen valt hij om en verdwijnt;
// - toestand() en de tijd per tick met 20 spelers en 36 zombies.

const assert = require('assert');
const path = require('path');
const { testKaarten } = require('./test/kaart');
const { BlokWereld } = require('../../web/disasters/js/blokwereld.js');
const { extraBlokken } = require('../../web/disasters/js/map.js');
const { maakServer, nieuweZombie, ZOMBIES, TYPEN, TYPE, PAK } = require('../../web/disasters/js/rampen/server/zombies.js');

let ok = 0;
const check = (naam, v) => { assert.ok(v, naam); ok++; console.log('  ok  ', naam); };

const { kaart } = testKaarten();
const verse = () => { const k = kaart.laad(); extraBlokken(k.header); return new BlokWereld(k); };

// Een sctx zoals de server hem geeft, met berichten in lijsten.
function opzet(spelers, seed = 1) {
  const world = verse();
  let r = seed;
  const ctx = {
    world, tps: 20, random: () => ((r = (r * 1103515245 + 12345) % 2147483648) / 2147483648),
    spelers: () => spelers,
    alle: [], naar: [],
    change(list) { world.applyChanges(list); },
    zend(b) { ctx.alle.push(b); },
    zendNaar(id, b) { ctx.naar.push([id, b]); },
    zendAls() {}, naloop() {},
  };
  const srv = maakServer(), s = {};
  srv.start(ctx, s);
  s.volgendeGolf = s.spawnWacht = 1e9;   // zelf zombies maken (geen golven)
  return { world, ctx, srv, s };
}
const speler = (id, x, z, w) => ({ id, naam: id, levend: true, pos: { x, y: grondY(w, x, z), z, yaw: 0, pitch: 0, grond: true, sluip: false } });
// Bovenste staanplek in een kolom (y van de voeten).
function grondY(w, x, z) { return w.roofAt(Math.floor(x), Math.floor(z)); }
function plek(w, x, z) { return [Math.floor(x) + 0.5, grondY(w, x, z), Math.floor(z) + 0.5]; }

const [mx, , mz] = kaart.midden;
// Een plek op hetzelfde dak als speler p, `van` tot `tot` blokken verderop (zodat hij bereikbaar is).
function opDak(w, p, van = 5, tot = 8) {
  for (let r = van; r <= tot; r++) for (let a = 0; a < 16; a++) {
    const x = p.pos.x + Math.cos(a / 16 * 6.2832) * r, z = p.pos.z + Math.sin(a / 16 * 6.2832) * r;
    if (grondY(w, x, z) === p.pos.y) return plek(w, x, z);
  }
  throw new Error('geen dak naast speler ' + p.id);
}

// 1. Positiebericht.
{
  const w0 = verse();
  const sp = [speler('a', mx, mz, w0)];
  const { ctx, srv, s } = opzet(sp);
  for (let i = 0; i < 5; i++) { const [x, y, z] = plek(ctx.world, mx + 3 + i, mz + 2); nieuweZombie(ctx, s, x + 0.123, y, z - 0.37, i === 4 ? TYPE.jockey : TYPE.zombie); }
  s.hoek[2] = 1.0; s.dood[3] = 5; s.loopt[1] = 1;
  const b = srv.toestand(ctx, s);
  const bin = Buffer.from(b.p, 'base64');
  check('toestand: 9 bytes per zombie', bin.length === 5 * PAK.bytes && Number.isFinite(b.t));
  let goed = true;
  for (let i = 0; i < 5; i++) {
    const o = i * PAK.bytes, x = bin.readUInt16LE(o + 1) / 64, y = bin.readUInt16LE(o + 3) / 64 - PAK.yOnder, z = bin.readUInt16LE(o + 5) / 64;
    if (bin[o] !== s.nr[i] || bin[o + 7] !== s.type[i] || Math.abs(x - s.x[i]) > 1 / 64 || Math.abs(y - s.y[i]) > 1 / 64 || Math.abs(z - s.z[i]) > 1 / 64) goed = false;
  }
  check('positiebericht klopt (1/64 blok, type)', goed);
  check('hoek, loopt en dood in de vlagbyte', Math.abs((bin[2 * 9 + 8] & 63) / 64 * 6.2832 - 1.0) < 0.1 && (bin[1 * 9 + 8] & 64) && (bin[3 * 9 + 8] & 128) && !(bin[0 * 9 + 8] & 128));
  check('verschillende nummers', new Set(s.nr.slice(0, 5)).size === 5);
}

// 2. Jagen: twee spelers ver uit elkaar; een zombie bij elk jaagt op de dichtstbijzijnde en raakt hem.
{
  const w0 = verse();
  const A = speler('a', mx - 14, mz, w0), B = speler('b', mx + 14, mz, w0);
  const { ctx, srv, s } = opzet([A, B]);
  const [ax, ay, az] = opDak(ctx.world, A), [bx, by, bz] = opDak(ctx.world, B);
  const za = nieuweZombie(ctx, s, ax, ay, az), zb = nieuweZombie(ctx, s, bx, by, bz);
  const nra = s.nr[za], nrb = s.nr[zb];
  const afst = (i, p) => Math.hypot(s.x[i] - p.pos.x, s.z[i] - p.pos.z);
  const a0 = afst(za, A), b0 = afst(zb, B);
  for (let t = 0; t < 20 * 30 && !(ctx.naar.some(([id]) => id === 'a') && ctx.naar.some(([id]) => id === 'b')); t++) srv.tick(ctx, s, t / 20);
  const ia = [...s.nr.slice(0, s.n)].indexOf(nra), ib = [...s.nr.slice(0, s.n)].indexOf(nrb);
  check(`zombie A jaagt op speler a (${a0.toFixed(1)} -> ${afst(ia, A).toFixed(1)})`, s.dX[ia] === Math.fround(A.pos.x) && afst(ia, A) < a0);
  check(`zombie B jaagt op speler b (${b0.toFixed(1)} -> ${afst(ib, B).toFixed(1)})`, s.dX[ib] === Math.fround(B.pos.x) && afst(ib, B) < b0);
  const ra = ctx.naar.find(([id]) => id === 'a'), rb = ctx.naar.find(([id]) => id === 'b');
  check('zombie raakt speler a: zendNaar a met { raak, wie: a }', ra && ra[1].raak === nra && ra[1].wie === 'a' && Number.isFinite(ra[1].x));
  check('zombie raakt speler b: zendNaar b met { raak, wie: b }', rb && rb[1].raak === nrb && rb[1].wie === 'b');
  check('stroomveld met twee doelen gebouwd', s.veld.gebouwd > 0 && s.veld.nDoelen === 2);
  // Het veld zelf: vanaf een plek bij a of bij b leidt kies() naar die speler (niet naar de andere).
  const v = s.veld, uit = new Int32Array(3);
  const volg = (p) => {
    let [x, y, z] = opDak(ctx.world, p).map(Math.floor);
    for (let stap = 0; stap < 40; stap++) {
      const c = v.kies(x, y, z, uit);
      if (c === 2) return Math.hypot(x + 0.5 - p.pos.x, z + 0.5 - p.pos.z);
      if (c !== 1) return Infinity;
      [x, y, z] = uit;
    }
    return Infinity;
  };
  check('stroomveld leidt naar speler a', volg(A) < 1.5);
  check('stroomveld leidt naar speler b', volg(B) < 1.5);
}

// 3. Slaan.
{
  const w0 = verse();
  const A = speler('a', mx, mz, w0), B = speler('b', mx + 30, mz, w0);
  const { ctx, srv, s } = opzet([A, B]);
  const [x, y, z] = opDak(ctx.world, A, 2, 4);
  const i = nieuweZombie(ctx, s, x, y, z), nr = s.nr[i];
  srv.tick(ctx, s, 0.05);
  const klappen = () => ctx.alle.filter(b => b.klap === nr).length;
  srv.ontvang(ctx, s, 'b', { sla: nr });
  check('klap van te ver weg telt niet', s.hp[0] === ZOMBIES.hp && klappen() === 0);
  srv.ontvang(ctx, s, 'x', { sla: nr });
  srv.ontvang(ctx, s, 'a', { sla: 'nee' });
  srv.ontvang(ctx, s, 'a', { sla: (nr + 1) & 255 });
  check('onbekende speler / onzin / ander nummer telt niet', s.hp[0] === ZOMBIES.hp);
  srv.ontvang(ctx, s, 'a', { sla: nr });
  srv.ontvang(ctx, s, 'a', { sla: nr });
  check('klap dichtbij telt (één per tick), { klap } naar iedereen', s.hp[0] === ZOMBIES.hp - 1 && klappen() === 1 && s.verdoofd[0] > 0);
  for (let k = 1; k < ZOMBIES.hp; k++) { srv.tick(ctx, s, 0.1); A.pos.x = s.x[0] - 1; srv.ontvang(ctx, s, 'a', { sla: nr }); }
  check('na hp klappen valt hij om', s.dood[0] > 0 && s.verslagen === 1);
  for (let t = 0; t < ZOMBIES.doodDuur + 2; t++) srv.tick(ctx, s, 1);
  check('en verdwijnt (leeg positiebericht om af te sluiten)', s.n === 0 && ctx.alle.some(b => b.p === ''));
}

// 4. Typen: elk type heeft zijn eigen schaal, hp en schade, en het nummer gaat mee in het positiebericht.
{
  const w0 = verse();
  const sp = [speler('a', mx, mz, w0)];
  const { ctx, srv, s } = opzet(sp);
  const verwacht = [TYPE.zombie, TYPE.baby, TYPE.jockey, TYPE.vuur, TYPE.duw, TYPE.tnt, TYPE.speler, TYPE.reus];
  for (let t = 0; t < verwacht.length; t++) {
    const [x, y, z] = plek(ctx.world, mx + 4 + t, mz + 4);
    const i = nieuweZombie(ctx, s, x, y, z, verwacht[t]);
    check(`type ${t}: schaal en hp`, s.type[i] === verwacht[t] && Math.abs(s.schaal[i] - TYPEN[t].schaal) < 1e-6 && s.hp[i] === TYPEN[t].hp);
  }
  const bin = Buffer.from(srv.toestand(ctx, s).p, 'base64');
  let goed = true;
  for (let i = 0; i < verwacht.length; i++) if (bin[i * PAK.bytes + 7] !== verwacht[i]) goed = false;
  check('alle typen in het positiebericht', goed);
  check('reus is groot en sterk', TYPEN[TYPE.reus].schaal > 2 && TYPEN[TYPE.reus].hp > TYPEN[TYPE.zombie].hp && TYPEN[TYPE.reus].schade > TYPEN[TYPE.zombie].schade);
  check('baby is klein en snel', TYPEN[TYPE.baby].schaal < 0.7 && TYPEN[TYPE.baby].tempo > 1);
}

// 5. Verspreid spawnen: met verdeeld = 1 staat geen enkele zombie dicht bij de speler en liggen ze niet op elkaars lip.
{
  const w0 = verse();
  const sp = [speler('a', mx, mz, w0)];
  const { ctx, srv, s } = opzet(sp);
  const oud = ZOMBIES.verdeeld;
  ZOMBIES.verdeeld = 1;
  s.spawnWacht = 0; s.volgendeGolf = 1e9; s.nogSpawnen = 20;
  try {
    for (let t = 0; t < 80 && s.n < 20; t++) srv.tick(ctx, s, t / 20);
    let dichtbij = 0, ver = 0;
    for (let i = 0; i < s.n; i++) {
      const d = Math.hypot(s.x[i] - sp[0].pos.x, s.z[i] - sp[0].pos.z);
      if (d < ZOMBIES.minVerdeeld - 2) dichtbij++;
      if (d > 40) ver++;
    }
    check(`verspreid: ${s.n} zombies, geen enkele dichtbij de speler`, s.n >= 15 && dichtbij === 0);
    check(`verspreid: ${ver} van ${s.n} ver van de speler (> 40 blokken)`, ver >= 5);
    let dicht = 0;
    for (let i = 0; i < s.n; i++) for (let j = i + 1; j < s.n; j++)
      if (Math.hypot(s.x[i] - s.x[j], s.z[i] - s.z[j]) < 1) dicht++;
    check('verspreid: geen twee zombies op dezelfde plek', dicht === 0);
  } finally { ZOMBIES.verdeeld = oud; }
}

// 6. Speler dood -> speler-zombie op zijn laatste plek.
{
  const w0 = verse();
  const A = speler('a', mx - 8, mz, w0), B = speler('b', mx + 8, mz, w0);
  const { ctx, srv, s } = opzet([A, B]);
  srv.tick(ctx, s, 0.05);
  const bx = B.pos.x, bz = B.pos.z;
  const levend = [A];
  ctx.spelers = () => levend;
  srv.tick(ctx, s, 0.1);
  let gevonden = -1;
  for (let j = 0; j < s.n; j++) if (s.type[j] === TYPE.speler) gevonden = j;
  check('speler die sterft wordt een speler-zombie', gevonden >= 0);
  check('speler-zombie staat op de laatste plek van de speler', gevonden >= 0 && Math.hypot(s.x[gevonden] - bx, s.z[gevonden] - bz) < 2);
}

// 7. Vuurzombie steekt je aan, TNT-zombie ontploft bij zijn dood.
{
  const w0 = verse();
  const A = speler('a', mx, mz, w0);
  const { ctx, srv, s } = opzet([A]);
  const [fx, fy, fz] = opDak(ctx.world, A);
  nieuweZombie(ctx, s, fx, fy, fz, TYPE.vuur);
  for (let t = 0; t < 200 && !ctx.naar.some(([id]) => id === 'a'); t++) {
    A.pos.x = s.x[0]; A.pos.z = s.z[0] - 0.4; srv.tick(ctx, s, t / 20);
  }
  const raak = ctx.naar.find(([id]) => id === 'a');
  check('vuurzombie: schade en brand in het raakbericht', raak && raak[1].brand === 60 && raak[1].schade === TYPEN[TYPE.vuur].schade);

  const w1 = verse();
  const B = speler('b', mx, mz, w1);
  const { ctx: ctx2, srv: srv2, s: s2 } = opzet([B]);
  const [tx, ty, tz] = opDak(ctx2.world, B, 2, 4);
  const i = nieuweZombie(ctx2, s2, tx, ty, tz, TYPE.tnt), nr = s2.nr[i];
  s2.verdoofd[i] = 100;   // blijft staan zodat hij niet wegloopt
  const voor = ctx2.world.veranderd.size;
  for (let k = 0; k < TYPEN[TYPE.tnt].hp; k++) {
    srv2.ontvang(ctx2, s2, 'b', { sla: nr });
    B.pos.x = s2.x[i]; B.pos.z = s2.z[i] - 0.5;
    srv2.tick(ctx2, s2, 0.1);
  }
  check('TNT-zombie: knalbericht naar iedereen', ctx2.alle.some(b => Array.isArray(b.knal) && b.knal.length === 4));
  check('TNT-zombie: blokken weg van de knal', ctx2.world.veranderd.size > voor);
}

// 8. Tijd per tick: 20 spelers die rondlopen, 36 zombies.
{
  const w0 = verse();
  const sp = Array.from({ length: 20 }, (_, i) => speler('p' + i, mx + Math.cos(i) * 15, mz + Math.sin(i) * 15, w0));
  const { ctx, srv, s } = opzet(sp);
  for (let i = 0; i < 400 && s.n < ZOMBIES.max; i++) {
    const [x, y, z] = plek(ctx.world, 4 + ((i * 37) % (ctx.world.size[0] - 8)), 4 + ((i * 53) % (ctx.world.size[2] - 8)));
    if (y > 0 && y < ctx.world.size[1] - 3) nieuweZombie(ctx, s, x, y, z);
  }
  const tijden = [];
  for (let t = 0; t < 20 * 40; t++) {
    for (let j = 0; j < sp.length; j++) {
      const a = j + t * 0.01, r = 6 + 14 * (0.5 + 0.5 * Math.sin(t * 0.015 + j));
      sp[j].pos.x = mx + Math.cos(a) * r; sp[j].pos.z = mz + Math.sin(a) * r; sp[j].pos.y = grondY(ctx.world, sp[j].pos.x, sp[j].pos.z);
    }
    const t0 = performance.now();
    srv.tick(ctx, s, t / 20);
    tijden.push(performance.now() - t0);
  }
  tijden.sort((a, b) => a - b);
  const p95 = tijden[Math.floor(tijden.length * 0.95)];
  console.log(`  20 spelers, ${s.n} zombies: p50 ${tijden[tijden.length >> 1].toFixed(3)} · p95 ${p95.toFixed(3)} ms; veld ${s.veld.gebouwd}× gebouwd, ${s.veld.knopen} knopen, heap ${s.veld.heapMax}`);
  check('p95 < 1 ms met 20 spelers en 36 zombies', p95 < 1 && s.n >= 30);
  const lengte = JSON.stringify({ t: 'ramp', id: 'zombies', b: srv.toestand(ctx, s) }).length;
  check(`positiebericht met ${s.n} zombies klein (${lengte} B, ${(lengte * 10 / 1024).toFixed(1)} kB/s)`, lengte * 10 < 5 * 1024);
}

console.log(`test-zombies: ${ok} controles ok`);
