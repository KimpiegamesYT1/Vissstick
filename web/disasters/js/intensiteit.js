// Intensiteit van een ramp (docs/disasters/balans.md). Zonder Three.js: voor de server-delen van de rampen.
//
// De zelflerende balans (modules/disasters/balans.js) geeft elke ramp voor een heel potje één vast getal mee: sctx.intensiteit.
// Een server-deel gebruikt dat alleen voor aantallen en tussentijden, nooit voor schade, waarschuwingstijden of zijn
// bovengrenzen (max tegelijk, blokken per wijziging). 1 (of niets, zoals in de oefenmodus) = precies het gewone gedrag.

export const INTENSITEIT = { min: 0.75, max: 1.3 };

/** De intensiteit van deze ramp in dit potje, altijd binnen de grenzen; 1 als er niets is ingesteld. */
export function intensiteit(ctx) {
  const u = ctx.intensiteit;
  return Number.isFinite(u) ? Math.min(INTENSITEIT.max, Math.max(INTENSITEIT.min, u)) : 1;
}

/** Volgende stand van een teller die elke tick 1 aftelt en bij <= 0 afgaat. Bij korte tussentijden (1-3 ticks) zou afronden de
 *  intensiteit opeten, dus het restje van de vorige keer telt mee. Met u = 1 gewoon `ticks`. */
export function telOpnieuw(teller, ticks, u) {
  return u === 1 ? ticks : ticks / u + Math.max(-1, teller);
}
