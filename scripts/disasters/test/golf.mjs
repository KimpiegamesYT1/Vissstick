// Aardbeving met een echte speler (Player, botsing, schade) en het echte browser-deel, los van elkaar met vertraging:
//   node --import ./registreer.mjs golf.mjs
// Bewijst: wie springt als de actiebalk "SPRING NU!" zegt (met 250 ms reactietijd) krijgt van geen enkele golf schade, ook met
// 150 ms vertraging in beide richtingen; wie stilstaat krijgt ze allemaal; schrap staan en zweven werken; een laatkomer ziet
// dezelfde golven; een vallend plafond raakt wie eronder blijft staan. Schrijft gewone regels; exitcode 1 bij een fout.
import { createRequire } from 'node:module';
import path from 'node:path';
import { maakBrowser, maakRandom, TPS, verseKaart, laadKaart } from './nep.mjs';

const require = createRequire(import.meta.url);
const { ServerRampen } = require(path.resolve(import.meta.dirname, '../../../modules/disasters/rampen'));
const { EARTHQUAKE: E } = await import('/disasters/js/rampen/server/earthquake.js');
let fouten = 0;
const check = (naam, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FOUT'} ${naam}${extra ? ` (${extra})` : ''}`); if (!ok) fouten++; };
const REACTIE = 5;   // ticks

// Eén speler op een vaste, veilige plek (geen scheuren en instortingen: alleen de golven tellen hier).
function speel({ vertraging = 0, gedrag, zaad = 3, jitter = 0, laat = 0, voor = () => {} }) {
  const rnd = maakRandom(zaad), wacht = [];   // berichten onderweg: { op, id, b }
  let b = null, k = 0;
  const stuur = m => { if (m.t === 'ramp' && b) wacht.push({ op: k + vertraging + Math.floor(rnd() * (jitter + 1)), m: JSON.parse(JSON.stringify(m)) }); };
  const r = new ServerRampen({ stuurAlle: stuur, stuurBlokken() {}, spelers: () => [], random: rnd, log: t => { if (/tick:|mislukt/.test(t)) { console.log(t); fouten++; } } });
  r.nieuweWereld(laadKaart().laad());
  const maak = () => {
    const x = maakBrowser({ kaart: verseKaart(), modus: 'online', zaad });
    x.manager.synchroniseer(['earthquake']);
    const p = x.speler, [px, py, pz] = x.world.header.spawns[2];
    p.spawn([px, py, pz]);
    for (let i = 0; i < 20; i++) p.tick({});
    voor(p);
    return x;
  };
  if (!laat) b = maak();
  r.start('earthquake');
  const st = r.active.get('earthquake').state, uit = { golven: 0, treffers: [], sprongen: 0 };
  let sinds = 0, laatsteOp = 0;
  while (r.active.has('earthquake') && k < 3000) {
    k++;
    r.tick();
    uit.golven = st.golfNr;
    if (laat && k === laat) {
      b = maak();
      const op = k + vertraging;
      r.bijLaden(m => { if (m.t === 'ramp') wacht.push({ op, m: JSON.parse(JSON.stringify(m)) }); }, () => {});
    }
    if (!b) continue;
    while (wacht.length && Math.max(laatsteOp, wacht[0].op) <= k) { const w = wacht.shift(); laatsteOp = Math.max(laatsteOp, w.op); b.manager.ontvang(w.m.id, w.m.b); }
    const p = b.speler, s = b.manager.active.get('earthquake').state;
    p.health = 20;
    // Wat de speler ziet: de actiebalk. Hij reageert REACTIE ticks later.
    const tekst = b.manager.active.get('earthquake').def.balk(b.manager.ctx, s)?.map(d => d[0]).join('') || '';
    sinds = /NU!/.test(tekst) ? sinds + 1 : 0;
    const doe = sinds === REACTIE;
    if (doe) uit.sprongen++;
    p.tick(gedrag(doe, sinds >= REACTIE));
    b.manager.update(1 / TPS);
    b.effecten.update(1 / TPS, 1);
    for (const e of p.takeEvents()) if (e.type === 'schade') uit.treffers.push(`${e.cause}@${k}`);
  }
  uit.duur = k / TPS;
  uit.beeld = b.effecten.golfBeeld;
  uit.pos = b.speler.pos;
  return uit;
}

const stil = () => ({}), spring = doe => ({ jump: doe }), sluip = (doe, nu) => ({ sneak: nu });
const vertragingen = [['zonder vertraging', 0, 0], ['150 ms vertraging', 3, 0], ['150-300 ms, wisselend', 3, 3]];
for (const [naam, vertraging, jitter] of vertragingen) {
  const a = speel({ vertraging, jitter, gedrag: spring });
  check(`${naam}: springen op het teken ontwijkt elke golf`, !a.treffers.length && a.sprongen >= 7, `${a.sprongen} sprongen, ${a.golven} golven, geraakt: ${a.treffers.join(' ') || 'nooit'}`);
  const c = speel({ vertraging, jitter, gedrag: stil });
  check(`${naam}: stilstaan raakt je`, c.treffers.length >= 8 && c.treffers.every(t => t.startsWith('earthquake')), `${c.treffers.length} van ${c.golven} golven`);
}
{
  const a = speel({ gedrag: spring, voor: p => { p.springenUit = true; } });
  check('Aan de grond: springen kan niet, dus geraakt', a.treffers.length >= 8, `${a.treffers.length}`);
  const b = speel({ vertraging: 3, gedrag: sluip, voor: p => { p.springenUit = true; } });
  check('Aan de grond: schrap staan (sluipen) helpt', !b.treffers.length, b.treffers.join(' '));
  const c = speel({ gedrag: sluip });
  check('sluipen helpt niet als je kunt springen', c.treffers.length >= 8, `${c.treffers.length}`);
  const d = speel({ gedrag: stil, voor: p => { p.gravityShift = true; } });
  check('Gravity Shift: zwevend raakt de golf je niet', !d.treffers.length, d.treffers.join(' '));
  const e = speel({ vertraging: 3, laat: 700, gedrag: spring });
  check('laatkomer: ontwijkt de golven die nog komen', !e.treffers.length && e.sprongen >= 4, `${e.sprongen} sprongen, ${e.treffers.join(' ')}`);
  const f = speel({ vertraging: 3, laat: 700, gedrag: stil });
  check('laatkomer: stilstaan raakt je', f.treffers.length >= 4, `${f.treffers.length}`);
}
{
  // Een instorting los nagespeeld: wie onder het plafond blijft staan wordt geraakt, wie wegstapt of erbovenop staat niet.
  const b = maakBrowser({ kaart: verseKaart(), modus: 'online', zaad: 1 }), p = b.speler;
  b.manager.synchroniseer(['earthquake']);
  const [x, y, z] = b.world.header.spawns[2].map(Math.floor);
  const val = (px, py) => {
    p.spawn([px, py, z + 0.5]);
    for (let i = 0; i < 20; i++) p.tick({});
    p.takeEvents();
    b.manager.ontvang('earthquake', { start: 1, x: 5, y: 10, z: 5, w: 5000, duur: 9000 });
    b.manager.ontvang('earthquake', { i: [1, 0, 45, x, y + 7, z, x + 1, y + 7, z] });
    let balk = '';
    for (let i = 0; i < 90; i++) {
      if (i === 45) b.manager.ontvang('earthquake', { v: [1, y + 7] });
      if (i === 20) balk = JSON.stringify(b.manager.active.get('earthquake').def.balk(b.manager.ctx, b.manager.active.get('earthquake').state));
      p.tick({}); b.manager.update(1 / TPS);
    }
    return [p.takeEvents().filter(e => e.type === 'schade').map(e => e.amount).join(), balk];
  };
  const onder = val(x + 0.5, y), ver = val(x - 2.5, y);
  check('plafond: eronder blijven staan', onder[0] === String(E.instortSchade) && /WEG HIER/.test(onder[1]), `schade ${onder[0]}, balk ${onder[1]}`);
  check('plafond: drie blokken verder niets', ver[0] === '' && !/WEG HIER/.test(ver[1]), `schade ${ver[0]}`);
}
process.exit(fouten ? 1 : 0);
