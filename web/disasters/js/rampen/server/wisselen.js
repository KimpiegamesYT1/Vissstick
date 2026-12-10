// Wisselen (Swappage), server-deel (plan-rampen-server.md). Zonder Three.js: draait op de server
// (modules/disasters/rampen.js laadt deze map vanzelf) en in de oefenmodus in de browser.
// Uitleg van de ramp zelf: ../wisselen.js.
//
// Wat het doet: op gezette tijden verwisselt de server willekeurige paren spelers van plek. Alleen levende spelers die
// op de grond staan (pos.grond) doen mee, zodat niemand midden in de lucht of boven de leegte belandt. De server schudt
// de lijst en koppelt de paren (0-1, 2-3, …); bij een oneven aantal blijft er één speler staan. Elke speler wordt met
// sctx.teleporteer naar de plek van zijn maatje gezet: dat zet de serverpositie en stuurt { t: 'terug' } naar die
// browser, zodat de anti-cheat (MAX_STAP) de sprong niet terugdraait. Daarna gaat één bericht naar iedereen voor de
// titel en de vonken.
//
// Ritme (gekozen; de wiki geeft geen getallen): de eerste wissel na 5 s, daarna elke 15-17,5 s, hooguit 3 wissels en
// daarna nog 5 s (het doodsvenster). Zo passen 3 wissels plus dat venster altijd binnen ±45 s; valt de derde wissel door
// wachten op geschikte spelers later, dan loopt de ramp hooguit tot ±50 s door. Kan er geen paar gemaakt worden (één
// speler, of iedereen in de lucht), dan probeert de server het elke seconde opnieuw zonder een wissel te tellen.
//
// Berichten (server -> browser, naar ontvang(); gewone JSON):
//   { start: 1, rest }        bij de start: seconden tot de eerste wissel
//   { wissel: 1, rest, p }    er is gewisseld; rest = seconden tot de volgende wissel (0 = geen meer),
//                             p = [x, y, z, x, y, z, …] van de oude plekken (voor de vonken bij elk plekje)
// toestand(): { rest }        voor laatkomers: seconden tot de volgende wissel.
//
// Zuinig: alleen bij een wissel worden er lijstjes gemaakt; de tick zelf is een teller plus één vergelijking.

export const id = 'wisselen';

export const WISSELEN = {
  eerste: 5,          // s na de start: de eerste wissel
  interval: [15, 17.5], // s tussen twee wissels (willekeurig per keer; 3 wissels passen zo binnen 45 s)
  max: 3,             // hooguit zoveel wissels per keer dat de ramp aan staat
  totaal: 45,         // s: hierna stopt de ramp sowieso als hij nog geen 3 wissels deed
  naLaatste: 5,       // s dat de ramp na de laatste wissel blijft staan: het doodsvenster voor val/leegte
  doodVenster: 5,     // s na een wissel dat een val of de leegte als Wisselen telt (browser)
  vonken: 10,         // deeltjes per oude plek (browser)
  vonkKleur: 0xb26bff, // paars, past bij de HUD-kleur
};

const r2 = v => Math.round(v * 100) / 100;

// De spelers die mee mogen doen: levend, met een geldige positie en (liefst) op de grond. Een speler die in de lucht
// hangt slaan we over: zijn plek is geen veilige bestemming. Ontbreekt `grond` (oude client), dan gaan we ervan uit
// dat hij op de grond staat; alleen een expliciete false houdt hem tegen.
function spelersOpGrond(sctx) {
  let lijst;
  try { lijst = sctx.spelers(); } catch { return []; }
  if (!Array.isArray(lijst)) return [];
  const uit = [];
  for (const p of lijst) {
    if (!p || p.levend === false) continue;
    if (typeof p.id !== 'string' && typeof p.id !== 'number') continue;
    const q = p.pos;
    if (!q || !Number.isFinite(q.x) || !Number.isFinite(q.y) || !Number.isFinite(q.z)) continue;
    if (q.grond === false) continue;
    uit.push({ id: p.id, x: q.x, y: q.y, z: q.z });
  }
  return uit;
}

// Fisher-Yates met sctx.random; een rare waarde van random() laat de lijst gewoon staan.
function schud(lijst, random) {
  for (let i = lijst.length - 1; i > 0; i--) {
    const r = random();
    const j = Number.isFinite(r) ? Math.min(i, Math.max(0, Math.floor(r * (i + 1)))) : i;
    const t = lijst[i]; lijst[i] = lijst[j]; lijst[j] = t;
  }
}

// Wissel de paren. Geeft de oude plekken terug (platte lijst x, y, z, …) of null als er niets te wisselen viel.
function wissel(sctx, s) {
  const lijst = spelersOpGrond(sctx);
  if (lijst.length < 2) return null;
  schud(lijst, sctx.random);
  const plekken = [];
  let paren = 0;
  for (let i = 0; i + 1 < lijst.length; i += 2) {
    const a = lijst[i], b = lijst[i + 1];
    const oka = sctx.teleporteer(a.id, b.x, b.y, b.z);
    const okb = sctx.teleporteer(b.id, a.x, a.y, a.z);
    if (oka && okb) {
      plekken.push(r2(a.x), r2(a.y), r2(a.z), r2(b.x), r2(b.y), r2(b.z));
      paren++;
    } else {
      // Uiterst zeldzaam (de speler stopte er tussen): draai een eenzijdige sprong terug.
      if (oka) sctx.teleporteer(a.id, a.x, a.y, a.z);
      else if (okb) sctx.teleporteer(b.id, b.x, b.y, b.z);
    }
  }
  return paren ? plekken : null;
}

function volgendeTicks(sctx) {
  const [a, b] = WISSELEN.interval;
  const r = sctx.random();
  const f = Number.isFinite(r) ? Math.min(0.999999, Math.max(0, r)) : 0.5;
  return Math.round((a + f * (b - a)) * sctx.tps);
}

export function maakServer() {
  return {
    start(sctx, s) {
      s.tik = 0;
      s.wissels = 0;
      s.volgende = WISSELEN.eerste * sctx.tps;   // tick van de volgende wissel
      s.eindeOp = WISSELEN.totaal * sctx.tps;    // tick waarop de ramp sowieso stopt
      s.aan = true;
      sctx.zend({ start: 1, rest: WISSELEN.eerste });
    },

    tick(sctx, s) {
      s.tik++;
      if (!s.aan || s.tik >= s.eindeOp) return 'klaar';
      if (s.tik < s.volgende) return;

      const plekken = wissel(sctx, s);
      if (!plekken) {
        // Geen twee spelers op de grond: over een seconde opnieuw, zonder een wissel te tellen.
        s.volgende = s.tik + sctx.tps;
        return;
      }

      s.wissels++;
      s.volgende = s.tik + volgendeTicks(sctx);
      const laatste = s.wissels >= WISSELEN.max;
      if (laatste) s.eindeOp = s.tik + WISSELEN.naLaatste * sctx.tps;   // nog 5 s voor een val/leegte-dood
      const rest = laatste ? 0 : Math.max(0, Math.ceil((s.volgende - s.tik) / sctx.tps));
      sctx.zend({ wissel: 1, rest, p: plekken });
    },

    // Laatkomer of herlader: de seconden tot de volgende wissel (de browser telt zelf verder).
    toestand(sctx, s) {
      const rest = s.wissels >= WISSELEN.max ? 0 : Math.max(0, Math.ceil((s.volgende - s.tik) / sctx.tps));
      return { rest };
    },

    stop(sctx, s) {
      s.aan = false;
    },
  };
}
