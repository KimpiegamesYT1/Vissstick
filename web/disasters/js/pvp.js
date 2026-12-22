// PvP-detectie in de browser (Hete aardappel, Zuivering, Wisselen, Weerwolf). Geen Three.js: dit bestand rekent alleen
// met de invoer van de speler en de posities van de andere spelers, zodat het ook in Node te testen is.
//
// Een ramp meldt zich aan met een callback en haalt die in stop() weer weg:
//   ctx.pvp.registreer('hete-aardappel', (doelId, ctx) => { ... });
//   ctx.pvp.weg('hete-aardappel');
// Eén keer per ramp-tick (DisasterManager.update) kijkt tick() of de speler sinds de vorige tick geklikt heeft. Zo ja,
// dan zoekt hij het dichtstbijzijnde levende speler-lichaam in de kijkrichting (straal tegen een box van 0,6 × 1,8)
// binnen PVP.bereik en roept ALLE callbacks één keer aan met dat doelwit-id. Een vol blok tussen het oog en het
// raakpunt blokkeert de treffer (zichtVrij), zodat je niet door muren heen slaat. Eén detectie per klik, dus niet
// blijven herhalen zolang de muis ingedrukt is. Zonder andere spelers (oefenmodus, Node-test) doet hij niets.
//
// De callback hier is alleen de DETECTIE: de ramp beslist zelf wat een treffer betekent en stuurt het naar de server
// (ctx.naarServer). De server controleert afstand, levend en cooldown (rampen/pvp-hulp.js) en stuurt daarna een bericht
// naar de browser van het doelwit, die de schade toepast. pvpTreffer() doet dat meteen met een zetje en hit-deeltjes.
// Zie docs/disasters/pvp.md.

import { PLAYER } from './player.js';
import { straalBox } from './slaan.js';
import { PVP } from './rampen/pvp-hulp.js';

// Gedeeld treffereffect: zoveel duw je krijgt van een klap, en de hit-deeltjes.
export const TREFFER = { duw: 0.4, duwOmhoog: 0.3, vonken: 4, kleur: 0xff3b30 };

// Is het stuk tussen twee punten vrij van volle blokken? Zonder wereld (oefenmodus/Node-test) altijd vrij.
export function zichtVrij(world, ax, ay, az, bx, by, bz) {
  if (!world?.isSolidFull || typeof world.getBlock !== 'function') return true;
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  if (![dx, dy, dz].every(Number.isFinite)) return true;
  let x = Math.floor(ax), y = Math.floor(ay), z = Math.floor(az);
  const ex = Math.floor(bx), ey = Math.floor(by), ez = Math.floor(bz);
  if (x === ex && y === ey && z === ez) return true;
  // DDA door de blokken; het blok van het raakpunt zelf telt niet mee (daar zit het doelwit).
  const stx = Math.sign(dx), sty = Math.sign(dy), stz = Math.sign(dz);
  const tdx = stx ? Math.abs(1 / dx) : Infinity, tdy = sty ? Math.abs(1 / dy) : Infinity, tdz = stz ? Math.abs(1 / dz) : Infinity;
  let tx = stx ? (stx > 0 ? x + 1 - ax : ax - x) * tdx : Infinity;
  let ty = sty ? (sty > 0 ? y + 1 - ay : ay - y) * tdy : Infinity;
  let tz = stz ? (stz > 0 ? z + 1 - az : az - z) * tdz : Infinity;
  for (let n = 0; n < 64; n++) {
    if (tx < ty && tx < tz) { x += stx; tx += tdx; }
    else if (ty < tz) { y += sty; ty += tdy; }
    else { z += stz; tz += tdz; }
    if (x === ex && y === ey && z === ez) return true;
    if (world.isSolidFull[world.getBlock(x, y, z)]) return false;
  }
  return true;
}

/**
 * Een PvP-treffer toepassen op de eigen speler: schade, een zetje weg van de aanvaller (van = [x,y,z]) en rode vonken.
 * Health is client-side (docs/disasters/pvp.md); de server stuurt dit alleen naar het doelwit. Geeft de echte schade.
 */
export function pvpTreffer(ctx, schade, { van = null, oorzaak = 'pvp' } = {}) {
  const p = ctx?.player?.();
  if (!p || p.dead || !Number.isFinite(schade) || schade <= 0) return 0;
  const geraakt = p.damage(schade, oorzaak);
  if (!geraakt) return 0;
  if (Array.isArray(van) && van.length >= 3 && van.every(Number.isFinite) && p.pos && typeof p.knockback === 'function') {
    const dx = p.pos.x - van[0], dz = p.pos.z - van[2], d = Math.hypot(dx, dz);
    p.knockback(d > 0.01 ? dx / d * TREFFER.duw : 0, TREFFER.duwOmhoog, d > 0.01 ? dz / d * TREFFER.duw : 0);
  }
  if (p.pos) ctx.effecten?.vonken?.(p.pos.x, p.pos.y + 1, p.pos.z, TREFFER.vonken, TREFFER.kleur);
  return geraakt;
}

export class Pvp {
  constructor() {
    this.callbacks = new Map();   // ramp-id -> fn(doelId, ctx)
    this.kliks = -1;              // laatst gezien player.kliks (zoals js/slaan.js)
  }

  registreer(id, fn) { if (typeof fn === 'function') this.callbacks.set(id, fn); }
  weg(id) { this.callbacks.delete(id); }

  // Elke ramp-tick, vóór de rampen zelf. Geeft het geraakte doelwit-id terug (of null), handig voor tests.
  tick(ctx) {
    const p = typeof ctx?.player === 'function' ? ctx.player() : ctx?.player;
    if (!p?.pos) return null;
    const kliks = p.kliks ?? 0;
    const nieuw = kliks !== this.kliks && this.kliks >= 0;
    this.kliks = kliks;
    if (!nieuw || !this.callbacks.size || p.dead) return null;

    // Oefenmodus en Node-tests hebben geen AndereSpelers: dan is er niets om te raken.
    const andere = ctx.andere;
    if (!andere?.spelers?.size) return null;

    const yaw = p.invoer?.yaw ?? 0, pitch = p.pitch ?? 0, cp = Math.cos(pitch);
    const dx = -Math.sin(yaw) * cp, dy = Math.sin(pitch), dz = -Math.cos(yaw) * cp;
    const ox = p.pos.x, oy = p.pos.y + (p.sneaking ? PLAYER.sneakEye : PLAYER.eye), oz = p.pos.z;
    const ik = ctx.ikId?.();
    let doel = null, af = PVP.bereik, hx = 0, hy = 0, hz = 0;
    for (const sp of andere.spelers.values()) {
      if (!sp || (ik != null && sp.id === ik)) continue;
      if (sp.levend === false) continue;          // dood of toeschouwer
      const z = sp.zicht;                         // wat AndereSpelers nu tekent (100 ms achter de server)
      if (!z || z.geest) continue;                // toeschouwers zijn geen doelwit
      const a = straalBox(ox, oy, oz, dx, dy, dz,
        z.x, z.y + PVP.hoogte / 2, z.z, PVP.half, PVP.hoogte / 2, PVP.half);
      if (a > af) continue;
      const px = ox + dx * a, py = oy + dy * a, pz = oz + dz * a;
      // Een muur tussen het oog en het raakpunt blokkeert de treffer (je kunt niet door blokken slaan).
      if (!zichtVrij(ctx.world, ox, oy, oz, px, py, pz)) continue;
      af = a; doel = sp.id; hx = px; hy = py; hz = pz;
    }
    if (doel === null) return null;

    // Meteen feedback voor de aanvaller: een kleine gele hit-flits op de plek van de treffer. (De rode vonken van de
    // schade zelf ziet alleen het doelwit, want die tekent zijn eigen browser.)
    ctx.effecten?.vonken?.(hx, hy, hz, 3, 0xffd84a);
    ctx.effecten?.klank?.los('klap', hx, hy, hz);

    // Alle rampen die op dit moment PvP aan hebben horen dezelfde treffer (bijv. Hete aardappel en Zuivering samen).
    for (const fn of this.callbacks.values()) {
      try { fn(doel, ctx); } catch (e) { console.warn('pvp-callback:', e); }
    }
    return doel;
  }
}
