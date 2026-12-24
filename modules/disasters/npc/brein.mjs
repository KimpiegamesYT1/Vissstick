// Het brein van een NPC: waarheen, hoe kom ik daar, en wat moet ik nu meteen doen? Zie docs/disasters/npcs.md.
//
// 1. denk()  een paar keer per seconde: alle bereikbare plekken in de buurt (kaart.mjs) krijgen een cijfer: hoe gevaarlijk
//            is het daar (gevaar.mjs), hoe gevaarlijk is de weg erheen, ligt er een item, wil ik iemand slaan. De beste
//            plek wordt het doel. Is er niets aan de hand, dan zwerft hij rond.
// 2. tik()   20 keer per seconde: het pad lopen (springen, over gaten, ladders, zwemmen) en dingen die op tijd moeten:
//            springen over een golf, bukken voor een balk, stilstaan bij rood licht, doen wat Vissstick zegt, slaan,
//            een item gebruiken, jezelf redden als je valt.
import { gevaren } from './gevaar.mjs';
import { STA, STAP } from './kaart.mjs';

const { ITEMS, VLUCHT, vliegStap, kijk } = await import('/disasters/js/items/gegevens.js');
const { zichtVrij } = await import('/disasters/js/pvp.js');
const { BALK } = await import('/disasters/js/rampen/server/laserveger.js');
const { VISSSTICKZEGT } = await import('/disasters/js/rampen/server/vissstickzegt.js');

const H = Math.hypot, PI2 = Math.PI * 2;
const hoek = a => Math.atan2(Math.sin(a), Math.cos(a));
const naarYaw = (dx, dz) => Math.atan2(-dx, -dz);
const TICK_PER_PUNT = 11;    // zoveel ticks omlopen is een half hartje schade waard (bij volle levens)
const KLAP_ELKE = 11;        // ticks tussen twee klappen (server: 500 ms)
const BEREIK = 2.85;         // blokken: zo ver slaat hij

export class Brein {
  constructor(npc) { this.npc = npc; this.rnd = npc.team.random; this.nieuw(); }
  get p() { return this.npc.p; }
  get kaart() { return this.npc.team.kaart; }

  nieuw() {
    this.pad = []; this.doel = -1; this.laatst = -99; this.haast = 0; this.g = null;
    this.vast = 0; this.vastPlek = null; this.mis = new Map();   // plek -> tick tot wanneer we die mijden (daar bleven we hangen)
    this.klapNa = 0; this.vecht = false; this.prooi = null; this.itemNa = 0; this.pech = new Map();
    this.zwerf = null; this.kijkDoel = null; this.draaiRest = 0; this.springTot = 0; this.opdracht = null; this.lucht = null; this.warm = 0;
    this.stijl = this.npc.stijl; this.moed = this.stijl.moed;
    this.kuier = false; this.kuierNa = 0; this.rustig = true; this.vriend = null; this.reis = null; this.geweest = []; this.nRampen = 0; this.vlucht = false;
    this.zweefde = false; this.zweefY = null; this.zweefNa = 0;
    this.wissel = Math.floor(this.rnd() * 7);
    this.spoor = []; this.pauzeTot = 0; this.pauzeNa = 0; this.speelNa = 0; this.sluipTot = 0;   // niet blijven hangen (zie levendig)
    this.route = null; this.routeNa = 0;   // de grote lijn naar een veilige plek ver weg: plek -> kosten vanaf het begin
  }
  /** Net gespawnd: iedereen kiest zijn eigen kant op. */
  begin() { this.pad = []; this.doel = -1; this.laatst = -99; this.haast = 1; this.lucht = null; this.zwerf = { hoek: this.rnd() * PI2, tot: this.npc.team.t + 160 + this.rnd() * 160, trek: 1.4 }; }
  verplaatst() { this.route = null; this.routeNa = 0; this.pad = []; this.doel = -1; this.haast = 3; this.lucht = null; }
  geraakt(e) { this.reis = null; this.haast = Math.max(this.haast, 2); if (e.cause === 'pvp' || e.cause === 'weerwolf' || e.cause === 'zuivering') this.boosTot = this.npc.team.t + 100; }

  ramp(id) { return this.npc.manager.active.get(id)?.state || null; }
  /** Pech: een foutje dat eens in de zoveel keer gebeurt, vaker bij wie minder goed is. Eén worp per sleutel. */
  foutje(sleutel, kans) {
    if (!this.pech.has(sleutel)) { if (this.pech.size > 60) this.pech.clear(); this.pech.set(sleutel, this.rnd() < kans * (1.7 - 1.6 * (this.npc.kunde - 0.6) / 0.4)); }
    return this.pech.get(sleutel);
  }

  // ---------- Nadenken ----------

  wil(t) {
    const p = this.p;
    if (p.gravityShift !== this.zweefde) { this.zweefde = p.gravityShift; this.pad = []; this.route = this.reis = null; this.haast = 2; this.zweefNa = 0; }
    if (!p.onGround && !p.inLiquid && !p.onLadder && !p.gravityShift) return false;   // in de lucht: eerst landen
    const sinds = t - this.laatst;
    if (this.haast >= 2) return sinds >= 2 + Math.round((1 - this.npc.kunde) * 8);
    if (this.haast === 1 || !this.pad.length) return sinds >= 5;
    // Door blijven lopen: het volgende doel kiezen voor het vorige bereikt is.
    return sinds >= (this.g?.ren || (this.pad.length < 4 && t > this.pauzeTot) ? 6 : 14 + this.wissel);
  }

  denk(t) {
    const { npc, p, kaart } = this, team = npc.team;
    const nood = this.haast;
    this.laatst = t; this.haast = 0;
    const g = this.g = gevaren(npc);
    // Verdwijnende grond: pas verder als het moet, dan blijft er het langst iets over.
    if (g.ren && nood < 2 && !this.pad.length && p.onGround && g.rest(p.pos) > 12 && this.gevaarElders(g) < 2) return;
    this.kiesProoi(t);
    if (p.gravityShift) { this.denkZweef(t, g); return; }
    const start = kaart.plekVan(p.pos);
    if (start < 0) { this.pad = []; this.doel = -1; this.kant = this.eruit(); return; }
    this.kant = null;
    const punt = TICK_PER_PUNT * (1 + 1.6 * (1 - p.health / 20)) * (p.maxHealth < 20 ? 1.3 : 1) * (g.schuil ? 1 : this.stijl.zorg), st = this.stijl;
    const { langs, blijf } = g;
    const o = this.ramp('vissstickzegt')?.opdracht;
    if (o && !o.zegt && o.soort === 'spring' && !this.foutje('vz' + team.t % 1e6, 0)) { g.spring = 0; g.gaten = 0; }
    const kost = (x, y, z, h, tijd) => {
      let e = 0;
      const mx = x + 0.5, mz = z + 0.5;
      for (let k = 0; k < langs.length; k++) e += langs[k](mx, h, mz, tijd);
      return e >= 18 ? 900 : e * punt;
    };
    // Het gevaar is groter dan wat je om je heen kunt overzien (water dat stijgt, een zinkgat): eerst de grote lijn.
    // En als er niets is: een uitstapje naar een toren, een dak of de andere kant van de map.
    const levend = !g.ren && !g.kort && t > this.pauzeTot;
    if (!g.ver) this.vlucht = false;
    if (g.ver && !g.kort) { if (!this.vlucht) { this.vlucht = true; this.route = this.reis = null; this.routeNa = t; } this.planRoute(start, kost, g, t, punt); }
    else if (g.ren || g.kort || g.schuil || (this.prooi && H(this.prooi.zicht.x - p.pos.x, (this.prooi.zicht.y - p.pos.y) * 2, this.prooi.zicht.z - p.pos.z) < 16)) this.route = this.reis = null;
    else this.opReis(start, kost, g, t, punt, nood, this.prooi?.zicht);
    const max = g.kort ? 260 : g.beweeg || this.zwerf ? 620 : 420;
    const n = kaart.zoek(start, this.mis.size ? this.metMis(kost, t) : kost, { max, spring: p.springenUit ? 0 : g.spring, gaten: g.gaten, val: p.health > 8 ? 14 : 8 });

    // Alle bereikte plekken een cijfer geven; van de beste ook de dure dingen bekijken.
    const spoor = this.spoor, saaiMax = team.eindfase && g.route ? 12 : 15 + 45 * p.health / 20;   // gewond of het water komt: liever veilig dan bezig
    const zw = levend && !this.reis ? this.zwerfNu(t) : null, vriend = levend && st.volg && !g.schuil ? this.zoekVriend() : null, bonus = this.doelen(t, punt);
    const best = [], K = 14, route = this.route, hierR = route?.get(start) ?? this.routeBij ?? 0;
    let grens = Infinity, opRoute = 0;
    const { sx, laag } = kaart, zaad = (npc.id.length * 31 + (t / 90 | 0)) * 7919 + this.wissel * 104729;
    for (let j = 0; j < n; j++) {
      const i = kaart.lijst[j], weg = kaart.g[i];
      if (!route && weg - kaart.tijd[i] * 0.65 > grens + 90) break;   // verderop kan niets meer beter zijn (de lijst loopt op in kosten)
      const y = (i / laag) | 0, rest = i - y * laag, z = (rest / sx) | 0, x = rest - z * sx, s = kaart.staat[i];
      const h = kaart.hoogte(y, s), mx = x + 0.5, mz = z + 0.5;
      let e = 0;
      for (let k = 0; k < blijf.length; k++) e += blijf[k](mx, h, mz);
      let c = e * punt + weg;
      if (levend) {
        // Lopen is geen moeite (het gevaar onderweg telt wel), en waar je net was is saai.
        c -= kaart.tijd[i] * 0.65;
        let saai = 0;
        for (const q of spoor) { const d = Math.abs(mx - q.x) + Math.abs(mz - q.z); if (d < 6) saai += (6 - d) * 2.2; }
        c += (saai > saaiMax ? saaiMax : saai) * (vriend ? 0.5 : 1);
        // Boven aangekomen: niet meteen weer naar beneden.
        if (st.hoog > 0.3 && !this.reis && !g.schuil && h < p.pos.y - 1) c += Math.min(60, (p.pos.y - h) * 9 * st.hoog);
        if (vriend) { const d = H(mx - vriend.x, (h - vriend.y) * 1.5, mz - vriend.z); c += Math.min(26, Math.abs(d - 3.2)) * 6; }
      }
      if (s === STA.water) c += 25; else if (s === STA.ladder) c += 30;
      const ver = H(mx - p.pos.x, mz - p.pos.z);
      if (g.beweeg) c += Math.max(0, 6.5 - ver) * 13 * g.beweeg;
      if (g.ren) c += i === start ? 200 : weg * 0.6;
      if (zw) c -= ((mx - p.pos.x) * zw.x + (mz - p.pos.z) * zw.z) * 3.4;
      c += (((Math.imul((x >> 2) * 73856093 ^ (z >> 2) * 19349663 ^ zaad, 2654435761) >>> 0) / 4294967296) - 0.5) * 22;
      if (i === this.doel) c -= 16;
      if (route) { const r = route.get(i); if (r !== undefined) { opRoute++; if (r > hierR) c -= this.reis ? Math.min(150, (r - hierR) * 1.6 + 30) : (r - hierR) * 2.4 + 20; } }
      for (const b of bonus) { const d = H(mx - b.x, (h - b.y) * 1.5, mz - b.z); if (d < b.r) c -= b.w * (1 - d / b.r); }
      if (best.length < K || c < best[best.length - 1][0]) {
        let q = best.length < K ? best.length : K - 1;
        while (q > 0 && best[q - 1][0] > c) { best[q] = best[q - 1]; q--; }
        best[q] = [c, i, mx, h, mz];
        if (best.length === K) grens = best[0][0] + 400;
      }
    }
    let win = null, wc = Infinity;
    if (g.ren) this.ruimte(best, kost, g);
    const snel = H(p.vel.x, p.vel.z);
    const paden = g.ren ? best.map(b => b[5]) : null;
    for (const b of best) {
      let c = b[0], e = 0;
      // Omdraaien in volle vaart kost tijd die je op verdwijnende grond niet hebt.
      if (g.ren && snel > 0.05 && b[5].length) { const q = b[5][Math.min(1, b[5].length - 1)], dx = q.x - p.pos.x, dz = q.z - p.pos.z, l = H(dx, dz); if (l > 0.3) c += (1 - (dx * p.vel.x + dz * p.vel.z) / (l * snel)) * 22; }
      for (const f of g.duur) e += f(b[2], b[3], b[4]);
      c += e * punt;
      for (const a of team.npcs.values()) if (a !== npc && a.leeft && a.brein.doelPunt) { const d = H(a.brein.doelPunt.x - b[2], a.brein.doelPunt.z - b[4]); if (d < 2.2) c += (2.2 - d) * 12; }
      if (levend && st.ruimte && !g.schuil) c += this.gezelschap(b[2], b[4]) * st.ruimte * 12;
      if (c < wc) { wc = c; win = b; }
    }
    if (route) { if (!opRoute) { this.route = null; this.routeNa = Math.min(this.routeNa, t + 10); } else this.routeBij = hierR; }
    if (!win) { this.pad = []; this.doel = -1; return; }
    this.doel = win[1]; this.doelPunt = { x: win[2], y: win[3], z: win[4] };
    this.pad = paden ? win[5] : kaart.pad(win[1]);
    if (g.ren && (n < 4 || (n < 14 && win[0] > 150))) this.kant = this.eruit(start);   // op een eilandje: desnoods door de lava heen
    this.start = start;
    if (this.reis && !this.pad.length && levend) { this.geweest.push(this.reis); this.reis = null; this.routeNa = t + 20; }   // verder komt hij niet: iets anders
    // Hoe erg is het hier, en hoe erg op de beste plek? Voor de parel en het lanceerplatform.
    this.nood = this.gevaarHier(g, win[2], win[3], win[4]);
    this.redMet(t, punt);
  }
  /** De beste plek van (bijna) de hele map, en de weg erheen. Duur, dus hooguit eens per paar seconden. */
  planRoute(start, kost, g, t, punt) {
    if (t < this.routeNa) return;
    const { kaart, p } = this;
    this.routeNa = t + 90 + Math.floor(this.rnd() * 50);
    const n = this.zoekVer(start, kost, g, t);
    let best = -1, bc = Infinity;
    const stap = n > 5000 ? 3 : 1, anders = this.npc.team.npcs;
    for (let j = 0; j < n; j += stap) {
      const i = kaart.lijst[j], weg = kaart.g[i];
      if (weg * 0.35 > bc + 40) break;
      const [x, y, z] = kaart.xyz(i), h = kaart.hoogte(y, kaart.staat[i]);
      let c = this.gevaarHier(g, x + 0.5, h, z + 0.5) * punt * 1.3 + weg * 0.35;
      if (kaart.staat[i] >= STA.water) c += 40;
      if (i === this.routeDoel) c -= 30;
      if (c < bc + 25) {
        c += kaart.randen(x, y, z) * 6;
        for (const a of anders.values()) if (a !== this.npc && a.leeft && a.brein.route && a.brein.routeDoel === i) c += 25;
        if (c < bc) { bc = c; best = i; }
      }
    }
    if (best < 0) { this.route = null; return; }
    this.zetRoute(start, best);
  }
  zoekVer(start, kost, g, t, max = 14000) { const p = this.p; return this.kaart.zoek(start, this.mis.size ? this.metMis(kost, t) : kost, { max, spring: p.springenUit ? 0 : g.spring, gaten: g.gaten, val: p.health > 8 ? 14 : 8 }); }
  /** De weg van de laatste zoek() naar deze plek onthouden als grote lijn. */
  zetRoute(start, best) {
    const { kaart } = this;
    this.routeDoel = best;
    const r = this.route = new Map([[start, 0]]);
    let q = best;
    const lijn = [];
    for (let k = 0; k < 900 && q >= 0 && q !== start; k++) { lijn.push(q); q = kaart.van[q]; }
    for (const i of lijn.reverse()) r.set(i, kaart.g[i] - 0 > 0 ? Math.min(kaart.g[i], (r.size + 1) * 9) : 0);
    this.routeBij = 0;
  }

  // ---------- Uitstapjes ----------

  /** Loopt er een uitstapje, of is het tijd voor een nieuw? Waarheen hangt af van zijn stijl (stijl.mjs). */
  opReis(start, kost, g, t, punt, nood, jacht = null) {
    const st = this.stijl, { p, kaart, reis } = this, team = this.npc.team;
    // Een nieuwe ramp: het plan van daarnet klopt niet meer.
    if (this.nRampen !== this.npc.manager.active.size) { this.nRampen = this.npc.manager.active.size; if (reis) { this.reis = null; this.routeNa = t + 20 + this.rnd() * 60; } }
    if (reis && !!jacht !== !!reis.jacht) { this.reis = null; this.routeNa = jacht ? t : t + 20; }
    else if (reis) {
      const d = H(reis.x - p.pos.x, (reis.y - p.pos.y) * 1.5, reis.z - p.pos.z);
      if (d < 2.5 || t > reis.tot || !this.route) {
        if (d < 2.5) { this.geweest.push(reis); if (this.geweest.length > 5) this.geweest.shift(); }
        this.reis = null; this.routeNa = t + (jacht ? 0 : d < 2.5 ? st.rust[0] + this.rnd() * (st.rust[1] - st.rust[0]) : 10);
      }
    }
    if (this.reis) return;
    this.route = null;
    if (jacht) this.routeNa = Math.min(this.routeNa, t + 20);
    if (t < this.routeNa || (!jacht && (nood >= 2 || this.nood > 4 || p.health < 7))) return;
    this.routeNa = t + 60;
    const n = this.zoekVer(start, kost, g, t, 9000), stap = n > 4000 ? 3 : 1;
    if (n < 60) return;
    let laagst = Infinity, hoogst = -Infinity;
    for (let j = 0; j < n; j += stap) { const y = (kaart.lijst[j] / kaart.laag) | 0; if (y < laagst) laagst = y; if (y > hoogst) hoogst = y; }
    const hoog = (st.hoog + (this.rnd() - 0.5) * 0.7) * 300 / Math.max(6, hoogst - laagst), zaad = Math.floor(this.rnd() * 1e9), vriend = !jacht && st.volg ? this.zoekVriend() : null;
    let best = -1, bc = Infinity;
    for (let j = 0; j < n; j += stap) {
      const i = kaart.lijst[j], s = kaart.staat[i];
      if (s >= STA.water) continue;
      const [x, y, z] = kaart.xyz(i), d = H(x - p.pos.x, z - p.pos.z);
      if (jacht) { const c = kaart.g[i] * 0.12 + H(x - jacht.x, (y - jacht.y) * 1.5, z - jacht.z) * 9; if (c < bc) { bc = c; best = i; } continue; }
      let c = kaart.g[i] * 0.12 - Math.min(60, d) * st.ver * 3 - (y - laagst) * hoog + (d < 8 && Math.abs(y - p.pos.y) < 4 ? 80 : 0);
      c += ((Math.imul((x >> 2) * 73856093 ^ (z >> 2) * 19349663 ^ (y >> 2) * 83492791 ^ zaad, 2654435761) >>> 0) / 4294967296) * 130;
      if (vriend) c += H(x - vriend.x, (y - vriend.y) * 2, z - vriend.z) * 9;
      if (c >= bc) continue;
      c += this.gevaarHier(g, x + 0.5, kaart.hoogte(y, s), z + 0.5) * punt * 1.5;
      for (const q of this.geweest) if (H(q.x - x, q.y - y, q.z - z) < 10) c += 90;
      for (const a of team.npcs.values()) if (a !== this.npc && a.leeft && a.brein.reis && H(a.brein.reis.x - x, a.brein.reis.y - y, a.brein.reis.z - z) < 7) c += 50;
      if (c < bc) { bc = c; best = i; }
    }
    if (best < 0) return;
    this.reis = { ...kaart.punt(best), tot: jacht ? t + 90 : t + 200 + kaart.tijd[best] * 2.5, jacht: !!jacht };
    this.zetRoute(start, best);
  }
  /** Achter wie loopt een meeloper aan? Het liefst een echte speler; dezelfde tot die dood is. */
  zoekVriend() {
    const team = this.npc.team;
    let a = this.vriend && team.anderen.get(this.vriend);
    if (!a?.zicht || !a.levend) {
      let bd = Infinity; a = null;
      for (const b of team.anderen.values()) {
        if (b.id === this.npc.id || !b.levend || !b.zicht || team.npcs.get(b.id)?.stijl.volg) continue;
        const d = H(b.zicht.x - this.p.pos.x, b.zicht.z - this.p.pos.z) * (0.5 + this.rnd()) + (b.npc ? 60 : 0);
        if (d < bd) { bd = d; a = b; }
      }
      this.vriend = a?.id || null;
    }
    return a?.zicht || null;
  }
  /** Hoeveel anderen staan hier in de buurt? */
  gezelschap(x, z) { let n = 0; for (const a of this.npc.team.anderen.values()) if (a.id !== this.npc.id && a.zicht) { const d = H(a.zicht.x - x, a.zicht.z - z); if (d < 9) n += 1 - d / 9; } return Math.min(3, n); }

  // ---------- Vliegen (Gravity Shift) ----------

  /** Zoals denk(), maar door de lucht: over daken, door ramen, en op tijd weer boven de grond. */
  denkZweef(t, g) {
    const { p, kaart, npc } = this, st = this.stijl, [sx, sy] = [kaart.sx, kaart.sy];
    const punt = TICK_PER_PUNT * (1 + 1.6 * (1 - p.health / 20)) * st.zorg, { langs, blijf } = g, rest = g.zweefRest ?? 999;
    this.kant = null; this.route = this.reis = null;
    if (t > this.zweefNa || this.zweefY === null) {   // een nieuwe hoogte en richting
      this.zweefNa = t + 70 + this.rnd() * 130;
      this.zweefY = Math.max(3, Math.min(sy - 3, (st.vlucht + (this.rnd() - 0.5) * 0.5) * (Math.min(sy, g.hoogDak + 10))));
      this.zwerf = null;
    }
    const kost = (x, y, z, h, tijd) => {
      let e = 0;
      for (let k = 0; k < langs.length; k++) e += langs[k](x + 0.5, h, z + 0.5, tijd);
      return (e >= 18 ? 900 : e * punt) + (kaart.nat[kaart.blok(x, y + 1, z)] ? 12 : 0);
    };
    const n = kaart.zoekZweef(p.pos, this.mis.size ? this.metMis(kost, t) : kost, 2600);
    if (!n) { this.pad = []; this.doel = -1; return; }
    const zw = this.zwerfNu(t), bonus = this.doelen(t, punt), vriend = st.volg ? this.zoekVriend() : null, kolom = new Map();
    let best = -1, bc = Infinity;
    for (let j = 0; j < n; j++) {
      const i = kaart.lijst[j], [x, y, z] = kaart.xyz(i), h = y + 0.1, mx = x + 0.5, mz = z + 0.5;
      let e = 0;
      for (let k = 0; k < blijf.length; k++) e += blijf[k](mx, h, mz);
      let c = e * punt + kaart.g[i] - kaart.tijd[i] * 0.8 + Math.abs(y - this.zweefY) * 4;
      for (const q of this.spoor) { const d = Math.abs(mx - q.x) + Math.abs(mz - q.z); if (d < 5) c += (5 - d) * 1.5; }
      c -= ((mx - p.pos.x) * zw.x + (mz - p.pos.z) * zw.z) * 4;
      if (vriend) c += Math.min(26, Math.abs(H(mx - vriend.x, h - vriend.y, mz - vriend.z) - 3)) * 6;
      for (const b of bonus) { const d = H(mx - b.x, h - b.y, mz - b.z); if (d < b.r) c -= b.w * (1 - d / b.r); }
      if (c >= bc) continue;
      // Boven de leegte is het leuk vliegen, maar niet als de zwaartekracht zo terugkomt.
      const kk = z * sx + x;
      let onder = kolom.get(kk);
      if (onder === undefined) kolom.set(kk, onder = kaart.landing(x, z, h, sy) >= 0);
      if (!onder) c += rest < 200 ? 600 : 25;
      if (c < bc) { bc = c; best = i; }
    }
    if (best < 0) return;
    const [x, y, z] = kaart.xyz(best);
    this.doel = best; this.doelPunt = { x: x + 0.5, y: y + 0.1, z: z + 0.5 };
    this.pad = kaart.padZweef(best);
    this.nood = this.gevaarHier(g, x + 0.5, y + 0.1, z + 0.5);
    this.redMet(t, punt);
  }
  /** Kun je in een rechte lijn door de lucht naar dit punt? */
  vrijeVlucht(q) {
    const p = this.p.pos, dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z, n = Math.ceil(H(dx, dy, dz) / 0.5);
    for (let k = 1; k <= n; k++) {
      const x = p.x + dx * k / n, y = p.y + dy * k / n, z = p.z + dz * k / n;
      if (this.p.boxesIn(x - 0.32, y, z - 0.32, x + 0.32, y + 1.85, z + 0.32).length) return false;
      if (this.g) for (const f of this.g.langs) if (f(x, y, z, 6) > 1.5) return false;
    }
    return true;
  }
  /** Grond die verdwijnt: loop je op deze plek dood, of kun je daarna nog verder? Zoekt vanaf de beste plekken nog een
   *  stukje door over blokken die nog heel zijn. Zet het pad erheen erbij (b[5]), want zoeken wist het vorige. */
  ruimte(best, kost, g) {
    const { kaart, p } = this, heel = [], VER = 170;
    for (const b of best) b[5] = kaart.pad(b[1]);
    best.length = Math.min(best.length, 7);
    for (const b of best) {
      heel.length = 0;
      const eigen = new Set(b[5].map(q => q.i)), t0 = kaart.tijd[b[1]] || 0;
      const n = kaart.zoek(b[1], (x, y, z, h, t) => (eigen.has(kaart.i(x, y, z)) ? 300 : kost(x, y, z, h, t + t0)), { max: VER, spring: p.springenUit ? 0 : g.spring, gaten: g.gaten, val: 14 });
      let goed = 0;
      for (let j = 0; j < n; j++) if (kaart.g[kaart.lijst[j]] < 260) goed++;
      b[0] += (VER - goed) * 0.9;
    }
  }
  /** Nergens te staan (in lava, klem): de dichtstbijzijnde plek waar het wel kan. */
  eruit(niet = -1) {
    const { kaart, p } = this, x0 = Math.floor(p.pos.x), y0 = Math.floor(p.pos.y + 0.01), z0 = Math.floor(p.pos.z);
    let best = null, bd = Infinity;
    for (let dy = -2; dy <= 2; dy++) for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
      const s = kaart.sta(x0 + dx, y0 + dy, z0 + dz);
      if (s === STA.dicht || (niet >= 0 && (kaart.bereikt(kaart.i(x0 + dx, y0 + dy, z0 + dz)) || Math.abs(dx) + Math.abs(dz) < 2))) continue;
      const q = { x: x0 + dx + 0.5, y: kaart.hoogte(y0 + dy, s), z: z0 + dz + 0.5 }, d = H(q.x - p.pos.x, q.z - p.pos.z) + Math.abs(q.y - p.pos.y) * 1.2 + (kaart.w.merk.has(kaart.i(x0 + dx, y0 + dy - 1, z0 + dz)) ? 1.5 : 0);
      if (d < bd) { bd = d; best = q; }
    }
    return best;
  }
  /** Gevaar op deze plek, los van de grond die verdwijnt. */
  gevaarElders(g) { const { x, y, z } = this.p.pos; let e = 0; for (const f of g.blijf) if (f !== g.grond) e += f(x, y, z); return e; }
  gevaarHier(g, x, h, z) { let e = 0; for (const f of g.blijf) e += f(x, h, z); return e; }
  metMis(kost, t) {
    for (const [i, tot] of this.mis) if (tot < t) this.mis.delete(i);
    const { kaart, mis } = this;
    return (x, y, z, h, tijd) => kost(x, y, z, h, tijd) + (mis.has(kaart.i(x, y, z)) ? 160 : 0);
  }

  /** Rondlopen als er niets anders te doen is: een tijdje een kant op, dan weer een andere, soms even stil. */
  zwerfNu(t) {
    if (!this.zwerf || t > this.zwerf.tot) {
      const w = this.npc.team.world.size, p = this.p.pos;
      // Wie aan de rand loopt gaat liever weer naar het midden.
      const midden = naarYaw(w[0] / 2 - p.x, w[2] / 2 - p.z), rand = Math.max(Math.abs(p.x / w[0] - 0.5), Math.abs(p.z / w[2] - 0.5)) > 0.32;
      this.zwerf = { hoek: rand ? midden + (this.rnd() - 0.5) * 2 : this.rnd() * PI2, tot: t + 60 + this.rnd() * 160, trek: 0.6 + this.rnd() * 0.7 };
    }
    const k = this.zwerf;
    return k.trek ? { x: -Math.sin(k.hoek) * k.trek, z: -Math.cos(k.hoek) * k.trek } : null;
  }

  /** Plekken waar hij graag heen wil: items die hij kan gebruiken, en wie hij wil slaan. [{ x, y, z, r, w }] */
  doelen(t, punt) {
    const uit = [], { npc, p } = this, team = npc.team;
    if (team.fase === 'spel') for (const i of team.grond.values()) {
      const [, soort, x, y, z] = i, d = H(x - p.pos.x, y - p.pos.y, z - p.pos.z);
      if (d > 34 * Math.max(1, this.stijl.items) || !this.kanItem(soort)) continue;
      const def = ITEMS[soort], past = def.bij?.some(r => npc.manager.isActive(r)) || def.alleen;
      const w = (soort === 'genezing' ? 150 + (20 - p.health) * 9 : past ? 150 : 95) * this.stijl.items;
      uit.push({ x, y, z, r: 1.3, w });
    }
    if (this.prooi?.zicht) {
      const z = this.prooi.zicht;
      uit.push({ x: z.x + this.prooi.vx * 6, y: z.y, z: z.z + this.prooi.vz * 6, r: 26, w: 320 });
    }
    return uit;
  }
  kanItem(soort) {
    const { npc } = this, d = ITEMS[soort];
    if (!d) return false;
    const leeg = npc.slots.includes(null), heb = npc.slots.reduce((a, i) => a + (i?.[0] === soort ? 1 : 0), 0);
    if (d.soort === 'draag') return !npc.items.pantser[d.plek];
    return leeg && (soort === 'willekeurig' || heb < (d.stapel ? 1 : d.max));
  }

  // ---------- Slaan ----------

  /** Wie gaan we achterna? Alleen als een ramp daarom vraagt. */
  kiesProoi(t) {
    const { npc, p } = this, team = npc.team, ik = npc.id;
    this.vecht = false; this.prooi = null; this.moetPvp = false;
    const aard = this.ramp('heteaardappel'), wolf = this.ramp('weerwolf'), zuiver = this.ramp('zuivering');
    let zoek = null;
    if (aard?.aan && aard.drager === ik) zoek = a => a.id !== aard.vorige;
    else if (wolf?.aan && wolf.wolf === ik) zoek = () => true;
    // Is de helft aan het einde niet dood, dan sterft iedereen: gewonden houden zich eerst in, maar niet te lang.
    else if (zuiver?.aan && zuiver.begin >= 2 && (p.health > 9 || this.moed > 0.75 || t - (zuiver.npcVan ??= t) > 300 + this.wissel * 25)) zoek = () => true;
    else if (wolf?.aan && wolf.wolf && p.health > 13 && this.moed > 0.6) zoek = a => a.id === wolf.wolf;
    this.moetPvp = !!(zoek || zuiver?.aan || wolf?.aan);
    if (!zoek) return;
    let best = null;
    const binnen = !aard?.aan && (this.ramp('zonnevlam') || this.ramp('zuurregen')), dak = team.world;
    // Niet voor een gevecht de zon of het zuur in: eerst zelf schuilen, en dan alleen wie dichtbij is.
    if (binnen && this.buiten()) return;
    let bd = binnen ? 9 : 90;
    for (const a of team.anderen.values()) {
      if (a.id === ik || !a.levend || !a.zicht || !zoek(a)) continue;
      if (binnen && dak.roofAt(Math.floor(a.zicht.x), Math.floor(a.zicht.z)) <= a.zicht.y + 1.62) continue;
      const d = H(a.zicht.x - p.pos.x, (a.zicht.y - p.pos.y) * 2, a.zicht.z - p.pos.z) + (this.vorigeProoi === a.id ? -4 : 0);
      if (d < bd) { bd = d; best = a; }
    }
    this.prooi = best; this.vorigeProoi = best?.id; this.vecht = !!best;
  }

  /** Iets binnen bereik om te slaan: { x, y, z } (waar te richten) of null. */
  doelwit(t) {
    const { npc, p } = this, team = npc.team, oog = p.pos.y + 1.62;
    const vm = this.ramp('vleermuizen');
    if (vm?.mijn >= 0) { const k = vm.k, i = vm.mijn; return { x: k.x[i], y: k.y[i] + 0.15, z: k.z[i], snel: true }; }
    let best = null, bd = BEREIK;
    const probeer = (x, y, z, extra = 0) => {
      const d = H(x - p.pos.x, y - oog, z - p.pos.z) + extra;
      if (d < bd && zichtVrij(team.world, p.pos.x, oog, p.pos.z, x, y, z)) { bd = d; best = { x, y, z }; }
    };
    if (this.moetPvp || this.ramp('heteaardappel')?.drager === npc.id) {
      const wolf = this.ramp('weerwolf');
      for (const a of team.anderen.values()) {
        if (a.id === npc.id || !a.zicht || !a.levend) continue;
        if (wolf?.aan && wolf.wolf !== npc.id && a.id !== wolf.wolf && !this.ramp('zuivering')?.aan && !this.ramp('heteaardappel')?.aan) continue;   // niet elkaar slaan, wel de wolf
        probeer(a.zicht.x, a.zicht.y + 1.1, a.zicht.z);
      }
    }
    const z = this.ramp('zombies');
    if (!best && z?.k) for (let i = 0; i < z.k.n; i++) if (!z.dood[i]) probeer(z.k.x[i], z.k.y[i] + 1.2 * z.k.schaal[i], z.k.z[i], z.k.soort[i] === this.g?.TNT ? 0.5 : 0);
    if (!best && vm?.k) for (let i = 0; i < vm.k.n; i++) probeer(vm.k.x[i], vm.k.y[i] + 0.15, vm.k.z[i]);
    return best;
  }

  // ---------- Items ----------

  slot(soort) { const s = this.npc.slots.findIndex(i => i?.[0] === soort); return s >= 0 && !(this.npc.cd[soort] > this.npc.team.t) ? s : -1; }
  gebruik(soort, yaw, pitch) {
    const s = this.slot(soort), t = this.npc.team.t;
    if (s < 0 || t < this.itemNa) return false;
    this.itemNa = t + 8;
    this.npc.gebruik(s, yaw, pitch);
    return true;
  }
  /** Drankjes en dergelijke: gewoon op het goede moment. */
  itemsNu(t) {
    const { npc, p } = this, it = npc.items;
    if (npc.team.fase !== 'spel' || t < this.itemNa || t % 5 !== this.wissel % 5) return;
    const heeft = id => npc.manager.isActive(id);
    if (p.health <= p.maxHealth - 8 && p.health <= 12 && this.gebruik('genezing')) return;
    if (this.slot('willekeurig') >= 0 && this.gebruik('willekeurig')) return;
    if ((p.burning > 20 || p.inLava || (heeft('zonnevlam') && this.buiten())) && !it.heeft('vuurvast') && this.gebruik('vuurvast')) return;
    if ((heeft('blackout') || heeft('drunk') || this.ramp('withers')?.zwart) && !it.heeft('melk') && this.gebruik('melk')) return;
    if ((heeft('zombies') || heeft('withers') || heeft('vleermuizen')) && p.health < 14 && !it.heeft('onzichtbaar') && this.gebruik('onzichtbaar')) return;
    if ((this.nood > 5 || this.vecht || heeft('tornado') || heeft('zinkgat')) && !it.heeft('snelheid') && this.pad.length > 5 && this.gebruik('snelheid')) return;
    if ((heeft('aandegrond') || heeft('vloerlava') || heeft('brekendegrond') || heeft('earthquake')) && !it.heeft('sprong') && this.gebruik('sprong')) return;
    if (p.inLiquid && heeft('overstroming') && !it.inBoot && this.gebruik('boot')) return;
    const zw = this.slot('zwaard');
    if (zw >= 0 && (this.vecht || heeft('zombies'))) npc.kies(zw);
  }
  buiten() { const p = this.p.pos; return this.npc.team.world.roofAt(Math.floor(p.x), Math.floor(p.z)) <= p.y + 1.62; }

  /** Geen goede plek te voet bereikbaar? Dan met een teleportparel of een lanceerplatform. */
  redMet(t, punt) {
    if (this.nood < 6.5 || this.npc.team.fase !== 'spel') return;
    const { p, g, kaart, npc } = this;
    if (this.slot('parel') >= 0 && t >= this.itemNa) {
      // Een betere plek die binnen worp ligt: een paar willekeurige kolommen bekijken.
      let best = null, bc = this.nood - 3;
      for (let k = 0; k < 60; k++) {
        const a = this.rnd() * PI2, d = 8 + this.rnd() * 24, x = Math.floor(p.pos.x + Math.cos(a) * d), z = Math.floor(p.pos.z + Math.sin(a) * d);
        const i = kaart.landing(x, z, p.pos.y + 14, 34);
        if (i < 0) continue;
        const q = kaart.punt(i), e = this.gevaarHier(g, q.x, q.y, q.z) + kaart.randen(x, Math.floor(q.y + 0.01), z) * 0.5;
        if (e < bc) { bc = e; best = q; }
      }
      const r = best && this.mikParel(best);
      if (r) { npc.yaw = r[0]; npc.pitch = r[1]; this.gebruik('parel', r[0], r[1]); return; }
    }
    if ((npc.manager.isActive('overstroming') || npc.manager.isActive('tornado') || npc.manager.isActive('stormloop')) && p.onGround && this.slot('lanceer') >= 0) this.gebruik('lanceer', npc.yaw, -1.4);
  }
  /** Zo moet je gooien om (ongeveer) op deze plek uit te komen: [yaw, pitch] of null. */
  mikParel(q) {
    const p = this.p.pos, yaw = naarYaw(q.x - p.x, q.z - p.z), kaart = this.kaart;
    let best = null, bd = 1.6;
    for (let pitch = -0.7; pitch <= 1.25; pitch += 0.06) {
      const d = kijk(yaw, pitch), v = VLUCHT.parel;
      const o = { x: p.x, y: p.y + 1.52, z: p.z, vx: d[0] * v.snel, vy: d[1] * v.snel, vz: d[2] * v.snel };
      for (let k = 0; k < 95; k++) {
        const ax = o.x, ay = o.y, az = o.z;
        vliegStap(o, 'parel');
        let raak = false;
        for (let f = 0.25; f <= 1 && !raak; f += 0.25) raak = kaart.top[kaart.blok(Math.floor(ax + (o.x - ax) * f), Math.floor(ay + (o.y - ay) * f), Math.floor(az + (o.z - az) * f))] >= 1;
        if (raak || o.y < q.y - 6) { const af = H(o.x - q.x, (o.y - q.y) * 0.7, o.z - q.z); if (af < bd) { bd = af; best = [yaw, pitch]; } break; }
      }
    }
    return best;
  }

  // ---------- Elke tick ----------

  tik() {
    const { npc, p } = this, team = npc.team, t = team.t;
    const inv = { forward: 0, right: 0, yaw: npc.yaw, jump: false, sprint: false, sneak: false };
    if (team.fase === 'uitslag') {   // gehaald: een vreugdedansje
      if (p.onGround && this.rnd() < 0.12) inv.jump = true;
      npc.yaw += Math.sin(t * 0.1 + this.wissel) * 0.15; inv.yaw = npc.yaw;
      return inv;
    }
    let w = { x: 0, z: 0, jump: false, sprint: false, sneak: false };   // waar we heen willen (richting, wereld)
    const lucht = !p.onGround && !p.inLiquid && !p.onLadder && !p.gravityShift;
    if (lucht && this.valt()) this.redVal(w, t);
    else { if (!lucht) this.lucht = null; this.volgPad(w, t, lucht); }
    if (t % 3 === this.wissel % 3) this.letOp();
    this.levendig(w, t, lucht);
    this.itemsNu(t);
    this.opTijd(w, t);

    // Kijken: naar wat hij slaat, anders waar hij loopt.
    let yaw = null, pitch = 0, snel = this.stijl.draai, klik = false;
    const slaan = !this.klikVerbod && t >= this.klapNa ? this.doelwit(t) : null;
    if (slaan) {
      const dx = slaan.x - p.pos.x, dy = slaan.y - p.pos.y - (p.sneaking ? 1.27 : 1.62), dz = slaan.z - p.pos.z;
      yaw = naarYaw(dx, dz); pitch = Math.atan2(dy, H(dx, dz)); snel = 0.9;
      if (Math.abs(hoek(yaw - npc.yaw)) < 0.95) {
        const mis = (1 - npc.kunde) * 0.22;
        npc.yaw += hoek(yaw - npc.yaw) + (this.rnd() - 0.5) * mis; npc.pitch = pitch + (this.rnd() - 0.5) * mis;
        klik = true; this.klapNa = t + (slaan.snel ? 7 : KLAP_ELKE) + Math.floor(this.rnd() * (slaan.snel ? 4 : 5));
      }
    } else if (this.kijkDoel) { yaw = this.kijkDoel.yaw ?? npc.yaw; pitch = this.kijkDoel.pitch; snel = 0.5; klik = this.kijkDoel.klik && Math.abs(npc.pitch - pitch) < 0.12; if (klik || t > this.kijkDoel.tot) this.kijkDoel = null; }
    else if (w.x || w.z) {
      yaw = naarYaw(w.x, w.z);
      if (this.rustig && !lucht && this.pad.length > 1 && this.pad[0].stap === STAP.loop) { yaw += Math.sin(t * this.stijl.blikTempo + this.wissel) * this.stijl.blik; pitch = Math.sin(t * this.stijl.blikTempo * 0.6) * this.stijl.blik * 0.4; }
    }
    if (this.draaiRest) { const d = Math.max(-0.42, Math.min(0.42, this.draaiRest)); npc.yaw += d; this.draaiRest -= d; if (Math.abs(this.draaiRest) < 0.02) this.draaiRest = 0; }
    else if (yaw !== null && !klik) { const d = hoek(yaw - npc.yaw); npc.yaw += Math.max(-snel, Math.min(snel, d)); }
    if (!klik) npc.pitch += Math.max(-0.25, Math.min(0.25, pitch - npc.pitch));
    if (klik) p.kliks++;

    // Van een richting in de wereld naar vooruit/opzij ten opzichte van waar hij kijkt.
    const l = H(w.x, w.z);
    inv.yaw = npc.yaw;
    if (l > 0.01) {
      const m = Math.min(1, l) / l, s = Math.sin(npc.yaw), c = Math.cos(npc.yaw);
      inv.forward = (-s * w.x - c * w.z) * m; inv.right = (c * w.x - s * w.z) * m;
      inv.sprint = w.sprint && inv.forward > 0.55;
    }
    inv.jump = w.jump; inv.sneak = w.sneak;
    return inv;
  }

  /** Een speler staat bijna nooit stil. Onthoudt waar hij net was (denk() vindt die plekken saai), stopt af en toe kort,
   *  rent of wandelt, en haalt geintjes uit. Hoe vaak en welke hangt af van zijn stijl. */
  levendig(w, t, lucht) {
    const { p, npc, g, stijl: st } = this;
    if (t % 20 === this.wissel) { this.spoor.push({ x: p.pos.x, z: p.pos.z }); if (this.spoor.length > 9) this.spoor.shift(); }
    this.rustig = this.haast < 2 && !this.vecht && !(this.nood > 4) && !g?.ren && !g?.kort && !g?.ver;
    if (g?.ren || g?.kort || p.gravityShift || this.ramp('roodlicht')) return;
    if (t > this.kuierNa) { this.kuierNa = t + 60 + this.rnd() * 160; this.kuier = this.rnd() > st.ren; }
    if (t > this.pauzeNa) {
      const [van, tot, kort, lang] = st.pauze;
      if (this.pauzeNa && this.rustig && !g?.beweeg) this.pauzeTot = t + kort + Math.floor(this.rnd() * (lang - kort));
      this.pauzeNa = this.pauzeTot + (this.pauzeTot > t ? 0 : t - this.pauzeTot) + van + Math.floor(this.rnd() * (tot - van));
    }
    if (!this.rustig) this.pauzeTot = 0;
    if (t < this.pauzeTot && !lucht && !p.inLiquid && !p.onLadder && this.pad[0]?.stap === STAP.loop) { this.vast = 0; w.x = w.z = 0; w.jump = false; }
    const stil = !w.x && !w.z;
    if (this.ramp('vissstickzegt')) return;   // geen geintjes: een sprong of draai te veel is fout
    if (t > this.speelNa && !this.klikVerbod && this.rustig) {
      this.speelNa = t + 14 + Math.floor(this.rnd() * 90 * (1.15 - st.gek));
      const k = st.grap[Math.floor(this.rnd() * st.grap.length)];
      if (stil || this.rnd() < st.gek * 0.35) {
        if (k === 'kijk' && stil) this.kijkDoel = { yaw: npc.yaw + (this.rnd() - 0.5) * 3.4, pitch: (this.rnd() - 0.6) * 0.9, tot: t + 12 };
        else if (k === 'buk') this.sluipTot = t + 6 + Math.floor(this.rnd() * 14);
        else if (k === 'draai') this.draaiRest = (this.rnd() < 0.5 ? -1 : 1) * PI2 * (this.rnd() < 0.3 ? 2 : 1);
        else if (k === 'spring') this.springTot = t + (stil ? 4 + this.rnd() * 22 : 2);
      }
    }
    if (t < this.springTot && p.onGround && !p.springenUit && !this.nietSpringen && (stil || this.pad.length > 4 && this.pad[0].stap === STAP.loop && !this.kaart.randen(Math.floor(p.pos.x), Math.floor(p.pos.y + 0.01), Math.floor(p.pos.z), 3))) w.jump = true;
    if (t < this.sluipTot && t % 6 < 3 && (stil || p.onGround)) w.sneak = true;
  }

  /** Klopt het pad nog, en is het hier nog veilig? Zo niet: meteen opnieuw nadenken. */
  letOp() {
    const { p, kaart, g, npc } = this;
    if (!g) return;
    let nu = null;
    for (let k = 0; k < Math.min(4, this.pad.length); k++) {
      const q = this.pad[k], [x, y, z] = kaart.xyz(q.i);
      if (q.stap === STAP.zweef ? !kaart.ruim(x, y, z) : kaart.sta(x, y, z) === STA.dicht) { this.haast = Math.max(this.haast, 2); return; }
    }
    // Het gevaar is veranderd sinds de vorige keer (nieuwe inslag, wezen dichtbij): opnieuw bekijken.
    if (npc.manager.active.size) {
      nu = gevaren(npc);
      let e = 0;
      if (nu.ren && !this.pad.length && nu.rest(p.pos) <= 12) this.haast = Math.max(this.haast, 1);
      for (const f of nu.langs) e += f(p.pos.x, p.pos.y, p.pos.z, 4);
      const q = this.pad[Math.min(2, this.pad.length - 1)];
      if (q) for (const f of nu.langs) e += f(q.x, q.y, q.z, 10);
      if (e > 2.5) this.haast = Math.max(this.haast, 2);
      else if (!this.pad.length && (nu.ren ? this.gevaarElders(nu) : this.gevaarHier(nu, p.pos.x, p.pos.y, p.pos.z)) > 3) this.haast = Math.max(this.haast, 1);
      this.g = nu;
    }
    if ((nu?.beweeg || 0) && this.pad.length < 3) this.haast = Math.max(this.haast, 1);
  }

  // ---------- Lopen ----------

  volgPad(w, t, lucht) {
    const { p, pad, npc } = this;
    // Al bereikt: door naar het volgende punt.
    while (pad.length) {
      const q = pad[0], d = H(q.x - p.pos.x, q.z - p.pos.z), dh = p.pos.y - q.y, laatste = pad.length === 1;
      const klim = q.stap === STAP.klim;
      if (q.stap === STAP.zweef) { if (d < 0.5 && Math.abs(dh) < 0.6) { pad.shift(); continue; } break; }
      if (klim ? d < 0.45 && Math.abs(dh) < 0.35 : d < (laatste ? 0.3 : 0.42) && dh > -0.45 && (dh < 0.9 || q.stap === STAP.zwem) && (!lucht || pad.length > 1 && dh < 0.5)) pad.shift();
      else break;
    }
    if (!pad.length) {
      if (this.kant || p.inLava) { const q = this.kant || this.eruit(); if (q && H(q.x - p.pos.x, q.z - p.pos.z) < 0.35) this.kant = null; else if (q) { this.stuurNaar(w, q, false); w.jump = true; w.sprint = true; } this.haast = 2; return; }
      this.vast = 0;
      if (lucht && this.doelPunt) this.stuurNaar(w, this.doelPunt, true);
      return;
    }
    let q = pad[0];
    // Vast? Even niet vooruitgekomen: springen, en daarna een andere weg.
    const v = this.vastPlek;
    if (!v || H(p.pos.x - v.x, p.pos.y - v.y, p.pos.z - v.z) > 0.6) { this.vastPlek = { ...p.pos }; this.vast = 0; }
    else if (++this.vast > 16) {
      if (this.vast % 9 === 0 && !p.springenUit) w.jump = true;
      if (this.vast > 34) { this.mis.set(q.i, t + 200); this.vast = 0; this.pad = []; this.haast = 2; return; }
    }
    // Verder dan een paar blokken naast het pad (weggeduwd): opnieuw.
    if (!lucht && q.stap !== STAP.gat && q.stap !== STAP.val && q.stap !== STAP.zweef && H(q.x - p.pos.x, q.z - p.pos.z) > 2.6 && !(q.stap === STAP.loop && this.vrijeLijn(q))) { this.pad = []; this.haast = 2; return; }

    if (p.gravityShift) { this.zweef(w); return; }
    if (q.stap === STAP.klim) {
      this.stuurNaar(w, q, false);
      const op = q.y > p.pos.y + 0.05;
      if (op) w.jump = true; else if (!p.onLadder && p.onGround) this.stuurNaar(w, q, false);
      if (!op) { w.x *= 0.4; w.z *= 0.4; }
      return;
    }
    if (p.onLadder && q.stap !== STAP.val && q.y > p.pos.y + 0.1) w.jump = true;
    if (p.inLiquid) {
      this.stuurNaar(w, q, false);
      if (q.y > p.pos.y - 0.25 || p.air < 140) w.jump = true;
      return;
    }
    // Rechtdoor afsnijden zolang de vloer ertussen vlak en heel is.
    let k = 0;
    if (!lucht && q.stap === STAP.loop) for (let j = 1; j < Math.min(7, pad.length); j++) { if (pad[j].stap !== STAP.loop || !this.vrijeLijn(pad[j])) break; k = j; }
    if (k) { pad.splice(0, k); q = pad[0]; }
    const mik = q, d = H(mik.x - p.pos.x, mik.z - p.pos.z);
    this.stuurNaar(w, mik, false);
    w.sprint = (d > 1.2 || pad.length > 2) && !(this.kuier && this.rustig);
    if (lucht) { this.remLucht(w, pad[0]); return; }
    if (q.stap === STAP.spring) {
      // Springen als je er bijna tegenaan staat.
      if (H(q.x - p.pos.x, q.z - p.pos.z) < 1.35 && p.onGround && q.y > p.pos.y + 0.55) w.jump = true;
      w.sprint = false;
    } else if (q.stap === STAP.gat) this.springGat(w, q);
    else if (q.stap === STAP.val) w.sprint = false;
    // Af en toe sprintspringen op een lang recht stuk, zoals spelers doen (niet als dat gevaarlijk is).
    else if (d > (this.stijl.hup > 0.25 ? 3.4 : 4.5) && p.sprinting && p.onGround && !this.klikVerbod && !this.nietSpringen && this.rnd() < this.stijl.hup) w.jump = true;
  }

  stuurNaar(w, q, rustig) {
    const dx = q.x - this.p.pos.x, dz = q.z - this.p.pos.z, d = H(dx, dz) || 1, m = rustig ? Math.min(1, d * 2) : d < 0.35 ? d / 0.35 : 1;
    w.x = dx / d * m; w.z = dz / d * m;
  }
  /** In de lucht: niet voorbij het landingspunt vliegen. */
  remLucht(w, q) {
    const p = this.p, vy = p.vel.y, dh = p.pos.y - q.y;
    const nog = Math.max(1, (vy + Math.sqrt(Math.max(0, vy * vy + 0.16 * Math.max(0, dh)))) / 0.08);   // ticks tot de landing
    // Hoe ver kom je nog zonder te sturen (0,91 per tick)?
    const rest = (1 - 0.91 ** nog) / 0.09;
    const ex = q.x - p.pos.x - p.vel.x * rest, ez = q.z - p.pos.z - p.vel.z * rest, d = H(ex, ez);
    if (d < 0.12) { w.x = w.z = 0; } else { w.x = ex / d; w.z = ez / d; }
    w.sprint = d > 0.5;
  }
  /** Over een gat: aanloop in de goede richting, en springen op het laatste randje. */
  springGat(w, q) {
    const p = this.p, [x, , z] = this.kaart.xyz(this.kaart.plekVan(p.pos)), dx = q.x - p.pos.x, dz = q.z - p.pos.z;
    const as = Math.abs(dx) > Math.abs(dz) ? 'x' : 'z', r = Math.sign(as === 'x' ? dx : dz), dw = as === 'x' ? dz : dx;
    // Eerst recht voor het gat gaan staan.
    if (Math.abs(dw) > 0.22) { if (as === 'x') { w.z = Math.sign(dz) * 0.8; w.x *= 0.15; } else { w.x = Math.sign(dx) * 0.8; w.z *= 0.15; } w.sprint = false; return; }
    const ver = Math.abs(as === 'x' ? dx : dz), rand = as === 'x' ? (p.pos.x - x - 0.5) * r : (p.pos.z - z - 0.5) * r;
    const v = Math.abs(as === 'x' ? p.vel.x : p.vel.z);
    if (ver > 2.7 && v < 0.12 && rand > -0.25 && !this.aanloop) this.aanloop = 9;   // te weinig vaart: een stap terug
    if (this.aanloop > 0) {
      this.aanloop--;
      const achter = this.kaart.sta(as === 'x' ? x - r : x, Math.floor(p.pos.y + 0.01), as === 'z' ? z - r : z) !== STA.dicht;
      if (rand > (achter ? -1.2 : -0.35) && this.aanloop > 0) { w.x = as === 'x' ? -r : 0; w.z = as === 'z' ? -r : 0; w.sprint = false; return; }
      this.aanloop = -14;
    } else if (this.aanloop < 0) this.aanloop++;
    w.sprint = ver > 1.9;
    // Zo laat mogelijk springen (na deze stap sta je over de rand), en pas als je de goede kant op kijkt: de sprintsprong
    // geeft de meeste vaart.
    const stap = Math.max(0, (as === 'x' ? p.pos.x - p.prev.x : p.pos.z - p.prev.z) * r);
    if (rand + stap * 1.1 > 0.7 && p.onGround) {
      if (ver - rand < 1.9 || Math.abs(hoek(naarYaw(dx, dz) - this.npc.yaw)) < 0.6 || stap > 0.2) { w.jump = true; this.aanloop = 0; }
      else { w.x *= 0.05; w.z *= 0.05; w.sprint = false; }
    }
  }
  /** Kun je in een rechte lijn naar dit punt lopen (zelfde hoogte, vloer en ruimte onderweg)? */
  vrijeLijn(q) {
    const { p, kaart } = this, dx = q.x - p.pos.x, dz = q.z - p.pos.z, d = H(dx, dz), n = Math.ceil(d / 0.45);
    const zx = -dz / d * 0.31, zz = dx / d * 0.31;
    let h = p.pos.y;
    if (Math.abs(q.y - h) > 0.7) return false;
    for (let k = 1; k <= n; k++) {
      const x = p.pos.x + dx * k / n, z = p.pos.z + dz * k / n;
      let hier = null;
      for (const e of [-1, 1]) {
        const X = Math.floor(x + zx * e), Z = Math.floor(z + zz * e);
        let s = 0, y = Math.floor(h + 0.55);
        for (; y >= Math.floor(h - 0.55); y--) if ((s = kaart.sta(X, y, Z)) !== STA.dicht) break;
        if (s === STA.dicht || s === 0 || s >= STA.water) return false;
        const g = kaart.hoogte(y, s);
        if (Math.abs(g - h) > 0.56) return false;
        if (this.mis.size && this.mis.has(kaart.i(X, y, Z))) return false;
        hier = hier === null ? g : Math.max(hier, g);
      }
      if (p.boxesIn(x - 0.31, hier + 0.62, z - 0.31, x + 0.31, hier + 1.75, z + 0.31).length) return false;   // een open luik of een hek
      if (this.g) for (const f of this.g.langs) if (f(x, hier, z, 6) > 1.5) return false;
      h = hier;
    }
    return true;
  }
  /** Gravity Shift: spatie is omlaag, sluipen omhoog. Schuin door de lucht als er niets tussen zit. */
  zweef(w) {
    const { p, pad } = this;
    let k = 0;
    for (let j = Math.min(12, pad.length - 1); j > 0; j -= 3) if (this.vrijeVlucht(pad[j])) { k = j; break; }
    if (k) pad.splice(0, k);
    const q = pad[0], dh = p.pos.y + p.vel.y * 3 - q.y, d = H(q.x - p.pos.x, q.z - p.pos.z);
    this.stuurNaar(w, q, false);
    if (dh < -0.25) w.sneak = true; else if (dh > 0.25) w.jump = true;
    // Is er meer hoogte dan afstand te gaan, dan gaat opzij niet sneller dan omhoog.
    const steil = Math.abs(q.y - p.pos.y);
    if (steil > d && steil > 0.8) { const m = Math.max(0.15, d / steil); w.x *= m; w.z *= m; }
  }

  // ---------- Vallen ----------

  /** Valt hij dieper dan de bedoeling was? */
  valt() {
    const { p, pad } = this;
    if (p.vel.y > -0.05) return this.lucht && p.vel.y < 0.3;
    const q = pad[0];
    if (q && !this.lucht && p.pos.y > q.y - 0.3 && H(q.x - p.pos.x, q.z - p.pos.z) < 4.2) return false;   // gewoon onderweg naar het volgende punt
    return true;
  }
  /** Naar de beste plek sturen om te landen; als dat te diep is: emmer water of parel. */
  redVal(w, t) {
    const { p, kaart, npc } = this;
    const L = this.lucht ||= { t: 0, plek: null };
    if (L.t++ % 3 === 0) {
      const x0 = Math.floor(p.pos.x), z0 = Math.floor(p.pos.z);
      let best = null, bc = Infinity;
      for (let dz = -7; dz <= 7; dz++) for (let dx = -7; dx <= 7; dx++) {
        const i = kaart.landing(x0 + dx, z0 + dz, p.pos.y, 70);
        if (i < 0) continue;
        const q = kaart.punt(i), diep = p.pos.y - q.y, vy = -p.vel.y;
        const nog = (Math.sqrt(vy * vy + 0.16 * Math.max(0, diep)) - vy) / 0.08 * (p.zachteLanding ? 2 : 1), kan = Math.max(0.2, nog * 0.2 + H(p.vel.x, p.vel.z) * 3);
        const d = H(q.x - p.pos.x - p.vel.x * 4, q.z - p.pos.z - p.vel.z * 4);
        if (d > kan + 0.8) continue;
        const s = kaart.staat[i], zacht = s === STA.water || s === STA.ladder;
        const pijn = zacht || p.valUit || p.zachteLanding ? 0 : Math.max(0, Math.ceil((p.fallDistance + diep - 4) * 0.5));
        const c = pijn * 1.2 + d * 0.35 + (d > kan * 0.7 ? 3 : 0) + (this.g ? this.gevaarHier(this.g, q.x, q.y, q.z) * 0.5 : 0) + (pijn >= p.health ? 30 : 0);
        if (c < bc) { bc = c; best = { ...q, pijn, diep }; }
      }
      L.plek = best;
    }
    const q = L.plek;
    if (q) {
      this.remLucht(w, q); w.sprint = true;
      this.pad = []; this.doelPunt = q; this.haast = 1;
      // Harde klap op komst: vlak voor de grond een emmer water onder je voeten.
      if (q.pijn >= 4 && p.pos.y - q.y < 4.4 && p.pos.y - q.y > 0.6 && !this.foutje('emmer' + (t >> 6), 0.12) && this.gebruik('waterbak', npc.yaw, -1.5)) npc.pitch = -1.5;
    }
    if ((!q || q.pijn >= p.health) && L.t > 3 && this.slot('parel') >= 0) {
      let best = null, bc = Infinity;
      for (let k = 0; k < 40; k++) {
        const a = this.rnd() * PI2, d = 4 + this.rnd() * 26, x = Math.floor(p.pos.x + Math.cos(a) * d), z = Math.floor(p.pos.z + Math.sin(a) * d), i = kaart.landing(x, z, p.pos.y + 16, 60);
        if (i < 0) continue;
        const e = kaart.punt(i), c = d + kaart.randen(x, Math.floor(e.y + 0.01), z) * 4 + (this.g ? this.gevaarHier(this.g, e.x, e.y, e.z) * 3 : 0);
        if (c < bc) { const m = this.mikParel(e); if (m) { bc = c; best = m; } }
      }
      if (best && this.gebruik('parel', best[0], best[1])) { npc.yaw = best[0]; npc.pitch = best[1]; }
    }
  }

  // ---------- Op het goede moment ----------

  opTijd(w, t) {
    const { npc, p } = this;
    this.klikVerbod = false; this.nietSpringen = false;
    const vrij = p.gravityShift || p.inLiquid || p.onLadder;

    // Vissstick zegt: doen wat hij zegt, na even lezen. Zegt hij het niet, dan juist niet doen.
    const vz = this.ramp('vissstickzegt'), o = vz?.opdracht;
    if (o) {
      if (this.opdracht?.o !== o) this.opdracht = { o, na: t + 14 + Math.floor((1.6 - npc.kunde) * 30 * this.rnd()), doe: o.zegt ? !this.foutje('vzd' + t, 0.05) : this.foutje('vzn' + t, 0.1), klaar: false };
      const q = this.opdracht, mag = q.doe;
      if (!mag) {
        if (o.soort === 'spring') { this.nietSpringen = true; if (!vrij) w.jump = false; }
        if (o.soort === 'sluip') w.sneak = false;
        if (o.soort === 'omlaag' || o.soort === 'omhoog') this.klikVerbod = true;
      } else if (t >= q.na) {
        if (o.soort === 'spring') { if (p.onGround) w.jump = true; }
        else if (o.soort === 'sluip') w.sneak = (t - q.na) % 8 < 4;
        else if (o.soort === 'draai') { if (!q.klaar) { q.klaar = true; this.draaiRest = (this.rnd() < 0.5 ? -1 : 1) * (VISSSTICKZEGT.rondje + 0.9); } }
        else if (!this.kijkDoel) this.kijkDoel = { pitch: (o.soort === 'omhoog' ? 1 : -1) * (0.85 + this.rnd() * 0.4), klik: true };
      }
    } else this.opdracht = null;

    // Laserveger: springen voor een lage balk, bukken voor een hoge.
    const la = this.ramp('laserveger');
    if (la?.volgende && !vrij && !npc.items.inBoot) {
      const b = la.volgende, laag = b.soort === BALK.laag && !p.springenUit, fout = this.foutje(`la${b.nr}.${b.i}`, 0.07);
      if (!fout) {
        if (laag) { if (la.over <= 5 && p.onGround) { w.jump = true; this.rem(w); } else if (la.over < 14) w.jump = false; }
        else if (la.over <= 7) { w.sneak = true; w.jump = false; }
      }
      this.nietSpringen ||= la.over < 16;
    }
    // Aardbeving: over de golf springen.
    const eq = this.ramp('earthquake');
    if (eq?.gestart && eq.over < 16 && !vrij) {
      const g = eq.beeld.golven.find(q => !q.klaar), fout = this.foutje('eq' + (g?.nr ?? 0), 0.08);
      if (!fout) {
        if (eq.over <= 5) { if (p.springenUit) w.sneak = true; else if (p.onGround) { w.jump = true; this.rem(w); } }
        else w.jump = false;
      }
      this.nietSpringen = true;
    }
    // Aan de ketting: klimmen als je hangt, optrekken als je maatje hangt.
    const ke = this.ramp('ketting');
    if (ke?.eigen) {
      if (ke.hang) { w.jump = true; if (ke.doel) this.stuurNaar(w, ke.doel, false); }
      else if (ke.eigen.hangt && ke.eigen.hangt !== npc.id) { w.sneak = true; w.x = w.z = 0; w.jump = false; }
    }
    // Rood licht: stilstaan, behalve als je hier anders dood gaat.
    const rl = this.ramp('roodlicht');
    if (rl?.rood) {
      const g = this.g; let e = 0;
      if (g) for (const f of g.langs) e += f(p.pos.x, p.pos.y, p.pos.z, 2);
      const traag = this.foutje('rl' + (rl.nr ??= t), 0.05) ? 30 : 8;
      if (e < 5 && (rl.fase ?? 99) >= traag * (1.4 - npc.kunde)) { w.x = w.z = 0; w.jump = false; w.sprint = false; if (!vrij) w.sneak = false; this.vast = 0; }
    } else if (rl) rl.nr = undefined;
    // Een kudde die je niet meer kunt ontwijken: op het laatste moment opspringen helpt soms (net eroverheen).
    if (this.nietSpringen === false && this.vm()) w.jump = false;
  }
  vm() { return (this.ramp('vleermuizen')?.mijn ?? -1) >= 0; }
  /** Een sprong op de plaats: niet per ongeluk een rand af. */
  rem(w) {
    const { kaart, p } = this, l = H(w.x, w.z);
    if (!l) return;
    for (const d of [1, 2.2, 3.2]) { const i = kaart.landing(Math.floor(p.pos.x + w.x / l * d), Math.floor(p.pos.z + w.z / l * d), p.pos.y + 0.6, 2); if (i < 0) { w.x = w.z = 0; return; } }
    w.sprint = false;
  }
}
