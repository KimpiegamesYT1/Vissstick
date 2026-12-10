// Kind-proces van test.js --browser: twee echte Chromium-pagina's tegen de devserver (iedereen beheerder, korte timers).
//   node scripts/disasters/test/browser.cjs [ramp-id ...]       zonder id's: alle rampen met een server-deel
// 1. Start scripts/disasters/devserver.js op een vrije poort en wacht op 'ready'.
// 2. Opent /disasters?online&gast=A en &gast=B (Playwright, Chromium met swiftshader) en wacht tot de fase 'spel' is en de
//    wereld er staat (laden duurt hier ruim 15 s).
// 3. Start rampen met window.__disasters.rampen.start(id), een paar tegelijk, en controleert: beide pagina's zien dezelfde
//    actieve rampen, er is geen pageerror, geen console.error en geen waarschuwing "ctx.change online genegeerd", en na het
//    stoppen hebben beide pagina's dezelfde blokken (vingerafdruk van alle blokken).
// 4. Ruimt altijd op: eigen server en eigen browser (niemand anders).
// Schrijft één regel JSON: { checks: [[naam, ok, uitleg]], info }.

const path = require('path');
const os = require('os');
const fs = require('fs');
const net = require('net');
const { spawn, spawnSync } = require('child_process');

const REPO = path.join(__dirname, '../../..');
const PLAYWRIGHT = path.join(os.homedir(), '.npm/_npx/e41f203b7505f1fb/node_modules/playwright');
const CHROMIUM = '/usr/bin/chromium-browser';
const GROEP = Number(process.env.GROEP) || 4;   // rampen tegelijk (GROEP=1 om één voor één te testen)
const KIJKTIJD = 4000;           // ms dat een groep mag draaien voor de controle
const checks = [];
const check = (naam, ok, uitleg = '') => checks.push([naam, !!ok, ok ? '' : String(uitleg)]);
const slaap = ms => new Promise(r => setTimeout(r, ms));
const klaarMet = [];
const T0 = Date.now();
const sec = () => `${((Date.now() - T0) / 1000).toFixed(0)} s`;
const MERK = `${process.pid}-${Date.now()}`;
const pids = [];            // onze eigen processen (voor de controle dat alles weg is)             // opruimfuncties

function eind(info = '') {
  console.log(JSON.stringify({ checks, info }));
  process.exit(0);
}
async function opruimen() { for (const f of klaarMet.splice(0).reverse()) { try { await f(); } catch { /* al weg */ } } }
// Wat er ook gebeurt: onze eigen processen gaan mee.
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { await opruimen(); process.exit(130); });
process.on('exit', () => { for (const f of klaarMet) { try { f.sync?.(); } catch { /* */ } } });

const vrijePoort = () => new Promise((res, rej) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); s.on('error', rej); });

async function main() {
  let playwright;
  try { playwright = require(PLAYWRIGHT); } catch (e) { try { playwright = require('playwright'); } catch { /* hieronder */ } }
  if (!playwright) return check('Playwright gevonden', false, `${PLAYWRIGHT} ontbreekt (npx playwright installeren)`);
  if (!fs.existsSync(CHROMIUM)) return check('Chromium gevonden', false, `${CHROMIUM} ontbreekt`);

  // De rampen met een server-deel (of de gevraagde).
  const serverDir = path.join(REPO, 'web/disasters/js/rampen/server');
  let ids = process.argv.slice(2);
  if (!ids.length) ids = fs.readdirSync(serverDir).filter(n => n.endsWith('.js')).map(n => n.slice(0, -3)).sort();

  // ---------- Server ----------
  const poort = await vrijePoort();
  const server = spawn(process.execPath, [path.join(REPO, 'scripts/disasters/devserver.js')], { cwd: REPO, env: { ...process.env, PORT: String(poort), GOLVEN: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
  pids.push(server.pid);
  const stop = () => { if (server.exitCode === null && !server.killed) server.kill('SIGTERM'); };
  const opruimServer = async () => { stop(); await Promise.race([new Promise(r => server.once('close', r)), slaap(3000)]); if (server.exitCode === null) server.kill('SIGKILL'); };
  opruimServer.sync = stop;
  klaarMet.push(opruimServer);
  let serverUit = '';
  server.stdout.on('data', d => { serverUit += d; });
  server.stderr.on('data', d => { serverUit += d; });
  const gestart = await Promise.race([
    new Promise(r => { const t = setInterval(() => { if (/ready/.test(serverUit)) { clearInterval(t); r(true); } }, 100); server.once('close', () => { clearInterval(t); r(false); }); }),
    slaap(30000).then(() => false),
  ]);
  check('devserver start', gestart, serverUit.slice(-800));
  if (!gestart) return;

  // ---------- Browser ----------
  // MERK: een eigen, onbekende schakelaar op de opdrachtregel, zodat we onze eigen Chromium-processen terugvinden (en niemand anders).
  const browser = await playwright.chromium.launch({ executablePath: CHROMIUM, headless: true, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', `--disasters-test=${MERK}`] });
  klaarMet.push(() => browser.close());
  const fouten = [];   // pageerror / console.error / waarschuwingen van de rampen
  const paginas = {};
  for (const naam of ['A', 'B']) {
    const ctx = await browser.newContext({ viewport: { width: 480, height: 270 } });
    const p = await ctx.newPage();
    p.on('pageerror', e => fouten.push(`${naam}: pageerror: ${e.stack || e.message}`));
    p.on('console', m => {
      const t = m.text();
      if (m.type() === 'error' && !/Failed to load resource|favicon|GPU stall|WebGL/i.test(t)) fouten.push(`${naam}: console.error: ${t.slice(0, 300)}`);
      else if (m.type() === 'warning' && /genegeerd|ctx\.change/.test(t)) fouten.push(`${naam}: ${t.slice(0, 300)}`);
    });
    paginas[naam] = p;
  }
  const url = n => `http://127.0.0.1:${poort}/disasters?online&gast=${n}`;
  await Promise.all(Object.entries(paginas).map(([n, p]) => p.goto(url(n), { waitUntil: 'domcontentloaded', timeout: 60000 })));
  const klaar = () => !!(window.__net?.toestand?.fase === 'spel' && window.__disasters?.world && window.__disasters?.rampen);
  try { await Promise.all(Object.values(paginas).map(p => p.waitForFunction(klaar, null, { timeout: 240000, polling: 500 }))); }
  catch (e) {
    const fase = await Promise.all(Object.values(paginas).map(p => p.evaluate(() => window.__net?.toestand?.fase + ' / wereld ' + !!window.__disasters?.world).catch(() => '?')));
    check('beide pagina\'s in de fase spel met een wereld', false, `${e.message.split('\n')[0]} (${fase.join(', ')})`);
    return check('geen pagina-fouten tijdens het laden', !fouten.length, fouten.slice(0, 5).join('\n'));
  }
  check('beide pagina\'s in de fase spel met een wereld', true);
  const geladen = sec();

  // ---------- Rampen ----------
  const lees = p => p.evaluate(() => [...window.__disasters.rampen.active.keys()].sort());
  const hash = p => p.evaluate(() => { const b = window.__disasters.world.blocks; let h = 0x811c9dc5; for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 16777619); return h >>> 0; });
  const wachtOp = async (fn, ms = 15000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return true; if (Date.now() - t0 > ms) return false; await slaap(250); } };
  const gelijkeRampen = async () => { const [a, b] = await Promise.all([lees(paginas.A), lees(paginas.B)]); return a.join() === b.join() ? a : null; };
  const startte = [];
  for (let i = 0; i < ids.length; i += GROEP) {
    const groep = ids.slice(i, i + GROEP);
    const naam = groep.join('+');
    // Niemand gaat dood (anders eindigt de ronde en stoppen de pagina's met meedoen): de schade van de eigen speler uit.
    // (De wereld wisselt pas bij een nieuwe ronde, dus de speler blijft dezelfde; voor de zekerheid elke groep opnieuw.)
    const fase = await Promise.all(Object.values(paginas).map(p => p.evaluate(() => { const sp = window.__disasters?.player; if (sp) sp.damage = () => {}; return window.__net?.toestand?.fase; })));
    check(`${naam}: de ronde loopt nog (fase spel)`, fase.every(f => f === 'spel'), fase.join(', '));
    if (!fase.every(f => f === 'spel')) break;
    // Beheerder A start via het menu-pad: manager.start → vraag → de server.
    await paginas.A.evaluate(g => g.forEach(id => window.__disasters.rampen.start(id)), groep);
    const zichtbaar = await wachtOp(async () => { const l = await gelijkeRampen(); return l && l.length > 0; }, 10000);
    // Een ramp mag zichzelf al beëindigd hebben (kort): dan hoeft hij niet meer zichtbaar te zijn, maar beide moeten gelijk zijn.
    const nu = await gelijkeRampen();
    check(`${naam}: de rampen starten (op beide pagina's te zien)`, zichtbaar, `na 10 s niets actief of niet gelijk; A: ${await lees(paginas.A)} B: ${await lees(paginas.B)}`);
    check(`${naam}: beide pagina's zien dezelfde actieve rampen`, nu !== null, `A: ${await lees(paginas.A)} B: ${await lees(paginas.B)}`);
    if (nu) startte.push(...nu);
    await slaap(KIJKTIJD);
    const midden = await gelijkeRampen();
    check(`${naam}: ook na ${KIJKTIJD / 1000} s dezelfde actieve rampen`, midden !== null, `A: ${await lees(paginas.A)} B: ${await lees(paginas.B)}`);
    // Stoppen: via de pagina (online: de server). Daarna moet alles uit zijn en moeten de blokken gelijk zijn.
    await paginas.A.evaluate(g => g.forEach(id => window.__disasters.rampen.stop(id)), groep);
    const uit = await wachtOp(async () => { const [a, b] = await Promise.all([lees(paginas.A), lees(paginas.B)]); return !a.some(x => groep.includes(x)) && !b.some(x => groep.includes(x)); }, 10000);
    check(`${naam}: gestopt op beide pagina's`, uit, `A: ${await lees(paginas.A)} B: ${await lees(paginas.B)}`);
    // Vuur van Zonnevlam/Meteoren loopt na het stoppen van de ramp door (naloop) en blijft blokken weghalen.
    // Wacht tot het vuur op beide pagina's uit is en de blokken daarna even rustig blijven; anders is een
    // toevallig gelijk moment tijdens het branden geen bewijs dat de werelden gelijk zijn.
    const gelijk = await wachtOp(async () => {
      const [va, vb] = await Promise.all([
        paginas.A.evaluate(() => (window.__disasters?.vuur?.aantal ?? 0) | 0),
        paginas.B.evaluate(() => (window.__disasters?.vuur?.aantal ?? 0) | 0),
      ]);
      if (va || vb) return false;
      const [a, b] = await Promise.all([hash(paginas.A), hash(paginas.B)]);
      if (a !== b) return false;
      await slaap(500);
      const [a2, b2] = await Promise.all([hash(paginas.A), hash(paginas.B)]);
      return a2 === a && b2 === b && a2 === b2;
    }, 90000);
    let verschil = '';
    if (!gelijk) {   // welke blokken verschillen? (eerst 6: index → x,y,z, blok in A, blok in B)
      const [ba, bb, maat] = await Promise.all([paginas.A, paginas.B].map(p => p.evaluate(() => Array.from(window.__disasters.world.blocks))).concat(paginas.A.evaluate(() => window.__disasters.world.size)));
      const d = [];
      let n = 0;
      for (let k = 0; k < ba.length; k++) if (ba[k] !== bb[k]) { if (d.length < 6) d.push(`${k % maat[0]},${Math.floor(k / (maat[0] * maat[2]))},${Math.floor(k / maat[0]) % maat[2]}: A=${ba[k]} B=${bb[k]}`); n++; }
      verschil = `${n} blokken verschillen, o.a. ${d.join(' | ')}`;
    }
    check(`${naam}: na het stoppen dezelfde blokken`, gelijk, `vingerafdruk A ${await hash(paginas.A)}, B ${await hash(paginas.B)}; ${verschil}`);
    check(`${naam}: geen fouten in de pagina's`, !fouten.length, fouten.slice(0, 4).join('\n'));
    if (fouten.length) break;
  }
  const faseEind = await Promise.all(Object.values(paginas).map(p => p.evaluate(() => window.__net?.toestand?.fase)));
  check('beide pagina\'s nog verbonden in het spel', faseEind.every(f => f === 'spel'), faseEind.join(', '));
  check('rampen draaiden echt', startte.length > 0 || !ids.length, 'geen enkele ramp werd actief');
  return `${ids.length} rampen in groepen van ${GROEP}; pagina's klaar na ${geladen}, totaal ${sec()}`;
}

const wachthond = setTimeout(async () => { check('binnen de tijd klaar (9 minuten)', false, 'afgebroken'); await opruimen(); eind(); }, 9 * 60 * 1000);
const leeft = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
main().then(async info => {
  clearTimeout(wachthond); await opruimen(); await slaap(300);
  const over = pids.filter(p => p && leeft(p));
  const chromium = spawnSync('pgrep', ['-f', '--', `--disasters-test=${MERK}`], { encoding: 'utf8' }).stdout.trim().split('\n').filter(Boolean).map(Number).filter(p => p !== process.pid);
  for (const p of chromium) { try { process.kill(p, 'SIGKILL'); } catch { /* weg */ } }
  check('eigen server en browser opgeruimd', !over.length && !chromium.length, `nog actief: server ${over}, chromium ${chromium}`);
  eind(typeof info === 'string' ? info : ''); },
  async e => { clearTimeout(wachthond); check('geen uitzondering', false, e.stack || e); await opruimen(); eind(); });
