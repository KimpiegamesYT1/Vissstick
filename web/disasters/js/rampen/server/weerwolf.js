// Weerwolf (#27), server-deel (plan-multiplayer.md stap 6). Zonder Three.js en zonder Node-API's: gewone JSON.
//
// Eén willekeurige LEVENDE speler wordt bij de start de weerwolf. Iedereen hoort wie het is ({ soort: 'rol' }).
// De rol is een PvP-rol: alle spelers mogen elkaar slaan (zie ../pvp-hulp.js). De weerwolf doet meer schade dan een
// gewone speler; de client van het doelwit past de schade toe (health is client-side, zie docs/disasters/pvp.md).
//
// Waarom de server de rol kiest en niet de browser: iedereen moet dezelfde weerwolf zien en een browser mag zijn eigen
// rol niet kunnen kiezen. De server houdt `s.weerwolf` bij en controleert elke tick of die speler nog leeft. Is hij dood
// of weg, dan gaat de rol uit en stopt de ramp ('klaar'). Zijn er daarna nog maar één of nul spelers over, dan doet de
// server niets bijzonders: het potje eindigt op de timer van de lobby en de weerwolf is de enige overlever. Er is geen
// API om de ronde vroegtijdig te beëindigen (bewuste afwijking, zie het rapport en docs/disasters/rampen.md).
//
// Berichten server -> browser (sctx.zend / sctx.zendNaar, naar ontvang() van ../weerwolf.js):
//   { soort: 'rol', weerwolf: id, naam }        iedereen: wie is de weerwolf (ook naar een laatkomer via toestand)
//   { soort: 'geraakt', door: id, schade, oorzaak, van: [x,y,z] }   alleen naar het doelwit: schade, doodsreden en
//                                                                    de plek van de aanvaller (voor het zetje)
//   { dood: id }                                 iedereen: de weerwolf is dood of weg; de ramp stopt hierna
// Van browser naar server (ctx.naarServer('weerwolf', …)):
//   { soort: 'raak', doel: id }                 de speler zag een treffer; de server controleert afstand en cooldown
// toestand(): { weerwolf, naam }                voor wie later binnenkomt of herlaadt.

import { geldigeRaak, magSlaan, positieVan } from '../pvp-hulp.js';

export const id = 'weerwolf';

export const WEERWOLF = {
  schadeWeerwolf: 7,    // 3,5 hartjes (het zwaard van de weerwolf)
  schadeSpeler: 3,      // 1,5 hartje (een gewone klap)
  cooldown: 500,        // ms tussen twee treffers van dezelfde aanvaller (zoals de PvP-basis)
  snelheid: 1.15,       // browser: × de versnelling van de weerwolf (player.snelheid)
  sprong: 1.2,          // browser: × de sprong van de weerwolf (player.sprong)
  oorzaakSlachtoffer: 'weerwolf',       // doodsberichten voor wie door de weerwolf sterft
  oorzaakWeerwolf: 'weerwolfdood',      // doodsberichten voor de weerwolf zelf
  oorzaakSpeler: 'pvp',                 // doodsberichten voor een gewone speler die door een andere speler sterft
};

// Kies één willekeurige levende speler en maak hem de weerwolf. Geeft false als er niemand is (dan probeert tick()
// het later opnieuw; in het spel is er altijd minstens één speler).
function kiesWeerwolf(sctx, s) {
  let lijst;
  try { lijst = sctx.spelers(); } catch { return false; }
  if (!Array.isArray(lijst) || !lijst.length) return false;

  // Alleen levende spelers met een id. (sctx.spelers() geeft normaal al alleen levende spelers, maar een test of een
  // andere sctx-vorm kan zich anders gedragen; de keuze mag nooit op een dode vallen.)
  let aantal = 0;
  for (const p of lijst) if (p && p.levend !== false && typeof p.id === 'string' && p.id) aantal++;
  if (!aantal) return false;

  let i = Math.floor(sctx.random() * aantal);
  if (!Number.isFinite(i) || i < 0) i = 0;
  if (i >= aantal) i = aantal - 1;
  let gekozen = null;
  for (const p of lijst) {
    if (!p || p.levend === false || typeof p.id !== 'string' || !p.id) continue;
    if (i-- === 0) { gekozen = p; break; }
  }
  if (!gekozen) return false;

  s.weerwolf = gekozen.id;
  s.naam = typeof gekozen.naam === 'string' ? gekozen.naam : '';
  sctx.zend({ soort: 'rol', weerwolf: s.weerwolf, naam: s.naam });
  return true;
}

export function maakServer() {
  return {
    start(sctx, s) {
      s.weerwolf = null;
      s.naam = '';
      s.aan = true;
      s.cd = new Map();          // aanvallerId -> tijdstip van de laatste treffer (ms)
      kiesWeerwolf(sctx, s);
    },

    // Elke tick: is de weerwolf er nog? sctx.spelers() bevat alleen levende spelers met een positie; een dode of
    // vertrokken weerwolf valt er dus uit. Geen allocaties: één lus over de spelerslijst.
    tick(sctx, s) {
      if (!s.aan) return 'klaar';
      if (s.weerwolf == null) { kiesWeerwolf(sctx, s); return; }

      let lijst;
      try { lijst = sctx.spelers(); } catch { return; }   // even geen spelerslijst is geen dood
      if (!Array.isArray(lijst)) return;
      let leeft = false;
      for (const p of lijst) {
        if (p && p.id === s.weerwolf) { leeft = p.levend !== false; break; }
      }
      if (leeft) return;

      s.aan = false;
      sctx.zend({ dood: s.weerwolf });
      return 'klaar';
    },

    // Een klap van een browser. De server vertrouwt het doelwit en de schade niet: eerst geldigeRaak (beide levend,
    // niet zichzelf, dichtbij genoeg) en de cooldown, pas daarna een bericht naar ALLEEN het doelwit.
    ontvang(sctx, s, spelerId, b) {
      if (!s.aan || !s.weerwolf || !b || typeof b !== 'object' || b.soort !== 'raak') return;
      if (typeof spelerId !== 'string' || !spelerId) return;
      const doel = typeof b.doel === 'string' ? b.doel : '';
      if (!doel) return;
      if (!geldigeRaak(sctx, spelerId, doel)) return;
      if (!magSlaan(s.cd, spelerId, WEERWOLF.cooldown)) return;

      const wolfSlaat = spelerId === s.weerwolf;
      // De weerwolf is immuun voor rampen, maar PvP moet hem wel kunnen raken: de ontvanger zet zijn rampImmuun
      // tijdelijk uit. De oorzaak vertelt de doodsberichten wie er schuldig is: de wolf, de wolf als slachtoffer, of
      // een gewone speler onderling (niet de wolf).
      const oorzaak = doel === s.weerwolf ? WEERWOLF.oorzaakWeerwolf
        : wolfSlaat ? WEERWOLF.oorzaakSlachtoffer : WEERWOLF.oorzaakSpeler;
      sctx.zendNaar(doel, {
        soort: 'geraakt',
        doel,                       // de browser van het doelwit controleert dit (m.doel === ctx.ikId())
        door: spelerId,
        schade: wolfSlaat ? WEERWOLF.schadeWeerwolf : WEERWOLF.schadeSpeler + (sctx.slagExtra?.(spelerId) ?? 0),   // zwaard uit items
        oorzaak,
        van: positieVan(sctx, spelerId),   // voor het zetje in de browser
      });
    },

    stop(sctx, s) {
      s.aan = false;
      if (s.cd instanceof Map) s.cd.clear();
    },

    toestand(sctx, s) {
      return { weerwolf: s.weerwolf, naam: s.naam };
    },
  };
}
