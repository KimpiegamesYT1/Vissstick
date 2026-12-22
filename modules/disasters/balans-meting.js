/**
 * Disasters: meet één potje voor de zelflerende balans (docs/disasters/balans.md). De lobby roept dit aan vanuit een paar
 * haken; hier komen geen namen of account-id's binnen, alleen tijden en oorzaken.
 */

const { ITEMS } = require('../../web/disasters/js/items/gegevens.js');

// Oorzaken in het doodsbericht die anders heten dan de ramp. De rest van de lijst mag alleen letterlijk een ramp of een van
// ALGEMEEN zijn: de browser stuurt vrije tekst, en die slaan we nooit op.
const OORZAAK_RAMP = { tnt: 'tntregen', aambeeld: 'aambeeldregen', wither: 'withers', lava: 'vloerlava', weerwolfdood: 'weerwolf' };
const ALGEMEEN = new Set(['val', 'void', 'verdronken', 'explosie', 'vuur', 'pvp']);
// Geen echte dood: de speler ging weg of werd weggehaald. Zijn tijd telt mee tot dat moment, daarna weten we niets.
const WEG = new Set(['verliet het spel', 'inactief', 'achtergrond tijdens het spel', 'plaats gemaakt voor een ingelogde speler', 'plaats gemaakt voor een speler', 'beheerder']);

class PotjeMeting {
  /** @param {{ nu: number, map: string, deelnemers: number, bots: number, soorten: object, plan: object|null, beheerd?: boolean, normaal?: boolean }} o
   *  normaal = golven aan en geen vaste speltijd (anders is het een testpotje). */
  constructor({ nu, map, deelnemers, bots, soorten, plan, beheerd = false, normaal = true }) {
    this.begin = nu; this.map = map; this.n = deelnemers; this.bots = bots; this.soorten = soorten; this.plan = plan;
    this.beheerd = beheerd; this.normaal = normaal;
    this.golf = 0; this.golfIds = new Set();
    this.rampen = [];    // [id, van, tot | null, golf]
    this.spelers = [];   // [s geleefd, oorzaak | null, weg]
    this.items = null;   // { soort: [verschenen, opgepakt, gebruikt] } (telt mee in items/logica.js); null = spel zonder items
    this.hulp = {};      // ramp -> [aantal keer een item gebruikt, geschatte hulp in levens]
  }

  sec(nu) { return Math.max(0, Math.round((nu - this.begin) / 100) / 10); }

  opGolf(nr, ids) { this.golf = nr; for (const id of ids) this.golfIds.add(id); }

  /** Een ramp gaat aan of uit (ServerRampen). Aan zonder dat de golven hem kozen = met de hand gestart. */
  ramp(id, aan, nu) {
    if (aan) {
      if (!this.golfIds.has(id)) this.beheerd = true;
      this.rampen.push([id, this.sec(nu), null, this.golf]);
    } else {
      const r = this.rampen.find(x => x[0] === id && x[2] === null);
      if (r) r[2] = this.sec(nu);
    }
  }

  /** Dit potje heeft items; telling is het lopende overzicht van Items.meting(). */
  metItems(telling) { this.items = telling; }

  /** Een item is n keer gebruikt (zonder speler). Het telt bij de rampen die nu aan staan: past het item bij een daarvan
   *  (alleen/bij in items/gegevens.js), dan alleen daarbij; de geschatte hulp wordt over die rampen verdeeld. */
  item(soort, n = 1) {
    const d = Object.hasOwn(ITEMS, soort) && ITEMS[soort], aan = this.rampen.filter(r => r[2] === null).map(r => r[0]);
    if (!d || !aan.length || !(n > 0)) return;
    const past = aan.filter(id => d.alleen?.includes(id) || d.bij?.includes(id)), bij = past.length ? past : aan;
    for (const id of bij) { const h = this.hulp[id] ||= [0, 0]; h[0] += n; h[1] += n * (d.hulp || 0) / bij.length; }
  }

  dood(oorzaak, nu) {
    if (WEG.has(oorzaak)) { this.spelers.push([this.sec(nu), null, true]); return; }
    const naam = OORZAAK_RAMP[oorzaak] || oorzaak;
    this.spelers.push([this.sec(nu), Object.hasOwn(this.soorten, naam) || ALGEMEEN.has(naam) ? naam : 'anders', false]);
  }

  /** Haalde het einde. wegSinds = moment waarop de verbinding wegviel (die laatste seconden weten we niet), of 0. */
  overleefd(nu, wegSinds = 0) { this.spelers.push([this.sec(wegSinds || nu), null, !!wegSinds]); }

  /** Het resultaat, klaar om op te slaan. status 'telt' = hiervan leren. */
  resultaat(nu, afgebroken = false) {
    const eind = this.sec(nu);
    for (const r of this.rampen) if (r[2] === null) r[2] = eind;
    const status = this.beheerd ? 'beheerd' : this.bots ? 'bots' : !this.normaal ? 'test'
      : afgebroken || this.spelers.every(s => s[2]) ? 'afgebroken' : this.rampen.length && this.spelers.length === this.n ? 'telt' : 'onvolledig';
    const u = {};
    for (const [id] of this.rampen) { const v = this.plan?.intensiteit?.[id]; if (v !== undefined && v !== 1) u[id] = v; }
    return { op: nu, map: this.map, n: this.n, speltijd: eind, status, rampen: this.rampen,
      spelers: this.spelers.map(([t, o, weg]) => (weg ? [t, null, 1] : [t, o])).sort((a, b) => a[0] - b[0]), intensiteit: u,
      items: this.items && { soort: { ...this.items }, ramp: Object.fromEntries(Object.entries(this.hulp).map(([id, [n, h]]) => [id, [n, Math.round(h * 1000) / 1000]])) } };
  }
}

module.exports = { PotjeMeting, OORZAAK_RAMP, ALGEMEEN, WEG };
