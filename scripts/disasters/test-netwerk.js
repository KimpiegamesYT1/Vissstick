// Test van het netwerk- en laadwerk van Disasters: compacte blokberichten, verschillen in de posities (server → de echte
// AndereSpelers), een trage verbinding, herverbinden midden in een ramp en het voorladen van de modules.
//   node scripts/disasters/test-netwerk.js
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { register } = require('module');
const { pathToFileURL } = require('url');
const { WebSocket } = require('ws');
const { Lobby } = require('../../modules/disasters/lobby');
const { attachDisasters, laadMaps } = require('../../modules/disasters/server');
const { voorladen } = require('../../modules/disasters/voorladen');
const { BlokWereld, maakBlokBericht, leesBlokken, wereldHash, BLOK } = require('../../web/disasters/js/blokwereld.js');
const { extraBlokken } = require('../../web/disasters/js/map.js');

const REPO = path.join(__dirname, '../..');
let ok = 0;
const check = (naam, v, extra = '') => { assert.ok(v, `${naam} ${extra}`); ok++; };
const slaap = ms => new Promise(r => setTimeout(r, ms));
async function wacht(naam, fn, ms = 15000) {
  const t0 = Date.now();
  while (!fn()) { if (Date.now() - t0 > ms) assert.fail(`te laat: ${naam}`); await slaap(20); }
}
let zaad = 7;
const toeval = n => { zaad = (Math.imul(zaad, 1103515245) + 12345) >>> 0; return Math.floor(zaad / 4294967296 * n); };   // de hoge bits: de lage herhalen snel

// ---------- 1. Blokberichten ----------
{
  const size = [200, 80, 200], totaal = 200 * 80 * 200;
  for (let ronde = 0; ronde < 200; ronde++) {
    const plat = [];
    let i = toeval(totaal);
    for (let k = 0, n = toeval(300); k < n; k++) {
      const soort = toeval(10);
      i = soort < 6 ? (i + 1) % totaal : soort < 7 ? Math.max(0, i - 1) : toeval(totaal);   // rijen, terugsprongen, dubbel
      plat.push(i, soort < 5 ? 3 : toeval(65536));
    }
    const { lijst } = leesBlokken(size, maakBlokBericht(plat, 100));
    const terug = lijst.flatMap(([x, y, z, b]) => [(y * 200 + z) * 200 + x, b]);
    check('blokbericht heen en terug, zelfde volgorde', JSON.stringify(terug) === JSON.stringify(plat), `ronde ${ronde}`);
  }
  const water = [];
  for (let i = 0; i < 4000; i++) water.push(10000 + i, 7);
  check('een lange rij water is een paar bytes', maakBlokBericht(water).byteLength < 20);
  const stuk = new Uint8Array(maakBlokBericht(water)).slice(0, -1);
  assert.throws(() => leesBlokken(size, stuk), RangeError);
  const rommel = new Uint8Array(64); rommel[0] = BLOK.live; rommel[4] = 200; rommel.fill(255, 8);
  assert.throws(() => leesBlokken(size, rommel), RangeError);
  ok += 2;
}

// ---------- 2. Voorladen ----------
{
  const three = path.join(REPO, 'node_modules/three');
  const vendor = { 'three.module.js': `${three}/build/three.module.js`, 'three.core.js': `${three}/build/three.core.js` };
  for (const f of ['postprocessing/EffectComposer.js', 'postprocessing/RenderPass.js', 'postprocessing/GTAOPass.js', 'postprocessing/OutputPass.js',
    'postprocessing/Pass.js', 'postprocessing/ShaderPass.js', 'postprocessing/MaskPass.js', 'shaders/CopyShader.js', 'shaders/OutputShader.js',
    'shaders/GTAOShader.js', 'shaders/PoissonDenoiseShader.js', 'math/SimplexNoise.js']) vendor[`addons/${f}`] = `${three}/examples/jsm/${f}`;
  const jsDir = path.join(REPO, 'web/disasters/js');
  const uit = voorladen(fs.readFileSync(path.join(REPO, 'web/disasters.html'), 'utf8'), { versie: 'abc', jsDir, vendor, vendorVersie: '1.2.3' });
  const { imports } = JSON.parse(/<script type="importmap">\n(.*)\n<\/script>/.exec(uit)[1]);
  const preload = [...uit.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map(m => m[1]);
  check('veel modules voorgeladen', preload.length > 80, String(preload.length));
  check('preloads na de importmap, voor het script', uit.indexOf('modulepreload') > uit.indexOf('importmap') && uit.lastIndexOf('modulepreload') < uit.indexOf('<script type="module">'));
  for (const url of preload) check('preload = het adres uit de importmap', imports[url.split('?')[0]] === url, url);
  for (const nodig of ['/disasters/js/net.js', '/disasters/js/schermen.js', '/vendor/three/three.core.js'])
    check('ook wat later geïmporteerd wordt', preload.some(u => u.startsWith(nodig)), nodig);
  check('three onder beide namen hetzelfde adres', imports.three === imports['/vendor/three/three.module.js'] && imports.three.endsWith('?v=1.2.3'));
  // Geen module mag via een adres zonder ?v= binnenkomen (anders draaien er twee exemplaren of oude en nieuwe door elkaar).
  for (const url of preload) {
    const bestand = url.startsWith('/vendor/') ? vendor[url.split('?')[0].slice('/vendor/three/'.length)] : path.join(jsDir, url.split('?')[0].slice('/disasters/js/'.length));
    for (const m of fs.readFileSync(bestand, 'utf8').matchAll(/^(?:import|export)\s[^'"()]*?from\s*'([^']+)'/gm)) {
      const naam = m[1], doel = naam === 'three' ? naam : new URL(naam, `http://x${url}`).pathname;
      check('import staat in de importmap', !!imports[doel], `${url} → ${naam}`);
    }
  }
}

(async () => {
  register(pathToFileURL(path.join(__dirname, 'test/loader.mjs')), { data: { blokkeerThree: false } });
  (await import(pathToFileURL(path.join(__dirname, 'test/nepdom.mjs')))).zetNepDom();
  const { AndereSpelers } = await import('/disasters/js/spelers.js');

  // ---------- 3. Posities: server → echte AndereSpelers ----------
  {
    const lobby = new Lobby({ maps: [{ id: 'a', naam: 'A', midden: [32, 5, 32], size: [64, 20, 64] }], random: () => 0, instellingen: { golven: false } });
    let t = 1000, verschillen = 0;
    const namen = ['p1', 'p2', 'p3'];
    const kijker = { spelers: new Map(), nieuwste: NaN };
    for (const id of namen) lobby.join({ id, username: id }, () => {}, t);
    lobby.spelers.get('p1').sendBin = b => {
      if (b[0] === 5) verschillen++;
      AndereSpelers.prototype.ontvang.call(kijker, new Uint8Array(b).buffer);
    };
    for (const id of namen) kijker.spelers.set(lobby.spelers.get(id).nr, { id, monsters: [] });
    lobby.tick(t);
    lobby.volgendeFase();
    for (const id of namen) lobby.bericht(id, { t: 'geladen', map: 'a' });
    lobby.volgendeFase();
    const pos = namen.map((_, i) => [20 + i, 5, 20]);
    for (let tik = 0; tik < 400; tik++) {
      namen.forEach((id, i) => {
        const p = pos[i], soort = toeval(10);
        if (soort > 8) { p[0] = 2 + toeval(60); p[2] = 2 + toeval(60); }            // grote sprong
        else if (soort > 3) { p[0] = Math.min(63, p[0] + toeval(9) / 32); p[1] = 5 + toeval(5) / 8; }
        const b = Buffer.alloc(11);
        b[0] = 1; b[1] = soort > 6 ? 4 : 0;
        p.forEach((v, k) => b.writeInt16LE(Math.round(v * 64), 2 + k * 2));
        b.writeInt16LE(soort > 5 ? toeval(60000) - 30000 : 1000, 8); b.writeInt8(5, 10);
        lobby.spelers.get(id).pos = null;   // geen snelheidscontrole bij de grote sprongen
        lobby.positie(id, b, t);
      });
      if (tik === 150) lobby.bericht('p2', { t: 'dood', oorzaak: 'test' });   // wisselt van levend naar toeschouwer
      t += 50; lobby.tick(t);
      for (const id of namen) {
        const s = lobby.spelers.get(id), m = kijker.spelers.get(s.nr).monsters.at(-1);
        if (s.levend) {
          check('stand in de browser = stand op de server', m && m.t === t && Math.abs(m.x - s.pos.x) < 0.02 && Math.abs(m.y - s.pos.y) < 0.02
            && Math.abs(m.z - s.pos.z) < 0.02 && Math.abs(m.yaw - s.pos.yaw / 32767 * Math.PI) < 1e-3 && (m.vlag & 7) === s.pos.vlag, `tik ${tik} ${id}`);
        }
      }
    }
    check('meestal verschillen', verschillen > 300, String(verschillen));
  }

  // ---------- 4. Echte verbinding: inpakken, trage client, herverbinden midden in een ramp ----------
  globalThis.WebSocket = WebSocket;
  const { Verbinding } = await import('/disasters/js/net.js');
  const server = http.createServer((_, res) => res.end());
  const dis = attachDisasters(server, {
    getUser: req => ({ id: 'u1', username: 'U1' }), isAdmin: () => false, geefPunten() {}, versie: 'v',
    instellingen: { golven: false, npcVraag: false, stemmen: 3600, laden: 3600, verspreiden: 3600, spel: 3600, achtergrond: 0 }, log: () => {},
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const { lobby } = dis;
  const kaart = laadMaps(path.join(REPO, 'web/disasters/maps'), () => {}).find(m => m.id === 'complex').laad();
  extraBlokken(kaart.header);
  const wereld = new BlokWereld({ header: kaart.header, blocks: kaart.blocks.slice() });
  const orig = kaart.blocks;
  let alles = 0, live = 0, controleFout = 0, posities = 0, rij = Promise.resolve();
  const zlib = require('zlib');
  // Zoals disasters.html (ontvangBlokken).
  const ontvang = buf => {
    rij = rij.then(() => {
      const u8 = Buffer.from(buf);
      if (u8[0] === BLOK.controle) { if (wereldHash(wereld.blocks) !== u8.readUInt32LE(4)) controleFout++; return; }
      if (u8[0] === BLOK.alles) {
        alles++;
        const lijst = leesBlokken(wereld.size, zlib.gunzipSync(u8.subarray(BLOK.kop)), true).lijst;
        const terug = [];
        const [sx, , sz] = wereld.size;
        for (let i = 0; i < orig.length; i++) if (wereld.blocks[i] !== orig[i]) terug.push([i % sx, Math.floor(i / (sx * sz)), Math.floor(i / sx) % sz, orig[i]]);
        wereld.applyChanges(terug);
        wereld.applyChanges(lijst);
      } else { live++; wereld.applyChanges(leesBlokken(wereld.size, u8).lijst); }
    });
  };
  const net = new Verbinding(`ws://127.0.0.1:${server.address().port}/disasters/ws`);
  net.on('blokken', ontvang);
  net.on('posities', () => posities++);
  await wacht('toestand', () => net.toestand);
  check('inpakken volgt de instelling (standaard uit)', /permessage-deflate/.test(net.ws.extensions) === (process.env.DISASTERS_INPAKKEN === '1'));
  lobby.map = lobby.maps.find(m => m.id === 'complex');
  lobby.rampen.nieuweWereld(lobby.map.laad());
  lobby.fase = 'laden'; lobby.vuil = true;
  net.stuur({ t: 'geladen', map: 'complex', ronde: lobby.ronde });
  await wacht('verspreiden', () => lobby.fase === 'verspreiden' && alles === 1);
  lobby.volgendeFase();
  const pos = Buffer.alloc(11); pos[0] = 1; pos.writeInt16LE(30 * 64, 2); pos.writeInt16LE(40 * 64, 4); pos.writeInt16LE(30 * 64, 6);
  for (let i = 0; i < 15; i++) { net.stuurBin(pos); await slaap(30); }
  await wacht('posities', () => posities > 10);
  const gelijk = () => wereldHash(wereld.blocks) === wereldHash(lobby.rampen.world.blocks);

  // Trage client: niets meer lezen, en de server blijft grote, slecht in te pakken blokberichten sturen.
  const s = lobby.spelers.get('u1');
  const ctx = lobby.rampen.ctxVoor({ def: { id: 'test' } });
  const [sx, sy, sz] = lobby.rampen.world.size;
  const soorten = lobby.rampen.world.header.palette.length;
  const liveVoor = live;
  const sok = net.ws._socket, verder = sok.resume;
  sok.resume = () => sok;   // ws zet de socket anders zelf weer aan
  sok.pause();
  let gestuurd = 0;
  while (!s.blokAchter && gestuurd < 3000) {
    ctx.change(Array.from({ length: 6000 }, () => [toeval(sx), toeval(sy), toeval(sz), 1 + toeval(soorten - 1)]));
    gestuurd++;
    await slaap(1);
  }
  check('trage verbinding: blokberichten worden overgeslagen', s.blokAchter, `na ${gestuurd} wijzigingen`);
  for (let i = 0; i < 20; i++) ctx.change([[toeval(sx), toeval(sy), toeval(sz), 0]]);   // gaan alleen in het inhaalbericht mee
  check('niet verbroken', s.verbonden);
  sok.resume = verder;
  sok.resume();
  await wacht('ingehaald', () => !s.blokAchter && alles === 2 && gelijk(), 60000);
  await rij;
  check('na het inhalen weer dezelfde wereld', gelijk());
  check('niet alle losse berichten verstuurd', live - liveVoor < gestuurd + 20, `${live - liveVoor} van ${gestuurd + 20}`);
  check('geen mislukte controle', controleFout === 0, String(controleFout));

  // Herverbinden midden in een ramp: de wereld blijft in de browser, alleen wat gemist is komt opnieuw.
  check('overstroming start', lobby.rampen.start('overstroming'));
  lobby.rampen.eindfase();
  const voorLive = live;
  await wacht('water', () => live > voorLive + 3);
  const voorAlles = alles;
  lobby.join({ id: 'ander', username: 'Ander' }, () => {}, Date.now());   // anders zet een lege lobby alles stil
  net.ws.close();
  await wacht('herverbonden en ingehaald', () => net.status === 'open' && alles === voorAlles + 1, 20000);
  await slaap(800);
  lobby.rampen.stopAlles();
  lobby.rampen.nalopers.clear();
  ctx.change([[1, 1, 1, 1]]);
  await wacht('gelijk na herverbinden', gelijk);
  check('na herverbinden dezelfde wereld, zonder geladen opnieuw', s.geladen && gelijk());
  check('geen mislukte controle na herverbinden', controleFout === 0, String(controleFout));

  net.stop();
  dis.close();
  server.close();
  console.log(`netwerk: ${ok} controles ok`);
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
