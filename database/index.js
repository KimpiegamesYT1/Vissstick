/**
 * Database module voor Vissstick Discord Bot
 * Centralized database management met SQLite
 */

const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

// VISSTICK_DB_PATH laat tests (en lokale proefdraaien) op een tijdelijke database werken.
const DB_PATH = process.env.VISSTICK_DB_PATH || path.join(__dirname, '..', 'bot.db');
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');

let db = null;

/**
 * Initialiseer database en schema
 */
function initDatabase() {
  try {
    // Maak database connectie
    db = new Database(DB_PATH);
    
    // Optimalisaties voor betere performance en veiligheid
    db.pragma('journal_mode = WAL'); // Write-Ahead Logging voor betere concurrency
    db.pragma('foreign_keys = ON'); // Enforce foreign key constraints
    db.pragma('synchronous = NORMAL'); // Balans tussen veiligheid en snelheid
    
    // Check of database nieuw is
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all();
    
    // Voer altijd het schema uit. Omdat schema.sql werkt met 'CREATE TABLE IF NOT EXISTS',
    // zorgt dit ervoor dat nieuwe tabellen (zoals starboard) automatisch worden aangemaakt
    // in een bestaande database, zonder data-verlies.
    const schema = fs.readFileSync(SCHEMA_PATH, 'utf8');
    db.exec(schema);

    // Lichtgewicht migraties voor kolommen die later zijn toegevoegd
    runMigrations(db);

    if (tables.length === 0) {
      console.log('📊 Database was leeg, schema succesvol geïnitialiseerd!');
    } else {
      console.log('✅ Database connectie succesvol (schema geüpdatet indien nodig)!');
    }
    
    return db;
  } catch (error) {
    console.error('❌ Fout bij initialiseren database:', error);
    throw error;
  }
}

/**
 * Voeg een kolom toe als die nog niet bestaat (voor bestaande databases). Geeft terug of hij is toegevoegd.
 */
function ensureColumn(db, table, column, definition) {
  const exists = db.prepare(`PRAGMA table_info(${table})`).all().some(c => c.name === column);
  if (!exists) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    console.log(`🔧 Migratie: kolom ${table}.${column} toegevoegd`);
  }
  return !exists;
}

/**
 * Kleine schema-migraties die CREATE TABLE IF NOT EXISTS niet dekt.
 */
function runMigrations(db) {
  ensureColumn(db, 'shop_purchases', 'delivered_at', 'DATETIME'); // zakje echt overhandigd
  ensureColumn(db, 'shop_inventory', 'lolly_stock', 'INTEGER DEFAULT 10');
  ensureColumn(db, 'rooster_pause_reminders', 'message_id', 'TEXT');
  ensureColumn(db, 'rooster_pause_reminders', 'channel_id', 'TEXT');
  ensureColumn(db, 'rooster_pause_reminders', 'starts_at', 'TEXT');
  ensureColumn(db, 'rooster_meta', 'subscribe_message_id', 'TEXT');
  ensureColumn(db, 'rooster_meta', 'failures_in_row', 'INTEGER NOT NULL DEFAULT 0');
  // Weddenschappen van gebruikers: sluittijd, maker, limiet per dag en de uitslag die wacht op een admin
  ensureColumn(db, 'bets', 'closes_at', 'INTEGER');
  ensureColumn(db, 'bets', 'creator_name', 'TEXT');
  ensureColumn(db, 'bets', 'created_day', 'TEXT');
  ensureColumn(db, 'bets', 'proposed_outcome', 'TEXT');
  ensureColumn(db, 'bets', 'proposed_by', 'TEXT');
  ensureColumn(db, 'bets', 'proposed_at', 'INTEGER');
  // Baker's Game: redo-stack, dealtmodus en of de deal gegarandeerd winbaar is
  ensureColumn(db, 'freecell_games', 'redo', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, 'freecell_games', 'mode', "TEXT NOT NULL DEFAULT 'winnable'");
  ensureColumn(db, 'freecell_games', 'winnable', 'INTEGER');
  // Snackmaster: de niveaus kosten nu meer klanten. Wie al speelde houdt het niveau van de oude telling
  // (niveau n bij (n-1)(n+4)/2 klanten, hoogste 14). In één transactie: anders is een onderbroken migratie niet te herhalen.
  db.transaction(() => {
    if (!ensureColumn(db, 'snackmaster_stats', 'level_floor', 'INTEGER NOT NULL DEFAULT 1')) return;
    const keep = db.prepare('UPDATE snackmaster_stats SET level_floor = ? WHERE customers_served >= ?');
    for (let level = 2; level <= 14; level++) keep.run(level, ((level - 1) * (level + 4)) / 2);
  })();
}

/**
 * Get database instance (singleton pattern)
 */
function getDatabase() {
  if (!db) {
    return initDatabase();
  }
  return db;
}

/**
 * Sluit database connectie netjes af
 */
function closeDatabase() {
  if (db) {
    db.close();
    db = null;
    console.log('Database connectie gesloten');
  }
}

/**
 * Database backup maken
 */
function backupDatabase(backupPath) {
  if (!db) {
    throw new Error('Database niet geïnitialiseerd');
  }
  
  const backup = db.backup(backupPath);
  
  return new Promise((resolve, reject) => {
    backup.step(-1); // Backup hele database in één stap
    backup.finish();
    
    if (backup.failed) {
      reject(new Error('Backup mislukt'));
    } else {
      console.log(`✅ Database backup gemaakt: ${backupPath}`);
      resolve();
    }
  });
}

/**
 * Vacuum database (cleanup en optimalisatie)
 */
function vacuumDatabase() {
  if (!db) {
    throw new Error('Database niet geïnitialiseerd');
  }
  
  db.exec('VACUUM');
  console.log('✅ Database geoptimaliseerd (VACUUM)');
}

// Graceful shutdown handlers
process.on('exit', () => {
  closeDatabase();
});

// SIGINT/SIGTERM worden door bot.js afgehandeld (eerst gebruikers waarschuwen, dan afsluiten).
// Draait de database zonder bot.js, dan sluit 'exit' hierboven alsnog netjes af.

module.exports = {
  initDatabase,
  getDatabase,
  closeDatabase,
  backupDatabase,
  vacuumDatabase
};
