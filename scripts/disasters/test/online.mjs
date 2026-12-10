// Kind-proces: de online-variant in Node. Het server-deel draait in ServerRampen (zoals in de lobby), twee nep-browsers
// (en een laatkomer halverwege) draaien het browser-deel met modus 'online', gekoppeld via dezelfde berichten als op
// het net (JSON heen en weer gestuurd, blokken binair). Controleert o.a.:
//   - geen fouten in start/tick/ontvang/toestand, aan de server- en browserkant;
//   - berichten zijn gewone JSON (geen NaN, Map, typed arrays …);
//   - de browser verandert nooit zelf blokken (geen "ctx.change online genegeerd", geen applyChanges buiten de server);
//   - alle browsers (ook de laatkomer) hebben dezelfde actieve rampen en aan het eind dezelfde blokken als de server;
//   - rommelberichten van een browser (ctx.naarServer met onzin) laten de server niet vallen.
// Gebruik: node --import ./registreer.mjs online.mjs <id|combi> [seconden]
import { createRequire } from 'node:module';
import path from 'node:path';
import zlib from 'node:zlib';
import { maakBrowser, BROWSER_RAMPEN, BROWSER_FOUTEN, vangMeldingen, meldingen, zaadVan, maakRandom, TPS, verseKaart, laadKaart, wereldHash } from './nep.mjs';

const require = createRequire(import.meta.url);
const REPO = path.resolve(import.meta.dirname, '../../..');
const { ServerRampen } = require(path.join(REPO, 'modules/disasters/rampen'));

const [wat, sec = '15'] = process.argv.slice(2);
vangMeldingen();
const checks = [], infos = [];
const check = (naam, ok, uitleg = '') => checks.push([naam, !!ok, ok ? '' : String(uitleg)]);
const rampen = BROWSER_RAMPEN;

// Eerste plek in een bericht die geen gewone JSON is (of null als alles goed is).
function nietJson(v, pad = 'bericht', diepte = 0) {
  if (diepte > 12) return `${pad}: te diep`;
  if (v === undefined) return pad.endsWith(']') ? `${pad}: undefined in een lijst (wordt null)` : null;   // een eigenschap zonder waarde valt weg: onschuldig
  if (typeof v === 'function' || typeof v === 'symbol' || typeof v === 'bigint') return `${pad}: ${typeof v}`;
  if (typeof v === 'number') return Number.isFinite(v) ? null : `${pad}: ${v}`;
  if (v === null || typeof v !== 'object') return null;
  if (ArrayBuffer.isView(v) || v instanceof Map || v instanceof Set || v instanceof Date) return `${pad}: ${v.constructor.name}`;
  if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) { const r = nietJson(v[i], `${pad}[${i}]`, diepte + 1); if (r) return r; } return null; }
  if (Object.getPrototypeOf(v) !== Object.prototype && Object.getPrototypeOf(v) !== null) return `${pad}: ${v.constructor?.name}`;
  for (const k of Object.keys(v)) { if (v[k] === undefined) continue; const r = nietJson(v[k], `${pad}.${k}`, diepte + 1); if (r) return r; }
  return null;
}

function speel(ids, seconden, naam, { rommel = true } = {}) {
  const zaad = zaadVan(naam);
  Math.random = maakRandom(zaad);
  const kaart = verseKaart();
  const voor = meldingen.length;
  const serverFouten = [], jsonFouten = [], browserFouten = [], controleFouten = [];
  const browsers = new Map();   // spelerId -> { b, orig }
  let server = null;

  const lever = (id, m) => {
    const x = browsers.get(id);
    if (!x) return;
    const fout = nietJson(m); if (fout && jsonFouten.length < 5) jsonFouten.push(`${m.t}/${m.id}: ${fout}`);
    const j = JSON.parse(JSON.stringify(m));   // zoals over het net
    try {
      if (j.t === 'rampen') x.b.manager.synchroniseer(j.actief || []);
      else if (j.t === 'ramp') x.b.manager.ontvang(j.id, j.b || {});
    } catch (e) { if (browserFouten.length < 5) browserFouten.push(`${id} ontvang ${j.t}/${j.id}: ${e.stack || e}`); }
  };
  const leverBlok = (id, buf) => {
    const x = browsers.get(id);
    if (!x) return;
    const kopie = Buffer.from(buf);   // zoals ontvangen: een eigen kopie
    try { if (!x.b.world.pasBerichtToe(kopie, x.orig, zlib)) controleFouten.push(`${id} t=${server?.ticks}`); }
    catch (e) { if (browserFouten.length < 5) browserFouten.push(`${id} blokbericht: ${e.stack || e}`); }
  };
  const nieuweBrowser = (id, zaadB) => {
    const b = maakBrowser({ kaart, modus: 'online', zaad: zaadB,
      vraag: (rid, aan) => { aan ? server.start(rid) : server.stop(rid); },
      naarServer: (rid, bericht) => server.ontvang(id, rid, JSON.parse(JSON.stringify(bericht))),
      ikId: () => id });
    browsers.set(id, { b, orig: kaart.blocks.slice() });
    return b;
  };

  server = new ServerRampen({
    stuurAlle: m => { for (const id of browsers.keys()) lever(id, m); },
    stuurNaar: (id, m) => lever(id, m),
    stuurBlokken: buf => { for (const id of browsers.keys()) leverBlok(id, buf); },
    spelers: () => [...browsers].map(([id, { b }]) => {
      const p = b.speler;
      return { id, naam: id, levend: !p.dead, pos: { x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw: p.invoer.yaw, pitch: p.pitch, grond: p.onGround, sluip: p.sneaking } };
    }),
    random: maakRandom(zaad ^ 0x9e3779b9),
    log: (...a) => { const t = a.join(' '); if (/mislukt|tick:|ontvang:|toestand:|stop:|laadt niet/.test(t) && serverFouten.length < 5) serverFouten.push(t); },
  });
  server.nieuweWereld(laadKaart().laad());
  const A = nieuweBrowser('a', zaad + 1), B = nieuweBrowser('b', zaad + 2);
  let C = null, fout = null;
  const n = Math.round(seconden * TPS);
  const tikBrowsers = () => { for (const [id, { b }] of browsers) { try { b.tik(); } catch (e) { fout ??= new Error(`browser ${id}: ${e.stack || e}`); } } };

  try {
    // Zoals de lobby bij 'spel': de browsers hebben de wereld geladen.
    for (const id of ids) {
      if (!server.defs.some(d => d.id === id)) throw new Error(`geen server-deel voor '${id}'`);
      const bd = A.manager.defs.find(d => d.id === id);
      if (!bd) throw new Error(`geen browser-ramp '${id}' (laadt rampen/${id}.js?)`);
      if (!bd.server) throw new Error(`browser-deel van '${id}' heeft geen server: maakServer(…), maar er is wel een server-deel`);
      // Via de browser (zoals het menu): vraag de server.
      A.manager.start(id);
      if (!server.active.has(id)) throw new Error(`server startte '${id}' niet na vraag van de browser`);
    }
    let junkGedaan = false;
    for (let k = 0; k < n; k++) {
      server.tick();
      tikBrowsers();
      if (fout) break;
      if (k === Math.floor(n * 0.4) && rommel && !junkGedaan) { junkGedaan = true; stuurRommel(server, ids, browsers); }
      if (k === Math.floor(n / 2)) {
        // Laatkomer: verse wereld; krijgt alles sinds het laden, de lijst en de toestand van elke ramp.
        C = nieuweBrowser('c', zaad + 3);
        server.bijLaden(m => lever('c', m), buf => leverBlok('c', buf));
      }
      // De actieve rampen moeten overal gelijk zijn (de server stopt er misschien al een zelf).
      if (k % TPS === TPS - 1) {
        const srv = [...server.active.keys()].sort().join();
        for (const [id, { b }] of browsers) {
          const bro = [...b.manager.active.keys()].sort().join();
          if (bro !== srv) { fout ??= new Error(`browser ${id} heeft rampen [${bro}], de server [${srv}] (t=${(k / TPS).toFixed(1)} s)`); break; }
        }
        if (fout) break;
      }
    }
    // Einde: alles stoppen en laten uitlopen (naloop, effecten).
    if (!fout) {
      server.stopAlles();
      for (let k = 0; k < 6 * TPS; k++) { server.tick(); tikBrowsers(); }
      for (const [id, { b }] of browsers) check(`${naam}: ${id} heeft na het stoppen geen rampen meer`, !b.manager.active.size, [...b.manager.active.keys()]);
      for (let k = 0; k < 6 * TPS; k++) { server.tick(); tikBrowsers(); }   // nog een controle (elke 5 s) na het uitlopen
    }
  } catch (e) { fout ??= e; }

  check(`${naam}: geen fout`, !fout, fout?.stack || fout);
  check(`${naam}: server zonder fouten`, !serverFouten.length, serverFouten.join(' | '));
  check(`${naam}: berichten zijn gewone JSON`, !jsonFouten.length, jsonFouten.join(' | '));
  check(`${naam}: browser zonder fouten bij ontvangen`, !browserFouten.length, browserFouten.join(' | '));
  const nieuw = meldingen.splice(voor);
  const veranderd = nieuw.filter(m => /genegeerd/.test(m)), rest = nieuw.filter(m => !/genegeerd/.test(m));
  check(`${naam}: browser verandert zelf geen blokken (ctx.change)`, !veranderd.length, veranderd[0]);
  check(`${naam}: geen andere console.warn/error`, !rest.length, rest.slice(0, 3).join(' | '));
  for (const [id, { b }] of browsers) {
    check(`${naam}: ${id} veranderde nooit zelf blokken`, !b.world.schendingen.length, b.world.schendingen.slice(0, 3).join(' | '));
    check(`${naam}: ${id} = server (alle blokken)`, Buffer.compare(Buffer.from(b.world.blocks.buffer), Buffer.from(server.world.blocks.buffer)) === 0, 'blokken verschillen van de server');
  }
  check(`${naam}: controles van de server klopten`, !controleFouten.length, controleFouten.slice(0, 3).join(' '));
  infos.push(`${server.world.veranderd.size} blokken veranderd`);
  return { server, browsers };
}

// Onzin van een browser: de server mag er niet over struikelen (ServerRampen vangt fouten, maar het server-deel hoort
// zelf te controleren; een gevangen fout staat in de log en telt als fout).
function stuurRommel(server, ids, browsers) {
  const junk = [{}, { sla: -1 }, { sla: 1e9 }, { sla: 'x' }, { sla: null }, { x: NaN, y: 'a', z: {} }, { t: 1 }, [], [1, 2], { a: { b: { c: 1 } } },
    { nr: 0.5 }, { id: {} }, { wie: 'zzz' }, { sla: [] }, { sla: { nr: 1 } }, JSON.parse('{"__proto__":{"x":1},"sla":1}')];
  for (const id of ids) for (const wie of ['a', 'zzz']) for (const j of junk) server.ontvang(wie, id, j);
  server.ontvang('a', 'bestaat-niet', {});
}

const { laadServerDelen } = require(path.join(REPO, 'modules/disasters/rampen'));
const serverIds = laadServerDelen(m => checks.push(['server-deel laadt', false, m])).map(d => d.id);
if (wat === 'combi') {
  // Een paar rampen tegelijk (vaste groepen van 3) en daarna alle rampen met een server-deel tegelijk.
  const ids = serverIds.filter(id => rampen.some(r => r.id === id));
  for (let i = 0; i < ids.length; i += 3) { const g = ids.slice(i, i + 3); if (g.length > 1) speel(g, Math.min(10, Number(sec)), `online combi ${g.join('+')}`); }
  if (ids.length > 1) speel(ids, Math.min(8, Number(sec)), 'online alle rampen met server-deel tegelijk');
} else {
  if (!serverIds.includes(wat)) check(`${wat}: heeft een server-deel`, false, 'geen bestand in rampen/server/ met die id');
  else speel([wat], Number(sec), `${wat} online`);
}
console.log(JSON.stringify({ checks, info: infos.slice(-1)[0] || '' }));
process.exit(0);
