// Black-out
// Server-deel van blackout (plan-rampen-server.md): geen gedeelde keuzes, dus een minimaal deel. Zonder Three.js.
// Het effect (en de schade voor de eigen speler) blijft in de browser: zie ../blackout.js.

export const id = 'blackout';

export const BLACKOUT = {
  mate: 1,       // 1 = volledige blindheid
  ver: 5,        // blokken waarna alles zwart is
  melding: 3,    // s dat de melding in de actiebalk blijft
};

export function maakServer() {
  return {
    start() {},
    tick() {},
  };
}
