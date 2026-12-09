// Eigen muiscursor voor menu's tijdens het spel. De pointer lock blijft aan: zo verschijnt na het sluiten van een menu
// niet het scherm "Klik om te spelen", en hoeft er niet opnieuw geklikt te worden.
//
//   const muis = new ZachteMuis();
//   muis.aan();    // cursor in het midden van het scherm; muisbewegingen (movementX/Y) verplaatsen hem
//   muis.uit();
//   muis.actief    // true zolang hij aan staat (dan de camera niet draaien)
//
// - Klikken: een echte 'click' (bubbelt, met clientX/Y) op het element onder de cursor, dus onclick en
//   "klik op de achtergrond sluit" werken gewoon.
// - :hover werkt niet zonder echte muis: het element onder de cursor (en zijn ouders) krijgt de klasse zm-hover;
//   de CSS hieronder doet hetzelfde als de :hover-regels van stijl B.
// - Scrollwiel: scrolt het dichtstbijzijnde scrollbare element onder de cursor.

const CSS = `
#zm-cursor { position: fixed; left: 0; top: 0; z-index: 1000; width: 20px; height: 28px; pointer-events: none;
  background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 17'%3E%3Cpath d='M1 1v13l3.2-3 2.2 5 2-.9-2.2-4.9H10z' fill='%23fff' stroke='%23000' stroke-width='1.2' stroke-linejoin='round'/%3E%3C/svg%3E") no-repeat 0 0 / 100% 100%;
  filter: drop-shadow(0 1px 1px rgba(0,0,0,.5)); }
#zm-cursor[hidden] { display: none; }
.ds-knop.zm-hover { filter: brightness(1.12); }
.rm-item.zm-hover { background: rgba(255,255,255,.12); }
.ds-tegel.zm-hover { transform: translateY(-.2em) scale(1.03); filter: brightness(1.1); z-index: 1; }
.ds-slot.zm-hover { transform: translateY(-.15em); }
`;

export class ZachteMuis {
  constructor() {
    if (!document.getElementById('zm-css')) {
      const st = document.createElement('style'); st.id = 'zm-css'; st.textContent = CSS; document.head.appendChild(st);
    }
    this.el = document.createElement('div'); this.el.id = 'zm-cursor'; this.el.hidden = true;
    document.body.appendChild(this.el);
    this.actief = false;
    this.x = 0; this.y = 0;
    this.hover = [];
    this._beweeg = e => {
      if (!this.actief) return;
      this.x = Math.max(0, Math.min(innerWidth - 1, this.x + e.movementX));
      this.y = Math.max(0, Math.min(innerHeight - 1, this.y + e.movementY));
      this._teken();
    };
    this._klik = e => {
      if (!this.actief || e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      const doel = this._onder();
      if (!doel) return;
      if (doel.focus && doel.matches('button, [tabindex], input, select')) doel.focus({ preventScroll: true });
      doel.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window, clientX: this.x, clientY: this.y, button: 0 }));
    };
    this._wiel = e => {
      if (!this.actief) return;
      for (let n = this._onder(); n && n !== document.body; n = n.parentElement) {
        const s = getComputedStyle(n);
        if (/(auto|scroll)/.test(s.overflowY) && n.scrollHeight > n.clientHeight) { n.scrollTop += e.deltaY; break; }
      }
    };
    // Capture: vóór de handlers van de pagina (die tellen anders een klik in het spel).
    document.addEventListener('mousemove', this._beweeg, true);
    document.addEventListener('mousedown', this._klik, true);
    document.addEventListener('wheel', this._wiel, { capture: true, passive: true });
  }

  aan() {
    if (this.actief) return;
    this.actief = true;
    this.x = innerWidth / 2; this.y = innerHeight / 2;
    this.el.hidden = false;
    this._teken();
  }

  uit() {
    if (!this.actief) return;
    this.actief = false;
    this.el.hidden = true;
    this._zetHover(null);
  }

  _onder() { return document.elementFromPoint(this.x, this.y); }

  _teken() {
    this.el.style.transform = `translate(${this.x}px, ${this.y}px)`;
    this._zetHover(this._onder());
  }

  _zetHover(doel) {
    const nieuw = [];
    for (let n = doel; n && n !== document.body; n = n.parentElement) nieuw.push(n);
    for (const n of this.hover) if (!nieuw.includes(n)) n.classList.remove('zm-hover');
    for (const n of nieuw) n.classList.add('zm-hover');
    this.hover = nieuw;
  }
}
