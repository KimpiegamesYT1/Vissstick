// Aardbeving (Earthquake): iedereen heeft steeds iets te doen.
// - BEVINGSGOLF. Bij elke schok rolt een golf vanaf het epicentrum met 12 blok/s over de hele map, door elke verdieping
//   en elke muur. Sta je op de grond als hij langskomt, dan word je opgeworpen en krijg je 1 hartje (hoofdschok 1,5).
//   Los van de grond (springen, vallen, een ladder, water) gebeurt er niets; je hebt ±1 s om te springen.
//   Zien: opgetilde, gloeiende vloerblokken op jouw verdieping, die door muren heen schemeren (js/bevinggolf.js), en in
//   de actiebalk het aftellen en "SPRING NU!".
// - HOOFDSCHEUR. Kartelig, bij het epicentrum 5 blokken breed en 6 diep, naar de uiteinden smaller en steeds ondieper: daar
//   loop je er weer uit. Barst 1 → 2 → 3 (1,5 s) en dan weg. In de finale storten de randen in.
// - NASCHOKKEN beginnen 8-13 blokken van een levende speler, met een eigen golf en een zijscheur over zijn verdieping.
// - INSTORTINGEN bij spelers: een plafond (rode plek op de vloer, vallend gruis), de vloer of een balkon onder je, of de
//   grond zakt twee blokken weg. 2,25 s waarschuwing. Onder een vallend plafond: 2,5 hartje.
// - FINALE: drie golven achter elkaar. Tijdlijn, getallen en berichten: ./server/earthquake.js (EARTHQUAKE).
//
// Eerlijk bij vertraging: een golf is minstens 2,5 s vooraf bekend. De browser laat hem vanaf dat bericht op zijn eigen tikken
// lopen en rekent er zelf mee: komt het bericht later aan, dan komt de hele golf voor jou zoveel later. Wat je ziet raakt je.
//
// Samen met andere rampen: bij Aan de grond kun je niet springen; dan zet je je schrap door te sluipen. Bij Gravity Shift
// zweef je en doet de golf niets. Rood licht en Vissstick zegt komen nooit samen met de Aardbeving (golven.js): die
// straffen een sprong die je hier moet maken.
//
// Browser-deel: barsten (world.markeerBlok), golf, stof, schudden, actiebalk en de schade aan de eigen speler. Het schudden
// zakt weg vlak voordat een golf bij je is, zodat je de sprong goed kunt mikken.

import { MARK, leesKode } from './voeten.js';
import { EARTHQUAKE, SOORT, dichtTabel, maakServer } from './server/earthquake.js';

export { EARTHQUAKE };

export function earthquake() {
  return {
    id: 'earthquake',
    naam: 'Aardbeving',
    soort: 'primair',     // stopt vanzelf (±85 s), dus geen golf-duur nodig
    kleur: 'oranje',
    tekst: 'Spring over de golven!',
    // Zelfde teksten als de DOOD-tabel in disasters.html.
    doodsberichten: ['viel door een scheur tijdens de Aardbeving', 'werd verrast door de Aardbeving', 'werd opgeslokt door de Aardbeving'],

    server: maakServer(),

    start(ctx, s) {
      s.dicht = dichtTabel(ctx.world);
      s.gestart = false;      // is de start van de server al binnen?
      s.c = null;             // epicentrum { x, y, z }
      s.schokC = null;        // midden van de huidige beving (epicentrum of naschok)
      s.t = 0;
      s.fase = -1;            // 0 gerommel, 1 hoofdschok, 2 naschok, 3 rust, 4 finale
      s.rest = 0;             // ticks tot de huidige fase over is
      s.sinds = 0;            // tick waarop de fase begon
      s.mk = new Map();       // kolom -> { i, x, y, z, fase }: de barsten die nu staan
      s.kr = [];              // [x, y, z] van de actieve barsten, opnieuw opgebouwd als er iets veranderde
      s.krOud = false;
      s.nBreuk = 0;
      s.brokLijst = [];       // herbruikte lijst voor effecten.brokken
      s.laatsteGevaar = -1e9; // tick waarop een golf, breuk of instorting de speler raakte of dichtbij was (voor oorzaak)
      s.beeld = { golven: [], tegels: [] };   // voor effecten.beving; golven: { nr, x, y, z, t0, schade, r, pr, op, klaar }
      s.stort = [];           // aangekondigde instortingen: { nr, soort, t, cellen: [[x, y, z, landing], …] }
      s.vallend = [];         // vallende plafonds: { y, vy, cellen, veilig }
      s.los = -1e9;           // laatste tick waarop de speler los van de grond was (of schrap stond)
      s.golfRust = -1e9;      // tot deze tick raakt een volgende golf niet
      s.goed = -1e9;          // tick van de laatste ontweken golf
      s.over = Infinity;      // ticks tot de eerstvolgende golf bij de speler is
      s.geroepen = 0;         // nr van de golf waarvoor "SPRING NU!" al in beeld was
      ctx.world.blokMarkering.aan();
      ctx.lucht?.tint(EARTHQUAKE.tint, EARTHQUAKE.tintMate, 0);
      ctx.effecten?.beving?.(s.beeld);
    },

    ontvang(ctx, s, b) {
      if (!b) return;
      const fx = ctx.effecten;
      const toestand = Number.isFinite(b.nu);
      if (b.start) {
        s.gestart = true;
        s.c = s.schokC = { x: b.x, y: b.y, z: b.z };
        s.t = toestand ? b.nu : 0;
        s.fase = toestand && Number.isFinite(b.f) ? b.f : 0;
        s.rest = toestand ? b.d || 0 : b.w || 0;
        s.sinds = s.t;
        s.beeld.golven.length = s.beeld.tegels.length = s.stort.length = s.vallend.length = 0;
        s.los = s.golfRust = s.goed = s.laatsteGevaar = -1e9; s.over = Infinity; s.geroepen = 0;
        if (Number.isFinite(b.bx)) s.schokC = { x: b.bx, y: b.by, z: b.bz };
        if (Array.isArray(b.i)) for (const i of b.i) nieuweInstorting(ctx, s, i);
      } else if (Array.isArray(b.i)) nieuweInstorting(ctx, s, b.i);
      if (Array.isArray(b.g)) for (const [nr, x, y, z, w, schade] of b.g) {
        const g = { nr, x, y, z, t0: s.t + w, schade, r: 0, pr: 0, op: -1, klaar: false };
        // Was hij hier al voorbij (binnenkomen halverwege), dan telt hij niet meer.
        const p = ctx.player();
        if (w < 0 && p && -w * EARTHQUAKE.golfSnelheid >= Math.hypot(p.pos.x - x, p.pos.z - z)) g.klaar = true;
        s.beeld.golven.push(g);
      }
      if (!b.start && b.f) {
        s.fase = b.f; s.sinds = s.t; s.rest = b.d || 0;
        if (b.f !== 3) {
          s.schokC = { x: b.x, y: b.y, z: b.z };
          stoot(fx, s.schokC, b.f === 2 ? 8 : 14);
        }
        if (b.f === 4) ctx.hud?.message?.([['AARDBEVING! ', 'oranje'], ['De laatste klappen: drie golven achter elkaar!', 'geel']]);
      }
      if (Array.isArray(b.v)) stortNeer(ctx, s, b.v[0], b.v[1]);
      if (Array.isArray(b.m)) barsten(ctx, s, b.m);
    },

    tick(ctx, s) {
      if (!s.gestart) return;
      const p = ctx.player(), leeft = !!p && !p.dead;
      s.t++;
      if (s.rest > 0) s.rest--;

      golven(ctx, s, p, leeft);
      vallend(ctx, s, p, leeft);

      // Actieve barsten voor stof en de doodsoorzaak (alleen opnieuw opbouwen als er iets veranderde).
      if (s.krOud) {
        s.kr.length = 0;
        for (const b of s.mk.values()) s.kr.push([b.x, b.y, b.z]);
        s.krOud = false;
      }
      if (leeft && s.t % 2 === 0) for (const b of s.kr) {
        const dx = p.pos.x - (b[0] + 0.5), dz = p.pos.z - (b[2] + 0.5), dy = p.pos.y - b[1];
        if (dx * dx + dz * dz + dy * dy <= 16) { s.laatsteGevaar = s.t; break; }
      }
      beeld(ctx, s, leeft);
      ctx.world.blokMarkering.bijwerken();
    },

    balk(ctx, s) {
      if (!s.gestart) return null;
      const p = ctx.player(), over = s.over;
      if (p && !p.dead) {
        if (p.gravityShift) { if (over < 60) return [['GOLF! ', 'geel'], ['Je zweeft: hij raakt je niet', 'wit']]; }
        else {
          const doe = p.springenUit ? 'SLUIP' : 'SPRING';
          if (over <= 10) return [[doe + ' NU!', 'groen']];
          if (over > 25 && inGevaar(s, p)) return [['WEG HIER! ', 'rood'], ['Het stort in!', 'geel']];
          if (over <= 60) return [['GOLF! ', 'oranje'], [`${p.springenUit ? 'Sluip' : 'Spring'} over ${Math.ceil(over / 20)}`, 'geel']];
          if (s.t - s.goed < 16) return [['Ontweken!', 'groen']];
          if (over < 400) return [['AARDBEVING! ', 'oranje'], ['Er komt een golf aan...', 'wit']];
        }
      }
      if (s.fase === 0) return [['AARDBEVING! ', 'oranje'], ['De aarde trilt...', 'wit']];
      if (s.fase === 3) return [['Aardbeving ', 'oranje'], ['Even rust. Er komt nog een schok', 'grijs']];
      return [[s.fase === 2 ? 'NASCHOK! ' : 'AARDBEVING! ', 'oranje'], ['Blijf uit de buurt van de scheur!', 'wit']];
    },

    // Een val of de leegte kort na een golf, breuk of instorting komt op rekening van de Aardbeving.
    oorzaak(ctx, s, cause) {
      if (cause !== 'val' && cause !== 'void') return null;
      if (!s?.gestart) return null;
      return s.t - s.laatsteGevaar <= EARTHQUAKE.doodVenster * ctx.tps ? 'earthquake' : null;
    },

    // De barsten gaan weg; wat al weg is, blijft weg.
    stop(ctx, s) {
      const w = ctx.world;
      for (const b of s.mk.values()) w.markeerBlok(b.x, b.y, b.z, -1, MARK.barst);
      s.mk.clear();
      s.kr.length = s.stort.length = s.vallend.length = 0;
      w.blokMarkering.bijwerken();
      w.blokMarkering.uit();
      ctx.lucht?.tint(null);
      ctx.effecten?.beving?.(null);
      ctx.effecten?.sfeer?.('earthquake', null);
      s.gestart = false;
    },
  };
}

// ---------- Golven ----------

function golven(ctx, s, p, leeft) {
  const E = EARTHQUAKE, lijst = s.beeld.golven, [MX, , MZ] = ctx.world.size;
  s.over = Infinity;
  // Veilig: los van de grond (met een sprong tegen een laag plafond ook). Kun je niet springen, dan schrap door te sluipen.
  if (leeft && (!p.onGround || p.gravityShift || (p.springenUit ? p.sneaking : p.invoer?.jump))) s.los = s.t;
  let j = 0;
  for (const g of lijst) {
    g.pr = g.r;
    g.r = Math.max(0, (s.t - g.t0) * E.golfSnelheid);
    if (g.r > Math.hypot(Math.max(g.x, MX - g.x), Math.max(g.z, MZ - g.z)) + 4) continue;   // van de map af
    lijst[j++] = g;
    if (g.klaar) continue;
    if (!leeft) { if (g.r > 0) g.klaar = true; continue; }
    const dx = p.pos.x - g.x, dz = p.pos.z - g.z, d = Math.hypot(dx, dz);
    if (g.op < 0) {
      // De golf raakt je als zijn voorkant bij je is; tot die tijd aftellen.
      const over = Math.max(g.t0 - s.t, 0) + Math.max(0, d - g.r) / E.golfSnelheid;
      if (over > 0) {
        if (over < s.over) s.over = over;
        if (over <= 10 && s.geroepen !== g.nr && !p.gravityShift) {
          s.geroepen = g.nr;
          ctx.melding?.([[p.springenUit ? 'SLUIP NU!' : 'SPRING NU!', 'groen']], 0.7, 'ui_opdracht');   // gaat voor op andere teksten in de balk
        }
        continue;
      }
      g.op = s.t;
    }
    if (s.t < s.golfRust || s.los >= g.op - E.golfMarge) {
      g.klaar = true;
      if (s.t >= s.golfRust) { s.goed = s.t; s.golfRust = s.t + E.golfRust; }
    } else if (s.t >= g.op + E.golfMarge) {
      g.klaar = true;
      s.golfRust = s.t + E.golfRust;
      if (p.rampImmuun) continue;
      const l = d > 0.1 ? d : 1;
      p.damage(g.schade, 'earthquake');
      p.knockback(dx / l * E.golfUit, E.golfOp, dz / l * E.golfUit);
      s.laatsteGevaar = s.t;
      const fx = ctx.effecten;
      fx?.stofring?.(p.pos.x, p.pos.y, p.pos.z, 1.6, 8);
      if (fx) fx.schud = Math.max(fx.schud || 0, E.schudGolf);
    }
  }
  lijst.length = j;
}

// ---------- Instortingen ----------

function nieuweInstorting(ctx, s, [nr, soort, w, ...plat]) {
  const cellen = [], vast = (x, y, z) => s.dicht[ctx.world.getBlock(x, y, z)];
  for (let k = 0; k + 2 < plat.length; k += 3) {
    const x = plat[k], y = plat[k + 1], z = plat[k + 2];
    // Waar het puin terechtkomt: de eerste vloer eronder (0 = nergens, de leegte in).
    let l = y - 1;
    if (soort === SOORT.vloer && vast(x, l, z)) l--;
    while (l >= 0 && !vast(x, l, z)) l--;
    cellen.push([x, y, z, l + 1]);
  }
  s.stort.push({ nr, soort, t: s.t + w, cellen });
  zetTegels(s);
}

// De rode plek op de vloer onder een plafond of balkon dat gaat vallen.
function zetTegels(s) {
  const t = s.beeld.tegels;
  t.length = 0;
  for (const b of s.stort) if (b.soort !== SOORT.verzakking)
    for (const [x, , z, l] of b.cellen) if (l > 0) t.push({ x, y: l, z, mate: 0 });
}

const naast = (p, [x, , z], rand) => Math.abs(p.pos.x - x - 0.5) < 0.5 + rand && Math.abs(p.pos.z - z - 0.5) < 0.5 + rand;

function inGevaar(s, p) {
  for (const b of s.stort) for (const c of b.cellen)
    if (naast(p, c, EARTHQUAKE.instortRand) && p.pos.y < c[1] + 2 && p.pos.y > (b.soort === SOORT.plafond ? c[3] : c[1]) - 1.5) return true;
  return false;
}

function stortNeer(ctx, s, nr, y) {
  const k = s.stort.findIndex(b => b.nr === nr);
  if (k < 0) return;
  const b = s.stort[k], p = ctx.player(), fx = ctx.effecten, [x, , z] = b.cellen[Math.floor(b.cellen.length / 2)];
  s.stort.splice(k, 1);
  zetTegels(s);
  if (b.soort !== SOORT.verzakking) s.vallend.push({ y, vy: 0, cellen: b.cellen, veilig: !!p && p.pos.y > y + 0.5, leven: 0 });
  if (p && !p.dead && b.cellen.some(c => naast(p, c, 1.5)) && Math.abs(p.pos.y - y) < 16) s.laatsteGevaar = s.t;
  fx?.stofring?.(x + 0.5, y, z + 0.5, 2.2, 8);
  fx?.trilling?.(x + 0.5, y, z + 0.5, 22, 0.55);
  fx?.klank?.los('instorting', x + 0.5, y, z + 0.5);
}

// Het puin valt met dezelfde formule als valblokken.js; raakt het je hoofd, dan schade (één keer per instorting).
function vallend(ctx, s, p, leeft) {
  let j = 0;
  for (const v of s.vallend) {
    const van = v.y;
    v.vy = (v.vy - 0.04) * 0.98;
    v.y += v.vy;
    if (leeft && !v.veilig && p.pos.y + 1.8 > v.y && p.pos.y < van + 1) for (const c of v.cellen) {
      if (p.pos.y < c[3] - 1.5 || !naast(p, c, EARTHQUAKE.instortRand)) continue;
      p.damage(EARTHQUAKE.instortSchade, 'earthquake');
      s.laatsteGevaar = s.t;
      v.veilig = true;
      break;
    }
    if (++v.leven < 120 && v.y > -5) s.vallend[j++] = v;
  }
  s.vallend.length = j;
}

// ---------- Barsten ----------

function barsten(ctx, s, lijst) {
  const w = ctx.world, [MX, , MZ] = w.size, fx = ctx.effecten, p = ctx.player();
  for (const v of lijst) {
    const [i, kode] = leesKode(v);
    const x = i % MX, z = Math.floor(i / MX) % MZ, y = Math.floor(i / (MX * MZ));
    if (!w.inside(x, y, z)) continue;
    const kol = z * MX + x;
    if (kode === 0 || kode === 4) {
      if (s.mk.get(kol)?.i === i) s.mk.delete(kol);
      w.markeerBlok(x, y, z, -1, MARK.barst);
      if (kode === 4) {
        s.nBreuk++;
        if (s.nBreuk % 2) fx?.kruimels?.(x, y, z, EARTHQUAKE.kruimels);
        if (s.nBreuk % 8 === 0) brokkenRond(ctx, s, x, y, z);
        if (p && !p.dead && Math.hypot(p.pos.x - x - 0.5, p.pos.y - y - 0.5, p.pos.z - z - 0.5) <= 5) s.laatsteGevaar = s.t;
      }
    } else if (kode <= 3) {
      s.mk.set(kol, { i, x, y, z, fase: kode });
      w.markeerBlok(x, y, z, kode - 1, MARK.barst);
      if (kode === 1) fx?.kruimels?.(x, y, z, 2);
      else if (Math.random() < 0.3) fx?.stofwolk?.(x + 0.5, y + 0.2, z + 0.5, (Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.7);
    }
    s.krOud = true;
  }
}

// ---------- Beeld ----------

function beeld(ctx, s, leeft) {
  const E = EARTHQUAKE, fx = ctx.effecten;
  if (!fx) return;
  const nu = s.t - s.sinds, c = s.schokC;
  // Schudden: gerommel dat aanzwelt, een klap bij elke schok die in ±1,5 s wegzakt, daarna zacht. Vlak voor een golf rustig.
  if (leeft) {
    let k = s.fase === 0 ? E.schudRommel * Math.min(1, 0.4 + nu / 80)
      : s.fase === 3 ? 0
        : (s.fase === 2 ? E.schudNaschok : E.schudHoofd) * Math.max(0.4, 1 - nu / 50);
    if (s.over < 22) k = Math.min(k, 0.22);
    if (k > 0) fx.schud = Math.max(fx.schud || 0, k * (0.85 + 0.15 * Math.sin(s.t * 0.9)));
  }
  if (s.t % 5 === 0) fx.sfeer?.('earthquake', 'gruis', [0.3, 1, 0.7, 0.15, 1][s.fase] ?? 0);

  // Stof en zuilen uit de scheur; tijdens het gerommel en vlak voor een naschok stof op de plek waar de golf begint.
  if (s.t % 2 === 0 && s.kr.length) {
    const b = s.kr[Math.floor(Math.random() * s.kr.length)];
    fx.stofwolk?.(b[0] + 0.5, b[1] + 0.7, b[2] + 0.5, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6);
    if (s.t % 4 === 0 && s.fase !== 3) fx.stofzuil?.(b[0] + 0.5, b[1] + 1, b[2] + 0.5, 5);
  }
  for (const g of s.beeld.golven) {
    const wacht = g.t0 - s.t;
    if (wacht > 0 && wacht < 80) {
      if (s.t % 4 === 0) {
        const a = Math.random() * 6.2832, r = 0.5 + Math.random() * 2.4;
        fx.stofwolk?.(g.x + Math.cos(a) * r, g.y - 0.3, g.z + Math.sin(a) * r, 0, 0);
      }
      if (wacht % 20 === 0) fx.ring?.(g.x, g.y + 0.3, g.z, 7, 0.8, 0xffa030, 0.8);
    } else if (wacht === 0) { fx.ring?.(g.x, g.y + 0.5, g.z, 22, 1.2, 0xffb860, 0.8); if (s.fase === 4) stoot(fx, c, 10); }
  }
  // Gruis dat uit een plafond valt dat gaat instorten, en de rode plek eronder klopt steeds feller.
  for (const b of s.stort) {
    if (b.soort === SOORT.verzakking) continue;
    const [x, y, z, l] = b.cellen[Math.floor(Math.random() * b.cellen.length)];
    fx.decoVonk?.(x + Math.random(), y - 0.1, z + Math.random(), 0, -1, 0, 0.9, 0.13, 0xa89070, 14);
    if (s.t % 20 === 0 && l > 0) fx.stofwolk?.(x + 0.5, l, z + 0.5, 0, 0);
  }
  if (s.beeld.tegels.length) {
    const mate = 0.5 + 0.5 * Math.sin(s.t * 0.7);
    for (const t of s.beeld.tegels) t.mate = mate;
  }
}

// Begin van een schok: stofgolf over de grond en zuilen rond het midden.
function stoot(fx, c, straal) {
  if (!c) return;
  fx?.ring?.(c.x, c.y + 1.2, c.z, straal * 2, 1, 0xc8ac80, 0.6);
  fx?.stofring?.(c.x, c.y + 0.8, c.z, straal * 0.5, 16);
  for (let k = 0; k < 4; k++) fx?.stofzuil?.(c.x + (Math.random() - 0.5) * straal, c.y + 0.5, c.z + (Math.random() - 0.5) * straal, 8);
}

// Een paar brokstukken uit de blokken rond (x, y, z) (alleen beeld, nog vóór de blokwijziging).
function brokkenRond(ctx, s, x, y, z) {
  const w = ctx.world, [MX, MY, MZ] = w.size, lijst = s.brokLijst;
  lijst.length = 0;
  for (let dy = 0; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const xx = x + dx, yy = y + dy, zz = z + dz;
    if (!w.inside(xx, yy, zz)) continue;
    const b = w.blocks[(yy * MZ + zz) * MX + xx];
    if (b && !w.info[b].air) lijst.push([xx, yy, zz, 0]);
  }
  if (lijst.length) ctx.effecten?.brokken?.(x + 0.5, y + 0.5, z + 0.5, 2.5, lijst, 0);
}
