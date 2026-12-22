// Kind-proces van test-klank.js: de regie (js/klank/regie.js) loopt mee met elke ramp in de oefenmodus, met een nep-motor
// die bijhoudt wat er gevraagd wordt. Schrijft { ramp: { naam: aantal } , fouten } als JSON.
import { maakBrowser, BROWSER_RAMPEN, maakRandom, TPS } from './nep.mjs';
import { Regie } from '/disasters/js/klank/regie.js';
import { CATALOGUS } from '/disasters/js/klank/catalogus.js';

const fouten = [], uit = {};
for (const r of BROWSER_RAMPEN) {
  Math.random = maakRandom(11);
  const b = maakBrowser({ zaad: 11 }), tel = {}, tegelijk = {};
  let perFrame = {};
  const motor = {
    actief: true, oor: b.camera.position, schok(k) { if (!(k >= 0 && k <= 1)) fouten.push(`${r.id}: schok(${k})`); },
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
console.log(JSON.stringify({ fouten: [...new Set(fouten)], rampen: uit }));
