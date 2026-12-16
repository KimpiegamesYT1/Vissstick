// Test Drunk: server-deel (duur, berichten, toestand, zelf stoppen, geen wereldwijzigingen) en browser-deel in de
// nep-browser met laden (visuele CSS-effecten, hallucinatie-mesh, dood/toeschouwer, opruimen, geen schade).
const assert = require('assert');
const path = require('path');
const { spawnSync } = require('child_process');
const { pathToFileURL } = require('url');
const { maakServer, DRUNK, id } = require('../../web/disasters/js/rampen/server/drunk.js');

let ok = 0;
const check = (naam, v, uitleg = '') => {
  if (!v) { console.log(`FOUT ${naam}${uitleg ? `: ${uitleg}` : ''}`); process.exitCode = 1; }
  else { console.log(`ok   ${naam}`); ok++; }
};

// ---------- 1. Server-deel ----------
{
  check('id = drunk', id === 'drunk');
  const [a, b] = DRUNK.duur;
  check('duur 35-50 s (700-1000 ticks)', a === 700 && b === 1000, `${a}-${b}`);
  const berichten = [];
  let wijzigingen = 0;
  const spelers = [{ id: 'a', naam: 'a', levend: true, pos: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, grond: true, sluip: false } }];
  const sctx = {
    world: { blocks: new Uint16Array(8) }, tps: 20, random: () => 0, spelers: () => spelers,
    change() { wijzigingen++; }, zend: m => berichten.push(JSON.parse(JSON.stringify(m))),
    zendNaar() {}, zendAls() {}, naloop() {}, dood() {}, teleporteer() {}, bijEinde() {},
  };
  const srv = maakServer(), s = {};
  srv.start(sctx, s);
  check('random 0 -> 700 ticks', s.duur === 700 && s.nu === 0, `${s.duur}/${s.nu}`);
  check('startbericht { duur }', berichten.length === 1 && berichten[0].duur === 700 && Object.keys(berichten[0]).length === 1, JSON.stringify(berichten));
  check('toestand { duur, nu }', JSON.stringify(srv.toestand(sctx, s)) === '{"duur":700,"nu":0}');
  let klaar = false;
  for (let i = 0; i < 699; i++) if (srv.tick(sctx, s, (i + 1) / 20) === 'klaar') klaar = true;
  check('na 699 ticks nog niet klaar', !klaar && s.nu === 699);
  check('toestand telt mee', srv.toestand(sctx, s).nu === 699);
  const uit = srv.tick(sctx, s, 35);
  check('na 700 ticks klaar', uit === 'klaar' && s.nu === 700);
  check('einde-bericht', berichten.length === 2 && berichten[1].einde === true, JSON.stringify(berichten));
  check('geen blokwijzigingen', wijzigingen === 0);
  check('berichten klein', JSON.stringify(berichten).length < 80, JSON.stringify(berichten));

  // Bovengrens en andere random-waarden: altijd 35-50 s.
  for (const r of [0.999999, 0.5, 0.123, 0.75]) {
    const s2 = {};
    const c2 = { ...sctx, random: () => r, zend() {} };
    srv.start(c2, s2);
    check(`random ${r} binnen 700-1000`, s2.duur >= 700 && s2.duur <= 1000, String(s2.duur));
  }
  const sHi = {};
  srv.start({ ...sctx, random: () => 0.999999, zend() {} }, sHi);
  check('random ~1 -> 1000 ticks (50 s)', sHi.duur === 1000, String(sHi.duur));

  const sStop = {};
  srv.start(sctx, sStop);
  srv.stop(sctx, sStop);
  check('stop ruimt server-state op', sStop.duur === 0 && sStop.nu === 0);
}

// ---------- 2. Browser-deel (met de loader, nep-DOM en nep-browser) ----------
{
  const REPO = path.resolve(__dirname, '../..');
  const load = path.join(__dirname, 'test/registreer.mjs');
  const nep = pathToFileURL(path.join(__dirname, 'test/nep.mjs')).href;
  const code = `
const { maakBrowser, maakRandom, TPS, vangMeldingen, meldingen } = await import(${JSON.stringify(nep)});
const checks = [];
const check = (naam, v, uitleg = '') => checks.push([naam, !!v, v ? '' : String(uitleg)]);
Math.random = maakRandom(4242);
vangMeldingen();
const b = maakBrowser({ zaad: 7 });

// Nep-canvas zoals in de echte pagina (body > canvas); document.querySelector geeft hem terug.
const canvas = document.createElement('canvas');
document.body.appendChild(canvas);
canvas.style.transform = 'none';
canvas.style.filter = 'none';
canvas.style.transformOrigin = 'gewoon';
canvas.style.willChange = 'auto';
document.querySelector = sel => String(sel).includes('canvas') ? canvas : null;

const basisKinderen = b.effecten.group.children.length;
const blokkenVoor = b.world.blocks.slice();
const warningsVoor = meldingen.length;
const p = b.speler;
const gezondheidVoor = p.health;

b.manager.start('drunk');
const entry = b.manager.active.get('drunk');
check('drunk gestart', b.manager.isActive('drunk') && !!entry);
const s = entry.state;
check('browser kent de duur van de server', Number.isFinite(s.duur) && s.duur >= 700 && s.duur <= 1000, s.duur);
check('mesh in de effecten-groep', b.effecten.group.children.length === basisKinderen + 1 && !!s.mesh);
check('overlay aangemaakt en verborgen tot leven', !!s.overlay && s.overlay.style.display === 'none');
const overlay = s.overlay;

let maxBlok = 0, gezienBlok = false, meshGezien = false, blokInLucht = true, transformGezien = false, filterGezien = false;
for (let k = 0; k < 300; k++) {
  b.manager.update(1 / TPS);
  if (k === 5) {
    check('canvas krijgt transform', typeof canvas.style.transform === 'string' && canvas.style.transform.includes('scale('), canvas.style.transform);
    check('canvas krijgt kleurfilter', /hue-rotate\\(/.test(canvas.style.filter) && /saturate\\(/.test(canvas.style.filter), canvas.style.filter);
    transformGezien = canvas.style.transform !== 'none';
    filterGezien = canvas.style.filter !== 'none';
    check('overlay zichtbaar met waas', overlay.style.display === 'block' && /radial-gradient/.test(overlay.style.background));
  }
  let n = 0;
  for (let i = 0; i < 4; i++) {
    if (!s.fb[i]) continue;
    n++;
    if (b.world.getBlock(s.fx[i], s.fy[i], s.fz[i]) !== 0) blokInLucht = false;
  }
  if (n) gezienBlok = true;
  if (n > maxBlok) maxBlok = n;
  if (s.mesh && s.mesh.visible) meshGezien = true;
}
check('lange tijd effecten zichtbaar', transformGezien && filterGezien);
check('hallucinaties verschenen en mesh zichtbaar', gezienBlok && meshGezien);
check('hooguit een paar nep-blokken (max 4)', maxBlok >= 1 && maxBlok <= 4, maxBlok);
check('nep-blokken alleen in lucht, nooit in de wereld', blokInLucht && Buffer.compare(Buffer.from(b.world.blocks.buffer), Buffer.from(blokkenVoor.buffer)) === 0);
check('andere spelers/wereld niets veranderd', !b.world.schendingen.length, b.world.schendingen[0]);
check('geen schade door Drunk', p.health === gezondheidVoor, p.health + ' / ' + gezondheidVoor);
check('geen console.warn/error', meldingen.length === warningsVoor, meldingen.slice(0, 3).join(' | '));

// Dood: geen beeld meer; de ramp tikt door (de server bepaalt de duur).
p.dead = true;
b.manager.update(1 / TPS);
check('dood: canvas terug naar oorspronkelijke stijl', canvas.style.transform === 'none' && canvas.style.filter === 'none' && canvas.style.transformOrigin === 'gewoon' && canvas.style.willChange === 'auto', canvas.style.transform + ' / ' + canvas.style.filter);
check('dood: overlay uit', overlay.style.display === 'none');
check('dood: hallucinatie-mesh uit', !s.mesh.visible);
for (let i = 0; i < 4; i++) check('dood: geen actieve nep-blokken', !s.fb[i]);

// Weer leven: effecten komen terug.
p.dead = false;
b.manager.update(1 / TPS);
b.manager.update(1 / TPS);
check('weer levend: canvas en overlay terug', canvas.style.transform !== 'none' && canvas.style.filter !== 'none' && overlay.style.display === 'block');
check('weer levend: mesh kan weer aan', !!s.mesh);

// Natuurlijk einde: verkort de servertimer, dan stuurt de server { einde: true } en stopt hij zichzelf.
let nuchter = false;
const meldOrig = b.manager.ctx.melding;
b.manager.ctx.melding = (tekst, stay) => {
  if (JSON.stringify(tekst).includes('weer nuchter')) nuchter = true;
  meldOrig(tekst, stay);
};
entry.sstate.duur = entry.sstate.nu + 5;
for (let k = 0; k < 12 && b.manager.isActive('drunk'); k++) b.manager.update(1 / TPS);
check('einde-bericht getoond', nuchter);
check('ramp stopt zichzelf', !b.manager.isActive('drunk'));
check('stop: canvas hersteld', canvas.style.transform === 'none' && canvas.style.filter === 'none' && canvas.style.transformOrigin === 'gewoon' && canvas.style.willChange === 'auto');
check('stop: overlay weg uit DOM', s.overlay === null && !document.body.children.includes(overlay));
check('stop: mesh weg uit groep', b.effecten.group.children.length === basisKinderen, b.effecten.group.children.length + ' vs ' + basisKinderen);
check('stop: state leeg', s.mesh === null && s.attrs === null && !s.fb.some(x => x));

// Twee keer starten en stoppen, plus stopAll.
const b2 = maakBrowser({ zaad: 9 });
const canvas2 = document.createElement('canvas');
document.body.appendChild(canvas2);
document.querySelector = sel => String(sel).includes('canvas') ? canvas2 : null;
const basis2 = b2.effecten.group.children.length;
let fout2 = null;
try {
  const e1 = (b2.manager.start('drunk'), b2.manager.active.get('drunk'));
  for (let k = 0; k < 30; k++) b2.manager.update(1 / TPS);
  b2.manager.stop('drunk');
  const e2 = (b2.manager.start('drunk'), b2.manager.active.get('drunk'));
  for (let k = 0; k < 30; k++) b2.manager.update(1 / TPS);
  b2.manager.stopAll();
  check('twee keer starten/stoppen: schoon', e1.state.mesh === null && e2.state.mesh === null && b2.effecten.group.children.length === basis2 && canvas2.style.transform === '' && canvas2.style.filter === '');
} catch (e) { fout2 = e; }
check('twee keer starten/stoppen zonder fout', !fout2, fout2?.stack || fout2);
console.log(JSON.stringify({ checks }));
`;
  const r = spawnSync(process.execPath, ['--import', load, '--input-type=module', '-e', code], { cwd: REPO, encoding: 'utf8', timeout: 60000 });
  let uit = null;
  try { uit = JSON.parse((r.stdout || '').trim().split('\n').reverse().find(l => l.startsWith('{'))); } catch { /* hieronder */ }
  if (!uit) {
    check('browser-test liep', false, `exit ${r.status}: ${(r.stderr || r.stdout || '').slice(-1000)}`);
  } else {
    for (const [naam, v, uitleg] of uit.checks) check(naam, v, uitleg);
  }
}

if (process.exitCode) console.log(`Drunk-test: ${ok} ok, minstens één fout`);
else console.log(`Drunk-test: alle ${ok} controles ok`);
