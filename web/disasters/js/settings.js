// Instellingen van Disasters: max fps, kwaliteit, volume en de automatische kwaliteitsregeling.
// De instellingen staan in localStorage; disasters.html past ze toe op de renderer.

const KEY = 'disasters.settings';
export const FPS_OPTIES = [30, 60, 120, 0];                 // 0 = onbeperkt
export const KWALITEITEN = ['laag', 'middel', 'hoog', 'auto'];
export const VOLUMES = [0, 0.25, 0.5, 0.75, 1];              // geluid: 0 = uit
export const DEFAULTS = { maxFps: 0, kwaliteit: 'auto', volume: 0.25 };

// Wat elk niveau verandert:
//  schaal  = beeldpunten ten opzichte van het scherm (1 = één pixel per schermpixel, max. 2×)
//  schaduw = grootte van de schaduwkaart (pixels) en dekking rond de speler (blokken)
//  ao      = GTAO: 0 uit, 0.5 halve resolutie, 1 volledige resolutie
//  wolken  = wolken tonen
export const NIVEAUS = {
  laag:   { naam: 'Laag',   schaal: 0.75, schaduw: 1024, straal: 48, ao: 0,   wolken: false },
  middel: { naam: 'Middel', schaal: 1,    schaduw: 2048, straal: 64, ao: 0.5, wolken: true },
  hoog:   { naam: 'Hoog',   schaal: 1,    schaduw: 4096, straal: 64, ao: 1,   wolken: true },
};
// Trappen van Auto, van mooi naar zuinig. Elke stap is iets lichter dan de vorige.
export const AUTO_TRAPPEN = [
  { ...NIVEAUS.hoog, naam: 'Hoog' },
  { ...NIVEAUS.hoog, naam: 'Hoog (lichter)', schaal: 0.85, ao: 0.5 },
  { ...NIVEAUS.middel, naam: 'Middel' },
  { ...NIVEAUS.middel, naam: 'Middel (lichter)', schaal: 0.8 },
  { ...NIVEAUS.laag, naam: 'Laag' },
];

export function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || '{}');
    return {
      maxFps: FPS_OPTIES.includes(s.maxFps) ? s.maxFps : DEFAULTS.maxFps,
      kwaliteit: KWALITEITEN.includes(s.kwaliteit) ? s.kwaliteit : DEFAULTS.kwaliteit,
      volume: VOLUMES.includes(s.volume) ? s.volume : DEFAULTS.volume,
    };
  } catch { return { ...DEFAULTS }; }
}

export function saveSettings(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* opslag geblokkeerd: dan blijft het bij deze sessie */ }
}

// Automatische kwaliteit. Krijgt elke getekende frame de duur (ms) en beslist eens per seconde:
//  - 3 seconden achter elkaar duidelijk onder het doel (of 2 s ver eronder): een stap lichter.
//  - lang genoeg stabiel op het doel: een stap mooier proberen. Valt dat meteen weer terug, dan wordt de
//    wachttijd voor een volgende poging verdubbeld (tot 4 minuten), zodat het niet heen en weer springt.
export class AutoKwaliteit {
  constructor(onChange) {
    this.onChange = onChange;
    this.trap = 0;                 // 0 = mooiste
    this.doelFps = 60;
    this.deltas = []; this.vorige = 0; this.meting = 0;
    this.verversMs = 1000 / 60;    // gaat alleen omlaag: een traag scherm of trage GPU mag het doel niet verlagen
    this.reset();
    this.wacht = 20;               // seconden stabiel voordat we een stap omhoog proberen
    this.laatsteOmhoog = -Infinity;
  }

  // Elke rAF-aanroep (ook overgeslagen frames): schat de schermvernieuwing (kleinste mediaan van het interval per seconde),
  // zodat het doel nooit boven wat het scherm kan tonen ligt.
  tik(now) {
    if (this.vorige) this.deltas.push(now - this.vorige);
    this.vorige = now;
    if (this.deltas.length >= 30 && now - this.meting > 1000) {
      this.deltas.sort((a, b) => a - b);
      const mediaan = this.deltas[this.deltas.length >> 1];
      if (mediaan > 3) this.verversMs = Math.min(this.verversMs, mediaan);
      this.deltas.length = 0; this.meting = now;
    }
  }

  reset() {
    this.t = 0; this.frames = 0; this.som = 0;
    this.slecht = 0; this.zwaar = 0; this.goed = 0;
    this.negeer = 2;               // seconden na een wissel niet meten (shaders, nieuwe render targets)
  }

  // dt in ms van een getekende frame. Frames van meer dan 400 ms (tabblad op de achtergrond) tellen niet mee.
  frame(dt, maxFps) {
    // Doel: de max fps (maar niet meer dan het scherm kan), bij onbeperkt 60.
    this.doelFps = maxFps ? Math.min(maxFps, 1000 / this.verversMs) : 60;
    if (dt > 400) return;
    this.t += dt / 1000;
    if (this.negeer > 0) { this.negeer -= dt / 1000; this.t = 0; this.frames = 0; this.som = 0; return; }
    this.frames++; this.som += dt;
    if (this.t < 1) return;
    const fps = this.frames * 1000 / this.som;
    this.t = 0; this.frames = 0; this.som = 0;
    this.beoordeel(fps);
  }

  beoordeel(fps) {
    const nu = performance.now() / 1000;
    this.slecht = fps < this.doelFps * 0.88 ? this.slecht + 1 : 0;
    this.zwaar = fps < this.doelFps * 0.6 ? this.zwaar + 1 : 0;
    this.goed = fps >= this.doelFps * 0.95 ? this.goed + 1 : 0;
    if ((this.slecht >= 3 || this.zwaar >= 2) && this.trap < AUTO_TRAPPEN.length - 1) {
      if (nu - this.laatsteOmhoog < 25) this.wacht = Math.min(240, this.wacht * 2);   // proef mislukt
      this.zet(this.trap + 1);
    } else if (this.goed >= this.wacht && this.trap > 0) {
      this.laatsteOmhoog = nu;
      this.zet(this.trap - 1);
      // Hield de vorige proef stand, dan mag de wachttijd weer korter.
    } else if (this.goed >= 60) this.wacht = Math.max(20, this.wacht / 2);
  }

  zet(trap) {
    this.trap = trap;
    this.reset();
    this.onChange(AUTO_TRAPPEN[trap]);
  }
}
