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
 *             4005 nog niet open (binnenkort) · alleen de beheerder en verbindingen vanaf de eigen machine mogen al wel.
 */

const fs = require('fs');
const path = require('path');
const { WebSocketServer, WebSocket } = require('ws');
const { decodeMap } = require('./world/mapFormat');
const { Lobby } = require('./lobby');

const PAD = '/disasters/ws';
const TPS = 20;
const MAX_BERICHTEN_PER_S = 60;   // posities (binair, 20/s) plus JSON; ruim genoeg
const PING_MS = 15000;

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

function laadMaps(dir) {
  const maps = [];
  for (const f of fs.readdirSync(dir).filter(n => /^[a-z0-9-]+\.vdm$/.test(n)).sort()) {
    const { header } = decodeMap(fs.readFileSync(path.join(dir, f)));
    const bestand = path.join(dir, f);
    // laad(): de hele map voor de rampen op de server (bij elke ronde opnieuw van schijf, klein en snel).
    maps.push({ id: f.slice(0, -4), naam: header.naam || f.slice(0, -4), size: header.size, midden: middenVan(header),
      laad: () => decodeMap(fs.readFileSync(bestand)) });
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
 */
function attachDisasters(httpServer, { getUser, isAdmin, geefPunten, mapsDir, instellingen, isOpen = () => true, log = (...a) => console.log('[DISASTERS]', ...a) }) {
  const maps = laadMaps(mapsDir || path.join(__dirname, '../../web/disasters/maps'));
  const lobby = new Lobby({ maps, isAdmin, geefPunten, instellingen, log });
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });

  function onUpgrade(req, socket, head) {
    let url;
    try { url = new URL(req.url, 'http://x'); } catch { return; }
    if (url.pathname !== PAD) return;   // niet van ons
    const weiger = (code, tekst) => { socket.write(`HTTP/1.1 ${code} ${tekst}\r\nConnection: close\r\n\r\n`); socket.destroy(); };
    // Alleen vanaf onze eigen pagina (tegen verbindingen vanaf andere sites met de cookie van de speler).
    const origin = req.headers.origin;
    if (origin) {
      let host = null;
      try { host = new URL(origin).host; } catch { /* ongeldig */ }
      if (host !== req.headers.host) return weiger(403, 'Forbidden');
    }
    let user = null;
    if (url.searchParams.has('gast')) user = maakGast(url.searchParams.get('gast'));
    else try { user = getUser(req); } catch (e) { log('getUser faalde:', e.message); }
    // De gamemode is openbaar: zonder login speel je als gast (geen punten, geen voorrang).
    if (!user) user = maakGast();
    // Nog niet open? Bezoekers krijgen de wachtpagina; de beheerder (en de eigen machine) mag al testen.
    const host = String(req.headers.host || '').replace(/:\d+$/, '');
    const lokaal = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
    const toegang = isOpen() || lokaal || (user && isAdmin(user.id));
    wss.handleUpgrade(req, socket, head, ws => {
      if (!toegang) { ws.close(4005, 'binnenkort'); return; }
      verbonden(ws, user);
    });
  }

  function verbonden(ws, user) {
    const send = obj => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj)); };
    // De lobby geeft de code mee (4000 elders, 4003 plaats gemaakt, 4004 inactief).
    const sluit = (reden, code = 4000) => ws.close(code, reden);
    const s = lobby.join(user, send, Date.now(), sluit);
    if (!s) { ws.close(4001, 'vol'); return; }
    // Posities (binair): achterblijvers (volle buffer) slaan een update over in plaats van op te stapelen.
    s.sendBin = buf => { if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < 64 * 1024) ws.send(buf); };
    // Blokwijzigingen (binair) mogen nooit wegvallen, anders loopt de wereld uit de pas.
    s.sendBlok = buf => { if (ws.readyState === WebSocket.OPEN) ws.send(buf); };
    ws.levend = true;
    ws.on('pong', () => { ws.levend = true; });
    let venster = Date.now(), aantal = 0;
    ws.on('message', (data, binair) => {
      const nu = Date.now();
      if (nu - venster >= 1000) { venster = nu; aantal = 0; }
      if (++aantal > MAX_BERICHTEN_PER_S) { ws.close(4002, 'te veel berichten'); return; }
      if (binair) { lobby.positie(user.id, Buffer.isBuffer(data) ? data : Buffer.concat([].concat(data)), nu); return; }
      let m;
      try { m = JSON.parse(data.toString('utf8')); } catch { return; }
      lobby.bericht(user.id, m, nu);
    });
    ws.on('close', () => lobby.leave(user.id, Date.now(), send));
    ws.on('error', () => {});
    lobby.tick(Date.now());   // meteen de toestand naar de nieuwe speler
  }

  httpServer.on('upgrade', onUpgrade);
  const klok = setInterval(() => lobby.tick(Date.now()), 1000 / TPS);
  const ping = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.levend) { ws.terminate(); continue; }
      ws.levend = false; ws.ping();
    }
  }, PING_MS);
  klok.unref?.(); ping.unref?.();
  log(`WebSocket actief op ${PAD} (${maps.length} map${maps.length === 1 ? '' : 's'}: ${maps.map(m => m.id).join(', ')})`);

  return {
    lobby,
    close() {
      clearInterval(klok); clearInterval(ping);
      httpServer.off('upgrade', onUpgrade);
      for (const ws of wss.clients) ws.close(1001, 'herstart');
      wss.close();
    },
  };
}

module.exports = { attachDisasters, middenVan, laadMaps, maakGast, PAD };
