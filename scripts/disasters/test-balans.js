// Test: de zelflerende balans (docs/disasters/balans.md).
//   node scripts/disasters/test-balans.js
// 1. Regels van de keuze: met de scheefste gewichten blijven NOOIT_SAMEN, PVP_MIN en NIET_IN_GOLF hard.
// 2. Simulatie (verzonnen dodelijkheid, GEEN echte spelersdata): gaat naar het doel, slingert niet, blijft binnen de grenzen,
//    voorzichtig met weinig data en met één slechte speler, en blijft alle rampen kiezen.
// 3. Server-delen: intensiteit 1 = zonder intensiteit, 0,75 en 1,3 doen echt minder/meer, de bovengrenzen blijven.
// 4. De lobby: meten, bevroren plan, wat niet meetelt, en geen namen of id's in de database.
// 5. Opslag: na de tick, begrensd, uit/reset, en een kapotte database stoort niets.

const assert = require('assert');
const Database = require('better-sqlite3');
const { Lobby } = require('../../modules/disasters/lobby');
const { kiesGolf, leesSoorten, botst, PVP_MIN, NIET_IN_GOLF } = require('../../modules/disasters/golven');
const { laadServerDelen, ServerRampen } = require('../../modules/disasters/rampen');
const { leer, maakPlan, zaad, GRENS, DOEL, MET_INTENSITEIT, inStukken } = require('../../modules/disasters/balans');
const { PotjeMeting } = require('../../modules/disasters/balans-meting');
const { BalansDienst, BEWAAR, leesPotjes } = require('../../modules/disasters/balans-dienst');
const { INTENSITEIT } = require('../../web/disasters/js/intensiteit.js');
const { maakWereld, speel, reeks, echteOverleving } = require('./test/balans-sim');
const { rapport } = require('./balans-rapport');
const { zet } = require('./balans');
const { testKaarten } = require('./test/kaart');

let ok = 0;
const check = (naam, v, extra = '') => { assert.ok(v, naam + (extra ? ` (${extra})` : '')); ok++; };
const pct = v => `${Math.round(v * 100)}%`;
const ids = laadServerDelen(() => {}).map(d => d.id), soorten = leesSoorten(ids);
const groep = (k, r) => Array.from({ length: 3 + (r() * 6 | 0) }, () => Math.exp((r() - 0.5) * 0.8));

// ---------- 1. Regels ----------
{
  const r = zaad(3);
  let fout = '';
  for (let k = 0; k < 6000 && !fout; k++) {
    const golf = 1 + k % 3, pvp = k % 6, actief = new Set(kiesGolf({ soorten, actief: new Set(), gehad: new Set(), random: r, pvp }));
    const gek = Object.fromEntries(ids.map(id => [id, r() < 0.5 ? 1000 : 0.001]));
    for (const id of kiesGolf({ soorten, actief, gehad: new Set(actief), random: r, pvp, golf, gewicht: id => gek[id] })) {
      if (actief.has(id)) fout = `${id} dubbel`;
      if ([...actief].some(a => botst(a, id))) fout = `${id} botst met ${[...actief]}`;
      if (PVP_MIN[id] > pvp) fout = `${id} met ${pvp} spelers`;
      if (NIET_IN_GOLF[id]?.includes(golf)) fout = `${id} in golf ${golf}`;
    }
  }
  check('harde regels gaan voor elk gewicht', !fout, fout);
  const keuze = gewicht => { const q = zaad(8); return Array.from({ length: 500 }, () => kiesGolf({ soorten, actief: new Set(), gehad: new Set(), random: q, golf: 1, gewicht }).join()).join(' '); };
  check('zonder gewicht en met overal gewicht 1: dezelfde keuzes', keuze(null) === keuze(() => 1));
}

// ---------- 2. Simulatie ----------
{
  const uitslagen = [];
  // [naam, wereld, potjes, eindigt binnen de band?]
  for (const [naam, o, haalt] of [
    ['wat te zwaar', { seed: 2, zwaarte: 1, spreiding: 0.5 }, true],
    ['wat te tam', { seed: 1, zwaarte: 0.5, spreiding: 0.5 }, true],
    ['veel te zwaar', { seed: 1, zwaarte: 2, spreiding: 0.5 }, false],
    ['intensiteit werkt maar half', { seed: 1, zwaarte: 1, spreiding: 0.5, werking: 0.5 }, true],
  ]) {
    const w = maakWereld({ soorten, ...o }), begin = echteOverleving(w, null);
    const u = [], tel = Object.fromEntries(ids.map(id => [id, 0]));
    let stap = 0, buiten = '', minKans = 9, vorige = {}, bevroren = true;
    const e = reeks(w, { potjes: 200, groep, opPotje: (k, p, stand, plan) => {
      for (const [id] of p.rampen) tel[id]++;
      for (const [id, v] of Object.entries(stand.u)) {
        stap = Math.max(stap, Math.abs(v - (vorige[id] ?? 1)));
        if (v < GRENS.intensiteit[0] || v > GRENS.intensiteit[1] || !MET_INTENSITEIT.has(id)) buiten = `${id} ${v}`;
      }
      for (const id of ids) minKans = Math.min(minKans, plan.kans[id]);
      vorige = stand.u; u.push(stand.u); bevroren &&= Object.isFrozen(plan) && Object.isFrozen(plan.kans) && Object.isFrozen(plan.intensiteit) && Object.isFrozen(plan.paar);
    } });
    const eind = echteOverleving(w, e.vast);
    uitslagen.push(`${naam} ${pct(begin)} → ${pct(eind)}`);
    const af = v => Math.max(0, DOEL.rust[0] - v, v - DOEL.rust[1]);
    check(`${naam}: dichter bij het doel`, af(eind) < af(begin), `${pct(begin)} → ${pct(eind)}`);
    if (haalt) check(`${naam}: eindigt in de band`, eind >= DOEL.band[0] && eind <= DOEL.band[1], pct(eind));
    check(`${naam}: binnen de grenzen, kleine stappen`, !buiten && stap <= GRENS.stap + 0.0011, buiten || `stap ${stap}`);
    // Slingeren: hoe vaak draait een intensiteit om, en hoe ver loopt hij nog heen en weer in de laatste 100 potjes?
    // Heen en weer = het bereik min wat hij netto opschoof (rustig één kant op bijleren is geen slingeren). Eén reeks hangt sterk
    // van het toeval af, dus de mediaan van vijf reeksen.
    let om = 0;
    for (const id of MET_INTENSITEIT) {
      let d = 0;
      for (let k = 1; k < u.length; k++) { const x = Math.sign(u[k][id] - u[k - 1][id]); if (x && d && x !== d) om++; if (x) d = x; }
    }
    const loopt = u => Math.max(...[...MET_INTENSITEIT].map(id => { const l = u.slice(-100).map(x => x[id]); return Math.max(...l) - Math.min(...l) - Math.abs(l.at(-1) - l[0]); }));
    const bereiken = [loopt(u)];
    for (let seed = 101; seed < 105; seed++) { const v = []; reeks(w, { potjes: 200, groep, seed, opPotje: (k, p, stand) => v.push(stand.u) }); bereiken.push(loopt(v)); }
    const bereik = bereiken.sort((x, y) => x - y)[2];
    check(`${naam}: slingert niet`, om / MET_INTENSITEIT.size < 15 && bereik < 0.2, `${(om / MET_INTENSITEIT.size).toFixed(1)} omkeringen per ramp in 200 potjes, heen en weer ${bereik.toFixed(2)}`);
    check(`${naam}: elke ramp blijft langskomen`, Object.values(tel).every(n => n >= 3) && minKans >= GRENS.kans[0], JSON.stringify(tel));
    check(`${naam}: elk plan is bevroren`, bevroren);
  }
  console.log(`  simulatie, echte overleving van een gewone speler: ${uitslagen.join(' · ')}`);

  // Een goede balans laat hij met rust.
  const goed = maakWereld({ soorten, seed: 5, spreiding: 0, golf: [1, 1, 1] });
  goed.samen = {};
  const g = reeks(goed, { potjes: 150, groep: () => [1, 1, 1, 1, 1] });
  check('al in balans: blijft bijna gelijk', Object.values(g.stand.u).every(v => Math.abs(v - 1) <= 0.12), JSON.stringify(g.stand.u));

  // Weinig data: na 5 potjes waarin iedereen meteen doodgaat is er nauwelijks iets veranderd.
  const hel = maakWereld({ soorten, seed: 5, zwaarte: 8, spreiding: 0 });
  const kort = reeks(hel, { potjes: 5, groep: () => [1, 1, 1, 1] });
  check('5 potjes: hooguit 5 kleine stappen', Object.values(kort.stand.u).every(v => Math.abs(v - 1) <= 5 * GRENS.stap + 1e-9) && Object.values(kort.stand.w).every(v => Math.abs(v - 1) <= 5 * GRENS.gewichtStap + 1e-9));
  check('5 potjes: nergens zeker van', Object.values(kort.model.zeker).every(z => z < 0.4), JSON.stringify(kort.model.zeker));

  // Eén slechte speler (gaat 6 × zo snel dood) in een groepje van 4, een hele avond van 40 potjes: de verwachting en de
  // knoppen wijken maar weinig af van dezelfde avond met vier gewone spelers.
  const gewoon = reeks(goed, { potjes: 40, perAvond: 40, groep: () => [1, 1, 1, 1] }), slecht = reeks(goed, { potjes: 40, perAvond: 40, groep: () => [1, 1, 1, 6] });
  const gem = o => Object.values(o).reduce((a, b) => a + b, 0) / Object.values(o).length;
  const verschil = gem(gewoon.stand.u) - gem(slecht.stand.u), pv = Math.abs(echteOverleving(goed, slecht.vast) - echteOverleving(goed, gewoon.vast));
  check('één slechte speler zwalkt de balans niet', Math.abs(verschil) < 0.15 && pv < 0.08, `intensiteit ${verschil.toFixed(3)}, overleving ${pct(pv)}`);

  console.log(`  één slechte speler, 40 potjes: intensiteit gemiddeld ${verschil.toFixed(2)} lager, overleving van de rest ${pct(pv)} anders`);

  // Golf 3 krijgt geen schuld van golf 1: iedereen sterft in golf 1 aan ramp A, B komt pas in golf 3.
  const vast = Array.from({ length: 60 }, (_, i) => ({ op: i * 1e8, map: 'x', n: 10, speltijd: 200, intensiteit: {},
    rampen: [['tntregen', 0, 200, 1], ['overstroming', 130, 200, 3]], spelers: [[20, 'val'], [30, 'val'], [40, 'val'], [50, 'val'], [60, 'val'], ...Array(5).fill([200, null])] }));
  const m = leer(vast, soorten);
  check('een ramp in golf 3 krijgt geen schuld van golf 1', m.theta.overstroming < m.niveau && m.theta.overstroming < m.theta.tntregen / 1.8, `${m.theta.tntregen.toFixed(2)} / ${m.theta.overstroming.toFixed(2)}`);
  const st = inStukken(vast[0]);
  check('blootstelling klopt', st.length === 2 && st[0].T === 20 + 30 + 40 + 50 + 60 + 5 * 130 && st[1].T === 5 * 70 && st[0].doden.length === 5 && !st[1].doden.length);

  // Snel genoeg voor de spelserver (tussen twee ticks, tijdens de uitslag).
  const r = zaad(4), veel = Array.from({ length: BEWAAR.telt }, (_, k) => speel(goed, null, groep(k, r), r, 1e12 + k * 6e5));
  const tijden = Array.from({ length: 9 }, () => { const t0 = performance.now(); leer(veel, soorten); return performance.now() - t0; }).sort((a, b) => a - b);
  check(`leren van ${BEWAAR.telt} potjes is snel`, tijden[4] < 60, `${tijden[4].toFixed(0)} ms`);
  console.log(`  leren van ${BEWAAR.telt} potjes: ${tijden[4].toFixed(0)} ms`);
}

// ---------- 3. Server-delen ----------
{
  const { kaart } = testKaarten();
  check('zelfde grenzen in browser-map en balans', INTENSITEIT.min === GRENS.intensiteit[0] && INTENSITEIT.max === GRENS.intensiteit[1]);
  const draai = (id, u, sec = 40, z = 5) => {
    const r = zaad(z), post = [], gelezen = new Set();
    const s = new ServerRampen({ stuurAlle: m => post.push(m), stuurBlokken: b => post.push(b.length), random: r, log: t => { if (/mislukt|tick:/.test(t)) throw new Error(t); },
      spelers: () => [0, 1, 2].map(k => ({ id: `p${k}`, naam: 'p', levend: true, pos: { x: 60 + k * 5, y: s.world.roofAt(60 + k * 5, 60), z: 60, yaw: 0, pitch: 0, grond: true, sluip: false } })) });
    s.nieuweWereld(kaart.laad());
    if (u !== undefined) s.intensiteit = { [id]: u };
    const maak = s.ctxVoor.bind(s);
    s.ctxVoor = e => { const c = maak(e), v = c.intensiteit; if (u === undefined) delete c.intensiteit; else Object.defineProperty(c, 'intensiteit', { get() { gelezen.add(id); return v; } }); return c; };
    s.start(id);
    let hoogst = 0;
    for (let k = 0; k < sec * 20; k++) { s.tick(); const st = s.active.get(id)?.state; hoogst = Math.max(hoogst, st?.lijst?.length || 0, st?.tnt?.length || 0, st?.m?.length || 0); }
    return { post, gelezen: gelezen.has(id), hoogst, state: s.active.get(id)?.state };
  };
  for (const id of ids) {
    const met = draai(id, 1), zonder = draai(id, undefined);
    // De rest leest de intensiteit niet eens (volgende controle), en Zinkgat en Atoombom verdelen hun werk op de echte klok.
    if (MET_INTENSITEIT.has(id)) check(`${id}: intensiteit 1 = zonder intensiteit`, JSON.stringify(met.post) === JSON.stringify(zonder.post));
    check(`${id}: staat goed in MET_INTENSITEIT`, met.gelezen === MET_INTENSITEIT.has(id));
  }
  // Drie zaden opgeteld: met één zaad hing de uitkomst van Bliksem (±60 inslagen) af van een paar blokken in de kaart.
  const aantal = (id, u, tel) => [5, 6, 7].reduce((n, z) => n + draai(id, u, 60, z).post.filter(m => m?.t === 'ramp' && tel(m.b)).length, 0);
  for (const [id, tel] of [['aambeeldregen', b => b.a], ['tntregen', b => b.nieuw], ['meteoren', b => b.m], ['bliksem', b => b.plan]]) {
    const [laag, een, hoog] = [0.75, 1, 1.3].map(u => aantal(id, u, tel));
    check(`${id}: 0,75 geeft minder en 1,3 meer`, laag < een * 0.9 && hoog > een * 1.1 && hoog < een * 1.5 && laag > een * 0.6, `${laag} / ${een} / ${hoog}`);
  }
  check('bovengrens Aambeeldregen blijft', draai('aambeeldregen', 1.3).hoogst <= 96);
  check('bovengrens TNT-regen blijft', draai('tntregen', 1.3).hoogst <= 80);
  check('buiten de grenzen wordt afgekapt', JSON.stringify(draai('tntregen', 99).post) === JSON.stringify(draai('tntregen', 1.3).post));
}

// ---------- 4 en 5. Lobby en opslag ----------
const { kaart } = testKaarten();
const wachtrij = [], later = fn => wachtrij.push(fn), leeg = () => { while (wachtrij.length) wachtrij.shift()(); };
const NAAM = 'GeheimeNaam', ACCOUNT = 'account-123456';
/** Een heel spel in de lobby. sterf = { seconde: [speler, oorzaak] }. */
function spel(lobby, t, { n = 4, sterf = {}, tijdens = () => {}, voor = () => {} } = {}) {
  const wie = Array.from({ length: n }, (_, i) => `${ACCOUNT}-${i}`);
  for (const id of wie) lobby.join({ id, username: NAAM }, () => {}, t);
  lobby.tick(t);
  if (lobby.fase === 'uitslag') lobby.volgendeFase();
  lobby.volgendeFase();
  for (const id of wie) lobby.bericht(id, { t: 'geladen', map: lobby.map.id }, t);
  const zetPos = () => { for (const s of lobby.spelers.values()) s.pos = { vlag: 4, x: 60, y: 40, z: 60, yaw: 0, pitch: 0 }; };
  zetPos(); voor(lobby, t);
  while (lobby.fase !== 'spel') lobby.tick(t += 50);
  const begin = t;
  while (lobby.fase === 'spel') {
    const d = sterf[(t - begin) / 1000];
    if (d) lobby.bericht(wie[d[0]], { t: 'dood', oorzaak: d[1] }, t);
    tijdens(lobby, t - begin, t);
    if (lobby.fase === 'spel') lobby.tick(t += 50);
  }
  return t;
}
{
  const db = new Database(':memory:');
  const dienst = new BalansDienst({ db: () => db, later });
  // Zware rampen uit: het gaat hier om de lobby, niet om de wereld.
  const lobby = new Lobby({ maps: [{ ...kaart, laad: () => kaart.laad() }], isAdmin: () => true, random: zaad(12), balans: dienst, instellingen: { verspreiden: 1 } });
  check('voor het laden: nog geen plan, niets gelezen', dienst.plan() === null);
  leeg();
  check('zonder potjes: overal gewicht 1 en intensiteit 1', Object.values(dienst.plan().kans).every(v => v === 1) && !Object.keys(dienst.plan().intensiteit).length);

  let plan = null, zelfde = true, foto = '';
  let t = spel(lobby, 1000, { sterf: { 10: [0, 'val'], 20: [1, `${NAAM} was hier`], 30: [2, 'tnt'] }, tijdens: (l, ms) => {
    if (!plan) { plan = l.balansPlan; foto = JSON.stringify(plan); }
    // Midden in het potje verandert er van alles in de dienst: dit potje mag daar niets van merken.
    if (ms === 40000) dienst.huidig = maakPlan(leer([], soorten), { u: { tntregen: 1.3 }, w: { tntregen: 0.5 } });
    zelfde &&= l.balansPlan === plan && l.rampen.intensiteit === plan.intensiteit && JSON.stringify(plan) === foto;
  } });
  check('tijdens een potje verandert het plan niet', zelfde && plan);
  const rijen = () => db.prepare('SELECT * FROM disasters_potjes ORDER BY id').all();
  check('de uitslag schrijft nog niets (buiten de tick)', rijen().length === 0 && wachtrij.length > 0);
  leeg();
  let r = rijen()[0], spelers = JSON.parse(r.spelers);
  check('potje opgeslagen', r.status === 'telt' && r.deelnemers === 4 && spelers.length === 4 && r.speltijd >= 150 && r.speltijd <= 240, JSON.stringify(r));
  check('overlevingstijden en oorzaken', JSON.stringify(spelers.slice(0, 3)) === JSON.stringify([[10, 'val'], [20, 'anders'], [30, 'tntregen']]) && spelers[3][1] === null, r.spelers);
  check('rampen met golf en tijden', JSON.parse(r.rampen).length >= 3 && JSON.parse(r.rampen).every(([id, van, tot, g]) => ids.includes(id) && tot >= van && g >= 1 && g <= 3), r.rampen);
  check('leert na het potje', dienst.model.potjes === 1 && !!db.prepare("SELECT 1 FROM disasters_balans WHERE sleutel = 'stand'").get());

  const status = opties => { t = spel(lobby, t + 60000, opties); leeg(); return rijen().at(-1).status; };
  const alleDood = { 5: [0, 'val'], 6: [1, 'val'], 7: [2, 'val'], 8: [3, 'val'] };
  check('met de hand gestarte ramp telt niet', status({ sterf: alleDood, tijdens: (l, ms, nu) => { if (ms === 2000) l.bericht(`${ACCOUNT}-0`, { t: 'admin', actie: 'ramp', id: 'disco', aan: true }, nu); } }) === 'beheerd');
  check('ramp aan in het verspreiden telt niet', status({ sterf: alleDood, voor: l => l.rampen.start('blackout') }) === 'beheerd');
  check('gewoon potje daarna telt weer', status({ sterf: alleDood }) === 'telt');
  check('potje met bots telt niet', status({ sterf: { 5: [0, 'val'] }, voor: l => { l.join({ id: 'bot-1', username: 'Bot', bot: true }, null, t); l.spelers.get('bot-1').levend = true; }, tijdens: (l, ms) => { if (ms === 9000) l.spelers.delete('bot-1'); } }) === 'bots');
  // Iedereen weg tijdens het spel: afgebroken.
  t = spel(lobby, t + 60000, { tijdens: (l, ms, nu) => { if (ms === 3000) for (const id of [...l.spelers.keys()]) l.leave(id, nu); } }); leeg();
  check('iedereen weg: afgebroken', rijen().at(-1).status === 'afgebroken', rijen().at(-1).status);
  // Weggaan is geen dood.
  t = spel(lobby, t + 60000, { sterf: { 40: [1, 'val'], 41: [2, 'val'], 42: [3, 'val'] }, tijdens: (l, ms, nu) => { if (ms === 5000) l.leave(`${ACCOUNT}-0`, nu); } }); leeg();
  check('weggaan telt tot dat moment, niet als dood', rijen().at(-1).status === 'telt' && rijen().at(-1).spelers.startsWith('[[5,null,1],'), rijen().at(-1).spelers);
  const inhoud = JSON.stringify(rijen()) + JSON.stringify(db.prepare('SELECT * FROM disasters_balans').all());
  check('geen namen of account-id\'s in de database', !inhoud.includes(NAAM) && !inhoud.includes('account'));

  // Uit en reset.
  const voor = rijen().length;
  zet(db, 'uit'); dienst.ververs(); leeg();
  check('uit: standaardbalans', dienst.plan() === null);
  const w = maakWereld({ soorten, seed: 3, zwaarte: 3 }), q = zaad(6);
  const rij = k => ({ ...speel(w, null, [1, 1, 1, 1], q, 2e12 + k * 1e8), status: 'telt' });
  dienst.klaar(rij(0)); leeg();
  check('uit: meten gaat door, de stand blijft staan', rijen().length === voor + 1 && dienst.plan() === null);
  zet(db, 'aan'); dienst.ververs(); leeg();
  check('weer aan', dienst.plan() !== null);
  for (let k = 1; k <= 40; k++) { dienst.klaar(rij(k)); leeg(); }
  check('na 40 zware potjes is er bijgesteld', Object.values(dienst.plan().intensiteit).some(v => v < 0.9));
  const herstart = new BalansDienst({ db: () => db, later }); herstart.koppel(soorten); leeg();
  check('na een herstart hetzelfde plan', JSON.stringify(herstart.plan()) === JSON.stringify(dienst.plan()));
  const tekst = rapport(db);
  check('rapport is leesbaar', ids.every(id => tekst.includes(id)) && /advies/.test(tekst) && /Combinaties/.test(tekst) && !/NaN|undefined/.test(tekst), tekst.slice(0, 400));
  const n = rijen().length;
  zet(db, 'reset'); dienst.ververs(); leeg();
  check('reset: weer standaard, niets gewist', rijen().length === n && dienst.model.potjes === 0 && Object.values(dienst.plan().kans).filter(v => v !== 1).length <= 6 && Object.values(dienst.plan().intensiteit).every(v => v === 1));
  check('rapport na reset', /Nog niets om van te leren/.test(rapport(db)));

  // Begrensde groei.
  const p0 = rij(0);
  db.transaction(() => { for (let k = 0; k < BEWAAR.telt + 50; k++) dienst.bewaar(db, p0); for (let k = 0; k < BEWAAR.rest + 50; k++) dienst.bewaar(db, { ...p0, status: 'beheerd' }); })();
  const tel = s => db.prepare(`SELECT COUNT(*) AS n FROM disasters_potjes WHERE status ${s} 'telt'`).get().n;
  check('groei is begrensd', tel('=') === BEWAAR.telt && tel('<>') === BEWAAR.rest && leesPotjes(db).length === BEWAAR.telt, `${tel('=')} / ${tel('<>')}`);
}
{
  // Een kapotte database: het spel loopt gewoon door met de standaardbalans.
  const meldingen = [];
  for (const haal of [() => { throw new Error('database is locked'); }, () => null]) {
    const lobby = new Lobby({ maps: [{ ...kaart, laad: () => kaart.laad() }], random: zaad(2), instellingen: { verspreiden: 1 }, balans: new BalansDienst({ db: haal, later, log: m => meldingen.push(m) }) });
    leeg(); spel(lobby, 1000, { sterf: { 5: [0, 'val'] } }); leeg();
    check('kapotte database: spel tot de uitslag, standaardbalans', lobby.fase === 'uitslag' && lobby.balansPlan === null);
  }
  check('kapotte database wordt gemeld', meldingen.length > 0);
  const stuk = { koppel() { throw new Error('x'); }, ververs() { throw new Error('x'); }, plan() { throw new Error('x'); }, klaar() { throw new Error('x'); } };
  const lobby = new Lobby({ maps: [{ ...kaart, laad: () => kaart.laad() }], random: zaad(2), instellingen: { verspreiden: 1 }, balans: stuk });
  spel(lobby, 1000, { sterf: { 5: [0, 'val'] } });
  check('een fout in de balans zelf stoort niets', lobby.fase === 'uitslag');
  const m = new PotjeMeting({ nu: 0, map: 'x', deelnemers: 1, bots: 0, soorten, plan: null });
  m.dood('__proto__', 1000);
  check('rare oorzaak wordt "anders"', m.spelers[0][1] === 'anders');
}
console.log(`test-balans: ${ok} controles ok (simulatie met verzonnen cijfers, geen echte spelersdata)`);
