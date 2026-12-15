/**
 * Casino module - Prediction Market systeem
 * Bevat alle economie en betting logica
 */

const { EventEmitter } = require('events');
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { getDatabase } = require('../database');

// Constanten
const BET_AMOUNTS = [50, 100, 250, 500, 1000, 2000]; // vaste inzetten (Discord-knoppen en website)
const BET_PAYOUT_CAP = 3; // max uitbetaling: 3x je eigen inzet
const BET_MAX_PER_DAY = 3; // nieuwe weddenschappen per persoon per dag (website)
const BET_QUESTION_MIN = 5;
const BET_QUESTION_MAX = 200;
const BET_MIN_OPEN_MS = 10 * 60 * 1000; // inzetten minstens 10 minuten open
const BET_MAX_OPEN_MS = 90 * 24 * 60 * 60 * 1000; // en hoogstens 90 dagen
const HARIBO_PRICE = 10000;
// Voorraad en limieten per maand. cooldownMs: wachttijd per persoon tussen twee aankopen, zodat anderen ook kans hebben.
// available: false haalt een product tijdelijk uit het assortiment (niet te koop en niet zichtbaar in de shop)
const SHOP_ITEMS = {
  haribo: { name: 'Haribo', price: HARIBO_PRICE, stock: 3, maxPerUser: 2, cooldownMs: 24 * 60 * 60 * 1000, available: false },
  lolly: { name: 'lolly', price: 4000, stock: 20, maxPerUser: null, cooldownMs: 24 * 60 * 60 * 1000, available: true }
};
const SHOP_STOCK_COLUMNS = { haribo: 'haribo_stock', lolly: 'lolly_stock' }; // vaste kolomnamen per product
const SHOP_ADMIN_ID = '617675043735863327'; // @kimpiegamesyt, ziet alle aankopen
const shopEvents = new EventEmitter(); // 'purchase' na een aankoop (bot.js logt die in Discord)
const QUIZ_REWARD = 150; // Punten per goed quiz antwoord

// Startbonussen voor top 3
const START_BONUSES = {
  1: 2000,
  2: 1000,
  3: 500
};

/**
 * Get huidige maand key (YYYY-MM)
 */
function getCurrentMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

// =====================================================
// USER BALANCE FUNCTIES
// =====================================================

/**
 * Haal user op of maak nieuwe aan
 */
function getOrCreateUser(userId, username) {
  const db = getDatabase();
  
  let user = db.prepare('SELECT * FROM users WHERE user_id = ?').get(userId);
  
  if (!user) {
    db.prepare(`
      INSERT INTO users (user_id, username, balance)
      VALUES (?, ?, 0)
    `).run(userId, username);
    
    user = db.prepare('SELECT * FROM users WHERE user_id = ?').get(userId);
  } else if (user.username !== username) {
    // Update username als die veranderd is
    db.prepare('UPDATE users SET username = ? WHERE user_id = ?').run(username, userId);
    user.username = username;
  }
  
  return user;
}

/**
 * Haal user balance op
 */
function getUserBalance(userId) {
  const db = getDatabase();
  const user = db.prepare('SELECT balance FROM users WHERE user_id = ?').get(userId);
  return user ? user.balance : 0;
}

/**
 * Voeg punten toe aan user balance
 */
function addBalance(userId, username, amount, reason = null) {
  const db = getDatabase();
  
  getOrCreateUser(userId, username);
  
  db.prepare(`
    UPDATE users 
    SET balance = balance + ?, 
        total_earned = total_earned + ?,
        last_updated = datetime('now')
    WHERE user_id = ?
  `).run(amount, amount, userId);
  
  return getUserBalance(userId);
}

/**
 * Trek punten af van user balance
 */
function subtractBalance(userId, amount) {
  const db = getDatabase();
  
  db.prepare(`
    UPDATE users 
    SET balance = balance - ?, 
        total_spent = total_spent + ?,
        last_updated = datetime('now')
    WHERE user_id = ?
  `).run(amount, amount, userId);
  
  return getUserBalance(userId);
}

// =====================================================
// OPEN INZETTEN (bescherming tegen herstarts)
// =====================================================
// Spellen die de inzet afschrijven en het spel in het geheugen houden, zetten het bedrag dat nog
// "op tafel ligt" in open_stakes. Is het spel afgelopen (winst, verlies of terugbetaling), dan gaat
// de regel weg. Wat er bij het opstarten nog staat, was van een spel dat door een herstart is afgebroken.

/**
 * Leg vast hoeveel een speler nu in een lopend spel heeft zitten (0 = niets meer)
 * @param {string} game bijv. 'rocket', 'bj_table', 'discord_bj'
 * @param {string} ref uniek binnen het spel (ronde, speler, spel-id)
 */
function setStake(game, ref, userId, username, amount) {
  const db = getDatabase();
  const value = Math.max(0, Math.floor(Number(amount) || 0));
  if (value <= 0) {
    db.prepare('DELETE FROM open_stakes WHERE game = ? AND ref = ?').run(game, String(ref));
    return;
  }
  db.prepare(`
    INSERT INTO open_stakes (game, ref, user_id, username, amount, updated_at)
    VALUES (?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(game, ref) DO UPDATE SET amount = excluded.amount, username = excluded.username, updated_at = excluded.updated_at
  `).run(game, String(ref), userId, username || userId, value);
}

function releaseStake(game, ref) {
  getDatabase().prepare('DELETE FROM open_stakes WHERE game = ? AND ref = ?').run(game, String(ref));
}

/** Alle open inzetten van één spel, als Map ref -> amount */
function getStakes(game) {
  const rows = getDatabase().prepare('SELECT ref, amount FROM open_stakes WHERE game = ?').all(game);
  return new Map(rows.map(r => [r.ref, r.amount]));
}

/**
 * Stort alle open inzetten terug (bij het opstarten, voordat er nieuwe spellen kunnen beginnen)
 * @returns {{user_id: string, username: string, game: string, amount: number}[]}
 */
function refundOpenStakes() {
  const db = getDatabase();
  return db.transaction(() => {
    const rows = db.prepare('SELECT game, ref, user_id, username, amount FROM open_stakes').all();
    for (const row of rows) {
      if (row.amount > 0) addBalance(row.user_id, row.username, row.amount, `Terugbetaling na herstart (${row.game})`);
    }
    db.prepare('DELETE FROM open_stakes').run();
    return rows;
  })();
}

/**
 * Haal top users op gesorteerd op balance
 */
function getTopUsers(limit = 10) {
  const db = getDatabase();
  
  return db.prepare(`
    SELECT user_id, username, balance, total_earned, total_spent
    FROM users
    WHERE balance > 0
    ORDER BY balance DESC
    LIMIT ?
  `).all(limit);
}

/**
 * Haal alle users op met balance > 0
 */
function getAllUsersWithBalance() {
  const db = getDatabase();
  
  return db.prepare(`
    SELECT user_id, username, balance
    FROM users
    WHERE balance > 0
    ORDER BY balance DESC
  `).all();
}

/**
 * Haal positie van user in leaderboard
 */
function getUserPosition(userId) {
  const db = getDatabase();
  
  const result = db.prepare(`
    SELECT COUNT(*) + 1 as position
    FROM users
    WHERE balance > (SELECT COALESCE(balance, 0) FROM users WHERE user_id = ?)
  `).get(userId);
  
  return result ? result.position : 0;
}

// =====================================================
// BET FUNCTIES
// =====================================================
// Een weddenschap is een JA/NEE-vraag. Iedereen kan er een maken (op de website, max BET_MAX_PER_DAY per dag) met een
// sluittijd. Inzetten kan in Discord en op de website met een vast bedrag (BET_AMOUNTS), één keer per persoon. Na het
// sluiten kiest de maker de uitslag; een admin keurt die goed in Discord en pas dan wordt uitbetaald.
// Status: open (inzetten kan tot closes_at) -> closed (inzetten dicht, wacht op uitslag) -> resolved.
// Weddenschappen lopen door over de maandreset heen: de winst komt bij het saldo van dat moment.
// betEvents: 'created' (id), 'updated' (id), 'proposed' (id), 'resolved' (resolveBet-resultaat), 'deleted' (bet).
// bot.js werkt daarmee de Discord-berichten bij, de website zijn live stream.
const betEvents = new EventEmitter();

/**
 * Datum (YYYY-MM-DD) in Nederland, voor de limiet per dag
 */
function amsterdamDay(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam' }).format(date);
}

/**
 * SQLite datetime (UTC, 'YYYY-MM-DD HH:MM:SS') naar milliseconden
 */
function sqlTimeToMs(value) {
  if (!value) return null;
  const ms = Date.parse(`${String(value).replace(' ', 'T')}Z`);
  return Number.isNaN(ms) ? null : ms;
}

/**
 * Maak een nieuwe bet aan (geen controles: die doet createUserBet voor de website)
 */
function createBet(question, createdBy, options = {}) {
  const db = getDatabase();
  const monthKey = getCurrentMonthKey();
  const creatorName = options.creatorName
    || (db.prepare('SELECT username FROM users WHERE user_id = ?').get(createdBy) || {}).username
    || null;

  const result = db.prepare(`
    INSERT INTO bets (question, status, month_key, created_by, creator_name, created_day, closes_at)
    VALUES (?, 'open', ?, ?, ?, ?, ?)
  `).run(question, monthKey, createdBy, creatorName, amsterdamDay(), options.closesAt || null);

  const betId = result.lastInsertRowid;
  betEvents.emit('created', betId);
  return betId;
}

/**
 * Hoeveel weddenschappen heeft iemand vandaag (Nederlandse tijd) gemaakt?
 */
function betsCreatedToday(userId) {
  const db = getDatabase();
  return db.prepare('SELECT COUNT(*) AS n FROM bets WHERE created_by = ? AND created_day = ?').get(userId, amsterdamDay()).n;
}

/**
 * Weddenschap maken vanaf de website (iedereen, gratis, max BET_MAX_PER_DAY per dag)
 */
function createUserBet(user, question, closesAt) {
  const text = String(question || '').replace(/\s+/g, ' ').trim();
  if (text.length < BET_QUESTION_MIN) return { success: false, error: `De vraag moet minstens ${BET_QUESTION_MIN} tekens zijn.` };
  if (text.length > BET_QUESTION_MAX) return { success: false, error: `De vraag mag maximaal ${BET_QUESTION_MAX} tekens zijn.` };

  const closes = Number(closesAt);
  const now = Date.now();
  if (!Number.isFinite(closes)) return { success: false, error: 'Kies wanneer het inzetten sluit.' };
  if (closes < now + BET_MIN_OPEN_MS) return { success: false, error: `Het inzetten moet minstens ${BET_MIN_OPEN_MS / 60000} minuten open blijven.` };
  if (closes > now + BET_MAX_OPEN_MS) return { success: false, error: `Het inzetten mag maximaal ${BET_MAX_OPEN_MS / 86400000} dagen open blijven.` };

  if (user.id !== SHOP_ADMIN_ID && betsCreatedToday(user.id) >= BET_MAX_PER_DAY) {
    return { success: false, error: `Je hebt vandaag al ${BET_MAX_PER_DAY} weddenschappen gemaakt. Morgen weer!` };
  }

  getOrCreateUser(user.id, user.username);
  const betId = createBet(text, user.id, { creatorName: user.username, closesAt: Math.floor(closes) });
  return { success: true, betId };
}

/**
 * Update bet message ID (voor embed updates)
 */
function updateBetMessageId(betId, messageId) {
  const db = getDatabase();

  db.prepare(`
    UPDATE bets SET message_id = ? WHERE id = ?
  `).run(messageId, betId);
}

/**
 * Haal alle lopende bets op (open en gesloten maar nog zonder uitslag)
 */
function getOpenBets() {
  const db = getDatabase();

  return db.prepare(`
    SELECT * FROM bets
    WHERE status IN ('open', 'closed')
    ORDER BY created_at DESC
  `).all();
}

/**
 * Haal specifieke bet op met alle entries
 */
function getBetWithEntries(betId) {
  const db = getDatabase();

  const bet = db.prepare('SELECT * FROM bets WHERE id = ?').get(betId);

  if (!bet) return null;

  const entries = db.prepare(`
    SELECT * FROM bet_entries WHERE bet_id = ? ORDER BY created_at, id
  `).all(betId);

  const jaVotes = entries.filter(e => e.choice === 'JA');
  const neeVotes = entries.filter(e => e.choice === 'NEE');
  const sum = list => list.reduce((s, e) => s + (e.amount || 0), 0);

  return {
    ...bet,
    entries,
    jaVotes,
    neeVotes,
    jaPool: sum(jaVotes),
    neePool: sum(neeVotes),
    totalPool: sum(entries)
  };
}

/**
 * Kan er nog ingezet worden? (status open en sluittijd nog niet voorbij)
 */
function isBetOpen(bet) {
  return Boolean(bet) && bet.status === 'open' && (!bet.closes_at || bet.closes_at > Date.now());
}

/**
 * Plaats een bet entry (vanuit Discord en de website, dus één inzet per persoon overal)
 */
function placeBet(betId, userId, username, choice, amount) {
  const db = getDatabase();

  if (choice !== 'JA' && choice !== 'NEE') return { success: false, error: 'Kies JA of NEE.' };
  if (!BET_AMOUNTS.includes(amount)) return { success: false, error: `Kies een inzet van ${BET_AMOUNTS.join(', ')} punten.` };

  const result = db.transaction(() => {
    const bet = db.prepare('SELECT * FROM bets WHERE id = ?').get(betId);
    if (!bet) return { success: false, error: 'Deze weddenschap bestaat niet meer!' };
    if (!isBetOpen(bet)) return { success: false, error: 'Het inzetten op deze weddenschap is gesloten!' };

    // Check of user al gestemd heeft
    const existing = db.prepare('SELECT 1 FROM bet_entries WHERE bet_id = ? AND user_id = ?').get(betId, userId);
    if (existing) return { success: false, error: 'Je hebt al ingezet op deze weddenschap!' };

    // Check balance
    getOrCreateUser(userId, username);
    const balance = getUserBalance(userId);
    if (balance < amount) {
      return { success: false, error: `Je hebt niet genoeg punten! Je hebt ${balance} punten, maar je hebt ${amount} nodig.` };
    }

    subtractBalance(userId, amount);
    db.prepare(`
      INSERT INTO bet_entries (bet_id, user_id, username, choice, amount)
      VALUES (?, ?, ?, ?, ?)
    `).run(betId, userId, username, choice, amount);
    db.prepare('UPDATE bets SET total_pool = total_pool + ? WHERE id = ?').run(amount, betId);
    return { success: true };
  })();

  if (result.success) betEvents.emit('updated', betId);
  return result;
}

/**
 * Zet bets waarvan de sluittijd voorbij is op 'closed' (bot.js roept dit elke halve minuut aan)
 */
function closeDueBets() {
  const db = getDatabase();
  const due = db.prepare(`
    SELECT id FROM bets WHERE status = 'open' AND closes_at IS NOT NULL AND closes_at <= ?
  `).all(Date.now());
  for (const { id } of due) {
    db.prepare(`UPDATE bets SET status = 'closed' WHERE id = ? AND status = 'open'`).run(id);
    betEvents.emit('updated', id);
  }
  return due.length;
}

/**
 * De maker (of de super admin) geeft de uitslag door. Het inzetten sluit meteen; een admin keurt goed in Discord.
 */
function proposeOutcome(betId, userId, outcome) {
  const db = getDatabase();
  if (outcome !== 'JA' && outcome !== 'NEE') return { success: false, error: 'Kies JA of NEE.' };

  const bet = db.prepare('SELECT * FROM bets WHERE id = ?').get(betId);
  if (!bet) return { success: false, error: 'Weddenschap niet gevonden!' };
  if (bet.created_by !== userId && userId !== SHOP_ADMIN_ID) return { success: false, error: 'Alleen de maker kan de uitslag doorgeven.' };
  if (bet.status !== 'open' && bet.status !== 'closed') return { success: false, error: 'Deze weddenschap is al afgelopen!' };
  if (bet.proposed_outcome) return { success: false, error: 'Er is al een uitslag doorgegeven. Een admin kijkt ernaar.' };

  db.prepare(`
    UPDATE bets SET status = 'closed', proposed_outcome = ?, proposed_by = ?, proposed_at = ? WHERE id = ?
  `).run(outcome, userId, Date.now(), betId);

  betEvents.emit('updated', betId);
  betEvents.emit('proposed', betId);
  return { success: true };
}

/**
 * Admin wijst de doorgegeven uitslag af: de maker kan opnieuw een uitslag doorgeven
 */
function rejectProposal(betId) {
  const db = getDatabase();
  const bet = db.prepare('SELECT * FROM bets WHERE id = ?').get(betId);
  if (!bet || !bet.proposed_outcome || bet.status !== 'closed') return { success: false, error: 'Er staat geen uitslag te wachten.' };
  db.prepare('UPDATE bets SET proposed_outcome = NULL, proposed_by = NULL, proposed_at = NULL WHERE id = ?').run(betId);
  betEvents.emit('updated', betId);
  return { success: true, bet };
}

/**
 * Admin keurt de doorgegeven uitslag goed: uitbetalen
 */
function approveProposal(betId) {
  const db = getDatabase();
  const bet = db.prepare('SELECT * FROM bets WHERE id = ?').get(betId);
  if (!bet || !bet.proposed_outcome) return { success: false, error: 'Er staat geen uitslag te wachten.' };
  return resolveBet(betId, bet.proposed_outcome);
}

/**
 * Resolve een bet en betaal uit
 */
function resolveBet(betId, outcome) {
  const db = getDatabase();

  const bet = getBetWithEntries(betId);
  if (!bet) return { success: false, error: 'Weddenschap niet gevonden!' };
  if (bet.status !== 'open' && bet.status !== 'closed') return { success: false, error: 'Deze weddenschap is al afgesloten!' };

  const winners = bet.entries.filter(e => e.choice === outcome);
  const losers = bet.entries.filter(e => e.choice !== outcome);
  // Winnaars krijgen hun inzet terug + een deel van de verliezende pot, naar verhouding van hun inzet
  const totalPool = bet.totalPool;
  const losingPool = losers.reduce((s, e) => s + (e.amount || 0), 0);
  const winnersTotalStake = winners.reduce((s, e) => s + (e.amount || 0), 0);

  let excessBurned = 0;

  // Transaction voor atomiciteit
  const transaction = db.transaction(() => {
    db.prepare(`
      UPDATE bets
      SET status = 'resolved', outcome = ?, resolved_at = datetime('now')
      WHERE id = ?
    `).run(outcome, betId);

    const updatePayout = db.prepare(`
      UPDATE bet_entries SET payout = ? WHERE bet_id = ? AND user_id = ?
    `);

    if (winners.length > 0 && losingPool > 0 && winnersTotalStake > 0) {
      winners.forEach(winner => {
        const share = Math.floor(losingPool * ((winner.amount || 0) / winnersTotalStake));
        const rawPayout = (winner.amount || 0) + share;
        // Max uitbetaling: BET_PAYOUT_CAP keer je eigen inzet
        const actualPayout = Math.min(rawPayout, (winner.amount || 0) * BET_PAYOUT_CAP);
        excessBurned += (rawPayout - actualPayout);

        addBalance(winner.user_id, winner.username, actualPayout, `Gewonnen bet #${betId}`);
        updatePayout.run(actualPayout, betId, winner.user_id);
      });
    } else if (winners.length > 0 && losingPool === 0) {
      // Geen verliezers: inzet terug
      winners.forEach(winner => {
        const refund = (winner.amount || 0);
        addBalance(winner.user_id, winner.username, refund, `Terugbetaling - geen verliezers bet #${betId}`);
        updatePayout.run(refund, betId, winner.user_id);
      });
    }
    // Als er geen winners zijn, betalen we niets uit
  });

  transaction();

  const result = {
    success: true,
    bet,
    outcome,
    winners,
    losers,
    totalPool,
    losingPool,
    excessBurned
  };
  betEvents.emit('resolved', result);
  return result;
}

/**
 * Verwijder een lopende bet en geef alle inzetten terug
 */
function deleteBet(betId) {
  const db = getDatabase();
  const bet = getBetWithEntries(betId);
  if (!bet) return { success: false, error: 'Weddenschap niet gevonden!' };
  if (bet.status !== 'open' && bet.status !== 'closed') return { success: false, error: 'Deze weddenschap is al afgelopen!' };

  db.transaction(() => {
    bet.entries.forEach(entry => {
      addBalance(entry.user_id, entry.username, entry.amount, `Terugbetaling verwijderde bet #${betId}`);
    });
    db.prepare('DELETE FROM bets WHERE id = ?').run(betId);
  })();

  betEvents.emit('deleted', bet);
  return { success: true, bet };
}

/**
 * Een bet zoals de website hem ziet
 */
function publicBet(bet) {
  const full = bet.entries ? bet : getBetWithEntries(bet.id);
  const side = (votes, pool) => ({
    pool,
    entries: votes.map(e => ({ userId: e.user_id, name: e.username, amount: e.amount, payout: e.payout || 0 }))
  });
  return {
    id: full.id,
    question: full.question,
    creatorId: full.created_by,
    creatorName: full.creator_name,
    createdAt: sqlTimeToMs(full.created_at),
    closesAt: full.closes_at || null,
    resolvedAt: sqlTimeToMs(full.resolved_at),
    status: full.status,
    open: isBetOpen(full),
    proposedOutcome: full.proposed_outcome || null,
    outcome: full.outcome || null,
    totalPool: full.totalPool,
    ja: side(full.jaVotes, full.jaPool),
    nee: side(full.neeVotes, full.neePool)
  };
}

/**
 * Profielfoto's van iedereen in deze bets (laatste websessie, zelfde bron als de statspagina).
 * Wie de website nooit opende heeft er geen: de pagina toont dan een letter.
 */
function betAvatars(bets) {
  const ids = new Set();
  for (const bet of bets) {
    ids.add(bet.creatorId);
    for (const e of [...bet.ja.entries, ...bet.nee.entries]) ids.add(e.userId);
  }
  if (!ids.size) return {};
  const list = [...ids];
  try {
    const rows = getDatabase().prepare(`
      SELECT user_id, avatar_url FROM rocket_web_sessions s
      WHERE avatar_url IS NOT NULL AND user_id IN (${list.map(() => '?').join(',')})
        AND last_seen = (SELECT MAX(last_seen) FROM rocket_web_sessions WHERE user_id = s.user_id)
    `).all(...list);
    return Object.fromEntries(rows.map(r => [r.user_id, r.avatar_url]));
  } catch (error) {
    return {};
  }
}

/**
 * Alles voor de weddenschappenpagina: lopende bets + de laatste afgelopen
 */
function getPublicBets() {
  const db = getDatabase();
  const recent = db.prepare(`
    SELECT * FROM bets WHERE status = 'resolved' ORDER BY resolved_at DESC, id DESC LIMIT 10
  `).all();
  const active = getOpenBets().map(publicBet);
  const recentBets = recent.map(publicBet);
  return {
    serverNow: Date.now(),
    amounts: BET_AMOUNTS,
    maxPerDay: BET_MAX_PER_DAY,
    payoutCap: BET_PAYOUT_CAP,
    active,
    recent: recentBets,
    avatars: betAvatars([...active, ...recentBets])
  };
}

// =====================================================
// SHOP FUNCTIES
// =====================================================

/**
 * Haal huidige shop inventory op
 */
function getShopInventory() {
  const db = getDatabase();
  const monthKey = getCurrentMonthKey();
  
  // Check of inventory voor deze maand bestaat
  let inventory = db.prepare('SELECT * FROM shop_inventory WHERE id = 1').get();
  
  if (!inventory || inventory.month_key !== monthKey) {
    // Reset inventory voor nieuwe maand
    db.prepare(`
      INSERT OR REPLACE INTO shop_inventory (id, month_key, haribo_stock, lolly_stock)
      VALUES (1, ?, ?, ?)
    `).run(monthKey, SHOP_ITEMS.haribo.stock, SHOP_ITEMS.lolly.stock);
    
    inventory = db.prepare('SELECT * FROM shop_inventory WHERE id = 1').get();
  }

  // Voorraad = maandvoorraad min wat er deze maand al verkocht is. Zo werkt het ophogen van een
  // maandvoorraad meteen, ook halverwege de maand (bijv. van 10 naar 20 met 10 al verkocht: nog 10)
  const soldStmt = db.prepare('SELECT COUNT(*) AS n FROM shop_purchases WHERE item = ? AND month_key = ?');
  for (const [item, { stock }] of Object.entries(SHOP_ITEMS)) {
    const column = SHOP_STOCK_COLUMNS[item];
    const left = Math.max(0, stock - soldStmt.get(item, monthKey).n);
    if (inventory[column] !== left) {
      db.prepare(`UPDATE shop_inventory SET ${column} = ? WHERE id = 1`).run(left);
      inventory[column] = left;
    }
  }
  
  return inventory;
}

/** SQLite CURRENT_TIMESTAMP (UTC) naar milliseconden */
function sqliteTimeToMs(value) {
  return Date.parse(`${value.replace(' ', 'T')}Z`);
}

/**
 * Shop status voor een speler: per product voorraad, eigen aankopen en of kopen nu mag
 */
function getShopStatus(userId) {
  const db = getDatabase();
  const monthKey = getCurrentMonthKey();
  const inventory = getShopInventory();
  const balance = getUserBalance(userId);

  const history = db.prepare(`
    SELECT item, price, month_key, purchased_at, delivered_at FROM shop_purchases
    WHERE user_id = ? ORDER BY id DESC LIMIT 50
  `).all(userId);

  // Eerste moment van volgende maand (zelfde klok als getCurrentMonthKey): dan wordt de voorraad aangevuld
  const now = new Date();
  const restockAt = new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime();

  const items = {};
  for (const [item, { price, stock: maxStock, maxPerUser, cooldownMs, available }] of Object.entries(SHOP_ITEMS)) {
    const stock = inventory[`${item}_stock`];
    const own = history.filter(p => p.item === item);
    const boughtThisMonth = own.filter(p => p.month_key === monthKey).length;
    const nextAllowedAt = own.length ? sqliteTimeToMs(own[0].purchased_at) + cooldownMs : 0;

    // waitUntil: wanneer deze reden vanzelf verdwijnt (de pagina toont er een aftelklok voor)
    let reason = null;
    let waitUntil = null;
    if (!available) {
      reason = 'Tijdelijk uit het assortiment';
    } else if (stock <= 0) {
      reason = 'Uitverkocht deze maand';
      waitUntil = restockAt;
    } else if (maxPerUser && boughtThisMonth >= maxPerUser) {
      reason = `Je hebt er deze maand al ${maxPerUser}`;
      waitUntil = restockAt;
    } else if (Date.now() < nextAllowedAt) {
      reason = 'Je kunt er maar één per dag kopen';
      waitUntil = nextAllowedAt;
    } else if (balance < price) {
      reason = `Nog ${price - balance} punten tekort`;
    }

    items[item] = { price, stock, maxStock, maxPerUser, boughtThisMonth, cooldownMs, reason, waitUntil, available };
  }

  return {
    items,
    restockAt,
    serverNow: Date.now(),
    history: history.map(p => ({ item: p.item, price: p.price, at: sqliteTimeToMs(p.purchased_at), delivered: Boolean(p.delivered_at) }))
  };
}

/**
 * Alle aankopen, nieuwste eerst (alleen voor de shop admin)
 */
function getAllShopPurchases() {
  return getDatabase().prepare(`
    SELECT id, username, item, price, purchased_at, delivered_at FROM shop_purchases
    ORDER BY id DESC LIMIT 200
  `).all().map(p => ({ id: p.id, username: p.username, item: p.item, price: p.price, at: sqliteTimeToMs(p.purchased_at), delivered: Boolean(p.delivered_at) }));
}

/**
 * Vink af (of weer uit) dat een aankoop gegeven is
 * @returns {boolean} false als de aankoop niet bestaat
 */
function setPurchaseDelivered(purchaseId, delivered) {
  return getDatabase().prepare(`
    UPDATE shop_purchases SET delivered_at = CASE WHEN ? THEN datetime('now') END
    WHERE id = ?
  `).run(delivered ? 1 : 0, purchaseId).changes > 0;
}

/**
 * Koop een product uit SHOP_ITEMS
 */
function buyShopItem(userId, username, item) {
  if (!Object.prototype.hasOwnProperty.call(SHOP_ITEMS, item)) {
    return { success: false, error: 'Onbekend product.' };
  }

  const db = getDatabase();
  const monthKey = getCurrentMonthKey();
  const { name, price, stock: maxStock } = SHOP_ITEMS[item];

  getOrCreateUser(userId, username);
  const { reason } = getShopStatus(userId).items[item];
  if (reason) {
    return { success: false, error: reason };
  }

  const transaction = db.transaction(() => {
    // Trek punten af
    subtractBalance(userId, price);

    // Verlaag voorraad. De kolomnaam komt uit een vaste lijst, nooit rechtstreeks uit de invoer
    const column = SHOP_STOCK_COLUMNS[item];
    db.prepare(`
      UPDATE shop_inventory
      SET ${column} = ${column} - 1, last_updated = datetime('now')
      WHERE id = 1
    `).run();

    // Log aankoop
    db.prepare(`
      INSERT INTO shop_purchases (user_id, username, item, price, month_key)
      VALUES (?, ?, ?, ?, ?)
    `).run(userId, username, item, price, monthKey);
  });

  transaction();

  const remainingStock = getShopInventory()[`${item}_stock`];
  shopEvents.emit('purchase', { userId, username, name, remainingStock, maxStock });

  return {
    success: true,
    newBalance: getUserBalance(userId),
    remainingStock
  };
}

// =====================================================
// MAANDELIJKSE RESET
// =====================================================

/**
 * Voer maandelijkse reset uit
 * - Log top 3
 * - Reset alle balances naar 0
 * - Geef top 3 hun startbonus
 *
 * @param {Object} options
 * @param {boolean} options.force - Forceer reset ook als deze maand al gereset is
 */
function performMonthlyReset(options = {}) {
  const { force = false, quizTop3 = null } = options;
  const db = getDatabase();
  const monthKey = getCurrentMonthKey();
  
  // Bereken vorige maand voor logging
  const now = new Date();
  const prevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevMonthKey = `${prevMonth.getFullYear()}-${String(prevMonth.getMonth() + 1).padStart(2, '0')}`;

  // Voorkom dubbele reset voor dezelfde maand (tenzij geforceerd)
  if (!force) {
    const existingReset = db.prepare(`
      SELECT COUNT(*) as count
      FROM monthly_reset_log
      WHERE month_key = ?
    `).get(prevMonthKey);

    if (existingReset && existingReset.count > 0) {
      return {
        success: true,
        skipped: true,
        message: `Reset voor ${prevMonthKey} is al uitgevoerd`,
        prevMonthKey,
        topUsers: [],
        totalUsersReset: 0
      };
    }
  }
  
  // Haal alle users met balance op
  const allUsers = getAllUsersWithBalance();
  const useQuizTop3 = quizTop3 && quizTop3.length > 0;
  
  if (allUsers.length === 0 && !useQuizTop3) {
    return {
      success: true,
      skipped: true,
      message: 'Geen users met balance om te resetten',
      prevMonthKey,
      topUsers: [],
      totalUsersReset: 0
    };
  }
  
  // Top 3 bepalen (quiz scoreboard of casino balance)
  const top3 = useQuizTop3
    ? quizTop3.map(q => ({
        user_id: q.userId,
        username: q.username,
        current_balance: (allUsers.find(u => u.user_id === q.userId) || { balance: 0 }).balance,
        quizScore: { correct: q.correct, total: q.total, percentage: q.percentage }
      }))
    : allUsers.slice(0, 3).map(u => ({ ...u, current_balance: u.balance }));
  
  const resetLog = [];
  
  const transaction = db.transaction(() => {
    // Log alle users
    allUsers.forEach((user, index) => {
      const position = useQuizTop3 ? null : (index < 3 ? index + 1 : null);
      const bonus = useQuizTop3 ? 0 : (START_BONUSES[index + 1] || 0);
      
      db.prepare(`
        INSERT INTO monthly_reset_log (month_key, user_id, username, final_balance, position, bonus_received)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(prevMonthKey, user.user_id, user.username, user.balance, position, bonus);
    });
    
    // Als quiz top 3 gebruikt, verwerk die apart in de log
    if (useQuizTop3) {
      top3.forEach((user, index) => {
        const position = index + 1;
        const bonus = START_BONUSES[position];
        const alreadyLogged = allUsers.find(u => u.user_id === user.user_id);
        
        if (alreadyLogged) {
          // Werk bestaande logrij bij met quiz positie en bonus
          db.prepare(`
            UPDATE monthly_reset_log
            SET position = ?, bonus_received = ?
            WHERE month_key = ? AND user_id = ?
          `).run(position, bonus, prevMonthKey, user.user_id);
        } else {
          // Voeg toe als ze balance = 0 hadden en nog niet gelogd zijn
          db.prepare(`
            INSERT INTO monthly_reset_log (month_key, user_id, username, final_balance, position, bonus_received)
            VALUES (?, ?, ?, ?, ?, ?)
          `).run(prevMonthKey, user.user_id, user.username, 0, position, bonus);
        }
        
        resetLog.push({
          user_id: user.user_id,
          username: user.username,
          final_balance: user.current_balance,
          position,
          bonus,
          quizScore: user.quizScore
        });
      });
    } else {
      // Balance-gebaseerde top 3
      top3.forEach((user, index) => {
        resetLog.push({
          user_id: user.user_id,
          username: user.username,
          final_balance: user.balance,
          position: index + 1,
          bonus: START_BONUSES[index + 1]
        });
      });
    }
    
    // Lopende potjes Mines vervallen, anders gaat die inzet mee de nieuwe maand in
    db.prepare('DELETE FROM mines_games').run();

    // Reset alle balances naar 0
    db.prepare(`
      UPDATE users SET balance = 0, last_updated = datetime('now')
    `).run();
    
    // Geef top 3 hun startbonus
    top3.forEach((user, index) => {
      const position = index + 1;
      const bonus = START_BONUSES[position];
      
      db.prepare(`
        UPDATE users 
        SET balance = ?, total_earned = total_earned + ?, last_updated = datetime('now')
        WHERE user_id = ?
      `).run(bonus, bonus, user.user_id);
    });
  });
  
  transaction();
  
  return {
    success: true,
    skipped: false,
    prevMonthKey,
    topUsers: resetLog,
    totalUsersReset: allUsers.length
  };
}

// =====================================================
// EMBED BUILDERS
// =====================================================

/**
 * Namen met inzet voor in een embed-veld (max 1024 tekens)
 */
function betNamesField(votes, withPayout) {
  if (!votes.length) return 'Nog niemand';
  const lines = votes.map(e => withPayout ? `${e.username} (+${e.payout || 0})` : `${e.username} (${e.amount})`);
  let text = '';
  for (let i = 0; i < lines.length; i++) {
    const next = text ? `${text}, ${lines[i]}` : lines[i];
    if (next.length > 1000) return `${text} en ${lines.length - i} anderen`;
    text = next;
  }
  return text;
}

/**
 * Bouw embed voor een enkele bet (elke status: open, gesloten, uitslag ingediend, afgelopen)
 */
function buildBetEmbed(bet) {
  const betWithEntries = getBetWithEntries(bet.id);
  const b = betWithEntries;
  const resolved = b.status === 'resolved';
  const open = isBetOpen(b);

  // Hoeveel je terugkrijgt per ingezet punt als deze kant wint (max BET_PAYOUT_CAP)
  const multiplier = (ownPool, otherPool) => ownPool > 0
    ? `${Math.min(1 + otherPool / ownPool, BET_PAYOUT_CAP).toFixed(1)}x`
    : '-';

  const lines = [`**${b.question}**`];
  if (b.creator_name) lines.push(`Gemaakt door **${b.creator_name}**`);
  if (resolved) {
    lines.push('', `Uitslag: **${b.outcome}**`);
  } else if (b.proposed_outcome) {
    lines.push('', `Inzetten gesloten. Uitslag doorgegeven: **${b.proposed_outcome}**, wacht op goedkeuring van een admin.`);
  } else if (!open) {
    lines.push('', 'Inzetten gesloten. Wacht op de uitslag van de maker.');
  } else if (b.closes_at) {
    lines.push(`Inzetten sluit <t:${Math.floor(b.closes_at / 1000)}:R>`);
  }

  const embed = new EmbedBuilder()
    .setTitle(`🎲 Weddenschap #${b.id}${resolved ? ' (Afgelopen)' : ''}`)
    .setDescription(lines.join('\n'))
    .setColor(resolved ? '#00FF00' : open ? '#FFD700' : '#FFA500')
    .addFields(
      { name: `✅ JA (${b.jaVotes.length}) • ${resolved ? `${b.jaPool} punten` : multiplier(b.jaPool, b.neePool)}`, value: betNamesField(b.jaVotes, resolved && b.outcome === 'JA'), inline: true },
      { name: `❌ NEE (${b.neeVotes.length}) • ${resolved ? `${b.neePool} punten` : multiplier(b.neePool, b.jaPool)}`, value: betNamesField(b.neeVotes, resolved && b.outcome === 'NEE'), inline: true }
    )
    .setFooter({ text: `💰 Pot: ${b.totalPool} punten • Inzet: ${BET_AMOUNTS.join('/')} punten • Ook op de website: /weddenschap` })
    .setTimestamp();

  return { embed, betWithEntries };
}

/**
 * Knoppen voor de bedragen, in rijen van max 3 (Discord: max 5 knoppen per rij, 5 rijen per bericht)
 */
function buildBetAmountRows(betId, choice, labelPrefix = '') {
  const style = choice === 'JA' ? ButtonStyle.Success : ButtonStyle.Danger;
  const rows = [];
  for (let i = 0; i < BET_AMOUNTS.length; i += 3) {
    rows.push(new ActionRowBuilder().addComponents(BET_AMOUNTS.slice(i, i + 3).map(amount =>
      new ButtonBuilder()
        .setCustomId(`bet_${betId}_${choice}_${amount}`)
        .setLabel(`${labelPrefix}${amount}`)
        .setStyle(style)
    )));
  }
  return rows;
}

/**
 * Bouw buttons voor een bet: per kant een knop per bedrag. Leeg als het inzetten dicht is.
 */
function buildBetButtons(betId) {
  const bet = getDatabase().prepare('SELECT * FROM bets WHERE id = ?').get(betId);
  if (!isBetOpen(bet)) return [];
  return [...buildBetAmountRows(betId, 'JA', 'Ja · '), ...buildBetAmountRows(betId, 'NEE', 'Nee · ')];
}

/**
 * Het hele Discord-bericht van een bet (embed + knoppen)
 */
function buildBetMessage(betId) {
  const { embed } = buildBetEmbed({ id: betId });
  return { embeds: [embed], components: buildBetButtons(betId) };
}

/**
 * Bouw casino overzicht embed (zonder details, alleen lijst)
 */
function buildCasinoStatusEmbed(bets) {
  const embed = new EmbedBuilder()
    .setTitle('🎰 Casino - Actieve Weddenschappen')
    .setColor('#FFD700')
    .setTimestamp();

  if (bets.length === 0) {
    embed.setDescription('Er zijn momenteel geen actieve weddenschappen.\n\nMaak er zelf een met **/weddenschap**.');
    return embed;
  }

  let description = '';

  bets.forEach((bet) => {
    const b = getBetWithEntries(bet.id);
    const state = isBetOpen(b) ? (b.closes_at ? `sluit <t:${Math.floor(b.closes_at / 1000)}:R>` : 'open') : 'inzetten gesloten';
    const next = `**#${b.id}** ${b.question}\nJA: ${b.jaVotes.length} • NEE: ${b.neeVotes.length} • Pot: ${b.totalPool} • ${state}\n\n`;
    if (description.length + next.length < 3900) description += next;
  });

  embed.setDescription(description);
  embed.setFooter({ text: 'Zet in met de knoppen bij een weddenschap, of maak er zelf een met /weddenschap' });

  return embed;
}

/**
 * Bouw saldo embed
 */
function buildSaldoEmbed(userId, username) {
  const user = getOrCreateUser(userId, username);
  const position = getUserPosition(userId);
  const totalUsers = getAllUsersWithBalance().length;
  
  const embed = new EmbedBuilder()
    .setTitle(`💰 Saldo van ${username}`)
    .setColor('#00FF00')
    .addFields(
      { name: '💵 Huidig Saldo', value: `${user.balance} punten`, inline: true },
      { name: '📊 Positie', value: `#${position} van ${totalUsers || 1}`, inline: true },
      { name: '📈 Totaal Verdiend', value: `${user.total_earned} punten`, inline: true },
      { name: '📉 Totaal Uitgegeven', value: `${user.total_spent} punten`, inline: true }
    )
    .setTimestamp();
  
  // Voeg progress naar Haribo toe (alleen bij positieve balance)
  if (user.balance >= 0) {
    const progress = Math.min((user.balance / HARIBO_PRICE) * 100, 100).toFixed(1);
    const progressBar = '█'.repeat(Math.floor(progress / 10)) + '░'.repeat(10 - Math.floor(progress / 10));
    
    embed.addFields({
      name: '🍬 Progress naar Haribo',
      value: `${progressBar} ${progress}% (${user.balance}/${HARIBO_PRICE})`,
      inline: false
    });
  } else {
    embed.addFields({
      name: '⚠️ Negatieve Balance',
      value: 'Je saldo is negatief! Contact een admin om dit te fixen.',
      inline: false
    });
  }
  
  return embed;
}

/**
 * Bouw resolve resultaat embed
 */
function buildResolveEmbed(result) {
  const betWithEntries = getBetWithEntries(result.bet.id);

  const winnersField = result.winners.length > 0
    ? betWithEntries.entries.filter(e => e.choice === result.outcome).map(e => `${e.username} (+${e.payout || 0})`).join('\n')
    : 'Niemand';

  const losersField = result.losers.length > 0
    ? result.losers.map(l => `${l.username} (-${l.amount})`).join('\n')
    : 'Niemand';

  const embed = new EmbedBuilder()
    .setTitle('🎲 Weddenschap Afgelopen!')
    .setColor(result.winners.length > 0 ? '#00FF00' : '#FF0000')
    .setDescription(`**${result.bet.question}**\n\nUitslag: **${result.outcome}**`)
    .addFields(
      { name: '🏆 Winnaars', value: winnersField, inline: true },
      { name: '💔 Verliezers', value: losersField, inline: true },
      { name: '📊 Statistieken', value: `Pot: ${result.totalPool}`, inline: false }
    )
    .setTimestamp();
  
  if (result.excessBurned > 0) {
    embed.addFields({
      name: '🔥 Overschot Verbrand',
      value: `${result.excessBurned} punten (max uitbetaling: ${BET_PAYOUT_CAP}x je inzet)`,
      inline: false
    });
  }
  
  return embed;
}

module.exports = {
  // Constants
  BET_AMOUNTS,
  BET_PAYOUT_CAP,
  BET_MAX_PER_DAY,
  HARIBO_PRICE,
  QUIZ_REWARD,
  START_BONUSES,
  
  // User functions
  getOrCreateUser,
  getUserBalance,
  addBalance,
  subtractBalance,
  getTopUsers,
  getAllUsersWithBalance,
  getUserPosition,

  // Open inzetten
  setStake,
  releaseStake,
  getStakes,
  refundOpenStakes,
  
  // Bet functions
  createBet,
  createUserBet,
  betsCreatedToday,
  updateBetMessageId,
  getOpenBets,
  getBetWithEntries,
  isBetOpen,
  placeBet,
  closeDueBets,
  proposeOutcome,
  rejectProposal,
  approveProposal,
  resolveBet,
  deleteBet,
  getPublicBets,
  betEvents,
  
  // Shop functions
  getShopInventory,
  buyShopItem,
  getShopStatus,
  getAllShopPurchases,
  setPurchaseDelivered,
  shopEvents,
  SHOP_ADMIN_ID,
  
  // Monthly reset
  performMonthlyReset,
  getCurrentMonthKey,
  
  // Embed builders
  buildCasinoStatusEmbed,
  buildBetEmbed,
  buildBetButtons,
  buildBetAmountRows,
  buildBetMessage,
  buildSaldoEmbed,
  buildResolveEmbed
};
