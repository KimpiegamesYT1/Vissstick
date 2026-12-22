// Geluid van Disasters: de voordeur voor de pagina. Twee bronnen:
// - js/klank/ (de geluidsengine): alles van de wereld en de rampen, uitgerekend in plaats van opgenomen, in 3D.
// - korte .ogg's (Kenney Impact Sounds, CC0) uit /disasters/audio/ voor voetstappen, landen, hoofd stoten en schade; die
//   gaan door dezelfde mixer. Een groep wordt pas geladen als hij voor het eerst nodig is.
// Uitleg en hoe je een geluid toevoegt: docs/disasters/audio.md.

import { Motor } from './klank/motor.js';
import { Regie } from './klank/regie.js';
import { BASIS } from './klank/catalogus.js';

const MAP = '/disasters/audio/';
const VERSIE = typeof document !== 'undefined' ? (document.querySelector('meta[name="disasters-versie"]')?.content || '') : '';

// Groep → aantal varianten (naam_000.ogg .. naam_00n.ogg) en een eigen volume, zodat de groepen even hard klinken
// (alles is op de piek genormaliseerd; gras is gemiddeld ~8 dB zachter, het zachte plofje juist harder).
const GROEPEN = {
  footstep_concrete: 1, footstep_wood: 1, footstep_grass: 2.2, footstep_snow: 1, footstep_carpet: 1.1,
  impactSoft_medium: 0.55, impactSoft_heavy: 0.75, impactPunch_medium: 0.8, impactPunch_heavy: 0.8,
  impactGeneric_light: 1,
};
const VARIANTEN = 5;

// Materiaal (materials.js, key) → voetstapgeluid. 
export const STAP_GELUID = {
  steen: 'footstep_concrete', baksteen: 'footstep_concrete', klei: 'footstep_concrete', kwarts: 'footstep_concrete',
  zandsteen: 'footstep_concrete', onbreekbaar: 'footstep_concrete', licht: 'footstep_concrete',
  hout: 'footstep_wood', ladder: 'footstep_wood',
  gras: 'footstep_grass', aarde: 'footstep_grass', bladeren: 'footstep_grass', plant: 'footstep_grass', zacht: 'footstep_grass',
  wol: 'footstep_carpet',
  ijs: 'footstep_snow',   // zand: eigen geluid uit de engine (stap())
  // Metaal en glas klinken in Minecraft ook als steen; metaal iets helderder. (De metaalklap klonk als stappen raar.)
  metaal: ['footstep_concrete', 1.15], glas: 'footstep_concrete',
  slijm: 'impactSoft_medium',
};

// Voetstappen van andere spelers: dichtbij goed te horen, tot 26 blokken.
const STAP_ANDER = { db: -3, ref: 2.5, ver: 26, n: 1, lus: false, vlak: false, bed: false, tegelijk: 8, tussen: 25, prio: 2.5 };
const STIL_MENU = new Set(['ui_klik', 'ui_zweef', 'ui_vak', 'ui_kies', 'ui_stem', 'ui_open', 'ui_dicht', 'ui_bericht', 'ui_aftel']);

export class Geluid {
  constructor(volume = 0.25, { mobiel = false } = {}) {
    this.ctx = null;
    this.motor = new Motor({ mobiel, versie: VERSIE });   // de geluidsengine (docs/disasters/audio.md)
    this.regie = new Regie(this.motor);
    this.regie.stap = (mat, x, y, z, volume, toon) => this.stapOp(mat, x, y, z, volume, toon);   // voetstappen van anderen
    this.volume = volume;
    this.buffers = new Map();   // groep → [AudioBuffer]
    this.geladen = new Set();   // groepen waarvoor al een laadpoging loopt/klaar is
    this.wachten = new Map();   // groep → opts van het eerste geluid dat nog moet klinken
    this.laatste = new Map();   // groep → laatst gespeelde variant
  }

  // Browsers laten geluid pas toe na een klik of toets: aanroepen vanuit zo'n gebeurtenis.
  start() {
    if (!this.ctx) {
      this.motor.start(this.volume);
      this.ctx = this.motor.ctx;
      if (!this.ctx) return;
      this.motor.klaarzetten(BASIS);
      // Tabblad weg: het spel tekent dan niet meer, dus doorlopende geluiden zouden blijven hangen.
      document.addEventListener('visibilitychange', () => this.waak());
    }
    this.waak();
  }

  // Alleen draaien als er iets te horen valt (scheelt ook rekenwerk als het geluid uit staat).
  waak() {
    if (!this.ctx) return;
    const aan = this.volume > 0 && !document.hidden;
    if (aan && this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    else if (!aan && this.ctx.state === 'running') this.ctx.suspend().catch(() => {});
  }

  // Elke frame (disasters.html): wat er in de wereld te horen is, zie js/klank/regie.js.
  update(dt, spel) { this.regie.update(dt, spel); }

  /**
   * Menu of melding (ui_… uit de catalogus). Het geluidje bij een gewone melding vervalt als er net een echte aankondiging
   * was (een ramp begint met een titel én een melding). De eerste klik zet het geluid pas aan: dan klinkt hij zodra dat kan.
   */
  menu(naam, opts = {}) {
    if (!naam || !this.ctx || !this.volume || document.hidden) return;
    const nu = performance.now();
    if (naam === 'ui_melding') { if (nu < (this.meldStil || 0)) return; } else if (!STIL_MENU.has(naam)) this.meldStil = nu + 700;
    if (this.motor.actief) this.motor.speel(naam, opts);
    else if (naam === 'ui_klik') this.ctx.resume().then(() => this.motor.speel(naam, opts)).catch(() => {});
  }

  // Laadt één groep (5 varianten) on demand. ?v=versie: mag lang in de browsercache blijven; een update geeft een
  // nieuwe URL. De eerste variant die klaar is speelt een eventueel wachtend geluid van die groep meteen.
  laadGroep(groep) {
    if (!this.ctx || this.geladen.has(groep) || GROEPEN[groep] === undefined) return;
    this.geladen.add(groep);
    const lijst = this.buffers.get(groep) || [];
    this.buffers.set(groep, lijst);
    for (let i = 0; i < VARIANTEN; i++) {
      const url = `${MAP}${groep}_${String(i).padStart(3, '0')}.ogg${VERSIE ? `?v=${encodeURIComponent(VERSIE)}` : ''}`;
      fetch(url)
        .then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status))
        .then(b => this.ctx.decodeAudioData(b))
        .then(buf => {
          lijst.push(buf);
          const wacht = this.wachten.get(groep);
          if (wacht) { this.wachten.delete(groep); this.speelNu(groep, lijst, wacht); }
        })
        .catch(() => { /* ontbrekend geluid: dan klinkt die variant gewoon niet */ });
    }
  }

  laad() { for (const groep of Object.keys(GROEPEN)) this.laadGroep(groep); }

  zetVolume(v) {
    this.volume = v;
    if (this.motor.uit) this.motor.uit.gain.value = v;
    this.waak();
  }

  // Een willekeurige variant (niet twee keer dezelfde achter elkaar) met een klein beetje toonverschil.
  speel(groep, opts = {}) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.volume || GROEPEN[groep] === undefined) return;
    const lijst = this.buffers.get(groep);
    if (!lijst?.length) {
      if (!this.wachten.has(groep)) this.wachten.set(groep, opts);
      this.laadGroep(groep);
      return;
    }
    this.speelNu(groep, lijst, opts);
  }

  speelNu(groep, lijst, { volume = 1, toon = 1 } = {}) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.volume) return;
    let i = Math.floor(Math.random() * lijst.length);
    if (lijst.length > 1 && i === this.laatste.get(groep)) i = (i + 1) % lijst.length;
    this.laatste.set(groep, i);
    const bron = ctx.createBufferSource();
    bron.buffer = lijst[i];
    bron.playbackRate.value = toon * (0.92 + Math.random() * 0.16);
    const gain = ctx.createGain();
    gain.gain.value = Math.min(1.5, volume * GROEPEN[groep]) * 0.6;
    bron.connect(gain).connect(this.motor.effect);
    // Een beetje galm van de ruimte waarin je staat, zodat stappen binnen anders klinken dan buiten.
    const nat = ctx.createGain(); nat.gain.value = 0.22;
    gain.connect(nat); nat.connect(this.motor.galm.buiten.in); nat.connect(this.motor.galm.binnen.in);
    bron.onended = () => { gain.disconnect(); nat.disconnect(); };
    bron.start();
  }

  stap(mat, volume, toon = 1) {
    if (mat === 'zand') { this.motor.speel('stap_zand', { volume: volume * 2, toon }); return; }
    const g = STAP_GELUID[mat];
    if (!g) return;
    const [groep, eigen = 1] = Array.isArray(g) ? g : [g];
    this.speel(groep, { volume, toon: toon * eigen });
  }

  /** Een voetstap van iemand anders, in 3D op zijn plek. */
  stapOp(mat, x, y, z, volume, toon = 1) {
    if (mat === 'zand') { this.motor.speel('stap_zand', { x, y, z, volume: volume * 2.2, toon }); return; }
    const g = STAP_GELUID[mat]; if (!g) return;
    const [groep, eigen = 1] = Array.isArray(g) ? g : [g], lijst = this.buffers.get(groep);
    if (!lijst?.length) { this.laadGroep(groep); return; }
    const buf = lijst[Math.floor(Math.random() * lijst.length)];
    this.motor.speel('stap', { x, y, z, volume: Math.min(1.6, volume * GROEPEN[groep]), toon: toon * eigen, opname: { buf, c: STAP_ANDER } });
  }

  // Gebeurtenissen van de speler (player.takeEvents()) omzetten in geluid.
  speler(e) {
    switch (e.type) {
      case 'stap':
        return this.stap(e.mat, e.sluip ? 0.3 : e.sprint ? 0.7 : 0.5);
      case 'land': {
        if (e.val < 0.4) return;   // een trede of halve plaat af: geen landingsgeluid
        this.stap(e.mat, Math.min(1, 0.5 + e.val * 0.08), 0.9);
        // Van hoog gevallen: er komt een doffe plof bij, harder naarmate de val dieper was.
        if (e.val > 3.5) this.speel('impactSoft_heavy', { volume: Math.min(1, (e.val - 3) * 0.15), toon: 0.85 });
        return;
      }
      case 'stuiter':
        return this.speel('impactSoft_medium', { volume: Math.min(1, 0.3 + e.kracht), toon: 1.25 });
      case 'hoofd':
        return this.speel('impactGeneric_light', { volume: 0.35 });
      case 'schade':
        if (e.health <= 0) return;   // de dood heeft een eigen geluid
        return this.speel(e.amount >= 4 ? 'impactPunch_heavy' : 'impactPunch_medium', { volume: 0.8 });
      case 'dood':
        return this.speel('impactPunch_heavy', { volume: 1, toon: 0.7 });
    }
  }
}
