// Meteorenregen (Meteor Shower), zoals bij Hypixel: "Fiery meteors rain down from above! Meteors are shot towards the map
// at random locations and directions. Meteor strikes cause explosions, which destroys and disperses blocks; ignite nearby
// blocks; and deal damage and knockback to players. Persistent." Zie docs/disasters/plan-meteoren.md.
// - Elke 1-2,5 s een meteoor, hooguit 6 tegelijk. 25% mikt binnen 8 blokken van een speler, de rest op een willekeurige
//   kolom. Hij begint buiten de map (of ruim boven de map) en vliegt recht, met een helling van 20-75 graden.
// - Elke tick een DDA van de oude naar de nieuwe stand door world.blocks: het eerste vaste blok of vloeistof is de inslag,
//   onder y 0 verdwijnt hij. Vliegt hij langs het midden van een speler, dan knalt hij daar (voltreffer). Inslag: explosie
//   (alles van één tick in één wijziging, hooguit 2 per tick) en daarna brand (js/vuurlogica.js). In water sloopt de knal
//   niets en komt er geen vuur.
// - Overal te zien: lucht-tint, sintels rond de speler, fel spoor. Het tekenen doet ctx.effecten.meteoren (zie effecten.js).
//
// Wat draait waar (plan-rampen-server.md):
// - Server-deel (server/meteoren.js): kiest de meteoren (toeval), laat ze vliegen, beslist de inslag (ook een voltreffer
//   op een speler, volgens de serverposities), haalt de blokken weg en steekt het vuur aan (gedeeld vuur per wereld).
// - Browser-deel (hier): rekent de vlucht zelf na voor het beeld (zelfde getallen, zelfde DDA), tekent, en rekent bij een
//   knal de schade en het wegslingeren voor de eigen speler (explosieSpeler) met de blokken nog heel.
// Berichten van het server-deel (zend):
//   { m: [nr, x, y, z, vx, vy, vz, sd, leeftijd] }    nieuwe meteoor (één keer, ±60 bytes)
//   { knal: [nr, x, y, z, nat, …] }                     inslagen van deze tick (eerst dit, dan de blokken; ±40 bytes per knal)
//   { weg: nr }                                         de meteoor viel de leegte in
//   toestand(): { alle: [[nr, x, y, z, vx, vy, vz, sd, leeftijd], …], vuur }   voor wie later binnenkomt
// Het vuur zelf: js/vuurlogica.js (server) en js/vuur.js (beeld). Klik op vuur: { vuurUit } naar het server-deel.
// - Geen allocaties in het gewone pad: de meteorenobjecten worden hergebruikt, de DDA schrijft in een vaste array.

import { explosieSpeler, explosieBeeld } from '../explosie.js';
import { METEOREN, maakServer, meteoorTabellen, vlieg, opInslag, HIT } from './server/meteoren.js';

export { METEOREN };

const WACHT_OP_KNAL = 10;   // ticks: zo lang blijft een meteoor die hier al insloeg staan tot de server de knal stuurt

export function meteoren() {
  return {
    id: 'meteoren',
    naam: 'Meteorenregen',
    soort: 'primair',
    kleur: 'oranje',
    tekst: 'Meteoren vallen uit de lucht!',

    server: maakServer(),

    start(ctx, s) {
      Object.assign(s, meteoorTabellen(ctx.world));
      s.m = [];
      ctx.effecten?.meteoren(s.m);
      ctx.effecten?.sfeer?.('meteoren', 'as', 0.8);
      ctx.lucht?.tint(METEOREN.tint, METEOREN.tintMate, 1);
    },

    ontvang(ctx, s, b) {
      if (Array.isArray(b.m)) voegToe(s, b.m);
      if (Array.isArray(b.alle)) { s.m.length = 0; for (const l of b.alle) if (Array.isArray(l)) voegToe(s, l); }
      if (b.vuur) ctx.vuur?.zetAlles?.(b.vuur);
      if (b.weg != null) { const k = s.m.findIndex(t => t.nr === b.weg); if (k >= 0) s.m.splice(k, 1); }
      if (Array.isArray(b.knal)) {
        const fx = ctx.effecten, k = b.knal;
        for (let j = 0; j + 4 < k.length; j += 5) {
          const nr = k[j], x = k[j + 1], y = k[j + 2], z = k[j + 3], nat = k[j + 4] === 1;
          const i = s.m.findIndex(t => t.nr === nr);
          if (i >= 0) s.m.splice(i, 1);
          explosieSpeler(ctx, x, y, z, { straal: METEOREN.straal, schade: METEOREN.schade, kracht: METEOREN.kracht, oorzaak: 'meteoren' });
          explosieBeeld(ctx, x, y, z, METEOREN.straal, !nat);
          if (fx) {
            fx.schudden?.(x, y, z, METEOREN.schudBereik);
            if (!nat) { fx.vonken(x, y, z, 14, 0xff7a1a); fx.inslag?.(x, y, z, METEOREN.straal); }
            else fx.spetters?.(x, y + 0.5, z, 24, 0x3f76e4);   // plons
          }
        }
      }
    },

    tick(ctx, s) {
      const w = ctx.world, [sx, sy, sz] = w.size, fx = ctx.effecten;
      const m = s.m;
      // Vliegen (alleen beeld): zelfde stappen als op de server. Een inslag hier zet hem stil op het raakpunt tot de knal komt.
      for (let i = m.length - 1; i >= 0; i--) {
        const t = m[i];
        if (t.inslag) {
          t.px = t.x; t.py = t.y; t.pz = t.z;
          if (++t.wacht > WACHT_OP_KNAL) m.splice(i, 1);
          continue;
        }
        if (vlieg(t, w.blocks, s.stop, sx, sy, sz)) {
          if (HIT[1] < 0) { m.splice(i, 1); continue; }
          t.inslag = true; t.wacht = 0;
          opInslag(t);
        } else if (t.y < -10 || t.leeftijd > METEOREN.maxLeeftijd) m.splice(i, 1);
      }

      // Overal te zien: gloeiende sintels rond de speler.
      const p = ctx.player();
      if (fx && p && !p.dead) fx.sintels(p.pos.x, p.pos.y + 4, p.pos.z, METEOREN.sintelRond, METEOREN.sintelPerTick);
    },

    stop(ctx, s) {
      if (s.m) s.m.length = 0;
      ctx.effecten?.meteoren(null);
      ctx.effecten?.sfeer?.('meteoren', null);
      ctx.lucht?.tint(null);
    },
  };
}

// Meteoor uit een bericht: [nr, x, y, z, vx, vy, vz, sd, leeftijd].
function voegToe(s, l) {
  const [nr, x, y, z, vx, vy, vz, sd, leeftijd = 0] = l;
  if (![x, y, z, vx, vy, vz].every(Number.isFinite) || s.m.some(t => t.nr === nr)) return;
  s.m.push({ nr, x, y, z, px: x, py: y, pz: z, vx, vy, vz, leeftijd, sd: sd || 0, inslag: false, wacht: 0 });
}
