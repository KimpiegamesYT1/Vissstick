// Test: rampen op de server (plan-multiplayer.md stap 6).
//   node scripts/disasters/test-rampen.js
// 1. Lobby met de echte maps: de beheerder zet Overstroming aan; twee spelers krijgen de blokken live, een derde komt
//    halverwege binnen (alles sinds het laden, ingepakt) en een vierde komt terug na wegvallen. Aan het eind moet elke
//    nep-browser precies dezelfde wereld hebben als de server, en hetzelfde waterpeil.
// 2. De oefenmodus (DisasterManager 'lokaal', beide delen in één proces) geeft dezelfde wereld als de server.
// 3. Tijd per servertick.

const assert = require('assert');
const path = require('path');
const zlib = require('zlib');
const { Lobby } = require('../../modules/disasters/lobby');
const { testKaarten } = require('./test/kaart');
const { BlokWereld, leesBlokken, BLOK, wereldHash } = require('../../web/disasters/js/blokwereld.js');
const { extraBlokken } = require('../../web/disasters/js/map.js');
const { DisasterManager } = require('../../web/disasters/js/disasters.js');
const { overstroming } = require('../../web/disasters/js/rampen/overstroming.js');

let ok = 0;
const check = (naam, v) => { assert.ok(v, naam); ok++; };

const { maps, kaart } = testKaarten();
const verse = () => { const k = kaart.laad(); extraBlokken(k.header); return new BlokWereld(k); };

// Een nep-browser: houdt zijn eigen kopie van de wereld bij uit de berichten van de server, zoals disasters.html:
// type 3 = origineel + veranderingen, type 4 = controle (klopt die niet, dan 'herstel').
function browser(id) {
  const b = { id, world: null, orig: null, level: null, actief: [], json: [], controles: 0, fout: 0 };
  b.send = m => {
    b.json.push(m);
    if (m.t === 'rampen') b.actief = m.actief;
    if (m.t === 'ramp' && Number.isFinite(m.b?.level)) b.level = m.b.level;
  };
  b.sendBlok = buf => {
    if (!b.world) return;
    if (buf[0] === BLOK.controle) {
      b.controles++;
      if (wereldHash(b.world.blocks) !== buf.readUInt32LE(4)) { b.fout++; lobby.bericht(b.id, { t: 'herstel' }, t); }
      return;
    }
    const alles = buf[0] === BLOK.alles;
    const data = alles ? zlib.gunzipSync(buf.subarray(BLOK.kop)) : buf;
    if (alles) {   // eerst terug naar het origineel, dan de veranderingen
      const terug = [];
      const [sx, , sz] = b.world.size;
      for (let i = 0; i < b.orig.length; i++) if (b.world.blocks[i] !== b.orig[i]) terug.push([i % sx, Math.floor(i / (sx * sz)), Math.floor(i / sx) % sz, b.orig[i]]);
      b.world.applyChanges(terug);
    }
    b.world.applyChanges(leesBlokken(b.world.size, data, alles).lijst);
  };
  return b;
}

let t = 1000;
const lobby = new Lobby({ maps, isAdmin: id => id === 'a', random: () => 0, instellingen: { spel: 3600, golven: false } });
const tik = n => { for (let i = 0; i < n; i++) { t += 50; lobby.tick(t); } };
const A = browser('a'), B = browser('b'), C = browser('c');

const meld = (b, naam) => {
  const s = lobby.join({ id: b.id, username: naam }, b.send, t);
  s.sendBlok = b.sendBlok;
  return s;
};
meld(A, 'Admin'); meld(B, 'Bee');
// Stem op de testkaart, anders kiest de lobby bij gelijke stand een andere kaart dan de nep-browsers laden.
lobby.bericht('a', { t: 'stem', map: kaart.id }, t);
tik(1);
lobby.volgendeFase();   // naar laden
check('laden met wereld op de server', lobby.fase === 'laden' && lobby.rampen.world);
const geefWereld = b => { b.world = verse(); b.orig = b.world.blocks.slice(); };
for (const b of [A, B]) { geefWereld(b); lobby.bericht(b.id, { t: 'geladen', map: lobby.map.id }, t); }
lobby.volgendeFase();   // naar spel
check('spel', lobby.fase === 'spel');

// Geen beheerder: mag niet.
lobby.bericht('b', { t: 'admin', actie: 'ramp', id: 'overstroming', aan: true }, t);
check('alleen de beheerder start rampen', !lobby.rampen.active.size);
lobby.bericht('a', { t: 'admin', actie: 'ramp', id: 'overstroming', aan: true }, t);
check('overstroming aan', lobby.rampen.active.has('overstroming'));
check('iedereen hoort dat hij aan staat', A.actief.includes('overstroming') && B.actief.includes('overstroming'));

tik(20 * 30);   // 30 s
const halverwege = lobby.rampen.world.veranderd.size;
check('er is water bijgekomen', halverwege > 1000);

// Laatkomer: verse wereld, dan 'geladen' → alles sinds het laden.
const sC = meld(C, 'Cee');
check('laatkomer is toeschouwer', sC.rol === 'toeschouwer');
geefWereld(C);
lobby.bericht('c', { t: 'geladen', map: lobby.map.id }, t);
check('laatkomer kent de ramp en het peil', C.actief.includes('overstroming') && C.level === lobby.rampen.active.get('overstroming').state.level);

// B valt weg en komt terug (wereld nog in de browser): mist een paar seconden aan blokken en haalt ze in.
lobby.leave('b', t, B.send);
tik(20 * 6);
meld(B, 'Bee');
tik(1);

// Een wereld die uit de pas loopt (een blok dat de server nooit veranderde) wordt bij de volgende controle hersteld.
const [mx, my, mz] = lobby.map.midden.map(Math.floor);
A.world.applyChanges([[mx, A.world.size[1] - 1, mz, 1]]);
const foutVoor = A.fout;
tik(20 * 6);
check('controle merkt het verschil', A.fout === foutVoor + 1);

tik(20 * 90);   // tot het water op zijn hoogst is
const srv = lobby.rampen.world;
const st = lobby.rampen.active.get('overstroming').state;
check('water tot de vloedhoogte', st.level === st.max && !st.queue);
for (const b of [A, B, C]) {
  check(`${b.id}: zelfde wereld als de server`, Buffer.compare(Buffer.from(b.world.blocks.buffer), Buffer.from(srv.blocks.buffer)) === 0);
  check(`${b.id}: zelfde waterpeil`, b.level === st.level);
}

check('controles komen aan en kloppen weer', A.controles > 10 && C.controles > 3);
const foutNa = A.fout + B.fout + C.fout;
tik(20 * 6);
check('na herstel geen verschillen meer', A.fout + B.fout + C.fout === foutNa);

// Uitslag: rampen uit.
lobby.volgendeFase();
check('na het spel geen rampen meer', !lobby.rampen.active.size && A.actief.length === 0);

// ---------- 2. Oefenmodus = server ----------
{
  const w = verse();
  const speler = { pos: { x: 0, y: 200, z: 0 }, dead: false, inLiquid: false, damage() {} };
  const m = new DisasterManager({ world: w, player: speler, hud: null });
  m.register(overstroming());
  m.start('overstroming');
  for (let i = 0; i < 20 * 130; i++) m.update(0.05);
  check('oefenmodus: zelfde wereld als de server', Buffer.compare(Buffer.from(w.blocks.buffer), Buffer.from(srv.blocks.buffer)) === 0);
  check('oefenmodus: browser-deel kent het peil', m.active.get('overstroming').state.level === st.level);
}

// ---------- 3. Tijd ----------
console.log(`servertick met overstroming: zwaarste ${lobby.rampen.tickMax.toFixed(2)} ms (incl. versturen naar 3 nep-browsers)`);
console.log(`rampen: ${ok} controles ok`);
