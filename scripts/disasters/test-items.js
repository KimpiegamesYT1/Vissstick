// Test van de items (docs/disasters/items.md): node scripts/disasters/test-items.js
// Echte ServerRampen op de testkaart, met nepspelers; daarna de effecten op een echte Player.
const { testKaarten } = require('./test/kaart');
const { ServerRampen } = require('../../modules/disasters/rampen');
const Database = require('better-sqlite3');
const { Lobby } = require('../../modules/disasters/lobby');
const { PotjeMeting } = require('../../modules/disasters/balans-meting');
const { BalansDienst, leesPotjes } = require('../../modules/disasters/balans-dienst');
const { leer, itemFactor } = require('../../modules/disasters/balans');
const { leesSoorten } = require('../../modules/disasters/golven');
const { startItems, plekkenVan } = require('../../modules/disasters/items');

let fout = 0;
const check = (naam, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FOUT'} ${naam}${ok || extra === '' ? '' : ` (${extra})`}`); if (!ok) fout++; };
// Het zaad eerst mengen: opeenvolgende zaadjes geven bij deze som anders bijna dezelfde eerste getallen.
const zaad = z => { let n = Math.imul(z ^ (z >>> 15), 2654435761) >>> 0; n = Math.imul(n ^ (n >>> 13), 3266489917) >>> 0; return () => { n = (n * 1664525 + 1013904223) >>> 0; return n / 2 ** 32; }; };

(async () => {
  const { REGELS, ITEMS, SOORTEN, TNT, LANCEER } = await import('../../web/disasters/js/items/gegevens.js');
  const { SpelerItems } = await import('../../web/disasters/js/items/speler.js');
  const { KUNST } = await import('../../web/disasters/js/items/icoon.js');
  const { Player, collisionTable } = await import('../../web/disasters/js/player.js');
  const { maps, kaart: gekozen } = testKaarten(), kaart = gekozen.laad();

  // ---------- Gegevens ----------
  check('elk item heeft een icoon van 16 x 16', SOORTEN.every(s => KUNST[s]?.[0].length === 16 && KUNST[s][0].every(r => r.length === 16)));
  check('elk item heeft drie kansen', SOORTEN.every(s => ITEMS[s].kans.length === 3 && ITEMS[s].kans.every(k => k >= 0)));
  for (const m of maps) check(`${m.id}: minstens 12 itemplekken met niveau`, plekkenVan(m.id).length >= 12 && plekkenVan(m.id).every(p => [1, 2, 3].includes(p.niveau)));
  check('vreemde map-id geeft geen plekken', plekkenVan('../x').length === 0 && plekkenVan(undefined).length === 0);

  // ---------- Opstelling ----------
  const maak = (n, seed = 1) => {
    const post = [], alle = [], spelers = [];
    const plek = kaart.header.markers.midden || kaart.header.spawns[0];
    for (let i = 0; i < n; i++) spelers.push({ id: `s${i}`, naam: `S${i}`, levend: true, pos: { x: plek[0], y: plek[1], z: plek[2], yaw: 0, pitch: 0, grond: true, sluip: false } });
    const r = new ServerRampen({ stuurAlle: o => alle.push(o), stuurNaar: (id, o) => post.push([id, o]), stuurBlokken() {}, spelers: () => spelers.filter(s => s.levend), random: zaad(seed), log: console.log,
      teleporteer: (id, x, y, z) => { const s = spelers.find(q => q.id === id); if (!s?.levend) return false; Object.assign(s.pos, { x, y, z }); return true; } });
    r.nieuweWereld(kaart);
    const it = startItems(r);
    const o = { r, it, spelers, post, alle, tik: (k = 1) => { while (k--) r.tick(); }, vraag: (id, b) => r.ontvang(id, 'items', b),
      geef: (i, soort, n = ITEMS[soort].slijt || ITEMS[soort].geeft || 1) => it.geef(it.spelers.get(`s${i}`), soort, n), bezit: i => it.spelers.get(`s${i}`),
      slot: (i, soort) => it.spelers.get(`s${i}`).slots.findIndex(q => q?.s === soort),
      van: (id, sleutel) => post.filter(p => p[0] === id && p[1].id === 'items' && p[1].b[sleutel] !== undefined).map(p => p[1].b[sleutel]) };
    o.tik(); return o;
  };

  // ---------- Verschijnen ----------
  for (const n of [1, 4, 20]) {
    const t = maak(n, 7 + n); let max = 0;
    for (let k = 0; k < 20 * 180; k++) { t.tik(); max = Math.max(max, t.it.grond.size); }
    const tot = Object.values(t.it.meting()).reduce((a, q) => a + q[0], 0);
    console.log(`     ${n} speler(s), 3 minuten: ${tot} items verschenen, hooguit ${max} tegelijk`);
    check(`${n} spelers: items verschijnen, nooit te veel tegelijk`, tot >= 4 && max <= REGELS.tegelijk[1] && max >= 2, `${tot}, ${max}`);
    check(`${n} spelers: geen flippers of boot zonder Overstroming`, !t.it.meting().flippers && !t.it.meting().boot);
  }

  // ---------- Oppakken ----------
  {
    let eerste = 0;
    for (let k = 0; k < 200; k++) {
      const t = maak(2, 100 + k), p = t.spelers[0].pos;
      t.it.leg('parel', 1, p.x, p.y, p.z);
      t.tik();
      const a = t.slot(0, 'parel') >= 0, b = t.slot(1, 'parel') >= 0;
      if (a === b) { check('precies één speler krijgt het item', false); break; }
      if (a) eerste++;
      if (k === 199) check('twee spelers tegelijk: één wint, eerlijk verdeeld', eerste > 75 && eerste < 125, `${eerste} van 200`);
    }
    const t = maak(2), p = t.spelers[0].pos;
    t.spelers[1].pos.x += 0.8;
    t.it.leg('parel', 1, p.x + 0.7, p.y, p.z); t.tik();
    check('de dichtstbijzijnde wint', t.slot(1, 'parel') >= 0 && t.slot(0, 'parel') < 0);
    t.it.leg('parel', 1, p.x + 3, p.y, p.z); t.tik();
    check('te ver weg: blijft liggen', t.it.grond.size === 1);
    t.geef(0, 'goudhelm'); t.it.leg('goudhelm', 1, p.x, p.y, p.z); t.spelers[1].pos.x += 9; t.tik();
    check('pantservak bezet: goud blijft liggen', t.it.grond.size === 2);
    for (let k = 0; k < 3; k++) { t.it.leg('sneeuwbal', 8, p.x, p.y, p.z); t.tik(); }
    check('sneeuwballen stapelen tot het maximum', t.bezit(0).slots.filter(q => q?.s === 'sneeuwbal').length === 1 && t.bezit(0).slots[t.slot(0, 'sneeuwbal')].n === 16);
  }

  // ---------- Vragen controleren ----------
  {
    const t = maak(2);
    t.geef(0, 'snelheid');
    const voor = JSON.stringify(t.bezit(0).slots);
    for (const b of [null, 5, 'x', [], {}, { a: 5 }, { a: 'gebruik' }, { a: 'gebruik', s: -1 }, { a: 'gebruik', s: 1.5 }, { a: 'gebruik', s: '0' }, { a: 'gebruik', s: 99 }, { a: 'weg', s: NaN }, { a: '__proto__', s: 0 }, { a: 'slijt', p: '__proto__', n: 1 }, { a: 'slijt', p: 'hoofd', n: -5 }, { a: 'gebruik', s: 8, d: [Infinity, NaN] }]) t.vraag('s0', b);
    check('onzin verandert niets', JSON.stringify(t.bezit(0).slots) === voor);
    t.vraag('s1', { a: 'gebruik', s: 0 }); t.vraag('niemand', { a: 'gebruik', s: 0 });
    check('niemand gebruikt andermans item', JSON.stringify(t.bezit(0).slots) === voor);
    t.vraag('s0', { a: 'gebruik', s: 0, d: [0, 0] }); t.tik();
    check('snelheidsdrank werkt en is op', t.it.heeft('s0', 'snelheid') && t.bezit(0).slots[0] === null);
    t.tik(20 * ITEMS.snelheid.duur + 2);
    check('het effect loopt af', !t.it.heeft('s0', 'snelheid'));
    t.geef(0, 'sneeuwbal'); const s = t.slot(0, 'sneeuwbal');
    for (let k = 0; k < 10; k++) t.vraag('s0', { a: 'gebruik', s, d: [0, 0] });
    check('spammen: één sneeuwbal per wachttijd', t.bezit(0).slots[s].n === 7, t.bezit(0).slots[s].n);
    t.geef(0, 'genezing'); t.geef(0, 'genezing'); t.tik(10);
    t.vraag('s0', { a: 'gebruik', s: t.slot(0, 'genezing') }); t.tik(20); t.vraag('s0', { a: 'gebruik', s: t.slot(0, 'genezing') }); t.tik();
    check('genezing heeft wachttijd', t.van('s0', 'heel').length === 1 && t.van('s0', 'heel')[0] === ITEMS.genezing.heel);
  }

  // ---------- Dood, herverbinden, toeschouwer, nieuwe ronde ----------
  {
    const t = maak(2);
    t.spelers[1].pos.x += 9;
    t.geef(0, 'parel'); t.geef(0, 'zwaard', 3); t.geef(0, 'goudborst');
    const voor = t.van('s0', 'inv').length;
    t.vraag('s0', { a: 'hallo' }); t.tik();
    check('hallo (herverbinden) stuurt de eigen inventaris opnieuw', t.van('s0', 'inv').length > voor && t.van('s0', 'inv').at(-1).s.filter(Boolean).length === 2);
    const laat = []; t.r.bijLaden(o => laat.push(o), () => {});
    check('een laatkomer krijgt de toestand, zonder inventarissen', laat.some(o => o.id === 'items' && Array.isArray(o.b.toestand.alles.grond)) && !JSON.stringify(laat).includes('"inv"'));
    t.spelers[0].levend = false; t.tik();
    const los = [...t.it.grond.values()];
    check('dood: items vallen, pantser niet', los.length === 2 && los.every(i => i.gevallen) && !t.it.spelers.has('s0'), los.length);
    check('versleten zwaard valt versleten', los.find(i => i.soort === 'zwaard')?.n === 3);
    check('dood: lege inventaris naar de browser', t.van('s0', 'inv').at(-1).s.every(i => i === null));
    t.vraag('s0', { a: 'gebruik', s: 0 }); t.vraag('s0', { a: 'hallo' });
    check('een dode speler kan niets', !t.it.spelers.has('s0'));
    const ids = [...t.it.grond.keys()];
    t.tik(20 * 180);
    check('items blijven liggen: na 3 minuten liggen ze er nog', ids.every(id => t.it.grond.has(id)), ids.length);
    const [a, b] = los, p = t.spelers[1].pos;
    while (t.it.grond.size < REGELS.maxGrond) t.it.leg('snelheid', 1, p.x + 30, p.y, p.z, { gevallen: true });
    const nieuwste = t.it.leg('parel', 1, p.x + 30, p.y, p.z);
    check('grond vol: het oudste gevallen item maakt plaats', nieuwste && t.it.grond.size === REGELS.maxGrond && !t.it.grond.has(a.id) && t.it.grond.has(b.id));
    t.r.nieuweWereld(kaart); t.r.tick();
    const nieuw = []; t.r.bijLaden(o => nieuw.push(o), () => {});
    check('nieuwe ronde: geen items meer', !nieuw.some(o => o.id === 'items'));
  }

  // ---------- Weggooien ----------
  {
    const t = maak(1);
    t.geef(0, 'parel'); t.vraag('s0', { a: 'weg', s: 0 }); t.tik();
    check('laten vallen: ligt op de grond, niet meteen terug', t.bezit(0).slots[0] === null && t.it.grond.size === 1);
    t.geef(0, 'veiligheidshelm', 4); t.geef(0, 'veiligheidshelm', 10);
    t.vraag('s0', { a: 'slijt', p: 'hoofd', n: 3 }); t.tik();
    check('slijtage telt', t.bezit(0).pantser.hoofd.n === 1);
    t.vraag('s0', { a: 'slijt', p: 'hoofd', n: 50 }); t.tik();
    check('versleten helm is weg', t.bezit(0).pantser.hoofd === null);
  }

  // ---------- Gebruik in de wereld ----------
  {
    const t = maak(2), p = t.spelers[0].pos; t.spelers[1].pos.x += 30;
    const heel = t.r.world.blocks.slice();
    const eind = b => { t.vraag('s0', { a: 'gebruik', s: t.slot(0, b), d: [0, -1.5] }); t.tik(); };
    t.geef(0, 'lanceer'); eind('lanceer');
    check('lanceerplatform staat, zonder blok te veranderen', t.it.pads.length === 1 && Buffer.compare(Buffer.from(heel.buffer), Buffer.from(t.r.world.blocks.buffer)) === 0);
    t.tik(20); t.geef(0, 'waterbak'); eind('waterbak');
    let anders = 0, alleenLucht = true; heel.forEach((b, i) => { if (b !== t.r.world.blocks[i]) { anders++; if (b !== 0) alleenLucht = false; } });
    check('water: precies één luchtblok wordt water', anders === 1 && alleenLucht, anders);
    t.tik(20 * (LANCEER.leeft + 1));
    check('het platform verdwijnt', t.it.pads.length === 0);
    t.geef(0, 'boot'); t.vraag('s0', { a: 'gebruik', s: t.slot(0, 'boot'), d: [0, 0] });
    p.x += 8; t.tik(); t.vraag('s0', { a: 'gebruik', s: t.slot(0, 'boot'), d: [0, 0] }); t.tik();
    check('boot op het droge kan niet en gaat niet verloren', t.slot(0, 'boot') >= 0 || t.bezit(0).boot > 0);
    // Parels in alle richtingen: je landt altijd waar je past.
    const proef = new Player(t.r.world, collisionTable(t.r.world.header)); let sprongen = 0, vast = 0;
    for (let k = 0; k < 60; k++) {
      Object.assign(p, { x: 20 + (k * 17) % 70, z: 20 + (k * 29) % 70 }); p.y = t.r.world.roofAt(Math.floor(p.x), Math.floor(p.z)) + 0.1; const van = { ...p };
      t.geef(0, 'parel'); t.tik(); t.vraag('s0', { a: 'gebruik', s: t.slot(0, 'parel'), d: [k * 0.7, -0.3 + (k % 5) * 0.2] });
      for (let q = 0; q < 110 && t.it.vlucht.length; q++) t.tik();
      if (p.x !== van.x || p.z !== van.z) { sprongen++; if (proef.boxesIn(...proef.aabb(p)).length) vast++; }
      t.bezit(0).slots.fill(null); t.tik(40);
    }
    check('parel: verplaatst je en nooit in een muur', sprongen > 35 && vast === 0, `${sprongen} sprongen, ${vast} vast`);
    // Sneeuwbal en TNT.
    const vlak = kaart.header.markers.midden; Object.assign(p, { x: vlak[0], y: vlak[1], z: vlak[2] });
    Object.assign(t.spelers[1].pos, { x: p.x, y: p.y, z: p.z - 3 });
    t.geef(0, 'sneeuwbal'); t.tik(); t.vraag('s0', { a: 'gebruik', s: t.slot(0, 'sneeuwbal'), d: [0, 0] }); t.tik(5); t.vraag('s0', { a: 'gebruik', s: t.slot(0, 'sneeuwbal'), d: [0, 0] }); t.tik(8);
    check('sneeuwbal duwt, hooguit één keer per seconde', t.van('s1', 'duw').length === 1 && t.van('s1', 'duw')[0][2] < 0, t.van('s1', 'duw').length);
    const blok = t.r.world.blocks.slice(); t.geef(0, 'gooitnt'); t.tik(5); t.vraag('s0', { a: 'gebruik', s: t.slot(0, 'gooitnt'), d: [0, 0.2] }); t.tik(60);
    const knal = t.alle.filter(o => o.b?.knal);
    check('gooi-TNT: knalt, sloopt niets, geen PvP-schade', knal.length === 1 && knal[0].b.pvp === 0 && Buffer.compare(Buffer.from(blok.buffer), Buffer.from(t.r.world.blocks.buffer)) === 0);
  }

  // ---------- Onzichtbaar en zwaard ----------
  {
    const t = maak(2);
    t.geef(0, 'onzichtbaar'); t.vraag('s0', { a: 'gebruik', s: 0 }); t.tik();
    const l = t.r.spelers(), ctx = t.r.ctxVoor({ def: { id: 'zombies' } });
    check('onzichtbaar: wezens zien je niet, je telt wel als speler', ctx.doelen().map(q => q.id).join() === 's1' && ctx.spelers().length === 2);
    // Iedereen onzichtbaar: om de beurt wordt er één opgemerkt, nooit lang niemand.
    t.geef(1, 'onzichtbaar'); t.vraag('s1', { a: 'gebruik', s: 0 });
    const gezien = new Set(); let leeg = 0, langst = 0, meer = false;
    for (let k = 0; k < 20 * 10; k++) { t.tik(); const d = t.it.doelen(l); meer ||= d.length > 1; if (d.length) { gezien.add(d[0].id); leeg = 0; } else langst = Math.max(langst, ++leeg); }
    check('iedereen onzichtbaar: om de beurt opgemerkt, hooguit 2 s niemand', gezien.size === 2 && !meer && langst <= 40, `${[...gezien]}, ${langst} ticks`);
    t.it.sloeg('s1');
    t.it.sloeg('s0'); t.tik();
    check('slaan maakt je weer zichtbaar', t.it.doelen(l).length === 2 && t.alle.at(-1).b.zicht.onz.length === 0);
    t.geef(0, 'zwaard'); t.vraag('s0', { a: 'kies', s: t.slot(0, 'zwaard') });
    let extra = 0; for (let k = 0; k < 20; k++) extra += t.it.slagExtra('s0');
    check('zwaard: extra schade tot het breekt', extra === ITEMS.zwaard.slijt * ITEMS.zwaard.extra && t.it.slagExtra('s1') === 0);
  }

  // ---------- Slaan via de rampen, wezens ----------
  {
    const t = maak(2);
    t.r.start('zuivering'); t.tik(5);
    t.geef(0, 'zwaard'); t.geef(0, 'onzichtbaar'); t.vraag('s0', { a: 'gebruik', s: t.slot(0, 'onzichtbaar') }); t.vraag('s0', { a: 'kies', s: t.slot(0, 'zwaard') }); t.tik();
    t.r.ontvang('s0', 'zuivering', { soort: 'raak', doel: 's1' });
    const klap = t.post.filter(p => p[1].id === 'zuivering' && p[1].b.soort === 'geraakt').at(-1)?.[1].b;
    check('Zuivering: zwaard telt mee en slaan stopt onzichtbaarheid', klap?.schade === 8 && !t.it.heeft('s0', 'onzichtbaar'), klap?.schade);
  }
  for (const id of ['zombies', 'vleermuizen', 'withers']) {
    const t = maak(2, 31);
    t.geef(0, 'onzichtbaar'); t.vraag('s0', { a: 'gebruik', s: 0 }); t.tik();
    t.bezit(0).eff.set('onzichtbaar', 1e9);
    t.spelers[1].pos.x += 12;
    t.r.start(id); t.tik(20 * 25);
    const st = t.r.active.get(id)?.state, naar = t.post.filter(p => p[0] === 's0' && p[1].id === id && p[1].b.raak !== undefined).length;
    const opgepakt = t.alle.some(o => o.id === id && o.b.wie === 's0'), doel = st?.doel?.includes?.('s0');
    check(`${id}: laat een onzichtbare speler met rust`, st && !naar && !opgepakt && !doel);
    t.bezit(1).eff.set('onzichtbaar', 1e9); t.tik(20 * 12);   // iedereen onzichtbaar: gewoon doorgaan, zonder fouten
    check(`${id}: loopt door als iedereen onzichtbaar is`, t.r.active.has(id));
    if (id === 'withers') continue;
    const def = t.r.active.get(id), i = 0, x = st.x[i], y = st.y[i] + 0.5, z = st.z[i];
    check(`${id}: er is een wezen om te raken`, st.n > 0);
    const hp = st.hp?.[i], raak = def.def.server.projectiel(def.ctx, st, { soort: 'sneeuwbal', van: [x - 1, y, z], naar: [x + 1, y, z], v: [1.5, 0, 0], straal: 0.6, door: 's1' });
    check(`${id}: sneeuwbal raakt, zonder te doden`, raak === true && st.hp?.[i] === hp);
    check(`${id}: sneeuwbal mist op afstand`, def.def.server.projectiel(def.ctx, st, { soort: 'sneeuwbal', van: [x, y + 60, z], naar: [x + 1, y + 60, z], v: [1.5, 0, 0], straal: 0.6, door: 's1' }) === false);
  }

  {
    const t = maak(2, 5); t.r.start('draken'); t.tik(3);
    const e = t.r.active.get('draken'), st = e.state, x = st.x[0], y = st.y[0], z = st.z[0];
    const schot = (soort, hoog = 0) => e.def.server.projectiel(e.ctx, st, { soort, van: [x - 1, y + hoog, z], naar: [x + 1, y + hoog, z], v: [1.5, 0, 0], straal: 0.6, door: 's1' });
    st.mode[0] = 1; st.doel[0] = 's0'; st.tot[0] = 1e9;
    check('draken: een sneeuwbal ernaast doet niets', schot('sneeuwbal', 40) === false && st.mode[0] === 1);
    check('draken: een sneeuwbal breekt de duik af', schot('sneeuwbal') === true && st.mode[0] !== 1 && st.doel[0] === null && st.duikVolgende[0] >= st.tikken + 100);
    check('draken: ook gooi-TNT raakt', schot('gooitnt') === true);
  }
  {
    const { blackout } = await import('../../web/disasters/js/rampen/blackout.js');
    let blind = null, melk = false; const p = { dead: false, items: { heeft: k => k === 'melk' && melk } }, s = {}, b = blackout();
    const ctx = { player: () => p, lucht: { blind: m => { blind = m; } }, melding() {} };
    b.start(ctx, s); const eerst = blind > 0 && p.sprintenUit;
    melk = true; b.tick(ctx, s); const tijdens = blind === 0 && !p.sprintenUit;
    melk = false; b.tick(ctx, s);
    check('melk heft de Black-out op, en daarna is hij terug', eerst && tijdens && blind > 0 && p.sprintenUit);
  }

  {
    const t = maak(1), p = t.spelers[0].pos, x = Math.floor(p.x), y = Math.floor(p.y), z = Math.floor(p.z), steen = t.it.w.isSolidFull.findIndex((v, i) => i && v);
    const leeg = [], dak = [];
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { leeg.push([x + a, y - 1, z + b, steen]); for (let h = 0; h < 8; h++) leeg.push([x + a, y + h, z + b, 0]); dak.push([x + a, y + 4, z + b, steen]); }
    t.it.ctx.change(leeg.concat(dak)); t.geef(0, 'lanceer');
    const zet = () => { t.vraag('s0', { a: 'gebruik', s: t.slot(0, 'lanceer'), d: [0, -1.5] }); t.tik(12); };
    zet(); check('platform onder een laag plafond: geweigerd en bewaard', !t.it.pads.length && t.slot(0, 'lanceer') >= 0 && /plafond/.test(t.van('s0', 'kanniet').at(-1)));
    t.it.ctx.change(dak.map(([a, b, c]) => [a, b, c, 0])); zet(); check('platform met lucht erboven: staat er', t.it.pads.length === 1 && t.slot(0, 'lanceer') < 0);
  }

  // ---------- Een ramp beperkt items (itemMag) ----------
  {
    const t = maak(1), p = t.spelers[0].pos; let vraagt = [], antwoord = () => true;
    t.r.active.set('proef', { def: { id: 'proef', server: { itemMag: (c, s, v) => { vraagt.push(v); return antwoord(v); } } }, state: {}, ticks: 0 });
    antwoord = v => (v.soort === 'lanceer' || v.soort === 'veerlaarzen' ? 'De ketting houdt je vast' : true);
    t.geef(0, 'lanceer'); t.vraag('s0', { a: 'gebruik', s: t.slot(0, 'lanceer'), d: [0, -1.5] }); t.tik(12);
    check('ramp verbiedt een item: het blijft bewaard, met uitleg', t.slot(0, 'lanceer') >= 0 && t.van('s0', 'kanniet').at(-1) === 'De ketting houdt je vast');
    check('ramp zet platform en veerlaarzen uit', t.van('s0', 'inv').at(-1).u?.join() === 'lanceer,veerlaarzen');
    const gooi = () => { t.bezit(0).slots.fill(null); t.geef(0, 'parel'); t.tik(50); t.vraag('s0', { a: 'gebruik', s: t.slot(0, 'parel'), d: [0, 0.1] }); for (let k = 0; k < 110 && (t.it.vlucht.length || !k); k++) t.tik(); };
    const van = { ...p };
    antwoord = v => (v.naar ? false : true); gooi();
    check('ramp weigert de landing van een parel', p.x === van.x && p.z === van.z);
    antwoord = v => (v.naar ? [van.x, van.y + 0.5, van.z] : true); gooi();
    check('ramp verplaatst de landing van een parel', p.x === van.x && p.z === van.z && Math.abs(p.y - van.y - 0.5) < 0.05, JSON.stringify(p));
    t.r.active.delete('proef'); t.tik(12);
    check('ramp voorbij: alles werkt weer', t.van('s0', 'inv').at(-1).u === undefined);
  }

  // ---------- Meting en balans ----------
  {
    const { laadServerDelen } = require('../../modules/disasters/rampen');
    const soorten = leesSoorten(laadServerDelen(() => {}).map(d => d.id));
    const m = new PotjeMeting({ nu: 0, map: 'x', deelnemers: 4, bots: 0, soorten, plan: null });
    m.opGolf(1, ['zuurregen', 'tntregen']); m.ramp('zuurregen', true, 0); m.ramp('tntregen', true, 0); m.metItems({ genezing: [2, 2, 1] });
    m.item('genezing'); m.item('veiligheidshelm', 3); m.item('__proto__'); m.item('genezing', -1);
    m.ramp('tntregen', false, 5000); m.item('genezing');
    for (let k = 0; k < 4; k++) m.overleefd(9000);
    const r = m.resultaat(9000);
    check('meting: per ramp geteld, passend item alleen bij zijn ramp', r.items.ramp.zuurregen[0] === 5 && r.items.ramp.tntregen[0] === 1 && Math.abs(r.items.ramp.tntregen[1] - 0.2) < 1e-9 && r.items.ramp.zuurregen[1] === 0.84, JSON.stringify(r.items));
    check('meting: geen spelers in de itemgegevens', Object.keys(r.items).join() === 'soort,ramp');

    // Een ramp waar steeds 2 van de 4 doodgaan; daarna met genezing nog maar 1. Zonder correctie lijkt hij dan tammer.
    const potje = (i, doden, items) => ({ op: i * 1e8, map: 'x', n: 4, speltijd: 180, intensiteit: {}, items, rampen: [['tntregen', 0, 180, 1]],
      spelers: [...Array(doden).fill([90, 'tntregen']), ...Array(4 - doden).fill([180, null])] });
    const genas = { soort: { genezing: [4, 4, 4] }, ramp: { tntregen: [4, 3] } };
    const reeks = f => Array.from({ length: 60 }, (_, i) => f(i));
    const kaal = leer(reeks(i => potje(i, 2)), soorten), blind = leer(reeks(i => potje(i, 1)), soorten), wijs = leer(reeks(i => potje(i, 1, genas)), soorten), mix = leer(reeks(i => (i % 2 ? potje(i, 1, genas) : potje(i, 2))), soorten);
    console.log(`     dodelijkheid TNT-regen: zonder items ${kaal.theta.tntregen.toFixed(2)}, met genezing ${wijs.theta.tntregen.toFixed(2)} (zonder correctie ${blind.theta.tntregen.toFixed(2)}), gemengd ${mix.theta.tntregen.toFixed(2)}`);
    check('balans: genezing laat een ramp niet te makkelijk lijken', wijs.theta.tntregen > blind.theta.tntregen * 1.3 && wijs.theta.tntregen <= kaal.theta.tntregen * 1.1);
    check('balans: oude en nieuwe potjes door elkaar gaat goed', mix.theta.tntregen > wijs.theta.tntregen * 0.95 && mix.theta.tntregen < kaal.theta.tntregen * 1.05);
    check('balans: vooruitrekenen telt de hulp wel', wijs.hulp < 0.85 && kaal.hulp === 1, wijs.hulp);
    check('balans: vreemde itemgegevens tellen als geen items', [null, {}, { ramp: { tntregen: 'x' } }, { ramp: { tntregen: [1, -5] } }, { ramp: { tntregen: [1, NaN] } }].every(items => itemFactor({ n: 4, items }, 'tntregen') === 1) && itemFactor({ n: 4, items: { ramp: { tntregen: [9, 1e9] } } }, 'tntregen') === 0.5);

    // Een tabel van vóór de items: de kolom komt erbij, oude rijen blijven en tellen mee.
    const db = new Database(':memory:'), rij = [], dienst = new BalansDienst({ db: () => db, later: f => rij.push(f) }), leeg = () => { while (rij.length) rij.shift()(); };
    db.exec('CREATE TABLE disasters_potjes (id INTEGER PRIMARY KEY AUTOINCREMENT, op INTEGER NOT NULL, map TEXT NOT NULL, deelnemers INTEGER NOT NULL, speltijd REAL NOT NULL, status TEXT NOT NULL, rampen TEXT NOT NULL, spelers TEXT NOT NULL, intensiteit TEXT NOT NULL)');
    db.prepare("INSERT INTO disasters_potjes (op, map, deelnemers, speltijd, status, rampen, spelers, intensiteit) VALUES (1, 'x', 4, 180, 'telt', ?, ?, '{}')").run(JSON.stringify([['tntregen', 0, 180, 1]]), JSON.stringify([[90, 'tntregen'], [180, null], [180, null], [180, null]]));
    dienst.koppel(soorten); leeg(); dienst.klaar({ ...r, status: 'telt' }); leeg();
    const p = leesPotjes(db);
    check('database: oude rij blijft, nieuwe rij heeft items', p.length === 2 && p[0].items === null && p[1].items.ramp.zuurregen[0] === 5 && dienst.model.potjes === 2 && dienst.plan() !== null);
    db.prepare("UPDATE disasters_potjes SET items = '{kapot' WHERE id = 2").run();
    check('database: kapotte itemgegevens kosten geen potje', leesPotjes(db).length === 2);
  }

  // ---------- In de lobby ----------
  {
    const res = [], post = [], stuk = [], balans = { koppel() {}, ververs() {}, plan: () => null, klaar: q => res.push(q) };
    const lobby = new Lobby({ maps: [{ ...gekozen, laad: () => gekozen.laad() }], random: zaad(3), balans, instellingen: { verspreiden: 1 }, log: q => { if (/mislukt|tick:|ontvang:/.test(q)) stuk.push(q); } });
    let nu = 1000; const wie = ['a', 'b'];
    for (const id of wie) lobby.join({ id, username: id }, q => post.push([id, q]), nu);
    lobby.tick(nu); lobby.volgendeFase();
    for (const id of wie) lobby.bericht(id, { t: 'geladen', map: lobby.map.id }, nu);
    const zet = () => { for (const q of lobby.spelers.values()) q.pos ||= { vlag: 4, x: 54.5, y: 10, z: 54.5, yaw: 0, pitch: 0 }; };
    zet(); while (lobby.fase !== 'spel') lobby.tick(nu += 50);
    zet(); lobby.tick(nu += 50);
    const it = lobby.rampen.items;
    check('lobby: items starten met het spel, iedereen krijgt zijn inventaris', it && wie.every(id => post.some(q => q[0] === id && q[1].id === 'items' && q[1].b.inv)));
    it.geef(it.spelers.get('a'), 'genezing', 1); it.geef(it.spelers.get('a'), 'parel', 1); lobby.golven = null; lobby.rampen.stopAlles(); lobby.meting.opGolf(1, ['blackout']); lobby.rampen.start('blackout');
    lobby.bericht('a', { t: 'ramp', id: 'items', b: { a: 'gebruik', s: 0, d: [0, 0] } }, nu); lobby.tick(nu += 50);
    check('lobby: gebruiken via het gewone bericht', post.some(q => q[0] === 'a' && q[1].b?.heel) && !post.some(q => q[0] === 'b' && q[1].b?.heel));
    // Verbinding weg en terug: de inventaris is er nog.
    lobby.leave('a', nu); for (let k = 0; k < 60; k++) lobby.tick(nu += 50);
    const n0 = post.length; lobby.join({ id: 'a', username: 'a' }, q => post.push(['a', q]), nu); lobby.tick(nu += 50); lobby.bericht('a', { t: 'ramp', id: 'items', b: { a: 'hallo' } }, nu); lobby.tick(nu += 50);
    check('lobby: na herverbinden nog dezelfde items', post.slice(n0).some(q => q[1].id === 'items' && q[1].b.inv?.s.some(i => i?.[0] === 'parel')) && post.slice(n0).some(q => q[1].id === 'items' && q[1].b.toestand));
    lobby.spelers.get('b').pos.x += 8;   // anders raapt b het meteen op
    lobby.bericht('a', { t: 'dood', oorzaak: 'val' }, nu); lobby.tick(nu += 50);
    check('lobby: dood = items weg en op de grond', !it.spelers.has('a') && [...it.grond.values()].some(i => i.soort === 'parel' && i.gevallen));
    lobby.bericht('b', { t: 'dood', oorzaak: 'val' }, nu); lobby.tick(nu += 50);
    check('lobby: de meting krijgt de items', res[0]?.items?.soort.genezing?.[2] === 1 && res[0].items.ramp.blackout?.[0] === 1 && !JSON.stringify(res[0].items).includes('"a"'), JSON.stringify(res[0]?.items));
    while (lobby.fase === 'uitslag') lobby.tick(nu += 50);
    lobby.volgendeFase();
    check('lobby: volgende ronde begint zonder items', lobby.rampen.items === null);
    check('lobby: geen fouten in het log', !stuk.length, stuk[0]);
  }

  // ---------- Effecten op de speler ----------
  {
    const { BlokWereld } = await import('../../web/disasters/js/blokwereld.js');
    // Een vlakke vloer van 40 × 40.
    const steen = kaart.header.palette.findIndex(b => b[2] === 'vol' && b[3] === 'steen');
    const size = [60, 40, 60], blocks = new kaart.blocks.constructor(60 * 40 * 60);
    for (let y = 0; y < 5; y++) for (let i = 0; i < 3600; i++) blocks[y * 3600 + i] = steen;
    const w = new BlokWereld({ header: { ...JSON.parse(JSON.stringify(kaart.header)), size }, blocks }), tab = collisionTable(w.header);
    let nu = 0; const gemeld = [];
    const nieuw = inv => { const p = new Player(w, tab), s = new SpelerItems({ meld: b => gemeld.push(b), nu: () => nu }); s.koppel(p); p.spawn([30, 5, 30]); if (inv) s.zetInv(inv); for (let k = 0; k < 3; k++) p.tick({}); return { p, s }; };
    const loop = (o, k = 40) => { const z = o.p.pos.z; for (let i = 0; i < k; i++) o.p.tick({ forward: 1 }); return z - o.p.pos.z; };
    const hoog = (o, inv = { jump: true }) => { let m = 0; const y = o.p.pos.y; for (let i = 0; i < 60; i++) { o.p.tick(i < 2 ? inv : {}); m = Math.max(m, o.p.pos.y - y); } return m; };
    const kaal = loop(nieuw()), snel = loop(nieuw({ e: { snelheid: 9e9 } }));
    check('snelheidsdrank: ±1,3 × zo snel', snel / kaal > 1.2 && snel / kaal < 1.4, (snel / kaal).toFixed(2));
    const h0 = hoog(nieuw()), h1 = hoog(nieuw({ e: { sprong: 9e9 } }));
    console.log(`     springen: ${h0.toFixed(2)} → ${h1.toFixed(2)} blokken`);
    check('springdrank: 2 blokken hoog', h1 > 2 && h1 < 2.6, h1.toFixed(2));
    const g = nieuw({ e: { sprong: 9e9 } }); g.p.springenUit = true;
    check('springdrank heft Aan de grond op', hoog(g) > 2 && g.p.springenUit === true);
    const l = nieuw(); l.s.pads = [[1, 30, 5, 30]]; const hp = l.p.health, lh = hoog(l, {}); for (let k = 0; k < 60; k++) l.p.tick({});
    console.log(`     lanceerplatform: ${lh.toFixed(1)} blokken hoog`);
    check('lanceerplatform: hoog, zonder valschade', lh > 10 && lh < 18 && l.p.health === hp, `${lh.toFixed(1)}, ${l.p.health}`);
    const zuur = nieuw({ p: { hoofd: ['veiligheidshelm', 10] } }); zuur.p.damage(4, 'zuurregen');
    check('veiligheidshelm houdt zuur tegen en slijt', zuur.p.health === 20 && gemeld.at(-1).p === 'hoofd' && gemeld.at(-1).n === 1);
    zuur.p.damage(Infinity, 'aambeeld'); const leeft = !zuur.p.dead; nu += 1000; zuur.p.damage(Infinity, 'aambeeld');
    check('veiligheidshelm redt je van één aambeeld', leeft && zuur.p.dead);
    const goud = nieuw({ p: { hoofd: ['goudhelm', 1], borst: ['goudborst', 1], benen: ['goudbroek', 1], voeten: ['goudlaarzen', 1] } });
    let som = 0; for (let k = 0; k < 20; k++) som += goud.s.schade(4, 'zombies');
    check('vol goud: 28% minder schade, ook met afronden', Math.abs(som / 80 - 0.72) < 0.03, som / 80);
    check('goud helpt niet tegen de leegte, val en Overstroming', goud.s.schade(6, 'val') === 6 && goud.s.schade(Infinity, 'void') === Infinity && goud.s.schade(4, 'overstroming') === 4);
    const dicht = nieuw({ u: ['lanceer', 'veerlaarzen', 'sprong'], e: { sprong: 9e9 }, p: { voeten: ['veerlaarzen', 4] } }); dicht.s.pads = [[1, 30, 5, 30]];
    check('door een ramp uitgezet: platform, veerlaarzen en springdrank doen niets', hoog(dicht, {}) < 0.1 && dicht.s.schade(10, 'val') === 10 && hoog(dicht) < 1.4);
    const half = nieuw(); half.p.setMaxHealth(10); half.p.damage(4, 'test'); half.p.heal(ITEMS.genezing.heel);
    check('Half leven: genezing gaat niet boven het maximum', half.p.health === 10, half.p.health);
    const leeg = nieuw({}); leeg.p.damage(3, 'zombies');
    check('zonder items verandert er niets', leeg.p.health === 17 && loop(nieuw({})) === kaal);
    check('TNT is nooit in één klap dodelijk', TNT.schade < 10);
  }

  // ---------- Snelheid ----------
  {
    const t = maak(20, 5), ms = [];
    t.spelers.forEach((s, i) => { s.pos.x += (i % 5) * 4 - 8; s.pos.z += (i >> 2) * 4 - 8; });
    for (let k = 0; k < 4000; k++) {
      if (k % 5 === 0) { const i = k / 5 % 20; t.geef(i, 'sneeuwbal'); t.vraag(`s${i}`, { a: 'gebruik', s: Math.max(0, t.slot(i, 'sneeuwbal')), d: [k, 0.3] }); }
      const a = performance.now(); t.tik(); if (k > 400) ms.push(performance.now() - a);
    }
    ms.sort((a, b) => a - b); const p95 = ms[Math.floor(ms.length * 0.95)];
    console.log(`     tick met 20 spelers: p50 ${ms[ms.length >> 1].toFixed(3)} ms, p95 ${p95.toFixed(3)} ms, max ${ms.at(-1).toFixed(2)} ms`);
    check('server-tick p95 onder 1 ms', p95 < 1, p95);
  }
  console.log(fout ? `${fout} FOUT` : 'alles ok');
  process.exit(fout ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
