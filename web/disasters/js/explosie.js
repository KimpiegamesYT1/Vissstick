// Explosies (voor Meteorenregen, TNT-regen, Atoombom, ...): een bol blokken weg, schade en wegslingeren.
// Zonder Three.js, zodat het ook in Node te testen is. Het beeld (vuurbal, rook, schudden) doet de pagina via ctx.effecten.
//
// Zuinig met rekenwerk:
// - De bolvorm per straal wordt één keer berekend (BOLLEN) en daarna hergebruikt.
// - Alle blokken van één explosie gaan in één ctx.change: licht en chunks worden één keer bijgewerkt.
//   Meerdere explosies in dezelfde tick: geef een `verzamel`-lijst mee en roep zelf één keer ctx.change aan.
// - Schade: drie korte zichtlijnen (voeten, midden, hoofd) door de blokken; geen natuurkunde per blok.

export const EXPLOSIE = {
  straal: 4,        // blokken (zoals TNT in Minecraft); zwak materiaal gaat iets verder, sterk minder ver (zie bereik)
  schade: 14,       // schade (½ hartjes) vlak bij het midden; neemt snel af (kwadratisch) tot 0 op `bereik` × de straal
  bereik: 1.5,      // schade en wegslingeren tot zoveel × de straal (straal 4: 6 blokken; 3 blokken weg = 1 hartje)
  kracht: 1.1,      // wegslingeren vlak bij het midden, blokken per tick
  rafel: 0.2,       // de rand is rafelig: per blok tot zoveel × de straal minder ver
  bezinken: 40,     // ms: chunks vrijwel meteen herbouwen (de wolk verbergt de eerste frames)
};

// Hoe ver (× de straal) een blok met deze sterkte nog kapot gaat:
// wol/glas 1,05 · hout/aarde 1 · steen/baksteen 0,83 · klei 0,77 · kwarts 0,71 · metaal 0,67.
// Onbreekbaar, water en lava nooit (sterkte ≤ 0 of Infinity).
export function bereik(sterkte) {
  return sterkte > 0 && sterkte !== Infinity ? 1 / (0.9 + 0.1 * sterkte) : 0;
}

const BOLLEN = new Map();   // hele straal -> Int16Array [dx, dy, dz, ...] en Float32Array afstanden, van binnen naar buiten
function bol(r) {
  const R = Math.ceil(r);
  let b = BOLLEN.get(R);
  if (b) return b;
  const pts = [];
  for (let dy = -R; dy <= R; dy++)
    for (let dz = -R; dz <= R; dz++)
      for (let dx = -R; dx <= R; dx++) {
        const d = Math.hypot(dx, dy, dz);
        if (d <= R + 0.5) pts.push([dx, dy, dz, d]);
      }
  pts.sort((a, b) => a[3] - b[3]);
  b = { off: Int16Array.from(pts.flatMap(p => p.slice(0, 3))), dist: Float32Array.from(pts, p => p[3]) };
  BOLLEN.set(R, b);
  return b;
}

// Sterkte per paletnummer (bereik al uitgerekend), per wereld één keer.
const BEREIK = new WeakMap();
function bereikTabel(world) {
  let t = BEREIK.get(world);
  if (!t) BEREIK.set(world, t = Float32Array.from(world.info, b => b.air || b.material?.vloeibaar ? 0 : bereik(b.material?.sterkte)));
  return t;
}

// Welk deel van de lijn van (ax, ay, az) naar (bx, by, bz) is vrij? 1 = niets ertussen, 0 = muur.
// Stapt door de blokken (DDA); het blok waar de explosie zelf in zit telt niet mee.
function vrij(world, ax, ay, az, bx, by, bz) {
  const solid = world.isSolidFull, blocks = world.blocks, [sx, sy, sz] = world.size;
  let x = Math.floor(ax), y = Math.floor(ay), z = Math.floor(az);
  const ex = Math.floor(bx), ey = Math.floor(by), ez = Math.floor(bz);
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const stx = Math.sign(dx), sty = Math.sign(dy), stz = Math.sign(dz);
  const tdx = stx ? Math.abs(1 / dx) : Infinity, tdy = sty ? Math.abs(1 / dy) : Infinity, tdz = stz ? Math.abs(1 / dz) : Infinity;
  let tx = stx ? (stx > 0 ? x + 1 - ax : ax - x) * tdx : Infinity;
  let ty = sty ? (sty > 0 ? y + 1 - ay : ay - y) * tdy : Infinity;
  let tz = stz ? (stz > 0 ? z + 1 - az : az - z) * tdz : Infinity;
  for (let n = 0; n < 64 && (x !== ex || y !== ey || z !== ez); n++) {
    if (tx < ty && tx < tz) { x += stx; tx += tdx; } else if (ty < tz) { y += sty; ty += tdy; } else { z += stz; tz += tdz; }
    if (x < 0 || y < 0 || z < 0 || x >= sx || y >= sy || z >= sz) continue;
    if (solid[blocks[(y * sz + z) * sx + x]]) return 0;
  }
  return 1;
}

// ---------- Online (plan-multiplayer.md stap 6): de explosie in drie delen ----------
// Server-deel van een ramp:   const lijst = explosieBlokken(sctx.world, x, y, z, { straal, sloop });
//                             sctx.zend({ knal: [x, y, z, straal, …] });   // EERST het bericht (blokken nog heel) …
//                             sctx.change(lijst, { settle: EXPLOSIE.bezinken });   // … dan de blokken
// Browser-deel (ontvang):     explosieSpeler(ctx, x, y, z, { straal, schade, kracht, oorzaak });   // eigen schade
//                             explosieBeeld(ctx, x, y, z, straal);                                  // vuurbal, brokken

// Welke blokken een explosie weghaalt (zonder iets te veranderen). verzamel: lijst om aan toe te voegen.
// diepte/diepteStraal: extra schacht onder het midden, taps toelopend van `straal` naar `diepteStraal` (0 = geen
// schacht). De bliksem gebruikt dat om diep in de map te slaan; een gewone explosie laat ze weg.
export function explosieBlokken(w, x, y, z, { straal = EXPLOSIE.straal, sloop = true, verzamel = null, random = Math.random, diepte = 0, diepteStraal = 0 } = {}) {
  const [sx, sy, sz] = w.size;
  const tab = bereikTabel(w), { off, dist } = bol(straal * 1.15);
  const cx = Math.floor(x), cy = Math.floor(y), cz = Math.floor(z);
  const lijst = verzamel || [];
  const begin = lijst.length;
  for (let i = 0, j = 0; sloop && i < dist.length; i++, j += 3) {
    const bx = cx + off[j], by = cy + off[j + 1], bz = cz + off[j + 2];
    if (bx < 0 || by < 0 || bz < 0 || bx >= sx || by >= sy || bz >= sz) continue;
    const r = tab[w.blocks[(by * sz + bz) * sx + bx]];
    if (!r) continue;
    if (dist[i] <= straal * r * (1 - EXPLOSIE.rafel * random())) lijst.push([bx, by, bz, 0]);
  }
  // De schacht: per laag onder het midden een platte schijf die smaller wordt, met dezelfde materiaalregels als de bol.
  // Wat de bol al weghaalt, komt er niet dubbel in (dat scheelt bytes en werk in ctx.change).
  if (sloop && diepte > 0) {
    const eind = diepteStraal > 0 ? diepteStraal : straal * 0.5;
    const gezien = new Set();
    for (let i = begin; i < lijst.length; i++) { const [bx, by, bz] = lijst[i]; gezien.add((by * sz + bz) * sx + bx); }
    for (let d = 1; d <= diepte; d++) {
      const by = cy - d;
      if (by < 0) break;
      const rad = straal + (eind - straal) * (d / diepte);
      const rad2 = rad * rad, n = Math.ceil(rad);
      for (let dx = -n; dx <= n; dx++) {
        for (let dz = -n; dz <= n; dz++) {
          const h = dx * dx + dz * dz;
          if (h > rad2) continue;
          const bx = cx + dx, bz = cz + dz;
          if (bx < 0 || bz < 0 || bx >= sx || bz >= sz) continue;
          const i = (by * sz + bz) * sx + bx;
          if (gezien.has(i)) continue;
          const r = tab[w.blocks[i]];
          if (!r) continue;
          if (Math.sqrt(h) <= rad * r * (1 - EXPLOSIE.rafel * random())) { lijst.push([bx, by, bz, 0]); gezien.add(i); }
        }
      }
    }
  }
  return lijst;
}

// Schade en wegslingeren voor de eigen speler (ctx.player()), met de blokken nog heel. Geeft de schade terug.
export function explosieSpeler(ctx, x, y, z, { straal = EXPLOSIE.straal, schade = EXPLOSIE.schade, kracht = EXPLOSIE.kracht, oorzaak = 'explosie' } = {}) {
  const w = ctx.world, p = ctx.player();
  if (!p || p.dead) return 0;
  const mx = p.pos.x, my = p.pos.y + 0.9, mz = p.pos.z;
  const d = Math.hypot(mx - x, my - y, mz - z);
  const impact = 1 - d / (EXPLOSIE.bereik * straal);
  if (impact <= 0) return 0;
  const zicht = (vrij(w, x, y, z, mx, p.pos.y + 0.1, mz) + vrij(w, x, y, z, mx, my, mz) + vrij(w, x, y, z, mx, p.pos.y + 1.6, mz)) / 3;
  const k = impact * zicht;
  if (k <= 0) return 0;
  const n = d > 0.01 ? 1 / d : 0;
  p.knockback((mx - x) * n * kracht * k, (my - y) * n * kracht * k, (mz - z) * n * kracht * k);
  return p.damage(Math.round(schade * k * k), oorzaak);
}

// Het beeld: vuurbal, rook en brokstukken (die van een eigen, benaderde lijst: de echte komt van de server).
// vorm: extra opties voor explosieBlokken ({ diepte, diepteStraal }), zodat de brokstukken bij de krater passen.
export function explosieBeeld(ctx, x, y, z, straal = EXPLOSIE.straal, sloop = true, vorm = {}) {
  if (!ctx.effecten) return;
  if (sloop) {
    const lijst = explosieBlokken(ctx.world, x, y, z, { straal, ...vorm });
    if (lijst.length) ctx.effecten.brokken(x, y, z, straal, lijst, 0);
  }
  ctx.effecten.explosie(x, y, z, straal);
}

// Laat een explosie afgaan in (x, y, z) (wereldcoördinaten, midden van de knal).
// opts: { straal, schade, kracht, oorzaak, verzamel, sloop } — verzamel: lijst waar de blokwijzigingen in komen
// (dan past de aanroeper ze zelf in één keer toe); sloop: false = geen blokken weg (bijv. TNT in water). Geeft { blokken, schade } terug.
export function explodeer(ctx, x, y, z, opts = {}) {
  const { straal = EXPLOSIE.straal, schade = EXPLOSIE.schade, kracht = EXPLOSIE.kracht, oorzaak = 'explosie', verzamel = null, sloop = true } = opts;
  const w = ctx.world;
  const [sx, sy, sz] = w.size;

  // Speler: schade en wegslingeren, met de blokken nog heel (een muur tussen jou en de knal beschermt).
  let geraakt = 0;
  const p = ctx.player();
  if (p && !p.dead) {
    const mx = p.pos.x, my = p.pos.y + 0.9, mz = p.pos.z;
    const d = Math.hypot(mx - x, my - y, mz - z);
    const impact = 1 - d / (EXPLOSIE.bereik * straal);
    if (impact > 0) {
      const zicht = (vrij(w, x, y, z, mx, p.pos.y + 0.1, mz) + vrij(w, x, y, z, mx, my, mz) + vrij(w, x, y, z, mx, p.pos.y + 1.6, mz)) / 3;
      const k = impact * zicht;
      if (k > 0) {
        geraakt = p.damage(Math.round(schade * k * k), oorzaak);
        const n = d > 0.01 ? 1 / d : 0;
        p.knockback((mx - x) * n * kracht * k, (my - y) * n * kracht * k, (mz - z) * n * kracht * k);
      }
    }
  }

  // Blokken: de bol van binnen naar buiten; per blok een rafelige rand en een bereik naar sterkte.
  const tab = bereikTabel(w), { off, dist } = bol(straal * 1.15);
  const cx = Math.floor(x), cy = Math.floor(y), cz = Math.floor(z);
  const lijst = verzamel || [];
  const voor = lijst.length;
  for (let i = 0, j = 0; sloop && i < dist.length; i++, j += 3) {
    const bx = cx + off[j], by = cy + off[j + 1], bz = cz + off[j + 2];
    if (bx < 0 || by < 0 || bz < 0 || bx >= sx || by >= sy || bz >= sz) continue;
    const r = tab[w.blocks[(by * sz + bz) * sx + bx]];
    if (!r) continue;
    if (dist[i] <= straal * r * (1 - EXPLOSIE.rafel * Math.random())) lijst.push([bx, by, bz, 0]);
  }
  const blokken = lijst.length - voor;
  // Brokstukken: welke blokken er weg gaan (vóór het weghalen, dan weten we nog wat ze waren).
  if (ctx.effecten && blokken) ctx.effecten.brokken(x, y, z, straal, lijst, voor);
  if (!verzamel && blokken) ctx.change(lijst, { settle: EXPLOSIE.bezinken });
  ctx.effecten?.explosie(x, y, z, straal);
  return { blokken, schade: geraakt };
}
