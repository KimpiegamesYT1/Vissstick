// Half leven
// Server-deel van halfleven (plan-rampen-server.md): geen gedeelde keuzes, dus een minimaal deel. Zonder Three.js.
// Het effect (en de schade voor de eigen speler) blijft in de browser: zie ../halfleven.js.

export const id = 'halfleven';

export const HALFLEVEN = {
  max: 10,            // hp = 5 hartjes
  normaal: 20,        // hp = 10 hartjes (PLAYER.maxHealth), voor het terugzetten
  melding: 3,         // s dat de melding in de actiebalk blijft
};

export function maakServer() {
  return {
    start() {},
    tick() {},
  };
}
