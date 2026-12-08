// Half leven (Half Health), zoals bij Hypixel: "Max health is reduced to 5 hearts! While HALF HEALTH is active, everyone's
// health is reduced from the normal 10 hearts to 5 hearts. Half Health is a persistent disaster and will last until the end
// of the game."
// - Bij de start gaat het maximum van de speler van 20 naar 10 hp (5 hartjes, 1 hp = ½ hartje). Levens erboven gaan eraf
//   (player.setMaxHealth kapt af); wie al onder de 10 zat houdt gewoon zijn levens. De HUD tekent vanzelf 5 hartjes.
// - Na een respawn is het maximum nog steeds 10 (resetHealth gebruikt player.maxHealth), dus je komt terug met 5 hartjes.
// - Blijvend: duurt tot het einde van het spel (er zijn nog geen golven: tot hij uitgezet wordt, bijv. via het menu).
// - Bij stoppen gaat het maximum terug naar 20, maar de huidige levens blijven zoals ze zijn: geen gratis herstel (het spel
//   heeft bewust geen automatisch herstel). Met 5 hartjes zie je dan 5 gevulde en 5 lege hartjes.
// - Doet zelf geen schade en verandert niets in de wereld. Geen balk(): blijvende rampen (zoals Zuurregen) staan alleen op het
//   scoreboard; een permanente tekst in de actiebalk zou andere rampen en meldingen alleen maar verdringen.
// - Zuinig: één getalvergelijking per tick (houdt het maximum op 10 als iets anders het zou aanpassen of de speler vervangen is).

export const HALFLEVEN = {
  max: 10,            // hp = 5 hartjes
  normaal: 20,        // hp = 10 hartjes (PLAYER.maxHealth), voor het terugzetten
  melding: 3,         // s dat de melding in de actiebalk blijft
};

export function halfleven() {
  return {
    id: 'halfleven',
    naam: 'Half leven',
    soort: 'secundair',   // Hypixel: blijvend, tot het einde van het spel
    kleur: 'grijs',
    tekst: 'Nog maar 5 hartjes!',

    start(ctx) {
      // Ook een dode speler krijgt het lagere maximum: bij de respawn komt hij dan terug met 5 hartjes.
      ctx.player()?.setMaxHealth(HALFLEVEN.max);
      ctx.melding([['HALF LEVEN! ', 'rood'], ['Je hebt nog maar 5 hartjes!', 'geel']], HALFLEVEN.melding);
    },

    tick(ctx) {
      const p = ctx.player();
      if (p && p.maxHealth !== HALFLEVEN.max) p.setMaxHealth(HALFLEVEN.max);
    },

    stop(ctx) {
      const p = ctx.player();
      if (!p) return;
      // Alleen het maximum terug; levens blijven. setMaxHealth stuurt het HUD-event (ook als de speler dood is: dan niets zichtbaars).
      p.setMaxHealth(HALFLEVEN.normaal);
    },
  };
}

// Voorgestelde doodsberichten voor de DOOD-tabel in disasters.html: Half leven doodt zelf niet, dus geen eigen berichten
// (je gaat dood door andere rampen, sneller dan normaal).
