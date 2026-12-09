// Vleermuizen: NOG IN AANBOUW (stub van de hoofdsessie; de agent die deze ramp bouwt vervangt dit hele bestand).

export const VLEERMUIZEN = {};

export function vleermuizen() {
  return {
    id: 'vleermuizen',
    naam: 'Vleermuizen',
    soort: 'secundair',
    kleur: 'grijs',
    tekst: 'Een zwerm vleermuizen!',
    start(ctx, s) {},
    tick(ctx, s, t) {},
    stop(ctx, s) {},
  };
}
