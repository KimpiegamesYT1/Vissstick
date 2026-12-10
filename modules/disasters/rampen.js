/**
 * Disasters: rampen op de server (plan-multiplayer.md stap 6). De server is de waarheid over de wereld: hier draait het
 * server-deel van elke ramp (welke blokken, wanneer, waar) op een BlokWereld zonder Three.js, en alles wat verandert
 * gaat naar elke browser. De browser tekent, speelt geluid en rekent de schade voor zijn eigen speler uit (het
 * browser-deel van dezelfde ramp; zie web/disasters/js/disasters.js).
 *
 * De rampbestanden zijn ES-modules uit web/disasters/js (dezelfde code als in de browser); Node 22 kan die met require
 * laden zolang ze geen Three.js importeren. Alleen rampen met een `server`-deel staan in RAMPEN.
 *
 * Berichten naar de browser:
 *   { t: 'rampen', actief: [id, …] }       welke rampen (met server-deel) nu aan staan
 *   { t: 'ramp', id, b: { … } }             bericht van het server-deel van ramp id (sctx.zend), naar ontvang()
 *   binair type 2 / 3                       blokwijzigingen (formaat: web/disasters/js/blokwereld.js)
 */

const zlib = require('zlib');
const { BlokWereld, maakBlokBericht, maakAllesLijf, BLOK } = require('../../web/disasters/js/blokwereld.js');
const { extraBlokken } = require('../../web/disasters/js/map.js');
const { overstroming } = require('../../web/disasters/js/rampen/overstroming.js');

const TPS = 20;
// Rampen die al op de server kunnen (volgorde = volgorde in het menu van de browser hoeft niet).
const RAMPEN = () => [overstroming()];

class ServerRampen {
  /**
   * @param {object} o
   * @param {(obj) => void} o.stuurAlle         JSON naar iedereen
   * @param {(buf: Buffer) => void} o.stuurBlokken  binair naar iedereen (mag niet wegvallen)
   * @param {() => {id, pos, levend}[]} o.spelers
   * @param {() => number} [o.random]
   * @param {(...a) => void} [o.log]
   */
  constructor({ stuurAlle, stuurBlokken, spelers, random = Math.random, log = () => {} }) {
    this.stuurAlle = stuurAlle;
    this.stuurBlokken = stuurBlokken;
    this.spelers = spelers;
    this.random = random;
    this.log = log;
    this.defs = RAMPEN();
    this.world = null;
    this.active = new Map();   // id -> { def, state, ticks, ctx }
    this.tickMs = 0;           // gemiddelde tijd per tick met rampen (alle rampen samen), voor de belastingtest
    this.tickMax = 0;          // zwaarste tick tot nu toe (ms)
  }

  ids() { return this.defs.map(d => d.id); }

  /** Nieuwe ronde: de wereld van de gekozen map (een kopie van de blokken; het origineel blijft ongemoeid). */
  nieuweWereld(kaart) {
    this.stopAlles(false);
    if (!kaart) { this.world = null; return; }
    const header = JSON.parse(JSON.stringify(kaart.header));
    extraBlokken(header);   // zelfde extra paletnummers als de browser (lava, obsidiaan)
    this.world = new BlokWereld({ header, blocks: kaart.blocks.slice() });
  }

  ctxVoor(entry) {
    const r = this;
    return {
      world: this.world,
      tps: TPS,
      random: this.random,
      spelers: () => this.spelers(),
      change(list, { settle = 0 } = {}) {
        const plat = r.world.applyChanges(list);
        if (plat.length) r.stuurBlokken(Buffer.from(maakBlokBericht(plat, settle)));
      },
      zend(b) { r.stuurAlle({ t: 'ramp', id: entry.def.id, b }); },
    };
  }

  start(id) {
    const def = this.defs.find(d => d.id === id);
    if (!def || !this.world || this.active.has(id)) return false;
    const entry = { def, state: {}, ticks: 0 };
    entry.ctx = this.ctxVoor(entry);
    this.active.set(id, entry);
    // Eerst de lijst (de browser start zijn deel), dan pas de berichten van het server-deel.
    this.stuurLijst();
    try { def.server.start?.(entry.ctx, entry.state); } catch (e) { this.log(`ramp ${id} start mislukt: ${e.message}`); this.stop(id); return false; }
    this.log(`ramp ${id} gestart`);
    return true;
  }

  stop(id, sturen = true) {
    const entry = this.active.get(id);
    if (!entry) return false;
    this.active.delete(id);
    try { entry.def.server.stop?.(entry.ctx, entry.state); } catch (e) { this.log(`ramp ${id} stop: ${e.message}`); }
    if (sturen) this.stuurLijst();
    return true;
  }

  stopAlles(sturen = true) {
    const had = this.active.size;
    for (const id of [...this.active.keys()]) this.stop(id, false);
    if (had && sturen) this.stuurLijst();
  }

  stuurLijst() { this.stuurAlle(this.lijst()); }
  lijst() { return { t: 'rampen', actief: [...this.active.keys()] }; }

  tick() {
    if (!this.active.size) return;
    const t0 = performance.now();
    for (const [id, entry] of [...this.active]) {
      entry.ticks++;
      let uit;
      try { uit = entry.def.server.tick?.(entry.ctx, entry.state, entry.ticks / TPS); }
      catch (e) { this.log(`ramp ${id} tick: ${e.stack || e.message}`); uit = 'klaar'; }
      if (uit === 'klaar') this.stop(id);
    }
    const dt = performance.now() - t0;
    this.tickMs += (dt - this.tickMs) * 0.05;
    if (dt > this.tickMax) this.tickMax = dt;
  }

  /** Voor wie (opnieuw) binnenkomt met een vers geladen map: alle blokken die al veranderd zijn, de rampen die aan
   *  staan en per ramp de huidige toestand. send = JSON, sendBlok = binair. */
  bijLaden(send, sendBlok) {
    if (!this.world) return;
    if (this.world.veranderd.size) {
      const lijf = zlib.gzipSync(maakAllesLijf(this.world), { level: 6 });
      const kop = Buffer.alloc(BLOK.kop);
      kop.writeUInt8(BLOK.alles, 0);
      sendBlok(Buffer.concat([kop, lijf]));
    }
    send(this.lijst());
    for (const [id, entry] of this.active) {
      const b = entry.def.server.toestand?.(entry.ctx, entry.state);
      if (b) send({ t: 'ramp', id, b });
    }
  }
}

module.exports = { ServerRampen, RAMPEN };
