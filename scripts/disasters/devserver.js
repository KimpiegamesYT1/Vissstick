// Lokale testserver voor Disasters: website + WebSocket, iedereen is beheerder (ALLEEN lokaal testen; maakt bot.db aan
// in de repo, net als scripts/perf/server.js: niet naast de echte bot draaien). Korte timers. Inloggen: ?gast=Naam.
//   PORT=8793 node scripts/disasters/devserver.js   →   http://localhost:8793/disasters?gast=A
// Env: SPEL=<s> speltijd (standaard 600), STEM=<s>, LADEN=<s> en VERSPREIDEN=<s> seconden voor die fases
// (standaard 20, 20 en 2), GOLVEN=0 zonder automatische golven (de test start rampen dan zelf via de server).
const path = require('path');
const REPO = path.join(__dirname, "..", "..");
const http = require('http');
const db = require(path.join(REPO, 'database'));
db.initDatabase();
const { createCasinoWebHandler } = require(path.join(REPO, 'api/casinoWeb'));
const { attachDisasters } = require(path.join(REPO, 'modules/disasters/server'));
const handler = createCasinoWebHandler();
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  // Alleen voor de browsertest: nalopend vuur (Zonnevlam/Meteoren) stopt niet altijd binnen de testtijd en blijft
  // dan blokken weghalen. Zo kan de test na het stoppen van de rampen een rustig moment afwachten.
  if (u.pathname === '/__test/naloop-stop') { d.lobby.rampen.nalopers.clear(); res.statusCode = 204; res.end(); return; }
  if (!handler(req, res, u)) { res.statusCode = 404; res.end('nf'); }
});
const d = attachDisasters(server, { getUser: () => null, isAdmin: () => true, geefPunten() {}, isOpen: () => true, instellingen: { stemmen: Number(process.env.STEM) || 20, laden: Number(process.env.LADEN) || 20, verspreiden: Number(process.env.VERSPREIDEN) || 2, spel: Number(process.env.SPEL) || 600, golven: process.env.GOLVEN !== '0' } });
globalThis.lobby = d.lobby;
server.listen(Number(process.env.PORT), () => console.log('ready'));
