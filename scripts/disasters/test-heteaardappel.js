// Gerichte test voor de secundaire ramp Hete aardappel (Hot Potato):
//   node scripts/disasters/test-heteaardappel.js
// 1. Server-deel: drager kiezen, toestand voor laatkomers, ongeldige treffers negeren, doorgeven bij een geldige
//    raak (met cooldown en bovengrens), ontploffen na de tijd (sctx.dood + schadeberichten) en meteen ontploffen als
//    de drager op een andere manier doodgaat; nooit gooien bij rommel.
// 2. Browser-deel: ctx.pvp registreren, titel bij het krijgen, de drager sneller en daarna weer normaal, de
//    actiebalk, de eigen schade/duw en het knalbeeld.
// Alle berichten moeten gewone JSON zijn (geen Map, undefined of NaN).
const assert = require('assert');
const { maakServer, HETEAARDAPPEL } = require('../../web/disasters/js/rampen/server/heteaardappel.js');
const { heteaardappel } = require('../../web/disasters/js/rampen/heteaardappel.js');

let ok = 0;
const check = (naam, v) => { assert.ok(v, naam); ok++; };
const gelijk = (naam, a, b) => { assert.deepStrictEqual(a, b, naam); ok++; };
const json = o => JSON.parse(JSON.stringify(o));
const jsonVeilig = (naam, o) => check(`${naam}: JSON-veilig`, JSON.stringify(json(o)) === JSON.stringify(o));

// ---------- Nep-server-ctx ----------
function maakSctx(spelers, random = () => 0) {
  const uit = { alle: [], naar: [], doden: [] };
  const sctx = {
    tps: 20,
    random,
    spelers: () => spelers.filter(p => p && p.levend !== false),
    zend: b => uit.alle.push(b),
    zendNaar: (id, b) => uit.naar.push({ id, b }),
    dood: (id, oorzaak) => {
      uit.doden.push({ id, oorzaak });
      const p = spelers.find(p => p.id === id);
      if (p) { p.levend = false; return true; }
      return false;
    },
  };
  return { sctx, uit, spelers };
}

const speler = (id, x, y, z) => ({ id, naam: id.toUpperCase(), levend: true, pos: { x, y, z } });

// ---------- 1. Server-deel ----------
{
  const spelers = [speler('p0', 0, 0, 0), speler('p1', 2, 0, 0), speler('p2', 30, 0, 0)];
  const { sctx, uit } = maakSctx(spelers);
  const srv = maakServer();
  const s = {};

  srv.start(sctx, s);
  check('start kiest de drager (random 0 → p0)', s.drager === 'p0');
  check('start geeft 20 s (400 ticks) en de naam mee', s.rest === 400 && s.naam === 'P0');
  gelijk('start stuurt één bericht naar iedereen', uit.alle.length, 1);
  const start = uit.alle[0];
  check('startbericht heeft drager, naam en rest', start.drager === 'p0' && start.naam === 'P0' && start.rest === 400);
  jsonVeilig('startbericht', start);
  gelijk('toestand voor een laatkomer is hetzelfde', srv.toestand(sctx, s), start);

  // Rommel en ongeldige treffers: geen fout, geen bericht en de cooldown gaat niet op.
  const voor = uit.alle.length;
  for (const junk of [null, undefined, 0, 'x', [], {}, { soort: 'raak' }, { soort: 'raak', doel: 5 },
    { soort: 'raak', doel: 'p0' }, { soort: 'raak', doel: 'p2' }, { soort: 'wat', doel: 'p1' }]) {
    srv.ontvang(sctx, s, 'p0', junk);
  }
  srv.ontvang(sctx, s, 'p1', { soort: 'raak', doel: 'p0' });   // niet de drager
  check('ongeldige treffers en rommel doen niets', uit.alle.length === voor && s.drager === 'p0');

  // Cooldown met een vaste klok, zodat de test niet van de echte tijd afhangt.
  const echteNu = Date.now;
  let nu = 1_000_000;
  Date.now = () => nu;
  try {
    srv.ontvang(sctx, s, 'p0', { soort: 'raak', doel: 'p1' });
    check('geldige raak geeft de aardappel door', s.drager === 'p1' && s.naam === 'P1');
    check('doorgeven verlengt de tijd met 2 s', s.rest === 440);
    const door = uit.alle[uit.alle.length - 1];
    check('doorgeefbericht is een nieuwe drager', door.drager === 'p1' && door.rest === 440);
    jsonVeilig('doorgeefbericht', door);

    srv.ontvang(sctx, s, 'p1', { soort: 'raak', doel: 'p0' });
    check('de nieuwe drager mag meteen teruggeven', s.drager === 'p0' && s.rest === 480);
    srv.ontvang(sctx, s, 'p0', { soort: 'raak', doel: 'p1' });
    check('cooldown: dezelfde aanvaller mag niet meteen weer', s.drager === 'p0' && s.rest === 480);
    nu += 600;
    srv.ontvang(sctx, s, 'p0', { soort: 'raak', doel: 'p1' });
    check('cooldown: na 500 ms mag het weer', s.drager === 'p1' && s.rest === 520);

    // Bovengrens: de resterende tijd komt nooit boven HETEAARDAPPEL.max.
    s.rest = Math.round(HETEAARDAPPEL.max * 20) - 10;
    nu += 600;
    srv.ontvang(sctx, s, 'p1', { soort: 'raak', doel: 'p0' });
    check('de tijd heeft een bovengrens', s.rest === Math.round(HETEAARDAPPEL.max * 20));
  } finally { Date.now = echteNu; }
}

// ---------- 2. Ontploffen na de tijd ----------
{
  const spelers = [speler('p0', 0, 0, 0), speler('p1', 3, 0, 0), speler('p2', 30, 0, 0)];
  const { sctx, uit } = maakSctx(spelers);
  const srv = maakServer();
  const s = {};
  srv.start(sctx, s);

  let klaar = false;
  for (let i = 0; i < 400; i++) {
    const u = srv.tick(sctx, s);
    if (u === 'klaar') { klaar = true; break; }
  }
  check('na 20 s geeft de server-tick klaar', klaar);
  gelijk('de drager is doodgegaan met oorzaak heteaardappel', uit.doden, [{ id: 'p0', oorzaak: 'heteaardappel' }]);
  const knal = uit.alle.find(b => Array.isArray(b.ontplof));
  check('iedereen krijgt een ontploffingsbericht op de plek van de drager',
    !!knal && knal.ontplof[0] === 0 && knal.ontplof[1] === 0 && knal.ontplof[2] === 0);
  jsonVeilig('ontploffingsbericht', knal);
  const schade = uit.naar.filter(x => x.b.schade != null);
  check('alleen de speler binnen 4 blokken krijgt schade', schade.length === 1 && schade[0].id === 'p1');
  check('dichtbij krijgt 8 schade (4 hartjes)', schade[0].b.schade === 8 && schade[0].b.doel === 'p1');
  check('de schade komt van de knal', Array.isArray(schade[0].b.van) && schade[0].b.van[0] === 0);
  jsonVeilig('schadebericht', schade[0].b);

  const voor = uit.alle.length, doden = uit.doden.length;
  check('nog een tick blijft klaar', srv.tick(sctx, s) === 'klaar');
  check('en ontploft niet nog een keer', uit.alle.length === voor && uit.doden.length === doden);
  check('toestand is leeg na de knal', srv.toestand(sctx, s) === null);
}

// ---------- 3. Drager gaat op een andere manier dood: meteen ontploffen ----------
{
  const spelers = [speler('p0', 10, 5, 10), speler('p1', 11, 5, 10), speler('p2', 40, 5, 10)];
  const { sctx, uit } = maakSctx(spelers);
  const srv = maakServer();
  const s = {};
  srv.start(sctx, s);
  check('drager gekozen', s.drager === 'p0');

  // De lobby heeft de drager al doodgemaakt: hij staat niet meer in sctx.spelers().
  spelers[0].levend = false;
  check('tick stopt meteen als de drager weg is', srv.tick(sctx, s) === 'klaar');
  check('de drager wordt niet nog eens gedood', uit.doden.length === 0);
  const knal = uit.alle.find(b => Array.isArray(b.ontplof));
  check('hij ontploft op zijn laatste plek', !!knal && knal.ontplof[0] === 10 && knal.ontplof[1] === 5 && knal.ontplof[2] === 10);
  check('de speler ernaast krijgt schade', uit.naar.length === 1 && uit.naar[0].id === 'p1' && uit.naar[0].b.schade === 8);
  check('de verre speler niet', !uit.naar.some(x => x.id === 'p2'));
}

// ---------- 4. Ook de laatste drager ontploft als hij op een andere manier doodgaat ----------
{
  const spelers = [speler('p0', 1, 2, 3)];
  const { sctx, uit } = maakSctx(spelers);
  const srv = maakServer();
  const s = {};
  srv.start(sctx, s);
  spelers[0].levend = false;
  check('de laatste drager ontploft ook', srv.tick(sctx, s) === 'klaar');
  const knal = uit.alle.find(b => Array.isArray(b.ontplof));
  check('op zijn laatste plek', !!knal && knal.ontplof.join() === '1,2,3');
  check('zonder nog een dood of schade', uit.doden.length === 0 && uit.naar.length === 0);
}

// ---------- 5. Geen spelers ----------
{
  const { sctx, uit } = maakSctx([]);
  const srv = maakServer();
  const s = {};
  srv.start(sctx, s);
  check('start zonder spelers gooit niet', s.drager === null);
  check('en de tick geeft klaar', srv.tick(sctx, s) === 'klaar');
  check('zonder spelers geen berichten', uit.alle.length === 0 && uit.naar.length === 0 && uit.doden.length === 0);
  check('toestand zonder spelers is null', srv.toestand(sctx, s) === null);
}

// ---------- 6. Browser-deel ----------
{
  const hud = { titels: [], meldingen: [] };
  hud.title = (...a) => hud.titels.push(a);
  const p = {
    pos: { x: 0, y: 0, z: 0 }, snelheid: 1, dead: false,
    knocks: [], schades: [],
    knockback(x, y, z) { this.knocks.push([x, y, z]); },
    damage(a, c) { this.schades.push([a, c]); return a; },
  };
  const ctx = {
    tps: 20,
    world: null,
    player: () => p,
    ikId: () => 'p0',
    hud,
    melding: (...a) => hud.meldingen.push(a),
    naarServer: (id, b) => { ctx.verzonden.push([id, b]); },
    verzonden: [],
    pvp: { ids: [], fns: [], registreer(id, fn) { this.ids.push(id); this.fns.push(fn); }, weg(id) { this.wegId = id; } },
    effecten: { knallen: 0, vonken() {}, explosie() { this.knallen++; } },
  };
  const ramp = heteaardappel();
  const s = {};
  ramp.start(ctx, s);
  check('browser registreert zich bij Pvp', ctx.pvp.ids[0] === 'heteaardappel' && ctx.pvp.fns.length === 1);

  // De callback meldt alleen de treffer; de server controleert hem.
  ctx.pvp.fns[0]('p1', ctx);
  check('Pvp-treffer gaat als raak naar de server', ctx.verzonden.length === 1 && ctx.verzonden[0][0] === 'heteaardappel'
    && ctx.verzonden[0][1].soort === 'raak' && ctx.verzonden[0][1].doel === 'p1');
  jsonVeilig('raak-bericht van de browser', ctx.verzonden[0][1]);

  // De eigen speler krijgt de aardappel: titel, aftelling en snelheid.
  ramp.ontvang(ctx, s, { drager: 'p0', naam: 'P0', rest: 400 });
  check('titel bij het krijgen', hud.titels.length === 1 && hud.titels[0][0] === 'Hete aardappel!');
  ramp.tick(ctx, s);
  check('de drager is sneller', p.snelheid === HETEAARDAPPEL.snelheid);
  const balkDrager = ramp.balk(ctx, s);
  check('de drager ziet de aftelling', JSON.stringify(balkDrager).includes('nog 20 s'));

  // Doorgeven: de snelheid gaat er meteen weer af en de rest ziet bij wie hij is.
  ramp.ontvang(ctx, s, { drager: 'p1', naam: 'P1', rest: 420 });
  check('na doorgeven is de snelheid weer normaal', p.snelheid === 1);
  const balkRest = ramp.balk(ctx, s);
  check('de rest ziet "Hete aardappel bij P1"', JSON.stringify(balkRest).includes('Hete aardappel bij')
    && JSON.stringify(balkRest).includes('P1'));

  // Weer drager, en dan dood: ook dan gaat de versnelling eraf.
  ramp.ontvang(ctx, s, { drager: 'p0', naam: 'P0', rest: 300 });
  ramp.tick(ctx, s);
  check('weer drager: de snelheid is terug', p.snelheid === HETEAARDAPPEL.snelheid);
  p.dead = true;
  ramp.tick(ctx, s);
  check('bij dood gaat de snelheid terug', p.snelheid === 1);
  p.dead = false;

  // Schade: alleen voor het doelwit zelf (de server stuurt het alleen naar dat doelwit).
  ramp.ontvang(ctx, s, { schade: 8, doel: 'p1', van: [0, 0, 0] });
  check('schade voor een ander doelwit wordt genegeerd', p.schades.length === 0);
  ramp.ontvang(ctx, s, { schade: 8, doel: 'p0', van: [5, 0, 0] });
  check('eigen schade wordt toegepast met oorzaak heteaardappel', p.schades.length === 1
    && p.schades[0][0] === 8 && p.schades[0][1] === 'heteaardappel');
  check('en de speler wordt weggeslingerd', p.knocks.length === 1 && p.knocks[0][0] < 0);

  // De knal: beeld (binnen 48 blokken) en de browser-tick geeft klaar.
  ramp.ontvang(ctx, s, { ontplof: [0, 0, 0], naam: 'P1' });
  check('het knalbeeld wordt getoond', ctx.effecten.knallen === 1);
  check('na de knal geeft de browser-tick klaar', ramp.tick(ctx, s) === 'klaar');
  ramp.stop(ctx, s);
  check('stop haalt de Pvp-callback weer weg', ctx.pvp.wegId === 'heteaardappel');
  check('stop zet de snelheid terug', p.snelheid === 1);
}

console.log(`test-heteaardappel: ${ok} controles ok`);
