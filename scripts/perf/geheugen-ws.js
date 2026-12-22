// Disasters-WebSocket: geheugen en CPU van de server met 20 echte verbindingen, daarna veel verbinden en verbreken met
// trage kijkers ertussen. De nep-browsers draaien in een eigen proces, zodat alleen de server gemeten wordt.
//   node --expose-gc scripts/perf/geheugen-ws.js            met compressie
//   OPTIES='{"threshold":1024}' of CYCLI=100 …          andere instellingen proberen, langer verbinden en verbreken
//   INPAK=0 node --expose-gc scripts/perf/geheugen-ws.js    zonder (de browsers vragen er niet om)
const path = require('path');
const { fork } = require('child_process');
const REPO = path.join(__dirname, '..', '..');
const { WebSocket } = require('ws');
const N = 20;

if (process.send) {
  const INPAK = process.env.INPAK !== '0';
  let open = [], bytes = 0;
  const verbind = (poort, traag) => {
    const ws = new WebSocket(`ws://127.0.0.1:${poort}/disasters/ws?gast=t`, { perMessageDeflate: INPAK });
    const o = { ws, midden: null, a: Math.random() * 6 };
    ws.on('error', () => {});
    ws.on('open', () => { ws._socket.on('data', d => { bytes += d.length; }); if (traag) setTimeout(() => ws._socket?.pause(), 400); });
    ws.on('message', (d, bin) => {
      if (bin) return;
      const m = JSON.parse(d);
      if (m.t !== 'toestand') return;
      o.midden = m.map?.midden || null;
      const ik = m.spelers.find(s => s.id === m.jij);
      if (m.map && ik && !ik.geladen) ws.send(JSON.stringify({ t: 'geladen', map: m.map.id, ronde: m.ronde }));
    });
    open.push(o);
  };
  setInterval(() => {
    for (const o of open) {
      if (!o.midden || o.ws.readyState !== 1) continue;
      o.a += 0.03;
      const b = Buffer.alloc(11); b[0] = 1; b[1] = 4;
      b.writeInt16LE((o.midden[0] + Math.cos(o.a) * 8) * 64 | 0, 2); b.writeInt16LE((o.midden[1] + 1) * 64 | 0, 4); b.writeInt16LE((o.midden[2] + Math.sin(o.a) * 8) * 64 | 0, 6);
      o.ws.send(b);
    }
  }, 50);
  process.on('message', m => {
    if (m.verbind) for (let i = 0; i < m.verbind; i++) verbind(m.poort, i < (m.traag || 0));
    if (m.weg) { for (const o of open) o.ws.terminate(); open = []; }
    if (m.stand) process.send({ bytes, open: open.filter(o => o.ws.readyState === 1).length });
  });
  process.on('disconnect', () => process.exit());
  return;
}

// Vaste willekeur: beide varianten spelen hetzelfde potje
let zaad = 12345;
Math.random = () => { zaad = (zaad * 1664525 + 1013904223) >>> 0; return zaad / 4294967296; };
const http = require('http');
if (process.env.OPTIES) {
  const ws = require('ws'), Echt = ws.WebSocketServer;
  ws.WebSocketServer = class extends Echt {
    constructor(o) { super({ ...o, perMessageDeflate: o.perMessageDeflate && { ...o.perMessageDeflate, ...JSON.parse(process.env.OPTIES) } }); }
  };
}
const CYCLI = Number(process.env.CYCLI) || 30;
const SPEL = Number(process.env.SPEL) || 25;
const { attachDisasters } = require(REPO + '/modules/disasters/server');
const wacht = ms => new Promise(r => setTimeout(r, ms));
const mb = x => (x / 1048576).toFixed(1).padStart(6);
async function meet(naam) {
  for (let i = 0; i < 4; i++) { global.gc(); await wacht(40); }
  const m = process.memoryUsage();
  console.log(naam.padEnd(34), 'rss', mb(m.rss), 'heap', mb(m.heapUsed), 'ext', mb(m.external));
  return m;
}
(async () => {
  const server = http.createServer();
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const poort = server.address().port;
  const d = attachDisasters(server, { getUser: () => null, isAdmin: () => false, geefPunten() {}, log: () => {},
    instellingen: { stemmen: 1, laden: 10, verspreiden: 1, spel: 3000, golven: false } });
  const { lobby } = d;
  const kijkers = fork(__filename, [], { execArgv: [] });
  const stand = () => new Promise(r => { kijkers.once('message', r); kijkers.send({ stand: 1 }); });
  const rampen = () => { for (const id of ['tntregen', 'meteoren', 'zinkgat', 'vuurregen', 'zuurregen']) lobby.rampen.start(id); };
  const inSpel = async () => { const eind = Date.now() + 20000; while (lobby.fase !== 'spel') { if (Date.now() > eind) throw new Error('geen spel: ' + lobby.fase); await wacht(50); } };
  await wacht(500);
  console.log(process.env.INPAK === '0' ? 'ZONDER compressie' : 'MET compressie');
  await meet('leeg');
  kijkers.send({ verbind: N, poort }); await inSpel();
  await meet(`${N} spelers, spel begint`);
  rampen();
  const b0 = (await stand()).bytes, c0 = process.cpuUsage(), t0 = Date.now();
  let piek = 0;
  while (Date.now() - t0 < SPEL * 1000) { await wacht(250); piek = Math.max(piek, process.memoryUsage().rss); if (![...lobby.rampen.active.keys()].length) rampen(); }
  const c = process.cpuUsage(c0), s = await stand();
  console.log(`  ${SPEL} s spel: cpu ${((c.user + c.system) / 1e4 / SPEL).toFixed(1)}% van één kern, ${((s.bytes - b0) / 1024 / SPEL / N).toFixed(1)} kB/s per speler, piek rss ${mb(piek)}, verbonden ${s.open}`);
  await meet('na het spel');
  kijkers.send({ weg: 1 }); await wacht(500); await meet(`iedereen weg (${lobby.fase})`);
  for (let i = 1; i <= CYCLI; i++) {
    kijkers.send({ verbind: N, poort, traag: 3 });
    if (i % 5 === 0) { await inSpel(); rampen(); await wacht(1500); } else await wacht(500);
    kijkers.send({ weg: 1 }); await wacht(150);
    if (i % Math.ceil(CYCLI / 4) === 0) await meet(`na ${i * N} verbindingen (${lobby.spelers.size} over)`);
  }
  d.close(); process.exit();
})().catch(e => { console.error(e); process.exit(1); });
