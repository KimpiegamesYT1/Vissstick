// Test van de Disasters-lobby (modules/disasters/lobby.js) en de WebSocket (server.js).
//   node scripts/disasters/test-lobby.js
// Deel 1: de lobby met een nepklok (alle fases, stemmen, laat binnenkomen, dood, punten, terugkomen).
// Deel 2: een echte http-server met de WebSocket en een paar nep-browsers (inloggen, Origin, tweede tabblad, verloop).

const assert = require('assert');
const http = require('http');
const { WebSocket } = require('ws');
const { Lobby } = require('../../modules/disasters/lobby');
const { attachDisasters } = require('../../modules/disasters/server');

let ok = 0;
const check = (naam, v) => { assert.ok(v, naam); ok++; };

// ---------- Deel 1: lobby met nepklok ----------
{
  const maps = [{ id: 'a', naam: 'A', midden: [1, 2, 3] }, { id: 'b', naam: 'B', midden: [4, 5, 6] }];
  const punten = [];
  const lobby = new Lobby({ maps, geefPunten: (id, naam, p) => punten.push([id, p]), isAdmin: id => id === 'admin', random: () => 0 });
  const post = {};   // id -> berichten
  const send = id => m => (post[id] ||= []).push(m);
  const laatst = id => post[id].filter(m => m.t === 'toestand').at(-1);
  let t = 1000;
  const tik = s => { t += s * 1000; lobby.tick(t); };

  lobby.join({ id: 'p1', username: 'Een' }, send('p1'), t); lobby.tick(t);
  check('eerste speler start het stemmen', lobby.fase === 'stemmen');
  lobby.join({ id: 'p2', username: 'Twee' }, send('p2'), t);
  lobby.bericht('p1', { t: 'stem', map: 'b' }); lobby.bericht('p2', { t: 'stem', map: 'b' });
  lobby.bericht('p2', { t: 'stem', map: 'bestaat-niet' });
  lobby.tick(t);
  check('stemmen geteld', laatst('p1').maps.find(m => m.id === 'b').stemmen === 2);
  tik(20);
  check('na 20 s laden, map b gekozen', lobby.fase === 'laden' && lobby.map.id === 'b');
  lobby.bericht('p1', { t: 'geladen', map: 'b' });
  check('wacht op p2', lobby.fase === 'laden');
  lobby.bericht('p2', { t: 'geladen', map: 'b' });
  check('iedereen geladen → verspreiden', lobby.fase === 'verspreiden');
  lobby.join({ id: 'p3', username: 'Drie' }, send('p3'), t);
  check('laat binnenkomen tijdens verspreiden = speler', lobby.spelers.get('p3').rol === 'speler');
  lobby.bericht('p3', { t: 'geladen', map: 'b' });
  check('p3 na laden levend', lobby.spelers.get('p3').levend);
  lobby.bericht('p1', { t: 'dood', oorzaak: 'val' });
  check('dood tijdens verspreiden telt niet', lobby.spelers.get('p1').levend);
  tik(10);
  check('spel met 3 deelnemers en punten', lobby.fase === 'spel' && lobby.deelnemers === 3 && lobby.puntenRonde);
  lobby.join({ id: 'p4', username: 'Vier' }, send('p4'), t);
  check('binnenkomen tijdens spel = toeschouwer', lobby.spelers.get('p4').rol === 'toeschouwer' && !lobby.spelers.get('p4').deelnemer);
  lobby.bericht('p1', { t: 'dood', oorzaak: 'tornado' });
  check('dood → toeschouwer', lobby.spelers.get('p1').rol === 'toeschouwer' && !lobby.spelers.get('p1').levend);
  check('doodsbericht naar iedereen', post.p4.some(m => m.t === 'dood' && m.id === 'p1'));
  // p2 valt weg en komt op tijd terug; p3 valt weg en komt niet terug.
  lobby.leave('p2', t); lobby.leave('p3', t);
  tik(5);
  lobby.join({ id: 'p2', username: 'Twee' }, send('p2'), t);
  check('terugkomen binnen 10 s: nog levend', lobby.spelers.get('p2').levend);
  tik(6);
  check('niet teruggekomen: weg', !lobby.spelers.has('p3'));
  check('p3 telt als dood', post.p1.some(m => m.t === 'dood' && m.id === 'p3' && m.oorzaak === 'verliet het spel'));
  lobby.bericht('p1', { t: 'admin', actie: 'volgende' });
  check('geen admin: niets', lobby.fase === 'spel');
  tik(180);
  check('tijd op → uitslag', lobby.fase === 'uitslag');
  check('200 punten voor de overlever', punten.length === 1 && punten[0][0] === 'p2' && punten[0][1] === 200);
  const uitslag = post.p4.find(m => m.t === 'uitslag');
  check('uitslag naar iedereen', uitslag && uitslag.overlevers.length === 1 && uitslag.puntenAan);
  tik(8);
  check('daarna weer stemmen, iedereen speler', lobby.fase === 'stemmen' && [...lobby.spelers.values()].every(s => s.rol === 'speler'));

  // Eén deelnemer: geen punten. Alle deelnemers dood: meteen uitslag.
  lobby.leave('p2', t); lobby.leave('p4', t);
  tik(20); lobby.bericht('p1', { t: 'geladen', map: lobby.map.id }); tik(10);
  check('spel met 1 deelnemer zonder punten', lobby.fase === 'spel' && lobby.deelnemers === 1 && !lobby.puntenRonde);
  lobby.bericht('p1', { t: 'dood', oorzaak: 'x' });
  check('iedereen dood → uitslag', lobby.fase === 'uitslag');
  check('geen nieuwe punten', punten.length === 1);
  lobby.leave('p1', t); lobby.tick(t);
  check('niemand meer → wachten', lobby.fase === 'wachten' && lobby.spelers.size === 0);

  // Admin: bots, timers, volgende fase, vol.
  lobby.join({ id: 'admin', username: 'Beheer' }, send('admin'), t);
  lobby.bericht('admin', { t: 'admin', actie: 'timers', spel: 30, stemmen: 0 });
  check('timers (ongeldige genegeerd)', lobby.cfg.spel === 30 && lobby.cfg.stemmen === 20);
  lobby.bericht('admin', { t: 'admin', actie: 'bot+', aantal: 25 });
  check('bots tot het maximum van 20', lobby.spelers.size === 20);
  lobby.join({ id: 'mens', username: 'Mens' }, send('mens'), t);
  check('bot maakt plaats voor een mens', lobby.spelers.size === 20 && lobby.spelers.has('mens'));
  lobby.bericht('admin', { t: 'admin', actie: 'volgende' });
  check('volgende fase: laden', lobby.fase === 'laden');
  lobby.bericht('admin', { t: 'admin', actie: 'bot-' });
  lobby.bericht('admin', { t: 'admin', actie: 'bot+', aantal: 18 });
  check('bots die tijdens het laden binnenkomen zijn meteen geladen', [...lobby.spelers.values()].filter(s => s.bot).every(s => s.geladen));
  lobby.bericht('admin', { t: 'admin', actie: 'punten', aan: false });
  lobby.bericht('admin', { t: 'geladen', map: lobby.map.id }); lobby.bericht('mens', { t: 'geladen', map: lobby.map.id });
  lobby.bericht('admin', { t: 'admin', actie: 'volgende' });
  check('punten uit: geen punten ondanks 20 deelnemers', lobby.fase === 'spel' && lobby.deelnemers === 20 && !lobby.puntenRonde);
}

// ---------- Deel 1b: gasten ----------
{
  const punten = [];
  const lobby = new Lobby({ maps: [{ id: 'a', naam: 'A', midden: [1, 2, 3] }], geefPunten: (id, naam, p) => punten.push([id, p]), random: () => 0 });
  let t = 1000;
  const niets = () => {};
  lobby.join({ id: 'p1', username: 'Een' }, niets, t);
  lobby.join({ id: 'gast-1', username: 'Gast 1', gast: true }, niets, t);
  lobby.tick(t); t += 21000; lobby.tick(t);
  lobby.bericht('p1', { t: 'geladen', map: 'a' }); lobby.bericht('gast-1', { t: 'geladen', map: 'a' });
  t += 11000; lobby.tick(t);
  check('speler + gast: 2 deelnemers maar geen punten', lobby.fase === 'spel' && lobby.deelnemers === 2 && !lobby.puntenRonde);
  lobby.join({ id: 'p2', username: 'Twee' }, niets, t);
  t += 300000; lobby.tick(t); t += 30000; lobby.tick(t);   // uitslag, nieuwe ronde stemmen
  t += 21000; lobby.tick(t);
  for (const id of ['p1', 'p2', 'gast-1']) lobby.bericht(id, { t: 'geladen', map: 'a' });
  t += 11000; lobby.tick(t);
  check('twee spelers + gast: punten aan', lobby.fase === 'spel' && lobby.deelnemers === 3 && lobby.puntenRonde);
  t += 300000; lobby.tick(t);
  check('gast krijgt geen punten', punten.length === 2 && punten.every(([id]) => !id.startsWith('gast')));
}

// ---------- Deel 2: echte WebSocket ----------
(async () => {
  const server = http.createServer((req, res) => { res.statusCode = 404; res.end(); });
  const punten = [];
  const dis = attachDisasters(server, {
    getUser: req => {
      const m = /(?:^|;\s*)test=([a-z0-9]+)/.exec(req.headers.cookie || '');
      return m ? { id: m[1], username: m[1].toUpperCase() } : null;
    },
    isAdmin: id => id === 'admin',
    geefPunten: (id, naam, p) => punten.push([id, p]),
    instellingen: { stemmen: 0.3, verspreiden: 0.3, spel: 0.5, uitslag: 0.3 },
    log: () => {},
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const poort = server.address().port;
  const host = `127.0.0.1:${poort}`;

  const verbind = (id, origin = `http://${host}`, query = '') => new Promise((resolve) => {
    const ws = new WebSocket(`ws://${host}/disasters/ws${query}`, { headers: { cookie: id ? `test=${id}` : '', origin } });
    ws.post = [];
    ws.on('message', d => ws.post.push(JSON.parse(d)));
    ws.on('open', () => resolve(ws));
    ws.on('unexpected-response', (req, res) => resolve({ geweigerd: res.statusCode }));
    ws.on('close', (code) => { ws.sluitcode = code; });
  });
  const wacht = ms => new Promise(r => setTimeout(r, ms));
  const totFase = async (ws, fase, max = 3000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < max) { if (ws.post.filter(m => m.t === 'toestand').at(-1)?.fase === fase) return true; await wacht(20); }
    return false;
  };

  check('zonder login geweigerd (401)', (await verbind(null)).geweigerd === 401);
  check('andere site geweigerd (403)', (await verbind('a', 'https://kwaad.example')).geweigerd === 403);
  const a = await verbind('a'), b = await verbind('b');
  check('toestand ontvangen met jij', await totFase(a, 'stemmen') && a.post.at(-1).jij === 'a');
  const a2 = await verbind('a');
  await wacht(100);
  check('tweede tabblad sluit het eerste (4000)', a.sluitcode === 4000 && a2.readyState === WebSocket.OPEN);
  a2.send(JSON.stringify({ t: 'stem', map: 'complex' }));
  check('naar laden', await totFase(b, 'laden'));
  const kaart = b.post.at(-1).map;
  check('map met midden', kaart.id === 'complex' && kaart.midden.length === 3);
  a2.send(JSON.stringify({ t: 'geladen', map: kaart.id })); b.send(JSON.stringify({ t: 'geladen', map: kaart.id }));
  check('verspreiden', await totFase(b, 'verspreiden'));
  check('spel', await totFase(b, 'spel'));
  b.send(JSON.stringify({ t: 'dood', oorzaak: 'test' }));
  check('uitslag', await totFase(b, 'uitslag'));
  check('punten voor a', punten.length === 1 && punten[0][0] === 'a');
  b.send('{kapot'); b.send(Buffer.from([1, 2, 3]));
  await wacht(50);
  check('kapotte berichten negeren', b.readyState === WebSocket.OPEN);
  for (let i = 0; i < 80; i++) b.send('{}');
  await wacht(150);
  check('te veel berichten: gesloten (4002)', b.sluitcode === 4002);
  // Gast: zonder cookie binnen, veilige naam, geen punten en telt niet mee voor het minimum.
  const g = await verbind(null, undefined, '?gast=Fl<b>oris');
  await wacht(100);
  const gs = [...dis.lobby.spelers.values()].find(s => s.gast);
  check('gast zonder login binnen', g.readyState === WebSocket.OPEN && gs && gs.id.startsWith('gast-') && gs.naam === 'Flboris (gast)');
  const gc = await verbind('a', undefined, '?gast');
  await wacht(100);
  check('?gast met cookie blijft gast (eigen speler naast a)', gc.readyState === WebSocket.OPEN && a2.readyState === WebSocket.OPEN);
  g.close(); gc.close();
  a2.close();
  await wacht(100);
  check('leeg → wachten', dis.lobby.fase === 'wachten');
  dis.close(); server.close();
  console.log(`lobby: ${ok} controles ok`);
})().catch(e => { console.error('FOUT', e); process.exit(1); });
