// Test van de geluidsengine (web/disasters/js/klank, docs/disasters/audio.md):
//   node scripts/disasters/test-klank.js
// - elk geluid uit de catalogus wordt uitgerekend en nagemeten: geldig, niet te hard of te zacht, geen gelijkspanning,
//   begint en eindigt zonder tik, lussen sluiten naadloos aan, hoorbaar op gewone speakers (niet alleen subbas);
// - de regie loopt mee met elke ramp (test/klank.mjs) en vraagt alleen bestaande geluiden met geldige getallen, en elke ramp
//   die geluid hoort te maken, maakt het ook.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');

let goed = 0; const fout = [];
const check = (naam, ok, uitleg = '') => { if (ok) goed++; else { fout.push(naam); console.log(`FOUT ${naam}: ${uitleg}`); } };

(async () => {
  const K = f => import(pathToFileURL(path.join(__dirname, '../../web/disasters/js/klank', f)).href);
  const [{ bouw }, { CATALOGUS, BREUK, RAMP_GELUIDEN, BASIS, SFEER }, { RECEPTEN }, { SR, lp }] = await Promise.all(['bouw.js', 'catalogus.js', 'recepten.js', 'dsp.js'].map(K));
  // De regie draait ernaast in een eigen proces, terwijl hier de geluiden nagemeten worden.
  const regie = new Promise(ok => {
    const p = spawn(process.execPath, ['--import', './registreer.mjs', 'klank.mjs'], { cwd: path.join(__dirname, 'test') }), r = { stdout: '', stderr: '' };
    p.stdout.on('data', d => { r.stdout += d; }); p.stderr.on('data', d => { r.stderr += d; });
    p.on('close', () => ok(r)); p.on('error', e => { r.stderr += e; ok(r); });
  });
  check('catalogus = recepten', Object.keys(CATALOGUS).sort().join() === Object.keys(RECEPTEN).sort().join(), 'niet dezelfde namen');
  for (const n of [...Object.values(BREUK), ...Object.values(RAMP_GELUIDEN).flat(), ...BASIS, ...Object.values(SFEER).flatMap(s => [...s.lus, ...s.los].map(l => l[0]))]) check(`${n} bestaat`, CATALOGUS[n]);

  for (const [naam, c] of Object.entries(CATALOGUS)) for (let v = 0; v < c.n; v++) {
    const id = `${naam} ${v}`, k = bouw(naam, v);
    check(`${id}: kanalen`, k.length === (c.vlak && naam !== 'sirene' || naam.startsWith('galm_') ? 2 : 1), k.length);
    if (naam.startsWith('galm_')) { check(`${id}: geldig`, k.every(x => x.every(Number.isFinite))); continue; }
    for (const x of k) {
      let piek = 0, som = 0, e = 0, sprong = 0, geldig = true;
      for (let i = 0; i < x.length; i++) {
        const a = Math.abs(x[i]); if (!(a < 9)) geldig = false;
        if (a > piek) piek = a; som += x[i]; e += a * a; if (i) sprong = Math.max(sprong, Math.abs(x[i] - x[i - 1]));
      }
      check(`${id}: geldig`, geldig); check(`${id}: piek`, piek > 0.2 && piek <= 0.96, piek);
      check(`${id}: gelijkspanning`, Math.abs(som / x.length) < 0.01, som / x.length);
      if (c.lus) check(`${id}: naad`, Math.abs(x[0] - x[x.length - 1]) <= sprong, `${Math.abs(x[0] - x[x.length - 1])} > ${sprong}`);
      else check(`${id}: begin en eind stil`, Math.abs(x[0]) < 0.12 && Math.abs(x[x.length - 1]) < 0.02, `${x[0]} … ${x[x.length - 1]}`);
      const laag = lp(lp(x.slice(), 60), 60); let l = 0; for (const s of laag) l += s * s;
      check(`${id}: niet alleen subbas`, l / e < 0.5, `${Math.round(l / e * 100)}% onder 60 Hz`);
    }
    check(`${id}: lengte`, k[0].length / SR > 0.2 && k[0].length / SR < (naam === 'disco' ? 33 : 18));
  }
  const a = bouw('zombie', 1), b = bouw('zombie', 1);
  check('herhaalbaar', a[0].every((s, i) => s === b[0][i]));

  for (const f of fs.readdirSync(path.join(__dirname, '../../web/disasters/maps')).filter(f => f.endsWith('.vdm'))) check(`map ${f} heeft een sfeer`, SFEER[f.slice(0, -4)]);

  // Muziek: bestanden, lengte (laatste granule van de .ogg), keuze en rondlopen met nep-audio.
  const { TRACKS, ENG, kiesTrack, Muziek } = await import('../../web/disasters/js/muziek.js');
  for (const [naam, t] of Object.entries(TRACKS)) {
    const b = fs.readFileSync(path.join(__dirname, `../../web/disasters/audio/muziek_${naam}.ogg`)), sec = Number(b.readBigInt64LE(b.lastIndexOf('OggS') + 6)) / b.readUInt32LE(b.indexOf('vorbis') + 11);
    check(`muziek ${naam}: lengte`, Math.abs(sec - t.sec) < 0.1, sec);
  }
  const kiest = (o, naam) => check(`muziek ${JSON.stringify(o.fase)} ${[...(o.actief || [])]}`, kiesTrack(o).naam === naam, kiesTrack(o).naam);
  kiest({ fase: 'stemmen' }, 'lobby'); kiest({ fase: 'spel', actief: new Set() }, 'rust'); kiest({ fase: 'spel', actief: new Set(['disco', 'zombies']) }, null);
  for (const id of ENG) { check(`${id} bestaat`, RAMP_GELUIDEN[id]); kiest({ fase: 'spel', actief: new Set([id]) }, 'eng'); }
  kiest({ fase: 'uitslag', gewonnen: true }, 'winst'); kiest({ fase: 'uitslag' }, null);
  check('muziek zachter bij een ramp', kiesTrack({ fase: 'spel', actief: new Set(['tornado']) }).zacht < 1);
  {
    globalThis.Audio = class { paused = true; currentTime = 0; set src(_) { this.currentTime = 0; this.ended = false; } load() {} pause() { this.paused = true; } play() { this.paused = false; return Promise.resolve(); } };
    const param = () => ({ value: 0, cancelScheduledValues() {}, setTargetAtTime(v) { this.value = v; } });
    const ctx = { currentTime: 0, createGain: () => ({ gain: param(), connect() {} }), createMediaElementSource: () => ({ connect: n => n }) };
    let wil = { naam: 'lobby', zacht: 1 };
    const motor = { ctx, actief: true, uit: {} }, m = new Muziek(motor, 0.5, { kies: () => wil }); m.start(); clearInterval(m.klok); m.tik();
    const een = m.nu; check('muziek speelt', !een.el.paused && Math.abs(een.gain.gain.value - 0.3) < 1e-6, een.gain.gain.value);
    een.el.currentTime = 39; m.tik(); check('muziek loopt rond', m.nu !== een && m.nu.naam === 'lobby' && een.gain.gain.value > 0);
    een.el.ended = true; m.tik(); check('oud deck vrij', een.naam === null);
    wil = { naam: null, zacht: 1 }; const twee = m.decks.find(d => d.naam); m.tik(); check('muziek zakt weg', twee.gain.gain.value === 0);
    wil = { naam: 'rust', zacht: 1 }; m.tik(); motor.actief = false; m.tik(); check('pauze als het tabblad weg is', m.decks.every(d => d.el.paused));
    motor.actief = true; m.tik(); check('en weer verder', !m.nu.el.paused);
  }

  // Donder mag niet fluiten: in geen enkel stukje van 0,1 s een smalle toon boven 1 kHz die ver boven de ruis eromheen
  // uitsteekt (met kanaalpunten op vaste afstanden was dat ruim 600x, als ruis blijft het onder de 80).
  for (const v of [0, 1, 2, 3]) {
    const x = bouw('donder_dichtbij', v)[0], N = 4800; let top = 0;
    for (let b = 0; b < 8; b++) {
      const e = [];
      for (let f = 1000; f < 4000; f += 10) { const c = 2 * Math.cos(2 * Math.PI * f / SR); let p = 0, q = 0; for (let i = 0; i < N; i++) { const n = x[9600 + b * N + i] * Math.sin(Math.PI * i / N) ** 2 + c * p - q; q = p; p = n; } e.push(p * p + q * q - c * p * q); }
      for (let i = 16; i < e.length - 16; i++) top = Math.max(top, e[i] / e.slice(i - 16, i + 17).sort((a, b) => a - b)[16]);
    }
    check(`donder_dichtbij ${v}: fluit niet`, top < 120, top.toFixed(1));
  }

  // Elke ui_-naam die ergens in het spel gevraagd wordt, bestaat.
  const web = path.join(__dirname, '../../web'), lees = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(f => (f.isDirectory() ? lees(path.join(d, f.name)) : f.name.endsWith('.js') ? [path.join(d, f.name)] : []));
  for (const f of [...lees(path.join(web, 'disasters/js')), path.join(web, 'disasters.html')]) for (const [, n] of fs.readFileSync(f, 'utf8').matchAll(/'((?:ui|item)_[a-z]+)'/g)) check(`${path.basename(f)}: ${n}`, CATALOGUS[n]);

  const r = await regie;
  let uit; try { uit = JSON.parse(r.stdout.trim().split('\n').pop()); } catch { /* hieronder gemeld */ }
  check('regie draait', uit, r.stderr.slice(0, 2000));
  if (uit) {
    check('regie zonder fouten', !uit.fouten.length, uit.fouten.slice(0, 12).join('\n  '));
    // Zonder ander geluid dan de wind: rampen die over regels, zwaartekracht of een andere speler gaan.
    const VERWACHT = { bliksem: 'donder_dichtbij', meteoren: 'meteoorinslag', tntregen: 'explosie', aambeeldregen: 'aambeeld', atoombom: 'sirene', zuurregen: 'regen',
      overstroming: 'vloed', vloerlava: 'lava', zonnevlam: 'vlamstoot', tornado: 'tornado', earthquake: 'beving', zinkgat: 'grondschuif', laserveger: 'laser',
      draken: 'draakbrul', withers: 'witherkreun', zombies: 'zombie', vleermuizen: 'vleermuis', stormloop: 'hoeven', blackout: 'stroomuitval', weerwolf: 'weerwolfhuil', gravityshift: 'verplaats', disco: 'disco' };
    for (const [id, naam] of Object.entries(VERWACHT)) check(`${id} → ${naam}`, uit.rampen[id]?.[naam] > 0, JSON.stringify(uit.rampen[id]));
    const S = uit.situaties, hoort = (sit, ...n) => { for (const k of n) check(`${sit}: ${k}`, S[sit]?.[k], JSON.stringify(S[sit])); };
    for (const [map, s] of Object.entries(SFEER)) hoort(`map ${map}`, ...[...s.lus, ...s.los].filter(l => l[0] !== 'staalkraak' && !(l[2] > 30)).map(l => l[0]));
    const gem = l => l?.length ? l.reduce((a, b) => a + b, 0) / l.length : 0;
    check('andere spelers: stappen', S.lopen.stappen?.length > 8, S.lopen.stappen?.length); check('sluipen bijna stil', S.sluipen.stappen?.length && Math.min(...S.sluipen.stappen) < gem(S.lopen.stappen) / 4, `${gem(S.sluipen.stappen)} ${gem(S.lopen.stappen)}`);
    hoort('blokken', 'blokdreun'); check('één keer rakelings', S.rakelings.scheer === 1, S.rakelings.scheer); hoort('explosie in water', 'waterzuil', 'explosie_water');
    hoort('tornado met brand', 'vuurstorm'); hoort('overstroming met brand', 'stoom'); hoort('black-out met zombies', 'zombie'); check('regen op het dak', Object.keys(S['regen op het dak']).some(k => k.startsWith('dak_')), JSON.stringify(S['regen op het dak']));
    if (process.argv.includes('-v')) for (const id in S) console.log(id.padEnd(24), Object.entries(S[id]).map(([k, n]) => `${k}:${Array.isArray(n) ? n.length : n}`).join(' '));
    if (process.argv.includes('-v')) for (const id in uit.rampen) console.log(id.padEnd(15), Object.entries(uit.rampen[id]).map(([k, n]) => `${k}:${n}`).join(' '));
  }
  console.log(fout.length ? `${fout.length} fout, ${goed} goed` : `alles ok (${goed} controles)`);
  process.exit(fout.length ? 1 : 0);
})();
