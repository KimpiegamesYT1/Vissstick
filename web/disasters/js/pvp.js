// PvP-detectie in de browser (Hete aardappel, Zuivering, Wisselen, Weerwolf). Geen Three.js: dit bestand rekent alleen
// met de invoer van de speler en de posities van de andere spelers, zodat het ook in Node te testen is.
//
// Een ramp meldt zich aan met een callback en haalt die in stop() weer weg:
//   ctx.pvp.registreer('hete-aardappel', (doelId, ctx) => { ... });
//   ctx.pvp.weg('hete-aardappel');
// Eén keer per ramp-tick (DisasterManager.update) kijkt tick() of de speler sinds de vorige tick geklikt heeft. Zo ja,
// dan zoekt hij het dichtstbijzijnde levende speler-lichaam in de kijkrichting (straal tegen een box van 0,6 × 1,8)
// binnen PVP.bereik en roept ALLE callbacks één keer aan met dat doelwit-id. Eén detectie per klik, dus niet blijven
// herhalen zolang de muis ingedrukt is. Zonder andere spelers (oefenmodus, Node-test) doet hij niets.
//
// De callback hier is alleen de DETECTIE: de ramp beslist zelf wat een treffer betekent en stuurt het naar de server
// (ctx.naarServer). De server controleert afstand, levend en cooldown (rampen/pvp-hulp.js) en stuurt daarna een bericht
// naar de browser van het doelwit, die de schade toepast. Zie docs/disasters/pvp.md.

import { PLAYER } from './player.js';
import { straalBox } from './slaan.js';
import { PVP } from './rampen/pvp-hulp.js';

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
    let doel = null, af = PVP.bereik;
    for (const sp of andere.spelers.values()) {
      if (!sp || (ik != null && sp.id === ik)) continue;
      if (sp.levend === false) continue;          // dood of toeschouwer
      const z = sp.zicht;                         // wat AndereSpelers nu tekent (100 ms achter de server)
      if (!z || z.geest) continue;                // toeschouwers zijn geen doelwit
      const a = straalBox(ox, oy, oz, dx, dy, dz,
        z.x, z.y + PVP.hoogte / 2, z.z, PVP.half, PVP.hoogte / 2, PVP.half);
      if (a <= af) { af = a; doel = sp.id; }
    }
    if (doel === null) return null;

    // Alle rampen die op dit moment PvP aan hebben horen dezelfde treffer (bijv. Hete aardappel en Zuivering samen).
    for (const fn of this.callbacks.values()) {
      try { fn(doel, ctx); } catch (e) { console.warn('pvp-callback:', e); }
    }
    return doel;
  }
}
