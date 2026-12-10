// Een nep-DOM voor Node, net genoeg om de browser-delen van Disasters te laden en te laten tikken (Hud, canvas-texturen
// van Wezens/Effecten, de stijl van Withers). Alles wat niet bekend is, doet niets (een leeg functie-object).
function leeg() {
  const f = () => undefined;
  return new Proxy(f, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : leeg()), apply: () => undefined, set: () => true });
}

class NepEl {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = []; this.style = new Proxy({ setProperty() {}, removeProperty() {}, getPropertyValue: () => '' }, { get: (t, k) => t[k] ?? '', set: (t, k, v) => { t[k] = v; return true; } });
    this.dataset = {}; this.hidden = false; this.textContent = ''; this.innerHTML = ''; this.className = ''; this.id = '';
    this.classList = { add() {}, remove() {}, toggle() {}, contains: () => false };
    this.width = 0; this.height = 0; this.offsetWidth = 0; this.offsetHeight = 0; this.parentNode = null;
  }
  get firstChild() { return this.children[0] ?? null; }
  get lastChild() { return this.children.at(-1) ?? null; }
  appendChild(c) { this.children.push(c); c.parentNode = this; return c; }
  append(...c) { for (const x of c) this.appendChild(x); }
  replaceChildren(...c) { this.children = []; this.append(...c); }
  remove() { const p = this.parentNode; if (p) p.children = p.children.filter(c => c !== this); }
  removeChild(c) { this.children = this.children.filter(x => x !== c); }
  setAttribute(k, v) { this[k] = v; }
  addEventListener() {} removeEventListener() {}
  getBoundingClientRect() { return { x: 0, y: 0, width: 0, height: 0, left: 0, top: 0, right: 0, bottom: 0 }; }
  querySelector() { return null; } querySelectorAll() { return []; }
  getContext() { return nepCanvasContext(this); }
}

function nepCanvasContext(cv) {
  const maakData = (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(Math.max(0, w * h * 4)) });
  const eigen = {
    canvas: cv,
    createImageData: (w, h) => maakData(w, h),
    getImageData: (x, y, w, h) => maakData(w, h),
    measureText: () => ({ width: 0 }),
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
  };
  return new Proxy(eigen, { get: (t, k) => (k in t ? t[k] : () => undefined), set: (t, k, v) => { t[k] = v; return true; } });
}

// Zet document/window/navigator op globalThis (alleen wat nog niet bestaat).
export function zetNepDom() {
  const head = new NepEl('head'), body = new NepEl('body');
  const doc = {
    head, body, documentElement: new NepEl('html'),
    createElement: tag => new NepEl(tag),
    createElementNS: (ns, tag) => new NepEl(tag),
    getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
    addEventListener() {}, removeEventListener() {},
  };
  globalThis.document = doc;
  globalThis.window ??= globalThis;
  globalThis.requestAnimationFrame ??= f => setTimeout(f, 16);
  globalThis.self ??= globalThis;
  globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.Image ??= class { set src(v) {} addEventListener() {} };
  globalThis.HTMLElement ??= NepEl;
  globalThis.ImageData ??= class { constructor(data, w, h) { this.data = data; this.width = w; this.height = h ?? data.length / 4 / w; } };
  return doc;
}
export { NepEl, leeg };
