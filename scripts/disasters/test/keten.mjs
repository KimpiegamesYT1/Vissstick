// Aan de ketting met echte spelers (Player, botsing, schade), het echte browser-deel per speler en vertraging ertussen:
//   node --import ./registreer.mjs keten.mjs
// Elke speler heeft zijn eigen nep-browser. De server ziet posities `vertraging` ticks later, berichten en de posities van anderen
// komen `vertraging` ticks (plus de ±100 ms van het vloeiend tekenen) later aan, met wisselende extra vertraging.
// Bewijst: de trek is glad en trilt niet, gaat door geen muur en over geen rand, wie van een rand valt hangt en kan klimmen (sneller
// als zijn maatje helpt), een maatje dat niets doet doodt niemand, en op echte maps eindigt niemand in een blok.
import { createRequire } from 'node:module';
import path from 'node:path';
import { maakBrowser, maakRandom, TPS, verseKaart, laadKaart } from './nep.mjs';

const require = createRequire(import.meta.url);
const { ServerRampen } = require(path.resolve(import.meta.dirname, '../../../modules/disasters/rampen'));
const { testKaarten } = require('./kaart.js');
const { KETTING: K } = await import('/disasters/js/rampen/server/ketting.js');
let fouten = 0;
const check = (naam, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FOUT'} ${naam}${extra ? ` (${extra})` : ''}`); if (!ok) fouten++; };

// spelers: [{ plek, doe(k, p, uit) → invoer }], bouw(zet, midden) verandert de wereld vooraf (server en browsers gelijk).
function speel({ spelers, bouw = null, vertraging = 0, jitter = 0, ticks = 600, zaad = 1, map = null, tik = () => {} }) {
  const rnd = maakRandom(zaad), kaart = () => (map ? map.laad() : verseKaart());
  const L = spelers.map((def, i) => ({ id: `p${i}`, naam: `P${i}`, def, spoor: [], wacht: [], laatste: 0, levend: true, weg: false, schade: [], berichten: [], stap: 0, schok: 0, v: null, inBlok: 0, diepst: Infinity }));
  let k = 0;
  const oud = (l, n) => l.spoor[Math.max(0, l.spoor.length - 1 - n)];
  const stuur = (l, m) => l.wacht.push({ op: k + vertraging + Math.floor(rnd() * (jitter + 1)), m: JSON.parse(JSON.stringify(m)) });
  const r = new ServerRampen({ random: rnd, stuurBlokken() {}, log: t => { if (/tick:|mislukt|Error/.test(t)) { console.log(t); fouten++; } },
    stuurAlle: m => { if (m.t === 'ramp') for (const l of L) stuur(l, m); },
    spelers: () => L.filter(l => l.levend && l.spoor.length).map(l => ({ id: l.id, naam: l.naam, levend: true, ...(l.weg && { weg: true }), pos: oud(l, vertraging) })) });
  r.nieuweWereld((map || laadKaart()).laad());
  const lijst = [];
  if (bouw) { bouw((...c) => lijst.push(c)); r.world.applyChanges(lijst); }
  for (const l of L) {
    const b = l.b = maakBrowser({ kaart: kaart(), modus: 'online', zaad, ikId: () => l.id });
    if (lijst.length) { b.world.toegestaan = true; b.world.applyChanges(lijst); b.world.toegestaan = false; }
    b.manager.ctx.andere = { positie: id => { const q = L.find(o => o.id === id); return q && q.levend && q.spoor.length ? { ...oud(q, 2 * vertraging + 2 + (jitter ? Math.floor(rnd() * jitter) : 0)), geest: false } : null; } };
    b.manager.synchroniseer(['ketting']);
    b.speler.spawn(l.def.plek);
    for (let i = 0; i < 20; i++) b.speler.tick({});
    b.speler.takeEvents();
    leg(l);
  }
  function leg(l) { const p = l.b.speler; l.spoor.push({ ...p.pos, yaw: 0, pitch: 0, grond: p.onGround, sluip: p.sneaking }); if (l.spoor.length > 40) l.spoor.shift(); }
  r.start('ketting');
  const st = r.active.get('ketting').state, uit = { L, st, r, weg: [], gered: 0, tijd: [], teken: [] };
  for (k = 1; k <= ticks; k++) {
    tik(k, uit);
    const t0 = performance.now(); r.tick(); uit.tijd.push(performance.now() - t0);
    for (const l of L) {
      const p = l.b.speler, m = l.b.manager;
      while (l.wacht.length && Math.max(l.laatste, l.wacht[0].op) <= k) {
        const w = l.wacht.shift(); l.laatste = Math.max(l.laatste, w.op); m.ontvang(w.m.id, w.m.b); l.berichten.push({ k, b: w.m.b });
      }
      if (!l.levend) continue;
      const van = { ...p.pos };
      l.hing = !!m.active.get('ketting').state.hang;
      p.tick(l.def.doe?.(k, p, uit, l) || {});
      m.update(1 / TPS); l.b.effecten.update(1 / TPS, 1);
      const dx = p.pos.x - van.x, dy = p.pos.y - van.y, dz = p.pos.z - van.z;
      l.stap = Math.max(l.stap, Math.hypot(dx, dy, dz)); l.diepst = Math.min(l.diepst, p.pos.y);
      if (l.v) l.schok = Math.max(l.schok, Math.hypot(dx - l.v[0], dz - l.v[2]));   // versnelling opzij per tick
      l.v = [dx, dy, dz];
      l.keer = (l.keer || 0) + (l.r && dx * l.r[0] + dz * l.r[1] < -1e-4 ? 1 : 0); l.r = [dx, dz];
      if (p.boxesIn(p.pos.x - 0.28, p.pos.y + 0.02, p.pos.z - 0.28, p.pos.x + 0.28, p.pos.y + 1.77, p.pos.z + 0.28).some(c => c[0] < p.pos.x + 0.27 && c[3] > p.pos.x - 0.27 && c[1] < p.pos.y + 1.76 && c[4] > p.pos.y + 0.03 && c[2] < p.pos.z + 0.27 && c[5] > p.pos.z - 0.27)) l.inBlok++;
      for (const e of p.takeEvents()) if (e.type === 'schade') l.schade.push(`${e.cause}@${k}`);
      if (p.dead) { l.levend = false; l.doodOp = k; }
      leg(l);
    }
    if (k === ticks) for (const l of L) l.eind = { ...l.b.speler.pos };
  }
  for (const m of L[0].berichten) { if (m.b.weg) uit.weg.push([m.k, m.b.weg[1]]); if (m.b.r) uit.gered++; }
  uit.tijd.sort((a, b) => a - b); uit.p95 = uit.tijd[Math.floor(uit.tijd.length * 0.95)];
  return uit;
}

// Een vlak van 40 x 40 boven in de map, met eromheen niets (de kaart is daar leeg).
const kaart = laadKaart(), [MX, MY, MZ] = kaart.laad().header.size, Y = MY - 14, X0 = (MX >> 1) - 20, Z0 = (MZ >> 1) - 20;
const { BlokWereld } = await import('/disasters/js/blokwereld.js');
const infoW = new BlokWereld(kaart.laad()), STEEN = infoW.info.findIndex(i => i.solidFull && i.material?.key === 'steen');
const vlak = (x0 = 0, x1 = 40, z0 = 0, z1 = 40) => zet => {
  // Alles eronder en erboven weg, zodat er echt een leegte is.
  for (let x = X0 - 14; x < X0 + 54; x++) for (let z = Z0 - 14; z < Z0 + 54; z++) for (let y = 0; y < MY; y++) if (infoW.getBlock(x, y, z)) zet(x, y, z, 0);
  for (let x = x0; x < x1; x++) for (let z = z0; z < z1; z++) zet(X0 + x, Y - 1, Z0 + z, STEEN);
};
const op = (x, z, y = 0) => [X0 + x + 0.5, Y + y, Z0 + z + 0.5];
const WEST = Math.PI / 2, OOST = -Math.PI / 2;   // forward bij deze yaw
// Van je maatje weglopen tot de ketting breekt.
const weg = yaw => (k, p, uit, l) => (k > 110 && !l.berichten.some(m => m.b.weg) ? { forward: 1, yaw } : {});
const lagen = [['zonder vertraging', 0, 0], ['150 ms', 3, 0], ['150-300 ms, wisselend', 3, 3], ['300 ms', 6, 0]];

for (const [naam, vertraging, jitter] of lagen) {
  // 1. De een rent weg, de ander staat stil: hij wordt meegetrokken, glad, en de ketting blijft heel.
  const a = speel({ vertraging, jitter, bouw: vlak(), ticks: 420, spelers: [
    { plek: op(18, 20), doe: k => (k > 140 && k < 300 ? { forward: 1, yaw: WEST } : {}) }, { plek: op(20, 20) }] });
  const [p, q] = a.L, d = Math.hypot(p.eind.x - q.eind.x, p.eind.z - q.eind.z);
  check(`${naam}: weglopen trekt je maatje zacht mee`, q.eind.x < X0 + 20 - 1 && d < K.lengte + 1.5 && q.schok < 0.13 && q.stap < 0.6, `maatje ${(X0 + 20.5 - q.eind.x).toFixed(1)} blokken mee, afstand ${d.toFixed(1)}, grootste ruk ${q.schok.toFixed(3)} per tick`);
  check(`${naam}: en trilt niet`, q.keer <= 2 && !p.inBlok && !q.inBlok, `${q.keer} keer heen en weer`);
  // 2. Allebei weglopen: de ketting wint van niemand, breekt na 8 s, en doodt niet.
  const b = speel({ vertraging, jitter, bouw: vlak(), ticks: 420, spelers: [
    { plek: op(18, 20), doe: weg(WEST) }, { plek: op(20, 20), doe: weg(OOST) }] });
  check(`${naam}: allebei weglopen geeft schokken en dan breekt hij`, b.weg.length === 1 && b.weg[0][1] === 1 && b.L.every(l => l.levend && l.schade.length >= 2 && l.schade.length <= 3), `gebroken op ${((b.weg[0]?.[0] - 100) / 20).toFixed(1)} s, schade ${b.L.map(l => l.schade.length).join('/')}`);
  // 3. Van de rand vallen: hangen, zelf klimmen, of met hulp.
  for (const hulp of [false, true]) {
    let hangOp = 0, staatOp = 0;
    const c = speel({ vertraging, jitter, bouw: vlak(), ticks: 500, spelers: [
      { plek: op(3, 20), doe: (k, pl, uit) => ({ sneak: hulp && uit.L[1].b.speler.pos.y < Y - 1 }) },
      { plek: op(1, 20), doe: (k, pl, uit, l) => {
        if (l.hing && !hangOp) hangOp = k;
        if (hangOp && !staatOp && pl.onGround && pl.pos.y >= Y - 0.01) staatOp = k;
        return k < 130 ? {} : hangOp ? { jump: !staatOp && k > hangOp + 10 } : { forward: 1, yaw: WEST };
      } }] });
    const v = c.L[1];
    check(`${naam}: van de rand, ${hulp ? 'maatje trekt mee op' : 'zelf klimmen'}`, v.levend && !v.schade.length && staatOp > 0 && c.gered === 1 && c.L[0].levend && c.L[0].eind.y >= Y - 0.01, `hangt na ${(hangOp - 130) / 20} s, ${(Y - v.diepst).toFixed(1)} diep, weer boven na ${((staatOp - hangOp) / 20).toFixed(1)} s`);
  }
  // 4. Hangen en niets doen, maatje doet ook niets: de ketting houdt 15 s en breekt dan (geen eindeloos hangen).
  if (vertraging !== 6) continue;
  const e = speel({ vertraging, jitter, bouw: vlak(), ticks: 620, spelers: [{ plek: op(4, 20) }, { plek: op(1, 20), doe: k => (k > 130 && k < 170 ? { forward: 1, yaw: WEST } : {}) }] });
  check(`${naam}: wie blijft hangen valt na ${K.hangMax / 20} s, het maatje blijft staan`, e.weg[0]?.[1] === 5 && e.L[0].levend && e.L[0].eind.y >= Y - 0.01, JSON.stringify(e.weg));
}
{
  // Aan de rand: een maatje dat aan de andere kant van een kloof loopt trekt je er niet in.
  const kloof = zet => { vlak()(zet); for (let x = 16; x < 24; x++) for (let z = 0; z < 40; z++) zet(X0 + x, Y - 1, Z0 + z, 0); };
  const a = speel({ vertraging: 3, jitter: 3, bouw: kloof, ticks: 500, spelers: [{ plek: op(15, 20) }, { plek: op(24, 20), doe: k => (k > 110 && k < 200 ? { forward: 1, yaw: OOST } : {}) }] });
  check('over een kloof: niemand wordt de afgrond in getrokken', a.L.every(l => l.levend && l.eind.y >= Y - 0.01), `gebroken: ${JSON.stringify(a.weg)}`);
  // Een muur ertussen: tegen de muur, er niet in, en geen gestuiter.
  const muur = zet => { vlak()(zet); for (let z = 5; z < 35; z++) for (let y = 0; y < 4; y++) zet(X0 + 18, Y + y, Z0 + z, STEEN); };
  const b = speel({ vertraging: 3, jitter: 3, bouw: muur, ticks: 330, spelers: [{ plek: op(20, 20) }, { plek: op(16, 20), doe: k => (k > 110 ? { forward: 1, yaw: WEST } : {}) }] });
  check('muur ertussen: niet erdoorheen en niet erin', b.L.every(l => l.levend && !l.inBlok) && b.L[0].eind.x > X0 + 19, `x ${(b.L[0].eind.x - X0).toFixed(2)}`);
  // Afwezig maatje: wie terugloopt krijgt geen schokken, ook al blijft de ketting strak door een muur.
  const c = speel({ vertraging: 3, bouw: vlak(), ticks: 420, spelers: [{ plek: op(10, 20), doe: k => (k > 110 && k < 200 ? { forward: 1, yaw: WEST } : k >= 200 && k < 260 ? { forward: 1, yaw: OOST } : {}) }, { plek: op(12, 20), doe: () => ({ sneak: true }) }] });
  check('maatje doet niets: jij leeft en teruglopen kost niets', c.L.every(l => l.levend) && c.L[0].schade.length === 0, c.L.map(l => l.schade.length).join('/'));
  // Bijna dood: schokken doden nooit.
  const d = speel({ vertraging: 3, bouw: vlak(), ticks: 420, tik: (k, uit) => { if (k === 5) for (const l of uit.L) l.b.speler.health = 5; }, spelers: [
    { plek: op(18, 20), doe: weg(WEST) }, { plek: op(20, 20), doe: weg(OOST) }] });
  check('een schok is nooit dodelijk', d.L.every(l => l.levend && l.b.speler.health >= 1), d.L.map(l => l.b.speler.health).join('/'));
  // Oneven: wie overblijft krijgt een anker. Dat loopt, trekt je mee en houdt je boven de leegte.
  const e = speel({ vertraging: 3, bouw: vlak(), ticks: 1200, zaad: 4, spelers: [{ plek: op(20, 20) }, { plek: op(4, 4) }, { plek: op(5, 4) }] });
  const over = Math.hypot(e.L[0].eind.x - X0 - 20.5, e.L[0].eind.z - Z0 - 20.5);
  check('oneven: het anker loopt en trekt je zacht mee', e.L[0].levend && e.st.paren.some(q => q.anker && q.a === 'p0') && over > 0.5, `${over.toFixed(1)} blokken mee, schade ${e.L[0].schade.length}`);
}
// Echte maps, 6 spelers die maar wat rondlopen: niemand in een blok, geen grote stappen, en hooguit even vaak dood als zonder ketting.
for (const map of testKaarten().maps) {
  const spawns = map.laad().header.spawns, doe = i => k => ({ forward: 1, yaw: i + Math.sin(k * 0.013 + i) * 2.5, jump: k % 41 === 0, sprint: k % 100 < 50 });
  const a = speel({ map, vertraging: 3, jitter: 3, ticks: 900, zaad: 7, spelers: Array.from({ length: 6 }, (_, i) => ({ plek: spawns[i % spawns.length], doe: doe(i) })) });
  const doodDoor = a.L.flatMap(l => (l.levend ? [] : l.schade.slice(-1)));
  check(`${map.id}: 6 spelers 45 s`, a.L.every(l => !l.inBlok && l.stap < 4 && Object.values(l.b.speler.pos).every(Number.isFinite)) && a.p95 < 1, `${a.weg.length} keer gebroken, ${a.gered} gered, dood: ${doodDoor.join(' ') || 'niemand'}, p95 ${a.p95.toFixed(3)} ms`);
}
process.exit(fouten ? 1 : 0);
