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
//   }
// De actiebalk is gedeeld: de manager zet de balk()-teksten van alle actieve rampen naast elkaar. Een korte melding
// (bijv. "DISCO! Je kreeg schade...") gaat via ctx.melding(tekst, seconden) en gaat dan even voor.
// ctx = { world, player(), hud, lucht, change(lijst, { settle }), tps, vuur }. vuur: brand die zich verspreidt (js/vuur.js, alleen in de browser).
// ctx: lucht (alleen in de browser, kan ontbreken):
// { regen(kleur | null), tint(kleur | null, mate) } voor regen en de kleur van lucht en mist. effecten (ook alleen in de browser):
// { explosie(x, y, z, straal), brokken(...) } voor vuurbal, vonken, rook, brokstukken, flits en schudden (zie js/effecten.js en js/explosie.js). Alleen rampen veranderen de wereld, via ctx.change
// ([[x, y, z, blok], ...]): dat werkt het licht en de chunks rond de veranderingen bij (world.applyChanges).

export const TPS = 20;

export class DisasterManager {
  constructor({ world, player, hud, lucht = null, effecten = null, onChange = () => {} }) {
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

  start(id) {
    const def = this.defs.find(d => d.id === id);
    if (!def || this.active.has(id)) return false;
    const entry = { def, state: {}, ticks: 0 };
    this.active.set(id, entry);
    const { hud } = this.ctx;
    if (hud) {
      hud.title(def.naam, def.tekst || '', { stay: 2.5, accent: def.kleur || 'geel', kicker: 'Ramp' });
      hud.message([['Ramp: ', 'grijs'], [def.naam, def.kleur || 'wit'], ...(def.tekst ? [[' — ' + def.tekst]] : [])]);
    }
    def.start?.(this.ctx, entry.state);
    this.onChange();
    return true;
  }

  stop(id) {
    const entry = this.active.get(id);
    if (!entry) return false;
    this.active.delete(id);
    entry.def.stop?.(this.ctx, entry.state);
    this.balk();
    this.ctx.hud?.message([['Ramp voorbij: ', 'grijs'], [entry.def.naam, entry.def.kleur || 'wit']], 5);
    this.onChange();
    return true;
  }

  toggle(id) { return this.isActive(id) ? this.stop(id) : this.start(id); }

  stopAll() { for (const id of [...this.active.keys()]) this.stop(id); }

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
        if (entry.def.tick?.(this.ctx, entry.state, entry.ticks / TPS) === 'klaar') this.stop(id);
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
