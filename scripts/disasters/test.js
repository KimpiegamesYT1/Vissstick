// Testsuite van Disasters: één commando, vindt bugs na elke wijziging.
//   node scripts/disasters/test.js                    snelle run (±1 minuut): alles hieronder behalve --browser
//   node scripts/disasters/test.js --browser          ook de test met twee echte browsers (Playwright, traag)
//   node scripts/disasters/test.js --alleen zombies   alleen de onderdelen van die ramp (of: lobby, syntaxis, structuur,
//                                                     server, lokaal, online, combi, zonder-three, browser); meerdere mag
//   node scripts/disasters/test.js --lijst            laat alle onderdelen zien en doet niets
// Opties: --seconden N (gesimuleerde tijd per ramp, standaard 15), --parallel N (aantal processen, standaard de helft van
//         de cores, hooguit 8), -v (ook de geslaagde controles tonen).
// Exitcode 1 bij een fout (en 2 bij een verkeerd gebruik).
//
// Wat er getest wordt (elke ramp met een bestand in web/disasters/js/rampen/ of rampen/server/ doet vanzelf mee):
//  - bestaand: alle scripts/disasters/test-*.js behalve test-ramp.js (lobby, rampen, markers, en wat erbij komt);
//  - syntaxis: node --check op elke .js in web/disasters/js, modules/disasters en scripts/disasters;
//  - zonder-three: elk server-deel laadt zonder Three.js (ook indirect niet), heeft id en maakServer, en laadt ook in gewoon
//    Node zoals de server het doet (laadServerDelen);
//  - structuur: browser-deel en server-deel horen bij elkaar (`server:`), id = bestandsnaam, elke ramp staat in disasters.html;
//  - server <id>: test-ramp.js (server-deel op de echte map: geen fouten, nep-browser en laatkomer = server, p95 < 1 ms);
//  - lokaal <id>: het browser-deel in Node, oefenmodus (DisasterManager 'lokaal') met de echte Hud, Effecten, Wezens, Vuur,
//    Slaan, Player en VoxelWorld op een nep-DOM (zie test/nep.mjs; de loader in test/loader.mjs vertaalt /vendor/three/…
//    en /disasters/js/… naar bestanden), een wandelende speler, starten/stoppen en opruimen;
//  - online <id>: ServerRampen + twee nep-browsers (modus 'online') en een laatkomer, gekoppeld via dezelfde berichten als op
//    het net: berichten zijn JSON, ontvang/toestand werken, de browser verandert nooit zelf blokken ("ctx.change online
//    genegeerd"), alle wereld(en) = server, rommelberichten van een browser laten de server niet vallen;
//  - combi: groepen rampen tegelijk, en alle rampen tegelijk, lokaal en online;
//  - browser (alleen met --browser, 2 à 4 minuten; --alleen browser <id…> voor een paar rampen; GROEP=n = n rampen tegelijk):
//    devserver op een vrije poort + twee Chromium-pagina's (?online&gast=A / B), wachten op fase 'spel' en de wereld, dan
//    rampen starten via window.__disasters.rampen.start (4 tegelijk): geen pageerror/console.error, beide pagina's zien
//    dezelfde actieve rampen en na het stoppen dezelfde blokken; eigen server en browser worden altijd opgeruimd
//    (zie test/browser.cjs).
// Tests met een tijdseis (server <id>, test-*.js) draaien in een tweede fase met weinig tegelijk; een gemiste tijdseis (p95)
// wordt tot twee keer alleen opnieuw geprobeerd (andere processen op de machine, zoals een browsertest van iemand anders,
// maken de tijd onbetrouwbaar) en dan met een melding getoond.
// Tests die falen omdat een ramp nog onder handen is (browser-deel zonder `server:`, vuur dat ontbreekt) zijn echte
// meldingen van dat moment: de suite zoekt de rampen elke keer opnieuw.

const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const REPO = path.join(__dirname, '../..');
const TEST = path.join(__dirname, 'test');
const JS = path.join(REPO, 'web/disasters/js');

// ---------- Opties ----------
const args = process.argv.slice(2);
const opt = { alleen: [], browser: false, lijst: false, sec: 15, parallel: Math.max(2, Math.min(8, Math.floor(os.cpus().length / 2))), v: false };
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--alleen') { while (args[i + 1] && !args[i + 1].startsWith('-')) opt.alleen.push(args[++i]); }
  else if (a === '--browser') opt.browser = true;
  else if (a === '--lijst') opt.lijst = true;
  else if (a === '--seconden') opt.sec = Number(args[++i]);
  else if (a === '--parallel') opt.parallel = Math.max(1, Number(args[++i]));
  else if (a === '-v') opt.v = true;
  else if (a === '-h' || a === '--help') { console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(0, 9).map(l => l.replace(/^\/\/ ?/, '')).join('\n')); process.exit(0); }
  else { console.error(`onbekende optie: ${a} (zie bovenaan test.js)`); process.exit(2); }
}
if (!(opt.sec > 0)) { console.error('--seconden moet een getal > 0 zijn'); process.exit(2); }

const tty = process.stdout.isTTY;
const kleur = (c, t) => (tty ? `\x1b[${c}m${t}\x1b[0m` : t);
const groen = t => kleur(32, t), rood = t => kleur(31, t), grijs = t => kleur(90, t), vet = t => kleur(1, t);

// ---------- Onderdelen ----------
const LOADER = path.join(TEST, 'registreer.mjs');
const node = (...a) => [process.execPath, ...a];
const lijstIds = dir => (fs.existsSync(dir) ? fs.readdirSync(dir).filter(n => n.endsWith('.js')).map(n => n.slice(0, -3)).sort() : []);
const serverIds = lijstIds(path.join(JS, 'rampen/server'));
const rampIds = lijstIds(path.join(JS, 'rampen'));

const jobs = [];
const job = (naam, soort, tags, rest) => jobs.push({ naam, soort, tags: [soort, ...tags], ...rest });

// Browser-delen: eerst (de zwaarste), dan de rest.
job('combi lokaal', 'combi', ['lokaal'], { cmd: node('--import', LOADER, path.join(TEST, 'lokaal.mjs'), 'combi', String(opt.sec)), json: true, timeout: 180000 });
job('combi online', 'combi', ['online'], { cmd: node('--import', LOADER, path.join(TEST, 'online.mjs'), 'combi', String(opt.sec)), json: true, timeout: 180000 });
for (const id of rampIds) job(`lokaal ${id}`, 'lokaal', [id], { cmd: node('--import', LOADER, path.join(TEST, 'lokaal.mjs'), id, String(opt.sec)), json: true });
for (const id of serverIds) job(`online ${id}`, 'online', [id], { cmd: node('--import', LOADER, path.join(TEST, 'online.mjs'), id, String(opt.sec)), json: true });
for (const id of serverIds) job(`server ${id}`, 'server', [id], { cmd: node(path.join(__dirname, 'test-ramp.js'), id, String(opt.sec), '4'), timing: true, gevoelig: true });
job('structuur', 'structuur', [], { cmd: node('--import', LOADER, path.join(TEST, 'structuur.mjs')), json: true });
job('zonder-three', 'zonder-three', ['server'], { cmd: node('--import', LOADER, path.join(TEST, 'zonderthree.mjs')), env: { BLOKKEER_THREE: '1' }, json: true, ook: plainServerDelen });
job('syntaxis', 'syntaxis', [], { run: syntaxis });
for (const f of fs.readdirSync(__dirname).filter(n => /^test-.*\.js$/.test(n) && n !== 'test-ramp.js').sort()) {
  const n = f.slice(5, -3);
  job(`bestaand ${n}`, 'bestaand', [n, f.slice(0, -3)], { cmd: node(path.join(__dirname, f)), timing: true, gevoelig: true });
}
if (opt.browser || opt.alleen.includes('browser')) {
  const ids = opt.alleen.filter(a => serverIds.includes(a));
  job('browser (twee Chromium-pagina\'s)', 'browser', [], { cmd: node(path.join(TEST, 'browser.cjs'), ...ids), json: true, timeout: 600000, eerst: true });
}

// ---------- Eigen onderdelen (zonder kind-proces) ----------
// Server-delen laden zoals de server: gewone Node, require, zonder loader (laadServerDelen slaat kapotte bestanden over).
function plainServerDelen() {
  const meldingen = [];
  const { laadServerDelen } = require('../../modules/disasters/rampen');
  const delen = laadServerDelen(m => meldingen.push(m));
  const checks = [];
  checks.push(['laadServerDelen (gewone Node, zoals de server) laadt alle bestanden', !meldingen.length && delen.length === serverIds.length, meldingen.join(' | ') || `${delen.length} van ${serverIds.length} geladen`]);
  return checks;
}

// node --check op elke .js (parallel); zie de lijst bovenaan.
async function syntaxis() {
  const bestanden = [];
  const loop = (dir, filter = () => true) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) loop(p, filter);
      else if (/\.(js|mjs|cjs)$/.test(e.name) && filter(p)) bestanden.push(p);
    }
  };
  loop(path.join(REPO, 'web/disasters/js'));
  loop(path.join(REPO, 'modules/disasters'));
  loop(path.join(REPO, 'scripts/disasters'));
  const fouten = [];
  let i = 0;
  const werker = async () => {
    while (i < bestanden.length) {
      const f = bestanden[i++];
      const r = await draai(node('--check', f), {}, 30000);
      if (r.code !== 0) fouten.push([path.relative(REPO, f), (r.uit.split('\n').find(l => /Error/.test(l)) || r.uit).trim() + '\n' + r.uit.split('\n').slice(0, 4).join('\n')]);
    }
  };
  await Promise.all(Array.from({ length: opt.parallel }, werker));
  return { checks: fouten.length ? fouten.map(([f, u]) => [`${f}: syntaxis`, false, u]) : [['syntaxis', true, '']], info: `${bestanden.length} bestanden` };
}

// ---------- Draaien ----------
function draai(cmd, env = {}, timeout = 120000) {
  return new Promise(resolve => {
    const t0 = Date.now();
    const p = spawn(cmd[0], cmd.slice(1), { cwd: REPO, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let uit = '';
    let afgebroken = false;
    const timer = setTimeout(() => { afgebroken = true; p.kill('SIGKILL'); }, timeout);
    p.stdout.on('data', d => { uit += d; });
    p.stderr.on('data', d => { uit += d; });
    p.on('close', code => { clearTimeout(timer); resolve({ code, uit, ms: Date.now() - t0, afgebroken }); });
    p.on('error', e => { clearTimeout(timer); resolve({ code: 1, uit: String(e), ms: Date.now() - t0 }); });
  });
}

// Resultaat van een onderdeel: { ok, skip?, info, checks: [[naam, ok, uitleg]], ms, uit }
async function voerUit(j) {
  const t0 = Date.now();
  let res;
  if (j.run) {
    try { res = await j.run(); } catch (e) { res = { checks: [['uitvoeren', false, e.stack]] }; }
    res.ms = Date.now() - t0;
  } else {
    const r = await draai(j.cmd, j.env, j.timeout);
    res = { ms: r.ms, uit: r.uit, checks: [] };
    if (r.afgebroken) res.checks.push(['binnen de tijd klaar', false, `afgebroken na ${(r.ms / 1000).toFixed(0)} s\n${r.uit.slice(-600)}`]);
    else if (j.json) {
      const regel = r.uit.split('\n').reverse().find(l => l.startsWith('{'));
      let o = null;
      try { o = JSON.parse(regel); } catch { /* hieronder */ }
      if (!o) res.checks.push(['proces gaf een resultaat', false, `exit ${r.code}\n${r.uit.slice(-1500)}`]);
      else { res.checks.push(...(o.checks || [])); res.info = o.info; res.skip = o.skip; }
    } else {
      // Script met exitcode: de laatste regels zijn de uitleg. Bij een mislukte test-ramp: alle regels met FOUT.
      const regels = r.uit.trim().split('\n');
      res.info = j.timing ? (regels.find(l => /servertick/.test(l)) || '').trim().replace(/^servertick /, 'tick ') : (regels.at(-1) || '').trim();
      const fouten = regels.filter(l => /\bFOUT\b/.test(l));
      res.checks.push([j.naam, r.code === 0, fouten.length ? fouten.join('\n') : regels.slice(-12).join('\n')]);
      res.timingFout = r.code !== 0 && (j.timing ? fouten.length > 0 && fouten.every(l => /p95/.test(l)) : /\bp9\d\b/.test(r.uit));
    }
    if (j.ook && !res.skip) res.checks.push(...j.ook());
  }
  res.ok = res.checks.every(c => c[1]);
  return res;
}

function melding(j, r) {
  const naam = j.naam.padEnd(34);
  const tijd = `${(r.ms / 1000).toFixed(1)} s`.padStart(7);
  const status = r.skip ? grijs('--  ') : r.ok ? groen('ok  ') : rood('FOUT');
  const info = r.skip ? r.skip : r.info || '';
  let t = `${status} ${naam}${tijd}  ${grijs(info)}`;
  if (!r.ok) {
    const slecht = r.checks.filter(c => !c[1]);
    for (const [n, , u] of slecht.slice(0, 6)) {
      t += `\n       ${rood('x')} ${n}`;
      if (u) t += '\n' + String(u).split('\n').slice(0, 12).map(l => `           ${l.slice(0, 220)}`).join('\n');
    }
    if (slecht.length > 6) t += `\n       … en nog ${slecht.length - 6} mislukte controles`;
  } else if (opt.v) {
    for (const [n] of r.checks) t += `\n       ${groen('ok')} ${n}`;
  }
  return t;
}

async function main() {
  let gekozen = jobs;
  if (opt.alleen.length) {
    gekozen = jobs.filter(j => opt.alleen.some(a => j.tags.includes(a) || j.naam.includes(a)));
    if (!gekozen.length) {
      console.error(`geen onderdeel gevonden voor: ${opt.alleen.join(' ')}\nonderdelen: ${[...new Set(jobs.flatMap(j => j.tags))].sort().join(', ')}`);
      process.exit(2);
    }
  }
  if (opt.lijst) { for (const j of gekozen) console.log(`${j.naam.padEnd(36)} [${j.tags.join(', ')}]`); return 0; }

  const t0 = Date.now();
  console.log(vet(`Disasters testsuite: ${gekozen.length} onderdelen, ${opt.parallel} tegelijk, ${opt.sec} s per ramp${opt.browser ? ', met browser' : ''}`));
  console.log(grijs(`${rampIds.length} browser-delen, ${serverIds.length} server-delen gevonden\n`));
  const resultaten = new Map();
  // Fase 1: alles wat niet op de klok let, zo parallel mogelijk. Fase 2: de tests met een tijdseis (p95 < 1 ms: test-ramp.js,
  // test-zombies.js …) met weinig tegelijk, zodat ze elkaar niet storen. Faalt daar alleen een tijdseis, dan nog twee keer alleen.
  const groep = async (lijst, parallel) => {
    let volgende = 0;
    const werker = async () => {
      while (volgende < lijst.length) {
        const j = lijst[volgende++];
        const r = await voerUit(j);
        resultaten.set(j, r);
        if (!r.timingFout) console.log(melding(j, r));   // tijdfouten: eerst nog eens proberen
      }
    };
    await Promise.all(Array.from({ length: Math.min(parallel, lijst.length) }, werker));
  };
  await groep([...gekozen.filter(j => j.eerst), ...gekozen.filter(j => !j.eerst && !j.gevoelig)], opt.parallel);
  await groep(gekozen.filter(j => j.gevoelig), Math.min(opt.parallel, 3));
  for (const [j, r] of [...resultaten]) {
    if (!r.timingFout) continue;
    let r2 = r, poging = 1;
    while (r2.timingFout && poging < 3) { await new Promise(res => setTimeout(res, 1500)); r2 = await voerUit(j); poging++; }
    if (r2.ok) r2.info = `${r2.info}  (tijdseis pas gehaald bij poging ${poging}; eerst: ${(r.info || 'te traag').replace(/^tick /, '')})`;
    resultaten.set(j, r2);
    console.log(melding(j, r2));
  }

  // ---------- Samenvatting ----------
  console.log('\n' + vet('Samenvatting'));
  const soorten = [...new Set(gekozen.map(j => j.soort))];
  let fout = 0, goed = 0, over = 0;
  for (const s of soorten) {
    const js = gekozen.filter(j => j.soort === s);
    const rs = js.map(j => resultaten.get(j));
    const slecht = js.filter((j, i) => !rs[i].ok);
    const sk = rs.filter(r => r.skip).length;
    goed += rs.filter(r => r.ok && !r.skip).length; fout += slecht.length; over += sk;
    const controles = rs.reduce((n, r) => n + r.checks.length, 0);
    console.log(`  ${(slecht.length ? rood('FOUT') : groen('ok  '))} ${s.padEnd(14)} ${String(js.length - sk).padStart(3)} onderdelen, ${String(controles).padStart(4)} controles${slecht.length ? `, mislukt: ${slecht.map(j => j.naam).join(', ')}` : ''}`);
  }
  const totaal = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`\n${fout ? rood(`${fout} van ${goed + fout} onderdelen mislukt`) : groen(`alles ok (${goed} onderdelen${over ? `, ${over} overgeslagen` : ''})`)} in ${totaal} s`);
  return fout ? 1 : 0;
}

main().then(c => process.exit(c), e => { console.error(e); process.exit(1); });
