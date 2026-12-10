// Test: de gedeelde PvP-basis (web/disasters/js/pvp.js en rampen/pvp-hulp.js).
//   node scripts/disasters/test-pvp.js
// 1. De hulpjes: afstand, isLevend, geldigeRaak (afstand/levend/zichzelf) en de cooldown.
// 2. De server-ctx: sctx.dood en sctx.teleporteer via een echte Lobby, met JSON-veilige berichten.
// 3. sctx.bijEinde: vóór de uitslag, precies één keer, zonder recursie als de laatste speler sterft.
// 4. Pvp in de browser: één detectie per klik, toeschouwers en dode spelers overslaan, zonder ctx.andere niets doen.
const assert = require('assert');
const { Lobby } = require('../../modules/disasters/lobby');
const { testKaarten } = require('./test/kaart');
const { afstand, isLevend, geldigeRaak, magSlaan, PVP } = require('../../web/disasters/js/rampen/pvp-hulp.js');
const { Pvp, zichtVrij, pvpTreffer, TREFFER } = require('../../web/disasters/js/pvp.js');

let ok = 0;
const check = (naam, v) => { assert.ok(v, naam); ok++; };
const json = o => JSON.parse(JSON.stringify(o));
const jsonVeilig = (naam, o) => check(`${naam}: JSON-veilig`, JSON.stringify(json(o)) === JSON.stringify(o));

// ---------- 1. Hulpjes ----------
check('PVP is gewone JSON', JSON.stringify(json(PVP)) === JSON.stringify(PVP));
check('afstand tussen posities', afstand({ x: 0, y: 0, z: 0 }, { x: 3, y: 4, z: 0 }) === 5);
check('afstand met spelers ({ pos })', afstand({ pos: { x: 1, y: 1, z: 1 } }, { pos: { x: 4, y: 5, z: 1 } }) === 5);
check('afstand met onzin is Infinity', afstand(null, { x: 0, y: 0, z: 0 }) === Infinity);

const nepSctx = { spelers: () => [
  { id: 'a', levend: true, pos: { x: 0, y: 0, z: 0 } },
  { id: 'b', levend: true, pos: { x: 2, y: 0, z: 0 } },
  { id: 'c', levend: true, pos: { x: 50, y: 0, z: 0 } },
  { id: 'd', levend: false, pos: { x: 1, y: 0, z: 0 } },
] };
check('isLevend: levend', isLevend(nepSctx, 'a'));
check('isLevend: dood', !isLevend(nepSctx, 'd'));
check('isLevend: onbekend', !isLevend(nepSctx, 'x'));
check('geldigeRaak: dichtbij', geldigeRaak(nepSctx, 'a', 'b'));
check('geldigeRaak: te ver', !geldigeRaak(nepSctx, 'a', 'c'));
check('geldigeRaak: zichzelf', !geldigeRaak(nepSctx, 'a', 'a'));
check('geldigeRaak: doel dood', !geldigeRaak(nepSctx, 'a', 'd'));
check('geldigeRaak: onbekend', !geldigeRaak(nepSctx, 'a', 'x'));
check('geldigeRaak: eigen bereik', geldigeRaak(nepSctx, 'a', 'b', { bereik: 2, marge: 0 }));
check('geldigeRaak: eigen bereik te klein', !geldigeRaak(nepSctx, 'a', 'b', { bereik: 2, marge: -0.1 }));

{
  const cd = new Map();
  check('cooldown: eerste keer', magSlaan(cd, 'a', 500, 1000));
  check('cooldown: meteen daarna niet', !magSlaan(cd, 'a', 500, 1100));
  check('cooldown: andere speler mag wel', magSlaan(cd, 'b', 500, 1100));
  check('cooldown: na de tijd weer', magSlaan(cd, 'a', 500, 1500));
  check('cooldown: zonder Map niet', !magSlaan(null, 'a', 500, 2000));
}

// ---------- 2. En 3. Server-ctx via een echte Lobby ----------
const { maps, kaart } = testKaarten();
let t = 1000;
const lobby = new Lobby({ maps, instellingen: { spel: 3600, golven: false } });
const A = { json: [] }, B = { json: [] };
A.send = m => A.json.push(m); B.send = m => B.json.push(m);
const sa = lobby.join({ id: 'a', username: 'A' }, A.send, t);
const sb = lobby.join({ id: 'b', username: 'B' }, B.send, t);
lobby.bericht('a', { t: 'stem', map: kaart.id }, t);
lobby.tick(++t);
lobby.volgendeFase();                    // stemmen → laden
lobby.bericht('a', { t: 'geladen', map: kaart.id }, t);
lobby.bericht('b', { t: 'geladen', map: kaart.id }, t);

const sctx = lobby.rampen.ctxVoor({ def: { id: 'pvp-test' }, state: {} });
check('geen posities vóór het spel', sctx.spelers().length === 0);
check('dood alleen in het spel', sctx.dood('a', 'test') === false && sa.levend);
check('teleporteer alleen in het spel', !sctx.teleporteer('a', 1, 2, 3));

lobby.volgendeFase();                    // verspreiden → spel
check('spel gestart', lobby.fase === 'spel' && sa.levend && sb.levend);
sa.pos = { x: 10, y: 5, z: 10, yaw: 0, pitch: 0, vlag: 0 };
sb.pos = { x: 11, y: 5, z: 10, yaw: 0, pitch: 0, vlag: 0 };
check('spelers met positie', sctx.spelers().length === 2);
check('dichtbij is een geldige raak', geldigeRaak(sctx, 'a', 'b'));
sb.pos.x = 40;
check('ver weg is geen geldige raak', !geldigeRaak(sctx, 'a', 'b'));
sb.pos.x = 11;

// Teleporteren: serverpositie meteen goed, en de browser krijgt { t: 'terug' } (anders draait MAX_STAP het terug).
A.json.length = 0;
check('teleporteer levende speler', sctx.teleporteer('a', 20, 6, 20) === true);
check('serverpositie is de nieuwe plek', sa.pos.x === 20 && sa.pos.y === 6 && sa.pos.z === 20);
const terug = A.json.find(m => m.t === 'terug');
check('doelwit krijgt terug-bericht', terug && terug.x === 20 && terug.y === 6 && terug.z === 20);
jsonVeilig('terug', terug);
check('teleporteer met onzin', sctx.teleporteer('a', NaN, 6, 20) === false);
check('teleporteer onbekende speler', sctx.teleporteer('x', 1, 2, 3) === false);

// Dood: de lobby doet het gewone werk (broadcast + toeschouwer) en de uitslag blijft kloppen.
A.json.length = 0; B.json.length = 0;
check('dood levende speler', sctx.dood('b', 'pvp-test') === true);
check('speler is dood op de server', !sb.levend && sb.rol === 'toeschouwer');
const doodsbericht = B.json.find(m => m.t === 'dood' && m.id === 'b');
check('dood-bericht naar iedereen', !!doodsbericht && A.json.some(m => m.t === 'dood' && m.id === 'b'));
check('dood-oorzaak in het bericht', doodsbericht.oorzaak === 'pvp-test');
jsonVeilig('dood', doodsbericht);
check('tweede keer dood is niets', sctx.dood('b', 'nogmaals') === false);
check('dode speler is niet levend', !isLevend(sctx, 'b'));
check('dode speler is geen geldig doelwit', !geldigeRaak(sctx, 'a', 'b'));
check('dode speler teleporteren kan niet', sctx.teleporteer('b', 5, 5, 5) === false);
check('spel loopt door zolang a leeft', lobby.fase === 'spel');

// bijEinde: vóór het verzamelen van de overlevers. De eerste haak doodt de laatste speler (dat mag geen recursie
// geven), de tweede haak gooit een fout (dat mag de uitslag niet breken).
let gehaakt = 0, levendInHaak = -1;
sctx.bijEinde(() => { gehaakt++; levendInHaak = lobby.levenden(); sctx.dood('a', 'zuivering'); });
sctx.bijEinde(() => { throw new Error('kapotte haak'); });
check('bijEinde nog niet gedraaid', gehaakt === 0 && lobby.fase === 'spel');
lobby.naarUitslag();
check('bijEinde precies één keer', gehaakt === 1);
check('haak zag de speler nog leven', levendInHaak === 1);
check('laatste dood door de haak telt mee', lobby.fase === 'uitslag' && !sa.levend);
const uitslag = A.json.find(m => m.t === 'uitslag');
check('uitslag zonder overlevers', uitslag && uitslag.overlevers.length === 0);
jsonVeilig('uitslag', uitslag);
check('haken zijn opgeruimd', lobby.rampen.eindeHaken.length === 0);

// ---------- 4. Pvp in de browser ----------
{
  const pvp = new Pvp();
  let hits = 0, geraakt = null;
  pvp.registreer('test', id => { hits++; geraakt = id; });
  const player = { pos: { x: 0, y: 0, z: 0 }, invoer: { yaw: 0 }, pitch: 0, kliks: 1, dead: false, sneaking: false };
  const ctxLeeg = { player: () => player };
  pvp.tick(ctxLeeg);                         // eerste klik: alleen de teller onthouden
  player.kliks++;
  check('zonder andere spelers doet Pvp niets', pvp.tick(ctxLeeg) === null && hits === 0);

  const doel = { id: 'b', levend: true, zicht: { x: 0, y: 0, z: -2, geest: false } };
  const andere = { spelers: new Map([['b', doel]]) };
  const ctx = { player: () => player, andere, ikId: () => 'a' };
  player.kliks++;
  check('klik op een speler in de kijkrichting', pvp.tick(ctx) === 'b' && hits === 1 && geraakt === 'b');
  pvp.tick(ctx);
  check('één detectie per klik', hits === 1);

  player.kliks++;
  doel.zicht.geest = true;
  check('toeschouwers zijn geen doelwit', pvp.tick(ctx) === null && hits === 1);
  doel.zicht.geest = false;
  doel.levend = false;
  player.kliks++;
  check('dode spelers zijn geen doelwit', pvp.tick(ctx) === null && hits === 1);
  doel.levend = true;
  doel.zicht.z = -10;
  player.kliks++;
  check('buiten bereik is geen doelwit', pvp.tick(ctx) === null && hits === 1);

  doel.zicht.z = -2;
  let tweede = 0;
  pvp.registreer('tweede', () => tweede++);
  player.kliks++;
  pvp.tick(ctx);
  check('alle callbacks krijgen dezelfde treffer', hits === 2 && tweede === 1);
  pvp.weg('tweede');
  player.kliks++;
  pvp.tick(ctx);
  check('weg() haalt de callback weg', hits === 3 && tweede === 1);

  // Een kapotte callback mag de andere niet tegenhouden.
  pvp.registreer('kapot', () => { throw new Error('kapot'); });
  player.kliks++;
  const oudeWarn = console.warn;
  console.warn = () => {};   // de fout wordt gemeld, maar hoort de testuitvoer niet te vervuilen
  try { pvp.tick(ctx); } finally { console.warn = oudeWarn; }
  check('kapotte callback stopt de rest niet', hits === 4);
}

// ---------- 4b. Zichtlijn: niet door muren slaan ----------
{
  const pvp = new Pvp();
  let hits = 0;
  pvp.registreer('test', () => hits++);
  const player = { pos: { x: 0, y: 0, z: 0 }, invoer: { yaw: 0 }, pitch: 0, kliks: 1, dead: false, sneaking: false };
  const doel = { id: 'b', levend: true, zicht: { x: 0, y: 0, z: -2, geest: false } };
  const andere = { spelers: new Map([['b', doel]]) };
  const vonken = [];
  const ctx = { player: () => player, andere, ikId: () => 'a', effecten: { vonken: (...a) => vonken.push(a) },
    world: { isSolidFull: Uint8Array.from([0, 1]), getBlock: (x, y, z) => (z === -1 ? 1 : 0) } };
  pvp.tick(ctx);   // eerste klik: alleen de teller onthouden
  player.kliks++;
  check('muur tussen speler en doel: geen treffer', pvp.tick(ctx) === null && hits === 0 && vonken.length === 0);
  ctx.world = { isSolidFull: Uint8Array.from([0, 1]), getBlock: () => 0 };
  player.kliks++;
  check('vrije zichtlijn: wel een treffer', pvp.tick(ctx) === 'b' && hits === 1);
  check('aanvaller ziet een gele hit-flits', vonken.length === 1 && vonken[0][3] === 3 && vonken[0][4] === 0xffd84a);
  check('zichtVrij zonder wereld is altijd vrij', zichtVrij(null, 0, 0, 0, 10, 0, 0));
}

// ---------- 4c. Treffereffect: schade, zetje en vonken ----------
{
  const schades = [], knocks = [], vonken = [];
  const p = { pos: { x: 0, y: 0, z: 0 }, dead: false, health: 20,
    damage(n, c) { schades.push([n, c]); this.health -= n; if (this.health <= 0) this.dead = true; return n; },
    knockback(x, y, z) { knocks.push([x, y, z]); } };
  const ctx = { player: () => p, effecten: { vonken: (...a) => vonken.push(a) } };
  check('pvpTreffer: schade met oorzaak', pvpTreffer(ctx, 6, { van: [0, 0, -1], oorzaak: 'zuivering' }) === 6
    && schades.length === 1 && schades[0][0] === 6 && schades[0][1] === 'zuivering');
  check('pvpTreffer: zetje weg van de aanvaller', knocks.length === 1 && knocks[0][2] > 0 && knocks[0][1] === TREFFER.duwOmhoog);
  check('pvpTreffer: rode vonken', vonken.length === 1 && vonken[0][3] === TREFFER.vonken && vonken[0][4] === TREFFER.kleur);
  // Onkwetsbaar (damage geeft 0): dan geen zetje en geen vonken.
  const p2 = { pos: { x: 0, y: 0, z: 0 }, dead: false, damage: () => 0, knockback: () => knocks.push('fout') };
  const ctx2 = { player: () => p2, effecten: { vonken: () => vonken.push('fout') } };
  check('pvpTreffer: zonder schade geen effect', pvpTreffer(ctx2, 6, { van: [0, 0, 1] }) === 0
    && knocks.length === 1 && vonken.length === 1);
}

// ---------- 5. Speler-modifiers ----------
{
  const { Player } = require('../../web/disasters/js/player.js');
  const wereld = { getBlock: () => 0, header: {}, version: 0 };
  const maak = () => new Player(wereld, []);
  let p = maak();
  p.rampImmuun = true;
  check('rampImmuun blokkeert ramp-schade', p.damage(5, 'purge') === 0 && p.health === 20);
  check('rampImmuun blokkeert ook Infinity', p.damage(Infinity, 'atoombom') === 0 && !p.dead);
  check('rampImmuun laat valschade door', p.damage(4, 'val') === 4 && p.health === 16);
  p.hurtTicks = 0;
  check('rampImmuun laat de testtoets door', p.damage(1, 'test') === 1);
  p = maak();
  p.rampImmuun = true;
  p.damage(Infinity, 'void');
  check('rampImmuun laat de leegte door', p.dead);
  p = maak();
  p.snelheid = 1.7; p.sprong = 1.3; p.rampImmuun = true;
  p.resetHealth();
  check('resetHealth zet de modifiers terug', p.snelheid === 1 && p.sprong === 1 && p.rampImmuun === false);
}

console.log(`test-pvp: ${ok} controles ok`);
