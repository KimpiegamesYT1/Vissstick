// Rood licht, groen licht (Red Light, Green Light), zoals bij Hypixel: "Stop moving when told to! While RED LIGHT,
// GREEN LIGHT is active, the game randomly switches between red and green light phases. Players can freely move
// during green lights, but if players move during a red light, including jumping, they take a significant amount of
// damage. There is a short (approximately 1 second) grace period when the red light activates to stop moving."
// Doodsberichten: "<Player> moved during a Red Light." / "<Player> thought that Red Light meant go."
// Hypixel noemt hem "persistent"; in rampen.md staat hij als secundair. Blijft tot het einde van het potje.
// - Begint groen; groen duurt 4-10 s, rood 3-6 s (willekeurig). Bij elke wissel een titel; zolang de ramp loopt staat
//   de huidige fase in de actiebalk onderin (balk(), gedeeld met andere rampen zoals Disco!).
// - Rood: de eerste 20 ticks (1 s) mag je nog uitlopen. Daarna kost bewegen 6 schade (3 hartjes), hooguit eens per
//   seconde zolang je blijft bewegen.
// - Bewegen = zelf een toets of sprong geven (player.invoerTicks) EN echt verplaatst (horizontaal of omhoog), dus ook
//   sluipen of springen telt, maar tegen een muur duwen en rondkijken met de muis niet. Vallen, afglijden en
//   weggeslingerd worden door een andere ramp zonder invoer wordt niet bestraft (dat kun je zelf niet stoppen).
// Geen eigen rekenwerk behalve een paar getallen per tick.

export const ROODLICHT = {
  groen: [80, 200],     // ticks (4-10 s)
  rood: [60, 120],      // ticks (3-6 s)
  speling: 20,          // ticks aan het begin van rood waarin bewegen nog mag (1 s)
  schade: 6,            // 3 hartjes
  wachtNaSchade: 20,    // ticks tussen twee keer schade
  drempel: 0.01,        // blokken per tick horizontaal (lopen ~0,1, sluipen ~0,045, wegglijden zonder invoer telt toch niet)
  drempelOmhoog: 0.05,  // blokken per tick omhoog (springen 0,42)
};

const tussen = ([a, b]) => a + Math.floor(Math.random() * (b - a + 1));

export function roodlicht() {
  const wissel = (ctx, s, rood) => {
    s.rood = rood;
    s.duur = tussen(rood ? ROODLICHT.rood : ROODLICHT.groen);
    s.fase = 0;
    const kleur = rood ? 'rood' : 'groen';
    ctx.hud?.title([[rood ? 'ROOD LICHT' : 'GROEN LICHT', kleur]], rood ? 'Sta stil!' : 'Je mag lopen', { fadeIn: 0.1, stay: 0.8, fadeOut: 0.4, accent: kleur });
  };

  return {
    id: 'roodlicht',
    naam: 'Rood licht, groen licht',
    soort: 'secundair',
    kleur: 'rood',
    tekst: 'Sta stil bij rood!',

    start(ctx, s) {
      s.wacht = 0; s.vorig = null; s.inv = 0;
      wissel(ctx, s, false);
    },

    tick(ctx, s) {
      const p = ctx.player();
      s.fase++;
      if (s.fase >= s.duur) wissel(ctx, s, !s.rood);
      if (s.wacht > 0) s.wacht--;
      if (!p || p.dead) { s.vorig = null; return; }

      // Wat is er sinds de vorige tick gebeurd? (stand en invoer altijd bijhouden, ook bij groen)
      const v = s.vorig, x = p.pos.x, y = p.pos.y, z = p.pos.z, inv = p.invoerTicks;
      s.vorig = { x, y, z };
      const gaf = inv !== s.inv;
      s.inv = inv;
      if (!s.rood || !v || !gaf || s.fase < ROODLICHT.speling || s.wacht > 0) return;
      const bewoog = Math.hypot(x - v.x, z - v.z) > ROODLICHT.drempel || y - v.y > ROODLICHT.drempelOmhoog;
      if (bewoog && p.damage(ROODLICHT.schade, 'roodlicht') > 0) s.wacht = ROODLICHT.wachtNaSchade;
    },

    balk(ctx, s) {
      return s.rood ? [['● ', 'rood'], ['ROOD LICHT', 'rood'], ['  -  sta stil!', 'wit']]
        : [['● ', 'groen'], ['GROEN LICHT', 'groen'], ['  -  je mag lopen', 'wit']];
    },

    stop(ctx) {
      ctx.hud?.clearTitle();
    },
  };
}
