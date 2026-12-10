// Rampenmenu (toets M): per ramp aan/uit zetten, gegroepeerd in primaire en secundaire rampen.
// Vervangt de debugtoetsen 1..9. Werkt met een willekeurig aantal rampen (leest rampen.defs).
//
//   const menu = new RampenMenu({ rampen, onOpen, onClose });   // parent = document.body
//   menu.toggle() / open() / close() / verversen() / menu.isOpen
//
// - open() roept eerst onOpen aan. Geeft onOpen true terug, dan neemt de pagina de muis over (eigen cursor, js/muis.js)
//   en blijft de pointer lock aan; anders laat open() de pointer lock los zodat je met de gewone muis kunt klikken.
//   onOpen/onClose zijn voor de hoofdsessie (speler bevriezen, input blokkeren).
// - Het menu hangt zich zelf aan rampen.onChange (de bestaande callback blijft werken) en ververst zichzelf.
// - De M-toets zelf wordt NIET hier afgehandeld (anders dubbel met de hoofdsessie); Escape en pijltjes wel (alleen
//   zolang het menu open is). Klik op de donkere achtergrond of op Sluiten sluit ook.
// - Uiterlijk: stijl B uit js/stijl.js (paneel, lijstregels met schakelaar, knoppen).

import * as ds from './stijl.js';

// Stijl B (js/stijl.js): paneel, lijstregels met schakelaar en knoppen. Hier alleen de indeling van het menu zelf.
const CSS = `
.rm-overlay { position: fixed; inset: 0; z-index: 30; display: grid; place-items: center; background: rgba(5, 8, 12, .55); }
.rm-overlay[hidden] { display: none; }
.rm-overlay .ds-paneel { width: min(46em, calc(100vw - 1.5em)); max-height: calc(100vh - 1.5em); display: flex; flex-direction: column; }
.rm-sub { margin: 0 0 .5em; font-size: .86em; opacity: .65; font-weight: 500; }
.rm-body { flex: 1; overflow-y: auto; min-height: 0; padding-right: .2em; scrollbar-width: thin; }
.rm-groep { margin: .8em 0 .4em; font-size: .78em; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; opacity: .65; }
.rm-groep:first-child { margin-top: 0; }
.rm-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(17em, 1fr)); gap: .4em; }
.rm-item { width: 100%; text-align: left; font: inherit; color: inherit; text-shadow: inherit; cursor: pointer; border: 1px solid rgba(255,255,255,.08);
  min-height: 3.2em; transition: background var(--t), border-color var(--t); touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
.rm-item:hover { background: rgba(255,255,255,.12); }
.rm-item:focus-visible { outline: .2em solid #fff; outline-offset: .1em; }
.rm-item.aan { background: color-mix(in srgb, var(--accent) 18%, transparent); border-color: color-mix(in srgb, var(--accent) 65%, transparent); }
.rm-t { flex: 1; min-width: 0; }
.rm-n { display: block; font-weight: 700; }
.rm-item .rm-x { display: block; font-size: .8em; opacity: .65; font-weight: 500; }
.rm-item .ds-schakelaar { pointer-events: none; }
.rm-foot { display: flex; align-items: center; justify-content: space-between; gap: 1em; width: 100%; }
.rm-foot .rm-count { font-size: .86em; opacity: .7; }
.rm-foot .rm-knoppen { display: flex; gap: .5em; }
.rm-foot .ds-knop { min-height: 2.4em; padding: .3em 1em; }
`;

const GROEPEN = [['primair', 'Primaire rampen'], ['secundair', 'Secundaire rampen']];

export class RampenMenu {
  constructor({ rampen, parent = document.body, onOpen = () => {}, onClose = () => {} }) {
    this.rampen = rampen;
    this.onOpen = onOpen;
    this.onClose = onClose;
    this._open = false;

    ds.zorgCss();
    if (!document.getElementById('rampenmenu-css')) {
      const st = document.createElement('style');
      st.id = 'rampenmenu-css';
      st.textContent = CSS;
      document.head.appendChild(st);
    }
    this.el = document.createElement('div');
    this.el.className = 'rm-overlay';
    this.el.dataset.thema = 'b';
    this.el.id = 'rampenmenu';
    this.el.hidden = true;
    this.count = document.createElement('span'); this.count.className = 'rm-count';
    const sub = this.sub = document.createElement('p'); sub.className = 'rm-sub'; sub.textContent = 'Klik op een ramp om hem aan of uit te zetten. M of Esc sluit het menu.';
    this.alleenUit = ds.knop({ tekst: 'Alles uit', soort: 'secundair', onKlik: () => { for (const id of [...this.rampen.active.keys()]) this.rampen.stop(id); this.verversen(); } });
    this.sluitKnop = ds.knop({ tekst: 'Sluiten', soort: 'secundair', onKlik: () => this.close() });
    const voet = document.createElement('div'); voet.className = 'rm-foot';
    const kn = document.createElement('span'); kn.className = 'rm-knoppen'; kn.append(this.alleenUit, this.sluitKnop);
    voet.append(this.count, kn);
    this.paneel = ds.paneel({ titel: 'Rampen', kleur: 'cyaan', onSluit: () => this.close(), inhoud: [sub], voet: [voet] });
    this.body = this.paneel.body; this.body.classList.add('rm-body');
    this.el.appendChild(this.paneel.el);
    parent.appendChild(this.el);
    this.el.addEventListener('click', e => { if (e.target === this.el) this.close(); });
    this._key = e => this._toets(e);

    // Bestaande onChange-callback behouden, en daarna het menu verversen.
    const oud = rampen.onChange;
    rampen.onChange = (...a) => { const r = oud?.apply(rampen, a); this.verversen(); return r; };
    this._bouw();
  }

  get isOpen() { return this._open; }

  open() {
    if (this._open) return;
    this._open = true;
    this.verversen();
    this.el.hidden = false;
    addEventListener('keydown', this._key, true);
    if (!this.onOpen() && document.pointerLockElement) document.exitPointerLock();
  }

  close() {
    if (!this._open) return;
    this._open = false;
    this.el.hidden = true;
    removeEventListener('keydown', this._key, true);
    document.activeElement?.blur?.();
    this.onClose();
  }

  toggle() { this._open ? this.close() : this.open(); }

  // Bouwt de lijst opnieuw (aantal of volgorde van rampen kan veranderd zijn) en zet de aan/uit-standen.
  verversen() {
    const defs = this.rampen.defs;
    const sleutel = defs.map(d => d.id).join(',');
    if (sleutel !== this._sleutel) this._bouw();
    for (const b of this.body.querySelectorAll('.rm-item')) {
      const aan = this.rampen.isActive(b.dataset.id);
      if (b.classList.contains('aan') === aan) continue;
      b.classList.toggle('aan', aan);
      b.setAttribute('aria-pressed', aan);
      b.lastChild.setAttribute('aria-checked', aan);
    }
    const tekst = this.rampen.active.size + ' van ' + defs.length + ' actief';
    if (this.count.textContent !== tekst) this.count.textContent = tekst;
  }

  _bouw() {
    const defs = this.rampen.defs;
    this._sleutel = defs.map(d => d.id).join(',');
    this.body.textContent = '';
    this.body.appendChild(this.sub);
    const bekend = GROEPEN.map(g => g[0]);
    for (const [soort, titel] of GROEPEN) {
      // Rampen zonder (bekende) soort horen bij primair.
      const lijst = defs.filter(d => (bekend.includes(d.soort) ? d.soort : 'primair') === soort);
      if (!lijst.length) continue;
      const h = document.createElement('div'); h.className = 'rm-groep'; h.textContent = titel;
      const grid = document.createElement('div'); grid.className = 'rm-grid';
      for (const d of lijst) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'ds-lijstregel rm-item'; b.dataset.id = d.id;
        b.setAttribute('aria-pressed', 'false');
        const t = document.createElement('span'); t.className = 'rm-t';
        const n = document.createElement('span'); n.className = 'rm-n'; n.textContent = d.naam;
        n.style.color = ds.KLEUREN[d.kleur] || d.kleur || ds.KLEUREN.geel;
        const x = document.createElement('span'); x.className = 'rm-x';
        // Online zonder server-deel: kan nog niet (de wereld moet overal gelijk blijven).
        x.textContent = (d.tekst || '') + (this.rampen.alleenLokaal?.(d) ? ' (nog niet online)' : '');
        t.append(n, x);
        const sw = document.createElement('span'); sw.className = 'ds-schakelaar'; sw.setAttribute('aria-checked', 'false');
        b.append(t, sw);
        b.onclick = () => { this.rampen.toggle(d.id); this.verversen(); };
        grid.appendChild(b);
      }
      this.body.append(h, grid);
    }
  }

  // Escape sluit; pijltjes verplaatsen de focus (Enter/spatie schakelt de gefocuste ramp).
  _toets(e) {
    if (e.code === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close(); return; }
    const pijl = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.code];
    if (!pijl) return;
    e.preventDefault();
    const lijst = [...this.el.querySelectorAll('button')];
    const i = lijst.indexOf(document.activeElement);
    lijst[(i + pijl + lijst.length) % lijst.length].focus();
  }
}
