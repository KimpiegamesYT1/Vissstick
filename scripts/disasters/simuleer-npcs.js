// Hoe goed spelen de NPC's? Speelt potjes met alleen NPC's (test/npc-potje.mjs) en telt wie waaraan doodgaat.
//   node scripts/disasters/simuleer-npcs.js [--maps a,b] [--zaden 1,2] [--ramp id[,id] | --elk] [--duur s] [--parallel n]
//   --ramp  alleen deze rampen, vanaf het begin (90 s); --elk  elke ramp apart (één tabel)
const path = require('path'), os = require('os'), fs = require('fs');
const { spawn } = require('child_process');
const opt = (n, std) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : std; };
const MAPS = path.join(__dirname, '../../web/disasters/maps');
const maps = opt('maps', fs.readdirSync(MAPS).filter(f => f.endsWith('.vdm')).map(f => f.slice(0, -4)).join(',')).split(',');
const zaden = opt('zaden', '1').split(','), duur = opt('duur', '0'), parallel = Number(opt('parallel', Math.max(2, os.cpus().length - 1)));
const elk = process.argv.includes('--elk'), ramp = opt('ramp', '-');
const RAMPEN = fs.readdirSync(path.join(__dirname, '../../web/disasters/js/rampen/server')).map(f => f.slice(0, -3))
  .filter(n => fs.existsSync(path.join(__dirname, '../../web/disasters/js/rampen', `${n}.js`)));
const banen = [];
if (elk) RAMPEN.forEach((r, i) => zaden.forEach((z, j) => banen.push([maps[(i + j * 3) % maps.length], z, r])));
else for (const z of zaden) for (const m of maps) banen.push([m, z, ramp]);

const alles = [], fouten = new Set();
const draai = ([m, z, r]) => new Promise(klaar => {
  const p = spawn(process.execPath, [path.join(__dirname, 'test/npc-potje.mjs'), m, z, '1', r, duur], { stdio: ['ignore', 'pipe', 'inherit'] });
  let uit = '';
  p.stdout.on('data', d => { uit += d; });
  p.on('close', () => { try { const j = JSON.parse(uit); for (const q of j.uit) alles.push({ ...q, ramp: r }); for (const f of j.fouten) fouten.add(f); } catch { fouten.add(`${m} ${z} ${r}: geen uitkomst`); } klaar(); });
});
(async () => {
  const wacht = banen.slice();
  await Promise.all(Array.from({ length: parallel }, async () => { while (wacht.length) await draai(wacht.shift()); }));
  let n = 0, over = 0; const door = {}, tijden = [];
  alles.sort((a, b) => a.ramp.localeCompare(b.ramp) || a.map.localeCompare(b.map));
  for (const p of alles) {
    n += p.n; over += p.over;
    const d = {};
    for (const x of p.doden) { const k = x.door; d[k] = (d[k] || 0) + 1; door[k] = (door[k] || 0) + 1; tijden.push(x.s); }
    console.log(`${(p.ramp === '-' ? p.golven.map(g => g.join('+')).join(' | ') : p.ramp).padEnd(elk ? 16 : 60)} ${p.map.padEnd(12)} ${String(p.over).padStart(2)}/${p.n} over na ${p.duur}/${Math.round(p.speltijd)} s · ${p.stilPct}% stil, klim ${p.klim} · ${p.ms} ms (p99 ${p.p99}) · ${Object.entries(d).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  }
  tijden.sort((a, b) => a - b);
  console.log(`\nover ${over}/${n} (${Math.round(100 * over / n)}%) · mediaan dood na ${tijden[tijden.length >> 1] ?? '-'} s · ${Object.entries(door).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  for (const f of fouten) console.log('FOUT', f);
  if (opt('json')) fs.writeFileSync(opt('json'), JSON.stringify(alles));
})();
