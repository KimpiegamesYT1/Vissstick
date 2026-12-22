// Disco!
// Server-deel van disco (plan-rampen-server.md): geen gedeelde keuzes, dus een minimaal deel. Zonder Three.js.
// Het effect (en de schade voor de eigen speler) blijft in de browser: zie ../disco.js.

export const id = 'disco';

export const DISCO = {
  venster: 20,          // ticks (1 s) waarover de verplaatsing gemeten wordt
  terug: 2,             // ook je plek van 2 s geleden telt: terug naar een recente plek = stilstaan (Hypixel: tegen rondjes
                        // lopen in een klein cirkeltje). 15 dec 2026: was 3 s, toen telde een bocht of omkeren al als stilstaan
  minAfstand: 1.0,      // blokken horizontaal verplaatst in dat venster (lopen is ±4,3 blok/s, sprinten ±5,6; was 1,8, toen 1,2)
  marge: 25,            // ticks (1,25 s; was 0,75 s) achter elkaar te weinig bewegen voordat het schade kost: even omkeren of tegen
                        // een muur lopen mag (15 dec 2026)
  speling: 60,          // ticks (3 s) speling na de start en na een respawn
  wacht: 30,            // ticks tussen twee klappen (1,5 s; was 1 s) bij blijven stilstaan
  schade: 1,            // hp = ½ hart
  maat: 5,              // ticks per kleurwissel in de actiebalk (0,25 s = een halve tel van de muziek, 120 bpm: js/klank/menu.js)
  waarschuwing: 1.5,    // s dat de waarschuwing in de actiebalk blijft
  kleuren: ['rood', 'oranje', 'geel', 'groen', 'cyaan', 'blauw', 'paars'],
};

export function maakServer() {
  return {
    start() {},
    tick() {},
  };
}
