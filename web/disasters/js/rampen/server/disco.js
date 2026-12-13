// Disco!
// Server-deel van disco (plan-rampen-server.md): geen gedeelde keuzes, dus een minimaal deel. Zonder Three.js.
// Het effect (en de schade voor de eigen speler) blijft in de browser: zie ../disco.js.

export const id = 'disco';

export const DISCO = {
  venster: 20,          // ticks (1 s) waarover de verplaatsing gemeten wordt
  terug: 3,             // ook je plekken van 2 en 3 s geleden tellen: terug naar een recente plek = stilstaan (Hypixel:
                        // tegen rondjes lopen in een klein cirkeltje)
  minAfstand: 1.8,      // blokken horizontaal verplaatst in dat venster (lopen is ±4,3 blok/s, sprinten ±5,6)
  speling: 60,          // ticks (3 s) speling na de start en na een respawn
  wacht: 20,            // ticks tussen twee klappen (1 s) bij blijven stilstaan
  schade: 1,            // hp = ½ hart
  maat: 4,              // ticks per kleurwissel in de actiebalk (0,2 s)
  waarschuwing: 1.5,    // s dat de waarschuwing in de actiebalk blijft
  kleuren: ['rood', 'oranje', 'geel', 'groen', 'cyaan', 'blauw', 'paars'],
};

export function maakServer() {
  return {
    start() {},
    tick() {},
  };
}
