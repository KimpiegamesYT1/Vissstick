// Rampenmenu (toets M): per ramp aan/uit zetten, gegroepeerd in primaire en secundaire rampen.
// Vervangt de debugtoetsen 1..9. Werkt met een willekeurig aantal rampen (leest rampen.defs).
//
//   const menu = new RampenMenu({ rampen, onOpen, onClose });   // parent = document.body
//   menu.toggle() / open() / close() / verversen() / menu.isOpen
//
// - open() laat de pointer lock los (document.exitPointerLock), zodat je kunt klikken. onOpen/onClose zijn voor
//   de hoofdsessie (speler bevriezen, input blokkeren).
// - Het menu hangt zich zelf aan rampen.onChange (de bestaande callback blijft werken) en ververst zichzelf.
// - De M-toets zelf wordt NIET hier afgehandeld (anders dubbel met de hoofdsessie); Escape en pijltjes wel (alleen
//   zolang het menu open is). Klik op de donkere achtergrond of op Sluiten sluit ook.
// - Kleuren: dezelfde namen als de HUD (js/hud.js, COLORS).

const KLEUREN = {
  wit: '#f4f6f8', grijs: '#9aa7b4', rood: '#ff5a4e', oranje: '#ffa53a', geel: '#ffd84a',
  groen: '#6fe08a', blauw: '#5ab4ff', paars: '#c48bff', cyaan: '#4fe3e0',
};

const CSS = `
.rm-overlay { position: fixed; inset: 0; z-index: 30; display: grid; place-items: center; background: rgba(5, 8, 12, .55);
  font-family: system-ui, 'Segoe UI', sans-serif; }
.rm-overlay[hidden] { display: none; }
.rm-panel { width: min(680px, calc(100vw - 32px)); max-height: calc(100vh - 32px); display: flex; flex-direction: column;
  padding: 16px 18px; border-radius: 10px; background: rgba(10, 16, 24, .92); color: #e8eef4; font-size: 14px; line-height: 1.4;
  box-shadow: 0 8px 40px rgba(0, 0, 0, .5); }
.rm-panel h2 { margin: 0 0 2px; font-size: 17px; color: #fff; }
.rm-panel .rm-sub { margin: 0 0 8px; font-size: 12px; color: #9fb0c0; }
.rm-body { overflow-y: auto; min-height: 0; padding-right: 2px; }
.rm-panel h3 { margin: 12px 0 6px; font-size: 11px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; color: #9fb0c0; }
.rm-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 6px; }
.rm-item { display: flex; align-items: center; gap: 10px; width: 100%; text-align: left; font: inherit; color: inherit; cursor: pointer;
  padding: 7px 10px; border-radius: 7px; border: 1px solid rgba(255,255,255,.14); background: rgba(255,255,255,.06); }
.rm-item:hover { background: rgba(255,255,255,.13); }
.rm-item:focus-visible { outline: 2px solid #6aa5ee; outline-offset: 1px; }
.rm-item.aan { background: rgba(61,127,209,.22); border-color: #6aa5ee; }
.rm-item .rm-t { flex: 1; min-width: 0; }
.rm-item .rm-n { display: block; font-weight: 800; }
.rm-item .rm-x { display: block; font-size: 12px; color: #9fb0c0; }
.rm-switch { flex: none; position: relative; width: 34px; height: 18px; border-radius: 9px; background: rgba(255,255,255,.18);
  box-shadow: inset 0 1px 2px rgba(0,0,0,.5); transition: background .12s; }
.rm-switch::after { content: ''; position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 7px; background: #cfd8e1; transition: transform .12s; }
.rm-item.aan .rm-switch { background: #3d7fd1; }
.rm-item.aan .rm-switch::after { transform: translateX(16px); background: #fff; }
.rm-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 12px; }
.rm-foot .rm-count { font-size: 12px; color: #9fb0c0; }
.rm-foot button { font: inherit; color: inherit; cursor: pointer; border: 1px solid rgba(255,255,255,.22); border-radius: 7px;
  background: rgba(255,255,255,.08); padding: 5px 12px; margin-left: 6px; }
.rm-foot button:hover { background: rgba(255,255,255,.16); }
.rm-foot button:focus-visible { outline: 2px solid #6aa5ee; outline-offset: 1px; }
`;

const GROEPEN = [['primair', 'Primaire rampen'], ['secundair', 'Secundaire rampen']];

export class RampenMenu {
  constructor({ rampen, parent = document.body, onOpen = () => {}, onClose = () => {} }) {
    this.rampen = rampen;
    this.onOpen = onOpen;
    this.onClose = onClose;
    this._open = false;

    if (!document.getElementById('rampenmenu-css')) {
      const st = document.createElement('style');
      st.id = 'rampenmenu-css';
      st.textContent = CSS;
      document.head.appendChild(st);
    }
    this.el = document.createElement('div');
    this.el.className = 'rm-overlay';
    this.el.id = 'rampenmenu';
    this.el.hidden = true;
    this.el.innerHTML = `<div class="rm-panel" role="dialog" aria-label="Rampen">
      <h2>Rampen</h2><p class="rm-sub">Klik op een ramp om hem aan of uit te zetten. M of Esc sluit het menu.</p>
      <div class="rm-body"></div>
      <div class="rm-foot"><span class="rm-count"></span><span><button type="button" data-alles-uit>Alles uit</button><button type="button" data-sluit>Sluiten</button></span></div>
    </div>`;
    parent.appendChild(this.el);
    this.body = this.el.querySelector('.rm-body');
    this.count = this.el.querySelector('.rm-count');
    this.el.addEventListener('click', e => { if (e.target === this.el) this.close(); });
    this.el.querySelector('[data-sluit]').onclick = () => this.close();
    this.el.querySelector('[data-alles-uit]').onclick = () => { this.rampen.stopAll(); this.verversen(); };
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
    if (document.pointerLockElement) document.exitPointerLock();
    addEventListener('keydown', this._key, true);
    this.onOpen();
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
      b.classList.toggle('aan', aan);
      b.setAttribute('aria-pressed', aan);
    }
    this.count.textContent = this.rampen.active.size + ' van ' + defs.length + ' actief';
  }

  _bouw() {
    const defs = this.rampen.defs;
    this._sleutel = defs.map(d => d.id).join(',');
    this.body.textContent = '';
    const bekend = GROEPEN.map(g => g[0]);
    for (const [soort, titel] of GROEPEN) {
      // Rampen zonder (bekende) soort horen bij primair.
      const lijst = defs.filter(d => (bekend.includes(d.soort) ? d.soort : 'primair') === soort);
      if (!lijst.length) continue;
      const h = document.createElement('h3'); h.textContent = titel;
      const grid = document.createElement('div'); grid.className = 'rm-grid';
      for (const d of lijst) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'rm-item'; b.dataset.id = d.id;
        const t = document.createElement('span'); t.className = 'rm-t';
        const n = document.createElement('span'); n.className = 'rm-n'; n.textContent = d.naam;
        n.style.color = KLEUREN[d.kleur] || d.kleur || KLEUREN.geel;
        const x = document.createElement('span'); x.className = 'rm-x'; x.textContent = d.tekst || '';
        t.append(n, x);
        const sw = document.createElement('span'); sw.className = 'rm-switch';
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
