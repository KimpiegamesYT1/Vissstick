// HUD van Disasters: titel/ondertitel, actiebalk, scoreboard, levensbalk, berichten en aftellen.
// Alles via textContent (geen HTML uit spelersnamen e.d.). Tekst kan een string zijn of een lijst
// stukjes [tekst, kleur], bijv. [['Zuurregen', 'rood'], [' begint!']].

const COLORS = {
  wit: '#f4f6f8', grijs: '#9aa7b4', rood: '#ff5a4e', oranje: '#ffa53a', geel: '#ffd84a',
  groen: '#6fe08a', blauw: '#5ab4ff', paars: '#c48bff', cyaan: '#4fe3e0',
};

const CSS = `
.dh { position: fixed; inset: 0; pointer-events: none; font-family: system-ui, 'Segoe UI', sans-serif; color: #f4f6f8; z-index: 5;
      text-shadow: 0 2px 0 rgba(0,0,0,.45), 0 0 12px rgba(0,0,0,.35); }
/* Titel zoals /title in Minecraft: grote tekst in één kleur met een harde schaduw (donkere versie van de
   tekstkleur), daaronder een ondertitel. Geen balk of lijnen: alleen in- en uitfaden. */
.dh-title { --acc: #ffd84a; position: absolute; left: 0; right: 0; top: 50%; transform: translateY(-50%); text-align: center;
            opacity: 0; transition: opacity .35s; text-shadow: none; }
.dh-title.on { opacity: 1; }
.dh-title .k { display: none; }
.dh-title .t, .dh-title .s { --sh: color-mix(in srgb, currentColor 25%, #000); }
.dh-title .t { font-size: clamp(44px, 7vw, 96px); font-weight: 900; line-height: 1.05; color: var(--acc); letter-spacing: .01em;
               text-shadow: .07em .07em 0 var(--sh), 0 0 30px rgba(0,0,0,.25); }
.dh-title .t span { text-shadow: inherit; }
.dh-title .s { margin-top: 10px; font-size: clamp(18px, 2.2vw, 28px); font-weight: 700; color: #f4f6f8;
               text-shadow: .09em .09em 0 var(--sh); }
.dh-title.on .t { animation: dh-tin .45s ease-out both; }
.dh-title.on .s { animation: dh-tin .45s .08s ease-out both; }
@keyframes dh-tin { from { opacity: 0; transform: scale(1.06); } }
.dh-count { position: absolute; left: 0; right: 0; top: 47%; text-align: center; font-size: clamp(60px, 10vw, 140px); font-weight: 900;
            opacity: 0; transform: scale(1.6); }
.dh-count.pop { animation: dh-pop .9s ease-out forwards; }
@keyframes dh-pop { 0% { opacity: 0; transform: scale(1.6); } 15% { opacity: 1; transform: scale(1); } 75% { opacity: 1; } 100% { opacity: 0; transform: scale(.9); } }
.dh-action { position: absolute; left: 0; right: 0; bottom: 78px; text-align: center; font-size: 17px; font-weight: 700;
             opacity: 0; transition: opacity .4s; z-index: 2; }
.dh-action.on { opacity: 1; }
.dh-health { position: absolute; left: 50%; bottom: 30px; transform: translateX(-50%); display: flex; gap: 4px; align-items: center;
              filter: drop-shadow(0 2px 0 rgba(0,0,0,.45)); z-index: 2; }
.dh-health .heart { position: relative; width: 30px; height: 27px; }
.dh-health .heart svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.dh-health .heart .full { clip-path: inset(0 100% 0 0); transition: clip-path .2s; }
.dh-health.low .heart { animation: dh-beat .9s infinite; }
.dh-health.low .heart:nth-child(2n) { animation-delay: .12s; }
@keyframes dh-beat { 0%, 100% { transform: translateY(0); } 15% { transform: translateY(-2px); } 30% { transform: translateY(0); } }
.dh-health.hit { animation: dh-hit .35s; }
@keyframes dh-hit { 0%, 100% { transform: translateX(-50%); } 25% { transform: translateX(calc(-50% - 4px)); } 75% { transform: translateX(calc(-50% + 4px)); } }
.dh-air { position: absolute; left: 50%; bottom: 64px; transform: translateX(-50%); display: flex; gap: 6px; height: 24px;
           filter: drop-shadow(0 2px 0 rgba(0,0,0,.45)); transition: opacity .4s; z-index: 2; }
.dh-air.off { opacity: 0; }
.dh-air .bub { width: 24px; height: 24px; transition: opacity .15s, transform .15s; }
.dh-air .bub.leeg { opacity: 0; transform: scale(.4); }
.dh-air .bub.pop { animation: dh-bubpop .35s ease-out forwards; }
@keyframes dh-bubpop { 0% { opacity: 1; transform: scale(1); } 50% { opacity: .9; transform: scale(1.35); } 100% { opacity: 0; transform: scale(1.6); } }
.dh-vignette { position: absolute; inset: 0; opacity: 0; transition: opacity .7s ease-out;
               background: radial-gradient(ellipse at center, rgba(200,10,10,.12) 25%, rgba(190,0,0,.55) 65%, rgba(140,0,0,.9) 100%); }
.dh-vignette.on { transition: opacity .05s; }
/* Weinig levens: de randen kleuren langzaam rood (3 hartjes licht, 2 meer, 1 het meest en kloppend). */
.dh-low { position: absolute; inset: 0; opacity: 0; transition: opacity 1s;
          background: radial-gradient(ellipse at center, transparent 50%, rgba(150,0,0,.75) 100%); }
.dh-low.l1 { opacity: .25; } .dh-low.l2 { opacity: .5; } .dh-low.l3 { opacity: .8; animation: dh-pulse 1.1s infinite; }
@keyframes dh-pulse { 0%, 100% { opacity: .8; } 50% { opacity: .55; } }
/* Laatste 20 s van het spel: een dunne rode rand die rustig klopt (hud.eindfase). */
.dh-eind { position: absolute; inset: 0; opacity: 0; transition: opacity 1.2s; pointer-events: none;
           box-shadow: inset 0 0 60px 12px rgba(220,20,20,.55); }
.dh-eind.on { opacity: 1; animation: dh-eindpuls 1s ease-in-out infinite; }
@keyframes dh-eindpuls { 0%, 100% { opacity: 1; } 50% { opacity: .45; } }
.dh-board { position: absolute; right: 10px; top: 50%; transform: translateY(-50%); min-width: 0; max-width: 220px;
            background: linear-gradient(180deg, rgba(14,18,26,.58), rgba(10,13,19,.46)); border: 1px solid rgba(255,255,255,.07);
            border-radius: 8px; padding: 7px 12px 9px; font-size: 13px; line-height: 1.5;
            backdrop-filter: blur(3px); text-shadow: 0 1px 2px rgba(0,0,0,.6); box-shadow: 0 4px 14px rgba(0,0,0,.25); }
.dh-board[hidden] { display: none; }
.dh-board .bt { font-weight: 900; font-size: 14px; letter-spacing: .16em; text-align: center; margin-bottom: 4px; padding-bottom: 4px;
                background: linear-gradient(180deg, #ffe680, #ffb52e); -webkit-background-clip: text; background-clip: text; color: transparent;
                text-shadow: none; filter: drop-shadow(0 1px 1px rgba(0,0,0,.7)); border-bottom: 1px solid rgba(255,216,74,.18); }
.dh-board .bt .logo { display: block; width: 100%; max-width: 180px; margin: 2px auto 0; image-rendering: pixelated; }
.dh-board .row { display: flex; gap: 5px; white-space: nowrap; }
.dh-board .row .k { color: #c9d2dc; font-weight: 500; }
.dh-board .row .v { font-weight: 800; }
.dh-board .gap { height: 6px; }
.dh-board .foot { margin-top: 6px; font-size: 10px; color: #7f8c99; text-align: center; letter-spacing: .06em; }
.dh-results { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); min-width: 340px; padding: 18px 24px 20px;
               background: rgba(12,16,22,.82); border-radius: 14px; text-shadow: none; text-align: center; }
.dh-results[hidden] { display: none; }
.dh-results .rt { font-size: 30px; font-weight: 900; letter-spacing: .04em; text-transform: uppercase; }
.dh-results .rs { color: #9aa7b4; margin: 2px 0 14px; }
.dh-results .row { display: flex; justify-content: space-between; gap: 20px; padding: 5px 2px; border-top: 1px solid rgba(255,255,255,.07); font-size: 15px; }
.dh-results .row:first-of-type { border-top: 0; }
.dh-results .row .v { font-weight: 700; }
/* Chat/berichten linksonder, zoals in Minecraft: nieuwe regels komen van onderen en schuiven de oude omhoog. */
.dh-feed { position: absolute; left: 12px; bottom: 14px; width: min(520px, 36vw); display: flex; flex-direction: column; gap: 5px;
           font-size: 16px; line-height: 1.3; z-index: 1; }
.dh-feed div { background: rgba(12,16,22,.62); padding: 5px 11px; border-radius: 7px; width: fit-content; max-width: 100%;
               transition: opacity .6s; text-shadow: none; animation: dh-feed-in .22s ease-out; }
.dh-feed div.out { opacity: 0; }
@keyframes dh-feed-in { from { opacity: 0; transform: translateY(10px); } }
/* Op een smal scherm of met touch-bediening blijft de chat boven de hartjes en de bediening. */
@media (max-width: 1100px) { .dh-feed { bottom: 104px; width: min(520px, 60vw); } }
@media (pointer: coarse) { .dh-feed { bottom: 168px; width: min(520px, calc(100vw - 24px)); font-size: 15px; } }
/* In brand (lava): vlammen die onderin het beeld oplaaien, zoals Minecraft. */
.dh-fire { position: absolute; left: 0; right: 0; bottom: 0; height: 42%; opacity: 0; transition: opacity .25s; pointer-events: none;
           background: radial-gradient(ellipse 18% 70% at 20% 100%, rgba(255,200,60,.85), transparent 70%),
                       radial-gradient(ellipse 16% 60% at 50% 100%, rgba(255,140,30,.8), transparent 70%),
                       radial-gradient(ellipse 18% 75% at 80% 100%, rgba(255,190,50,.85), transparent 70%),
                       linear-gradient(0deg, rgba(255,90,10,.55), transparent 80%);
           mix-blend-mode: screen; transform-origin: 50% 100%; }
.dh-fire.on { opacity: 1; animation: dh-flame .35s infinite alternate ease-in-out; }
/* In de zon tijdens de Zonnevlam: hogere vlammen en een warme gloed vanaf de randen. */
.dh-fire.zon { height: 62%; }
.dh-zon { position: absolute; inset: 0; opacity: 0; transition: opacity .4s; pointer-events: none; mix-blend-mode: screen;
          background: radial-gradient(ellipse 75% 70% at 50% 45%, transparent 40%, rgba(255,120,20,.45) 100%), rgba(255,150,40,.12);
          animation: dh-zon 1.2s infinite alternate ease-in-out; }
.dh-zon.on { opacity: 1; }
@keyframes dh-zon { from { filter: brightness(.85); } to { filter: brightness(1.15); } }
@keyframes dh-flame { from { transform: scaleY(.88) scaleX(1.02); filter: hue-rotate(0deg); } to { transform: scaleY(1.06) scaleX(.98); filter: hue-rotate(-12deg); } }
`;

// Luchtbelletje: lichtblauw met een witte glans.
const BUBBLE = `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5" fill="rgba(120,190,255,.35)" stroke="#d8f0ff" stroke-width="2"/>
  <circle cx="12" cy="12" r="9.5" fill="none" stroke="#0b2a4a" stroke-opacity=".55" stroke-width="1" transform="scale(1.12) translate(-1.3 -1.3)"/>
  <path d="M7.5 10a4.6 4.6 0 0 1 3.5-3.4" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>`;

// Hartje: donkerrood met een lichte glans; leeg = donker met rand.
const HEART_PATH = 'M11 19.2 2.6 11A5.2 5.2 0 0 1 11 4.6a5.2 5.2 0 0 1 8.4 6.4Z';
const HEART_EMPTY = `<svg viewBox="0 0 22 20"><path d="${HEART_PATH}" fill="rgba(18,20,26,.75)" stroke="#000" stroke-opacity=".6" stroke-width="1.6"/></svg>`;
const HEART_FULL = `<svg class="full" viewBox="0 0 22 20"><defs><linearGradient id="dh-hg" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0" stop-color="#c8241d"/><stop offset="1" stop-color="#7d0f0b"/></linearGradient></defs>
  <path d="${HEART_PATH}" fill="url(#dh-hg)" stroke="#2a0503" stroke-width="1.6"/>
  <path d="M5.2 7.2a2.6 2.6 0 0 1 3-1.6" fill="none" stroke="#ff9a8f" stroke-opacity=".75" stroke-width="1.6" stroke-linecap="round"/></svg>`;

function el(tag, cls, parent) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (parent) parent.appendChild(e);
  return e;
}

// Zet tekst (string of lijst [tekst, kleur]) veilig in een element.
function write(target, text) {
  target.replaceChildren();
  const parts = Array.isArray(text) ? text : [[text ?? '']];
  for (const p of parts) {
    const [t, c, stijl] = Array.isArray(p) ? p : [p];   // stijl 'door' = doorgestreept
    const span = el('span', null, target);
    span.textContent = t;
    if (c) span.style.color = COLORS[c] || c;
    if (stijl === 'door') span.style.textDecoration = 'line-through';
  }
}

export class Hud {
  constructor(parent = document.body) {
    if (!document.getElementById('dh-style')) {
      const style = el('style', null, document.head);
      style.id = 'dh-style';
      style.textContent = CSS;
    }
    this.root = el('div', 'dh', parent);
    this.lowEl = el('div', 'dh-low', this.root);
    this.zonEl = el('div', 'dh-zon', this.root);
    this.fireEl = el('div', 'dh-fire', this.root);
    this.eindEl = el('div', 'dh-eind', this.root);
    this.vignette = el('div', 'dh-vignette', this.root);
    this.titleBox = el('div', 'dh-title', this.root);
    this.titleK = el('div', 'k', this.titleBox);
    this.titleT = el('div', 't', this.titleBox);
    this.titleS = el('div', 's', this.titleBox);
    this.countEl = el('div', 'dh-count', this.root);
    this.actionEl = el('div', 'dh-action', this.root);
    this.airEl = el('div', 'dh-air off', this.root);
    for (let i = 0; i < 10; i++) el('div', 'bub', this.airEl).innerHTML = BUBBLE;   // vaste SVG
    this.healthEl = el('div', 'dh-health', this.root);
    this.healthEl.hidden = true;
    this.board = el('div', 'dh-board', this.root);
    this.board.hidden = true;
    this.feed = el('div', 'dh-feed', this.root);
    this.resultsEl = el('div', 'dh-results', this.root);
    this.resultsEl.hidden = true;
    this.timers = {};
  }

  // Grote titel in het midden. Tijden in seconden. accent = kleur van de titel; kicker wordt (nu) niet getoond.
  // Laatste 20 s van het spel: kloppende rode rand aan/uit.
  eindfase(aan) { this.eindEl.classList.toggle('on', !!aan); }

  title(title, subtitle = '', { fadeIn = 0.35, stay = 2.5, fadeOut = 0.6, accent = 'geel', kicker = '' } = {}) {
    clearTimeout(this.timers.title);
    this.titleBox.style.setProperty('--acc', COLORS[accent] || accent);
    write(this.titleK, kicker);
    write(this.titleT, title);
    write(this.titleS, subtitle);
    this.titleBox.style.transitionDuration = `${fadeIn}s`;
    this.titleBox.classList.add('on');
    this.timers.title = setTimeout(() => {
      this.titleBox.style.transitionDuration = `${fadeOut}s`;
      this.titleBox.classList.remove('on');
    }, (fadeIn + stay) * 1000);
  }

  clearTitle() { clearTimeout(this.timers.title); this.titleBox.classList.remove('on'); }

  // Korte regel onderin, verdwijnt na `stay` seconden (Infinity = blijft staan).
  actionBar(text, stay = 2.5) {
    clearTimeout(this.timers.action);
    write(this.actionEl, text);
    this.actionEl.classList.add('on');
    if (stay !== Infinity) this.timers.action = setTimeout(() => this.actionEl.classList.remove('on'), stay * 1000);
  }

  // Getal dat in het midden oppopt (aftellen). kleur optioneel.
  count(n, color) {
    this.countEl.classList.remove('pop');
    void this.countEl.offsetWidth;   // animatie opnieuw starten
    write(this.countEl, color ? [[String(n), color]] : String(n));
    this.countEl.classList.add('pop');
  }

  // Levens: hp van max, als hartjes van 2 (halve hartjes kunnen).
  health(hp, max = 20) {
    const hearts = Math.ceil(max / 2);
    if (this.healthEl.children.length !== hearts) {
      this.healthEl.replaceChildren();
      for (let i = 0; i < hearts; i++) {
        const h = el('div', 'heart', this.healthEl);
        h.innerHTML = HEART_EMPTY + HEART_FULL;   // vaste SVG, geen invoer van buiten
      }
    }
    this.healthEl.hidden = false;
    [...this.healthEl.children].forEach((h, i) => {
      const f = Math.max(0, Math.min(1, (hp - i * 2) / 2));
      h.lastChild.style.clipPath = `inset(0 ${(1 - f) * 100}% 0 0)`;
    });
    const left = hp / 2;   // hartjes over
    const lvl = hp <= 0 ? 0 : left <= 1 ? 3 : left <= 2 ? 2 : left <= 3 ? 1 : 0;
    this.lowEl.className = `dh-low${lvl ? ' l' + lvl : ''}`;
    this.healthEl.classList.toggle('low', lvl === 3);
    if (this.lastHp !== undefined && hp < this.lastHp) this.hurt(this.lastHp - hp);
    this.lastHp = hp;
  }

  // Vlammen onderin het beeld zolang je in brand staat.
  // Zonnevlam: in de zon een warme gloed en hogere vlammen (zie .dh-zon).
  zon(on) {
    if (on === this.lastZon) return;
    this.lastZon = on;
    this.zonEl.classList.toggle('on', on);
    this.fireEl.classList.toggle('zon', on);
  }

  fire(on) {
    if (on === this.lastFire) return;
    this.lastFire = on;
    this.fireEl.classList.toggle('on', on);
  }

  // Luchtbalk boven de hartjes (10 belletjes), alleen zichtbaar als hij niet vol is. air/max in ticks.
  air(air, max = 300) {
    const n = Math.max(0, Math.ceil(air / max * 10 - 0.001));
    this.airEl.classList.toggle('off', air >= max);
    if (n === this.lastAir) return;
    [...this.airEl.children].forEach((b, i) => {
      const leeg = i >= n;
      // Een belletje dat net leeg raakt, knapt (alleen als de balk zakt).
      if (leeg && i < (this.lastAir ?? 10) && this.lastAir > n) { b.className = 'bub pop'; return; }
      b.className = leeg ? 'bub leeg' : 'bub';
    });
    this.lastAir = n;
  }

  // Rode flits over het scherm, sterker en langer bij meer schade.
  hurt(amount = 2) {
    this.healthEl.classList.remove('hit');
    void this.healthEl.offsetWidth;
    this.healthEl.classList.add('hit');
    const strength = Math.min(1, 0.55 + amount * 0.09);
    this.vignette.classList.add('on');
    this.vignette.style.opacity = strength;
    clearTimeout(this.timers.hurt);
    this.timers.hurt = setTimeout(() => {
      this.vignette.classList.remove('on');
      this.vignette.style.opacity = 0;
    }, 140 + Math.min(amount, 8) * 25);
  }

  // Scoreboard rechts: { title, logo (url, toont dan een afbeelding als titel), rows: [[label, waarde] | null (witregel) | tekst], footer }.
  scoreboard(data) {
    if (!data) { this.board.hidden = true; return; }
    this.board.hidden = false;
    this.board.replaceChildren();
    if (data.logo) {
      const img = el('img', 'logo', el('div', 'bt', this.board));
      img.src = data.logo; img.alt = data.title || 'Disasters';
    } else write(el('div', 'bt', this.board), data.title || 'DISASTERS');
    for (const row of data.rows || []) {
      if (row === null) { el('div', 'gap', this.board); continue; }
      const r = el('div', 'row', this.board);
      // [label, waarde] of één tekst (string of [[tekst, kleur], ...] in een lijst van één).
      if (Array.isArray(row) && row.length === 2) {
        write(el('span', 'k', r), row[0]);
        write(el('span', 'v', r), row[1]);
      } else write(el('span', 'k', r), Array.isArray(row) ? row[0] : row);
    }
    if (data.footer) write(el('div', 'foot', this.board), data.footer);
  }

  // Uitslag aan het eind van een ronde: { title, subtitle, rows: [[label, waarde]] }, of null om te verbergen.
  results(data) {
    if (!data) { this.resultsEl.hidden = true; return; }
    this.resultsEl.hidden = false;
    this.resultsEl.replaceChildren();
    write(el('div', 'rt', this.resultsEl), data.title);
    if (data.subtitle) write(el('div', 'rs', this.resultsEl), data.subtitle);
    for (const [k, v] of data.rows || []) {
      const r = el('div', 'row', this.resultsEl);
      write(el('span', 'k', r), k);
      write(el('span', 'v', r), v);
    }
  }

  // Bericht linksonder (rampen, spelers die afvallen, ...). Verdwijnt na `stay` seconden.
  message(text, stay = 8) {
    const m = el('div', null, this.feed);
    write(m, text);
    while (this.feed.children.length > 6) this.feed.firstChild.remove();
    setTimeout(() => { m.classList.add('out'); setTimeout(() => m.remove(), 700); }, stay * 1000);
  }

  // Alles tonen met voorbeeldwaarden (?hud=demo), om het ontwerp te bekijken.
  demo() {
    this.title([['Zuurregen', 'groen']], 'Zoek een dak boven je hoofd!', { stay: 1e6 });
    this.actionBar([['Golf 3', 'geel'], ['  ·  '], ['nog 0:42', 'wit']], Infinity);
    this.health(13);
    this.scoreboard({
      title: 'DISASTERS',
      rows: [
        ['Map', [['Het Complex', 'cyaan']]],
        ['Tijd', '2:18'],
        null,
        ['Levend', [['7', 'groen'], ['/12', 'grijs']]],
        ['Golf', '3'],
        null,
        [[['Rampen', 'grijs']]],
        [[['● ', 'groen'], ['Zuurregen']]],
        [[['● ', 'blauw'], ['Overstroming']]],
      ],
      footer: 'vissstick',
    });
    this.message([['Ramp: ', 'grijs'], ['Overstroming', 'blauw'], [' — het water stijgt!']], 1e6);
    this.message([['Sam', 'geel'], [' is verdronken', 'grijs']], 1e6);
  }

  demoResults() {
    this.clearTitle();
    this.results({
      title: [['Overleefd!', 'groen']],
      subtitle: '4 van de 12 spelers hebben het gehaald',
      rows: [
        [[['1. ', 'geel'], ['Alex']], [['+120 punten', 'geel']]],
        [[['2. ', 'grijs'], ['Sam']], '+80 punten'],
        [[['3. ', 'oranje'], ['Noa']], '+60 punten'],
        ['Rampen overleefd', '7'],
      ],
    });
  }
}
