// Kiest de itemplekken per map en controleert ze met de echte speler-natuurkunde (docs/disasters/items.md).
//   node scripts/disasters/items-plekken.js [mapid …]          kiezen en opslaan (modules/disasters/itemplekken/<id>.json)
//   node scripts/disasters/items-plekken.js --controle [mapid …]  alleen nalopen of de opgeslagen plekken nog kloppen
//   … --kandidaten <map>   zoekt leuke plekken per soort (top, brug, kamer, kelder, hal, water) en zet ze in die map, slaat niets op
//   … --plaat <map>   ook een bovenaanzicht per map (PNG) in die map zetten
//
// Heeft een map structure_block-markeringen (header.markers.powerups), dan zijn dat de plekken (herkomst 'marker') als de
// robot er kan komen. Anders kiezen we ze zelf (herkomst 'gekozen'):
// 1. Alle plekken waar je kunt staan, zwemmen of klimmen worden knopen; lopen, opstappen, springen (ook over een gat van
//    1 of 2 blokken), ladders, zwemmen en vallen zonder schade zijn de verbindingen.
// 2. Alleen plekken die je vanaf het beginpunt haalt én waarvandaan je weer terug kunt (geen val waar je vastzit).
// 3. Een plek krijgt een prijs: omweg, hoogteverschil, sprongen en ladders, open lucht en een diepe rand ernaast.
// 4. Eerst de met de hand gekozen plekken met een naam uit items-wensen.json (herkomst 'hand'). Daarna aanvullen: verspreid,
//    in drie hoogtelagen, met minstens AFSTAND blokken ertussen, om de beurt binnen en buiten, hooguit RANDPLEKKEN langs de rand.
// 5. Een robot (js/player.js, dezelfde botsingen als de speler) loopt de route heen én terug, zonder schade. Lukt een stuk
//    niet, dan zoekt hij een andere route; lukt dat ook niet, dan valt de plek af.

const fs = require('fs');
const path = require('path');
const { decodeMap } = require('../../modules/disasters/world/mapFormat');
const { middenVan } = require('../../modules/disasters/server');

const REPO = path.join(__dirname, '../..');
const MAPS = path.join(REPO, 'web/disasters/maps');
const UIT = path.join(REPO, 'modules/disasters/itemplekken');
const KIES = { aantal: 24, afstand: 9, vanMidden: 14, vanSpawn: 6, minTijd: 5, val: 3.9, rand: 8, randplekken: 4 };
const WENSEN = JSON.parse(fs.readFileSync(path.join(__dirname, 'items-wensen.json')));   // map -> [[x, y, z, naam]]

const args = process.argv.slice(2);
const controle = args.includes('--controle');
const p = args.indexOf('--plaat');
const plaatDir = p >= 0 ? args[p + 1] : null;
const q0 = args.indexOf('--kandidaten');
const kandidatenDir = q0 >= 0 ? args[q0 + 1] : null;
const ids = args.filter((a, i) => !a.startsWith('--') && !(p >= 0 && i === p + 1) && !(q0 >= 0 && i === q0 + 1));

const ZIJ = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const SCHUIN = [[1, 1], [1, -1], [-1, 1], [-1, -1]];

class Heap {
  constructor() { this.a = []; }
  get n() { return this.a.length; }
  in(k, v) { const a = this.a; let i = a.push([k, v]) - 1; while (i) { const q = (i - 1) >> 1; if (a[q][0] <= a[i][0]) break; [a[q], a[i]] = [a[i], a[q]]; i = q; } }
  uit() {
    const a = this.a, top = a[0], l = a.pop();
    if (a.length) { a[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= a.length) break; if (c + 1 < a.length && a[c + 1][0] < a[c][0]) c++; if (a[i][0] <= a[c][0]) break; [a[c], a[i]] = [a[i], a[c]]; i = c; } }
    return top;
  }
}

(async () => {
  const { Player, collisionTable, PLAYER } = await import('../../web/disasters/js/player.js');
  const { BlokWereld } = await import('../../web/disasters/js/blokwereld.js');
  const { extraBlokken } = await import('../../web/disasters/js/map.js');
  let fout = 0;

  for (const id of ids.length ? ids : fs.readdirSync(MAPS).filter(f => f.endsWith('.vdm')).map(f => f.slice(0, -4)).sort()) {
    const t0 = Date.now();
    const kaart = decodeMap(fs.readFileSync(path.join(MAPS, id + '.vdm')));
    extraBlokken(kaart.header);
    const w = new BlokWereld(kaart), tab = collisionTable(w.header), [sx, sy, sz] = w.size;
    const robot = new Player(w, tab);
    const midden = middenVan(w.header), dood = w.header.markers?.doodWater ?? -1;

    // ---------- Knopen ----------
    const knopen = [], opKolom = new Map();   // kolom -> [knoopnummers]
    const vrij = (x, y, z) => !robot.boxesIn(...robot.aabb({ x, y, z })).length;
    const knoop = (x, y, z, soort) => {
      const n = knopen.push({ x: x + 0.5, y, z: z + 0.5, cx: x, cz: z, soort }) - 1, k = z * sx + x;
      (opKolom.get(k) || opKolom.set(k, []).get(k)).push(n);
    };
    for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) for (let y = 0; y < sy; y++) {
      const t = tab[w.getBlock(x, y, z)];
      if (t.climb) { if (vrij(x + 0.5, y + 0.01, z + 0.5)) knoop(x, y + 0.01, z, 'ladder'); continue; }
      if (t.liquid) { if (!t.hot && y > dood && vrij(x + 0.5, y + 0.1, z + 0.5)) knoop(x, y + 0.1, z, 'water'); continue; }
      if (!t.boxes.length) continue;
      // Hoogste bovenkant onder het midden van het blok.
      let top = -1, tall = false;
      for (const b of t.boxes) if (b[0] < 0.8 && b[3] > 0.2 && b[2] < 0.8 && b[5] > 0.2 && b[4] > top) { top = b[4]; tall = b.tall; }
      if (top < 0 || tall) continue;
      if (tab[w.getBlock(x, y + 1, z)].liquid || !vrij(x + 0.5, y + top + 1e-3, z + 0.5)) continue;
      knoop(x, y + top, z, 'grond');
    }

    // ---------- Verbindingen ----------
    const uitgaand = knopen.map(() => []), inkomend = knopen.map(() => []);
    const lijn = (a, b, h) => {   // vrije doorgang op hoogte h, om de 0,5 blok
      const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.5);
      for (let i = 0; i <= n; i++) if (!vrij(a.x + (b.x - a.x) * i / n, h, a.z + (b.z - a.z) * i / n)) return false;
      return true;
    };
    const verbind = (i, j, soort, tijd) => { const e = { i, j, soort, tijd, weg: false }; uitgaand[i].push(e); inkomend[j].push(e); };
    for (let i = 0; i < knopen.length; i++) {
      const a = knopen[i];
      const buren = (dx, dz) => (a.cx + dx < 0 || a.cz + dz < 0 || a.cx + dx >= sx || a.cz + dz >= sz) ? [] : opKolom.get((a.cz + dz) * sx + a.cx + dx) || [];
      for (const j of buren(0, 0)) {
        const b = knopen[j], dy = b.y - a.y;
        if (j === i || Math.abs(dy) > 1.3 || (a.soort === 'grond' && b.soort === 'grond')) continue;
        if (a.soort === 'ladder' || b.soort === 'ladder') verbind(i, j, 'klim', 0.5);
        else verbind(i, j, 'zwem', 0.6);
      }
      for (const [dx, dz] of [...ZIJ, ...SCHUIN]) for (const j of buren(dx, dz)) {
        const b = knopen[j], dy = b.y - a.y, len = Math.hypot(dx, dz);
        if (a.soort === 'grond' && b.soort === 'grond') {
          if (dy > 1.2 || dy < -KIES.val) continue;
          if (dx && dz && dy > 0.6) continue;
          if (!lijn(a, b, Math.max(a.y, b.y) + 0.01)) continue;
          if (dy > 0.6) { if (vrij(a.x, a.y + 1.2, a.z)) verbind(i, j, 'spring', 0.5); }
          else verbind(i, j, dy < -0.6 ? 'val' : 'loop', 0.2 * len + (dy < -0.6 ? 0.3 : 0));
        } else if (!(dx && dz)) {
          if (a.soort === 'water' && b.soort === 'water') { if (Math.abs(dy) < 0.2) verbind(i, j, 'zwem', 0.45); }
          else if (Math.abs(dy) <= 1.1 && lijn(a, b, Math.max(a.y, b.y) + 0.01)) verbind(i, j, a.soort === 'ladder' || b.soort === 'ladder' ? 'klim' : 'zwem', 0.6);
          else if (b.soort === 'water' && dy < 0 && dy > -12 && lijn(a, b, a.y + 0.01)) verbind(i, j, 'val', 0.8);
        }
      }
      // Over een gat van 1 of 2 blokken springen (rechtdoor).
      if (a.soort === 'grond' && vrij(a.x, a.y + 1.25, a.z)) for (const [dx, dz] of ZIJ) for (const ver of [2, 3]) for (const j of buren(dx * ver, dz * ver)) {
        const b = knopen[j], dy = b.y - a.y;
        if (b.soort !== 'grond' || dy > (ver === 2 ? 1 : 0.05) || dy < -2.5 || !lijn(a, b, a.y + 1.25) || !lijn(a, b, Math.max(a.y, b.y) + 0.01)) continue;
        let open = false;   // er moet echt een gat tussen zitten, anders loop je gewoon
        for (let k = 1; k < ver; k++) if (!buren(dx * k, dz * k).some(m => Math.abs(knopen[m].y - a.y) < 1.2)) open = true;
        if (open) verbind(i, j, 'gat', 0.5 + ver * 0.2);
      }
    }
    const zoek = (start, graaf, naar) => {   // Dijkstra; graaf = uitgaand of inkomend
      const af = new Float64Array(knopen.length).fill(Infinity), via = new Array(knopen.length).fill(null), h = new Heap();
      af[start] = 0; h.in(0, start);
      while (h.n) {
        const [d, i] = h.uit();
        if (d > af[i]) continue;
        if (i === naar) break;
        for (const e of graaf[i]) {
          if (e.weg) continue;
          const j = graaf === uitgaand ? e.j : e.i;
          if (d + e.tijd < af[j]) { af[j] = d + e.tijd; via[j] = e; h.in(af[j], j); }
        }
      }
      return { af, via };
    };
    const dichtbij = ([x, y, z]) => {
      let best = -1, bd = Infinity;
      knopen.forEach((k, i) => { if (k.y > y + 0.6) return; const d = Math.hypot(k.x - x, k.z - z) * 3 + Math.abs(k.y - y); if (d < bd) { bd = d; best = i; } });
      return best;
    };
    const start = dichtbij(midden);

    // ---------- De robot ----------
    // Loopt de verbinding e; true als hij aankomt zonder schade.
    const loop = e => {
      const b = knopen[e.j], a = knopen[e.i], q = robot;
      const yaw0 = Math.atan2(-(b.x - a.x), -(b.z - a.z));
      let ladderYaw = null;
      for (const k of [a, b]) if (k.soort === 'ladder') {
        const f = w.header.palette[w.getBlock(k.cx, Math.floor(k.y), k.cz)][2].split(':')[1];
        ladderYaw = { n: Math.PI, s: 0, e: Math.PI / 2, w: -Math.PI / 2 }[f] ?? null;   // naar de muur kijken
      }
      for (let t = 0; t < 70; t++) {
        const dx = b.x - q.pos.x, dz = b.z - q.pos.z, d = Math.hypot(dx, dz), dy = b.y - q.pos.y;
        const yaw = d > 0.05 ? Math.atan2(-dx, -dz) : yaw0;
        if (d < 0.35 && Math.abs(dy) < 0.55 && (q.onGround || b.soort !== 'grond')) return true;
        const inv = { yaw, forward: d > 0.12 ? 1 : 0 };
        if (e.soort === 'gat') { inv.sprint = true; inv.jump = q.onGround && Math.hypot(q.pos.x - a.x, q.pos.z - a.z) > 0.25; }
        else if (e.soort === 'spring') inv.jump = q.onGround && d < 1.15;
        else if (e.soort === 'klim' || e.soort === 'zwem') {
          inv.jump = dy > 0.05 || (e.soort === 'zwem' && dy > -0.3);
          if (d < 0.3 && ladderYaw !== null) inv.forward = 0;
        }
        q.tick(inv);
        if (q.health < q.maxHealth || q.dead) return false;
      }
      return false;
    };
    // Route van i naar j, met de echte natuurkunde. Mislukte stukken worden overgeslagen en dan zoeken we opnieuw.
    const route = (i, j) => {
      for (let poging = 0; poging < 200; poging++) {
        const { af, via } = zoek(i, uitgaand, j);
        if (af[j] === Infinity) return null;
        const pad = [];
        for (let k = j; k !== i; k = via[k].i) pad.push(via[k]);
        pad.reverse();
        const a = knopen[i];
        robot.spawn([a.x, a.y, a.z]); robot.muur = null;
        const mis = pad.find(e => !loop(e));
        if (!mis) return { tijd: af[j], pad };
        mis.weg = true;
      }
      return null;
    };

    // ---------- Kandidaten ----------
    const heen = zoek(start, uitgaand), terug = zoek(start, inkomend);
    const grondHoogte = knopen[start].y;
    const diepte = (x, y, z) => { for (let d = 0; d < 40; d++) if (y - d < 0) return 40; else if (tab[w.getBlock(x, y - d, z)].boxes.length || tab[w.getBlock(x, y - d, z)].liquid) return d; return 40; };
    const spawns = w.header.spawns;
    const waardeer = i => {
      const k = knopen[i];
      let sprong = 0, ladder = 0;
      for (let q = i; q !== start; q = heen.via[q].i) { const s = heen.via[q].soort; if (s === 'gat') sprong += 3; else if (s === 'spring') sprong += 0.4; else if (s === 'klim') ladder += 0.35; }
      let rand = 0;
      for (const [dx, dz] of [...ZIJ, ...SCHUIN]) if (diepte(k.cx + dx, Math.floor(k.y + 0.01) - 1, k.cz + dz) > 4) rand++;
      const omweg = Math.max(0, heen.af[i] - Math.hypot(k.x - midden[0], k.z - midden[2]) * 0.2);
      const open = w.roofAt(k.cx, k.cz) <= k.y + 1;
      const deel = { omweg: Math.min(1, omweg / 12), hoogte: Math.min(1, Math.abs(k.y - grondHoogte) / 20), parcours: Math.min(1, sprong / 8), ladder: Math.min(1, ladder / 5), rand: Math.min(1, rand / 5), open: open ? 0.4 : 0 };
      return { score: Object.values(deel).reduce((a, b) => a + b, 0), deel };
    };
    const magWel = i => {
      const k = knopen[i];
      return k.soort === 'grond' && k.cx > 1 && k.cz > 1 && k.cx < sx - 2 && k.cz < sz - 2 && k.y > dood + 2
        && heen.af[i] < Infinity && terug.af[i] < Infinity && heen.af[i] >= KIES.minTijd
        && Math.hypot(k.x - midden[0], k.z - midden[2]) >= KIES.vanMidden
        && spawns.every(s => Math.hypot(k.x - s[0], (k.y - s[1]) * 1.5, k.z - s[2]) >= KIES.vanSpawn);
    };

    // Wat voor plek is dit? Voor de kandidaten (--kandidaten) en om binnen en buiten te mengen.
    const plafond = k => { for (let y = Math.floor(k.y + 2); y < sy; y++) if (tab[w.getBlock(k.cx, y, k.cz)].boxes.length) return y - k.y; return 99; };
    const ruimte = (k, straal) => {   // standplekken op dezelfde hoogte in de buurt
      let n = 0;
      for (let dz = -straal; dz <= straal; dz++) for (let dx = -straal; dx <= straal; dx++) {
        if (k.cx + dx < 0 || k.cz + dz < 0 || k.cx + dx >= sx || k.cz + dz >= sz) continue;
        if ((opKolom.get((k.cz + dz) * sx + k.cx + dx) || []).some(m => knopen[m].soort === 'grond' && Math.abs(knopen[m].y - k.y) < 1.1)) n++;
      }
      return n;
    };
    const sfeer = i => {
      const k = knopen[i], uit = {}, pl = plafond(k), binnen = pl < 40, y0 = Math.floor(k.y + 0.01) - 1;
      const diep = (dx, dz) => diepte(k.cx + dx, y0, k.cz + dz) > 4;
      const smal = (diep(2, 0) && diep(-2, 0)) || (diep(0, 2) && diep(0, -2));
      let lager = 0, hoger = 0;
      for (let a = 0; a < 16; a++) {
        const x = Math.round(k.cx + Math.cos(a / 8 * Math.PI) * 9), z = Math.round(k.cz + Math.sin(a / 8 * Math.PI) * 9);
        const h = x < 0 || z < 0 || x >= sx || z >= sz ? 0 : w.roofAt(x, z);
        if (h <= k.y - 5) lager++; else if (h > k.y + 1) hoger++;
      }
      let nat = 0;
      for (let dy = 0; dy < 5; dy++) for (const [dx, dz] of [...ZIJ, ...SCHUIN, [2, 0], [-2, 0], [0, 2], [0, -2]]) { const x = k.cx + dx, z = k.cz + dz; if (x >= 0 && z >= 0 && x < sx && z < sz && tab[w.getBlock(x, y0 + 2 + dy, z)].liquid) nat++; }
      if (!binnen && lager >= 11 && !hoger) uit.top = lager / 16 + (k.y - grondHoogte) / 40 + 5 / (5 + ruimte(k, 4));
      if (smal && !uit.top) uit.brug = 1 + (k.y - grondHoogte) / 40;
      if (binnen && pl < 7) { const r5 = ruimte(k, 5); if (r5 < 40) uit.kamer = 1.5 - r5 / 40 + Math.min(1, heen.af[i] / 30); }
      if (binnen && k.y < grondHoogte - 2) uit.kelder = Math.min(1, (grondHoogte - k.y) / 12) + Math.min(1, heen.af[i] / 30);
      if (binnen && pl >= 8) uit.hal = Math.min(1, pl / 20) + (ruimte(k, 3) < 20 ? 0.6 : 0);
      if (nat >= 3) uit.water = nat / 20 + 0.3;
      return { binnen, uit };
    };
    if (kandidatenDir) {
      const per = {};
      for (let i = 0; i < knopen.length; i++) {
        const k = knopen[i];
        if (!magWel(i) || k.cx < 5 || k.cz < 5 || k.cx > sx - 6 || k.cz > sz - 6) continue;
        const { uit } = sfeer(i);
        for (const [n, v] of Object.entries(uit)) (per[n] ||= []).push([v, i]);
      }
      const uit = [];
      for (const [n, l] of Object.entries(per)) {
        l.sort((a, b) => b[0] - a[0]);
        let genomen = 0, geprobeerd = 0;
        for (const [, i] of l) {
          const k = knopen[i];
          if (genomen >= 8 || geprobeerd > 24) break;
          if (uit.some(q => Math.hypot(q.x - k.x, (q.y - k.y) * 1.5, q.z - k.z) < 9)) continue;
          geprobeerd++;
          if (!route(start, i) || !route(i, start)) continue;
          genomen++; uit.push({ x: k.x, y: k.y, z: k.z, soort: n, tijd: Math.round(heen.af[i]) });
        }
      }
      fs.mkdirSync(kandidatenDir, { recursive: true });
      fs.writeFileSync(path.join(kandidatenDir, `kandidaten-${id}.json`), JSON.stringify(uit));
      console.log(`${id}: ${uit.length} kandidaten (${Object.entries(uit.reduce((a, q) => { a[q.soort] = (a[q.soort] || 0) + 1; return a; }, {})).map(q => q.join(' ')).join(', ')})`);
      continue;
    }

    const bestand = path.join(UIT, id + '.json');
    const plekken = [];
    const neem = (i, herkomst, waarde, naam) => {
      const h = route(start, i), t = h && route(i, start);
      if (!h || !t) return false;
      const k = knopen[i], binnen = plafond(k) < 40, wat = Object.entries(waarde.deel).filter(([, v]) => v >= 0.4).map(([n]) => n);
      plekken.push({ x: k.x, y: Math.round(k.y * 1000) / 1000, z: k.z, score: Math.round(waarde.score * 100) / 100, tijd: Math.round(h.tijd * 10) / 10, wat, binnen, herkomst, ...(naam && { naam }) });
      return true;
    };
    if (controle) {
      const j = JSON.parse(fs.readFileSync(bestand));
      let goed = 0;
      for (const q of j.plekken) {
        const i = knopen.findIndex(k => k.x === q.x && k.z === q.z && Math.abs(k.y - q.y) < 0.01);
        if (i >= 0 && route(start, i) && route(i, start)) goed++; else console.log(`  FOUT ${id} ${q.x},${q.y},${q.z}`);
      }
      console.log(`${goed === j.plekken.length ? 'ok  ' : 'FOUT'} ${id}: ${goed}/${j.plekken.length} plekken heen en terug gelopen (${Date.now() - t0} ms)`);
      if (goed !== j.plekken.length) fout++;
      continue;
    }
    for (const m of w.header.markers?.powerups || []) { const i = dichtbij([m[0] + 0.5, m[1] + 0.1, m[2] + 0.5]); if (i >= 0) neem(i, 'marker', waardeer(i)); }
    let afgekeurd = 0;
    if (!plekken.length) {
      for (const [x, y, z, naam] of WENSEN[id] || []) {
        const bij = knopen.map((k, i) => [Math.hypot(k.x - x, (k.y - y) * 2, k.z - z), i]).filter(([d, i]) => d < 3 && magWel(i)).sort((a, b) => a[0] - b[0]).slice(0, 12);
        const ok = bij.some(([, i]) => neem(i, 'hand', waardeer(i), naam));
        const q = plekken.at(-1), dicht = ok && plekken.slice(0, -1).find(o => Math.hypot(o.x - q.x, (o.y - q.y) * 1.5, o.z - q.z) < KIES.afstand);
        if (!ok || dicht) { if (ok) plekken.pop(); console.log(`  wens valt af op ${id}: ${naam} (${x},${y},${z}): ${ok ? 'te dicht bij ' + dicht.naam : bij.length ? 'robot komt er niet heen en terug' : 'geen plek die mag'}`); }
      }
      const aanRand = k => k.x < KIES.rand || k.z < KIES.rand || k.x > sx - KIES.rand || k.z > sz - KIES.rand;
      const kand = [];
      for (let i = 0; i < knopen.length; i++) if (magWel(i)) kand.push({ i, k: knopen[i], ...waardeer(i), binnen: plafond(knopen[i]) < 40 });
      kand.sort((a, b) => a.k.y - b.k.y);
      const lagen = [0, 1, 2].map(l => kand.slice(Math.floor(kand.length * l / 3), Math.floor(kand.length * (l + 1) / 3)));
      let pogingen = 0;
      while (plekken.length < KIES.aantal && lagen.some(l => l.length) && pogingen++ < 160) {
        const l = lagen[pogingen % 3];
        let best = -1, bs = -1;
        const randVol = plekken.filter(aanRand).length >= KIES.randplekken, binnenNodig = plekken.filter(q => q.binnen).length * 2 < plekken.length;
        l.forEach((c, n) => {
          if (randVol && aanRand(c.k)) return;
          let d = 30;
          for (const q of plekken) d = Math.min(d, Math.hypot(c.k.x - q.x, (c.k.y - q.y) * 1.5, c.k.z - q.z));
          if (d < KIES.afstand) return;
          const s = (0.4 + c.score) * Math.sqrt(d) * (c.binnen === binnenNodig ? 1.6 : 1);
          if (s > bs) { bs = s; best = n; }
        });
        if (best < 0) { l.length = 0; continue; }
        const [c] = l.splice(best, 1);
        if (!neem(c.i, 'gekozen', c)) { afgekeurd++; for (let n = l.length - 1; n >= 0; n--) if (Math.hypot(l[n].k.x - c.k.x, l[n].k.y - c.k.y, l[n].k.z - c.k.z) < 2.5) l.splice(n, 1); }
      }
    }
    // Drie niveaus op deze map: het lastigste derde deel krijgt de beste items.
    const rang = [...plekken].sort((a, b) => a.score - b.score);
    rang.forEach((q, n) => { q.niveau = 1 + Math.min(2, Math.floor(n * 3 / rang.length)); });
    plekken.sort((a, b) => a.x - b.x || a.z - b.z || a.y - b.y);
    fs.mkdirSync(UIT, { recursive: true });
    fs.writeFileSync(bestand, `{ "map": "${id}", "plekken": [\n${plekken.map(q => '  ' + JSON.stringify(q)).join(',\n')}\n] }\n`);
    const ys = plekken.map(q => q.y), ts = plekken.map(q => q.tijd).sort((a, b) => a - b);
    console.log(`${id}: ${plekken.length} plekken (${plekken[0]?.herkomst}), y ${Math.min(...ys)}–${Math.max(...ys)}, ${plekken.filter(q => q.naam).length} met naam, ${plekken.filter(q => q.binnen).length} binnen, looptijd ${ts[0]}–${ts.at(-1)} s (midden ${ts[ts.length >> 1]}), ${knopen.length} knopen, ${afgekeurd} afgekeurd door de robot, ${Date.now() - t0} ms`);
    if (plekken.length < 12) { console.log(`  FOUT te weinig plekken op ${id}`); fout++; }
    if (plaatDir) await plaat(id, w, plekken, midden, spawns, plaatDir);
  }
  process.exit(fout ? 1 : 0);
})();

// Bovenaanzicht: hoogste blok per kolom, met de plekken (groen, geel, rood = niveau 1, 2, 3), het beginpunt en de spawns.
async function plaat(id, w, plekken, midden, spawns, dir) {
  const sharp = require('sharp');
  const [sx, , sz] = w.size, S = 9, px = Buffer.alloc(sx * sz * 3, 24);
  let maxY = 1; for (const y of w.roof) maxY = Math.max(maxY, y);
  for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
    const y = w.roofAt(x, z); if (!y) continue;
    const kl = w.header.palette[w.getBlock(x, y - 1, z)][1], f = 0.45 + 0.55 * y / maxY, o = (z * sx + x) * 3;
    px[o] = (kl >> 16) * f; px[o + 1] = ((kl >> 8) & 255) * f; px[o + 2] = (kl & 255) * f;
  }
  const kleur = ['', '#5dff6a', '#ffd23f', '#ff5a4e'];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${sx * S}" height="${sz * S}" font-family="sans-serif" font-weight="bold">` +
    spawns.map(s => `<rect x="${s[0] * S - 4}" y="${s[2] * S - 4}" width="8" height="8" fill="#5ab4ff" stroke="#000"/>`).join('') +
    `<circle cx="${midden[0] * S}" cy="${midden[2] * S}" r="13" fill="none" stroke="#fff" stroke-width="4"/>` +
    plekken.map(q => `<circle cx="${q.x * S}" cy="${q.z * S}" r="9" fill="${kleur[q.niveau]}" stroke="#000" stroke-width="2"/><text x="${q.x * S}" y="${q.z * S + 4}" font-size="11" text-anchor="middle">${Math.round(q.y)}</text>`).join('') +
    `<text x="8" y="20" font-size="17" fill="#fff" stroke="#000" stroke-width="3" paint-order="stroke">${id}: ${plekken.length} plekken (getal = hoogte) · wit = begin · blauw = spawn</text></svg>`;
  fs.mkdirSync(dir, { recursive: true });
  await sharp(px, { raw: { width: sx, height: sz, channels: 3 } }).resize(sx * S, sz * S, { kernel: 'nearest' }).composite([{ input: Buffer.from(svg) }]).png().toFile(path.join(dir, `items-${id}.png`));
}
