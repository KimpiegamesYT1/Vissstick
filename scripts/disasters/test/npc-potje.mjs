// Speelt hele potjes met alleen NPC's (docs/disasters/npcs.md): de echte lobby, server-rampen, golven, items en NPC's, met een
// versnelde klok. Voor test-npc.js en simuleer-npcs.js. Argumenten: <map> <zaad> [potjes] [ramp,ramp|-] [seconden]; JSON naar stdout.
//   ramp   alleen deze rampen, meteen vanaf het begin (om één regel van het brein te bekijken), zonder golven
import path from 'node:path';
import { createRequire } from 'node:module';
import '../../../modules/disasters/npc/registreer.mjs';

const REPO = path.resolve(import.meta.dirname, '../../..'), require = createRequire(import.meta.url);
const { Lobby } = require(REPO + '/modules/disasters/lobby'), { laadMaps } = require(REPO + '/modules/disasters/server');
const { Team } = await import(REPO + '/modules/disasters/npc/team.mjs');

const toeval = zaad => () => { zaad = (zaad + 0x6D2B79F5) | 0; let t = Math.imul(zaad ^ (zaad >>> 15), 1 | zaad); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const [mapId, zaad0, potjes = '1', alleen = '-', duur = '0'] = process.argv.slice(2);
const echt = performance.now.bind(performance);
let virt = 1e6, basis = echt();
performance.now = () => virt + (echt() - basis);   // tussen twee ticks 50 ms, binnen een tick de echte tijd (voor de budgetten)

const kaart = laadMaps(REPO + '/web/disasters/maps').find(m => m.id === mapId), ids = alleen === '-' ? null : alleen.split(','), uit = [];
const fouten = new Set();
for (let g = 0; g < +potjes; g++) {
  const zaad = [...mapId].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, +zaad0 * 7919) * 100 + g;
  Math.random = toeval(zaad);
  let team, tNpc = 0, tMax = 0;
  const npcTik = [];
  const lobby = new Lobby({
    maps: [kaart], random: toeval(zaad ^ 77), log: t => { if (/fout|Error|mislukt|NPC-worker|gevaar|klopte/i.test(t)) fouten.add(t.slice(0, 600)); },
    instellingen: { naDood: 1e6, stemmen: 1, laden: 2, verspreiden: 10, uitslag: 5, spel: +duur || (ids ? 90 : 0), golven: !ids },
    maakNpcs: naar => {
      const kopie = o => JSON.parse(JSON.stringify(o));
      team = new Team({ laadMap: () => kaart.laad(), denkMs: +process.env.DENK || undefined, random: toeval(zaad ^ 99), log: t => fouten.add(t.slice(0, 600)),
        stuur: { klaar: r => naar.klaar(r), positie: (id, b) => naar.positie(id, Buffer.from(b)), bericht: (id, m) => naar.bericht(id, kopie(m)), herstel: () => { fouten.add('herstel'); naar.herstel(); } } });
      return { stand: o => team.stand(kopie(o)), alle: o => team.alle(kopie(o)), naar: (id, o) => team.naar(id, kopie(o)), blokken: b => team.blokken(new Uint8Array(b)), plekken: l => team.plekken(l), stop() {} };
    },
  });
  const doden = [], golven = [];
  let klaar = null, begin = 0, nu = 0;
  // De enige echte speler staat stil op het spawnpunt en telt niet mee.
  const mens = lobby.join({ id: 'mens', username: 'Mens' }, m => {
    if (m.t === 'dood' && m.id !== 'mens') {
      const n = team.npcs.get(m.id), actief = [...lobby.rampen.active.keys()];
      const p = n?.p?.pos;
      doden.push({ s: Math.round((nu - begin) / 1000), door: m.oorzaak, bij: actief, kunde: n ? +n.kunde.toFixed(2) : 0, waar: p ? [p.x, p.y, p.z].map(v => +v.toFixed(1)) : null });
    } else if (m.t === 'golf') golven.push(m.rampen);
    else if (m.t === 'uitslag') klaar = m;
  });
  const tik = () => { virt += 50; basis = echt(); nu += 50; lobby.tick(nu); const t0 = echt(); team?.tik(); const d = echt() - t0; if (lobby.fase === 'spel') { tNpc += d; tMax = Math.max(tMax, d); npcTik.push(d); } };
  while (lobby.fase !== 'laden') tik();
  lobby.bericht('mens', { t: 'npcs', aan: true });
  const stil = [], vorig = new Map(), sprong = new Map(), buk = new Map();   // sprong, buk: ticks per NPC (alleen TRACE)
  const y0 = new Map(), klim = new Map(), stijlen = {};   // beginhoogte en hoogste klim per NPC; stijlen: [seconden, blokken gelopen, som hoogte]
  let secs = 0, stilSecs = 0;   // hoeveel seconden stond een NPC (bijna) stil?
  while (!klaar && nu < 600e3) {
    tik();
    if (lobby.fase === 'laden') lobby.bericht('mens', { t: 'geladen', map: kaart.id, ronde: lobby.ronde });
    if (lobby.fase === 'spel' && !begin) { begin = nu; lobby.dood(mens, 'test'); if (ids) for (const id of ids) if (!lobby.rampen.start(id)) fouten.add(`ramp ${id} start niet`); }
    if (lobby.fase === 'spel' && nu % 1000 === 0) for (const n of team.npcs.values()) if (n.leeft) { const q = vorig.get(n.id), p = n.p.pos; if (q) { const d = Math.hypot(p.x - q.x, p.z - q.z), st = stijlen[n.stijl.naam] ||= [0, 0, 0]; secs++; if (d < 0.6) stilSecs++; st[0]++; st[1] += d; st[2] += p.y - y0.get(n.id); klim.set(n.id, Math.max(klim.get(n.id) || 0, p.y - y0.get(n.id))); } else y0.set(n.id, p.y); vorig.set(n.id, { x: p.x, z: p.z }); }
    if (process.env.TRACE) for (const n of team?.npcs.values() || []) if (n.leeft) { if (!n.p.onGround) sprong.set(n.id, (sprong.get(n.id) || 0) + 1); if (n.p.sneaking) buk.set(n.id, (buk.get(n.id) || 0) + 1); }
    if (lobby.fase === 'spel' && process.env.TRACE && nu % 1000 === 0) for (const n of team.npcs.values()) if (n.leeft) stil.push([n.id, (nu - begin) / 1000, +n.p.pos.x.toFixed(1), +n.p.pos.y.toFixed(1), +n.p.pos.z.toFixed(1), n.p.health, n.brein.pad.length, +(n.brein.nood || 0).toFixed(1), n.stijl.naam, n.brein.pad[0]?.stap ?? -1, n.brein.reis ? 1 : 0, sprong.get(n.id) || 0, buk.get(n.id) || 0]);
  }
  npcTik.sort((a, b) => a - b);
  uit.push({ map: mapId, zaad, golven, duur: Math.round((nu - begin) / 1000), speltijd: lobby.speltijd, over: klaar?.overlevers.length, n: klaar ? klaar.deelnemers - 1 : 0, doden,
    klim: +([...klim.values()].reduce((a, b) => a + b, 0) / Math.max(1, klim.size)).toFixed(1), stijlen, stilPct: Math.round(100 * stilSecs / Math.max(1, secs)), ms: +(tNpc / npcTik.length).toFixed(2), p99: +npcTik[npcTik.length * 0.99 | 0].toFixed(1), max: +tMax.toFixed(1), stil: process.env.TRACE ? stil : undefined });
}
console.log(JSON.stringify({ uit, fouten: [...fouten] }));
process.exit(0);
