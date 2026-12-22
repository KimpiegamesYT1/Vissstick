// Weerwolf (#27), zoals bij Hypixel (Werewolf): "One player becomes the werewolf: immune to disasters, with a sword,
// jump boost and a compass to the nearest player. He wins if everyone else dies." Zie docs/disasters/onderzoek.md §4/4b
// en docs/disasters/pvp.md.
//
// Wat draait waar (plan-rampen-server.md): het SERVER-deel (server/weerwolf.js) kiest één willekeurige levende speler,
// houdt de rol bij en stopt de ramp als de weerwolf dood of weg is. Dit BROWSER-deel past de rol toe op de eigen speler,
// tekent de titel/het kompas en rekent de PvP-schade van de eigen speler uit (health is client-side).
//
// - De weerwolf krijgt op zijn eigen browser `player.snelheid`, `player.sprong` en `player.rampImmuun = true`; bij
//   stoppen, dood of een nieuwe rol gaan die terug naar hun oude waarden.
// - Immuniteit blokkeert in player.js ALLE schade behalve val, void en test, dus ook PvP. Daarom zet de ontvanger-
//   handler zijn `rampImmuun` heel even uit, past de klap toe en zet hem daarna terug. Alleen het doelwit past schade
//   toe (`m.doel === ctx.ikId()`); de server stuurt het bericht ook alleen naar het doelwit.
// - Alle spelers mogen elkaar slaan (ctx.pvp, één detectie per klik, niet door muren). De server controleert met
//   geldigeRaak + magSlaan en stuurt ook de plek van de aanvaller mee, zodat de klap een zetje geeft.
// - De actiebalk toont voor iedereen de rol; de weerwolf ziet in plaats daarvan een klein kompas naar de dichtstbijzijnde
//   levende speler (afstand + pijl voor/achter/links/rechts). Zonder ctx.andere (oefenmodus, Node-test) is er geen doel.
// - Oefenmodus: de enige speler wordt weerwolf, heeft geen doelwitten en de ramp blijft tot hij stopt.
// - Kleine treffereffecten: een paar rode vonken bij de eigen speler. Geen eigen tekenwerk of allocaties per tick.

import { WEERWOLF, maakServer } from './server/weerwolf.js';
import { pvpTreffer } from '../pvp.js';

export { WEERWOLF };

const W = WEERWOLF;

// De AndereSpelers van de pagina (ctx.andere), met een kleine terugval op ctx.ander voor een oudere ctx-vorm.
function andereSpelers(ctx) {
  const a = ctx?.andere || ctx?.ander;
  if (!a) return null;
  if (a.spelers instanceof Map) return a.spelers;
  if (a instanceof Map) return a;
  return null;
}

// Dichtstbijzijnde levende, niet-toeschouwerspeler (niet jezelf). Geeft { d, x, z } of null.
function dichtstbij(ctx) {
  const p = ctx.player?.();
  const lijst = andereSpelers(ctx);
  if (!p?.pos || !lijst?.size) return null;
  const ik = ctx.ikId?.();
  let beste = null, bd = Infinity;
  for (const sp of lijst.values()) {
    if (!sp || sp.id === ik || sp.levend === false) continue;
    const z = sp.zicht || sp;
    if (!z || z.geest || !Number.isFinite(z.x + z.y + z.z)) continue;
    const d = Math.hypot(z.x - p.pos.x, z.y - p.pos.y, z.z - p.pos.z);
    if (d < bd) { bd = d; beste = { d, x: z.x, z: z.z }; }
  }
  return beste;
}

// Pijl en woord ten opzichte van waar de speler kijkt. yaw 0 kijkt naar -z (zoals in pvp.js).
function pijl(ctx, doel) {
  const p = ctx.player?.();
  if (!p?.pos) return '?';
  const dx = doel.x - p.pos.x, dz = doel.z - p.pos.z;
  const yaw = p.invoer?.yaw ?? 0;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);   // vooruit
  const rx = Math.cos(yaw), rz = -Math.sin(yaw);    // rechts
  const voor = dx * fx + dz * fz, zij = dx * rx + dz * rz;
  if (Math.abs(voor) >= Math.abs(zij)) return voor >= 0 ? '↑ vooruit' : '↓ achter';
  return zij >= 0 ? '→ rechts' : '← links';
}

// ---------- Speler-modifiers ----------

function zetBuff(p, s) {
  if (s.gebufft || !p) return;
  s.oud = { snelheid: p.snelheid, sprong: p.sprong };
  s.gebufft = true;
  p.snelheid = W.snelheid;
  p.sprong = W.sprong;
  p.rampImmuun = true;
}

function haalBuff(p, s) {
  if (!s.gebufft) return;
  s.gebufft = false;
  if (p) {
    p.snelheid = s.oud?.snelheid ?? 1;
    p.sprong = s.oud?.sprong ?? 1;
    p.rampImmuun = false;
  }
  s.oud = null;
}

// Pas de rol toe (van { soort: 'rol' } of van toestand() voor een laatkomer) en zet de titel voor iedereen.
function zetRol(ctx, s, wolfId, naam) {
  const ik = ctx.ikId?.();
  const eigen = !!ik && wolfId === ik;
  if (!eigen) haalBuff(ctx.player?.(), s);   // een oude rol (kan normaal niet) netjes terugzetten
  s.wolf = wolfId;
  s.naam = typeof naam === 'string' ? naam : '';
  s.aan = true;
  if (eigen) {
    const p = ctx.player?.();
    if (p && !p.dead) zetBuff(p, s);
  }
  const wie = s.naam || 'Iemand';
  const regel = eigen ? 'Jij bent de weerwolf — jaag iedereen op!' : `${wie} is de weerwolf!`;
  ctx.hud?.title([['WEERWOLF!', 'rood']], regel, { stay: 4, accent: 'rood', geluid: 'ui_alarm' });
  ctx.melding?.([['WEERWOLF! ', 'rood'], [regel, 'wit']], 4, null);
}

export function weerwolf() {
  return {
    id: 'weerwolf',
    naam: 'Weerwolf',
    soort: 'secundair',
    kleur: 'rood',
    tekst: 'Eén speler is de weerwolf — jaag of vlucht!',

    server: maakServer(),

    start(ctx, s) {
      s.wolf = null;        // id van de weerwolf (van de server)
      s.naam = '';
      s.aan = false;        // pas aan zodra de rol binnen is
      s.gebufft = false;    // staan de modifiers nu op de eigen speler?
      s.oud = null;         // de oude snelheid/sprong om terug te zetten
      // Alle spelers mogen elkaar slaan. De callback meldt alleen de treffer; de server controleert.
      ctx.pvp?.registreer('weerwolf', (doel, c) => {
        if (typeof doel !== 'string' || !doel) return;
        c.naarServer('weerwolf', { soort: 'raak', doel });
      });
    },

    ontvang(ctx, s, m) {
      if (!m || typeof m !== 'object') return;

      // Rolbericht (start) of toestand() voor een laatkomer.
      if (typeof m.weerwolf === 'string' && m.weerwolf) {
        zetRol(ctx, s, m.weerwolf, m.naam);
        return;
      }

      // De weerwolf is dood of weg: de rol stopt, de server stopt de ramp hierna.
      if (m.dood !== undefined) {
        haalBuff(ctx.player?.(), s);
        s.aan = false;
        return;
      }

      if (m.soort !== 'geraakt') return;
      if (m.doel !== ctx.ikId?.()) return;   // alleen het doelwit past schade toe

      const schade = Number.isFinite(m.schade) ? Math.max(0, m.schade) : 0;
      if (!(schade > 0)) return;
      const p = ctx.player?.();
      if (!p || p.dead) return;

      // De weerwolf is immuun voor rampen, maar een klap van een speler moet er wél door: zet rampImmuun heel even
      // uit. Bij een dodelijke klap blijft hij uit (de ramp stopt en de speler is dood). pvpTreffer doet de schade,
      // het zetje weg van de aanvaller en de rode vonken.
      const was = p.rampImmuun;
      if (was) p.rampImmuun = false;
      pvpTreffer(ctx, schade, { van: m.van, oorzaak: typeof m.oorzaak === 'string' && m.oorzaak ? m.oorzaak : W.oorzaakSlachtoffer });
      if (p.dead) {
        haalBuff(p, s);
        if (s.wolf === ctx.ikId?.()) s.aan = false;   // de rol is voorbij; de server stuurt zo { dood }
      } else if (was) p.rampImmuun = true;
    },

    tick(ctx, s) {
      const p = ctx.player?.();
      if (!p) return;
      const eigen = !!s.wolf && s.wolf === ctx.ikId?.();
      if (!eigen) { if (s.gebufft) haalBuff(p, s); return; }
      if (p.dead) { haalBuff(p, s); return; }
      // Ook na een resetHealth()/respawn (die de modifiers terugzet) weer kloppend maken.
      if (!s.gebufft) zetBuff(p, s);
      else { p.snelheid = W.snelheid; p.sprong = W.sprong; p.rampImmuun = true; }
    },

    balk(ctx, s) {
      if (!s?.aan || !s.wolf) return null;
      if (s.wolf === ctx.ikId?.()) {
        const doel = dichtstbij(ctx);
        if (!doel) return [['WEERWOLF! ', 'rood'], ['Jij bent de weerwolf — jaag iedereen op!', 'wit']];
        return [['WEERWOLF! ', 'rood'], [`${pijl(ctx, doel)} · ${Math.round(doel.d)} blok`, 'wit']];
      }
      return [['WEERWOLF! ', 'rood'], [`${s.naam || 'Iemand'} is de weerwolf!`, 'wit']];
    },

    stop(ctx, s) {
      ctx.pvp?.weg('weerwolf');
      haalBuff(ctx.player?.(), s);
      s.aan = false;
      s.wolf = null;
      s.naam = '';
    },
  };
}
