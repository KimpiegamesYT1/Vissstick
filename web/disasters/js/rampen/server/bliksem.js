// Bliksem, server-deel (plan-multiplayer.md stap 6). Zonder Three.js: draait op de server (modules/disasters/rampen.js
// laadt deze map vanzelf) en in de oefenmodus in de browser. Uitleg van de ramp zelf: ../bliksem.js.
//
// De server kiest doel en tijd, de browser tekent de waarschuwing (vonken) en rekent de schade voor de eigen speler:
//   { plan: [x, z, ticks] }            nieuwe inslag in kolom (x, z), over `ticks` ticks (vonken op het hoogste blok)
//   { slag: [x, y, z], soort }         inslag op (x+0,5, y, z+0,5); het bericht gaat vóór de blokwijziging
//   { rij: [[x, z, ticks], ...] }      toestand() voor wie later binnenkomt
// Doel: "de speler" is een willekeurige levende speler; "stil" geldt per speler (wie 3 s stilstaat, krijgt de volgende).

import { explosieBlokken } from '../../explosie.js';
import { valExplosie } from '../../valblokken.js';
import { intensiteit } from '../../intensiteit.js';

export const id = 'bliksem';

export const BLIKSEM = {
  elke: [0.2, 1.5],     // s tussen twee inslagen (15 dec 2026; was 0,5–2)
  maxTegelijk: 6,       // inslagen tegelijk in de waarschuwing
  waarschuwing: 1,      // s gele vonken voor de inslag
  vonkenPerTick: 4,     // duidelijker: meer vonken per tick
  meldBereik: 12,       // blokken: binnen dit bereik ook een melding in de actiebalk
  toernooi: 24,         // willekeurige kolommen; de hoogste wint
  kansHoog: 0.45,       // hoog punt
  kansSpeler: 0.35,     // de speler (daarna de rest: willekeurig)
  spelerSpreiding: 3,   // blokken: de kolom van de speler of eentje hiernaast
  stilTijd: 3,          // s zonder je te verplaatsen ...
  stilAfstand: 1,       // ... minder dan zoveel blokken: dan is de volgende inslag zeker op jou
  straal: 2,            // schade en wegslingeren (de krater in de map is groter; zie sloopStraal hieronder)
  schade: 14,           // ±7 hartjes vlakbij
  kracht: 1.0,
  // De inslag in de map: een krater met een schacht eronder die tot sloopDiepte blokken diep smaller wordt.
  // Apart van `straal`, zodat de schade hetzelfde blijft. 10 dec 2026 groter gemaakt (was alleen een bol met straal 2);
  // 16 dec 2026 iets meer blokschade: straal 3 → 3,5, diepte 6 → 8 en de schachtbodem 1,2 → 1,4.
  sloopStraal: 3.5,
  sloopDiepte: 8,
  sloopDiepteStraal: 1.4,
  bezinken: 40,         // ms, zoals een gewone explosie
  vonkKleur: 0xffe14a,
  lucht: 0x50566a,      // iets donkerder grijs
};

// Soorten doel (voor wie het wil weten).
export const BLIKSEM_DOEL = { hoog: 0, speler: 1, stil: 2, willekeurig: 3 };

export function maakServer() {
  return {
    start(ctx, s) {
      const k = BLIKSEM.maxTegelijk;
      s.qx = new Int32Array(k); s.qz = new Int32Array(k);
      s.qt = new Int32Array(k);     // ticks tot de inslag
      s.qsoort = new Uint8Array(k);
      s.n = 0;                      // inslagen in de waarschuwing
      s.wacht = Math.round(BLIKSEM.elke[0] * ctx.tps);   // de eerste na ±0,8 s
      s.stil = new Map();           // spelerId -> { x, z, ticks } (ijkpunt en hoe lang hij er al staat)
      s.laatsteDoel = -1;           // soort doel van de laatste inslag
    },

    // Laatste 20 s van het spel (golven.js, eindfase): heftiger. 15 dec 2026.
    eindfase(ctx, s) { s.eind = true; s.wacht = Math.min(s.wacht, 1); },   // 2× zo vaak

    tick(ctx, s) {
      const w = ctx.world;
      const [sx, , sz] = w.size;
      const area = sx * sz;
      const rnd = ctx.random;
      const spelers = ctx.spelers();

      // Stilstaan, per speler: de plek waar je 3 s geleden stond is het ijkpunt; ga je er 1 blok van weg, dan begint het opnieuw.
      let stilste = null;
      for (const p of spelers) {
        let r = s.stil.get(p.id);
        if (!r) s.stil.set(p.id, r = { x: p.pos.x, z: p.pos.z, ticks: 0 });
        else if (Math.hypot(p.pos.x - r.x, p.pos.z - r.z) >= BLIKSEM.stilAfstand) { r.x = p.pos.x; r.z = p.pos.z; r.ticks = 0; }
        else r.ticks++;
        if (r.ticks >= BLIKSEM.stilTijd * ctx.tps && (!stilste || r.ticks > stilste.r.ticks)) stilste = { p, r };
      }
      if (s.stil.size > spelers.length + 8) for (const id of s.stil.keys()) if (!spelers.some(p => p.id === id)) s.stil.delete(id);

      // Nieuwe inslag plannen.
      if (--s.wacht <= 0 && s.n < BLIKSEM.maxTegelijk) {
        const t = BLIKSEM.elke;
        s.wacht = Math.max(1, Math.round((t[0] + rnd() * (t[1] - t[0])) * ctx.tps / (s.eind ? 2 : 1) / intensiteit(ctx)));
        let soort = BLIKSEM_DOEL.willekeurig, c = -1;
        if (stilste) {
          soort = BLIKSEM_DOEL.stil;
          c = kolomSpeler(w, stilste.p, 0, rnd);
          stilste.r.ticks = 0; s.stil.delete(stilste.p.id);   // ijkpunt opnieuw
        } else {
          const r = rnd();
          if (r < BLIKSEM.kansHoog) {
            soort = BLIKSEM_DOEL.hoog;
            let beste = 0;
            for (let i = 0; i < BLIKSEM.toernooi; i++) {
              const q = (rnd() * area) | 0;
              if (w.roof[q] > beste) { beste = w.roof[q]; c = q; }
            }
          } else if (spelers.length && r < BLIKSEM.kansHoog + BLIKSEM.kansSpeler) {
            soort = BLIKSEM_DOEL.speler;
            c = kolomSpeler(w, spelers[(rnd() * spelers.length) | 0], BLIKSEM.spelerSpreiding, rnd);
          }
        }
        if (c < 0 || !w.roof[c]) {   // geen doel gevonden: willekeurige kolom met blokken
          if (soort !== BLIKSEM_DOEL.stil && soort !== BLIKSEM_DOEL.speler) soort = BLIKSEM_DOEL.willekeurig;
          c = -1;
          for (let i = 0; i < 16 && c < 0; i++) { const q = (rnd() * area) | 0; if (w.roof[q]) c = q; }
        }
        if (c >= 0) {
          const i = s.n++;
          s.qx[i] = c % sx; s.qz[i] = (c / sx) | 0;
          s.qt[i] = Math.round(BLIKSEM.waarschuwing * ctx.tps);
          s.qsoort[i] = soort;
          ctx.zend({ plan: [s.qx[i], s.qz[i], s.qt[i]] });
        }
      }

      // Waarschuwing en inslag. Wie af is, wordt uit de rij gehaald (de rest schuift op).
      let lijst = null;
      for (let i = 0; i < s.n; i++) {
        const x = s.qx[i], z = s.qz[i];
        if (--s.qt[i] > 0) continue;
        const top = w.roof[z * sx + x];   // het hoogste blok kan intussen weg of hoger zijn
        if (top) {
          if (!lijst) lijst = [];
          ctx.zend({ slag: [x, top, z], soort: s.qsoort[i] });   // eerst het bericht, de blokken zijn nog heel
          const van = lijst.length;
          explosieBlokken(w, x + 0.5, top, z + 0.5, {
            straal: BLIKSEM.sloopStraal, diepte: BLIKSEM.sloopDiepte, diepteStraal: BLIKSEM.sloopDiepteStraal,
            verzamel: lijst, random: rnd,
          });
          valExplosie(ctx, x + 0.5, top, z + 0.5, lijst, van);   // een paar blokken vliegen weg (blokken staan nog)
          s.laatsteDoel = s.qsoort[i];
        }
        s.n--;
        for (let j = i; j < s.n; j++) { s.qx[j] = s.qx[j + 1]; s.qz[j] = s.qz[j + 1]; s.qt[j] = s.qt[j + 1]; s.qsoort[j] = s.qsoort[j + 1]; }
        i--;
      }
      if (lijst && lijst.length) ctx.change(lijst, { settle: BLIKSEM.bezinken });
    },

    toestand(ctx, s) {
      const rij = [];
      for (let i = 0; i < s.n; i++) rij.push([s.qx[i], s.qz[i], s.qt[i]]);
      return { rij };
    },
  };
}

// De kolom van de speler, of eentje binnen `spreiding` blokken.
function kolomSpeler(w, p, spreiding, rnd) {
  const [sx, , sz] = w.size;
  const x = Math.min(sx - 1, Math.max(0, Math.floor(p.pos.x + (rnd() * 2 - 1) * spreiding)));
  const z = Math.min(sz - 1, Math.max(0, Math.floor(p.pos.z + (rnd() * 2 - 1) * spreiding)));
  return z * sx + x;
}
