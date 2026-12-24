// Wat is waar gevaarlijk? Voor elke ramp één regelset, in halve hartjes verwachte schade. Zie docs/disasters/npcs.md.
//
//   langs(x, h, z, t)   schade als je daar over t ticks langs loopt
//   blijf(x, h, z)      schade als je daar de komende seconden blijft
//   duur(x, h, z)       hetzelfde als blijf, maar duur om uit te rekenen (zicht, randen): alleen voor de beste kandidaten
//
// Een NPC ziet alleen wat een speler ook te zien krijgt: de toestand van het browser-deel van de ramp (posities, waarschuwingen,
// barsten), nooit wat de server nog van plan is.
const { zichtVrij } = await import('/disasters/js/pvp.js');
const { vlieg, opInslag, HIT } = await import('/disasters/js/rampen/server/meteoren.js');
const { ATOOMBOM } = await import('/disasters/js/rampen/server/atoombom.js');
const { VLOERLAVA } = await import('/disasters/js/rampen/server/vloerlava.js');
const { BREKENDEGROND } = await import('/disasters/js/rampen/server/brekendegrond.js');
const { OVERSTROMING } = await import('/disasters/js/rampen/server/overstroming.js');

const H = Math.hypot;
const daal = (d, r, max) => (d >= r ? 0 : max * (1 - d / r));   // lineair aflopend tot 0 op afstand r

/** Een duur getal per blok van 2×2×2, gedeeld door alle NPC's: hooguit elke `elke` ticks opnieuw uitgerekend. */
class Rooster {
  constructor([sx, sy, sz], elke) {
    this.elke = elke; this.nx = (sx >> 1) + 5; this.nz = (sz >> 1) + 5; this.ny = (sy >> 1) + 5;
    this.v = new Float32Array(this.nx * this.ny * this.nz); this.op = new Int32Array(this.v.length).fill(-1e6);
  }
  lees(t, x, h, z, fn) {
    const a = (x >> 1) + 2, b = (h >> 1) + 1, c = (z >> 1) + 2;
    if (a < 0 || b < 0 || c < 0 || a >= this.nx || b >= this.ny || c >= this.nz) return 0;
    const i = (b * this.nz + c) * this.nx + a;
    if (t - this.op[i] >= this.elke || t < this.op[i]) { this.op[i] = t; this.v[i] = fn(x, h, z); }
    return this.v[i];
  }
}

/** Wat voor alle NPC's hetzelfde is: één keer per tick, uit de ramp van een NPC die nog leeft. */
export class Beeld {
  constructor(team) { this.team = team; this.inslag = new Map(); this.rampen = new Map(); this.t = 0; this.roosters = new Map(); }
  rooster(naam, elke) { let r = this.roosters.get(naam); if (!r) this.roosters.set(naam, r = new Rooster(this.team.world.size, elke)); return r; }

  bericht(id, b) {
    if (id === 'meteoren' && b?.knal) for (let j = 0; j + 4 < b.knal.length; j += 5) this.inslag.delete(b.knal[j]);
  }
  tik() {
    this.t = this.team.t;
    this.rampen.clear();
    for (const n of this.team.npcs.values()) if (n.leeft && n.manager) { for (const [id, e] of n.manager.active) this.rampen.set(id, e.state); break; }
  }

  /** Waar en over hoeveel ticks slaat deze meteoor in? null = nergens. */
  meteoor(m, s) {
    let u = this.inslag.get(m.nr);
    if (u !== undefined) return u && { ...u, over: u.op - this.t };
    const w = this.team.world, [sx, sy, sz] = w.size, q = { ...m };
    u = null;
    for (let k = 1; k < 400; k++) if (vlieg(q, w.blocks, s.stop, sx, sy, sz)) { if (HIT[1] >= 0) { opInslag(q); u = { x: q.x, y: q.y, z: q.z, op: this.t + k }; } break; }
    if (this.inslag.size > 200) this.inslag.clear();
    this.inslag.set(m.nr, u);
    return u && { ...u, over: u.op - this.t };
  }
}

const RAMP = {
  overstroming(g, s) {
    const L = s.level, snel = g.team.eindfase ? 1 / (20 * OVERSTROMING.eindLaagTijd) : 1 / (20 * OVERSTROMING.laagTijd);
    const nood = L + (g.team.eindfase ? 7 : 3);
    // Iedereen weet hoe het afloopt: tot 26 blokken, en in de laatste 20 seconden nog 20 blokken erbij. Wie dan een
    // paar blokken onder het eindpeil staat redt het nog net (10 seconden in het water is dood).
    const peil = Math.min(g.w.size[1], Math.max(OVERSTROMING.hoogte, L) + (g.team.eindfase ? Math.max(0, OVERSTROMING.eindLagen - (L - OVERSTROMING.hoogte)) : OVERSTROMING.eindLagen));
    g.langs.push((x, h, z, t) => (h < L + t * snel - 0.1 ? 1 : 0));
    g.blijf.push((x, h) => (h < nood ? 3 + (nood - h) * 1.1 : 0) + (h < peil ? Math.min(9, peil - h) * 0.9 + Math.max(0, peil - h) * 0.75 : 0));
    g.ver = true; g.route = 'hoog';
  },
  zuurregen: (g, s) => regen(g, s, 0.35, 5),
  zonnevlam: (g, s) => regen(g, s, 0.7, 9),
  bliksem(g, s) {
    const w = g.w, sx = w.size[0], inslag = [];
    for (let i = 0; i < s.n; i++) inslag.push([s.qx[i] + 0.5, w.roof[s.qz[i] * sx + s.qx[i]], s.qz[i] + 0.5, s.qt[i]]);
    if (inslag.length) {
      const bij = (x, h, z, t, marge) => {
        let e = 0;
        for (const q of inslag) {
          if (t > q[3] + 3) continue;
          const d = H(x - q[0], z - q[2]);
          if (d < 4.6 && h > q[1] - 11 && h < q[1] + 4) e += daal(d, 4.6, Math.abs(h - q[1]) < 3.5 ? 11 : 5) * marge;
        }
        return e;
      };
      g.langs.push((x, h, z, t) => bij(x, h, z, t, 0.5));
      g.blijf.push((x, h, z) => bij(x, h, z, 0, 1));
    }
    g.blijf.push((x, h, z) => (buiten(w, x, h, z) ? 1.2 + Math.max(0, h - g.hoogDak) * 0.4 : 0));
    g.beweeg = Math.max(g.beweeg, 0.6);
  },
  meteoren(g, s) {
    const q = [];
    for (const m of s.m) { const u = m.inslag ? { x: m.x, y: m.y, z: m.z, over: 0 } : g.beeld.meteoor(m, s); if (u) q.push(u); }
    bollen(g, q.map(u => [u.x, u.y, u.z, 7, 16, u.over + 4]));
    g.blijf.push((x, h, z) => (buiten(g.w, x, h, z) ? 1 : 0));
  },
  tntregen(g, s) {
    const q = [], w = g.w;
    for (const t of s.tnt) {
      // Valt hij nog, dan komt hij op het dak onder hem neer.
      const y = t.lont < 0 ? Math.min(t.y, w.roofAt(Math.floor(t.x), Math.floor(t.z))) : t.y;
      q.push([t.x, y, t.z, 6.6, 12, t.lont < 0 ? 80 : t.lont + 6]);
    }
    bollen(g, q);
    g.blijf.push((x, h, z) => (buiten(w, x, h, z) ? 1.5 : 0));
  },
  aambeeldregen(g, s) {
    const q = s.lijst.filter(t => !t.geland);
    if (q.length) {
      const raak = (x, h, z, t) => {
        for (const a of q) if (Math.abs(a.x - x) < 1.25 && Math.abs(a.z - z) < 1.25 && a.y > h - 0.5) {
          // Zo lang duurt het nog voor hij hier is (vallen met 0,04 per tick², eindsnelheid ±2).
          const v = Math.abs(a.vy) || 0.3, op = (a.y - h) / Math.max(0.6, v + 0.35);
          if (op > t - 8 && op < t + 14) return 20;
        }
        return 0;
      };
      g.langs.push(raak);
      g.blijf.push((x, h, z) => raak(x, h, z, 5) || raak(x, h, z, 28) * 0.6);
    }
    g.blijf.push((x, h, z) => (buiten(g.w, x, h, z) ? 4 : 0));
  },
  brekendegrond: g => grond(g, BREKENDEGROND.perStap, 6),
  vloerlava: g => grond(g, VLOERLAVA.perKleur, 10),
  zinkgat(g, s) {
    if (!s.c) return;
    const { x: cx, z: cz } = s.c, straks = Math.min(s.max, s.a + 0.45 * 14 * s.groei), top = s.y0 + 6;
    g.langs.push((x, h, z, t) => { const d = H(x - cx, z - cz) - s.a - t * 0.0225 * s.groei; return d < 2 && h < top ? 6 : 0; });
    g.blijf.push((x, h, z) => { const d = H(x - cx, z - cz); return (d < straks + 4 ? 5 + (straks + 4 - d) * 0.8 : 0) + Math.max(0, s.max + 5 - d) * 0.3; });
    if (H(g.p.pos.x - cx, g.p.pos.z - cz) < straks + 8) g.ver = true;
  },
  atoombom(g, s) {
    if (!s.box || s.knal) return;
    // Zoveel ticks tot de knal: de rest van de kleurfasen plus het aftellen.
    const b = s.box, F = ATOOMBOM.fasen;
    let over = ATOOMBOM.aftellen * 20 - s.tf;
    for (let f = s.fase; f < F.length; f++) over += F[f][1] * 20;
    const in_ = (x, z, m) => x > b.x0 - m && x < b.x1 + m && z > b.z0 - m && z < b.z1 + m;
    g.langs.push((x, h, z, t) => (in_(x, z, 0.4) && t > over - 25 ? 30 : 0));
    g.blijf.push((x, h, z) => (in_(x, z, 2.5) ? 25 + Math.min(x - b.x0, b.x1 - x, z - b.z0, b.z1 - z, 0) : in_(x, z, 7) ? 1 : 0));
    if (in_(g.p.pos.x, g.p.pos.z, 1)) g.ver = true;
  },
  tornado(g, s) {
    if (!s.heeft) return;
    const t = s.t, vx = (s.naar[0] - s.van[0]) / 2, vz = (s.naar[1] - s.van[1]) / 2;
    const plek = (x, z, na) => H(x - t.x - vx * na, z - t.z - vz * na);
    g.langs.push((x, h, z, tt) => { const d = plek(x, z, Math.min(40, tt)); return d < 5 ? 7 : daal(d, 11, 3); });
    g.blijf.push((x, h, z) => { const d = Math.min(H(x - t.x, z - t.z), plek(x, z, 40), plek(x, z, 80)); return daal(d, 13, 10) + daal(d, 26, 3.5); });
    if (H(g.p.pos.x - t.x, g.p.pos.z - t.z) < 22) g.ver = true;
    g.los = true;
  },
  stormloop(g, s) {
    if (s.fase === 'wacht') return;
    const d = s.dir, y0 = s.y0, [sx, , sz] = g.w.size, L = d.as === 0 ? sx : sz;
    const voor = s.fase === 'loop' ? s.a : -3 - (s.warEind - s.tikken) * 0.6;   // hier is de voorkant nu
    const raakt = (x, h, z, t) => {
      if (h + 1.8 < y0 - 0.6 || h > y0 + 3.2) return 0;
      const langs = d.as === 0 ? x : z, a = d.tek > 0 ? langs : L - langs, op = (a - voor) / 0.6;   // ticks tot hij hier is
      return op < t - 6 ? 0 : op;
    };
    g.langs.push((x, h, z, t) => { const op = raakt(x, h, z, t); return op && Math.abs(op - t) < 10 ? 8 : 0; });
    g.blijf.push((x, h, z) => { const op = raakt(x, h, z, 0); return op ? (op < 110 ? 9 : 6) : 0; });
    g.los = true; g.ver = true;
  },
  draken(g, s) {
    const k = s.k, q = [];
    for (let i = 0; i < k.n; i++) {
      const c = Math.cos(k.kantel[i]);
      q.push([k.x[i], k.y[i], k.z[i], c * Math.cos(k.hoek[i]) * 0.55, Math.sin(k.kantel[i]) * 0.55, c * Math.sin(k.hoek[i]) * 0.55]);
    }
    const dicht = (x, h, z, van, tot) => {
      let e = 0;
      for (const a of q) for (let t = van; t <= tot; t += 8) { const r = H(x - a[0] - a[3] * t, h + 0.9 - a[1] - a[4] * t, z - a[2] - a[5] * t); if (r < 7.5) e = Math.max(e, daal(r, 7.5, 8)); }
      return e;
    };
    const nu = g.team.t, r0 = g.beeld.rooster('draak', 4), r1 = [0, 1, 2, 3].map(b => g.beeld.rooster('draak' + b, 4));
    g.langs.push((x, h, z, t) => { const b = Math.min(3, t >> 4); return r1[b].lees(nu, x, h, z, (a, c, d) => dicht(a, c, d, b * 16, b * 16 + 16)); });
    g.blijf.push((x, h, z) => r0.lees(nu, x, h, z, (a, c, d) => dicht(a, c, d, 0, 56)) + (buiten(g.w, x, h, z) ? 1.2 + Math.max(0, h - g.hoogDak) * 0.3 : 0));
    g.los = true;
  },
  withers(g, s) {
    const k = s.k, p = [];
    for (let i = 0; i < k.n; i++) p.push([k.x[i], k.y[i] + 2.75, k.z[i]]);
    const sch = [...g.team.schedels.values()];
    if (sch.length) {
      const bij = (x, h, z, straks) => {
        let e = 0;
        for (const a of sch) {
          // Afstand tot de lijn waarover hij de komende 1,5 s vliegt.
          const wx = x - a.x, wy = h + 0.9 - a.y, wz = z - a.z, v2 = a.vx * a.vx + a.vy * a.vy + a.vz * a.vz || 1;
          const t = Math.max(0, Math.min(30, (wx * a.vx + wy * a.vy + wz * a.vz) / v2));
          if (Math.abs(t - straks) > 22) continue;
          e += daal(H(wx - a.vx * t, wy - a.vy * t, wz - a.vz * t), a.blauw ? 5 : 3.6, a.blauw ? 12 : 9);
        }
        return e;
      };
      g.langs.push((x, h, z, t) => bij(x, h, z, t) * 0.6);
      g.blijf.push((x, h, z) => bij(x, h, z, 10));
    }
    g.duur.push((x, h, z) => { let e = 0; for (const a of p) if (H(a[0] - x, a[1] - h, a[2] - z) < 48 && zichtVrij(g.w, a[0], a[1], a[2], x, h + 1.5, z)) e += 3; return e; });
    g.beweeg = Math.max(g.beweeg, 0.5);
    g.los = true;
  },
  zombies(g, s) {
    const k = s.k, q = [];
    for (let i = 0; i < k.n; i++) if (!s.dood[i]) q.push([k.x[i], k.y[i], k.z[i], k.soort[i] === g.TNT ? 6 : k.schaal[i] > 2 ? 6 : 3.2, k.soort[i] === g.TNT ? 9 : k.schaal[i] > 2 ? 9 : 4]);
    if (!q.length) return;
    g.langs.push((x, h, z) => { let e = 0; for (const a of q) { const dy = Math.abs(h - a[1]); if (dy < 2.6) e += daal(H(x - a[0], z - a[2]), a[3] * 0.75, a[4]); } return e; });
    g.blijf.push((x, h, z) => { let e = 0; for (const a of q) { const dy = Math.abs(h - a[1]); if (dy < 4) { const d = H(x - a[0], z - a[2]); e += daal(d, a[3] * 1.4, a[4]) + daal(d, 15, 0.9); } } return e; });
    g.los = true;
  },
  vleermuizen(g, s) { g.los = true; if (s.mijn >= 0) return; },
  earthquake(g, s) {
    if (!s.gestart) return;
    const sx = g.w.size[0], stort = s.stort;
    g.langs.push((x, h, z) => { const b = s.mk.get(Math.floor(z) * sx + Math.floor(x)); return b && Math.abs(b.y + 1 - h) < 2 ? 2 + b.fase * 2 : 0; });
    g.blijf.push((x, h, z) => {
      let e = 0;
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) { const b = s.mk.get(Math.floor(z + dz) * sx + Math.floor(x + dx)); if (b && Math.abs(b.y + 1 - h) < 3) { e += 5; dx = dz = 2; } }
      for (const q of stort) for (const c of q.cellen) if (Math.abs(c[0] + 0.5 - x) < 2.2 && Math.abs(c[2] + 0.5 - z) < 2.2 && (h > c[3] - 2 && h < c[1] + 2)) { e += 7; break; }
      return e + (s.schokC ? daal(H(x - s.schokC.x, z - s.schokC.z), 9, 2.5) : 0);
    });
    g.los = true;
  },
  laserveger(g) { g.los = true; },
  ketting(g, s) {
    const q = s.eigen, d = s.doel;
    if (!q || !d) return;
    const L = Math.max(5, Math.min(q.lengte ?? s.L, s.L + 4));
    // Eén van de twee loopt voorop, de ander volgt; anders wachten ze op elkaar. Zit er een mens aan, dan volgt de NPC.
    const ik = g.npc.id, maat = q.b ? (q.a === ik ? q.b : q.a) : null, voorop = maat && g.team.npcs.has(maat) && ik < maat;
    const m = maat && g.team.anderen.get(maat), mx = d.x + (m?.vx || 0) * 8, mz = d.z + (m?.vz || 0) * 8, ruim = L * (voorop ? 0.72 : 0.3);
    g.blijf.push((x, h, z) => { const a = H(x - mx, h - d.y, z - mz); return a > ruim ? (a - ruim) * 1.3 : 0; });
    g.langs.push((x, h, z) => (H(x - d.x, h - d.y, z - d.z) > L * 0.95 ? 0.8 : 0));
    g.gaten = 1; g.kort = !voorop;
  },
  heteaardappel(g, s) {
    if (!s.aan || s.drager === g.npc.id) return;
    const a = g.team.anderen.get(s.drager)?.zicht;
    if (!a) return;
    g.langs.push((x, h, z) => (Math.abs(h - a.y) < 3 ? daal(H(x - a.x, z - a.z), 5, 3) : 0));
    g.blijf.push((x, h, z) => daal(H(x - a.x, (h - a.y) * 1.5, z - a.z), 18, 6));
  },
  weerwolf(g, s) {
    if (!s.aan || !s.wolf || s.wolf === g.npc.id) return;
    vlucht(g, g.team.anderen.get(s.wolf)?.zicht, 20, 7);
  },
  zuivering(g, s) {
    if (!s.aan || g.npc.brein.vecht) return;
    for (const a of g.team.anderen.values()) if (a.id !== g.npc.id && a.zicht) vlucht(g, a.zicht, 9, 5);
    g.los = true;
  },
  disco(g) { g.beweeg = 1; },
  aandegrond(g) { g.spring = 0; g.gaten = 0; },
  wisselen(g) { g.los = true; },
  gravityshift(g, s) {
    // Vliegen (brein.mjs, denkZweef). De klok staat in beeld: vlak voor het einde moet er grond onder je zijn.
    g.zweef = true;
    g.zweefRest = Number.isFinite(s.duur) ? s.duur - s.nu : 999;
  },
};

const buiten = (w, x, h, z) => w.roofAt(Math.floor(x), Math.floor(z)) <= h + 1.62;
function vlucht(g, a, r, max) { if (a) { g.blijf.push((x, h, z) => daal(H(x - a.x, (h - a.y) * 1.5, z - a.z), r, max)); g.langs.push((x, h, z) => (Math.abs(h - a.y) < 2.5 ? daal(H(x - a.x, z - a.z), 3.5, 3) : 0)); } }

function regen(g, s, langs, blijf) {
  const w = g.w, vrij = (id => (g.npc.items.pantser.hoofd?.[0] === 'veiligheidshelm' && id === 5) || (id === 9 && g.npc.items.heeft('vuurvast')))(blijf);
  // De eerste stap naar buiten kost het meest: zuur doet meteen pijn, en in de zon brand je daarna nog 4 seconden door.
  const p = g.p.pos, nuBuiten = buiten(w, p.x, p.y, p.z);
  if (!nuBuiten) langs = blijf === 9 ? 2.6 : 0.6;
  if (!vrij) g.schuil = true;   // binnen blijven: geen uitstapjes, en niet hoog willen zitten (het dak gaat eraan)
  if (vrij) { langs *= 0.2; blijf *= 0.35; }
  g.langs.push((x, h, z) => (buiten(w, x, h, z) ? langs : 0));
  g.blijf.push((x, h, z) => {
    if (buiten(w, x, h, z)) return blijf + 1;
    // Onder een dak: liever niet aan de rand, en liever met veel erboven (het dak wordt opgegeten).
    let rand = 0;
    for (const [dx, dz] of [[1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]]) if (buiten(w, x + dx, h, z + dz)) rand++;
    const dik = w.roofAt(Math.floor(x), Math.floor(z)) - h;
    return rand * 0.35 + (dik < 5 ? 1 : dik < 9 ? 0.4 : 0);
  });
  g.ver = g.ver || nuBuiten;
}

/** Ontploffingen die eraan komen: [x, y, z, straal, schade, tot (ticks)]. */
function bollen(g, lijst) {
  const p = g.p.pos, q = lijst.filter(b => H(b[0] - p.x, b[2] - p.z) < 50);
  if (!q.length) return;
  g.langs.push((x, h, z, t) => { let e = 0; for (const b of q) { if (t > b[5]) continue; const d = H(x - b[0], h + 0.9 - b[1], z - b[2]); if (d < b[3]) { const f = 1 - d / b[3]; e += b[4] * f * f * (b[5] - t < 14 ? 1 : 0.15); } } return e; });
  g.blijf.push((x, h, z) => { let e = 0; for (const b of q) { const d = H(x - b[0], h + 0.9 - b[1], z - b[2]); if (d < b[3]) { const f = 1 - d / b[3]; e += b[4] * f * f + 0.8; } } return e; });
}

/** Grond die onder je voeten verdwijnt, `per` ticks per kleur en drie kleuren. Een gekleurd blok houdt je nog tot het zover
 *  is, dus de vraag is of je er dan al overheen bent. Elk blok dat je aanraakt is weg: rennen maakt de vloer op. Dus:
 *  blijven staan tot je blok bijna weg is, en dan een blokje verder (brein.mjs, g.rest). */
function grond(g, per, dood) {
  const w = g.w, merk = w.merk, [sx, , sz] = w.size, k = g.kaart, nu = g.team.t;
  const op = (x, h, z) => merk.get((Math.floor(h - 0.05) * sz + Math.floor(z)) * sx + Math.floor(x));
  const rest = m => m[1] + (3 - m[0]) * per - nu;   // ticks tot dit blok weg is
  g.langs.push((x, h, z, t) => { const m = op(x, h, z); if (!m) return 0; const r = rest(m) - t; return r < 1 ? 40 : r < 6 ? dood * 0.35 : 0.25; });
  g.blijf.push(g.grond = (x, h, z) => { const m = op(x, h, z); return m ? dood + m[0] : 0; });
  g.duur.push((x, h, z) => {   // wat ligt er onder, en hoeveel heel blok is er rondom om door te rennen?
    const X = Math.floor(x), Y = Math.floor(h + 0.01), Z = Math.floor(z), d = k.diepte(X, Y, Z);
    let heel = 0;
    for (let a = -6; a <= 6; a += 2) for (let b = -6; b <= 6; b += 2) for (const q of [0, 1, -1]) if (k.sta(Math.floor(x + a), Y + q, Math.floor(z + b)) !== 1) { if (!op(x + a, h + q, z + b)) heel++; break; }
    return (d >= 99 ? 3 : d > 12 ? 2 : d > 4 ? 0.7 : 0) + (49 - heel) * 0.14;
  });
  g.ren = true; g.gaten = 2;
  // Ticks tot het eerste blok onder je voeten weg is.
  g.rest = p => { let e = 99; for (const a of [-0.3, 0.3]) for (const b of [-0.3, 0.3]) { const m = op(p.x + a, p.y, p.z + b); if (m) e = Math.min(e, rest(m)); } return e; };
}

/** Alles wat deze NPC nu weet van het gevaar. */
export function gevaren(npc) {
  const team = npc.team, w = team.world;
  const g = { npc, team, w, kaart: team.kaart, beeld: team.beeld, p: npc.p, TNT: 0, langs: [], blijf: [], duur: [],
    beweeg: 0, spring: 1.2, gaten: npc.kunde > 0.75 ? 3 : 2, ver: false, los: false, kort: false, zweef: false, schuil: false, hoogDak: team.hoogDak ?? (team.hoogDak = hoogDak(w)) };
  g.TNT = team.tntZombie ??= tntSoort;
  for (const [id, e] of npc.manager.active) { try { RAMP[id]?.(g, e.state); } catch (f) { if (!team.gemeld?.has(id)) { (team.gemeld ??= new Set()).add(id); team.log(`gevaar ${id}: ${f.stack}`); } } }
  if (team.vuur.n) {
    const v = team.vuur, bij = (x, h, z) => {
      const X = Math.floor(x), Y = Math.floor(h + 0.01), Z = Math.floor(z);
      return v.brandt(X, Y - 1, Z) || v.brandt(X, Y, Z) || v.brandt(X + 1, Y, Z) || v.brandt(X - 1, Y, Z) || v.brandt(X, Y, Z + 1) || v.brandt(X, Y, Z - 1) || v.brandt(X + 1, Y + 1, Z) || v.brandt(X - 1, Y + 1, Z) || v.brandt(X, Y + 1, Z + 1) || v.brandt(X, Y + 1, Z - 1);
    };
    const mild = npc.items.heeft('vuurvast') ? 0.1 : 1;
    g.langs.push((x, h, z) => (bij(x, h, z) ? 2.5 * mild : 0));
    g.blijf.push((x, h, z) => (bij(x, h, z) ? 7 * mild : 0));
  }
  // Randen: met iets dat je kan wegduwen in de buurt is de rand van een diepte een slechte plek.
  const zwaar = g.los ? 1.1 : 0.35;
  g.duur.push((x, h, z) => g.kaart.randen(Math.floor(x), Math.floor(h + 0.01), Math.floor(z)) * zwaar);
  return g;
}
const { TNTZOMBIE: tntSoort } = await import('/disasters/js/soorten/zombie.js');

/** Boven deze hoogte steek je overal bovenuit (90% van de daken is lager). */
function hoogDak(w) { const d = [...w.roof].filter(h => h > 0).sort((a, b) => a - b); return d[Math.floor(d.length * 0.9)] ?? 99; }
