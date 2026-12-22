// Regie van de geluidsengine: kijkt elke frame naar het spel (rampen, vuur, wezens, speler) en zegt de motor wat er
// moet klinken. Losse gebeurtenissen komen binnen via ctx.effecten (js/effecten.js roept explosie(), bliksem(), brokken() …
// aan op this.klank) of rechtstreeks: ctx.effecten?.klank?.los('naam', x, y, z, { volume, toon }).
// Verandert niets aan het spel; valt er iets weg (geen ramp, geen wereld), dan is het hier gewoon stil.

import { BREUK, RAMP_GELUIDEN, SFEER } from './catalogus.js';

const DAK = { hout: 'dak_hout', sierhout: 'dak_hout', bladeren: 'dak_hout', metaal: 'dak_metaal', glas: 'dak_metaal', licht: 'dak_metaal', sierlicht: 'dak_metaal' };
const klem = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const tussen = (a, b) => a + Math.random() * (b - a);
// Wat je in de Black-out extra goed hoort: je ziet niets, dus je moet op je oren af.
const GEVAAR = new Set(['zombie', 'grom', 'witherkreun', 'draakbrul', 'vleermuis', 'klap', 'koe', 'varken', 'schaap']);
const WATER = 0x3f76e4, LAVA = 0xff7a1a;

export class Regie {
  constructor(motor) {
    this.m = motor;
    this.gezien = new Set();        // rampen die nu aan staan (om de start te merken)
    this.klok = new Map();          // naam → seconden tot de volgende keer (elke())
    this.slagen = [];               // plekken waar net een bliksem insloeg: de explosie daarvan is de donder zelf
    this.vuren = []; this.vuurTijd = 0;
    this.vocht = { water: null, lava: null };
    this.kliks = -1; this.ketting = null; this.erin = false;
    this.dt = 0;
    this.w = null; this.donker = false; this.stap = null;   // stap(mat, x, y, z, volume, toon): js/geluid.js
    this.anderen = new Map();       // speler-id → { x, y, z, af, top, grond }
    this.dicht = new Map();         // ding → vorige afstand (langs)
    this.dak = null; this.dakTijd = 0;
  }

  get oor() { return this.m.oor; }
  afstand(x, y, z) { const o = this.oor; return Math.hypot(x - o.x, y - o.y, z - o.z); }
  los(naam, x, y, z, o = {}) { return this.m.speel(naam, { x, y, z, ...o, volume: (o.volume ?? 1) * (this.donker && GEVAAR.has(naam) ? 1.6 : 1) }); }
  isWater(x, y, z) { const w = this.w; return !!w?.inside(Math.floor(x), Math.floor(y), Math.floor(z)) && !!w.info[w.getBlock(Math.floor(x), Math.floor(y), Math.floor(z))].water; }

  /** Ongeveer elke a..b seconden één keer waar (de eerste keer na een deel daarvan). */
  elke(naam, a, b) {
    const t = this.klok.has(naam) ? this.klok.get(naam) - this.dt : tussen(0, b) * 0.6;
    if (t > 0) { this.klok.set(naam, t); return false; }
    this.klok.set(naam, tussen(a, b));
    return true;
  }

  // ---------- Gebeurtenissen (uit effecten.js) ----------

  explosie(x, y, z, r = 4) {
    const nu = performance.now(), d = this.afstand(x, y, z);
    this.slagen = this.slagen.filter(s => nu - s.t < 250);
    if (this.slagen.some(s => Math.hypot(s.x - x, s.y - y, s.z - z) < 3)) return;
    // Een heel salvo (Stormloop, TNT-regen): elke volgende knal zachter, anders wordt het één muur van lawaai.
    this.salvo = (this.salvo || 0) * Math.exp(-(nu - (this.salvoT || 0)) / 700) + 1; this.salvoT = nu;
    const v = klem(0.45 + r * 0.14, 0.4, 1.15) / Math.sqrt(1 + Math.max(0, this.salvo - 2) * 0.35), toon = klem(1.15 - r * 0.0525, 0.76, 1.17);
    // In het water, of met je hoofd eronder: een doffe boem met bellen in plaats van een knal.
    const nat = this.isWater(x, y, z) || this.isWater(x, y + 1, z);
    if (this.m.onderwater || nat) {
      this.los(this.m.onderwater ? 'explosie_water' : 'waterzuil', x, y, z, { volume: v * 1.2, toon });
      this.m.schok(klem(1 - d / (r * 5.5)) * 0.85);
      if (this.m.onderwater && !nat) this.los('explosie', x, y, z, { volume: v * 0.4, toon: toon * 0.8 });
      return;
    }
    if (d < 130) this.los('explosie', x, y, z, { volume: v, toon });
    if (d > 45) this.los('explosie_ver', x, y, z, { volume: v * klem((d - 45) / 60), toon });
    this.m.schok(klem(1.15 - d / (r * 5.5)));
  }
  inslag(x, y, z) {   // komt na explosie() van dezelfde meteoor
    this.los('meteoorinslag', x, y, z, {});
    this.m.schok(klem(1.2 - this.afstand(x, y, z) / 34));
  }
  bliksem(x, y, z) {
    const d = this.afstand(x, y, z);
    this.slagen.push({ x, y, z, t: performance.now() });
    this.los('donder_dichtbij', x, y + 3, z, { toon: tussen(0.92, 1.05) });
    // Het rollen erachteraan, van alle kanten; ver weg hoor je naar verhouding vooral dit.
    this.m.speel('donder_rol', { volume: klem(1.1 - d / 320, 0.35, 1), toon: tussen(0.88, 1.04), wacht: 0.12 + d / 343 });
    if (d > 60) this.los('donder_ver', x, y + 30, z, { volume: 0.7 });
    if (this.isWater(x, y - 0.5, z) || this.isWater(x, y - 1.5, z)) { this.los('waterzuil', x, y, z, { wacht: 0.05 }); this.los('stoom', x, y, z, { wacht: 0.2 }); }
    this.m.schok(klem(1.15 - d / 40));
  }
  paddenstoel(x, y, z) { this.m.speel('atoombom', { x, y, z }); this.m.schok(1); }
  vuurzuil(x, y, z) { this.los('vlamstoot', x, y + 1, z, { toon: tussen(0.85, 1.1) }); }

  /** Welk materiaal komt het meest voor in lijst[van..]? (de blokken staan er nog) */
  materiaal(w, lijst, van) {
    const tel = {}, n = lijst.length - van; let beste = null;
    for (let i = 0; i < Math.min(n, 14); i++) {
      const [x, y, z] = lijst[van + Math.floor(Math.random() * n)], k = w.info[w.getBlock(x, y, z)]?.material?.key;
      if (BREUK[k] && (tel[k] = (tel[k] || 0) + 1) > (tel[beste] || 0)) beste = k;
    }
    return beste;
  }
  brokken(w, x, y, z, lijst, van) {
    const n = lijst.length - van, k = this.materiaal(w, lijst, van);
    if (k) this.los(BREUK[k], x, y, z, { volume: klem(0.6 + n / 60, 0, 1.1), toon: n > 12 ? 0.77 : 0.93, wacht: 0.05 });
  }
  kruimels(w, x, y, z, n) {
    if (this.afstand(x, y, z) > 34) return;
    const g = BREUK[w.info[w.getBlock(x, y, z)]?.material?.key];
    if (g) this.los(g, x + 0.5, y + 0.5, z + 0.5, { volume: klem(n / 9, 0.12, 0.8), toon: n < 4 ? 1.25 : 1.05 });
  }
  spetters(x, y, z, n, kleur) {
    if (kleur === LAVA) {
      this.los('lavaplof', x, y, z, { volume: klem(n / 14, 0.35, 1) }); this.los('sis', x, y, z, { volume: klem(n / 12, 0.3, 1) });
    } else if (kleur === WATER && n >= 6) this.los('plons', x, y, z, { volume: klem(n / 16, 0.3, 1.3), toon: klem(1.25 - n / 70, 0.85, 1.2) });
  }

  /** Een los blok komt neer (js/valbeeld.js). val: hoeveel blokken het viel. */
  landt(w, blok, x, y, z, val) {
    if (this.afstand(x, y, z) > 60 || !(val > 0.4)) return;
    const hard = klem(0.3 + val / 9, 0.3, 1.3), g = BREUK[w.info[blok]?.material?.key];
    if (this.isWater(x, y, z)) { this.los('plons', x, y, z, { volume: hard, toon: 0.8 }); return; }
    this.los('blokdreun', x, y, z, { volume: hard, toon: tussen(0.85, 1.1) });
    if (g) this.los(g, x, y, z, { volume: hard * 0.7, toon: 0.85, wacht: 0.012 });
  }
  /** Een andere speler gaat dood (disasters.html). */
  sterft(id, spelers) { const q = spelers?.positie?.(id); if (q) this.los('klap', q.x, q.y + 1, q.z, { volume: 1.3, toon: 0.7 }); }

  // ---------- Per frame ----------

  update(dt, { camera, world, player, rampen, effecten, spelers = null }) {
    const m = this.m;
    if (!m.actief) return;
    this.dt = dt; this.w = world;
    this.donker = !!world && !!rampen?.active.has('blackout');
    m.stil += ((this.donker ? 0.3 : 1) - m.stil) * (1 - Math.exp(-dt * 2));
    if (world) {
      const c = camera.position, b = world.getBlock(Math.floor(c.x), Math.floor(c.y), Math.floor(c.z));
      m.onderwater = !!world.info[b].water;
      if (m.onderwater) m.lus('onderwater', 'onderwater');
      const buiten = !['bliksem', 'tornado'].some(id => rampen?.active.has(id));
      const sf = SFEER[world.header?.id];
      m.lus('wind', 'wind', { volume: (buiten ? 0.8 : 0.3) * (sf?.wind ?? 1) * (1 + klem((c.y - 45) / 60) * 0.8) });     // hoger waait het harder
      if (sf) this.sfeer(sf, world, rampen, buiten);
      this.vochtRond(world);
      this.spelers(world, spelers);
      if (rampen) { this.rampen(world, rampen, effecten, player, spelers); this.vuur(rampen.ctx.vuur); }
      if (player) this.speler(player);
    } else m.onderwater = false;                                             // laden of keuzemenu: alles zakt weg
    m.update(dt, { camera, world });
  }

  /** Hoe de map zelf klinkt (SFEER). Dieren zwijgen zodra er een ramp is, en even daarna. */
  sfeer(sf, w, rampen, rustig) {
    const m = this.m, b = m.binnen || 0, o = this.oor;
    this.rust = rampen?.active.size ? 0 : (this.rust ?? 9) + this.dt;
    for (const [naam, buiten, binnen] of sf.lus) {
      // De bus van de omgeving wordt binnen al zachter en doffer; wat binnen hoort te klinken krijgt dat hier terug.
      const v = (buiten + (binnen * 2 - buiten) * b) * (rustig ? 1 : 0.4) * (this.rust ? 0.85 : 0.6) * (m.onderwater ? 0.3 : 1);
      if (v > 0.03) m.lus(`sfeer-${naam}`, naam, { volume: v });
    }
    if (m.onderwater) return;
    for (const [naam, min, max, dier] of sf.los) {
      if (dier && this.rust < 6) continue;
      const k = this.rust ? 1.4 : 2.5;                                       // tijdens een ramp is er al genoeg te horen
      if (!this.elke(`sfeer-${naam}`, min * k, max * k)) continue;
      const a = Math.random() * 6.28, d = naam === 'houtkraak' ? tussen(3, 12) : tussen(12, 40);
      this.los(naam, o.x + Math.cos(a) * d, o.y + (dier ? tussen(4, 16) : tussen(-4, 4)), o.z + Math.sin(a) * d, { volume: tussen(0.5, 1), toon: tussen(0.92, 1.08) });
    }
  }

  /** Voetstappen en landingen van andere spelers. Sluipen is bijna stil. */
  spelers(w, s) {
    if (!s?.spelers || !this.stap) return;
    for (const sp of s.spelers.values()) {
      const z = sp.zicht; let q = this.anderen.get(sp.id);
      if (!z || z.geest) { if (q) this.anderen.delete(sp.id); continue; }
      if (!q) { this.anderen.set(sp.id, { x: z.x, y: z.y, z: z.z, af: 0, top: z.y, grond: z.grond }); continue; }
      const d = Math.hypot(z.x - q.x, z.z - q.z), sprong = d > 4 || Math.abs(z.y - q.y) > 8, was = q.grond;
      q.x = z.x; q.y = z.y; q.z = z.z; q.grond = z.grond;
      if (sprong) { q.af = 0; q.top = z.y; continue; }                       // geteleporteerd
      if (!z.grond) { q.top = Math.max(q.top, z.y); continue; }
      const val = q.top - z.y; q.top = z.y;
      if (this.afstand(z.x, z.y, z.z) > 26) continue;
      const extra = this.donker ? 1.5 : 1;
      if (!was && val > 0.5) { const mat = this.bodem(w, z); if (mat) this.stap(mat, z.x, z.y + 0.1, z.z, klem(0.5 + val * 0.1, 0.5, 1.3) * extra, 0.88); if (val > 3.5) this.los('klap', z.x, z.y, z.z, { volume: klem(val / 12, 0.3, 1), toon: 0.75 }); q.af = 0; continue; }
      if ((q.af += d * 0.6) < 1) continue;
      q.af %= 1;
      const mat = this.bodem(w, z);
      if (mat) this.stap(mat, z.x, z.y + 0.1, z.z, (z.sluip ? 0.1 : z.sprint ? 0.95 : 0.65) * extra);
    }
  }
  bodem(w, z) {
    const x = Math.floor(z.x), k = Math.floor(z.z);
    for (const y of [Math.floor(z.y - 0.05), Math.floor(z.y - 0.6)]) { if (!w.inside(x, y, k)) continue; const i = w.info[w.getBlock(x, y, k)]; if (!i.air && !i.water && !i.lava) return i.material?.key; }
    return null;
  }

  /** Scheert er iets vlak langs je hoofd? Klinkt op het moment dat het je passeert. */
  langs(id, x, y, z, ver) {
    const d = this.afstand(x, y, z), was = this.dicht.get(id);
    this.dicht.set(id, d);
    if (this.dicht.size > 200) this.dicht.clear();
    if (was !== undefined && was < ver && d > was && was > 0.4) { this.dicht.set(id, -1); if (was > 0) this.los('scheer', x, y, z, { volume: klem(1.3 - was / ver, 0.4, 1.2), toon: tussen(0.85, 1.1) }); }
    else if (was === -1) this.dicht.set(id, -1);
  }

  /** Schuilen voor de regen: je hoort hem op het dak boven je tikken, op metaal anders dan op hout of steen. */
  opDak(w, sterk) {
    if ((this.dakTijd -= this.dt) <= 0) {
      this.dakTijd = 0.3; this.dak = null;
      const o = this.oor; let best = 12;
      for (const [dx, dz] of [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]]) {
        const x = Math.floor(o.x + dx), z = Math.floor(o.z + dz); if (!w.inside(x, 0, z)) continue;
        const h = w.roofAt(x, z) - 1, d = h - o.y;
        if (d > 0.8 && d + Math.hypot(dx, dz) * 0.3 < best) { best = d + Math.hypot(dx, dz) * 0.3; const k = w.info[w.getBlock(x, h, z)]?.material?.key; this.dak = { x: x + 0.5, y: h, z: z + 0.5, naam: DAK[k] || 'dak_steen' }; }
      }
    }
    const q = this.dak; if (q) this.m.lus(`dak-${q.naam}`, q.naam, { x: q.x, y: q.y, z: q.z, volume: sterk });
  }

  /** Water en lava van de map zelf: zoekt willekeurig rond de luisteraar en onthoudt het dichtstbijzijnde oppervlak. */
  vochtRond(w) {
    const o = this.oor;
    for (const soort of ['water', 'lava']) {
      let v = this.vocht[soort];
      if (v && (!w.info[w.getBlock(v.x, v.y, v.z)][soort] || this.afstand(v.x, v.y, v.z) > 26)) v = this.vocht[soort] = null;
      for (let i = 0; i < 8; i++) {
        const x = Math.floor(o.x + tussen(-15, 15)), y = Math.floor(o.y + tussen(-9, 4)), z = Math.floor(o.z + tussen(-15, 15));
        if (w.info[w.getBlock(x, y, z)][soort] && w.info[w.getBlock(x, y + 1, z)].air && (!v || this.afstand(x, y, z) < this.afstand(v.x, v.y, v.z) - 1)) v = this.vocht[soort] = { x, y, z };
      }
      if (v) this.m.lus(`rond-${soort}`, soort, { x: v.x + 0.5, y: v.y + 1, z: v.z + 0.5, volume: soort === 'lava' ? 1 : 0.8 });
    }
  }

  /** Brand: de dichtstbijzijnde haarden, minstens 6 blokken uit elkaar, harder als er meer om heen brandt. */
  vuur(v) {
    if (!v?.n) { this.vuren.length = 0; return; }
    if ((this.vuurTijd -= this.dt) <= 0) {
      this.vuurTijd = 0.25;
      const l = [];
      for (let i = 0; i < v.n; i++) { const d = this.afstand(v.bx[i], v.by[i], v.bz[i]); if (d < 44) l.push([d, v.bx[i], v.by[i], v.bz[i]]); }
      l.sort((a, b) => a[0] - b[0]);
      const uit = [];
      for (const [, x, y, z] of l) {
        const h = uit.find(q => Math.hypot(q.x - x, q.y - y, q.z - z) < 6);
        if (h) h.n++; else if (uit.length < 3) uit.push({ x, y, z, n: 1 });
      }
      // Een haard houdt zijn eigen lus, ook als de volgorde wisselt.
      for (const h of uit) { const oud = this.vuren.find(q => Math.hypot(q.x - h.x, q.y - h.y, q.z - h.z) < 5); h.id = oud?.id ?? (this.vuurNr = (this.vuurNr || 0) + 1); }
      this.vuren = uit;
    }
    for (const h of this.vuren) this.m.lus(`vuur${h.id}`, 'vuur', { x: h.x + 0.5, y: h.y + 1, z: h.z + 0.5, volume: klem(0.55 + h.n / 16, 0, 1.5), toon: klem(1.12 - h.n / 60, 0.85, 1.1) });
  }

  speler(p) {
    const m = this.m;
    if (p.dead) { this.kliks = -1; this.erin = false; return; }
    const v = p.vel, snel = Math.hypot(v.x, v.y, v.z) * 20;                                    // blokken per seconde
    if (!p.onGround && !p.inLiquid && snel > 9) m.lus('valwind', 'valwind', { volume: klem((snel - 9) / 32), toon: klem(0.75 + snel / 80, 0.8, 1.4) });
    if (p.burning > 0) m.lus('zelfvuur', 'vuur', { x: p.pos.x, y: p.pos.y + 0.6, z: p.pos.z, volume: 0.8 });
    if (p.inLiquid && !p.inLava && Math.hypot(v.x, v.y, v.z) > 0.05 && this.elke('zwem', 0.6, 0.95)) m.speel('zwemslag', { volume: 0.8 });
    if (m.onderwater && this.elke('adem', 1.6, 4)) m.speel('bubbels', {});
    if (p.health <= 4 && this.elke('hart', p.health <= 2 ? 0.62 : 0.85, p.health <= 2 ? 0.66 : 0.9)) m.speel('hartslag', { volume: p.health <= 2 ? 1 : 0.7 });
    const kliks = p.kliks ?? 0;
    if (this.kliks >= 0 && kliks > this.kliks) m.speel('zoef', {});
    this.kliks = kliks;
  }

  /** De k dichtstbijzijnde van n plekken: [[afstand, index], …]. plek(i) → [x, y, z] of null. */
  dichtst(n, plek, k, ver) {
    const uit = [];
    for (let i = 0; i < n; i++) {
      const q = plek(i); if (!q) continue;
      const d = this.afstand(q[0], q[1], q[2]);
      if (d < ver && (uit.length < k || d < uit[uit.length - 1][0])) { uit.push([d, i, q]); uit.sort((a, b) => a[0] - b[0]); if (uit.length > k) uit.pop(); }
    }
    return uit;
  }
  kudde(k, n, ver, dy = 0, mag = null) { return k?.n ? this.dichtst(k.n, i => (!mag || mag(i) ? [k.x[i], k.y[i] + dy, k.z[i]] : null), n, ver) : []; }

  rampen(w, rampen, fx, p, spelers) {
    const m = this.m, o = this.oor;
    for (const id of rampen.active.keys()) if (!this.gezien.has(id)) {
      this.gezien.add(id);
      m.klaarzetten(RAMP_GELUIDEN[id] || []);
      if (id === 'blackout') m.speel('stroomuitval', {});
      if (id === 'gravityshift') m.speel('verplaats', { volume: 0.7 });
    }
    for (const id of this.gezien) if (!rampen.active.has(id)) this.gezien.delete(id);
    if (!rampen.active.size) return;
    const st = id => rampen.active.get(id)?.state;
    let s;

    if ((s = st('bliksem'))) {
      m.lus('storm', 'storm', { volume: 0.85 }); m.lus('regen', 'regen', { volume: 0.65 });
      for (let i = 0; i < (s.n || 0); i++) {                                                   // de lading bouwt op tot de inslag
        const x = s.qx[i], z = s.qz[i];
        m.lus(`lading${x},${z}`, 'spanning', { x: x + 0.5, y: w.roofAt(x, z) + 0.5, z: z + 0.5, volume: klem(1.3 - s.qt[i] / 25, 0.25, 1.3), toon: klem(1.25 - s.qt[i] / 60, 0.85, 1.25) });
      }
      if (this.elke('verdonder', 9, 22)) { const a = Math.random() * 6.28; this.los('donder_ver', o.x + Math.cos(a) * 280, o.y + 90, o.z + Math.sin(a) * 280, { volume: tussen(0.6, 1) }); }
    }
    if ((s = st('disco'))) m.lus('disco', 'disco', { vanaf: (s.tik || 0) / 20 });                  // op de tel van de tekst in beeld
    if ((st('bliksem') || st('zuurregen')) && !m.onderwater) {
      this.opDak(w, st('zuurregen') ? 1 : 0.8);
      // Regen op brand: het sist en stoomt.
      if (this.vuren.length && this.elke('nat', 1.2, 3.6)) { const h = this.vuren[Math.floor(Math.random() * this.vuren.length)]; if (w.roofAt(h.x, h.z) <= h.y + 2) this.los('stoom', h.x + 0.5, h.y + 1, h.z + 0.5, { volume: tussen(0.2, 0.5), toon: tussen(1, 1.25) }); }
    }
    if (st('zuurregen')) {
      m.lus('regen', 'regen', { volume: 1 });
      if (this.elke('zuur', 0.35, 1)) { const x = Math.floor(o.x + tussen(-9, 9)), z = Math.floor(o.z + tussen(-9, 9)), y = w.roofAt(x, z); if (y) this.los('sis', x + 0.5, y, z + 0.5, { volume: tussen(0.25, 0.7), toon: tussen(0.85, 1.2) }); }
    }
    if ((s = st('overstroming')) && s.level > 0) m.lus('vloed', 'vloed', { volume: klem(1.15 - Math.abs(o.y - s.level) / 26, 0.12, 1) });
    if (s?.level > 0) {                                                                          // het water bereikt vuur of lava
      const v = rampen.ctx.vuur, L = this.vocht.lava;
      if (v?.n && this.elke('blus', 0.45, 1.3)) for (let k = 0; k < 12; k++) { const i = Math.floor(Math.random() * v.n); if (Math.abs(v.by[i] - s.level) < 2) { this.los('stoom', v.bx[i] + 0.5, v.by[i], v.bz[i] + 0.5, { volume: tussen(0.5, 1), toon: tussen(0.85, 1.1) }); break; } }
      if (L && s.level >= L.y - 1 && this.elke('lavawater', 1, 2.8)) this.los('stoom', L.x + 0.5, L.y + 1, L.z + 0.5, { toon: tussen(0.75, 0.95) });
    }
    if (st('zonnevlam')) m.lus('hitte', 'storm', { volume: 0.32, toon: 0.62 });
    if (st('meteoren')) m.lus('hitte', 'storm', { volume: 0.25, toon: 0.6 });

    for (const [, , q, i] of this.dingen(fx?.meteoorBlokken?.lijst, 4, 170, t => !t.inslag)) { m.lus(`meteoor${i}`, 'meteoorvlucht', { x: q[0], y: q[1], z: q[2] }); this.langs(`m${i}`, q[0], q[1], q[2], 9); }
    for (const [, , q, i] of this.dingen(fx?.tntBlokken?.lijst, 4, 34)) m.lus(`tnt${i}`, 'lont', { x: q[0], y: q[1], z: q[2] });
    if ((s = st('aambeeldregen'))) for (const [, , q, i] of this.dingen(s.lijst, 3, 45, t => !t.geland)) { m.lus(`aambeeld${i}`, 'suis', { x: q[0], y: q[1], z: q[2] }); this.langs(`a${i}`, q[0], q[1], q[2], 3.5); }

    if ((s = st('atoombom')) && s.box && !s.knal) m.lus('sirene', 'sirene', { volume: 0.45 + 0.2 * klem(s.fase, 0, 3) });

    const t = fx?.tornadoBeeld?.t;
    if (t) {
      const f = klem((o.y - t.bodem) / t.hoogte), x = t.x + (t.topX - t.x) * f, z = t.z + (t.topZ - t.z) * f, d = Math.hypot(o.x - x, o.z - z);
      m.lus('tornado', 'tornado', { x, y: klem(o.y, t.bodem + 2, t.bodem + t.hoogte), z, volume: 1, toon: 1 - klem(d / 300, 0, 0.12) });
      m.lus('storm', 'storm', { volume: klem(1.35 - d / 90, 0.35, 1.35), toon: klem(1.15 - d / 200, 0.95, 1.15) });
      if (d < 60 && this.elke('puin', 0.4, 1.3)) {                                               // puin dat om de slurf heen raast
        const a = Math.random() * 6.28, R = Math.min(d + 4, tussen(5, 14)), px = x + Math.cos(a) * R, pz = z + Math.sin(a) * R;
        if (Math.random() < 0.45) this.los('scheer', px, o.y + tussen(-2, 3), pz, { volume: tussen(0.3, 0.8), toon: tussen(0.7, 1) });
        else this.los(['breuk_hout', 'breuk_steen', 'blokdreun'][Math.floor(Math.random() * 3)], px, o.y + tussen(-3, 4), pz, { volume: tussen(0.3, 0.9), toon: tussen(0.8, 1.1) });
      }
      // Brand bij de slurf wordt aangeblazen en loeit mee.
      const brand = this.vuren.filter(h => Math.hypot(h.x - t.x, h.z - t.z) < 45).reduce((n, h) => n + h.n, 0);
      if (brand) m.lus('vuurstorm', 'vuurstorm', { x, y: klem(o.y, t.bodem + 2, t.bodem + t.hoogte), z, volume: klem(0.4 + brand / 14, 0, 1.2) });
      if (st('tornado')?.vang) m.lus('valwind', 'valwind', { volume: 1, toon: 1.2 });
    }

    if ((s = st('earthquake')) && s.gestart) {
      const nu = s.t - s.sinds;
      m.lus('beving', 'beving', { volume: [0.3 + klem(nu / 200) * 0.35, klem(1.1 - nu / 900, 0.6, 1.1), 0.7, 0.12, 1.1][s.fase] ?? 0.4, toon: s.fase === 0 ? 0.85 : 1 });
      let n = 0;
      for (const g of s.beeld.golven) if (g.r > 0 && n < 3) {                                    // de golf rolt hoorbaar op je af
        const dx = o.x - g.x, dz = o.z - g.z, l = Math.hypot(dx, dz) || 1; n++;
        m.lus(`golf${g.nr}`, 'grondschuif', { x: g.x + dx / l * g.r, y: g.y, z: g.z + dz / l * g.r, volume: 1.3, toon: 1.1 });
      }
      if (this.fase !== s.fase) { if (s.fase > 0 && s.fase !== 3 && s.schokC) { const c = s.schokC; this.los('aardkraak', c.x, c.y, c.z, { volume: 1.2 }); m.speel('aardkraak', { volume: 0.4, toon: 0.8 }); m.schok(0.55); } this.fase = s.fase; }
      if (s.kr.length && s.fase !== 3 && this.elke('scheur', 0.9, 2.6)) { const b = s.kr[Math.floor(Math.random() * s.kr.length)]; this.los('aardkraak', b[0] + 0.5, b[1], b[2] + 0.5, { volume: tussen(0.3, 0.75), toon: tussen(0.9, 1.25) }); }
    } else this.fase = -1;

    if ((s = st('zinkgat')) && s.c && s.a > 0.5) {
      const dx = o.x - s.c.x, dz = o.z - s.c.z, l = Math.hypot(dx, dz) || 1, r = Math.min(l, s.a);
      m.lus('zinkgat', 'grondschuif', { x: s.c.x + dx / l * r, y: s.y0, z: s.c.z + dz / l * r, volume: s.a < s.max ? 1.1 : 0.35, toon: 0.85 });
      if (s.a < s.max && this.elke('zak', 2.2, 5)) this.los('instorting', s.c.x + dx / l * r, s.y0 - 2, s.c.z + dz / l * r, { volume: tussen(0.4, 0.9), toon: tussen(0.8, 1.05) });
    }

    if ((s = st('vloerlava')) && s.nHeet) {
      const [sx, , sz] = w.size, n = Math.min(s.nHeet, s.heet.length);
      const l = this.dichtst(n, i => { const v = s.heet[i]; return v < 0 ? null : [(v % sx) + 0.5, Math.floor(v / (sx * sz)) + 1, (Math.floor(v / sx) % sz) + 0.5]; }, 2, 34);
      l.forEach(([, , q], i) => m.lus(`heet${i}`, 'lava', { x: q[0], y: q[1], z: q[2] }));
    }

    const lb = fx?.laserBeeld?.beeld;
    if (lb?.gebied) this.dichtst(lb.balken.length, i => { const b = lb.balken[i]; return [b.as ? o.x : b.naar, lb.eigen + 1, b.as ? b.naar : o.z]; }, 3, 75)
      .forEach(([, i, q]) => { const b = lb.balken[i]; m.lus(`laser${i}`, 'laser', { x: q[0], y: q[1], z: q[2], volume: b.veegt ? 1 : 0.35 * b.op, toon: b.veegt ? 1 : 0.6 + 0.4 * b.op }); });

    if ((s = st('draken')) && s.k) {
      for (const [, i, q] of this.kudde(s.k, 3, 80)) m.lus(`vleugel${i}`, 'draakvleugel', { x: q[0], y: q[1], z: q[2], toon: 0.94 + i * 0.06 });
      if (s.k.n && this.elke('draak', 3.5, 9)) { const i = Math.floor(Math.random() * s.k.n); this.los('draakbrul', s.k.x[i], s.k.y[i], s.k.z[i], { toon: 0.92 + i * 0.07 }); }
    }
    if ((s = st('withers')) && s.k?.n && this.elke('wither', 2.5, 6)) { const i = Math.floor(Math.random() * s.k.n); this.los('witherkreun', s.k.x[i], s.k.y[i] + 1, s.k.z[i], { toon: 0.92 + i * 0.07 }); }
    if ((s = st('vleermuizen')) && this.elke('vleermuis', 0.1, 0.4)) { const l = this.kudde(s.k, 8, 44); if (l.length) { const q = l[Math.floor(Math.random() * l.length)][2]; this.los('vleermuis', q[0], q[1], q[2], { toon: tussen(0.85, 1.15) }); } }
    if ((s = st('zombies')) && s.k?.n) {
      const l = this.kudde(s.k, 9, 48, 1.5, i => !s.dood[i]);
      if (l.length && this.elke('zombie', 1.1 / Math.sqrt(l.length), 3.4 / Math.sqrt(l.length))) { const [, i, q] = l[Math.floor(Math.random() * l.length)]; this.los('zombie', q[0], q[1], q[2], { toon: klem(1.35 - s.k.schaal[i] * 0.35, 0.65, 1.3) * tussen(0.93, 1.07), volume: tussen(0.6, 1) }); }
    }
    if ((s = st('stormloop')) && s.fase === 'loop' && s.k?.n) {
      const l = this.kudde(s.k, 12, 130);
      if (l.length) {
        const g = l.slice(0, 6), mid = k => g.reduce((a, q) => a + q[2][k], 0) / g.length;
        m.lus('kudde', 'hoeven', { x: mid(0), y: mid(1), z: mid(2), volume: 1.1 });
        if (this.elke('dier', 0.12, 0.6)) { const [, i, q] = l[Math.floor(Math.random() * l.length)]; this.los(['koe', 'varken', 'schaap'][s.k.soort[i]] || 'koe', q[0], q[1] + 1, q[2], { toon: tussen(0.95, 1.3) }); }
      }
    } else if (s && s.fase === 'waarschuwing') m.lus('kudde', 'hoeven', { ...this.rand(s, w), volume: 0.6 });

    if ((s = st('ketting')) && s.eigen && p && !p.dead) {
      const q = s.eigen, bew = Math.hypot(p.vel.x, p.vel.z);
      if (this.elke('rinkel', 0.25, 0.7) && (bew > 0.06 || q.strak >= 0)) m.speel('rinkel', { volume: q.strak >= 0 ? 1.2 : klem(bew * 4, 0.2, 0.7) });
    }
    if ((s = st('heteaardappel')) && s.aan && s.drager != null) {                                 // de lont, steeds sneller
      const ik = s.drager === rampen.ctx.ikId?.(), q = ik ? p?.pos : spelers?.positie?.(s.drager);
      if (q) m.lus('aardappel', 'lont', { x: q.x, y: q.y + (ik ? 1.3 : 2), z: q.z, volume: 0.9, toon: klem(1.35 - s.rest / 400, 0.9, 1.35) });
    }
    if ((s = st('weerwolf')) && s.wolf) {
      const ik = s.wolf === rampen.ctx.ikId?.(), q = ik ? p?.pos : spelers?.positie?.(s.wolf);
      if (q && !ik && this.elke('grom', 3, 7)) this.los('grom', q.x, q.y + 1.3, q.z);
      if (this.wolf !== s.wolf) { this.wolf = s.wolf; q ? this.los('weerwolfhuil', q.x, q.y + 1.5, q.z) : m.speel('weerwolfhuil', { volume: 0.6 }); }
      else if (q && this.elke('huil', 16, 32)) this.los('weerwolfhuil', q.x, q.y + 1.5, q.z, { volume: 0.8 });
    } else this.wolf = null;
  }

  /** Losse dingen uit een ramplijst ({ nr, x, y, z }): [[afstand, index, [x, y, z], nr], …]. */
  dingen(lijst, n, ver, mag = null) {
    if (!lijst?.length) return [];
    return this.dichtst(lijst.length, i => { const t = lijst[i]; return !mag || mag(t) ? [t.x, t.y, t.z] : null; }, n, ver).map(q => [...q, lijst[q[1]].nr ?? q[1]]);
  }
  /** Stormloop, waarschuwing: de kant van de kaart waar de kudde vandaan komt. */
  rand(s, w) {
    const d = s.dir, o = this.oor, L = d.as === 0 ? w.size[0] : w.size[2], r = d.tek > 0 ? 0 : L;
    const c = d.as === 0 ? o.x : o.z, p = c + klem(r - c, -60, 60);                             // hooguit 60 blokken weg: je hoort ze aankomen
    return d.as === 0 ? { x: p, y: s.y0, z: o.z } : { x: o.x, y: s.y0, z: p };
  }
}
