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
.dh-title { --acc: #ffd84a; position: absolute; left: 0; right: 0; top: 41%; transform: translateY(-50%); text-align: center;
            padding: 18px 0 20px; opacity: 0; transition: opacity .35s; }
/* Donkere band achter de titel, vervaagt naar de zijkanten. */
.dh-title::before { content: ''; position: absolute; inset: 0; z-index: -1; transform: scaleX(.6); transition: transform .5s cubic-bezier(.2,1,.3,1);
                    background: linear-gradient(90deg, transparent, rgba(8,12,18,.55) 25%, rgba(8,12,18,.62) 50%, rgba(8,12,18,.55) 75%, transparent); }
.dh-title.on { opacity: 1; }
.dh-title.on::before { transform: none; }
.dh-title .k { display: inline-flex; align-items: center; gap: 10px; margin-bottom: 4px; font-size: clamp(12px, 1.3vw, 16px); font-weight: 900;
               letter-spacing: .32em; text-transform: uppercase; color: var(--acc); }
.dh-title .k:empty { display: none; }
.dh-title .k::before, .dh-title .k::after { content: ''; width: 34px; height: 2px; background: currentColor; opacity: .7; }
.dh-title .t { font-size: clamp(40px, 6.6vw, 88px); font-weight: 900; letter-spacing: .04em; line-height: 1; text-transform: uppercase;
               text-shadow: 0 4px 0 rgba(0,0,0,.55), 0 0 26px color-mix(in srgb, var(--acc) 55%, transparent), 0 0 3px rgba(0,0,0,.6); }
.dh-title .bar { width: min(420px, 50vw); height: 4px; margin: 12px auto 10px; border-radius: 2px; transform: scaleX(0);
                 background: linear-gradient(90deg, transparent, var(--acc) 20%, var(--acc) 80%, transparent);
                 box-shadow: 0 0 12px var(--acc); transition: transform .55s .12s cubic-bezier(.2,1,.3,1); }
.dh-title .s { font-size: clamp(15px, 1.8vw, 22px); font-weight: 800; letter-spacing: .12em; text-transform: uppercase; color: #e6ecf2; }
.dh-title.on .t { animation: dh-tin .6s cubic-bezier(.2,1.4,.4,1) both; }
.dh-title.on .k, .dh-title.on .s { animation: dh-tin .5s .1s ease-out both; }
.dh-title.on .bar { transform: none; }
@keyframes dh-tin { from { opacity: 0; transform: translateY(12px) scale(.94); } }
.dh-count { position: absolute; left: 0; right: 0; top: 47%; text-align: center; font-size: clamp(60px, 10vw, 140px); font-weight: 900;
            opacity: 0; transform: scale(1.6); }
.dh-count.pop { animation: dh-pop .9s ease-out forwards; }
@keyframes dh-pop { 0% { opacity: 0; transform: scale(1.6); } 15% { opacity: 1; transform: scale(1); } 75% { opacity: 1; } 100% { opacity: 0; transform: scale(.9); } }
.dh-action { position: absolute; left: 0; right: 0; bottom: 78px; text-align: center; font-size: 17px; font-weight: 700;
             opacity: 0; transition: opacity .4s; }
.dh-action.on { opacity: 1; }
.dh-health { position: absolute; left: 50%; bottom: 30px; transform: translateX(-50%); display: flex; gap: 4px; align-items: center;
              filter: drop-shadow(0 2px 0 rgba(0,0,0,.45)); }
.dh-health .heart { position: relative; width: 30px; height: 27px; }
.dh-health .heart svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.dh-health .heart .full { clip-path: inset(0 100% 0 0); transition: clip-path .2s; }
.dh-health.low .heart { animation: dh-beat .9s infinite; }
.dh-health.low .heart:nth-child(2n) { animation-delay: .12s; }
@keyframes dh-beat { 0%, 100% { transform: translateY(0); } 15% { transform: translateY(-2px); } 30% { transform: translateY(0); } }
.dh-health.hit { animation: dh-hit .35s; }
@keyframes dh-hit { 0%, 100% { transform: translateX(-50%); } 25% { transform: translateX(calc(-50% - 4px)); } 75% { transform: translateX(calc(-50% + 4px)); } }
.dh-air { position: absolute; left: 50%; bottom: 64px; transform: translateX(-50%); display: flex; gap: 6px; height: 24px;
           filter: drop-shadow(0 2px 0 rgba(0,0,0,.45)); transition: opacity .4s; }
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
.dh-board { position: absolute; right: 12px; top: 50%; transform: translateY(-50%); min-width: 190px; max-width: 260px;
            background: rgba(12,16,22,.62); border-radius: 10px; padding: 10px 14px 12px; font-size: 14px; line-height: 1.55;
            backdrop-filter: blur(3px); text-shadow: none; }
.dh-board[hidden] { display: none; }
.dh-board .bt { font-weight: 900; font-size: 15px; letter-spacing: .12em; text-align: center; color: #ffd84a; margin-bottom: 6px; }
.dh-board .row { display: flex; justify-content: space-between; gap: 14px; white-space: nowrap; }
.dh-board .row .v { font-weight: 700; }
.dh-board .gap { height: 8px; }
.dh-board .foot { margin-top: 8px; font-size: 11px; color: #7f8c99; text-align: center; letter-spacing: .06em; }
.dh-results { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); min-width: 340px; padding: 18px 24px 20px;
               background: rgba(12,16,22,.82); border-radius: 14px; text-shadow: none; text-align: center; }
.dh-results[hidden] { display: none; }
.dh-results .rt { font-size: 30px; font-weight: 900; letter-spacing: .04em; text-transform: uppercase; }
.dh-results .rs { color: #9aa7b4; margin: 2px 0 14px; }
.dh-results .row { display: flex; justify-content: space-between; gap: 20px; padding: 5px 2px; border-top: 1px solid rgba(255,255,255,.07); font-size: 15px; }
.dh-results .row:first-of-type { border-top: 0; }
.dh-results .row .v { font-weight: 700; }
.dh-feed { position: absolute; left: 12px; bottom: 120px; width: min(460px, 45vw); display: flex; flex-direction: column; gap: 4px; font-size: 14px; }
.dh-feed div { background: rgba(12,16,22,.55); padding: 4px 9px; border-radius: 6px; width: fit-content; max-width: 100%;
               transition: opacity .6s; text-shadow: none; }
.dh-feed div.out { opacity: 0; }
/* In brand (lava): vlammen die onderin het beeld oplaaien, zoals Minecraft. */
.dh-fire { position: absolute; left: 0; right: 0; bottom: 0; height: 42%; opacity: 0; transition: opacity .25s; pointer-events: none;
           background: radial-gradient(ellipse 18% 70% at 20% 100%, rgba(255,200,60,.85), transparent 70%),
                       radial-gradient(ellipse 16% 60% at 50% 100%, rgba(255,140,30,.8), transparent 70%),
                       radial-gradient(ellipse 18% 75% at 80% 100%, rgba(255,190,50,.85), transparent 70%),
                       linear-gradient(0deg, rgba(255,90,10,.55), transparent 80%);
           mix-blend-mode: screen; transform-origin: 50% 100%; }
.dh-fire.on { opacity: 1; animation: dh-flame .35s infinite alternate ease-in-out; }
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
    const [t, c] = Array.isArray(p) ? p : [p];
    const span = el('span', null, target);
    span.textContent = t;
    if (c) span.style.color = COLORS[c] || c;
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
    this.fireEl = el('div', 'dh-fire', this.root);
    this.vignette = el('div', 'dh-vignette', this.root);
    this.titleBox = el('div', 'dh-title', this.root);
    this.titleK = el('div', 'k', this.titleBox);
    this.titleT = el('div', 't', this.titleBox);
    el('div', 'bar', this.titleBox);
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

  // Grote titel in het midden. Tijden in seconden. accent = kleur van label, lijn en gloed; kicker = klein label erboven.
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

  // Scoreboard rechts: { title, rows: [[label, waarde] | null (witregel) | tekst], footer }.
  scoreboard(data) {
    if (!data) { this.board.hidden = true; return; }
    this.board.hidden = false;
    this.board.replaceChildren();
    write(el('div', 'bt', this.board), data.title || 'DISASTERS');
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
