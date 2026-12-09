// Withers: NOG IN AANBOUW (stub van de hoofdsessie; de agent die deze ramp bouwt vervangt dit hele bestand).

export const WITHERS = {};

export function withers() {
  return {
    id: 'withers',
    naam: 'Withers',
    soort: 'primair',
    kleur: 'grijs',
    tekst: '3 withers jagen op je!',
    start(ctx, s) {},
    tick(ctx, s, t) {},
    stop(ctx, s) {},
  };
}
