// Simuleert hele Disasters-potjes op alle maps en meet of er genoeg gebeurt (uitleg en eerste uitkomst:
// docs/disasters/simulatie-gameplay.md). Raakt geen database en verandert niets aan het spel.
//   node scripts/disasters/simuleer.js [--zaden 2] [--seconden 19] [--parallel 6] [--spelers 4] [--uit bestand.json]
const path = require('path'), os = require('os'), fs = require('fs');
const { spawn } = require('child_process');
const { laadMaps } = require('../../modules/disasters/server');

const opt = (n, std) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : std; };
const REPO = path.join(__dirname, '../..'), TEST = path.join(__dirname, 'test');
const parallel = Math.max(1, Number(opt('parallel', Math.max(2, Math.min(6, os.cpus().length >> 1)))));
const banen = [];
for (let z = 1; z <= Number(opt('zaden', 2)); z++) for (const m of laadMaps(path.join(REPO, 'web/disasters/maps'))) banen.push([m.id, z]);

const potjes = [], mislukt = [];
const draai = ([map, zaad]) => new Promise(klaar => {
  const p = spawn(process.execPath, ['--import', path.join(TEST, 'registreer.mjs'), path.join(TEST, 'potje.mjs'), map, zaad, opt('seconden', '19'), opt('spelers', '4')],
    { cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'], timeout: 180000 });
  let uit = '', fout = '';
  p.stdout.on('data', d => { uit += d; }); p.stderr.on('data', d => { fout += d; });
  p.on('close', () => { try { potjes.push(...JSON.parse(uit)); } catch { mislukt.push(`${map}/${zaad}: ${fout.slice(-300) || 'geen uitvoer (tijd om?)'}`); } klaar(); });
});

const gem = l => l.reduce((a, b) => a + b, 0) / (l.length || 1);
const pct = x => `${Math.round(100 * x)}%`;
const rustig = s => [...s].filter(c => c === '0').length / (s.length || 1);
const schade = s => [...s].filter(c => c & 4).length / (s.length || 1);

(async () => {
  await Promise.all(Array.from({ length: parallel }, async () => { while (banen.length) await draai(banen.shift()); }));
  if (opt('uit')) fs.writeFileSync(opt('uit'), JSON.stringify(potjes));
  if (mislukt.length) console.log(`MISLUKT (telt niet mee):\n  ${mislukt.join('\n  ')}`);
  if (!potjes.length) process.exit(1);
  const spelers = potjes.flatMap(g => g.spelers), dood = spelers.filter(p => p.dood != null).map(p => p.dood).sort((a, b) => a - b);
  console.log(`${potjes.length} potjes, ${spelers.length} spelers`);
  for (let w = 0; w < 3; w++) {
    const s = potjes.flatMap(g => g.spelers.map(p => p.actie.slice(Math.floor(g.momenten[w]), w < 2 ? Math.floor(g.momenten[w + 1]) : undefined))).join('');
    console.log(`golf ${w + 1}: rustig ${pct(rustig(s))}, schade ${pct(schade(s))}`);
  }
  console.log(`dood ${pct(dood.length / spelers.length)}, mediaan ${Math.round(dood[dood.length >> 1] ?? 0)} s; blokken over gemiddeld ${pct(gem(potjes.map(g => g.over)))}, laagst ${pct(Math.min(...potjes.map(g => g.over)))}`);
  const per = {};
  for (const g of potjes) g.golven.forEach((ids, w) => { for (const id of ids) for (const p of g.spelers) (per[id] ??= []).push(rustig(p.actie.slice(Math.floor(g.momenten[w]), w < 2 ? Math.floor(g.momenten[w + 1]) : undefined))); });
  console.log('rustig in de golf waarin een ramp begon:');
  for (const [id, l] of Object.entries(per).sort((a, b) => gem(b[1]) - gem(a[1]))) console.log(`  ${id.padEnd(15)} ${pct(gem(l)).padStart(4)}  (${l.length / Number(opt('spelers', 4))} potjes)`);
})();
