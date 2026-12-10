// Nep-browser voor de Disasters-tests: alles wat disasters.html (maakSysteem) aan een DisasterManager meegeeft, maar
// zonder videokaart. Draait met de loader uit loader.mjs (zie registreer.mjs), dus de echte browser-bestanden.
//   - wereld:  de echte VoxelWorld zonder renderer; in 'online'-modus mag hij alleen veranderen door blokberichten van
//              de server (anders: fout)
//   - speler:  de echte Player (botsing, schade, dood) op die wereld, met een wandelaar die rondloopt
//   - hud:     de echte Hud op een nep-DOM (nepdom.mjs)
//   - effecten, wezens, vuur, slaan: de echte klassen (met echte Three.js, zonder renderer)
//   - lucht:   dezelfde vorm als `lucht` in disasters.html (regen, tint, blind, zonnevlam), met opgeslagen waarden
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { zetNepDom } from './nepdom.mjs';

zetNepDom();
const require = createRequire(import.meta.url);
const REPO = path.resolve(import.meta.dirname, '../../..');
const JS = path.join(REPO, 'web/disasters/js');
export const SERVER_DIR = path.join(JS, 'rampen/server');
export const RAMPEN_DIR = path.join(JS, 'rampen');

const THREE = await import('/vendor/three/three.module.js');
const { VoxelWorld } = await import('/disasters/js/world.js');
const { BlokWereld, leesBlokken, BLOK, wereldHash } = await import('/disasters/js/blokwereld.js');
const { extraBlokken } = await import('/disasters/js/map.js');
const { DisasterManager, TPS } = await import('/disasters/js/disasters.js');
const { Player, collisionTable } = await import('/disasters/js/player.js');
const { Hud } = await import('/disasters/js/hud.js');
const { Effecten } = await import('/disasters/js/effecten.js');
const { Wezens } = await import('/disasters/js/wezens.js');
const { Vuur } = await import('/disasters/js/vuur.js');
const { Slaan } = await import('/disasters/js/slaan.js');
const { Pvp } = await import('/disasters/js/pvp.js');
// Soorten (wezens) melden zich bij het laden aan: vóór new Wezens(), zoals disasters.html ze via de rampen laadt.
for (const f of fs.readdirSync(path.join(JS, 'soorten')).filter(n => n.endsWith('.js'))) await import(`/disasters/js/soorten/${f}`);

export { THREE, BlokWereld, leesBlokken, BLOK, wereldHash, DisasterManager, TPS };

// ---------- Toeval met zaad (herhaalbare fouten) ----------
export function maakRandom(zaad) {
  let a = zaad >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function zaadVan(tekst, basis = 0) { let h = 2166136261 ^ basis; for (const c of tekst) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }

// ---------- Fouten en waarschuwingen verzamelen ----------
// console.warn/error van de rampen tellen mee; wie het verwacht, haalt ze met haal() weg.
export const meldingen = [];
export function vangMeldingen() {
  for (const soort of ['warn', 'error']) console[soort] = (...a) => meldingen.push(`console.${soort}: ${a.map(x => (x instanceof Error ? x.stack : String(x))).join(' ')}`);
  process.on('unhandledRejection', e => meldingen.push(`onverwerkte belofte: ${e?.stack || e}`));
}

// ---------- Kaart ----------
let kaartCache = null;
export function laadKaart() {
  if (kaartCache) return kaartCache;
  const { testKaarten } = require(path.join(REPO, 'scripts/disasters/test/kaart.js'));
  kaartCache = testKaarten().kaart;
  return kaartCache;
}
export function verseKaart() { const k = laadKaart().laad(); extraBlokken(k.header); return k; }

// ---------- Wereld ----------
// De echte VoxelWorld (zonder renderer: de chunks worden niet gebouwd, de rest werkt: licht, markeringen, palet).
// In 'online'-modus mag hij alleen veranderen door blokberichten van de server: elke andere applyChanges is een fout.
export function maakWereld(kaart, { alleenServer = false } = {}) {
  const w = new VoxelWorld({ header: kaart.header, blocks: kaart.blocks.slice() });
  w.alleenServer = alleenServer;
  w.toegestaan = false;
  w.schendingen = [];
  const apply = w.applyChanges.bind(w), markeer = w.markeerBlok.bind(w);
  w.applyChanges = (list, opts) => {
    if (w.alleenServer && !w.toegestaan) w.schendingen.push(`browser veranderde zelf ${list.length} blok(ken): ${JSON.stringify(list.slice(0, 2))}`);
    return apply(list, opts);
  };
  w.markeerBlok = (x, y, z, fase, soort) => {
    if (!w.inside(x, y, z) || ![x, y, z].every(Number.isInteger)) w.schendingen.push(`markeerBlok buiten de map of niet geheel: ${x},${y},${z}`);
    if (!(fase <= 2)) w.schendingen.push(`markeerBlok fase ongeldig: ${fase}`);
    return markeer(x, y, z, fase, soort);
  };
  // Blokberichten van de server (online): live, alles, controle. Geeft false als de controle niet klopt.
  w.pasBerichtToe = (buf, orig, zlib) => {
    if (buf[0] === BLOK.controle) return wereldHash(w.blocks) === buf.readUInt32LE(4);
    const alles = buf[0] === BLOK.alles;
    const data = alles ? zlib.gunzipSync(buf.subarray(BLOK.kop)) : buf;
    w.toegestaan = true;
    try {
      if (alles) {   // eerst terug naar het origineel, dan de veranderingen (zoals disasters.html)
        const [sx, , sz] = w.size, terug = [];
        for (let i = 0; i < orig.length; i++) if (w.blocks[i] !== orig[i]) terug.push([i % sx, Math.floor(i / (sx * sz)), Math.floor(i / sx) % sz, orig[i]]);
        apply(terug);
      }
      apply(leesBlokken(w.size, data, alles).lijst);
    } finally { w.toegestaan = false; }
    return true;
  };
  return w;
}

// ---------- Lucht (zoals in disasters.html) ----------
export function maakLucht() {
  const l = { regenKleur: null, tintKleur: null, tintMate: 0, blindMate: 0, zonnevlamMate: 0, aanroepen: 0 };
  return {
    staat: l,
    regen(kleur) { l.regenKleur = kleur; l.aanroepen++; },
    tint(kleur, mate = 0.4, koepel = 0) { l.tintKleur = kleur; l.tintMate = mate; l.aanroepen++; },
    blind(mate = 1, ver = 5) { l.blindMate = mate || 0; l.aanroepen++; },
    zonnevlam(mate = 1) { l.zonnevlamMate = mate || 0; l.aanroepen++; },
  };
}

// ---------- Wandelaar: laat de speler rondlopen, springen, kijken en klikken ----------
export function maakWandelaar(speler, midden, random) {
  let k = 0, dood = 0;
  const [mx, my, mz] = midden;
  const start = () => { speler.resetHealth(); speler.teleport(mx, my + 0.5, mz); speler.vel.x = speler.vel.y = speler.vel.z = 0; };
  start();
  return {
    tick() {
      k++;
      if (speler.dead) { if (++dood > 40) { dood = 0; start(); } return; }
      speler.pitch = Math.sin(k * 0.05) * 0.4;
      speler.tick({ forward: 1, right: k % 90 < 20 ? 1 : 0, yaw: k * 0.02, jump: k % 37 === 0, sprint: k % 100 < 60, sneak: k % 150 > 140 });
      if (k % 12 === 0) speler.kliks++;   // klikken (slaan.js)
      const [sx, sy, sz] = speler.world.size;   // niet van de map af lopen (de onzichtbare muur van de echte pagina)
      const p = speler.pos;
      if (p.x < 2 || p.z < 2 || p.x > sx - 2 || p.z > sz - 2 || p.y < -20) start();
      if (!Number.isFinite(p.x + p.y + p.z)) throw new Error(`speler heeft een ongeldige positie: ${JSON.stringify(p)}`);
    },
  };
}

// ---------- Een hele nep-browser ----------
// o: { kaart, modus: 'lokaal'|'online', vraag, naarServer, ikId, zaad }
export function maakBrowser({ kaart = verseKaart(), modus = 'lokaal', vraag = null, naarServer = null, ikId = () => 'jij', zaad = 1, ramp = null } = {}) {
  const random = maakRandom(zaad);
  const orig = kaart.blocks.slice();
  const world = maakWereld(kaart, { alleenServer: modus === 'online' });
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 500);
  const hud = new Hud();
  const lucht = maakLucht();
  const effecten = new Effecten(camera, world);
  const wezens = new Wezens({ max: 128 });
  const speler = new Player(world, collisionTable(kaart.header));
  const manager = new DisasterManager({ world, player: () => speler, hud, lucht, effecten, modus, vraag, naarServer, ikId });
  manager.ctx.vuur = new Vuur(world, effecten, manager.ctx);
  manager.ctx.wezens = wezens;
  manager.ctx.slaan = new Slaan();
  manager.ctx.pvp = new Pvp();   // zoals disasters.html; zonder ctx.andere (nep-browser heeft geen AndereSpelers)
  for (const r of BROWSER_RAMPEN) manager.register(r.maak());   // in de volgorde van de bestanden (disasters.html: menuvolgorde)
  effecten.klaar = true; wezens.klaar = true;
  const wandelaar = maakWandelaar(speler, laadKaart().midden, random);
  const b = {
    kaart, orig, world, camera, hud, lucht, effecten, wezens, speler, manager, wandelaar, ticks: 0,
    // Eén tick (1/20 s) zoals de pagina: speler, rampen, daarna het beeld (effecten, wezens).
    tik() {
      b.ticks++;
      wandelaar.tick();
      manager.update(1 / TPS);
      effecten.update(1 / TPS, 1);
      wezens.update(1 / TPS, 1);
    },
  };
  return b;
}

// ---------- De rampen van de browser ----------
// Elk bestand in rampen/ dat een ramp maakt: [{ bestand, id, maak }] (maak() levert elke keer een nieuw ramp-object).
export const BROWSER_FOUTEN = [];   // bestanden in rampen/ die niet laden: [{ bestand, fout }] (structuur.mjs meldt ze)
export async function laadBrowserRampen() {
  const uit = [];
  for (const f of fs.readdirSync(RAMPEN_DIR).filter(n => n.endsWith('.js')).sort()) {
    const naam = f.slice(0, -3);
    let m;
    try { m = await import(`/disasters/js/rampen/${f}`); } catch (e) { BROWSER_FOUTEN.push({ bestand: naam, fout: e.stack || String(e) }); continue; }
    let maak = null;
    // De fabriek heet bijna altijd als het bestand; anders de eerste export die een ramp (id + tick/start) oplevert.
    for (const [k, v] of [[naam, m[naam]], ...Object.entries(m)]) {
      if (typeof v !== 'function') continue;
      try { const d = v(); if (d && typeof d.id === 'string' && (d.start || d.tick)) { maak = v; break; } } catch { /* geen fabriek */ }
    }
    if (maak) uit.push({ bestand: naam, id: maak().id, maak });
  }
  return uit;
}

// Server-delen: [{ bestand, id }] (alleen de bestanden zelf; laden doet de ServerRampen).
export function serverBestanden() {
  if (!fs.existsSync(SERVER_DIR)) return [];
  return fs.readdirSync(SERVER_DIR).filter(n => n.endsWith('.js')).sort().map(f => f.slice(0, -3));
}

// Alle rampen van de browser, één keer geladen (maakBrowser registreert ze allemaal, zoals disasters.html).
export const BROWSER_RAMPEN = await laadBrowserRampen();
