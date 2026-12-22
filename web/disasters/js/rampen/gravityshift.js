// Gravity Shift: je zweeft. Springen (spatie) laat je omlaag gaan en sluipen (shift; in deze codebase is shift
// eigenlijk sprint en Ctrl/C sluipen, dus we doen beide als stijgknop) laat je sneller omhoog gaan. De besturing is
// omgedraaid, waardoor je makkelijk ergens af valt of ergens tegenaan vliegt.
// - Natuurkunde in js/player.js: zolang player.gravityShift aan staat en de speler leeft, is er geen zwaartekracht
//   (ook niet in water/lava), duwt spatie omlaag, duwen sluipen/shift omhoog en dempt de hoogtesnelheid zonder
//   invoer naar 0 (je blijft hangen). Horizontaal blijft WASD normaal; sluipen vertraagt niet, beschermt niet tegen
//   van randen lopen en er wordt niet gesprint. Ladders en zwemmen worden in deze modus door de omgekeerde
//   hoogtebesturing overruled; lava brandt en verstikken/verdrinken/void werken gewoon. Tijdens het zweven is er geen
//   valschade; de snelheid is begrensd. Dood of toeschouwer: geen effect (dode speler valt weer normaal); na een
//   respawn komt de modus terug zolang de ramp loopt.
// - Einde: de server kiest 25-35 s en stopt de ramp zelf ({ einde: true } vlak voor het stoppen). Bij stop (ook via het
//   menu of stopAll) roept de browser player.stopGravityShift() aan: de modus gaat uit en wie nog hoog in de lucht
//   hangt, krijgt een veilige landing (begrensde daalsnelheid en geen valschade tot de grond/water/ladder).
// - Berichten: server -> browser via ontvang: { duur } (ticks) en { einde: true }; toestand() voor laatkomers geeft
//   { duur, nu }. Berichten van browser naar server: geen.
// - HUD: de manager toont de titel bij de start; start() meldt "GRAVITY SHIFT! Spatie = omlaag · Shift = omhoog" in
//   de actiebalk en balk() houdt de uitleg + resterende tijd zichtbaar. Subtiel beeld: een lichte paarse tint van
//   lucht/mist via ctx.lucht.tint; bij stop weer weg. Geen eigen meshes, geen blokwijzigingen, geen allocaties in het
//   gewone tick-pad.

import { GRAVITYSHIFT, maakServer } from './server/gravityshift.js';

export { GRAVITYSHIFT };

const TINT = 0x9b8cff, TINT_MATE = 0.16;

// Zet de Player-modus aan voor de levende eigen speler (en ruimt een eventuele veilige landing van daarvoor op).
function zetAan(p) {
  if (!p) return;
  if (!p.gravityShift) {
    p.gravityShift = true;
    p.zachteLanding = false;
    p.fallDistance = 0;
  }
}

// Online draait het server-deel op de server (duur en einde); het effect en de HUD zitten hier in de browser.
export function gravityshift() {
  return {
    id: 'gravityshift',
    naam: 'Gravity Shift',
    soort: 'secundair',   // tijdelijk, stopt vanzelf (geen golf-duur nodig)
    kleur: 'paars',
    tekst: 'Je zweeft! Spatie = omlaag, Shift = omhoog',
    // Voorstel voor de DOOD-tabel in disasters.html (Gravity Shift doodt zelf niet; vooral de leegte komt voor).
    doodsberichten: ['viel uit de lucht tijdens Gravity Shift', 'kon de omgekeerde besturing niet aan',
      'vloog tijdens Gravity Shift ergens tegenaan'],

    server: maakServer(),

    start(ctx, s) {
      s.duur = Infinity;   // de server zegt hoe lang (ontvang)
      s.nu = 0;
      const p = ctx.player();
      if (p && !p.dead) zetAan(p);
      ctx.lucht?.tint(TINT, TINT_MATE, 0);
      ctx.effecten?.sfeer?.('gravityshift', 'zweef', 0.9);
      ctx.effecten?.sfeer?.('gravityshift-blok', 'zweefblok', 1);
      if (p && !p.dead) ctx.effecten?.ring?.(p.pos.x, p.pos.y + 0.2, p.pos.z, 14, 1.2, 0x9a6cff, 0.8);
      ctx.melding?.([['GRAVITY SHIFT! ', 'paars'], ['Spatie = omlaag · Shift = omhoog', 'geel']], GRAVITYSHIFT.melding);
    },

    // Bericht van het server-deel: { duur } bij de start, { einde: true } vlak voor het stoppen, of toestand { duur, nu }.
    ontvang(ctx, s, m) {
      if (!m || typeof m !== 'object') return;
      if (m.einde) {
        ctx.melding?.([['GRAVITY SHIFT! ', 'paars'], ['De zwaartekracht is terug!', 'groen']], GRAVITYSHIFT.einde);
        ctx.hud?.message?.([['GRAVITY SHIFT! ', 'paars'], ['De zwaartekracht is terug!', 'groen']]);
        return;
      }
      if (Number.isFinite(m.duur)) s.duur = Math.max(0, Math.round(m.duur));
      if (Number.isFinite(m.nu)) s.nu = Math.max(0, Math.round(m.nu));
    },

    tick(ctx, s) {
      if (s.duur !== Infinity && s.nu < s.duur) s.nu++;
      const p = ctx.player();
      if (p && !p.dead) {
        if (!p.gravityShift) zetAan(p);   // ook na een respawn (resetHealth zette de vlag uit)
      } else if (p && p.gravityShift) {
        // Dood of toeschouwer: geen effect; een dode speler valt weer normaal.
        p.gravityShift = false;
        p.zachteLanding = false;
      }
    },

    balk(ctx, s) {
      if (!s) return null;
      const p = ctx.player?.();
      if (p && p.dead) return null;
      const rest = Number.isFinite(s.duur) ? Math.max(0, Math.ceil((s.duur - s.nu) / (ctx.tps || 20))) : null;
      return [['GRAVITY SHIFT! ', 'paars'], ['Spatie ↓ · Shift ↑', 'wit'], [rest == null ? '' : ' · nog ' + rest + ' s', 'grijs']];
    },

    stop(ctx) {
      ctx.lucht?.tint(null);
      ctx.effecten?.sfeer?.('gravityshift', null);
      ctx.effecten?.sfeer?.('gravityshift-blok', null);
      const p = ctx.player();
      if (p?.gravityShift) p.stopGravityShift();
    },
  };
}

// Voorgestelde DOOD-tabel-regel in disasters.html: gravityshift: doodsberichten (zie hierboven).
