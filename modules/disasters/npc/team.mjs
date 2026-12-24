// Alle NPC's van Disasters bij elkaar: één gedeelde wereld, en per NPC een eigen lijf (npc.mjs). Uitleg: docs/disasters/npcs.md
//
// Het team is voor de server hetzelfde als een stel browsers: het krijgt dezelfde berichten en blokwijzigingen, en stuurt
// posities, 'dood' en rampberichten terug. Hier draait daarom precies dezelfde code als in de browser (js/player.js, het
// browser-deel van elke ramp, js/items/speler.js): een NPC loopt, valt en sterft volgens dezelfde regels als een speler.
//
//   const team = new Team({ laadMap, stuur, random, log });
//   team.stand({ fase, ronde, map, spelers: [{ id, naam, nr, npc, levend }] })   // na elke verandering in de lobby
//   team.alle(obj); team.naar(id, obj); team.blokken(buf); team.plekken([[id, x, y, z, yaw, sluip, levend], …])   // van de server
//   team.tik()                                                                    // 20 keer per seconde
//   stuur: { klaar(ronde), positie(id, Uint8Array), bericht(id, obj), herstel() }
//
// Draait normaal in een worker (werker.mjs); de tests en de simulatie gebruiken het rechtstreeks.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { Kaart } from './kaart.mjs';
import { Npc } from './npc.mjs';
import { Beeld } from './gevaar.mjs';

// Een paar rampen zetten een <style> neer; een NPC heeft geen pagina.
globalThis.document ??= { createElement: () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, appendChild() {}, remove() {} }), head: { appendChild() {} }, body: null, querySelector: () => null };

const JS = path.resolve(import.meta.dirname, '../../../web/disasters/js');
const { BlokWereld, leesBlokken, BLOK, wereldHash } = await import('/disasters/js/blokwereld.js');
const { extraBlokken } = await import('/disasters/js/map.js');
const { collisionTable } = await import('/disasters/js/player.js');
const { Vuur } = await import('/disasters/js/vuur.js');

// Elke ramp van de browser: het bestand rampen/<id>.js met een functie die net zo heet.
const FABRIEK = [];
for (const f of fs.readdirSync(path.join(JS, 'rampen')).filter(n => n.endsWith('.js')).sort()) {
  const naam = f.slice(0, -3), m = await import(`/disasters/js/rampen/${f}`);
  if (typeof m[naam] === 'function') FABRIEK.push(m[naam]);
}
export const RAMPEN = FABRIEK.map(f => f().id);

const DENK_MS = 7;   // zoveel ms per tick mogen de NPC's samen nadenken (de rest is een tick later aan de beurt)

export class Team {
  constructor({ laadMap, stuur, random = Math.random, log = () => {}, denkMs = DENK_MS }) {
    this.laadMap = laadMap; this.stuur = stuur; this.random = random; this.log = log; this.denkMs = denkMs;
    this.npcs = new Map();        // id -> Npc
    this.anderen = new Map();     // id -> { id, levend, npc, zicht, vx, vz }: iedereen die nu te zien is (ook de NPC's zelf)
    this.fase = 'wachten'; this.ronde = 0; this.map = null; this.t = 0;
    this.world = null; this.kaart = null; this.vuur = null; this.beeld = null;
    this.stapel = [];             // de speelstijlen die nog niet uitgedeeld zijn (stijl.mjs)
    this.beurt = 0; this.eindfase = false; this.eindTik = Infinity;
  }

  fabriek() { return FABRIEK.map(f => f()); }

  // ---------- Van de server ----------

  stand({ fase, ronde, map, spelers, rest = null }) {
    const nieuw = map && ronde !== this.ronde && fase !== 'stemmen';
    const wissel = fase !== this.fase;
    if (nieuw) { this.ronde = ronde; this.laad(map); }
    else if (!map && this.world) this.leeg();
    const wie = new Set();
    for (const s of spelers) {
      wie.add(s.id);
      let a = this.anderen.get(s.id);
      if (!a) this.anderen.set(s.id, a = { id: s.id, npc: !!s.npc, levend: false, zicht: null, vx: 0, vz: 0 });
      a.levend = !!s.levend;
      if (!s.levend) a.zicht = null;
      if (!s.npc) continue;
      let n = this.npcs.get(s.id);
      if (!n) { this.npcs.set(s.id, n = new Npc(this, s)); if (this.world) n.nieuweWereld(); }
      n.magLeven = !!s.levend;
    }
    for (const id of this.anderen.keys()) if (!wie.has(id)) this.anderen.delete(id);
    for (const id of this.npcs.keys()) if (!wie.has(id)) this.npcs.delete(id);
    this.fase = fase;
    if (rest !== null) this.eindTik = this.t + Math.round(rest * 20);
    if (wissel && fase === 'verspreiden') this.eindfase = false;
    if (nieuw) this.stuur.klaar(ronde);
  }

  laad(map) {
    const { header, blocks } = this.laadMap(map.id);
    extraBlokken(header);
    this.orig = blocks.slice();
    const w = this.world = new BlokWereld({ header, blocks });
    // Wat de browserwereld (js/world.js) nog meer heeft en de rampen gebruiken: barsten en gekleurde blokken.
    w.version = 0;
    w.markering = null;
    w.merk = new Map();     // blokindex -> [fase 0-2, tick]
    w.markeerBlok = (x, y, z, fase) => {
      if (!w.inside(x, y, z)) return;
      const i = (y * w.size[2] + z) * w.size[0] + x, m = w.merk.get(i);
      if (fase < 0) w.merk.delete(i);
      else if (!m || m[0] !== fase) w.merk.set(i, [fase, this.t]);
    };
    w.blokMarkering = { aan() {}, uit() {}, bijwerken() {} };
    this.tabel = collisionTable(header);
    this.kaart = new Kaart(w, this.tabel);
    this.vuur = new Vuur(w, null, null);
    this.map = map; this.midden = map.midden;
    this.beeld = new Beeld(this);
    this.hoogDak = undefined;
    this.grond = new Map();   // items op de grond: id -> [id, soort, n, x, y, z, …]
    this.pads = [];
    this.schedels = new Map();
    this.eindfase = false;
    const [sx, sy, sz] = w.size;
    this.muur = { x0: -4, x1: sx + 4, z0: -4, z1: sz + 4, y1: sy + 24 };   // zoals disasters.html
    for (const n of this.npcs.values()) n.nieuweWereld();
  }
  leeg() {
    this.world = this.kaart = this.vuur = this.beeld = this.map = this.orig = this.tabel = null;
    for (const n of this.npcs.values()) n.leeg();
  }

  verander(lijst) {
    const w = this.world;
    w.applyChanges(lijst);
    w.version++;
    for (const [x, y, z] of lijst) this.kaart.vergeet(x, y, z);
  }

  blokken(data) {
    const w = this.world;
    if (!w) return;
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    if (buf[0] === BLOK.controle) {
      if (wereldHash(w.blocks) !== buf.readUInt32LE(4)) { this.log('wereld van de NPC\'s klopte niet, alles opnieuw gevraagd'); this.stuur.herstel(); }
      return;
    }
    if (buf[0] === BLOK.alles) {   // het origineel plus alle veranderingen
      w.blocks.set(this.orig);
      for (let c = 0; c < w.roof.length; c++) w.roofColumn(c);
      this.kaart.vergeetAlles();
      this.verander(leesBlokken(w.size, zlib.gunzipSync(buf.subarray(BLOK.kop)), true).lijst);
      return;
    }
    this.verander(leesBlokken(w.size, buf).lijst);
  }

  /** Een bericht voor iedereen. */
  alle(m) {
    if (!this.world) return;
    if (m.t === 'ramp') {
      if (m.id === 'vuur') { if (m.b?.toestand) this.vuur.zetAlles(m.b.toestand); else this.vuur.ontvang(m.b); return; }
      if (m.id === 'items') this.itemsVoorAllen(m.b);
      else if (m.id === 'withers') this.schedel(m.b);
    } else if (m.t === 'eindfase') this.eindfase = true;
    else if (m.t === 'dood') { this.npcs.get(m.id)?.sterf(); return; }
    else if (m.t !== 'rampen') return;
    for (const n of this.npcs.values()) n.bericht(m);
    if (m.t === 'ramp') this.beeld.bericht(m.id, m.b);
  }
  naar(id, m) { if (this.world) this.npcs.get(id)?.bericht(m); }

  itemsVoorAllen(b) {
    const m = b.toestand || b;
    if (m.alles) { this.grond.clear(); for (const i of m.alles.grond) this.grond.set(i[0], i); this.pads = m.alles.pads.slice(); }
    if (m.erbij) for (const i of m.erbij) this.grond.set(i[0], i);
    if (m.weg) for (const id of m.weg) this.grond.delete(id);
    if (m.pad) this.pads.push(...m.pad);
    if (m.padweg !== undefined) this.pads = this.pads.filter(p => p[0] !== m.padweg);
  }
  schedel(b) {
    if (b.sch) for (const s of Array.isArray(b.sch[0]) ? b.sch : [b.sch]) this.schedels.set(s[0], { x: s[1], y: s[2], z: s[3], vx: s[4], vy: s[5], vz: s[6], blauw: s[7] === 1, t: this.t });
    if (b.knal) this.schedels.delete(b.knal[0]);
  }

  /** Waar de echte spelers zijn. */
  plekken(lijst) {
    for (const [id, x, y, z, yaw, sluip, levend] of lijst) {
      const a = this.anderen.get(id);
      if (!a || a.npc) continue;
      a.levend = !!levend;
      this.zie(a, levend ? { x, y, z, yaw, sluip: !!sluip, geest: false } : null);
    }
  }
  zie(a, zicht) {
    if (zicht && a.zicht) { a.vx = a.vx * 0.6 + (zicht.x - a.zicht.x) * 0.4; a.vz = a.vz * 0.6 + (zicht.z - a.zicht.z) * 0.4; } else a.vx = a.vz = 0;
    a.zicht = zicht;
  }

  // ---------- Klok ----------

  tik() {
    this.t++;
    if (!this.world || this.fase === 'stemmen' || this.fase === 'laden' || this.fase === 'wachten') return;
    for (const [k, s] of this.schedels) {
      s.x += s.vx; s.y += s.vy; s.z += s.vz;
      if (this.t - s.t > 160) this.schedels.delete(k);
    }
    this.beeld.tik();
    // Nadenken: om de beurt en met een vaste hoeveelheid tijd per tick; wie in gevaar is gaat voor.
    const lijst = [...this.npcs.values()].filter(n => n.leeft && n.brein.wil(this.t));
    lijst.sort((a, b) => b.brein.haast - a.brein.haast || a.brein.laatst - b.brein.laatst);
    const t0 = performance.now();
    for (const n of lijst) {
      n.brein.denk(this.t);
      if (performance.now() - t0 > this.denkMs) break;
    }
    for (const n of this.npcs.values()) {
      n.tik();
      const a = this.anderen.get(n.id);
      if (a) { a.levend = n.leeft; this.zie(a, n.leeft ? { x: n.p.pos.x, y: n.p.pos.y, z: n.p.pos.z, yaw: n.yaw, sluip: n.p.sneaking, geest: false } : null); }
    }
  }
}
