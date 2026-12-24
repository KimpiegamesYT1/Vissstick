/**
 * Disasters: de ene openbare lobby en het rondeverloop (plan: docs/disasters/plan-multiplayer.md).
 *
 * Los van de WebSocket: de verbindingslaag (server.js) roept join/leave/bericht aan en geeft per speler een `send(obj)`
 * mee. De klok komt van buiten (`tick(nu)`), zodat de test (scripts/disasters/test-lobby.js) de tijd kan versnellen.
 *
 * Fases:  wachten → stemmen → laden → verspreiden → spel → uitslag → stemmen …   (niemand meer verbonden → wachten)
 *
 * Rollen: 'speler' (doet mee aan de volgende/huidige ronde) of 'toeschouwer' (dood, of binnengekomen tijdens het spel).
 *   deelnemer = was er bij de start van het spel; alleen deelnemers kunnen punten krijgen.
 *
 * Speelregels: maximaal cfg.max (20) spelers. Iedereen mag meedoen; zonder login speel je als gast (geen punten).
 *   Ingelogde spelers hebben altijd voorrang: is de lobby vol, dan maakt een gast (of anders een bot) plaats.
 *   Gasten blijven alleen zolang ze iets doen; na cfg.gastInactief seconden zonder bericht gaan ze eruit.
 *
 * Berichten van de browser ({ t, ... }):
 *   stem { map }          tijdens stemmen
 *   geladen { map, ronde? }  de map staat klaar in de browser (idempotent; herhalen na reconnect mag)
 *   nieuweronde          dood, en er leven alleen nog NPC's: meteen opnieuw stemmen (docs/disasters/npcs.md)
 *   npcs { aan }          met NPC's spelen of niet (alleen wie alleen is, of wie ze aanzette; docs/disasters/npcs.md)
 *   ping                  hartslag: de server antwoordt met pong (server.js)
 *   zichtbaar { zichtbaar }  tabblad zichtbaar/op de achtergrond (voor de achtergrond-kick tijdens het spel)
 *   dood { oorzaak }      eigen speler gestorven (de browser rekent de eigen schade uit)
 *   ramp { id, b }        bericht voor het server-deel van een ramp (rampen.js)
 *   herstel {}            de controle van de wereld klopte niet: stuur alles opnieuw (hooguit eens per 3 s)
 *   admin { actie, ... }  alleen de super admin: volgende, timers, punten, toeschouwer, bot+, bot-,
 *                         ramp { id, aan } (ramp starten/stoppen; alleen in verspreiden en spel),
 *                         golven { aan } (automatische golven aan/uit), golf (de volgende golf nu)
 * Berichten naar de browser:
 *   toestand { ... }      na elke verandering (zie snapshot()), met servertijd en versie voor klok/update-controle
 *   pong { servertijd }   antwoord op ping
 *   dood { id, naam, oorzaak }
 *   uitslag { overlevers: [{ id, naam, punten }], deelnemers, puntenAan }
 *   fout { tekst }
 *   golf { nr, van, rampen: [id] }   een nieuwe golf begint (golven.js), vlak voor de rampen zelf
 *   terug { x, y, z }     je positie is afgekeurd (buiten de muur of te snel): de browser zet je hier terug
 *   sluitcode 4006        actieve speler had het tabblad te lang op de achtergrond tijdens een ronde
 *   rampen / ramp / binaire blokken: zie rampen.js (de server rekent de rampen, plan stap 6)
 *
 * Posities (binair, little-endian; plan stap 3). Elke speler heeft een nummer `nr` (1..255, in de toestand), zodat een
 * positie maar 11 bytes kost. x/y/z zijn i16 in 1/64 blok (±511,98, fout ≤ 0,8 cm), yaw is i16 (±32767 = ±π) en pitch
 * is i8 (±127 = ±π/2, fout ±0,7°). De server leest ook nog het oude 18-byte formaat (f32 x/y/z en i16 pitch), zodat
 * een open tabblad met oude javascript na een update geen fout geeft; de nieuwe pagina stuurt het compacte formaat.
 *   browser → server, ±20 per seconde:  u8 1 · u8 vlaggen · i16 x · i16 y · i16 z · i16 yaw · i8 pitch   (11 bytes)
 *   server → browser, elke tick:        u8 1 · u8 aantal · f64 servertijd, dan per speler
 *                                       u8 nr · u8 vlaggen · i16 x · i16 y · i16 z · i16 yaw · i8 pitch  (11 bytes)
 *   x/y/z = de voeten; yaw ∈ [-π, π] geschaald naar ±32767; pitch ∈ [-π/2, π/2] geschaald naar ±127.
 *   Tussen de volledige berichten (elke 0,5 s, en altijd voor een nieuwe of haperende verbinding) gaan verschillen:
 *   u8 5 · u8 aantal · f64 servertijd, dan per speler u8 nr · u8 vlaggen en daarna
 *     vlag 128 (stil): niets (zelfde als de vorige keer) · vlag 64: i8 dx · i8 dy · i8 dz (1/64 blok) · i16 yaw · i8 pitch
 *     · anders: i16 x · i16 y · i16 z · i16 yaw · i8 pitch.
 *   Oud (browser → server, wordt nog gelezen): u8 1 · u8 vlaggen · f32 x · f32 y · f32 z · i16 yaw · i16 pitch (18 bytes).
 *   Vlaggen: 1 sluipen · 2 sprinten · 4 op de grond · 8 toeschouwer (zet de server zelf).
 *   Zichtbaarheid: levende spelers ziet iedereen; toeschouwers zien alleen andere toeschouwers (niet de levenden).
 */

const { ServerRampen } = require('./rampen');
const { Golven, leesSoorten, planGolven, GOLVEN } = require('./golven');
const { gewichtVan } = require('./balans');
const { PotjeMeting } = require('./balans-meting');
const { startNpcs, kiesNamen } = require('./npc');
const { startItems } = require('./items');

const FASES = ['wachten', 'stemmen', 'laden', 'verspreiden', 'spel', 'uitslag'];

const STANDAARD = {
  max: 20,              // spelers tegelijk
  stemmen: 20,          // s
  laden: 20,            // s, langer wachten we niet op trage browsers
  verspreiden: 10,      // s
  spel: 0,              // s, vaste speltijd; 0 = volgens de golven (3 × 50-80 s, zoals Hypixel; zonder golven 180)
  golven: true,         // de server kiest zelf de rampen (golven.js); uit = alleen het testmenu
  golfCfg: {},          // overschrijft GOLVEN uit golven.js (momenten, kansSecundair, eindfase)
  uitslag: 8,           // s
  terugkomen: 10,       // s dat een weggevallen deelnemer zijn plek houdt
  gastInactief: 300,    // s zonder bericht waarna een gast (niet ingelogd) de lobby verlaat
  achtergrond: 10,      // s dat een levende gast tijdens 'spel' op de achtergrond mag staan voordat hij gekickt wordt
  achtergrondLid: 60,   // s voor wie is ingelogd: even in een ander tabblad kijken mag (24 dec 2026, was ook 10)
  npcVraag: true,       // wie alleen is na het stemmen vragen of hij met NPC's wil spelen (docs/disasters/npcs.md)
  naDood: 20,           // s dat het spel nog doorgaat als alleen NPC's nog leven (anders kijk je minuten toe)
  punten: 200,          // per overlever
  minDeelnemers: 2,     // pas vanaf zoveel deelnemers worden punten verdiend
};

const OORZAAK_MAX = 40;
/** Afronden en begrenzen voor de compacte positieberichten (NaN/Infinity worden 0; nooit een RangeError). */
const klim = (v, max) => Number.isFinite(v) ? Math.max(-max, Math.min(max, Math.round(v))) : 0;

// Posities (zie boven). bytes = oud 18-byte formaat (wordt nog gelezen), compact = nieuw 11-byte formaat.
// verschil = berichttype met verschillen; stil/delta = bits in de vlag-byte van zo'n bericht.
const POS = { type: 1, bytes: 18, compact: 11, kop: 10, verschil: 5, stil: 0x80, delta: 0x40 };
const POS_SLEUTEL = 10;                // elke 10 ticks (0,5 s) alles volledig
const POS_SCHAAL = 64;                 // x/y/z in 1/64 blok (past ruim binnen ±512 blok)
const POS_PITCH = 127;                 // pitch i8: ±127 = ±π/2
const VLAG = { sluip: 1, sprint: 2, grond: 4, toeschouwer: 8 };
const POS_FASES = new Set(['verspreiden', 'spel', 'uitslag']);
const MUUR = { rand: 4, boven: 24 };   // onzichtbare muur: de map plus 4 blokken opzij en 24 boven de map
const MAX_STAP = 10;                   // blokken per bericht voor levende spelers in het spel (sprinten ±0,3/tick)
const NPC_FASES = new Set(['stemmen', 'laden', 'verspreiden']);   // alleen dan kunnen er NPC's bij of weg
const RAMP_FASES = new Set(['verspreiden', 'spel']);   // alleen dan tikken rampen (en kunnen ze aan)

/** Leest een positiebericht van de browser (compact of het oude 18-byte formaat); null als het niet klopt. */
function leesPositie(buf) {
  if (!buf || buf[0] !== POS.type) return null;
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let p;
  if (buf.length === POS.compact) {
    p = { vlag: v.getUint8(1) & 7, x: v.getInt16(2, true) / POS_SCHAAL, y: v.getInt16(4, true) / POS_SCHAAL,
      z: v.getInt16(6, true) / POS_SCHAAL, yaw: v.getInt16(8, true), pitch: Math.round(v.getInt8(10) * 32767 / POS_PITCH) };
  } else if (buf.length === POS.bytes) {
    p = { vlag: v.getUint8(1) & 7, x: v.getFloat32(2, true), y: v.getFloat32(6, true), z: v.getFloat32(10, true),
      yaw: v.getInt16(14, true), pitch: v.getInt16(16, true) };
  } else return null;
  return Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z) ? p : null;
}

class Lobby {
  /**
   * @param {object} o
   * @param {{ id, naam, midden: [x,y,z], laad?: () => { header, blocks } }[]} o.maps   beschikbare maps
   *        (zonder laad() heeft de server geen wereld en kunnen er geen rampen aan, zoals in de lobbytest)
   * @param {(id, naam, punten) => void} [o.geefPunten]
   * @param {(id) => boolean} [o.isAdmin]
   * @param {() => number} [o.random]
   * @param {object} [o.instellingen]  overschrijft STANDAARD
   * @param {import('./balans-dienst').BalansDienst} [o.balans]  zelflerende balans (balans.md); zonder = standaardbalans
   * @param {typeof startNpcs} [o.maakNpcs]  waar de NPC's draaien (npc/index.js: een worker; tests geven hun eigen)
   * @param {string} [o.versie]  versie van de Disasters-code (modules/disasters/versie.js), voor het bijwerken van browsers
   */
  constructor({ maps, geefPunten = () => {}, isAdmin = () => false, random = Math.random, instellingen = {}, versie = null, balans = null, maakNpcs = startNpcs, log = () => {} }) {
    if (!maps?.length) throw new Error('Disasters: geen maps');
    this.maps = maps;
    this.geefPunten = geefPunten;
    this.isAdmin = isAdmin;
    this.random = random;
    this.versie = versie;
    this.log = log;
    this.cfg = { ...STANDAARD, ...instellingen };
    this.puntenAan = true;           // testmenu: punten uitzetten tijdens tests
    this.spelers = new Map();        // id -> speler
    this.fase = 'wachten';
    this.eindigt = 0;                // ms (servertijd) waarop de fase afloopt, 0 = geen timer
    this.uitslagBezig = false;       // naarUitslag() is bezig (voorkomt recursie als een einde-haak iemand doodt)
    this.nu = 0;
    this.map = null;                 // gekozen map (object uit maps)
    // Rondenummer: begint bij de opstarttijd, niet bij 0. Na een herstart (update) verbinden open browsers opnieuw; telden
    // we weer vanaf 0, dan kon de nieuwe ronde hetzelfde nummer hebben als de ronde die zo'n browser al geladen had. Die
    // laadde dan niets, meldde nooit 'geladen' en bleef hangen op het laadscherm (en speelde niet mee). 15 dec 2026.
    this.ronde = Date.now();
    this.botTeller = 0;
    // NPC's (docs/disasters/npcs.md): meespelers die de server zelf laat spelen, als je alleen bent en dat wilt.
    this.maakNpcs = maakNpcs;
    this.npcAan = false;             // vult de lobby zich elke ronde met NPC's?
    this.npcDoor = null;             // wie ze aanzette (die mag ze ook weer uitzetten)
    this.npcs = null;                // de verbinding met de worker, zolang er NPC's zijn
    this.npcTeller = 0;
    this.npcRonde = 0;               // de ronde waarvan de NPC's de map geladen hebben
    this.vuil = false;               // toestand veranderd → na de tick naar iedereen sturen
    this.posTeller = 0;              // telt de positierondes (om de zoveel een volledig bericht)
    this.stemVuil = false;           // alleen stemmen veranderd → hooguit 4× per seconde een snapshot (anders bij een stemgolf 20× per seconde ±100 kB/s)
    this.laatsteStuur = 0;           // servertijd van het laatst verstuurde snapshot
    this.rampen = new ServerRampen({
      stuurAlle: obj => { for (const s of this.spelers.values()) if (s.geladen) s.send?.(obj); this.npcKlaar()?.alle(obj); },
      stuurNaar: (id, obj) => { const s = this.spelers.get(id); if (s?.geladen) this.stuurSpeler(s, obj); },
      stuurBlokken: buf => { for (const s of this.spelers.values()) if (s.geladen) s.sendBlok?.(buf); this.npcKlaar()?.blokken(buf); },
      // Levende spelers met positie, voor de rampen (yaw/pitch in radialen, zoals in de browser).
      spelers: () => {
        const uit = [];
        for (const s of this.spelers.values()) {
          if (!s.levend || !s.pos) continue;
          const p = s.pos;
          uit.push({ id: s.id, naam: s.naam, levend: true, pos: { x: p.x, y: p.y, z: p.z, yaw: p.yaw / 32767 * Math.PI,
            pitch: p.pitch / 32767 * Math.PI / 2, grond: !!(p.vlag & VLAG.grond), sluip: !!(p.vlag & VLAG.sluip) } });
          if (!s.verbonden && !s.bot) uit[uit.length - 1].weg = true;   // even weggevallen (Aan de ketting laat zo iemand los)
        }
        return uit;
      },
      // PvP-rampen: dezelfde dood als het 'dood'-bericht van de browser, en teleporteren met een 'terug'-bericht
      // zodat de anti-cheat de sprong niet terugdraait (zie Lobby.dood en Lobby.teleporteer).
      dood: (id, oorzaak) => { const s = this.spelers.get(id); return s ? this.dood(s, oorzaak) : false; },
      teleporteer: (id, x, y, z) => this.teleporteer(id, x, y, z),
      opWissel: (id, aan) => this.meting?.ramp(id, aan, this.nu),
      random, log,
    });
    this.soorten = leesSoorten(this.rampen.ids());
    this.golven = null;              // Golven van het huidige spel
    this.balans = balans;
    this.balansPlan = null;          // plan van dit potje (bevroren), null = standaard
    this.meting = null;              // PotjeMeting tijdens het spel (alleen met balans)
    this.beheerd = false;            // de beheerder greep deze ronde in: niet van leren
    this.metBalans(b => b.koppel(this.soorten));
  }

  /** Iets met de zelflerende balans doen; een fout daar mag het spel nooit storen. */
  metBalans(fn) {
    if (!this.balans) return null;
    try { return fn(this.balans); } catch (e) { this.log(`balans: ${e.message}`); return null; }
  }

  /** De meting van dit potje afronden en doorgeven (opslaan en leren doet de balans later, buiten de tick). */
  meetKlaar(afgebroken = false) {
    const m = this.meting;
    this.meting = null;
    if (m) this.metBalans(b => b.klaar(m.resultaat(this.nu, afgebroken)));
  }

  /** Alles wat de rampen al deden naar één speler die net (opnieuw) geladen heeft. */
  rampenBijLaden(s) {
    if (s.send) this.rampen.bijLaden(s.send, buf => s.sendBlok?.(buf));
  }

  // ---------- Verbindingen ----------

  /** Een speler verbindt. Geeft false als de lobby vol is en er niemand weg kan.
   *  Een ingelogde speler krijgt voorrang: dan maakt een gast (of anders een bot) plaats. */
  // sluit(reden, code): sluit deze verbinding (als dezelfde speler elders opnieuw verbindt).
  join(user, send, nu = this.nu, sluit = null) {
    this.nu = nu;
    const oud = this.spelers.get(user.id);
    if (oud) {
      // Terugkomen (of een tweede tabblad): de nieuwe verbinding neemt het over, de toestand blijft.
      if (oud.send && oud.sluit) oud.sluit('elders', 4000);
      oud.send = send; oud.sluit = sluit; oud.verbonden = true; oud.wegSinds = 0; oud.laatstActief = nu;
      oud.zichtbaar = true; oud.verborgenSinds = 0;
      oud.posVol = true; oud.blokAchter = false;
      if (!oud.bot) this.mensErbij(oud);
      Object.assign(oud, { naam: user.username, avatar: user.avatar || null, skin: user.skin || null });
      this.vuil = true;
      // Teruggekomen met de wereld nog in de browser: de gemiste blokken en rampen. (Herladen: dat komt bij 'geladen'.)
      // (Pas bij de volgende tick: de verbindingslaag zet sendBlok na join.)
      if (oud.geladen && this.map) oud.inhalen = true;
      return oud;
    }
    if (this.spelers.size >= this.cfg.max && !this.maakPlaats(user)) return null;
    const s = {
      id: user.id, nr: this.vrijNummer(), pos: null, naam: user.username, avatar: user.avatar || null, skin: user.skin || null, bot: !!user.bot, npc: !!user.npc, gast: !!user.gast,
      send, sluit, verbonden: true, wegSinds: 0, laatstActief: nu, zichtbaar: true, verborgenSinds: 0,
      // Bots hoeven niets te laden; tijdens het verspreiden staan ze meteen op het spawnpunt.
      rol: 'speler', levend: !!user.bot && this.fase === 'verspreiden', deelnemer: false, geladen: !!user.bot, stem: null,
    };
    // Tijdens het spel binnenkomen = toeschouwer tot de volgende ronde.
    if (this.fase === 'spel') s.rol = 'toeschouwer';
    this.spelers.set(s.id, s);
    if (!s.npc) this.log(`${s.naam} kwam binnen (${this.fase})`);
    if (!s.bot) this.mensErbij(s);
    if (this.fase === 'wachten') this.naarStemmen();
    this.vuil = true;
    return s;
  }

  /** Maakt plaats in een volle lobby. Ingelogde spelers gaan voor een gast; iedereen gaat voor een bot.
   *  Van de gasten gaat diegene weg die het langst niets deed (of al niet meer verbonden is).
   *  Geeft false als er niemand weg kan. */
  maakPlaats(user) {
    if (user.bot) return false;
    const gasten = [...this.spelers.values()].filter(s => s.gast);
    if (!user.gast && gasten.length) {
      // Eerst iemand die al weg is, dan een toeschouwer, dan de gast die het langst niets deed.
      gasten.sort((a, b) => (a.verbonden - b.verbonden) || (a.levend - b.levend) || (a.laatstActief - b.laatstActief));
      this.verwijder(gasten[0], 4003, 'plaats gemaakt voor een ingelogde speler');
      return true;
    }
    const bots = [...this.spelers.values()].filter(s => s.bot), bot = bots.find(s => !s.levend) || bots[0];   // liefst een die al dood is
    if (bot?.npc) { this.spelers.delete(bot.id); return true; }   // de rest gaat zo ook weg (mensErbij)
    if (bot) { this.verwijder(bot, 4003, 'plaats gemaakt voor een speler'); return true; }
    return false;
  }

  /** Haalt een speler uit de lobby en sluit de verbinding. In het spel telt het als dood, zodat de ronde goed afloopt. */
  verwijder(s, code, reden) {
    if (this.spelers.get(s.id) !== s) return;
    if (this.fase === 'spel' && s.deelnemer && s.levend) this.dood(s, reden);
    try { s.sluit?.(reden, code); } catch { /* verbinding was al weg */ }
    s.verbonden = false; s.send = null; s.sendBin = null; s.sendBlok = null;
    this.spelers.delete(s.id);
    this.log(`${s.naam} verwijderd (${reden})`);
    this.vuil = true;
    if (this.fase === 'stemmen') this.iedereenGestemd();
    // Wie als laatste nog aan het laden was, houdt de fase anders onnodig tot de timer wacht.
    if (this.fase === 'laden') this.controleerGeladen();
  }

  /** Kleinste vrije spelernummer (1..255) voor de binaire posities. */
  vrijNummer() {
    const bezet = new Set([...this.spelers.values()].map(s => s.nr));
    let nr = 1;
    while (bezet.has(nr)) nr++;
    return nr;
  }

  /** Verbinding weg. Deelnemers die nog leven houden hun plek even vast (terugkomen).
   *  send: de send van die verbinding; is de speler intussen opnieuw verbonden, dan gebeurt er niets. */
  leave(id, nu = this.nu, send = undefined) {
    this.nu = nu;
    const s = this.spelers.get(id);
    if (!s || (send !== undefined && s.send !== send)) return;
    s.verbonden = false; s.send = null; s.sendBin = null; s.sendBlok = null;
    if (this.fase === 'spel' && s.deelnemer && s.levend) s.wegSinds = nu;
    else this.spelers.delete(id);
    this.log(`${s.naam} ging weg`);
    this.vuil = true;
    if (this.fase === 'stemmen') this.iedereenGestemd();
    // De laatste trage lader weg? Dan hoeft de fase niet op de timer te wachten.
    if (this.fase === 'laden') this.controleerGeladen();
    this.controleerLeeg();
  }

  controleerLeeg() {
    for (const s of this.spelers.values()) if (s.verbonden && !s.bot) return;
    // Niemand (behalve bots) meer verbonden: alles stil.
    this.meetKlaar(true);
    this.spelers.clear();
    this.fase = 'wachten'; this.eindigt = 0; this.map = null;
    this.golven = null; this.eindfaseAan = false; this.speltijd = 0; this.deelnemers = 0;
    this.puntenRonde = false; this.stemSneller = false;
    this.npcAan = false; this.npcDoor = null; this.stopNpcs();
    this.rampen.nieuweWereld(null);
    this.vuil = true;
  }

  // ---------- NPC's (docs/disasters/npcs.md) ----------

  /** De echte spelers die nu verbonden zijn. */
  mensen() { return [...this.spelers.values()].filter(s => s.verbonden && !s.bot); }

  /** Mag deze speler over de NPC's beslissen? Alleen wie alleen is, of wie ze zelf aanzette. */
  magNpcs(s) { return !s.bot && s.verbonden && (this.npcDoor === s.id || this.mensen().length === 1); }

  /** Antwoord op "Wil je met NPC's spelen?". Ja: de hele lobby vol, elke ronde opnieuw. Nee: weer weg. */
  zetNpcs(s, aan) {
    if (!this.magNpcs(s) || !NPC_FASES.has(this.fase)) return;
    s.npcAntwoord = true;
    this.vuil = true;
    if (aan === this.npcAan) { this.controleerGeladen(); return; }
    this.npcAan = aan;
    this.npcDoor = aan ? s.id : null;
    if (aan) this.vulNpcs();
    else {
      for (const b of [...this.spelers.values()]) if (b.npc) this.spelers.delete(b.id);
      this.stopNpcs();
    }
    this.log(`NPC's ${aan ? 'aan' : 'uit'} (${s.naam})`);
    this.controleerGeladen();
  }

  /** De vraag "Wil je met NPC's spelen?" komt pas als de map gekozen is: tijdens het stemmen kunnen er nog mensen bij komen. */
  vraagNpcs(s) { return this.cfg.npcVraag && this.fase === 'laden' && !this.npcAan && !s.npcAntwoord && s.rol === 'speler' && this.magNpcs(s); }

  /** Dood en alleen nog NPC's over: dan hoef je niet te blijven kijken. */
  magNieuweRonde(s) { return this.fase === 'spel' && !!this.npcs && !s.bot && s.verbonden && ![...this.spelers.values()].some(x => x.levend && !x.bot); }

  vulNpcs() {
    if (!this.npcAan || !this.map || !NPC_FASES.has(this.fase)) return;
    const namen = kiesNamen(this.cfg.max - this.spelers.size, new Set([...this.spelers.values()].map(s => s.naam)), Math.random);
    for (const naam of namen) this.join({ id: `npc-${++this.botTeller}`, username: naam, bot: true, npc: true }, null);
    if (!this.npcs && namen.length) {
      this.npcRonde = 0;
      const npcs = this.npcs = this.maakNpcs({
        klaar: ronde => {
          if (this.npcs !== npcs || ronde !== this.ronde || !this.map) return;
          this.npcRonde = ronde;
          this.controleerGeladen();
          this.rampen.bijLaden(m => npcs.alle(m), buf => npcs.blokken(buf));
        },
        positie: (id, buf) => { if (this.npcs === npcs && this.spelers.get(id)?.npc) this.positie(id, buf); },
        bericht: (id, m) => { if (this.npcs === npcs && this.spelers.get(id)?.npc) this.bericht(id, m); },
        herstel: () => { if (this.npcKlaar() === npcs) this.rampen.blokkenBijLaden(buf => npcs.blokken(buf)); },
        fout: () => {   // de worker is stuk: zonder NPC's verder (deze ronde vallen ze weg)
          if (this.npcs !== npcs) return;
          this.npcs = null; this.npcAan = false; this.npcDoor = null;
          for (const b of [...this.spelers.values()]) if (b.npc) this.verwijder(b, 0, 'NPC\'s gestopt');
          if (this.fase === 'spel' && !this.levenden()) this.naarUitslag();
          this.controleerGeladen();
        },
      }, { log: this.log });
    }
    this.vuil = true;
  }

  /** NPC's zijn er voor wie alleen is. Komt er een mens bij, dan gaan ze er meteen uit; wie later weer alleen is krijgt de
   *  vraag gewoon opnieuw. Tijdens het spel is de ronde dan snel klaar, zodat de nieuwe speler niet hoeft te wachten. */
  mensErbij(s) {
    if (this.mensen().length < 2) return;
    for (const x of this.spelers.values()) x.npcAntwoord = false;
    if (!this.npcAan) return;
    this.npcAan = false; this.npcDoor = null;
    let n = 0;
    for (const b of [...this.spelers.values()]) if (b.npc) { this.spelers.delete(b.id); n++; }
    this.stopNpcs();
    this.log(`NPC's uit: ${s.naam} speelt mee`);
    this.vuil = true;
    if (!n) return;
    this.stuurAlle({ t: 'npcsweg', naam: s.naam, nieuw: this.fase === 'spel' });
    if (this.fase === 'laden') this.controleerGeladen();
    if (this.fase !== 'spel') return;
    this.deelnemers = [...this.spelers.values()].filter(x => x.deelnemer).length;
    if (!this.levenden()) this.naarUitslag();
    else this.eindigt = Math.min(this.eindigt, this.nu + this.cfg.naDood * 1000);
  }

  stopNpcs() { const n = this.npcs; this.npcs = null; this.npcRonde = 0; n?.stop(); }

  /** De verbinding met de NPC's als die de wereld van deze ronde hebben, anders null. */
  npcKlaar() { return this.npcs && this.npcRonde === this.ronde ? this.npcs : null; }

  /** Een bericht voor één speler: naar zijn browser, of naar de NPC. */
  stuurSpeler(s, obj) { if (s.npc) this.npcKlaar()?.naar(s.id, obj); else s.send?.(obj); }

  /** Wat de NPC's van de lobby moeten weten (na elke verandering). */
  standNpcs() {
    if (!this.npcs) return;
    let n = 0;
    const spelers = [];
    for (const s of this.spelers.values()) { if (s.npc) n++; spelers.push({ id: s.id, naam: s.naam, npc: s.npc, levend: s.levend }); }
    if (!n) { this.stopNpcs(); return; }
    this.npcs.stand({ fase: this.fase, ronde: this.ronde, spelers, map: this.map && this.fase !== 'stemmen' ? { id: this.map.id, midden: this.map.midden } : null });
  }

  // ---------- Berichten ----------

  bericht(id, m, nu = this.nu) {
    this.nu = nu;
    const s = this.spelers.get(id);
    if (!s || !m || typeof m.t !== 'string') return;
    s.laatstActief = nu;
    switch (m.t) {
      case 'stem':
        if (this.fase === 'stemmen' && this.maps.some(k => k.id === m.map)) {
          if (s.stem !== m.map) { s.stem = m.map; this.stemVuil = true; }
          this.iedereenGestemd();   // zet zelf vuil=true als iedereen gestemd heeft (klok gaat dan 2× zo snel)
        }
        break;
      case 'geladen': {
        if (!this.map || m.map !== this.map.id) break;
        // Een oude ronde (bijv. traag laden terwijl de volgende ronde al begon) mag nooit als 'geladen' voor de
        // nieuwe ronde tellen. Zonder ronde (oudere client/tests) blijft het op de mapnaam.
        if (m.ronde != null && m.ronde !== this.ronde) break;
        const nieuw = !s.geladen;
        if (nieuw) {
          s.geladen = true; this.vuil = true;
          // Laat klaar met laden tijdens het verspreiden: alsnog op het spawnpunt.
          if (this.fase === 'verspreiden' && s.rol === 'speler') s.levend = true;
        }
        // Idempotent: ook bij een herhaling (bijv. pagina herladen tijdens de ronde, of netwerk-retry) sturen we de
        // rampen en alle blokken opnieuw; de browser zet daar zijn wereld weer gelijk aan de server. Begrens het
        // opnieuw opsturen (gzip van de hele veranderlijst) tot 5 keer per seconde per speler tegen misbruik.
        if (nu - (s.allesVenster || 0) >= 1000 || nieuw) { s.allesVenster = nu; s.allesAantal = 0; }
        if ((s.allesAantal || 0) < 5) { s.allesAantal = (s.allesAantal || 0) + 1; this.rampenBijLaden(s); }
        if (this.fase === 'laden') this.controleerGeladen();
        break;
      }
      case 'zichtbaar':
        if (typeof m.zichtbaar === 'boolean') {
          s.zichtbaar = m.zichtbaar;
          if (m.zichtbaar) s.verborgenSinds = 0;
        }
        break;
      case 'nieuweronde':
        if (this.magNieuweRonde(s)) { this.log(`nieuwe ronde (${s.naam})`); this.naarUitslag(); if (this.fase === 'uitslag') this.naarStemmen(); }
        break;
      case 'npcs':
        if (typeof m.aan === 'boolean') this.zetNpcs(s, m.aan);
        break;
      case 'dood':
        this.dood(s, typeof m.oorzaak === 'string' ? m.oorzaak.slice(0, OORZAAK_MAX) : 'onbekend');
        break;
      case 'ramp':
        if (s.geladen && RAMP_FASES.has(this.fase) && typeof m.id === 'string') this.rampen.ontvang(s.id, m.id, m.b);
        break;
      case 'herstel':
        if (s.geladen && this.map && !(nu < (s.herstelNa || 0))) {
          s.herstelNa = nu + 3000;
          this.log(`${s.naam}: wereld klopte niet, alles opnieuw gestuurd`);
          this.rampenBijLaden(s);
        }
        break;
      case 'admin': {
        let mag = false;
        try { mag = this.isAdmin(id); } catch (e) { this.log(`isAdmin faalde: ${e.message}`); }
        if (mag) this.admin(s, m);
        else s.send?.({ t: 'fout', tekst: 'Alleen voor de beheerder.' });
        break;
      }
    }
  }

  /** Binaire positie van een speler (zie boven). Buiten de muur of te snel: terugzetten. */
  positie(id, buf, nu = this.nu) {
    this.nu = nu;
    const s = this.spelers.get(id);
    if (!s) return;
    s.laatstActief = nu;
    if (!s.geladen || !this.map || !POS_FASES.has(this.fase)) return;
    const p = leesPositie(buf);
    if (!p) return;
    const [sx, sy, sz] = this.map.size || [1e4, 1e4, 1e4];
    const r = MUUR.rand;
    const c = { x: Math.min(sx + r, Math.max(-r, p.x)), y: Math.min(sy + MUUR.boven, Math.max(-64, p.y)), z: Math.min(sz + r, Math.max(-r, p.z)) };
    let terug = c.x !== p.x || c.y !== p.y || c.z !== p.z ? c : null;
    // Levend in het spel: niet teleporteren (in het verspreiden mag het wel: respawnen op het midden).
    if (!terug && s.levend && this.fase === 'spel' && s.pos && Math.hypot(p.x - s.pos.x, p.y - s.pos.y, p.z - s.pos.z) > MAX_STAP) {
      terug = { x: s.pos.x, y: s.pos.y, z: s.pos.z };
    }
    if (terug) {
      if (!s.terugTot || nu >= s.terugTot) { s.terugTot = nu + 250; this.stuurSpeler(s, { t: 'terug', ...terug }); }
      if (!s.pos) s.pos = { ...p, ...terug };
      else Object.assign(s.pos, terug);
      return;
    }
    s.terugTot = 0;
    s.pos = p;
  }

  /** Posities naar iedereen (elke tick, alleen in verspreiden/spel/uitslag). Twee varianten: levenden zien alleen
   *  levenden; toeschouwers zien iedereen. */
  stuurPosities() {
    if (!POS_FASES.has(this.fase)) return;
    const met = [];
    for (const s of this.spelers.values()) {
      if (s.pos && s.verbonden) met.push(s);
      else s.vast = null;   // niet meegestuurd: de volgende keer weer volledig
    }
    if (!met.length) return;
    // Wat er nu per speler verstuurd wordt, naast wat de vorige keer verstuurd is (voor de verschillen).
    for (const s of met) {
      const p = s.pos, oud = s.vast;
      const q = { levend: s.levend, vlag: p.vlag | (s.levend ? 0 : VLAG.toeschouwer),
        x: klim(p.x * POS_SCHAAL, 32767), y: klim(p.y * POS_SCHAAL, 32767), z: klim(p.z * POS_SCHAAL, 32767),
        yaw: klim(p.yaw, 32767), pitch: klim(p.pitch * POS_PITCH / 32767, POS_PITCH) };
      s.vast = q;
      s.stap = null;
      // Wisselde de speler van levend naar toeschouwer (of andersom), dan zien andere ontvangers hem: volledig.
      if (!oud || oud.levend !== q.levend) continue;
      const dx = q.x - oud.x, dy = q.y - oud.y, dz = q.z - oud.z;
      if (!dx && !dy && !dz && q.yaw === oud.yaw && q.pitch === oud.pitch && q.vlag === oud.vlag) s.stap = 'stil';
      else if (Math.abs(dx) <= 127 && Math.abs(dy) <= 127 && Math.abs(dz) <= 127) s.stap = [dx, dy, dz];
    }
    const heel = this.posTeller++ % POS_SLEUTEL === 0;
    const maak = (lijst, sleutel) => {
      let lengte = POS.kop;
      for (const s of lijst) lengte += sleutel || !s.stap ? POS.compact : s.stap === 'stil' ? 2 : 8;
      const buf = Buffer.alloc(lengte);
      buf.writeUInt8(sleutel ? POS.type : POS.verschil, 0); buf.writeUInt8(lijst.length, 1); buf.writeDoubleLE(this.nu, 2);
      let o = POS.kop;
      for (const s of lijst) {
        const q = s.vast, stap = sleutel ? null : s.stap;
        buf.writeUInt8(s.nr, o++);
        if (stap === 'stil') { buf.writeUInt8(q.vlag | POS.stil, o++); continue; }
        buf.writeUInt8(q.vlag | (stap ? POS.delta : 0), o++);
        if (stap) { for (const d of stap) buf.writeInt8(d, o++); }
        else { buf.writeInt16LE(q.x, o); buf.writeInt16LE(q.y, o + 2); buf.writeInt16LE(q.z, o + 4); o += 6; }
        buf.writeInt16LE(q.yaw, o); buf.writeInt8(q.pitch, o + 2); o += 3;
      }
      return buf;
    };
    const levenden = met.filter(s => s.levend);
    // Zijn er geen toeschouwers, dan is de lijst voor kijkers precies dezelfde: geen tweede buffer maken.
    const zelfde = levenden.length === met.length;
    const bufs = [];   // [levend/heel, levend/verschil, kijker/heel, kijker/verschil], pas maken als iemand hem nodig heeft
    for (const s of this.spelers.values()) {
      if (!s.sendBin) continue;
      const lijst = s.levend || zelfde ? levenden : met;
      if (!lijst.length) continue;
      // Volledig: periodiek, voor een nieuwe of haperende verbinding, en als je van kijkgroep wisselt.
      const sleutel = heel || s.posVol !== false || s.posGroep !== s.levend;
      const i = (lijst === met ? 2 : 0) + (sleutel ? 0 : 1);
      const gelukt = s.sendBin(bufs[i] ||= maak(lijst, sleutel)) !== false;
      s.posVol = !gelukt;   // overgeslagen (volle buffer): dan klopt zijn beginpunt niet meer
      s.posGroep = s.levend;
    }
  }

  /** Speler verplaatsen (PvP-rampen: Wisselen, Hete aardappel). Alleen levend in het spel. De serverpositie gaat
   *  meteen mee en de browser krijgt { t: 'terug' }, zodat de anti-cheat (MAX_STAP) de sprong niet terugdraait.
   *  Geeft true als het gelukt is. */
  teleporteer(id, x, y, z) {
    const s = this.spelers.get(id);
    if (this.fase !== 'spel' || !s || !s.levend) return false;
    if (![x, y, z].every(Number.isFinite)) return false;
    if (s.pos) Object.assign(s.pos, { x, y, z });
    else s.pos = { x, y, z, yaw: 0, pitch: 0, vlag: 0 };
    s.terugTot = this.nu + 250;   // de eerstvolgende 'te snel'-controle niet meteen opnieuw sturen
    this.stuurSpeler(s, { t: 'terug', x, y, z });
    return true;
  }

  dood(s, oorzaak) {
    if (this.fase !== 'spel' || !s.levend) return false;   // buiten het spel (verspreiden) respawnt de browser zelf
    s.levend = false; s.rol = 'toeschouwer';
    if (!s.bot) this.meting?.dood(oorzaak, s.wegSinds || this.nu);
    this.stuurAlle({ t: 'dood', id: s.id, naam: s.naam,
      oorzaak: typeof oorzaak === 'string' && oorzaak ? oorzaak.slice(0, OORZAAK_MAX) : 'onbekend' });
    if (s.npc) s.pos = null;   // een dode NPC kijkt niet mee: geen zwevend hoofd voor de toeschouwers
    this.vuil = true;
    if (!this.levenden()) this.naarUitslag();
    else if (this.npcs && !s.bot && ![...this.spelers.values()].some(x => x.levend && !x.bot)) this.eindigt = Math.min(this.eindigt, this.nu + this.cfg.naDood * 1000);
    return true;
  }

  levenden() { let n = 0; for (const s of this.spelers.values()) if (s.levend) n++; return n; }

  /** Zijn er minstens twee echte spelers die nu meedoen? Voor de PvP-rampen: alleen spelen moet ook leuk zijn.
   *  Bots en weggevallen spelers tellen niet mee (die houden hooguit hun plek even vast); NPC's wel, die vechten echt mee. */
  pvpMogelijk() { return this.pvpSpelers() >= 2; }

  /** Hoeveel echte spelers doen nu mee (voor de minimums per PvP-ramp, golven.js PVP_MIN)? */
  pvpSpelers() {
    let n = 0;
    for (const s of this.spelers.values()) {
      // Net als de PvP-rampen zelf: levend, verbonden en met een positie (zonder positie kan niemand mikken).
      if ((s.bot && !s.npc) || !s.deelnemer || !s.levend || !s.verbonden || !s.pos) continue;
      n++;
    }
    return n;
  }

  // ---------- Testmenu ----------

  admin(s, m) {
    const c = this.cfg;
    if (RAMP_FASES.has(this.fase) && m.actie !== 'punten') { this.beheerd = true; if (this.meting) this.meting.beheerd = true; }
    switch (m.actie) {
      case 'volgende': this.volgendeFase(); break;
      case 'timers':
        for (const k of ['stemmen', 'laden', 'verspreiden', 'spel', 'uitslag']) {
          const v = Number(m[k]);
          if (Number.isFinite(v) && v >= 1 && v <= 3600) c[k] = v;
        }
        break;
      case 'punten': this.puntenAan = !!m.aan; break;
      case 'toeschouwer': {
        const d = this.spelers.get(String(m.id));
        if (d) { if (this.fase === 'spel') this.dood(d, 'beheerder'); else { d.rol = 'toeschouwer'; d.levend = false; } }
        break;
      }
      case 'bot+': {
        const n = Math.max(1, Math.min(19, Number(m.aantal) || 1));
        for (let i = 0; i < n && this.spelers.size < c.max; i++) {
          const nr = ++this.botTeller;
          this.join({ id: `bot-${nr}`, username: `Bot ${nr}`, bot: true }, null);
        }
        break;
      }
      case 'ramp': {
        if (!RAMP_FASES.has(this.fase)) { s.send?.({ t: 'fout', tekst: 'Rampen alleen tijdens het verspreiden en het spel.' }); return; }
        const id = String(m.id);
        if (m.aan) { if (!this.rampen.start(id)) s.send?.({ t: 'fout', tekst: `Ramp ${id} kan niet (geen wereld of onbekend).` }); }
        else this.rampen.stop(id);
        return;
      }
      case 'golven':
        c.golven = !!m.aan;
        // De golven van deze ronde blijven staan als ze uit gaan (alleen gepauzeerd): zo weet de volgende golf nog
        // welke tijdelijke rampen hij moet stoppen als de beheerder ze later weer aanzet.
        if (c.golven && this.fase === 'spel' && !this.golven) this.startGolven();
        break;
      case 'golf':
        if (this.fase === 'spel' && this.golven && c.golven) this.golven.nuVolgende(this.nu);
        else s.send?.({ t: 'fout', tekst: 'Golven alleen tijdens het spel, met automatische golven aan.' });
        break;
      case 'bot-':
        for (const b of [...this.spelers.values()]) if (b.bot) this.spelers.delete(b.id);
        if (this.fase === 'spel' && !this.levenden()) this.naarUitslag();
        break;
      default: return;
    }
    this.vuil = true;
  }

  volgendeFase() {
    switch (this.fase) {
      case 'stemmen': this.naarLaden(); break;
      case 'laden': this.naarVerspreiden(); break;
      case 'verspreiden': this.naarSpel(); break;
      case 'spel': this.naarUitslag(); break;
      case 'uitslag': this.naarStemmen(); break;
    }
  }

  // ---------- Fases ----------

  zetTimer(s) { this.eindigt = s ? this.nu + s * 1000 : 0; }

  naarStemmen() {
    this.fase = 'stemmen'; this.zetTimer(this.cfg.stemmen); this.map = null; this.stemSneller = false;
    this.golven = null; this.eindfaseAan = false; this.speltijd = 0; this.deelnemers = 0; this.puntenRonde = false;
    this.rampen.nieuweWereld(null);
    for (const s of this.spelers.values()) {
      s.rol = 'speler'; s.levend = false; s.deelnemer = false; s.geladen = false; s.stem = null; s.pos = null;
      s.herstelNa = 0; s.terugTot = 0; s.wegSinds = 0; s.inhalen = false; s.verborgenSinds = 0;
      if (s.npc) this.spelers.delete(s.id);   // tijdens het stemmen staan er alleen mensen; na het stemmen komen er nieuwe
    }
    this.vuil = true;
  }

  // Heeft iedereen (verbonden, geen bot) gestemd? Dan gaat de rest van de stemtijd 2× zo snel (15 dec 2026): de echte
  // eindtijd komt op de helft van de rest, en de toestand krijgt `tempo: 2` mee, zodat de browser de klok zichtbaar 2×
  // zo snel laat aftellen (net.resterend) in plaats van dat hij een stuk overslaat.
  iedereenGestemd() {
    if (this.stemSneller || !this.eindigt) return;
    let n = 0;
    for (const s of this.spelers.values()) if (s.verbonden && !s.bot) { if (!s.stem) return; n++; }
    if (!n) return;
    this.stemSneller = true;
    this.eindigt = this.nu + Math.max(0, this.eindigt - this.nu) / 2;
    this.vuil = true;
  }

  naarLaden() {
    // Meeste stemmen wint; gelijk of niemand gestemd: willekeurig uit de besten.
    const tel = new Map(this.maps.map(k => [k.id, 0]));
    for (const s of this.spelers.values()) if (s.stem && tel.has(s.stem)) tel.set(s.stem, tel.get(s.stem) + 1);
    const hoogst = Math.max(...tel.values());
    const besten = this.maps.filter(k => tel.get(k.id) === hoogst);
    this.map = besten[Math.floor(this.random() * besten.length)];
    this.ronde++;
    this.beheerd = false;
    this.metBalans(b => b.ververs());
    try { this.rampen.nieuweWereld(this.map.laad?.() || null); }
    catch (e) { this.log(`map ${this.map.id} laden op de server mislukt: ${e.message}`); this.rampen.nieuweWereld(null); }
    this.fase = 'laden'; this.zetTimer(this.cfg.laden);
    for (const s of this.spelers.values()) s.geladen = !!s.bot;   // bots "laden" meteen
    this.vulNpcs();
    this.log(`ronde ${this.ronde}: map ${this.map.id}`);
    this.vuil = true;
    this.controleerGeladen();
  }

  controleerGeladen() {
    if (this.fase !== 'laden') return;
    for (const s of this.spelers.values()) if (s.rol === 'speler' && s.verbonden && !s.geladen) return;
    // Wachten op het antwoord over de NPC's, en tot die de map hebben; hooguit tot de laadtijd om is.
    for (const s of this.spelers.values()) if (this.vraagNpcs(s)) return;
    if (this.npcs && this.npcRonde !== this.ronde) return;
    this.naarVerspreiden();
  }

  naarVerspreiden() {
    // Wie geladen is staat op het centrale spawnpunt; wie nog laadt komt erbij zodra hij klaar is.
    this.fase = 'verspreiden'; this.zetTimer(this.cfg.verspreiden);
    for (const s of this.spelers.values()) { s.levend = s.rol === 'speler' && s.geladen; s.pos = null; }
    this.vuil = true;
  }

  naarSpel() {
    // Speltijd: met golven en zonder vaste tijd bepalen de golven hoe lang het spel duurt (planGolven).
    this.plan = this.cfg.golven && !this.cfg.spel ? planGolven(this.random, { ...GOLVEN, ...this.cfg.golfCfg }) : null;
    this.speltijd = this.plan ? this.plan.speltijd : (this.cfg.spel || 180);
    this.fase = 'spel'; this.zetTimer(this.speltijd); this.spelBegon = this.nu;
    let n = 0, telt = 0;
    for (const s of this.spelers.values()) {
      // Alleen wie de map heeft en speler is doet mee; de rest kijkt toe.
      if (s.rol === 'speler' && s.geladen && s.verbonden) { s.deelnemer = true; s.levend = true; n++; if (!s.gast && !s.bot) telt++; }
      else { s.rol = 'toeschouwer'; s.levend = false; s.deelnemer = false; }
    }
    this.deelnemers = n;
    // Gasten en bots tellen niet mee voor het minimum (zie server.js).
    this.puntenRonde = this.puntenAan && telt >= this.cfg.minDeelnemers;
    this.log(`spel gestart met ${n} deelnemers (punten ${this.puntenRonde ? 'aan' : 'uit'})`);
    this.vuil = true;
    if (!n) { this.naarUitslag(); return; }
    this.golven = null; this.eindfaseAan = false;
    this.startMeting();
    this.beginItems();
    if (this.cfg.golven) {
      try { this.startGolven(); }
      catch (e) { this.log(`golven starten mislukt: ${e.message}`); this.golven = null; }
    }
  }

  /** Het balansplan van dit potje vastzetten (verandert daarna niet meer) en beginnen met meten. */
  startMeting() {
    this.meting = null;
    this.balansPlan = this.metBalans(b => b.plan());
    this.rampen.intensiteit = this.balansPlan?.intensiteit || {};
    this.metBalans(() => {
      let echt = 0, bots = 0;
      for (const s of this.spelers.values()) if (s.deelnemer) { if (s.bot) bots++; else echt++; }
      if (echt) this.meting = new PotjeMeting({ nu: this.nu, map: this.map.id, deelnemers: echt, bots, soorten: this.soorten, plan: this.balansPlan,
        beheerd: this.beheerd || this.rampen.active.size > 0, normaal: !!this.plan && !Object.keys(this.cfg.golfCfg).length });
    });
  }

  /** Items van dit spel (docs/disasters/items.md). Eigen toeval, zodat ze de keuze van de rampen niet verschuiven. */
  beginItems() {
    try {
      const items = startItems(this.rampen, { random: Math.random, opGebruik: (soort, n) => this.meting?.item(soort, n) });
      if (items) this.meting?.metItems(items.meting());
    } catch (e) { this.log(`items starten mislukt: ${e.message}`); }
  }

  startGolven() {
    // De speltijd loopt al (de beheerder kan de golven halverwege aanzetten): golven en eindfase volgen de echte klok.
    const uit = new Set(this.rampen.world?.header?.rampenUit || []);   // per map uit te zetten (zoals Hypixel)
    const balansPlan = this.balansPlan;
    this.golven = new Golven({
      rampen: this.rampen, soorten: this.soorten, speltijd: (this.eindigt - this.spelBegon) / 1000, cfg: this.cfg.golfCfg, random: this.random,
      uit: id => uit.has(id),
      // Alleen spelen: geen PvP-rampen (die vragen om een tweede speler). Per golf gekeken, want spelers kunnen
      // tussendoor weggaan of bijkomen.
      pvp: () => this.pvpSpelers(),
      plan: this.plan,
      gewicht: balansPlan ? (id, erbij) => gewichtVan(balansPlan, id, erbij) : null,
      log: this.log,
      opGolf: (nr, van, ids) => { this.meting?.opGolf(nr, ids); this.stuurAlle({ t: 'golf', nr, van, rampen: ids }); this.vuil = true; },
      opEindfase: s => { this.eindfaseAan = true; this.stuurAlle({ t: 'eindfase', s }); this.vuil = true; },
    });
    this.golven.start(this.spelBegon);
  }

  naarUitslag() {
    if (this.fase === 'uitslag' || this.uitslagBezig) return;
    this.uitslagBezig = true;
    try {
      // Eerst de rampen die het einde beïnvloeden (Zuivering, Weerwolf): zij mogen hier nog spelers doden via
      // sctx.dood. Dat roept soms opnieuw naarUitslag() aan (als de laatste speler sterft); de guard hierboven
      // vangt dat af, waarna we gewoon doorgaan met de uitslag die nu al klopt.
      this.rampen.draaiEindeHaken();
      const overlevers = [];
      for (const s of this.spelers.values()) {
        if (!s.deelnemer || !s.levend) continue;
        if (!s.bot) this.meting?.overleefd(this.nu, s.wegSinds);
        const punten = this.puntenRonde && !s.bot && !s.gast ? this.cfg.punten : 0;
        if (punten) {
          try { this.geefPunten(s.id, s.naam, punten); } catch (e) { this.log(`punten voor ${s.naam} mislukt: ${e.message}`); }
        }
        overlevers.push({ id: s.id, naam: s.naam, punten });
      }
      this.fase = 'uitslag'; this.zetTimer(this.cfg.uitslag);
      this.golven = null;
      this.rampen.stopAlles();   // de wereld blijft zoals hij is tot de volgende ronde
      this.meetKlaar();
      this.stuurAlle({ t: 'uitslag', overlevers, deelnemers: this.deelnemers || 0, puntenAan: !!this.puntenRonde });
      this.vuil = true;
    } finally { this.uitslagBezig = false; }
  }

  // ---------- Klok ----------

  tick(nu) {
    this.nu = nu;
    // Gasten (niet ingelogd) die niets meer doen verlaten de lobby. Ingelogde spelers blijven altijd staan, en
    // toeschouwers (dood of binnengekomen tijdens het spel) worden nooit om inactiviteit gekickt: wie alleen
    // meewerkt is niet inactief. Ook gasten dus niet.
    if (this.cfg.gastInactief > 0) {
      for (const s of [...this.spelers.values()]) {
        if (s.gast && s.verbonden && s.rol !== 'toeschouwer' && nu - (s.laatstActief ?? nu) >= this.cfg.gastInactief * 1000) {
          this.verwijder(s, 4004, 'inactief');
        }
      }
    }
    // Achtergrond-tabbladen: in een verborgen tabblad staat de spellus stil (de browser pauzeert requestAnimationFrame),
    // dus een levende speler loopt daar geen schade op. Wie tijdens het spel te lang op de achtergrond staat, wordt
    // gekickt (code 4006); wie is ingelogd krijgt daar veel langer voor dan een gast. Toeschouwers mogen wel op de achtergrond staan; die hoeven geen schade te krijgen.
    if (this.cfg.achtergrond > 0) {
      for (const s of [...this.spelers.values()]) {
        if (s.bot || !s.verbonden) continue;
        if (this.fase === 'spel' && s.rol === 'speler' && s.levend && s.zichtbaar === false) {
          if (!s.verborgenSinds) s.verborgenSinds = nu;
          if (nu - s.verborgenSinds >= (s.gast ? this.cfg.achtergrond : this.cfg.achtergrondLid) * 1000) this.verwijder(s, 4006, 'achtergrond tijdens het spel');
        } else s.verborgenSinds = 0;
      }
    }
    // Weggevallen deelnemers die niet op tijd terugkomen tellen als dood.
    for (const s of [...this.spelers.values()]) {
      if (s.verbonden || s.bot) continue;
      if (this.fase === 'spel' && s.wegSinds && nu - s.wegSinds >= this.cfg.terugkomen * 1000) {
        this.dood(s, 'verliet het spel');
        this.spelers.delete(s.id);
        this.vuil = true;
      } else if (this.fase !== 'spel') { this.spelers.delete(s.id); this.vuil = true; }
    }
    if (this.fase !== 'wachten') this.controleerLeeg();
    if (this.npcKlaar() && POS_FASES.has(this.fase) && ++this.npcTeller % 2 === 0) {   // NPC's zien de echte spelers 10 keer per seconde
      const l = [];
      for (const s of this.spelers.values()) if (!s.bot && s.pos) l.push([s.id, s.pos.x, s.pos.y, s.pos.z, s.pos.yaw / 32767 * Math.PI, !!(s.pos.vlag & VLAG.sluip), s.levend]);
      this.npcs.plekken(l);
    }
    if (this.eindigt && nu >= this.eindigt) this.volgendeFase();
    for (const s of this.spelers.values()) {
      if (s.inhalen && s.send) { s.inhalen = false; this.rampenBijLaden(s); }
      // Trage verbinding die blokberichten oversloeg (server.js): is de achterstand weg, dan in één keer alle blokken.
      else if (s.blokAchter && s.blokVrij?.()) { s.blokAchter = false; this.rampen.blokkenBijLaden(buf => s.sendBlok?.(buf)); }
    }
    if (this.fase === 'spel' && this.golven && this.cfg.golven) this.golven.tick(nu);
    if (RAMP_FASES.has(this.fase)) this.rampen.tick();
    if (this.vuil) {
      this.vuil = false; this.stemVuil = false; this.laatsteStuur = nu;
      this.stuurToestand();
    } else if (this.stemVuil && this.fase === 'stemmen' && nu - this.laatsteStuur >= 250) {
      // Stemmen komen vaak om de beurt binnen; elke stem een volledige toestand naar iedereen sturen is bij 20
      // spelers een golf van tientallen kB/s. Vier updates per seconde is ruim genoeg voor het stemmenu.
      this.stemVuil = false; this.laatsteStuur = nu;
      this.stuurToestand();
    }
    this.stuurPosities();
  }

  // ---------- Versturen ----------

  snapshot() {
    const stemmen = new Map();
    for (const s of this.spelers.values()) if (s.stem) stemmen.set(s.stem, (stemmen.get(s.stem) || 0) + 1);
    return {
      t: 'toestand',
      fase: this.fase, eindigt: this.eindigt, servertijd: this.nu, ronde: this.ronde, versie: this.versie,
      tempo: this.fase === 'stemmen' && this.stemSneller ? 2 : 1,
      eind: this.fase === 'spel' && !!this.eindfaseAan,   // laatste 20 s (rode rand, ook na herladen)
      map: this.map ? { id: this.map.id, naam: this.map.naam, midden: this.map.midden } : null,
      maps: this.maps.map(k => ({ id: k.id, naam: k.naam, stemmen: stemmen.get(k.id) || 0 })),
      puntenAan: this.puntenAan, puntenRonde: !!this.puntenRonde && this.fase !== 'stemmen',
      golf: this.golven && this.cfg.golven && this.fase === 'spel' ? { nr: this.golven.nr, van: this.golven.van } : null,
      golvenAan: !!this.cfg.golven,
      npcs: this.npcAan,
      instellingen: { stemmen: this.cfg.stemmen, laden: this.cfg.laden, verspreiden: this.cfg.verspreiden, spel: this.speltijd || this.cfg.spel || 180, uitslag: this.cfg.uitslag },
      // Lege velden weglaten (undefined wordt niet in JSON gezet): bij 20 spelers scheelt dat ±1 kB per snapshot
      // (geen "avatar":null, "skin":null, "stem":null, "bot":false enz.). De browser leest ze allemaal als 'leeg'.
      spelers: [...this.spelers.values()].map(s => {
        const p = { id: s.id, nr: s.nr, naam: s.naam };
        if (s.avatar) p.avatar = s.avatar;
        if (s.skin) p.skin = s.skin;
        if (s.bot) p.bot = true;
        if (s.npc) p.npc = true;
        if (s.gast) p.gast = true;
        p.rol = s.rol; p.levend = s.levend; p.deelnemer = s.deelnemer; p.geladen = s.geladen;
        if (s.stem) p.stem = s.stem;
        p.verbonden = s.verbonden;
        return p;
      }),
    };
  }

  stuurToestand() {
    this.standNpcs();
    const snap = this.snapshot();
    // jijPlek: je laatst bekende positie, om na herladen/terugkomen tijdens het spel daar verder te gaan.
    for (const s of this.spelers.values()) {
      if (!s.send) continue;
      let admin = false;
      try { admin = this.isAdmin(s.id); } catch (e) { this.log(`isAdmin faalde: ${e.message}`); }
      try { s.send({ ...snap, jij: s.id, admin, magNpcs: this.magNpcs(s) && NPC_FASES.has(this.fase) && (this.npcAan || !!s.npcAntwoord), npcVraag: this.vraagNpcs(s), nieuweRonde: this.magNieuweRonde(s), jijPlek: s.pos ? [s.pos.x, s.pos.y, s.pos.z] : null }); }
      catch (e) { this.log(`toestand naar ${s.naam} mislukt: ${e.message}`); }
    }
  }

  stuurAlle(obj) {
    for (const s of this.spelers.values()) {
      if (!s.send) continue;
      try { s.send(obj); } catch (e) { this.log(`bericht naar ${s.naam} mislukt: ${e.message}`); }
    }
    this.npcKlaar()?.alle(obj);
  }
}

module.exports = { Lobby, FASES, STANDAARD, POS, VLAG, MUUR, leesPositie };
