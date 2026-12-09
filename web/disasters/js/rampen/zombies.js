// Zombie-apocalyps: NOG IN AANBOUW (stub van de hoofdsessie; de agent die deze ramp bouwt vervangt dit hele bestand).

export const ZOMBIES = {};

export function zombies() {
  return {
    id: 'zombies',
    naam: 'Zombie-apocalyps',
    soort: 'primair',
    kleur: 'groen',
    tekst: 'Zombies komen eraan!',
    start(ctx, s) {},
    tick(ctx, s, t) {},
    stop(ctx, s) {},
  };
}
