// Gedeelde PvP-hulp voor de secundaire rampen (Hete aardappel, Zuivering, Wisselen, Weerwolf).
// Werkt op de server én in de browser: ES-module zonder Three.js en zonder klassen met toestand. Alles wat hier
// uitkomt is gewoon JSON (getallen en booleans), dus een ramp kan het zonder omzetten in een bericht zetten.
//
// De browser van de AANVALLER ziet de treffer (js/pvp.js) en meldt hem aan de server. De server controleert hier of
// die treffer mag (beide levend, niet zichzelf, dichtbij genoeg) en houdt de cooldown bij. Pas daarna stuurt de ramp
// een bericht naar de browser van het DOELWIT, die de schade toepast (health is client-side; zie docs/disasters/pvp.md).
//
// Let op: dit bestand staat bewust in js/rampen/ en NIET in js/rampen/server/. Die laatste map wordt automatisch als
// server-deel geladen (modules/disasters/rampen.js) en dan zou deze hulp als ramp gezien worden. (De structuurtest
// probeert elk bestand in js/rampen/ als ramp-fabriek; deze functies geven zonder argumenten geen ramp-object terug.)

/** Afstanden en bereik in blokken, op één plek zodat browser en server dezelfde waarden gebruiken. */
export const PVP = {
  bereik: 3.5,     // vanaf het oog tot het lichaam van het doelwit (browser-detectie en servercontrole)
  marge: 1.5,      // server: extra speling tussen voeten-afstand en straal-afstand (ooghoogte, lichaam, latency)
  cooldown: 500,   // ms tussen twee treffers van dezelfde aanvaller (rampen mogen dit per ramp aanpassen)
  half: 0.3,       // halve breedte van het lichaam
  hoogte: 1.8,     // hoogte van het lichaam; de voeten staan op pos.y
};

// a/b: { x, y, z } of een speler met { pos: { x, y, z } } (zoals sctx.spelers()). Geeft Infinity bij onzin.
export function afstand(a, b) {
  const p = a?.pos || a, q = b?.pos || b;
  if (!p || !q || ![p.x, p.y, p.z, q.x, q.y, q.z].every(Number.isFinite)) return Infinity;
  return Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
}

// Zoekt een speler in sctx.spelers(). Die lijst bevat op de server alleen levende spelers met een positie; toch
// controleren we `levend`, zodat een test of een andere sctx-vorm zich hetzelfde gedraagt.
function vind(sctx, id) {
  if (!sctx || typeof sctx.spelers !== 'function' || id == null) return null;
  let lijst;
  try { lijst = sctx.spelers(); } catch { return null; }
  if (!Array.isArray(lijst)) return null;
  for (const s of lijst) if (s && s.id === id) return s;
  return null;
}

export function isLevend(sctx, id) {
  const s = vind(sctx, id);
  return !!s && s.levend !== false;
}

/** De plek van een speler als [x, y, z] (2 decimalen, JSON-veilig), of null. Voor het zetje bij een treffer. */
export function positieVan(sctx, id) {
  const s = vind(sctx, id);
  const p = s?.pos;
  if (!p || ![p.x, p.y, p.z].every(Number.isFinite)) return null;
  return [Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100, Math.round(p.z * 100) / 100];
}

/**
 * Mag aanvallerId doelId op dit moment raken? Beide moeten leven, verschillend zijn en binnen bereik + marge staan.
 * @param {object} sctx  server-ctx van een ramp (heeft spelers())
 * @param {string} aanvallerId
 * @param {string} doelId
 * @param {{ bereik?: number, marge?: number }} [opties]
 * @returns {boolean}
 */
export function geldigeRaak(sctx, aanvallerId, doelId, { bereik = PVP.bereik, marge = PVP.marge } = {}) {
  if (aanvallerId == null || doelId == null || aanvallerId === doelId) return false;
  const a = vind(sctx, aanvallerId), d = vind(sctx, doelId);
  if (!a || !d || a.levend === false || d.levend === false) return false;
  return afstand(a, d) <= bereik + marge;
}

/**
 * Cooldown per aanvaller. `cooldowns` is een Map die de ramp zelf bewaart (bijv. in sstate); de waarde is het
 * tijdstip van de laatste treffer in ms. Zonder tijd (nu) gebruikt hij Date.now(); een test of de lobby kan
 * `t * 1000` meegeven voor een vaste klok.
 * @param {Map<string, number>} cooldowns
 * @param {string} aanvallerId
 * @param {number} [ms]      hoe lang na de vorige treffer je niet opnieuw mag slaan
 * @param {number} [nu]      tijdstip in ms
 * @returns {boolean} true = toegestaan (en de cooldown is meteen gezet)
 */
export function magSlaan(cooldowns, aanvallerId, ms = PVP.cooldown, nu = Date.now()) {
  if (!(cooldowns instanceof Map) || aanvallerId == null) return false;
  const vorige = cooldowns.get(aanvallerId) || 0;
  if (nu - vorige < ms) return false;
  cooldowns.set(aanvallerId, nu);
  return true;
}
