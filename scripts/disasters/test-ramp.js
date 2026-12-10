// Test van één ramp op de server (plan-multiplayer.md stap 6), voor elke ramp met een server-deel.
//   node scripts/disasters/test-ramp.js <id> [seconden=30] [spelers=4]
// Draait het server-deel op de echte map met nep-spelers die over de daken rondlopen, en controleert:
// - geen fouten (start/tick/ontvang/toestand) en het server-deel stopt netjes;
// - een nep-browser die alle blokberichten toepast heeft aan het eind precies dezelfde wereld als de server;
// - een laatkomer (halverwege, via type 3) ook; toestand() levert iets bruikbaars (als hij bestaat);
// - tijd per servertick (p50/p95/max) en bandbreedte per speler (JSON en binair). Eis: p95 < 1 ms.
// Exitcode 1 bij een fout. Voor ramp-specifieke controles: schrijf er zelf een bij (zie test-rampen.js).

const path = require('path');
const zlib = require('zlib');
const { ServerRampen, TPS } = require('../../modules/disasters/rampen');
const { testKaarten } = require('./test/kaart');
const { BlokWereld, leesBlokken, BLOK, wereldHash } = require('../../web/disasters/js/blokwereld.js');
const { extraBlokken } = require('../../web/disasters/js/map.js');

const [id, sec = '30', aantal = '4'] = process.argv.slice(2);
if (!id) { console.error('gebruik: node scripts/disasters/test-ramp.js <id> [seconden] [spelers]'); process.exit(2); }

const { kaart } = testKaarten();
const verse = () => { const k = kaart.laad(); extraBlokken(k.header); return new BlokWereld(k); };

const fouten = [];
let jsonBytes = 0, binBytes = 0, berichten = 0, nepMs = 0;   // nepMs: tijd van de nep-browsers (telt niet mee)
const nep = [];   // nep-browsers: { world, json: [] }
const maakBrowser = () => { const b = { world: verse(), json: [] }; b.orig = b.world.blocks.slice(); nep.push(b); return b; };
const pasToe = (b, buf) => { const t0 = performance.now(); try { pasToe2(b, buf); } finally { nepMs += performance.now() - t0; } };
const pasToe2 = (b, buf) => {
  if (buf[0] === BLOK.controle) { if (wereldHash(b.world.blocks) !== buf.readUInt32LE(4)) b.controleFout = true; return; }
  const alles = buf[0] === BLOK.alles;
  const data = alles ? zlib.gunzipSync(buf.subarray(BLOK.kop)) : buf;
  b.world.applyChanges(leesBlokken(b.world.size, data, alles).lijst);
};

// Nep-spelers: lopen over de daken rond het midden (y = dakhoogte), zoals echte spelers die vluchten.
const r = new ServerRampen({
  stuurAlle: m => { const s = JSON.stringify(m); jsonBytes += s.length; berichten++; for (const b of nep) b.json.push(m); },
  stuurNaar: (sid, m) => { jsonBytes += JSON.stringify(m).length / Number(aantal); },
  stuurBlokken: buf => { binBytes += buf.length; for (const b of nep) pasToe(b, buf); },
  spelers: () => spelers,
  log: (...a) => { const t = a.join(' '); console.log('  log:', t); if (/mislukt|tick:|ontvang:|toestand:|stop:/.test(t)) fouten.push(t); },
});
r.nieuweWereld(kaart.laad());
const W = r.world;
const [sx, , sz] = W.size;
// Benchmark-route: rond het spawnpunt dat het dichtst bij het midden ligt. Bewust niet markers.midden:
// dat verschuift per kaart (bijv. naar een centrale binnenplaats) en daarmee de zwaarte van deze tijdsmeting.
const [mx, , mz] = W.header.spawns.reduce((beste, p) => {
  const d = (p[0] - sx / 2) ** 2 + (p[2] - sz / 2) ** 2;
  return d < beste.d ? { p, d } : beste;
}, { p: [sx / 2, 0, sz / 2], d: Infinity }).p;
const spelers = Array.from({ length: Number(aantal) }, (_, i) => {
  const a = (i / Number(aantal)) * Math.PI * 2;
  return { id: `p${i}`, naam: `P${i}`, levend: true, hoek: a, pos: { x: mx + Math.cos(a) * 8, y: 0, z: mz + Math.sin(a) * 8, yaw: 0, pitch: 0, grond: true, sluip: false } };
});
const loop = (s, t) => {
  s.hoek += 0.01 + 0.005 * Number(s.id.slice(1));
  const rad = 6 + 14 * (0.5 + 0.5 * Math.sin(t * 0.3 + s.hoek));
  s.pos.x = Math.min(sx - 1, Math.max(0, mx + Math.cos(s.hoek) * rad));
  s.pos.z = Math.min(sz - 1, Math.max(0, mz + Math.sin(s.hoek) * rad));
  s.pos.y = W.roofAt(Math.floor(s.pos.x), Math.floor(s.pos.z));
  s.pos.yaw = -s.hoek;
};

const A = maakBrowser();
if (!r.start(id)) { console.error(`FOUT: ramp ${id} start niet (bestaat er een server-deel met export id '${id}'?)`); process.exit(1); }
const n = Math.round(Number(sec) * TPS);
const tijden = [];
let laat = null;
for (let k = 0; k < n && r.active.has(id); k++) {
  for (const s of spelers) loop(s, k / TPS);
  const t0 = performance.now(), nep0 = nepMs;
  r.tick();
  tijden.push(performance.now() - t0 - (nepMs - nep0));
  if (k === Math.floor(n / 2)) {
    laat = maakBrowser();
    r.bijLaden(m => laat.json.push(m), buf => pasToe(laat, buf));
  }
}
const nogAan = r.active.has(id);
const toestand = nogAan ? r.active.get(id).def.server.toestand?.(r.active.get(id).ctx, r.active.get(id).state) : undefined;
r.stop(id);

tijden.sort((a, b) => a - b);
const q = f => tijden[Math.min(tijden.length - 1, Math.floor(tijden.length * f))].toFixed(3);
const gelijk = b => Buffer.compare(Buffer.from(b.world.blocks.buffer), Buffer.from(W.blocks.buffer)) === 0;
const s = tijden.length / TPS;
console.log(`ramp ${id}: ${s.toFixed(1)} s gedraaid${nogAan ? '' : ' (stopte zelf)'}, ${W.veranderd.size} blokken veranderd`);
console.log(`  servertick p50 ${q(0.5)} · p95 ${q(0.95)} · max ${q(1)} ms`);
console.log(`  per speler: JSON ${(jsonBytes / s / 1024).toFixed(1)} kB/s (${(berichten / s).toFixed(1)} ber./s), blokken ${(binBytes / s / 1024).toFixed(1)} kB/s`);
if (toestand !== undefined) console.log(`  toestand(): ${JSON.stringify(toestand).slice(0, 160)}`);
const eisen = [
  ['geen fouten', !fouten.length],
  ['nep-browser = server', gelijk(A)],
  ['laatkomer = server', !laat || gelijk(laat)],
  ['controles klopten', !A.controleFout && !laat?.controleFout],
  ['p95 < 1 ms', Number(q(0.95)) < 1],
];
let ok = true;
for (const [naam, v] of eisen) { console.log(`  ${v ? 'ok  ' : 'FOUT'} ${naam}`); ok &&= v; }
process.exit(ok ? 0 : 1);
