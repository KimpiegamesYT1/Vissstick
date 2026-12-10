// Instellingen van Disasters: max fps, kwaliteit, volume en de automatische kwaliteitsregeling.
// De instellingen staan in localStorage; disasters.html past ze toe op de renderer.
// Het uiterlijk van het instellingenvenster (#settings in disasters.html) en het startbericht (.msg) komt uit stijl B
// (js/stijl.js): zie stijlInstellingen() onderaan, die bij het laden van deze module de pagina omzet.
import * as ds from './stijl.js';

const KEY = 'disasters.settings';
// Ophogen als de automaat anders gaat rekenen: dan begint Auto één keer weer op Middel in plaats van op de stand
// die de oude (te strenge) automaat had onthouden.
const AUTO_VERSIE = 1;
export const FPS_OPTIES = [30, 60, 120, 0];                 // 0 = onbeperkt
export const KWALITEITEN = ['laag', 'middel', 'hoog', 'auto'];
export const VOLUMES = [0, 0.25, 0.5, 0.75, 1];              // geluid: 0 = uit
export const DEFAULTS = { maxFps: 0, kwaliteit: 'auto', volume: 0.25, autoTrap: 2 };

// Wat elk niveau verandert:
//  schaal  = beeldpunten ten opzichte van het scherm (1 = één pixel per schermpixel, max. 2×)
//  schaduw = grootte van de schaduwkaart (pixels) en dekking rond de speler (blokken)
//  ao      = GTAO: 0 uit, 0.5 halve resolutie (volle resolutie is op 1440p ruim 2× zo duur en nauwelijks te zien)
//  wolken  = wolken tonen
//  msaa    = anti-aliasing (MSAA-samples op de buffers van de composer): 0 uit, 2 of 4
export const NIVEAUS = {
  laag:   { naam: 'Laag',   schaal: 0.75, schaduw: 1024, straal: 48, ao: 0,   wolken: false, msaa: 0 },
  middel: { naam: 'Middel', schaal: 1,    schaduw: 2048, straal: 64, ao: 0.5, wolken: true,  msaa: 2 },
  hoog:   { naam: 'Hoog',   schaal: 1,    schaduw: 4096, straal: 64, ao: 0.5, wolken: true,  msaa: 4 },
};
// Trappen van Auto, van mooi naar zuinig. Elke stap is echt lichter dan de vorige: eerst een kleinere schaduwkaart,
// dan minder MSAA, dan een lagere resolutie en pas als laatste AO uit. Auto begint op Middel (niet op Hoog), zodat
// een nieuwe speler nooit met de zwaarste stand begint; een snelle machine klimt vanzelf omhoog (zie AutoKwaliteit).
export const AUTO_TRAPPEN = [
  { ...NIVEAUS.hoog, naam: 'Hoog' },
  { ...NIVEAUS.hoog, naam: 'Hoog (lichter)', schaduw: 2048 },
  { ...NIVEAUS.middel, naam: 'Middel' },
  { ...NIVEAUS.middel, naam: 'Middel (lichter)', schaal: 0.8, msaa: 0 },
  { ...NIVEAUS.laag, naam: 'Laag' },
];

export function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || '{}');
    return {
      maxFps: FPS_OPTIES.includes(s.maxFps) ? s.maxFps : DEFAULTS.maxFps,
      kwaliteit: KWALITEITEN.includes(s.kwaliteit) ? s.kwaliteit : DEFAULTS.kwaliteit,
      volume: VOLUMES.includes(s.volume) ? s.volume : DEFAULTS.volume,
      // Waar Auto de vorige keer op uitkwam (0 = Hoog ... 4 = Laag): dan begint een nieuwe sessie daar meteen,
      // in plaats van eerst een paar seconden op de zwaarste stand te draaien.
      autoTrap: s.autoVersie === AUTO_VERSIE && Number.isInteger(s.autoTrap) && s.autoTrap >= 0 && s.autoTrap < AUTO_TRAPPEN.length ? s.autoTrap : DEFAULTS.autoTrap,
      autoVersie: AUTO_VERSIE,
    };
  } catch { return { ...DEFAULTS }; }
}

export function saveSettings(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* opslag geblokkeerd: dan blijft het bij deze sessie */ }
}

// Automatische kwaliteit. Krijgt elke getekende frame de duur (ms) en beslist eens per seconde:
//  - meet hoeveel frames de schermvernieuwing misten (haperingen). Meer dan 20%: na 3 s een stap lichter.
//    Een enkele uitschieter telt zo niet mee (1 van 120 frames), in tegenstelling tot een gemiddelde fps.
//  - bijna alles op tijd: na genoeg stabiele seconden een stap mooier proberen. Mislukt zo'n klim, dan gaat de
//    wachttijd voor de volgende poging omhoog (tot 4 minuten) en na twee keer wordt die trap niet meer geprobeerd.
//    Het doel is de schermvernieuwing (60 of 120 Hz), niet altijd 60.
export class AutoKwaliteit {
  constructor(onChange, trap = DEFAULTS.autoTrap) {
    this.onChange = onChange;
    this.trap = trap;              // 0 = mooiste
    this.doelFps = 60;
    this.deltas = []; this.vorige = 0; this.meting = 0;
    this.verversMs = 1000 / 60;    // gaat alleen omlaag: de snelste schermvernieuwing die we gezien hebben
    this.reset();
    this.wacht = 20;               // seconden stabiel voordat we een stap omhoog proberen
    this.proef = -1;               // trap die we als laatste omhoog probeerden (-1 = geen)
    this.mislukt = new Map();      // trap -> aantal mislukte proeven (na 2 niet meer proberen)
  }

  // Elke rAF-aanroep (ook overgeslagen frames): schat de schermvernieuwing (snelste intervallen per seconde),
  // zodat het doel nooit boven wat het scherm kan tonen ligt.
  tik(now) {
    if (this.vorige) this.deltas.push(now - this.vorige);
    this.vorige = now;
    if (this.deltas.length >= 30 && now - this.meting > 1000) {
      this.deltas.sort((a, b) => a - b);
      // Niet de mediaan maar het 12,5e percentiel: op een 120Hz-scherm mist een zware stand vaak de helft van de
      // frames, waardoor de mediaan 16,7 ms zegt en we het scherm voor 60Hz aanzien. De snelste intervallen verraden
      // de echte vernieuwing. (Een enkel raar kort interval doet zo niet mee.)
      const snel = this.deltas[this.deltas.length >> 3];
      if (snel > 3) this.verversMs = Math.min(this.verversMs, snel);
      this.deltas.length = 0; this.meting = now;
    }
  }

  reset() {
    this.t = 0; this.frames = 0; this.som = 0; this.laat = 0;
    this.slecht = 0; this.zwaar = 0; this.goed = 0;
    this.negeer = 2;               // seconden na een wissel niet meten (shaders, nieuwe render targets)
  }

  // dt in ms van een getekende frame. Frames van meer dan 400 ms (tabblad op de achtergrond) tellen niet mee.
  frame(dt, maxFps) {
    // Doel: wat het scherm kan tonen (hooguit 120, zodat een 240Hz-scherm Auto niet meteen naar Laag jaagt),
    // en niet meer dan de gekozen max fps. Onbeperkt betekent dus niet "60 is genoeg": op een 120Hz-scherm
    // wil je 120, anders blijft Auto op een zware stand hangen die net 60-80 haalt terwijl een lichtere 120 haalt.
    const scherm = Math.min(120, 1000 / this.verversMs);
    this.doelFps = maxFps ? Math.min(maxFps, scherm) : scherm;
    // Hoe lang een frame mag duren: één schermvernieuwing, of de ingestelde max fps als die lager is.
    const verwacht = Math.max(1000 / this.verversMs, maxFps ? 1000 / maxFps : 0);
    if (dt > 400) return;
    this.t += dt / 1000;
    if (this.negeer > 0) { this.negeer -= dt / 1000; this.t = 0; this.frames = 0; this.som = 0; this.laat = 0; return; }
    this.frames++; this.som += dt;
    if (dt > verwacht * 1.6) this.laat++;   // deze frame miste de schermvernieuwing (hapering)
    if (this.t < 1) return;
    const fps = this.frames * 1000 / this.som;
    const laatDeel = this.laat / this.frames;
    this.t = 0; this.frames = 0; this.som = 0; this.laat = 0;
    this.beoordeel(fps, laatDeel);
  }

  // fps = gemiddelde van deze seconde, laatDeel = deel van de frames dat de schermvernieuwing miste.
  // De beslissing hangt aan laatDeel, niet aan het gemiddelde: één uitschieter (vuilnisophaling, browser,
  // ander programma) haalt het gemiddelde omlaag maar is maar 1 van de 120 frames. Zo zakt Auto niet
  // meteen een stand (en uiteindelijk naar Laag) door een enkele hapering.
  beoordeel(fps, laatDeel) {
    this.laatDeel = laatDeel;   // laatste meting (voor de F3-regel en om te kunnen debuggen)
    this.zwaar = fps < this.doelFps * 0.6 ? this.zwaar + 1 : 0;   // minder dan 60% van het doel: echt te zwaar
    this.slecht = laatDeel > 0.2 ? this.slecht + 1 : 0;           // meer dan 20% van de frames hapert
    this.goed = laatDeel < 0.05 ? this.goed + 1 : 0;              // (bijna) alles op tijd: stabiel
    if ((this.slecht >= 3 || this.zwaar >= 2) && this.trap < AUTO_TRAPPEN.length - 1) {
      // Deze trap is te zwaar. Was het een klim die we net deden, dan onthouden we dat (en wachten langer);
      // zakt een niveau weg tijdens een ramp, dan mag Auto daarna gewoon weer omhoog proberen.
      if (this.trap === this.proef) {
        this.mislukt.set(this.trap, (this.mislukt.get(this.trap) || 0) + 1);
        this.wacht = Math.min(240, this.wacht * 2);
        this.proef = -1;
      }
      this.zet(this.trap + 1);
    } else if (this.goed >= this.wacht && this.trap > 0 && (this.mislukt.get(this.trap - 1) || 0) < 2) {
      this.proef = this.trap - 1;
      this.zet(this.proef);
    } else if (this.goed >= 30) {
      // Al 30 seconden stabiel: de machine heeft het duidelijk naar zijn zin. De wachttijd weer normaal, zodat
      // Auto na een zware ramp (die tijdelijk naar Laag dwong) niet minutenlang laag blijft hangen.
      this.wacht = 20;
      if (this.trap === this.proef) { this.mislukt.delete(this.trap); this.proef = -1; }
    }
  }

  zet(trap) {
    this.trap = trap;
    this.reset();
    this.onChange(AUTO_TRAPPEN[trap]);
  }
}

// ---- Uiterlijk: stijl B op het instellingenvenster en het startbericht van disasters.html (de opbouw/knoppen daar blijven) ----
const SETTINGS_CSS = `
#settings { background: rgba(5, 8, 12, .55); z-index: 30; }
#settings .panel { width: min(34em, calc(100vw - 1.5em)); max-height: calc(100vh - 1.5em); overflow-y: auto; box-sizing: border-box; padding: var(--paneel-pad);
  background: var(--vlak-bg); border: var(--vlak-bd); border-radius: var(--r); box-shadow: var(--vlak-sh); color: var(--txt); font-size: 1em; line-height: 1.25;
  animation: ds-in .3s var(--ease) both; scrollbar-width: thin; }
#settings .panel h2 { margin: 0 0 .8em; font-size: 1em; }
#settings .panel h2 .ds-pix { filter: drop-shadow(0 .2em 0 rgba(0,0,0,.35)); }
#settings .panel .row { flex-wrap: wrap; margin: .35em 0; min-height: 3em; padding: .35em .8em; background: rgba(255,255,255,.07); border: 1px solid rgba(255,255,255,.08); border-radius: var(--knop-r); }
#settings .panel .seg { flex-wrap: wrap; gap: .3em; }
#settings .panel button, #settingsBtn { font: inherit; font-weight: 600; color: #fff; text-shadow: var(--sh); cursor: pointer; min-height: 2.4em; padding: .3em .9em; touch-action: manipulation;
  background: rgba(93,102,114,.55); border: 1px solid rgba(255,255,255,.22); border-radius: var(--knop-r); box-shadow: 0 .2em .7em rgba(0,0,0,.25); transition: filter var(--t), transform var(--t) var(--ease); }
#settings .panel button:hover, #settingsBtn:hover { background: rgba(93,102,114,.55); filter: brightness(1.2); }
#settings .panel button:active, #settingsBtn:active { transform: scale(.97); }
#settings .panel button:focus-visible, #settingsBtn:focus-visible { outline: .2em solid #fff; outline-offset: .15em; }
#settings .panel .seg button { padding: .3em .8em; font-size: 1em; }
#settings .panel .seg button.on { background: color-mix(in srgb, var(--accent) 85%, transparent); border-color: color-mix(in srgb, var(--accent) 60%, #fff); }
#settings .panel .foot { margin-top: .9em; text-align: right; }
.center .msg { background: var(--vlak-bg); border: var(--vlak-bd); border-radius: var(--r); box-shadow: var(--vlak-sh); padding: 1em 1.3em; font-size: 1em; color: var(--txt); }
.center .msg .keys { color: var(--txt); opacity: .65; font-size: .86em; font-weight: 500; }
.center .msg #settingsBtn { font-size: 1em; }
`;
export function stijlInstellingen() {
  if (typeof document === 'undefined' || document.getElementById('ds-instellingen')) return;
  ds.zorgCss();
  const st = document.createElement('style'); st.id = 'ds-instellingen'; st.textContent = SETTINGS_CSS; document.head.appendChild(st);
  const venster = document.getElementById('settings'), msg = document.querySelector('.center');
  if (venster) {
    venster.dataset.thema = 'b';
    const h = venster.querySelector('h2');
    if (h) { h.textContent = ''; h.setAttribute('aria-label', 'Instellingen'); h.appendChild(ds.pixel('Instellingen', { kleur: 'blauw', hoogte: 2.4 })); }
  }
  if (msg) msg.dataset.thema = 'b';
}
stijlInstellingen();
