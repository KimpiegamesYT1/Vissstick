/**
 * Disasters: de WebSocket op /disasters/ws (plan: docs/disasters/plan-multiplayer.md, stap 1).
 *
 * Hangt aan de bestaande http-server van de bot (bot.js). Met de casino-cookie (getUser van casinoWeb) speel je als je
 * account; zonder geldige sessie speel je automatisch als gast (id gast-…). Een tweede verbinding van dezelfde speler
 * sluit de oude (code 4000). De lobby (lobby.js) tikt 20 keer per seconde; dat kost niets zolang er niemand is.
 *
 * Gasten: /disasters/ws?gast=Naam geeft een gast met een eigen naam, ook als je wel ingelogd bent; zo kun je met twee
 * tabbladen in één browser spelen. Zonder ?gast krijg je een gastnaam "Gast 1234". Gasten krijgen nooit punten en tellen
 * niet mee voor het minimum aantal deelnemers voor punten. Ze hebben geen voorrang: is de lobby vol, dan maakt een gast
 * plaats voor een ingelogde speler (code 4003). Gasten die cfg.gastInactief seconden niets doen, gaan eruit (code 4004).
 *
 * Sluitcodes: 4000 elders geopend · 4001 lobby vol · 4002 te veel berichten · 4003 plaats gemaakt · 4004 inactief
 *             4005 nog niet open (binnenkort) · 4006 te lang op de achtergrond tijdens een ronde · alleen de beheerder
 *             en verbindingen vanaf de eigen machine mogen al wel.
 * Versie: elke toestand krijgt `versie` (hash van de Disasters-bestanden, modules/disasters/versie.js). Een open
 * tabblad met oude js-modules ziet het verschil en herlaadt (web/disasters/js/net.js, disasters.html).
 * Leven: naast de WebSocket-ping antwoordt de server op { t: 'ping' } met { t: 'pong', servertijd } en telt elk
 * bericht van de browser als teken van leven.
 */

const fs = require('fs');
const path = require('path');
const { WebSocketServer, WebSocket } = require('ws');
const { decodeMap } = require('./world/mapFormat');
const { Lobby } = require('./lobby');
const { berekenVersie } = require('./versie');

const PAD = '/disasters/ws';
const TPS = 20;
const MAX_BERICHTEN_PER_S = 60;   // posities (binair, 20/s) plus JSON; ruim genoeg
const PING_MS = 15000;
// Achterstand van een trage verbinding (bytes die nog in de rij staan, ws.bufferedAmount).
const POS_ACHTER = 16 * 1024;           // posities overslaan (ze zijn toch zo verouderd)
const BLOK_ACHTER = 256 * 1024;         // blokberichten overslaan; later in één keer bijwerken
const BLOK_VRIJ = 32 * 1024;            // zover moet de rij leeg zijn voor dat bijwerken
const DOOD_ACHTER = 4 * 1024 * 1024;    // hopeloos: verbreken (de browser verbindt opnieuw)
// Alleen grotere berichten inpakken (blokken, toestand, grote rampberichten); posities blijven rauw, dus geen vertraging.
// Gemeten (scripts/perf/geheugen-ws.js, 20 spelers): ±0,7 MB geheugen per speler en 10-20% van één kern, voor de helft
// minder verkeer. Na veel verbinden en verbreken blijft het proces ±35 MB hoger staan, maar dat groeit niet door.
// Daarom standaard uit (22 dec 2026): geheugen en rekentijd wegen hier zwaarder dan ±6 kB/s per speler.
// Aanzetten: DISASTERS_INPAKKEN=1 in de omgeving.
const INPAKKEN_AAN = process.env.DISASTERS_INPAKKEN === '1';
const INPAKKEN = { threshold: 256, serverMaxWindowBits: 13, concurrencyLimit: 10, zlibDeflateOptions: { level: 3, memLevel: 6 } };

/** Tijdelijke gastspeler; de naam uit de URL alleen met veilige tekens, anders "Gast 1234". */
let gastTeller = 0;
function maakGast(param) {
  const nr = String(Math.floor(1000 + Math.random() * 9000));
  const naam = String(param || '').replace(/[^A-Za-z0-9 _-]/g, '').trim().slice(0, 16);
  // De teller erbij: twee gasten die in dezelfde milliseconde verbinden mogen nooit dezelfde id krijgen (dan zou de
  // tweede verbinding de eerste als "teruggekomen" overnemen).
  return { id: `gast-${nr}-${Date.now().toString(36)}-${++gastTeller}`, username: naam ? `${naam} (gast)` : `Gast ${nr}`, gast: true };
}

/** Midden van de kaart: het markeerblok (markers.midden) of het spawnpunt dat het dichtst bij het midden ligt. */
function middenVan(header) {
  if (Array.isArray(header.markers?.midden)) return header.markers.midden;
  const [sx, , sz] = header.size;
  let beste = null, af = Infinity;
  for (const p of header.spawns || []) {
    const d = (p[0] - sx / 2) ** 2 + (p[2] - sz / 2) ** 2;
    if (d < af) { af = d; beste = p; }
  }
  return beste || [sx / 2, header.size[1], sz / 2];
}

function laadMaps(dir, log = (...a) => console.warn('[DISASTERS]', ...a)) {
  const maps = [];
  for (const f of fs.readdirSync(dir).filter(n => /^[a-z0-9-]+\.vdm$/.test(n)).sort()) {
    const bestand = path.join(dir, f);
    try {
      const { header } = decodeMap(fs.readFileSync(bestand));
      // laad(): de hele map voor de rampen op de server (bij elke ronde opnieuw van schijf, klein en snel).
      maps.push({ id: f.slice(0, -4), naam: header.naam || f.slice(0, -4), size: header.size, midden: middenVan(header),
        laad: () => decodeMap(fs.readFileSync(bestand)) });
    } catch (e) {
      // Een kapot mapbestand mag de server (en de andere maps) niet platleggen.
      log(`map ${f} overgeslagen: ${e.message}`);
    }
  }
  return maps;
}

/**
 * @param {import('http').Server} httpServer
 * @param {object} o
 * @param {(req) => ({ id, username, avatar?, skin? } | null)} o.getUser
 * @param {(id: string) => boolean} o.isAdmin
 * @param {(id, naam, punten) => void} o.geefPunten
 * @param {string} [o.mapsDir]
 * @param {object} [o.instellingen]  overschrijft de timers van de lobby (tests)
 * @param {() => boolean} [o.isOpen]  staat het spel open voor bezoekers? (anders: binnenkort)
 * @param {import('./balans-dienst').BalansDienst} [o.balans]  zelflerende balans (docs/disasters/balans.md); zonder = standaard
 * @param {string} [o.versie]  overschrijft de versie (tests); standaard de hash van modules/disasters/versie.js
 */
function attachDisasters(httpServer, { getUser, isAdmin, geefPunten, mapsDir, instellingen, isOpen = () => true, balans = null, versie = berekenVersie(), log = (...a) => console.log('[DISASTERS]', ...a) }) {
  const maps = laadMaps(mapsDir || path.join(__dirname, '../../web/disasters/maps'), log);
  const lobby = new Lobby({ maps, isAdmin, geefPunten, instellingen, versie, balans, log });
  // maxPayload geldt ook voor het uitgepakte bericht, dus een "zip-bom" van een browser wordt niet groter dan 4 kB.
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: INPAKKEN_AAN ? INPAKKEN : false });

  function onUpgrade(req, socket, head) {
    let url;
    try { url = new URL(req.url, 'http://x'); } catch { try { socket.destroy(); } catch { /* al weg */ } return; }
    if (url.pathname !== PAD) return;   // niet van ons
    const weiger = (code, tekst) => { try { socket.write(`HTTP/1.1 ${code} ${tekst}\r\nConnection: close\r\n\r\n`); } catch { /* al weg */ } socket.destroy(); };
    let user, toegang;
    try {
      // Alleen vanaf onze eigen pagina (tegen verbindingen vanaf andere sites met de cookie van de speler).
      const origin = req.headers.origin;
      if (origin) {
        let originHost = null, standaardPoort = '';
        try { const u = new URL(origin); originHost = u.host.toLowerCase(); standaardPoort = u.protocol === 'https:' ? ':443' : u.protocol === 'http:' ? ':80' : ''; } catch { /* ongeldig */ }
        let reqHost = String(req.headers.host || '').toLowerCase();
        if (standaardPoort && reqHost.endsWith(standaardPoort)) reqHost = reqHost.slice(0, -standaardPoort.length);
        if (!originHost || (originHost !== reqHost && originHost !== String(req.headers.host || '').toLowerCase())) return weiger(403, 'Forbidden');
      }
      user = null;
      if (url.searchParams.has('gast')) user = maakGast(url.searchParams.get('gast'));
      else try { user = getUser(req); } catch (e) { log('getUser faalde:', e.message); }
      // De gamemode is openbaar: zonder login speel je als gast (geen punten, geen voorrang).
      if (!user) user = maakGast();
      // Nog niet open? Bezoekers krijgen de wachtpagina; de beheerder (en de eigen machine) mag al testen.
      const host = String(req.headers.host || '').replace(/:\d+$/, '').toLowerCase();
      const lokaal = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
      toegang = isOpen() || lokaal || (user && isAdmin(user.id));
    } catch (e) {
      log('upgrade faalde:', e.message);
      return weiger(500, 'Internal Server Error');
    }
    try {
      wss.handleUpgrade(req, socket, head, ws => {
        ws.on('error', () => {});   // ook afgewezen of direct gesloten sockets mogen geen fout gooien
        if (!toegang) { try { ws.close(4005, 'binnenkort'); } catch { /* al weg */ } return; }
        verbonden(ws, user);
      });
    } catch (e) {
      log('upgrade mislukt:', e.message);
      try { socket.destroy(); } catch { /* al weg */ }
    }
  }

  function safeTick() {
    try { lobby.tick(Date.now()); } catch (e) { log('tick faalde:', e.stack || e.message); }
  }

  function verbonden(ws, user) {
    const send = obj => {
      if (ws.readyState !== WebSocket.OPEN) return;
      try { ws.send(JSON.stringify(obj)); } catch (e) { log('bericht sturen faalde:', e.message); }
    };
    // De lobby geeft de code mee (4000 elders, 4003 plaats gemaakt, 4004 inactief).
    const sluit = (reden, code = 4000) => { try { ws.close(code, reden); } catch { /* al weg */ } };
    const s = lobby.join(user, send, Date.now(), sluit);
    if (!s) { try { ws.close(4001, 'vol'); } catch { /* al weg */ } return; }
    // Posities (binair): achterblijvers (volle buffer) slaan een update over in plaats van op te stapelen.
    s.sendBin = buf => {
      if (ws.readyState !== WebSocket.OPEN || ws.bufferedAmount >= POS_ACHTER) return false;
      try { ws.send(buf); return true; } catch { return false; }
    };
    // Blokwijzigingen (binair): de wereld mag nooit uit de pas lopen. Bij een volle buffer slaan we ze allemaal over en
    // stuurt de lobby daarna alles in één keer (type 3 = origineel + veranderingen), zodat de rij niet blijft groeien.
    s.blokVrij = () => ws.readyState === WebSocket.OPEN && ws.bufferedAmount < BLOK_VRIJ;
    s.sendBlok = buf => {
      if (ws.readyState !== WebSocket.OPEN) return;
      if (ws.bufferedAmount >= DOOD_ACHTER) { log(`${user.username}: verbinding te ver achter, verbroken`); ws.terminate(); return; }
      if (s.blokAchter) return;
      if (ws.bufferedAmount >= BLOK_ACHTER) { s.blokAchter = true; return; }
      try { ws.send(buf); } catch (e) { log('blokken sturen faalde:', e.message); }
    };
    ws.levend = true;
    ws.on('pong', () => { ws.levend = true; });
    let venster = Date.now(), aantal = 0, teVeel = false;
    ws.on('message', (data, binair) => {
      const nu = Date.now();
      ws.levend = true;
      if (teVeel) return;
      // Een vervangen verbinding (tweede tabblad) mag niet meer voor de speler praten zolang het sluiten duurt.
      if (lobby.spelers.get(user.id)?.send !== send) return;
      if (nu - venster >= 1000) { venster = nu; aantal = 0; }
      if (++aantal > MAX_BERICHTEN_PER_S) { teVeel = true; sluit('te veel berichten', 4002); return; }
      try {
        if (binair) {
          const buf = Buffer.isBuffer(data) ? data : Buffer.concat(Array.isArray(data) ? data : [Buffer.from(data)]);
          lobby.positie(user.id, buf, nu);
          return;
        }
        let m;
        try { m = JSON.parse(data.toString('utf8')); } catch { return; }
        // Hartslag van de browser (js/net.js): meteen antwoorden, niet als lobby-activiteit tellen.
        if (m && m.t === 'ping') { send({ t: 'pong', servertijd: nu }); return; }
        lobby.bericht(user.id, m, nu);
      } catch (e) { log('bericht verwerken faalde:', e.stack || e.message); }
    });
    ws.on('close', () => { try { lobby.leave(user.id, Date.now(), send); } catch (e) { log('leave faalde:', e.message); } });
    ws.on('error', () => {});
    safeTick();   // meteen de toestand naar de nieuwe speler
  }

  httpServer.on('upgrade', onUpgrade);
  const klok = setInterval(safeTick, 1000 / TPS);
  const ping = setInterval(() => {
    for (const ws of wss.clients) {
      try {
        if (ws.readyState !== WebSocket.OPEN) continue;
        if (!ws.levend) { ws.terminate(); continue; }
        ws.levend = false; ws.ping();
      } catch (e) { log('ping faalde:', e.message); }
    }
  }, PING_MS);
  klok.unref?.(); ping.unref?.();
  log(`WebSocket actief op ${PAD} (${maps.length} map${maps.length === 1 ? '' : 's'}: ${maps.map(m => m.id).join(', ')}, versie ${versie})`);

  return {
    lobby,
    versie,
    close() {
      clearInterval(klok); clearInterval(ping);
      httpServer.off('upgrade', onUpgrade);
      for (const ws of wss.clients) { try { ws.close(1001, 'herstart'); } catch { /* al weg */ } }
      wss.close();
    },
  };
}

module.exports = { attachDisasters, middenVan, laadMaps, maakGast, PAD };
