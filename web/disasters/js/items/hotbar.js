// De hotbar: 9 vakjes met aantallen, slijtage en wachttijd, links ernaast wat je aanhebt, erboven de lopende effecten.
// Op een telefoon: tik op een vakje om te kiezen, op het gekozen vakje (of de knop rechts) om te gebruiken. Zonder Three.js.
import { REGELS, ITEMS, SOORTEN, PLEKKEN, KLEUR } from './gegevens.js';
import { icoonBlad } from './icoon.js';

// De hotbar staat onderaan; hartjes, luchtbelletjes en de actiebalk (js/hud.js) schuiven daarvoor omhoog zolang hij er is.
const CSS = `
.it { --v: 44px; position: fixed; left: 50%; bottom: 8px; transform: translateX(-50%); z-index: 6; display: flex; align-items: flex-end; gap: 10px;
      pointer-events: none; user-select: none; -webkit-user-select: none; font: 800 14px/1 system-ui, 'Segoe UI', sans-serif; color: #fff; text-shadow: 2px 2px 0 #26282e; }
.it[hidden], .it-gebruik[hidden] { display: none; }
.it-rij { display: flex; background: rgba(0,0,0,.5); border: 2px solid #0c0d10; }
.it-vak { position: relative; width: var(--v); height: var(--v); box-sizing: border-box; background: rgba(120,124,134,.28);
          border: 2px solid; border-color: rgba(255,255,255,.2) rgba(0,0,0,.35) rgba(0,0,0,.35) rgba(255,255,255,.2); }
.it-vak.kies { outline: 3px solid #fff; outline-offset: -1px; z-index: 1; }
.it-vak i { position: absolute; inset: 9%; background-size: ${SOORTEN.length * 100}% 100%; image-rendering: pixelated; }
.it-vak b { position: absolute; right: 3px; bottom: 2px; z-index: 2; }
.it-vak u { position: absolute; left: 12%; right: 12%; bottom: 3px; height: 4px; background: #000; z-index: 2; }
.it-vak u::after { content: ''; display: block; height: 2px; width: calc(var(--deel) * 100%); background: hsl(calc(var(--deel) * 120), 90%, 50%); }
.it-vak s { position: absolute; left: 0; right: 0; bottom: 0; height: calc(var(--cd, 0) * 100%); background: rgba(255,255,255,.42); }
.it-aan .it-vak { --v: 32px; }
.it-aan .it-vak.leeg { display: none; }
.it-aan.niets { visibility: hidden; }
.it-naam { position: absolute; left: 0; right: 0; bottom: calc(100% + 100px); text-align: center; font-size: 16px; opacity: 0; transition: opacity .35s; white-space: nowrap; }
.it-naam.aan { opacity: 1; transition: opacity .05s; }
.it-eff { position: fixed; right: 10px; top: 10px; z-index: 5; display: flex; flex-direction: column; gap: 5px; align-items: flex-end; pointer-events: none;
          font: 800 14px/1 system-ui, 'Segoe UI', sans-serif; color: #fff; text-shadow: 2px 2px 0 #26282e; }
.it-eff div { display: flex; align-items: center; gap: 6px; padding: 3px 7px 3px 4px; background: rgba(0,0,0,.45); }
.it-eff i { width: 22px; height: 22px; background-size: ${SOORTEN.length * 100}% 100%; image-rendering: pixelated; }
.it-eff .bijna { animation: it-knipper .5s step-end infinite; }
@keyframes it-knipper { 50% { opacity: .35; } }
body.met-items .dh-health { bottom: 66px; }
body.met-items .dh-air { bottom: 100px; }
body.met-items .dh-action { bottom: 130px; }
body.met-items .dh-feed { bottom: 60px; }
@media (max-width: 1100px), (pointer: coarse) { body.met-items .dh-feed { bottom: 168px; } }
.it-gebruik { display: none; }
.mobiel .it { --v: min(clamp(34px, 9.5vh, 46px), calc((100vw - 16px) / 9)); bottom: max(4px, env(safe-area-inset-bottom)); gap: 5px; }
.mobiel .it-rij:not(.it-aan) .it-vak { pointer-events: auto; touch-action: none; }
.mobiel .it-aan { position: absolute; left: calc(100% + 5px); bottom: 0; }
.mobiel .it-aan .it-vak { --v: 26px; }
.mobiel .it-gebruik:not([hidden]) { --b: clamp(44px, 13vh, 70px); position: fixed; z-index: 6; display: grid; place-items: center; touch-action: none;
  right: calc(max(var(--b) * .6, env(safe-area-inset-right)) + var(--b) * 1.4); bottom: calc(var(--b) * 1.1); width: calc(var(--b) * 1.15); height: calc(var(--b) * 1.15);
  box-sizing: border-box; background: rgba(70,70,70,.42); border: 2px solid rgba(255,255,255,.28); border-radius: 3px; }
.mobiel .it-gebruik i { width: 62%; height: 62%; background-size: ${SOORTEN.length * 100}% 100%; image-rendering: pixelated; }
.mobiel body.met-items .dh-health { bottom: calc(clamp(34px, 9.5vh, 46px) + 14px); }
.mobiel body.met-items .dh-air { bottom: calc(clamp(34px, 9.5vh, 46px) + 46px); }
.mobiel body.met-items .dh-action { bottom: calc(clamp(34px, 9.5vh, 46px) + 72px); }
`;

let blad = null;
const el = (tag, cls, ouder) => { const e = document.createElement(tag); if (cls) e.className = cls; ouder?.append(e); return e; };
function icoon(e, soort) {
  blad ??= `url(${icoonBlad().toDataURL()})`;
  e.style.backgroundImage = blad;
  e.style.backgroundPosition = `${SOORTEN.indexOf(soort) / (SOORTEN.length - 1) * 100}% 0`;
}

export class Hotbar {
  // kies(s): vakje gekozen (telefoon). gebruik(): gebruiken (telefoon).
  constructor({ kies = () => {}, gebruik = () => {}, ouder = document.body } = {}) {
    if (!document.getElementById('it-stijl')) { const s = el('style', '', document.head); s.id = 'it-stijl'; s.textContent = CSS; }
    this.root = el('div', 'it', ouder);
    this.aan = el('div', 'it-aan it-rij niets', this.root);
    const rij = el('div', 'it-rij', this.root);
    const vak = o => { const v = el('div', 'it-vak', o), i = el('i', '', v), cd = el('s', '', v), slijt = el('u', '', v), n = el('b', '', v); slijt.hidden = true; return { v, i, cd, slijt, n, soort: null }; };
    this.pantser = PLEKKEN.map(() => vak(this.aan));
    this.vakken = Array.from({ length: REGELS.slots }, (_, s) => {
      const k = vak(rij);
      k.v.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); if (this.gekozen === s && k.soort) gebruik(); else kies(s); });
      return k;
    });
    this.naam = el('div', 'it-naam', this.root);
    this.eff = el('div', 'it-eff', ouder);
    this.knop = el('div', 'it-gebruik', ouder);
    this.knopIcoon = el('i', '', this.knop);
    this.knop.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); gebruik(); });
    this.effecten = new Map(); this.gekozen = -1; this.naamTimer = 0;
    this.toon(false);
  }

  toon(aan) {
    this.root.hidden = !aan; this.zichtbaar = aan;
    this.eff.style.display = aan ? '' : 'none';
    if (!aan) this.knop.hidden = true;
    document.body.classList.toggle('met-items', aan);
  }
  vul(k, i) {   // i = [soort, n] of null
    const soort = i?.[0] ?? null, d = ITEMS[soort];
    if (soort !== k.soort) { k.soort = soort; k.i.hidden = !soort; if (soort) icoon(k.i, soort); }
    k.v.classList.toggle('leeg', !soort);
    k.n.textContent = d && !d.slijt && i[1] > 1 ? i[1] : '';
    const slijt = !!d?.slijt && i[1] < d.slijt;
    if (k.slijt.hidden === slijt) k.slijt.hidden = !slijt;
    if (slijt) k.v.style.setProperty('--deel', i[1] / d.slijt);
  }
  zet(slots, pantser) {
    slots.forEach((i, s) => this.vul(this.vakken[s], i));
    PLEKKEN.forEach((p, s) => this.vul(this.pantser[s], pantser[p] || null));
    this.aan.classList.toggle('niets', !PLEKKEN.some(p => pantser[p]));
    this.toonKnop();
  }
  kies(s, naam = true) {
    if (s !== this.gekozen) { this.vakken[this.gekozen]?.v.classList.remove('kies'); this.vakken[s].v.classList.add('kies'); this.gekozen = s; }
    this.toonKnop();
    if (naam) this.toonNaam();
  }
  toonKnop() {
    const k = this.vakken[this.gekozen];
    this.knop.hidden = !this.zichtbaar || !k?.soort || k.soort === 'zwaard';
    if (k?.soort) icoon(this.knopIcoon, k.soort);
  }
  toonNaam() {
    const d = ITEMS[this.vakken[this.gekozen]?.soort];
    clearTimeout(this.naamTimer);
    this.naam.classList.toggle('aan', !!d);
    if (!d) return;
    this.naam.textContent = d.naam; this.naam.style.color = KLEUR[d.kleur] || '#fff';
    this.naamTimer = setTimeout(() => this.naam.classList.remove('aan'), 1600);
  }

  // Wachttijd (deel 0..1 per vakje) en lopende effecten [[soort, seconden], …]. Schrijft alleen als er iets verandert.
  klok(cd, effecten) {
    this.vakken.forEach((k, s) => { const v = Math.round((cd[s] || 0) * 40) / 40; if (k.wacht !== v) { k.wacht = v; k.cd.style.setProperty('--cd', v); } });
    const nog = new Set();
    for (const [soort, sec] of effecten) {
      nog.add(soort);
      let e = this.effecten.get(soort);
      if (!e) { const rij = el('div', '', this.eff); icoon(el('i', '', rij), soort); e = { rij, t: el('span', '', rij), sec: -1 }; this.effecten.set(soort, e); }
      const n = Math.ceil(sec);
      if (e.sec !== n) { e.sec = n; e.t.textContent = `0:${String(n).padStart(2, '0')}`; e.rij.classList.toggle('bijna', n <= 4); }
    }
    for (const [soort, e] of this.effecten) if (!nog.has(soort)) { e.rij.remove(); this.effecten.delete(soort); }
  }
  leeg() { this.zet(new Array(REGELS.slots).fill(null), {}); this.klok([], []); this.naam.classList.remove('aan'); }
  weg() { this.toon(false); clearTimeout(this.naamTimer); this.root.remove(); this.eff.remove(); this.knop.remove(); }
}
