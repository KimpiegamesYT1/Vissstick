// Zuurregen (Acid Rain): zure regen valt overal waar geen dak is.
// - Wie geen dak boven zijn hoofd heeft (world.roof: hoogste blok in de kolom dat regen tegenhoudt), krijgt schade.
// - Blokken die bovenaan hun kolom liggen, lossen langzaam op: zwak materiaal (bladeren, wol, glas, hout) eerst,
//   steen en metaal houden het lang vol, onbreekbaar nooit. Water beschermt wat eronder ligt.
//
// Zuinig met rekenwerk (zie docs/disasters/rampen.md):
// - Per tick krijgt een klein deel van de kolommen een willekeurige dosis zuur (alleen getallen optellen).
// - Blokken die op zijn, worden pas per tegel van 16×16 echt weggehaald, en hooguit één tegel per `flushElke` ticks:
//   zo wordt het licht steeds in een klein gebied herberekend en een chunk na een tijdje (bezinken) één keer herbouwd.
// - De regen zelf tekent de pagina (ctx.lucht.regen, zie js/regen.js), helemaal op de videokaart.
// Nog niet: Hard Hat (powerup).

export const ZUURREGEN = {
  raak: 0.05,           // deel van de kolommen dat per tick zuur krijgt
  seconden: 45,         // zo lang houdt sterkte 1 het gemiddeld vol (hout); wol/glas ±23 s, steen ±2¼ min, metaal ±4½ min
  tegel: 16,
  flushElke: 4,         // ticks tussen het weghalen van twee tegels
  bezinken: 1200,       // ms: chunks pas herbouwen als er even niets meer in verandert
  schade: 2,            // een heel hartje, meteen als je in het zuur komt ...
  schadeElke: 20,       // ... en daarna elke zoveel ticks. De wachttijd loopt door onder een dak,
                        // dus even schuilen en weer de regen in helpt niet om schade te ontlopen.
  kleur: 0x9ee86a,      // kleur van de regen
  lucht: 0x9fb38a,      // groengrijze lucht
};

export function zuurregen() {
  return {
    id: 'zuurregen',
    naam: 'Zuurregen',
    soort: 'primair',
    kleur: 'groen',
    tekst: 'Zoek een dak boven je hoofd!',

    start(ctx, s) {
      const w = ctx.world;
      const [sx, , sz] = w.size;
      // Sterkte per paletblok (Infinity = lost niet op: lucht, water, lava, onbreekbaar).
      s.sterkte = w.info.map(b => {
        const st = b.material?.sterkte;
        return b.air || b.material?.vloeibaar || !(st > 0) ? Infinity : st;
      });
      s.dose = new Float32Array(sx * sz);
      s.tilesX = Math.ceil(sx / ZUURREGEN.tegel);
      s.pending = new Map();   // tegel -> [[x, y, z, 0], ...]
      s.queued = new Set();    // blokindexen die al op de lijst staan
      s.flush = 0;
      s.hurt = 0;
      s.warn = 0;
      s.perHit = 1 / (ZUURREGEN.seconden * ctx.tps * ZUURREGEN.raak);
      ctx.lucht?.regen(ZUURREGEN.kleur);
      ctx.lucht?.tint(ZUURREGEN.lucht, 0.7);
    },

    tick(ctx, s) {
      const w = ctx.world;
      const [sx, , sz] = w.size;
      const area = sx * sz;

      // Zuur op willekeurige kolommen.
      const hits = Math.ceil(area * ZUURREGEN.raak);
      for (let h = 0; h < hits; h++) {
        const c = (Math.random() * area) | 0;
        const top = w.roof[c];
        if (!top) continue;
        const i = (top - 1) * area + c;
        if (s.queued.has(i)) continue;
        const st = s.sterkte[w.blocks[i]];
        if (st === Infinity) continue;
        s.dose[c] += s.perHit * (0.5 + Math.random());
        if (s.dose[c] < st) continue;
        s.dose[c] = 0;
        const x = c % sx, z = (c / sx) | 0;
        const tile = ((z / ZUURREGEN.tegel) | 0) * s.tilesX + ((x / ZUURREGEN.tegel) | 0);
        let list = s.pending.get(tile);
        if (!list) s.pending.set(tile, list = []);
        list.push([x, top - 1, z, 0]);
        s.queued.add(i);
      }

      // Hooguit één tegel tegelijk echt weghalen: de oudste (Map houdt de volgorde van toevoegen aan).
      if (++s.flush >= ZUURREGEN.flushElke && s.pending.size) {
        s.flush = 0;
        const [tile, list] = s.pending.entries().next().value;
        s.pending.delete(tile);
        for (const [x, y, z] of list) s.queued.delete((y * sz + z) * sx + x);
        ctx.change(list, { settle: ZUURREGEN.bezinken });
      }

      // Schade zonder dak boven je hoofd.
      const p = ctx.player();
      if (s.hurt > 0) s.hurt--;   // ticks tot er weer schade kan komen
      if (!p || p.dead) return;
      const exposed = w.roofAt(Math.floor(p.pos.x), Math.floor(p.pos.z)) <= p.pos.y + 1.62;
      if (exposed) {
        if (s.hurt <= 0) { s.hurt = ZUURREGEN.schadeElke; p.damage(ZUURREGEN.schade, 'zuurregen'); }
        if (--s.warn <= 0) { s.warn = 30; ctx.hud?.actionBar([['Zuur! Zoek een dak!', 'groen']], 1.6); }
      } else s.warn = 0;
    },

    stop(ctx) {
      ctx.lucht?.regen(null);
      ctx.lucht?.tint(null);
    },
  };
}
