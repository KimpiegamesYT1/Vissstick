// Test Aambeeldregen.
//   node scripts/disasters/test-aambeeldregen.js
// 1. Een nep-browser die alleen de berichten van het server-deel volgt en de val zelf narekent met val() (zoals het
//    browser-deel) landt hooguit een paar ticks bij de server vandaan, en elk bericht 'weg' heeft een plek.
// 2. val() op een diepe kolom met een overhang en hoge valsnelheid: een aambeeld landt altijd op het eerste vaste blok
//    onder zich, ook als het al in een blok zit, en zakt er nooit doorheen (het tunnelde vroeger door een blok als het
//    daar dieper dan 0,6 in zat).
// 3. Het kratervlak op een vlakke plaat: alleen het landingblok (1 blok), nooit omhoog en
//    nooit dieper dan één laag; planten boven weggehaalde blokken gaan mee. Een materiaalblok als landing blijft heel.
// 4. De echte server op een kolom met een gat: overhang, vloer en een materiaalblok. Ook met veel aambeelden mag er
//    nooit een blok buiten het kratervlak verdwijnen (geen radius-verwoesting, niets dieper dan één laag onder een
//    landing) en een materiaalblok blijft heel.
const { ServerRampen } = require('../../modules/disasters/rampen');
const { BlokWereld } = require('../../web/disasters/js/blokwereld.js');
const { testKaarten } = require('./test/kaart');

(async () => {
  const { val, maakTabellen } = await import('../../web/disasters/js/rampen/server/aambeeldregen.js');
  const { kaart } = testKaarten();
  let fout = 0;
  const check = (naam, ok, extra = '') => {
    console.log(`${ok ? 'ok  ' : 'FOUT'} ${naam}${extra ? ` (${extra})` : ''}`);
    if (!ok) fout++;
  };

  // ---------- 1. Server en narekende browser landen (bijna) gelijk ----------
  {
    const ber = [];
    const r = new ServerRampen({ stuurAlle: m => { if (m.t === 'ramp') ber.push(m.b); }, stuurBlokken() {}, spelers: () => [], log: console.log });
    r.nieuweWereld(kaart.laad());
    r.start('aambeeldregen');
    const tab = maakTabellen(r.world), lijst = new Map();
    let nW = 0, afw = 0, onbekend = 0;
    for (let k = 0; k < 20 * 40; k++) {
      r.tick();
      for (const b of ber.splice(0)) {
        for (const [nr, x, y, z, d, vy] of b.a || []) lijst.set(nr, { x, y, z, vy, k });
        for (const [nr, , , , soort] of b.w || []) {
          const t = lijst.get(nr);
          if (!t) { onbekend++; continue; }
          nW++;
          if (soort !== -1) afw = Math.max(afw, Math.abs(t.land === undefined ? -1 : k - t.land));
          lijst.delete(nr);
        }
      }
      for (const t of lijst.values()) if (t.land === undefined && t.k < k) {
        val(t, r.world, tab);
        if (t.ly >= 0) { t.land = k; t.y = t.ly + t.lh; } else t.y = t.ny;
      }
    }
    check('server en narekende browser landen binnen 8 ticks (bij ±10/s wacht een verre landing soms een paar ticks: één change per tick)', afw <= 8, `grootste verschil ${afw}, ${nW} aambeelden weg`);
    check('elk bericht "weg" hoort bij een bekend aambeeld', onbekend === 0, `${onbekend} onbekend`);
    check('er zijn aambeelden geweest', nW > 0, `${nW} weg`);
    r.stop('aambeeldregen');
  }

  // ---------- 2. val(): diepe kolom met overhang, gat en hoge valsnelheid ----------
  const basis = kaart.laad();
  const steen = basis.header.palette.findIndex((p, i) => i > 0 && p[2] === 'vol' && basis.header.materials[p[0]].key === 'steen');
  const klei = basis.header.palette.findIndex((p, i) => i > 0 && p[2] === 'vol' && basis.header.materials[p[0]].key === 'klei');
  const plant = basis.header.palette.findIndex(p => p[2] === 'plant');
  check('testkaart heeft steen, klei en een plant in het palet', steen > 0 && klei > 0 && plant > 0, `steen ${steen}, klei ${klei}, plant ${plant}`);
  const header = { ...basis.header, size: [5, 80, 5] };
  const miniWereld = blokken => {
    const [sx, sy, sz] = header.size;
    const blocks = new Uint16Array(sx * sy * sz);
    for (const [x, y, z, id] of blokken) blocks[(y * sz + z) * sx + x] = id;
    return new BlokWereld({ header, blocks });
  };
  const Y_OVER = 40, Y_FLOOR = 5;
  const w2 = miniWereld([
    [2, Y_OVER, 2, steen], [2, Y_OVER + 1, 2, plant],   // overhang met een plant erbovenop
    [2, Y_FLOOR, 2, steen],                              // vloer diep onder de overhang
  ]);
  const tab2 = maakTabellen(w2);

  // Simuleer de val vanuit een hoogte/snelheid; geeft de landing (ly) of -1.
  const valVanaf = (y, vy = 0) => {
    const t = { x: 2.5, y, z: 2.5, vy };
    for (let n = 0; n < 500; n++) {
      val(t, w2, tab2);
      if (t.ly >= 0) return t.ly;
      t.y = t.ny;
      if (!(t.y >= -20)) break;
    }
    return -1;
  };
  for (const y of [60, 50.5, 45, 41.5, 40.9, 40.5, 40.1]) {
    const ly = valVanaf(y);
    check(`vanaf y ${y} landt op de overhang, niet erdoorheen`, ly === Y_OVER, `landde op ${ly}`);
  }
  for (const y of [39, 30, 6, 5.5]) {
    const ly = valVanaf(y);
    check(`vanaf y ${y} (onder de overhang) landt op de vloer`, ly === Y_FLOOR, `landde op ${ly}`);
  }
  check('met de hoogste valsnelheid landt hij ook op de overhang', valVanaf(60, -1.96) === Y_OVER, `landde op ${valVanaf(60, -1.96)}`);
  {
    const leeg = miniWereld([]), tabLeeg = maakTabellen(leeg), t = { x: 2.5, y: 60, z: 2.5, vy: 0 };
    let uit = false;
    for (let n = 0; n < 500; n++) { val(t, leeg, tabLeeg); if (t.ly >= 0) break; t.y = t.ny; if (!(t.y >= -20)) { uit = true; break; } }
    check('zonder blokken valt hij de kaart uit (geen landing)', uit);
  }

  // ---------- 3. Kratervlak op een vlakke plaat ----------
  // Een plaat met daaronder een plusvorm: landing op y 5, buren op y 4 en steun op y 3. Zo kan het kratervlak precies
  // alleen de landing halen (1 blok) en testen we dat de rest blijft staan.
  const maakPlaat = landingId => {
    const [sx, sy, sz] = [11, 20, 11];
    const blocks = new Uint16Array(sx * sy * sz);
    const zet = (x, y, z, id) => { blocks[(y * sz + z) * sx + x] = id; };
    zet(5, 5, 5, landingId);
    for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      zet(5 + dx, 4, 5 + dz, steen);
      zet(5 + dx, 3, 5 + dz, steen);
    }
    zet(5, 6, 5, plant);   // plant boven de landing
    zet(6, 5, 5, plant);   // plant boven een buur die in de krater valt
    return { header: { ...basis.header, size: [sx, sy, sz] }, blocks };
  };
  const speelEenAambeeld = (wereld, x = 5, z = 5, y = 15) => {
    const ber = [], wijzig = [];
    const r = new ServerRampen({ stuurAlle: m => { if (m.t === 'ramp') ber.push(m.b); }, stuurBlokken() {}, spelers: () => [], log: console.log });
    r.nieuweWereld(wereld);
    r.start('aambeeldregen');
    const entry = r.active.get('aambeeldregen'), st = entry.state;
    st.random = 1e9;
    const orig = entry.ctx.change;
    entry.ctx.change = (lijst, o) => {
      wijzig.push({ changes: lijst.map(([cx, cy, cz]) => [cx, cy, cz]), voor: lijst.map(([cx, cy, cz]) => r.world.blocks[(cy * r.world.size[2] + cz) * r.world.size[0] + cx]) });
      return orig.call(entry.ctx, lijst, o);
    };
    st.lijst.push({ nr: ++st.nr, x: x + 0.5, y, z: z + 0.5, px: x + 0.5, py: y, pz: z + 0.5, vy: 0, draai: false });
    const nr = st.nr;
    for (let k = 0; k < 200 && !ber.some(b => b.w?.some(w => w[0] === nr)); k++) r.tick();
    return { wijzig, ber: ber.flatMap(b => b.w || []), tab: st.tab, world: r.world, r };
  };
  {
    const uit = speelEenAambeeld(maakPlaat(steen));
    const solids = uit.wijzig.flatMap(w => w.changes.map((c, i) => [c, w.voor[i]])).filter(([c, id]) => uit.tab.top[id] > 0);
    const planten = uit.wijzig.flatMap(w => w.changes.map((c, i) => [c, w.voor[i]])).filter(([c, id]) => uit.tab.vormloos[id] === 1);
    const soort = uit.ber.find(w => w[2] === 5 && w[4] === 0);
    check('kratervlak: precies één blok (het landingblok)', solids.length === 1, `${solids.length} breekbare blokken`);
    check('kratervlak: landing op y 5 is gemeld', !!soort && soort[4] === 0, JSON.stringify(soort));
    check('kratervlak: geen blok dieper dan één laag (y >= 4)', solids.every(([[, y]]) => y >= 4), solids.map(([c]) => c.join(',')).join(' '));
    check('kratervlak: niets omhoog de lucht in (alleen planten boven weggehaalde blokken)',
      uit.wijzig.flatMap(w => w.changes).every(([, y]) => y <= 6) && planten.length === 1, `${planten.length} planten`);
    check('kratervlak: alles in één ctx.change', uit.wijzig.length === 1, `${uit.wijzig.length} changes`);
    check('kratervlak: geen materiaal/onbreekbaar of vloeistof weg', solids.every(([c, id]) => !uit.tab.sterk[id] && !uit.tab.nat[id]), '');
    uit.r.stop('aambeeldregen');
  }
  {
    const uit = speelEenAambeeld(maakPlaat(klei));
    check('materiaal als landing: het aambeeld verdwijnt (soort 1)', uit.ber.some(w => w[4] === 1), JSON.stringify(uit.ber));
    check('materiaal als landing: er breekt niets', uit.wijzig.length === 0, `${uit.wijzig.length} changes`);
    check('materiaal als landing: het materiaalblok staat er nog', uit.world.blocks[(5 * 11 + 5) * 11 + 5] === klei);
    uit.r.stop('aambeeldregen');
  }

  // ---------- 4. Server: veel aambeelden op één kolom met gat, overhang en materiaal ----------
  {
    const ber = [], wijzig = [];
    const r = new ServerRampen({ stuurAlle: m => { if (m.t === 'ramp') ber.push(m.b); }, stuurBlokken() {}, spelers: () => [], log: console.log });
    r.nieuweWereld(kaart.laad());
    check('ramp start', r.start('aambeeldregen'));
    const entry = r.active.get('aambeeldregen'), st = entry.state, w = r.world;
    st.random = 1e9;   // geen automatische aambeelden: we zetten ze zelf neer
    const [sx, sy, sz] = w.size, cx = 5, cz = 5;
    const idx = (x, y, z) => (y * sz + z) * sx + x;
    // Een diepe schacht: alles weg, met een overhang (y 40), een vloer (y 5) en daaronder een materiaalblok (y 3).
    for (let y = 1; y < sy; y++) w.blocks[idx(cx, y, cz)] = 0;
    w.blocks[idx(cx, Y_OVER, cz)] = steen;
    w.blocks[idx(cx, Y_OVER + 1, cz)] = plant;
    w.blocks[idx(cx, Y_FLOOR, cz)] = steen;
    w.blocks[idx(cx, 3, cz)] = klei;
    w.roofColumn(cz * sx + cx);

    // Onthoud de blokken van vóór de wijziging, om te controleren wat er precies weg gaat.
    const origineel = entry.ctx.change;
    entry.ctx.change = (lijst, o) => {
      const voor = lijst.map(([x, y, z]) => w.blocks[idx(x, y, z)]);
      wijzig.push({ changes: lijst.map(([x, y, z]) => [x, y, z]), voor });
      return origineel.call(entry.ctx, lijst, o);
    };

    let nr = st.nr;
    const zetAambeelden = (n, y0, dy) => {
      for (let i = 0; i < n; i++) {
        const y = y0 + i * dy, x = cx + 0.5, z = cz + 0.5;
        st.lijst.push({ nr: ++nr, x, y, z, px: x, py: y, pz: z, vy: 0, draai: false });
      }
    };

    // Het toegestane kratervlak: hetzelfde niveau binnen horizontaal ±1,5 en één laag eronder binnen ±1,1 (halve bol).
    const inKrater = (key, landingen) => {
      const [x, y, z] = key.split(',').map(Number);
      for (const lk of landingen) {
        const [lx, ly, lz] = lk.split(',').map(Number);
        const dy = y - ly, dx = x - lx, dz = z - lz, h = dx * dx + dz * dz;
        if (dy === 0 && h <= 2.25) return true;
        if (dy === -1 && h <= 1.25) return true;
      }
      return false;
    };
    let landingOver = 0, landingVloer = 0, materiaal = 0, foutWijzig = 0, diep = 0;
    const gezien = new Map();   // nr -> aantal berichten 'weg'
    for (let k = 0; k < 400; k++) {
      if (k === 0) zetAambeelden(24, 60, 0.6);
      if (k === 120) zetAambeelden(24, 60, 0.6);
      ber.length = 0; wijzig.length = 0;
      r.tick();
      const berichten = ber.filter(b => b.w).flatMap(b => b.w);
      // De ramp doet hooguit één ctx.change per tick: pak die (met de blokken van vóór).
      const change = wijzig[0] || { changes: [], voor: [] };
      const preMap = new Map(change.changes.map(([x, y, z], i) => [`${x},${y},${z}`, change.voor[i]]));
      const changeKeys = change.changes.map(c => c.join(','));
      const breekLandingen = new Set(), materiaalLandingen = new Set();
      for (const [n, bx, by, bz, soort] of berichten) {
        gezien.set(n, (gezien.get(n) || 0) + 1);
        if (soort === 0) { breekLandingen.add(`${bx},${by},${bz}`); if (by === Y_OVER) landingOver++; else if (by === Y_FLOOR) landingVloer++; else foutWijzig++; }
        else if (soort === 1) materiaalLandingen.add(`${bx},${by},${bz}`);
      }
      if (materiaalLandingen.size) materiaal += materiaalLandingen.size;
      const vast = [];
      for (const key of changeKeys) {
        const pre = preMap.get(key);
        if (pre === undefined) { foutWijzig++; continue; }
        if (st.tab.vormloos[pre] === 1) {
          // Plant: alleen toegestaan direct boven een weggehaald vast blok.
          const [x, y, z] = key.split(',').map(Number);
          if (!changeKeys.includes(`${x},${y - 1},${z}`)) foutWijzig++;
        } else if (st.tab.top[pre] > 0) {
          vast.push(key);
          if (!inKrater(key, breekLandingen)) foutWijzig++;
          if (st.tab.sterk[pre] || st.tab.nat[pre]) foutWijzig++;
          if (Number(key.split(',')[1]) < Y_FLOOR - 1) diep++;
        } else foutWijzig++;
      }
      for (const key of breekLandingen) if (!changeKeys.includes(key)) foutWijzig++;
      for (const key of materiaalLandingen) if (changeKeys.includes(key)) foutWijzig++;
      // Per landing hooguit 7 vaste blokken.
      for (const lk of breekLandingen) if (vast.filter(k => inKrater(k, [lk])).length > 7) foutWijzig++;
    }
    let dubbel = 0;
    for (const aantal of gezien.values()) if (aantal !== 1) dubbel++;
    check('overhang is geraakt (het aambeeld zakt er niet doorheen)', landingOver > 0, `${landingOver} landingen op y ${Y_OVER}`);
    check('vloer onder de overhang is daarna geraakt', landingVloer > 0, `${landingVloer} landingen op y ${Y_FLOOR}`);
    check('materiaalblok (klei) breekt niet: het aambeeld verdwijnt', materiaal > 0, `${materiaal} keer op materiaal`);
    check('geen blok buiten het kratervlak weg (geen radius-verwoesting)', foutWijzig === 0, `${foutWijzig} verdachte wijzigingen`);
    check('nooit dieper dan één laag onder de landing', diep === 0, `${diep} blokken te diep`);
    check('elk aambeeld komt maar één keer langs (max. één breek-actie)', dubbel === 0, `${dubbel} dubbel`);
    r.stop('aambeeldregen');
  }

  console.log(fout ? `\n${fout} fout(en)` : '\nalles goed');
  process.exit(fout ? 1 : 0);
})();
