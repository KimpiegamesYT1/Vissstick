// Disco! (Disco), zoals bij Hypixel: "Keep moving or start taking damage. While DISCO is active, players must continuously
// move around. If the player stops moving or does not move enough, they will take half a heart of damage. Disco is a
// temporary disaster and will only last until the end of the wave." Bij stilstaan: "DISCO! You took damage because you
// stopped moving!"
// - Elke tick wordt de horizontale afstand gemeten tussen waar je nu bent en waar je 1 en 2 s geleden was (glijdend
//   venster). Te dicht bij één daarvan telt als stilstaan: zo helpt ook rondjes lopen in een klein cirkeltje niet (Hypixel).
//   Minder dan `minAfstand` blokken, `marge` ticks achter elkaar = niet genoeg bewegen: ½ hart (1 hp), daarna `wacht`
//   ticks rust voor de volgende klap.
//   Heen en weer op één plek of op en neer springen telt dus niet: alleen echt verplaatsen telt.
// - Na de start en na een respawn heb je `speling` ticks de tijd om op gang te komen (het venster vult zich dan ook).
// - Tijdelijk: duurt tot het einde van de golf (er zijn nog geen golven: tot hij uitgezet wordt).
// - Sfeer zonder flits: de actiebalk onderin wisselt van kleur op de maat (alleen tekst, geen schermflits).
//   Schade geeft kort de waarschuwing (ctx.melding) in plaats van de disco-tekst. Verder niets in de wereld.
// - Muziek: js/klank/regie.js speelt de discotrack zolang de ramp duurt, op dezelfde maat als de kleuren.
// - Zuinig: 1 afstandsvergelijking per tick; de actiebalk (balk(), gedeeld met andere rampen) verandert per `maat` ticks.


import { DISCO, maakServer } from './server/disco.js';

export { DISCO };

// Online draait een minimaal server-deel (geen gedeelde keuzes); het effect zit hier in de browser.
export function disco() {
  return {
    id: 'disco',
    naam: 'Disco!',
    soort: 'secundair',   // Hypixel: tijdelijk, tot het einde van de golf
    kleur: 'paars',
    tekst: 'Blijf bewegen!',

    server: maakServer(),

    start(ctx, s) {
      s.xs = new Float32Array(DISCO.venster * DISCO.terug);   // ringbuffer met de plekken van de laatste `terug` seconden
      s.zs = new Float32Array(DISCO.venster * DISCO.terug);
      s.n = 0;               // ticks gemeten (tot het venster vol is)
      s.speling = DISCO.speling;
      s.wacht = 0;
      s.stil = 0;            // ticks achter elkaar te weinig bewogen
      s.tik = 0;
    },

    tick(ctx, s) {
      const p = ctx.player();
      if (!p) return;
      if (p.dead) { s.n = 0; s.speling = DISCO.speling; s.wacht = 0; s.stil = 0; return; }   // na de respawn weer van voren af aan

      // Ring met de plekken van de laatste `terug` seconden. Te dicht bij je plek van 1, 2 of 3 s geleden = stilstaan
      // (ook als je ertussen rondliep: terug naar een recente plek telt niet als bewegen).
      const R = DISCO.venster * DISCO.terug, k = s.tik++ % R, m2 = DISCO.minAfstand * DISCO.minAfstand;
      let stil = false;
      for (let j = 1; j <= DISCO.terug && !stil; j++) {
        if (s.n < j * DISCO.venster) break;
        const o = (k - j * DISCO.venster + R) % R;
        const dx = p.pos.x - s.xs[o], dz = p.pos.z - s.zs[o];
        stil = dx * dx + dz * dz < m2;
      }
      s.xs[k] = p.pos.x; s.zs[k] = p.pos.z;
      if (s.n < R) s.n++;

      s.stil = stil ? s.stil + 1 : 0;
      if (s.speling > 0) s.speling--;
      else if (s.wacht > 0) s.wacht--;
      else if (s.stil >= DISCO.marge) {
        if (p.damage(DISCO.schade, 'disco') > 0) {
          s.wacht = DISCO.wacht;
          ctx.melding([['DISCO! ', 'rood'], ['Je kreeg schade omdat je stilstond!', 'geel']], DISCO.waarschuwing, 'ui_fout');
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
