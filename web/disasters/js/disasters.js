// Rampen-systeem: houdt bij welke rampen er bezig zijn en laat ze 20 keer per seconde tikken.
// Zonder Three.js, zodat het (met een nep-wereld) ook in Node te testen is.
//
// Een ramp is een object:
//   {
//     id: 'overstroming', naam: 'Overstroming', kleur: 'blauw',       // kleur: een HUD-kleur
//     tekst: 'Het water stijgt!',                                      // ondertitel bij de start
//     start(ctx, state)            // eenmalig; state is een leeg object voor de ramp zelf
//     tick(ctx, state, t)          // elke tick; t = seconden sinds de start. Geeft 'klaar' om zelf te stoppen
//     stop(ctx, state)             // opruimen (deeltjes weg, ...); blokken blijven zoals ze zijn
//     balk(ctx, state)             // optioneel: tekst voor de actiebalk onderin zolang de ramp loopt (of null)
//     oorzaak(ctx, state, cause, pos) // optioneel: maakt van een dood door 'val'/'void' een dood door deze ramp
//     server: {                      // het deel dat online op de SERVER draait (plan-multiplayer.md stap 6), uit
//                                    // js/rampen/server/<id>.js (zonder Three.js; de server laadt die map vanzelf)
//       start(sctx, sstate), tick(sctx, sstate, t) → 'klaar'?, stop?(sctx, sstate),
//       toestand?(sctx, sstate)      // bericht voor wie later binnenkomt of herlaadt (gaat naar ontvang), of null
//       ontvang?(sctx, sstate, spelerId, bericht)   // bericht van een browser (ctx.naarServer)
//     }
//     ontvang(ctx, state, bericht)   // optioneel: een bericht van het server-deel (sctx.zend / sctx.zendNaar)
//   }
// Rampen met een server-deel: dat deel bepaalt wat er met de wereld gebeurt (welke blokken, wanneer, waar, waar wezens
// zijn); het browser-deel tekent, speelt geluid en rekent de schade voor de eigen speler uit. sctx (ook in Node):
//   { world (BlokWereld of VoxelWorld: blocks, size, info, header, getBlock, roof/roofAt, isSolidFull, isWater, occ),
//     tps, random(),
//     spelers() → [{ id, naam, levend, pos: { x, y, z, yaw, pitch, grond, sluip } }]   (levende spelers met positie)
//     change(lijst, { settle })     blokken veranderen; gaat naar elke browser (de ENIGE manier om blokken te veranderen)
//     zend(bericht)                 naar ontvang() in elke browser;   zendNaar(spelerId, bericht): naar één browser
//     zendAls(naam, bericht)        naar ctx.luister(naam, fn) in elke browser (gedeeld, leeft langer dan de ramp)
//     naloop(sleutel, fn, { toestand?, ontvang? })   fn() tikt elke tick door tot hij 'klaar' geeft, ook na het stoppen
//                                   (bijv. vuur); toestand() gaat naar laatkomers als ctx.luister(sleutel) → { toestand };
//                                   ontvang(spelerId, b) krijgt naarServer-berichten voor rampen die niet meer aan staan
//     dood(spelerId, oorzaak)       speler laten sterven (alleen in het spel; de lobby stuurt het doodsbericht)
//     teleporteer(spelerId, x, y, z)  speler verplaatsen (alleen levend in het spel) met { t: 'terug' } naar die browser
//     bijEinde(fn)                  fn() vóór de uitslag (naarUitslag), nog in het spel; bijv. Zuivering en Weerwolf }
// Browser: ctx.naarServer(id, bericht) stuurt een bericht naar server.ontvang van ramp id; ctx.ikId() = id van de eigen
// speler (zoals in spelers(); 'jij' in de oefenmodus); ctx.luister(naam, fn(bericht)) vangt zendAls-berichten;
// ctx.online = true als het server-deel op de server draait.
// Modus 'lokaal' (oefenmodus): beide delen draaien hier, zend gaat meteen naar ontvang. Modus 'online': het server-deel
// draait op de server (modules/disasters/rampen.js); de pagina geeft starten/stoppen, berichten en blokken door via
// synchroniseer() en ontvang(). Online verandert de browser zelf NOOIT blokken (ctx.change doet dan niets), en rampen
// zonder server-deel kunnen online niet aan.
// De actiebalk is gedeeld: de manager zet de balk()-teksten van alle actieve rampen naast elkaar. Een korte melding
// (bijv. "DISCO! Je kreeg schade...") gaat via ctx.melding(tekst, seconden, geluid) en gaat dan even voor.
// ctx = { world, player(), hud, lucht, change(lijst, { settle }), tps, vuur, pvp, andere }. vuur: het beeld van brand die zich verspreidt
// (js/vuur.js, alleen in de browser; tikt alleen de eigen speler en het beeld). De logica: js/vuurlogica.js, als server-deel.
// pvp: klikken op andere spelers (js/pvp.js, alleen in de browser); andere: AndereSpelers als die er is (online).
// ctx: lucht (alleen in de browser, kan ontbreken):
// { regen(kleur | null), tint(kleur | null, mate) } voor regen en de kleur van lucht en mist. effecten (ook alleen in de browser):
// { explosie(x, y, z, straal), brokken(...) } voor vuurbal, vonken, rook, brokstukken, flits en schudden (zie js/effecten.js en js/explosie.js). Alleen rampen veranderen de wereld, via ctx.change
// ([[x, y, z, blok], ...]): dat werkt het licht en de chunks rond de veranderingen bij (world.applyChanges).

import { stroomWek } from './stroming.js';

export const TPS = 20;

export class DisasterManager {
  constructor({ world, player, hud, lucht = null, effecten = null, onChange = () => {}, modus = 'lokaal', vraag = null, naarServer = null, ikId = () => 'jij' }) {
    this.modus = modus;        // 'lokaal' of 'online' (zie boven)
    this.vraag = vraag;        // online: (id, aan) => vraag de server om een ramp met server-deel te starten/stoppen
    this.naarServerOnline = naarServer;   // online: (id, bericht) => naar de server
    this.defs = [];            // geregistreerde rampen, in volgorde (debugtoetsen 1..9)
    this.active = new Map();   // id -> { def, state, ticks }
    this.acc = 0;
    this.onChange = onChange;  // na start/stop (bijv. scoreboard bijwerken)
    this.ctx = {
      world, hud, lucht, effecten, tps: TPS,
      player: typeof player === 'function' ? player : () => player,
      // Via this.ctx.world: online wordt elke ronde een nieuwe wereld gebouwd (koppelSysteem zet ctx.world opnieuw).
      // Online komen blokken alleen van de server (anders loopt je wereld uit de pas met die van de anderen).
      change: (list, opts) => {
        if (this.modus === 'online') { console.warn('ctx.change online genegeerd: blokken komen van de server'); return null; }
        return this.ctx.world.applyChanges(list, opts);
      },
      // Bericht van het browser-deel naar het server-deel van ramp id (oefenmodus: meteen, als 'jij').
      naarServer: (id, bericht) => {
        if (this.modus === 'online') { this.naarServerOnline?.(id, bericht); return; }
        if (id === 'items') { this.items?.ontvang('jij', bericht); return; }   // js/items/oefen.js
        if (bericht?.soort === 'raak' || Number.isInteger(bericht?.sla)) this.items?.sloeg('jij');
        const e = this.active.get(id);
        if (e?.sctx) e.def.server.ontvang?.(e.sctx, e.sstate, 'jij', bericht);
        else if (!e) for (const n of this.nalopers.values()) n.ontvang?.('jij', bericht);
      },
      ikId,
      online: modus === 'online',   // draait het server-deel op de server? (anders: oefenmodus, alles hier)
      luister: (naam, fn) => { this.luisteraars.set(naam, fn); },
      melding: (tekst, stay = 2, geluid = 'ui_melding') => { if (geluid) hud?.klank?.(geluid); this.meldingTicks = Math.round(stay * TPS); this.balkSleutel = null; hud?.actionBar(tekst, stay); },
    };
    this.luisteraars = new Map();   // naam -> fn(bericht) voor zendAls (ctx.luister)
    this.gehad = [];           // online: rampen die dit spel al aan stonden (van de server, voor het scoreboard)
    this.stilTot = 0;          // tot dan geen losse rampentitel (golfTitel toont er één voor de hele golf)
    this.items = null;              // oefenmodus: de items (js/items/oefen.js); online draaien die op de server
    this.nalopers = new Map();      // oefenmodus: sleutel -> fn() (sctx.naloop)
    this.eindeHaken = [];           // oefenmodus: [{ id, fn }] (sctx.bijEinde); er is lokaal geen automatisch ronde-einde
    this.meldingTicks = 0;
    this.balkSleutel = '';   // wat er nu in de actiebalk staat (om niet elke tick dezelfde tekst te schrijven)
  }

  register(def) {
    if (!def?.id || this.defs.some(d => d.id === def.id)) throw new Error(`Ramp ${def?.id} ongeldig of dubbel`);
    this.defs.push(def);
    return this;
  }

  isActive(id) { return this.active.has(id); }

  // Kan deze ramp online (nog) niet (geen server-deel)? Voor het menu.
  alleenLokaal(def) { return this.modus === 'online' && !def.server; }

  // Wat het server-deel ziet. In de oefenmodus: de eigen speler en zend() meteen naar ontvang().
  serverCtx(entry) {
    const m = this;
    const sctx = {
      get world() { return m.ctx.world; },
      tps: TPS,
      random: Math.random,
      spelers() {
        const p = m.ctx.player();
        if (!p || p.dead) return [];
        return [{ id: 'jij', naam: 'jij', levend: true,
          pos: { x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw: p.invoer?.yaw ?? 0, pitch: p.pitch ?? 0, grond: !!p.onGround, sluip: !!p.sneaking } }];
      },
      doelen: () => { const l = sctx.spelers(); return m.items ? m.items.doelen(l) : l; },   // zoals modules/disasters/rampen.js
      slagExtra: id => m.items?.slagExtra(id) ?? 0,
      // Daarna maakt stroomWek water/lava wakker waar een blok ernaast leeg werd (js/stroming.js).
      change: (list, opts) => { const uit = m.ctx.world.applyChanges(list, opts); stroomWek(sctx, list); return uit; },
      zend: bericht => entry.def.ontvang?.(m.ctx, entry.state, bericht),
      zendNaar: (id, bericht) => { if (id === 'jij') entry.def.ontvang?.(m.ctx, entry.state, bericht); },
      zendAls: (naam, bericht) => m.luisteraars.get(naam)?.(bericht),
      naloop: (sleutel, fn, extra = {}) => { if (!m.nalopers.has(sleutel)) m.nalopers.set(sleutel, { fn, ...extra }); },
      // PvP-hulp in de oefenmodus: er is één speler ('jij'). Dood = de eigen speler oneindig veel schade geven
      // (de browser meldt dat via zijn gewone doodsafhandeling), teleporteren = Player.teleport. De einde-haak
      // wordt bewaard maar niet automatisch aangeroepen: lokaal is er geen ronde-einde (wel draaiEindeHaken()).
      dood(spelerId, oorzaak = 'onbekend') {
        const p = m.ctx.player();
        if (spelerId !== 'jij' || !p || p.dead) return false;
        p.damage(Infinity, typeof oorzaak === 'string' && oorzaak ? oorzaak : 'onbekend');
        return p.dead;
      },
      teleporteer(spelerId, x, y, z) {
        const p = m.ctx.player();
        if (spelerId !== 'jij' || !p || p.dead || ![x, y, z].every(Number.isFinite)) return false;
        p.teleport(x, y, z);
        return true;
      },
      bijEinde: fn => { if (typeof fn === 'function') m.eindeHaken.push({ id: entry.def.id, fn }); },
    };
    return sctx;
  }

  // Menu/toets: online vragen we de server om rampen met een server-deel (die stuurt het naar iedereen).
  start(id) {
    const def = this.defs.find(d => d.id === id);
    if (!def || this.active.has(id)) return false;
    if (this.modus === 'online') { if (def.server) this.vraag?.(id, true); return false; }
    return this.begin(def);
  }

  begin(def, { zonderServer = false } = {}) {
    const id = def.id;
    const entry = { def, state: {}, ticks: 0 };
    this.active.set(id, entry);
    const { hud } = this.ctx;
    // Bij een golf toont de pagina één titel voor alle rampen samen (golfTitel); dan hier alleen het bericht.
    const bericht = [['Ramp: ', 'grijs'], [def.naam, def.kleur || 'wit'], ...(def.tekst ? [[' — ' + def.tekst]] : [])];
    if (hud && performance.now() < this.stilTot) hud.message(bericht);
    else if (hud) {
      hud.title(def.naam, def.tekst || '', { stay: 2.5, accent: def.kleur || 'geel', kicker: 'Ramp', geluid: 'ui_ramp' });
      hud.message(bericht);
    }
    def.start?.(this.ctx, entry.state);
    // Oefenmodus: het server-deel draait hier ook (na het browser-deel, zodat ontvang() een klaar state heeft).
    if (def.server && !zonderServer && this.modus === 'lokaal') {
      entry.sctx = this.serverCtx(entry); entry.sstate = {};
      def.server.start?.(entry.sctx, entry.sstate);
    }
    this.onChange();
    return true;
  }

  stop(id) {
    const entry = this.active.get(id);
    if (!entry) return false;
    if (this.modus === 'online' && entry.def.server) { this.vraag?.(id, false); return false; }
    return this.einde(id);
  }

  einde(id) {
    const entry = this.active.get(id);
    if (!entry) return false;
    this.active.delete(id);
    this.eindeHaken = this.eindeHaken.filter(h => h.id !== id);
    if (entry.sctx) entry.def.server.stop?.(entry.sctx, entry.sstate);
    entry.def.stop?.(this.ctx, entry.state);
    this.balk();
    this.ctx.hud?.message([['Ramp voorbij: ', 'grijs'], [entry.def.naam, entry.def.kleur || 'wit']], 5);
    this.onChange();
    return true;
  }

  toggle(id) { return this.isActive(id) ? this.stop(id) : this.start(id); }

  // Alles uit, ook online (zonder de server te vragen): bij een nieuwe wereld of het einde van de ronde.
  stopAll() { for (const id of [...this.active.keys()]) this.einde(id); this.nalopers.clear(); this.items = null; this.eindeHaken = []; this.gehad = []; }

  // Oefenmodus: de bijEinde-haken één keer uitvoeren (een test of een ramp die het spel lokaal beëindigt). Online
  // doet de lobby dit vóór de uitslag; hier is er geen automatisch ronde-einde, dus dit is een veilige no-op als er
  // niets hangt.
  draaiEindeHaken() {
    const haken = this.eindeHaken;
    this.eindeHaken = [];
    for (const { id, fn } of haken) {
      try { fn(); } catch (e) { console.warn(`einde-haak van ${id}:`, e); }
    }
  }

  // Online: de server zegt welke rampen (met server-deel) aan staan. Rampen die alleen bij jou draaien blijven staan.
  // gehad: wat dit spel al aan stond (voor het scoreboard: afgelopen rampen doorgestreept).
  synchroniseer(ids, gehad = null) {
    if (gehad) this.gehad = gehad;
    const aan = new Set(ids);
    for (const [id, entry] of [...this.active]) if (entry.def.server && !aan.has(id)) this.einde(id);
    for (const id of aan) {
      const def = this.defs.find(d => d.id === id);
      if (def && !this.active.has(id)) this.begin(def, { zonderServer: true });
    }
  }

  // Online: een bericht van het server-deel van ramp id (of een zendAls-bericht voor ctx.luister).
  ontvang(id, bericht) {
    const entry = this.active.get(id);
    if (entry) entry.def.ontvang?.(this.ctx, entry.state, bericht);
    else this.luisteraars.get(id)?.(bericht);
  }

  // Elke frame aanroepen; tikt in vaste stappen van 1/20 s (net als de speler).
  update(dt) {
    const vuur = this.ctx.vuur;   // brand blijft tikken tot hij uit is, ook als er geen ramp meer aan is
    if (!this.active.size && !vuur?.aantal && !this.nalopers.size) { this.acc = 0; return; }
    this.acc += Math.min(dt, 0.25);
    while (this.acc >= 1 / TPS) {
      this.acc -= 1 / TPS;
      vuur?.tick(this.ctx);
      // PvP: één detectie per klik, vóór de rampen (Hete aardappel, Zuivering, Wisselen, Weerwolf).
      this.ctx.pvp?.tick(this.ctx);
      if (this.active.size) this.ctx.slaan?.tick(this.ctx);   // klikken op wezens (js/slaan.js), vóór de rampen zelf
      for (const [id, entry] of [...this.active]) {
        entry.ticks++;
        const t = entry.ticks / TPS;
        // Online stopt de server een ramp (via synchroniseer); hier alleen in de oefenmodus of zonder server-deel.
        const sKlaar = entry.sctx && entry.def.server.tick?.(entry.sctx, entry.sstate, t) === 'klaar';
        const klaar = entry.def.tick?.(this.ctx, entry.state, t) === 'klaar';
        if ((sKlaar || klaar) && !(this.modus === 'online' && entry.def.server)) this.einde(id);
      }
      for (const [k, n] of [...this.nalopers]) if (n.fn() === 'klaar') this.nalopers.delete(k);   // oefenmodus, zoals de server: na de rampen
      this.balk();
    }
  }

  // De actiebalk: de balk()-teksten van alle actieve rampen naast elkaar (alleen schrijven als er iets veranderde).
  balk() {
    if (this.meldingTicks > 0) { this.meldingTicks--; return; }
    const delen = [];
    for (const { def, state } of this.active.values()) {
      const b = def.balk?.(this.ctx, state);
      if (b?.length) delen.push(...(delen.length ? [['   ']] : []), ...b);
    }
    const sleutel = JSON.stringify(delen);
    if (sleutel === this.balkSleutel) return;
    // Was er een rampbalk en nu niet meer: weghalen. Anders niets doen (laat andere meldingen staan).
    if (delen.length) this.ctx.hud?.actionBar(delen, Infinity);
    else if (this.balkSleutel !== '[]' && this.balkSleutel !== '') this.ctx.hud?.actionBar('', 0.01);
    this.balkSleutel = sleutel;
  }

  // Regels voor het scoreboard: de actieve rampen met een gekleurde stip.
  // Online: een nieuwe golf (bericht 'golf' van de server). Eén titel met alle rampen; de losse titels van begin()
  // blijven even weg, want de rampen zelf komen vlak hierna binnen.
  golfTitel(nr, van, ids) {
    const defs = ids.map(id => this.defs.find(d => d.id === id)).filter(Boolean);
    this.stilTot = performance.now() + 1500;
    const hud = this.ctx.hud;
    if (!hud) return;
    const golf = [`Golf ${nr} van ${van}`, 'geel'];
    if (!defs.length) { hud.title(`Golf ${nr}`, [golf, ['  ·  Even geen nieuwe ramp']], { stay: 2.5, accent: 'geel', geluid: 'ui_golf' }); return; }
    const naam = [];
    defs.forEach((d, i) => { if (i) naam.push([' + ', 'wit']); naam.push([d.naam, d.kleur || 'geel']); });
    const uitleg = defs.map(d => d.tekst).filter(Boolean).join('  ·  ');
    hud.title(naam, [golf, ...(uitleg ? [['  ·  ' + uitleg]] : [])], { stay: 3.5, accent: defs[0].kleur || 'geel', geluid: 'ui_ramp' });
  }

  // Rampen op het scoreboard: wat aan staat met een bolletje, wat dit spel al voorbij is doorgestreept (zoals Hypixel).
  scoreboardRows() {
    const ids = [...new Set([...(this.gehad || []), ...this.active.keys()])];
    if (!ids.length) return [[[['Rampen:']]], [[['Geen', 'grijs']]]];
    return [
      [[['Rampen:']]],
      ...ids.map(id => this.defs.find(d => d.id === id)).filter(Boolean).map(def => this.active.has(def.id)
        ? [[['● ', def.kleur || 'wit'], [def.naam, 'geel']]]
        : [[['● ', 'grijs'], [def.naam, 'grijs', 'door']]]),
    ];
  }
}
