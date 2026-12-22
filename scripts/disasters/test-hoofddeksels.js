// Skins in 3D (web/disasters/js/hoofddeksels.js): elke skin uit de shop heeft een model, een onbekende skin geeft niets,
// en in js/spelers.js kloppen wisselen, zichtbaarheid, naamkaartje en opruimen.   node scripts/disasters/test-hoofddeksels.js
const assert = require('node:assert');
const os = require('node:os');
const path = require('node:path');
const { register } = require('node:module');
const { pathToFileURL } = require('node:url');

process.env.VISSTICK_DB_PATH ||= path.join(os.tmpdir(), `test-hoofddeksels-${process.pid}.db`);   // nooit de echte bot.db
const { SKINS } = require('../../modules/skins');

let ok = 0;
const check = (naam, goed, uitleg = '') => { assert(goed, `${naam} ${uitleg}`); ok++; };

(async () => {
  register(pathToFileURL(path.join(__dirname, 'test/loader.mjs')), { data: { blokkeerThree: false } });
  (await import(pathToFileURL(path.join(__dirname, 'test/nepdom.mjs')))).zetNepDom();
  const THREE = await import('/vendor/three/three.module.js');
  const H = await import('/disasters/js/hoofddeksels.js');
  const { AndereSpelers } = await import('/disasters/js/spelers.js');

  // ---------- Modellen ----------
  const ids = Object.keys(SKINS);
  check('zelfde skins als de shop', JSON.stringify([...H.HOOFDDEKSELS].sort()) === JSON.stringify([...ids].sort()), H.HOOFDDEKSELS.join());
  for (const id of ids) {
    const a = H.maakHoofddeksel(id), b = H.maakHoofddeksel(id);
    check('model', a?.isMesh && a.geometry.getAttribute('position').count > 0, id);
    check('gedeelde geometrie en materiaal', a !== b && a.geometry === b.geometry && a.material === b.material, id);
    check('één materiaal, dus 1 draw call', !Array.isArray(a.material) && a.geometry.groups.length === 0, id);
    check('kleuren per hoekpunt', a.material.vertexColors && !!a.geometry.getAttribute('color'), id);
    const box = a.geometry.boundingBox;
    check('op en rond de kop', box.min.y > 0.34 && box.max.y < 1.1 && box.max.x < 0.45 && box.min.x > -0.45, `${id} ${JSON.stringify(box)}`);
    check('hoogte boven de kop', a.userData.hoogte > 0.05 && a.userData.hoogte < 0.6, `${id} ${a.userData.hoogte}`);
  }
  for (const vreemd of [null, undefined, '', 'bestaatniet', 'constructor', '__proto__', 'toString', 5, {}])
    check('onbekende skin geeft niets', H.maakHoofddeksel(vreemd) === null, String(vreemd));

  // ---------- In AndereSpelers ----------
  const scene = new THREE.Scene();
  const wezens = { meshes: new Proxy({}, { get: () => ({ userData: {} }) }), zet() {}, markeer() {} };
  const andere = new AndereSpelers({ scene, wezens });
  const speler = (nr, skin, extra = {}) => ({ id: `s${nr}`, nr, naam: `S${nr}`, levend: true, ...(skin ? { skin } : {}), ...extra });
  const toestand = (...spelers) => ({ jij: 'ik', spelers: [{ id: 'ik', nr: 99, naam: 'ik', levend: true, skin: 'kroon' }, ...spelers] });
  const hoeden = () => { let n = 0; scene.traverse(o => { if (o.name.startsWith('hoofddeksel-')) n++; }); return n; };

  andere.lijst(toestand(speler(1, 'feest'), speler(2), speler(3, 'onzin')));
  const [a, b, c] = [1, 2, 3].map(nr => andere.spelers.get(nr));
  check('hoed op de kop', a.hoed.parent === a.kop && a.hoed.name === 'hoofddeksel-feest');
  check('geen of onbekende skin: niets, geen fout', b.hoed === null && c.hoed === null && hoeden() === 1);
  check('jezelf krijgt geen model', !andere.spelers.has(99));

  // wisselen: alleen de hoed, de speler (en zijn posities) blijft
  a.monsters.push({ t: 1000, vlag: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0 });
  andere.lijst(toestand(speler(1, 'aureool'), speler(2, 'duivel'), speler(3)));
  check('speler blijft bij een wissel', andere.spelers.get(1) === a && a.monsters.length === 1);
  check('gewisseld', a.hoed.name === 'hoofddeksel-aureool' && b.hoed.name === 'hoofddeksel-duivel' && hoeden() === 2 && a.kop.children.length === 1);
  andere.lijst(toestand(speler(1), speler(2, 'duivel'), speler(3)));
  check('afzetten', a.hoed === null && a.kop.children.length === 0 && hoeden() === 1);
  andere.lijst(toestand(speler(1, 'kroon'), speler(2, 'duivel'), speler(3)));

  // beeld
  const zet = (sp, vlag = 0) => { sp.monsters.length = 0; sp.monsters.push({ t: 1000, vlag, x: sp.fase, y: 0, z: 0, yaw: 0, pitch: 0 }); };
  const camera = new THREE.PerspectiveCamera();
  for (const sp of [a, b, c]) zet(sp);
  andere.update(0.05, 1000, camera);
  const laag = c.kaartje.position.y - c.kaartje.scale.y / 2, hoog = a.kaartje.position.y - a.kaartje.scale.y / 2;
  check('kaartje zonder hoed op de oude plek', Math.abs(laag - 2.1) < 1e-9, String(laag));
  check('kaartje boven de kroon', Math.abs(hoog - laag - a.hoed.userData.hoogte) < 1e-9 && hoog > 2 + a.hoed.userData.hoogte, String(hoog));

  andere.helm = id => id === 's1';
  andere.update(0.05, 1000, camera);
  check('helm zichtbaar: geen hoed, kaartje terug', !a.hoed.visible && Math.abs(a.kaartje.position.y - c.kaartje.position.y) < 0.01);
  andere.helm = null;

  const gewoon = a.hoed.material;
  andere.binnen = 's1';
  andere.update(0.05, 1000, camera);
  check('first person volgen: kop (en dus hoed) weg', a.kop.visible === false);
  andere.binnen = null;
  andere.onzichtbaar = id => id === 's1';
  andere.update(0.05, 1000, camera);
  check('onzichtbaar: geen hoed', a.kop.visible === false);
  andere.onzichtbaar = null;

  andere.jijLevend = false; andere.gemarkeerd = 's1';
  andere.update(0.05, 1000, camera);
  check('gevolgde speler: hoed na het silhouet', a.hoed.material !== gewoon && a.hoed.material.opacity === 1 && a.hoed.renderOrder > 17);
  andere.gemarkeerd = null;
  zet(a, 8);   // toeschouwer
  andere.update(0.05, 1000, camera);
  check('toeschouwer: doorzichtig, niet in de GTAO-diepte', a.hoed.material.transparent && a.hoed.material.opacity < 1 && a.hoed.userData.noAO);
  check('anderen blijven dicht', !b.hoed.material.transparent && b.hoed.userData.noAO === false);
  zet(a);
  andere.update(0.05, 1000, camera);
  check('weer levend: gewoon materiaal', a.hoed.material === gewoon && a.hoed.renderOrder === 0 && !a.hoed.userData.noAO);

  // opruimen
  let vrij = 0;
  for (const sp of [a, b]) { sp.hoed.geometry.addEventListener('dispose', () => vrij++); sp.hoed.material.addEventListener('dispose', () => vrij++); }
  andere.lijst(toestand(speler(2, 'duivel')));
  check('vertrokken speler neemt zijn hoed mee', hoeden() === 1 && vrij === 0, 'gedeelde geometrie blijft');
  for (let i = 0; i < 200; i++) andere.lijst(toestand(speler(2, ids[i % ids.length]), ...(i % 2 ? [speler(4, ids[(i + 1) % ids.length])] : [])));
  check('na veel wisselen niets blijven hangen', hoeden() === andere.spelers.size && [...andere.spelers.values()].every(s => s.kop.children.length === 1));
  andere.weg();
  check('weg(): geen hoeden meer, gedeelde dingen vrij', hoeden() === 0 && vrij >= 3, String(vrij));
  check('daarna weer te gebruiken', H.maakHoofddeksel('feest')?.isMesh);

  console.log(`hoofddeksels: ${ok} controles ok`);
})().catch(e => { console.error(e); process.exit(1); });
