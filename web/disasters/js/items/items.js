// Items in de browser (docs/disasters/items.md): ontvangt wat de server besluit, toont het (beeld.js, hotbar.js) en past het
// toe op de eigen speler (speler.js). Invoer wordt alleen een vraag aan de server.
//
// const items = new ItemsBrowser({ scene, rampen, geluid });   items.koppelSpeler(player) bij elke nieuwe speler
// Per frame: items.update({ actief, spelers }). Invoer: toets(code), wiel(deltaY), gebruik(yaw, pitch), laatVallen().
// Nieuwe wereld of einde ronde: leeg(). Weggooien: weg().
import { ITEMS, REGELS, TNT, DOET } from './gegevens.js';
import { SpelerItems } from './speler.js';
import { Hotbar } from './hotbar.js';
import { ItemBeeld } from './beeld.js';
import { explosieSpeler, explosieBeeld } from '../explosie.js';

export class ItemsBrowser {
  constructor({ scene, rampen, geluid = null, mobiel = false }) {
    this.rampen = rampen; this.geluid = geluid; this.mobiel = mobiel; this.bezig = false; this.wielSom = 0; this.wielTijd = 0;
    this.beeld = new ItemBeeld(scene, { effecten: () => this.ctx.effecten });
    this.hotbar = new Hotbar({ kies: s => this.kies(s), gebruik: () => this.gebruik(this.kijkYaw, this.kijkPitch) });
    this.speler = new SpelerItems({ meld: b => this.vraag(b), opLanceer: p => this.opLanceer(p) });
    this.kijkYaw = 0; this.kijkPitch = 0; this.actief = false;
    this.leeg();
    this.ctx.luister('items', b => this.ontvang(b));
  }
  get ctx() { return this.rampen.ctx; }
  vraag(b) { this.ctx.naarServer('items', b); }
  koppelSpeler(p) { this.speler.koppel(p); }

  /** Het potje is voorbij: één keer alles weg. */
  rust() { if (this.bezig) this.leeg(); }
  leeg() {
    this.bezig = false;
    this.slots = new Array(REGELS.slots).fill(null); this.pantser = {}; this.kiest = 0; this.cd = {}; this.laatst = 0;
    this.onz = new Set(); this.boten = new Set(); this.speler.leeg(); this.speler.pads = [];
    this.beeld.leeg(); this.hotbar.leeg(); this.hotbar.kies(0, false);
  }
  weg() { this.leeg(); this.beeld.weg(); this.hotbar.weg(); }

  // ---------- Van de server ----------
  ontvang(m) {
    if (m.toestand) m = m.toestand;
    this.bezig = true;
    if (m.alles) {   // laatkomer of herverbinder: alles opnieuw, en om de eigen inventaris vragen
      this.beeld.leeg();
      for (const i of m.alles.grond) this.beeld.zetItem(...i);
      this.zetPads(m.alles.pads); this.zetZicht(m.alles.zicht);
      this.vraag({ a: 'hallo' });
    }
    if (m.inv) this.zetInv(m.inv);
    if (m.erbij) {
      for (const i of m.erbij) this.beeld.zetItem(...i);
      if (this.actief && this.eersteKeer('gezien')) this.ctx.hud?.message([['Er liggen items! ', 'geel'], ['Loop naar een lichtstraal om er een te pakken.']], 7);
    }
    if (m.weg) for (const id of m.weg) { const i = this.beeld.wegItem(id); if (i && m.door !== undefined) this.ctx.effecten?.vonken?.(i.x, i.y + 0.4, i.z, 4, 0xfff2a8); if (i && m.door !== undefined && String(m.door) !== String(this.ctx.ikId?.() ?? 'jij')) this.klank('item_pak', i.x, i.y + 0.4, i.z); }
    if (m.pad) this.zetPads([...this.speler.pads, ...m.pad]);
    if (m.padweg !== undefined) this.zetPads(this.speler.pads.filter(p => p[0] !== m.padweg));
    if (m.vlucht) { this.beeld.gooi(m.vlucht); this.klank('item_gooi', m.vlucht[2], m.vlucht[3], m.vlucht[4]); }
    if (m.vluchtweg !== undefined) {
      const o = this.beeld.wegVlucht(m.vluchtweg);
      if (o && o.soort !== 'gooitnt') { this.ctx.effecten?.vonken?.(o.x, o.y, o.z, 7, o.soort === 'parel' ? 0x35d6c2 : 0xffffff); this.klank(o.soort === 'parel' ? 'item_parel' : 'item_raak', o.x, o.y, o.z); }
    }
    if (m.knal) this.knal(m);
    if (m.zicht) this.zetZicht(m.zicht);
    if (m.heel) { this.ctx.player()?.heal(m.heel); this.klank('item_genees'); }
    if (m.duw) { const p = this.ctx.player(); if (p && !p.dead && !p.gravityShift) p.knockback(...m.duw); }
    if (m.boot !== undefined) this.speler.zetBoot(m.boot);
    if (m.gepakt && Object.hasOwn(ITEMS, m.gepakt)) this.gepakt(m.gepakt);
    if (m.kanniet) this.ctx.melding(m.kanniet, 1.5, 'ui_fout');
  }
  gepakt(soort) {
    const d = ITEMS[soort];
    this.ctx.hud?.message([['+ ', 'groen'], [d.naam, d.kleur], [` · ${DOET[soort]}`, 'grijs']], 4);
    this.klank('item_pak');
    if (d.soort === 'draag') { if (this.eersteKeer('draag')) this.ctx.melding([[d.naam, d.kleur], [' trek je vanzelf aan']], 3.5, null); return; }
    if (d.soort === 'zwaard' || !this.eersteKeer('gebruik')) return;
    this.ctx.melding(this.mobiel ? [['Tik op het vakje', 'geel'], [' en dan op de knop bij springen']] : [['1-9 of scrollen', 'geel'], [' = kiezen   '], ['rechtermuisknop', 'geel'], [' = gebruiken']], 5, null);
  }
  /** Uitleg toont het spel één keer per browser (zonder opslag: één keer per bezoek). */
  eersteKeer(wat) {
    const k = `disasters-items-${wat}`;
    if ((this.uitgelegd ||= new Set()).has(k)) return false;
    this.uitgelegd.add(k);
    try { if (localStorage.getItem(k)) return false; localStorage.setItem(k, '1'); } catch { /* opslag geblokkeerd */ }
    return true;
  }
  zetInv(m) {
    const nu = performance.now(), had = this.slots[this.kiest]?.[0];
    this.slots = m.s; this.pantser = m.p || {};
    this.cd = {}; for (const [k, ms] of Object.entries(m.c || {})) this.cd[k] = nu + ms;
    this.speler.zetInv(m);
    this.hotbar.zet(this.slots, this.pantser);
    if (this.slots[this.kiest]?.[0] !== had) this.hotbar.toonNaam();
  }
  zetPads(l) { this.speler.pads = l; this.beeld.zetPads(l); }
  zetZicht({ onz = [], boot = [] }) { this.onz = new Set(onz); this.boten = new Set(boot); }
  /** Moet deze speler (id) onzichtbaar getekend worden? */
  onzichtbaar(id) { return this.onz.has(id); }

  knal({ knal: [x, y, z], door, pvp }) {
    const zelf = String(door) === String(this.ctx.ikId?.() ?? 'jij'), p = this.ctx.player();
    // Jezelf wegblazen mag (en doet pijn); anderen krijgen alleen een duw, tenzij er een PvP-ramp aan staat.
    if (p && !p.gravityShift) explosieSpeler(this.ctx, x, y, z, { straal: TNT.straal, schade: zelf || pvp ? TNT.schade : 0, kracht: zelf ? TNT.kracht : TNT.krachtAnder });
    explosieBeeld(this.ctx, x, y, z, TNT.straal, false);   // de knal zelf komt uit js/klank/regie.js
  }

  // ---------- Geluid ----------
  /** Geluid uit de engine (js/klank/catalogus.js) op een plek, of zonder plek: bij jezelf. */
  klank(naam, x, y, z) { this.geluid?.motor?.speel(naam, { x, y, z }); }
  opLanceer([, x, y, z]) { this.ctx.effecten?.vonken?.(x, y + 0.3, z, 10, 0x8dff70); this.klank('item_lanceer', x, y + 0.3, z); }

  // ---------- Invoer ----------
  kies(s) {
    if (!this.actief || s < 0 || s >= REGELS.slots) return;
    if (s !== this.kiest) { this.kiest = s; this.klank('ui_vak'); this.vraag({ a: 'kies', s }); }
    this.hotbar.kies(s);
  }
  /** true = deze toets was voor de items. Cijfers 1-9, Q = laten vallen (0 blijft van de toeschouwers). */
  toets(code) {
    if (!this.actief) return false;
    const n = /^(?:Digit|Numpad)([1-9])$/.exec(code);
    if (n) { this.kies(+n[1] - 1); return true; }
    if (code === 'KeyQ') { this.laatVallen(); return true; }
    return false;
  }
  // Een muiswiel geeft ±100 per tik, een touchpad veel kleine beetjes: pas bij 40 een vakje verder.
  wiel(dy) {
    if (!this.actief || !dy) return false;
    const nu = performance.now();
    if (nu - this.wielTijd > 250 || dy * this.wielSom < 0) this.wielSom = 0;
    this.wielTijd = nu; this.wielSom += dy;
    if (Math.abs(this.wielSom) < 40) return true;
    this.wielSom = 0;
    this.kies((this.kiest + (dy > 0 ? 1 : REGELS.slots - 1)) % REGELS.slots);
    return true;
  }
  laatVallen() { if (this.actief && this.slots[this.kiest]) this.vraag({ a: 'weg', s: this.kiest }); }
  gebruik(yaw, pitch) {
    const i = this.slots[this.kiest], p = this.ctx.player(), nu = performance.now();
    if (!this.actief || !i || !p || p.dead || i[0] === 'zwaard' || nu < (this.cd[i[0]] || 0) || nu - this.laatst < REGELS.tussenGebruik * 1000) return false;
    if (i[0] === 'genezing' && p.health >= p.maxHealth) { this.ctx.melding('Je hebt al je hartjes al', 1.5, 'ui_fout'); return false; }
    this.laatst = nu;
    this.vraag({ a: 'gebruik', s: this.kiest, d: [Math.round(yaw * 1000) / 1000, Math.round(pitch * 1000) / 1000] });
    return true;
  }

  // ---------- Elke frame ----------
  // actief: levend in het spel. spelers: AndereSpelers (positie(id)), voor de boten van anderen.
  update({ actief, yaw = 0, pitch = 0, spelers = null }) {
    const nu = performance.now(), w = this.ctx.world, p = this.ctx.player();
    this.kijkYaw = yaw; this.kijkPitch = pitch;
    if (actief !== this.hotbar.zichtbaar) this.hotbar.toon(actief);
    this.actief = actief;
    this.beeld.update(nu, (x, y, z) => { x = Math.floor(x); y = Math.floor(y); z = Math.floor(z); return w.inside(x, y, z) && !!w.isSolidFull[w.getBlock(x, y, z)]; });
    const boten = [];
    if (actief && this.speler.inBoot && p) boten.push({ x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw });
    for (const id of this.boten) { const q = spelers?.positie(id); if (q) boten.push(q); }
    this.beeld.zetBoten(boten);
    if (!actief) return;
    const eff = [];
    for (const [k, tot] of Object.entries(this.speler.eff)) if (tot > nu) eff.push([k, (tot - nu) / 1000]);
    if (this.speler.inBoot) eff.push(['boot', (this.speler.boot - nu) / 1000]);
    this.hotbar.klok(this.slots.map(i => { const rest = i && (this.cd[i[0]] || 0) - nu; return rest > 0 ? rest / (ITEMS[i[0]].cd * 1000) : 0; }), eff);
  }
}
