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
const TIP_RATE = 0.33;                // maximale fooi: snel geholpen en alles goudbruin
const RUSH_LEVEL = 3;                 // pas vanaf dit niveau is er rush hour
// Tempo: [op niveau 1, vanaf niveau PACE_LEVEL], daartussen loopt het gelijkmatig op
const PACE_LEVEL = 12;
const CALM = { intervalMs: [19000, 15000], patienceMs: [160000, 110000] };
const RUSH = { intervalMs: [14000, 8800], patienceMs: [130000, 80000] };
// Lukt het even niet, dan wordt het vanzelf rustiger: tussenpoos en geduld × ease
const EASE_MISS = 0.25;
const EASE_SERVE = 0.05;
const EASE_MAX = 1.8;
const TUTORIAL_PATIENCE_MS = 300000;  // de allereerste klant heeft alle tijd
const FULL_RETRY_MS = 1500;
const GRACE_MS = 4000;                // speling voor een trage verbinding
const MIN_SERVE_MS = 3000;            // sneller dan dit (+ per snack) kan een mens geen bakje vullen
const MIN_SERVE_PER_SNACK_MS = 350;
const MAX_IDLE_MS = 30 * 60 * 1000;
const STAR_EVERY = 150;               // na het hoogste niveau: elke zoveel klanten een meesterster
const BOOK_GOALS = [50, 250, 1000];   // snackboek: mijlpalen per snack
const MAX_PAID = 50;                  // zoveel betaalde bestellingen onthouden we per kraam (voor een herhaald verzoek)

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

// Aantal geholpen klanten dat je nodig hebt voor een niveau: 0, 3, 14, 36, 68, 112, …
const servedForLevel = level => Math.round(3 * (level - 1) ** 2.25);
// De eerste versie ging sneller: 0, 3, 7, 12, 18, … Wie toen speelde houdt zijn niveau (level_floor, zie database/index.js)
const oldServedForLevel = level => ((level - 1) * (level + 4)) / 2;
function levelFor(served, floor = 1) {
  let level = 1;
  while (level < MAX_LEVEL && served >= servedForLevel(level + 1)) level++;
  return Math.min(MAX_LEVEL, Math.max(level, floor));
}

const mix = ([from, to], k) => Math.round(from + (to - from) * k);
/** Hoe snel klanten komen, hoe lang ze wachten en hoeveel er tegelijk staan */
function paceFor(level, rush, ease = 1) {
  const k = Math.min(1, (level - 1) / (PACE_LEVEL - 1)), pace = rush ? RUSH : CALM;
  return {
    intervalMs: Math.round(mix(pace.intervalMs, k) * ease),
    patienceMs: Math.round(mix(pace.patienceMs, k) * ease),
    maxOpen: level < 4 ? 2 : rush && level >= 8 ? 4 : 3
  };
}

// userId -> { id, startedAt, lastIssueAt, lastSeen, pausedAt, level, ease, streak, orders: Map<orderId, order>, paid: Map<orderId, resultaat> }
const stalls = new Map();

setInterval(() => {
  const now = Date.now();
  for (const [userId, stall] of stalls) if (now - stall.lastSeen > MAX_IDLE_MS) stalls.delete(userId);
}, 60 * 1000).unref();

/** De klok van de kraam: die staat stil tijdens een pauze */
const clockOf = (stall, now) => stall.pausedAt === null ? now : stall.pausedAt;

function phaseOf(stall, at) {
  const paused = stall.pausedAt !== null;
  if (stall.level < RUSH_LEVEL) return { rush: false, leftMs: null, paused };
  const t = (at - stall.startedAt) % (CALM_MS + RUSH_MS);
  return t < CALM_MS ? { rush: false, leftMs: CALM_MS - t, paused } : { rush: true, leftMs: CALM_MS + RUSH_MS - t, paused };
}

/** Rush hour begint zodra je er het niveau voor hebt, en dan eerst met een volle rustperiode */
function setLevel(stall, level, at) {
  if (stall.level < RUSH_LEVEL && level >= RUSH_LEVEL) stall.startedAt = at;
  stall.level = level;
}

/** Over hoeveel ms de volgende klant mag komen; wisselt de drukte tussendoor, dan telt het tempo van daarna */
function waitFor(stall, at) {
  const phase = phaseOf(stall, at);
  const wait = rush => stall.lastIssueAt + paceFor(stall.level, rush, stall.ease).intervalMs - at;
  const left = wait(phase.rush);
  return phase.leftMs === null || left < phase.leftMs ? left : Math.max(phase.leftMs, wait(!phase.rush));
}

function getConfig() {
  return {
    traySize: TRAY_SIZE, rushBonus: RUSH_BONUS, calmMs: CALM_MS, rushMs: RUSH_MS, maxLevel: MAX_LEVEL,
    rushLevel: RUSH_LEVEL, bookGoals: BOOK_GOALS, starEvery: STAR_EVERY,
    snacks: SNACKS.map(({ key, name, price, fryMs, level, sauces }) => ({ key, name, price, fryMs, level, sauces })),
    toppings: TOPPINGS
  };
}

function getStats(userId) {
  const row = getDatabase().prepare(`
    SELECT customers_served, customers_missed, snacks_sold, snacks_burnt, points_earned, best_order, best_streak, level_floor
    FROM snackmaster_stats WHERE user_id = ?`).get(userId)
    || { customers_served: 0, customers_missed: 0, snacks_sold: 0, snacks_burnt: 0, points_earned: 0, best_order: 0, best_streak: 0, level_floor: 1 };
  const served = row.customers_served, floor = row.level_floor;
  const level = levelFor(served, floor);
  // Een behouden niveau begon bij het aantal klanten van toen, anders zou de voortgang negatief zijn
  const levelFrom = level === floor ? Math.min(servedForLevel(level), oldServedForLevel(level)) : servedForLevel(level);
  const top = level === MAX_LEVEL;
  const stars = top ? Math.max(0, Math.floor((served - levelFrom) / STAR_EVERY)) : 0;
  const book = Object.fromEntries(getDatabase().prepare('SELECT snack, count FROM snackmaster_book WHERE user_id = ?').all(userId).map(b => [b.snack, b.count]));
  return {
    served: row.customers_served, missed: row.customers_missed, snacks: row.snacks_sold, burnt: row.snacks_burnt,
    earned: row.points_earned, bestOrder: row.best_order, bestStreak: row.best_streak,
    level, levelFrom, levelTo: top ? null : servedForLevel(level + 1),
    stars, starFrom: top ? levelFrom + stars * STAR_EVERY : 0, starTo: top ? levelFrom + (stars + 1) * STAR_EVERY : null, book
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

/** Snackboek: hoeveel je van elke snack verkocht hebt */
function bumpBook(userId, lines) {
  const add = getDatabase().prepare(`
    INSERT INTO snackmaster_book (user_id, snack, count) VALUES (?, ?, ?)
    ON CONFLICT(user_id, snack) DO UPDATE SET count = count + excluded.count`);
  for (const line of lines) add.run(userId, line.snack, line.qty);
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

  // Vanaf niveau 9 worden bestellingen niet groter meer, alleen gevarieerder: anders loopt de verdienste per uur te hard op
  const maxTotal = Math.min(TRAY_SIZE, (rush ? 5 : 4) + Math.min(3, Math.floor(level / 3)));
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
function dropExpired(user, stall, at) {
  let missed = 0;
  for (const [id, order] of stall.orders) {
    if (at - order.issuedAt > order.patienceMs + GRACE_MS) { stall.orders.delete(id); missed++; }
  }
  if (missed) {
    stall.streak = 0;
    stall.ease = Math.min(EASE_MAX, stall.ease + EASE_MISS * missed);
    bumpStats(user, { missed });
  }
}

const unknownStall = () => ({ ok: false, code: 'closed', message: 'Je kraam is dicht. Open hem opnieuw.' });

function getStall(user, stallId, now) {
  const stall = stalls.get(user.id);
  if (!stall || stall.id !== String(stallId || '')) return null;
  if (now - stall.lastSeen > MAX_IDLE_MS) { stalls.delete(user.id); return null; }
  stall.lastSeen = now;
  return stall;
}

/** Kraam openen (een kraam in een ander tabblad gaat dan dicht) */
function open(user) {
  casino.getOrCreateUser(user.id, user.username);
  const now = Date.now();
  // De klantentimer loopt door: steeds opnieuw openen levert geen extra klanten op
  const before = stalls.get(user.id);
  const stats = getStats(user.id);
  const stall = {
    id: crypto.randomBytes(8).toString('hex'), startedAt: now, lastSeen: now, pausedAt: null, level: stats.level,
    lastIssueAt: before ? before.lastIssueAt : 0, ease: before ? before.ease : 1, streak: 0, orders: new Map(), paid: new Map()
  };
  stalls.set(user.id, stall);
  return { ok: true, message: '', stall: stall.id, phase: phaseOf(stall, now), stats };
}

/** De volgende klant */
function next(user, stallId) {
  const now = Date.now();
  const stall = getStall(user, stallId, now);
  if (!stall) return unknownStall();
  if (stall.pausedAt !== null) return { ok: false, code: 'paused', retryMs: FULL_RETRY_MS, phase: phaseOf(stall, stall.pausedAt), message: 'De kraam staat op pauze.' };
  dropExpired(user, stall, now);
  const { level, served } = getStats(user.id);
  setLevel(stall, level, now);
  const phase = phaseOf(stall, now);
  const pace = paceFor(level, phase.rush, stall.ease);
  // De allereerste klant is de uitleg: tot die betaald heeft komt er niemand bij. Hij hoeft niet op de klantentimer
  // te wachten; dat levert niets op, want na één keer betalen is served geen 0 meer
  const tutorial = served === 0;
  if (stall.orders.size >= (tutorial ? 1 : pace.maxOpen)) return { ok: false, code: 'full', retryMs: FULL_RETRY_MS, phase, message: 'De rij staat vol.' };
  const wait = tutorial ? 0 : waitFor(stall, now);
  if (wait > 0) return { ok: false, code: 'wait', retryMs: wait, phase, message: 'De volgende klant komt eraan.' };

  const order = {
    id: crypto.randomBytes(8).toString('hex'), ...makeOrder(level, tutorial, phase.rush),
    issuedAt: now, patienceMs: tutorial ? TUTORIAL_PATIENCE_MS : pace.patienceMs, rush: phase.rush
  };
  stall.orders.set(order.id, order);
  stall.lastIssueAt = now;
  return {
    ok: true, message: '', phase, nextInMs: waitFor(stall, now),
    order: {
      id: order.id, lines: order.lines, toppings: order.toppings, patienceMs: order.patienceMs, rush: order.rush,
      price: orderPrice(order.lines), look: crypto.randomInt(1, 2 ** 31),
      ...(tutorial && { tutorial: true })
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

/** Pauze: geduld, drukte en klantentimer staan stil. Bij hervatten schuift alles evenveel op, dus het levert geen klanten of tijd op */
function pause(user, stallId, paused) {
  const now = Date.now();
  const stall = getStall(user, stallId, now);
  if (!stall) return unknownStall();
  if (paused && stall.pausedAt === null) {
    dropExpired(user, stall, now);
    stall.pausedAt = now;
  } else if (!paused && stall.pausedAt !== null) {
    const gone = now - stall.pausedAt;
    stall.pausedAt = null;
    stall.startedAt += gone;
    stall.lastIssueAt += gone;
    for (const order of stall.orders.values()) order.issuedAt += gone;
  }
  return { ok: true, message: '', phase: phaseOf(stall, clockOf(stall, now)) };
}

/**
 * Bakje aan de klant geven: klopt het, dan betaalt hij (prijs + fooi, in rush hour × RUSH_BONUS)
 * @param {{stall: string, order: string, items: Record<string, number>, toppings: string[], quality: number, burnt: number}} body
 */
function serve(user, body) {
  const now = Date.now();
  const stall = getStall(user, body.stall, now);
  if (!stall) return unknownStall();
  const at = clockOf(stall, now);
  // Antwoord onderweg kwijtgeraakt en opnieuw gestuurd: zelfde uitkomst, niet nog eens betalen
  const paid = stall.paid.get(String(body.order || ''));
  if (paid) return { ...paid, stats: getStats(user.id), phase: phaseOf(stall, at), repeated: true };
  dropExpired(user, stall, at);
  const order = stall.orders.get(String(body.order || ''));
  if (!order) return { ok: false, code: 'gone', message: 'Deze klant is al weg.' };
  if (!sameTray(order, body.items, body.toppings)) return { ok: false, code: 'wrong', message: 'Dit is niet wat de klant besteld heeft.' };
  const count = order.lines.reduce((sum, l) => sum + l.qty, 0);
  const age = at - order.issuedAt;
  if (age < MIN_SERVE_MS + MIN_SERVE_PER_SNACK_MS * count) return { ok: false, code: 'fast', message: 'Rustig aan, de klant zoekt zijn geld nog.' };

  const quality = Math.min(1, Math.max(0, Number(body.quality) || 0));
  // De eerste 40% van het geduld kost geen fooi, daarna loopt hij terug
  const patience = Math.min(1, Math.max(0, (1 - age / order.patienceMs) / 0.6));
  const factor = order.rush ? RUSH_BONUS : 1;
  const price = Math.round(orderPrice(order.lines) * factor);
  const tip = Math.round(orderPrice(order.lines) * factor * TIP_RATE * quality * patience);
  const points = price + tip;
  const burnt = Math.min(50, Math.max(0, Math.floor(Number(body.burnt) || 0)));

  const streak = stall.streak + 1;
  const { before, stats } = getDatabase().transaction(() => {
    const before = getStats(user.id);
    casino.addBalance(user.id, user.username, points, 'Snackmaster');
    bumpStats(user, { served: 1, snacks: count, burnt, points, streak });
    bumpBook(user.id, order.lines);
    return { before, stats: getStats(user.id) };
  })();

  stall.orders.delete(order.id);
  stall.streak = streak;
  stall.ease = Math.max(1, stall.ease - EASE_SERVE);
  setLevel(stall, stats.level, at);
  const result = {
    ok: true, message: '', price, tip, points, streak, stats,
    levelUp: stats.level > before.level, starUp: stats.stars > before.stars, phase: phaseOf(stall, at)
  };
  stall.paid.set(order.id, result);
  if (stall.paid.size > MAX_PAID) stall.paid.delete(stall.paid.keys().next().value);
  return result;
}

/** Kraam sluiten: wie er nog staat, gaat naar huis (telt niet als gemist) */
function close(user, stallId) {
  const stall = getStall(user, stallId, Date.now());
  // De kraam blijft bestaan zonder klanten, zodat de klantentimer blijft gelden
  if (stall) { stall.orders.clear(); stall.pausedAt = null; stall.id = crypto.randomBytes(8).toString('hex'); }
  return { ok: true, message: '', stats: getStats(user.id) };
}

module.exports = {
  SNACKS, TOPPINGS, TRAY_SIZE, CALM_MS, RUSH_MS, RUSH_LEVEL, GRACE_MS, MAX_IDLE_MS, MAX_LEVEL, RUSH_BONUS, TIP_RATE, STAR_EVERY,
  levelFor, servedForLevel, oldServedForLevel, paceFor, makeOrder, orderPrice,
  getConfig, getStats, open, next, pause, serve, close
};
