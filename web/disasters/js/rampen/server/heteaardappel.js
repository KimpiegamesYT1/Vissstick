// Hete aardappel (Hot Potato), server-deel. Zonder Three.js: draait op de server en in de oefenmodus in de browser.
// Uitleg van de ramp zelf: ../heteaardappel.js en docs/disasters/onderzoek.md §4/4b.
//
// Eén willekeurige levende speler krijgt de aardappel. De drager is sneller (browser) en geeft hem door door iemand te
// slaan: de browser van de aanvaller meldt de treffer, dit deel controleert afstand/levend/cooldown (pvp-hulp.js) en
// geeft hem pas dan door. Doorgeven verlengt de tijd met een paar seconden, met een bovengrens.
//
// Als de tijd om is ontploft de aardappel: de drager gaat dood (oorzaak 'heteaardappel') en iedereen binnen `straal`
// blokken krijgt schade en een zetje. Gaat de drager op een andere manier dood (hij verdwijnt uit sctx.spelers()),
// dan ontploft hij meteen op zijn laatste plek. Daarna stopt de ramp vanzelf ('klaar').
//
// Berichten naar de browsers (sctx.zend / sctx.zendNaar):
//   { drager, naam, rest }              de (nieuwe) drager; rest = ticks tot de ontploffing. Iedereen krijgt dit.
//   { ontplof: [x, y, z], naam }        de aardappel is ontploft (beeld; elke browser toont het binnen ~48 blokken).
//   { schade, doel, van: [x, y, z] }    alleen naar een speler binnen de straal; die past zelf de schade en duw toe.
// toestand() geeft { drager, naam, rest } aan wie later binnenkomt.
//
// Veiligheid: nooit gooien bij onzin. Alleen de HUIDIGE drager mag doorgeven; het doelwit moet levend, dichtbij en
// iemand anders zijn, en de cooldown per aanvaller telt. De server vertrouwt geen schade van de browser: de schade
// gaat alleen naar het doelwit zelf (health is client-side, zie docs/disasters/pvp.md).

import { afstand, geldigeRaak, magSlaan } from '../pvp-hulp.js';

export const id = 'heteaardappel';

export const HETEAARDAPPEL = {
  duur: [20, 35],       // s: willekeurige tijd tot de ontploffing bij het krijgen
  extra: 2,             // s: zoveel langer duurt het na een geslaagd doorgeven
  max: 45,              // s: bovengrens voor de resterende tijd (ook na veel doorgeven)
  cooldown: 500,        // ms tussen twee treffers van dezelfde speler (pvp-hulp)
  straal: 4,            // blokken: binnen deze afstand van de knal krijg je schade en een zetje
  schade: 8,            // 4 hartjes voor spelers naast de drager
  duw: 0.9,             // blokken per tick weg van de knal (browser)
  duwOmhoog: 0.4,       // blokken per tick omhoog (browser)
  snelheid: 1.15,       // × de versnelling zolang je de drager bent (browser)
  gezicht: 48,          // blokken: verder weg hoeft de browser de knal niet te tekenen
};

const H = HETEAARDAPPEL;

// Toeval uit de sctx, maar altijd een geldig getal in [0, 1): een kapotte random() mag de ramp niet laten vallen.
function kans(ctx) {
  try {
    const r = ctx.random();
    return Number.isFinite(r) ? Math.max(0, Math.min(0.999999, r)) : 0.5;
  } catch { return 0.5; }
}

function tps(ctx) {
  const n = ctx.tps;
  return Number.isFinite(n) && n > 0 ? n : 20;
}

const rond = x => Math.round(x * 100) / 100;

function vind(spelers, id) {
  for (const p of spelers) if (p && p.id === id) return p;
  return null;
}

// Laat `p` de drager worden. `verleng` = doorgeven: de resterende tijd gaat met `extra` omhoog (tot `max`).
function geef(ctx, s, p, verleng) {
  s.drager = p.id;
  s.naam = typeof p.naam === 'string' ? p.naam : '';
  if (p.pos) {
    if (Number.isFinite(p.pos.x)) s.px = p.pos.x;
    if (Number.isFinite(p.pos.y)) s.py = p.pos.y;
    if (Number.isFinite(p.pos.z)) s.pz = p.pos.z;
  }
  const t = tps(ctx), max = Math.round(H.max * t);
  if (verleng) s.rest = Math.min(max, s.rest + Math.round(H.extra * t));
  else {
    const [a, b] = H.duur;
    s.rest = Math.max(1, Math.min(max, Math.round((a + kans(ctx) * (b - a)) * t)));
  }
  ctx.zend({ drager: s.drager, naam: s.naam, rest: s.rest });
}

// De knal: iedereen ziet hem, spelers binnen de straal krijgen een bericht voor hun eigen schade en duw, en de drager
// gaat dood (als hij dat nog niet was). `metDrager` = de tijd was om (anders is hij al op een andere manier gestorven).
function ontplof(ctx, s, x, y, z, metDrager) {
  if (s.ontploft) return;
  s.ontploft = true;
  s.klaar = true;
  const drager = s.drager, naam = s.naam;
  s.drager = null; s.rest = 0;
  // Ongeldige coördinaten (zou niet mogen) toch JSON-veilig houden.
  const punt = [rond(x), rond(y), rond(z)];
  if (!punt.every(Number.isFinite)) { punt[0] = 0; punt[1] = 0; punt[2] = 0; }
  ctx.zend({ ontplof: punt, naam });
  // Eerst het bericht, dan de schade: de browser van het doelwit past het zelf toe (health is client-side).
  const spelers = ctx.spelers();
  if (Array.isArray(spelers)) {
    for (const p of spelers) {
      if (!p || p.levend === false || p.id === drager || !p.pos) continue;
      if (afstand(p.pos, { x: punt[0], y: punt[1], z: punt[2] }) > H.straal) continue;
      ctx.zendNaar(p.id, { schade: H.schade, doel: p.id, van: punt });
    }
  }
  if (metDrager && typeof drager === 'string' && drager) ctx.dood(drager, 'heteaardappel');
}

export function maakServer() {
  return {
    start(ctx, s) {
      s.cd = new Map();          // cooldown per aanvaller (magSlaan)
      s.drager = null;           // id van de drager
      s.naam = '';               // naam van de drager (voor de actiebalk van de rest)
      s.rest = 0;                // ticks tot de ontploffing
      s.px = 0; s.py = 0; s.pz = 0;   // laatste plek van de drager (voor de knal)
      s.ontploft = false;
      s.klaar = false;
      const spelers = ctx.spelers();
      if (!Array.isArray(spelers) || !spelers.length) { s.klaar = true; return; }
      const i = Math.min(spelers.length - 1, Math.floor(kans(ctx) * spelers.length));
      const p = spelers[i];
      if (!p) { s.klaar = true; return; }
      geef(ctx, s, p, false);
    },

    tick(ctx, s) {
      if (s.klaar) return 'klaar';
      const spelers = ctx.spelers();
      if (!Array.isArray(spelers)) { s.klaar = true; return 'klaar'; }
      // De drager is weg: hij is doodgegaan (of uitgelogd). De aardappel ontploft meteen op zijn laatste plek; hij
      // hoeft niet meer dood (de lobby heeft dat al gedaan). Dit gaat vóór de controle op "geen spelers meer", zodat
      // ook de laatste speler nog een knal te zien krijgt.
      if (s.drager && !vind(spelers, s.drager)) { ontplof(ctx, s, s.px, s.py, s.pz, false); return 'klaar'; }
      if (!spelers.length) { s.klaar = true; return 'klaar'; }
      if (!s.drager) { ontplof(ctx, s, s.px, s.py, s.pz, false); return 'klaar'; }
      const d = vind(spelers, s.drager);
      if (d.pos) {
        if (Number.isFinite(d.pos.x)) s.px = d.pos.x;
        if (Number.isFinite(d.pos.y)) s.py = d.pos.y;
        if (Number.isFinite(d.pos.z)) s.pz = d.pos.z;
      }
      if (--s.rest <= 0) { ontplof(ctx, s, s.px, s.py, s.pz, true); return 'klaar'; }
    },

    // Een treffer van een browser. Alleen de huidige drager mag doorgeven, en alleen aan een levend iemand dichtbij.
    ontvang(ctx, s, spelerId, m) {
      if (!s || s.klaar || s.ontploft || !s.drager) return;
      if (!m || typeof m !== 'object' || Array.isArray(m)) return;
      if (m.soort !== 'raak') return;
      if (spelerId !== s.drager) return;                    // alleen de drager geeft door
      const doel = typeof m.doel === 'string' && m.doel ? m.doel : '';
      if (!doel) return;
      if (!geldigeRaak(ctx, spelerId, doel)) return;        // levend, niet zichzelf, dichtbij genoeg
      if (!magSlaan(s.cd, spelerId, H.cooldown)) return;    // niet sneller dan twee keer per seconde
      const spelers = ctx.spelers();
      if (!Array.isArray(spelers)) return;
      const d = vind(spelers, doel);
      if (!d) return;
      geef(ctx, s, d, true);
    },

    // Voor wie later binnenkomt (of opnieuw laadt): de drager en de resterende tijd.
    toestand(ctx, s) {
      if (!s || s.klaar || s.ontploft || !s.drager) return null;
      return { drager: s.drager, naam: s.naam, rest: s.rest };
    },

    stop(ctx, s) {
      s.klaar = true;
      s.drager = null;
      s.naam = '';
      s.rest = 0;
      if (s.cd) s.cd.clear();
    },
  };
}
