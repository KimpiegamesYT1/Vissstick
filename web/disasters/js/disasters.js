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
//     server: {                      // optioneel: het deel dat online op de SERVER draait (plan-multiplayer.md stap 6)
//       start(sctx, sstate), tick(sctx, sstate, t), stop?(sctx, sstate),
//       toestand?(sctx, sstate)      // bericht voor wie later binnenkomt (gaat naar ontvang), of null
//     }
//     ontvang(ctx, state, bericht)   // optioneel: een bericht van het server-deel (sctx.zend)
//   }
// Rampen met een server-deel: dat deel bepaalt wat er met de wereld gebeurt (welke blokken, wanneer, waar); het
// browser-deel tekent, speelt geluid en rekent de schade voor de eigen speler uit. sctx (zonder Three.js, ook in Node):
//   { world (BlokWereld of VoxelWorld), tps, spelers() → [{ id, pos: { x, y, z }, levend }], change(lijst, { settle }),
//     zend(bericht) → naar ontvang() in elke browser, random() }
// Modus 'lokaal' (oefenmodus): beide delen draaien hier, zend gaat meteen naar ontvang. Modus 'online': het server-deel
// draait op de server (modules/disasters/rampen.js); de pagina geeft starten/stoppen, berichten en blokken door via
// synchroniseer() en ontvang(). Rampen zonder server-deel draaien online alleen bij jou (het menu zegt dat erbij).
// De actiebalk is gedeeld: de manager zet de balk()-teksten van alle actieve rampen naast elkaar. Een korte melding
// (bijv. "DISCO! Je kreeg schade...") gaat via ctx.melding(tekst, seconden) en gaat dan even voor.
// ctx = { world, player(), hud, lucht, change(lijst, { settle }), tps, vuur }. vuur: brand die zich verspreidt (js/vuur.js, alleen in de browser).
// ctx: lucht (alleen in de browser, kan ontbreken):
// { regen(kleur | null), tint(kleur | null, mate) } voor regen en de kleur van lucht en mist. effecten (ook alleen in de browser):
// { explosie(x, y, z, straal), brokken(...) } voor vuurbal, vonken, rook, brokstukken, flits en schudden (zie js/effecten.js en js/explosie.js). Alleen rampen veranderen de wereld, via ctx.change
// ([[x, y, z, blok], ...]): dat werkt het licht en de chunks rond de veranderingen bij (world.applyChanges).

export const TPS = 20;

export class DisasterManager {
  constructor({ world, player, hud, lucht = null, effecten = null, onChange = () => {}, modus = 'lokaal', vraag = null }) {
    this.modus = modus;        // 'lokaal' of 'online' (zie boven)
    this.vraag = vraag;        // online: (id, aan) => vraag de server om een ramp met server-deel te starten/stoppen
    this.defs = [];            // geregistreerde rampen, in volgorde (debugtoetsen 1..9)
    this.active = new Map();   // id -> { def, state, ticks }
    this.acc = 0;
    this.onChange = onChange;  // na start/stop (bijv. scoreboard bijwerken)
    this.ctx = {
      world, hud, lucht, effecten, tps: TPS,
      player: typeof player === 'function' ? player : () => player,
      // Via this.ctx.world: online wordt elke ronde een nieuwe wereld gebouwd (koppelSysteem zet ctx.world opnieuw).
      change: (list, opts) => this.ctx.world.applyChanges(list, opts),
      melding: (tekst, stay = 2) => { this.meldingTicks = Math.round(stay * TPS); this.balkSleutel = null; hud?.actionBar(tekst, stay); },
    };
    this.meldingTicks = 0;
    this.balkSleutel = '';   // wat er nu in de actiebalk staat (om niet elke tick dezelfde tekst te schrijven)
  }

  register(def) {
    if (!def?.id || this.defs.some(d => d.id === def.id)) throw new Error(`Ramp ${def?.id} ongeldig of dubbel`);
    this.defs.push(def);
    return this;
  }

  isActive(id) { return this.active.has(id); }

  // Draait deze ramp online alleen bij jou (geen server-deel)? Voor het menu.
  alleenLokaal(def) { return this.modus === 'online' && !def.server; }

  // Wat het server-deel ziet. In de oefenmodus: de eigen speler en zend() meteen naar ontvang().
  serverCtx(entry) {
    const m = this;
    return {
      get world() { return m.ctx.world; },
      tps: TPS,
      random: Math.random,
      spelers() { const p = m.ctx.player(); return p ? [{ id: 'jij', pos: p.pos, levend: !p.dead }] : []; },
      change: (list, opts) => m.ctx.change(list, opts),
      zend: bericht => entry.def.ontvang?.(m.ctx, entry.state, bericht),
    };
  }

  // Menu/toets: online vragen we de server om rampen met een server-deel (die stuurt het naar iedereen).
  start(id) {
    const def = this.defs.find(d => d.id === id);
    if (!def || this.active.has(id)) return false;
    if (this.modus === 'online' && def.server) { this.vraag?.(id, true); return false; }
    return this.begin(def);
  }

  begin(def, { zonderServer = false } = {}) {
    const id = def.id;
    const entry = { def, state: {}, ticks: 0 };
    this.active.set(id, entry);
    const { hud } = this.ctx;
    if (hud) {
      hud.title(def.naam, def.tekst || '', { stay: 2.5, accent: def.kleur || 'geel', kicker: 'Ramp' });
      hud.message([['Ramp: ', 'grijs'], [def.naam, def.kleur || 'wit'], ...(def.tekst ? [[' — ' + def.tekst]] : [])]);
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
    if (entry.sctx) entry.def.server.stop?.(entry.sctx, entry.sstate);
    entry.def.stop?.(this.ctx, entry.state);
    this.balk();
    this.ctx.hud?.message([['Ramp voorbij: ', 'grijs'], [entry.def.naam, entry.def.kleur || 'wit']], 5);
    this.onChange();
    return true;
  }

  toggle(id) { return this.isActive(id) ? this.stop(id) : this.start(id); }

  // Alles uit, ook online (zonder de server te vragen): bij een nieuwe wereld of het einde van de ronde.
  stopAll() { for (const id of [...this.active.keys()]) this.einde(id); }

  // Online: de server zegt welke rampen (met server-deel) aan staan. Rampen die alleen bij jou draaien blijven staan.
  synchroniseer(ids) {
    const aan = new Set(ids);
    for (const [id, entry] of [...this.active]) if (entry.def.server && !aan.has(id)) this.einde(id);
    for (const id of aan) {
      const def = this.defs.find(d => d.id === id);
      if (def && !this.active.has(id)) this.begin(def, { zonderServer: true });
    }
  }

  // Online: een bericht van het server-deel van ramp id.
  ontvang(id, bericht) {
    const entry = this.active.get(id);
    if (entry) entry.def.ontvang?.(this.ctx, entry.state, bericht);
  }

  // Elke frame aanroepen; tikt in vaste stappen van 1/20 s (net als de speler).
  update(dt) {
    const vuur = this.ctx.vuur;   // brand blijft tikken tot hij uit is, ook als er geen ramp meer aan is
    if (!this.active.size && !vuur?.aantal) { this.acc = 0; return; }
    this.acc += Math.min(dt, 0.25);
    while (this.acc >= 1 / TPS) {
      this.acc -= 1 / TPS;
      vuur?.tick(this.ctx);
      if (this.active.size) this.ctx.slaan?.tick(this.ctx);   // klikken op wezens (js/slaan.js), vóór de rampen zelf
      for (const [id, entry] of [...this.active]) {
        entry.ticks++;
        const t = entry.ticks / TPS;
        // Online stopt de server een ramp (via synchroniseer); hier alleen in de oefenmodus of zonder server-deel.
        const sKlaar = entry.sctx && entry.def.server.tick?.(entry.sctx, entry.sstate, t) === 'klaar';
        const klaar = entry.def.tick?.(this.ctx, entry.state, t) === 'klaar';
        if ((sKlaar || klaar) && !(this.modus === 'online' && entry.def.server)) this.einde(id);
      }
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
  scoreboardRows() {
    if (!this.active.size) return [[[['Rampen:']]], [[['Geen', 'grijs']]]];
    return [
      [[['Rampen:']]],
      ...[...this.active.values()].map(({ def }) => [[['● ', def.kleur || 'wit'], [def.naam, 'geel']]]),
    ];
  }
}
