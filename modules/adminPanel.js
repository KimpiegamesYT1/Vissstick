/**
 * Beheerpaneel op de website (/admin)
 * Alleen voor de super admin (casino.SHOP_ADMIN_ID, @kimpiegamesyt): de check zit in api/casinoWeb.js, op het Discord-ID
 * (niet op de naam), en voor iedereen anders bestaat de pagina gewoon niet (404).
 *
 * Wat kan er:
 *   - de bot herstarten (systemctl restart discord-bot.service)
 *   - saldo van een speler ophogen, verlagen of instellen
 *   - keys geven of afpakken, en keyall / punten voor alle casinospelers
 *
 * Elke actie komt in admin_log (zichtbaar in het paneel) en gaat als event naar bot.js, die het in het logkanaal
 * meldt en (als 'DM sturen' aan staat) de speler een DM stuurt, met dezelfde teksten als de /admin commando's.
 */

const { execFileSync, spawn } = require('child_process');
const EventEmitter = require('events');
const path = require('path');
const { getDatabase } = require('../database');
const casino = require('./casino');
const crates = require('./crates');
const skins = require('./skins');
const disasters = require('./disasters/instellingen');

const SERVICE_NAME = 'discord-bot.service';
const MAX_POINTS = 10_000_000; // per actie, tegen tikfouten met een nul te veel
const LOG_SHOWN = 40;
const RESTART_COOLDOWN_MS = 30_000;
const STARTED_AT = Date.now();

const events = new EventEmitter();
let lastRestartAt = 0;

// Welke versie draait er (handig na een herstart om te zien of de update erin zit)
let commit = null;
try {
  commit = execFileSync('git', ['log', '-1', '--format=%h %s'], { cwd: path.join(__dirname, '..'), timeout: 2000, stdio: ['ignore', 'pipe', 'ignore'] })
    .toString().trim().slice(0, 120) || null;
} catch (error) {
  // geen git op de server: dan tonen we het gewoon niet
}

let tableReady = false;
function db() {
  const database = getDatabase();
  if (!tableReady) {
    database.exec(`
      CREATE TABLE IF NOT EXISTS admin_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        at INTEGER NOT NULL,
        actor TEXT NOT NULL,
        action TEXT NOT NULL,
        text TEXT NOT NULL
      );
    `);
    tableReady = true;
  }
  return database;
}

function fmt(n) {
  return Number(n).toLocaleString('nl-NL');
}

function log(actor, action, text) {
  db().prepare('INSERT INTO admin_log (at, actor, action, text) VALUES (?, ?, ?, ?)').run(Date.now(), actor.username, action, text);
}

function fail(message) {
  return { ok: false, message };
}

function isAmount(value, min, max) {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}

function findUser(userId) {
  if (typeof userId !== 'string' || !/^\d{5,25}$/.test(userId)) return null;
  return db().prepare('SELECT user_id, username, balance FROM users WHERE user_id = ?').get(userId) || null;
}

// =====================================================
// OVERZICHT
// =====================================================

function getStatus() {
  const mem = process.memoryUsage();
  return {
    startedAt: STARTED_AT,
    serverNow: Date.now(),
    uptimeMs: Math.round(process.uptime() * 1000),
    memoryMb: Math.round(mem.rss / 1024 / 1024),
    node: process.version,
    commit,
    service: SERVICE_NAME,
    restartLockedUntil: lastRestartAt ? lastRestartAt + RESTART_COOLDOWN_MS : 0
  };
}

function getPlayers() {
  const database = db();
  const keys = new Map();
  for (const row of database.prepare('SELECT user_id, kind, count FROM crate_keys WHERE count > 0').all()) {
    if (!crates.isKind(row.kind)) continue;
    if (!keys.has(row.user_id)) keys.set(row.user_id, {});
    keys.get(row.user_id)[row.kind] = row.count;
  }
  const casinoIds = new Set(crates.getCasinoPlayers().map(p => p.id));
  // Profielfoto: de nieuwste uit de websessies (alleen wie ooit op de site was heeft er een)
  const avatars = new Map(database.prepare(`
    SELECT user_id, avatar_url FROM rocket_web_sessions s
    WHERE avatar_url IS NOT NULL AND last_seen = (SELECT MAX(last_seen) FROM rocket_web_sessions WHERE user_id = s.user_id)
  `).all().map(r => [r.user_id, r.avatar_url]));
  return database.prepare(`
    SELECT user_id, username, balance, total_earned, total_spent, last_updated FROM users ORDER BY balance DESC, username
  `).all().map(row => ({
    id: row.user_id,
    username: row.username,
    avatar: avatars.get(row.user_id) || null,
    skin: skins.skinOf(row.user_id),
    balance: row.balance,
    earned: row.total_earned,
    spent: row.total_spent,
    lastActive: row.last_updated,
    casino: casinoIds.has(row.user_id),
    keys: Object.fromEntries(crates.KINDS.map(kind => [kind, (keys.get(row.user_id) || {})[kind] || 0]))
  }));
}

function getLog() {
  return db().prepare(`SELECT id, at, actor, action, text FROM admin_log ORDER BY id DESC LIMIT ${LOG_SHOWN}`).all();
}

function getOverview() {
  const players = getPlayers();
  const casinoPlayers = players.filter(p => p.casino);
  const keyTotals = Object.fromEntries(crates.KINDS.map(kind => [kind, players.reduce((sum, p) => sum + p.keys[kind], 0)]));
  return {
    status: getStatus(),
    kinds: crates.KINDS.map(kind => ({ key: kind, name: crates.CRATES[kind].keyName, plural: crates.CRATES[kind].keyNamePlural })),
    limits: { maxPoints: MAX_POINTS, maxKeys: crates.MAX_PER_GRANT },
    disasters: { open: disasters.isOpen() },
    totals: {
      users: players.length,
      casinoPlayers: casinoPlayers.length,
      balance: casinoPlayers.reduce((sum, p) => sum + p.balance, 0),
      keys: keyTotals
    },
    players,
    log: getLog()
  };
}

// =====================================================
// ACTIES
// =====================================================

/** Disasters open of dicht zetten (de kaart in het casino zegt dan "binnenkort"). */
function setDisasters(actor, body) {
  if (typeof body.open !== 'boolean') return fail('Onbekende stand.');
  const open = disasters.setOpen(body.open);
  const text = open
    ? 'Disasters opengezet op de website'
    : 'Disasters op "binnenkort" gezet';
  log(actor, 'disasters', text);
  return { ok: true, message: text, disasters: { open } };
}

/** Saldo van één speler: mode 'add' | 'remove' | 'set' */
function changeBalance(actor, body) {
  const target = findUser(body.userId);
  if (!target) return fail('Speler niet gevonden.');
  const mode = body.mode;
  const amount = body.amount;
  if (!['add', 'remove', 'set'].includes(mode)) return fail('Onbekende actie.');
  if (!isAmount(amount, mode === 'set' ? 0 : 1, MAX_POINTS)) return fail(`Kies een bedrag tussen ${mode === 'set' ? 0 : 1} en ${fmt(MAX_POINTS)}.`);

  const before = target.balance;
  let after;
  if (mode === 'add') {
    after = casino.addBalance(target.user_id, target.username, amount, 'Admin add (website)');
  } else if (mode === 'remove') {
    // Nooit onder nul: haal hoogstens weg wat er staat
    const taken = Math.min(amount, Math.max(0, before));
    after = taken > 0 ? casino.subtractBalance(target.user_id, taken) : before;
  } else {
    db().prepare(`UPDATE users SET balance = ?, last_updated = datetime('now') WHERE user_id = ?`).run(amount, target.user_id);
    after = casino.getUserBalance(target.user_id);
  }

  const verb = mode === 'add' ? `+${fmt(amount)} punten voor` : mode === 'remove' ? `-${fmt(before - after)} punten bij` : `saldo op ${fmt(amount)} gezet voor`;
  const text = `${verb} ${target.username} (${fmt(before)} → ${fmt(after)})`;
  log(actor, `balance_${mode}`, text);
  events.emit('action', {
    type: 'balance', mode, actor: actor.username, notify: body.notify === true,
    user: { id: target.user_id, username: target.username }, amount, before, after
  });
  return { ok: true, message: text };
}

/** Keys van één speler: delta > 0 geven, delta < 0 afpakken */
function changeKeys(actor, body) {
  const target = findUser(body.userId);
  if (!target) return fail('Speler niet gevonden.');
  if (!crates.isKind(body.kind)) return fail('Onbekende soort key.');
  const delta = body.delta;
  if (!Number.isSafeInteger(delta) || delta === 0 || Math.abs(delta) > crates.MAX_PER_GRANT) {
    return fail(`Kies een aantal tussen 1 en ${crates.MAX_PER_GRANT}.`);
  }
  const c = crates.CRATES[body.kind];
  let text;
  if (delta > 0) {
    const total = crates.addKeys(target.user_id, target.username, body.kind, delta);
    text = `+${delta} ${delta === 1 ? c.keyName : c.keyNamePlural} voor ${target.username} (heeft er nu ${total})`;
  } else {
    const { removed, count } = crates.removeKeys(target.user_id, body.kind, -delta);
    if (removed === 0) return fail(`${target.username} heeft geen ${c.keyNamePlural}.`);
    text = `-${removed} ${removed === 1 ? c.keyName : c.keyNamePlural} bij ${target.username} (heeft er nu ${count})`;
  }
  log(actor, delta > 0 ? 'keys_add' : 'keys_remove', text);
  events.emit('action', {
    type: 'keys', actor: actor.username, notify: body.notify === true && delta > 0,
    user: { id: target.user_id, username: target.username }, kind: body.kind, delta
  });
  return { ok: true, message: text };
}

/** Keyall: alle casinospelers krijgen keys (zelfde groep als /admin keys all) */
function keyAll(actor, body) {
  if (!crates.isKind(body.kind)) return fail('Onbekende soort key.');
  if (!isAmount(body.amount, 1, crates.MAX_PER_GRANT)) return fail(`Kies een aantal tussen 1 en ${crates.MAX_PER_GRANT}.`);
  const c = crates.CRATES[body.kind];
  const { recipients, skipped } = crates.addKeysToAll(body.kind, body.amount);
  const text = `Keyall: ${body.amount} ${body.amount === 1 ? c.keyName : c.keyNamePlural} voor ${recipients.length} casinospelers (${skipped} anderen overgeslagen)`;
  log(actor, 'keyall', text);
  events.emit('action', {
    type: 'keyall', actor: actor.username, notify: body.notify === true, announce: body.announce !== false,
    kind: body.kind, amount: body.amount, recipients
  });
  return { ok: true, message: text };
}

/** Punten voor alle casinospelers (mode 'add') of iedereens saldo op één bedrag (mode 'set') */
function balanceAll(actor, body) {
  const mode = body.mode;
  if (!['add', 'set'].includes(mode)) return fail('Onbekende actie.');
  if (!isAmount(body.amount, mode === 'set' ? 0 : 1, MAX_POINTS)) return fail(`Kies een bedrag tussen ${mode === 'set' ? 0 : 1} en ${fmt(MAX_POINTS)}.`);
  const database = db();
  const recipients = database.transaction(() => {
    const players = crates.getCasinoPlayers();
    if (mode === 'add') {
      for (const p of players) casino.addBalance(p.id, p.username, body.amount, 'Admin add all (website)');
    } else {
      const set = database.prepare(`UPDATE users SET balance = ?, last_updated = datetime('now') WHERE user_id = ?`);
      for (const p of players) {
        casino.getOrCreateUser(p.id, p.username);
        set.run(body.amount, p.id);
      }
    }
    return players;
  })();
  const text = mode === 'add'
    ? `+${fmt(body.amount)} punten voor ${recipients.length} casinospelers`
    : `Saldo van ${recipients.length} casinospelers op ${fmt(body.amount)} gezet`;
  log(actor, `balanceall_${mode}`, text);
  events.emit('action', { type: 'balanceall', mode, actor: actor.username, amount: body.amount, count: recipients.length });
  return { ok: true, message: text };
}

/**
 * Herstart via systemd. --no-block: systemctl zet de herstart in de wachtrij en is meteen klaar, zodat we nog
 * kunnen antwoorden voordat systemd ons stopt (bot.js wacht bij SIGTERM nog 600 ms). Draait de bot niet als root,
 * dan via 'sudo -n' (vereist een sudoers-regel voor precies dit commando).
 */
function restart(actor) {
  const now = Date.now();
  if (now - lastRestartAt < RESTART_COOLDOWN_MS) return Promise.resolve(fail('Er is net al een herstart gevraagd.'));
  lastRestartAt = now;

  const args = ['restart', '--no-block', SERVICE_NAME];
  const asRoot = typeof process.getuid !== 'function' || process.getuid() === 0;
  const [command, commandArgs] = asRoot ? ['systemctl', args] : ['sudo', ['-n', 'systemctl', ...args]];

  return new Promise(resolve => {
    let stderr = '';
    let done = false;
    const finish = result => {
      if (done) return;
      done = true;
      if (!result.ok) lastRestartAt = 0; // mislukt: meteen opnieuw kunnen proberen
      resolve(result);
    };
    let child;
    try {
      child = spawn(command, commandArgs, { stdio: ['ignore', 'ignore', 'pipe'] });
    } catch (error) {
      finish(fail(`Herstart mislukt: ${error.message}`));
      return;
    }
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('error', error => finish(fail(`Herstart mislukt: ${error.message}`)));
    child.on('close', code => {
      if (code === 0) {
        log(actor, 'restart', `Bot herstart (${SERVICE_NAME})`);
        events.emit('action', { type: 'restart', actor: actor.username });
        finish({ ok: true, message: 'Herstart aangevraagd. De bot is over een paar seconden terug.' });
      } else {
        finish(fail(`Herstart mislukt (code ${code}): ${stderr.trim().slice(0, 300) || 'geen uitleg van systemctl'}`));
      }
    });
    setTimeout(() => {
      child.kill();
      finish(fail('Herstart mislukt: systemctl reageerde niet binnen 10 seconden.'));
    }, 10_000).unref();
  });
}

module.exports = {
  events,
  getOverview,
  getStatus,
  changeBalance,
  changeKeys,
  keyAll,
  balanceAll,
  setDisasters,
  restart
};
