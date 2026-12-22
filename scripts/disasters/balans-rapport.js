// Rapport van de zelflerende balans (docs/disasters/balans.md). Alleen lezen: de database wordt read-only geopend.
//   node scripts/disasters/balans-rapport.js [--db pad] [--combinaties 20]
// Zonder --db: VISSTICK_DB_PATH, anders bot.db in de repo.

const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');
const { leesSoorten } = require('../../modules/disasters/golven');
const { laadServerDelen } = require('../../modules/disasters/rampen');
const { leer, maakPlan, advies, MET_INTENSITEIT, GROEPEN, DOEL } = require('../../modules/disasters/balans');
const { leesInstelling, leesPotjes, leesStand } = require('../../modules/disasters/balans-dienst');

const optie = naam => { const i = process.argv.indexOf(naam); return i > 0 ? process.argv[i + 1] : null; };
const pct = v => (Number.isFinite(v) ? `${Math.round(v * 100)}%` : '-');
const tijd = s => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '-');

function tabel(kop, rijen) {
  const b = kop.map((k, i) => Math.max(k.length, ...rijen.map(r => String(r[i]).length)));
  const regel = r => r.map((v, i) => (i && i < kop.length - 1 ? String(v).padStart(b[i]) : String(v).padEnd(b[i]))).join('  ').trimEnd();
  return [regel(kop), b.map(n => '-'.repeat(n)).join('  '), ...rijen.map(regel)].join('\n');
}

/** Overleving en tijden over de potjes waarin `erin` waar is. Wie wegging (derde veld) telt niet bij de overleving. */
function cijfers(potjes, erin = () => true) {
  let n = 0, spelers = 0, over = 0;
  const doodOp = [];
  for (const p of potjes) {
    if (!erin(p)) continue;
    n++;
    for (const [t, oorzaak, weg] of p.spelers) { if (weg) continue; spelers++; if (oorzaak) doodOp.push(t); else over++; }
  }
  doodOp.sort((a, b) => a - b);
  return { n, spelers, over: spelers ? over / spelers : NaN, mediaan: doodOp[doodOp.length >> 1], vroeg: spelers ? doodOp.filter(t => t < 30).length / spelers : NaN };
}

function rapport(db, { combinaties = 20 } = {}) {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'disasters_potjes'").get()) return 'Nog geen gemeten potjes (de tabel bestaat nog niet).';
  const inst = leesInstelling(db), potjes = leesPotjes(db, inst.vanaf), uit = [];
  const soorten = leesSoorten(laadServerDelen(() => {}).map(d => d.id));
  const stand = leesStand(db, inst.vanaf) || { u: {}, w: {} }, model = leer(potjes, soorten), plan = maakPlan(model, stand);
  const status = db.prepare('SELECT status, COUNT(*) AS n FROM disasters_potjes WHERE id > ? GROUP BY status ORDER BY n DESC').all(inst.vanaf);
  const alles = cijfers(potjes);

  uit.push(`Disasters-balans: leren staat ${inst.aan ? 'AAN' : 'UIT (standaardbalans, meten gaat door)'}${inst.vanaf ? `, opnieuw begonnen na potje ${inst.vanaf}` : ''}`);
  uit.push(`Bewaarde potjes: ${status.map(s => `${s.n} ${s.status}`).join(', ') || 'geen'}. Alleen "telt" telt mee.`);
  if (!potjes.length) { uit.push('Nog niets om van te leren: alle rampen hebben gewicht 1 en intensiteit 1.'); return uit.join('\n'); }
  uit.push(`Overleving: ${pct(alles.over)} van ${alles.spelers} spelers (doel ${pct(DOEL.band[0])}-${pct(DOEL.band[1])}). Verwacht met de stand van nu: ${pct(plan.voorspeld)}.`);
  uit.push(`Wie doodging hield het in het midden ${tijd(alles.mediaan)} vol; ${pct(alles.vroeg)} was binnen 30 s dood.`);
  const metItems = potjes.filter(p => p.items);
  if (metItems.length) {
    const som = metItems.reduce((a, p) => a + Object.values(p.items.soort || {}).reduce((b, t) => b + (t[2] || 0), 0), 0);
    uit.push(`Items: ${metItems.length} van de ${potjes.length} potjes, gemiddeld ${(som / metItems.length).toFixed(1)} keer gebruikt per potje; geschat ${pct(1 - model.hulp)} minder doden daardoor (al verrekend in de dodelijkheid).`);
  }
  if (potjes.length < 30) uit.push('LET OP: minder dan 30 potjes, dit zegt nog weinig.');

  uit.push('\nPer ramp (dodelijkheid: 1 = zoals bedoeld, bij intensiteit 1; zekerheid: 0% = niets gezien)');
  const eigen = Object.fromEntries(Object.keys(soorten).map(id => [id, 0]));
  for (const p of potjes) for (const [, o] of p.spelers) if (o in eigen) eigen[o]++;
  const rijen = Object.keys(soorten).map(id => {
    const c = cijfers(potjes, p => p.rampen.some(r => r[0] === id));
    return [id, soorten[id] === 'primair' ? 'prim' : 'sec', c.n, pct(c.over), eigen[id], model.theta[id].toFixed(2), (stand.w[id] ?? 1).toFixed(2),
      MET_INTENSITEIT.has(id) ? (stand.u[id] ?? 1).toFixed(2) : 'vast', pct(model.zeker[id]), advies(model, stand, id)];
  }).sort((a, b) => b[5] - a[5]);
  uit.push(tabel(['ramp', 'soort', 'potjes', 'overleving', 'doden op naam', 'dodelijkheid', 'gewicht', 'intensiteit', 'zekerheid', 'advies'], rijen));

  uit.push(`\nCombinaties (samen: 1 = precies de optelsom, hoger = ze versterken elkaar; de ${combinaties} met de meeste gegevens)`);
  const paren = Object.entries(model.paren).sort((a, b) => b[1].E - a[1].E).slice(0, combinaties).map(([k, p]) => {
    const [a, b] = k.split('+'), c = cijfers(potjes, q => [a, b].every(id => q.rampen.some(r => r[0] === id)));
    const oordeel = p.E < 2 ? 'te weinig gegevens' : p.zwaar > 1.9 ? 'te dodelijk samen' : p.zwaar < 0.5 ? 'te tam samen' : plan.paar[k] > 1 ? 'werkt goed' : 'goed';
    return [`${a} + ${b}`, c.n, pct(c.over), p.samen.toFixed(2), (plan.paar[k] ?? 1).toFixed(2), pct(p.zeker), oordeel];
  });
  uit.push(paren.length ? tabel(['combinatie', 'potjes', 'overleving', 'samen', 'gewicht', 'zekerheid', 'advies'], paren) : 'Nog geen.');

  const f = model.factor;
  uit.push(`\nOmstandigheden (1 = gemiddeld gevaar): golf ${f.golf.map((v, i) => `${i + 1}: ${v.toFixed(2)}`).join(', ')} · spelers ${f.groep.map((v, i) => `${GROEPEN[i]}: ${v.toFixed(2)}`).join(', ')} · map ${model.maps.map((m, i) => `${m}: ${f.map[i].toFixed(2)}`).join(', ')}`);
  return uit.join('\n');
}

if (require.main === module) {
  const pad = optie('--db') || process.env.VISSTICK_DB_PATH || path.join(__dirname, '../../bot.db');
  if (!fs.existsSync(pad)) { console.error(`Database niet gevonden: ${pad}`); process.exit(1); }
  const db = new Database(pad, { readonly: true, fileMustExist: true });
  try { console.log(rapport(db, { combinaties: Math.max(1, Number(optie('--combinaties')) || 20) })); } finally { db.close(); }
}

module.exports = { rapport };
