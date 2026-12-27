/**
 * Nieuwjaarswens
 * Om middernacht (Europe/Amsterdam) op 1 januari wenst de bot iedereen een gelukkig nieuwjaar, met @everyone.
 * De taak loopt het hele eerste uur elke minuut: was de bot om 00:00 even weg of ging het versturen mis, dan komt de
 * wens alsnog. app_settings onthoudt per jaar of hij al verstuurd is, zodat er nooit twee keer gepingd wordt.
 */

const { getDatabase } = require('../database');

const DEFAULT_CHANNEL_ID = '1414596895191334925';

function amsterdamYear(date = new Date()) {
  return Number(new Intl.DateTimeFormat('en', { timeZone: 'Europe/Amsterdam', year: 'numeric' }).format(date));
}

function buildMessage(year) {
  return {
    content: `@everyone Gelukkig nieuwjaar! Wij wensen jullie een mooi en gezond ${year}.`,
    allowedMentions: { parse: ['everyone'] },
    // Discord weigert een dubbel bericht als een poging toch was aangekomen
    nonce: `nieuwjaar-${year}`,
    enforceNonce: true
  };
}

/**
 * Verstuur de wens voor dit jaar, als dat nog niet gebeurd is
 * @returns {Promise<boolean>} true als de wens nu verstuurd is
 */
async function sendNewYearWish(client, config = {}, now = new Date()) {
  const year = amsterdamYear(now);
  const key = `nieuwjaar_${year}`;
  const db = getDatabase();

  // Eerst vastleggen, dan pas sturen: gaat de database stuk, dan volgt er geen ping per minuut
  const claimed = db.prepare("INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, '1')").run(key).changes === 1;
  if (!claimed) return false;

  try {
    const channel = await client.channels.fetch(config.NIEUWJAAR_CHANNEL_ID || DEFAULT_CHANNEL_ID);
    await channel.send(buildMessage(year));
  } catch (error) {
    db.prepare('DELETE FROM app_settings WHERE key = ?').run(key);
    throw error;
  }
  console.log(`Nieuwjaarswens voor ${year} verstuurd`);
  return true;
}

module.exports = { sendNewYearWish, buildMessage };
