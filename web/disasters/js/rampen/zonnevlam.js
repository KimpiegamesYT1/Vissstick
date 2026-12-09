// Zonnevlam (Solar Flare): wie onder de open hemel staat, vliegt in brand tot hij dekking vindt; blokken die
// bovenaan hun kolom liggen, gaan af en toe kapot.
// - Speler: geen dak boven je hoofd (world.roof, zoals Zuurregen) = in de zon: je blijft in brand (player.ontsteek,
//   water blust) en krijgt elke seconde een half hartje extra.
// - Blokken: alleen het bovenste blok van een kolom. Alles wat breekbaar is, gaat uiteindelijk kapot, naar sterkte
//   (zwak eerst, steen en metaal heel traag, onbreekbaar en vloeistof nooit); brandbare blokken (material.brandbaar:
//   hout, wol, bladeren, planten) zijn `brandbaarSneller` keer zo snel aan de beurt en vliegen dan in brand (ctx.vuur):
//   ze branden op, het vuur spreidt uit, en wie in de vlammen staat brandt mee.
//
// Zuinig met rekenwerk (Hypixel zette deze ramp uit om de FPS, zie docs/disasters/rampen.md):
// - Per tick maar `kolommen` willekeurige kolommen, alleen getallen optellen: geen zichtlijnen, geen allocaties.
// - Blokken die op zijn, worden pas per tegel van 16×16 echt weggehaald (zoals Zuurregen), hooguit één tegel per
//   `flushElke` ticks, en chunks bezinken. Net voor het weghalen komen er nog wat kruimels uit het blok.
// - De kleur van de lucht is alleen een tint; er zijn geen lampen of extra tekenwerk.

export const ZONNEVLAM = {
  kolommen: 40,         // willekeurige kolommen per tick
  seconden: 60,         // zo lang houdt sterkte 1 het gemiddeld vol; brandbaar gaat `brandbaarSneller` keer zo snel
                        // (hout ±20 s, bladeren/wol ±10 s), steen ±3 min, metaal ±6 min
  brandbaarSneller: 3,
  vuurMax: 240,         // brandbaar vliegt in brand via ctx.vuur (max 320), maar de Zonnevlam neemt er hooguit zoveel
  tegel: 16,
  flushElke: 4,         // ticks tussen het weghalen van twee tegels
  bezinken: 1200,       // ms: chunks pas herbouwen als er even niets meer in verandert
  kruimels: 3,          // stukjes rook/kruimels per blok vlak voor het weghalen (hooguit `kruimelMax` blokken per tegel)
  kruimelMax: 12,
  brand: 4,             // seconden in brand na de laatste zon
  schade: 2,            // een heel hartje ...
  schadeElke: 20,       // ... elke zoveel ticks in de zon. De brand zelf doet in de zon niets (hij wordt elke tick
                        // opnieuw aangestoken, dus zijn teller haalt de hele seconde niet); pas in de schaduw neemt hij
                        // het over: nog ½ hartje per seconde, `brand` seconden lang.
  tint: 0xffc46b,       // fel oranjegeel
  rookRond: 22,         // blokken rond de speler waar brandende blokken roken (zodat je het overal ziet)
  rookPerTick: 3,       // kolommen rond de speler per tick: een brandbaar blok bovenaan rookt (plus een paar vlammetjes)
  vlamKleur: 0xff7a1a,
  tintMate: 0.55,
};

export function zonnevlam() {
  return {
    id: 'zonnevlam',
    naam: 'Zonnevlam',
    soort: 'primair',
    kleur: 'oranje',
    tekst: 'Zoek schaduw!',

    start(ctx, s) {
      const w = ctx.world;
      const [sx, , sz] = w.size;
      // Per paletblok: hoeveel dosis nodig is (Infinity = nooit: lucht, water, lava, onbreekbaar) en de snelheid (brandbaar sneller).
      s.sterkte = Float32Array.from(w.info, b => {
        const st = b.material?.sterkte;
        return b.air || b.material?.vloeibaar || !(st > 0) ? Infinity : st;
      });
      s.snel = Float32Array.from(w.info, b => b.material?.brandbaar ? ZONNEVLAM.brandbaarSneller : 1);
      s.dose = new Float32Array(sx * sz);
      s.tilesX = Math.ceil(sx / ZONNEVLAM.tegel);
      s.pending = new Map();   // tegel -> [[x, y, z, 0], ...]
      s.queued = new Set();    // blokindexen die al op de lijst staan
      s.flush = 0;
      s.hurt = 0;
      s.warn = 0;
      s.perHit = 1 / (ZONNEVLAM.seconden * ctx.tps * Math.min(1, ZONNEVLAM.kolommen / (sx * sz)));
      ctx.lucht?.tint(ZONNEVLAM.tint, ZONNEVLAM.tintMate);
      ctx.lucht?.zonnevlam?.(1);
    },

    tick(ctx, s) {
      const w = ctx.world;
      const [sx, , sz] = w.size;
      const area = sx * sz;
      const blocks = w.blocks, roof = w.roof;

      // Zon op willekeurige kolommen: alleen het bovenste blok.
      for (let h = 0; h < ZONNEVLAM.kolommen; h++) {
        const c = (Math.random() * area) | 0;
        const top = roof[c];
        if (!top) continue;
        const i = (top - 1) * area + c;
        const b = blocks[i];
        const st = s.sterkte[b];
        if (st === Infinity || s.queued.has(i)) continue;
        s.dose[c] += s.perHit * s.snel[b] * (0.5 + Math.random());
        if (s.dose[c] < st) continue;
        const x = c % sx, z = (c / sx) | 0;
        // Brandbaar (hout, wol, bladeren, planten): het blok vliegt echt in brand (ctx.vuur, met vlammen en uitspreiden) en is
        // weg als het opgebrand is. Lukt dat niet (brandt al, water ernaast), dan blijft het staan en probeert de zon het later
        // opnieuw. Hooguit `vuurMax` brandende blokken: de rest van het vuur blijft over voor andere rampen (meteoren).
        if (s.snel[b] > 1 && ctx.vuur) {
          if (ctx.vuur.aantal >= ZONNEVLAM.vuurMax) continue;   // dosis blijft staan: straks opnieuw
          s.dose[c] = 0;
          ctx.vuur.ontsteek(x, top - 1, z, 'zonnevlam');
          continue;
        }
        s.dose[c] = 0;
        const tile = ((z / ZONNEVLAM.tegel) | 0) * s.tilesX + ((x / ZONNEVLAM.tegel) | 0);
        let list = s.pending.get(tile);
        if (!list) s.pending.set(tile, list = []);
        list.push([x, top - 1, z, 0]);
        s.queued.add(i);
      }

      // Hooguit één tegel tegelijk echt weghalen: de oudste (Map houdt de volgorde van toevoegen aan).
      if (++s.flush >= ZONNEVLAM.flushElke && s.pending.size) {
        s.flush = 0;
        const [tile, list] = s.pending.entries().next().value;
        s.pending.delete(tile);
        const fx = ctx.effecten;
        for (let k = 0; k < list.length; k++) {
          const [x, y, z] = list[k];
          s.queued.delete((y * sz + z) * sx + x);
          if (fx && k < ZONNEVLAM.kruimelMax) fx.kruimels(x, y, z, ZONNEVLAM.kruimels);
        }
        ctx.change(list, { settle: ZONNEVLAM.bezinken });
      }

      // Speler: hoofd of midden in de zon = in brand plus extra schade.
      const p = ctx.player();
      if (s.hurt > 0) s.hurt--;
      if (!p || p.dead) { ctx.hud?.zon?.(false); return; }

      // Rond de speler: brandbare blokken in de zon roken en vlammen een beetje (alleen beeld), zodat je de
      // Zonnevlam ziet waar je ook loopt of kijkt. Rook die verder weg is zou je toch niet zien.
      const fx = ctx.effecten;
      if (fx) {
        const R = ZONNEVLAM.rookRond;
        for (let k = 0; k < ZONNEVLAM.rookPerTick; k++) {
          const x = Math.floor(p.pos.x + (Math.random() * 2 - 1) * R), z = Math.floor(p.pos.z + (Math.random() * 2 - 1) * R);
          if (x < 0 || z < 0 || x >= sx || z >= sz) continue;
          const c = z * sx + x, top = roof[c];
          if (!top || s.snel[blocks[(top - 1) * area + c]] === 1) continue;   // alleen brandbaar
          fx.rookje(x + 0.5, top, z + 0.5);
          fx.vonken?.(x + 0.5, top, z + 0.5, 2, ZONNEVLAM.vlamKleur);
        }
      }

      const inZon = w.roofAt(Math.floor(p.pos.x), Math.floor(p.pos.z)) <= p.pos.y + 1.62;
      ctx.hud?.zon?.(inZon);
      if (inZon) {
        p.ontsteek(ZONNEVLAM.brand * ctx.tps, 'zonnevlam');
        if (s.hurt <= 0) { s.hurt = ZONNEVLAM.schadeElke; p.damage(ZONNEVLAM.schade, 'zonnevlam'); }
        if (--s.warn <= 0) { s.warn = 30; ctx.hud?.actionBar([['ZONNEVLAM! Zoek schaduw!', 'oranje']], 1.6); }
      } else s.warn = 0;
    },

    stop(ctx) {
      ctx.lucht?.tint(null);
      ctx.lucht?.zonnevlam?.(0);
      ctx.hud?.zon?.(false);
    },
  };
}
