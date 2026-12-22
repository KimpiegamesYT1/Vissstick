/**
 * Snackmaster
 * Je staat zelf in een 3D-loempiakraam: snacks frituren, sauzen erop en aan klanten verkopen. De klant betaalt in punten.
 *
 * Het bakken gebeurt in de browser (elke snack heeft zijn eigen baktijd in het vet). De server is de baas over het geld:
 * hij verzint de bestellingen, bepaalt hoe vaak er een klant komt, controleert of het bakje klopt en rekent de prijs uit.
 * Met de tijden hieronder kan een script dus nooit meer verdienen dan er klanten komen.
 *
 * Een kraam (dienst) staat in het geheugen; na een herstart opent de pagina vanzelf een nieuwe. Stats staan in de database.
 */

const crypto = require('crypto');
const { getDatabase } = require('../database');
const casino = require('./casino');

const TRAY_SIZE = 10;                 // zoveel snacks passen er in een bakje
const CALM_MS = 100 * 1000;           // rustig…
const RUSH_MS = 45 * 1000;            // …en dan rush hour, en weer opnieuw
const RUSH_BONUS = 1.5;
const TIP_RATE = 0.4;                 // maximale fooi: snel geholpen en alles goudbruin
const CALM = { intervalMs: 14000, maxOpen: 3, patienceMs: 100000 };
const RUSH = { intervalMs: 8500, maxOpen: 4, patienceMs: 70000 };
const GRACE_MS = 4000;                // speling voor een trage verbinding
const MIN_SERVE_MS = 3000;            // sneller dan dit (+ per snack) kan een mens geen bakje vullen
const MIN_SERVE_PER_SNACK_MS = 350;
const MAX_IDLE_MS = 30 * 60 * 1000;

// level = vanaf welk niveau hij op de kaart staat, fryMs = tot goudbruin, sauces = wat erbij past
const SNACKS = [
  { key: 'loempia_kip', name: 'Loempia kip', price: 2, fryMs: 9000, level: 1, weight: 5, sauces: ['zoet', 'zout', 'chili', 'ketjap'] },
  { key: 'loempia_groente', name: 'Loempia groente', price: 2, fryMs: 8000, level: 1, weight: 4, sauces: ['zoet', 'zout', 'chili', 'ketjap'] },
  { key: 'bitterbal', name: 'Bitterbal', price: 1, fryMs: 7500, level: 1, weight: 3, sauces: ['zout', 'mayo'] },
  { key: 'loempia_garnaal', name: 'Loempia garnaal', price: 3, fryMs: 8500, level: 2, weight: 4, sauces: ['zoet', 'zout', 'chili'] },
  { key: 'friet', name: 'Friet', price: 2, fryMs: 9500, level: 3, weight: 3, sauces: ['zout', 'mayo', 'curry', 'sate', 'uitjes'] },
  { key: 'frikandel', name: 'Frikandel', price: 2, fryMs: 10000, level: 4, weight: 3, sauces: ['mayo', 'curry', 'uitjes'] },
  { key: 'vlammetjes', name: 'Vlammetje', price: 2, fryMs: 7000, level: 5, weight: 3, sauces: ['zoet', 'chili'] },
  { key: 'kroket', name: 'Kroket', price: 2, fryMs: 11000, level: 6, weight: 3, sauces: ['mayo', 'zout'] },
  { key: 'pisang', name: 'Pisang goreng', price: 3, fryMs: 7500, level: 7, weight: 2, sweet: true, sauces: ['suiker'] },
  { key: 'kaassouffle', name: 'Kaassoufflé', price: 2, fryMs: 9500, level: 8, weight: 3, sauces: ['zout', 'chili', 'curry'] },
  { key: 'nuggets', name: 'Kipnugget', price: 2, fryMs: 7500, level: 9, weight: 3, sauces: ['zoet', 'mayo', 'curry', 'zout'] },
  { key: 'bamischijf', name: 'Bamischijf', price: 3, fryMs: 11500, level: 10, weight: 3, sauces: ['ketjap', 'sate', 'chili', 'uitjes'] },
  { key: 'kibbeling', name: 'Kibbeling', price: 3, fryMs: 8000, level: 11, weight: 3, sauces: ['zout', 'mayo'] },
  { key: 'uienring', name: 'Uienring', price: 2, fryMs: 6500, level: 12, weight: 2, sauces: ['zout', 'mayo', 'chili'] },
  { key: 'mexicano', name: 'Mexicano', price: 3, fryMs: 12000, level: 13, weight: 3, sauces: ['chili', 'mayo', 'uitjes', 'curry'] },
  { key: 'oliebol', name: 'Oliebol', price: 3, fryMs: 10500, level: 14, weight: 2, sweet: true, sauces: ['suiker'] }
];
const TOPPINGS = [
  { key: 'zoet', name: 'Zoete saus', level: 1 },
  { key: 'zout', name: 'Zout', level: 1 },
  { key: 'chili', name: 'Chilisaus', level: 2 },
  { key: 'mayo', name: 'Mayonaise', level: 3 },
  { key: 'curry', name: 'Curry', level: 4 },
  { key: 'ketjap', name: 'Ketjap', level: 5 },
  { key: 'suiker', name: 'Poedersuiker', level: 7 },
  { key: 'uitjes', name: 'Uitjes', level: 8 },
  { key: 'sate', name: 'Satésaus', level: 10 }
];
const SNACK_BY_KEY = Object.fromEntries(SNACKS.map(s => [s.key, s]));
const TOPPING_BY_KEY = Object.fromEntries(TOPPINGS.map(t => [t.key, t]));
const MAX_LEVEL = Math.max(...SNACKS.map(s => s.level));

// Aantal geholpen klanten dat je nodig hebt voor een niveau: 0, 3, 7, 12, 18, 25, …
const servedForLevel = level => ((level - 1) * (level + 4)) / 2;
function levelFor(served) {
  let level = 1;
  while (level < MAX_LEVEL && served >= servedForLevel(level + 1)) level++;
  return level;
}

// userId -> { id, startedAt, lastIssueAt, lastSeen, streak, orders: Map<orderId, order> }
const stalls = new Map();

setInterval(() => {
  const now = Date.now();
  for (const [userId, stall] of stalls) if (now - stall.lastSeen > MAX_IDLE_MS) stalls.delete(userId);
}, 60 * 1000).unref();

function phaseOf(stall, now) {
  const t = (now - stall.startedAt) % (CALM_MS + RUSH_MS);
  return t < CALM_MS ? { rush: false, leftMs: CALM_MS - t } : { rush: true, leftMs: CALM_MS + RUSH_MS - t };
}

function getConfig() {
  return {
    traySize: TRAY_SIZE, rushBonus: RUSH_BONUS, calmMs: CALM_MS, rushMs: RUSH_MS, maxLevel: MAX_LEVEL,
    snacks: SNACKS.map(({ key, name, price, fryMs, level, sauces }) => ({ key, name, price, fryMs, level, sauces })),
    toppings: TOPPINGS
  };
}

function getStats(userId) {
  const row = getDatabase().prepare(`
    SELECT customers_served, customers_missed, snacks_sold, snacks_burnt, points_earned, best_order, best_streak
    FROM snackmaster_stats WHERE user_id = ?`).get(userId)
    || { customers_served: 0, customers_missed: 0, snacks_sold: 0, snacks_burnt: 0, points_earned: 0, best_order: 0, best_streak: 0 };
  const level = levelFor(row.customers_served);
  return {
    served: row.customers_served, missed: row.customers_missed, snacks: row.snacks_sold, burnt: row.snacks_burnt,
    earned: row.points_earned, bestOrder: row.best_order, bestStreak: row.best_streak,
    level, levelFrom: servedForLevel(level), levelTo: level < MAX_LEVEL ? servedForLevel(level + 1) : null
  };
}

function bumpStats(user, { served = 0, missed = 0, snacks = 0, burnt = 0, points = 0, streak = 0 }) {
  getDatabase().prepare(`
    INSERT INTO snackmaster_stats (user_id, username, customers_served, customers_missed, snacks_sold, snacks_burnt, points_earned, best_order, best_streak, last_played)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(user_id) DO UPDATE SET
      username = excluded.username,
      customers_served = customers_served + excluded.customers_served,
      customers_missed = customers_missed + excluded.customers_missed,
      snacks_sold = snacks_sold + excluded.snacks_sold,
      snacks_burnt = snacks_burnt + excluded.snacks_burnt,
      points_earned = points_earned + excluded.points_earned,
      best_order = MAX(best_order, excluded.best_order),
      best_streak = MAX(best_streak, excluded.best_streak),
      last_played = excluded.last_played
  `).run(user.id, user.username, served, missed, snacks, burnt, points, points, streak);
}

function pickWeighted(list) {
  let roll = crypto.randomInt(0, list.reduce((sum, s) => sum + s.weight, 0));
  for (const s of list) {
    if (roll < s.weight) return s;
    roll -= s.weight;
  }
  return list[0];
}

function pickSome(list, count) {
  const pool = [...list];
  const out = [];
  while (pool.length && out.length < count) out.push(pool.splice(crypto.randomInt(0, pool.length), 1)[0]);
  return out;
}

/** Een bestelling die past bij het niveau: hoe verder je bent, hoe meer soorten en hoe groter */
function makeOrder(level, first, rush) {
  // De allereerste klant bestelt de klassieker
  if (first) return { lines: [{ snack: 'loempia_kip', qty: 4 }], toppings: ['zoet', 'zout'] };

  const menu = SNACKS.filter(s => s.level <= level);
  const newest = menu.filter(s => s.level === level);
  // Net iets nieuws op de kaart? Dan willen mensen dat ook proeven
  const main = level > 1 && crypto.randomInt(0, 4) === 0 ? newest[crypto.randomInt(0, newest.length)] : pickWeighted(menu);
  const partners = menu.filter(s => s !== main && Boolean(s.sweet) === Boolean(main.sweet));
  const kindRoll = crypto.randomInt(0, 100);
  const kinds = level < 2 ? (kindRoll < 25 ? 2 : 1) : kindRoll < 45 ? 1 : kindRoll < 85 || level < 5 ? 2 : 3;
  const chosen = [main];
  while (chosen.length < kinds) {
    const rest = partners.filter(s => !chosen.includes(s));
    if (!rest.length) break;
    chosen.push(pickWeighted(rest));
  }

  const maxTotal = Math.min(TRAY_SIZE, (rush ? 5 : 4) + Math.floor(level / 3));
  let left = maxTotal;
  const lines = chosen.map((s, i) => {
    const reserve = chosen.length - i - 1;
    const qty = crypto.randomInt(1, Math.max(1, Math.min(6, left - reserve)) + 1);
    left -= qty;
    return { snack: s.key, qty };
  });

  // Sauzen die bij de eerste snack passen (zout mag overal bij)
  const sauces = main.sauces.filter(key => TOPPING_BY_KEY[key].level <= level);
  const sauceRoll = crypto.randomInt(0, 100);
  const toppings = pickSome(sauces, sauceRoll < 15 ? 0 : sauceRoll < 65 ? 1 : 2);
  return { lines, toppings };
}

const orderPrice = lines => lines.reduce((sum, line) => sum + SNACK_BY_KEY[line.snack].price * line.qty, 0);

/** Klanten die te lang moesten wachten zijn weg */
function dropExpired(user, stall, now) {
  let missed = 0;
  for (const [id, order] of stall.orders) {
    if (now - order.issuedAt > order.patienceMs + GRACE_MS) { stall.orders.delete(id); missed++; }
  }
  if (missed) {
    stall.streak = 0;
    bumpStats(user, { missed });
  }
}

const unknownStall = () => ({ ok: false, code: 'closed', message: 'Je kraam is dicht. Open hem opnieuw.' });

function getStall(user, stallId, now) {
  const stall = stalls.get(user.id);
  if (!stall || stall.id !== String(stallId || '')) return null;
  stall.lastSeen = now;
  return stall;
}

/** Kraam openen (een kraam in een ander tabblad gaat dan dicht) */
function open(user) {
  casino.getOrCreateUser(user.id, user.username);
  const now = Date.now();
  // De klantentimer loopt door: steeds opnieuw openen levert geen extra klanten op
  const before = stalls.get(user.id);
  const stall = {
    id: crypto.randomBytes(8).toString('hex'), startedAt: now, lastSeen: now,
    lastIssueAt: before ? before.lastIssueAt : 0, streak: 0, orders: new Map()
  };
  stalls.set(user.id, stall);
  return { ok: true, message: '', stall: stall.id, phase: phaseOf(stall, now), stats: getStats(user.id) };
}

/** De volgende klant */
function next(user, stallId) {
  const now = Date.now();
  const stall = getStall(user, stallId, now);
  if (!stall) return unknownStall();
  dropExpired(user, stall, now);
  const phase = phaseOf(stall, now);
  const pace = phase.rush ? RUSH : CALM;
  if (stall.orders.size >= pace.maxOpen) return { ok: false, code: 'full', retryMs: 1500, phase, message: 'De rij staat vol.' };
  const wait = stall.lastIssueAt + pace.intervalMs - now;
  if (wait > 0) return { ok: false, code: 'wait', retryMs: wait, phase, message: 'De volgende klant komt eraan.' };

  const { level, served } = getStats(user.id);
  const order = {
    id: crypto.randomBytes(8).toString('hex'), ...makeOrder(level, served === 0 && !stall.orders.size, phase.rush),
    issuedAt: now, patienceMs: pace.patienceMs, rush: phase.rush
  };
  stall.orders.set(order.id, order);
  stall.lastIssueAt = now;
  return {
    ok: true, message: '', phase, nextInMs: pace.intervalMs,
    order: {
      id: order.id, lines: order.lines, toppings: order.toppings, patienceMs: order.patienceMs, rush: order.rush,
      price: orderPrice(order.lines), look: crypto.randomInt(1, 2 ** 31)
    }
  };
}

function sameTray(order, items, toppings) {
  if (!items || typeof items !== 'object' || Array.isArray(items) || !Array.isArray(toppings)) return false;
  const keys = Object.keys(items);
  if (keys.length !== order.lines.length || !order.lines.every(l => Object.hasOwn(items, l.snack) && items[l.snack] === l.qty)) return false;
  return toppings.length === order.toppings.length && new Set(toppings).size === toppings.length
    && order.toppings.every(t => toppings.includes(t));
}

/**
 * Bakje aan de klant geven: klopt het, dan betaalt hij (prijs + fooi, in rush hour × RUSH_BONUS)
 * @param {{stall: string, order: string, items: Record<string, number>, toppings: string[], quality: number, burnt: number}} body
 */
function serve(user, body) {
  const now = Date.now();
  const stall = getStall(user, body.stall, now);
  if (!stall) return unknownStall();
  dropExpired(user, stall, now);
  const order = stall.orders.get(String(body.order || ''));
  if (!order) return { ok: false, code: 'gone', message: 'Deze klant is al weg.' };
  if (!sameTray(order, body.items, body.toppings)) return { ok: false, code: 'wrong', message: 'Dit is niet wat de klant besteld heeft.' };
  const count = order.lines.reduce((sum, l) => sum + l.qty, 0);
  const age = now - order.issuedAt;
  if (age < MIN_SERVE_MS + MIN_SERVE_PER_SNACK_MS * count) return { ok: false, code: 'fast', message: 'Rustig aan, de klant zoekt zijn geld nog.' };

  stall.orders.delete(order.id);
  stall.streak++;
  const quality = Math.min(1, Math.max(0, Number(body.quality) || 0));
  // De eerste 40% van het geduld kost geen fooi, daarna loopt hij terug
  const patience = Math.min(1, Math.max(0, (1 - age / order.patienceMs) / 0.6));
  const factor = order.rush ? RUSH_BONUS : 1;
  const price = Math.round(orderPrice(order.lines) * factor);
  const tip = Math.round(orderPrice(order.lines) * factor * TIP_RATE * quality * patience);
  const points = price + tip;
  const burnt = Math.min(50, Math.max(0, Math.floor(Number(body.burnt) || 0)));

  return getDatabase().transaction(() => {
    const before = getStats(user.id).level;
    casino.addBalance(user.id, user.username, points, 'Snackmaster');
    bumpStats(user, { served: 1, snacks: count, burnt, points, streak: stall.streak });
    const stats = getStats(user.id);
    return { ok: true, message: '', price, tip, points, streak: stall.streak, stats, levelUp: stats.level > before, phase: phaseOf(stall, now) };
  })();
}

/** Kraam sluiten: wie er nog staat, gaat naar huis (telt niet als gemist) */
function close(user, stallId) {
  const stall = getStall(user, stallId, Date.now());
  // De kraam blijft bestaan zonder klanten, zodat de klantentimer blijft gelden
  if (stall) { stall.orders.clear(); stall.id = crypto.randomBytes(8).toString('hex'); }
  return { ok: true, message: '', stats: getStats(user.id) };
}

module.exports = {
  SNACKS, TOPPINGS, TRAY_SIZE, CALM_MS, RUSH_MS, CALM, RUSH, GRACE_MS, MAX_LEVEL, RUSH_BONUS, TIP_RATE,
  levelFor, servedForLevel, makeOrder, orderPrice,
  getConfig, getStats, open, next, serve, close
};
