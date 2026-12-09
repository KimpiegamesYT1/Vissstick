// HUD van Disasters in stijl B (strak, zie js/stijl.js): titel/ondertitel, bossbars, actiebalk, scoreboard, levensbalk,
// berichten en aftellen. Alles via textContent (geen HTML uit spelersnamen e.d.). Tekst kan een string zijn of een lijst
// stukjes [tekst, kleur], bijv. [['Zuurregen', 'rood'], [' begint!']].
// Performance: DOM wordt alleen aangeraakt als er iets verandert (scoreboard, hartjes, lucht, vuur), animaties alleen
// met transform/opacity, geen backdrop-filter.

import * as ds from './stijl.js';

const COLORS = ds.KLEUREN;

const CSS = `
.dh { position: fixed; inset: 0; pointer-events: none; z-index: 5; }
.dh > * { pointer-events: none; }
.dh .ds-titelblok { top: 24%; transition: opacity .35s; will-change: opacity; }
.dh .ds-titelblok.weg { opacity: 0; }
.dh .ds-ondertitel { margin-top: .6em; }
.dh-count { position: absolute; left: 0; right: 0; top: 40%; text-align: center; font-size: 9em; font-weight: 800; line-height: 1; opacity: 0; transform: scale(1.6); }
.dh-count.pop { animation: dh-pop .9s ease-out forwards; }
@keyframes dh-pop { 0% { opacity: 0; transform: scale(1.6); } 15% { opacity: 1; transform: scale(1); } 75% { opacity: 1; } 100% { opacity: 0; transform: scale(.9); } }
.dh-action { position: absolute; left: 50%; bottom: 6.4em; transform: translateX(-50%); max-width: 94%; padding: .4em 1em; font-size: 1.1em; white-space: nowrap;
  overflow: hidden; text-overflow: ellipsis; opacity: 0; transition: opacity .35s; }
.dh-action.on { opacity: 1; }
.dh-health { position: absolute; left: 50%; bottom: 2.3em; transform: translateX(-50%); display: flex; gap: .2em; align-items: center; }
.dh-health[hidden] { display: none; }
.dh-health .heart { position: relative; width: 1.9em; height: 1.7em; }
.dh-health .heart svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.dh-health .heart .full { clip-path: inset(0 100% 0 0); }
.dh-health.low .heart { animation: dh-beat .9s infinite; }
.dh-health.low .heart:nth-child(2n) { animation-delay: .12s; }
@keyframes dh-beat { 0%, 100% { transform: translateY(0); } 15% { transform: translateY(-.15em); } 30% { transform: translateY(0); } }
.dh-health.hit { animation: dh-hit .35s; }
@keyframes dh-hit { 0%, 100% { transform: translateX(-50%); } 25% { transform: translateX(calc(-50% - .3em)); } 75% { transform: translateX(calc(-50% + .3em)); } }
.dh-air { position: absolute; left: 50%; bottom: 4.6em; transform: translateX(-50%); display: flex; gap: .4em; transition: opacity .4s; }
.dh-air.off { opacity: 0; }
.dh-air .bub { width: 1.5em; height: 1.5em; transition: opacity .15s, transform .15s; }
.dh-air .bub.leeg { opacity: 0; transform: scale(.4); }
.dh-air .bub.pop { animation: dh-bubpop .35s ease-out forwards; }
@keyframes dh-bubpop { 0% { opacity: 1; transform: scale(1); } 50% { opacity: .9; transform: scale(1.35); } 100% { opacity: 0; transform: scale(1.6); } }
.dh-vignette { position: absolute; inset: 0; opacity: 0; transition: opacity .7s ease-out;
  background: radial-gradient(ellipse at center, rgba(200,10,10,.12) 25%, rgba(190,0,0,.55) 65%, rgba(140,0,0,.9) 100%); }
.dh-vignette.on { transition: opacity .05s; }
/* Weinig levens: de randen kleuren langzaam rood (3 hartjes licht, 2 meer, 1 het meest en kloppend). */
.dh-low { position: absolute; inset: 0; opacity: 0; transition: opacity 1s; background: radial-gradient(ellipse at center, transparent 50%, rgba(150,0,0,.75) 100%); }
.dh-low.l1 { opacity: .25; } .dh-low.l2 { opacity: .5; } .dh-low.l3 { opacity: .8; animation: dh-pulse 1.1s infinite; }
@keyframes dh-pulse { 0%, 100% { opacity: .8; } 50% { opacity: .55; } }
.dh-board { right: .7em; top: 50%; transform: translateY(-50%); width: auto; min-width: 11em; max-width: 17em; }
.dh-board[hidden] { display: none; }
.dh-board .ds-score-kop .logo { display: block; width: 100%; max-width: 11em; margin: 0 auto; image-rendering: pixelated; }
.dh-board .ds-rij { justify-content: flex-start; gap: .5em; white-space: nowrap; }
.dh-board .ds-rij .k { color: #c9d2dc; font-weight: 500; }
.dh-board .ds-rij .v { font-weight: 700; }
.dh-results { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(26em, 92%); padding: 1.2em 1.5em 1.3em; text-align: center; animation: none; }
.dh-results[hidden] { display: none; }
.dh-results .rs { color: var(--grijs, #9aa7b4); margin: .5em 0 .9em; }
.dh-results .ds-rij { padding: .35em .15em; border-top: 1px solid rgba(255,255,255,.08); font-size: 1.05em; }
.dh-feed { position: absolute; left: .6em; bottom: 8.4em; width: min(30em, 46%); display: flex; flex-direction: column; gap: .15em; }
.dh-feed .ds-chatregel { width: fit-content; max-width: 100%; transition: opacity .6s; }
.dh-feed .ds-chatregel.out { opacity: 0; }
/* In brand (lava): vlammen die onderin het beeld oplaaien. Alleen transform/opacity. */
.dh-fire { position: absolute; left: 0; right: 0; bottom: 0; height: 42%; opacity: 0; transition: opacity .25s; transform-origin: 50% 100%;
  background: radial-gradient(ellipse 18% 70% at 20% 100%, rgba(255,200,60,.8), transparent 70%),
              radial-gradient(ellipse 16% 60% at 50% 100%, rgba(255,140,30,.75), transparent 70%),
              radial-gradient(ellipse 18% 75% at 80% 100%, rgba(255,190,50,.8), transparent 70%),
              linear-gradient(0deg, rgba(255,90,10,.5), transparent 80%); }
.dh-fire.on { opacity: 1; animation: dh-flame .35s infinite alternate ease-in-out; }
/* In de zon tijdens de Zonnevlam: hogere vlammen en een warme gloed vanaf de randen. */
.dh-fire.zon { height: 62%; }
.dh-zon { position: absolute; inset: 0; opacity: 0; transition: opacity .4s; background: radial-gradient(ellipse 75% 70% at 50% 45%, transparent 40%, rgba(255,120,20,.45) 100%), rgba(255,150,40,.1); }
.dh-zon.on { opacity: 1; animation: dh-zon 1.2s infinite alternate ease-in-out; }
@keyframes dh-zon { from { opacity: .7; } to { opacity: 1; } }
@keyframes dh-flame { from { transform: scaleY(.88) scaleX(1.02); } to { transform: scaleY(1.06) scaleX(.98); } }
`;

// Luchtbelletje: vlak lichtblauw met een witte glans.
const BUBBLE = `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5" fill="rgba(120,190,255,.3)" stroke="#d8f0ff" stroke-width="2"/>
  <path d="M7.5 10a4.6 4.6 0 0 1 3.5-3.4" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>`;

// Hartje: vlak rood met een lichte glans; leeg = donker met rand.
const HEART_PATH = 'M11 19.2 2.6 11A5.2 5.2 0 0 1 11 4.6a5.2 5.2 0 0 1 8.4 6.4Z';
const HEART_EMPTY = `<svg viewBox="0 0 22 20"><path d="${HEART_PATH}" fill="rgba(18,20,26,.7)" stroke="rgba(255,255,255,.25)" stroke-width="1.4"/></svg>`;
const HEART_FULL = `<svg class="full" viewBox="0 0 22 20"><path d="${HEART_PATH}" fill="#ee4538" stroke="#3a0a07" stroke-width="1.4"/>
  <path d="M5.2 7.2a2.6 2.6 0 0 1 3-1.6" fill="none" stroke="#ffb3a8" stroke-opacity=".8" stroke-width="1.6" stroke-linecap="round"/></svg>`;

function el(tag, cls, parent) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (parent) parent.appendChild(e);
  return e;
}

// Zet tekst (string of lijst [tekst, kleur] / [[tekst]]) veilig in een element.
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
const plat = text => (Array.isArray(text) ? text.map(p => (Array.isArray(p) ? p[0] : p)).join('') : String(text ?? ''));

export class Hud {
  constructor(parent = document.body) {
    ds.zorgCss();
    if (!document.getElementById('dh-style')) {
      const style = el('style', null, document.head);
      style.id = 'dh-style';
      style.textContent = CSS;
    }
    this.root = el('div', 'dh', parent);
    this.root.dataset.thema = 'b';
    this.lowEl = el('div', 'dh-low', this.root);
    this.zonEl = el('div', 'dh-zon', this.root);
    this.fireEl = el('div', 'dh-fire', this.root);
    this.vignette = el('div', 'dh-vignette', this.root);
    this.titleBox = null;               // huidig titelblok (wordt per titel nieuw gemaakt)
    this.countEl = el('div', 'dh-count', this.root);
    this.actionEl = el('div', 'dh-action ds-vlak', this.root);
    this.airEl = el('div', 'dh-air off', this.root);
    for (let i = 0; i < 10; i++) el('div', 'bub', this.airEl).innerHTML = BUBBLE;   // vaste SVG
    this.healthEl = el('div', 'dh-health', this.root);
    this.healthEl.hidden = true;
    this.board = el('div', 'dh-board ds-score ds-vlak', this.root);
    this.board.hidden = true;
    this.feed = el('div', 'dh-feed', this.root);
    this.resultsEl = el('div', 'dh-results ds-vlak', this.root);
    this.resultsEl.hidden = true;
    this.timers = {};
  }

  // Grote titel in het midden (pixelletters, stijl B) met ondertitel. Tijden in seconden. accent = kleur van de titel
  // (of de kleur van het eerste stukje als de titel een lijst is); kicker wordt (nu) niet getoond.
  title(title, subtitle = '', { fadeIn = 0.35, stay = 2.5, fadeOut = 0.6, accent = 'geel' } = {}) {
    clearTimeout(this.timers.title);
    this.titleBox?.remove();
    const kleur = (Array.isArray(title) && Array.isArray(title[0]) && title[0][1]) || accent;
    const box = el('div', 'ds-titelblok', this.root);
    box.style.animationDuration = `${fadeIn}s`;
    box.style.transitionDuration = `${fadeIn}s`;
    box.appendChild(ds.pixel(plat(title), { kleur, hoogte: 4.4 }));
    const sub = plat(subtitle);
    if (sub) { const o = el('div', 'ds-ondertitel', box); write(o, subtitle); }
    this.titleBox = box;
    this.timers.title = setTimeout(() => {
      box.style.transitionDuration = `${fadeOut}s`;
      box.classList.add('weg');
      this.timers.titleWeg = setTimeout(() => { if (this.titleBox === box) this.titleBox = null; box.remove(); }, fadeOut * 1000 + 50);
    }, (fadeIn + stay) * 1000);
  }

  clearTitle() {
    clearTimeout(this.timers.title); clearTimeout(this.timers.titleWeg);
    this.titleBox?.remove(); this.titleBox = null;
  }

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

  // Levens: hp van max, als hartjes van 2 (halve hartjes kunnen). Doet niets als hp en max niet veranderd zijn.
  health(hp, max = 20) {
    const hearts = Math.ceil(max / 2);
    if (this.healthEl.children.length !== hearts) {
      this.healthEl.replaceChildren();
      for (let i = 0; i < hearts; i++) {
        const h = el('div', 'heart', this.healthEl);
        h.innerHTML = HEART_EMPTY + HEART_FULL;   // vaste SVG, geen invoer van buiten
      }
      this.lastHp = undefined; this.lastMax = undefined;
    }
    if (hp === this.lastHp && max === this.lastMax) return;
    this.healthEl.hidden = false;
    const kids = this.healthEl.children;
    for (let i = 0; i < kids.length; i++) {
      const f = Math.max(0, Math.min(1, (hp - i * 2) / 2));
      kids[i].lastChild.style.clipPath = `inset(0 ${(1 - f) * 100}% 0 0)`;
    }
    const left = hp / 2;   // hartjes over
    const lvl = hp <= 0 ? 0 : left <= 1 ? 3 : left <= 2 ? 2 : left <= 3 ? 1 : 0;
    this.lowEl.className = `dh-low${lvl ? ' l' + lvl : ''}`;
    this.healthEl.classList.toggle('low', lvl === 3);
    const oud = this.lastHp;
    this.lastHp = hp; this.lastMax = max;
    if (oud !== undefined && hp < oud) this.hurt(oud - hp);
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
    const uit = air >= max;
    if (uit !== this.airUit) { this.airUit = uit; this.airEl.classList.toggle('off', uit); }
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
  // Wordt alleen opnieuw opgebouwd als de inhoud echt anders is (de aanroeper mag het vaak aanroepen).
  scoreboard(data) {
    if (!data) { this.board.hidden = true; this.boardSig = null; return; }
    const sig = JSON.stringify(data);
    if (sig === this.boardSig) return;
    this.boardSig = sig;
    this.board.hidden = false;
    this.board.replaceChildren();
    const kop = el('div', 'ds-score-kop', this.board);
    if (data.logo) {
      const img = el('img', 'logo', kop);
      img.src = data.logo; img.alt = data.title || 'Disasters';
    } else kop.appendChild(ds.pixel(plat(data.title || 'Disasters'), { kleur: 'geel', hoogte: 2.1 }));
    for (const row of data.rows || []) {
      if (row === null) { el('div', 'ds-rij leeg', this.board); continue; }
      const r = el('div', 'ds-rij', this.board);
      // [label, waarde] of één tekst (string of [[tekst, kleur], ...] in een lijst van één).
      if (Array.isArray(row) && row.length === 2) {
        write(el('span', 'k', r), row[0]);
        write(el('span', 'v', r), row[1]);
      } else write(el('span', 'k', r), Array.isArray(row) ? row[0] : row);
    }
    if (data.footer) write(el('div', 'ds-score-voet', this.board), data.footer);
  }

  // Uitslag aan het eind van een ronde: { title, subtitle, rows: [[label, waarde]] }, of null om te verbergen.
  results(data) {
    if (!data) { this.resultsEl.hidden = true; return; }
    this.resultsEl.hidden = false;
    this.resultsEl.replaceChildren();
    const kleur = (Array.isArray(data.title) && Array.isArray(data.title[0]) && data.title[0][1]) || 'wit';
    this.resultsEl.appendChild(ds.pixel(plat(data.title), { kleur, hoogte: 2.6 }));
    if (data.subtitle) write(el('div', 'rs', this.resultsEl), data.subtitle);
    for (const [k, v] of data.rows || []) {
      const r = el('div', 'ds-rij', this.resultsEl);
      write(el('span', null, r), k);
      const b = el('b', null, r); write(b, v);
    }
  }

  // Bossbars bovenin (meerdere onder elkaar): hud.bossbar({ tekst, kleur, voortgang 0..1, segmenten }) -> { el, zet(v), tekst(t), weg() }.
  bossbar(opties) {
    if (!this.bossen) { this.bossen = ds.bossbars(); this.root.appendChild(this.bossen.el); }
    return this.bossen.voegToe(opties);
  }

  // Bericht linksonder (rampen, spelers die afvallen, ...). Verdwijnt na `stay` seconden.
  message(text, stay = 8) {
    const m = el('div', 'ds-chatregel', this.feed);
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
