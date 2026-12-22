// Items in de oefenmodus (?lokaal): dezelfde spelregels als online (logica.js), maar dan in de browser met één speler 'jij'.
// De echte itemplekken staan alleen op de server; hier liggen de items op daken en vloeren verspreid over de map.
import { Items } from './logica.js';

const AANTAL = 60;

function plekken(world) {
  const [sx, , sz] = world.size, uit = [];
  for (let k = 0; k < AANTAL * 20 && uit.length < AANTAL; k++) {
    const x = Math.floor(Math.random() * sx), z = Math.floor(Math.random() * sz), y = world.roofAt(x, z);
    if (y > 0) uit.push({ x: x + 0.5, y: y + 1, z: z + 0.5, niveau: 1 + k % 3 });   // logica.js slaat plekken waar je niet kunt staan over
  }
  return uit;
}

export function startOefenItems(rampen, world) {
  const naarBrowser = b => rampen.luisteraars.get('items')?.(b);
  const ctx = rampen.serverCtx({ def: { id: 'items', ontvang: (_, __, b) => naarBrowser(b) }, state: {} });
  const items = new Items(ctx, {
    plekken: plekken(world),
    rampen: () => [...rampen.active].filter(([, e]) => e.sctx).map(([id, e]) => ({ id, server: e.def.server, ctx: e.sctx, state: e.sstate })),
  });
  rampen.items = items;
  ctx.naloop('items', () => { items.tick(); });
  return items;
}
