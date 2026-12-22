/**
 * Casino website (Rocket + Dagelijkse spin + Blackjack tafel + Roulette + Sterrenrad + Routegok + Baker's Game)
 *   GET  /                          doorsturen naar /rocket
 *   GET  /rocket                    Rocket pagina
 *   GET  /spin, /daily              Dagelijkse spin pagina
 *   GET  /blackjack                 Blackjack tafel (3D)
 *   GET  /plinko                    Plinko
 *   GET  /slots                     Slots (fruitautomaat)
 *   GET  /roulette                  Roulette (Europees)
 *   GET  /sterrenrad                Sterrenrad (gameshow-rad in de ruimte, multiplayer)
 *   GET  /afwas                     Afwassen (alleen onder 50 punten)
 *   GET  /fuik                      Fuiken (elke 15 minuten ophalen voor een paar punten)
 *   GET  /stats                     Statistieken en leaderboard van alle spelers
 *   GET  /weddenschappen            alle lopende JA/NEE-weddenschappen (in sync met Discord), inzetten
 *   GET  /weddenschappen/nieuw      zelf een weddenschap maken (max 3 per dag, gratis)
 *   GET  /api/bets/status           weddenschappen + eigen saldo en hoeveel je er vandaag maakte
 *   GET  /api/bets/stream           Server-Sent Events met alle lopende weddenschappen
 *   POST /api/bets/{create,place,propose}  weddenschap maken / inzetten / uitslag doorgeven (maker)
 *   GET  /connection.js             verbindingspopup voor alle casino-pagina's
 *   GET  /skins.js                  art van de skins boven profielfoto's (VSkin.wrap), op elke pagina
 *   GET  /vendor/three/*.js         three.js en een paar addons (uit node_modules, vaste lijst)
 *   GET  /disasters                 Disasters: multiplayer-lobby (of de wachtpagina "binnenkort")
 *   GET  /api/disasters/status      staat Disasters open? (de kaart in het casino)
 *   GET  /disasters/js/<naam>.js    scripts van Disasters (web/disasters/js, tot twee mappen diep)
 *   GET  /disasters/maps/<id>.vdm   Disasters-maps (eigen blokkenformaat, gzip)
 *   GET  /disasters/maps/<id>.webp  voorbeeldplaatje van een Disasters-map (voor het stemmenu)
 *   GET  /disasters/audio/<naam>.ogg geluiden van Disasters (web/disasters/audio)
 *   GET  /cards/<naam>.png          kaartafbeeldingen
 *   GET  /audio/<naam>.mp3          achtergrondmuziek (web/audio)
 *   GET  /login?code=...&next=...   eenmalige code uit Discord inwisselen voor een sessie-cookie
 *   GET  /rocket/login?code=...     (oude links uit /rocket)
 *   GET  /api/me                    ingelogde speler + saldo
 *   GET  /api/online                wie er nu actief op de casino-site is (telt jezelf ook als actief)
 *   GET  /api/rocket/state          spelstatus
 *   GET  /api/rocket/stream         Server-Sent Events met live spelstatus
 *   POST /api/rocket/{start,join,leave,cashout}
 *   GET  /api/spin/status           rad + spins van vandaag
 *   POST /api/spin/spin             draai aan het rad
 *   POST /api/spin/reminder         ochtendmelding aan/uit
 *   GET  /api/blackjack/stream      Server-Sent Events met de tafelstatus
 *   POST /api/blackjack/{sit,leave,bet,act,insurance}
 *   GET  /mines                     Mines
 *   GET  /api/mines/status          instellingen, saldo, eigen stats en lopend potje
 *   POST /api/mines/{start,reveal,cashout,auto}
 *   GET  /freecell, /bakers-game    Solitair: Baker's Game (ook via /solitair-alias /freecell)
 *   GET  /api/freecell/status       instellingen, saldo, eigen stats en lopend potje
 *   POST /api/freecell/{start,restart,move,undo,redo,hint}  nieuw potje (winbaar/willekeurig/seed) / herstarten / zetten / undo / redo / hint (200 punten per winst, hint kost 50)
 *   GET  /api/plinko/status         instellingen, tabellen en eigen stats
 *   POST /api/plinko/drop           laat een bal vallen
 *   GET  /api/slots/status          instellingen, niveaus en eigen voortgang
 *   POST /api/slots/spin            één spin
 *   GET  /api/roulette/status       instellingen, saldo en eigen stats
 *   GET  /api/roulette/stream       Server-Sent Events met de gedeelde roulettetafel
 *   POST /api/roulette/bet          eigen fiches voor deze ronde vervangen (eerste fiche opent een ronde)
 *   GET  /api/sterrenrad/status     instellingen, saldo en eigen stats
 *   GET  /api/sterrenrad/stream     Server-Sent Events met de gedeelde show
 *   GET  /api/sterrenrad/time       servertijd, voor de klokmeting van de browser
 *   POST /api/sterrenrad/bet        eigen fiches voor deze ronde vervangen (eerste fiche opent een ronde)
 *   POST /api/sterrenrad/choose     keuze in een bonus (doel in de Sterrenjacht, wijzer in het Wormgat)
 *   GET  /routegok                  Routegok (raad de reistijd van een willekeurige route, multiplayer)
 *   GET  /api/routegok/status       instellingen, saldo, eigen stats en eigen (geheime) gok
 *   GET  /api/routegok/stream       Server-Sent Events met de gedeelde ronde
 *   GET  /api/routegok/tile/z/x/y.jpg  satelliettegel (proxy + cache, alleen rond de routes)
 *   POST /api/routegok/{start,guess}  nieuwe route zoeken / gok plaatsen
 *   GET  /wieisjson                 Wie is JSON (zoek JSON op een drukke zoekplaat, multiplayer)
 *   GET  /wieisjson/{json,appel,nep}.svg  de GEZOCHT-posters (JSON, de Appelman, nep-JSONs)
 *   GET  /api/wieisjson/status      instellingen, saldo, eigen stats en eigen deelname
 *   GET  /api/wieisjson/stream      Server-Sent Events met de gedeelde ronde (+ cursors voor wie JSON al vond)
 *   GET  /api/wieisjson/board/<ronde>/<token>/{bg,bg-hd,fg,sprites,anim}.webp, walk.json  het bord (vanaf het aftellen); met .enc erachter versleuteld al in de lobby
 *   POST /api/wieisjson/{start,join,leave,ready,click,cursor}
 *   GET  /sport                     Vissstick Sports: menu met sporten, begint met Bowlen (multiplayer, één gedeelde baan)
 *   GET  /api/bowling/status        instellingen, saldo, eigen stats en eigen deelname
 *   GET  /api/bowling/stream        Server-Sent Events met het gedeelde potje (+ event 'aim': waar de gooier mikt)
 *   POST /api/bowling/{start,join,leave,ready,throw,aim}
 *   GET  /wapentekenen              Wapentekenen (teken een wapen en vecht in rondes met zelfgetypte aanvallen, een AI is scheidsrechter)
 *   GET  /api/wapentekenen/status   instellingen, saldo, eigen stats en eigen deelname
 *   GET  /api/wapentekenen/stream   Server-Sent Events met het duel
 *   GET  /api/wapentekenen/img/<duel>/<slot>/<token>.png  een tekening (pas na het tekenen)
 *   POST /api/wapentekenen/{start,join,leave,submit,attack}
 *   GET  /api/afwas/status          instellingen, saldo en eigen stats
 *   GET  /api/stats                 leaderboard + stats per speler (iedereen, 'me' gemarkeerd als ingelogd)
 *   POST /api/afwas/{plate,clean,reject}  nieuw bord / bord schoon (+1) / bord afgekeurd
 *   GET  /snackmaster               Snackmaster (3D-snackkraam: frituren en verkopen voor punten)
 *   GET  /api/snackmaster/status    instellingen (kaart, sauzen), saldo en eigen stats
 *   POST /api/snackmaster/{open,next,pause,serve,close}  kraam openen / volgende klant / pauze / bakje geven (klant betaalt) / sluiten
 *   GET  /api/fuik/status           instellingen, eigen fuiken, stats en vangstboek
 *   POST /api/fuik/{tap,all}        één fuik aantikken (uitzetten/ophalen) / alles ophalen
 *   GET  /keys                      Keys: kisten openen en aan het rad draaien
 *   GET  /api/keys/status           kisten, eigen keys, stats en laatste openingen
 *   POST /api/keys/open             een kist openen met een key (de server bepaalt de uitslag)
 *   GET  /shop                      Shop: Haribo, lolly's en skins kopen en aankopen bekijken
 *   GET  /api/shop/status           voorraad, eigen aankopen (en alle aankopen voor de admin)
 *   POST /api/shop/buy              koop een zakje Haribo of een lolly ({ item })
 *   POST /api/shop/delivered        admin: aankoop als gegeven af- of uitvinken
 *   POST /api/skins/buy             koop een skin voor boven je profielfoto ({ skin }), je draagt hem meteen
 *   POST /api/skins/equip           draag een gekochte skin ({ skin }) of zet hem af ({ skin: null })
 *   GET  /api/chat                  laatste chatberichten (chat zit rechtsonder op elke pagina, live via /api/live)
 *   POST /api/chat/send             chatbericht plaatsen (met automatische moderatie)
 *   POST /api/logout
 *   GET  /admin                     beheerpaneel (alleen de super admin, voor ieder ander 404)
 *   GET  /api/admin/overview        status van de bot, alle spelers met saldo en keys, actielog
 *   GET  /api/admin/status          alleen de botstatus (om te zien wanneer hij na een herstart terug is)
 *   POST /api/admin/{balance,keys,keyall,balanceall,disasters,restart}
 */

const fs = require('fs');
const crypto = require('crypto');
const path = require('path');
const zlib = require('zlib');
const rocketGame = require('../modules/rocketGame');
const dailySpin = require('../modules/dailySpin');
const blackjackTable = require('../modules/blackjackTable');
const plinko = require('../modules/plinko');
const mines = require('../modules/mines');
const freecell = require('../modules/freecell');
const slots = require('../modules/slots');
const roulette = require('../modules/roulette');
const sterrenrad = require('../modules/sterrenrad');
const routegok = require('../modules/routegok');
const wieIsJson = require('../modules/wieIsJson');
const bowling = require('../modules/sport/bowling');
const wapentekenen = require('../modules/wapentekenen');
const afwas = require('../modules/afwas');
const fuik = require('../modules/fuik');
const snackmaster = require('../modules/snackmaster');
const crates = require('../modules/crates');
const rocketAuth = require('../modules/rocketAuth');
const casino = require('../modules/casino');
const stats = require('../modules/stats');
const chat = require('../modules/chat');
const adminPanel = require('../modules/adminPanel');
const skins = require('../modules/skins');
const disastersInstellingen = require('../modules/disasters/instellingen');
const { berekenVersie: disastersVersie } = require('../modules/disasters/versie');
const { voorladen: disastersVoorladen } = require('../modules/disasters/voorladen');
const { createRateLimiter, getClientIp } = require('./security');

const WEB_DIR = path.join(__dirname, '..', 'web');
const COOKIE_NAME = 'rk_session';
const COOKIE_MAX_AGE = 365 * 24 * 60 * 60;
const MAX_STREAM_CLIENTS = 300;
const HEARTBEAT_MS = 15000;
const MAX_SSE_BUFFER_BYTES = 1024 * 1024; // zoveel mag er voor één kijker klaarstaan die niets meer ophaalt
const MAX_BODY_BYTES = 1024;
const MAX_ROULETTE_BODY_BYTES = 8192; // een volle roulettetafel past niet in 1 kB
const MAX_WAPEN_BODY_BYTES = 450 * 1024; // een tekening (PNG als data-URL)
const ONLINE_WINDOW_MS = 45000; // zo lang na de laatste ping telt iemand als online
const MAX_ONLINE_SHOWN = 50;
// Spellen die in de online-lijst getoond worden (pad zonder '/' → naam)
const ONLINE_GAMES = {
  rocket: 'Rocket',
  blackjack: 'Blackjack',
  plinko: 'Plinko',
  mines: 'Mines',
  freecell: "Baker's Game",
  'bakers-game': "Baker's Game",
  slots: 'Slots',
  roulette: 'Roulette',
  sterrenrad: 'Sterrenrad',
  routegok: 'Routegok',
  wieisjson: 'Wie is JSON',
  sport: 'Vissstick Sports',
  wapentekenen: 'Wapentekenen',
  spin: 'Daily spin',
  afwas: 'Afwassen',
  fuik: 'Fuiken',
  snackmaster: 'Snackmaster',
  disasters: 'Disasters',
  keys: 'Keys',
  shop: 'Shop',
  stats: 'Stats',
  weddenschappen: 'Weddenschappen'
};
const SNACK_EXPECTED = new Set(['wait', 'full', 'paused', 'fast', 'wrong', 'gone']);
const LOGIN_TARGETS = ['/rocket', '/spin', '/blackjack', '/plinko', '/mines', '/freecell', '/bakers-game', '/slots', '/roulette', '/sterrenrad', '/routegok', '/wieisjson', '/sport', '/wapentekenen', '/disasters', '/afwas', '/fuik', '/snackmaster', '/keys', '/shop', '/stats', '/weddenschappen', '/admin'];
const THREE_DIR = path.join(__dirname, '..', 'node_modules', 'three');
const THREE_VERSIE = require(path.join(THREE_DIR, 'package.json')).version;   // ?v= voor Disasters (lang bewaren)
const VENDOR_FILES = {
  'three.module.js': path.join(THREE_DIR, 'build', 'three.module.js'),
  'three.core.js': path.join(THREE_DIR, 'build', 'three.core.js'),
  // Losse three.js-addons (vaste lijst): nabewerking met GTAO voor Disasters.
  ...Object.fromEntries([
    'postprocessing/EffectComposer.js', 'postprocessing/RenderPass.js', 'postprocessing/OutputPass.js',
    'postprocessing/GTAOPass.js', 'postprocessing/Pass.js', 'postprocessing/ShaderPass.js', 'postprocessing/MaskPass.js',
    'shaders/CopyShader.js', 'shaders/OutputShader.js', 'shaders/GTAOShader.js', 'shaders/PoissonDenoiseShader.js',
    'math/SimplexNoise.js'
  ].map(f => [`addons/${f}`, path.join(THREE_DIR, 'examples', 'jsm', f)]))
};
const CARDS_DIR = path.join(__dirname, '..', 'audio', 'Cards');
const CSP = "default-src 'self'; img-src 'self' data: https://cdn.discordapp.com; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'";

function parseCookies(req) {
  const cookies = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const ruw = part.slice(index + 1).trim();
    try { cookies[part.slice(0, index).trim()] = decodeURIComponent(ruw); }
    catch { cookies[part.slice(0, index).trim()] = ruw; }   // kapotte %-codering mag geen 500 geven
  }
  return cookies;
}

function isHttps(req) {
  return req.headers['x-forwarded-proto'] === 'https' || Boolean(req.socket.encrypted);
}

function sessionCookie(req, value, maxAge) {
  return `${COOKIE_NAME}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${isHttps(req) ? '; Secure' : ''}`;
}

function setBaseHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
}

function sendJson(res, status, payload) {
  setBaseHeaders(res);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

// Compressie: tekst (HTML/JS/SVG) gaat gecomprimeerd over de lijn (three.js: 2,1 MB → ~0,4 MB).
// Elke body wordt één keer gecomprimeerd (op de achtergrond) en daarna uit het geheugen geserveerd.
// De eerste aanvraag wacht tot een snelle compressie klaar is (liever even wachten dan ongecomprimeerd sturen): anders kregen
// juist de eerste bezoekers na een herstart alle JS en three.js ongecomprimeerd, omdat de compressie pas bij hun
// verzoek startte en het antwoord intussen al weg was.
const COMPRESSIBLE = /^(text\/|application\/(json|javascript)|image\/svg\+xml)/;
const compressed = new WeakMap(); // body → { br, gzip, klaar, wacht }
function compressedBody(body) {
  if (!Buffer.isBuffer(body) || body.length < 1024) return null;
  let entry = compressed.get(body);
  if (entry === undefined) {
    entry = { br: null, gzip: null, klaar: false, wacht: [] };
    compressed.set(body, entry);
    bestRij.push(body);
    pakSnelIn(body, entry);
  }
  return entry;
}
// Async in de threadpool, zodat een grote file (three.js) de server niet even laat haperen
function pakIn(body, brKwaliteit, gzipNiveau, klaar) {
  zlib.brotliCompress(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: brKwaliteit, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: body.length } }, (brErr, br) => {
    zlib.gzip(body, { level: gzipNiveau }, (gzErr, gzip) => klaar(brErr ? null : br, gzErr ? null : gzip));
  });
}
function zetIngepakt(entry, br, gzip) {
  entry.br = br; entry.gzip = gzip; entry.klaar = true;
  for (const fn of entry.wacht.splice(0)) fn(entry);
}
// Eerst krijgt elk bestand een snelle compressie (iets groter), daarna gaat de beste (trage) één voor één. Ruim 100
// bestanden tegelijk op de beste stand hield na een herstart de threadpool bezet: elke bezoeker wachtte dan seconden.
const bestRij = [];
let bestBezig = false;
let snelBezig = 0;
function volgendeBeste() {
  if (bestBezig || snelBezig || !bestRij.length) return;
  bestBezig = true;
  const body = bestRij.shift();
  pakIn(body, 10, 9, (br, gzip) => {
    const entry = compressed.get(body);
    zetIngepakt(entry, br, gzip);
    bestBezig = false;
    volgendeBeste();
  });
}
function pakSnelIn(body, entry) {
  snelBezig++;
  pakIn(body, 4, 5, (br, gzip) => {
    snelBezig--;
    zetIngepakt(entry, br, gzip);
    volgendeBeste();
  });
}
// Welke compressie de client accepteert (q=0 telt als "niet toegestaan").
function kiesEncodering(accept) {
  let br = false, gzip = false;
  for (const deel of String(accept || '').split(',')) {
    const [naamRuw, ...params] = deel.trim().toLowerCase().split(';');
    const naam = naamRuw.trim();
    let q = 1;
    for (const p of params) { const m = /^\s*q\s*=\s*([0-9.]+)\s*$/.exec(p); if (m) q = Number(m[1]); }
    if (q > 0) { if (naam === 'br') br = true; else if (naam === 'gzip') gzip = true; }
  }
  return { br, gzip };
}
function sendBody(res, body, contentType) {
  res.setHeader('Content-Type', contentType);
  if (!COMPRESSIBLE.test(contentType)) { res.end(body); return; }
  const enc = kiesEncodering(res.req && res.req.headers['accept-encoding']);
  if (!enc.br && !enc.gzip) { res.end(body); return; }
  const packed = compressedBody(body);
  if (!packed) { res.end(body); return; }
  const verstuur = p => {
    if (res.writableEnded || res.destroyed) return;
    if (enc.br && p.br) { res.setHeader('Content-Encoding', 'br'); res.end(p.br); return; }
    if (enc.gzip && p.gzip) { res.setHeader('Content-Encoding', 'gzip'); res.end(p.gzip); return; }
    res.end(body);
  };
  if (packed.klaar) verstuur(packed);
  else packed.wacht.push(verstuur);
}
function warmCompression(body) { compressedBody(body); }

// ETag per body (pagina's en vaste bestanden): wisselen tussen pagina's kost dan alleen een korte controle (304)
const bodyTags = new WeakMap();
function bodyTag(body) {
  if (!bodyTags.has(body)) bodyTags.set(body, `"${crypto.createHash('sha1').update(body).digest('base64url').slice(0, 20)}"`);
  return bodyTags.get(body);
}
function notModified(res, tag) {
  const match = res.req && res.req.headers['if-none-match'];
  if (match && match.split(',').some(value => value.trim().replace(/^W\//, '') === tag)) {
    res.statusCode = 304;
    res.end();
    return true;
  }
  return false;
}

function sendStatic(res, body, contentType, cacheControl = 'public, max-age=86400') {
  setBaseHeaders(res);
  res.setHeader('Cache-Control', cacheControl);
  if (COMPRESSIBLE.test(contentType)) res.setHeader('Vary', 'Accept-Encoding');
  if (Buffer.isBuffer(body)) {
    const tag = bodyTag(body);
    res.setHeader('ETag', tag);
    if (notModified(res, tag)) return;
  }
  res.statusCode = 200;
  sendBody(res, body, contentType);
}

function sendPage(res, page) {
  setBaseHeaders(res);
  const tag = bodyTag(page);
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('ETag', tag);
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('Vary', 'Accept-Encoding');
  if (notModified(res, tag)) return;
  res.statusCode = 200;
  sendBody(res, page, 'text/html; charset=utf-8');
}

function redirect(res, location, cookie) {
  setBaseHeaders(res);
  res.statusCode = 302;
  if (cookie) res.setHeader('Set-Cookie', cookie);
  res.setHeader('Location', location);
  res.setHeader('Cache-Control', 'no-store');
  res.end();
}

function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('body_too_large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {});
      } catch (error) {
        reject(error);
      }
    });
    req.on('error', reject);
  });
}

function createCasinoWebHandler() {
  const pages = {
    rocket: fs.readFileSync(path.join(WEB_DIR, 'rocket.html')),
    spin: fs.readFileSync(path.join(WEB_DIR, 'spin.html')),
    blackjack: fs.readFileSync(path.join(WEB_DIR, 'blackjack.html')),
    plinko: fs.readFileSync(path.join(WEB_DIR, 'plinko.html')),
    mines: fs.readFileSync(path.join(WEB_DIR, 'mines.html')),
    freecell: fs.readFileSync(path.join(WEB_DIR, 'freecell.html')),
    slots: fs.readFileSync(path.join(WEB_DIR, 'slots.html')),
    roulette: fs.readFileSync(path.join(WEB_DIR, 'roulette.html')),
    sterrenrad: fs.readFileSync(path.join(WEB_DIR, 'sterrenrad.html')),
    routegok: fs.readFileSync(path.join(WEB_DIR, 'routegok.html')),
    wieisjson: fs.readFileSync(path.join(WEB_DIR, 'wieisjson.html')),
    sport: fs.readFileSync(path.join(WEB_DIR, 'sport.html')),
    wapentekenen: fs.readFileSync(path.join(WEB_DIR, 'wapentekenen.html')),
    afwas: fs.readFileSync(path.join(WEB_DIR, 'afwas.html')),
    fuik: fs.readFileSync(path.join(WEB_DIR, 'fuik.html')),
    snackmaster: fs.readFileSync(path.join(WEB_DIR, 'snackmaster.html')),
    keys: fs.readFileSync(path.join(WEB_DIR, 'keys.html')),
    shop: fs.readFileSync(path.join(WEB_DIR, 'shop.html')),
    stats: fs.readFileSync(path.join(WEB_DIR, 'stats.html')),
    weddenschappen: fs.readFileSync(path.join(WEB_DIR, 'weddenschappen.html')),
    weddenschapNieuw: fs.readFileSync(path.join(WEB_DIR, 'weddenschap-nieuw.html')),
    admin: fs.readFileSync(path.join(WEB_DIR, 'admin.html')),
    disasters: fs.readFileSync(path.join(WEB_DIR, 'disasters.html')),
    disastersWacht: fs.readFileSync(path.join(WEB_DIR, 'disasters-wacht.html'))
  };
  // De versie van de Disasters-bestanden hoort in de pagina zelf: een open tabblad (met oude js-modules in het
  // geheugen) en de server vergelijken die met elkaar. De meta-tag verandert mee met de ETag van de pagina.
  {
    const meta = `<meta name="disasters-versie" content="${disastersVersie()}">`;
    let html = pages.disasters.toString('utf8');
    const bestaand = /<meta\s+name=["']disasters-versie["'][^>]*>/i;
    if (bestaand.test(html)) html = html.replace(bestaand, meta);
    else if (/<\/head>/i.test(html)) html = html.replace(/<\/head>/i, `${meta}\n</head>`);
    else if (/<head[^>]*>/i.test(html)) html = html.replace(/<head[^>]*>/i, m => `${m}\n${meta}`);
    else html = `${meta}\n${html}`;
    // Snel laden: alle modules (ook three.js) met ?v= in de importmap en meteen voorgeladen (modules/disasters/voorladen.js).
    try {
      html = disastersVoorladen(html, { versie: disastersVersie(), jsDir: path.join(WEB_DIR, 'disasters', 'js'), vendor: VENDOR_FILES, vendorVersie: THREE_VERSIE });
    } catch (error) {
      console.error('[CASINO_WEB] Disasters voorladen mislukt:', error.message);   // dan de gewone pagina
    }
    pages.disasters = Buffer.from(html, 'utf8');
  }
  const staticCache = new Map();
  // Alvast comprimeren, zodat ook de eerste bezoeker na een herstart kleine bestanden krijgt
  setImmediate(() => {
    for (const page of Object.values(pages)) warmCompression(page);
    for (const file of [path.join(WEB_DIR, 'connection.js'), path.join(WEB_DIR, 'skins.js'), ...Object.values(VENDOR_FILES)]) {
      try { warmCompression(readStatic(file)); } catch (error) { /* bestand ontbreekt: wordt bij het opvragen gemeld */ }
    }
    // Ook alle Disasters-modules (ruim 100 bestanden, ±1 MB ongecomprimeerd) vast inpakken; de eerste bezoeker
    // hoeft dan niet op de compressie te wachten.
    const warmBestand = file => { try { warmCompression(readStatic(file)); } catch (error) { /* ontbreekt: wordt bij het opvragen gemeld */ } };
    const warmJs = dir => {
      let entries;
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const e of entries) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) warmJs(p);
        else if (e.isFile() && e.name.endsWith('.js')) warmBestand(p);
      }
    };
    warmJs(path.join(WEB_DIR, 'disasters', 'js'));
  });
  const actionLimiter = createRateLimiter({ windowMs: 10000, maxRequests: 40 });
  // Plinko: veel snelle ballen achter elkaar (auto-modus), daarom een eigen, ruimere limiet
  const plinkoLimiter = createRateLimiter({ windowMs: 10000, maxRequests: 100 });
  // Mines: elke geopende tegel is een verzoek
  const minesLimiter = createRateLimiter({ windowMs: 10000, maxRequests: 100 });
  // Baker's Game: elke zet, undo, redo, hint of automatisch uitgevoerde zet is een verzoek
  const freecellLimiter = createRateLimiter({ windowMs: 10000, maxRequests: 200 });
  // Snackmaster: klanten opvragen, bakjes geven, pauze; ruim, want een geweigerd bakje kost de speler zijn klant
  const snackLimiter = createRateLimiter({ windowMs: 10000, maxRequests: 100 });
  // Roulette: elke wijziging op de tafel wordt (gebundeld) naar de server gestuurd
  const rouletteLimiter = createRateLimiter({ windowMs: 10000, maxRequests: 80 });
  // Routegok: een kaart laadt veel tegels tegelijk (per IP, want kijken mag ook zonder inloggen)
  const tileLimiter = createRateLimiter({ windowMs: 10000, maxRequests: 600 });
  // Wie is JSON: klikken (een misser blokkeert 2 s, dus dit is ruim) en de cursor (een paar keer per seconde)
  const jsonClickLimiter = createRateLimiter({ windowMs: 10000, maxRequests: 60 });
  const jsonCursorLimiter = createRateLimiter({ windowMs: 10000, maxRequests: 120 });
  const jsonAssetLimiter = createRateLimiter({ windowMs: 10000, maxRequests: 60 });
  // Bowlen: live mikken en zwaaien (de pagina stuurt dat gethrottled, zo'n 10 keer per seconde)
  const bowlAimLimiter = createRateLimiter({ windowMs: 10000, maxRequests: 200 });
  const adminLimiter = createRateLimiter({ windowMs: 10000, maxRequests: 30 });

  // Live streams per spel
  const streams = {
    rocket: { clients: new Set(), getState: rocketGame.getPublicState },
    blackjack: { clients: new Set(), getState: blackjackTable.getPublicState },
    roulette: { clients: new Set(), getState: roulette.getPublicState },
    sterrenrad: { clients: new Set(), getState: sterrenrad.getPublicState },
    routegok: { clients: new Set(), getState: routegok.getPublicState },
    wieisjson: { clients: new Set(), getState: wieIsJson.getPublicState },
    bowling: { clients: new Set(), getState: bowling.getPublicState },
    wapentekenen: { clients: new Set(), getState: wapentekenen.getPublicState },
    bets: { clients: new Set(), getState: casino.getPublicBets }
  };
  // Wie is JSON: welke speler hoort bij welke verbinding (cursors gaan alleen naar wie JSON al vond)
  const jsonStreamUsers = new Map();

  // Lichte stream voor elke pagina: meldt een herstart en laat een nieuwe opstart herkennen (bootId)
  const BOOT_ID = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const liveClients = new Set();

  function handleLive(req, res) {
    setBaseHeaders(res);
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no'
    });
    res.write('retry: 1000\n');
    res.write(`data: ${JSON.stringify({ boot: BOOT_ID })}\n\n`);
    // Regent het net appels (Wie is JSON)? Dan doet deze pagina meteen mee
    const rain = wieIsJson.getAppleRain();
    if (rain) res.write(`event: apples\ndata: ${JSON.stringify({ ...rain, serverNow: Date.now() })}\n\n`);
    liveClients.add(res);
    // Ingelogd? Dan krijgt deze pagina ook live je saldo, keys, spins en afwas-status (event 'me')
    const user = getUser(req);
    if (user) {
      liveUsers.set(res, user.id);
      const status = meStatus(user.id);
      if (status) res.write(`event: me\ndata: ${JSON.stringify(status)}\n\n`);
    }
    req.on('close', () => { liveClients.delete(res); liveUsers.delete(res); });
  }

  // Live saldo: elke seconde kijken of er voor een verbonden speler iets veranderd is (spel, Discord, beheer, ander tabblad)
  const liveUsers = new Map();   // verbinding -> userId
  const lastMeSent = new Map();  // userId -> laatst gestuurde status (JSON)
  function meStatus(userId) {
    try {
      return { balance: casino.getUserBalance(userId), canWash: afwas.canWash(userId), washBelow: afwas.MAX_BALANCE, keys: crates.countKeys(userId), spins: dailySpin.countSpins(userId) };
    } catch (error) {
      return null;
    }
  }
  setInterval(() => {
    const byUser = new Map();
    for (const [res, userId] of liveUsers) {
      if (!byUser.has(userId)) byUser.set(userId, []);
      byUser.get(userId).push(res);
    }
    for (const userId of lastMeSent.keys()) if (!byUser.has(userId)) lastMeSent.delete(userId);
    for (const [userId, targets] of byUser) {
      const status = meStatus(userId);
      if (!status) continue;
      const text = JSON.stringify(status);
      if (lastMeSent.get(userId) === text) continue;
      lastMeSent.set(userId, text);
      const message = `event: me\ndata: ${text}\n\n`;
      for (const res of targets) {
        try { stuurLive(res, message); } catch (error) { /* verbinding is al weg */ }
      }
    }
  }, 1000).unref();

  // Een slapend tabblad of weggevallen telefoon haalt niets meer op; alles blijft dan in het geheugen wachten tot de
  // verbinding na een kwartier afbreekt. Boven de grens gaat hij dicht; de pagina verbindt zelf opnieuw (EventSource)
  // en krijgt dan de actuele stand.
  function stuurLive(res, text) {
    if (res.writableLength > MAX_SSE_BUFFER_BYTES) { res.destroy(); return; }
    res.write(text);
  }

  function broadcast(stream) {
    const message = `data: ${JSON.stringify(stream.getState())}\n\n`;
    for (const res of stream.clients) stuurLive(res, message);
  }

  chat.events.on('message', message => {
    const text = `event: chat\ndata: ${JSON.stringify(message)}\n\n`;
    for (const res of liveClients) stuurLive(res, text);
  });
  rocketGame.events.on('update', () => broadcast(streams.rocket));
  blackjackTable.events.on('update', () => broadcast(streams.blackjack));
  roulette.events.on('update', () => broadcast(streams.roulette));
  sterrenrad.events.on('update', () => broadcast(streams.sterrenrad));
  routegok.events.on('update', () => broadcast(streams.routegok));
  wieIsJson.events.on('update', () => broadcast(streams.wieisjson));
  bowling.events.on('update', () => broadcast(streams.bowling));
  // Bowlen: waar de gooier mikt, zodat de rest meekijkt
  bowling.events.on('aim', payload => {
    const text = `event: aim\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of streams.bowling.clients) stuurLive(res, text);
  });
  wapentekenen.events.on('update', () => broadcast(streams.wapentekenen));
  // Weddenschappen: elke wijziging (Discord, website, admin, sluittijd) live naar de pagina; gebundeld per tik
  let betsBroadcastQueued = false;
  const queueBetsBroadcast = () => {
    if (betsBroadcastQueued) return;
    betsBroadcastQueued = true;
    setImmediate(() => { betsBroadcastQueued = false; if (streams.bets.clients.size) broadcast(streams.bets); });
  };
  for (const name of ['created', 'updated', 'resolved', 'deleted']) casino.betEvents.on(name, queueBetsBroadcast);
  wieIsJson.events.on('cursors', payload => {
    const text = `event: cursors\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of streams.wieisjson.clients) {
      if (wieIsJson.canSeeCursors(jsonStreamUsers.get(res))) stuurLive(res, text);
    }
  });
  // De Appelman is gevonden: appelregen op elke open pagina
  wieIsJson.events.on('apples', payload => {
    const text = `event: apples\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of liveClients) stuurLive(res, text);
  });

  // Houdt verbindingen (en de Cloudflare tunnel) open en geeft de browser een verse server tijd
  setInterval(() => {
    const message = `event: time\ndata: ${JSON.stringify({ serverNow: Date.now() })}\n\n`;
    for (const stream of Object.values(streams)) {
      for (const res of stream.clients) stuurLive(res, message);
    }
    for (const res of liveClients) stuurLive(res, message);
  }, HEARTBEAT_MS).unref();

  // Wie er online is: alleen ingelogde spelers met een zichtbaar tabblad (connection.js pingt elke 15 s)
  const online = new Map();

  function markOnline(user, page, idle) {
    const game = String(page || '').replace(/^\/+|\/+$/g, '').split('/')[0];
    online.set(user.id, {
      username: user.username,
      avatar: user.avatar,
      game: Object.prototype.hasOwnProperty.call(ONLINE_GAMES, game) ? game : null,
      idle: Boolean(idle),
      lastSeen: Date.now()
    });
  }

  function getOnline() {
    const cutoff = Date.now() - ONLINE_WINDOW_MS;
    const users = [];
    for (const [id, entry] of online) {
      if (entry.lastSeen < cutoff) online.delete(id);
      else users.push({ id, ...entry });
    }
    // Actieve spelers eerst; wie 10+ min niets doet staat als idle onderaan en telt niet mee
    users.sort((a, b) => (a.idle - b.idle) || (b.lastSeen - a.lastSeen));
    return {
      count: users.filter(u => !u.idle).length,
      users: users.slice(0, MAX_ONLINE_SHOWN).map(({ id, username, avatar, game, idle }) => ({
        username,
        avatar,
        skin: skins.skinOf(id),
        idle,
        balance: casino.getUserBalance(id),
        game: game ? { name: ONLINE_GAMES[game], path: `/${game}` } : null
      }))
    };
  }

  function readStatic(file) {
    if (!staticCache.has(file)) staticCache.set(file, fs.readFileSync(file));
    return staticCache.get(file);
  }

  function getUser(req) {
    return rocketAuth.getSessionUser(parseCookies(req)[COOKIE_NAME]);
  }

  function handleLogin(req, res, url) {
    // Het doel komt uit de vaste lijst zelf, nooit rechtstreeks uit de URL
    const next = LOGIN_TARGETS[LOGIN_TARGETS.indexOf(url.searchParams.get('next'))] || '/rocket';
    const ipLimit = actionLimiter.check(`login:${getClientIp(req)}`);
    const token = ipLimit.allowed ? rocketAuth.redeemLoginCode(url.searchParams.get('code')) : null;
    if (!token) {
      // Al ingelogd op dit apparaat? Dan is een verlopen link geen probleem
      redirect(res, getUser(req) ? next : `${next}?login=invalid`);
      return;
    }
    redirect(res, next, sessionCookie(req, token, COOKIE_MAX_AGE));
  }

  function handleStream(req, res, stream) {
    const total = Object.values(streams).reduce((sum, s) => sum + s.clients.size, 0);
    if (total >= MAX_STREAM_CLIENTS) {
      sendJson(res, 503, { error: 'too_many_clients' });
      return;
    }
    setBaseHeaders(res);
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no'
    });
    res.write('retry: 2000\n');
    res.write(`data: ${JSON.stringify(stream.getState())}\n\n`);
    stream.clients.add(res);
    // Aan de blackjack tafel telt een open verbinding als "aanwezig"
    const user = stream === streams.blackjack ? getUser(req) : null;
    if (user) blackjackTable.connect(user.id);
    if (stream === streams.wieisjson) {
      const jsonUser = getUser(req);
      if (jsonUser) jsonStreamUsers.set(res, jsonUser.id);
    }
    req.on('close', () => {
      stream.clients.delete(res);
      jsonStreamUsers.delete(res);
      if (user) blackjackTable.disconnect(user.id);
    });
  }

  async function handleTile(req, res, z, x, y) {
    if (!tileLimiter.check(`tile:${getClientIp(req)}`).allowed || !routegok.isTileAllowed(z, x, y)) {
      setBaseHeaders(res);
      res.statusCode = 404;
      res.setHeader('Cache-Control', 'no-store');
      res.end();
      return;
    }
    const body = await routegok.getTile(z, x, y).catch(() => null);
    if (!body) {
      setBaseHeaders(res);
      res.statusCode = 502;
      res.setHeader('Cache-Control', 'no-store');
      res.end();
      return;
    }
    setBaseHeaders(res);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'image/jpeg');
    // Niet in de browser cachen buiten het gebied: daar beslist de server elke ronde opnieuw over
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.end(body);
  }

  async function handleAction(req, res, action) {
    if (!String(req.headers['content-type'] || '').startsWith('application/json')) {
      sendJson(res, 415, { ok: false, message: 'Verkeerd verzoek.' });
      return;
    }
    const user = getUser(req);
    if (!user) {
      sendJson(res, 401, { ok: false, code: 'login', message: 'Je bent niet ingelogd. Typ /rocket, /spin, /tafel, /plinko, /slots, /roulette, /sterrenrad, /routegok, /wieisjson, /sport, /wapentekenen, /mines, /bakersgame, /snackmaster, /fuik, /shop, /weddenschap of /afwassen in Discord voor je persoonlijke link.' });
      return;
    }
    const limiter = action === 'plinko/drop' ? plinkoLimiter
      : action.startsWith('mines/') ? minesLimiter
      : action.startsWith('freecell/') ? freecellLimiter
      : action.startsWith('snackmaster/') ? snackLimiter
      : action === 'wieisjson/cursor' ? jsonCursorLimiter
      : action === 'wieisjson/click' ? jsonClickLimiter
      : action === 'bowling/aim' ? bowlAimLimiter
      : (action === 'roulette/bet' || action.startsWith('sterrenrad/') || action.startsWith('routegok/') || action.startsWith('wieisjson/') || action.startsWith('bowling/') || action.startsWith('wapentekenen/')) ? rouletteLimiter
      : actionLimiter;
    if (!limiter.check(user.id).allowed) {
      sendJson(res, 429, { ok: false, code: 'limit', message: 'Rustig aan! Probeer het over een paar seconden opnieuw.' });
      return;
    }

    let body;
    try {
      body = await readJsonBody(req, action === 'roulette/bet' ? MAX_ROULETTE_BODY_BYTES : action === 'wapentekenen/submit' ? MAX_WAPEN_BODY_BYTES : MAX_BODY_BYTES);
    } catch (error) {
      sendJson(res, 400, { ok: false, message: 'Verkeerd verzoek.' });
      return;
    }

    let result;
    switch (action) {
      case 'rocket/start': result = rocketGame.startGame(user); break;
      case 'rocket/join': result = rocketGame.join(user, body.bet, body.autoCashout); break;
      case 'rocket/leave': result = rocketGame.leave(user); break;
      case 'rocket/cashout': result = rocketGame.cashOut(user); break;
      case 'spin/spin': result = dailySpin.spin(user); break;
      case 'blackjack/sit': result = blackjackTable.sit(user, Number.isInteger(body.seat) ? body.seat : null); break;
      case 'blackjack/leave': result = blackjackTable.standUp(user, Number.isInteger(body.seat) ? body.seat : null); break;
      case 'blackjack/bet': result = blackjackTable.placeBet(user, body.amount, Number.isInteger(body.seat) ? body.seat : null); break;
      case 'blackjack/act': result = blackjackTable.act(user, String(body.action || '')); break;
      case 'plinko/drop': result = plinko.drop(user, body.bet, body.risk, body.rows); break;
      case 'mines/start': result = mines.start(user, body.bet, body.mines); break;
      case 'mines/reveal': result = mines.reveal(user, body.game, body.tile); break;
      case 'mines/cashout': result = mines.cashOut(user, body.game); break;
      case 'mines/auto': result = mines.autoBet(user, body.bet, body.mines, body.tiles); break;
      case 'freecell/start': result = freecell.start(user, body); break;
      case 'freecell/restart': result = freecell.restart(user, body.game); break;
      case 'freecell/move': result = freecell.move(user, body); break;
      case 'freecell/undo': result = freecell.undo(user, body.game); break;
      case 'freecell/redo': result = freecell.redo(user, body.game); break;
      case 'freecell/hint': result = freecell.hint(user, body.game); break;
      case 'slots/spin': result = slots.spin(user, body.bet, body.machine); break;
      case 'roulette/bet': result = roulette.placeBets(user, body.bets); break;
      case 'sterrenrad/bet': result = sterrenrad.placeBets(user, body.bets); break;
      case 'sterrenrad/choose': result = sterrenrad.choose(user, body.choice); break;
      case 'routegok/start': result = routegok.startRound(user); break;
      case 'routegok/guess': result = routegok.placeGuess(user, body); break;
      case 'routegok/peek': result = routegok.peek(user); break;
      case 'wieisjson/start': result = wieIsJson.startRound(user, body); break;
      case 'wieisjson/join': result = wieIsJson.join(user, body.amount); break;
      case 'wieisjson/leave': result = wieIsJson.leave(user); break;
      case 'wieisjson/ready': result = wieIsJson.ready(user); break;
      case 'wieisjson/click': result = wieIsJson.click(user, body); break;
      case 'bowling/start': result = bowling.startGame(user, body); break;
      case 'bowling/join': result = bowling.join(user); break;
      case 'bowling/leave': result = bowling.leave(user); break;
      case 'bowling/ready': result = bowling.ready(user); break;
      case 'bowling/throw': result = bowling.throwBall(user, body); break;
      case 'bowling/aim': {
        // Licht houden: geen saldo opzoeken bij elke mikbeweging
        sendJson(res, 200, { ok: bowling.aim(user, body).ok });
        return;
      }
      case 'wieisjson/cursor': {
        // Licht houden: geen saldo opzoeken bij elke cursorbeweging
        const moved = wieIsJson.cursor(user, body);
        sendJson(res, 200, { ok: moved.ok });
        return;
      }
      case 'wapentekenen/start': result = wapentekenen.start(user, body); break;
      case 'wapentekenen/join': result = wapentekenen.join(user); break;
      case 'wapentekenen/leave': result = wapentekenen.leave(user); break;
      case 'wapentekenen/submit': result = await wapentekenen.submit(user, body); break;
      case 'wapentekenen/attack': result = wapentekenen.attack(user, body); break;
      case 'afwas/plate': result = afwas.nextPlate(user); break;
      case 'afwas/clean': result = afwas.cleanPlate(user, body.plate); break;
      case 'afwas/reject': result = afwas.rejectPlate(user, body.plate); break;
      case 'snackmaster/open': result = snackmaster.open(user); break;
      case 'snackmaster/next': result = snackmaster.next(user, body.stall); break;
      case 'snackmaster/pause': result = snackmaster.pause(user, body.stall, body.paused === true); break;
      case 'snackmaster/serve': result = snackmaster.serve(user, body); break;
      case 'snackmaster/close': result = snackmaster.close(user, body.stall); break;
      case 'fuik/tap': result = fuik.tap(user, body.slot); break;
      case 'fuik/all': result = fuik.tapAll(user); break;
      case 'keys/open': result = crates.open(user, body.kind); break;
      case 'bets/create': {
        const made = casino.createUserBet(user, body.question, body.closesAt);
        result = { ok: made.success, message: made.success ? 'Je weddenschap staat live, ook in Discord!' : made.error, id: made.betId };
        break;
      }
      case 'bets/place': {
        const placed = casino.placeBet(Number(body.id), user.id, user.username, String(body.choice || ''), Number(body.amount));
        result = { ok: placed.success, message: placed.success ? `${Number(body.amount)} punten ingezet op ${body.choice}!` : placed.error };
        break;
      }
      case 'bets/propose': {
        const proposed = casino.proposeOutcome(Number(body.id), user.id, String(body.outcome || ''));
        result = { ok: proposed.success, message: proposed.success ? 'Uitslag doorgegeven. Een admin keurt hem goed, daarna wordt er uitbetaald.' : proposed.error };
        break;
      }
      case 'shop/buy': {
        const bought = casino.buyShopItem(user.id, user.username, body.item);
        result = { ok: bought.success, message: bought.success ? 'Gekocht!' : bought.error };
        break;
      }
      case 'skins/buy': {
        const bought = skins.buySkin(user.id, user.username, body.skin);
        result = { ok: bought.success, message: bought.success ? 'Gekocht! Je draagt hem nu.' : bought.error };
        break;
      }
      case 'skins/equip': {
        const done = skins.equipSkin(user.id, body.skin === null ? null : String(body.skin || ''));
        result = { ok: done.success, message: done.success ? 'Opgeslagen.' : done.error };
        break;
      }
      case 'shop/delivered': {
        if (user.id !== casino.SHOP_ADMIN_ID) {
          sendJson(res, 403, { ok: false, message: 'Alleen voor de admin.' });
          return;
        }
        const done = Number.isInteger(body.id) && casino.setPurchaseDelivered(body.id, body.delivered === true);
        result = { ok: done, message: done ? 'Opgeslagen.' : 'Aankoop niet gevonden.' };
        break;
      }
      case 'blackjack/insurance': result = blackjackTable.insurance(user, Boolean(body.take), Number.isInteger(body.seat) ? body.seat : null); break;
      case 'spin/reminder':
        dailySpin.setReminder(user.id, Boolean(body.enabled));
        result = { ok: true, message: body.enabled ? 'Je krijgt elke ochtend een DM als je spin klaarstaat.' : 'Ochtendmeldingen staan uit.' };
        break;
      case 'chat/send': {
        const sent = chat.send(user, body.text);
        sendJson(res, sent.ok ? 200 : 400, { ok: sent.ok, message: sent.message, notice: sent.notice });
        return;
      }
      case 'logout':
        rocketAuth.deleteSession(parseCookies(req)[COOKIE_NAME]);
        res.setHeader('Set-Cookie', sessionCookie(req, '', 0));
        result = { ok: true, message: 'Uitgelogd.' };
        break;
      default:
        sendJson(res, 404, { ok: false, message: 'Onbekende actie.' });
        return;
    }

    // Bij Snackmaster hoort "nog geen klant" of "niet de bestelling" gewoon bij het spel: geen fout in de browserconsole
    const expected = action.startsWith('snackmaster/') && SNACK_EXPECTED.has(result.code);
    sendJson(res, result.ok || expected ? 200 : 400, { ...result, balance: casino.getUserBalance(user.id) });
  }

  // =====================================================
  // BEHEER (/admin)
  // =====================================================
  // Alleen de super admin, op Discord-ID. Voor ieder ander bestaat het paneel niet (404, zelfde als een onbekende pagina).
  function getAdmin(req) {
    const user = getUser(req);
    return user && user.id === casino.SHOP_ADMIN_ID ? user : null;
  }

  // Disasters is standaard dicht ("binnenkort"). De beheerder en de eigen machine mogen al testen;
  // bezoekers zien de wachtpagina tot de schakelaar in /admin aan staat.
  function disastersOpenVoor(req) {
    if (disastersInstellingen.isOpen() || getAdmin(req)) return true;
    const host = String(req.headers.host || '').replace(/:\d+$/, '');
    return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
  }

  function notFound(res) {
    sendJson(res, 404, { error: 'not_found' });
  }

  // Extra slot tegen verzoeken vanaf een andere site (naast SameSite=Lax en het verplichte JSON content-type)
  function isSameOrigin(req) {
    const site = req.headers['sec-fetch-site'];
    if (site && site !== 'same-origin') return false;
    const origin = req.headers.origin;
    if (!origin) return true;
    try {
      return new URL(origin).host === req.headers.host;
    } catch (error) {
      return false;
    }
  }

  async function handleAdminAction(req, res, action) {
    const admin = getAdmin(req);
    if (!admin) {
      notFound(res);
      return;
    }
    if (!String(req.headers['content-type'] || '').startsWith('application/json') || !isSameOrigin(req)) {
      sendJson(res, 403, { ok: false, message: 'Verzoek geweigerd.' });
      return;
    }
    if (!adminLimiter.check(`admin:${admin.id}`).allowed) {
      sendJson(res, 429, { ok: false, message: 'Rustig aan, probeer het zo opnieuw.' });
      return;
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch (error) {
      sendJson(res, 400, { ok: false, message: 'Verkeerd verzoek.' });
      return;
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) body = {};

    let result;
    switch (action) {
      case 'balance': result = adminPanel.changeBalance(admin, body); break;
      case 'keys': result = adminPanel.changeKeys(admin, body); break;
      case 'keyall': result = adminPanel.keyAll(admin, body); break;
      case 'balanceall': result = adminPanel.balanceAll(admin, body); break;
      case 'disasters': result = adminPanel.setDisasters(admin, body); break;
      case 'restart':
        result = await adminPanel.restart(admin);
        if (result.ok) result.bootId = BOOT_ID;
        break;
      default:
        notFound(res);
        return;
    }
    console.log(`[ADMIN] ${admin.username} ${action}: ${result.message}`);
    sendJson(res, result.ok ? 200 : 400, result);
  }

  /**
   * @returns {boolean} true als het verzoek door de website is afgehandeld
   */
  function getMonitoringStats() {
    const cutoff = Date.now() - ONLINE_WINDOW_MS;
    let onlineUsers = 0;
    for (const entry of online.values()) if (entry.lastSeen >= cutoff && !entry.idle) onlineUsers++;
    const perStream = {};
    let sseClients = 0;
    for (const [name, stream] of Object.entries(streams)) {
      perStream[name] = stream.clients.size;
      sseClients += stream.clients.size;
    }
    return { streams: perStream, sseClients, sseLimit: MAX_STREAM_CLIENTS, onlineUsers };
  }

  // Laat alle open pagina's meteen weten dat de bot herstart, zodat ze direct de herstart-melding tonen
  function announceRestart() {
    const message = `event: restart\ndata: {}\n\n`;
    const targets = [...liveClients];
    for (const stream of Object.values(streams)) targets.push(...stream.clients);
    for (const res of targets) {
      try { res.write(message); } catch (error) { /* verbinding is al weg */ }
    }
  }

  handleCasinoWeb.getMonitoringStats = getMonitoringStats;
  handleCasinoWeb.announceRestart = announceRestart;
  handleCasinoWeb.getUser = getUser;   // ook voor de Disasters-WebSocket (modules/disasters/server.js)
  return handleCasinoWeb;

  function handleCasinoWeb(req, res, url) {
    const { pathname } = url;

    if (req.method === 'GET') {
      switch (pathname) {
        case '/':
          redirect(res, '/rocket');
          return true;
        case '/rocket':
        case '/rocket/':
          sendPage(res, pages.rocket);
          return true;
        case '/blackjack':
        case '/blackjack/':
          sendPage(res, pages.blackjack);
          return true;
        case '/plinko':
        case '/plinko/':
          sendPage(res, pages.plinko);
          return true;
        case '/api/plinko/status': {
          const user = getUser(req);
          const payload = { linked: Boolean(user), config: plinko.getConfig() };
          if (user) {
            casino.getOrCreateUser(user.id, user.username);
            Object.assign(payload, { user, balance: casino.getUserBalance(user.id), stats: plinko.getStats(user.id) });
          }
          sendJson(res, 200, payload);
          return true;
        }
        case '/mines':
        case '/mines/':
          sendPage(res, pages.mines);
          return true;
        case '/api/mines/status': {
          const user = getUser(req);
          const payload = { linked: Boolean(user), config: mines.getConfig() };
          if (user) {
            casino.getOrCreateUser(user.id, user.username);
            Object.assign(payload, { user, balance: casino.getUserBalance(user.id), stats: mines.getStats(user.id), game: mines.getGame(user.id) });
          }
          sendJson(res, 200, payload);
          return true;
        }
        case '/freecell':
        case '/freecell/':
        case '/bakers-game':
        case '/bakers-game/':
          sendPage(res, pages.freecell);
          return true;
        case '/api/freecell/status': {
          const user = getUser(req);
          const payload = { linked: Boolean(user), config: freecell.getConfig(), serverNow: Date.now() };
          if (user) {
            casino.getOrCreateUser(user.id, user.username);
            Object.assign(payload, { user, balance: casino.getUserBalance(user.id), stats: freecell.getStats(user.id), game: freecell.getGame(user.id) });
          }
          sendJson(res, 200, payload);
          return true;
        }
        case '/slots':
        case '/slots/':
          sendPage(res, pages.slots);
          return true;
        case '/api/slots/status': {
          const user = getUser(req);
          const payload = { linked: Boolean(user), config: slots.getConfig() };
          if (user) {
            casino.getOrCreateUser(user.id, user.username);
            Object.assign(payload, { user, balance: casino.getUserBalance(user.id), ...slots.getStatus(user.id) });
          }
          sendJson(res, 200, payload);
          return true;
        }
        case '/roulette':
        case '/roulette/':
          sendPage(res, pages.roulette);
          return true;
        case '/api/roulette/status': {
          const user = getUser(req);
          const payload = { linked: Boolean(user), config: roulette.getConfig() };
          if (user) {
            casino.getOrCreateUser(user.id, user.username);
            Object.assign(payload, { user, balance: casino.getUserBalance(user.id), stats: roulette.getStats(user.id) });
          }
          sendJson(res, 200, payload);
          return true;
        }
        case '/api/live':
          handleLive(req, res);
          return true;
        case '/api/roulette/stream':
          handleStream(req, res, streams.roulette);
          return true;
        case '/sterrenrad':
        case '/sterrenrad/':
          sendPage(res, pages.sterrenrad);
          return true;
        case '/api/sterrenrad/status': {
          const user = getUser(req);
          const payload = { linked: Boolean(user), config: sterrenrad.getConfig() };
          if (user) {
            casino.getOrCreateUser(user.id, user.username);
            Object.assign(payload, { user, balance: casino.getUserBalance(user.id), stats: sterrenrad.getStats(user.id) });
          }
          sendJson(res, 200, payload);
          return true;
        }
        case '/api/sterrenrad/stream':
          handleStream(req, res, streams.sterrenrad);
          return true;
        case '/api/sterrenrad/time':
          // Klokmeting (heen-en-terug) zodat de show in elke browser gelijk loopt met de server
          sendJson(res, 200, { serverNow: Date.now() });
          return true;
        case '/routegok':
        case '/routegok/':
          sendPage(res, pages.routegok);
          return true;
        case '/api/routegok/status': {
          const user = getUser(req);
          const payload = { linked: Boolean(user), config: routegok.getConfig() };
          if (user) {
            casino.getOrCreateUser(user.id, user.username);
            Object.assign(payload, { user, balance: casino.getUserBalance(user.id), stats: routegok.getStats(user.id), mine: routegok.getMyEntry(user.id) });
          }
          sendJson(res, 200, payload);
          return true;
        }
        case '/disasters':
        case '/disasters/':
          sendPage(res, disastersOpenVoor(req) ? pages.disasters : pages.disastersWacht);
          return true;
        case '/api/disasters/status': {
          const user = getUser(req);
          sendJson(res, 200, {
            open: disastersInstellingen.isOpen(),
            admin: Boolean(user && user.id === casino.SHOP_ADMIN_ID),
            // Kan déze bezoeker het spel openen? Dat is dezelfde regel als de pagina en de WebSocket: open,
            // de beheerder, of de eigen machine (lokaal testen). De kaart in het casino gebruikt dit.
            toegang: disastersOpenVoor(req)
          });
          return true;
        }
        case '/sport':
        case '/sport/':
          sendPage(res, pages.sport);
          return true;
        case '/api/bowling/status': {
          const user = getUser(req);
          const payload = { linked: Boolean(user), config: bowling.getConfig(), serverNow: Date.now() };
          if (user) {
            casino.getOrCreateUser(user.id, user.username);
            Object.assign(payload, { user, balance: casino.getUserBalance(user.id), stats: bowling.getStats(user.id), mine: bowling.getMyEntry(user.id) });
          }
          sendJson(res, 200, payload);
          return true;
        }
        case '/api/bowling/stream':
          handleStream(req, res, streams.bowling);
          return true;
        case '/api/routegok/stream':
          handleStream(req, res, streams.routegok);
          return true;
        case '/wieisjson':
        case '/wieisjson/':
          sendPage(res, pages.wieisjson);
          return true;
        case '/wieisjson/json.svg':
          sendStatic(res, wieIsJson.getPoster('json'), 'image/svg+xml; charset=utf-8');
          return true;
        case '/wieisjson/appel.svg':
          sendStatic(res, wieIsJson.getPoster('apple'), 'image/svg+xml; charset=utf-8');
          return true;
        case '/wieisjson/nep.svg':
          sendStatic(res, wieIsJson.getPoster('nep'), 'image/svg+xml; charset=utf-8');
          return true;
        case '/api/wieisjson/status': {
          const user = getUser(req);
          const payload = { linked: Boolean(user), config: wieIsJson.getConfig(), serverNow: Date.now() };
          if (user) {
            casino.getOrCreateUser(user.id, user.username);
            Object.assign(payload, { user, balance: casino.getUserBalance(user.id), stats: wieIsJson.getStats(user.id), mine: wieIsJson.getMyEntry(user.id) });
          }
          sendJson(res, 200, payload);
          return true;
        }
        case '/api/wieisjson/stream':
          handleStream(req, res, streams.wieisjson);
          return true;
        case '/wapentekenen':
        case '/wapentekenen/':
          sendPage(res, pages.wapentekenen);
          return true;
        case '/api/wapentekenen/status': {
          const user = getUser(req);
          const payload = { linked: Boolean(user), config: wapentekenen.getConfig(), serverNow: Date.now() };
          if (user) {
            casino.getOrCreateUser(user.id, user.username);
            Object.assign(payload, { user, balance: casino.getUserBalance(user.id), stats: wapentekenen.getStats(user.id), mine: wapentekenen.getMyEntry(user.id) });
          }
          sendJson(res, 200, payload);
          return true;
        }
        case '/api/wapentekenen/stream':
          handleStream(req, res, streams.wapentekenen);
          return true;
        case '/afwas':
        case '/afwas/':
          sendPage(res, pages.afwas);
          return true;
        case '/api/afwas/status': {
          const user = getUser(req);
          const payload = { linked: Boolean(user), config: afwas.getConfig() };
          if (user) {
            casino.getOrCreateUser(user.id, user.username);
            Object.assign(payload, { user, balance: casino.getUserBalance(user.id), canWash: afwas.canWash(user.id), stats: afwas.getStats(user.id) });
          }
          sendJson(res, 200, payload);
          return true;
        }
        case '/snackmaster':
        case '/snackmaster/':
          sendPage(res, pages.snackmaster);
          return true;
        case '/api/snackmaster/status': {
          const user = getUser(req);
          const payload = { linked: Boolean(user), config: snackmaster.getConfig() };
          if (user) {
            casino.getOrCreateUser(user.id, user.username);
            Object.assign(payload, { user, balance: casino.getUserBalance(user.id), stats: snackmaster.getStats(user.id) });
          }
          sendJson(res, 200, payload);
          return true;
        }
        case '/fuik':
        case '/fuik/':
          sendPage(res, pages.fuik);
          return true;
        case '/api/fuik/status': {
          const user = getUser(req);
          const payload = { linked: Boolean(user), config: fuik.getConfig(), serverNow: Date.now() };
          if (user) {
            casino.getOrCreateUser(user.id, user.username);
            Object.assign(payload, { user, balance: casino.getUserBalance(user.id), ...fuik.getStatus(user.id) });
          }
          sendJson(res, 200, payload);
          return true;
        }
        case '/keys':
        case '/keys/':
          sendPage(res, pages.keys);
          return true;
        case '/api/keys/status': {
          const user = getUser(req);
          const payload = { linked: Boolean(user), config: crates.getConfig(), serverNow: Date.now() };
          if (user) {
            casino.getOrCreateUser(user.id, user.username);
            Object.assign(payload, { user, balance: casino.getUserBalance(user.id), ...crates.getStatus(user.id) });
          }
          sendJson(res, 200, payload);
          return true;
        }
        case '/shop':
        case '/shop/':
          sendPage(res, pages.shop);
          return true;
        case '/api/shop/status': {
          const user = getUser(req);
          const payload = { linked: Boolean(user) };
          if (user) {
            casino.getOrCreateUser(user.id, user.username);
            Object.assign(payload, { user, balance: casino.getUserBalance(user.id), shop: casino.getShopStatus(user.id), skins: skins.getSkinStatus(user.id) });
            if (user.id === casino.SHOP_ADMIN_ID) payload.purchases = casino.getAllShopPurchases();
          }
          sendJson(res, 200, payload);
          return true;
        }
        case '/stats':
        case '/stats/':
          sendPage(res, pages.stats);
          return true;
        case '/weddenschappen':
        case '/weddenschappen/':
          sendPage(res, pages.weddenschappen);
          return true;
        case '/weddenschappen/nieuw':
        case '/weddenschappen/nieuw/':
          sendPage(res, pages.weddenschapNieuw);
          return true;
        case '/api/bets/status': {
          const user = getUser(req);
          const payload = { linked: Boolean(user), ...casino.getPublicBets() };
          if (user) {
            casino.getOrCreateUser(user.id, user.username);
            Object.assign(payload, { user, balance: casino.getUserBalance(user.id), createdToday: casino.betsCreatedToday(user.id), isAdmin: user.id === casino.SHOP_ADMIN_ID });
          }
          sendJson(res, 200, payload);
          return true;
        }
        case '/api/bets/stream':
          handleStream(req, res, streams.bets);
          return true;
        case '/admin':
        case '/admin/':
          if (!getAdmin(req)) return false;
          sendPage(res, pages.admin);
          return true;
        case '/api/admin/overview': {
          const admin = getAdmin(req);
          if (!admin) {
            notFound(res);
            return true;
          }
          sendJson(res, 200, { user: admin, balance: casino.getUserBalance(admin.id), bootId: BOOT_ID, online: getOnline().count, ...adminPanel.getOverview() });
          return true;
        }
        case '/api/admin/status':
          if (!getAdmin(req)) {
            notFound(res);
            return true;
          }
          sendJson(res, 200, { bootId: BOOT_ID, ...adminPanel.getStatus() });
          return true;
        case '/api/stats': {
          const user = getUser(req);
          const payload = stats.getOverview(user ? user.id : null);
          payload.linked = Boolean(user);
          if (user) Object.assign(payload, { user, balance: casino.getUserBalance(user.id) });
          sendJson(res, 200, payload);
          return true;
        }
        case '/api/blackjack/stream':
          handleStream(req, res, streams.blackjack);
          return true;
        case '/spin':
        case '/spin/':
        case '/daily':
        case '/daily/':
          sendPage(res, pages.spin);
          return true;
        case '/login':
          handleLogin(req, res, url);
          return true;
        case '/connection.js':
          sendStatic(res, readStatic(path.join(WEB_DIR, 'connection.js')), 'text/javascript; charset=utf-8');
          return true;
        case '/skins.js':
          sendStatic(res, readStatic(path.join(WEB_DIR, 'skins.js')), 'text/javascript; charset=utf-8');
          return true;
        case '/rocket/login':
          url.searchParams.set('next', '/rocket');
          handleLogin(req, res, url);
          return true;
        case '/api/me':
        case '/api/rocket/me': {
          const user = getUser(req);
          if (!user) {
            sendJson(res, 200, { linked: false, washBelow: afwas.MAX_BALANCE });
            return true;
          }
          casino.getOrCreateUser(user.id, user.username);
          sendJson(res, 200, { linked: true, user, balance: casino.getUserBalance(user.id), washBelow: afwas.MAX_BALANCE, canWash: afwas.canWash(user.id), keys: crates.countKeys(user.id), spins: dailySpin.countSpins(user.id), isAdmin: user.id === casino.SHOP_ADMIN_ID });
          return true;
        }
        case '/api/chat':
          sendJson(res, 200, { messages: chat.getHistory(), max: chat.MAX_LENGTH });
          return true;
        case '/api/online': {
          const user = getUser(req);
          if (user && url.searchParams.get('active') === '1') markOnline(user, url.searchParams.get('page'), url.searchParams.get('idle') === '1');
          sendJson(res, 200, getOnline());
          return true;
        }
        case '/api/rocket/state':
          sendJson(res, 200, rocketGame.getPublicState());
          return true;
        case '/api/rocket/stream':
          handleStream(req, res, streams.rocket);
          return true;
        case '/api/spin/status': {
          const user = getUser(req);
          const payload = { serverNow: Date.now(), wheel: dailySpin.getWheel(), linked: Boolean(user) };
          if (user) {
            casino.getOrCreateUser(user.id, user.username);
            Object.assign(payload, { user, balance: casino.getUserBalance(user.id), ...dailySpin.getStatus(user) });
          }
          sendJson(res, 200, payload);
          return true;
        }
        default:
          break;
      }

      const vendorMatch = pathname.match(/^\/vendor\/three\/((?:addons\/[a-z]+\/)?[A-Za-z.]+\.js)$/);
      if (vendorMatch && Object.hasOwn(VENDOR_FILES, vendorMatch[1])) {
        sendStatic(res, readStatic(VENDOR_FILES[vendorMatch[1]]), 'text/javascript; charset=utf-8',
          url.searchParams.get('v') === THREE_VERSIE ? 'public, max-age=31536000, immutable' : 'public, max-age=86400');
        return true;
      }
      const tileMatch = pathname.match(/^\/api\/routegok\/tile\/(\d{1,2})\/(\d{1,6})\/(\d{1,6})\.jpg$/);
      if (tileMatch) {
        handleTile(req, res, Number(tileMatch[1]), Number(tileMatch[2]), Number(tileMatch[3]));
        return true;
      }
      const jsonBoardMatch = pathname.match(/^\/api\/wieisjson\/board\/([a-z0-9]{1,20})\/([A-Za-z0-9_-]{1,20})\/(bg\.webp|bg-hd\.webp|fg\.webp|sprites\.webp|anim\.webp|walk\.json)(\.enc)?$/);
      if (jsonBoardMatch) {
        const allowed = jsonAssetLimiter.check(`json:${getClientIp(req)}`).allowed;
        const asset = !allowed ? null
          : jsonBoardMatch[4] ? wieIsJson.getEncryptedAsset(jsonBoardMatch[1], jsonBoardMatch[2], jsonBoardMatch[3])
            : wieIsJson.getAsset(jsonBoardMatch[1], jsonBoardMatch[2], jsonBoardMatch[3]);
        setBaseHeaders(res);
        if (!asset) {
          res.statusCode = 404;
          res.setHeader('Cache-Control', 'no-store');
          res.end();
          return true;
        }
        res.statusCode = 200;
        res.setHeader('Content-Type', asset.type);
        res.setHeader('Cache-Control', 'private, max-age=3600');
        res.end(asset.body);
        return true;
      }
      const wapenMatch = pathname.match(/^\/api\/wapentekenen\/img\/([a-z0-9]{1,20})\/([01])\/([A-Za-z0-9_-]{1,20})\.png$/);
      if (wapenMatch) {
        const body = jsonAssetLimiter.check(`wapen:${getClientIp(req)}`).allowed
          ? wapentekenen.getImage(wapenMatch[1], Number(wapenMatch[2]), wapenMatch[3]) : null;
        setBaseHeaders(res);
        if (!body) {
          res.statusCode = 404;
          res.setHeader('Cache-Control', 'no-store');
          res.end();
          return true;
        }
        res.statusCode = 200;
        res.setHeader('Content-Type', 'image/png');
        res.setHeader('Cache-Control', 'private, max-age=3600');
        res.end(body);
        return true;
      }
      // Eén submap toegestaan (bijv. js/rampen/), alleen kleine letters: geen '..' mogelijk.
      const disastersJsMatch = pathname.match(/^\/disasters\/js\/((?:[a-z]+\/){0,2}[a-z0-9-]+\.js)$/);
      if (disastersJsMatch) {
        const file = path.join(WEB_DIR, 'disasters', 'js', disastersJsMatch[1]);
        if (!fs.existsSync(file)) return false;
        // Met de juiste ?v= (de importmap in disasters.html) mag de browser hem lang bewaren. De inhoud verandert binnen
        // één versie niet: readStatic houdt vast wat er bij het starten stond.
        sendStatic(res, readStatic(file), 'text/javascript; charset=utf-8',
          url.searchParams.get('v') === disastersVersie() ? 'public, max-age=31536000, immutable' : 'no-cache');
        return true;
      }
      // Maps, previews en geluiden zijn onveranderlijk binnen één versie: de pagina vraagt ze met ?v=<versie> op
      // (map.js/schermen.js/geluid.js), dus dan mag de browser ze lang bewaren. Zonder (juiste) versie in de URL
      // altijd opnieuw controleren, zodat een update nooit stilletjes oude bestanden uit de cache gebruikt.
      const versiePast = url.searchParams.get('v') === disastersVersie();
      const cacheLang = 'public, max-age=31536000, immutable';
      const disastersMapMatch = pathname.match(/^\/disasters\/maps\/([a-z0-9-]+\.vdm)$/);
      if (disastersMapMatch) {
        const file = path.join(WEB_DIR, 'disasters', 'maps', disastersMapMatch[1]);
        if (!fs.existsSync(file)) return false;
        sendStatic(res, readStatic(file), 'application/octet-stream', versiePast ? cacheLang : 'no-cache');
        return true;
      }
      const disastersPreviewMatch = pathname.match(/^\/disasters\/maps\/([a-z0-9-]+\.webp)$/);
      if (disastersPreviewMatch) {
        const file = path.join(WEB_DIR, 'disasters', 'maps', disastersPreviewMatch[1]);
        if (!fs.existsSync(file)) return false;
        sendStatic(res, readStatic(file), 'image/webp', versiePast ? cacheLang : 'no-cache');
        return true;
      }
      // Geluiden van Disasters (Kenney, CC0): alleen letters, cijfers en '_' in de naam, dus geen '..' mogelijk.
      const disastersAudioMatch = pathname.match(/^\/disasters\/audio\/([A-Za-z0-9_]+\.ogg)$/);
      if (disastersAudioMatch) {
        const file = path.join(WEB_DIR, 'disasters', 'audio', disastersAudioMatch[1]);
        if (!fs.existsSync(file)) return false;
        sendStatic(res, readStatic(file), 'audio/ogg', versiePast ? cacheLang : 'public, max-age=86400');
        return true;
      }
      const audioMatch = pathname.match(/^\/audio\/([a-z0-9-]+\.mp3)$/);
      if (audioMatch) {
        const file = path.join(WEB_DIR, 'audio', audioMatch[1]);
        if (!fs.existsSync(file)) return false;
        sendStatic(res, readStatic(file), 'audio/mpeg');
        return true;
      }
      const cardMatch = pathname.match(/^\/cards\/([a-z0-9_]+\.png)$/);
      if (cardMatch) {
        const file = path.join(CARDS_DIR, cardMatch[1]);
        if (!fs.existsSync(file)) return false;
        sendStatic(res, readStatic(file), 'image/png');
        return true;
      }
    }

    const adminMatch = pathname.match(/^\/api\/admin\/(balance|keys|keyall|balanceall|disasters|restart)$/);
    if (adminMatch && req.method === 'POST') {
      handleAdminAction(req, res, adminMatch[1]).catch(error => {
        console.error('[CASINO_WEB] Fout bij admin-actie:', error);
        if (!res.headersSent) sendJson(res, 500, { ok: false, message: `Er ging iets mis: ${error.message}` });
      });
      return true;
    }

    const actionMatch = pathname.match(/^\/api\/(rocket\/(?:start|join|leave|cashout)|spin\/(?:spin|reminder)|blackjack\/(?:sit|leave|bet|act|insurance)|plinko\/drop|mines\/(?:start|reveal|cashout|auto)|freecell\/(?:start|restart|move|undo|redo|hint)|slots\/spin|roulette\/bet|sterrenrad\/(?:bet|choose)|routegok\/(?:start|guess|peek)|wieisjson\/(?:start|join|leave|ready|click|cursor)|bowling\/(?:start|join|leave|ready|throw|aim)|wapentekenen\/(?:start|join|leave|submit|attack)|afwas\/(?:plate|clean|reject)|snackmaster\/(?:open|next|pause|serve|close)|fuik\/(?:tap|all)|keys\/open|bets\/(?:create|place|propose)|shop\/(?:buy|delivered)|skins\/(?:buy|equip)|chat\/send|logout|rocket\/logout)$/);
    if (actionMatch && req.method === 'POST') {
      const action = actionMatch[1] === 'rocket/logout' ? 'logout' : actionMatch[1];
      handleAction(req, res, action).catch(error => {
        console.error('[CASINO_WEB] Fout bij actie:', error);
        if (!res.headersSent) sendJson(res, 500, { ok: false, message: 'Er ging iets mis.' });
      });
      return true;
    }

    return false;
  }
}

module.exports = {
  createCasinoWebHandler
};
