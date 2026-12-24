// Items: de spelregels (docs/disasters/items.md). Zonder Three.js; draait online op de server (modules/disasters/items.js) en
// kan in de oefenmodus in de browser. De server beslist alles: verschijnen, oppakken, bezit, gebruik, wachttijd en duur.
// De browser vraagt alleen en past het toe op zijn eigen speler (levens zijn client-side, zie docs/disasters/pvp.md).
//
// new Items(sctx, { plekken, rampen, random }): sctx zoals bij een ramp (world, spelers, change, zend, zendNaar, teleporteer).
//   rampen() geeft de actieve rampen als [{ id, server, ctx, state }]. tick() 20× per seconde.
//   opGebruik(soort, aantal): voor de meting, zonder speler.
//
// Haken die het server-deel van een ramp mag hebben:
//   itemMag(sctx, state, { wie, soort, naar })   mag deze speler dit item nu gebruiken? Niets of true = ja; false of een korte
//       tekst (de speler ziet hem) = nee. Bij gebruiken blijft het item dan bewaard. Een landende parel vraagt het nog eens met
//       naar: [x, y, z]; dan mag het antwoord ook een andere plek [x, y, z] zijn (de speler landt daar als hij er past).
//       Voor PASSIEF (lanceerplatform, veerlaarzen, …) wordt het elke halve seconde gevraagd; nee = het werkt niet (inv.u).
//   projectiel(sctx, state, { soort, van, naar, v, straal, door })   sneeuwbal of TNT raakt wezens? true = raak.
//
// Berichten van de browser (ontvang): { a: 'hallo' } alles opnieuw · { a: 'kies', s } vakje · { a: 'gebruik', s, d: [yaw, pitch] }
//   { a: 'weg', s } laten vallen · { a: 'slijt', p: 'hoofd'|'voeten', n } bescherming werkte · { a: 'boot' } de boot is stuk
// Berichten naar de browser:
//   iedereen: { erbij: [[id, soort, x, y, z, aantal], …] } (ook: verplaatst) · { weg: [id, …], door? } · { pad: [[id, x, y, z], …] }
//             { padweg: id } · { vlucht: [id, soort, x, y, z, vx, vy, vz] } · { vluchtweg: id } · { knal: [x, y, z], door, pvp }
//             { zicht: { onz: [spelerId], boot: [spelerId] } } · { alles: { grond, pads, zicht } } (laatkomer)
//   één speler: { inv: { s: [[soort, n] | null × 9], p: { hoofd: [soort, n] | null, … }, k, e: { effect: ms }, c: { soort: ms }, u?: [soort] } }  (u = door een ramp uitgezet)
//             { heel: n } · { duw: [x, y, z] } · { boot: ms | 0 } · { gepakt: soort } · { kanniet: tekst }

import { REGELS, ITEMS, SOORTEN, PLEKKEN, VLUCHT, DUW, LANCEER, PVP_RAMPEN, OPGEMERKT, PASSIEF, vliegStap, kijk } from './gegevens.js';
import { Player, PLAYER, collisionTable } from '../player.js';

const TPS = 20, T = s => Math.round(s * TPS);
const rond = v => Math.round(v * 100) / 100;
const getal = v => typeof v === 'number' && Number.isFinite(v);

export class Items {
  constructor(sctx, { plekken = [], rampen = () => [], random = sctx.random || Math.random, opGebruik = () => {} } = {}) {
    this.ctx = sctx; this.w = sctx.world; this.rampen = rampen; this.random = random; this.opGebruik = opGebruik;
    this.tab = collisionTable(this.w.header);
    this.proef = new Player(this.w, this.tab);       // alleen om te kijken of een speler ergens past
    this.water = this.w.info.findIndex(b => b.water);
    this.obsidiaan = this.w.header.blok?.obsidiaan ?? -1;
    this.plekken = plekken.map(p => ({ ...p, laatst: -1e9 }));
    this.t = 0; this.nr = 0; this.volgende = T(REGELS.eersteNa);
    this.grond = new Map();     // id -> { id, soort, n, x, y, z, sinds, gevallen, van, plek }
    this.pads = []; this.vlucht = [];
    this.spelers = new Map();   // id -> bezit (zie nieuw)
    this.zichtVuil = false;
    this.telling = {};          // soort -> [verschenen, opgepakt, gebruikt]; anoniem, voor de balans
    this.levend = [];
  }

  nieuw(id) {
    const b = { id, slots: new Array(REGELS.slots).fill(null), pantser: { hoofd: null, borst: null, benen: null, voeten: null }, kies: 0,
      eff: new Map(), cd: new Map(), boot: 0, gebruikt: -1e9, geduwd: -1e9, pos: null, wolf: false, uit: [], vuil: true, venster: 0, aantal: 0 };
    this.spelers.set(id, b);
    return b;
  }
  tel(soort, wat, n = 1) { (this.telling[soort] ||= [0, 0, 0])[wat] += n; if (wat === 2) this.opGebruik(soort, n); }
  /** Voor de meting van een potje: { soort: [verschenen, opgepakt, gebruikt] }, zonder spelers. */
  meting() { return this.telling; }
  aan(...ids) { for (const r of this.rampen()) if (ids.includes(r.id)) return true; return false; }
  heeft(id, effect) { return (this.spelers.get(id)?.eff.get(effect) || 0) > this.t; }

  /** Vraagt de actieve rampen of deze speler dit item mag gebruiken: { ok, tekst, naar } (zie itemMag bovenaan). */
  mag(id, soort, naar = null) {
    for (const r of this.rampen()) {
      if (!r.server?.itemMag) continue;
      const a = r.server.itemMag(r.ctx, r.state, { wie: id, soort, naar });
      if (a === false || typeof a === 'string') return { ok: false, tekst: a || 'Dat kan nu niet' };
      if (naar && Array.isArray(a) && a.length === 3 && a.every(getal)) naar = a;
    }
    return { ok: true, naar };
  }
  /** Wat een ramp van de passieve dingen uitzet, per speler. */
  beperk() {
    const kan = this.rampen().some(r => r.server?.itemMag);
    for (const b of this.spelers.values()) {
      if (b.gezien !== this.t || (!kan && !b.uit.length)) continue;
      const uit = kan ? PASSIEF.filter(s => !this.mag(b.id, s).ok) : [];
      if (uit.join() === b.uit.join()) continue;
      b.uit = uit; b.vuil = true;
      if (b.boot && uit.includes('boot')) this.bootWeg(b);
    }
  }

  // ---------- Klok ----------
  tick() {
    this.t++;
    const lijst = this.levend = this.ctx.spelers();
    for (const s of lijst) { const b = this.spelers.get(s.id) || this.nieuw(s.id); b.pos = s.pos; b.gezien = this.t; }
    if (this.t % 10 === 0) {
      let wolf = null;
      for (const r of this.rampen()) if (r.id === 'weerwolf') wolf = r.state?.weerwolf ?? null;
      for (const b of this.spelers.values()) if (b.gezien === this.t) b.wolf = b.id === wolf;
      this.controleerGrond();
      this.beperk();
    }
    for (const b of this.spelers.values()) if (b.gezien !== this.t) this.dood(b);
    this.verschijnen(lijst);
    if (this.grond.size) this.oppakken(lijst);
    if (this.vlucht.length) this.vliegen();
    for (const b of this.spelers.values()) {
      for (const [e, tot] of b.eff) if (tot <= this.t) { b.eff.delete(e); b.vuil = true; if (e === 'onzichtbaar') this.zichtVuil = true; }
      if (b.boot && b.boot <= this.t) this.bootWeg(b);
      if (b.vuil) { b.vuil = false; this.stuurInv(b); }
    }
    if (this.zichtVuil) { this.zichtVuil = false; this.ctx.zend({ zicht: this.zicht() }); }
  }

  zicht() {
    const onz = [], boot = [];
    for (const b of this.spelers.values()) { if (b.eff.has('onzichtbaar')) onz.push(b.id); if (b.boot) boot.push(b.id); }
    return { onz, boot };
  }
  toestand() { return { alles: { grond: [...this.grond.values()].map(kort), pads: this.pads.map(p => [p.id, p.x, p.y, p.z]), zicht: this.zicht() } }; }

  stuurInv(b) {
    const ms = m => { const uit = {}; for (const [k, tot] of m) if (tot > this.t) uit[k] = (tot - this.t) * 1000 / TPS; return uit; };
    const p = {};
    for (const k of PLEKKEN) p[k] = b.pantser[k] && [b.pantser[k].s, b.pantser[k].n];
    this.ctx.zendNaar(b.id, { inv: { s: b.slots.map(i => i && [i.s, i.n]), p, k: b.kies, e: ms(b.eff), c: ms(b.cd), ...(b.uit.length && { u: b.uit }) } });
  }

  // ---------- Op de grond ----------
  // Bovenkant van wat er onder (x, y, z) ligt, tot `diep` blokken lager; null = leegte. Water houdt een item ook tegen.
  bodem(x, y, z, diep = 60) {
    const bx = Math.floor(x), bz = Math.floor(z), fx = x - bx, fz = z - bz;
    for (let by = Math.floor(y + 0.01); by >= Math.max(0, Math.floor(y) - diep); by--) {
      const t = this.tab[this.w.getBlock(bx, by, bz)];
      if (t.liquid) { if (t.hot) return null; return Math.min(y, by + 0.9); }
      let top = -1;
      for (const b of t.boxes) if (fx >= b[0] && fx <= b[3] && fz >= b[2] && fz <= b[5] && by + b[4] <= y + 0.02 && b[4] > top) top = b[4];
      if (top >= 0) return by + top;
    }
    return null;
  }
  // Is dit nog een plek waar je kunt staan? (Een ramp kan hem gesloopt of onder water gezet hebben.)
  plekGoed(p) {
    if (this.tab[this.w.getBlock(Math.floor(p.x), Math.floor(p.y + 0.5), Math.floor(p.z))].liquid) return false;
    const b = this.bodem(p.x, p.y, p.z, 1);
    return b !== null && Math.abs(b - p.y) < 0.02 && !this.vol(p.x, p.y + 1e-3, p.z);
  }
  vol(x, y, z) { return this.proef.boxesIn(...this.proef.aabb({ x, y, z })).length > 0; }

  leg(soort, n, x, y, z, extra = {}) {
    if (this.grond.size >= REGELS.maxGrond) return null;
    const i = { id: ++this.nr, soort, n, x: rond(x), y: rond(y), z: rond(z), sinds: this.t, gevallen: false, van: null, plek: null, ...extra };
    this.grond.set(i.id, i);
    this.ctx.zend({ erbij: [kort(i)] });
    return i;
  }
  haalWeg(ids, door) { for (const id of ids) this.grond.delete(id); if (ids.length) this.ctx.zend(door ? { weg: ids, door } : { weg: ids }); }

  verschijnen(lijst) {
    if (this.t < this.volgende || !lijst.length) return;
    const R = REGELS, tussen = Math.max(R.tussenMin, R.tussen / Math.sqrt(lijst.length));
    this.volgende = this.t + T(tussen * (1 + (this.random() * 2 - 1) * R.spreiding));
    let los = 0;
    for (const i of this.grond.values()) if (!i.gevallen) los++;
    if (los >= Math.min(R.tegelijk[1], Math.max(R.tegelijk[0], 3 + Math.floor(lijst.length / 3)))) return;
    const bezet = new Set([...this.grond.values()].map(i => i.plek));
    const vrij = this.plekken.filter(p => !bezet.has(p) && this.t - p.laatst > T(20) && this.dichtst(lijst, p) >= R.nietNaast && this.plekGoed(p));
    let best = null, verschil = Infinity;
    for (let k = 0; k < 3 && vrij.length; k++) {
      const p = vrij.splice(Math.floor(this.random() * vrij.length), 1)[0], d = Math.abs(this.dichtst(lijst, p) - R.ideaal);
      if (d < verschil) { verschil = d; best = p; }
    }
    if (!best) return;
    const soort = this.kiesSoort(best.niveau || 1);
    if (!soort) return;
    best.laatst = this.t;
    if (this.leg(soort, vers(soort), best.x, best.y, best.z, { plek: best })) this.tel(soort, 0);
  }
  dichtst(lijst, p) { let d = Infinity; for (const s of lijst) d = Math.min(d, Math.hypot(s.pos.x - p.x, s.pos.y - p.y, s.pos.z - p.z)); return d; }

  kiesSoort(niveau, mag = () => true) {
    const actief = new Set(); for (const r of this.rampen()) actief.add(r.id);
    let som = 0; const keus = [];
    for (const s of SOORTEN) {
      const d = ITEMS[s];
      if ((d.alleen && !d.alleen.some(r => actief.has(r))) || !mag(s)) continue;
      som += d.kans[niveau - 1] * (d.bij?.some(r => actief.has(r)) ? 3 : 1);
      keus.push([som, s]);
    }
    const r = this.random() * som;
    return keus.find(k => r < k[0])?.[1] ?? null;
  }

  controleerGrond() {
    const weg = [], erbij = [], R = REGELS;
    for (const i of this.grond.values()) {
      const oud = (this.t - i.sinds) / TPS, vast = !i.gevallen && oud < R.blijftMax &&
        this.levend.some(s => Math.abs(s.pos.x - i.x) <= R.houdVast[0] && Math.abs(s.pos.z - i.z) <= R.houdVast[0] && Math.abs(s.pos.y - i.y) <= R.houdVast[1]);
      if (oud > (i.gevallen ? R.gevallenBlijft : R.blijft) && !vast) { weg.push(i.id); continue; }
      const y = this.bodem(i.x, i.y, i.z);          // grond weg: het item zakt mee, of is weg in de leegte
      if (y === null) weg.push(i.id);
      else if (Math.abs(y - i.y) > 0.05) { i.y = rond(y); erbij.push(kort(i)); }
    }
    this.haalWeg(weg);
    if (erbij.length) this.ctx.zend({ erbij });
    for (let k = this.pads.length - 1; k >= 0; k--) {
      const p = this.pads[k], y = this.bodem(p.x, p.y, p.z, 1);
      if (this.t < p.tot && y !== null && Math.abs(y - p.y) < 0.05) continue;
      this.pads.splice(k, 1); this.ctx.zend({ padweg: p.id });
    }
  }

  // De dichtstbijzijnde speler wint, bij gelijke afstand het lot. Eén speler per item.
  oppakken(lijst) {
    const R = REGELS;
    for (const i of this.grond.values()) {
      let wie = null, bd = Infinity;
      for (const s of lijst) {
        const dy = i.y - s.pos.y, d = Math.hypot(s.pos.x - i.x, s.pos.z - i.z);
        if (d > R.bereik || dy < -R.onder || dy > R.boven) continue;
        if (i.van === s.id && this.t - i.sinds < T(R.eigenWacht)) continue;
        const af = d + Math.abs(dy) * 0.1 + this.random() * 1e-6, b = this.spelers.get(s.id);
        if (af < bd && this.past(b, i.soort)) { bd = af; wie = b; }
      }
      if (!wie) continue;
      let soort = i.soort, n = i.n;
      if (soort === 'willekeurig') {
        soort = this.kiesSoort(1 + Math.floor(this.random() * 3), s => s !== 'willekeurig' && this.past(wie, s));
        if (!soort) continue;
        n = vers(soort);
      }
      const rest = this.geef(wie, soort, n);
      this.tel(i.soort, 1);
      this.haalWeg([i.id], wie.id);
      this.ctx.zendNaar(wie.id, { gepakt: soort });
      if (rest > 0) this.leg(soort, rest, i.x, i.y, i.z, { gevallen: true, van: wie.id });
    }
  }

  // Past dit item nog? Goud alleen in een leeg vak; de weerwolf krijgt geen pantser (Hypixel).
  past(b, soort) {
    const d = ITEMS[soort];
    if (!b || !d) return false;
    const leeg = b.slots.includes(null);
    if (soort === 'willekeurig') return leeg;
    const heb = b.slots.reduce((a, i) => a + (i?.s === soort ? (d.stapel ? i.n : 1) : 0), 0);
    if (d.soort === 'draag') {
      if (b.wolf) return false;
      if (!b.pantser[d.plek]) return true;
      return !d.goud && leeg && !heb && b.pantser[d.plek].s !== soort;
    }
    if (heb >= d.max) return false;
    return leeg || (d.stapel && heb > 0);
  }
  geef(b, soort, n) {   // geeft wat er niet meer bij past terug
    const d = ITEMS[soort];
    b.vuil = true;
    if (d.soort === 'draag' && !b.pantser[d.plek]) { b.pantser[d.plek] = { s: soort, n }; if (!d.slijt) this.tel(soort, 2); return 0; }
    if (d.stapel) {
      const i = b.slots.find(q => q?.s === soort), erbij = Math.min(n, d.max - (i?.n || 0));
      if (i) i.n += erbij; else b.slots[b.slots.indexOf(null)] = { s: soort, n: erbij };
      return n - erbij;
    }
    b.slots[b.slots.indexOf(null)] = { s: soort, n };
    return 0;
  }

  dood(b) {
    this.spelers.delete(b.id);
    this.ctx.zendNaar(b.id, { inv: { s: b.slots.map(() => null), p: {}, k: 0, e: {}, c: {} } });
    if (b.boot) this.ctx.zendNaar(b.id, { boot: 0 });
    if (b.boot || b.eff.has('onzichtbaar')) this.zichtVuil = true;
    if (b.wolf || !b.pos || b.pos.y < 0) return;
    let n = 0;
    for (const i of b.slots) {
      if (!i || n >= REGELS.laatVallen) continue;
      const a = n * 2.4 + 0.5, x = b.pos.x + Math.cos(a) * 0.7, z = b.pos.z + Math.sin(a) * 0.7;
      const y = this.bodem(x, b.pos.y + 0.5, z) ?? this.bodem(b.pos.x, b.pos.y + 0.5, b.pos.z);
      if (y !== null && this.leg(i.s, i.n, x, y, z, { gevallen: true })) n++;
    }
  }

  // ---------- Vragen van de browser ----------
  ontvang(id, m) {
    const b = this.spelers.get(id);
    if (!m || typeof m !== 'object' || typeof m.a !== 'string') return;
    if (!b || !b.pos || b.gezien !== this.t) return;             // dood, toeschouwer of (nog) niet in het spel
    if (this.t - b.venster >= TPS) { b.venster = this.t; b.aantal = 0; }
    if (++b.aantal > 30) return;
    const s = m.s, slot = Number.isInteger(s) && s >= 0 && s < REGELS.slots;
    switch (m.a) {
      case 'hallo': b.vuil = true; if (b.boot) this.ctx.zendNaar(id, { boot: (b.boot - this.t) * 1000 / TPS }); break;
      case 'kies': if (slot) b.kies = s; break;
      case 'weg': if (slot && b.slots[s]) this.laatVallen(b, s); break;
      case 'boot': if (b.boot) this.bootWeg(b); break;
      case 'slijt': {
        const p = m.p === 'hoofd' || m.p === 'voeten' ? b.pantser[m.p] : null;
        if (p && ITEMS[p.s].slijt && Number.isInteger(m.n) && m.n > 0) { this.tel(p.s, 2, Math.min(m.n, p.n)); p.n -= m.n; if (p.n <= 0) b.pantser[m.p] = null; b.vuil = true; }
        break;
      }
      case 'gebruik': {
        if (!slot || !b.slots[s] || this.t - b.gebruikt < T(REGELS.tussenGebruik)) break;
        b.kies = s;
        const d = Array.isArray(m.d) && getal(m.d[0]) && getal(m.d[1]) ? [m.d[0], Math.max(-1.57, Math.min(1.57, m.d[1]))] : [b.pos.yaw || 0, b.pos.pitch || 0];
        this.gebruik(b, s, kijk(d[0], d[1]));
      }
    }
  }

  gebruik(b, s, d) {
    const i = b.slots[s], def = ITEMS[i.s], soort = i.s;
    if ((b.cd.get(soort) || 0) > this.t) return;
    const nee = tekst => { this.ctx.zendNaar(b.id, { kanniet: tekst }); b.gebruikt = this.t; };
    const mag = this.mag(b.id, soort);
    if (!mag.ok) return nee(mag.tekst);
    let op = true;
    if (soort === 'genezing') this.ctx.zendNaar(b.id, { heel: def.heel });
    else if (def.soort === 'drank') { b.eff.set(soort, this.t + T(def.duur)); if (soort === 'onzichtbaar') this.zichtVuil = true; }
    else if (soort === 'waterbak') { if (!this.giet(b, d)) return nee('Richt op een blok dichtbij'); }
    else if (soort === 'lanceer') { const fout = this.zetPad(b, d); if (fout) return nee(fout); }
    else if (soort === 'boot') {
      if (b.boot) return;
      if (!this.bijWater(b.pos)) return nee('Een boot heeft water nodig');
      b.boot = this.t + T(def.duur); this.zichtVuil = true;
      this.ctx.zendNaar(b.id, { boot: def.duur * 1000 });
    } else if (def.soort === 'gooi') { if (!this.gooi(b, soort, d)) return; }
    else if (def.soort === 'draag') {                             // wisselen met wat je aanhebt
      if (b.wolf) return nee('De weerwolf draagt geen pantser');
      const oud = b.pantser[def.plek];
      b.pantser[def.plek] = { s: soort, n: i.n };
      b.slots[s] = oud; b.gebruikt = this.t; b.vuil = true;
      return;
    } else op = false;                                            // zwaard: gewoon slaan
    if (!op) return;
    if (--i.n <= 0) b.slots[s] = null;
    b.gebruikt = this.t; b.vuil = true;
    if (def.cd) b.cd.set(soort, this.t + T(def.cd));
    this.tel(soort, 2);
  }

  laatVallen(b, s) {
    const i = b.slots[s], d = kijk(b.pos.yaw || 0, 0), p = b.pos;
    let x = p.x + d[0] * 1.3, z = p.z + d[2] * 1.3;
    if (this.punt(x, p.y + 0.5, z)) { x = p.x; z = p.z; }         // niet door een muur
    const y = this.bodem(x, p.y + 0.5, z);
    if (y === null || !this.leg(i.s, i.n, x, y, z, { gevallen: true, van: b.id })) return;
    b.slots[s] = null; b.vuil = true;
  }

  // ---------- Plaatsen ----------
  punt(x, y, z) {   // zit dit punt in een vaste vorm?
    const bx = Math.floor(x), by = Math.floor(y), bz = Math.floor(z);
    for (const b of this.tab[this.w.getBlock(bx, by, bz)].boxes) if (x - bx >= b[0] && x - bx <= b[3] && y - by >= b[1] && y - by <= b[4] && z - bz >= b[2] && z - bz <= b[5]) return true;
    return false;
  }
  // Langs de kijkrichting tot het eerste vaste punt; geeft het laatste vrije punt [x, y, z], of null.
  mik(b, d) {
    const p = b.pos, oy = p.y + (p.sluip ? PLAYER.sneakEye : PLAYER.eye);
    for (let t = 0.05; t <= REGELS.reik; t += 0.05) if (this.punt(p.x + d[0] * t, oy + d[1] * t, p.z + d[2] * t)) return [p.x + d[0] * (t - 0.05), oy + d[1] * (t - 0.05), p.z + d[2] * (t - 0.05)];
    return null;
  }
  giet(b, d) {
    const m = this.mik(b, d);
    if (!m || this.water < 0) return false;
    const [x, y, z] = m.map(Math.floor);
    if (!this.w.inside(x, y, z) || this.w.getBlock(x, y, z) !== 0) return false;
    // Water naast lava maakt daar obsidiaan van, zoals in Minecraft. Verder verandert er geen enkel blok.
    const lijst = [[x, y, z, this.water]];
    if (this.obsidiaan >= 0) for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0], [0, 1, 0]])
      if (this.w.info[this.w.getBlock(x + dx, y + dy, z + dz)].lava) lijst.push([x + dx, y + dy, z + dz, this.obsidiaan]);
    this.ctx.change(lijst);
    return true;
  }
  zetPad(b, d) {   // geeft de reden als het niet kan, anders null
    const m = this.mik(b, d), nee = 'Richt op de grond dichtbij';
    if (!m || this.pads.length >= REGELS.maxPads) return nee;
    const x = Math.floor(m[0]) + 0.5, z = Math.floor(m[2]) + 0.5, y = this.bodem(x, m[1] + 0.05, z, 1);
    if (y === null || this.tab[this.w.getBlock(Math.floor(x), Math.floor(y + 0.05), Math.floor(z))].liquid || this.pads.some(p => Math.hypot(p.x - x, p.y - y, p.z - z) < 1)) return nee;
    for (let h = 1; h <= LANCEER.vrij; h++) if (this.vol(x, y + h, z)) return 'Het plafond is hier te laag';
    const pad = { id: ++this.nr, x, y: rond(y), z, tot: this.t + T(LANCEER.leeft) };
    this.pads.push(pad);
    this.ctx.zend({ pad: [[pad.id, pad.x, pad.y, pad.z]] });
    return null;
  }
  bijWater(p) {
    for (const dy of [0.3, -0.4, -1]) { const t = this.tab[this.w.getBlock(Math.floor(p.x), Math.floor(p.y + dy), Math.floor(p.z))]; if (t.liquid && !t.hot) return true; }
    return false;
  }
  bootWeg(b) { b.boot = 0; this.zichtVuil = true; this.ctx.zendNaar(b.id, { boot: 0 }); }

  // ---------- Gooien ----------
  gooi(b, soort, d) {
    if (this.vlucht.length >= REGELS.maxVlucht) return false;
    const p = b.pos, v = VLUCHT[soort], y = p.y + (p.sluip ? PLAYER.sneakEye : PLAYER.eye) - 0.1;
    const o = { id: ++this.nr, soort, van: b.id, x: p.x, y, z: p.z, vx: d[0] * v.snel, vy: d[1] * v.snel, vz: d[2] * v.snel, eind: this.t + T(v.leeft) };
    this.vlucht.push(o);
    this.ctx.zend({ vlucht: [o.id, soort, ...[o.x, o.y, o.z, o.vx, o.vy, o.vz].map(q => Math.round(q * 1000) / 1000)] });
    return true;
  }
  vliegen() {
    const [sx, sy, sz] = this.w.size;
    for (let k = this.vlucht.length - 1; k >= 0; k--) {
      const o = this.vlucht[k], van = [o.x, o.y, o.z], v = [o.vx, o.vy, o.vz];
      vliegStap(o, o.soort);
      const tnt = o.soort === 'gooitnt', lang = Math.hypot(...v), n = Math.max(1, Math.ceil(lang / 0.2));
      let klaar = o.y < -8 || o.x < -4 || o.z < -4 || o.x > sx + 4 || o.z > sz + 4 || o.y > sy + 24 ? 'weg' : null;
      for (let q = 1; q <= n && !klaar; q++) {
        const x = van[0] + v[0] * q / n, y = van[1] + v[1] * q / n, z = van[2] + v[2] * q / n;
        if (this.punt(x, y, z)) {
          const f = (q - 1) / n; o.x = van[0] + v[0] * f; o.y = van[1] + v[1] * f; o.z = van[2] + v[2] * f;
          if (!tnt) klaar = 'raak';
          else if (!this.punt(o.x, van[1] + v[1] * q / n, o.z)) { o.vx *= -0.3; o.vz *= -0.3; }   // muur: terug
          else { o.vx *= 0.5; o.vz *= 0.5; o.vy = 0; }
          break;
        }
        if (o.soort === 'sneeuwbal') for (const s of this.levend) {
          if (s.id === o.van || Math.abs(s.pos.x - x) > 0.45 || Math.abs(s.pos.z - z) > 0.45 || y < s.pos.y - 0.1 || y > s.pos.y + 1.9) continue;
          const b = this.spelers.get(s.id), h = Math.hypot(v[0], v[2]) || 1;
          if (b && this.t - b.geduwd >= T(DUW.wacht)) { b.geduwd = this.t; this.ctx.zendNaar(s.id, { duw: [rond(v[0] / h * DUW.sneeuwbal), DUW.omhoog, rond(v[2] / h * DUW.sneeuwbal)] }); }
          o.x = x; o.y = y; o.z = z; klaar = 'raak'; break;
        }
      }
      if (!klaar && o.soort === 'sneeuwbal' && this.mobs(o, van, 0.6)) klaar = 'raak';
      if (!klaar && this.t >= o.eind) klaar = tnt ? 'raak' : 'weg';
      if (!klaar) continue;
      this.vlucht.splice(k, 1);
      this.ctx.zend({ vluchtweg: o.id });
      if (klaar === 'weg') continue;
      if (tnt) { this.ctx.zend({ knal: [rond(o.x), rond(o.y), rond(o.z)], door: o.van, pvp: this.aan(...PVP_RAMPEN) ? 1 : 0 }); this.mobs(o, [o.x, o.y, o.z], 4); }
      if (o.soort === 'parel') this.spring(o, v);
    }
  }
  // Een ramp met wezens mag server.projectiel(sctx, state, { soort, van: [x,y,z], naar: [x,y,z], v: [x,y,z], straal, door }) hebben: true = raak.
  mobs(o, van, straal) {
    let raak = false;
    for (const r of this.rampen()) if (r.server?.projectiel) raak = !!r.server.projectiel(r.ctx, r.state, { soort: o.soort, van, naar: [o.x, o.y, o.z], v: [o.vx, o.vy, o.vz], straal, door: o.van }) || raak;
    return raak;
  }
  // De parel landt: naar de dichtstbijzijnde plek waar een speler past, eerst een stukje terug langs de baan.
  spring(o, v) {
    const b = this.spelers.get(o.van);
    if (!b || b.gezien !== this.t) return;
    const l = Math.hypot(...v) || 1, [, sy] = this.w.size;
    for (const terug of [0, 0.35, 0.7, 1.05]) for (const dy of [0, 0.5, 1, -0.5, -1, -1.75]) {
      const x = o.x - v[0] / l * terug, y = o.y - v[1] / l * terug + dy, z = o.z - v[2] / l * terug;
      if (y < 0 || y > sy + 20 || this.vol(x, y + 0.01, z)) continue;
      // Een ramp mag de landing weigeren of verplaatsen (Aan de ketting: niet verder dan de ketting).
      const mag = this.mag(o.van, 'parel', [x, y, z]);
      let naar = mag.ok ? mag.naar : null;
      if (naar && (naar[1] < 0 || this.vol(naar[0], naar[1] + 0.01, naar[2]))) naar = null;
      if (!naar) { this.ctx.zendNaar(o.van, { kanniet: mag.tekst || 'Daar pas je niet' }); return; }
      if (this.ctx.teleporteer(o.van, rond(naar[0]), rond(naar[1] + 0.01), rond(naar[2])) !== false && b.boot) this.bootWeg(b);
      return;
    }
  }

  // ---------- Voor de rampen ----------
  /** Wie wezens zien. Iedereen onzichtbaar: om de beurt wordt één speler even opgemerkt (OPGEMERKT), op zijn echte plek. */
  doelen(lijst) {
    if (!lijst.some(s => this.heeft(s.id, 'onzichtbaar'))) return lijst;
    const zie = lijst.filter(s => !this.heeft(s.id, 'onzichtbaar'));
    if (zie.length) return zie;
    const ronde = T(OPGEMERKT.duur + OPGEMERKT.rust);
    return this.t % ronde < T(OPGEMERKT.duur) ? [lijst[Math.floor(this.t / ronde) % lijst.length]] : [];
  }
  /** Extra schade van een klap (halve hartjes) als deze speler het zwaard vasthoudt; het zwaard slijt ervan. */
  slagExtra(id) {
    const b = this.spelers.get(id), i = b?.slots[b.kies];
    if (i?.s !== 'zwaard') return 0;
    this.tel('zwaard', 2);
    if (--i.n <= 0) b.slots[b.kies] = null;
    b.vuil = true;
    return ITEMS.zwaard.extra;
  }
  /** Onzichtbaar stopt als je iemand slaat (Hypixel). */
  sloeg(id) { const b = this.spelers.get(id); if (b?.eff.delete('onzichtbaar')) { b.vuil = true; this.zichtVuil = true; } }
}

// Hoeveel er in een vers item zit: slagen of beschermingen (slijt), aantal (sneeuwballen) of 1.
export const vers = s => ITEMS[s].slijt || ITEMS[s].geeft || 1;
const kort = i => [i.id, i.soort, i.x, i.y, i.z, i.n];
