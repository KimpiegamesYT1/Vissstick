// Kind-proces: de browser-delen van de rampen in Node (oefenmodus, ctx.online = false), met nep-hud, -lucht, -wereld en
// -speler (nep.mjs). Gebruik (met de loader): node --import ./registreer.mjs lokaal.mjs <id|alles|combi> [seconden]
// Schrijft één regel JSON naar stdout: { checks: [[naam, ok, uitleg]] }.
import { maakBrowser, BROWSER_RAMPEN, BROWSER_FOUTEN, vangMeldingen, meldingen, zaadVan, maakRandom, TPS, verseKaart } from './nep.mjs';

const [wat, sec = '15'] = process.argv.slice(2);
vangMeldingen();
const checks = [], infos = [];
const check = (naam, ok, uitleg = '') => checks.push([naam, !!ok, ok ? '' : String(uitleg)]);
const rampen = BROWSER_RAMPEN;

// Draait `ids` samen in één oefenmodus-wereld voor `seconden`; stopt ze daarna en laat de naloop uitlopen.
function draai(ids, seconden, naam, { stopTussendoor = false } = {}) {
  const zaad = zaadVan(naam);
  Math.random = maakRandom(zaad);
  const b = maakBrowser({ zaad });
  const voor = meldingen.length;
  let fout = null;
  try {
    for (const id of ids) if (!b.manager.start(id)) throw new Error(`start(${id}) gaf false`);
    const n = Math.round(seconden * TPS);
    for (let k = 0; k < n; k++) {
      b.tik();
      if (stopTussendoor && k === Math.floor(n / 2)) { b.manager.stop(ids[0]); }
    }
    b.manager.stopAll();
    for (let k = 0; k < 6 * TPS; k++) b.tik();   // naloop (vuur) en effecten laten uitlopen na het stoppen
    check(`${naam}: alles gestopt`, !b.manager.active.size, `nog actief: ${[...b.manager.active.keys()]}`);
  } catch (e) { fout = e; }
  check(`${naam}: geen fout`, !fout, fout?.stack || fout);
  const nieuw = meldingen.splice(voor);
  check(`${naam}: geen console.warn/error`, !nieuw.length, nieuw.slice(0, 3).join(' | '));
  check(`${naam}: markeringen binnen de map`, !b.world.schendingen.length, b.world.schendingen.slice(0, 3).join(' | '));
  const p = b.speler.pos;
  infos.push(`${b.ticks / TPS} s, ${b.speler.dead ? 'speler dood' : 'speler leeft'}`);
  check(`${naam}: speler heeft een geldige positie`, Number.isFinite(p.x + p.y + p.z), JSON.stringify(p));
  return b;
}

if (wat === 'combi') {
  // Een paar rampen tegelijk (vaste groepen, zodat een fout herhaalbaar is) en daarna álle rampen tegelijk.
  const ids = rampen.map(r => r.id);
  const groepen = [];
  for (let i = 0; i < ids.length; i += 4) groepen.push(ids.slice(i, i + 4));
  for (const g of groepen) draai(g, Math.min(10, Number(sec)), `combi ${g.join('+')}`);
  draai(ids, Math.min(8, Number(sec)), 'alle rampen tegelijk');
} else {
  const r = rampen.find(x => x.id === wat || x.bestand === wat);
  if (!r) {
    const kapot = BROWSER_FOUTEN.find(x => x.bestand === wat);
    console.log(JSON.stringify(kapot ? { checks: [[`${wat}: browser-deel laadt`, false, kapot.fout]] } : { skip: `${wat} is geen ramp (hulpbestand)` }));
    process.exit(0);
  }
  const b = draai([r.id], Number(sec), `${r.id} oefenmodus`);
  // Tweede ronde op dezelfde ramp: starten, direct stoppen, opnieuw starten (opruimen klopt).
  const b2 = maakBrowser({ zaad: 5 });
  let f2 = null;
  try {
    for (let i = 0; i < 2; i++) { b2.manager.start(r.id); for (let k = 0; k < 20; k++) b2.tik(); b2.manager.stop(r.id); b2.tik(); }
  } catch (e) { f2 = e; }
  check(`${r.id}: twee keer starten en stoppen`, !f2 && !b2.manager.active.size, f2?.stack || 'nog actief');
}
console.log(JSON.stringify({ checks, info: `${infos.join('; ')}` }));
process.exit(0);
