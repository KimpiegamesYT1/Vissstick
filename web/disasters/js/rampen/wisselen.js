// Wisselen (Swappage), zoals bij Hypixel: "Spelers wisselen willekeurig van plek met elkaar." De wiki noemt het een
// golf (tijdelijk). Onze versie:
// - De SERVER (server/wisselen.js) kiest de momenten en de paren: de eerste wissel na 5 s, daarna elke 15-17,5 s,
//   hooguit 3 wissels. Daarna blijft hij nog 5 s staan (het doodsvenster), zodat een val of de leegte binnen die tijd
//   als Wisselen telt; normaal stopt hij dus binnen ±45 s. Alle levende spelers met een veilige plek doen mee (ook
//   wie springt, zwemt of op een ladder staat; niet boven lava of de leegte); de lijst wordt geschud en de paren
//   (0-1, 2-3, …) ruilen via sctx.teleporteer. Bij een oneven aantal blijft er één speler staan.
// - Dit BROWSER-deel toont de titel "WISSELEN!", de actiebalk met de countdown en vonken bij de oude plekken. Het weet
//   niet wie er met wie ruilde; de server stuurt de oude plekken mee in het bericht (p) voor de vonken. Of de eigen
//   speler opschoof, ziet de browser aan zijn positie vóór en na de wissel (dan "Je bent van plek geruild!"). Een
//   levende speler die bleef staan (oneven aantal of geen veilige plek) krijgt "Jij bleef staan!".
// - Geen eigen schade. Wie kort na een wissel door een val of de leegte sterft, telt als Wisselen: oorzaak() geeft dan
//   'wisselen' binnen WISSELEN.doodVenster (5 s) na de laatste wissel. Dat is bewust ruim: een speler die op een rand
//   of boven de leegte wordt gezet, valt vaak pas een paar seconden later.
// - De browser-tick stopt zelf na WISSELEN.totaal (of 5 s na de laatste wissel, als die later valt); online stopt de
//   server en brengt dat via de rampenlijst. In de oefenmodus is er maar één speler, dus valt er niets te wisselen; de
//   ramp loopt gewoon af.
//
// HUD: titel "WISSELEN!" bij elke wissel, actiebalk "Wisselen! Over n s ruilen we weer" en twee seconden lang
// "Wisselen! Je bent van plek geruild!" na een eigen wissel. Effecten: een paar paarse vonken bij elk oud plekje
// (ctx.effecten.vonken), niet meer dan WISSELEN.vonken per plek.

import { WISSELEN, maakServer } from './server/wisselen.js';

export { WISSELEN };

// De positie van de eigen speler, of null als hij dood is of geen geldige positie heeft.
function pos(nu) {
  if (!nu || nu.dead || !nu.pos) return null;
  const { x, y, z } = nu.pos;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null;
  return { x, y, z };
}

function vonken(ctx, x, y, z) {
  const fx = ctx.effecten;
  if (!fx || typeof fx.vonken !== 'function') return;
  fx.vonken(x, y + 0.8, z, WISSELEN.vonken, WISSELEN.vonkKleur);
  fx.klank?.los('verplaats', x, y + 0.8, z);
}

export function wisselen() {
  return {
    id: 'wisselen',
    naam: 'Wisselen',
    soort: 'secundair',   // Hypixel: een golf (tijdelijk); de server stopt na 3 wissels of 45 s
    kleur: 'paars',
    tekst: 'Spelers ruilen op gezette tijden van plek!',
    // Voorstel voor de DOOD-tabel in disasters.html (oorzaak 'wisselen').
    doodsberichten: [
      'wisselde van plek en viel in de leegte',
      'werd geruild en maakte een te diepe val',
      'kwam door het Wisselen op de verkeerde plek terecht',
    ],

    server: maakServer(),

    start(ctx, s) {
      s.t = 0;                    // ticks sinds de start (voor de duur en het doodsvenster)
      s.rest = WISSELEN.eerste;   // seconden tot de volgende wissel (de server stuurt de echte waarde)
      s.laatsteWissel = -1e9;     // tick van de laatste wissel
      s.geruild = 0;              // ticks dat "Je bent van plek geruild!" in de balk staat
      s.bleef = 0;                // ticks dat "Jij bleef staan!" in de balk staat
      s.einde = WISSELEN.totaal * ctx.tps;   // tick waarop de browser zelf stopt (na de laatste wissel kan dat later)
      s.vorige = pos(ctx.player());   // positie aan het einde van de vorige tick (om de sprong te zien)
    },

    tick(ctx, s) {
      s.t++;
      if (s.geruild > 0) s.geruild--;
      if (s.bleef > 0) s.bleef--;
      if (s.rest > 0) s.rest = Math.max(0, s.rest - 1 / ctx.tps);
      const nu = pos(ctx.player());
      if (nu) s.vorige = nu;
      if (s.t >= s.einde) return 'klaar';
    },

    ontvang(ctx, s, m) {
      if (!m || typeof m !== 'object') return;
      // De start- en toestandberichten zeggen alleen hoe lang het nog duurt.
      if (!m.wissel) {
        if (Number.isFinite(m.rest)) s.rest = Math.max(0, m.rest);
        return;
      }

      s.laatsteWissel = s.t;
      if (Number.isFinite(m.rest)) s.rest = Math.max(0, m.rest);
      // De laatste wissel: de ramp blijft nog het doodsvenster staan, ook als de vaste 45 s al bijna om is.
      if (m.rest === 0) s.einde = s.t + WISSELEN.naLaatste * ctx.tps;

      const nieuw = pos(ctx.player());
      const oud = s.vorige;
      const geruild = !!(oud && nieuw && Math.hypot(nieuw.x - oud.x, nieuw.y - oud.y, nieuw.z - oud.z) > 0.75);
      const levend = !!nieuw;
      if (geruild) s.geruild = Math.round(2 * ctx.tps);
      if (levend && !geruild) s.bleef = Math.round(2 * ctx.tps);

      // Vonken bij de oude plekken van elk paar (de server stuurt ze mee); valt dat weg, dan bij oud en nieuw.
      if (Array.isArray(m.p)) {
        for (let i = 0; i + 2 < m.p.length; i += 3) {
          const [x, y, z] = [m.p[i], m.p[i + 1], m.p[i + 2]];
          if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) vonken(ctx, x, y, z);
        }
      } else if (geruild) {
        vonken(ctx, oud.x, oud.y, oud.z);
        vonken(ctx, nieuw.x, nieuw.y, nieuw.z);
      }

      ctx.hud?.title('WISSELEN!', geruild ? 'Je bent van plek geruild!' : levend ? 'Jij bleef staan!' : 'Spelers ruilen van plek!',
        { stay: 1.8, accent: 'paars', kicker: 'Ramp' });
      if (nieuw) s.vorige = nieuw;
    },

    balk(ctx, s) {
      if (s.geruild > 0) return [['Wisselen! ', 'paars'], ['Je bent van plek geruild!', 'wit']];
      if (s.bleef > 0) return [['Wisselen! ', 'paars'], ['Jij bleef staan!', 'wit']];
      const rest = Math.max(0, Math.ceil(s.rest || 0));
      if (rest > 0) return [['Wisselen! ', 'paars'], ['Over ' + rest + ' s ruilen we weer', 'wit']];
      return [['Wisselen! ', 'paars'], ['Nog even…', 'wit']];
    },

    // Een val of de leegte binnen 5 s na een wissel telt als Wisselen. `plek` is de plek van de dood (niet nodig:
    // de wissel zelf is de aanleiding, waar je ook valt).
    oorzaak(ctx, s, cause, plek) {
      if (cause !== 'val' && cause !== 'void') return null;
      if (!s || !Number.isFinite(s.t) || !Number.isFinite(s.laatsteWissel)) return null;
      if (s.t < s.laatsteWissel) return null;
      return s.t - s.laatsteWissel <= WISSELEN.doodVenster * ctx.tps ? 'wisselen' : null;
    },

    stop(ctx, s) {
      s.rest = 0;
      s.geruild = 0;
      s.bleef = 0;
    },
  };
}
