// Hete aardappel (Hot Potato), zoals bij Hypixel: één speler heeft de hete aardappel en geeft hem door door iemand te
// slaan. De drager is sneller. Wie hem op het einde nog heeft, ontploft; de knal raakt ook spelers vlakbij.
// Zie docs/disasters/onderzoek.md §4/4b en docs/disasters/pvp.md.
//
// Wat draait waar:
// - Server-deel (server/heteaardappel.js): kiest de drager, houdt de tijd bij, controleert een treffer (afstand,
//   levend, cooldown via pvp-hulp.js), geeft door en laat de aardappel ontploffen (drager dood, schadeberichten).
// - Browser-deel (hier): meldt een treffer van de eigen speler via ctx.pvp, zet de snelheid van de lokale drager op
//   `HETEAARDAPPEL.snelheid`, toont de titel/actiebalk en past de eigen schade en duw toe als de server dat zegt.
// - De knal is alleen beeld (ctx.effecten); de server verandert geen blokken. Elke browser tekent hem als hij binnen
//   `gezicht` blokken is.
//
// HUD: bij het krijgen een titel; de drager ziet een aftelling in de actiebalk, de rest "Hete aardappel bij <naam>".
// Geen geluid (dat is een aparte fase). De ramp stopt zichzelf: de server geeft 'klaar' na de knal.

import { explosieBeeld } from '../explosie.js';
import { HETEAARDAPPEL, maakServer } from './server/heteaardappel.js';

export { HETEAARDAPPEL };

const H = HETEAARDAPPEL;

// Seconden dat de ramp nog duurt (de server telt in ticks).
function seconden(ctx, rest) {
  const t = Number.isFinite(ctx?.tps) && ctx.tps > 0 ? ctx.tps : 20;
  return Math.max(0, Math.ceil(rest / t));
}

export function heteaardappel() {
  return {
    id: 'heteaardappel',
    naam: 'Hete aardappel',
    soort: 'secundair',       // Hypixel: tijdelijk, en maar één speler is de drager
    kleur: 'rood',
    tekst: 'Geef de hete aardappel door voordat hij ontploft!',

    server: maakServer(),

    start(ctx, s) {
      s.drager = null;
      s.naam = '';
      s.rest = 0;
      s.aan = false;          // is er al een drager-bericht van de server?
      s.ontploft = false;
      s.snelheidAan = false;  // hebben wij player.snelheid veranderd?
      // De aanvaller detecteert de treffer; de server controleert hem en geeft de aardappel pas dan door.
      ctx.pvp?.registreer('heteaardappel', (doel, c) => c.naarServer('heteaardappel', { soort: 'raak', doel }));
    },

    tick(ctx, s) {
      if (s.ontploft) return 'klaar';
      if (s.aan && s.rest > 0) s.rest--;
      const p = ctx.player?.();
      const ik = typeof ctx.ikId === 'function' ? ctx.ikId() : null;
      const drager = s.aan && s.drager != null && s.drager === ik;
      if (drager && p && !p.dead) {
        if (p.snelheid !== H.snelheid) p.snelheid = H.snelheid;
        s.snelheidAan = true;
      } else if (s.snelheidAan) {
        // Niet meer de drager, of dood: de versnelling hoort bij de aardappel en gaat er weer af.
        if (p) p.snelheid = 1;
        s.snelheidAan = false;
      }
    },

    // Actiebalk: de drager ziet de aftelling en de opdracht, de rest ziet bij wie de aardappel is.
    balk(ctx, s) {
      if (!s?.aan || s.drager == null) return null;
      const ik = typeof ctx.ikId === 'function' ? ctx.ikId() : null;
      if (s.drager === ik) return [['HETE AARDAPPEL! ', 'rood'], ['Sla iemand! · nog ' + seconden(ctx, s.rest) + ' s', 'geel']];
      return [['Hete aardappel bij ', 'geel'], [s.naam || 'iemand', 'rood']];
    },

    ontvang(ctx, s, m) {
      if (!m || typeof m !== 'object') return;

      // De knal: alleen beeld, als hij binnen `gezicht` blokken van de eigen speler is.
      if (Array.isArray(m.ontplof)) {
        const [x, y, z] = m.ontplof;
        s.ontploft = true;
        s.aan = false;
        s.drager = null;
        s.rest = 0;
        const p = ctx.player?.();
        if (s.snelheidAan) { if (p) p.snelheid = 1; s.snelheidAan = false; }
        if (p?.pos && [x, y, z].every(Number.isFinite)) {
          const d = Math.hypot(p.pos.x - x, p.pos.y - y, p.pos.z - z);
          if (d <= H.gezicht && ctx.effecten) {
            if (ctx.world) explosieBeeld(ctx, x, y + 0.9, z, H.straal);
            else ctx.effecten.explosie(x, y + 0.9, z, H.straal);
            ctx.effecten.vonken?.(x, y + 0.9, z, 10, 0xff8a1a);
          }
        }
        return;
      }

      // Een (nieuwe) drager van de server. De browser telt de ticks zelf verder af.
      if (typeof m.drager === 'string' && m.drager) {
        const was = s.drager;
        const ik = typeof ctx.ikId === 'function' ? ctx.ikId() : null;
        s.drager = m.drager;
        s.naam = typeof m.naam === 'string' ? m.naam : '';
        s.rest = Number.isFinite(m.rest) ? Math.max(0, Math.min(36000, Math.floor(m.rest))) : 0;
        s.aan = true;
        s.ontploft = false;
        const nu = m.drager === ik;
        if (!nu && s.snelheidAan) {
          const p = ctx.player?.();
          if (p) p.snelheid = 1;
          s.snelheidAan = false;
        }
        if (nu && was !== m.drager) {
          // Titel bij het krijgen (ook voor een laatkomer die de drager blijkt te zijn).
          ctx.hud?.title('Hete aardappel!', 'Sla iemand om hem door te geven!', { stay: 2.2, accent: 'rood', kicker: 'Ramp', geluid: 'ui_alarm' });
          ctx.melding([['HETE AARDAPPEL! ', 'rood'], ['Sla iemand om hem door te geven!', 'geel']], 2.2, null);
        } else if (!nu && was === ik) {
          ctx.melding([['Je gaf de hete aardappel door!', 'groen']], 1.5, 'ui_goed');
        }
        return;
      }

      // Eigen schade en duw na de knal. De server stuurt dit alleen naar het doelwit; wij controleren het toch.
      if (m.doel !== (typeof ctx.ikId === 'function' ? ctx.ikId() : null)) return;
      const p = ctx.player?.();
      if (!p || !p.pos || p.dead || !Number.isFinite(m.schade) || m.schade <= 0) return;
      if (Array.isArray(m.van) && m.van.length >= 3 && m.van.every(Number.isFinite)) {
        const dx = p.pos.x - m.van[0], dz = p.pos.z - m.van[2];
        const d = Math.hypot(dx, dz);
        if (d > 0.01) p.knockback(dx / d * H.duw, H.duwOmhoog, dz / d * H.duw);
      }
      p.damage(Math.min(20, m.schade), 'heteaardappel');
    },

    stop(ctx, s) {
      ctx.pvp?.weg('heteaardappel');
      const p = ctx.player?.();
      if (p && s?.snelheidAan) p.snelheid = 1;
      if (s) { s.snelheidAan = false; s.aan = false; s.drager = null; s.naam = ''; s.rest = 0; }
    },
  };
}
