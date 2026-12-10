// Maakt de voorbeeldplaatjes voor het stemmenu: web/disasters/maps/<id>.webp (640x360).
// Gebruik: node scripts/disasters/preview.mjs [mapid ...]   (zonder argument: alle maps)
// Start een eigen statische server en headless Chromium met GPU; geen afhankelijkheden.
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MAPS = path.join(ROOT, 'web/disasters/maps');
const THREE = path.join(ROOT, 'node_modules/three');
const PORT = Number(process.env.PORT) || 9340, WEB = PORT + 1;
const B = 640, H = 360, KWALITEIT = 80;
// Cameraknoppen: hoek rond de map (graden, 0 = kijkt naar -z), kijkhoek omlaag, afstand t.o.v. de mapgrootte.
// Via de omgeving te overschrijven (CAM_YAW, CAM_PITCH, CAM_AFSTAND, CAM_FOV, CAM_HOOGTE), bijv. voor een blik van boven.
const CAM = {
  yaw: Number(process.env.CAM_YAW ?? 35),
  pitch: Number(process.env.CAM_PITCH ?? -35),
  afstand: Number(process.env.CAM_AFSTAND ?? 0.8),
  fov: Number(process.env.CAM_FOV ?? 60),
  hoogteMidden: Number(process.env.CAM_HOOGTE ?? 0.3),
};

const TYPES = { '.js': 'text/javascript', '.html': 'text/html' };
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x').pathname;
  let f = null;
  if (u === '/disasters' || u === '/disasters/') f = path.join(ROOT, 'web/disasters.html');
  else if (u.startsWith('/vendor/three/addons/')) f = path.join(THREE, 'examples/jsm', u.slice(21));
  else if (u.startsWith('/vendor/three/')) f = path.join(THREE, 'build', u.slice(14));
  else if (u.startsWith('/disasters/')) f = path.join(ROOT, 'web', u);
  if (!f || f.includes('..') || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(f).pipe(res);
}).listen(WEB, '127.0.0.1');

const ids = process.argv.length > 2 ? process.argv.slice(2)
  : fs.readdirSync(MAPS).filter(n => n.endsWith('.vdm')).map(n => n.slice(0, -4));
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'preview-'));
const ch = spawn('chromium-browser', [`--remote-debugging-port=${PORT}`, `--user-data-dir=${prof}`, `--window-size=${B},${H}`,
  '--no-first-run', '--autoplay-policy=no-user-gesture-required', '--use-angle=gl', '--ignore-gpu-blocklist', '--enable-gpu',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--headless=new', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ws, nr = 0; const wacht = new Map();

try {
  let tabs;
  for (let i = 0; i < 50; i++) { try { tabs = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); if (tabs.length) break; } catch {} await sleep(200); }
  ws = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && wacht.has(d.id)) { wacht.get(d.id)(d); wacht.delete(d.id); } };
  const send = (method, params = {}) => new Promise(r => { const i = ++nr; wacht.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const run = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 500)); return r.result?.result?.value; };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: B, height: H, deviceScaleFactor: 1, mobile: false });

  const laad = async url => {
    await send('Page.navigate', { url });
    const t0 = Date.now();
    while (!(await run(`!!document.querySelector('#loading.out')`).catch(() => false))) {
      if (Date.now() - t0 > 120000) throw new Error('laden duurt te lang');
      await sleep(300);
    }
  };

  for (const id of ids) {
    const basis = `http://127.0.0.1:${WEB}/disasters?lokaal&map=${id}&fov=${CAM.fov}&ui=0&spawn=0`;
    // Eerst een keer laden om de mapgrootte te lezen, daarna met de berekende camera (vliegmodus via ?cam=).
    await laad(basis + '&cam=0,0,0,0,0');
    const [sx, sy, sz] = await run(`__disasters.world.header.size`);
    // Wijde, platte maps (zoals een eiland met schepen) verdwijnen anders in de mist als je de hele
    // kaart in één keer in beeld neemt. Voor die maps kiezen we een dichtere, lagere camera op het midden.
    const wijd = Math.max(sx, sz) / Math.max(sy, 1) > 2.4;
    const pitchGraden = wijd ? -30 : CAM.pitch;
    const afstand = wijd ? 0.42 : CAM.afstand;
    const hoogteMidden = wijd ? 0.4 : CAM.hoogteMidden;
    const yaw = CAM.yaw * Math.PI / 180, pitch = pitchGraden * Math.PI / 180;
    const mx = sx / 2, mz = sz / 2, my = sy * hoogteMidden;
    const d = Math.max(sx, sz) * afstand / Math.cos(pitch) * 1.0;
    // Kijkrichting (yaw/pitch zoals in de game); camera staat d achter het midden.
    const fx = -Math.sin(yaw) * Math.cos(pitch), fy = Math.sin(pitch), fz = -Math.cos(yaw) * Math.cos(pitch);
    const cam = [mx - fx * d, my - fy * d, mz - fz * d, yaw, pitch].map(v => +v.toFixed(3)).join(',');
    await laad(basis + '&cam=' + cam);
    await run(`(() => { const s = document.createElement('style');
      s.textContent = 'body > *:not(canvas), .loading { display: none !important } canvas { display: block }';
      document.head.append(s); })()`);
    await sleep(2500);   // chunks, schaduwen en AO laten uitkomen
    const r = await send('Page.captureScreenshot', { format: 'webp', quality: KWALITEIT });
    const buf = Buffer.from(r.result.data, 'base64');
    const f = path.join(MAPS, id + '.webp');
    fs.writeFileSync(f, buf);
    console.log(`${id}: ${f} (${(buf.length / 1024).toFixed(1)} KB, map ${sx}x${sy}x${sz})`);
  }
} catch (e) { console.log('FOUT', e.message); process.exitCode = 1; }
finally { ws?.close(); ch.kill(); server.close(); await sleep(300); fs.rmSync(prof, { recursive: true, force: true }); }
