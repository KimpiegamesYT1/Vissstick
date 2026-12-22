/**
 * Disasters: opslag en timing van de zelflerende balans (docs/disasters/balans.md).
 *
 * De lobby vraagt bij de start van een potje plan() (kant-en-klaar uit het geheugen) en geeft na de uitslag klaar(resultaat).
 * Opslaan en leren gebeurt dan pas, buiten de tick (setImmediate). Gaat er iets mis met de database, dan speelt het spel
 * gewoon door: zonder plan gelden de standaardkansen en intensiteit 1.
 *
 * Aan/uit en opnieuw beginnen (scripts/disasters/balans.js) staan in app_settings; er wordt nooit een potje voor gewist:
 *   disasters_balans = '0'         niet toepassen (meten gaat door). Ook met de omgevingsvariabele DISASTERS_BALANS=0.
 *   disasters_balans_vanaf = <id>  alleen leren van potjes met een hoger nummer.
 */

const { leer, volgendeStand, maakPlan } = require('./balans');

const BEWAAR = { telt: 600, rest: 100 };   // zoveel potjes blijven bewaard (de rest: afgebroken, beheerd, bots, test)
const SLEUTEL = { aan: 'disasters_balans', vanaf: 'disasters_balans_vanaf' };

const TABELLEN = `
  CREATE TABLE IF NOT EXISTS disasters_potjes (
    id INTEGER PRIMARY KEY AUTOINCREMENT, op INTEGER NOT NULL, map TEXT NOT NULL, deelnemers INTEGER NOT NULL,
    speltijd REAL NOT NULL, status TEXT NOT NULL, rampen TEXT NOT NULL, spelers TEXT NOT NULL, intensiteit TEXT NOT NULL, items TEXT
  );
  CREATE TABLE IF NOT EXISTS disasters_balans (sleutel TEXT PRIMARY KEY, waarde TEXT NOT NULL, op INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP);
`;

function leesInstelling(db) {
  const lees = k => db.prepare('SELECT value FROM app_settings WHERE key = ?').get(k)?.value;
  return { aan: process.env.DISASTERS_BALANS !== '0' && lees(SLEUTEL.aan) !== '0', vanaf: Number(lees(SLEUTEL.vanaf)) || 0 };
}

/** Potjes van vóór de items hebben geen itemgegevens (null): de kolom komt er later bij en oude rijen blijven staan. */
function metItemKolom(db) {
  if (!db.prepare('PRAGMA table_info(disasters_potjes)').all().some(k => k.name === 'items')) db.exec('ALTER TABLE disasters_potjes ADD COLUMN items TEXT');
}
/** Itemgegevens van een rij; ontbrekend of kapot = null (dan leert het potje gewoon mee zonder items). */
function leesItems(tekst) {
  try { const i = JSON.parse(tekst ?? 'null'); return i && i.ramp && typeof i.ramp === 'object' ? i : null; } catch { return null; }
}

/** Meetellende potjes, oud → nieuw. Een kapotte rij slaan we over. */
function leesPotjes(db, vanaf = 0) {
  const uit = [];
  for (const r of db.prepare("SELECT * FROM disasters_potjes WHERE status = 'telt' AND id > ? ORDER BY id").all(vanaf)) {
    try { uit.push({ id: r.id, op: r.op, map: r.map, n: r.deelnemers, speltijd: r.speltijd, rampen: JSON.parse(r.rampen), spelers: JSON.parse(r.spelers), intensiteit: JSON.parse(r.intensiteit), items: leesItems(r.items) }); }
    catch { /* overslaan */ }
  }
  return uit;
}

/** De bewaarde stand (intensiteit en gewicht per ramp); null als die er niet is of van vóór een reset. */
function leesStand(db, vanaf = 0) {
  try {
    const s = JSON.parse(db.prepare("SELECT waarde FROM disasters_balans WHERE sleutel = 'stand'").get()?.waarde ?? 'null');
    return s && s.vanaf === vanaf ? s : null;
  } catch { return null; }
}

class BalansDienst {
  /** @param {{ db: () => import('better-sqlite3').Database, log?: Function, later?: (fn) => void }} o */
  constructor({ db, log = () => {}, later = setImmediate }) {
    this.haalDb = db; this.log = log; this.later = later;
    this.soorten = null; this.instelling = null; this.stand = null; this.model = null;
    this.recent = [];       // rampen van de laatste potjes, nieuwste eerst (voor de afwisseling)
    this.huidig = null;     // het plan voor het volgende potje
    this.klaarmaken = false;
  }

  /** De lobby geeft zijn rampen door; het eerste plan komt daarna vanzelf. */
  koppel(soorten) { this.soorten = soorten; this.ververs(); }

  db() {
    const db = this.haalDb();
    if (!this.klaarmaken) { db.exec(TABELLEN); metItemKolom(db); this.klaarmaken = true; }
    return db;
  }

  /** Buiten de tick kijken of de beheerder het leren uit- of teruggezet heeft (aan het begin van elke ronde). */
  ververs() { this.straks(() => this.lees()); }

  straks(fn) {
    this.later(() => { try { fn(); } catch (e) { this.huidig = null; this.instelling = null; this.log(`balans: ${e.message} (standaardbalans)`); } });
  }

  lees() {
    const db = this.db(), nu = leesInstelling(db), oud = this.instelling;
    if (oud && oud.aan === nu.aan && oud.vanaf === nu.vanaf) return;
    this.stand = leesStand(db, nu.vanaf) || { u: {}, w: {} };
    this.recent = db.prepare("SELECT rampen FROM disasters_potjes WHERE id > ? ORDER BY id DESC LIMIT 3").all(nu.vanaf).map(r => JSON.parse(r.rampen).map(x => x[0]));
    this.model = leer(leesPotjes(db, nu.vanaf), this.soorten);
    this.instelling = nu;
    this.maak();
  }

  maak() { this.huidig = this.instelling?.aan ? maakPlan(this.model, this.stand, this.recent) : null; }

  /** Het plan voor het potje dat nu begint (bevroren), of null = standaard. Raakt de database niet aan. */
  plan() { return this.huidig; }

  /** Een potje is klaar (balans-meting.js): straks opslaan, daarna in een aparte beurt leren. */
  klaar(resultaat) {
    this.straks(() => {
      const db = this.db();
      this.bewaar(db, resultaat);
      this.recent = [resultaat.rampen.map(r => r[0]), ...this.recent].slice(0, 3);
      this.straks(() => {
        this.instelling = leesInstelling(db);
        if (resultaat.status === 'telt') {
          this.model = leer(leesPotjes(db, this.instelling.vanaf), this.soorten);
          this.stand = leesStand(db, this.instelling.vanaf) || { u: {}, w: {} };
          if (this.instelling.aan) {
            this.stand = { vanaf: this.instelling.vanaf, ...volgendeStand(this.model, this.stand) };
            db.prepare(`INSERT INTO disasters_balans (sleutel, waarde, op) VALUES ('stand', ?, ?)
              ON CONFLICT(sleutel) DO UPDATE SET waarde = excluded.waarde, op = excluded.op`).run(JSON.stringify(this.stand), resultaat.op);
          }
        } else if (!this.model) { this.instelling = null; this.lees(); return; }
        this.maak();
      });
    });
  }

  bewaar(db, r) {
    db.transaction(() => {
      db.prepare('INSERT INTO disasters_potjes (op, map, deelnemers, speltijd, status, rampen, spelers, intensiteit, items) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(r.op, r.map, r.n, r.speltijd, r.status, JSON.stringify(r.rampen), JSON.stringify(r.spelers), JSON.stringify(r.intensiteit), r.items ? JSON.stringify(r.items) : null);
      for (const [vgl, max] of [['=', BEWAAR.telt], ['<>', BEWAAR.rest]]) {
        db.prepare(`DELETE FROM disasters_potjes WHERE status ${vgl} 'telt' AND id <= (SELECT id FROM disasters_potjes WHERE status ${vgl} 'telt' ORDER BY id DESC LIMIT 1 OFFSET ?)`).run(max);
      }
    })();
  }
}

module.exports = { BalansDienst, leesInstelling, leesPotjes, leesStand, BEWAAR, SLEUTEL, TABELLEN };
