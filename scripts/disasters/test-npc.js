/**
 * Test voor de NPC's van Disasters (modules/disasters/npc, docs/disasters/npcs.md): wie mag ze aanzetten, vult de lobby zich,
 * start en stopt de worker, en spelen ze echt goed? Gebruik: node scripts/disasters/test-npc.js
 */
const path = require('path');
const { execFile } = require('child_process');
const { Lobby } = require('../../modules/disasters/lobby');
const { startNpcs, kiesNamen } = require('../../modules/disasters/npc');
const { laadMaps } = require('../../modules/disasters/server');

let ok = 0, fout = 0;
const check = (naam, goed, extra = '') => { if (goed) ok++; else { fout++; console.log(`FOUT ${naam}${extra !== '' ? ` (${extra})` : ''}`); } };
const wacht = ms => new Promise(r => setTimeout(r, ms));
const MAPS = [{ id: 'a', naam: 'A', midden: [0, 10, 0] }];

// ---------- Lobby (met een nep-worker) ----------
function lobby(cfg = {}, maps = MAPS) {
  const l = { npcs: [], in: null };
  l.l = new Lobby({ maps, instellingen: { stemmen: 10, laden: 10, verspreiden: 3, spel: 20, uitslag: 3, naDood: 4, golven: false, ...cfg },
    maakNpcs: naar => { const n = { naar, stand: s => { n.laatste = s; }, alle() {}, naar_: 0, blokken() {}, plekken() {}, stop() { n.gestopt = true; } }; n.naar = () => {}; n.terug = naar; l.npcs.push(n); return n; } });
  l.nu = 0; l.tik = (s = 0.05) => { for (let t = 0; t < s - 1e-9; t += 0.05) l.l.tick(l.nu += 50); };
  l.kom = (id, extra = {}) => { const uit = []; l.l.join({ id, username: id, ...extra }, m => uit.push(m)); return uit; };
  l.toestand = uit => uit.filter(m => m.t === 'toestand').pop();
  l.aantal = () => [...l.l.spelers.values()].filter(s => s.npc).length;
  return l;
}
{
  const t = lobby(), a = t.kom('anna'); t.tik(0.1);
  check('tijdens het stemmen geen vraag', t.toestand(a).npcVraag === false && !t.toestand(a).magNpcs);
  t.tik(10.1);
  check('na het stemmen, nog alleen: de vraag', t.l.fase === 'laden' && t.toestand(a).npcVraag === true && t.toestand(a).npcs === false);
  t.l.bericht('anna', { t: 'geladen', map: 'a', ronde: t.l.ronde }); t.tik(2);
  check('het laden wacht op het antwoord', t.l.fase === 'laden');
  t.l.bericht('anna', { t: 'npcs', aan: 'ja' }); check('alleen true/false telt', t.aantal() === 0 && t.l.fase === 'laden');
  t.l.bericht('anna', { t: 'npcs', aan: true }); t.tik(0.1);
  check('ja: de lobby is vol', t.l.spelers.size === 20 && t.aantal() === 19, t.l.spelers.size);
  check('allemaal een eigen naam', new Set(t.toestand(a).spelers.map(s => s.naam)).size === 20);
  check('één worker, die weet wie er zijn', t.npcs.length === 1 && t.npcs[0].laatste.spelers.filter(s => s.npc).length === 19);
  check('wachten tot de NPC\'s de map hebben', t.l.fase === 'laden');
  t.npcs[0].terug.klaar(t.l.ronde); check('en dan meteen door', t.l.fase === 'verspreiden');
  // Een tweede mens krijgt gewoon een plek, en mag niet over de NPC's beslissen.
  const b = t.kom('bob', { gast: true }); t.tik(0.1);
  check('mens krijgt de plek van een NPC', t.l.spelers.size === 20 && t.aantal() === 18);
  check('de ander beslist niet mee', t.toestand(b).magNpcs === false && t.toestand(a).magNpcs === true);
  t.l.bericht('bob', { t: 'npcs', aan: false }); check('bob kan ze niet wegsturen', t.aantal() === 18);
  while (t.l.fase !== 'stemmen') t.tik(1);
  check('tijdens het stemmen alleen mensen', t.l.spelers.size === 2 && !t.aantal()); t.tik(0.1);
  check('de worker is dan gestopt', t.npcs[0].gestopt);
  while (t.l.fase !== 'laden') t.tik(0.5);
  t.tik(0.1); check('met twee mensen geen NPC\'s en geen vraag', !t.aantal() && !t.toestand(a).npcVraag && !t.l.npcAan);
  t.l.bericht('anna', { t: 'npcs', aan: true }); check('en ook niet aan te zetten', t.aantal() === 0);
}
{
  const t = lobby(), a = t.kom('anna'); t.tik(10.2);
  t.l.bericht('anna', { t: 'geladen', map: 'a', ronde: t.l.ronde }); t.l.bericht('anna', { t: 'npcs', aan: false });
  check('nee: meteen verder, geen NPC\'s, geen worker', t.l.fase === 'verspreiden' && !t.aantal() && !t.npcs.length, t.l.fase);
  while (t.l.fase !== 'stemmen') t.tik(1);
  t.tik(0.1); check('daarna een knop tijdens het stemmen', t.toestand(a).magNpcs === true);
  t.tik(10.1); check('niet nog eens vragen', t.l.fase === 'laden' && t.toestand(a).npcVraag === false);
}
{
  const t = lobby(), a = t.kom('anna'); t.tik(10.2);
  t.l.bericht('anna', { t: 'geladen', map: 'a', ronde: t.l.ronde }); t.tik(10.2);
  check('geen antwoord: na de laadtijd gewoon alleen', t.l.fase === 'verspreiden' && !t.aantal() && !t.toestand(a).npcVraag);
}
{
  const t = lobby(), a = t.kom('anna'); t.tik(10.2);
  t.l.bericht('anna', { t: 'npcs', aan: true }); t.tik(0.1);
  t.l.bericht('anna', { t: 'geladen', map: 'a', ronde: t.l.ronde }); t.npcs[0].terug.klaar(t.l.ronde); t.tik(3.2);
  check('het spel begint met 20 deelnemers', t.l.fase === 'spel' && t.l.deelnemers === 20, `${t.l.fase} ${t.l.deelnemers}`);
  check('geen punten te verdienen', t.toestand(a).puntenRonde === false);
  t.l.bericht('anna', { t: 'npcs', aan: false }); check('tijdens het spel niet te veranderen', t.aantal() === 19 && !t.toestand(a).magNpcs);
  const n = [...t.l.spelers.values()].find(s => s.npc), pos = Buffer.from([1, 4, 0, 1, 0, 2, 0, 1, 0, 0, 0]);
  t.npcs[0].terug.positie(n.id, pos); check('positie van een NPC komt aan', n.pos?.y === 8);
  t.npcs[0].terug.positie('anna', pos); check('de worker kan een mens niet verplaatsen', !t.l.spelers.get('anna').pos);
  t.npcs[0].terug.bericht(n.id, { t: 'dood', oorzaak: 'lava' });
  check('een NPC kan doodgaan', !n.levend && a.some(m => m.t === 'dood' && m.id === n.id && m.oorzaak === 'lava'));
  t.l.bericht('anna', { t: 'dood', oorzaak: 'val' }); check('alleen nog NPC\'s: het spel duurt niet lang meer', t.l.fase === 'spel' && t.l.eindigt - t.nu === 4000, t.l.eindigt - t.nu);
  while (t.l.fase !== 'laden') t.tik(0.5);
  t.tik(0.1); check('volgende ronde: na het stemmen weer een volle lobby', t.l.spelers.size === 20 && t.npcs.length === 2, t.l.spelers.size);
  t.npcs[1].terug.fout('kapot'); t.tik(0.1);
  check('worker stuk: verder zonder NPC\'s', t.aantal() === 0 && t.l.fase === 'laden' && !t.toestand(a).npcs);
  t.l.bericht('anna', { t: 'npcs', aan: true }); check('en opnieuw aan te zetten', t.aantal() === 19 && t.npcs.length === 3);
  t.l.leave('anna'); t.tik(0.2);
  check('mens weg: lobby leeg en worker gestopt', t.l.spelers.size === 0 && t.l.fase === 'wachten' && t.npcs[2].gestopt, `${t.l.spelers.size} ${t.l.fase}`);
}
check('namen: ook als ze op zijn', new Set(kiesNamen(60)).size === 60);

// ---------- De echte worker: laden, lopen, sterven en stoppen ----------
async function worker() {
  const maps = laadMaps(path.join(__dirname, '../../web/disasters/maps')).filter(m => m.id === 'castle'), log = [];
  let klaar = 0, npcs = null;
  const l = new Lobby({ maps, log: t => log.push(t), instellingen: { stemmen: 0.2, laden: 15, verspreiden: 2, spel: 30, golven: false },
    maakNpcs: (naar, o) => (npcs = startNpcs({ ...naar, klaar: r => { klaar++; naar.klaar(r); } }, o)) });
  l.join({ id: 'mens', username: 'Mens' }, () => {});
  const start = Date.now(); l.tick(start); l.tick(start + 210);
  l.bericht('mens', { t: 'npcs', aan: true });
  const klok = setInterval(() => l.tick(Date.now()), 50), tot = Date.now() + 25000, plek = new Map();
  try {
    while (Date.now() < tot && !klaar) await wacht(50);
    check('worker laadt de map', klaar === 1);
    l.bericht('mens', { t: 'geladen', map: 'castle', ronde: l.ronde });
    while (Date.now() < tot && l.fase !== 'spel') { for (const s of l.spelers.values()) if (s.npc && s.pos && !plek.has(s.id)) plek.set(s.id, { ...s.pos }); await wacht(50); }
    check('alle NPC\'s hebben een plek op de map', [...l.spelers.values()].filter(s => s.npc && s.pos).length === 19);
    l.rampen.start('zuurregen'); await wacht(4000);
    const ver = [...l.spelers.values()].filter(s => s.npc && s.pos && plek.has(s.id) && Math.hypot(s.pos.x - plek.get(s.id).x, s.pos.z - plek.get(s.id).z) > 4).length;
    check('de NPC\'s bewegen', ver >= 15, `${ver} van 19`);
    const droog = [...l.spelers.values()].filter(s => s.npc && s.pos && l.rampen.world.roofAt(Math.floor(s.pos.x), Math.floor(s.pos.z)) > s.pos.y + 1.6).length;
    check('bij zure regen schuilen ze onder een dak', droog >= 14, `${droog} van 19`);
    l.leave('mens'); l.tick(Date.now() + 60000);
    check('geen NPC\'s en geen worker meer als de mens weg is', !l.npcs);
    check('geen fouten in de worker', !log.some(t => /NPC's:|NPC-worker/.test(t)), log.filter(t => /NPC/.test(t)).join(' | ').slice(0, 500));
  } finally { clearInterval(klok); npcs?.stop(); }
}

// ---------- Spelen ze goed? Eén ramp tegelijk, versnelde klok (test/npc-potje.mjs). Ruime grenzen: het toeval blijft. ----------
const potje = (map, ramp, duur) => new Promise(klaar => execFile(process.execPath, [path.join(__dirname, 'test/npc-potje.mjs'), map, '5', '1', ramp, String(duur)],
  { maxBuffer: 1 << 24 }, (e, uit) => { try { klaar(JSON.parse(uit)); } catch { klaar({ uit: [], fouten: [String(e || 'geen uitvoer')] }); } }));
async function kwaliteit() {
  const lijst = [['castle', 'overstroming', 175, 0.7], ['paradise', 'zuurregen', 45, 0.8], ['gondola', 'meteoren', 45, 0.8], ['castle', 'vloerlava', 30, 0.5], ['complex', 'laserveger', 40, 0.8], ['area-51', 'zinkgat', 45, 0.8]];
  const uit = [];
  await Promise.all([0, 1].map(async () => { while (lijst.length) { const [m, r, d, min] = lijst.shift(); uit.push([m, r, min, await potje(m, r, d)]); } }));
  for (const [m, r, min, j] of uit) {
    const p = j.uit[0];
    check(`${r} op ${m}: genoeg overlevers`, p && p.over / p.n >= min, p ? `${p.over} van ${p.n}` : 'geen potje');
    check(`${r} op ${m}: zonder fouten`, !j.fouten.length, j.fouten.join(' | ').slice(0, 500));
    if (p) check(`${r} op ${m}: ze blijven in beweging`, p.stilPct < 40, `${p.stilPct}% stil`);
    if (p) check(`${r} op ${m}: niet te zwaar`, p.ms < 25, `${p.ms} ms per tick`);
  }
}

(async () => {
  await worker();
  await kwaliteit();
  console.log(`test-npc: ${ok} ok, ${fout} fout`);
  process.exit(fout ? 1 : 0);
})();
