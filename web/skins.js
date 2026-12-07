/**
 * Skins: art boven de profielfoto (te koop in de shop, zie modules/skins.js).
 *
 * Eén centrale plek voor de art, zodat een skin er overal hetzelfde uitziet:
 *   VSkin.wrap(el, skin)              zet de art om een foto-element (img of letter-rondje); zonder skin komt el zelf terug
 *   VSkin.art(skin)                   alleen de SVG (voor voorbeelden in de shop)
 *   VSkin.draw(ctx, skin, x, y, size) tekent de skin op een canvas (x/y = linksboven van de foto)
 *
 * Geen CSS-filters (drop-shadow e.d.): die moeten bij elke animatieframe opnieuw berekend worden en drukken de fps.
 * Gloed en schaduw zijn gewone vormen in de SVG.
 *
 * Alle art is getekend in de maat van de foto: de foto is het vierkant 0..100 x 0..100 (cirkel in het midden).
 * Het tekenvlak loopt van -30..130 x -70..90, dus art mag tot 70% van de fotohoogte boven de foto uitsteken
 * en schaalt vanzelf mee van een 26px-rondje tot een 96px-podiumfoto.
 */
(() => {
  'use strict';

  const VIEW = '-30 -70 160 160';
  let uid = 0;

  // Elk exemplaar krijgt eigen id's, anders breken verlopen en clips als een ander exemplaar verdwijnt
  const SKINS = {
    feest(id) {
      return `
        <defs>
          <clipPath id="${id}c"><path d="M-22 0 L0 -58 L22 0 Z"/></clipPath>
        </defs>
        <g class="vsk-fx">
          <g transform="rotate(-25 16 -26)"><rect class="vsk-twinkle" x="14" y="-30" width="5" height="9" rx="1.5" fill="#3fd0c9"/></g>
          <g transform="rotate(30 104 -16)"><rect class="vsk-twinkle vsk-d2" x="102" y="-20" width="5" height="9" rx="1.5" fill="#ffd23f"/></g>
          <circle class="vsk-twinkle vsk-d3" cx="30" cy="-48" r="3" fill="#b266ff"/>
          <g transform="rotate(60 98 -48)"><rect class="vsk-twinkle vsk-d4" x="96" y="-52" width="4" height="8" rx="1.5" fill="#ff4f8b"/></g>
        </g>
        <g transform="translate(62 10) rotate(18)">
          <path d="M-22 0 L0 -58 L22 0 Z" fill="#ff4f8b"/>
          <g clip-path="url(#${id}c)">
            <path d="M-30 -10 L30 -34 L30 -24 L-30 0 Z M-30 -34 L30 -58 L30 -48 L-30 -24 Z" fill="#ffd23f"/>
            <circle cx="-6" cy="-14" r="3" fill="#3fd0c9"/><circle cx="8" cy="-30" r="2.6" fill="#3fd0c9"/><circle cx="-2" cy="-44" r="2" fill="#fff"/>
            <path d="M0 -58 L22 0 L8 0 Z" fill="#000" opacity=".14"/>
          </g>
          <path d="M-22 0 L0 -58 L22 0 Z" fill="none" stroke="#3a0f22" stroke-width="2.4" stroke-linejoin="round" opacity=".55"/>
          <g fill="#fff" stroke="#3a0f22" stroke-opacity=".35" stroke-width="1.4">
            <circle cx="-20" cy="1" r="5"/><circle cx="-11" cy="3" r="5.4"/><circle cx="0" cy="3.6" r="5.6"/><circle cx="11" cy="3" r="5.4"/><circle cx="20" cy="1" r="5"/>
          </g>
          <circle cx="0" cy="-60" r="7.5" fill="#ffd23f" stroke="#3a0f22" stroke-opacity=".45" stroke-width="2"/>
          <circle cx="-2.4" cy="-62.4" r="2.4" fill="#fff" opacity=".8"/>
        </g>`;
    },

    visser(id) {
      return `
        <defs>
          <linearGradient id="${id}h" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#d9c58a"/><stop offset="1" stop-color="#a08a4c"/>
          </linearGradient>
          <linearGradient id="${id}b" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#c7b373"/><stop offset="1" stop-color="#8d7840"/>
          </linearGradient>
        </defs>
        <g transform="translate(0 5)">
        <path d="M-6 18 Q50 -2 106 18 Q110 27 100 29 Q50 13 0 29 Q-10 27 -6 18 Z" fill="url(#${id}b)" stroke="#3b3018" stroke-opacity=".55" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M14 14 Q12 -30 50 -34 Q88 -30 86 14 Q50 6 14 14 Z" fill="url(#${id}h)" stroke="#3b3018" stroke-opacity=".55" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M26 -20 Q36 -30 50 -31" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="2.4" stroke-linecap="round"/>
        <path d="M13.6 2 Q50 -7 86.4 2 L86.6 11 Q50 3 13.4 11 Z" fill="#2f6b4a"/>
        <g stroke="#3b3018" stroke-opacity=".45" stroke-width="1.2" stroke-dasharray="2.5 2.5" fill="none">
          <path d="M8 22 Q50 7 92 22"/>
        </g>
        <g transform="translate(25 0) rotate(-35)">
          <path d="M0 0 Q-4 -18 0 -30 Q6 -18 0 0 Z" fill="#e0513f"/>
          <path d="M0 0 Q3 -14 8 -24 Q7 -12 0 0 Z" fill="#ffd23f"/>
          <path d="M0 -2 L0 6 Q0 10 4 9" fill="none" stroke="#c9ced6" stroke-width="1.8" stroke-linecap="round"/>
        </g>
        <g transform="translate(60 -12)"><g class="vsk-wiggle">
          <path d="M14 0 L22 -7 L22 7 Z" fill="#2fb6c9" stroke="#123f47" stroke-opacity=".5" stroke-width="1.4" stroke-linejoin="round"/>
          <ellipse cx="2" cy="0" rx="14" ry="8.5" fill="#3fd0c9" stroke="#123f47" stroke-opacity=".5" stroke-width="1.6"/>
          <path d="M-2 -7 Q2 0 -2 7" fill="none" stroke="#123f47" stroke-opacity=".4" stroke-width="1.4"/>
          <circle cx="-6" cy="-2" r="2.2" fill="#0e2a30"/><circle cx="-6.6" cy="-2.6" r=".8" fill="#fff"/>
          <path d="M4 -3 Q8 0 4 3 M9 -3 Q13 0 9 3" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="1.2"/>
        </g></g>
        </g>`;
    },

    duivel(id) {
      const shape = '<path d="M19 22 C8 10 2 -8 8 -30 C15 -15 28 -2 43 9 Q31 13 19 22 Z"/>';
      const horn = `
        <path d="M19 22 C8 10 2 -8 8 -30 C15 -15 28 -2 43 9 Q31 13 19 22 Z" fill="url(#${id}g)" stroke="#3a0008" stroke-opacity=".6" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M12 -4 C9 -12 8 -19 9 -24" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="2.6" stroke-linecap="round"/>
        <path d="M17 13 Q26 7 35 9 M12 4 Q19 -1 27 1" fill="none" stroke="#3a0008" stroke-opacity=".3" stroke-width="1.6" stroke-linecap="round"/>`;
      return `
        <defs>
          <linearGradient id="${id}g" x1="0" y1="1" x2=".3" y2="0">
            <stop offset="0" stop-color="#c0182a"/><stop offset=".5" stop-color="#ee3344"/><stop offset="1" stop-color="#ff7a6b"/>
          </linearGradient>
        </defs>
        <g class="vsk-glow" fill="none" stroke="#ff3b2f" stroke-linejoin="round">
          <g stroke-width="7" stroke-opacity=".22">${shape}<g transform="matrix(-1 0 0 1 100 0)">${shape}</g></g>
          <g stroke-width="3.5" stroke-opacity=".35">${shape}<g transform="matrix(-1 0 0 1 100 0)">${shape}</g></g>
        </g>
        <g>${horn}</g>
        <g transform="matrix(-1 0 0 1 100 0)">${horn}</g>
        <g class="vsk-fx">
          <circle class="vsk-ember" cx="6" cy="-38" r="2" fill="#ff9a3c"/>
          <circle class="vsk-ember vsk-d2" cx="94" cy="-34" r="1.6" fill="#ffd23f"/>
        </g>`;
    },

    aureool(id) {
      return `
        <defs>
          <linearGradient id="${id}g" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stop-color="#c98a12"/><stop offset=".35" stop-color="#ffe27a"/><stop offset=".6" stop-color="#fff6c8"/><stop offset="1" stop-color="#d79a1c"/>
          </linearGradient>
        </defs>
        <g class="vsk-bob">
          <ellipse cx="50" cy="-18" rx="36" ry="10" fill="none" stroke="#ffe27a" stroke-opacity=".14" stroke-width="18"/>
          <ellipse cx="50" cy="-18" rx="36" ry="10" fill="none" stroke="#fff2b0" stroke-opacity=".35" stroke-width="12"/>
          <ellipse cx="50" cy="-18" rx="36" ry="10" fill="none" stroke="url(#${id}g)" stroke-width="6.5"/>
          <ellipse cx="50" cy="-19.4" rx="34" ry="8.4" fill="none" stroke="#fffbe6" stroke-opacity=".85" stroke-width="1.6"/>
        </g>
        <g class="vsk-fx" fill="#fff6c8">
          <path class="vsk-twinkle" d="M6 -34 l2 -6 l2 6 l6 2 l-6 2 l-2 6 l-2 -6 l-6 -2 Z"/>
          <path class="vsk-twinkle vsk-d3" d="M94 -44 l1.6 -4.6 l1.6 4.6 l4.6 1.6 l-4.6 1.6 l-1.6 4.6 l-1.6 -4.6 l-4.6 -1.6 Z"/>
          <path class="vsk-twinkle vsk-d2" d="M86 -2 l1.2 -3.4 l1.2 3.4 l3.4 1.2 l-3.4 1.2 l-1.2 3.4 l-1.2 -3.4 l-3.4 -1.2 Z"/>
        </g>`;
    },

    kroon(id) {
      const shape = 'M17 14 L11 -28 L31 -10 L50 -40 L69 -10 L89 -28 L83 14 Q50 6 17 14 Z';
      return `
        <defs>
          <linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#fff0a8"/><stop offset=".45" stop-color="#ffc83d"/><stop offset="1" stop-color="#c9820f"/>
          </linearGradient>
          <clipPath id="${id}c"><path d="${shape}"/></clipPath>
        </defs>
        <g transform="rotate(-8 50 10)">
          <path d="${shape}" fill="url(#${id}g)" stroke="#5a3605" stroke-opacity=".7" stroke-width="2.4" stroke-linejoin="round"/>
          <g clip-path="url(#${id}c)">
            <path d="M14 2 Q50 -6 86 2 L86 16 Q50 8 14 16 Z" fill="#e3a21f"/>
            <path d="M14 2 Q50 -6 86 2" fill="none" stroke="#fff3b8" stroke-opacity=".8" stroke-width="1.6"/>
            <path d="M50 -40 L69 -10 L60 -10 Z M11 -28 L31 -10 L24 -8 Z" fill="#fff" opacity=".25"/>
            <rect class="vsk-shine" x="-20" y="-50" width="14" height="80" fill="#fff" opacity=".55" transform="skewX(-20)"/>
          </g>
          <ellipse cx="50" cy="5" rx="7" ry="5.4" fill="#e0283a" stroke="#5a0010" stroke-opacity=".6" stroke-width="1.4"/>
          <ellipse cx="31" cy="7" rx="4.6" ry="4" fill="#4d8dff" stroke="#0f2d66" stroke-opacity=".6" stroke-width="1.2"/>
          <ellipse cx="69" cy="7" rx="4.6" ry="4" fill="#3fd07b" stroke="#0d4a2a" stroke-opacity=".6" stroke-width="1.2"/>
          <circle cx="48" cy="3.4" r="1.8" fill="#fff" opacity=".8"/>
          <g stroke="#5a3605" stroke-opacity=".7" stroke-width="1.6">
            <circle cx="11" cy="-29" r="4.8" fill="#ffe27a"/><circle cx="50" cy="-42" r="5.4" fill="#ffe27a"/><circle cx="89" cy="-29" r="4.8" fill="#ffe27a"/>
          </g>
          <circle cx="48.6" cy="-43.6" r="1.6" fill="#fff"/>
        </g>
        <g class="vsk-fx" fill="#fff6c8">
          <path class="vsk-twinkle" d="M100 -48 l1.6 -4.6 l1.6 4.6 l4.6 1.6 l-4.6 1.6 l-1.6 4.6 l-1.6 -4.6 l-4.6 -1.6 Z"/>
          <path class="vsk-twinkle vsk-d3" d="M-2 -6 l1.2 -3.4 l1.2 3.4 l3.4 1.2 l-3.4 1.2 l-1.2 3.4 l-1.2 -3.4 l-3.4 -1.2 Z"/>
        </g>`;
    }
  };

  const CSS = `
    .vsk { position: relative; display: inline-flex; flex: none; vertical-align: middle; }
    .vsk > .vsk-art { position: absolute; left: -30%; top: -70%; width: 160%; height: 160%; overflow: visible; pointer-events: none; z-index: 2; }
    .vsk-glow, .vsk-bob, .vsk-twinkle, .vsk-ember, .vsk-wiggle { transform-box: fill-box; transform-origin: center; }
    .vsk.vsk-small .vsk-fx, .vsk.vsk-small .vsk-shine { display: none; }
    .vsk.vsk-small .vsk-art * { animation: none; } /* klein en vaak met meerdere tegelijk: stil laten staan scheelt veel tekenwerk */
    .vsk-glow { animation: vsk-glow 2.6s ease-in-out infinite; }
    .vsk-bob { animation: vsk-bob 3s ease-in-out infinite; }
    .vsk-twinkle { animation: vsk-twinkle 2.4s ease-in-out infinite; }
    .vsk-ember { animation: vsk-ember 2.2s ease-in infinite; }
    .vsk-wiggle { animation: vsk-wiggle 2.8s ease-in-out infinite; }
    .vsk-shine { animation: vsk-shine 4.5s ease-in-out infinite; transform-box: view-box; transform-origin: 0 0; }
    .vsk-d2 { animation-delay: -.8s; } .vsk-d3 { animation-delay: -1.6s; } .vsk-d4 { animation-delay: -1.2s; }
    @keyframes vsk-glow { 0%, 100% { opacity: .25; } 50% { opacity: 1; } }
    @keyframes vsk-bob { 50% { transform: translateY(-4px); } }
    @keyframes vsk-twinkle { 0%, 100% { opacity: .15; transform: scale(.6); } 50% { opacity: 1; transform: scale(1); } }
    @keyframes vsk-ember { 0% { opacity: 0; transform: translateY(14px); } 30% { opacity: 1; } 100% { opacity: 0; transform: translateY(-10px); } }
    @keyframes vsk-wiggle { 0%, 100% { transform: rotate(-6deg); } 50% { transform: rotate(6deg); } }
    @keyframes vsk-shine { 0%, 55% { transform: skewX(-20deg) translateX(0); } 85%, 100% { transform: skewX(-20deg) translateX(150px); } }
    @media (prefers-reduced-motion: reduce) { .vsk-art * { animation: none !important; } }
  `;

  function injectCss() {
    if (document.getElementById('vsk-css')) return;
    const style = document.createElement('style');
    style.id = 'vsk-css';
    style.textContent = CSS;
    (document.head || document.documentElement).append(style);
  }

  function has(skin) {
    return typeof skin === 'string' && Object.prototype.hasOwnProperty.call(SKINS, skin);
  }

  function art(skin) {
    if (!has(skin)) return '';
    const id = `vsk${++uid}`;
    return `<svg class="vsk-art" viewBox="${VIEW}" aria-hidden="true" focusable="false">${SKINS[skin](id)}</svg>`;
  }

  /**
   * @param {Element} el     het foto-element (img of letter-rondje)
   * @param {string|null} skin
   * @param {{small?: boolean}} [opts]  small: zonder losse versiersels (voor hele kleine foto's)
   */
  function wrap(el, skin, opts = {}) {
    if (!el || !has(skin)) return el;
    injectCss();
    const box = document.createElement('span');
    box.className = `vsk vsk-${skin}${opts.small ? ' vsk-small' : ''}`;
    box.title = el.title || '';
    box.append(el);
    box.insertAdjacentHTML('beforeend', art(skin));
    return box;
  }

  // Canvas: één stilstaande afbeelding per skin, als data-URL (geen animatie)
  const images = {};
  function image(skin) {
    if (!has(skin)) return null;
    if (!images[skin]) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VIEW}" width="320" height="320">${SKINS[skin](`vski${skin}`)}</svg>`;
      const img = new Image();
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      images[skin] = img;
    }
    return images[skin];
  }

  function draw(ctx, skin, x, y, size) {
    const img = image(skin);
    if (!img || !img.complete || !img.naturalWidth) return;
    ctx.drawImage(img, x - size * 0.3, y - size * 0.7, size * 1.6, size * 1.6);
  }

  window.VSkin = { wrap, art, draw, image, has, ids: Object.keys(SKINS) };
})();
