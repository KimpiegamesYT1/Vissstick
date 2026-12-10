/**
 * Instellingen van Disasters die de beheerder op de website kan omzetten.
 *
 * Nu alleen `open`: staat Disasters open in het casino? Zolang hij dicht is, toont de kaart
 * "binnenkort" en stuurt de server bezoekers naar de wachtpagina. De waarde staat in de
 * database (tabel app_settings), zodat hij een herstart overleeft.
 */

const { getDatabase } = require('../../database');

const SLEUTEL = 'disasters_open';
let tabelKlaar = false;

function db() {
  const database = getDatabase();
  if (!tabelKlaar) {
    database.exec(`
      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);
    tabelKlaar = true;
  }
  return database;
}

/** Staat Disasters open? Standaard dicht (nog niet gelanceerd). */
function isOpen() {
  const row = db().prepare('SELECT value FROM app_settings WHERE key = ?').get(SLEUTEL);
  return row ? row.value === '1' : false;
}

/** Zet Disasters open of dicht. Geeft de nieuwe stand terug. */
function setOpen(open) {
  const waarde = open ? '1' : '0';
  db().prepare(`
    INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `).run(SLEUTEL, waarde);
  return waarde === '1';
}

module.exports = { isOpen, setOpen, SLEUTEL };
