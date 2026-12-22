// Black-out (Blackout), zoals bij Hypixel: "Players are blinded for a short period of time! While BLACKOUT is active,
// everyone is inflicted with blindness and in turn is not able to sprint. Blackout is a temporary disaster and will only
// last until the end of the wave."
// - Blindheid zoals Minecraft: ctx.lucht.blind(mate, ver) maakt de mist zwart van 0,5 tot `ver` blokken, de lucht zwart en
//   haalt koepel en wolken weg (geleidelijk in ~1 s; werkt ook onder water). Je ziet dus alleen wat vlak om je heen ligt.
// - Zichtafstand: Minecraft-blindheid geeft ±2-5 blokken zicht. We nemen 5 blokken (de bovenkant): je ziet de blokken om je
//   heen en onder je voeten, dus het spel blijft speelbaar, maar al het andere is zwart.
// - Niet sprinten: player.sprintenUit = true (player.js stopt ook een lopende sprint). spawn()/resetHealth() raken dit
//   veld niet aan, maar voor de zekerheid zetten we het elke tick opnieuw (ook na een respawn).
// - Tijdelijk: duurt tot het einde van de golf. ⏸ Er zijn nog geen golven: blijft aan tot hij uitgezet wordt.
// - Dood of toeschouwer (player.dead): niet blind, dan wil je zien wat er gebeurt. Na een respawn weer blind.
// - Bij stop: blind(0) en sprintenUit = false. Black-out doodt zelf niet.
// - Zuinig: geen eigen tekenwerk; alleen een boolean per tick.
// - ctx.lucht kan ontbreken (buiten de browser): dan is er alleen het sprintverbod.


import { BLACKOUT, maakServer } from './server/blackout.js';

export { BLACKOUT };

// Een emmer melk (items.md) heft het even op, zoals in Minecraft.
const melk = p => !!p?.items?.heeft('melk');

// Blind zolang je leeft; dood of toeschouwer niet. Alleen bij een wissel naar ctx.lucht (die fadet zelf in ~1 s).
function zetBlind(ctx, s) {
  const p = ctx.player(), blind = !p || (!p.dead && !melk(p));
  if (blind === s.blind) return;
  s.blind = blind;
  ctx.lucht?.blind(blind ? BLACKOUT.mate : 0, BLACKOUT.ver);
}

// Online draait een minimaal server-deel (geen gedeelde keuzes); het effect zit hier in de browser.
export function blackout() {
  return {
    id: 'blackout',
    naam: 'Black-out',
    soort: 'secundair',   // Hypixel: tijdelijk, tot het einde van de golf
    kleur: 'grijs',
    tekst: 'Je bent verblind!',

    server: maakServer(),

    start(ctx, s) {
      s.blind = null;
      zetBlind(ctx, s);
      const p = ctx.player();
      if (p) p.sprintenUit = !melk(p);
      ctx.melding([['BLACK-OUT! ', 'rood'], ['Je bent verblind en kunt niet sprinten!', 'geel']], BLACKOUT.melding);
    },

    tick(ctx, s) {
      const p = ctx.player();
      if (p) p.sprintenUit = !melk(p);   // ook na een respawn
      zetBlind(ctx, s);              // dood of toeschouwer: weer zien (15 dec 2026)
    },

    stop(ctx, s) {
      ctx.lucht?.blind(0);
      const p = ctx.player();
      if (p) p.sprintenUit = false;
    },

    balk(ctx, s) {
      if (melk(ctx.player?.())) return null;
      return [['BLACK-OUT! ', 'rood'], ['Je bent verblind!', 'grijs']];
    },
  };
}
