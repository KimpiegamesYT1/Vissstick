// Laserveger met een echte speler (Player, botsing, schade) en het echte browser-deel, met vertraging ertussen (zoals golf.mjs):
//   node --import ./registreer.mjs laser.mjs
// Bewijst: wie doet wat de actiebalk zegt (250 ms reactietijd) krijgt van geen enkele balk schade, ook met 150-300 ms wisselende
// vertraging en in de eindfase; wie stilstaat krijgt ze allemaal, op elke map en elke startplek; het verkeerde doen helpt niet; onder
// een laag plafond, op de grond gehouden, zwevend en als laatkomer blijft het eerlijk.
import { createRequire } from 'node:module';
import path from 'node:path';
import { maakBrowser, maakRandom, TPS, verseKaart, laadKaart } from './nep.mjs';

const require = createRequire(import.meta.url);
const { ServerRampen } = require(path.resolve(import.meta.dirname, '../../../modules/disasters/rampen'));
const { testKaarten } = require('./kaart.js');
const { BALK } = await import('/disasters/js/rampen/server/laserveger.js');
let fouten = 0;
const check = (naam, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FOUT'} ${naam}${extra ? ` (${extra})` : ''}`); if (!ok) fouten++; };
const REACTIE = 5;   // ticks

function speel({ vertraging = 0, jitter = 0, gedrag, zaad = 3, laat = 0, map = null, spawn = 2, plek = null, voor = () => {}, ticks = 1800, eind = 0 }) {
  const rnd = maakRandom(zaad), wacht = [];
  let b = null, k = 0;
  const stuur = m => { if (m.t === 'ramp' && b) wacht.push({ op: k + vertraging + Math.floor(rnd() * (jitter + 1)), m: JSON.parse(JSON.stringify(m)) }); };
  // De server ziet de speler ook (anders weet hij de verdieping niet), met dezelfde vertraging niet nodig: hij staat stil.
  const r = new ServerRampen({ stuurAlle: stuur, stuurBlokken() {}, random: rnd, log: t => { if (/tick:|mislukt/.test(t)) { console.log(t); fouten++; } },
    spelers: () => (b ? [{ id: 'jij', naam: 'A', levend: true, pos: { ...b.speler.pos, yaw: 0, pitch: 0, grond: b.speler.onGround, sluip: b.speler.sneaking } }] : []) });
  r.nieuweWereld((map || laadKaart()).laad());
  const maak = () => {
    const x = maakBrowser({ kaart: map ? map.laad() : verseKaart(), modus: 'online', zaad });
    x.manager.synchroniseer(['laserveger']);
    const p = x.speler;
    p.spawn(plek || x.world.header.spawns[spawn]);
    voor(p, x);
    for (let i = 0; i < 40; i++) p.tick({});
    p.takeEvents();
    return x;
  };
  if (!laat) b = maak();
  r.start('laserveger');
  const uit = { balken: 0, soort: [0, 0], treffers: [], acties: 0, cue: [] }, gezien = new Set();
  let sinds = 0, laatsteOp = 0;
  while (k < ticks) {
    k++;
    r.tick();
    if (eind && k === eind) r.eindfase();
    if (laat && k === laat) {
      b = maak();
      r.bijLaden(m => { if (m.t === 'ramp') wacht.push({ op: k + vertraging, m: JSON.parse(JSON.stringify(m)) }); }, () => {});
    }
    if (!b) continue;
    while (wacht.length && Math.max(laatsteOp, wacht[0].op) <= k) { const w = wacht.shift(); laatsteOp = Math.max(laatsteOp, w.op); b.manager.ontvang(w.m.id, w.m.b); }
    const p = b.speler, a = b.manager.active.get('laserveger'), s = a.state;
    p.health = 20;
    const tekst = a.def.balk(b.manager.ctx, s)?.map(d => d[0]).join('') || '';
    const nu = /SPRING NU!/.test(tekst) ? 1 : /BUK NU!/.test(tekst) ? 2 : 0;
    sinds = nu ? sinds + 1 : 0;
    if (sinds === 1) uit.acties++;
    p.tick(gedrag(sinds >= REACTIE ? nu : 0, sinds === REACTIE));
    b.manager.update(1 / TPS);
    b.effecten.update(1 / TPS, 1);
    for (const q of s.balken) if (q.op > 0 && q.klaar && !gezien.has(`${q.nr}.${q.i}`)) { gezien.add(`${q.nr}.${q.i}`); uit.balken++; uit.soort[q.soort]++; }
    for (const e of p.takeEvents()) if (e.type === 'schade') uit.treffers.push(`${e.cause}@${k}`);
  }
  uit.b = b; uit.s = b.manager.active.get('laserveger').state;
  return uit;
}

const stil = () => ({});
const goed = (nu, eerst) => ({ jump: nu === 1 && eerst, sneak: nu === 2 });
const alleenSpring = nu => ({ jump: nu > 0 }), alleenBuk = () => ({ sneak: true });
for (const [naam, vertraging, jitter] of [['zonder vertraging', 0, 0], ['150 ms vertraging', 3, 0], ['150-300 ms, wisselend', 3, 3]]) {
  const a = speel({ vertraging, jitter, gedrag: goed, eind: 1300 });
  check(`${naam}: doen wat er staat ontwijkt elke balk`, !a.treffers.length && a.balken >= 8 && a.soort.every(n => n >= 3), `${a.balken} balken (${a.soort.join(' laag, ')} hoog), geraakt: ${a.treffers.join(' ') || 'nooit'}`);
  const c = speel({ vertraging, jitter, gedrag: stil, eind: 1300 });
  check(`${naam}: stilstaan raakt je`, c.treffers.length >= c.balken - 1 && c.balken >= 8 && c.treffers.every(t => t.startsWith('laserveger')), `${c.treffers.length} van ${c.balken} balken`);
}
{
  const a = speel({ gedrag: alleenBuk });
  check('altijd bukken: alleen de lage balken raken', a.treffers.length === a.soort[BALK.laag] && a.soort[BALK.hoog] > 0, `${a.treffers.length} treffers, ${a.soort.join(' laag, ')} hoog`);
  const b = speel({ gedrag: alleenSpring });
  check('altijd springen: alleen de hoge balken raken', b.treffers.length === b.soort[BALK.hoog] && b.soort[BALK.laag] > 0, `${b.treffers.length} treffers, ${b.soort.join(' laag, ')} hoog`);
  const c = speel({ gedrag: goed, voor: p => { p.springenUit = true; } });
  check('niet kunnen springen: bukken helpt overal tegen', !c.treffers.length && c.balken >= 5, c.treffers.join(' '));
  const d = speel({ gedrag: stil, voor: p => { p.gravityShift = true; } });
  check('zwevend raakt geen balk je', !d.treffers.length, d.treffers.join(' '));
  const e = speel({ vertraging: 3, laat: 500, gedrag: goed });
  check('laatkomer: ontwijkt wat nog komt', !e.treffers.length && e.balken >= 4, `${e.balken} balken, ${e.treffers.join(' ')}`);
  const f = speel({ vertraging: 3, laat: 500, gedrag: stil });
  check('laatkomer: stilstaan raakt je', f.treffers.length >= f.balken - 1 && f.balken >= 4, `${f.treffers.length} van ${f.balken}`);
}
// Laag plafond: een kamertje met 2 blokken (sprong van 0,2) en van 2,5 blok hoog.
for (const [naam, hoog] of [['2 blokken hoge gang', 2], ['3 blokken hoge gang', 3]]) {
  const kamer = (p, x) => {
    const [sx, , sz] = x.world.header.spawns[2].map(Math.floor), sy = Math.floor(p.pos.y), steen = x.world.info.findIndex(i => !i.air && i.material?.vast && i.boxes?.length === 1 && i.boxes[0][4] === 1 && i.boxes[0][1] === 0);
    const lijst = [];
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
      lijst.push([sx + i, sy - 1, sz + j, steen]);
      for (let y = 0; y < hoog; y++) lijst.push([sx + i, sy + y, sz + j, 0]);
      lijst.push([sx + i, sy + hoog, sz + j, steen]);
    }
    x.world.toegestaan = true; x.world.applyChanges(lijst); x.world.toegestaan = false;
    if (x.world.getBlock(sx, sy + hoog, sz) !== steen) throw new Error('kamer niet gebouwd');
  };
  const a = speel({ vertraging: 3, jitter: 3, gedrag: goed, voor: kamer }), b = speel({ gedrag: stil, voor: kamer });
  check(`${naam}: ontwijken kan`, !a.treffers.length && a.balken >= 5, `ruimte ${a.s.ruimte.toFixed(2)}, ${a.balken} balken, ${a.treffers.join(' ')}`);
  check(`${naam}: stilstaan raakt je`, b.treffers.length >= b.balken - 1, `${b.treffers.length} van ${b.balken}`);
}
// Rennend over een groot plat dak, steeds een andere kant op (ook met de balk mee en ertegenin).
{
  let k = 0, van = 0;
  const dak = (p, x) => {
    const lijst = [], steen = x.world.info.findIndex(i => !i.air && i.material?.vast && i.boxes?.length === 1 && i.boxes[0][4] === 1 && i.boxes[0][1] === 0), [MX, MY, MZ] = x.world.size;
    for (let i = 5; i < MX - 5; i++) for (let j = 5; j < MZ - 5; j++) lijst.push([i, MY - 6, j, steen]);
    x.world.toegestaan = true; x.world.applyChanges(lijst); x.world.toegestaan = false;
    p.spawn([MX / 2, MY - 5, MZ / 2]); k = 0; van = MY - 5;
  };
  const ren = f => (nu, eerst) => ({ ...f(nu, eerst), forward: 1, sprint: true, yaw: Math.floor(k++ / 70) * Math.PI / 2 });
  let raak = [], balken = 0;
  for (const zaad of [1, 2, 3, 4]) { const a = speel({ zaad, vertraging: 3, jitter: 3, gedrag: ren(goed), voor: dak }); raak.push(...a.treffers); balken += a.balken; if (a.b.speler.pos.y < van - 1) raak.push('gevallen'); }
  check('rennend: doen wat er staat ontwijkt elke balk', !raak.length && balken > 30, `${balken} balken, ${raak.join(' ')}`);
}
// Alle maps, drie startplekken: overal is er iets te doen en is het te ontwijken.
for (const map of testKaarten().maps) {
  const n = map.laad().header.spawns.length;
  let balken = 0, raakStil = 0, raakGoed = [];
  for (const spawn of [0, n >> 1, n - 1]) {
    const a = speel({ map, spawn, vertraging: 3, gedrag: goed, ticks: 1000 }), c = speel({ map, spawn, gedrag: stil, ticks: 1000 });
    balken += c.balken; raakStil += c.treffers.length; raakGoed.push(...a.treffers);
  }
  check(`${map.id}: te ontwijken, en stilstaan raakt op 3 plekken`, !raakGoed.length && balken >= 6 && raakStil >= balken - 3, `${raakStil} van ${balken}; goed gedaan: ${raakGoed.join(' ') || 'nooit geraakt'}`);
}
process.exit(fouten ? 1 : 0);
