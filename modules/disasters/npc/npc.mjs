// Eén NPC: een speler zonder scherm. Het lijf (Player) en het browser-deel van de rampen zijn die van de echte pagina, dus hij
// krijgt dezelfde schade en moet dezelfde dingen doen. Wat hij doet beslist brein.mjs. Zie docs/disasters/npcs.md.
import { Brein } from './brein.mjs';
import { kiesStijl } from './stijl.mjs';

const { Player } = await import('/disasters/js/player.js');
const { DisasterManager, TPS } = await import('/disasters/js/disasters.js');
const { Slaan } = await import('/disasters/js/slaan.js');
const { Pvp } = await import('/disasters/js/pvp.js');
const { SpelerItems } = await import('/disasters/js/items/speler.js');
const { REGELS, TNT } = await import('/disasters/js/items/gegevens.js');
const { explosieSpeler } = await import('/disasters/js/explosie.js');

const RESPAWN = 2 * TPS;   // in het verspreiden: gewoon opnieuw, zoals in de browser
const RUIMTE = 64, YAW_S = 32767 / Math.PI;
const klem = (v, m) => (v > m ? m : v < -m ? -m : v);

export class Npc {
  constructor(team, { id, naam }) {
    this.team = team; this.id = id; this.naam = naam;
    // Niet iedereen is even goed: kunde 0,6 (af en toe een foutje) tot 1 (bijna perfect).
    this.kunde = 0.6 + 0.4 * team.random();
    this.stijl = kiesStijl(team.stapel, team.random);
    this.magLeven = false; this.leeft = false; this.p = null; this.yaw = 0; this.pitch = 0;
    this.brein = new Brein(this);
  }

  nieuweWereld() {
    const t = this.team, p = this.p = new Player(t.world, t.tabel);
    p.muur = t.muur; p.dead = true;
    this.leeft = false; this.gespawnd = false; this.respawn = 0;
    const m = this.manager = new DisasterManager({
      world: t.world, player: () => this.p, hud: null, modus: 'online', ikId: () => this.id,
      naarServer: (id, b) => t.stuur.bericht(this.id, { t: 'ramp', id, b }),
    });
    for (const r of t.fabriek()) m.register(r);
    m.ctx.slaan = new Slaan();
    m.ctx.pvp = new Pvp();
    m.ctx.andere = { spelers: t.anderen, positie: id => t.anderen.get(id)?.zicht || null };
    // Vuur: de brandende blokken zijn van het team, de schade en het uitslaan van deze speler.
    const vuur = m.ctx.vuur = Object.create(t.vuur);
    vuur.schadeTeller = 0; vuur.kliksVorig = -1;
    vuur.zetAlles = b => t.vuur.zetAlles(b); vuur.ontvang = b => t.vuur.ontvang(b);
    this.items = new SpelerItems({ meld: b => this.vraagItem(b) });
    this.items.koppel(p);
    this.slots = new Array(REGELS.slots).fill(null); this.kiest = 0; this.cd = {};
    this.brein.nieuw();
  }
  leeg() { this.manager?.stopAll(); this.manager = null; this.p = null; this.leeft = false; }

  vraagItem(b) { this.team.stuur.bericht(this.id, { t: 'ramp', id: 'items', b }); }
  /** Een item gebruiken, kijkend in deze richting. */
  gebruik(slot, yaw = this.yaw, pitch = this.pitch) { this.kiest = slot; this.vraagItem({ a: 'gebruik', s: slot, d: [yaw, pitch] }); }
  kies(slot) { if (slot !== this.kiest) { this.kiest = slot; this.vraagItem({ a: 'kies', s: slot }); } }

  spawn([x, y, z]) {
    const p = this.p, r = this.team.random;
    p.dead = false;
    p.spawn([x, y, z]);
    // Niet allemaal precies op dezelfde plek.
    const q = { x: x + (r() - 0.5) * 2.4, y: p.pos.y, z: z + (r() - 0.5) * 2.4 };
    if (!p.boxesIn(...p.aabb(q)).length) { p.pos = q; p.prev = { ...q }; }
    p.takeEvents();
    this.leeft = true;
    this.yaw = r() * Math.PI * 2;
    this.brein.begin();
  }
  sterf() { this.leeft = false; if (this.p) { this.p.dead = true; this.p.takeEvents(); } }

  // ---------- Berichten ----------

  bericht(m) {
    const g = this.manager;
    if (!g) return;
    if (m.t === 'rampen') g.synchroniseer(m.actief || [], m.gehad || null);
    else if (m.t === 'terug') { this.p.teleport(m.x, m.y, m.z); this.p.unstick(); this.brein.verplaatst(); }
    else if (m.t === 'ramp') { if (m.id === 'items') this.vanItems(m.b); else g.ontvang(m.id, m.b || {}); }
  }

  vanItems(m) {   // zoals js/items/items.js, zonder beeld
    if (m.toestand) m = m.toestand;
    const p = this.p;
    if (m.alles) this.vraagItem({ a: 'hallo' });
    if (m.inv) {
      this.slots = m.inv.s; this.cd = {};
      for (const k in m.inv.c || {}) this.cd[k] = this.team.t + Math.ceil(m.inv.c[k] / 50);
      this.items.zetInv(m.inv);
    }
    if (m.pad || m.padweg !== undefined || m.alles) this.items.pads = this.team.pads;
    if (m.knal) {
      const [x, y, z] = m.knal;
      // Gooi-TNT doet anderen alleen pijn als een PvP-ramp aan staat (js/items/gegevens.js).
      if (m.door === this.id || m.pvp) explosieSpeler(this.manager.ctx, x, y, z, { straal: TNT.straal, schade: TNT.schade, kracht: m.door === this.id ? TNT.kracht : TNT.krachtAnder, oorzaak: 'pvp' });
    }
    if (m.heel) p.heal(m.heel);
    if (m.duw && !p.dead && !p.gravityShift) p.knockback(...m.duw);
    if (m.boot !== undefined) this.items.zetBoot(m.boot);
  }

  // ---------- Eén tick ----------

  tik() {
    const t = this.team, p = this.p;
    if (!p) return;
    if (t.fase === 'verspreiden' || t.fase === 'spel') {
      if (this.magLeven && !this.gespawnd) { this.gespawnd = true; this.spawn(t.midden); }
      if (!this.leeft && t.fase === 'verspreiden' && this.gespawnd && ++this.respawn >= RESPAWN) { this.respawn = 0; this.spawn(t.midden); }
      if (this.leeft && !this.magLeven && t.fase === 'spel') this.sterf();
    }
    if (!this.leeft) return;
    p.valUit = t.fase === 'verspreiden';
    const inv = this.brein.tik();
    p.pitch = this.pitch;
    p.prev = { ...p.pos };
    p.tick(inv);
    if (t.fase !== 'uitslag') this.manager.update(1 / TPS + 1e-9);
    for (const e of p.takeEvents()) {
      if (e.type === 'schade') this.brein.geraakt(e);
      else if (e.type === 'dood') { this.dood(e.cause); return; }
    }
    this.stuurPlek();
  }

  dood(cause) {
    let oorzaak = cause;
    if (cause === 'val' || cause === 'void') for (const { def, state } of this.manager.active.values()) oorzaak = def.oorzaak?.(this.manager.ctx, state, cause, this.p.pos) || oorzaak;
    this.leeft = false; this.respawn = 0;
    this.doodDoor = oorzaak;
    if (this.team.fase === 'spel') this.team.stuur.bericht(this.id, { t: 'dood', oorzaak });
  }

  /** Hetzelfde bericht als maakPositie in js/spelers.js (dat bestand hoort bij het beeld). */
  stuurPlek() {
    const p = this.p, b = new Uint8Array(11), v = new DataView(b.buffer);
    v.setUint8(0, 1); v.setUint8(1, (p.sneaking ? 1 : 0) | (p.sprinting ? 2 : 0) | (p.onGround ? 4 : 0));
    v.setInt16(2, klem(Math.round(p.pos.x * RUIMTE), 32767), true);
    v.setInt16(4, klem(Math.round(p.pos.y * RUIMTE), 32767), true);
    v.setInt16(6, klem(Math.round(p.pos.z * RUIMTE), 32767), true);
    v.setInt16(8, klem(Math.round(Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw)) * YAW_S), 32767), true);
    v.setInt8(10, klem(Math.round(klem(this.pitch, 1.5707) / (Math.PI / 2) * 127), 127));
    this.team.stuur.positie(this.id, b);
  }
}
