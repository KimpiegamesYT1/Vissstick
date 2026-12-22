// Motor van de geluidsengine: laadt geluiden (gerekend in werker.js) en mengt ze in 3D met Web Audio.
//
//   motor.speel(naam, { x, y, z, volume, toon, wacht })     los geluid (zonder plek: vlak bij de luisteraar)
//   motor.lus(id, naam, { x, y, z, volume, toon, vanaf })   doorlopend geluid; elke frame opnieuw aanroepen zolang het
//                                                           moet klinken. Een keer niet = rustig uitfaden.
//   motor.klaarzetten([naam, …])                            alvast uitrekenen
//   motor.update(dt, { camera, world })                     elke frame, na alle lus()-aanroepen
//
// Elke stem: bron → sterkte → laagdoorlaat (lucht en muren dempen het hoog) → richting (HRTF) → bus, met een aftakking
// naar de galm. Geluid komt met 343 m/s aan, bewegende bronnen verschuiven van toon (Doppler), blokken tussen jou en de
// bron dempen, en de galm volgt de ruimte waarin je staat. Harde knallen drukken de omgeving even weg.
// Bussen: effect + bed (omgeving) → gehoor (onder water, na een klap) → limiter → volumeknop.

import { CATALOGUS } from './catalogus.js';

export const MOTOR = {
  geluidssnelheid: 343,
  stemmen: 44, stemmenMobiel: 20,       // zoveel losse geluiden tegelijk; daarboven valt de minst belangrijke af
  hrtf: 14,                             // zoveel stemmen met HRTF, de rest met gewone panning (goedkoper)
  geheugen: 110e6, geheugenMobiel: 48e6, // bytes aan uitgerekend geluid; daarboven gaat weg wat het langst stil was
  teLaat: 0.45,                         // s: was het geluid pas later klaar, dan slaan we het over (beeld en geluid los)
  omgevingElke: 0.25,                   // s tussen twee metingen van de ruimte
};
const db = d => 10 ** (d / 20);
const klem = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
// Vaste richtingen om de ruimte te meten: omhoog, schuin omhoog en opzij.
const STRALEN = [];
for (const [h, n] of [[1, 1], [0.75, 4], [0.35, 6], [0, 6]]) for (let i = 0; i < n; i++) {
  const a = (i + h) / n * Math.PI * 2, c = Math.sqrt(1 - h * h); STRALEN.push([Math.cos(a) * c, h, Math.sin(a) * c]);
}

/** Afstand tot het eerste volle blok vanaf (x, y, z) in richting (dx, dy, dz), hooguit `ver`. */
export function straal(w, x, y, z, dx, dy, dz, ver) {
  for (let t = 0.6; t < ver; t += 0.6) if (w.isSolidFull[w.getBlock(Math.floor(x + dx * t), Math.floor(y + dy * t), Math.floor(z + dz * t))]) return t;
  return ver;
}
/** Hoeveel blok er tussen twee punten zit: 0 = vrij zicht, 1 = dichtgemetseld (3 of meer blokken). */
export function afdekking(w, ax, ay, az, bx, by, bz) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, d = Math.hypot(dx, dy, dz);
  if (d < 1.5) return 0;
  const n = Math.min(48, Math.ceil(d / 0.7)); let vol = 0;
  for (let i = 1; i < n; i++) {
    const f = i / n; if (f * d > d - 0.9) break;       // het blok van de bron zelf telt niet
    if (w.isSolidFull[w.getBlock(Math.floor(ax + dx * f), Math.floor(ay + dy * f), Math.floor(az + dz * f))]) vol += d / n;
    if (vol >= 3) return 1;
  }
  return vol / 3;
}

export class Motor {
  constructor({ mobiel = false, versie = '' } = {}) {
    this.mobiel = mobiel; this.versie = versie;
    this.ctx = null; this.uit = null;
    this.buffers = new Map();      // naam → [{ buf, gebruikt }]
    this.wachtrij = []; this.onderweg = new Map(); this.nr = 0; this.aangevraagd = new Set();
    this.bytes = 0;
    this.stemmen = [];             // losse geluiden die nu klinken
    this.lussen = new Map();       // id → stem
    this.laatste = new Map();      // naam → tijd van de laatste start (tussen)
    this.vorige = new Map();       // naam → laatst gespeelde variant
    this.oor = { x: 0, y: 0, z: 0 }; this.world = null;
    this.binnen = 0; this.binnenNu = 0; this.meetTijd = 0;
    this.drukte = 0; this.stil = 1;      // hoe druk het is (0..1); stil < 1: omgeving zachter (Black-out)
    this.onderwater = false; this.doof = 0; this.duik = 0;
  }

  get actief() { return !!this.ctx && this.ctx.state === 'running'; }

  start(volume) {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC({ latencyHint: 'interactive' });
    const g = (v, naar) => { const n = c.createGain(); n.gain.value = v; n.connect(naar); return n; };
    this.uit = g(volume, c.destination);
    // Limiter: vangt opgestapelde knallen op zonder dat het vervormt.
    const lim = c.createDynamicsCompressor();
    lim.threshold.value = -9; lim.knee.value = 6; lim.ratio.value = 16; lim.attack.value = 0.002; lim.release.value = 0.22;
    lim.connect(this.uit);
    this.gehoor = c.createBiquadFilter(); this.gehoor.type = 'lowpass'; this.gehoor.frequency.value = 20000; this.gehoor.Q.value = 0.5;
    this.gehoor.connect(lim);
    this.som = g(1.3, this.gehoor);
    this.effect = g(1, this.som);
    this.menu = g(1.3, lim);                            // menu en meldingen: langs gehoor en galm
    // De omgeving klinkt binnen doffer en zachter.
    this.bedFilter = c.createBiquadFilter(); this.bedFilter.type = 'lowpass'; this.bedFilter.frequency.value = 18000; this.bedFilter.Q.value = 0.4;
    this.bed = g(1, this.bedFilter); this.bedFilter.connect(this.som);
    this.galm = {};
    for (const k of ['buiten', 'binnen']) {
      const conv = c.createConvolver(); conv.normalize = false;
      const terug = g(k === 'buiten' ? 0.5 : 0, this.som); conv.connect(terug);
      this.galm[k] = { conv, terug, in: g(1, conv) };
    }
    this.maakWerkers();
  }

  // ---------- Geluiden uitrekenen ----------

  maakWerkers() {
    this.werkers = [];
    const n = !this.mobiel && (navigator.hardwareConcurrency || 4) >= 8 ? 2 : 1;
    try {
      for (let i = 0; i < n; i++) {
        const w = new Worker(`/disasters/js/klank/werker.js${this.versie ? `?v=${encodeURIComponent(this.versie)}` : ''}`, { type: 'module' });
        w.bezig = 0;
        w.onmessage = e => { w.bezig = 0; this.klaar(e.data); };
        w.onerror = e => { e.preventDefault?.(); this.zonderWerker(w); };
        this.werkers.push(w);
      }
    } catch { this.werkers = []; }
  }

  // Een werker die niet start (oude browser): dan op de hoofddraad, één geluid per keer.
  zonderWerker(w) {
    this.werkers = this.werkers.filter(x => x !== w); w.terminate();
    const v = this.onderweg.get(w.bezig); if (v) { this.onderweg.delete(w.bezig); this.wachtrij.unshift(v); }
    this.volgende();
  }

  vraag(naam, variant, voorrang = false) {
    const s = `${naam}#${variant}`;
    if (this.aangevraagd.has(s)) {
      const i = voorrang ? this.wachtrij.findIndex(v => v.s === s) : -1;
      if (i > 0) this.wachtrij.unshift(...this.wachtrij.splice(i, 1));
      return;
    }
    this.aangevraagd.add(s);
    this.wachtrij[voorrang ? 'unshift' : 'push']({ naam, variant, s });
    this.volgende();
  }

  /** Alvast uitrekenen: eerst van alles één variant, daarna de rest. */
  klaarzetten(namen) {
    if (!this.ctx) return;
    const max = Math.max(1, ...namen.map(n => CATALOGUS[n]?.n || 0));
    for (let v = 0; v < max; v++) for (const naam of namen) if (v < this.varianten(naam)) this.vraag(naam, v);
  }
  varianten(naam) { const n = CATALOGUS[naam]?.n || 0; return this.mobiel ? Math.min(n, 2) : n; }

  volgende() {
    if (!this.wachtrij.length) return;
    const w = this.werkers.find(x => !x.bezig);
    if (w) {
      const v = this.wachtrij.shift(); w.bezig = ++this.nr; this.onderweg.set(this.nr, v);
      w.postMessage({ nr: this.nr, naam: v.naam, variant: v.variant });
      if (this.werkers.length > 1) this.volgende();
    } else if (!this.werkers.length && !this.zelf) {
      const v = this.wachtrij.shift(), nr = ++this.nr; this.onderweg.set(nr, v);
      this.zelf = import('./bouw.js').then(m => ({ nr, kanalen: m.bouw(v.naam, v.variant) })).catch(e => ({ nr, fout: String(e) }))
        .then(uit => { setTimeout(() => { this.zelf = null; this.klaar(uit); }, 60); });
    }
  }

  klaar({ nr, kanalen, fout }) {
    const v = this.onderweg.get(nr); this.onderweg.delete(nr);
    if (v && kanalen) {
      const buf = this.ctx.createBuffer(kanalen.length, kanalen[0].length, 48000);
      kanalen.forEach((k, i) => buf.copyToChannel(k, i));
      if (v.naam === 'galm_buiten') this.galm.buiten.conv.buffer = buf;
      else if (v.naam === 'galm_binnen') this.galm.binnen.conv.buffer = buf;
      else {
        if (!this.buffers.has(v.naam)) this.buffers.set(v.naam, []);
        this.buffers.get(v.naam).push({ buf, s: v.s, gebruikt: this.ctx.currentTime });
        this.bytes += buf.length * buf.numberOfChannels * 4;
        this.ruimOp();
        if (v.straks && performance.now() - v.straks.t < MOTOR.teLaat * 1000) this.speel(v.naam, v.straks.o);
      }
    } else if (fout) console.warn(`geluid ${v?.naam}: ${fout}`);
    this.volgende();
  }

  ruimOp() {
    const max = this.mobiel ? MOTOR.geheugenMobiel : MOTOR.geheugen;
    if (this.bytes <= max) return;
    const inGebruik = new Set([...this.stemmen, ...this.lussen.values()].map(s => s.bron.buffer)), nu = this.ctx.currentTime;
    const alles = [...this.buffers].flatMap(([naam, l]) => l.map(b => ({ naam, b }))).filter(e => !inGebruik.has(e.b.buf) && nu - e.b.gebruikt > 20)
      .sort((a, b) => a.b.gebruikt - b.b.gebruikt);
    for (const { naam, b } of alles) {
      if (this.bytes <= max * 0.85) break;
      const l = this.buffers.get(naam); l.splice(l.indexOf(b), 1); if (!l.length) this.buffers.delete(naam);
      this.aangevraagd.delete(b.s); this.bytes -= b.buf.length * b.buf.numberOfChannels * 4;
    }
  }

  /** Een willekeurige klare variant (liefst niet twee keer dezelfde), of null; vraagt meteen aan wat er nog mist. */
  kies(naam) {
    const l = this.buffers.get(naam), n = this.varianten(naam);
    if ((l?.length || 0) < n) for (let v = 0; v < n; v++) this.vraag(naam, v, !l?.length && v === 0);
    if (!l?.length) return null;
    let i = Math.floor(Math.random() * l.length);
    if (l.length > 1 && l[i].buf === this.vorige.get(naam)) i = (i + 1) % l.length;
    this.vorige.set(naam, l[i].buf); l[i].gebruikt = this.ctx.currentTime;
    return l[i].buf;
  }

  // ---------- Stemmen ----------

  /** Sterkte, demping en galm voor een geluid op afstand d met afdekking a (0..1). */
  static verzwakking(c, d, a = 0) {
    if (d >= c.ver) return { g: 0, fc: 400, nat: 0 };
    const rand = c.ver === Infinity ? 1 : Math.min(1, (c.ver - d) / (c.ver * 0.25));   // aan het eind rustig naar nul
    const g = c.ref / Math.max(c.ref, d) * rand * (1 - 0.55 * a);
    const fc = 20000 * Math.exp(-Math.max(0, d - 4) / 85) * (1 - a) ** 2 + 450;         // lucht en muren eten het hoog op
    return { g, fc: Math.min(20000, fc), nat: klem(0.12 + d / (c.ref * 9), 0, 0.75) + a * 0.15 };
  }

  maakStem(naam, buf, o, c) {
    const ctx = this.ctx, plek = !c.vlak && Number.isFinite(o.x);
    const bron = ctx.createBufferSource(); bron.buffer = buf; bron.loop = c.lus;
    const sterkte = ctx.createGain(); sterkte.gain.value = 0; bron.connect(sterkte);
    const s = { naam, c, bron, sterkte, plek, x: o.x, y: o.y, z: o.z, volume: o.volume ?? 1, toon: o.toon ?? 1, af: 0, meet: 0, weg: false };
    let eind = sterkte;
    if (plek) {
      s.filter = ctx.createBiquadFilter(); s.filter.type = 'lowpass'; s.filter.Q.value = 0.4;
      s.pan = ctx.createPanner();
      const hrtf = !this.mobiel && this.stemmen.length + this.lussen.size < MOTOR.hrtf;
      s.pan.panningModel = hrtf ? 'HRTF' : 'equalpower'; s.pan.rolloffFactor = 0;   // de afstand rekenen we zelf
      sterkte.connect(s.filter); s.filter.connect(s.pan); eind = s.pan;
      this.zetPlek(s, true);
    }
    eind.connect(c.ui ? this.menu : c.bed ? this.bed : this.effect);
    if (!c.bed && !c.ui) {
      s.nat = ctx.createGain(); s.nat.gain.value = c === CATALOGUS.disco ? 0.05 : 0.16;
      (s.filter || sterkte).connect(s.nat); s.nat.connect(this.galm.buiten.in); s.nat.connect(this.galm.binnen.in);
    }
    return s;
  }
  zetPlek(s, meteen = false) {
    const p = s.pan, t = this.ctx.currentTime;
    if (p.positionX) for (const [as, k] of [['positionX', 'x'], ['positionY', 'y'], ['positionZ', 'z']]) meteen ? (p[as].value = s[k]) : p[as].setTargetAtTime(s[k], t, 0.03);
    else p.setPosition(s.x, s.y, s.z);
  }
  afstand(s) { return s.plek ? Math.hypot(s.x - this.oor.x, s.y - this.oor.y, s.z - this.oor.z) : 0; }

  /** Sterkte en klankkleur van een stem bijwerken (afstand, muren). */
  pasAan(s, tijd) {
    const t = this.ctx.currentTime, basis = db(s.c.db) * s.volume;
    if (!s.plek) { tijd ? s.sterkte.gain.setTargetAtTime(basis, t, tijd) : (s.sterkte.gain.value = basis); return basis; }
    const d = this.afstand(s);
    if (this.world && t >= s.meet) { s.meet = t + 0.15 + Math.random() * 0.1; s.af = d < 1.5 ? 0 : afdekking(this.world, this.oor.x, this.oor.y, this.oor.z, s.x, s.y, s.z); }
    const v = Motor.verzwakking(s.c, d, s.af), { fc, nat } = v, g = v.g * (1 - this.drukte * 0.6 * klem((d - 14) / 26));   // drukte: de verte wijkt
    if (tijd) { s.sterkte.gain.setTargetAtTime(basis * g, t, tijd); s.filter.frequency.setTargetAtTime(fc, t, tijd); }
    else { s.sterkte.gain.value = basis * g; s.filter.frequency.value = fc; }
    if (s.nat) tijd ? s.nat.gain.setTargetAtTime(nat, t, tijd) : (s.nat.gain.value = nat);
    return basis * g;
  }

  speel(naam, o = {}) {
    const c = o.opname?.c || CATALOGUS[naam];         // opname: { buf, c } = een kant-en-klare opname in 3D (voetstappen van anderen)
    if (!c || !this.actief) return null;
    const nu = performance.now();
    if (nu - (this.laatste.get(naam) ?? -1e9) < c.tussen) return null;
    const plek = !c.vlak && Number.isFinite(o.x), d = plek ? Math.hypot(o.x - this.oor.x, o.y - this.oor.y, o.z - this.oor.z) : 0;
    const hard = db(c.db) * (o.volume ?? 1) * (plek ? Motor.verzwakking(c, d).g : 1);
    if (hard < 0.0012) return null;
    const buf = o.opname?.buf || this.kies(naam);
    if (!buf) {   // nog niet uitgerekend: meteen aanvragen, en spelen als het nog op tijd klaar is
      const v = this.wachtrij.find(q => q.naam === naam) || [...this.onderweg.values()].find(q => q.naam === naam);
      if (v && !v.straks) v.straks = { t: nu, o };
      return null;
    }
    // Te veel stemmen (van dit geluid of samen): de zwakste maakt plaats, of dit geluid valt af.
    // Wat vlak bij je gebeurt gaat voor.
    const rang = c.prio * hard * (plek ? 1 + 2 * klem(1 - d / 14) : 1), t = this.ctx.currentTime;
    // Wat al bijna uitgeklonken is, gaat het eerst weg.
    const nog = s => s.rang * Math.exp(-3 * klem((t - s.begin) / s.bron.buffer.duration));
    const zwakste = l => l.reduce((a, b) => (a && nog(a) <= nog(b) ? a : b), null);
    const zelfde = this.stemmen.filter(s => s.naam === naam && !s.weg), alle = this.stemmen.filter(s => !s.weg);
    const vol = zelfde.length >= c.tegelijk ? zelfde : alle.length >= (this.mobiel ? MOTOR.stemmenMobiel : MOTOR.stemmen) ? alle : null;
    if (vol) { const z = zwakste(vol); if (nog(z) > rang * 1.1) return null; this.stopStem(z, z.bron.buffer.duration > 5 ? 0.5 : 0.04); }
    this.laatste.set(naam, nu);

    const s = this.maakStem(naam, buf, o, c), t0 = this.ctx.currentTime + (o.wacht || 0) + d / MOTOR.geluidssnelheid;
    s.rang = rang; s.begin = t0;
    this.pasAan(s, 0);
    s.bron.playbackRate.value = s.toon * (0.955 + Math.random() * 0.09);   // nooit twee keer precies hetzelfde
    s.bron.onended = () => { this.ruimStem(s); const i = this.stemmen.indexOf(s); if (i >= 0) this.stemmen.splice(i, 1); };
    s.bron.start(t0);
    this.stemmen.push(s);
    return s;
  }

  lus(id, naam, o = {}) {
    const c = CATALOGUS[naam];
    if (!c || !this.actief) return;
    let s = this.lussen.get(id);
    if (s && s.naam !== naam) { this.stopStem(s, 0.3); this.lussen.delete(id); s = null; }
    if (!s) {
      const v = o.volume ?? 1;
      if (v < 0.01) return;
      if (!c.vlak && Math.hypot(o.x - this.oor.x, o.y - this.oor.y, o.z - this.oor.z) > c.ver) return;
      const buf = this.kies(naam); if (!buf) return;
      s = this.maakStem(naam, buf, o, c); s.id = id; s.vorigD = this.afstand(s);
      this.pasAan(s, 0.12);
      s.bron.start(this.ctx.currentTime, (o.vanaf ?? Math.random() * buf.duration) % buf.duration);     // elke lus op een andere plek beginnen, behalve muziek
      this.lussen.set(id, s);
    }
    s.gezien = true; s.volume = o.volume ?? 1; s.toon = o.toon ?? 1;
    if (s.plek) { s.x = o.x; s.y = o.y; s.z = o.z; }
  }

  stopStem(s, tijd = 0.1) {
    if (s.weg) return;
    s.weg = true;
    const t = this.ctx.currentTime;
    s.sterkte.gain.cancelScheduledValues(t); s.sterkte.gain.setTargetAtTime(0, t, tijd);
    s.bron.onended = () => { this.ruimStem(s); const i = this.stemmen.indexOf(s); if (i >= 0) this.stemmen.splice(i, 1); };
    try { s.bron.stop(t + tijd * 6 + 0.02); } catch { /* nog niet gestart */ }
  }
  ruimStem(s) { for (const n of [s.bron, s.sterkte, s.filter, s.pan, s.nat]) n?.disconnect(); }
  stilte() { if (this.ctx) { for (const s of [...this.stemmen, ...this.lussen.values()]) this.stopStem(s, 0.15); this.lussen.clear(); } }

  /** Harde klap dichtbij (kracht 0..1): de omgeving wijkt, en vlakbij hoor je even dof. */
  schok(kracht) {
    this.duik = Math.max(this.duik, klem(kracht));
    if (kracht > 0.6) this.doof = Math.max(this.doof, (kracht - 0.6) / 0.4);
    if (kracht > 0.88) this.speel('oorpiep', { wacht: 0.25 });
  }

  // ---------- Per frame ----------

  update(dt, { camera, world }) {
    if (!this.actief) return;
    this.world = world;
    const t = this.ctx.currentTime, e = camera.matrixWorld.elements, l = this.ctx.listener, p = camera.position;
    this.oor.x = p.x; this.oor.y = p.y; this.oor.z = p.z;
    if (l.positionX) {
      const zet = (as, v) => as.setTargetAtTime(v, t, 0.015);
      zet(l.positionX, p.x); zet(l.positionY, p.y); zet(l.positionZ, p.z);
      zet(l.forwardX, -e[8]); zet(l.forwardY, -e[9]); zet(l.forwardZ, -e[10]); zet(l.upX, e[4]); zet(l.upY, e[5]); zet(l.upZ, e[6]);
    } else { l.setPosition(p.x, p.y, p.z); l.setOrientation(-e[8], -e[9], -e[10], e[4], e[5], e[6]); }

    if ((this.meetTijd -= dt) <= 0) { this.meetTijd = MOTOR.omgevingElke; this.meetRuimte(t); }
    this.duik = Math.max(0, this.duik - dt / 1.6); this.doof = Math.max(0, this.doof - dt / 2.8);
    this.binnenNu += (this.binnen - this.binnenNu) * (1 - Math.exp(-dt * 4));
    const b = this.binnenNu;
    const n = this.stemmen.length + this.lussen.size, druk = klem((n - 6) / 12);
    this.drukte += (druk - this.drukte) * (1 - Math.exp(-dt * (druk > this.drukte ? 5 : 1.2)));
    this.bed.gain.setTargetAtTime((1 - 0.72 * this.duik) * (1 - 0.6 * b) * (1 - 0.3 * this.drukte) * this.stil, t, 0.03);
    this.bedFilter.frequency.setTargetAtTime(this.onderwater ? 20000 : 18000 * (1 - b) ** 2.2 + 520, t, 0.08);
    this.gehoor.frequency.setTargetAtTime(this.onderwater ? 620 : 20000 * Math.exp(-3.2 * this.doof), t, this.onderwater ? 0.03 : 0.05);

    for (const [id, s] of this.lussen) {
      if (!s.gezien) { this.stopStem(s, s.c.vlak ? 0.5 : 0.18); this.lussen.delete(id); continue; }
      s.gezien = false;
      this.pasAan(s, 0.07);
      let toon = s.toon;
      if (s.plek) {
        this.zetPlek(s);
        const d = this.afstand(s), v = (d - s.vorigD) / Math.max(dt, 0.004); s.vorigD = d;     // Doppler
        s.snel = (s.snel || 0) + ((Math.abs(v) < 130 ? v : 0) - (s.snel || 0)) * (1 - Math.exp(-dt * 9));
        toon *= klem(MOTOR.geluidssnelheid / (MOTOR.geluidssnelheid + s.snel), 0.7, 1.5);
      }
      s.bron.playbackRate.setTargetAtTime(toon, t, 0.06);
    }
    for (const s of this.stemmen) if (s.plek && !s.weg && t > s.begin + 0.1) this.pasAan(s, 0.1);
  }

  /** Hoe besloten is het hier? Stralen naar opzij en boven; kort en veel raak = binnen. */
  meetRuimte(t) {
    const w = this.world, o = this.oor;
    if (!w) return;
    let som = 0, gew = 0;
    for (const [dx, dy, dz] of STRALEN) { const g = dy > 0.5 ? 2.4 : 1; som += g * (1 - straal(w, o.x, o.y, o.z, dx, dy, dz, 18) / 18); gew += g; }
    this.binnen = klem((som / gew - 0.3) / 0.42);
    this.galm.binnen.terug.gain.setTargetAtTime(0.75 * this.binnen, t, 0.2);
    this.galm.buiten.terug.gain.setTargetAtTime(0.6 * (1 - this.binnen * 0.85), t, 0.2);
  }
}
