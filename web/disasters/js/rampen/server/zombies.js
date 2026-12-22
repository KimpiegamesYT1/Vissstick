// Zombie-apocalyps, server-deel (plan-multiplayer.md stap 6): golven, spawnen, het stroomveld, lopen, springen, slopen en
// wie een zombie raakt. Zonder Three.js: draait op de server (modules/disasters/rampen.js laadt deze map vanzelf) en in de
// oefenmodus in de browser. Uitleg van het gedrag en het browser-deel: ../zombies.js.
//
// Speciale zombies doen meer dan alleen harder slaan:
// - TNT brandt een lont (1 s) zodra hij dicht bij een speler komt en ontploft dan (straal 4); bij een dodelijke klap
//   ontploft hij meteen. Andere TNT-zombies in de buurt krijgen een korte lont (kettingreactie).
// - Vuur steekt je langer aan (5 s) en steekt bij een klap (en bij zijn dood) een paar blokken om zich heen in brand;
//   hij sloopt ook sneller (Pyro).
// - Knockback duwt je veel harder (ook omhoog); baby en jockey zijn sneller, slaan vaker en springen hoger;
//   de reus slaat een 3×3 muur kapot, is moeilijk weg te slaan en raakt iedereen binnen zijn bereik.
// - Wie als speler sterft, wordt een sterkere speler-zombie. Een geslagen zombie jaagt eerst een tijdje op zijn aanvaller.
//
// Berichten naar de browsers (sctx.zend, tenzij anders):
//   { p: 'base64', t: tick }   10× per seconde: alle zombies, 9 bytes per zombie (zie pak()): nr, x, y, z, type,
//                              kijkrichting, loopt, ligt (dood). Bij 36 zombies ±0,5 kB per bericht (±5 kB/s); zonder
//                              zombies niets.
//   { klap: nr }               zombie nr is geslagen: rood oplichten (beeld voor iedereen)
//   { knal: [x, y, z, r] }     TNT-zombie ontplofte: knal en eigen schade in elke browser
//   { golf: n }                een nieuwe golf komt eraan (melding)
//   { kr: [x, y, z, …] }       blokken die zombies net gesloopt hebben (kruimels; de blokken zelf gaan via sctx.change)
//   zendNaar(id, { raak: nr, wie: id, x, z, schade, duw, duwOmhoog, brand })   zombie slaat speler id: zijn browser
//                              rekent schade, zetje en (bij een vuurzombie) de brand
// Het vuur dat een vuurzombie aansteekt, loopt via het gedeelde vuur (vuurlogica.js, berichten onder 'vuur').
// Van de browsers (ontvang): { sla: nr }: deze speler slaat zombie nr (gecontroleerd: leeft hij, staat hij dichtbij genoeg
// volgens zijn serverpositie); { vuurUit: blokindex } (vuur uitslaan).

import { maakVeld } from '../../zombieveld.js';
import { explosieBlokken } from '../../explosie.js';
import { valExplosie } from '../../valblokken.js';
import { vuurVoor, vuurToestand, vuurOntvang } from '../../vuurlogica.js';
import { intensiteit } from '../../intensiteit.js';
import { afstandLijn } from '../../items/gegevens.js';

export const id = 'zombies';

export const ZOMBIES = {
  max: 36,                  // plafond van zombies tegelijk
  start: 5, golfTussen: 14, golfBasis: 3, golfGroei: 1, golfMax: 8,   // startgroep, tijd tussen golven, golfgrootte
  eersteWacht: 1.5,         // s tot de eerste spawn
  spawnAfstand: [16, 32], spawnPogingen: 4, spawnOmhoog: 7, spawnOmlaag: 10,
  // Een deel van elke golf verschijnt verspreid over de kaart (niet rond een speler): `verdeeld` is de kans per
  // zombie, `minVerdeeld` de kleinste afstand tot een speler en `minOnderling` die tussen twee nieuwe plekken.
  verdeeld: 0.45, verdeeldPogingen: 6, minVerdeeld: 14, minOnderling: 7, onthoudPlekken: 48,
  verdeeldHoogte: 10,       // een verspreide zombie komt niet op een hoog dak boven de spelers terecht (daar komt hij niet af)
  tempo: [0.07, 0.1],       // blokken per tick (1,4-2 blok/s)
  springen: 0.5, zwaartekracht: 0.08, demping: 0.98, wrijving: 0.6,
  breed: 0.3, hoog: 1.95,
  sloopTijd: [30, 46],      // ticks per blok (1,5-2,3 s)
  sloopRaster: 4,           // elke zoveel ticks hooguit één sctx.change
  bezinken: 10,
  schade: 3, aanvalWacht: 20, aanvalBereik: 0.85, duw: 0.45, duwOmhoog: 0.28,
  hp: 4, klapDuw: 0.85, klapOmhoog: 0.36,
  boos: 80,                 // ticks dat een geslagen zombie zijn aanvaller achterna zit (4 s)
  slaBereik: 5,             // blokken (vlak) tussen speler en zombie volgens de server: verder weg telt een klap niet
                            // (slaan reikt 3, plus de vertraging van het beeld en van de positie van de speler)
  flits: 8,                 // ticks rood na een klap (0,4 s)
  verdoofd: 7,              // ticks na een klap zonder te lopen
  omval: 12, doodDuur: 22,  // ticks tot de zombie ligt, en tot hij verdwijnt
  nabij: 4.5,               // dichterbij dan dit (en op gelijke hoogte): rechtstreeks op de speler af
  veldBudget: 700,          // knopen per tick voor het stroomveld (±0,3 ms; met 20 spelers ±30k knopen = ±2 s per veld)
  veldStraal: 30,
  duwAfstand: 0.7,
  ververs: 12,              // kijkrichting draait zo snel (fractie per tick)
  loopTempo: 12,
  zendElke: 2,              // ticks tussen twee positieberichten (10× per seconde)
  // TNT-zombie: lont van 1 s zodra je binnen `tntTrigger` blokken staat (of bij zijn dood); knal zoals een TNT-blok.
  tntStraal: 4, tntSchade: 14, tntKracht: 1.1,
  tntTrigger: 2, tntLont: 20, tntKetting: 3.5,
  // Vuurzombie: bij een klap (en bij zijn dood) vatten een paar blokken om hem heen vlam.
  vuurRond: 2.5, vuurAantal: 3,
};

// De zombietypen (de volgorde is het nummer in het positiebericht; de browser kent dezelfde volgorde).
// gewicht 0 = komt niet in de gewone golven (alleen via een andere weg, zoals een gestorven speler).
// schaal: grootte én hitbox; tempo: snelheidsfactor; hp en schade: zoals de speler ze ziet (schade in ½ hartjes).
// wacht: ticks tussen twee aanvallen; sloop: factor op de slooptijd; sprong: factor op de springkracht;
// weerstand: 0..1 hoeveel minder klappen hem wegduwen/verdoven; bereik: aanvalsbereik vóór de schaalfactor.
export const TYPE = { zombie: 0, baby: 1, jockey: 2, vuur: 3, duw: 4, tnt: 5, speler: 6, reus: 7 };

export const TYPEN = [
  { naam: 'zombie', gewicht: 46, schaal: 1,    tempo: 1,    hp: 4,  schade: 3,  duw: 0.45, duwOmhoog: 0.28, wacht: 20, sloop: 1 },
  { naam: 'baby',   gewicht: 16, schaal: 0.55, tempo: 1.6,  hp: 2,  schade: 2,  duw: 0.35, duwOmhoog: 0.24, wacht: 12, sloop: 0.7, sprong: 1.12 },
  { naam: 'jockey', gewicht: 9,  schaal: 1,    tempo: 1.5,  hp: 3,  schade: 3,  duw: 0.4,  duwOmhoog: 0.28, wacht: 14, sloop: 0.8, sprong: 1.18, kip: true },
  { naam: 'vuur',   gewicht: 9,  schaal: 1,    tempo: 1.05, hp: 4,  schade: 4,  duw: 0.45, duwOmhoog: 0.28, wacht: 18, sloop: 0.5, brand: 100, vuur: true, bereik: 0.95 },
  { naam: 'duw',    gewicht: 8,  schaal: 1,    tempo: 1,    hp: 5,  schade: 4,  duw: 1.8,  duwOmhoog: 0.68, wacht: 18, sloop: 1, bereik: 1.0 },
  { naam: 'tnt',    gewicht: 9,  schaal: 1,    tempo: 1.05, hp: 3,  schade: 3,  duw: 0.45, duwOmhoog: 0.28, wacht: 20, sloop: 0.8, knal: true },
  { naam: 'speler', gewicht: 0,  schaal: 1,    tempo: 1.15, hp: 6,  schade: 4,  duw: 0.45, duwOmhoog: 0.28, wacht: 16, sloop: 0.75, sprong: 1.08 },
  { naam: 'reus',   gewicht: 1,  schaal: 3.2,  tempo: 0.6,  hp: 24, schade: 10, duw: 1.5,  duwOmhoog: 0.75, wacht: 26, sloop: 0.5, weerstand: 0.75, groot: true },
];

const GEWICHT = TYPEN.reduce((a, t) => a + t.gewicht, 0);

// Positiebericht: 9 bytes per zombie. x en z in 1/64 blok, y + 16 in 1/64 blok (u16, little endian),
// dan het type (1 byte: bits 0-4 het soort, bit 7 = TNT-lont brandt) en de vlagbyte: kijkrichting in 64 stappen
// (bits 0-5), loopt (bit 6), ligt/dood (bit 7).
export const PAK = { bytes: 9, schaal: 64, yOnder: 16, typeMask: 31, lont: 128 };

const S = ZOMBIES;
const TWEEPI = 6.2832;
const MAXSPELERS = 64;

export function maakServer() {
  return {
    start(ctx, s) {
      const w = ctx.world, n = S.max;
      const rnd = ([a, b]) => a + ctx.random() * (b - a);
      s.rnd = rnd;
      // Per bloktype: 0 vrij, 1 slopbaar, 2 hard (voor botsing en voor het stroomveld).
      s.kind = Uint8Array.from(w.info, b => {
        if (b.air || b.material?.vloeibaar || b.water || b.plant) return 0;
        const st = b.material?.sterkte;
        return st > 0 && st !== Infinity ? 1 : 2;
      });
      s.water = Uint8Array.from(w.info, b => (b.material?.vloeibaar || b.water) ? 1 : 0);   // niet in zee spawnen
      s.veld = maakVeld(w, s.kind, S.veldStraal);
      s.doelen = new Float64Array(MAXSPELERS * 3);   // spelerposities voor het veld
      s.u3 = new Int32Array(3);
      s.nr = new Uint8Array(n);                     // vast nummer per zombie (voor de browsers; de index schuift bij haal())
      s.volgendNr = 0;
      s.dX = new Float32Array(n); s.dY = new Float32Array(n); s.dZ = new Float32Array(n);   // doel: dichtstbijzijnde speler
      s.heeftDoel = new Uint8Array(n);
      s.tx = new Int32Array(n); s.ty = new Int32Array(n); s.tz = new Int32Array(n);   // doelcel uit het veld
      s.heeftT = new Uint8Array(n);
      s.cel = new Int32Array(n).fill(-1);          // cel waarvoor het doel gekozen is
      s.geblokt = new Uint8Array(n);
      s.veldTimer = new Uint8Array(n);             // > 0: ook dichtbij het veld volgen (rechtdoor kwam niet verder)
      s.verdoofd = new Uint8Array(n);
      s.dood = new Uint8Array(n);                  // 0 = levend, anders ticks sinds de doodsklap
      s.boos = new Uint8Array(n);                  // ticks dat hij zijn aanvaller achterna zit
      s.boosId = new Array(n).fill(null);          // spelerId van die aanvaller
      s.lont = new Uint8Array(n);                  // TNT-zombie: ticks tot de knal (0 = geen lont)
      s.levend = 0;
      s.n = 0;
      s.x = new Float32Array(n); s.y = new Float32Array(n); s.z = new Float32Array(n);
      s.vx = new Float32Array(n); s.vy = new Float32Array(n); s.vz = new Float32Array(n);   // vx/vz: alleen zetjes (klappen)
      s.tempo = new Float32Array(n);
      s.type = new Uint8Array(n);                  // zombietype (zie TYPEN; de browser tekent hetzelfde nummer)
      s.schaal = new Float32Array(n).fill(1);      // grootte én hitbox
      s.hp = new Int8Array(n);
      s.wacht = new Uint8Array(n);                // aanvalspauze
      s.grond = new Uint8Array(n);
      s.sleutel = new Int32Array(n).fill(-1);     // cel die gesloopt wordt
      s.teller = new Uint16Array(n);              // ticks gesloopt aan die cel
      s.duur = new Uint16Array(n);                // wanneer klaar
      s.hoek = new Float32Array(n);               // kijkrichting (beeld, maar hier gerekend: zo ziet iedereen hetzelfde)
      s.loopt = new Uint8Array(n);                // loopanimatie aan (beeld)
      s.lijst = [s.x, s.y, s.z, s.vx, s.vy, s.vz, s.tempo, s.type, s.schaal, s.hp, s.wacht, s.grond, s.sleutel,
        s.teller, s.duur, s.tx, s.ty, s.tz, s.heeftT, s.cel, s.geblokt, s.veldTimer, s.verdoofd, s.dood, s.nr,
        s.dX, s.dY, s.dZ, s.heeftDoel, s.hoek, s.loopt, s.boos, s.boosId, s.lont];
      s.pool = Array.from({ length: n * 16 }, () => [0, 0, 0, 0]);
      s.nPool = 0;
      s.uit = [];
      s.veldWas = -1;                             // laatst gelezen veldgeneratie (paden verversen na een nieuwe bouw)
      s.pakket = new Uint8Array(n * PAK.bytes);
      s.gezonden = 0;                             // aantal zombies in het laatste positiebericht
      s.slaTik = new Map();                       // spelerId -> tick van zijn laatste klap (één klap per tick)
      s.tikken = 0;
      s.spawnWacht = Math.round(S.eersteWacht * ctx.tps);
      s.volgendeGolf = s.spawnWacht + Math.round(S.golfTussen * ctx.tps);
      s.nogSpawnen = S.start;
      s.golf = 0;
      s.spelerBeurt = 0;                          // spelers om de beurt rond spawnen (niet alles bij één speler)
      s.gespawnd = 0; s.gesloopt = 0; s.wijzigingen = 0; s.verslagen = 0; s.raken = 0;   // tellers, voor tests
      s.recent = new Float32Array(S.onthoudPlekken * 2);   // laatst gekozen plekken, om ze te spreiden
      s.recentI = 0; s.recentN = 0;
      s.gezien = new Map();                        // spelerId -> laatst geziene plek (voor een speler-zombie bij dood)
      s.gezienTik = 0;
    },

    // Laatste 20 s van het spel (golven.js, eindfase): heftiger. 15 dec 2026.
    eindfase(ctx, s) { s.eind = true; s.volgendeGolf = Math.min(s.volgendeGolf, s.tikken); },   // meteen een dubbele golf, daarna 2× zo vaak

    tick(ctx, s) {
      s.tikken++;
      const sp = ctx.spelers();
      const zie = ctx.doelen?.() ?? sp;   // onzichtbare spelers zien ze niet (items.md): dan lopen ze naar de laatst geziene plek
      const w = ctx.world;
      veldBeheer(s, zie);
      if (s.veld.gebouwd !== s.veldWas) {   // nieuw stroomveld: iedereen kiest zijn eerstvolgende cel opnieuw
        s.veldWas = s.veld.gebouwd;
        s.cel.fill(-1); s.heeftT.fill(0);
      }
      doodgegaan(ctx, s, sp, zie);
      spawnen(ctx, s, sp, zie);
      // Elke zombie kiest om de 4 ticks (gespreid) de dichtstbijzijnde levende speler; zonder spelers het laatste doel.
      if (zie.length) for (let i = s.tikken & 3; i < s.n; i += 4) kiesDoel(s, i, zie);
      // De slooplijst loopt door tot het raster: een blok dat op een andere tick klaar is, gaat niet verloren.
      const uit = s.uit;
      const n = s.n;
      for (let i = 0; i < n; i++) beweeg(s, w, i, uit);
      if (n > 1 && (s.tikken & 1) === 0) duwen(s);
      if (zie.length) for (let i = 0; i < n; i++) aanval(ctx, s, i, zie);
      // Voltooide blokken in één keer weg, op het raster.
      if (uit.length && s.tikken % S.sloopRaster === 0) {
        const kr = new Array(uit.length * 3);
        for (let j = 0; j < uit.length; j++) { kr[j * 3] = uit[j][0]; kr[j * 3 + 1] = uit[j][1]; kr[j * 3 + 2] = uit[j][2]; }
        s.gesloopt += uit.length; s.wijzigingen++;
        ctx.zend({ kr });   // eerst: de kruimels krijgen de kleur van het blok dat er dan nog staat
        ctx.change(uit, { settle: S.bezinken });
        s.veld.vuil = true;
        uit.length = 0; s.nPool = 0;
      }
      verwijderOnder(s);
      if (s.tikken % S.zendElke === 0 && (s.n || s.gezonden)) ctx.zend({ p: pak(s), t: s.tikken });
    },

    ontvang(ctx, s, spelerId, m) {
      if (!m) return;
      if (vuurOntvang(ctx, spelerId, m)) return;   // klik op vuur uitslaan
      if (!Number.isInteger(m.sla) || !s.nr) return;
      if (s.slaTik.get(spelerId) === s.tikken) return;   // hooguit één klap per tick per speler
      let p = null;
      for (const q of ctx.spelers()) if (q.id === spelerId) { p = q; break; }
      if (!p || p.levend === false) return;
      let i = -1;
      for (let j = 0; j < s.n; j++) if (s.nr[j] === m.sla) { i = j; break; }
      if (i < 0 || s.dood[i] > 0) return;
      if (Math.hypot(s.x[i] - p.pos.x, s.z[i] - p.pos.z) > S.slaBereik || Math.abs(s.y[i] - p.pos.y) > 4) return;
      s.slaTik.set(spelerId, s.tikken);
      geslagen(ctx, s, i, p.pos.x, p.pos.z, spelerId, ctx.slagExtra?.(spelerId) ? 2 : 1);   // een zwaard (items.md) telt dubbel
    },

    // Een sneeuwbal (alleen een zetje, en hij wordt boos op de gooier) of gooi-TNT (3 klappen) uit items/logica.js.
    projectiel(ctx, s, { soort, van, naar, v, straal, door }) {
      if (!s.nr) return false;
      const bal = soort === 'sneeuwbal', n = s.n;
      let raak = false;
      for (let i = 0; i < n; i++) {
        const h = S.hoog * s.schaal[i];
        if (s.dood[i] > 0 || afstandLijn(s.x[i], s.y[i] + h / 2, s.z[i], van, naar) > straal + h / 4) continue;
        geslagen(ctx, s, i, bal ? s.x[i] - v[0] : naar[0], bal ? s.z[i] - v[2] : naar[2], door, bal ? 0 : 3);
        raak = true;
        if (bal) break;
      }
      return raak;
    },

    toestand(ctx, s) {
      if (!s.nr) return null;
      const t = { p: pak(s), t: s.tikken, golf: s.golf };
      const vuur = vuurToestand(ctx);
      if (vuur) t.vuur = vuur;   // voor wie later binnenkomt: brandende blokken van vuurzombies
      return t;
    },

    stop(ctx, s) { s.n = 0; },
  };
}

// --- Bericht ---

// Alle zombies als base64 (9 bytes per zombie, zie PAK). Base64 is ±3× kleiner dan een JSON-lijst met getallen.
function pak(s) {
  const b = s.pakket, n = s.n, sc = PAK.schaal;
  const u16 = (o, v) => { v = Math.max(0, Math.min(65535, Math.round(v * sc))); b[o] = v & 255; b[o + 1] = v >> 8; };
  for (let i = 0; i < n; i++) {
    const o = i * PAK.bytes;
    b[o] = s.nr[i];
    u16(o + 1, s.x[i]); u16(o + 3, s.y[i] + PAK.yOnder); u16(o + 5, s.z[i]);
    const h = Math.round(s.hoek[i] / TWEEPI * 64) & 63;
    b[o + 7] = s.type[i] | (s.type[i] === TYPE.tnt && s.lont[i] > 0 ? PAK.lont : 0);
    b[o + 8] = h | (s.loopt[i] ? 64 : 0) | (s.dood[i] > 0 ? 128 : 0);
  }
  s.gezonden = n;
  let str = '';
  for (let i = 0; i < n * PAK.bytes; i++) str += String.fromCharCode(b[i]);
  return btoa(str);
}

// --- Wereld ---

function vast(w, s, x, y, z) {
  const [sx, sy, sz] = w.size;
  if (x < 0 || z < 0 || x >= sx || z >= sz) return true;
  if (y < 0 || y >= sy) return false;
  return s.kind[w.blocks[(y * sz + z) * sx + x]] > 0;
}

// Het stroomveld bijhouden: elke tick een stukje bouwen, en een nieuwe bouw starten als een speler ver verplaatst is
// (of er een speler bij kwam of af ging). Doelen zijn alle levende spelers tegelijk (zie zombieveld.js).
function veldBeheer(s, sp) {
  const v = s.veld;
  v.nu = s.tikken;
  if (v.bouwt >= 0) { v.stap(S.veldBudget); return; }
  if (!sp.length || (s.tikken & 3) !== 0) return;
  const n = Math.min(sp.length, MAXSPELERS);
  let nodig = v.lees < 0 || n !== v.nDoelen || (v.vuil && s.tikken - v.leesTik > 30) || s.tikken - v.leesTik > 200;
  for (let j = 0; !nodig && j < n; j++) { const p = sp[j].pos; if (!v.dichtbij(p.x - 0.5, p.y, p.z - 0.5, 2.5)) nodig = true; }
  if (!nodig) return;
  const d = s.doelen;
  for (let j = 0; j < n; j++) { const p = sp[j].pos; d[j * 3] = p.x; d[j * 3 + 1] = p.y; d[j * 3 + 2] = p.z; }
  if (!v.begin(d, n)) v.leesTik = s.tikken;   // geen grond onder de spelers: later opnieuw
}

// Zombie i jaagt op de dichtstbijzijnde levende speler, of tijdelijk op zijn aanvaller (boos).
function kiesDoel(s, i, sp) {
  if (s.boos[i] > 0) {
    const id = s.boosId[i];
    let b = null;
    if (id != null) for (let j = 0; j < sp.length; j++) if (sp[j].id === id) { b = sp[j].pos; break; }
    s.boos[i] = s.boos[i] > 4 ? s.boos[i] - 4 : 0;
    if (b) { s.dX[i] = b.x; s.dY[i] = b.y; s.dZ[i] = b.z; s.heeftDoel[i] = 1; return; }
    s.boosId[i] = null;
  }
  let beste = Infinity, b = null;
  for (let j = 0; j < sp.length; j++) {
    const p = sp[j].pos, dx = p.x - s.x[i], dy = p.y - s.y[i], dz = p.z - s.z[i], d = dx * dx + dz * dz + dy * dy * 4;
    if (d < beste) { beste = d; b = p; }
  }
  if (!b) return;
  s.dX[i] = b.x; s.dY[i] = b.y; s.dZ[i] = b.z; s.heeftDoel[i] = 1;
}

// Botst de doos met voeten (x, y, z) met een blok? `sc` schaalt de doos (reus).
function raakt(w, s, x, y, z, sc = 1) {
  const b = S.breed * sc, h = S.hoog * sc;
  const x0 = Math.floor(x - b), x1 = Math.floor(x + b), z0 = Math.floor(z - b), z1 = Math.floor(z + b);
  const y0 = Math.floor(y + 1e-4), y1 = Math.floor(y + h - 1e-4);
  for (let cy = y0; cy <= y1; cy++) for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) if (vast(w, s, cx, cy, cz)) return true;
  return false;
}

// --- Spawnen ---

// Golven. Een deel (`S.verdeeld`) verschijnt op een willekeurige plek over de kaart, de rest op `spawnAfstand`
// van een willekeurige levende speler. Zo komt niet elke golf uit één hoek bij de spelers vandaan.
function spawnen(ctx, s, sp, zie = sp) {
  if (s.tikken >= s.volgendeGolf) {
    s.nogSpawnen += Math.min(S.golfMax, S.golfBasis + s.golf * S.golfGroei) * (s.eind ? 2 : 1);
    s.golf++;
    s.volgendeGolf = s.tikken + Math.round(S.golfTussen * ctx.tps / (s.eind ? 2 : 1) / intensiteit(ctx));
    ctx.zend({ golf: s.golf });
  }
  if (s.tikken < s.spawnWacht || s.nogSpawnen <= 0 || s.n >= S.max || !sp.length) return;
  for (let poging = 0; poging < S.spawnPogingen; poging++) {
    const plek = kiesPlek(ctx, s, sp);
    if (!plek) continue;
    const [x, y, z] = plek;
    const i = nieuweZombie(ctx, s, x + 0.5, y, z + 0.5, kiesType(ctx.random()));
    if (i >= 0) {
      kiesDoel(s, i, zie);
      onthoudPlek(s, x, z);
      s.nogSpawnen--;
      if (s.n >= S.max || s.nogSpawnen <= 0) return;
    }
  }
}

// Een plek om te staan: verspreid over de kaart (ver van spelers en van eerdere plekken) of rond een speler.
function kiesPlek(ctx, s, sp) {
  const w = ctx.world, [sx, sy, sz] = w.size;
  const verspreid = ctx.random() < S.verdeeld;
  for (let poging = 0; poging < S.verdeeldPogingen; poging++) {
    let x, z, top, bodem, spelerY = 0;
    if (verspreid) {
      x = 2 + Math.floor(ctx.random() * (sx - 4));
      z = 2 + Math.floor(ctx.random() * (sz - 4));
      top = sy - 3; bodem = 1;
      const dichtst = dichtstbijSpeler(sp, x, z);
      if (dichtst.afstand < S.minVerdeeld || dichtBijPlek(s, x, z)) continue;
      spelerY = dichtst.y;
    } else {
      // Om de beurt een speler: zo komt een golf niet steeds bij dezelfde speler uit de grond.
      // % sp.length ook bij het lezen: er kunnen sinds de vorige keer spelers weggevallen zijn.
      const keuze = s.spelerBeurt % sp.length;
      s.spelerBeurt = (keuze + 1) % sp.length;
      const p = sp[keuze].pos;
      const hoek = ctx.random() * TWEEPI, r = s.rnd(S.spawnAfstand);
      x = Math.floor(p.x + Math.cos(hoek) * r); z = Math.floor(p.z + Math.sin(hoek) * r);
      if (x < 1 || z < 1 || x >= sx - 1 || z >= sz - 1) continue;
      top = Math.min(sy - 3, Math.floor(p.y) + S.spawnOmhoog);
      bodem = Math.max(1, Math.floor(p.y) - S.spawnOmlaag);
    }
    const y = staanplek(w, s, x, z, top, bodem);
    if (y < 0) continue;
    if (verspreid && Math.abs(y - spelerY) > S.verdeeldHoogte) continue;   // niet op een hoog dak dat hij niet af komt
    return [x, y, z];
  }
  return null;
}

function dichtstbijSpeler(sp, x, z) {
  let afstand = Infinity, y = 0;
  for (let j = 0; j < sp.length; j++) {
    const p = sp[j].pos, d = Math.hypot(p.x - x, p.z - z);
    if (d < afstand) { afstand = d; y = p.y; }
  }
  return { afstand, y };
}

// De hoogste plek in de kolom waar een zombie kan staan (vast blok eronder, twee hoge lucht erboven).
function staanplek(w, s, x, z, top, bodem) {
  const [sx, sy, sz] = w.size;
  const vrij = y => y < 0 || y >= sy ? false : !vast(w, s, x, y, z) && !s.water[(y * sz + z) * sx + x];
  for (let y = top; y >= bodem; y--) {
    if (vast(w, s, x, y - 1, z) && vrij(y) && vrij(y + 1)) return y;
    if (vast(w, s, x, y, z) && y < top) return -1;   // gevangen onder een dak: deze kolom is niets
  }
  return -1;
}

function dichtBijPlek(s, x, z) {
  // Alleen de laatste paar plekken: zo liggen nieuwe zombies niet op elkaars lip, maar hoeft de lijst niet oneindig te zijn.
  const n = Math.min(s.recentN, 16);
  for (let k = 0; k < n; k++) {
    const j = (s.recentI - 1 - k + S.onthoudPlekken) % S.onthoudPlekken;
    if (Math.hypot(s.recent[j * 2] - x, s.recent[j * 2 + 1] - z) < S.minOnderling) return true;
  }
  return false;
}

function onthoudPlek(s, x, z) {
  s.recent[s.recentI * 2] = x; s.recent[s.recentI * 2 + 1] = z;
  s.recentI = (s.recentI + 1) % S.onthoudPlekken;
  if (s.recentN < S.onthoudPlekken) s.recentN++;
}

function kiesType(r) {
  let v = r * GEWICHT;
  for (let i = 0; i < TYPEN.length; i++) {
    if (TYPEN[i].gewicht <= 0) continue;
    v -= TYPEN[i].gewicht;
    if (v < 0) return i;
  }
  return TYPE.zombie;
}

// Een speler die uit de lijst van levenden verdwijnt (dood, tijdens deze ramp) wordt zelf een zombie.
function doodgegaan(ctx, s, sp, zie = sp) {
  const tik = ++s.gezienTik;
  let nieuw = 0;
  for (let j = 0; j < sp.length; j++) {
    const p = sp[j], g = s.gezien.get(p.id);
    if (g) { g.x = p.pos.x; g.y = p.pos.y; g.z = p.pos.z; g.tik = tik; }
    else { s.gezien.set(p.id, { x: p.pos.x, y: p.pos.y, z: p.pos.z, tik }); nieuw++; }
  }
  if (s.gezien.size === nieuw) return;   // niemand weg (geen allocatie in het gewone pad)
  for (const [id, g] of s.gezien) {
    if (g.tik === tik) continue;
    s.gezien.delete(id);
    if (s.n >= S.max) continue;
    let { x, y, z } = g;
    // Viel hij in de leegte, in het water of staat er geen grond meer? Zoek de dichtstbijzijnde kolom met een staanplek.
    const w = ctx.world, [sx, sy, sz] = w.size;
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const nat = xi >= 0 && zi >= 0 && xi < sx && zi < sz && yi >= 0 && yi < sy && s.water[(yi * sz + zi) * sx + xi];
    if (y < 0 || nat || !vast(w, s, xi, yi - 1, zi)) {
      let gevonden = false;
      for (let r = 0; r <= 3 && !gevonden; r++) for (let a = 0; a < 8 && !gevonden; a++) {
        const cx = Math.floor(x) + Math.round(Math.cos(a / 8 * TWEEPI) * r);
        const cz = Math.floor(z) + Math.round(Math.sin(a / 8 * TWEEPI) * r);
        if (cx < 1 || cz < 1 || cx >= sx - 1 || cz >= sz - 1) continue;
        const sy2 = staanplek(w, s, cx, cz, sy - 3, 1);
        if (sy2 >= 0) { x = cx + 0.5; y = sy2; z = cz + 0.5; gevonden = true; }
      }
      if (!gevonden) continue;
    }
    const i = nieuweZombie(ctx, s, x, y, z, TYPE.speler);
    if (i >= 0 && zie.length) kiesDoel(s, i, zie);
  }
}

// Hier ontstaat een zombie (ook de plek om aan te sluiten als een speler een zombie wordt, zie ../zombies.js).
// Geeft de index, of -1 als het plafond bereikt is.
export function nieuweZombie(ctx, s, x, y, z, type = TYPE.zombie) {
  if (s.n >= S.max) return -1;
  const t = TYPEN[type] || TYPEN[0];
  const i = s.n++;
  // Een vrij nummer (rondgaand, zodat een net verdwenen zombie niet meteen hetzelfde nummer krijgt).
  for (;;) {
    const nr = s.volgendNr; s.volgendNr = (s.volgendNr + 1) & 255;
    let bezet = false;
    for (let j = 0; j < i; j++) if (s.nr[j] === nr) { bezet = true; break; }
    if (!bezet) { s.nr[i] = nr; break; }
  }
  s.x[i] = x; s.y[i] = y; s.z[i] = z; s.vx[i] = s.vy[i] = s.vz[i] = 0;
  s.type[i] = type; s.schaal[i] = t.schaal;
  s.tempo[i] = s.rnd(S.tempo) * t.tempo; s.hp[i] = t.hp; s.wacht[i] = 10; s.grond[i] = 0;
  s.sleutel[i] = -1; s.teller[i] = 0; s.cel[i] = -1; s.heeftT[i] = 0; s.geblokt[i] = 0; s.veldTimer[i] = 0;
  s.verdoofd[i] = 0; s.dood[i] = 0; s.heeftDoel[i] = 0; s.loopt[i] = 0;
  s.boos[i] = 0; s.boosId[i] = null; s.lont[i] = 0;
  s.hoek[i] = ctx.random() * TWEEPI;
  s.gespawnd++;
  return i;
}

// --- Beweging ---

function beweeg(s, w, i, uit) {
  let x = s.x[i], y = s.y[i], z = s.z[i];
  const dood = s.dood[i] > 0, sp = s.tempo[i], sc = s.schaal[i], groot = sc > 2, t = TYPEN[s.type[i]] || TYPEN[0];
  const [sx, , sz] = w.size;
  const fx = Math.floor(x), fy = Math.floor(y + 1e-4), fz = Math.floor(z);
  let ux = 0, uz = 0, loopt = false, nabij = false, hasT = false, spring = false;

  // 1. Waarheen? Dichtbij rechtstreeks op de speler af, anders de volgende cel uit het stroomveld.
  if (!dood) {
    if (s.verdoofd[i] > 0) s.verdoofd[i]--;
    else if (s.heeftDoel[i]) {
      let ax = s.dX[i] - x, az = s.dZ[i] - z;
      const pd = Math.hypot(ax, az);
      if (s.veldTimer[i] > 0) s.veldTimer[i]--;
      nabij = pd < S.nabij && Math.abs(s.dY[i] - y) < 1.6 && s.veldTimer[i] === 0;
      if (!nabij) {
        const sl = (fy * sz + fz) * sx + fx;
        if (s.grond[i] && sl !== s.cel[i]) {
          s.cel[i] = sl;
          const c = s.veld.kies(fx, fy, fz, s.u3);
          s.heeftT[i] = c === 1 ? 1 : 0;
          if (c === 1) { s.tx[i] = s.u3[0]; s.ty[i] = s.u3[1]; s.tz[i] = s.u3[2]; }
        }
        if (s.heeftT[i]) { hasT = true; ax = s.tx[i] + 0.5 - x; az = s.tz[i] + 0.5 - z; }
      }
      const d = Math.hypot(ax, az);
      if (d > (hasT ? 0.03 : 0.5)) { ux = ax / d; uz = az / d; loopt = true; }
      // Opstap naar een hogere cel (zonder slopen): springen zodra we er vlakbij zijn.
      if (hasT && s.grond[i] && s.ty[i] > fy && d < 1.15 && s.veld.kind(s.tx[i], s.ty[i], s.tz[i]) === 0 && s.veld.kind(s.tx[i], s.ty[i] + 1, s.tz[i]) === 0) spring = true;
    }
  }

  // 2. Horizontaal, per as (met zetjes van klappen erbij).
  const mx = ux * sp + s.vx[i], mz = uz * sp + s.vz[i];
  s.vx[i] *= S.wrijving; s.vz[i] *= S.wrijving;
  if (Math.abs(s.vx[i]) < 0.005) s.vx[i] = 0;
  if (Math.abs(s.vz[i]) < 0.005) s.vz[i] = 0;
  let gedaan = 0;
  if (mx !== 0 && !raakt(w, s, x + mx, y, z, sc)) { x += mx; gedaan += Math.abs(mx); }
  if (mz !== 0 && !raakt(w, s, x, y, z + mz, sc)) { z += mz; gedaan += Math.abs(mz); }

  // 3. Vast: springen of slopen.
  if (loopt && gedaan < sp * 0.35) {
    let cx = 0, cy = -1, cz = 0;
    if (hasT) {
      cx = s.tx[i]; cz = s.tz[i];
      if (s.veld.kind(cx, s.ty[i] + 1, cz) === 1) cy = s.ty[i] + 1; else if (s.veld.kind(cx, s.ty[i], cz) === 1) cy = s.ty[i];
      if (cy < 0 && s.ty[i] > fy) spring = true;
    } else {
      // Rechtdoor: de cel vlak voor ons (grootste as).
      const asX = Math.abs(ux) >= Math.abs(uz);
      cx = Math.floor(x + (asX ? Math.sign(ux) * (S.breed * sc + 0.3) : 0)); cz = Math.floor(z + (asX ? 0 : Math.sign(uz) * (S.breed * sc + 0.3)));
      const fy2 = Math.floor(y + 1e-4);
      if (vast(w, s, cx, fy2, cz) && !vast(w, s, cx, fy2 + 1, cz) && !vast(w, s, cx, fy2 + 2, cz) && !vast(w, s, Math.floor(x), fy2 + 2, Math.floor(z))) spring = true;
      else if (s.veld.kind(cx, fy2 + 1, cz) === 1) cy = fy2 + 1;   // muur voor ons: slopen, ook dichtbij of zonder veldpad
      else if (s.veld.kind(cx, fy2, cz) === 1) cy = fy2;
    }
    if (cy >= 0 && cx >= 0 && cz >= 0 && cx < sx && cz < sz && cy < w.size[1]) {
      const sl = (cy * sz + cz) * sx + cx;
      const sloop = t.sloop || 1;
      if (s.sleutel[i] !== sl) { s.sleutel[i] = sl; s.teller[i] = 0; s.duur[i] = Math.round(s.rnd(S.sloopTijd) * sloop); }
      else if (++s.teller[i] >= s.duur[i]) {
        if (s.kind[w.blocks[sl]] === 1) {
          if (groot) voegSlopen(s, w, uit, cx, cy, cz);
          else {
            const e = s.nPool < s.pool.length ? s.pool[s.nPool++] : [0, 0, 0, 0];
            e[0] = cx; e[1] = cy; e[2] = cz; e[3] = 0;
            uit.push(e);
          }
        }
        s.teller[i] = 0;   // wacht tot de wijziging door is; daarna is de cel leeg en gaat de zombie door
        s.duur[i] = Math.round(s.rnd(S.sloopTijd) * sloop);
      }
      s.geblokt[i] = 0;
    } else {
      s.sleutel[i] = -1;
      if (!spring && ++s.geblokt[i] > (nabij ? 8 : 20)) {
        if (nabij) s.veldTimer[i] = 40;
        s.cel[i] = -1; s.geblokt[i] = 0;   // klem: opnieuw kiezen (of even het veld volgen)
      }
    }
  } else { s.sleutel[i] = -1; if (s.geblokt[i] > 0 && loopt) s.geblokt[i]--; }
  if (spring && s.grond[i]) { s.vy[i] = S.springen * (t.sprong || 1); s.grond[i] = 0; }

  // 4. Verticaal.
  let vy = (s.vy[i] - S.zwaartekracht) * S.demping;
  const ny = y + vy;
  if (raakt(w, s, x, ny, z, sc)) {
    if (vy < 0) { y = Math.floor(ny + 1e-4) + 1; s.grond[i] = 1; }
    vy = 0;
  } else { y = ny; s.grond[i] = 0; }
  s.vy[i] = vy;

  s.x[i] = x; s.y[i] = y; s.z[i] = z;
  if (s.wacht[i] > 0) s.wacht[i]--;

  // 5. Kijkrichting en loopanimatie (gaan mee in het positiebericht); de doodsklok tikt.
  if (loopt) {
    const doel = Math.atan2(uz, ux);
    let dh = doel - s.hoek[i];
    dh -= Math.round(dh / TWEEPI) * TWEEPI;
    s.hoek[i] += dh * (1 / S.ververs * 3);
  }
  s.loopt[i] = !dood && gedaan > sp * 0.35 ? 1 : 0;
  if (dood) s.dood[i]++;
}

// Een reus slaat een 3×3 muur kapot: de cel zelf en alle acht buren op dezelfde hoogte.
function voegSlopen(s, w, uit, cx, cy, cz) {
  const [sx, sy, sz] = w.size;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const x = cx + dx, z = cz + dz;
    if (x < 0 || cy < 0 || z < 0 || x >= sx || cy >= sy || z >= sz) continue;
    const sl = (cy * sz + z) * sx + x;
    if (s.kind[w.blocks[sl]] !== 1) continue;   // alleen sloopbaar; niet dubbel (elke cel komt hier één keer)
    const e = s.nPool < s.pool.length ? s.pool[s.nPool++] : [0, 0, 0, 0];
    e[0] = x; e[1] = cy; e[2] = z; e[3] = 0;
    uit.push(e);
  }
}

// Zombies duwen elkaar licht uit elkaar.
function duwen(s) {
  const n = s.n, x = s.x, z = s.z, m = S.duwAfstand;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const dx = x[j] - x[i], dz = z[j] - z[i];
    if (dx > m || dx < -m || dz > m || dz < -m) continue;
    const d = Math.hypot(dx, dz);
    if (d >= m) continue;
    if (Math.abs(s.y[i] - s.y[j]) > 1.5) continue;
    const f = d > 0.001 ? (m - d) * 0.2 / d : 0.05, fx = d > 0.001 ? dx * f : f, fz = d > 0.001 ? dz * f : 0;
    x[i] -= fx; z[i] -= fz; x[j] += fx; z[j] += fz;
  }
}

// Eén speler raken: zijn browser rekent schade en zetje (zendNaar).
function raakSpeler(ctx, s, i, speler, t) {
  ctx.zendNaar(speler.id, { raak: s.nr[i], wie: speler.id, x: Math.round(s.x[i] * 100) / 100, z: Math.round(s.z[i] * 100) / 100,
    schade: t.schade, duw: t.duw, duwOmhoog: t.duwOmhoog, brand: t.brand || 0 });
}

// Zombie i valt aan: de dichtstbijzijnde speler binnen bereik (de reus iedereen binnen zijn bereik).
// Een TNT-zombie brandt eerst zijn lont en ontploft; een vuurzombie steekt blokken om zich heen aan.
function aanval(ctx, s, i, sp) {
  if (s.dood[i] > 0) return;
  const t = TYPEN[s.type[i]], sc = s.schaal[i];
  if (t.knal) {
    if (s.lont[i] > 0) {
      if (--s.lont[i] === 0) {
        s.dood[i] = S.doodDuur;   // meteen weg uit het positiebericht; de knal is zijn doodsbeeld
        knal(ctx, s, i);
        return;
      }
    } else {
      const r = S.tntTrigger, r2 = r * r;
      for (let j = 0; j < sp.length; j++) {
        const p = sp[j].pos, dx = p.x - s.x[i], dz = p.z - s.z[i];
        if (dx * dx + dz * dz > r2) continue;
        if (p.y > s.y[i] + S.hoog * sc + 1 || p.y + 1.8 < s.y[i] - 1) continue;
        s.lont[i] = S.tntLont;
        break;
      }
    }
    if (s.lont[i] > 0) return;   // tijdens het knipperen niet ook nog slaan: rennen of een klap geven
  }
  if (s.wacht[i] > 0 || s.verdoofd[i] > 0) return;
  const bereik = (t.bereik || S.aanvalBereik) * Math.max(0.8, sc), groot = !!t.groot;
  let doel = -1, beste = Infinity, geraakt = 0;
  for (let j = 0; j < sp.length; j++) {
    const p = sp[j].pos, dx = p.x - s.x[i], dz = p.z - s.z[i];
    if (Math.abs(dx) > bereik || Math.abs(dz) > bereik) continue;
    if (p.y > s.y[i] + S.hoog * sc || p.y + 1.8 < s.y[i]) continue;
    if (groot) { raakSpeler(ctx, s, i, sp[j], t); geraakt++; }
    else {
      const d2 = dx * dx + dz * dz;
      if (d2 < beste) { beste = d2; doel = j; }
    }
  }
  if (doel >= 0) { raakSpeler(ctx, s, i, sp[doel], t); geraakt = 1; }
  if (!geraakt) return;
  s.wacht[i] = t.wacht || S.aanvalWacht;
  s.raken += geraakt;
  if (t.vuur) vuurVoor(ctx).ontsteekRond(s.x[i], s.y[i] + 0.5, s.z[i], S.vuurRond, S.vuurAantal, 'zombies');
}

// TNT-zombie: ontploft (bij zijn dood of na het branden van de lont), sloopt een gat en stuurt de knal naar de browsers
// (die rekenen de eigen schade). Andere TNT-zombies dichtbij krijgen een korte lont (kettingreactie).
function knal(ctx, s, i) {
  const x = s.x[i], y = s.y[i] + 0.8, z = s.z[i];
  const lijst = explosieBlokken(ctx.world, x, y, z, { straal: S.tntStraal, random: ctx.random });
  valExplosie(ctx, x, y, z, lijst);   // een paar blokken vliegen weg (blokken staan nog)
  ctx.zend({ knal: [x, y, z, S.tntStraal] });   // eerst het bericht (de blokken staan dan nog)
  if (lijst.length) { ctx.change(lijst, { settle: S.bezinken }); s.veld.vuil = true; }
  const r2 = S.tntKetting * S.tntKetting;
  for (let j = 0; j < s.n; j++) {
    if (j === i || s.dood[j] > 0 || s.type[j] !== TYPE.tnt || s.lont[j] > 0) continue;
    const dx = s.x[j] - x, dz = s.z[j] - z;
    if (dx * dx + dz * dz <= r2 && Math.abs(s.y[j] - s.y[i]) < 3) s.lont[j] = 6;
  }
}

// Een klap met alles wat daarbij hoort: iedereen ziet hem, een vuurzombie steekt bij zijn dood blokken aan, TNT ontploft.
function geslagen(ctx, s, i, px, pz, wie, kracht) {
  const t = TYPEN[s.type[i]];
  klap(s, i, px, pz, wie, kracht);
  ctx.zend({ klap: s.nr[i] });
  if (s.dood[i] === 0) return;
  if (t.vuur) vuurVoor(ctx).ontsteekRond(s.x[i], s.y[i] + 0.5, s.z[i], S.vuurRond, S.vuurAantal, 'zombies');
  if (t.knal) knal(ctx, s, i);
}

// Zombie i wordt geslagen vanaf (px, pz); `wie` is de spelerId van de aanvaller, kracht = hoeveel klappen het telt.
function klap(s, i, px, pz, wie, kracht = 1) {
  let dx = s.x[i] - px, dz = s.z[i] - pz;
  const d = Math.hypot(dx, dz) || 1;
  dx /= d; dz /= d;
  const t = TYPEN[s.type[i]] || TYPEN[0], res = t.weerstand || 0;
  s.vx[i] = dx * S.klapDuw * (1 - res); s.vz[i] = dz * S.klapDuw * (1 - res);
  s.vy[i] = S.klapOmhoog * (1 - res * 0.6); s.grond[i] = 0;
  s.verdoofd[i] = Math.max(1, Math.round(S.verdoofd * (1 - res * 0.5)));
  s.sleutel[i] = -1;
  if (wie != null) { s.boos[i] = S.boos; s.boosId[i] = wie; }
  if ((s.hp[i] -= kracht) <= 0) {   // omvallen; het rookwolkje komt pas als hij ligt (browser, als hij uit het bericht verdwijnt)
    s.dood[i] = 1;
    s.verslagen++;
  }
}

// Zombie i weg (de laatste neemt zijn plek in).
function haal(s, i) {
  const l = --s.n;
  if (i !== l) for (const a of s.lijst) a[i] = a[l];
}

// Verdwijnen: de doodsanimatie is af of de zombie viel uit de wereld.
function verwijderOnder(s) {
  let levend = 0;
  for (let i = s.n - 1; i >= 0; i--) if (s.dood[i] >= S.doodDuur || s.y[i] < -8 * s.schaal[i]) haal(s, i);
  for (let i = 0; i < s.n; i++) if (s.dood[i] === 0) levend++;
  s.levend = levend;
}
