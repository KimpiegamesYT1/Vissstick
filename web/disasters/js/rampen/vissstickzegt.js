// Vissstick zegt! (Hypixel Says), zoals bij Hypixel: "Follow the commands that start with "Hypixel Says"! While HYPIXEL
// SAYS is active, prompts will appear in the center of the screen. If the task is preceded with "Hypixel Says," the player
// must complete that task within five seconds or they will take 2 hearts of damage. If the task does not say "Hypixel
// Says," completing the task within the timeframe will cause the player to take damage. Hypixel Says is a temporary
// disaster and will only last until the end of the wave."
// Opdrachten: Click Down!, Click Up!, Jump!, Sneak! (telt niet als je al sluipt), Do a spin! (minstens één keer rond).
// Overal waar Hypixel "Hypixel Says" zegt, staat hier "Vissstick zegt".
// Keuzes:
// - Klik omlaag / Klik omhoog: de wiki heeft de uitleg verwisseld ("Click Down: click while facing upwards"). Hier de
//   logische lezing: Klik omlaag = klikken (linkermuisknop) terwijl je omlaag kijkt, Klik omhoog = omhoog kijken.
//   "Omlaag/omhoog" is `kijkHoek` radialen (±0,6 = ±34 graden) van de horizon; de klik telt op het moment van klikken.
// - Spring: een echte sprong = springtoets terwijl je op de grond stond en je gaat omhoog (niet: van een rand vallen).
// - Sluip: overgang van niet-sluipen naar sluipen binnen de tijd. Sloop je al, dan telt het pas als je loslaat en
//   opnieuw sluipt (de sluipstand wordt altijd bijgehouden, ook buiten opdrachten).
// - Draai een rondje: de opgetelde yaw-verandering (met teken) vanaf het begin van de opdracht moet 2π in één van beide
//   richtingen bereiken; heen en weer draaien heft elkaar dus op.
// - Ritme: na een opdracht een pauze van 3-6 s; 70% van de opdrachten begint met "Vissstick zegt:", 30% niet. Dezelfde
//   opdracht komt niet twee keer achter elkaar. Je hebt 5 s (100 ticks).
// - Met "Vissstick zegt:": gedaan binnen de tijd = klaar, groene melding; na 5 s niet gedaan = 2 hartjes (4 hp).
//   Zonder: direct bij het doen 2 hartjes (de opdracht eindigt dan); na 5 s niet gedaan = niets (rustige groene melding).
// - Titel in het midden (hud.title) blijft 5 s staan, geel bij "Vissstick zegt:", grijs zonder; na afloop kort groen of
//   rood accent en daarna de titel weg (ctx.melding geeft de uitslag in de actiebalk).
// - Dode speler: geen opdracht, een lopende opdracht vervalt; na een respawn `speling` ticks rust voor de volgende.
// - Tijdelijk: duurt tot het einde van de golf (er zijn nog geen golven: tot hij uitgezet wordt).
// - Zuinig: per tick een paar getallen vergelijken; geen allocaties buiten het geven van een opdracht.


const OPDRACHTEN = {
  omlaag:  { tekst: 'Klik omlaag!' },
  omhoog:  { tekst: 'Klik omhoog!' },
  spring:  { tekst: 'Spring!' },
  sluip:   { tekst: 'Sluip!' },
  draai:   { tekst: 'Draai een rondje!' },
};

const TWEE_PI = Math.PI * 2;

// Geeft een opdracht (ook bruikbaar om er een af te dwingen in tests). zegt = begint met "Vissstick zegt:".
export function geefOpdracht(ctx, s, soort, zegt, rest = VISSSTICKZEGT.tijd) {
  s.opdracht = { soort, zegt, rest };
  s.draai = 0;
  const t = OPDRACHTEN[soort].tekst;
  // Lange titels ("Vissstick zegt: Draai een rondje!") liepen onder het scoreboard door: daarom de opdracht groot en
  // "zegt Vissstick" eronder (in de actiebalk staat het wel als "Vissstick zegt: ...").
  ctx.hud?.title([[t, 'wit']], zegt ? [['zegt Vissstick', 'geel']] : '',
    { fadeIn: 0.1, stay: Math.max(0.2, rest / 20 - 0.1), fadeOut: 0.3, accent: zegt ? 'geel' : 'grijs' });
}

import { VISSSTICKZEGT, maakServer } from './server/vissstickzegt.js';

export { VISSSTICKZEGT };

// De server kiest de opdrachten en de tijden (ontvang); de browser kijkt of je ze deed en rekent de schade.
export function vissstickzegt() {
  // Einde van een opdracht: titel weg, uitslag in de actiebalk, pauze tot de volgende.
  const klaar = (ctx, s, goed, tekst) => {
    s.opdracht = null;
    ctx.hud?.clearTitle();
    ctx.melding?.([[goed ? 'Goed! ' : 'Fout! ', goed ? 'groen' : 'rood'], [tekst, 'wit']], VISSSTICKZEGT.uitslag, null);
    ctx.hud?.title([[goed ? 'GOED' : 'FOUT', goed ? 'groen' : 'rood']], '', { fadeIn: 0.05, stay: 0.5, fadeOut: 0.3, accent: goed ? 'groen' : 'rood', geluid: goed ? 'ui_goed' : 'ui_fout' });
  };

  // Heeft de speler deze tick de opdracht gedaan? (kliks, grond, sluip en yaw worden in tick() bijgehouden)
  const gedaan = (soort, p, s, klik) => {
    switch (soort) {
      case 'omlaag': return klik && p.pitch <= -VISSSTICKZEGT.kijkHoek;
      case 'omhoog': return klik && p.pitch >= VISSSTICKZEGT.kijkHoek;
      case 'spring': return p.invoer.jump && s.grond && p.vel.y > 0.1;
      case 'sluip': return p.invoer.sneak && !s.sneak;
      case 'draai': return Math.abs(s.draai) >= VISSSTICKZEGT.rondje;
    }
    return false;
  };

  return {
    id: 'vissstickzegt',
    naam: 'Vissstick zegt',
    soort: 'secundair',   // Hypixel: tijdelijk, tot het einde van de golf
    kleur: 'geel',
    tekst: 'Doe alleen wat Vissstick zegt!',

    server: maakServer(),

    start(ctx, s) {
      const p = ctx.player();
      s.opdracht = null;
      s.speling = 0;   // na een respawn negeren we opdrachten van de server even (de pauze aan het begin doet de server)
      s.kliks = p ? p.kliks : 0;
      s.sneak = p ? p.invoer.sneak : false;
      s.grond = p ? p.onGround : false;
      s.yaw = p ? p.invoer.yaw : 0;
      s.draai = 0;
      s.dood = false;
    },

    tick(ctx, s) {
      const p = ctx.player();
      if (!p) return;
      if (p.dead) {   // opdracht vervalt; na de respawn even speling
        if (!s.dood) { s.dood = true; s.opdracht = null; ctx.hud?.clearTitle(); }
        s.speling = VISSSTICKZEGT.speling;
        s.kliks = p.kliks; s.sneak = p.invoer.sneak; s.grond = p.onGround; s.yaw = p.invoer.yaw;
        return;
      }
      s.dood = false;

      // Wat gebeurde er sinds de vorige tick? (altijd bijhouden, ook zonder opdracht)
      const klik = p.kliks !== s.kliks;
      let dy = p.invoer.yaw - s.yaw;
      if (Math.abs(dy) > TWEE_PI) dy = 0;   // sprong in de yaw (respawn e.d.): niet meetellen
      s.draai += dy;

      const o = s.opdracht;
      if (s.speling > 0) s.speling--;
      if (!o) {
        s.draai = 0;
      } else {
        if (gedaan(o.soort, p, s, klik)) {
          if (o.zegt) klaar(ctx, s, true, 'Je deed wat Vissstick zei');
          else { p.damage(VISSSTICKZEGT.schade, 'vissstickzegt'); klaar(ctx, s, false, 'Vissstick zei het niet!'); }
        } else if (--o.rest <= 0) {
          if (o.zegt) { p.damage(VISSSTICKZEGT.schade, 'vissstickzegt'); klaar(ctx, s, false, 'Je deed niet wat Vissstick zei!'); }
          else klaar(ctx, s, true, 'Goed gedaan: Vissstick zei het niet');
        }
      }
      s.kliks = p.kliks; s.sneak = p.invoer.sneak; s.grond = p.onGround; s.yaw = p.invoer.yaw;
    },

    // Van het server-deel: een nieuwe opdracht, of de tijd is om. (Een dode speler of iemand die net terug is, slaat over.)
    ontvang(ctx, s, m) {
      const p = ctx.player();
      if (m.einde) {
        const o = s.opdracht;
        if (!o) return;
        if (o.zegt) { p?.damage(VISSSTICKZEGT.schade, 'vissstickzegt'); klaar(ctx, s, false, 'Je deed niet wat Vissstick zei!'); }
        else klaar(ctx, s, true, 'Goed gedaan: Vissstick zei het niet');
        return;
      }
      if (!OPDRACHTEN[m.soort] || !p || p.dead || s.speling > 0) return;
      geefOpdracht(ctx, s, m.soort, !!m.zegt, Number.isFinite(m.rest) ? m.rest : VISSSTICKZEGT.tijd);
    },

    balk(ctx, s) {
      const o = s.opdracht;
      if (!o) return [['Vissstick zegt', 'geel'], ['  -  wacht op de volgende opdracht', 'grijs']];
      return [[o.zegt ? 'Vissstick zegt: ' : '', 'geel'], [OPDRACHTEN[o.soort].tekst, o.zegt ? 'wit' : 'grijs'], ['  (' + Math.ceil(o.rest / 20) + ' s)', 'grijs']];
    },

    stop(ctx) {
      ctx.hud?.clearTitle();
    },
  };
}

// Voorgestelde doodsberichten voor de DOOD-tabel in disasters.html (naar de wiki), schadeoorzaak 'vissstickzegt':
//   vissstickzegt: ['luisterde niet naar Vissstick zegt', 'dacht dat ze het beter wisten dan Vissstick zegt', 'lette niet op bij Vissstick zegt']
