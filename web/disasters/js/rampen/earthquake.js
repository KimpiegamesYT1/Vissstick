// Aardbeving (Earthquake): de aarde schudt en er scheurt een kartelige breuklijn open vanuit een willekeurig
// epicentrum. Blokken langs de breuk barsten in drie stappen (1 → 2 → 3, dezelfde barsttextuur als Brekende grond) en
// breken dan met kruimels, stofwolken, af en toe brokstukken en een paar vallende blokken. Daarna volgen een paar
// naschokken die korte zijtakken van de breuk openen. De ramp stopt vanzelf na ±30-37 s.
// - Waarschuwing: 2,25 s lichte trilling, stof rond het epicentrum, melding "AARDBEVING! De aarde trilt!" en de
//   actiebalk "AARDBEVING! De aarde trilt...".
// - Hoofdschok: zware schermtrilling (ctx.effecten.schudden), de breuk loopt met ±4 blok/s twee kanten op. Dicht bij
//   het epicentrum is de kloof 2-3 kolommen breed en 3 blokken diep, verderop smaller en ondieper. De blokken bovenin
//   barsten 0,75 s voordat ze breken, zodat spelers kunnen wegstappen. Onbreekbare blokken, water, lava en planten
//   breken niet (veranderbaar/vormen in voeten.js); een plant bovenop gaat wel mee.
// - Naschokken: drie korte vertakkingen met een eigen kortere schok en melding "NASCHOK!".
// - Geen directe schade: je valt zelf (valschade of de leegte). oorzaak() maakt daar binnen 4 s na een breuk dichtbij
//   'earthquake' van (doodsberichten hieronder; de DOOD-tabel in disasters.html kan die overnemen).
//
// Wat draait waar (plan-rampen-server.md):
// - Server-deel (./server/earthquake.js, zonder Three.js): kiest epicentrum, breuklijn, dieptes en naschokken (alleen
//   ctx.random), plant de barsten en breekt de blokken via ctx.change, en stuurt de berichten. Constanten EARTHQUAKE
//   staan daar. Berichten: { start, x, y, z, w, duur }, { f: 1, d }, { f: 2, q, x, y, z, d }, { f: 3 },
//   { m: [kode, …] } (barsten/breken, zoals Brekende grond) en via valblokken.js de vallende blokken.
// - Browser-deel (hier): tekent de barsten met world.markeerBlok + blokMarkering (aan/bijwerken/uit netjes zoals
//   Brekende grond/Zinkgat), maakt kruimels, brokken en stofwolken, trilt de camera voor de levende eigen speler,
//   toont de HUD-meldingen/actiebalk en ruimt bij stop alle markeringen op. Geen eigen meshes of shaders: alles loopt
//   via de bestaande effectenpools (kruimels, brokken, stofwolken) en de gedeelde blokmarkering.
// - Geen allocaties in het gewone tick-pad: de lijst met actieve barsten wordt alleen opnieuw opgebouwd als er iets
//   veranderde; de berichtlijsten en de brokstukkenlijst worden hergebruikt.

import { MARK, leesKode } from './voeten.js';
import { EARTHQUAKE, maakServer } from './server/earthquake.js';

export { EARTHQUAKE };

export function earthquake() {
  return {
    id: 'earthquake',
    naam: 'Aardbeving',
    soort: 'primair',     // stopt vanzelf (±30-37 s), dus geen golf-duur nodig
    kleur: 'oranje',
    tekst: 'De aarde scheurt open!',
    // Voorstel voor de DOOD-tabel in disasters.html (zoals Zinkgat).
    doodsberichten: ['viel door een scheur tijdens de Aardbeving', 'werd verrast door de Aardbeving', 'werd opgeslokt door de Aardbeving'],

    server: maakServer(),

    start(ctx, s) {
      s.gestart = false;      // is de start van de server al binnen?
      s.gemeld = false;
      s.c = null;             // epicentrum { x, y, z }
      s.schokC = null;        // midden van de huidige beving (epicentrum of naschok)
      s.w = 0;                // ticks waarschuwing
      s.duur = 0;             // ticks tot de ramp vanzelf stopt
      s.t = 0;
      s.fase = -1;            // 0 waarschuwing, 1 hoofdschok, 2 naschok, 3 rust
      s.rest = 0;             // ticks tot de huidige fase over is
      s.mk = new Map();       // kolom -> { i, x, y, z, fase }: de barsten die nu staan
      s.kr = [];              // [x, y, z] van de actieve barsten, opnieuw opgebouwd als er iets veranderde
      s.krOud = false;
      s.nBreuk = 0;
      s.brokLijst = [];       // herbruikte lijst voor effecten.brokken
      s.laatsteGevaar = -1e9; // tick waarop een breuk/blok dicht bij de speler was (voor oorzaak)
      ctx.world.blokMarkering.aan();
      ctx.lucht?.tint(EARTHQUAKE.tint, EARTHQUAKE.tintMate, 0);
    },

    ontvang(ctx, s, b) {
      if (!b) return;
      const w = ctx.world, [MX, , MZ] = w.size, fx = ctx.effecten, E = EARTHQUAKE;
      const toestand = Number.isFinite(b.nu);
      if (b.start) {
        s.gestart = true;
        s.c = { x: b.x, y: b.y, z: b.z };
        s.schokC = s.c;
        s.w = Number.isFinite(b.w) ? b.w : 0;
        s.duur = Number.isFinite(b.duur) ? b.duur : 0;
        if (toestand) {
          s.t = b.nu;
          s.fase = Number.isFinite(b.f) ? b.f : 0;
          s.rest = Number.isFinite(b.d) ? b.d : 0;
          if (Number.isFinite(b.bx)) s.schokC = { x: b.bx, y: b.by, z: b.bz };
        } else {
          s.t = 0; s.fase = 0; s.rest = s.w;
        }
        if (!s.gemeld) {
          s.gemeld = true;
          ctx.melding?.([['AARDBEVING! ', 'oranje'], ['De aarde trilt!', 'geel']], 2.5);
        }
      }
      if (!toestand) {
        if (b.f === 1) {
          s.fase = 1; s.rest = Number.isFinite(b.d) ? b.d : 0; s.schokC = s.c || s.schokC;
          ctx.melding?.([['AARDBEVING! ', 'oranje'], ['Blijf uit de buurt van de scheur!', 'geel']], 2.2);
        } else if (b.f === 2) {
          s.fase = 2; s.rest = Number.isFinite(b.d) ? b.d : 0;
          s.schokC = { x: b.x, y: b.y, z: b.z };
          ctx.melding?.([['NASCHOK! ', 'geel'], ['Pas op voor de scheur!', 'wit']], 1.6);
        } else if (b.f === 3) {
          s.fase = 3; s.rest = 0;
        }
      }
      if (Array.isArray(b.m)) for (const v of b.m) {
        const [i, kode] = leesKode(v);
        const x = i % MX, z = Math.floor(i / MX) % MZ, y = Math.floor(i / (MX * MZ));
        if (!w.inside(x, y, z)) continue;
        const kol = z * MX + x;
        if (kode === 0 || kode === 4) {
          const oud = s.mk.get(kol);
          if (oud && oud.i === i) s.mk.delete(kol);
          w.markeerBlok(x, y, z, -1, MARK.barst);
          if (kode === 4) {
            s.nBreuk++;
            fx?.kruimels?.(x, y, z, E.kruimels);
            if (s.nBreuk % 6 === 0) brokkenRond(ctx, s, x, y, z);
            const p = ctx.player();
            if (p && !p.dead) {
              const dx = p.pos.x - (x + 0.5), dy = p.pos.y - (y + 0.5), dz = p.pos.z - (z + 0.5);
              if (dx * dx + dy * dy + dz * dz <= 36) s.laatsteGevaar = s.t;
            }
          }
        } else if (kode >= 1 && kode <= 3) {
          s.mk.set(kol, { i, x, y, z, fase: kode });
          w.markeerBlok(x, y, z, kode - 1, MARK.barst);
          if (kode === 1) fx?.kruimels?.(x, y, z, 2);
          if (kode >= 2 && Math.random() < 0.65) fx?.stofwolk?.(x + 0.5, y + 0.2, z + 0.5, (Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.7);
        }
        s.krOud = true;
      }
    },

    tick(ctx, s) {
      if (!s.gestart) return;
      const E = EARTHQUAKE, fx = ctx.effecten;
      s.t++;
      if (s.rest > 0) s.rest--;
      if (s.rest === 0 && (s.fase === 1 || s.fase === 2)) s.fase = 3;

      // Actieve barsten voor stof en de doodsafstand (alleen opnieuw opbouwen als er iets veranderde).
      if (s.krOud) {
        s.kr.length = 0;
        for (const b of s.mk.values()) s.kr.push([b.x, b.y, b.z]);
        s.krOud = false;
      }

      // Schudden: alleen voor de levende eigen speler (dode/toeschouwer niet). Fase 0 is de korte waarschuwingstrilling.
      const p = ctx.player();
      if (p && !p.dead && fx) {
        const c = s.fase === 2 ? (s.schokC || s.c) : (s.c || s.schokC);
        if (c) {
          if (s.fase === 0) fx.schudden?.(c.x, c.y, c.z, E.schudBereik, E.schudWaarschuwing * (0.75 + 0.25 * Math.sin(s.t * 0.7)));
          else if (s.fase === 1) fx.schudden?.(c.x, c.y, c.z, E.schudBereik, E.schudHoofd * (0.86 + 0.14 * Math.sin(s.t * 0.9)));
          else if (s.fase === 2) fx.schudden?.(c.x, c.y, c.z, E.schudBereik, E.schudNaschok * (0.76 + 0.24 * Math.sin(s.t * 1.3)));
        }
        // Dicht bij een actieve barst telt een val later als de Aardbeving.
        if (s.t % 2 === 0 && s.kr.length) {
          const px = p.pos.x, py = p.pos.y, pz = p.pos.z;
          for (let i = 0; i < s.kr.length; i++) {
            const b = s.kr[i], dx = px - (b[0] + 0.5), dz = pz - (b[2] + 0.5), dy = py - b[1];
            if (dx * dx + dz * dz + dy * dy <= 36) { s.laatsteGevaar = s.t; break; }
          }
        }
      }

      // Stof: rond het epicentrum tijdens de waarschuwing, en bij de barsten tijdens de beving/naschokken.
      if (fx) {
        if (s.fase === 0 && s.t % 4 === 0 && s.c) {
          for (let k = 0; k < 2; k++) {
            const a = Math.random() * Math.PI * 2, r = 0.5 + Math.random() * 2.4;
            fx.stofwolk?.(s.c.x + Math.cos(a) * r, s.c.y - 0.3, s.c.z + Math.sin(a) * r, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4);
          }
        } else if ((s.fase === 1 || s.fase === 2) && s.t % 2 === 0 && s.kr.length) {
          const b = s.kr[Math.floor(Math.random() * s.kr.length)];
          fx.stofwolk?.(b[0] + 0.5, b[1] + 0.7, b[2] + 0.5, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6);
        }
      }

      ctx.world.blokMarkering.bijwerken();
    },

    balk(ctx, s) {
      if (!s.gestart) return null;
      if (s.fase === 0) return [['AARDBEVING! ', 'oranje'], ['De aarde trilt...', 'wit']];
      if (s.fase === 1) return [['AARDBEVING! ', 'oranje'], ['Blijf uit de buurt van de scheur!', 'wit']];
      if (s.fase === 2) return [['NASCHOK! ', 'geel'], ['Pas op voor de scheur!', 'wit']];
      return [['Aardbeving', 'grijs'], ['De aarde komt tot rust', 'wit']];
    },

    // Een val of de leegte kort na een breuk/barst naast de speler komt op rekening van de Aardbeving.
    oorzaak(ctx, s, cause, pos) {
      if (cause !== 'val' && cause !== 'void') return null;
      if (!s?.gestart) return null;
      return s.t - s.laatsteGevaar <= EARTHQUAKE.doodVenster * ctx.tps ? 'earthquake' : null;
    },

    // De barsten gaan weg; wat al weg is, blijft weg.
    stop(ctx, s) {
      const w = ctx.world;
      for (const b of s.mk.values()) w.markeerBlok(b.x, b.y, b.z, -1, MARK.barst);
      s.mk.clear();
      s.kr.length = 0;
      w.blokMarkering.bijwerken();
      w.blokMarkering.uit();
      ctx.lucht?.tint(null);
      s.gestart = false;
    },
  };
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
