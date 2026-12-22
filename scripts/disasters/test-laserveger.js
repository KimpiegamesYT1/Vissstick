// Test de Laserveger: het server-deel op alle maps, en (test/laser.mjs) het browser-deel met een echte speler en vertraging.
//   node scripts/disasters/test-laserveger.js
// Bewijst: vegen ruim vooraf bekend en nooit twee tegelijk, eerst één lage en één hoge balk, elke verdieping met een speler
// staat in de lijst (met een grens), het snijden raakt alleen muren en blijft binnen de grens, ook na een heel potje lang met 20
// spelers en de hoogste intensiteit, en de server-tick blijft onder 1 ms (p95).
(async () => {
  const { LASER: L, BALK, veegLengte } = await import('../../web/disasters/js/rampen/server/laserveger.js');
  const { ServerRampen } = require('../../modules/disasters/rampen');
  const { testKaarten } = require('./test/kaart');
  let fout = 0;
  const check = (naam, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FOUT'} ${naam}${extra ? ` (${extra})` : ''}`); if (!ok) fout++; };
  const rndSeed = seed => {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  };

  function speel(map, { zaad = 1, aantal = 20, ticks = 3600, eind = 3200, u = 1 } = {}) {
    const rnd = rndSeed(zaad), rndP = rndSeed(zaad + 99), uit = { vegen: [], fouten: [], weg: 0, perKeer: 0, tijd: [], lagen: 0, bytes: 0 };
    let k = 0, st = null, w = null;
    const spelers = Array.from({ length: aantal }, (_, i) => ({ id: `s${i}`, naam: `S${i}`, levend: true, pos: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, grond: true, sluip: false } }));
    const r = new ServerRampen({ random: rnd, spelers: () => spelers, stuurBlokken() {}, log: t => { if (/tick:|mislukt|Error/.test(t)) uit.fouten.push(t); },
      stuurAlle: m => {
        if (m.t !== 'ramp') return;
        uit.bytes += JSON.stringify(m).length;
        if (m.b.v) uit.vegen.push({ k, v: m.b.v });
        if (m.b.l) uit.lagen = Math.max(uit.lagen, m.b.l.length);
      } });
    r.nieuweWereld(map.laad());
    w = r.world;
    const [MX, , MZ] = w.size, start = w.blocks.slice(), vast = w.info.map(b => !b.air && b.material?.vast);
    const zet = p => { for (let n = 0; n < 40; n++) { const x = Math.floor(rndP() * MX), z = Math.floor(rndP() * MZ), y = w.roof[z * MX + x]; if (y) { p.pos.x = x + 0.5; p.pos.z = z + 0.5; p.pos.y = y; return; } } };
    const spawns = map.laad().header.spawns;
    spelers.forEach((p, i) => { if (i % 2) zet(p); else [p.pos.x, p.pos.y, p.pos.z] = spawns[i % spawns.length]; });
    const change = w.applyChanges.bind(w);
    w.applyChanges = lijst => {
      for (const [x, y, z, b] of lijst) if (b === 0 && !vast[w.getBlock(x, y + 1, z)]) uit.fouten.push(`vloer weg op ${x},${y},${z}`);
      uit.perKeer = Math.max(uit.perKeer, lijst.length);
      return change(lijst);
    };
    r.start('laserveger');
    st = r.active.get('laserveger').state;
    if (u !== 1) st.u = u;
    for (k = 1; k <= ticks; k++) {
      if (k % 200 === 0) for (const p of spelers) if (rndP() < 0.3) zet(p);
      if (k === eind) r.eindfase();
      const t0 = performance.now(); r.tick(); uit.tijd.push(performance.now() - t0);
    }
    for (let i = 0; i < start.length; i++) if (start[i] !== w.blocks[i]) uit.weg++;
    uit.deel = uit.weg / start.reduce((a, b) => a + (b > 0), 0);
    uit.tijd.sort((a, b) => a - b); uit.p95 = uit.tijd[Math.floor(uit.tijd.length * 0.95)]; uit.max = uit.tijd[uit.tijd.length - 1];
    uit.gesneden = st.gesneden; uit.g = st.g;
    uit.laatkomer = r.active.get('laserveger').def.server.toestand(null, st);
    r.stop('laserveger');
    uit.over = st.werk.length + st.snij.length + st.vloer.size;
    return uit;
  }

  const { maps } = testKaarten();
  for (const map of maps) for (const [aantal, u] of [[1, 1], [20, 1.3]]) {
    const a = speel(map, { aantal, u }), n = `${map.id}, ${aantal} speler${aantal > 1 ? 's' : ''}`;
    let vroeg = Infinity, overlap = 0, eind = -1;
    for (const { k, v: [, as, , w, snel, tussen, soorten] } of a.vegen) {
      vroeg = Math.min(vroeg, w);
      if (k + w < eind) overlap++;
      eind = k + w + (soorten.length - 1) * tussen + veegLengte(a.g, as) / snel;
      if (soorten.length > 1 && soorten.every(x => x === soorten[0])) overlap++;
    }
    check(`${n}: vegen minstens 4 s vooraf, nooit door elkaar`, vroeg >= L.waarschuwing && !overlap && a.vegen.length >= 9, `${a.vegen.length} vegen, ${a.vegen.reduce((q, x) => q + x.v[6].length, 0)} balken in 3 minuten`);
    check(`${n}: eerst laag, dan hoog, en in de eindfase drie`, a.vegen[0].v[6].join() === `${BALK.laag}` && a.vegen[1].v[6].join() === `${BALK.hoog}` && a.vegen.at(-1).v[6].length === 3);
    check(`${n}: alleen stukken muur, binnen de grens`, !a.fouten.length && a.gesneden <= L.maxBlokken && a.deel < 0.02 && a.perKeer <= L.maxPerKeer + 1, `${a.weg} blokken = ${(a.deel * 100).toFixed(2)}%, hooguit ${a.perKeer} per keer ${a.fouten.slice(0, 2).join(' ')}`);
    check(`${n}: verdiepingen, opruimen, p95 < 1 ms`, a.lagen >= 1 && a.lagen <= L.maxLagen && a.over === 0 && a.p95 < 1, `${a.lagen} verdiepingen, p95 ${a.p95.toFixed(3)} ms, max ${a.max.toFixed(1)} ms, ${(a.bytes / 180 / 1000).toFixed(2)} kB/s`);
  }
  {
    const map = maps[0], a = speel(map, { zaad: 5, ticks: 900 }), b = speel(map, { zaad: 5, ticks: 900 });
    check('zelfde zaad, zelfde vegen', JSON.stringify(a.vegen) === JSON.stringify(b.vegen));
    check('toestand voor een laatkomer is gewone JSON', JSON.stringify(a.laatkomer) === JSON.stringify(JSON.parse(JSON.stringify(a.laatkomer))) && a.laatkomer.g.length === 6);
  }

  const path = require('path');
  const g = require('child_process').spawnSync(process.execPath, ['--import', path.join(__dirname, 'test/registreer.mjs'), path.join(__dirname, 'test/laser.mjs')], { encoding: 'utf8', timeout: 90000 });
  process.stdout.write(g.stdout);
  if (g.status !== 0) { console.log(`FOUT test/laser.mjs ${(g.stderr || '').slice(-800)}`); fout++; }
  console.log(fout ? `\n${fout} fout(en)` : '\nalles goed');
  process.exit(fout ? 1 : 0);
})();
