// Bliksem (Lightning): "slaat in op hoge punten en direct op spelers; de inslag vernietigt en slingert blokken weg.
// Willekeurige spelers en spelers die niet bewegen worden gericht geraakt; ~1 s van tevoren gele deeltjes."
// Blijft tot het einde van het potje.
// - Elke 1,5-3 s een nieuwe inslag (hooguit 4 tegelijk in de waarschuwing). Het doel ligt vast zodra de waarschuwing begint:
//   wie op tijd wegloopt (of onder dak komt), ontloopt hem.
// - Doel: 50% hoog punt (toernooi: de hoogste van 24 willekeurige kolommen), 30% de speler (zijn kolom of een kolom
//   binnen 3 blokken), de rest een willekeurige kolom met blokken. Heeft de speler zich 3 s lang minder dan 1 blok
//   verplaatst, dan is de volgende inslag zeker op hem. Altijd op het hoogste blok van de kolom (world.roof): wie onder
//   een dak staat, wordt dus niet geraakt (het dak wel).
// - Inslag: kleine explosie (straal 2) met schade en wegslingeren, en een paar blokken die wegvliegen; geen vuur.
//
// Zuinig met rekenwerk (zie docs/disasters/rampen.md):
// - Doel kiezen kost ±50 opzoekingen in world.roof per inslag (geen voorberekening, geen lijsten per tick).
// - De wachtrij is vier vaste plekjes in typed arrays: geen allocaties per tick. Alleen de inslag zelf maakt een lijstje
//   voor de blokken die weg gaan, en alle inslagen van één tick gaan in één ctx.change (één keer licht en chunks bijwerken).
// - Het beeld (vonken, straal) zit in ctx.effecten: elk één InstancedMesh, 0 draw calls als er niets is. Geen lampen,
//   geen schermflits.

import { explodeer } from '../explosie.js';

export const BLIKSEM = {
  elke: [1.5, 3],       // s tussen twee inslagen
  maxTegelijk: 4,       // inslagen tegelijk in de waarschuwing
  waarschuwing: 1,      // s gele vonken voor de inslag
  vonkenPerTick: 2,
  toernooi: 24,         // willekeurige kolommen; de hoogste wint
  kansHoog: 0.5,        // hoog punt
  kansSpeler: 0.3,      // de speler (daarna de rest: willekeurig)
  spelerSpreiding: 3,   // blokken: de kolom van de speler of eentje hiernaast
  stilTijd: 3,          // s zonder je te verplaatsen ...
  stilAfstand: 1,       // ... minder dan zoveel blokken: dan is de volgende inslag zeker op jou
  straal: 2,
  schade: 10,           // ±5 hartjes vlakbij
  kracht: 1.0,
  bezinken: 40,         // ms, zoals een gewone explosie
  vonkKleur: 0xffe14a,
  lucht: 0x50566a,      // iets donkerder grijs
};

// Soorten doel (voor wie het wil weten).
export const BLIKSEM_DOEL = { hoog: 0, speler: 1, stil: 2, willekeurig: 3 };

export function bliksem() {
  return {
    id: 'bliksem',
    naam: 'Bliksem',
    soort: 'primair',
    kleur: 'geel',
    tekst: 'Blijf in beweging en zoek een dak!',

    start(ctx, s) {
      const k = BLIKSEM.maxTegelijk;
      s.qx = new Int32Array(k); s.qz = new Int32Array(k);
      s.qt = new Int32Array(k);     // ticks tot de inslag
      s.qsoort = new Uint8Array(k);
      s.n = 0;                      // inslagen in de waarschuwing
      s.wacht = Math.round(BLIKSEM.elke[0] * ctx.tps);   // de eerste na ±1,5 s
      s.stilTicks = 0;
      s.refX = s.refZ = 0; s.refOk = false;
      s.laatsteDoel = -1;           // soort doel van de laatste inslag
      ctx.lucht?.tint(BLIKSEM.lucht, 0.7);
    },

    tick(ctx, s) {
      const w = ctx.world;
      const [sx, , sz] = w.size;
      const area = sx * sz;
      const p = ctx.player();
      const leeft = p && !p.dead;

      // Stilstaan: de plek waar je 3 s geleden stond is het ijkpunt; ga je er 1 blok van weg, dan begint het opnieuw.
      if (leeft) {
        if (!s.refOk || Math.hypot(p.pos.x - s.refX, p.pos.z - s.refZ) >= BLIKSEM.stilAfstand) {
          s.refX = p.pos.x; s.refZ = p.pos.z; s.refOk = true; s.stilTicks = 0;
        } else s.stilTicks++;
      }

      // Nieuwe inslag plannen.
      if (--s.wacht <= 0 && s.n < BLIKSEM.maxTegelijk) {
        const t = BLIKSEM.elke;
        s.wacht = Math.round((t[0] + Math.random() * (t[1] - t[0])) * ctx.tps);
        let soort = BLIKSEM_DOEL.willekeurig, c = -1;
        if (leeft && s.stilTicks >= BLIKSEM.stilTijd * ctx.tps) {
          soort = BLIKSEM_DOEL.stil;
          c = kolomSpeler(w, p, 0);
          s.stilTicks = 0; s.refOk = false;
        } else {
          const r = Math.random();
          if (r < BLIKSEM.kansHoog) {
            soort = BLIKSEM_DOEL.hoog;
            let beste = 0;
            for (let i = 0; i < BLIKSEM.toernooi; i++) {
              const q = (Math.random() * area) | 0;
              if (w.roof[q] > beste) { beste = w.roof[q]; c = q; }
            }
          } else if (leeft && r < BLIKSEM.kansHoog + BLIKSEM.kansSpeler) {
            soort = BLIKSEM_DOEL.speler;
            c = kolomSpeler(w, p, BLIKSEM.spelerSpreiding);
          }
        }
        if (c < 0 || !w.roof[c]) {   // geen doel gevonden: willekeurige kolom met blokken
          if (soort !== BLIKSEM_DOEL.stil && soort !== BLIKSEM_DOEL.speler) soort = BLIKSEM_DOEL.willekeurig;
          c = -1;
          for (let i = 0; i < 16 && c < 0; i++) { const q = (Math.random() * area) | 0; if (w.roof[q]) c = q; }
        }
        if (c >= 0) {
          const i = s.n++;
          s.qx[i] = c % sx; s.qz[i] = (c / sx) | 0;
          s.qt[i] = Math.round(BLIKSEM.waarschuwing * ctx.tps);
          s.qsoort[i] = soort;
        }
      }

      // Waarschuwing en inslag. Wie af is, wordt uit de rij gehaald (de rest schuift op).
      let lijst = null;
      for (let i = 0; i < s.n; i++) {
        const x = s.qx[i], z = s.qz[i];
        const top = w.roof[z * sx + x];   // het hoogste blok kan intussen weg of hoger zijn
        if (--s.qt[i] > 0) {
          ctx.effecten?.vonken(x + 0.5, top, z + 0.5, BLIKSEM.vonkenPerTick, BLIKSEM.vonkKleur);
          continue;
        }
        if (top) {
          if (!lijst) lijst = [];
          ctx.effecten?.bliksem(x + 0.5, top, z + 0.5);
          explodeer(ctx, x + 0.5, top, z + 0.5, { straal: BLIKSEM.straal, schade: BLIKSEM.schade, kracht: BLIKSEM.kracht, oorzaak: 'bliksem', verzamel: lijst, sloop: true });
          s.laatsteDoel = s.qsoort[i];
        }
        s.n--;
        for (let j = i; j < s.n; j++) { s.qx[j] = s.qx[j + 1]; s.qz[j] = s.qz[j + 1]; s.qt[j] = s.qt[j + 1]; s.qsoort[j] = s.qsoort[j + 1]; }
        i--;
      }
      if (lijst && lijst.length) ctx.change(lijst, { settle: BLIKSEM.bezinken });
    },

    stop(ctx) {
      ctx.lucht?.tint(null);
    },
  };
}

// De kolom van de speler, of eentje binnen `spreiding` blokken; -1 als er niets staat.
function kolomSpeler(w, p, spreiding) {
  const [sx, , sz] = w.size;
  const x = Math.min(sx - 1, Math.max(0, Math.floor(p.pos.x + (Math.random() * 2 - 1) * spreiding)));
  const z = Math.min(sz - 1, Math.max(0, Math.floor(p.pos.z + (Math.random() * 2 - 1) * spreiding)));
  return z * sx + x;
}
