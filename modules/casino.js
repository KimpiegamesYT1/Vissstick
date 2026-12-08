/**
 * Casino module - Prediction Market systeem
 * Bevat alle economie en betting logica
 */

const { EventEmitter } = require('events');
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { getDatabase } = require('../database');

// Constanten
const BET_AMOUNT = 400;
const TAX_RATE = 0; // Belasting uitgeschakeld (voorheen 0.10)
const MAX_PAYOUT = 1200; // 3x inzet
const HARIBO_PRICE = 5000;
// Voorraad en limieten per maand. cooldownMs: wachttijd per persoon tussen twee aankopen, zodat anderen ook kans hebben
const SHOP_ITEMS = {
  haribo: { name: 'Haribo', price: HARIBO_PRICE, stock: 3, maxPerUser: 2, cooldownMs: 24 * 60 * 60 * 1000 },
  lolly: { name: 'lolly', price: 2000, stock: 10, maxPerUser: null, cooldownMs: 24 * 60 * 60 * 1000 }
};
const SHOP_STOCK_COLUMNS = { haribo: 'haribo_stock', lolly: 'lolly_stock' }; // vaste kolomnamen per product
const SOLD_OUT = { '2026-12': ['haribo'] }; // eenmalig: in deze maand niet meer te koop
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

/**
 * Maak een nieuwe bet aan
 */
function createBet(question, createdBy) {
  const db = getDatabase();
  const monthKey = getCurrentMonthKey();
  
  const result = db.prepare(`
    INSERT INTO bets (question, status, month_key, created_by)
    VALUES (?, 'open', ?, ?)
  `).run(question, monthKey, createdBy);
  
  return result.lastInsertRowid;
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
 * Haal alle open bets op
 */
function getOpenBets() {
  const db = getDatabase();
  
  return db.prepare(`
    SELECT * FROM bets 
    WHERE status = 'open'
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
    SELECT * FROM bet_entries WHERE bet_id = ?
  `).all(betId);
  
  const jaVotes = entries.filter(e => e.choice === 'JA');
  const neeVotes = entries.filter(e => e.choice === 'NEE');
  
  return {
    ...bet,
    entries,
    jaVotes,
    neeVotes,
    totalPool: entries.length * BET_AMOUNT
  };
}

/**
 * Plaats een bet entry
 */
function placeBet(betId, userId, username, choice) {
  const db = getDatabase();
  
  // Check of user al gestemd heeft
  const existing = db.prepare(`
    SELECT * FROM bet_entries WHERE bet_id = ? AND user_id = ?
  `).get(betId, userId);
  
  if (existing) {
    return { success: false, error: 'Je hebt al gestemd op deze weddenschap!' };
  }
  
  // Check balance
  const balance = getUserBalance(userId);
  if (balance < BET_AMOUNT) {
    return { success: false, error: `Je hebt niet genoeg punten! Je hebt ${balance} punten, maar je hebt ${BET_AMOUNT} nodig.` };
  }
  
  // Trek inzet af
  subtractBalance(userId, BET_AMOUNT);
  
  // Plaats bet entry
  db.prepare(`
    INSERT INTO bet_entries (bet_id, user_id, username, choice, amount)
    VALUES (?, ?, ?, ?, ?)
  `).run(betId, userId, username, choice, BET_AMOUNT);
  
  // Update total pool
  db.prepare(`
    UPDATE bets SET total_pool = total_pool + ? WHERE id = ?
  `).run(BET_AMOUNT, betId);
  
  return { success: true };
}

/**
 * Resolve een bet en betaal uit
 */
function resolveBet(betId, outcome) {
  const db = getDatabase();
  
  const bet = getBetWithEntries(betId);
  if (!bet) return { success: false, error: 'Weddenschap niet gevonden!' };
  if (bet.status !== 'open') return { success: false, error: 'Deze weddenschap is al afgesloten!' };
  
  const winners = bet.entries.filter(e => e.choice === outcome);
  const losers = bet.entries.filter(e => e.choice !== outcome);
  // Nieuwe logica: verdeel alleen het verloren deel (losingPool) minus belasting
  // Proportionele verdeling: winnaar krijgt zijn inzet terug + aandeel van het belastbare verliezende deel
  const totalPool = bet.totalPool;

  const losingPool = losers.reduce((s, e) => s + (e.amount || 0), 0);
  // Geen belasting meer: het volledige verliezende deel wordt verdeeld
  const taxedLosingPool = losingPool;
  const taxBurned = 0;

  const winnersTotalStake = winners.reduce((s, e) => s + (e.amount || 0), 0);

  let excessBurned = 0;

  // Transaction voor atomiciteit
  const transaction = db.transaction(() => {
    // Update bet status
    db.prepare(`
      UPDATE bets 
      SET status = 'resolved', outcome = ?, resolved_at = datetime('now')
      WHERE id = ?
    `).run(outcome, betId);

    const updatePayout = db.prepare(`
      UPDATE bet_entries SET payout = ? WHERE bet_id = ? AND user_id = ?
    `);

    if (winners.length > 0 && losingPool > 0 && winnersTotalStake > 0) {
      // Verdeelde shares van het belastbare verliezende deel
      winners.forEach(winner => {
        const share = Math.floor(taxedLosingPool * ((winner.amount || 0) / winnersTotalStake));
        const rawPayout = (winner.amount || 0) + share; // inzet terug + deel van verliezende pot
        const actualPayout = Math.min(rawPayout, MAX_PAYOUT);

        // Track excess (wanneer cap kleiner is dan rawPayout)
        excessBurned += (rawPayout - actualPayout);

        addBalance(winner.user_id, winner.username, actualPayout, `Gewonnen bet #${betId}`);
        updatePayout.run(actualPayout, betId, winner.user_id);
      });
    } else if (winners.length > 0 && losingPool === 0) {
      // Geen verliezers: refund van inzet (geen belasting)
      winners.forEach(winner => {
        const refund = (winner.amount || 0);
        addBalance(winner.user_id, winner.username, refund, `Terugbetaling - geen verliezers bet #${betId}`);
        updatePayout.run(refund, betId, winner.user_id);
      });
    }
    // Als er geen winners zijn, betalen we niets uit
  });

  transaction();

  return {
    success: true,
    bet,
    outcome,
    winners,
    losers,
    totalPool,
    losingPool,
    taxedLosingPool,
    payoutPerWinner: null,
    taxBurned,
    excessBurned
  };
}

/**
 * Laat alle open bets aan einde maand verlopen
 */
function expireOpenBets() {
  const db = getDatabase();
  const monthKey = getCurrentMonthKey();
  
  // Haal alle open bets op
  const openBets = db.prepare(`
    SELECT * FROM bets WHERE status = 'open' AND month_key = ?
  `).all(monthKey);
  
  const expiredBets = [];
  
  const transaction = db.transaction(() => {
    openBets.forEach(bet => {
      const betWithEntries = getBetWithEntries(bet.id);
      
      // Geef iedereen hun inzet terug
      betWithEntries.entries.forEach(entry => {
        addBalance(entry.user_id, entry.username, entry.amount, `Terugbetaling verlopen bet #${bet.id}`);
      });
      
      // Markeer als expired
      db.prepare(`
        UPDATE bets SET status = 'expired', resolved_at = datetime('now')
        WHERE id = ?
      `).run(bet.id);
      
      expiredBets.push(betWithEntries);
    });
  });
  
  transaction();
  
  return expiredBets;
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

  for (const item of SOLD_OUT[monthKey] || []) inventory[`${item}_stock`] = 0;
  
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
  for (const [item, { price, stock: maxStock, maxPerUser, cooldownMs }] of Object.entries(SHOP_ITEMS)) {
    const stock = inventory[`${item}_stock`];
    const own = history.filter(p => p.item === item);
    const boughtThisMonth = own.filter(p => p.month_key === monthKey).length;
    const nextAllowedAt = own.length ? sqliteTimeToMs(own[0].purchased_at) + cooldownMs : 0;

    // waitUntil: wanneer deze reden vanzelf verdwijnt (de pagina toont er een aftelklok voor)
    let reason = null;
    let waitUntil = null;
    if (stock <= 0) {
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

    items[item] = { price, stock, maxStock, maxPerUser, boughtThisMonth, cooldownMs, reason, waitUntil };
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
 * Bouw embed voor een enkele bet (met buttons)
 */
function buildBetEmbed(bet) {
  const betWithEntries = getBetWithEntries(bet.id);
  const jaCount = betWithEntries.jaVotes.length;
  const neeCount = betWithEntries.neeVotes.length;
  const totalEntries = jaCount + neeCount;
  
  // Bereken potentiële winst
  const poolAfterTax = Math.floor(betWithEntries.totalPool * (1 - TAX_RATE));
  
  let jaMultiplier = '-';
  let neeMultiplier = '-';
  
  if (totalEntries > 0) {
    if (jaCount > 0) {
      jaMultiplier = Math.min(poolAfterTax / jaCount / BET_AMOUNT, 3).toFixed(1) + 'x';
    }
    if (neeCount > 0) {
      neeMultiplier = Math.min(poolAfterTax / neeCount / BET_AMOUNT, 3).toFixed(1) + 'x';
    }
  }
  
  // Namen verzamelen
  const jaNames = betWithEntries.jaVotes.map(e => e.username).join(', ') || 'Nog niemand';
  const neeNames = betWithEntries.neeVotes.map(e => e.username).join(', ') || 'Nog niemand';
  
  const embed = new EmbedBuilder()
    .setTitle(`🎲 Weddenschap #${bet.id}`)
    .setDescription(`**${bet.question}**`)
    .setColor('#FFD700')
    .addFields(
      { name: `✅ JA (${jaCount}) • ${jaMultiplier}`, value: jaNames, inline: true },
      { name: `❌ NEE (${neeCount}) • ${neeMultiplier}`, value: neeNames, inline: true }
    )
    .setFooter({ text: `💰 Pot: ${betWithEntries.totalPool} punten • Inzet: ${BET_AMOUNT} punten` })
    .setTimestamp();
  
  return { embed, betWithEntries };
}

/**
 * Bouw buttons voor een bet
 */
function buildBetButtons(betId) {
  const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
  
  const row = new ActionRowBuilder()
    .addComponents(
      new ButtonBuilder()
        .setCustomId(`bet_${betId}_JA`)
        .setLabel('Ja')
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(`bet_${betId}_NEE`)
        .setLabel('Nee')
        .setStyle(ButtonStyle.Danger)
    );
  
  return row;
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
    embed.setDescription('Er zijn momenteel geen actieve weddenschappen.');
    return embed;
  }
  
  let description = '';
  
  bets.forEach((bet) => {
    const betWithEntries = getBetWithEntries(bet.id);
    const jaCount = betWithEntries.jaVotes.length;
    const neeCount = betWithEntries.neeVotes.length;
    
    description += `**#${bet.id}** ${bet.question}\n`;
    description += `JA: ${jaCount} • NEE: ${neeCount} • Pot: ${betWithEntries.totalPool}\n\n`;
  });
  
  embed.setDescription(description);
  embed.setFooter({ text: `Klik op de knoppen bij een weddenschap om te stemmen` });
  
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
    ? result.losers.map(l => `${l.username} (-${BET_AMOUNT})`).join('\n')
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
      value: `${result.excessBurned} punten (max uitbetaling: ${MAX_PAYOUT})`,
      inline: false
    });
  }
  
  return embed;
}

/**
 * Bouw gesloten bet embed voor het originele bet bericht
 */
function buildClosedBetEmbed(result) {
  const betWithEntries = getBetWithEntries(result.bet.id);
  const jaCount = betWithEntries.jaVotes.length;
  const neeCount = betWithEntries.neeVotes.length;

  const jaNames = betWithEntries.jaVotes.map(e => e.username).join(', ') || 'Nog niemand';
  const neeNames = betWithEntries.neeVotes.map(e => e.username).join(', ') || 'Nog niemand';

  const embed = new EmbedBuilder()
    .setTitle(`🎲 Weddenschap #${result.bet.id} (Afgelopen)`)
    .setDescription(`**${result.bet.question}**\n\nUitslag: **${result.outcome}**`)
    .setColor(result.winners.length > 0 ? '#00FF00' : '#FF0000')
    .addFields(
      { name: `✅ JA (${jaCount})`, value: jaNames, inline: true },
      { name: `❌ NEE (${neeCount})`, value: neeNames, inline: true }
    )
    .setFooter({ text: `💰 Pot: ${betWithEntries.totalPool} punten • Inzet: ${BET_AMOUNT} punten` })
    .setTimestamp();

  return embed;
}

module.exports = {
  // Constants
  BET_AMOUNT,
  TAX_RATE,
  MAX_PAYOUT,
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
  updateBetMessageId,
  getOpenBets,
  getBetWithEntries,
  placeBet,
  resolveBet,
  expireOpenBets,
  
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
  buildSaldoEmbed,
  buildResolveEmbed,
  buildClosedBetEmbed
};
