// Mobiele besturing voor Disasters, in de stijl van Minecraft Bedrock op een telefoon:
// - links een kruis met pijltjes (lopen), in het midden een ruit (sluipen aan/uit); bij vooruit verschijnen
//   ook de schuine pijltjes. Twee keer snel vooruit = sprinten.
// - rechts onder een ruit om te springen (vasthouden = blijven springen / klimmen / omhoog vliegen).
// - ergens anders op het scherm slepen = rondkijken; kort tikken telt als klik (voor rampen als Vissstick zegt).
// - linksboven pauze en het rampenmenu.
// Alleen actief als isMobiel() (aanraakscherm, of ?mobiel=1 om op de computer te testen).
// Start gaat via de knop Launch: die zet het scherm op volledig scherm en draait het naar liggend
// (screen.orientation.lock; lukt dat niet, zoals op een iPhone, dan vraagt een melding om de telefoon te draaien).
//
// De knoppen zetten dezelfde toetscodes in `keys` als het toetsenbord (KeyW, Space, ControlLeft, ...), zodat
// lopen, vliegen en rampen niets aparts hoeven te weten.

export function isMobiel() {
  const p = new URLSearchParams(location.search).get('mobiel');
  if (p === '1') return true;
  if (p === '0') return false;
  return matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0;
}

const CSS = `
.mb { position: fixed; inset: 0; z-index: 4; touch-action: none; user-select: none; -webkit-user-select: none;
      -webkit-touch-callout: none; --b: clamp(44px, 13vh, 70px); --rand: max(14px, env(safe-area-inset-left)); }
.mb[hidden] { display: none; }
.mb-knop { position: absolute; width: var(--b); height: var(--b); box-sizing: border-box; display: grid; place-items: center;
           background: rgba(70, 70, 70, .42); border: 2px solid rgba(255, 255, 255, .28); border-radius: 3px; }
.mb-knop svg { width: 46%; height: 46%; fill: rgba(235, 235, 235, .85); filter: drop-shadow(0 1px 0 rgba(0,0,0,.5)); }
.mb-knop.aan { background: rgba(200, 200, 200, .45); border-color: rgba(255, 255, 255, .7); }
.mb-pad { position: absolute; left: var(--rand); bottom: max(14px, env(safe-area-inset-bottom));
          width: calc(var(--b) * 3); height: calc(var(--b) * 3); }
.mb-pad [data-k='up']    { left: var(--b); top: 0; }
.mb-pad [data-k='down']  { left: var(--b); top: calc(var(--b) * 2); }
.mb-pad [data-k='left']  { left: 0; top: var(--b); }
.mb-pad [data-k='right'] { left: calc(var(--b) * 2); top: var(--b); }
.mb-pad [data-k='sneak'] { left: var(--b); top: var(--b); background: rgba(70, 70, 70, .25); }
.mb-pad [data-k='ul']    { left: 0; top: 0; }
.mb-pad [data-k='ur']    { left: calc(var(--b) * 2); top: 0; }
.mb-pad .schuin { visibility: hidden; background: rgba(70, 70, 70, .3); }
.mb-pad.vooruit .schuin { visibility: visible; }
.mb-spring { right: max(calc(var(--b) * .6), env(safe-area-inset-right)); bottom: calc(var(--b) * 1.1); width: calc(var(--b) * 1.15); height: calc(var(--b) * 1.15); }
.mb-boven { position: absolute; left: var(--rand); top: 10px; display: flex; gap: 8px; }
.mb-boven .mb-knop { position: static; width: calc(var(--b) * .72); height: calc(var(--b) * .72); }
.mb-boven .mb-knop span { font: 900 calc(var(--b) * .28) / 1 system-ui, sans-serif; color: rgba(235, 235, 235, .9); }
/* Staand scherm: vragen om de telefoon te draaien. */
.mb-draai { position: fixed; inset: 0; z-index: 60; display: none; place-items: center; text-align: center; padding: 24px;
            background: #0a0f16; color: #f4f6f8; font: 800 20px/1.4 system-ui, sans-serif; }
.mb-draai svg { display: block; width: 72px; height: 72px; margin: 0 auto 16px; fill: none; stroke: #ffd84a; stroke-width: 3;
                animation: mb-draai 2s ease-in-out infinite; }
@keyframes mb-draai { 0%, 20% { transform: rotate(0); } 60%, 100% { transform: rotate(-90deg); } }
@media (orientation: portrait) { .mb-speelt .mb-draai { display: grid; } }
.msg .mb-launch { display: block; margin: 14px auto 0; padding: 12px 34px; font-size: 20px; font-weight: 900; letter-spacing: .08em;
                  text-transform: uppercase; color: #1a1200; background: linear-gradient(180deg, #ffe680, #ffc21a 55%, #e89a00);
                  border: 0; border-radius: 8px; box-shadow: 0 3px 0 #9a6500; }
`;

const pijl = r => `<svg viewBox="0 0 10 10"><path transform="rotate(${r} 5 5)" d="M5 1.5 9 7.5H1z"/></svg>`;
const ruit = '<svg viewBox="0 0 10 10"><path d="M5 .8 9.2 5 5 9.2.8 5z"/></svg>';
// Welke toetsen een knop van het kruis indrukt.
const PAD = { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], ul: ['KeyW', 'KeyA'], ur: ['KeyW', 'KeyD'] };

export class MobielBesturing {
  // keys: de Set met ingedrukte toetscodes. look(dx, dy): rondkijken in pixels. tik(): korte tik op het scherm.
  // sprint(aan): twee keer snel vooruit. start(): spel begint (na Launch). pauze(): pauzeknop of volledig scherm verlaten.
  // menu(): rampenmenu openen.
  constructor({ keys, look, tik, sprint, start, pauze, menu }) {
    Object.assign(this, { keys, cb: { look, tik, sprint, start, pauze, menu } });
    this.speelt = false;
    this.sluipen = false;
    this.vingers = new Map();   // pointerId -> { soort: 'kijk'|'pad'|'spring', ... }
    this.lastUp = 0;
    document.documentElement.classList.add('mobiel');
    const meta = document.querySelector('meta[name=viewport]');
    if (meta) meta.content = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover';
    const st = document.createElement('style');
    st.textContent = CSS;
    document.head.append(st);

    this.el = document.createElement('div');
    this.el.className = 'mb';
    this.el.hidden = true;
    this.el.innerHTML = `
      <div class="mb-pad">
        <div class="mb-knop schuin" data-k="ul">${pijl(-45)}</div>
        <div class="mb-knop" data-k="up">${pijl(0)}</div>
        <div class="mb-knop schuin" data-k="ur">${pijl(45)}</div>
        <div class="mb-knop" data-k="left">${pijl(-90)}</div>
        <div class="mb-knop" data-k="sneak">${ruit}</div>
        <div class="mb-knop" data-k="right">${pijl(90)}</div>
        <div class="mb-knop" data-k="down">${pijl(180)}</div>
      </div>
      <div class="mb-knop mb-spring" data-k="jump">${ruit}</div>
      <div class="mb-boven">
        <div class="mb-knop" data-k="pauze"><span>II</span></div>
        <div class="mb-knop" data-k="menu"><span>M</span></div>
      </div>`;
    document.body.append(this.el);
    this.pad = this.el.querySelector('.mb-pad');

    const draai = document.createElement('div');
    draai.className = 'mb-draai';
    draai.innerHTML = '<div><svg viewBox="0 0 40 40"><rect x="12" y="4" width="16" height="32" rx="3"/><path d="M18 31h4"/></svg>Draai je telefoon</div>';
    document.body.append(draai);

    this.el.addEventListener('pointerdown', e => this._down(e));
    this.el.addEventListener('pointermove', e => this._move(e));
    for (const t of ['pointerup', 'pointercancel']) this.el.addEventListener(t, e => this._up(e));
    this.el.addEventListener('contextmenu', e => e.preventDefault());

    // Launch-knop in het startbericht (pas zichtbaar als het laden klaar is: toonStart).
    this.launch = document.createElement('button');
    this.launch.className = 'mb-launch';
    this.launch.textContent = 'Launch';
    this.launch.hidden = true;
    this.launch.onclick = e => { e.stopPropagation(); this.starten(); };
    document.getElementById('settingsBtn').before(this.launch);

    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && this.speelt) this.pauzeer(); });
  }

  toonStart() { this.launch.hidden = false; }

  async starten() {
    const root = document.documentElement;
    try {
      if (!document.fullscreenElement && root.requestFullscreen) await root.requestFullscreen({ navigationUI: 'hide' });
      await screen.orientation?.lock?.('landscape');
    } catch { /* geen volledig scherm of draaien (iPhone, desktop): dan vraagt .mb-draai om te draaien */ }
    this.speelt = true;
    document.body.classList.add('mb-speelt');
    this.el.hidden = false;
    this.cb.start();
  }

  pauzeer() {
    if (!this.speelt) return;
    this.speelt = false;
    document.body.classList.remove('mb-speelt');
    this.el.hidden = true;
    this.loslaten();
    this.cb.pauze();
  }

  // Alle knoppen los (bij pauze of als het rampenmenu opengaat).
  loslaten() {
    for (const v of this.vingers.values()) if (v.soort === 'pad') this._zetPad(v, null);
    this.vingers.clear();
    this.keys.delete('Space');
    this.cb.sprint(false);
    for (const k of this.el.querySelectorAll('.aan')) if (k.dataset.k !== 'sneak') k.classList.remove('aan');
  }

  // Knoppen tonen of verbergen (verborgen tijdens het rampenmenu), zonder het spel te pauzeren.
  zichtbaar(aan) {
    aan = aan && this.speelt;
    if (this.el.hidden === !aan) return;
    this.el.hidden = !aan;
    if (!aan) this.loslaten();
  }

  _knop(x, y) {
    const t = document.elementFromPoint(x, y)?.closest?.('.mb-knop');
    return t && this.el.contains(t) && !(t.classList.contains('schuin') && !this.pad.classList.contains('vooruit')) ? t.dataset.k : null;
  }

  _down(e) {
    e.preventDefault();
    const k = this._knop(e.clientX, e.clientY);
    if (k === 'pauze') return this.pauzeer();
    if (k === 'menu') { this.loslaten(); return this.cb.menu(); }
    if (k === 'sneak') {
      this.sluipen = !this.sluipen;
      this.keys[this.sluipen ? 'add' : 'delete']('ControlLeft');
      this.el.querySelector('[data-k=sneak]').classList.toggle('aan', this.sluipen);
      return;
    }
    if (k === 'jump') {
      this.vingers.set(e.pointerId, { soort: 'spring' });
      this.keys.add('Space');
      this.el.querySelector('[data-k=jump]').classList.add('aan');
      return;
    }
    if (k && PAD[k]) {
      const v = { soort: 'pad', knop: null };
      this.vingers.set(e.pointerId, v);
      this._zetPad(v, k);
      return;
    }
    this.vingers.set(e.pointerId, { soort: 'kijk', x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now() });
  }

  _move(e) {
    const v = this.vingers.get(e.pointerId);
    if (!v) return;
    if (v.soort === 'kijk') {
      this.cb.look(e.clientX - v.x, e.clientY - v.y);
      v.x = e.clientX; v.y = e.clientY;
    } else if (v.soort === 'pad') {
      // Schuiven over het kruis wisselt van richting, zoals in Bedrock. Van het kruis af = loslaten.
      const k = this._knop(e.clientX, e.clientY);
      this._zetPad(v, PAD[k] ? k : null);
    }
  }

  _up(e) {
    const v = this.vingers.get(e.pointerId);
    if (!v) return;
    this.vingers.delete(e.pointerId);
    if (v.soort === 'pad') this._zetPad(v, null);
    if (v.soort === 'spring' && ![...this.vingers.values()].some(w => w.soort === 'spring')) {
      this.keys.delete('Space');
      this.el.querySelector('[data-k=jump]').classList.remove('aan');
    }
    if (v.soort === 'kijk' && performance.now() - v.t < 250 && Math.hypot(e.clientX - v.sx, e.clientY - v.sy) < 12) this.cb.tik();
  }

  // Eén vinger op het kruis: oude knop los, nieuwe in. Twee keer snel vooruit = sprinten (tot je vooruit loslaat).
  _zetPad(v, k) {
    if (v.knop === k) return;
    if (v.knop) {
      for (const c of PAD[v.knop]) this.keys.delete(c);
      this.el.querySelector(`[data-k=${v.knop}]`).classList.remove('aan');
    }
    const wasVooruit = v.knop === 'up' || v.knop === 'ul' || v.knop === 'ur';
    v.knop = k;
    const vooruit = k === 'up' || k === 'ul' || k === 'ur';
    if (k) {
      for (const c of PAD[k]) this.keys.add(c);
      this.el.querySelector(`[data-k=${k}]`).classList.add('aan');
    }
    if (vooruit && !wasVooruit) {
      const t = performance.now();
      if (t - this.lastUp < 300) this.cb.sprint(true);
      this.lastUp = t;
    }
    if (!vooruit) this.cb.sprint(false);
    this.pad.classList.toggle('vooruit', vooruit);
  }
}
