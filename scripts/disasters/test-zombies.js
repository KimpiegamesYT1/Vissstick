// Test van het server-deel van Zombie-apocalyps (web/disasters/js/rampen/server/zombies.js), op de echte map.
//   node scripts/disasters/test-zombies.js
// - het positiebericht (base64, 9 bytes per zombie) komt goed terug (binnen 1/64 blok, met het type);
// - elk type heeft zijn eigen schaal, hp en schade; speciale zombies zijn duidelijk sterker/anders; een verspreide golf
//   staat ver van de spelers en niet op elkaars lip;
// - een speler die sterft wordt een speler-zombie op zijn laatste plek; een vuurzombie stuurt brand mee en steekt blokken
//   aan; een TNT-zombie ontploft bij zijn dood, maar ook na een lont als hij dichtbij komt (met kettingreactie);
// - een zombie jaagt op de dichtstbijzijnde speler en komt bij hem (ook via het gedeelde stroomveld met meerdere doelen);
// - een zombie sloopt een muur voor zich (ook dichtbij/de frontcel), en voltooide blokken gaan niet verloren tussen twee
//   rasterticks; een geslagen zombie jaagt (even) op zijn aanvaller;
// - een zombie die een speler raakt: zendNaar die speler met { raak, wie };
// - een klap ({ sla: nr }) van te ver weg of van een onbekende speler telt niet; dichtbij wel (hp omlaag, { klap } naar
//   iedereen), hooguit één per tick per speler; na `hp` klappen valt hij om en verdwijnt;
// - spelers die wegvallen tijdens een golf stoppen de ramp niet;
// - toestand() en de tijd per tick met 20 spelers en 36 zombies.

const assert = require('assert');
const path = require('path');
const { testKaarten } = require('./test/kaart');
const { BlokWereld } = require('../../web/disasters/js/blokwereld.js');
const { extraBlokken } = require('../../web/disasters/js/map.js');
const { vuurVan } = require('../../web/disasters/js/vuurlogica.js');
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
  check('specials zijn duidelijk anders dan de gewone zombie',
    TYPEN[TYPE.jockey].tempo > TYPEN[TYPE.zombie].tempo && TYPEN[TYPE.jockey].sprong > 1
    && TYPEN[TYPE.vuur].brand >= 100 && TYPEN[TYPE.vuur].sloop < 1
    && TYPEN[TYPE.duw].duw >= 1.5 && TYPEN[TYPE.duw].duwOmhoog > 0.6
    && TYPEN[TYPE.tnt].knal && TYPEN[TYPE.tnt].gewicht >= 8
    && TYPEN[TYPE.speler].hp > TYPEN[TYPE.zombie].hp && TYPEN[TYPE.speler].schade > TYPEN[TYPE.zombie].schade
    && TYPEN[TYPE.reus].weerstand > 0 && TYPEN[TYPE.reus].sloop < 1);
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

// 7. Vuurzombie steekt je aan en blokken in brand, TNT-zombie ontploft bij zijn dood of na zijn lont.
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
  check('vuurzombie: schade en lange brand in het raakbericht', raak && raak[1].brand === TYPEN[TYPE.vuur].brand && raak[1].brand >= 100 && raak[1].schade === TYPEN[TYPE.vuur].schade);
  check('vuurzombie: steekt blokken om zich heen aan', (vuurVan(ctx.world)?.n || 0) > 0);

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
  const knal2 = ctx2.alle.find(b => Array.isArray(b.knal));
  check('TNT-zombie: knalbericht naar iedereen', !!knal2 && knal2.knal.length === 4);
  check('TNT-zombie: grote knal (straal 4)', knal2 && knal2.knal[3] === ZOMBIES.tntStraal && ZOMBIES.tntStraal >= 4);
  check('TNT-zombie: blokken weg van de knal', ctx2.world.veranderd.size > voor);

  // Lont: TNT vlak bij een speler knippert (bit 7 van het type in het positiebericht) en ontploft daarna vanzelf.
  const w2 = verse();
  const C = speler('c', mx, mz, w2);
  const { ctx: ctx3, srv: srv3, s: s3 } = opzet([C]);
  const tx3 = C.pos.x - 1.2, tz3 = C.pos.z, ty3 = grondY(ctx3.world, tx3, tz3);
  const it = nieuweZombie(ctx3, s3, tx3, ty3, tz3, TYPE.tnt), nrt = s3.nr[it];
  srv3.tick(ctx3, s3, 0.05);
  check('TNT-zombie: lont brandt zodra je dichtbij staat', s3.lont[it] > 0 && s3.lont[it] <= ZOMBIES.tntLont);
  const bin = Buffer.from(srv3.toestand(ctx3, s3).p, 'base64');
  const o = [...s3.nr.slice(0, s3.n)].indexOf(nrt) * PAK.bytes;
  check('TNT-lont in het positiebericht (typebit)', bin[o + 7] === (TYPE.tnt | PAK.lont) && (bin[o + 7] & PAK.typeMask) === TYPE.tnt);
  for (let t = 0; t < ZOMBIES.tntLont + 8 && !ctx3.alle.some(b => Array.isArray(b.knal)); t++) srv3.tick(ctx3, s3, t / 20);
  check('TNT-zombie: ontploft na de lont zonder klap', ctx3.alle.some(b => Array.isArray(b.knal) && b.knal.length === 4));

  // Kettingreactie: een tweede TNT-zombie dichtbij krijgt een korte lont en ontploft ook.
  const w3 = verse();
  const D = speler('d', mx, mz, w3);
  const { ctx: ctx4, srv: srv4, s: s4 } = opzet([D]);
  const j1 = nieuweZombie(ctx4, s4, D.pos.x - 1.2, D.pos.y, D.pos.z, TYPE.tnt);
  const j2 = nieuweZombie(ctx4, s4, D.pos.x - 2.2, D.pos.y, D.pos.z, TYPE.tnt);   // naast j1, buiten de trigger van D
  srv4.tick(ctx4, s4, 0.05);
  let keten = false;
  for (let t = 0; t < ZOMBIES.tntLont + 20 && !keten; t++) {
    srv4.tick(ctx4, s4, t / 20);
    if (s4.dood[j2] > 0 || s4.lont[j2] > 0) keten = true;
  }
  check('TNT-zombie: kettingreactie naar TNT in de buurt', keten && (s4.lont[j2] > 0 || s4.dood[j2] > 0 || s4.n < 2));
}

// 8. Muur slopen dichtbij: de frontcel wordt gesloopt en klaar blokken gaan niet verloren tussen rasterticks.
{
  const w0 = verse();
  const A = speler('a', mx, mz, w0);
  const { ctx, srv, s } = opzet([A]);
  const wx = Math.floor(A.pos.x) - 1, wz = Math.floor(A.pos.z), wy = Math.floor(A.pos.y);
  const muur = ctx.world.info.findIndex(b => !b.air && !b.water && !b.plant && b.material?.sterkte > 0 && b.material?.sterkte !== Infinity);
  ctx.world.applyChanges([[wx, wy, wz, muur], [wx, wy + 1, wz, muur]]);
  const i = nieuweZombie(ctx, s, wx - 0.5, A.pos.y, wz + 0.5);
  let voorbij = false;
  for (let t = 0; t < 400 && !voorbij; t++) {
    srv.tick(ctx, s, t / 20);
    voorbij = s.x[i] > wx + 0.5 || ctx.naar.length > 0;
  }
  const [sx, , sz] = ctx.world.size;
  const weg = ctx.world.blocks[(wy * sz + wz) * sx + wx] === 0 || ctx.world.blocks[((wy + 1) * sz + wz) * sx + wx] === 0;
  check('zombie sloopt een muur vlakbij (frontcel) en komt voorbij', weg && s.gesloopt >= 1 && voorbij);
}

// 9. Aanvaller achterna: een geslagen zombie kiest zijn aanvaller als doel.
{
  const w0 = verse();
  const A = speler('a', mx, mz, w0), B = speler('b', mx - 2, mz, w0);
  const { ctx, srv, s } = opzet([A, B]);
  const i = nieuweZombie(ctx, s, A.pos.x - 0.7, A.pos.y, A.pos.z);
  for (let t = 0; t < 5; t++) srv.tick(ctx, s, t / 20);
  check('zombie koos eerst dichtstbijzijnde speler', s.dX[i] === Math.fround(A.pos.x));
  srv.ontvang(ctx, s, 'b', { sla: s.nr[i] });
  for (let t = 0; t < 8; t++) srv.tick(ctx, s, t / 20);
  check('geslagen zombie jaagt op zijn aanvaller', s.dX[i] === Math.fround(B.pos.x) && s.boos[i] > 0);
}

// 9b. Spelers vallen weg terwijl er een golf uit de grond komt: de beurt wees dan naar een speler die er niet meer was en
// de ramp stopte met een fout.
{
  const w0 = verse();
  const vier = [-6, -2, 2, 6].map((d, i) => speler('p' + i, mx + d, mz, w0));
  const { ctx, srv, s } = opzet(vier);
  const oud = ZOMBIES.verdeeld;
  ZOMBIES.verdeeld = 0;   // alle zombies om de beurt bij een speler
  try {
    let fout = null;
    for (let beurt = 0; beurt < 4; beurt++) for (const over of [vier.slice(0, 1), vier.slice(0, 2), []]) {
      ctx.spelers = () => over;
      s.spelerBeurt = beurt; s.spawnWacht = 0; s.nogSpawnen = 3;
      try { for (let t = 0; t < 20; t++) srv.tick(ctx, s, t / 20); } catch (e) { fout ||= e; }
    }
    check(`spelers vallen weg tijdens een golf: geen fout${fout ? ` (${fout.message})` : ''}`, !fout && s.n > 0);
  } finally { ZOMBIES.verdeeld = oud; }
}

// 10. Tijd per tick: 20 spelers die rondlopen, 36 zombies.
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
