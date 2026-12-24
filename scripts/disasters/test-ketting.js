// Test Aan de ketting: het server-deel (paren, ankers, strak, schok, breken) en, in test/keten.mjs, echte spelers met vertraging.
//   node scripts/disasters/test-ketting.js
// Bewijst: 2, 3 en 20 spelers zitten allemaal vast, niemand aan twee kettingen; doodgaan, wegvallen, weggaan en een teleport breken
// de ketting en geven daarna een nieuwe; een vrije speler krijgt liever een maatje dan een anker; items mogen de ketting niet
// omzeilen; laatkomers krijgen alles; stoppen ruimt alles op; server-tick p95 < 1 ms.
(async () => {
  const { KETTING: K, REDEN } = await import('../../web/disasters/js/rampen/server/ketting.js');
  const { ServerRampen } = require('../../modules/disasters/rampen');
  const { testKaarten } = require('./test/kaart');
  let fout = 0;
  const check = (naam, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FOUT'} ${naam}${extra ? ` (${extra})` : ''}`); if (!ok) fout++; };
  const rndSeed = seed => {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  };
  const { kaart, maps } = testKaarten(), spawns = kaart.laad().header.spawns;

  function spel(aantal, { map = kaart, zaad = 1, straal = 3 } = {}) {
    const rnd = rndSeed(zaad), log = [], fouten = [], sp = map.laad().header.spawns;
    const g = { k: 0, log, fouten, tijd: [], bytes: 0 };
    g.spelers = Array.from({ length: aantal }, (_, i) => { const [x, y, z] = sp[straal ? 2 : i % sp.length]; return { id: `s${i}`, naam: `S${i}`, levend: true, pos: { x: x + (i % 5) * straal / 5, y, z: z + Math.floor(i / 5) * straal / 5, yaw: 0, pitch: 0, grond: true, sluip: false } }; });
    g.r = new ServerRampen({ random: rnd, spelers: () => g.spelers.map(p => ({ ...p, pos: { ...p.pos } })), stuurBlokken(b) { if (b[0] === 2) fouten.push('blokken veranderd'); },   // 4 = de gewone controle
      stuurAlle: m => { if (m.t !== 'ramp') return; const t = JSON.stringify(m); g.bytes += t.length; if (/null/.test(t)) fouten.push(`null in ${t}`); log.push({ k: g.k, ...m.b }); }, log: t => { if (/tick:|mislukt|Error/.test(t)) fouten.push(t); } });
    g.r.nieuweWereld(map.laad());
    g.r.start('ketting');
    g.st = g.r.active.get('ketting').state;
    g.def = g.r.active.get('ketting').def.server;
    g.tik = (n, doe) => { for (let i = 0; i < n; i++) { g.k++; doe?.(g.k); const t0 = performance.now(); g.r.tick(); g.tijd.push(performance.now() - t0); controleer(g); } };
    g.redenen = () => log.filter(m => m.weg).map(m => m.weg[1]);
    return g;
  }
  function controleer(g) {
    const n = g.st.paren.flatMap(q => [q.a, q.b].filter(Boolean));
    if (new Set(n).size !== n.length) g.fouten.push('iemand zit aan twee kettingen');
    if (g.st.paren.some(q => q.a === q.b || (!q.b && !q.anker) || (q.b && q.anker))) g.fouten.push('raar paar');
  }
  const vast = g => g.st.paren.flatMap(q => [q.a, q.b].filter(Boolean)).length;

  for (const [n, paren, ankers] of [[2, 1, 0], [3, 1, 1], [20, 10, 0]]) {
    const g = spel(n);
    g.tik(300);
    const p = g.st.paren.filter(q => q.b).length, a = g.st.paren.filter(q => q.anker).length;
    check(`${n} spelers: ${paren} paren en ${ankers} anker`, p === paren && a === ankers && vast(g) === n && !g.fouten.length && !g.redenen().length, `${g.fouten.slice(0, 2).join(' ')}`);
    check(`${n}: ruim vooraf bekend`, g.log.filter(m => m.p).every(m => m.p.every(q => q[5] >= K.waarschuwing)));
  }
  {
    const g = spel(1); g.tik(15);
    check('alleen: geen anker', !g.st.paren.length && !g.log.some(m => m.p || m.a));
    g.tik(30);
    check('alleen: de ramp stopt meteen', !g.r.active.has('ketting') && !g.fouten.length, g.fouten.join(' '));
    const h = spel(3); h.tik(200);
    h.spelers.length = 1; h.tik(60);
    check('als enige over: ketting en anker weg, de ramp stopt', !h.r.active.has('ketting') && !h.st.paren.length && !h.fouten.length, h.fouten.join(' '));
  }
  {
    const g = spel(4); g.tik(200);
    const [q] = g.st.paren, [a, b] = [q.a, q.b];
    g.spelers = g.spelers.filter(p => p.id !== a);   // dood of weg uit de lobby
    g.tik(5);
    check('dood: de ketting breekt meteen', g.redenen().join() === `${REDEN.dood}` && !g.st.paren.some(x => x.a === b || x.b === b));
    g.tik(300);
    check('en het maatje krijgt een anker (oneven)', g.st.paren.some(x => x.a === b && x.anker));
    g.spelers.push({ id: 'nieuw', naam: 'N', levend: true, pos: { ...g.spelers[0].pos } });
    g.tik(300);
    check('komt er iemand bij, dan een echt maatje in plaats van het anker', g.st.paren.length === 2 && g.st.paren.every(x => x.b) && vast(g) === 4 && !g.fouten.length, g.fouten.join(' '));
  }
  {
    const g = spel(2); g.tik(200);
    g.spelers[1].weg = true; g.tik(3);
    check('verbinding weg: de ketting breekt', g.redenen().join() === `${REDEN.weg}`);
    g.tik(200);
    check('zolang hij weg is zit niemand vast (ook niet aan een anker)', vast(g) === 0 && g.r.active.has('ketting'));
    g.spelers[1].weg = false; g.tik(300);
    check('terug: weer aan elkaar', g.st.paren.length === 1 && g.st.paren[0].b !== '');
    g.spelers[0].pos.x += 25; g.tik(3);
    check('teleport: de ketting breekt', g.redenen().at(-1) === REDEN.teleport);
    g.spelers[0].pos.x -= 25; g.tik(300);
    check('daarna weer vast, zonder vast te lopen', g.st.paren.length === 1 && !g.fouten.length, g.fouten.join(' '));
  }
  {
    // Strak: na 3 s een schok voor wie niet terugloopt, na 8 s breken.
    const g = spel(2); g.tik(150);
    const [p, m] = g.spelers; let t0 = 0;
    g.tik(260, k => { const d = Math.min(K.lengte + 1.5, m.pos.x - p.pos.x + 0.2); if (g.redenen().length) return; if (Math.abs(d) >= K.lengte + 1.5) t0 ||= k; m.pos.x = p.pos.x + d; });
    const schok = g.log.filter(x => x.k), breek = g.log.find(x => x.weg);
    const schokken = g.log.filter(x => Array.isArray(x.k));
    check('strak: schokken voor allebei, dan breken na 8 s', schokken.length === 3 && schokken.every(x => x.k.length === 3) && breek?.weg[1] === REDEN.strak && schok.length > 0, `${schokken.length} schokken`);
  }
  {
    const g = spel(2); g.tik(200);
    const { wie, p, m } = { wie: 's0', p: g.spelers[0].pos, m: g.spelers[1].pos }, mag = x => g.def.itemMag(null, g.st, x);
    check('items: geen lanceerplatform, parel alleen binnen de ketting', typeof mag({ wie, soort: 'lanceer' }) === 'string' && mag({ wie, soort: 'parel' }) === true && mag({ wie, soort: 'parel', naar: [m.x + 5, m.y, m.z] }) === true
      && typeof mag({ wie, soort: 'parel', naar: [m.x + 14, m.y, m.z] }) === 'string' && mag({ wie: 'onbekend', soort: 'lanceer' }) === true && mag({ wie, soort: 'veerlaarzen' }) === true, `${p.x.toFixed(0)}`);
    const t = g.def.toestand(null, g.st);
    check('laatkomer: lengte en alle paren, gewone JSON', t.start === 1 && t.L === K.lengte && t.p.length === 1 && t.p[0][5] <= 0 && JSON.stringify(t) === JSON.stringify(JSON.parse(JSON.stringify(t))));
    g.r.eindfase(); g.tik(200);
    check('eindfase: de ketting krimpt naar 6', Math.abs(g.st.L - K.eindLengte) < 0.01 && g.log.some(x => x.L === K.eindLengte));
    for (const rommel of [null, 5, 'x', {}, { p: 1 }, []]) g.r.ontvang('s0', 'ketting', rommel);
    g.r.stop('ketting');
    check('stoppen ruimt alles op', !g.st.paren.length && !g.st.los.size && !g.st.stand.size && !g.fouten.length, g.fouten.join(' '));
  }
  for (const map of maps) {
    const g = spel(20, { map, straal: 0, zaad: 3 }), rnd = rndSeed(8);
    g.tik(2400, k => { for (const p of g.spelers) { p.pos.x += (rnd() - 0.5) * 0.4; p.pos.z += (rnd() - 0.5) * 0.4; if (k % 400 === 0 && rnd() < 0.1) p.weg = !p.weg; } });
    g.tijd.sort((a, b) => a - b);
    const p95 = g.tijd[Math.floor(g.tijd.length * 0.95)];
    const kwijt = g.spelers.filter(p => !p.weg && !g.st.los.has(p.id) && !g.st.paren.some(q => q.a === p.id || q.b === p.id)).length;
    check(`${map.id}: 20 spelers, 2 minuten, niemand vergeten`, !g.fouten.length && p95 < 1 && kwijt === 0, `p95 ${p95.toFixed(3)} ms, max ${g.tijd.at(-1).toFixed(1)} ms, ${(g.bytes / 120 / 1000).toFixed(2)} kB/s, ${vast(g)} vast ${g.fouten.slice(0, 2).join(' ')}`);
  }
  check('de testkaart heeft startplekken', spawns.length > 3);

  const path = require('path');
  const g = require('child_process').spawnSync(process.execPath, ['--import', path.join(__dirname, 'test/registreer.mjs'), path.join(__dirname, 'test/keten.mjs')], { encoding: 'utf8', timeout: 90000 });
  process.stdout.write(g.stdout);
  if (g.status !== 0) { console.log(`FOUT test/keten.mjs ${(g.stderr || '').slice(-800)}`); fout++; }
  console.log(fout ? `\n${fout} fout(en)` : '\nalles goed');
  process.exit(fout ? 1 : 0);
})();
