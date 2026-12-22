// Zombie-apocalyps (#14), zoals bij Hypixel: "Zombies spawn and chase players, breaking blocks in their way. Players who die
// during this disaster become zombies themselves." Zie docs/disasters/plan-zombies.md.
// - Ritme: een startgroep, daarna elke `golfTussen` s een nieuwe golf die telkens iets groter is, tot het plafond `max`.
//   Een deel van elke golf verschijnt verspreid over de kaart, de rest op `spawnAfstand` blokken van een speler (om de
//   beurt gekozen), steeds op een plek om te staan.
// - Typen: gewone zombie, baby (klein, snel, slaat vaker), chicken jockey (snel, springt hoger), vuur (steekt je 5 s aan
//   en steekt blokken in brand), knockback (hardere duw ook omhoog), TNT (knippert rood met een lont van 1 s als je dichtbij
//   komt of meteen bij een dodelijke klap, en knalt dan met straal 4; andere TNT in de buurt ontploft mee), speler (een
//   gestorven speler, sterker dan een gewone zombie) en de zeer zeldzame reus (3×3 muren slopen, slag raakt iedereen).
//   Het type zit in het positiebericht (bit 7 = TNT-lont brandt); de modellen staan in js/soorten/zombie.js (de kip van de
//   jockey is een eigen model).
// - Beweging: padvinden met één gedeeld stroomveld (js/zombieveld.js): Dijkstra vanaf alle spelers tegelijk, gespreid over
//   meerdere ticks, met opstappen (1 blok), vallen (tot 3) en slopen als dure stap. Elke zombie kiest bij elke nieuwe cel de
//   beste buurcel uit dat veld (zo loopt hij naar de dichtstbijzijnde speler). Dichtbij (< `nabij` blokken, op gelijke
//   hoogte) lopen ze rechtstreeks op hun doel af (de dichtstbijzijnde speler, elke 4 ticks opnieuw gekozen); zonder veld ook.
//   Een stap omhoog is een echte sprong (zwaartekracht, ook bij een rand). Staat er een muur in het pad dan slopen ze hem:
//   één blok tegelijk per zombie (de reus 3×3), elk blok duurt `sloopTijd` ticks (per type korter). Voltooide blokken worden
//   verzameld en elke `sloopRaster` ticks in één change gezet. Geslagen zombies jagen eerst een tijdje op hun aanvaller.
// - Klap: de zombie licht ~0,4 s rood op, vliegt terug en is even verdoofd; na `hp` klappen valt hij om (~0,6 s, rood) en
//   verdwijnt dan in een rookwolkje. Een TNT-zombie knalt meteen bij zijn dood.
// - Botsing: een doos van 0,6 x 1,95 op een blokrooster (solide = niet lucht, niet vloeibaar, geen plant); zwaartekracht
//   zoals de speler. De doos schaalt mee met het type (baby, reus). Zombies duwen elkaar licht uit elkaar (O(n²) maar n <= max).
// - Speler: raakt een zombie je dan schade (`schade`, doodsoorzaak 'zombies') en een zetje; per zombie `wacht` ticks pauze.
//   Een vuurzombie steekt je ook aan, een knockback-zombie duwt harder. Wie tijdens de ramp sterft, wordt zelf een zombie.
//
// Wat draait waar (plan-rampen-server.md):
// - Server-deel (./server/zombies.js, zonder Three.js): golven, spawnen, het stroomveld, lopen, springen, slopen (blokken via
//   sctx.change), kijkrichting, klappen en omvallen, en welke zombie welke speler raakt. Berichten: zie dat bestand.
// - Browser-deel (hier): tekent de zombies uit de positieberichten (10× per seconde), `VERTRAGING` ticks in het verleden
//   tussen twee berichten in; rood bij een klap, omvallen en het rookwolkje; kruimels bij slopen; de golfmelding en de balk.
//   Slaan: ctx.slaan merkt welke zombie je raakt en stuurt { sla: nr } naar de server (die controleert de afstand).
//   Raakt een zombie jou ({ raak, wie }), dan rekent deze browser de schade en het zetje voor de eigen speler.
// - Het beeld: ctx.wezens.zet('zombies', k) met het kudde-object k (vooraf gemaakt); de chicken jockeys zitten als
//   tweede kudde ('zombies-rijders') bovenop hun kip. Soorten uit js/soorten/zombie.js.
// - Geen allocaties in het gewone pad van tick: typed arrays (behalve het decoderen van een bericht).
// - Wie doodgaat wordt zelf een zombie: het server-deel ziet een speler uit de lijst van levenden verdwijnen en maakt op
//   zijn laatste plek een zombie van het type 'speler'.

import { ZOMBIE, SPELERZOMBIE, VUURZOMBIE, KNOCKBACKZOMBIE, TNTZOMBIE, KIP } from '../soorten/zombie.js';
import { straalBox } from '../slaan.js';
import { explosieSpeler, explosieBeeld } from '../explosie.js';
import { ZOMBIES, TYPEN, TYPE, PAK, maakServer } from './server/zombies.js';

export { ZOMBIES };

const S = ZOMBIES;
const VERTRAGING = 2;    // ticks (100 ms) achter de server tekenen: dan liggen er bijna altijd twee berichten om tussen te zitten
const SNAPS = 6;         // bewaarde positieberichten
const TWEEPI = 6.2832;
const KIP_RUG = 0.72;    // hoogte waarop de kleine ruiter op de kip zit (blokken)
// Welk model bij welk type hoort (de volgorde is TYPE in het server-deel). Baby en reus zijn de gewone zombie op schaal.
const SOORT_VAN_TYPE = [ZOMBIE, ZOMBIE, KIP, VUURZOMBIE, KNOCKBACKZOMBIE, TNTZOMBIE, SPELERZOMBIE, ZOMBIE];

export function zombies() {
  return {
    id: 'zombies',
    naam: 'Zombie-apocalyps',
    soort: 'primair',
    kleur: 'groen',
    tekst: 'Zombies komen eraan!',

    server: maakServer(),

    start(ctx, s) {
      const n = S.max;
      s.k = {
        n: 0, soort: new Uint8Array(n).fill(ZOMBIE),
        x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n),
        px: new Float32Array(n), py: new Float32Array(n), pz: new Float32Array(n),
        hoek: new Float32Array(n), schaal: new Float32Array(n).fill(1), fase: new Float32Array(n), tempo: new Float32Array(n),
        rood: new Float32Array(n), rol: new Float32Array(n),
      };
      // De kleine ruiter op een chicken jockey zit als tweede wezen op dezelfde plek (de kip is het hoofdwezen).
      s.k2 = {
        n: 0, soort: new Uint8Array(n).fill(ZOMBIE),
        x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n),
        px: new Float32Array(n), py: new Float32Array(n), pz: new Float32Array(n),
        hoek: new Float32Array(n), schaal: new Float32Array(n).fill(0.55), fase: new Float32Array(n), tempo: new Float32Array(n),
        rood: new Float32Array(n), rol: new Float32Array(n),
      };
      s.rvorige = new Float32Array(n * 3);      // vorige plek van de ruiter (voor vloeiend tekenen)
      s.rvorigeKlaar = new Uint8Array(n);
      s.slotNr = new Uint8Array(n);             // nummer van de zombie in elk kudde-vak
      s.dood = new Uint8Array(n);               // ligt de zombie in dat vak (voor slaan)
      // Ontvangen positieberichten (ring): tick van de server, aantal, de bytes.
      s.snaps = Array.from({ length: SNAPS }, () => ({ t: -1, n: 0, data: new Uint8Array(n * PAK.bytes) }));
      s.snapNu = 0;
      s.lokaal = 0;                             // ticks van dit browser-deel
      s.verschil = null;                        // geschatte servertick - lokaal
      s.idxA = new Int16Array(256).fill(-1);    // nummer -> index in het vorige bericht (tijdens tekenen)
      // Per zombienummer (0..255): wat er vorige tick getekend is, en beeld dat hier loopt.
      s.lx = new Float32Array(256); s.ly = new Float32Array(256); s.lz = new Float32Array(256);
      s.zicht = new Uint8Array(256); s.zichtNu = new Uint8Array(256);
      s.wasDood = new Uint8Array(256);
      s.rolT = new Uint8Array(256);
      s.flits = new Uint8Array(256);
      s.fase = new Float32Array(256);
      s.vorige = new Uint8Array(n); s.nVorige = 0;
      s.levend = 0;
      s.geslagen = -1;
      ctx.wezens?.zet?.('zombies', s.k);
      ctx.wezens?.zet?.('zombies-rijders', s.k2);
      // Slaan: het dichtstbijzijnde zombielijf in de kijkrichting (zoals je het ziet); de server beslist.
      ctx.slaan?.registreer('zombies', {
        raak(ox, oy, oz, dx, dy, dz) {
          const k = s.k;
          let beste = Infinity; s.geslagen = -1;
          for (let j = 0; j < k.n; j++) {
            if (s.dood[j]) continue;
            const sc = k.schaal[j], h = S.hoog * sc;
            const a = straalBox(ox, oy, oz, dx, dy, dz, k.x[j], k.y[j] + h / 2, k.z[j], 0.4 * sc, h / 2, 0.4 * sc);
            if (a < beste) { beste = a; s.geslagen = s.slotNr[j]; }
          }
          return beste;
        },
        geraakt(c) { if (s.geslagen >= 0) c.naarServer('zombies', { sla: s.geslagen }); },
      });
    },

    ontvang(ctx, s, m) {
      if (!s.k) return;
      if (typeof m.p === 'string' && Number.isFinite(m.t)) ontvangPosities(s, m.p, m.t);
      if (Number.isInteger(m.klap) && m.klap >= 0 && m.klap < 256) {
        s.flits[m.klap] = S.flits;
        ctx.effecten?.klank?.los('klap', s.lx[m.klap], s.ly[m.klap] + 1, s.lz[m.klap]);
      }
      if (Number.isFinite(m.golf)) {
        const p = ctx.player();
        if (p && !p.dead) ctx.melding([['ZOMBIES! ', 'rood'], ['Een nieuwe golf komt eraan', 'wit']], 2);
      }
      if (Array.isArray(m.kr)) {
        const fx = ctx.effecten;
        if (fx?.kruimels) for (let j = 0; j + 2 < m.kr.length; j += 3) fx.kruimels(m.kr[j], m.kr[j + 1], m.kr[j + 2], 5);
      }
      if (m.vuur) ctx.vuur?.zetAlles?.(m.vuur);   // voor wie later binnenkomt: brandende blokken van vuurzombies
      // Een zombie slaat iemand: alleen de eigen speler krijgt schade en een zetje (weg van de zombie).
      if (m.raak !== undefined && String(m.wie) === String(ctx.ikId?.() ?? 'jij')) {
        const p = ctx.player();
        if (p && !p.dead) {
          const schade = Number.isFinite(m.schade) ? m.schade : S.schade;
          const duw = Number.isFinite(m.duw) ? m.duw : S.duw;
          const omhoog = Number.isFinite(m.duwOmhoog) ? m.duwOmhoog : S.duwOmhoog;
          const taken = p.damage(schade, 'zombies');
          if (taken > 0) {
            const dx = p.pos.x - m.x, dz = p.pos.z - m.z, d = Math.hypot(dx, dz) || 1;
            p.knockback(dx / d * duw, omhoog, dz / d * duw);
          }
          if (m.brand > 0 && !p.dead) p.ontsteek(m.brand, 'zombies');   // vuurzombie: je staat in brand
        }
      }
      // TNT-zombie: de server heeft de blokken al weggehaald; hier de knal en de eigen schade.
      if (Array.isArray(m.knal)) {
        for (let j = 0; j + 3 < m.knal.length; j += 4) {
          const x = m.knal[j], y = m.knal[j + 1], z = m.knal[j + 2], r = m.knal[j + 3];
          explosieSpeler(ctx, x, y, z, { straal: r, schade: S.tntSchade, kracht: S.tntKracht, oorzaak: 'zombies' });
          explosieBeeld(ctx, x, y, z, r, false);
        }
      }
    },

    tick(ctx, s) {
      s.lokaal++;
      teken(ctx, s);
    },

    balk(ctx, s) {
      if (!s?.k) return null;
      return [['ZOMBIES! ', 'rood'], [s.levend + ' zombie' + (s.levend === 1 ? '' : 's'), 'wit'], [' · sla ze weg', 'grijs']];
    },

    stop(ctx, s) {
      ctx.wezens?.zet?.('zombies', null);
      ctx.wezens?.zet?.('zombies-rijders', null);
      ctx.slaan?.weg('zombies');
      if (s.k) s.k.n = 0;
      if (s.k2) s.k2.n = 0;
    },
  };
}

// Een positiebericht in de ring zetten, en de klok bijstellen (welke servertick is het nu hier?).
function ontvangPosities(s, p, t) {
  const bin = atob(p);
  const snap = s.snaps[s.snapNu]; s.snapNu = (s.snapNu + 1) % SNAPS;
  const len = Math.min(bin.length, snap.data.length);
  for (let i = 0; i < len; i++) snap.data[i] = bin.charCodeAt(i);
  snap.n = Math.floor(len / PAK.bytes); snap.t = t;
  const v = t - s.lokaal;
  if (s.verschil === null || Math.abs(v - s.verschil) > 20) s.verschil = v;   // eerste bericht, of de server liep ver weg
  else s.verschil += (v - s.verschil) * 0.1;
}

const u16 = (b, o) => b[o] | (b[o + 1] << 8);

// De zombies op het moment `VERTRAGING` ticks geleden, tussen de twee berichten eromheen in.
function teken(ctx, s) {
  const k = s.k, k2 = s.k2;
  k2.n = 0;
  if (s.verschil === null) { k.n = 0; return; }
  const nu = s.lokaal + s.verschil - VERTRAGING;
  let A = null, B = null;
  for (const sn of s.snaps) {
    if (sn.t < 0) continue;
    if (sn.t <= nu) { if (!A || sn.t > A.t) A = sn; }
    else if (!B || sn.t < B.t) B = sn;
  }
  if (!A && !B) { k.n = 0; return; }
  if (!B) B = A;                     // geen nieuwer bericht: stilstaan op het laatste
  if (!A) A = B;                     // nog niets ouders: het oudste
  const f = A === B ? 1 : Math.min(1, Math.max(0, (nu - A.t) / (B.t - A.t)));

  const idxA = s.idxA, da = A.data, db = B.data, sc = PAK.schaal, yo = PAK.yOnder;
  for (let j = 0; j < A.n; j++) idxA[da[j * PAK.bytes]] = j;
  let n = 0, levend = 0;
  for (let j = 0; j < B.n && n < S.max; j++) {
    const o = j * PAK.bytes, nr = db[o], tb = db[o + 7], type = tb & PAK.typeMask, lont = (tb & PAK.lont) !== 0, vl = db[o + 8];
    let x = u16(db, o + 1) / sc, y = u16(db, o + 3) / sc - yo, z = u16(db, o + 5) / sc, h = (vl & 63) / 64 * TWEEPI;
    const ia = idxA[nr];
    if (ia >= 0 && f < 1) {
      const oa = ia * PAK.bytes;
      const ax = u16(da, oa + 1) / sc, ay = u16(da, oa + 3) / sc - yo, az = u16(da, oa + 5) / sc, ah = (da[oa + 8] & 63) / 64 * TWEEPI;
      x = ax + (x - ax) * f; y = ay + (y - ay) * f; z = az + (z - az) * f;
      let dh = h - ah; dh -= Math.round(dh / TWEEPI) * TWEEPI;
      h = ah + dh * f;
    }
    const dood = (vl & 128) !== 0;
    if (!s.zicht[nr]) {   // nieuw in beeld
      s.fase[nr] = Math.random() * TWEEPI; s.rolT[nr] = 0; s.wasDood[nr] = 0; s.flits[nr] = 0;
    }
    // Rood oplichten en omvallen (de richting volgt het nummer: iedereen ziet hem dezelfde kant op vallen).
    let rol = 0, rood;
    if (dood) {
      const t = Math.min(1, s.rolT[nr] / S.omval);
      if (s.rolT[nr] < 255) s.rolT[nr]++;
      rol = (nr & 1 ? 1 : -1) * 1.5708 * t * t * (3 - 2 * t);
      rood = 1;
      s.wasDood[nr] = 1;
    } else {
      rood = s.flits[nr] / S.flits;
      if (s.flits[nr] > 0) s.flits[nr]--;
      if (lont) rood = Math.max(rood, 0.25 + 0.5 * (((s.lokaal + nr) >> 1) & 1));   // TNT-lont knippert rood
      levend++;
    }
    y += rol !== 0 ? Math.abs(Math.sin(rol)) * 0.5 : 0;   // liggend: niet in de grond
    k.px[n] = s.zicht[nr] ? s.lx[nr] : x; k.py[n] = s.zicht[nr] ? s.ly[nr] : y; k.pz[n] = s.zicht[nr] ? s.lz[nr] : z;
    k.x[n] = x; k.y[n] = y; k.z[n] = z;
    const t = TYPEN[type] || TYPEN[0];
    k.hoek[n] = h; k.fase[n] = s.fase[nr]; k.tempo[n] = !dood && (vl & 64) ? S.loopTempo : 0;
    k.rood[n] = rood; k.rol[n] = rol; k.soort[n] = SOORT_VAN_TYPE[type] || ZOMBIE; k.schaal[n] = t.schaal;
    s.slotNr[n] = nr; s.dood[n] = dood ? 1 : 0;
    s.lx[nr] = x; s.ly[nr] = y; s.lz[nr] = z;
    s.zichtNu[nr] = 1;
    n++;
    // Chicken jockey: de kip is het hoofdwezen, de kleine zombie zit erbovenop.
    if (type === TYPE.jockey && k2.n < S.max) {
      const r = k2, rn = r.n++;
      const o3 = rn * 3, ry = y + KIP_RUG;
      r.px[rn] = s.rvorigeKlaar[rn] ? s.rvorige[o3] : x;
      r.py[rn] = s.rvorigeKlaar[rn] ? s.rvorige[o3 + 1] : ry;
      r.pz[rn] = s.rvorigeKlaar[rn] ? s.rvorige[o3 + 2] : z;
      r.x[rn] = x; r.y[rn] = ry; r.z[rn] = z;
      r.hoek[rn] = h; r.schaal[rn] = 0.55; r.fase[rn] = s.fase[nr] + 0.5;
      r.tempo[rn] = !dood && (vl & 64) ? S.loopTempo : 0;
      r.rood[rn] = rood; r.rol[rn] = rol;
      s.rvorige[o3] = x; s.rvorige[o3 + 1] = ry; s.rvorige[o3 + 2] = z; s.rvorigeKlaar[rn] = 1;
    }
  }
  for (let j = 0; j < A.n; j++) idxA[da[j * PAK.bytes]] = -1;
  k.n = n;
  s.levend = levend;

  // Wie vorige tick nog getekend werd en nu niet meer: weg. Lag hij (dood), dan een rookwolkje.
  const fx = ctx.effecten;
  for (let j = 0; j < s.nVorige; j++) {
    const nr = s.vorige[j];
    if (s.zichtNu[nr]) continue;
    if (s.wasDood[nr]) { fx?.stofwolk?.(s.lx[nr], s.ly[nr] + 0.5, s.lz[nr], 0, 0); fx?.stofwolk?.(s.lx[nr], s.ly[nr] + 0.9, s.lz[nr], 0, 0); }
    s.zicht[nr] = 0;
  }
  for (let j = 0; j < n; j++) { const nr = s.slotNr[j]; s.zicht[nr] = 1; s.zichtNu[nr] = 0; s.vorige[j] = nr; }
  s.nVorige = n;
}
