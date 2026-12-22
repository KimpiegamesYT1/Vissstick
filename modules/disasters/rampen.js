/**
 * Disasters: rampen op de server (plan-multiplayer.md stap 6). De server is de waarheid over de wereld: hier draait het
 * server-deel van elke ramp (welke blokken, wanneer, waar, waar wezens zijn) op een BlokWereld zonder Three.js, en alles
 * wat verandert gaat naar elke browser. De browser tekent, speelt geluid en rekent de schade voor zijn eigen speler uit
 * (het browser-deel van dezelfde ramp; zie web/disasters/js/disasters.js).
 *
 * Server-delen: elk bestand in web/disasters/js/rampen/server/ (ES-module zonder Three.js; Node 22 laadt die met require)
 * met `export const id` en `export function maakServer(opties)`. Nieuwe bestanden daar worden vanzelf opgepikt.
 *
 * Berichten naar de browser:
 *   { t: 'rampen', actief: [id, …], gehad: [id, …] }   welke rampen nu aan staan, en welke dit spel al aan stonden
 *                                                       (in volgorde; voor het scoreboard, afgelopen = doorgestreept)
 *   { t: 'ramp', id, b: { … } }             bericht van het server-deel van ramp id (sctx.zend/zendNaar), naar ontvang()
 *   binair type 2 / 3 / 4                   blokwijzigingen en de controle (formaat: web/disasters/js/blokwereld.js)
 * Van de browser (via lobby.js):
 *   { t: 'ramp', id, b }                    naar server.ontvang(sctx, state, spelerId, b)
 *   { t: 'herstel' }                        de controle klopte niet: stuur alles opnieuw (hooguit eens per 3 s)
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { BlokWereld, maakBlokBericht, maakAllesLijf, maakControleBericht, wereldHash, BLOK } = require('../../web/disasters/js/blokwereld.js');
const { extraBlokken } = require('../../web/disasters/js/map.js');
const { stroomWek } = require('../../web/disasters/js/stroming.js');

const TPS = 20;
const CONTROLE_ELKE = 5 * TPS;   // ticks tussen twee controles
const SERVER_DIR = path.join(__dirname, '../../web/disasters/js/rampen/server');

/** Alle server-delen uit SERVER_DIR: [{ id, maak }]. Een bestand dat niet laadt wordt overgeslagen (met een melding). */
function laadServerDelen(log = console.log) {
  const delen = [];
  for (const f of fs.readdirSync(SERVER_DIR).filter(n => n.endsWith('.js')).sort()) {
    try {
      const m = require(path.join(SERVER_DIR, f));
      if (typeof m.id === 'string' && typeof m.maakServer === 'function') delen.push({ id: m.id, maak: m.maakServer });
    } catch (e) { log(`server-deel ${f} laadt niet: ${e.message}`); }
  }
  return delen;
}

class ServerRampen {
  /**
   * @param {object} o
   * @param {(obj) => void} o.stuurAlle             JSON naar iedereen die geladen is
   * @param {(id, obj) => void} o.stuurNaar         JSON naar één speler
   * @param {(buf: Buffer) => void} o.stuurBlokken  binair naar iedereen die geladen is (mag niet wegvallen)
   * @param {() => object[]} o.spelers              levende spelers met positie (zie disasters.js, sctx.spelers)
   * @param {(id, oorzaak) => boolean} [o.dood]      speler laten sterven (Lobby.dood: alleen tijdens het spel)
   * @param {(id, x, y, z) => boolean} [o.teleporteer]  speler verplaatsen (Lobby.teleporteer: alleen levend in het spel)
   * @param {(id, aan: boolean) => void} [o.opWissel]  een ramp ging aan of uit (meten voor de balans)
   * @param {() => number} [o.random]
   * @param {(...a) => void} [o.log]
   */
  constructor({ stuurAlle, stuurNaar = () => {}, stuurBlokken, spelers, dood = () => false, teleporteer = () => false, opWissel = () => {}, random = Math.random, log = () => {} }) {
    this.stuurAlle = stuurAlle;
    this.stuurNaar = stuurNaar;
    this.stuurBlokken = stuurBlokken;
    this.spelers = spelers;
    this.opDood = dood;
    this.opTeleporteer = teleporteer;
    this.opWissel = opWissel;
    this.intensiteit = {};     // id -> intensiteit in dit potje (balans.md); de lobby zet hem bij de start van het spel
    this.items = null;         // Items van dit spel (items.js, startItems); null = geen items
    this.random = random;
    this.log = log;
    this.defs = laadServerDelen(log).map(d => ({ id: d.id, server: d.maak() }));
    this.world = null;
    this.active = new Map();   // id -> { def, state, ticks, ctx }
    this.gehad = [];           // ids die deze ronde aan stonden, in volgorde (golven.js: geen ramp twee keer)
    this.nalopers = new Map(); // sleutel -> { fn, toestand?, ontvang? }: tikt door tot fn 'klaar' geeft, ook na de ramp (vuur)
    this.eindeHaken = [];      // [{ id, fn }]: vóór de uitslag (naarUitslag) uitgevoerd, bijv. Zuivering en Weerwolf
    this.ticks = 0;
    this.hash = { versie: -1, waarde: 0 };
    this.tickMs = 0;           // gemiddelde tijd per tick met rampen (alle rampen samen), voor de belastingtest
    this.tickMax = 0;          // zwaarste tick tot nu toe (ms)
  }

  ids() { return this.defs.map(d => d.id); }

  /** Nieuwe ronde: de wereld van de gekozen map (een kopie van de blokken; het origineel blijft ongemoeid). */
  nieuweWereld(kaart) {
    this.stopAlles(false);
    this.alles = null;   // het bewaarde inhaalbericht (en de oude wereld) loslaten
    this.nalopers.clear();
    this.eindeHaken = [];
    this.gehad = [];
    this.intensiteit = {};
    this.items = null;
    this.hash = { versie: -1, waarde: 0 };
    if (!kaart) { this.world = null; return; }
    const header = JSON.parse(JSON.stringify(kaart.header));
    extraBlokken(header);   // zelfde extra paletnummers als de browser (lava, obsidiaan)
    this.world = new BlokWereld({ header, blocks: kaart.blocks.slice() });
    this.world.ruimSier = true;   // de server bepaalt de wereld: losse sierblokken vallen hier (en gaan mee in het bericht)
  }

  ctxVoor(entry) {
    const r = this;
    const ctx = {
      world: this.world,
      tps: TPS,
      intensiteit: this.intensiteit[entry.def.id] ?? 1,   // vast zolang deze ramp aan staat (js/intensiteit.js)
      random: this.random,
      spelers: () => this.spelers(),
      // Items (docs/disasters/items.md). doelen(): wie wezens zien (onzichtbare spelers niet); gebruik spelers() voor botsingen
      // en voor wie er nog leeft. slagExtra(id): extra schade (halve hartjes) als deze speler een zwaard vasthoudt; slijt hem.
      doelen: () => { const l = r.spelers(); return r.items ? r.items.doelen(l) : l; },
      slagExtra: spelerId => r.items?.slagExtra(spelerId) ?? 0,
      change(list, { settle = 0 } = {}) {
        const plat = r.world.applyChanges(list);
        if (plat.length) r.stuurBlokken(Buffer.from(maakBlokBericht(plat, settle)));
        stroomWek(ctx, list);   // water/lava naast een leeg geworden blok komt wakker (js/stroming.js)
      },
      zend(b) { r.stuurAlle({ t: 'ramp', id: entry.def.id, b }); },
      zendNaar(spelerId, b) { r.stuurNaar(spelerId, { t: 'ramp', id: entry.def.id, b }); },
      // Bericht onder een andere naam dan de ramp (de browser vangt het met ctx.luister(naam, fn)), voor gedeelde
      // dingen die langer leven dan één ramp, zoals vuur.
      zendAls(naam, b) { r.stuurAlle({ t: 'ramp', id: naam, b }); },
      // fn() tikt elke tick mee (na de rampen) tot hij 'klaar' geeft, ook als deze ramp al gestopt is.
      // Eén per sleutel: een tweede naloop met dezelfde sleutel vervangt niets (de eerste blijft).
      // extra.toestand(): bericht voor laatkomers (komt in de browser bij ctx.luister(sleutel) als { toestand: … });
      // extra.ontvang(spelerId, b): berichten van browsers voor een ramp die niet (meer) aan staat.
      naloop(sleutel, fn, extra = {}) { if (!r.nalopers.has(sleutel)) r.nalopers.set(sleutel, { fn, ...extra }); },
      // PvP-hulp: een speler laten sterven (alleen in het spel; de lobby stuurt het doodsbericht en de uitslag klopt).
      dood(spelerId, oorzaak = 'onbekend') { return r.opDood(spelerId, oorzaak); },
      // PvP-hulp: een speler verplaatsen (alleen levend in het spel) en hem meteen { t: 'terug' } sturen, zodat de
      // anti-cheat (MAX_STAP) de sprong niet terugdraait. De serverpositie is daarna meteen de nieuwe plek.
      teleporteer(spelerId, x, y, z) { return r.opTeleporteer(spelerId, x, y, z); },
      // fn() vóór het verzamelen van de overlevers in naarUitslag(), nog in de fase 'spel'. Zo kan een ramp eerst
      // spelers doden (Zuivering: meer dan de helft over → iedereen dood; Weerwolf: de laatste dood) en daarna de
      // gewone uitslag laten lopen. De haak hoort bij deze ramp en verdwijnt als de ramp stopt.
      bijEinde(fn) { if (typeof fn === 'function') r.eindeHaken.push({ id: entry.def.id, fn }); },
    };
    return ctx;
  }

  start(id) {
    const def = this.defs.find(d => d.id === id);
    if (!def || !this.world || this.active.has(id)) return false;
    const entry = { def, state: {}, ticks: 0 };
    entry.ctx = this.ctxVoor(entry);
    this.active.set(id, entry);
    if (!this.gehad.includes(id)) this.gehad.push(id);
    this.opWissel(id, true);
    // Eerst de lijst (de browser start zijn deel), dan pas de berichten van het server-deel.
    this.stuurLijst();
    try { def.server.start?.(entry.ctx, entry.state); } catch (e) { this.log(`ramp ${id} start mislukt: ${e.stack || e.message}`); this.stop(id); return false; }
    this.log(`ramp ${id} gestart`);
    return true;
  }

  stop(id, sturen = true) {
    const entry = this.active.get(id);
    if (!entry) return false;
    this.active.delete(id);
    this.opWissel(id, false);
    // De einde-haak van deze ramp hoort bij dit exemplaar: weg ermee, ook als de ramp voortijdig stopt.
    this.eindeHaken = this.eindeHaken.filter(h => h.id !== id);
    try { entry.def.server.stop?.(entry.ctx, entry.state); } catch (e) { this.log(`ramp ${id} stop: ${e.message}`); }
    if (sturen) this.stuurLijst();
    return true;
  }

  /** Draai de bijEinde-haken vóór de uitslag (Lobby.naarUitslag). Eén keer: de lijst is daarna leeg. */
  draaiEindeHaken() {
    const haken = this.eindeHaken;
    this.eindeHaken = [];
    for (const { id, fn } of haken) {
      try { fn(); } catch (e) { this.log(`einde-haak van ${id}: ${e.stack || e.message}`); }
    }
  }

  stopAlles(sturen = true) {
    const had = this.active.size;
    for (const id of [...this.active.keys()]) this.stop(id, false);
    if (had && sturen) this.stuurLijst();
  }

  stuurLijst() { this.stuurAlle(this.lijst()); }
  lijst() { return { t: 'rampen', actief: [...this.active.keys()], gehad: [...this.gehad] }; }

  /** Laatste seconden van het spel (golven.js): elke ramp die dat kent doet iets extra (Overstroming stijgt door). */
  eindfase() {
    for (const [id, entry] of this.active) {
      try { entry.def.server.eindfase?.(entry.ctx, entry.state); } catch (e) { this.log(`ramp ${id} eindfase: ${e.stack || e.message}`); }
    }
  }

  /** Bericht van een browser voor het server-deel van ramp id. */
  ontvang(spelerId, id, b) {
    if (!b || typeof b !== 'object') return;
    if (this.items) {
      try {
        if (id === 'items') { this.items.ontvang(spelerId, b); return; }
        if (b.soort === 'raak' || Number.isInteger(b.sla)) this.items.sloeg(spelerId);   // slaan: niet meer onzichtbaar
      } catch (e) { this.log(`items ontvang: ${e.stack || e.message}`); return; }
    }
    if (id === 'items') return;
    const entry = this.active.get(id);
    if (entry) {
      try { entry.def.server.ontvang?.(entry.ctx, entry.state, spelerId, b); }
      catch (e) { this.log(`ramp ${id} ontvang: ${e.stack || e.message}`); }
      return;
    }
    // Ramp al uit: dan kan het nog over iets gaan dat naloopt (vuur uitslaan na de ramp).
    for (const [sleutel, n] of this.nalopers) {
      try { n.ontvang?.(spelerId, b); }
      catch (e) { this.log(`naloop ${sleutel} ontvang: ${e.stack || e.message}`); }
    }
  }

  tick() {
    if (!this.world) return;
    this.ticks++;
    if (this.active.size || this.nalopers.size) {
      const t0 = performance.now();
      for (const [id, entry] of [...this.active]) {
        entry.ticks++;
        let uit;
        try { uit = entry.def.server.tick?.(entry.ctx, entry.state, entry.ticks / TPS); }
        catch (e) { this.log(`ramp ${id} tick: ${e.stack || e.message}`); uit = 'klaar'; }
        if (uit === 'klaar') this.stop(id);
      }
      for (const [k, n] of [...this.nalopers]) {
        let uit;
        try { uit = n.fn(); } catch (e) { this.log(`naloop ${k} tick: ${e.stack || e.message}`); uit = 'klaar'; }
        if (uit === 'klaar') this.nalopers.delete(k);
      }
      const dt = performance.now() - t0;
      this.tickMs += (dt - this.tickMs) * 0.05;
      if (dt > this.tickMax) this.tickMax = dt;
    }
    if (this.ticks % CONTROLE_ELKE === 0) {
      try { this.stuurBlokken(Buffer.from(maakControleBericht(this.controle()))); }
      catch (e) { this.log(`controle versturen mislukt: ${e.message}`); }
    }
  }

  /** Vingerafdruk van de wereld (alleen opnieuw rekenen als er iets veranderde). */
  controle() {
    if (this.hash.versie !== this.world.versie) this.hash = { versie: this.world.versie, waarde: wereldHash(this.world.blocks) };
    return this.hash.waarde;
  }

  /** Alleen de blokken (type 3) en de controle. Het ingepakte bericht wordt bewaard zolang de wereld niet verandert:
   *  bij het begin van een ronde vragen alle spelers hetzelfde op. */
  blokkenBijLaden(sendBlok) {
    if (!this.world || typeof sendBlok !== 'function') return;
    if (this.alles?.wereld !== this.world || this.alles.versie !== this.world.versie) {
      const kop = Buffer.alloc(BLOK.kop);
      kop.writeUInt8(BLOK.alles, 0);
      this.alles = { wereld: this.world, versie: this.world.versie, buf: Buffer.concat([kop, zlib.gzipSync(maakAllesLijf(this.world), { level: 6 })]) };
    }
    try {
      sendBlok(this.alles.buf);
      sendBlok(Buffer.from(maakControleBericht(this.controle())));
    } catch (e) { this.log(`bijLaden versturen: ${e.message}`); }
  }

  /** Voor wie (opnieuw) binnenkomt met een vers geladen map, of wiens controle niet klopte: alle blokken die al
   *  veranderd zijn (type 3: origineel + veranderingen), de rampen die aan staan en per ramp de huidige toestand,
   *  en meteen een controle. send = JSON, sendBlok = binair. */
  bijLaden(send, sendBlok) {
    if (!this.world) return;
    const stuur = (fn, waarde) => {
      if (typeof fn !== 'function') return;
      try { fn(waarde); } catch (e) { this.log(`bijLaden versturen: ${e.message}`); }
    };
    this.blokkenBijLaden(sendBlok);
    stuur(send, this.lijst());
    for (const [id, entry] of this.active) {
      let b = null;
      try { b = entry.def.server.toestand?.(entry.ctx, entry.state); } catch (e) { this.log(`ramp ${id} toestand: ${e.message}`); }
      if (b) stuur(send, { t: 'ramp', id, b });
    }
    for (const [k, n] of this.nalopers) {
      let b = null;
      try { b = n.toestand?.(); } catch (e) { this.log(`naloop ${k} toestand: ${e.message}`); }
      if (b) stuur(send, { t: 'ramp', id: k, b: { toestand: b } });
    }
  }
}

module.exports = { ServerRampen, laadServerDelen, TPS, CONTROLE_ELKE };
