// Geheugenlek-test: na een geforceerde GC aan begin en eind, hoeveel blijft er over (en DOM-nodes/listeners)
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8787';
const DUR = +(process.env.DUR || 30000);
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const code = await (await fetch(`${BASE}/__code`)).text();
  const p0 = await ctx.newPage(); await p0.goto(`${BASE}/login?code=${code}&next=/stats`); await p0.close();
  const pages = (process.env.PAGES || 'rocket,spin,blackjack,plinko,mines,freecell,slots,roulette,sterrenrad,routegok,wieisjson,sport,wapentekenen,afwas,fuik,snackmaster,keys,shop,stats').split(',');
  for (const name of pages) {
    const page = await ctx.newPage(); const cdp = await ctx.newCDPSession(page);
    await cdp.send('Performance.enable');
    await page.goto(`${BASE}/${name}`); await page.waitForTimeout(8000);
    const snap = async () => { await cdp.send('HeapProfiler.collectGarbage'); const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value])); return m; };
    const a = await snap(); await page.waitForTimeout(DUR); const b = await snap();
    console.log(name.padEnd(13), `heap ${(a.JSHeapUsedSize / 1048576).toFixed(2)} -> ${(b.JSHeapUsedSize / 1048576).toFixed(2)} MB (${((b.JSHeapUsedSize - a.JSHeapUsedSize) / 1024 / (DUR / 60000)).toFixed(0)} KB/min) nodes ${a.Nodes}->${b.Nodes} listeners ${a.JSEventListeners}->${b.JSEventListeners}`);
    await page.close();
  }
  await browser.close();
})();
