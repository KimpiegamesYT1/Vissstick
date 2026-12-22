// De zelflerende balans aan- of uitzetten of opnieuw laten beginnen (docs/disasters/balans.md). Wist geen gegevens.
//   node scripts/disasters/balans.js aan|uit|reset [--db pad]
// De bot mag gewoon draaien: hij merkt het aan het begin van de volgende ronde (uiterlijk het potje daarna).

const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');
const { SLEUTEL, TABELLEN } = require('../../modules/disasters/balans-dienst');

/** Voert één opdracht uit en geeft een zin terug. */
function zet(db, wat) {
  db.exec(TABELLEN);
  const schrijf = (k, v) => db.prepare(`INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`).run(k, String(v));
  if (wat === 'aan' || wat === 'uit') { schrijf(SLEUTEL.aan, wat === 'aan' ? 1 : 0); return `Leren staat ${wat}${wat === 'uit' ? ': vanaf nu de standaardbalans (meten gaat door)' : ''}.`; }
  if (wat === 'reset') {
    const id = db.prepare('SELECT MAX(id) AS id FROM disasters_potjes').get().id || 0;
    schrijf(SLEUTEL.vanaf, id);
    return `Opnieuw begonnen: potjes tot en met nummer ${id} tellen niet meer mee (ze blijven bewaard).`;
  }
  return null;
}

if (require.main === module) {
  const i = process.argv.indexOf('--db');
  const pad = (i > 0 && process.argv[i + 1]) || process.env.VISSTICK_DB_PATH || path.join(__dirname, '../../bot.db');
  if (!['aan', 'uit', 'reset'].includes(process.argv[2])) { console.error('gebruik: node scripts/disasters/balans.js aan|uit|reset [--db pad]'); process.exit(2); }
  if (!fs.existsSync(pad)) { console.error(`Database niet gevonden: ${pad}`); process.exit(1); }
  const db = new Database(pad);
  try { db.pragma('busy_timeout = 3000'); console.log(zet(db, process.argv[2])); } finally { db.close(); }
}

module.exports = { zet };
