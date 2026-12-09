// Draken: NOG IN AANBOUW (stub van de hoofdsessie; de agent die deze ramp bouwt vervangt dit hele bestand).

export const DRAKEN = {};

export function draken() {
  return {
    id: 'draken',
    naam: 'Draken',
    soort: 'primair',
    kleur: 'rood',
    tekst: '3 draken slopen de map!',
    start(ctx, s) {},
    tick(ctx, s, t) {},
    stop(ctx, s) {},
  };
}
