const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8787';
const PAGES = (process.env.PAGES || 'rocket,spin,blackjack,plinko,mines,freecell,slots,roulette,sterrenrad,routegok,wieisjson,sport,wapentekenen,afwas,fuik,snackmaster,keys,shop,stats').split(',');
const RUNS = +(process.env.RUNS || 3);
const IDLE_MS = +(process.env.IDLE_MS || 6000);
const THROTTLE = +(process.env.THROTTLE || 4);
const OUT = process.env.OUT || 'result.json';

const INIT = `
  window.__lt = []; window.__cls = 0; window.__lcp = 0;
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lt.push([e.startTime, e.duration]); }).observe({ type: 'longtask', buffered: true }); } catch {}
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch {}
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); } catch {}
`;
const med = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const r = n => Math.round(n * 10) / 10;

async function metrics(cdp) {
  const { metrics } = await cdp.send('Performance.getMetrics');
  return Object.fromEntries(metrics.map(m => [m.name, m.value]));
}

async function measure(ctx, name) {
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
  let bytes = 0, reqs = 0;
  cdp.on('Network.loadingFinished', e => { bytes += e.encodedDataLength; reqs++; });
  await cdp.send('Network.enable');
  const errors = [];
  page.on('pageerror', e => errors.push(String(e.message).slice(0, 160)));
  const t0 = Date.now();
  await page.goto(`${BASE}/${name}`, { waitUntil: 'load' });
  const loadWall = Date.now() - t0;
  await page.waitForTimeout(+(process.env.SETTLE || 3000));
  const nav = await page.evaluate(() => {
    const n = performance.getEntriesByType('navigation')[0];
    const fcp = performance.getEntriesByName('first-contentful-paint')[0];
    return { ttfb: n.responseStart, dcl: n.domContentLoadedEventEnd, load: n.loadEventEnd, fcp: fcp ? fcp.startTime : 0, lcp: window.__lcp, cls: window.__cls,
      ltLoad: window.__lt.filter(([s]) => s < 5000).reduce((a, [, d]) => a + Math.max(0, d - 50), 0),
      ltMaxLoad: Math.max(0, ...window.__lt.map(([, d]) => d)) };
  });
  // Idle steady state: eerst CPU zonder eigen rAF-meetlus, daarna framerate
  const c0 = await metrics(cdp);
  await page.waitForTimeout(IDLE_MS);
  const c1 = await metrics(cdp);
  const m0 = await metrics(cdp);
  const frames = await page.evaluate(ms => new Promise(res => {
    const ts = []; const end = performance.now() + ms;
    const ltStart = window.__lt.length;
    function f(t) { ts.push(t); if (t < end) requestAnimationFrame(f); else {
      const d = []; for (let i = 1; i < ts.length; i++) d.push(ts[i] - ts[i - 1]);
      const lt = window.__lt.slice(ltStart);
      res({ frames: ts.length, d, lt: lt.length, ltMs: lt.reduce((a, [, x]) => a + x, 0) });
    } }
    requestAnimationFrame(f);
  }), IDLE_MS);
  const m1 = await metrics(cdp);
  const secs = IDLE_MS / 1000;
  const d = frames.d.sort((a, b) => a - b);
  const p = q => d[Math.min(d.length - 1, Math.floor(d.length * q))] || 0;
  const res = {
    loadWall, ttfb: nav.ttfb, fcp: nav.fcp, lcp: nav.lcp, dcl: nav.dcl, load: nav.load, cls: nav.cls,
    tbtLoad: nav.ltLoad, longestTaskLoad: nav.ltMaxLoad, kb: bytes / 1024, reqs,
    fps: frames.frames / secs, frameP95: p(0.95), frameMax: d[d.length - 1] || 0,
    jank: d.filter(x => x > 50).length,
    idleCpuPct: 100 * (c1.TaskDuration - c0.TaskDuration) / secs,
    idleScriptPct: 100 * (c1.ScriptDuration - c0.ScriptDuration) / secs,
    idleLayoutPct: 100 * (c1.LayoutDuration - c0.LayoutDuration + c1.RecalcStyleDuration - c0.RecalcStyleDuration) / secs,
    layoutsPerSec: (c1.LayoutCount - c0.LayoutCount) / secs,
    styleRecalcPerSec: (c1.RecalcStyleCount - c0.RecalcStyleCount) / secs,
    heapMB: m1.JSHeapUsedSize / 1048576, heapGrowKBps: (m1.JSHeapUsedSize - m0.JSHeapUsedSize) / 1024 / secs,
    nodes: m1.Nodes, nodesGrow: m1.Nodes - m0.Nodes, listeners: m1.JSEventListeners, listenersGrow: m1.JSEventListeners - m0.JSEventListeners,
    errors
  };
  await page.close();
  return res;
}

(async () => {
  const browser = await chromium.launch({ args: ['--enable-gpu-rasterization', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(INIT);
  const code = await (await fetch(`${BASE}/__code`)).text();
  const p = await ctx.newPage(); await p.goto(`${BASE}/login?code=${code}&next=/stats`); await p.close();
  const fs = require('fs');
  const out = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
  for (const name of PAGES) {
    const runs = [];
    for (let i = 0; i < RUNS; i++) runs.push(await measure(ctx, name));
    const agg = {};
    for (const k of Object.keys(runs[0])) agg[k] = k === 'errors' ? [...new Set(runs.flatMap(x => x.errors))] : r(med(runs.map(x => x[k])));
    out[name] = agg;
    fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
    console.log(name.padEnd(13), `fcp ${agg.fcp} lcp ${agg.lcp} tbt ${agg.tbtLoad} maxLT ${agg.longestTaskLoad} kb ${agg.kb} | fps ${agg.fps} p95 ${agg.frameP95} max ${agg.frameMax} jank ${agg.jank} | cpu ${agg.idleCpuPct}% js ${agg.idleScriptPct}% lay ${agg.idleLayoutPct}% L/s ${agg.layoutsPerSec} S/s ${agg.styleRecalcPerSec} | heap ${agg.heapMB}MB +${agg.heapGrowKBps}KB/s nodes ${agg.nodes}(+${agg.nodesGrow}) lis +${agg.listenersGrow}`, agg.errors.length ? agg.errors : '');
  }
  require('fs').writeFileSync(OUT, JSON.stringify(out, null, 1));
  await browser.close();
})();
