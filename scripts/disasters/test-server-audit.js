// Regressietests voor de server-/netwerkaudit van Disasters.
//   node scripts/disasters/test-server-audit.js
// 1. Mapformaat: validatie van kapotte bestanden en het overslaan van een kapotte map bij het laden.
// 2. BlokWereld/protocol: ongeldige blokwijzigingen negeren, settle begrenzen, rommelberichten afwijzen.
// 3. Lobby: sneller stemmen na vertrek, bots tellen niet voor punten, toeschouwer-beheer, limiet op 'geladen',
//    foutafhandeling bij kapotte isAdmin/send en het opruimen van rondevelden.
// 4. net.js: kapotte JSON/binaire berichten, ontbrekende servertijd, versie-leegte en fouten in listeners.
// 5. Echte WebSocket: een vervangen oude verbinding kan niet meer voor de speler praten; fouten in tick/bericht
//    laten de server draaien.

const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { WebSocket } = require('ws');
const { encodeMap, decodeMap } = require('../../modules/disasters/world/mapFormat');
const { BlokWereld, maakBlokBericht, maakAllesLijf, leesBlokken, BLOK } = require('../../web/disasters/js/blokwereld.js');
const { Lobby, POS } = require('../../modules/disasters/lobby');
const { attachDisasters, laadMaps } = require('../../modules/disasters/server');

let ok = 0;
const check = (naam, v, extra = '') => { assert.ok(v, `${naam}${extra ? `: ${extra}` : ''}`); ok++; };
const wacht = ms => new Promise(r => setTimeout(r, ms));
const wachtTot = async (fn, max = 2500, stap = 10) => {
  const t0 = Date.now();
  while (Date.now() - t0 < max) { if (fn()) return true; await wacht(stap); }
  return false;
};

function kleineKaart(id = 'test') {
  const header = {
    versie: 2, id, naam: 'Test', size: [4, 4, 4],
    palette: [[0, 0, 'vol', ''], [1, 0, 'vol', 'steen']],
    materials: [{ key: 'lucht' }, { key: 'steen', vast: true, sterkte: 1 }],
    spawns: [[2, 1, 2]], markers: { midden: [2, 2, 2] },
  };
  const blocks = new Uint16Array(4 * 4 * 4);
  for (let y = 0; y < 4; y++) for (let z = 0; z < 4; z++) for (let x = 0; x < 4; x++) if (y < 2) blocks[(y * 4 + z) * 4 + x] = 1;
  return { header, blocks };
}

// ---------- 1. Mapformaat ----------
{
  const { header, blocks } = kleineKaart();
  const rond = decodeMap(encodeMap(header, blocks));
  check('geldige map decodeert', rond.header.id === 'test' && rond.blocks.length === blocks.length && rond.blocks[0] === blocks[0]);
  const kapot = [];
  try { decodeMap(Buffer.alloc(0)); } catch (e) { kapot.push(e); }
  try { decodeMap(zlib.gzipSync(Buffer.from('NOPE'))); } catch (e) { kapot.push(e); }
  try {
    const raw = Buffer.alloc(8); raw.write('VDM2', 0, 'ascii'); raw.writeUInt32LE(100, 4);
    decodeMap(zlib.gzipSync(raw));
  } catch (e) { kapot.push(e); }
  try {
    const raw = Buffer.alloc(12); raw.write('VDM2', 0, 'ascii'); raw.writeUInt32LE(4, 4); raw.write('{xx}', 8);
    decodeMap(zlib.gzipSync(raw));
  } catch (e) { kapot.push(e); }
  try {
    // Header zegt 2x2x1 = 4 blokken, maar er zitten er maar 2 in.
    const h = JSON.stringify({ size: [2, 2, 1], palette: [[0, 0, 'vol', '']], materials: [] });
    const hb = Buffer.from(h, 'utf8');
    const raw = Buffer.alloc(8 + hb.length + 4); raw.write('VDM2', 0, 'ascii'); raw.writeUInt32LE(hb.length, 4); hb.copy(raw, 8);
    decodeMap(zlib.gzipSync(raw));
  } catch (e) { kapot.push(e); }
  check('kapotte maps geven een duidelijke fout', kapot.length === 5 && kapot.every(e => e instanceof Error));
  check('foutmelding noemt de blokken of header', /verwacht|geldige|te kort|mapbestand/i.test(kapot.map(e => e.message).join(' | ')));

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'disasters-audit-'));
  try {
    fs.writeFileSync(path.join(dir, 'goed.vdm'), encodeMap(header, blocks));
    fs.writeFileSync(path.join(dir, 'kapot.vdm'), Buffer.from('geen gzip'));
    const meldingen = [];
    const maps = laadMaps(dir, m => meldingen.push(m));
    check('kapotte map wordt overgeslagen', maps.length === 1 && maps[0].id === 'goed' && meldingen.some(m => m.includes('kapot.vdm')));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

// ---------- 2. BlokWereld en binaire berichten ----------
{
  const { header } = kleineKaart();
  header.materials.push({ key: 'water', vloeibaar: true });
  header.palette.push([2, 1, 'vol', 'water']);
  const w = new BlokWereld({ header, blocks: new Uint16Array(4 * 4 * 4) });
  const uit = w.applyChanges([
    null, [0, 0, 0], [1.5, 0, 0, 1], [0, 0, 0, '1'], [0, 0, 0, 99], [9, 9, 9, 1], [0, 0, 0, 1], [1, 0, 0, 2],
  ]);
  check('ongeldige blokwijzigingen genegeerd', uit.length === 4 && w.getBlock(0, 0, 0) === 1 && w.getBlock(1, 0, 0) === 2 && w.veranderd.size === 2);
  check('blok naar lucht telt ook als wijziging', w.applyChanges([[0, 0, 0, 0]]).length === 2 && w.getBlock(0, 0, 0) === 0);
  check('ongeldige roofColumn crasht niet', (() => { try { w.roofColumn(999); w.roofColumn(1.5); return true; } catch { return false; } })());

  check('settle negatief wordt 0', new DataView(maakBlokBericht([], -5)).getUint16(2, true) === 0);
  check('settle NaN wordt 0', new DataView(maakBlokBericht([], NaN)).getUint16(2, true) === 0);
  check('settle te groot wordt 65535', new DataView(maakBlokBericht([], 1e9)).getUint16(2, true) === 65535);

  const levend = maakBlokBericht([0, 1, 5, 2], 30);
  const l = leesBlokken([2, 2, 2], levend);
  check('live blokbericht leest terug', l.settle === 30 && l.lijst.length === 2 && l.lijst[1].join() === '1,1,0,2');

  // Maak de wereld groter dan 1 blok veranderd en test type 3 (alles).
  w.applyChanges([[2, 0, 0, 1], [3, 1, 3, 2]]);
  const lijf = maakAllesLijf(w);
  const alles = leesBlokken(w.size, lijf, true);
  check('type-3-lijf leest terug', alles.lijst.length === w.veranderd.size && alles.lijst.every(c => c.length === 4));

  const rommel = [
    ['leeg', new ArrayBuffer(0), false],
    ['te kort', new ArrayBuffer(BLOK.kop + 2), false],
    ['verkeerd type', (() => { const b = new ArrayBuffer(BLOK.kop); new DataView(b).setUint8(0, 9); return b; })(), false],
    ['onmogelijk aantal', (() => { const b = new ArrayBuffer(BLOK.kop); const v = new DataView(b); v.setUint8(0, BLOK.live); v.setUint32(4, 1000000, true); return b; })(), false],
    ['alles te kort', new Uint8Array([1, 0, 0, 0]), true],
    ['alles onmogelijk aantal', new Uint8Array([255, 255, 255, 255]), true],
  ];
  for (const [naam, buf, isAlles] of rommel) {
    let fout = null;
    try { leesBlokken([2, 2, 2], buf, isAlles); } catch (e) { fout = e; }
    check(`rommelbericht (${naam}) wordt afgewezen`, fout instanceof RangeError);
  }
}

// ---------- 3. Lobby ----------
{
  // Vertrek tijdens stemmen: de overgebleven stemmer laat de klok alsnog 2x sneller lopen.
  const lobby = new Lobby({ maps: [{ id: 'a', naam: 'A', midden: [1, 2, 3] }], random: () => 0, log() {}, instellingen: { gastInactief: 0 } });
  let t = 1000;
  lobby.join({ id: 'p1', username: 'P1' }, () => {}, t);
  lobby.join({ id: 'p2', username: 'P2' }, () => {}, t);
  lobby.bericht('p1', { t: 'stem', map: 'a' }, t);
  check('stemmen nog niet versneld zonder stem p2', !lobby.stemSneller && lobby.eindigt === t + 20000);
  lobby.leave('p2', t);
  check('na vertrek p2 versnelt de stemtijd', lobby.stemSneller && lobby.eindigt === t + 10000, `${(lobby.eindigt - t) / 1000} s`);
  // Inactieve gast verwijderd tijdens stemmen: ook dan versnellen.
  const lobby2 = new Lobby({ maps: [{ id: 'a', naam: 'A', midden: [1, 2, 3] }], random: () => 0, log() {}, instellingen: { gastInactief: 1 } });
  t = 1000;
  lobby2.join({ id: 'p1', username: 'P1' }, () => {}, t);
  lobby2.join({ id: 'gast-1', username: 'Gast', gast: true }, () => {}, t);
  lobby2.bericht('p1', { t: 'stem', map: 'a' }, t);
  t += 1000; lobby2.tick(t);
  check('inactieve gast eruit, stemtijd versneld', !lobby2.spelers.has('gast-1') && lobby2.stemSneller && lobby2.eindigt < 1000 + 20000 && lobby2.eindigt > t);
}

{
  // Eén ingelogde speler + bot geeft geen punten (bots tellen niet mee voor het minimum).
  const punten = [];
  const lobby = new Lobby({
    maps: [{ id: 'a', naam: 'A', midden: [1, 2, 3] }], random: () => 0, isAdmin: () => true, log() {},
    geefPunten: (id, naam, p) => punten.push([id, p]),
    instellingen: { stemmen: 20, laden: 20, verspreiden: 10, spel: 10, golven: false, npcVraag: false, gastInactief: 0 },
  });
  let t = 1000;
  const post = {};
  const send = id => m => (post[id] ||= []).push(m);
  lobby.join({ id: 'p1', username: 'P1' }, send('p1'), t);
  lobby.bericht('p1', { t: 'admin', actie: 'bot+', aantal: 1 }, t);
  lobby.volgendeFase();   // stemmen -> laden
  lobby.bericht('p1', { t: 'geladen', map: lobby.map.id }, t);   // -> verspreiden
  lobby.volgendeFase();   // verspreiden -> spel
  check('spel met mens + bot', lobby.fase === 'spel' && lobby.deelnemers === 2 && !lobby.puntenRonde);
  lobby.volgendeFase();   // spel -> uitslag
  check('bot geeft geen punten aan de enige speler', punten.length === 0 && post.p1.some(m => m.t === 'uitslag' && m.puntenAan === false));
}

{
  // Beheerder maakt iemand tijdens het verspreiden toeschouwer: niet levend meer.
  const lobby = new Lobby({ maps: [{ id: 'a', naam: 'A', midden: [1, 2, 3] }], random: () => 0, isAdmin: () => true, log() {}, instellingen: { npcVraag: false } });
  let t = 1000;
  lobby.join({ id: 'p1', username: 'P1' }, () => {}, t);
  lobby.volgendeFase();
  lobby.bericht('p1', { t: 'geladen', map: lobby.map.id }, t);
  check('p1 levend in verspreiden', lobby.fase === 'verspreiden' && lobby.spelers.get('p1').levend);
  lobby.bericht('p1', { t: 'admin', actie: 'toeschouwer', id: 'p1' }, t);
  check('toeschouwer in verspreiden is niet levend', lobby.spelers.get('p1').rol === 'toeschouwer' && !lobby.spelers.get('p1').levend);
}

{
  // 'geladen' blijft idempotent, maar wordt per speler begrensd (max 5 keer per seconde).
  const lobby = new Lobby({ maps: [{ id: 'a', naam: 'A', midden: [1, 2, 3] }], random: () => 0, log() {}, instellingen: { npcVraag: false } });
  let t = 1000;
  lobby.join({ id: 'p1', username: 'P1' }, () => {}, t);
  lobby.volgendeFase();
  let calls = 0;
  lobby.rampenBijLaden = () => { calls++; };
  for (let i = 0; i < 8; i++) lobby.bericht('p1', { t: 'geladen', map: 'a' }, t);
  check('hooguit 5 wereld-hersends per seconde', calls === 5, String(calls));
  t += 1000;
  lobby.bericht('p1', { t: 'geladen', map: 'a' }, t);
  check('volgende seconde mag weer', calls === 6, String(calls));
}

{
  // Kapotte isAdmin of send mag de tick/state niet omgooien.
  const lobby = new Lobby({ maps: [{ id: 'a', naam: 'A', midden: [1, 2, 3] }], random: () => 0, isAdmin: () => { throw new Error('boem'); }, log() {} });
  const post = [];
  let t = 1000;
  lobby.join({ id: 'p1', username: 'P1' }, m => post.push(m), t);
  lobby.tick(t);
  check('toestand ondanks kapotte isAdmin', post.some(m => m.t === 'toestand' && m.jij === 'p1' && m.admin === false));
  lobby.bericht('p1', { t: 'admin', actie: 'volgende' }, t);
  check('kapotte isAdmin geeft foutbericht i.p.v. crash', lobby.fase === 'stemmen' && post.some(m => m.t === 'fout'));
  const lobby2 = new Lobby({ maps: [{ id: 'a', naam: 'A', midden: [1, 2, 3] }], random: () => 0, log() {} });
  lobby2.join({ id: 'p1', username: 'P1' }, () => { throw new Error('send kapot'); }, t);
  const post2 = [];
  lobby2.join({ id: 'p2', username: 'P2' }, m => post2.push(m), t);
  lobby2.tick(t);
  check('kapotte send blokkeert anderen niet', post2.some(m => m.t === 'toestand' && m.jij === 'p2'));
}

{
  // Rondevelden opruimen bij naar stemmen / leegloop.
  const lobby = new Lobby({ maps: [{ id: 'a', naam: 'A', midden: [1, 2, 3] }], random: () => 0, log() {} });
  lobby.speltijd = 123; lobby.golven = {}; lobby.eindfaseAan = true; lobby.deelnemers = 3; lobby.puntenRonde = true;
  lobby.naarStemmen();
  check('naarStemmen ruimt oude ronde op', lobby.golven === null && !lobby.eindfaseAan && lobby.speltijd === 0 && lobby.deelnemers === 0 && !lobby.puntenRonde);
  lobby.speltijd = 99; lobby.golven = {}; lobby.eindfaseAan = true;
  lobby.controleerLeeg();
  check('controleerLeeg ruimt oude ronde op', lobby.fase === 'wachten' && lobby.golven === null && !lobby.eindfaseAan && lobby.speltijd === 0);
}

// ---------- 4. net.js ----------
(async () => {
  class FakeWebSocket {
    static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3; static instanties = [];
    constructor(url) {
      this.url = url; this.readyState = FakeWebSocket.CONNECTING; this.binaryType = ''; this.verzonden = []; this.bufferedAmount = 0;
      FakeWebSocket.instanties.push(this);
    }
    send(data) { if (this.readyState !== FakeWebSocket.OPEN) throw new Error('niet open'); this.verzonden.push(data); }
    close(code = 1000, reden = '') {
      if (this.readyState === FakeWebSocket.CLOSED) return;
      this.readyState = FakeWebSocket.CLOSED;
      queueMicrotask(() => this.onclose?.({ code, reason: reden }));
    }
    open() { this.readyState = FakeWebSocket.OPEN; this.onopen?.(); }
    ontvangRaw(data) { this.onmessage?.({ data }); }
  }
  const OrigWS = globalThis.WebSocket;
  globalThis.WebSocket = FakeWebSocket;
  try {
    const { Verbinding } = await import('../../web/disasters/js/net.js');
    const maak = (opties = {}) => {
      const net = new Verbinding('ws://test/disasters/ws', { versie: null, hartslag: 0, verbindTimeout: 0, ...opties });
      return { net, ws: FakeWebSocket.instanties.at(-1) };
    };
    {
      const { net, ws } = maak();
      const events = [];
      net.on('toestand', t => events.push(['toestand', t.fase]));
      net.on('posities', b => events.push(['posities', b.byteLength]));
      net.on('blokken', b => events.push(['blokken', b.byteLength]));
      ws.open();
      check('null-JSON crasht net.js niet', (() => { try { ws.ontvangRaw('null'); ws.ontvangRaw('42'); ws.ontvangRaw('[]'); return true; } catch { return false; } })());
      check('leeg binair bericht crasht niet', (() => { try { ws.ontvangRaw(new ArrayBuffer(0)); return true; } catch { return false; } })());
      ws.ontvangRaw(Uint8Array.from([9, 0, 0]).buffer);
      ws.ontvangRaw(Uint8Array.from([1, 0, 0]).buffer);
      ws.ontvangRaw(Uint8Array.from([2, 0, 0]).buffer);
      ws.ontvangRaw(Uint8Array.from([3, 0, 0]).buffer);
      ws.ontvangRaw(Uint8Array.from([4, 0, 0]).buffer);
      check('bekende binaire types apart, onbekende genegeerd',
        JSON.stringify(events) === JSON.stringify([['posities', 3], ['blokken', 3], ['blokken', 3], ['blokken', 3]]), JSON.stringify(events));

      ws.ontvangRaw(JSON.stringify({ t: 'toestand', fase: 'stemmen', ronde: 1, eindigt: Date.now() + 1000 }));
      check('ontbrekende servertijd geeft geen NaN-klok', Number.isFinite(net.verschil) && Number.isFinite(net.servertijd()) && Number.isFinite(net.resterend()));
      check('verder geen toestand bij null/rommel', events.filter(e => e[0] === 'toestand').length === 1);
      net.stop();
    }
    {
      // Een listener die gooit mag status/reconnect niet blokkeren.
      const { net, ws } = maak();
      const status = [];
      const oudeError = console.error;
      console.error = () => {};
      try {
        net.on('status', () => { throw new Error('listener kapot'); });
        net.on('status', s => status.push(s));
        ws.open();
      } finally { console.error = oudeError; }
      check('kapotte listener blokkeert andere listeners niet', net.status === 'open' && status.includes('open'));
      net.stop();
    }
    {
      // Lege versie van de server is ook een verschil; ontbrekend veld (oude server) niet.
      const { net, ws } = maak({ versie: 'v1' });
      const versies = [];
      net.on('versie', v => versies.push(v));
      ws.open();
      ws.ontvangRaw(JSON.stringify({ t: 'toestand', fase: 'stemmen', servertijd: Date.now(), versie: '' }));
      check('lege serverversie geeft versie-mismatch', net.status === 'versie' && versies.length === 1 && versies[0].versie === '');
      net.stop();
      const { net: net2, ws: ws2 } = maak({ versie: 'v1' });
      const toestanden = [];
      net2.on('toestand', t => toestanden.push(t));
      ws2.open();
      ws2.ontvangRaw(JSON.stringify({ t: 'toestand', fase: 'stemmen', servertijd: Date.now() }));
      check('oude server zonder versieveld blijft bruikbaar', net2.status === 'open' && toestanden.length === 1);
      net2.stop();
    }
  } finally {
    globalThis.WebSocket = OrigWS;
  }

  // ---------- 5. Echte WebSocket-server ----------
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'disasters-audit-ws-'));
  const { header, blocks } = kleineKaart('test');
  fs.writeFileSync(path.join(dir, 'test.vdm'), encodeMap(header, blocks));
  const server = http.createServer((req, res) => { res.statusCode = 404; res.end(); });
  const logs = [];
  const dis = attachDisasters(server, {
    mapsDir: dir,
    getUser: req => {
      const m = /(?:^|;\s*)test=([a-z0-9]+)/.exec(req.headers.cookie || '');
      return m ? { id: m[1], username: m[1].toUpperCase() } : null;
    },
    isAdmin: () => true,
    geefPunten() {},
    versie: 'test-audit',
    log: (...a) => logs.push(a.join(' ')),
    instellingen: { stemmen: 20, laden: 20, verspreiden: 20, spel: 30, uitslag: 5, golven: false, npcVraag: false, gastInactief: 0 },
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const host = `127.0.0.1:${server.address().port}`;
  const sockets = [];
  const verbind = id => new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://${host}/disasters/ws`, { headers: { cookie: `test=${id}`, origin: `http://${host}` } });
    sockets.push(ws);
    ws.post = [];
    ws.on('message', (d, binair) => { if (!binair) ws.post.push(JSON.parse(d.toString())); });
    ws.on('open', () => resolve(ws));
    ws.on('error', reject);
  });
  const laatste = ws => ws.post.filter(m => m.t === 'toestand').at(-1);
  try {
    // Een vervangen verbinding (tweede tabblad) mag, zolang het sluiten duurt, niet meer voor de speler praten.
    const a1 = await verbind('a');
    check('eerste verbinding open', await wachtTot(() => laatste(a1)?.jij === 'a'));
    a1._socket.pause();   // sluitframe van de server niet lezen: oude socket blijft client-side OPEN
    const a2 = await verbind('a');
    check('tweede verbinding neemt over', await wachtTot(() => laatste(a2)?.jij === 'a'));
    a2.send(JSON.stringify({ t: 'admin', actie: 'volgende' }));
    check('naar laden', await wachtTot(() => dis.lobby.fase === 'laden'));
    const kaart = dis.lobby.map.id, ronde = dis.lobby.ronde;
    a2.send(JSON.stringify({ t: 'geladen', map: kaart, ronde }));
    check('naar verspreiden', await wachtTot(() => dis.lobby.fase === 'verspreiden'));
    a2.send(JSON.stringify({ t: 'admin', actie: 'volgende' }));
    check('naar spel', await wachtTot(() => dis.lobby.fase === 'spel'));
    const pos = Buffer.alloc(POS.bytes);
    pos.writeUInt8(1, 0); pos.writeFloatLE(30.5, 2); pos.writeFloatLE(13, 6); pos.writeFloatLE(52.5, 10);
    try { a1.send(pos); } catch { /* client kan intussen sluiten */ }
    await wacht(120);
    check('oude verbinding kan geen positie meer sturen', dis.lobby.spelers.get('a')?.pos === null);

    // Fout in tick of berichtverwerking mag de server niet laten vallen.
    const echtTick = dis.lobby.tick.bind(dis.lobby);
    dis.lobby.tick = () => { throw new Error('tick boem'); };
    await wacht(80);
    dis.lobby.tick = echtTick;
    check('fout in tick wordt gelogd en opgevangen', logs.some(l => l.includes('tick faalde')), logs.join(' | ').slice(0, 300));

    const echtBericht = dis.lobby.bericht.bind(dis.lobby);
    dis.lobby.bericht = () => { throw new Error('bericht boem'); };
    a2.send(JSON.stringify({ t: 'stem', map: kaart }));
    await wacht(80);
    dis.lobby.bericht = echtBericht;
    check('fout in bericht wordt gelogd, socket blijft open', a2.readyState === WebSocket.OPEN && logs.some(l => l.includes('bericht verwerken faalde')));
    a1._socket.resume();
  } catch (e) {
    for (const ws of sockets) { try { ws.terminate(); } catch { /* */ } }
    try { dis.close(); } catch { /* */ }
    try { server.close(); } catch { /* */ }
    fs.rmSync(dir, { recursive: true, force: true });
    throw e;
  }
  for (const ws of sockets) { try { ws.terminate(); } catch { /* al weg */ } }
  dis.close();
  await new Promise(r => server.close(r));
  fs.rmSync(dir, { recursive: true, force: true });

  console.log(`server-audit: ${ok} controles ok`);
})().catch(e => { console.error('FOUT', e); process.exit(1); });
