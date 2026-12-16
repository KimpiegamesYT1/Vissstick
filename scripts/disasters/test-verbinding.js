// Test: verbinding, versie-handshake, hartslag en de robuuste 'geladen'-handshake.
//   node scripts/disasters/test-verbinding.js
// 1. Versiehash en lobby: versie in de toestand, oude-ronde-'geladen' negeren, dubbel 'geladen' idempotent,
//    laat geladen na de laadtimer alsnog levend in het verspreiden.
// 2. net.js met een nep-WebSocket: versieverschil stopt de verbinding (+ 'versie'-event), stuur geeft false als de
//    verbinding niet open is, dode verbinding en vastloper bij verbinden worden opnieuw geprobeerd, ping/pong houdt
//    een gezonde verbinding in leven.
// 3. Echte http-server + WebSocket: versie in toestand, ping/pong, 'geladen' met oude ronde, reconnect tijdens
//    laden/verspreiden/spel en het opnieuw bijhalen van de wereld na terugkomen.

const assert = require('assert');
const http = require('http');
const { WebSocket } = require('ws');
const { Lobby } = require('../../modules/disasters/lobby');
const { attachDisasters } = require('../../modules/disasters/server');
const { berekenVersie } = require('../../modules/disasters/versie');

let ok = 0;
const check = (naam, v, uitleg = '') => { assert.ok(v, `${naam}${uitleg ? `: ${uitleg}` : ''}`); ok++; };
const wacht = ms => new Promise(r => setTimeout(r, ms));
const wachtTot = async (fn, max = 2500, stap = 10) => {
  const t0 = Date.now();
  while (Date.now() - t0 < max) { if (fn()) return true; await wacht(stap); }
  return false;
};

// ---------- 1. Versie + lobby ----------
{
  const v = berekenVersie();
  check('versie is een korte hash en blijft gelijk', /^[0-9a-f]{12}$/.test(v) && berekenVersie() === v, v);

  const lobby = new Lobby({
    maps: [{ id: 'a', naam: 'A', midden: [1, 2, 3] }], random: () => 0, versie: 'test-versie-lobby',
    instellingen: { stemmen: 1, laden: 1, verspreiden: 5, spel: 5, golven: false, gastInactief: 0 },
  });
  const post = {};
  const send = id => m => (post[id] ||= []).push(m);
  let t = 1000;
  lobby.join({ id: 'p1', username: 'Een' }, send('p1'), t);
  lobby.join({ id: 'p2', username: 'Twee' }, send('p2'), t);
  lobby.tick(t);
  check('toestand heeft de versie', lobby.snapshot().versie === 'test-versie-lobby');
  lobby.volgendeFase();   // stemmen -> laden
  const ronde = lobby.ronde;
  check('laden', lobby.fase === 'laden' && lobby.map.id === 'a');
  lobby.bericht('p1', { t: 'geladen', map: 'a', ronde: ronde - 1 }, t);
  check('geladen met oude ronde wordt genegeerd', !lobby.spelers.get('p1').geladen && lobby.fase === 'laden');
  lobby.bericht('p1', { t: 'geladen', map: 'a', ronde }, t);
  check('p1 geladen', lobby.spelers.get('p1').geladen && lobby.fase === 'laden');
  t += 2000; lobby.tick(t);   // laadtimer verstrijkt terwijl p2 nog laadt
  check('laadtimer → verspreiden', lobby.fase === 'verspreiden' && !lobby.spelers.get('p2').geladen && !lobby.spelers.get('p2').levend);
  lobby.bericht('p2', { t: 'geladen', map: 'a', ronde }, t);
  check('laat geladen tijdens verspreiden wordt alsnog levend', lobby.spelers.get('p2').geladen && lobby.spelers.get('p2').levend);
  const voor = post.p1.length;
  lobby.bericht('p2', { t: 'geladen', map: 'a', ronde }, t);
  check('dubbele geladen is idempotent (blijft verspreiden, p2 levend)', lobby.fase === 'verspreiden' && lobby.spelers.get('p2').levend && post.p1.length >= voor);
}

// ---------- 2. net.js met nep-WebSocket ----------
(async () => {
  class FakeWebSocket {
    static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
    static instanties = [];
    constructor(url) {
      this.url = url; this.readyState = FakeWebSocket.CONNECTING; this.binaryType = '';
      this.verzonden = []; this.bufferedAmount = 0; this.sluitcode = null;
      FakeWebSocket.instanties.push(this);
    }
    send(data) {
      if (this.readyState !== FakeWebSocket.OPEN) throw new Error('niet open');
      this.verzonden.push(typeof data === 'string' ? JSON.parse(data) : data);
    }
    close(code = 1000, reden = '') {
      if (this.readyState === FakeWebSocket.CLOSED) return;
      this.readyState = FakeWebSocket.CLOSED; this.sluitcode = code;
      queueMicrotask(() => this.onclose?.({ code, reason: reden }));
    }
    open() { this.readyState = FakeWebSocket.OPEN; this.onopen?.(); }
    ontvang(obj) { this.onmessage?.({ data: typeof obj === 'string' ? obj : JSON.stringify(obj) }); }
    serverSluit(code) { this.readyState = FakeWebSocket.CLOSED; this.sluitcode = code; this.onclose?.({ code, reason: '' }); }
  }
  const OrigWebSocket = globalThis.WebSocket;
  globalThis.WebSocket = FakeWebSocket;
  try {
    const { Verbinding } = await import('../../web/disasters/js/net.js');
    const nieuw = opties => {
      const net = new Verbinding('ws://test/disasters/ws', { versie: 'v1', hartslag: 0, verbindTimeout: 0, ...opties });
      return { net, ws: FakeWebSocket.instanties.at(-1) };
    };
    const toestand = (versie, extra = {}) => ({ t: 'toestand', fase: 'stemmen', servertijd: Date.now(), ronde: 1, ...(versie === undefined ? {} : { versie }), ...extra });

    // Versie gelijk: toestand komt gewoon door en stuur werkt alleen als de verbinding open is.
    {
      const { net, ws } = nieuw({ versie: 'v1' });
      const statussen = [], toestanden = [], versies = [];
      net.on('status', s => statussen.push(s)); net.on('toestand', t => toestanden.push(t)); net.on('versie', v => versies.push(v));
      check('stuur zonder open verbinding geeft false', net.stuur({ t: 'stem', map: 'a' }) === false);
      ws.open();
      check('open-status', net.status === 'open' && statussen.includes('open'));
      ws.ontvang(toestand('v1'));
      check('toestand met dezelfde versie komt aan', toestanden.length === 1 && net.toestand?.fase === 'stemmen' && !versies.length);
      check('stuur met open verbinding geeft true', net.stuur({ t: 'stem', map: 'a' }) === true && ws.verzonden.at(-1).t === 'stem');
      ws.serverSluit(4000);
      check('fataal 4000: elders, geen herverbinden', net.status === 'elders' && net.gestopt && net.stuur({ t: 'ping' }) === false);
      net.stop();
    }

    // Versie verschillend (en ontbrekende eigen versie): stopt, geen toestand, wel 'versie'.
    for (const [eigen, serverVersie] of [['oud', 'nieuw'], ['', 'nieuw']]) {
      const voor = FakeWebSocket.instanties.length;
      const { net, ws } = nieuw({ versie: eigen });
      const toestanden = [], versies = [], statussen = [];
      net.on('toestand', t => toestanden.push(t)); net.on('versie', v => versies.push(v)); net.on('status', s => statussen.push(s));
      ws.open();
      ws.ontvang(toestand(serverVersie));
      check(`versieverschil (${JSON.stringify(eigen)}): naar status versie`, net.status === 'versie' && statussen.includes('versie'));
      check('versieverschil: geen toestand verwerkt', toestanden.length === 0 && net.toestand === null);
      check('versieverschil: versie-event met beide versies', versies.length === 1 && versies[0].versie === serverVersie && versies[0].eigen === eigen);
      check('versieverschil: verbinding gesloten zonder nieuwe poging', net.gestopt && ws.sluitcode === 1000);
      await wacht(50);
      check('versieverschil: geen reconnect', FakeWebSocket.instanties.length === voor + 1);
      net.stop();
    }

    // Oudere server zonder versieveld: geen mismatch.
    {
      const { net, ws } = nieuw({ versie: 'v1' });
      const toestanden = [];
      net.on('toestand', t => toestanden.push(t));
      ws.open(); ws.ontvang(toestand(undefined, { fase: 'laden' }));
      check('server zonder versieveld blijft bruikbaar', toestanden.length === 1 && net.status === 'open');
      net.stop();
    }

    // Vastloper bij het verbinden: time-out en opnieuw proberen.
    {
      const voor = FakeWebSocket.instanties.length;
      const { net } = nieuw({ versie: null, verbindTimeout: 40 });
      net.wachttijd = 15;
      const opnieuw = await wachtTot(() => FakeWebSocket.instanties.length > voor + 1, 600);
      check('verbindings-timeout probeert opnieuw', opnieuw && net.status !== 'open');
      const tweede = FakeWebSocket.instanties.at(-1); tweede.open();
      check('tweede poging wordt open', net.status === 'open');
      net.stop();
    }

    // Hartslag: gezonde verbinding blijft (pong), stille verbinding wordt vervangen.
    {
      const voor = FakeWebSocket.instanties.length;
      const { net, ws } = nieuw({ versie: null, pingElke: 25, dodeNa: 120, hartslag: 15 });
      ws.open(); net.wachttijd = 15;
      let beantwoord = 0;
      const ponger = setInterval(() => {
        const w = FakeWebSocket.instanties.at(-1);
        for (let i = beantwoord; i < w.verzonden.length; i++) {
          if (w.verzonden[i].t === 'ping') { w.ontvang({ t: 'pong', servertijd: Date.now() }); beantwoord++; }
        }
      }, 8);
      await wacht(180);
      clearInterval(ponger);
      check('ping wordt verstuurd en pong houdt de verbinding open', beantwoord >= 2 && net.status === 'open' && FakeWebSocket.instanties.length === voor + 1);

      const voor2 = FakeWebSocket.instanties.length;
      const { net: net2, ws: ws2 } = nieuw({ versie: null, pingElke: 25, dodeNa: 100, hartslag: 15 });
      ws2.open(); net2.wachttijd = 15;
      const vervangen = await wachtTot(() => FakeWebSocket.instanties.length > voor2 + 1, 800);
      check('stille verbinding wordt als dood gezien en opnieuw geprobeerd', vervangen && ws2.readyState === FakeWebSocket.CLOSED);
      net.stop(); net2.stop();
    }

    // Binary blijft werken: posities/blokken op de eerste byte.
    {
      const { net, ws } = nieuw({ versie: null });
      const ontvangen = [];
      net.on('posities', b => ontvangen.push(['posities', b.byteLength]));
      net.on('blokken', b => ontvangen.push(['blokken', b.byteLength]));
      ws.open();
      ws.onmessage({ data: Uint8Array.from([1, 0, 0]).buffer });
      ws.onmessage({ data: Uint8Array.from([3, 0, 0]).buffer });
      check('binaire berichten blijven gescheiden', JSON.stringify(ontvangen) === JSON.stringify([['posities', 3], ['blokken', 3]]));
      net.stop();
    }
  } finally {
    globalThis.WebSocket = OrigWebSocket;
  }

  // ---------- 3. Echte WebSocket-server ----------
  const server = http.createServer((req, res) => { res.statusCode = 404; res.end(); });
  const dis = attachDisasters(server, {
    getUser: req => {
      const m = /(?:^|;\s*)test=([a-z0-9]+)/.exec(req.headers.cookie || '');
      return m ? { id: m[1], username: m[1].toUpperCase() } : null;
    },
    isAdmin: id => id === 'admin',
    geefPunten() {},
    instellingen: { stemmen: 5, laden: 5, verspreiden: 5, spel: 5, uitslag: 5, golven: false, gastInactief: 0 },
    versie: 'test-versie-abc',
    log: () => {},
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const host = `127.0.0.1:${server.address().port}`;
  const sockets = [];
  const verbind = id => new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://${host}/disasters/ws`, { headers: { cookie: `test=${id}`, origin: `http://${host}` } });
    sockets.push(ws);
    ws.post = []; ws.bin = [];
    ws.on('message', (d, binair) => { if (!binair) ws.post.push(JSON.parse(d.toString())); else ws.bin.push(d); });
    ws.on('open', () => resolve(ws));
    ws.on('error', reject);
  });
  const laatste = ws => ws.post.filter(m => m.t === 'toestand').at(-1);
  const wachtFase = (ws, fase) => wachtTot(() => laatste(ws)?.fase === fase);
  const stuur = (ws, m) => ws.send(JSON.stringify(m));
  try {
    const admin = await verbind('admin');
    const b = await verbind('b');
    check('eerste toestand komt aan met versie', await wachtTot(() => laatste(admin)?.fase === 'stemmen' && laatste(b)?.fase === 'stemmen'));
    check('toestand en server gebruiken dezelfde versie', laatste(admin).versie === 'test-versie-abc' && dis.versie === 'test-versie-abc');

    stuur(admin, { t: 'ping' });
    check('ping krijgt pong met servertijd', await wachtTot(() => admin.post.some(m => m.t === 'pong' && Number.isFinite(m.servertijd))));

    stuur(admin, { t: 'admin', actie: 'volgende' });
    check('naar laden', await wachtFase(admin, 'laden') && await wachtFase(b, 'laden'));
    const kaart = laatste(admin).map.id, ronde = laatste(admin).ronde;

    stuur(b, { t: 'geladen', map: kaart, ronde: ronde - 1 });
    await wacht(80);
    check('geladen van een oude ronde wordt genegeerd', dis.lobby.fase === 'laden' && !dis.lobby.spelers.get('b').geladen);

    // b valt weg en komt terug tijdens laden: nieuwe verbinding moet 'geladen' opnieuw kunnen melden.
    b.close();
    check('weggevallen speler is uit de lobby (laden)', await wachtTot(() => !dis.lobby.spelers.has('b')));
    const b2 = await verbind('b');
    check('reconnect tijdens laden krijgt de toestand', await wachtTot(() => laatste(b2)?.fase === 'laden' && laatste(b2)?.jij === 'b'));
    stuur(b2, { t: 'geladen', map: kaart, ronde });
    check('geladen na reconnect telt', await wachtTot(() => dis.lobby.spelers.get('b')?.geladen === true));
    stuur(admin, { t: 'geladen', map: kaart, ronde });
    check('beide geladen → verspreiden', await wachtFase(admin, 'verspreiden') && await wachtFase(b2, 'verspreiden'));

    stuur(b2, { t: 'geladen', map: kaart, ronde });
    await wacht(80);
    check('dubbele geladen in verspreiden verstoort niets', dis.lobby.fase === 'verspreiden' && dis.lobby.spelers.get('b')?.levend === true);

    // Reconnect tijdens verspreiden: speler is even weg uit de lobby; opnieuw geladen maken hem weer levend.
    b2.close();
    check('weg in verspreiden: speler weg uit lobby', await wachtTot(() => !dis.lobby.spelers.has('b')));
    const b3 = await verbind('b');
    check('reconnect in verspreiden nog niet geladen', await wachtTot(() => laatste(b3)?.fase === 'verspreiden' && laatste(b3)?.jij === 'b')
      && dis.lobby.spelers.get('b')?.geladen === false && dis.lobby.spelers.get('b')?.levend === false);
    stuur(b3, { t: 'geladen', map: kaart, ronde });
    check('geladen in verspreiden maakt alsnog levend', await wachtTot(() => dis.lobby.spelers.get('b')?.levend === true
      && laatste(b3)?.spelers.find(s => s.id === 'b')?.levend === true));

    stuur(admin, { t: 'admin', actie: 'volgende' });
    check('naar spel', await wachtFase(b3, 'spel') && await wachtFase(admin, 'spel'));
    b3.close();
    check('weg in spel: plek blijft even bewaard', await wachtTot(() => dis.lobby.spelers.get('b')?.verbonden === false));
    const b4 = await verbind('b');
    check('reconnect in spel: levend en dezelfde ronde', await wachtTot(() => laatste(b4)?.fase === 'spel' && laatste(b4)?.jij === 'b')
      && laatste(b4).spelers.find(s => s.id === 'b')?.levend === true && dis.lobby.spelers.get('b').levend === true);
    check('reconnect in spel: wereld/rampen opnieuw bijgehaald', await wachtTot(() => b4.post.some(m => m.t === 'rampen')));

    for (const ws of [admin, b4]) { try { ws.close(); } catch { /* al weg */ } }
    dis.close();
    await new Promise(r => server.close(r));
  } catch (e) {
    for (const ws of sockets) { try { ws.close(); } catch { /* al weg */ } }
    try { dis.close(); } catch { /* */ }
    try { server.close(); } catch { /* */ }
    throw e;
  }

  console.log(`verbinding: ${ok} controles ok`);
})().catch(e => { console.error('FOUT', e); process.exit(1); });
