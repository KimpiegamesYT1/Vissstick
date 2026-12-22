/**
 * Disasters: items op de server (docs/disasters/items.md). De spelregels staan in web/disasters/js/items/logica.js; hier alleen
 * de itemplekken per map en de koppeling aan ServerRampen (rampen.js).
 *
 * startItems(rampen) hangt de items als 'naloop' aan de rampen van deze ronde: dan tikken ze mee en krijgen laatkomers de
 * toestand. Berichten { t: 'ramp', id: 'items', b } geeft rampen.js door aan rampen.items. Een nieuwe wereld ruimt alles op.
 */
const fs = require('fs');
const path = require('path');
const { Items } = require('../../web/disasters/js/items/logica.js');

const DIR = path.join(__dirname, 'itemplekken');
const cache = new Map();

function plekkenVan(mapId) {
  if (!/^[a-z0-9-]+$/.test(mapId || '')) return [];
  if (!cache.has(mapId)) {
    let p = [];
    try { p = JSON.parse(fs.readFileSync(path.join(DIR, `${mapId}.json`), 'utf8')).plekken; } catch { /* map zonder plekken: geen items */ }
    cache.set(mapId, Array.isArray(p) ? p : []);
  }
  return cache.get(mapId);
}

/** opGebruik(soort, aantal): een item is gebruikt (anoniem, voor de meting).
 *  @param {import('./rampen').ServerRampen} rampen  @returns {Items | null} (null = geen wereld of geen plekken) */
function startItems(rampen, { random = rampen.random, opGebruik, plekken = plekkenVan(rampen.world?.header.id) } = {}) {
  if (!rampen.world || !plekken.length) return null;
  const ctx = rampen.ctxVoor({ def: { id: 'items' } });
  const items = new Items(ctx, {
    plekken, random, opGebruik,
    rampen: () => { const uit = []; for (const [id, e] of rampen.active) uit.push({ id, server: e.def.server, ctx: e.ctx, state: e.state }); return uit; },
  });
  ctx.naloop('items', () => { items.tick(); }, { toestand: () => items.toestand() });
  rampen.items = items;
  return items;
}

module.exports = { startItems, plekkenVan };
