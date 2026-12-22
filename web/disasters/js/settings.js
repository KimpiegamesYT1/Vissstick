// Instellingen van Disasters: max fps, kwaliteit, volume en de automatische kwaliteitsregeling.
// De instellingen staan in localStorage; disasters.html past ze toe op de renderer.
// Het uiterlijk van het instellingenvenster (#settings in disasters.html) en het startbericht (.msg) komt uit stijl B
// (js/stijl.js): zie stijlInstellingen() onderaan, die bij het laden van deze module de pagina omzet.
import * as ds from './stijl.js';

const KEY = 'disasters.settings';
// Ophogen als de automaat anders gaat rekenen: dan begint Auto één keer weer op Middel in plaats van op de stand
// die de oude (te strenge) automaat had onthouden.
const AUTO_VERSIE = 2;
export const FPS_OPTIES = [30, 60, 120, 0];                 // 0 = onbeperkt
export const KWALITEITEN = ['laag', 'middel', 'hoog', 'auto'];
export const VOLUMES = [0, 0.25, 0.5, 0.75, 1];              // geluid: 0 = uit
export const DEFAULTS = { maxFps: 0, kwaliteit: 'auto', volume: 0.25, muziek: 0.5, autoTrap: beginTrap() };

// Wat elk niveau verandert:
//  schaal  = beeldpunten ten opzichte van het scherm (1 = één pixel per schermpixel, max. 2×)
//  schaduw = grootte van de schaduwkaart (pixels) en dekking rond de speler (blokken)
//  ao      = GTAO: 0 uit, 0.5 halve resolutie (volle resolutie is op 1440p ruim 2× zo duur en nauwelijks te zien)
//  wolken  = wolken tonen
//  msaa    = anti-aliasing (MSAA-samples op de buffers van de composer): 0 uit, 2 of 4
//  deeltjes = hoeveel versiering effecten mogen tonen (0..1, applyLevel zet het in effecten.kwaliteit); nooit iets dat
//            je moet zien om een ramp te overleven
export const NIVEAUS = {
  laag:   { naam: 'Laag',   schaal: 0.75, schaduw: 1024, straal: 48, ao: 0,   wolken: false, msaa: 0, deeltjes: 0.5 },
  middel: { naam: 'Middel', schaal: 1,    schaduw: 2048, straal: 64, ao: 0.5, wolken: true,  msaa: 2, deeltjes: 0.8 },
  hoog:   { naam: 'Hoog',   schaal: 1,    schaduw: 4096, straal: 64, ao: 0.5, wolken: true,  msaa: 4, deeltjes: 1 },
};
// Trappen van Auto, van mooi naar zuinig. Elke stap is echt lichter voor de videokaart dan de vorige: eerst een kleinere
// schaduwkaart, dan minder MSAA, dan een lagere resolutie en pas laat AO uit. Auto begint op Middel (niet op Hoog),
// zodat een nieuwe speler nooit met de zwaarste stand begint; een snelle machine klimt vanzelf omhoog (zie AutoKwaliteit).
export const AUTO_TRAPPEN = [
  { ...NIVEAUS.hoog, naam: 'Hoog' },
  { ...NIVEAUS.hoog, naam: 'Hoog (lichter)', schaduw: 2048 },
  { ...NIVEAUS.middel, naam: 'Middel' },
  { ...NIVEAUS.middel, naam: 'Middel (lichter)', msaa: 0 },
  { ...NIVEAUS.middel, naam: 'Middel (zuinig)', schaal: 0.8, msaa: 0, deeltjes: 0.65 },
  { ...NIVEAUS.laag, naam: 'Laag' },
  { ...NIVEAUS.laag, naam: 'Laag (zuinig)', schaal: 0.6 },
];
// Geschat werk voor de videokaart (alleen om trappen met elkaar te vergelijken): beeldpunten × (scène + MSAA + AO) + schaduw.
const zwaarte = l => l.schaal ** 2 * (0.55 + 0.2 * l.msaa + (l.ao ? 0.25 : 0)) + l.schaduw / 40960;
// Telefoon of tablet: één stap lager beginnen (veel beeldpunten, kleine videokaart).
function beginTrap() {
  return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 3 : 2;
}

export function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || '{}');
    return {
      maxFps: FPS_OPTIES.includes(s.maxFps) ? s.maxFps : DEFAULTS.maxFps,
      kwaliteit: KWALITEITEN.includes(s.kwaliteit) ? s.kwaliteit : DEFAULTS.kwaliteit,
      volume: VOLUMES.includes(s.volume) ? s.volume : DEFAULTS.volume,
      muziek: VOLUMES.includes(s.muziek) ? s.muziek : DEFAULTS.muziek,
      // Waar Auto de vorige keer op uitkwam (0 = Hoog, hoger = zuiniger): dan begint een nieuwe sessie daar meteen,
      // in plaats van eerst een paar seconden op de zwaarste stand te draaien.
      autoTrap: s.autoVersie === AUTO_VERSIE && Number.isInteger(s.autoTrap) && s.autoTrap >= 0 && s.autoTrap < AUTO_TRAPPEN.length ? s.autoTrap : DEFAULTS.autoTrap,
      autoVersie: AUTO_VERSIE,
    };
  } catch { return { ...DEFAULTS }; }
}

export function saveSettings(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* opslag geblokkeerd: dan blijft het bij deze sessie */ }
}

// Automatische kwaliteit. Krijgt elke getekende frame de duur en de rekentijd van de pagina (ms) en beslist eens per seconde.
//  - Doel: de schermvernieuwing (hooguit 120), of de max fps als die lager is. Mist meer dan 20% van de frames dat 4 s lang,
//    dan een stap lichter. Een enkele uitschieter of een korte piek door een ramp telt zo niet mee.
//  - Waar zit het? Komen de late frames door rekenwerk van de pagina zelf (processor), dan helpt een lagere resolutie niet:
//    dan gaat alleen uit wat de processor kost (`zuinig`: AO-pass, wolken, minder deeltjes) en blijft het beeld scherp.
//  - Helpt zelfs half zoveel werk voor de videokaart niets, dan lag het daar niet aan: terug naar waar we waren. Kwamen de frames daarbij
//    heel regelmatig, dan is dat de snelheid van het scherm (ander scherm, spaarstand van een telefoon) en wordt dat het doel.
//  - Alles op tijd: na een paar stabiele seconden een stap mooier proberen. Mislukt dat, dan meteen terug en die stap steeds
//    langer met rust laten (30 s, 2 min, 8 min, 15 min), zodat Auto niet heen en weer slingert.
const MAX_FPS = 120;             // meer hoeft niet: anders jaagt een 240Hz-scherm Auto naar Laag
// s stabiel voor een stap mooier: kort zolang er nog niets mislukt is, iets langer na het zakken door een ramp.
const WACHT_BEGIN = 8, WACHT_ZAK = 10, WACHT = 20;
const PROEF = 20;                // s waarin een nieuwe stap zich moet bewijzen
export class AutoKwaliteit {
  constructor(onChange, trap = DEFAULTS.autoTrap) {
    this.onChange = onChange;
    this.verversMs = 1000 / 60;    // schermvernieuwing waar we van uitgaan
    this.snelst = this.verversMs;  // de snelste die we echt gezien hebben
    this.doelFps = 60;
    this.deltas = []; this.vorige = 0; this.meting = 0; this.sneller = 0;
    this.klok = 0;                 // gemeten seconden
    this.gok = 0; this.gokTot = Infinity;
    this.begin(trap);
  }

  // Opnieuw beginnen op deze trap (bij het laden en als de speler Auto kiest).
  begin(trap) {
    this.trap = trap;              // 0 = mooiste
    this.zuinig = false;
    this.wacht = WACHT_BEGIN;
    this.proef = null;             // { trap, zuinig, tot }: de stap mooier die we net namen
    this.daling = null;            // { trap, ms }: waar het zakken begon en hoe traag het daar was
    this.blok = new Map();         // trap (of 'cpu') -> { tot, keer }: niet proberen vóór dit moment
    this.reset();
  }

  niveau() {
    const l = AUTO_TRAPPEN[this.trap];
    return this.zuinig ? { ...l, naam: `${l.naam}, minder rekenwerk`, ao: 0, wolken: false, deeltjes: Math.min(l.deeltjes, 0.5) } : l;
  }

  // Elke rAF-aanroep (ook overgeslagen frames): schat de schermvernieuwing, zodat het doel nooit boven wat het scherm
  // kan tonen ligt.
  tik(now) {
    if (this.vorige) this.deltas.push(now - this.vorige);
    this.vorige = now;
    if (this.deltas.length < 30 || now - this.meting <= 1000) return;
    this.deltas.sort((a, b) => a - b);
    // Niet de mediaan maar het 12,5e percentiel: op een 120Hz-scherm mist een zware stand vaak de helft van de
    // frames, waardoor de mediaan 16,7 ms zegt en we het scherm voor 60Hz aanzien. De snelste intervallen verraden
    // de echte vernieuwing. Pas geloven als het twee keer achter elkaar duidelijk sneller is (niet elke trilling).
    const snel = this.deltas[this.deltas.length >> 3];
    this.sneller = snel > 3 && snel < this.verversMs * 0.92 ? this.sneller + 1 : 0;
    if (this.sneller >= 2) { this.verversMs = snel; this.snelst = Math.min(this.snelst, snel); this.sneller = 0; }
    this.deltas.length = 0; this.meting = now;
  }

  leeg() { this.t = 0; this.frames = 0; this.laat = 0; this.laatCpu = 0; this.cpuSom = 0; this.min = Infinity; this.max = 0; }

  reset() {
    this.leeg();
    this.slecht = 0; this.goed = 0;
    this.negeer = 1.5;             // seconden na een wissel niet meten (nieuwe render targets, vollopende wachtrij)
  }

  // dt = ms sinds de vorige getekende frame, cpu = ms rekentijd van de pagina in die vorige frame.
  frame(dt, maxFps, cpu = 0) {
    const scherm = Math.max(this.verversMs, 1000 / MAX_FPS), limiet = maxFps ? 1000 / maxFps : 0;
    const verwacht = Math.max(scherm, limiet);
    this.doelFps = 1000 / verwacht;
    // Een max fps die niet op het scherm past (120 op 144 Hz) wisselt korte en één vernieuwing langere frames af: dat hoort zo.
    const grens = Math.max(verwacht * 1.6, limiet > this.verversMs * 1.05 ? limiet + this.verversMs * 1.1 : 0);
    if (dt > 400) { this.reset(); return; }   // tabblad op de achtergrond of een lange pauze: opnieuw beginnen met meten
    if (this.negeer > 0) { this.negeer -= dt / 1000; return; }
    this.t += dt / 1000; this.frames++; this.cpuSom += cpu;
    if (dt < this.min) this.min = dt;
    if (dt > this.max) this.max = dt;
    if (dt > grens) { this.laat++; if (cpu > verwacht * 0.7 && cpu > dt * 0.4) this.laatCpu++; }
    if (this.t < 1) return;
    const ms = this.t * 1000 / this.frames;
    this.klok += this.t;
    const m = { ms, fps: 1000 / ms, laat: this.laat / this.frames, cpuLaat: this.laatCpu > this.laat / 2, cpu: this.cpuSom / this.frames / verwacht,
      regelmatig: this.max < this.min * 1.15 };
    this.leeg();
    this.beoordeel(m);
  }

  // m: gemiddelde van deze seconde. De beslissing hangt vooral aan het deel late frames, niet aan het gemiddelde: één
  // uitschieter (vuilnisophaling, ander programma) is maar 1 van de 120 frames.
  beoordeel(m) {
    this.laatDeel = m.laat;        // laatste meting (voor de F3-regel en om te kunnen debuggen)
    if (this.klok >= this.gokTot) { this.gokTot = Infinity; this.verversMs = this.snelst; }   // klopt de gok nog?
    this.slecht = m.laat > 0.2 || m.fps < this.doelFps * 0.85 ? this.slecht + 1 : 0;
    this.goed = m.laat < 0.05 && m.fps > this.doelFps * 0.9 ? this.goed + 1 : 0;
    if (this.proef && this.klok >= this.proef.tot) {   // bewezen: een volgende keer zakken ligt aan een ramp
      this.blok.delete(this.proef.naam); this.proef = null;
    }
    if (this.goed >= 5) this.daling = null;
    if (this.proef && this.slecht && (this.slecht >= 2 || m.laat > 0.5)) return this.mislukt();
    if (this.slecht >= (this.daling ? 2 : 4)) return this.zak(m);
    if (this.goed >= this.wacht) this.klim(m);
  }

  mag(naam) { return this.klok >= (this.blok.get(naam)?.tot ?? 0); }
  blokkeer(naam, basis) {
    const keer = this.blok.get(naam)?.keer ?? 0;
    this.blok.set(naam, { tot: this.klok + Math.min(900, basis * 4 ** keer), keer: keer + 1 });
  }

  mislukt() {
    const p = this.proef;
    this.proef = null; this.wacht = WACHT;
    this.blokkeer(p.naam, 30);
    this.zet(p.trap, p.zuinig);
  }

  zak(m) {
    this.wacht = Math.max(this.wacht, WACHT_ZAK);
    this.slecht = 0;
    if (m.cpuLaat) {               // de processor: resolutie en MSAA laten staan
      if (!this.zuinig) this.zet(this.trap, true);
      return;
    }
    if (this.trap >= AUTO_TRAPPEN.length - 1 && !this.daling) return;
    if (!this.mag('zakken')) return;
    this.daling ||= { trap: this.trap, ms: m.ms };
    const d = this.daling, deel = zwaarte(this.niveau()) / zwaarte({ ...AUTO_TRAPPEN[d.trap], ...(this.zuinig && { ao: 0 }) });
    let trap = this.trap + 1;
    if (m.ms > d.ms * 0.95) {      // tot nu toe niets sneller
      if (deel < 0.5 || (this.trap === AUTO_TRAPPEN.length - 1 && this.trap !== d.trap)) {   // en dat met de helft van het werk
        if (m.regelmatig && m.ms > this.verversMs * 1.15) {
          // Een gok, dus na 2 minuten nog eens kijken. Komt er dan hetzelfde uit, dan geloven we het (tik() ziet een sneller scherm).
          if (Math.abs(m.ms - this.gok) < m.ms * 0.05) this.snelst = m.ms; else this.gokTot = this.klok + 120;
          this.verversMs = this.gok = m.ms;
          this.wacht = WACHT_BEGIN;
        }
        this.daling = null;
        this.blokkeer('zakken', 20);
        return this.zet(d.trap, this.zuinig);
      }
      // Een scherm toont alleen hele vernieuwingen: pas bij half zoveel werk is het zeker te zien. Daar meteen heen.
      if (deel < 0.85) while (trap < AUTO_TRAPPEN.length - 1 && zwaarte(AUTO_TRAPPEN[trap]) >= zwaarte(AUTO_TRAPPEN[d.trap]) * 0.5) trap++;
    }
    if (this.trap < AUTO_TRAPPEN.length - 1) this.zet(trap, this.zuinig);
  }

  klim(m) {
    const terug = { trap: this.trap, zuinig: this.zuinig, tot: this.klok + PROEF };
    if (this.zuinig && m.cpu < 0.5 && this.mag('cpu')) { this.proef = { ...terug, naam: 'cpu' }; this.zet(this.trap, false); }
    else if (this.trap > 0 && this.mag(this.trap - 1)) { this.proef = { ...terug, naam: this.trap - 1 }; this.zet(this.trap - 1, this.zuinig); }
  }

  zet(trap, zuinig) {
    this.trap = trap; this.zuinig = zuinig;
    this.reset();
    this.onChange(this.niveau());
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
