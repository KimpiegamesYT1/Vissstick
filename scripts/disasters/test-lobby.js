// Test van de Disasters-lobby (modules/disasters/lobby.js) en de WebSocket (server.js).
//   node scripts/disasters/test-lobby.js
// Deel 1: de lobby met een nepklok (alle fases, stemmen, laat binnenkomen, dood, punten, terugkomen).
// Deel 2: een echte http-server met de WebSocket en een paar nep-browsers (inloggen, Origin, tweede tabblad, verloop).

const assert = require('assert');
const http = require('http');
const { WebSocket } = require('ws');
const { Lobby, POS, VLAG } = require('../../modules/disasters/lobby');

// Positiebericht van de browser (compact, zie lobby.js): u8 1 · u8 vlaggen · i16 x/y/z (1/64) · i16 yaw · i8 pitch.
// pitch is hier nog de oude i16-schaal; die wordt voor het compacte formaat naar i8 (±127) omgerekend.
function posBuf(x, y, z, vlag = 0, yaw = 0, pitch = 0) {
  const b = Buffer.alloc(POS.compact);
  b.writeUInt8(POS.type, 0); b.writeUInt8(vlag, 1);
  b.writeInt16LE(Math.round(x * 64), 2); b.writeInt16LE(Math.round(y * 64), 4); b.writeInt16LE(Math.round(z * 64), 6);
  b.writeInt16LE(yaw, 8); b.writeInt8(Math.max(-127, Math.min(127, Math.round(pitch * 127 / 32767))), 10);
  return b;
}
// Posities van de server uitpakken: { tijd, lijst: [{ nr, vlag, x, y, z }] }. vorig (per ontvanger): nr -> de laatste
// stand, voor de berichten met verschillen (type 5, zie lobby.js).
function leesBatch(b, vorig) {
  const type = b.readUInt8(0), n = b.readUInt8(1), lijst = [];
  let o = POS.kop;
  for (let i = 0; i < n; i++) {
    const nr = b.readUInt8(o), vlag = b.readUInt8(o + 1), oud = vorig.get(nr);
    o += 2;
    let p;
    if (type === POS.verschil && vlag & POS.stil) p = { ...oud, vlag: vlag & 15 };
    else {
      const delta = type === POS.verschil && vlag & POS.delta;
      p = { nr, vlag: vlag & 15 };
      if (delta) { p.x = oud.x + b.readInt8(o) / 64; p.y = oud.y + b.readInt8(o + 1) / 64; p.z = oud.z + b.readInt8(o + 2) / 64; o += 3; }
      else { p.x = b.readInt16LE(o) / 64; p.y = b.readInt16LE(o + 2) / 64; p.z = b.readInt16LE(o + 4) / 64; o += 6; }
      p.yaw = b.readInt16LE(o); p.pitch = b.readInt8(o + 2); o += 3;
    }
    assert.ok(Number.isFinite(p.x), 'verschil zonder beginpunt');
    vorig.set(nr, p);
    lijst.push(p);
  }
  assert.strictEqual(o, b.length, 'positiebericht precies uitgelezen');
  return { type, tijd: b.readDoubleLE(2), lijst, lengte: b.length };
}
const isPositie = b => b[0] === POS.type || b[0] === POS.verschil;
const { attachDisasters } = require('../../modules/disasters/server');

let ok = 0;
const check = (naam, v) => { assert.ok(v, naam); ok++; };

// ---------- Deel 1: lobby met nepklok ----------
{
  const maps = [{ id: 'a', naam: 'A', midden: [1, 2, 3] }, { id: 'b', naam: 'B', midden: [4, 5, 6] }];
  const punten = [];
  const lobby = new Lobby({ maps, geefPunten: (id, naam, p) => punten.push([id, p]), isAdmin: id => id === 'admin', random: () => 0 });
  const post = {};   // id -> berichten
  const send = id => m => (post[id] ||= []).push(m);
  const laatst = id => post[id].filter(m => m.t === 'toestand').at(-1);
  let t = 1000;
  const tik = s => { t += s * 1000; lobby.tick(t); };

  lobby.join({ id: 'p1', username: 'Een' }, send('p1'), t); lobby.tick(t);
  check('eerste speler start het stemmen', lobby.fase === 'stemmen');
  lobby.join({ id: 'p2', username: 'Twee' }, send('p2'), t);
  lobby.bericht('p1', { t: 'stem', map: 'b' });
  check('nog niet iedereen gestemd: stemtijd blijft 20 s', lobby.eindigt === t + 20000);
  lobby.bericht('p2', { t: 'stem', map: 'b' });
  check('iedereen gestemd: de rest van de stemtijd 2× zo snel', lobby.eindigt === t + 10000, `${(lobby.eindigt - t) / 1000} s`);
  lobby.bericht('p2', { t: 'stem', map: 'bestaat-niet' });
  lobby.tick(t);
  check('stemmen geteld', laatst('p1').maps.find(m => m.id === 'b').stemmen === 2);
  check('iedereen gestemd: de klok krijgt tempo 2', laatst('p1').tempo === 2);
  tik(20);
  check('na 20 s laden, map b gekozen', lobby.fase === 'laden' && lobby.map.id === 'b');
  lobby.bericht('p1', { t: 'geladen', map: 'b' });
  check('wacht op p2', lobby.fase === 'laden');
  lobby.bericht('p2', { t: 'geladen', map: 'b' });
  check('iedereen geladen → verspreiden', lobby.fase === 'verspreiden');
  lobby.join({ id: 'p3', username: 'Drie' }, send('p3'), t);
  check('laat binnenkomen tijdens verspreiden = speler', lobby.spelers.get('p3').rol === 'speler');
  lobby.bericht('p3', { t: 'geladen', map: 'b' });
  check('p3 na laden levend', lobby.spelers.get('p3').levend);
  lobby.bericht('p1', { t: 'dood', oorzaak: 'val' });
  check('dood tijdens verspreiden telt niet', lobby.spelers.get('p1').levend);
  tik(10);
  check('spel met 3 deelnemers en punten', lobby.fase === 'spel' && lobby.deelnemers === 3 && lobby.puntenRonde);
  lobby.join({ id: 'p4', username: 'Vier' }, send('p4'), t);
  check('binnenkomen tijdens spel = toeschouwer', lobby.spelers.get('p4').rol === 'toeschouwer' && !lobby.spelers.get('p4').deelnemer);
  lobby.bericht('p1', { t: 'dood', oorzaak: 'tornado' });
  check('dood → toeschouwer', lobby.spelers.get('p1').rol === 'toeschouwer' && !lobby.spelers.get('p1').levend);
  check('doodsbericht naar iedereen', post.p4.some(m => m.t === 'dood' && m.id === 'p1'));
  // p2 valt weg en komt op tijd terug; p3 valt weg en komt niet terug.
  lobby.leave('p2', t); lobby.leave('p3', t);
  tik(5);
  lobby.join({ id: 'p2', username: 'Twee' }, send('p2'), t);
  check('terugkomen binnen 10 s: nog levend', lobby.spelers.get('p2').levend);
  tik(6);
  check('niet teruggekomen: weg', !lobby.spelers.has('p3'));
  check('p3 telt als dood', post.p1.some(m => m.t === 'dood' && m.id === 'p3' && m.oorzaak === 'verliet het spel'));
  lobby.bericht('p1', { t: 'admin', actie: 'volgende' });
  check('geen admin: niets', lobby.fase === 'spel');
  tik(180);
  check('tijd op → uitslag', lobby.fase === 'uitslag');
  check('200 punten voor de overlever', punten.length === 1 && punten[0][0] === 'p2' && punten[0][1] === 200);
  const uitslag = post.p4.find(m => m.t === 'uitslag');
  check('uitslag naar iedereen', uitslag && uitslag.overlevers.length === 1 && uitslag.puntenAan);
  tik(8);
  check('daarna weer stemmen, iedereen speler', lobby.fase === 'stemmen' && [...lobby.spelers.values()].every(s => s.rol === 'speler'));

  // Eén deelnemer: geen punten. Alle deelnemers dood: meteen uitslag.
  lobby.leave('p2', t); lobby.leave('p4', t);
  tik(20); lobby.bericht('p1', { t: 'geladen', map: lobby.map.id }); lobby.bericht('p1', { t: 'npcs', aan: false }); tik(10);   // alleen: hij vraagt eerst of je NPC's wilt
  check('spel met 1 deelnemer zonder punten', lobby.fase === 'spel' && lobby.deelnemers === 1 && !lobby.puntenRonde);
  lobby.bericht('p1', { t: 'dood', oorzaak: 'x' });
  check('iedereen dood → uitslag', lobby.fase === 'uitslag');
  check('geen nieuwe punten', punten.length === 1);
  lobby.leave('p1', t); lobby.tick(t);
  check('niemand meer → wachten', lobby.fase === 'wachten' && lobby.spelers.size === 0);

  // Admin: bots, timers, volgende fase, vol.
  lobby.join({ id: 'admin', username: 'Beheer' }, send('admin'), t);
  lobby.bericht('admin', { t: 'admin', actie: 'timers', spel: 30, stemmen: 0 });
  check('timers (ongeldige genegeerd)', lobby.cfg.spel === 30 && lobby.cfg.stemmen === 20);
  lobby.bericht('admin', { t: 'admin', actie: 'bot+', aantal: 25 });
  check('bots tot het maximum van 20', lobby.spelers.size === 20);
  lobby.join({ id: 'mens', username: 'Mens' }, send('mens'), t);
  check('bot maakt plaats voor een mens', lobby.spelers.size === 20 && lobby.spelers.has('mens'));
  lobby.bericht('admin', { t: 'admin', actie: 'volgende' });
  check('volgende fase: laden', lobby.fase === 'laden');
  lobby.bericht('admin', { t: 'admin', actie: 'bot-' });
  lobby.bericht('admin', { t: 'admin', actie: 'bot+', aantal: 18 });
  check('bots die tijdens het laden binnenkomen zijn meteen geladen', [...lobby.spelers.values()].filter(s => s.bot).every(s => s.geladen));
  lobby.bericht('admin', { t: 'admin', actie: 'punten', aan: false });
  lobby.bericht('admin', { t: 'geladen', map: lobby.map.id }); lobby.bericht('mens', { t: 'geladen', map: lobby.map.id });
  lobby.bericht('admin', { t: 'admin', actie: 'volgende' });
  check('punten uit: geen punten ondanks 20 deelnemers', lobby.fase === 'spel' && lobby.deelnemers === 20 && !lobby.puntenRonde);
}

// ---------- Deel 1b: gasten ----------
{
  const punten = [];
  // Inactieve gasten uitzetten: deze test wacht minutenlang zonder berichten (de inactieve gast heeft een eigen test).
  const lobby = new Lobby({ maps: [{ id: 'a', naam: 'A', midden: [1, 2, 3] }], geefPunten: (id, naam, p) => punten.push([id, p]), random: () => 0, instellingen: { gastInactief: 0 } });
  let t = 1000;
  const niets = () => {};
  lobby.join({ id: 'p1', username: 'Een' }, niets, t);
  lobby.join({ id: 'gast-1', username: 'Gast 1', gast: true }, niets, t);
  lobby.tick(t); t += 21000; lobby.tick(t);
  lobby.bericht('p1', { t: 'geladen', map: 'a' }); lobby.bericht('gast-1', { t: 'geladen', map: 'a' });
  t += 11000; lobby.tick(t);
  check('speler + gast: 2 deelnemers maar geen punten', lobby.fase === 'spel' && lobby.deelnemers === 2 && !lobby.puntenRonde);
  lobby.join({ id: 'p2', username: 'Twee' }, niets, t);
  t += 300000; lobby.tick(t); t += 30000; lobby.tick(t);   // uitslag, nieuwe ronde stemmen
  t += 21000; lobby.tick(t);
  for (const id of ['p1', 'p2', 'gast-1']) lobby.bericht(id, { t: 'geladen', map: 'a' });
  t += 11000; lobby.tick(t);
  check('twee spelers + gast: punten aan', lobby.fase === 'spel' && lobby.deelnemers === 3 && lobby.puntenRonde);
  t += 300000; lobby.tick(t);
  check('gast krijgt geen punten', punten.length === 2 && punten.every(([id]) => !id.startsWith('gast')));
}

// ---------- Deel 1c: speelregels (maximum, gasten, voorrang, inactief) ----------
{
  const maak = instellingen => new Lobby({ maps: [{ id: 'a', naam: 'A', midden: [1, 2, 3] }], instellingen, random: () => 0 });
  let t = 1000;
  const dicht = [];
  const verbind = (lobby, id, extra = {}) => lobby.join({ id, username: id, ...extra }, () => {}, t, (reden, code) => dicht.push([id, reden, code]));

  // Vol met ingelogde spelers: niemand maakt plaats.
  const vol = maak({ max: 3 });
  for (const id of ['p1', 'p2', 'p3']) verbind(vol, id);
  check('maximum van 3 ingelogde spelers', vol.spelers.size === 3);
  check('vol met alleen ingelogde spelers: nieuwe speler geweigerd', verbind(vol, 'p4') === null);

  // Vol met gasten: een ingelogde speler neemt de plek van de minst actieve gast over.
  dicht.length = 0;
  const gasten = maak({ max: 3 });
  verbind(gasten, 'g1', { gast: true });
  t += 1000;
  verbind(gasten, 'g2', { gast: true });
  t += 1000;
  verbind(gasten, 'p1');
  check('lobby vol met gasten + speler', gasten.spelers.size === 3);
  check('ingelogde speler heeft voorrang', verbind(gasten, 'p2') && !gasten.spelers.has('g1') && gasten.spelers.has('p2'));
  check('de minst actieve gast kreeg sluitcode 4003', dicht.some(([id, , code]) => id === 'g1' && code === 4003));

  // Gasten onderling: de een maakt geen plaats voor de ander.
  const gasten2 = maak({ max: 2 });
  verbind(gasten2, 'ga', { gast: true }); t += 1000; verbind(gasten2, 'gb', { gast: true });
  check('gast maakt geen plaats voor een gast', verbind(gasten2, 'gc', { gast: true }) === null);

  // Inactief: gasten eruit na gastInactief seconden, ingelogde spelers blijven altijd.
  dicht.length = 0;
  const inact = maak({ max: 5, gastInactief: 60 });
  verbind(inact, 'g1', { gast: true }); verbind(inact, 'p1');
  t += 30000; inact.tick(t);
  check('gast na 30 s nog binnen', inact.spelers.has('g1') && inact.spelers.has('p1'));
  t += 31000; inact.tick(t);
  check('inactieve gast eruit, ingelogde speler blijft', !inact.spelers.has('g1') && inact.spelers.has('p1'));
  check('inactieve gast kreeg sluitcode 4004', dicht.some(([id, , code]) => id === 'g1' && code === 4004));
  // Een gast die iets doet blijft; daarna niets doen = eruit.
  const g2 = verbind(inact, 'g2', { gast: true });
  g2.geladen = true; g2.rol = 'speler';   // meedoen als speler (niet als toeschouwer: die wordt niet gekickt)
  inact.bericht('g2', { t: 'stem', map: 'a' });
  t += 50000; inact.tick(t);
  check('actieve gast blijft na 50 s', inact.spelers.has('g2'));
  t += 11000; inact.tick(t);
  check('gast die daarna niets doet gaat eruit', !inact.spelers.has('g2'));

  // Een gast-toeschouwer (dood of binnengekomen tijdens het spel) wordt niet om inactiviteit gekickt.
  dicht.length = 0;
  const spec = maak({ max: 5, gastInactief: 60 });
  const sg = verbind(spec, 'gs', { gast: true });
  sg.rol = 'toeschouwer'; sg.levend = false;
  t += 61000; spec.tick(t);
  check('gast-toeschouwer blijft ondanks inactiviteit', spec.spelers.has('gs'));
  check('gast-toeschouwer kreeg geen sluitcode', !dicht.some(([id]) => id === 'gs'));
  // Terug als gewone speler telt de inactiviteit wel weer.
  sg.rol = 'speler'; sg.levend = true;
  t += 61000; spec.tick(t);
  check('gast die weer speler is wordt na inactiviteit gekickt', !spec.spelers.has('gs'));

  // Achtergrond-kick: een levende speler die tijdens het spel te lang op de achtergrond staat, wordt gekickt
  // (code 4006); wie is ingelogd krijgt meer tijd dan een gast. Toeschouwers mogen wel op de achtergrond staan.
  const bg = new Lobby({ maps: [{ id: 'a', naam: 'A', midden: [1, 2, 3] }], instellingen: { golven: false, spel: 3600, gastInactief: 0, achtergrond: 10, achtergrondLid: 30 }, random: () => 0 });
  let bt = 5000;
  const bgDicht = [];
  const bgSend = () => {};
  const bp = bg.join({ id: 'p1', username: 'P1' }, bgSend, bt, (r, c) => bgDicht.push(['p1', r, c]));
  const bgs = bg.join({ id: 'g1', username: 'G1', gast: true }, bgSend, bt, (r, c) => bgDicht.push(['g1', r, c]));
  bg.fase = 'spel'; bg.eindigt = 0;
  for (const s of bg.spelers.values()) { s.rol = 'speler'; s.levend = true; s.deelnemer = false; s.geladen = true; }
  const tt = bt + 1000;
  bg.bericht('p1', { t: 'zichtbaar', zichtbaar: false }, tt);
  bg.tick(tt + 1000);
  bg.tick(tt + 5000);
  check('na 4 s op de achtergrond nog niet gekickt', bg.spelers.has('p1'));
  bg.bericht('p1', { t: 'zichtbaar', zichtbaar: true }, tt + 6000);
  bg.tick(tt + 7000);
  check('terug op het tabblad: niet gekickt', bg.spelers.has('p1') && bp.verborgenSinds === 0);
  // Opnieuw verbergen: de klok begint opnieuw en na 30 s wordt hij gekickt.
  bg.bericht('p1', { t: 'zichtbaar', zichtbaar: false }, tt + 8000);
  bg.tick(tt + 12000);
  bg.tick(tt + 17000);
  check('na 5 s op de achtergrond nog niet gekickt', bg.spelers.has('p1'));
  bg.tick(tt + 23000);
  check('na 11 s (de grens voor gasten) nog niet gekickt: hij is ingelogd', bg.spelers.has('p1'));
  bg.tick(tt + 43000);
  check('30+ s op de achtergrond: ingelogde speler gekickt (4006)', !bg.spelers.has('p1') && bgDicht.some(([id, , code]) => id === 'p1' && code === 4006));
  // Ook een gast (niet ingelogd) wordt zo gekickt.
  bg.bericht('g1', { t: 'zichtbaar', zichtbaar: false }, tt + 44000);
  bg.tick(tt + 48000);
  check('gast op de achtergrond nog niet direct gekickt', bg.spelers.has('g1'));
  bg.tick(tt + 60000);
  check('ook een gast wordt op de achtergrond gekickt (4006)', !bg.spelers.has('g1') && bgDicht.some(([id, , code]) => id === 'g1' && code === 4006));
  // Een toeschouwer op de achtergrond wordt niet gekickt.
  const bg2 = new Lobby({ maps: [{ id: 'a', naam: 'A', midden: [1, 2, 3] }], instellingen: { golven: false, spel: 3600, gastInactief: 0, achtergrond: 10 }, random: () => 0 });
  const bg2Dicht = [];
  const ts = bg2.join({ id: 'g2', username: 'G2', gast: true }, bgSend, bt, (r, c) => bg2Dicht.push(['g2', r, c]));
  bg2.fase = 'spel'; bg2.eindigt = 0; ts.rol = 'toeschouwer'; ts.levend = false; ts.geladen = true;
  bg2.bericht('g2', { t: 'zichtbaar', zichtbaar: false }, bt);
  bg2.tick(bt + 20000);
  check('toeschouwer op de achtergrond wordt niet gekickt', bg2.spelers.has('g2') && !bg2Dicht.some(([id, , code]) => id === 'g2' && code === 4006));
}

// Posities: nummers, zichtbaarheid (toeschouwers onzichtbaar voor levenden), muur en snelheid.
{
  const lobby = new Lobby({ maps: [{ id: 'a', naam: 'A', midden: [10, 5, 10], size: [20, 10, 20] }], random: () => 0 });
  let t = 1000;
  const post = {}, bin = {};
  const verbind = id => {
    const s = lobby.join({ id, username: id }, m => (post[id] ||= []).push(m), t);
    const vorig = new Map();
    s.sendBin = b => (bin[id] ||= []).push(leesBatch(b, vorig));
  };
  verbind('p1'); verbind('p2'); verbind('p3');
  const nr = id => lobby.spelers.get(id).nr;
  check('spelernummers 1, 2, 3', nr('p1') === 1 && nr('p2') === 2 && nr('p3') === 3);
  lobby.tick(t);
  check('nr in de toestand', post.p1.at(-1).spelers.find(s => s.id === 'p2').nr === 2);
  lobby.positie('p1', posBuf(5, 5, 5), t);
  check('geen posities tijdens stemmen', !lobby.spelers.get('p1').pos);
  t += 21000; lobby.tick(t);
  for (const id of ['p1', 'p2', 'p3']) lobby.bericht(id, { t: 'geladen', map: 'a' });
  lobby.positie('p1', posBuf(10, 5, 10, VLAG.sluip | VLAG.toeschouwer), t);
  lobby.positie('p2', posBuf(11, 5, 10), t);
  lobby.positie('p3', posBuf(12, 5, 10), t);
  lobby.positie('p2', Buffer.from([1, 2, 3]), t);
  t += 50; lobby.tick(t);
  const b1 = bin.p1.at(-1);
  check('batch met 3 spelers en servertijd', b1.lijst.length === 3 && b1.tijd === t);
  check('compacte posities: 10 + 3 × 11 bytes', b1.lengte === POS.kop + 3 * POS.compact);
  check('vlaggen: toeschouwer-vlag van de browser genegeerd', b1.lijst.find(p => p.nr === 1).vlag === VLAG.sluip);
  // Buiten de muur: terugzetten op de rand.
  lobby.positie('p3', posBuf(40, 5, 10), t);
  const terug = post.p3.filter(m => m.t === 'terug').at(-1);
  check('buiten de muur → terug op de rand', terug && terug.x === 24 && lobby.spelers.get('p3').pos.x === 24);
  t += 11000; lobby.tick(t);   // spel
  lobby.positie('p2', posBuf(11, 5, 10), t);
  lobby.positie('p2', posBuf(11, 5, 22), t + 300);
  check('te grote sprong in het spel → terug', post.p2.some(m => m.t === 'terug' && m.z === 10) && lobby.spelers.get('p2').pos.z === 10);
  lobby.bericht('p1', { t: 'dood', oorzaak: 'test' });
  t += 50; lobby.tick(t);
  const zien = id => bin[id].at(-1).lijst.map(p => p.nr).sort().join(',');
  check('levende ziet de toeschouwer niet', zien('p2') === '2,3');
  check('toeschouwer ziet iedereen, zichzelf als toeschouwer', zien('p1') === '1,2,3' && bin.p1.at(-1).lijst.find(p => p.nr === 1).vlag & VLAG.toeschouwer);
  // Verschillen: na het volledige bericht alleen wat veranderde; elke 0,5 s en na een overgeslagen bericht weer volledig.
  const reeks = [];
  for (let i = 0; i < 12; i++) {
    lobby.positie('p3', posBuf(15 + (i % 2) / 64, 5, 10), t);
    t += 50; lobby.tick(t);
    reeks.push(bin.p3.at(-1));
  }
  check('tussendoor verschillen, periodiek volledig', reeks.filter(b => b.type === POS.type).length >= 1 && reeks.filter(b => b.type === POS.verschil).length >= 9);
  check('stil 2 bytes, kleine stap 8 bytes', reeks.some(b => b.type === POS.verschil && b.lengte === POS.kop + 2 + 8));
  check('positie uit verschillen klopt precies', reeks.at(-1).lijst.find(p => p.nr === nr('p3')).x === 15 + 1 / 64);
  const p3 = lobby.spelers.get('p3'), gewoon = p3.sendBin;
  p3.sendBin = () => false;   // volle buffer: overgeslagen
  t += 50; lobby.tick(t);
  p3.sendBin = gewoon;
  t += 50; lobby.tick(t);
  check('na een overgeslagen bericht volledig', bin.p3.at(-1).type === POS.type);
  lobby.leave('p2', t);
  verbind('p4');
  check('vrij nummer hergebruikt', nr('p4') === 4 || nr('p4') === 2);
}

// ---------- Deel 2: echte WebSocket ----------
(async () => {
  const server = http.createServer((req, res) => { res.statusCode = 404; res.end(); });
  const punten = [];
  const dis = attachDisasters(server, {
    getUser: req => {
      const m = /(?:^|;\s*)test=([a-z0-9]+)/.exec(req.headers.cookie || '');
      return m ? { id: m[1], username: m[1].toUpperCase() } : null;
    },
    isAdmin: id => id === 'admin',
    geefPunten: (id, naam, p) => punten.push([id, p]),
    instellingen: { stemmen: 0.3, verspreiden: 0.3, spel: 0.5, uitslag: 0.3, golven: false },   // deze test gaat over de lobby, niet over de golven
    log: () => {},
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const poort = server.address().port;
  const host = `127.0.0.1:${poort}`;

  const verbind = (id, origin = `http://${host}`, query = '') => new Promise((resolve) => {
    const ws = new WebSocket(`ws://${host}/disasters/ws${query}`, { headers: { cookie: id ? `test=${id}` : '', origin } });
    ws.post = [];
    ws.bin = [];
    const vorig = new Map();
    ws.on('message', (d, binair) => { if (binair) { if (isPositie(d)) ws.bin.push(leesBatch(d, vorig)); } else ws.post.push(JSON.parse(d)); });   // andere binaire berichten: blokken (test-rampen.js)
    ws.on('open', () => resolve(ws));
    ws.on('unexpected-response', (req, res) => resolve({ geweigerd: res.statusCode }));
    ws.on('close', (code) => { ws.sluitcode = code; });
  });
  const wacht = ms => new Promise(r => setTimeout(r, ms));
  const totFase = async (ws, fase, max = 3000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < max) { if (ws.post.filter(m => m.t === 'toestand').at(-1)?.fase === fase) return true; await wacht(20); }
    return false;
  };

  const anon = await verbind(null);
  await wacht(100);
  check('zonder login speel je als gast', anon.readyState === WebSocket.OPEN && [...dis.lobby.spelers.values()].some(s => s.gast && s.verbonden));
  anon.close();
  await wacht(50);
  check('andere site geweigerd (403)', (await verbind('a', 'https://kwaad.example')).geweigerd === 403);
  const a = await verbind('a'), b = await verbind('b');
  check('toestand ontvangen met jij', await totFase(a, 'stemmen') && a.post.at(-1).jij === 'a');
  const a2 = await verbind('a');
  await wacht(100);
  check('tweede tabblad sluit het eerste (4000)', a.sluitcode === 4000 && a2.readyState === WebSocket.OPEN);
  a2.send(JSON.stringify({ t: 'stem', map: 'complex' }));
  check('naar laden', await totFase(b, 'laden'));
  const kaart = b.post.at(-1).map;
  check('map met midden', kaart.id === 'complex' && kaart.midden.length === 3);
  a2.send(JSON.stringify({ t: 'geladen', map: kaart.id })); b.send(JSON.stringify({ t: 'geladen', map: kaart.id }));
  check('verspreiden', await totFase(b, 'verspreiden'));
  a2.send(posBuf(30.5, 13, 52.5, VLAG.grond, 1000, -200));
  await wacht(120);
  const nrA = b.post.at(-1).spelers.find(s => s.id === 'a').nr;
  const pa = b.bin.at(-1)?.lijst.find(p => p.nr === nrA);
  check('positie van a komt binair bij b aan', pa && pa.x === 30.5 && pa.vlag === VLAG.grond);
  check('spel', await totFase(b, 'spel'));
  b.send(JSON.stringify({ t: 'dood', oorzaak: 'test' }));
  check('uitslag', await totFase(b, 'uitslag'));
  check('punten voor a', punten.length === 1 && punten[0][0] === 'a');
  b.send('{kapot'); b.send(Buffer.from([1, 2, 3]));
  await wacht(50);
  check('kapotte berichten negeren', b.readyState === WebSocket.OPEN);
  for (let i = 0; i < 80; i++) b.send('{}');
  await wacht(150);
  check('te veel berichten: gesloten (4002)', b.sluitcode === 4002);
  // Gast: zonder cookie binnen, veilige naam, geen punten en telt niet mee voor het minimum.
  const g = await verbind(null, undefined, '?gast=Fl<b>oris');
  await wacht(100);
  const gs = [...dis.lobby.spelers.values()].find(s => s.gast);
  check('gast zonder login binnen', g.readyState === WebSocket.OPEN && gs && gs.id.startsWith('gast-') && gs.naam === 'Flboris (gast)');
  const gc = await verbind('a', undefined, '?gast');
  await wacht(100);
  check('?gast met cookie blijft gast (eigen speler naast a)', gc.readyState === WebSocket.OPEN && a2.readyState === WebSocket.OPEN);
  g.close(); gc.close();
  a2.close();
  await wacht(100);
  check('leeg → wachten', dis.lobby.fase === 'wachten');
  dis.close(); server.close();
  console.log(`lobby: ${ok} controles ok`);
})().catch(e => { console.error('FOUT', e); process.exit(1); });
