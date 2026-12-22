/**
 * Skins: art boven je profielfoto, te koop in de shop.
 *
 * Een skin koop je één keer met punten en houd je voor altijd (de maandreset raakt ze niet aan).
 * Je draagt er één tegelijk; wisselen of afzetten is gratis.
 *
 * skinOf(userId) is de centrale plek: elke module die een profielfoto meestuurt zet `skin: skinOf(id)` ernaast,
 * en web/skins.js tekent de art er overal hetzelfde boven.
 */

const { getDatabase } = require('../database');
const casino = require('./casino');

// Volgorde = volgorde in de shop. De art zelf staat in web/skins.js (zelfde id's).
// Nieuwe skin? Ook een 3D-model (zelfde id) in web/disasters/js/hoofddeksels.js, voor op het hoofd in Disasters.
const SKINS = {
  feest: { name: 'Feesthoedje', rarity: 'common', price: 5000 },
  visser: { name: 'Vissershoed', rarity: 'uncommon', price: 10000 },
  duivel: { name: 'Duivelshoorns', rarity: 'rare', price: 25000 },
  aureool: { name: 'Aureool', rarity: 'epic', price: 50000 },
  kroon: { name: 'Kroon', rarity: 'legendary', price: 100000 }
};

const equippedCache = new Map(); // userId -> skin-id of null

function isSkin(skin) {
  return typeof skin === 'string' && Object.prototype.hasOwnProperty.call(SKINS, skin);
}

/**
 * Welke skin iemand nu draagt (of null)
 */
function skinOf(userId) {
  if (!userId) return null;
  if (!equippedCache.has(userId)) {
    const row = getDatabase().prepare('SELECT skin FROM skin_equipped WHERE user_id = ?').get(userId);
    equippedCache.set(userId, row && isSkin(row.skin) ? row.skin : null);
  }
  return equippedCache.get(userId);
}

function ownedSkins(userId) {
  return getDatabase().prepare('SELECT skin FROM skin_purchases WHERE user_id = ?').all(userId)
    .map(r => r.skin).filter(isSkin);
}

/**
 * Alle skins met prijs, of je hem hebt en of je hem draagt
 */
function getSkinStatus(userId) {
  const owned = new Set(ownedSkins(userId));
  const equipped = skinOf(userId);
  return {
    equipped,
    items: Object.entries(SKINS).map(([id, { name, rarity, price }]) => ({
      id, name, rarity, price, owned: owned.has(id), equipped: equipped === id
    }))
  };
}

/**
 * Koop een skin; je draagt hem meteen
 */
function buySkin(userId, username, skin) {
  if (!isSkin(skin)) return { success: false, error: 'Onbekende skin.' };
  const { name, price } = SKINS[skin];
  casino.getOrCreateUser(userId, username);
  if (ownedSkins(userId).includes(skin)) return { success: false, error: 'Deze skin heb je al.' };
  const balance = casino.getUserBalance(userId);
  if (balance < price) return { success: false, error: `Nog ${price - balance} punten tekort` };

  const db = getDatabase();
  db.transaction(() => {
    casino.subtractBalance(userId, price);
    db.prepare('INSERT INTO skin_purchases (user_id, username, skin, price) VALUES (?, ?, ?, ?)').run(userId, username, skin, price);
    db.prepare('INSERT INTO skin_equipped (user_id, skin) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET skin = excluded.skin').run(userId, skin);
  })();
  equippedCache.set(userId, skin);
  casino.shopEvents.emit('skin', { userId, username, name, price });
  return { success: true, newBalance: casino.getUserBalance(userId) };
}

/**
 * Draag een skin die je hebt, of zet hem af (skin = null)
 */
function equipSkin(userId, skin) {
  const db = getDatabase();
  if (skin === null) {
    db.prepare('DELETE FROM skin_equipped WHERE user_id = ?').run(userId);
    equippedCache.set(userId, null);
    return { success: true };
  }
  if (!isSkin(skin)) return { success: false, error: 'Onbekende skin.' };
  if (!ownedSkins(userId).includes(skin)) return { success: false, error: 'Deze skin heb je nog niet gekocht.' };
  db.prepare('INSERT INTO skin_equipped (user_id, skin) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET skin = excluded.skin').run(userId, skin);
  equippedCache.set(userId, skin);
  return { success: true };
}

module.exports = { SKINS, skinOf, getSkinStatus, buySkin, equipSkin };
