// Muziek van Disasters: vier tracks (/disasters/audio/muziek_*.ogg, gemaakt met Suno) zacht onder de geluiden.
// disasters.html zegt een paar keer per seconde wat er hoort te klinken (kies()); hier zitten de overgangen, het rondlopen
// en de sterkte. Twee spelers (decks): de nieuwe track komt op terwijl de oude wegzakt. Ze streamen, dus een lange track
// staat niet uitgepakt in het geheugen. Uitleg: docs/disasters/audio.md.

/** sec = lengte, over = zoveel seconden loopt het eind over in het nieuwe begin (0 = één keer), sterk = volume bij 50%. */
export const TRACKS = {
  lobby: { sec: 39.97, over: 1.6, sterk: 0.3 },
  rust: { sec: 209.97, over: 3, sterk: 0.2 },
  eng: { sec: 164.85, over: 3.5, sterk: 0.16 },
  winst: { sec: 30.53, over: 0, sterk: 0.32 },
};
/** Rampen met de enge track, en hoeveel zachter de muziek is zodra er een ramp bezig is (dan gaan de geluiden voor). */
export const ENG = ['blackout', 'zombies', 'weerwolf'];
const RAMP = 0.5;

/**
 * Welke track hoort hierbij? fase: van de server, null = oefenmodus. actief: Map of Set met de rampen die bezig zijn.
 * Geeft { naam, zacht } (naam null = stil).
 */
export function kiesTrack({ fase = null, actief = null, gewonnen = false, begonnen = true } = {}) {
  if (!begonnen || fase === 'wachten' || fase === 'stemmen' || fase === 'laden') return { naam: 'lobby', zacht: 1 };
  if (fase === 'uitslag') return { naam: gewonnen ? 'winst' : null, zacht: 1 };
  if (actief?.has('disco')) return { naam: null, zacht: 1 };                       // Disco! heeft eigen muziek
  if (ENG.some(id => actief?.has(id))) return { naam: 'eng', zacht: 1 };
  return { naam: 'rust', zacht: actief?.size ? RAMP : 1 };
}

export class Muziek {
  /** motor: js/klank/motor.js (voor de AudioContext en de volumeknop van het geluid). kies: () => { naam, zacht }. */
  constructor(motor, volume, { kies = kiesTrack.bind(null, { begonnen: false }), versie = '' } = {}) {
    Object.assign(this, { motor, volume, kies, versie });
    this.decks = []; this.nu = null; this.naam = null;
  }

  /** Bij een klik of toets: pas dan mag een browser muziek afspelen. */
  start() {
    const c = this.motor.ctx;
    if (!c || this.decks.length) return;
    for (let i = 0; i < 2; i++) {
      const el = new Audio(); el.preload = 'auto';
      const gain = c.createGain(); gain.gain.value = 0;
      c.createMediaElementSource(el).connect(gain); gain.connect(this.motor.uit);  // langs de limiter: knallen drukken de muziek niet weg
      el.load();                                                                   // iOS: binnen de klik aanraken geeft dit element toestemming
      this.decks.push({ el, gain, naam: null, doel: 0, tot: 0 });
    }
    this.klok = setInterval(() => this.tik(), 200);
  }

  zetVolume(v) { this.volume = v; this.tik(); }

  zet(d, doel, sec) {
    if (d.doel === doel) return;
    d.doel = doel; d.gain.gain.cancelScheduledValues(this.motor.ctx.currentTime);
    d.gain.gain.setTargetAtTime(doel, this.motor.ctx.currentTime, sec / 3);
    d.tot = performance.now() + sec * 1700;                                        // daarna is hij onhoorbaar en mag hij stoppen
  }
  speel(d) { d.el.play()?.catch(() => { /* nog geen toestemming of geen bestand: de volgende tik probeert het weer */ }); }

  tik() {
    if (!this.decks.length) return;
    // Tabblad weg of geluid uit: pauze, en straks verder waar hij was.
    if (!this.motor.actief || !this.volume) { for (const d of this.decks) if (!d.el.paused) d.el.pause(); return; }
    const { naam, zacht } = this.kies(), T = TRACKS[naam], nu = this.nu;
    const sterk = T ? T.sterk * 2 * this.volume * zacht : 0;
    if (naam !== this.naam) {
      this.naam = naam;
      if (T) this.wissel(naam, naam === 'winst' ? 0.3 : 2.5); else this.nu = null;
    } else if (nu && T.over && nu.el.currentTime >= T.sec - T.over) this.wissel(naam, 0.2);   // rondlopen: de track zelf zakt al weg
    for (const d of this.decks) {
      if (d === this.nu) {
        this.zet(d, sterk, d.vers ?? 1.2); d.vers = undefined;
        if (d.el.paused && !d.el.ended) this.speel(d);
      } else if (d.naam) {
        if (!d.uitloop) this.zet(d, 0, 2);
        if (d.uitloop ? d.el.ended : performance.now() > d.tot) { d.el.pause(); d.naam = null; }
      }
    }
  }

  /** Begin een track vooraan op het andere deck. */
  wissel(naam, op) {
    const oud = this.nu, d = this.decks.find(x => x !== oud && !x.naam) || this.decks.find(x => x !== oud);
    if (oud) oud.uitloop = oud.naam === naam;                                      // zelfde track: het eind gewoon laten uitklinken
    d.el.pause(); d.gain.gain.cancelScheduledValues(0); d.gain.gain.value = 0;
    Object.assign(d, { naam, doel: 0, vers: op, uitloop: false });
    d.el.src = `/disasters/audio/muziek_${naam}.ogg${this.versie ? `?v=${encodeURIComponent(this.versie)}` : ''}`;
    this.nu = d; this.speel(d);
  }
}
