// Geluid van Disasters: Web Audio met korte .ogg's (Kenney Impact Sounds, CC0) uit /disasters/audio/.
// Fase 1: alleen de wereld rond de speler (voetstappen, landen, stuiteren, hoofd stoten, schade).
// De groepen worden pas geladen als ze voor het eerst nodig zijn (niet alle 50 geluiden bij de eerste klik).
// Wat nog komt (water, menu, rampen, ruimtelijk geluid): zie docs/disasters/audio.md.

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

// Materiaal (materials.js, key) → voetstapgeluid. Zand knerpt: voorlopig sneeuw (er zit geen zand in het pack).
export const STAP_GELUID = {
  steen: 'footstep_concrete', baksteen: 'footstep_concrete', klei: 'footstep_concrete', kwarts: 'footstep_concrete',
  zandsteen: 'footstep_concrete', onbreekbaar: 'footstep_concrete', licht: 'footstep_concrete',
  hout: 'footstep_wood', ladder: 'footstep_wood',
  gras: 'footstep_grass', aarde: 'footstep_grass', bladeren: 'footstep_grass', plant: 'footstep_grass', zacht: 'footstep_grass',
  wol: 'footstep_carpet',
  zand: 'footstep_snow', ijs: 'footstep_snow',
  // Metaal en glas klinken in Minecraft ook als steen; metaal iets helderder. (De metaalklap klonk als stappen raar.)
  metaal: ['footstep_concrete', 1.15], glas: 'footstep_concrete',
  slijm: 'impactSoft_medium',
};

export class Geluid {
  constructor(volume = 0.25) {
    this.ctx = null;
    this.volume = volume;
    this.buffers = new Map();   // groep → [AudioBuffer]
    this.geladen = new Set();   // groepen waarvoor al een laadpoging loopt/klaar is
    this.wachten = new Map();   // groep → opts van het eerste geluid dat nog moet klinken
    this.laatste = new Map();   // groep → laatst gespeelde variant
  }

  // Browsers laten geluid pas toe na een klik of toets: aanroepen vanuit zo'n gebeurtenis.
  start() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.uit = this.ctx.createGain();
      this.uit.gain.value = this.volume;
      this.uit.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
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
    if (this.uit) this.uit.gain.value = v;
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
    gain.gain.value = Math.min(1.5, volume * GROEPEN[groep]);
    bron.connect(gain).connect(this.uit);
    bron.start();
  }

  stap(mat, volume, toon = 1) {
    const g = STAP_GELUID[mat];
    if (!g) return;
    const [groep, eigen = 1] = Array.isArray(g) ? g : [g];
    this.speel(groep, { volume, toon: toon * eigen });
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
