// Test: golven en rampvolgorde (modules/disasters/golven.js, plan-multiplayer.md §11).
//   node scripts/disasters/test-golven.js
// 1. De regels, los: 2000 spellen met kiesGolf (elke golf 1 primaire, ±75% een secundaire, nooit twee keer dezelfde,
//    nooit een verboden paar tegelijk, golframpen stoppen bij de volgende golf).
// 2. Echte spellen in de lobby op de echte map, met twee nep-browsers die rondlopen: 3 golven op de juiste momenten,
//    berichten golf/rampen/toestand, golframpen gestopt, einde na 2:35-4:05 (3 × 50-80 s), wereld van de browser = server.
// 3. Alleen spelen: nooit een PvP-ramp, maar wel gewoon golven met de andere rampen.
// 4. De beheerder: Overstroming al aan in het verspreiden → de golven kiezen er niets bij dat ermee botst, en in de
//    eindfase stijgt het water door. Golven uit/aan en "volgende golf nu".
// 5. Tijd per servertick (alle rampen van een spel samen): p95 < 1 ms.

const assert = require('assert');
const path = require('path');
const zlib = require('zlib');
const { Lobby } = require('../../modules/disasters/lobby');
const { testKaarten } = require('./test/kaart');
const { kiesGolf, leesSoorten, botst, GOLVEN, DUUR, NOOIT_SAMEN, PVP_RAMPEN, PVP_MIN } = require('../../modules/disasters/golven');
const { DRUK, GOLF_FACTOR, drukVan } = require('../../modules/disasters/druk');
const { laadServerDelen } = require('../../modules/disasters/rampen');
const { BlokWereld, leesBlokken, BLOK, wereldHash } = require('../../web/disasters/js/blokwereld.js');
const { extraBlokken } = require('../../web/disasters/js/map.js');
const { OVERSTROMING } = require('../../web/disasters/js/rampen/server/overstroming.js');

let ok = 0;
const check = (naam, v, extra = '') => { assert.ok(v, naam + (extra ? ` (${extra})` : '')); ok++; };
const p95 = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length * 0.95)] || 0; };
function zaad(n) { return () => { n |= 0; n = n + 0x6D2B79F5 | 0; let t = Math.imul(n ^ n >>> 15, 1 | n); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ---------- 1. Regels ----------
const ids = laadServerDelen(() => {}).map(d => d.id);
const soorten = leesSoorten(ids);
check('elke ramp met een server-deel heeft een soort', ids.every(id => soorten[id]), ids.filter(id => !soorten[id]).join(', '));
const prim = ids.filter(id => soorten[id] === 'primair'), sec = ids.filter(id => soorten[id] === 'secundair');
check('genoeg primaire en secundaire rampen', prim.length >= 3 && sec.length >= 3);
check('DUUR en NOOIT_SAMEN noemen alleen bestaande rampen', [...Object.keys(DUUR), ...NOOIT_SAMEN.flat()].every(id => ids.includes(id)));
check('PVP_RAMPEN noemt alleen bestaande secundaire rampen', [...PVP_RAMPEN].every(id => soorten[id] === 'secundair'), [...PVP_RAMPEN].filter(id => soorten[id] !== 'secundair').join(', '));
check('verboden paren gaan beide kanten op', botst('vloerlava', 'overstroming') && botst('overstroming', 'vloerlava') && !botst('overstroming', 'bliksem'));

{
  const r = zaad(1);
  let golven = 0, metSec = 0, fout = '';
  for (let spel = 0; spel < 2000 && !fout; spel++) {
    const actief = new Set(), gehad = new Set();
    let golfRampen = [];
    for (let g = 0; g < GOLVEN.momenten.length; g++) {
      for (const id of golfRampen) actief.delete(id);
      // 'zelf'-rampen zijn soms al klaar (Atoombom duurt ±17 s), soms niet: willekeurig.
      for (const id of [...actief]) if (DUUR[id] === 'zelf' && r() < 0.5) actief.delete(id);
      const k = kiesGolf({ soorten, actief, gehad, random: r });
      golven++;
      const p = k.filter(id => soorten[id] === 'primair'), s = k.filter(id => soorten[id] === 'secundair');
      if (p.length !== 1) fout = `golf zonder precies 1 primaire: ${k}`;
      if (s.length > 1) fout = `twee secundaire: ${k}`;
      if (s.length) metSec++;
      for (const id of k) {
        if (gehad.has(id)) fout = `${id} twee keer in één spel`;
        for (const a of [...actief, ...k]) if (a !== id && botst(a, id)) fout = `${a} + ${id} samen`;
      }
      for (const id of k) { actief.add(id); gehad.add(id); }
      golfRampen = k.filter(id => DUUR[id] === 'golf');
    }
  }
  check('2000 spellen volgen de regels', !fout, fout);
  const kans = metSec / golven;
  check('±75% van de golven heeft een secundaire ramp', Math.abs(kans - GOLVEN.kansSecundair) < 0.03, kans.toFixed(3));
  let golf1 = true;
  for (let k = 0; k < 500; k++) if (kiesGolf({ soorten, actief: new Set(), gehad: new Set(), random: r, golf: 1 }).length !== 2) golf1 = false;
  check('golf 1 heeft altijd 2 rampen', golf1);
  const p = kiesGolf({ soorten, actief: new Set(), gehad: new Set(prim), random: r });
  check('alle primaire rampen al geweest: dan geen primaire', !p.some(id => soorten[id] === 'primair'));
  check('per map uitgezet: komt niet', !Array.from({ length: 200 }, () => kiesGolf({ soorten, actief: new Set(), gehad: new Set(), random: r, uit: id => id === 'overstroming' })).flat().includes('overstroming'));
  check('zonder PvP: geen PvP-ramp in 2000 golven', !Array.from({ length: 2000 }, () => kiesGolf({ soorten, actief: new Set(), gehad: new Set(), random: r, pvp: false })).flat().some(id => PVP_RAMPEN.has(id)));
  check('met PvP: PvP-rampen doen weer mee', Array.from({ length: 500 }, () => kiesGolf({ soorten, actief: new Set(), gehad: new Set(), random: r, pvp: true })).flat().some(id => PVP_RAMPEN.has(id)));
  // Minimums per PvP-ramp (golven.js PVP_MIN) en golven waarin een ramp nooit komt (NIET_IN_GOLF).
  const trek = (pvp, golf = 1) => new Set(Array.from({ length: 3000 }, () => kiesGolf({ soorten, actief: new Set(), gehad: new Set(), random: r, pvp, golf })).flat());
  for (const n of [2, 3, 4]) {
    const t = trek(n);
    const fout = [...PVP_RAMPEN].filter(id => soorten[id] && (t.has(id) !== (n >= (PVP_MIN[id] || 2))));
    check(`met ${n} spelers: precies de PvP-rampen met minimum <= ${n}`, !fout.length, fout.join());
  }
  // Tegenstrijdige opdrachten horen niet samen, en een ramp met veel verboden paren mag daardoor niet verdwijnen.
  check('Rood licht nooit met wat stilstaan straft', ['brekendegrond', 'vloerlava', 'bliksem', 'disco'].every(id => botst('roodlicht', id)));
  const eerste = Array.from({ length: 6000 }, () => kiesGolf({ soorten, actief: new Set(), gehad: new Set(), random: r, golf: 1 }));
  check('primaire ramp staat vooraan', eerste.every(k => soorten[k[0]] === 'primair' && soorten[k[1]] === 'secundair'));
  // Genoeg te doen in elke golf (druk.js), zonder dat er rampen verdwijnen.
  check('druk.js kent precies onze rampen', ids.every(id => DRUK[id]) && Object.keys(DRUK).every(id => ids.includes(id)), ids.filter(id => !DRUK[id]).join());
  check('druk en golffactoren zijn geldige getallen', Object.values(DRUK).flat().every(v => v >= 0 && v <= 1) && Object.values(GOLF_FACTOR).every(a => a.length === GOLVEN.aantal && a.every(v => v > 0)));
  check('drukte telt op', drukVan(['zinkgat', 'disco']) > drukVan(['zinkgat']) && drukVan(['zinkgat'], ['disco']) > drukVan(['zinkgat']) && drukVan([]) === 0);
  for (const n of [1, 4]) {
    const tel = {}, saai = [0, 0, 0], N = 4000;
    for (let k = 0; k < N; k++) {
      const gehad = new Set(); let aan = [];
      for (let g = 1; g <= 3; g++) {
        aan = aan.filter(id => !DUUR[id] && !['earthquake', 'drunk', 'gravityshift'].includes(id));   // de rest is dan klaar
        const kz = kiesGolf({ soorten, actief: new Set(aan), gehad, random: r, pvp: n, golf: g });
        if (drukVan(kz, aan) < 0.4) saai[g - 1]++;
        for (const id of kz) { gehad.add(id); aan.push(id); tel[id] = (tel[id] || 0) + 1; }
      }
    }
    check(`${n} speler(s): hooguit 4% saaie golven`, saai.every(v => v / N < 0.04), saai.map(v => `${(100 * v / N).toFixed(1)}%`).join(' '));
    const mag = ids.filter(id => !PVP_RAMPEN.has(id) || n >= PVP_MIN[id]), minst = mag.map(id => [id, (tel[id] || 0) / N]).sort((a, b) => a[1] - b[1]);
    check(`${n} speler(s): elke ramp in 7 tot 35% van de spellen`, minst[0][1] > 0.07 && minst.at(-1)[1] < 0.35, `${minst[0]} … ${minst.at(-1)}`);
  }
  check('Weerwolf nooit in golf 3', !trek(20, 3).has('weerwolf') && trek(20, 2).has('weerwolf'));
}

// ---------- 2 + 3. Echte spellen in de lobby ----------
const { maps, kaart } = testKaarten();
const verse = (k = kaart) => { const m = k.laad(); extraBlokken(m.header); return new BlokWereld(m); };

function browser(lobby, id, klok) {
  const b = { id, world: null, orig: null, json: [], golven: [], actief: [], gehad: [] };
  b.send = m => {
    b.json.push(m);
    if (m.t === 'golf') b.golven.push({ ...m, t: klok() });
    if (m.t === 'rampen') { b.actief = m.actief; b.gehad = m.gehad; }
  };
  b.sendBlok = buf => {
    if (!b.world || buf[0] === BLOK.controle) return;
    const alles = buf[0] === BLOK.alles;
    const data = alles ? zlib.gunzipSync(buf.subarray(BLOK.kop)) : buf;
    if (alles) {
      const terug = [], [sx, , sz] = b.world.size;
      for (let i = 0; i < b.orig.length; i++) if (b.world.blocks[i] !== b.orig[i]) terug.push([i % sx, Math.floor(i / (sx * sz)), Math.floor(i / sx) % sz, b.orig[i]]);
      b.world.applyChanges(terug);
    }
    b.world.applyChanges(leesBlokken(b.world.size, data, alles).lijst);
  };
  return b;
}

/** Een heel spel. voor(lobby) draait in het verspreiden. Geeft de metingen terug. */
function spel(seed, { voor = () => {}, tijdens = () => {}, instellingen = {}, alleen = false } = {}) {
  let t = 1000;
  const lobby = new Lobby({ maps, isAdmin: id => id === 'a', random: zaad(seed), instellingen: { verspreiden: 2, ...instellingen } });
  const klok = () => t;
  const A = browser(lobby, 'a', klok), B = alleen ? null : browser(lobby, 'b', klok);
  const browsers = alleen ? [[A, 'Admin']] : [[A, 'Admin'], [B, 'Bee']];
  for (const [b, naam] of browsers) lobby.join({ id: b.id, username: naam }, b.send, t).sendBlok = b.sendBlok;
  lobby.tick(t);
  // Deterministisch de eerste map kiezen: anders pakt de lobby een willekeurige kaart en meten we de ene keer
  // op een zwaardere kaart dan de andere (en klopt de vingerafdrukvergelijking niet meer met de testkaart).
  lobby.bericht(A.id, { t: 'stem', map: kaart.id }, t);
  lobby.volgendeFase();   // laden
  for (const [b] of browsers) { b.world = verse(lobby.map); b.orig = b.world.blocks.slice(); lobby.bericht(b.id, { t: 'geladen', map: lobby.map.id }, t); }
  const [mx, my, mz] = lobby.map.midden;
  // Lopen in een rondje rond het midden (Disco!, Rood licht en de jagers hebben iets te doen).
  const loop = i => {
    for (const [k, s] of [...lobby.spelers.values()].entries()) {
      const a = i / 40 + k * 3;
      s.pos = { vlag: 4, x: mx + Math.cos(a) * 6, y: my, z: mz + Math.sin(a) * 6, yaw: 0, pitch: 0 };
    }
  };
  loop(0);
  voor(lobby, t);
  const tijden = [], golfTijden = [];
  const echt = lobby.rampen.tick.bind(lobby.rampen), golfTick = () => lobby.golven;
  lobby.rampen.tick = () => { const t0 = performance.now(); echt(); if (lobby.fase === 'spel') tijden.push(performance.now() - t0); };
  let i = 0, begon = 0, eindNiveau = null;
  while (lobby.fase !== 'uitslag' && i < 20 * 600) {
    t += 50; i++; loop(i);
    if (lobby.fase === 'spel' && !begon) begon = t;
    const g = golfTick();
    const t0 = performance.now(); lobby.tick(t);
    if (g) golfTijden.push(performance.now() - t0);
    tijdens(lobby, t, begon);
  }
  return { lobby, A, B, t, begon, tijden, golfTijden };
}

const alleTijden = [];
for (const seed of [11, 22, 33, 44]) {
  const { lobby, A, B, t, begon, tijden } = spel(seed);
  alleTijden.push(...tijden);
  const g = A.golven;
  check(`spel ${seed}: 3 golven`, g.length === 3 && g.map(x => x.nr).join() === '1,2,3', g.map(x => x.nr).join());
  const s = g.map(x => (x.t - begon) / 1000);
  const duur = (t - begon) / 1000, tussen = [s[1] - s[0], s[2] - s[1], duur - s[2]];
  check(`spel ${seed}: golven op het goede moment (golf 1 meteen, elke golf 50-80 s)`, s[0] >= GOLVEN.eersteNa - 0.05 && s[0] <= GOLVEN.eersteNa + 0.1 && tussen.every(d => d >= 49.9 && d <= 80.2), s.map(x => x.toFixed(1)).join(', ') + ` · einde ${duur.toFixed(1)}`);
  check(`spel ${seed}: elke golf een primaire ramp`, g.every(x => x.rampen.some(id => soorten[id] === 'primair')));
  check(`spel ${seed}: beide spelers horen de golven`, B.golven.length === 3);
  check(`spel ${seed}: einde na 2:35-4:05`, duur >= 154.9 && duur <= 245.2 && lobby.fase === 'uitslag', duur.toFixed(1));
  const alle = g.flatMap(x => x.rampen);
  check(`spel ${seed}: gehad = alle golframpen in volgorde`, A.gehad.join() === alle.join() || alle.every(id => A.gehad.includes(id)), `${A.gehad} / ${alle}`);
  // Golframpen van golf 1 en 2 zijn bij de volgende golf gestopt: na golf 3 staan ze niet meer in 'actief'.
  const naGolf3 = A.json.filter(m => m.t === 'rampen').map(m => m.actief);
  const golfIds = g.slice(0, 2).flatMap(x => x.rampen).filter(id => DUUR[id] === 'golf');
  const laatsteVoorEinde = naGolf3.filter(a => a.length).at(-1) || [];
  check(`spel ${seed}: golframpen stoppen bij de volgende golf`, golfIds.every(id => !laatsteVoorEinde.includes(id)), `${golfIds} in ${laatsteVoorEinde}`);
  check(`spel ${seed}: toestand kende de golf`, A.json.some(m => m.t === 'toestand' && m.golf?.nr === 3 && m.golf.van === 3));
  check(`spel ${seed}: wereld A = server`, wereldHash(A.world.blocks) === wereldHash(lobby.rampen.world.blocks));
  check(`spel ${seed}: wereld B = server`, wereldHash(B.world.blocks) === wereldHash(lobby.rampen.world.blocks));
}

// Alleen spelen: geen PvP-rampen, maar wel gewoon golven met de andere rampen.
{
  const { A, lobby } = spel(9, { alleen: true });
  const gekozen = A.golven.flatMap(g => g.rampen);
  check('solo: 3 golven', A.golven.length === 3, A.golven.length);
  check('solo: elke golf een primaire ramp', A.golven.every(g => g.rampen.some(id => soorten[id] === 'primair')), gekozen.join());
  check('solo: nooit een PvP-ramp', !gekozen.some(id => PVP_RAMPEN.has(id)), gekozen.join());
  check('solo: pvpMogelijk() is false', !lobby.pvpMogelijk());
}
{
  // Een bot is geen tweede speler: met één mens + bots blijven PvP-rampen weg.
  const { A, lobby } = spel(10, { alleen: true, voor: l => l.bericht('a', { t: 'admin', actie: 'bot+', aantal: 1 }, l.nu) });
  check('solo met bot: geen PvP-ramp', !A.golven.flatMap(g => g.rampen).some(id => PVP_RAMPEN.has(id)), A.golven.flatMap(g => g.rampen).join());
  check('solo met bot: pvpMogelijk() is false', !lobby.pvpMogelijk());
}

// Beheerder: Overstroming al aan in het verspreiden; daarna eindfase.
{
  let vorigNiveau = null, levelBijEind = null;
  const { A, lobby, tijden } = spel(5, {
    voor: lobby => lobby.bericht('a', { t: 'admin', actie: 'ramp', id: 'overstroming', aan: true }, lobby.nu),
    tijdens: (lobby, t, begon) => {
      const e = lobby.rampen.active.get('overstroming');
      if (!e) return;
      if (levelBijEind === null && begon && t - begon >= (180 - GOLVEN.eindfase) * 1000) levelBijEind = e.state.level;
      vorigNiveau = e.state.level;
    },
  });
  alleTijden.push(...tijden);
  const gekozen = A.golven.flatMap(g => g.rampen);
  check('golven kiezen Overstroming niet nog eens', !gekozen.includes('overstroming'));
  check('golven kiezen niets dat met Overstroming botst', !gekozen.some(id => botst(id, 'overstroming')), gekozen.join());
  const max = Math.round(lobby.map.laad().header.markers?.vloed ?? OVERSTROMING.hoogte);
  check('eindfase: het water stijgt door, voorbij de vloedhoogte', vorigNiveau > max && vorigNiveau - levelBijEind >= 15,
    `peil ${levelBijEind} → ${vorigNiveau}, vloedhoogte ${max}`);
  check('eindfase: de browser hoort het', A.json.some(m => m.t === 'ramp' && m.id === 'overstroming' && m.b?.eind));
  check('eindfase: wereld = server', wereldHash(A.world.blocks) === wereldHash(lobby.rampen.world.blocks));
}

// Golven tussendoor uit en weer aan: geen inhaalslag (geen twee golven in dezelfde tick) en de nummering loopt door.
{
  let uit = false, weerAan = false;
  const { A, lobby } = spel(8, {
    instellingen: { spel: 160 },
    tijdens: (l, t, begon) => {
      if (!begon) return;
      if (!uit && t - begon >= 20000) { uit = true; l.bericht('a', { t: 'admin', actie: 'golven', aan: false }, t); }
      if (!weerAan && t - begon >= 90000) { weerAan = true; l.bericht('a', { t: 'admin', actie: 'golven', aan: true }, t); }
    },
  });
  const g = A.golven;
  check('golven uit/aan: nummering loopt door (1, 2, 3)', g.map(x => x.nr).join() === '1,2,3', g.map(x => `${x.nr}@${((x.t - (g[0]?.t || 0)) / 1000).toFixed(0)}s`).join(', '));
  check('golven uit/aan: geen inhaalslag (hooguit één golf per tick)', g.every((x, i) => i === 0 || x.t - g[i - 1].t >= 1000), g.map(x => x.t).join(', '));
  check('golven uit/aan: golf 2 komt pas na het weer aanzetten', g[1] && g[1].t >= lobby.spelBegon + 90000, g[1]?.t - lobby.spelBegon);
}

// Golven uit: dan alleen het testmenu. "Volgende golf nu".
{
  const { A } = spel(6, { voor: lobby => lobby.bericht('a', { t: 'admin', actie: 'golven', aan: false }, lobby.nu), instellingen: { spel: 20 } });
  check('golven uit: geen golven', A.golven.length === 0 && !A.json.some(m => m.t === 'rampen' && m.actief.length));
  let gevraagd = false, rond = null;
  const { A: A2 } = spel(7, {
    instellingen: { spel: 20 },
    tijdens: (lobby, t, begon) => {
      if (!gevraagd && begon && t - begon >= 6000) { gevraagd = true; lobby.bericht('a', { t: 'admin', actie: 'golf' }, t); rond = lobby.golven?.nr; }
      if (gevraagd && begon && t - begon === 7000) lobby.bericht('b', { t: 'admin', actie: 'golf' }, t);   // geen beheerder
    },
  });
  check('volgende golf nu (beheerder)', rond === 2 && A2.golven.length === 2, `golf ${rond}, ${A2.golven.length} golven`);
  check('niet-beheerder kan geen golf starten', A2.json.filter(m => m.t === 'golf').length === 2);
}

// ---------- 4. Tijd ----------
// Eén spel met Overstroming en veel sloop kost een paar keer zoveel: meer spellen, zodat niet het lot van vier spellen telt.
for (let seed = 100; seed < 112; seed++) alleTijden.push(...spel(seed).tijden);
const p = p95(alleTijden), max = Math.max(...alleTijden);
console.log(`servertick met golven: p95 ${p.toFixed(3)} ms, max ${max.toFixed(2)} ms over ${alleTijden.length} ticks`);
check('servertick p95 < 1 ms', p < 1, `${p.toFixed(3)} ms`);

console.log(`test-golven: ${ok} controles geslaagd`);
