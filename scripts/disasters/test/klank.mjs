// Kind-proces van test-klank.js: de regie (js/klank/regie.js) loopt mee met elke ramp in de oefenmodus, met een nep-motor
// die bijhoudt wat er gevraagd wordt. Schrijft { ramp: { naam: aantal } , fouten } als JSON.
import { maakBrowser, BROWSER_RAMPEN, maakRandom, TPS } from './nep.mjs';
import { Regie } from '/disasters/js/klank/regie.js';
import { CATALOGUS, SFEER } from '/disasters/js/klank/catalogus.js';

const fouten = [], uit = {};
for (const r of BROWSER_RAMPEN) {
  Math.random = maakRandom(11);
  const b = maakBrowser({ zaad: 11 }), tel = {}, tegelijk = {};
  let perFrame = {};
  const motor = {
    actief: true, stil: 1, binnen: 0.5, oor: b.camera.position, schok(k) { if (!(k >= 0 && k <= 1)) fouten.push(`${r.id}: schok(${k})`); },
    klaarzetten(l) { for (const n of l) if (!CATALOGUS[n]) fouten.push(`${r.id}: klaarzetten kent ${n} niet`); },
    speel(naam, o = {}) { this.keur(naam, o, false); }, lus(id, naam, o = {}) { this.keur(naam, o, true); perFrame[naam] = (perFrame[naam] || 0) + 1; },
    keur(naam, o, lus) {
      const c = CATALOGUS[naam];
      if (!c) { fouten.push(`${r.id}: onbekend geluid ${naam}`); return; }
      if (c.lus !== lus) fouten.push(`${r.id}: ${naam} met ${lus ? 'lus' : 'speel'}()`);
      for (const k of ['x', 'y', 'z', 'volume', 'toon']) if (o[k] !== undefined && !Number.isFinite(o[k])) fouten.push(`${r.id}: ${naam}.${k} = ${o[k]}`);
      if (lus && !c.vlak && !Number.isFinite(o.x)) fouten.push(`${r.id}: lus ${naam} zonder plek`);
      tel[naam] = (tel[naam] || 0) + 1;
    },
    update() { for (const k in perFrame) tegelijk[k] = Math.max(tegelijk[k] || 0, perFrame[k]); perFrame = {}; },
  };
  const regie = new Regie(motor); b.effecten.klank = regie;
  try {
    b.manager.start(r.id);
    for (let k = 0; k < 40 * TPS; k++) {
      const p = b.speler.pos; b.camera.position.set(p.x, p.y + 1.62, p.z);
      b.tik();
      regie.update(1 / TPS, { camera: b.camera, world: b.world, player: b.speler, rampen: b.manager, effecten: b.effecten });
      b.speler.takeEvents?.();
    }
    b.manager.stopAll();
    regie.update(1 / TPS, { camera: b.camera, world: null, player: null, rampen: b.manager, effecten: b.effecten });
  } catch (e) { fouten.push(`${r.id}: ${e.stack}`); }
  for (const k in tegelijk) if (tegelijk[k] > CATALOGUS[k].tegelijk + 2) fouten.push(`${r.id}: ${tegelijk[k]} lussen ${k} tegelijk`);
  uit[r.id] = tel;
}

// ---------- Situaties: maps, andere spelers en combinaties van rampen ----------
const situaties = {};
/** Laat de regie `sec` seconden lopen; geeft per geluid hoe vaak het gevraagd is. */
function speel(naam, rampen, sec, { map = null, elke = null, vooraf = null } = {}) {
  Math.random = maakRandom(5);
  const b = maakBrowser({ zaad: 5 }), tel = {};
  const hoor = (n, o, lus) => { const c = CATALOGUS[n]; if (!c || c.lus !== lus) fouten.push(`${naam}: ${n} bestaat niet of verkeerd gebruikt`); for (const k of ['x', 'y', 'z', 'volume', 'toon']) if (o[k] !== undefined && !Number.isFinite(o[k])) fouten.push(`${naam}: ${n}.${k} = ${o[k]}`); tel[n] = (tel[n] || 0) + 1; };
  const motor = { actief: true, stil: 1, binnen: 0.5, oor: b.camera.position, schok() {}, klaarzetten() {}, speel: (n, o = {}) => hoor(n, o, false), lus: (id, n, o = {}) => hoor(n, o, true), update() {} };
  const regie = new Regie(motor), spelers = { spelers: new Map(), positie: () => null }; b.effecten.klank = regie;
  regie.stap = (mat, x, y, z, v) => { if (!mat || ![x, y, z, v].every(Number.isFinite)) fouten.push(`${naam}: stap ${mat} ${v}`); (tel.stappen ||= []).push(+v.toFixed(3)); };
  if (map) b.world.header.id = map;
  for (const id of rampen) b.manager.start(id);
  b.camera.position.set(b.speler.pos.x, b.speler.pos.y + 1.62, b.speler.pos.z);
  vooraf?.(b, regie);
  try {
    for (let k = 0; k < sec * TPS; k++) {
      const p = b.speler.pos; b.camera.position.set(p.x, p.y + 1.62, p.z);
      b.tik(); elke?.(b, regie, spelers, k);
      regie.update(1 / TPS, { camera: b.camera, world: b.world, player: b.speler, rampen: b.manager, effecten: b.effecten, spelers });
      b.speler.takeEvents?.();
    }
  } catch (e) { fouten.push(`${naam}: ${e.stack}`); }
  situaties[naam] = tel;
}
for (const map of Object.keys(SFEER)) speel(`map ${map}`, [], 90, { map });
// Iemand loopt (of sluipt) in jouw voetsporen, over de echte grond van de map.
const loper = sluip => (b, regie, s) => { const p = b.speler; s.spelers.set('b', { id: 'b', zicht: { ...p.pos, geest: false, sluip, grond: p.onGround, sprint: !sluip } }); };
speel('lopen', [], 10, { elke: loper(false) }); speel('sluipen', [], 10, { elke: loper(true) });
// Keuzemenu na een potje: zonder wereld vraagt de regie niets meer, ook niet als er nog een ramp aan stond.
{
  const b = maakBrowser({ zaad: 5 }); let n = 0;
  const motor = { actief: true, stil: 1, binnen: 0, onderwater: true, oor: b.camera.position, schok() {}, klaarzetten() {}, speel: () => n++, lus: () => n++, update() {} };
  const regie = new Regie(motor); b.manager.start('tornado'); b.tik(); n = 0;
  for (let k = 0; k < 40; k++) regie.update(1 / TPS, { camera: b.camera, world: null, player: null, rampen: b.manager, effecten: b.effecten, spelers: null });
  if (n || motor.onderwater) fouten.push(`keuzemenu niet stil: ${n} geluiden`);
}
speel('blokken', [], 1, { vooraf: (b, r) => { const p = b.speler.pos; r.landt(b.world, b.world.getBlock(Math.floor(p.x), Math.floor(p.y - 0.5), Math.floor(p.z)) || 1, p.x + 3, p.y, p.z, 6); } });
speel('rakelings', [], 1, { vooraf: (b, r) => { for (let i = -10; i <= 10; i++) r.langs('t', r.oor.x + i, r.oor.y + 2, r.oor.z, 5); } });
speel('explosie in water', [], 1, { vooraf: (b, r) => { r.w = { ...b.world, inside: () => true, getBlock: () => 0, info: [{ water: true }] }; r.explosie(r.oor.x + 8, r.oor.y, r.oor.z, 4); r.m.onderwater = true; r.explosie(r.oor.x + 8, r.oor.y, r.oor.z, 4); r.m.onderwater = false; } });
const brand = b => { const p = b.speler.pos, v = b.manager.ctx.vuur; v.n = 6; for (let i = 0; i < 6; i++) { v.bx[i] = p.x + 3 + (i % 3); v.by[i] = Math.floor(p.y); v.bz[i] = p.z; } };
speel('tornado met brand', ['tornado'], 25, { elke: brand });
speel('overstroming met brand', ['overstroming'], 25, { elke: (b, r) => { const s = b.manager.active.get('overstroming')?.state; brand(b); if (s?.level) for (let i = 0; i < 6; i++) b.manager.ctx.vuur.by[i] = Math.floor(s.level); } });
speel('black-out met zombies', ['blackout', 'zombies'], 25);
speel('regen op het dak', ['zuurregen'], 6, { elke: b => { const w = b.world; w.roofAt = () => Math.floor(b.speler.pos.y) + 6; } });

console.log(JSON.stringify({ situaties, fouten: [...new Set(fouten)], rampen: uit }));
