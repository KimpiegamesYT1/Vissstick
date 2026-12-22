// Laserveger: aan de rand van de map komen twee zuilen omhoog en daartussen veegt een laserbalk over de hele map.
// - LAGE BALK (rood, massieve balk met een gevuld veld tot op de grond, pijlen omhoog): SPRINGEN.
// - HOGE BALK (blauw, dubbele onderbroken balk met een gevuld veld erboven, pijlen omlaag): BUKKEN (sluiptoets, op een telefoon de
//   ruit in het kruis). Vorm, hoogte, pijlen en tekst zeggen hetzelfde als de kleur.
// - Muren helpen niet: hij gaat er dwars doorheen en je ziet hem er ook doorheen aankomen. Raak = 2 hartjes en een zetje.
// - Eén, twee of (later, en altijd in de eindfase) drie balken achter elkaar, dus steeds wisselen tussen springen en bukken.
//
// Elke verdieping doet mee: de zuilen richten op elke vloer waar iemand staat. JOUW balk loopt altijd op de hoogte van de vloer waar
// jij op staat (een rechte lijn, fel, ook door muren), die van de anderen zie je vaag en raken je niet. Zo heeft iedereen iets te
// doen, van kelder tot dak, en hoef je maar naar één balk te kijken. Weglopen naar een andere verdieping helpt niet.
//
// Trefhoogte: staand 1,8 en sluipend 1,5 (LASER.staand/sluipend). Alleen voor deze ramp: de botsing van de speler blijft 1,8.
// Een gewone sprong (1,25) gaat ruim over de lage balk (0,45). Onder een laag plafond kan dat niet: daar zakt jouw balk tot
// vlak boven de vloer en is van de grond komen (of tegen het plafond springen) genoeg. Op een ladder, in water, zwevend of
// in een val raakt hij je niet.
//
// Eerlijk bij vertraging, zoals de Aardbeving: een veeg is minstens 4 s vooraf bekend en loopt vanaf dat bericht op de eigen
// tikken van de browser, die er zelf mee rekent. Komt het bericht later, dan komt de hele veeg voor jou later.
//
// Verschil met de golf van de Aardbeving: een rechte lijn van één kant, twee soorten in wisselende reeksen, geen scheuren of
// instortingen. Nooit samen (golven.js), net als met Aan de grond, Gravity Shift, Rood licht en Vissstick zegt.
// Getallen, vegen en het snijden in muren: ./server/laserveger.js (LASER). Beeld: js/laserbeeld.js.

import { LASER, BALK, maakServer } from './server/laserveger.js';

export { LASER };

export function laserveger() {
  return {
    id: 'laserveger',
    naam: 'Laserveger',
    soort: 'primair',
    kleur: 'rood',
    tekst: 'Laag: spring! Hoog: buk!',
    // Zelfde teksten als de DOOD-tabel in disasters.html.
    doodsberichten: ['sprong te laat voor de Laserveger', 'vergat te bukken voor de Laserveger', 'werd in tweeën gesneden door de Laserveger'],

    server: maakServer(),

    start(ctx, s) {
      s.gestart = false; s.t = 0;
      s.balken = [];          // { nr, i, as, kant, soort, t0, snel, lo, hi, op, klaar }
      s.over = Infinity;      // ticks tot de eerstvolgende balk bij jou is
      s.volgende = null;      // die balk
      s.vloer = null;         // de vloer waar je op staat (of voor het laatst stond)
      s.ruimte = 1.25;        // zo hoog kun je hier springen
      s.goedOp = [-1e9, -1e9];   // laatste tick waarop je goed stond voor een lage en een hoge balk
      s.rust = s.goed = s.raak = -1e9;
      s.geroepen = '';
      s.vorigePos = null;
      s.beeld = { gebied: null, balken: [], lagen: [], eigen: 0, laag: LASER.laag, zichtbaar: false };
      ctx.effecten?.laser?.(s.beeld);
    },

    ontvang(ctx, s, b) {
      if (!b) return;
      if (Array.isArray(b.g)) {
        s.gestart = true; s.beeld.gebied = b.g;
        s.balken.length = 0;
      }
      if (Array.isArray(b.l)) s.beeld.lagen = b.l;
      if (b.f && !b.start) ctx.hud?.message?.([['LASERVEGER! ', 'rood'], ['Sneller, en steeds drie balken!', 'geel']]);
      if (Array.isArray(b.v) && s.gestart) veeg(ctx, s, b.v);
    },

    tick(ctx, s) {
      if (!s.gestart) return;
      s.t++;
      const p = ctx.player(), leeft = !!p && !p.dead;
      if (leeft) stand(s, p); else s.vloer = null;
      balken(ctx, s, p, leeft);
      beeld(ctx, s, p, leeft);
    },

    balk(ctx, s) {
      if (!s.gestart) return null;
      const p = ctx.player(), n = s.volgende;
      if (!p || p.dead || !n) return [['LASERVEGER ', 'rood'], ['De zuilen laden op...', 'grijs']];
      if (vrij(p)) return s.over < 60 ? [['LASER! ', 'geel'], ['Hier raakt hij je niet', 'wit']] : [['LASERVEGER ', 'rood']];
      const [teken, doe, kleur] = wat(n.soort, p);
      if (s.over <= LASER.roep) return [[`${teken} ${doe} NU!`, 'groen']];
      if (s.over <= 70) return [[`${teken} ${n.soort === BALK.laag ? 'LAGE' : 'HOGE'} BALK `, kleur], [`${doe} over ${Math.ceil(s.over / 20)}`, 'geel']];
      if (s.t - s.goed < 16) return [['Ontweken!', 'groen']];
      return [[`${richting(n, p)[0]} `, 'geel'], [reeks(s, p), kleur], [` over ${Math.ceil(s.over / 20)} s`, 'wit']];
    },

    // Een val of de leegte kort na een treffer komt op rekening van de Laserveger.
    oorzaak(ctx, s, cause) {
      if (cause !== 'val' && cause !== 'void') return null;
      return s?.gestart && s.t - s.raak <= LASER.doodVenster * ctx.tps ? 'laserveger' : null;
    },

    stop(ctx, s) {
      ctx.effecten?.laser?.(null);
      s.gestart = false; s.balken.length = 0;
    },
  };
}

// Wat je moet doen, als [teken, woord, HUD-kleur]. Kun je niet springen (Aan de grond, alleen in de oefenmodus samen), dan helpt
// bukken ook tegen de lage balk.
const wat = (soort, p) => (soort === BALK.laag && !p?.springenUit ? ['▲', 'SPRING', 'rood'] : ['▼', 'BUK', soort === BALK.laag ? 'rood' : 'blauw']);
const reeks = (s, p) => s.balken.filter(b => !b.klaar).slice(0, 3).map(b => wat(b.soort, p).slice(0, 2).join(' ')).join(' · ');

// Op een ladder, in water, zwevend of in een boot raakt geen balk je.
const vrij = p => p.gravityShift || p.inLiquid || p.onLadder || !!p.items?.inBoot;

// Waar komt deze balk vandaan, gezien vanuit je kijkrichting? [pijl, woorden]
function richting(b, p) {
  const dx = b.as ? 0 : -b.kant, dz = b.as ? -b.kant : 0, yaw = p.invoer?.yaw || 0;
  const voor = -Math.sin(yaw) * dx - Math.cos(yaw) * dz, rechts = Math.cos(yaw) * dx - Math.sin(yaw) * dz;
  return Math.abs(voor) >= Math.abs(rechts) ? (voor > 0 ? ['↑', 'van voren'] : ['↓', 'van achteren']) : rechts > 0 ? ['→', 'van rechts'] : ['←', 'van links'];
}

function veeg(ctx, s, [nr, as, kant, w, snel, tussen, soorten]) {
  if (!Array.isArray(soorten) || s.balken.some(b => b.nr === nr)) return;
  const g = s.beeld.gebied, lo = g[as ? 1 : 0] - LASER.aanloop, hi = g[as ? 3 : 2] + LASER.aanloop, p = ctx.player();
  soorten.forEach((soort, i) => {
    const b = { nr, i, as, kant, soort, t0: s.t + w + i * tussen, snel, lo, hi, op: -1, klaar: false, plek: 0, vorig: 0, sinds: s.t + Math.min(0, w - LASER.waarschuwing) };
    b.plek = b.vorig = plek(b, s.t);
    // Was hij hier al voorbij (binnenkomen halverwege), dan telt hij niet meer.
    if (p && s.t > b.t0 && (as ? p.pos.z : p.pos.x) * kant <= b.plek * kant) b.klaar = true;
    s.balken.push(b);
  });
  if (p && !p.dead && w > 20) {
    const b = s.balken.find(q => q.nr === nr);
    ctx.hud?.title?.(soorten.flatMap((k, i) => { const [teken, doe, kleur] = wat(k, p); return [...(i ? [[' · ', 'wit']] : []), [`${teken} ${doe}`, kleur]]; }),
      `De laser komt ${richting(b, p)[1]}`, { fadeIn: 0.15, stay: 1.5, fadeOut: 0.4 });
  }
}

const plek = (b, t) => { const af = Math.max(0, t - b.t0) * b.snel; return b.kant > 0 ? b.lo + af : b.hi - af; };

// Hoe sta je nu, en zou een lage of hoge balk je zo raken?
function stand(s, p) {
  const L = LASER, y = p.pos.y;
  if (p.onGround || s.vloer === null || vrij(p)) {
    s.vloer = y;
    // Echte ruimte boven je hoofd (met dezelfde botsing als een sprong), om de 2 ticks.
    if (s.t % 2 === 0) s.ruimte = p.sweep(p.aabb(), 0, 1.25, 0).dy;
  }
  const valt = y < s.vloer - 0.6;            // van een rand gestapt: geen vloer, dus geen balk
  const voet = y - s.vloer, hoofd = voet + (p.sneaking ? L.sluipend : L.staand), half = L.dik / 2;
  s.krap = s.ruimte < L.ruim;
  const over = s.krap ? !p.onGround || !!p.invoer?.jump : voet > L.laag + half;
  if (valt || vrij(p) || over || (p.springenUit && p.sneaking)) s.goedOp[BALK.laag] = s.t;
  if (valt || vrij(p) || hoofd < L.hoog - half || voet > L.hoog + half) s.goedOp[BALK.hoog] = s.t;
}

function balken(ctx, s, p, leeft) {
  const L = LASER, vorige = s.vorigePos;
  s.over = Infinity; s.volgende = null;
  // Verplaatst zonder te lopen (parel, respawn): balken die je zo oversloeg raken je niet.
  const sprong = leeft && vorige && Math.hypot(p.pos.x - vorige.x, p.pos.z - vorige.z) > 2.5;
  // Hoe hard je zelf loopt (glad): wie met de balk mee rent krijgt hem later, en het teken dus ook.
  const loop = s.loop ||= { x: 0, z: 0 };
  loop.x += ((leeft && vorige && !sprong ? p.pos.x - vorige.x : 0) - loop.x) * 0.4;
  loop.z += ((leeft && vorige && !sprong ? p.pos.z - vorige.z : 0) - loop.z) * 0.4;
  s.vorigePos = leeft ? { x: p.pos.x, z: p.pos.z } : null;
  let j = 0;
  for (const b of s.balken) {
    b.vorig = b.plek; b.plek = plek(b, s.t);
    if (b.kant > 0 ? b.plek > b.hi : b.plek < b.lo) continue;   // van de map af
    s.balken[j++] = b;
    if (b.klaar || !leeft) continue;
    if (b.op < 0) {
      const wacht = Math.max(b.t0 - s.t, 0), ver = ((b.as ? p.pos.z : p.pos.x) - b.plek) * b.kant;
      const over = wacht + ver / (wacht || ver <= 0 ? b.snel : Math.max(0.12, b.snel - (b.as ? loop.z : loop.x) * b.kant));
      if (sprong && over <= 0) { b.klaar = true; continue; }
      if (over > 0) {
        if (over < s.over) { s.over = over; s.volgende = b; }
        continue;
      }
      b.op = s.t;
    }
    if (s.t < s.rust || s.goedOp[b.soort] >= b.op - L.marge) {
      b.klaar = true;
      if (s.t >= s.rust) { s.goed = s.t; vonken(ctx, p, b, s, 5); }
    } else if (s.t >= b.op + L.marge) {
      b.klaar = true; s.rust = s.t + L.rust;
      if (p.rampImmuun) continue;
      p.damage(L.schade, 'laserveger');
      p.knockback(b.as ? 0 : b.kant * L.duwUit, L.duwOp, b.as ? b.kant * L.duwUit : 0);
      s.raak = s.t;
      ctx.effecten?.klank?.los('schok', p.pos.x, p.pos.y + 1, p.pos.z);
      vonken(ctx, p, b, s, 16);
      ctx.melding?.([[b.soort === BALK.laag ? 'Geraakt! Laag = springen' : 'Geraakt! Hoog = bukken', 'rood']], 1.2, null);
    } else if (!s.volgende) { s.over = 0; s.volgende = b; }   // hij is nu bij je: de tekst blijft staan
  }
  s.balken.length = j;
  const n = s.volgende;
  if (n && s.over <= L.roep && s.geroepen !== `${n.nr}.${n.i}` && !vrij(p)) {
    s.geroepen = `${n.nr}.${n.i}`;
    const [teken, doe] = wat(n.soort, p);
    ctx.melding?.([[`${teken} ${doe} NU!`, 'groen']], 0.7, 'ui_opdracht');   // gaat voor op andere teksten in de balk
  }
}

function vonken(ctx, p, b, s, n) {
  const kleur = b.soort === BALK.laag ? 0xff5a3a : 0x5ab4ff, y = (s.vloer ?? p.pos.y) + (b.soort === BALK.laag ? s.beeld.laag : LASER.hoog);
  for (let k = 0; k < n; k++) ctx.effecten?.decoVonk?.(p.pos.x + (Math.random() - 0.5) * 1.4, y, p.pos.z + (Math.random() - 0.5) * 1.4,
    (b.as ? Math.random() - 0.5 : b.kant * 2) * 2, 1 + Math.random() * 2, (b.as ? b.kant * 2 : Math.random() - 0.5) * 2, 0.5, 0.1, kleur, 9);
}

// ---------- Beeld ----------

function beeld(ctx, s, p, leeft) {
  const d = s.beeld, fx = ctx.effecten;
  d.zichtbaar = leeft;
  if (leeft) {
    d.eigen += (s.vloer - d.eigen) * (Math.abs(s.vloer - d.eigen) > 4 ? 1 : 0.35);   // een trede op: de balk schuift mee
    const laag = s.krap ? Math.max(0.07, Math.min(LASER.laag, s.ruimte - 0.15)) : LASER.laag;
    d.laag += (laag - d.laag) * 0.35;
  }
  // Per balk: waar hij is (vorige en nieuwe tick) en hoe ver het opladen is (0..1; 1 = hij veegt).
  let n = 0;
  for (const b of s.balken) {
    const o = d.balken[n++] ||= {};
    o.as = b.as; o.kant = b.kant; o.soort = b.soort; // Balken die nog moeten vertrekken wachten achter elkaar en schuiven aan.
    const rij = -b.kant * b.i * 2.4 * Math.max(0, Math.min(1, (b.t0 - s.t) / 30));
    o.van = b.vorig + rij; o.naar = b.plek + rij;
    o.op = Math.max(0, Math.min(1, (s.t - b.sinds) / LASER.waarschuwing)); o.veegt = s.t >= b.t0;
    // Waar jouw balk door een muur bij je in de buurt gaat, spatten vonken.
    if (!leeft || !fx?.decoVonk || !o.veegt || b.klaar || Math.abs((b.as ? p.pos.z : p.pos.x) - b.plek) > 26) continue;
    const y = d.eigen + (b.soort === BALK.laag ? d.laag : LASER.hoog), w = ctx.world;
    for (let k = 0; k < 5; k++) {
      const q = (b.as ? p.pos.x : p.pos.z) + (Math.random() - 0.5) * 24, x = b.as ? q : b.plek, z = b.as ? b.plek : q, blok = w.info[w.getBlock(Math.floor(x), Math.floor(y), Math.floor(z))];
      if (!blok || blok.air || !blok.material?.vast) continue;
      fx.decoVonk(x, y, z, b.as ? (Math.random() - 0.5) * 3 : -b.kant * 3, 1 + Math.random() * 2, b.as ? -b.kant * 3 : (Math.random() - 0.5) * 3, 0.45, 0.09, b.soort === BALK.laag ? 0xffa050 : 0xa0d8ff, 10);
    }
  }
  d.balken.length = n;
}
