// Disco! (Disco), zoals bij Hypixel: "Keep moving or start taking damage. While DISCO is active, players must continuously
// move around. If the player stops moving or does not move enough, they will take half a heart of damage. Disco is a
// temporary disaster and will only last until the end of the wave." Bij stilstaan: "DISCO! You took damage because you
// stopped moving!"
// - Elke tick wordt de horizontale afstand gemeten tussen waar je nu bent en waar je 1 s geleden was (glijdend venster).
//   Minder dan `minAfstand` blokken = niet genoeg bewegen: ½ hart (1 hp), daarna `wacht` ticks rust voor de volgende klap.
//   Heen en weer op één plek of op en neer springen telt dus niet: alleen echt verplaatsen telt.
// - Na de start en na een respawn heb je `speling` ticks de tijd om op gang te komen (het venster vult zich dan ook).
// - Tijdelijk: duurt tot het einde van de golf (er zijn nog geen golven: tot hij uitgezet wordt).
// - Sfeer zonder flits: de actiebalk onderin wisselt van kleur op de maat (alleen tekst, geen schermflits).
//   Schade geeft kort de waarschuwing (ctx.melding) in plaats van de disco-tekst. Verder niets in de wereld.
// - Zuinig: 1 afstandsvergelijking per tick; de actiebalk (balk(), gedeeld met andere rampen) verandert per `maat` ticks.

export const DISCO = {
  venster: 20,          // ticks (1 s) waarover de verplaatsing gemeten wordt
  minAfstand: 1.8,      // blokken horizontaal verplaatst in dat venster (lopen is ±4,3 blok/s, sprinten ±5,6)
  speling: 60,          // ticks (3 s) speling na de start en na een respawn
  wacht: 20,            // ticks tussen twee klappen (1 s) bij blijven stilstaan
  schade: 1,            // hp = ½ hart
  maat: 4,              // ticks per kleurwissel in de actiebalk (0,2 s)
  waarschuwing: 1.5,    // s dat de waarschuwing in de actiebalk blijft
  kleuren: ['rood', 'oranje', 'geel', 'groen', 'cyaan', 'blauw', 'paars'],
};

export function disco() {
  return {
    id: 'disco',
    naam: 'Disco!',
    soort: 'secundair',   // Hypixel: tijdelijk, tot het einde van de golf
    kleur: 'paars',
    tekst: 'Blijf bewegen!',

    start(ctx, s) {
      s.xs = new Float32Array(DISCO.venster);   // ringbuffer met de plekken van de laatste seconde
      s.zs = new Float32Array(DISCO.venster);
      s.n = 0;               // ticks gemeten (tot het venster vol is)
      s.speling = DISCO.speling;
      s.wacht = 0;
      s.tik = 0;
    },

    tick(ctx, s) {
      const p = ctx.player();
      if (!p) return;
      if (p.dead) { s.n = 0; s.speling = DISCO.speling; s.wacht = 0; return; }   // na de respawn weer van voren af aan

      // Plek van 1 s geleden staat in de ring op de plek die we nu overschrijven.
      const k = s.tik++ % DISCO.venster;
      const dx = p.pos.x - s.xs[k], dz = p.pos.z - s.zs[k];
      const vol = s.n >= DISCO.venster;
      s.xs[k] = p.pos.x; s.zs[k] = p.pos.z;
      if (!vol) s.n++;

      if (s.speling > 0) s.speling--;
      else if (s.wacht > 0) s.wacht--;
      else if (vol && dx * dx + dz * dz < DISCO.minAfstand * DISCO.minAfstand) {
        if (p.damage(DISCO.schade, 'disco') > 0) {
          s.wacht = DISCO.wacht;
          ctx.melding([['DISCO! ', 'rood'], ['Je kreeg schade omdat je stilstond!', 'geel']], DISCO.waarschuwing);
        }
      }
    },

    balk(ctx, s) {
      const c = DISCO.kleuren, i = Math.floor(s.tik / DISCO.maat);
      return [['♪ ', c[i % c.length]], ['DISCO! ', c[(i + 2) % c.length]], ['Blijf bewegen!', c[(i + 4) % c.length]], [' ♪', c[(i + 6) % c.length]]];
    },
  };
}

// Voorgestelde doodsberichten voor de DOOD-tabel in disasters.html (naar de wiki):
//   disco: ['kon het ritme van Disco! niet voelen', 'danste niet mee tijdens Disco!', 'bleef stilstaan tijdens Disco!']
