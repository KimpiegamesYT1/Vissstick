// Gedeelde UI-stijl van Disasters ("de basis"): design tokens als CSS-variabelen, gedeelde klassen (ds-...) en
// kleine bouwfuncties voor alle onderdelen. Drie richtingen via data-thema="a|b|c" op <html> (of een container).
//  A = blokkig Minecraft, B = strak modern met pixelaccenten, C = kleurrijk gameshow/navigator.
// Alle tekst gaat via textContent (nooit HTML uit spelersnamen). Alleen CSS/DOM; animaties met transform/opacity.
// Alle maten staan in em: de schaal wordt bepaald door font-size op [data-thema] (kleiner op een liggende telefoon).

import { pixelSvg, svgUrl } from './pixeltekst.js';

export const KLEUREN = {
  wit: '#f4f6f8', grijs: '#9aa7b4', rood: '#ff5a4e', oranje: '#ffa53a', geel: '#ffd84a',
  groen: '#6fe08a', blauw: '#5ab4ff', paars: '#c48bff', cyaan: '#4fe3e0',
};
const kl = k => KLEUREN[k] || (/^#[0-9a-f]{6}$/i.test(k || '') ? k : KLEUREN.wit);

export const THEMAS = {
  a: { naam: 'A · Blokkig', accent: 'geel' },
  b: { naam: 'B · Strak', accent: 'blauw' },
  c: { naam: 'C · Gameshow', accent: 'geel' },
};
let huidig = 'a';
export const thema = () => huidig;

const CSS = `
@keyframes ds-in { from { opacity: 0; transform: translateY(.6em) } to { opacity: 1; transform: none } }
@keyframes ds-fade { from { opacity: 0 } to { opacity: 1 } }
@keyframes ds-puls { 0%,100% { transform: scale(1) } 50% { transform: scale(1.045) } }
@keyframes ds-glans { from { transform: translateX(-120%) } to { transform: translateX(220%) } }
@keyframes ds-hart { 0%,100% { transform: scale(1) } 50% { transform: scale(1.25) } }

[data-thema] { --ease: cubic-bezier(.2,.8,.2,1); --t: .14s; font-size: 14px; line-height: 1.25;
  font-family: var(--font); font-weight: var(--fw); color: var(--txt); text-shadow: var(--sh); }
@media (max-height: 520px) { [data-thema] { font-size: 11px; } }
@media (prefers-reduced-motion: reduce) { [data-thema] * { animation: none !important; transition: none !important; } }

/* ===== Thema A: blokkig ===== */
[data-thema="a"] { --font: 'DejaVu Sans Mono','Consolas','Courier New',monospace; --fw: 700; --txt: #fff;
  --sh: .12em .12em 0 #232323; --r: 0; --tr: 0; --accent: #ffd84a;
  --vlak-bg: rgba(28,24,20,.82); --vlak-bd: .22em solid #0a0a0a;
  --vlak-sh: inset .16em .16em 0 rgba(255,255,255,.2), inset -.16em -.16em 0 rgba(0,0,0,.5);
  --bw: .5em; --bar-h: 1.15em; --bar-bg: #1a1a1a; --bar-bd: .16em solid #000; --bar-r: 0;
  --knop-r: 0; --tegel-ratio: 1.25; --slot-r: 0; --paneel-pad: .9em; }
/* ===== Thema B: strak ===== */
[data-thema="b"] { --font: system-ui,'Segoe UI',Roboto,sans-serif; --fw: 600; --txt: #eef2f7;
  --sh: 0 1px 2px rgba(0,0,0,.7); --r: .7em; --tr: .6em; --accent: #5ab4ff;
  --vlak-bg: rgba(11,15,23,.84); --vlak-bd: 1px solid rgba(255,255,255,.13);
  --vlak-sh: 0 .5em 1.6em rgba(0,0,0,.4), inset 0 .15em 0 rgba(255,255,255,.05);
  --bw: .2em; --bar-h: .5em; --bar-bg: rgba(255,255,255,.14); --bar-bd: 0 solid transparent; --bar-r: 1em;
  --knop-r: .55em; --tegel-ratio: 1.25; --slot-r: .45em; --paneel-pad: 1em; }
/* ===== Thema C: gameshow ===== */
[data-thema="c"] { --font: 'Trebuchet MS','Segoe UI',system-ui,sans-serif; --fw: 800; --txt: #fff;
  --sh: 0 .13em 0 rgba(0,0,0,.6); --r: 1em; --tr: .9em; --accent: #ffd84a;
  --vlak-bg: linear-gradient(180deg, rgba(40,62,170,.9), rgba(20,28,98,.92)); --vlak-bd: .24em solid #3d8bff;
  --vlak-sh: 0 .3em 0 rgba(0,0,0,.45), inset 0 .2em 0 rgba(255,255,255,.18);
  --bw: .38em; --bar-h: 1.5em; --bar-bg: rgba(8,12,50,.8); --bar-bd: .2em solid #fff; --bar-r: 1em;
  --knop-r: 1em; --tegel-ratio: 1.05; --slot-r: .7em; --paneel-pad: 1em; }

/* ===== lagen en vlakken ===== */
.ds-laag { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
.ds-laag > * { pointer-events: none; }
.ds-laag > .ds-klik, .ds-laag .ds-klik { pointer-events: auto; }
.ds-vlak { background: var(--vlak-bg); border: var(--vlak-bd); border-radius: var(--r); box-shadow: var(--vlak-sh); }
.ds-mid { position: absolute; left: 50%; transform: translateX(-50%); }
.ds-in { animation: ds-in .35s var(--ease) both; }
.ds-pix { display: block; height: auto; image-rendering: pixelated; user-select: none; -webkit-user-drag: none; }
.ds-kleur { color: var(--k); }

/* ===== titel + ondertitel ===== */
.ds-titelblok { position: absolute; left: 50%; top: max(16%, 7.4em); transform: translateX(-50%); width: 92%; text-align: center; animation: ds-fade .4s both; }
.ds-titelblok .ds-pix { margin: 0 auto; filter: drop-shadow(0 .25em 0 rgba(0,0,0,.35)); }
.ds-ondertitel { margin-top: .3em; font-size: 1.5em; color: var(--k, #fff); }
[data-thema="b"] .ds-ondertitel { font-weight: 500; letter-spacing: .12em; text-transform: uppercase; font-size: 1.05em; color: #dfe7f1; }
[data-thema="c"] .ds-ondertitel { font-style: italic; font-size: 1.7em; }

/* ===== bossbars ===== */
.ds-bossen { position: absolute; left: 50%; top: .6em; transform: translateX(-50%); width: min(30em, 66%); display: flex; flex-direction: column; gap: .5em; }
.ds-boss { animation: ds-in .3s var(--ease) both; }
.ds-boss-tekst { text-align: center; font-size: 1em; margin-bottom: .25em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ds-boss-spoor { position: relative; height: var(--bar-h); background: var(--bar-bg); border: var(--bar-bd); border-radius: var(--bar-r); overflow: hidden; box-sizing: content-box; }
.ds-boss-vul { position: absolute; inset: 0; transform-origin: left center; transition: transform .35s var(--ease);
  background: linear-gradient(180deg, color-mix(in srgb, var(--k) 70%, #fff) 0, var(--k) 45%, color-mix(in srgb, var(--k) 70%, #000) 100%); }
.ds-boss-seg { position: absolute; inset: 0; background: repeating-linear-gradient(90deg, transparent 0, transparent calc(100% / var(--n) - .16em), rgba(0,0,0,.75) calc(100% / var(--n) - .16em), rgba(0,0,0,.75) calc(100% / var(--n))); }
[data-thema="c"] .ds-boss-spoor::after { content: ''; position: absolute; left: .4em; right: .4em; top: .15em; height: .35em; border-radius: 1em; background: rgba(255,255,255,.45); }
[data-thema="c"] .ds-boss-tekst { font-size: 1.15em; }
[data-thema="b"] .ds-boss-tekst { font-size: .95em; opacity: .95; }

/* ===== scoreboard ===== */
.ds-score { animation: ds-fade .4s both; position: absolute; right: .7em; top: 50%; transform: translateY(-50%); width: 15.5em; padding: .55em .75em .65em; }
.ds-score-kop { padding-bottom: .45em; margin-bottom: .45em; border-bottom: .12em solid rgba(255,255,255,.18); }
.ds-score-kop .ds-pix { margin: 0 auto; }
.ds-rij { display: flex; justify-content: space-between; gap: .8em; font-size: .92em; }
.ds-rij b { color: var(--k, var(--accent)); font-weight: inherit; }
.ds-rij.leeg { height: .6em; }
.ds-score-voet { margin-top: .5em; font-size: .78em; opacity: .65; text-align: center; }
[data-thema="b"] .ds-score { border-top: .18em solid var(--accent); }
[data-thema="c"] .ds-score-kop { border-bottom: .18em dashed rgba(255,255,255,.35); }

/* ===== actiebalk, chat, levens ===== */
.ds-actie { position: absolute; left: 50%; bottom: 6.2em; transform: translateX(-50%); font-size: 1.1em; white-space: nowrap; max-width: 96%; overflow: hidden; text-overflow: ellipsis; animation: ds-fade .3s both; }
.ds-chat { position: absolute; left: .6em; bottom: 6.4em; width: min(26em, 44%); display: flex; flex-direction: column; gap: .12em; }
.ds-chatregel { padding: .15em .55em; background: rgba(0,0,0,.42); font-size: .88em; animation: ds-in .25s var(--ease) both; }
[data-thema="b"] .ds-chatregel { border-radius: .35em; background: rgba(8,12,20,.6); }
[data-thema="c"] .ds-chatregel { border-radius: .6em; background: rgba(15,22,80,.65); }
.ds-levens { position: absolute; left: 50%; bottom: 4.15em; transform: translateX(-50%); display: flex; gap: .15em; font-size: 1.1em; line-height: 1; }
.ds-hart { color: #ff4d4d; text-shadow: .08em .08em 0 #3a0000; }
.ds-hart.leeg { color: #3a3a3a; }
.ds-levens.laag .ds-hart:not(.leeg) { animation: ds-hart .8s ease-in-out infinite; }

/* ===== knoppen ===== */
.ds-knop { --kn: #4cb85d; position: relative; overflow: hidden; display: inline-flex; align-items: center; justify-content: center; gap: .5em;
  min-height: 2.9em; min-width: 3em; padding: .45em 1.3em; font: inherit; color: #fff; text-shadow: var(--sh); cursor: pointer; touch-action: manipulation;
  border-radius: var(--knop-r); transition: transform var(--t) var(--ease), filter var(--t); -webkit-tap-highlight-color: transparent; }
.ds-knop.primair { --kn: #3fae56; } .ds-knop.secundair { --kn: #5d6672; } .ds-knop.gevaar { --kn: #d9473f; }
.ds-knop:hover { filter: brightness(1.12); } .ds-knop:active { transform: translateY(.12em) scale(.98); }
.ds-knop:focus-visible, .ds-tegel:focus-visible, .ds-schakelaar:focus-visible, .ds-slot:focus-visible { outline: .2em solid #fff; outline-offset: .15em; }
.ds-knop[disabled] { opacity: .45; cursor: not-allowed; filter: grayscale(.6); }
.ds-knop.groot { font-size: 1.6em; min-height: 2.6em; padding: .4em 1.6em; }
[data-thema="a"] .ds-knop { background: var(--kn); border: .2em solid #0a0a0a;
  box-shadow: inset .18em .18em 0 rgba(255,255,255,.4), inset -.18em -.18em 0 rgba(0,0,0,.4); }
[data-thema="a"] .ds-knop:hover { box-shadow: inset .18em .18em 0 rgba(255,255,255,.55), inset -.18em -.18em 0 rgba(0,0,0,.35); }
[data-thema="b"] .ds-knop { background: color-mix(in srgb, var(--kn) 85%, transparent); border: 1px solid color-mix(in srgb, var(--kn) 60%, #fff); font-weight: 600; box-shadow: 0 .2em .7em rgba(0,0,0,.3); }
[data-thema="c"] .ds-knop { background: linear-gradient(180deg, color-mix(in srgb, var(--kn) 70%, #fff), var(--kn) 55%); border: .2em solid #fff;
  box-shadow: 0 .3em 0 color-mix(in srgb, var(--kn) 50%, #000), 0 .5em .6em rgba(0,0,0,.3); text-transform: uppercase; letter-spacing: .04em; }
[data-thema="c"] .ds-knop:active { box-shadow: 0 .1em 0 color-mix(in srgb, var(--kn) 50%, #000); transform: translateY(.2em); }
.ds-knop.puls { animation: ds-puls 1.6s ease-in-out infinite; }
.ds-knop.puls::after { content: ''; position: absolute; top: 0; bottom: 0; width: 30%; left: 0; background: linear-gradient(90deg, transparent, rgba(255,255,255,.35), transparent); animation: ds-glans 2.4s linear infinite; }
.ds-sluit { --kn: #2f7be5; width: 2.6em; height: 2.6em; min-width: 0; min-height: 0; padding: 0; flex: none; border-radius: 50%; font-size: 1.1em; }
[data-thema="a"] .ds-sluit { --kn: #b83a32; border-radius: 0; }
[data-thema="b"] .ds-sluit { --kn: #3a4458; }
[data-thema="c"] .ds-sluit { --kn: #2f7be5; }

/* ===== menupaneel + tegels ===== */
.ds-paneel { width: min(46em, 96%); padding: var(--paneel-pad); animation: ds-in .3s var(--ease) both; box-sizing: border-box; }
.ds-paneel-kop { display: flex; align-items: center; justify-content: space-between; gap: 1em; margin-bottom: .8em; }
.ds-paneel-kop .ds-pix { filter: drop-shadow(0 .2em 0 rgba(0,0,0,.35)); }
.ds-paneel-voet { margin-top: .9em; display: flex; flex-direction: column; gap: .5em; }
.ds-raster { display: grid; grid-template-columns: repeat(auto-fill, minmax(9.2em, 1fr)); gap: .8em; }
.ds-raster.een { grid-template-columns: minmax(10em, 15em); justify-content: center; }
.ds-tegel { --k: #ffa53a; position: relative; display: block; padding: 0; margin: 0; width: 100%; aspect-ratio: var(--tegel-ratio); min-height: 6.4em; font: inherit; color: #fff; text-shadow: var(--sh);
  background: #1b1b1b; cursor: pointer; overflow: hidden; border-radius: var(--tr); border: var(--bw) solid var(--k); touch-action: manipulation; -webkit-tap-highlight-color: transparent;
  box-shadow: inset 0 0 0 .16em color-mix(in srgb, var(--k) 55%, #fff), 0 .3em 0 color-mix(in srgb, var(--k) 40%, #000);
  transition: transform var(--t) var(--ease), filter var(--t); }
.ds-tegel:hover, .ds-tegel:focus-visible { transform: translateY(-.2em) scale(1.03); filter: brightness(1.1); z-index: 1; }
.ds-tegel:active { transform: scale(.98); }
.ds-tegel[aria-pressed="true"] { outline: .22em solid #fff; outline-offset: .12em; }
.ds-tegel[aria-pressed="true"]::after { content: '\\2713'; position: absolute; left: .35em; top: .25em; width: 1.5em; height: 1.5em; line-height: 1.5em; text-align: center; background: #3fae56; border: .12em solid #fff; border-radius: var(--knop-r); font-size: .95em; z-index: 3; }
.ds-tegel[disabled] { filter: grayscale(.85) brightness(.7); cursor: not-allowed; transform: none; }
.ds-beeld { position: absolute; inset: 0; }
.ds-tegel-naam { position: absolute; left: .45em; right: .45em; bottom: .4em; z-index: 2; text-align: left; }
.ds-tegel-naam .ds-pix { max-width: 100%; filter: drop-shadow(0 .15em 0 rgba(0,0,0,.45)); }
.ds-tegel::before { content: ''; position: absolute; inset: 0; z-index: 1; background: linear-gradient(180deg, transparent 45%, rgba(0,0,0,.6)); }
.ds-badge { position: absolute; right: .35em; top: .35em; z-index: 3; padding: .15em .6em; font-size: .78em; background: rgba(10,10,14,.82); border: .12em solid var(--k); border-radius: var(--knop-r); white-space: nowrap; }
[data-thema="b"] .ds-tegel { box-shadow: 0 .4em 1em rgba(0,0,0,.35), inset 0 0 0 1px rgba(255,255,255,.2); }
[data-thema="b"] .ds-badge { border: 0; background: rgba(8,12,20,.85); font-weight: 600; }
[data-thema="c"] .ds-tegel:hover, [data-thema="c"] .ds-tegel:focus-visible { transform: translateY(-.25em) rotate(-1.5deg) scale(1.05); }
[data-thema="c"] .ds-badge { background: var(--k); color: #1a1a1a; text-shadow: none; border-color: #fff; }

/* ===== lijstregels / schakelaars ===== */
.ds-lijst { display: flex; flex-direction: column; gap: .35em; }
.ds-lijstregel { display: flex; align-items: center; justify-content: space-between; gap: 1em; min-height: 3em; padding: .35em .8em; background: rgba(255,255,255,.07); border-radius: var(--knop-r); }
.ds-lijstregel small { display: block; font-size: .78em; opacity: .65; font-weight: 500; }
.ds-schakelaar { position: relative; flex: none; width: 3.6em; height: 2em; padding: 0; margin: 0; border: .15em solid #000; background: #55585e; border-radius: var(--knop-r); cursor: pointer; transition: background var(--t); touch-action: manipulation; }
.ds-schakelaar::before { content: ''; position: absolute; left: .1em; top: .1em; width: 1.3em; height: 1.3em; background: #fff; border-radius: calc(var(--knop-r) * .6); transition: transform var(--t) var(--ease); }
.ds-schakelaar[aria-checked="true"] { background: #3fae56; }
.ds-schakelaar[aria-checked="true"]::before { transform: translateX(1.6em); }
[data-thema="b"] .ds-schakelaar { border: 1px solid rgba(255,255,255,.3); border-radius: 2em; } [data-thema="b"] .ds-schakelaar::before { border-radius: 50%; }
[data-thema="c"] .ds-schakelaar { border-color: #fff; border-radius: 2em; } [data-thema="c"] .ds-schakelaar::before { border-radius: 50%; }
[data-thema="b"] .ds-lijstregel { border: 1px solid rgba(255,255,255,.08); }
[data-thema="c"] .ds-lijstregel { background: rgba(0,0,60,.35); border: .14em solid rgba(255,255,255,.25); }

/* ===== aftelbalk + laadbalk ===== */
.ds-aftel { display: flex; flex-direction: column; gap: .3em; }
.ds-aftel-tekst { display: flex; justify-content: space-between; font-size: .95em; }
.ds-aftel-tekst .tijd { color: var(--accent); }
.ds-aftel-spoor, .ds-laad-spoor { position: relative; height: calc(var(--bar-h) * .9); background: var(--bar-bg); border: var(--bar-bd); border-radius: var(--bar-r); overflow: hidden; box-sizing: content-box; }
.ds-aftel-vul, .ds-laad-vul { position: absolute; inset: 0; transform-origin: left center; background: linear-gradient(180deg, color-mix(in srgb, var(--k, #6fe08a) 70%, #fff), var(--k, #6fe08a) 50%, color-mix(in srgb, var(--k, #6fe08a) 70%, #000)); }
.ds-aftel-vul { animation: ds-leeg var(--duur, 10s) linear forwards; }
@keyframes ds-leeg { from { transform: scaleX(1) } to { transform: scaleX(0) } }
.ds-laad { width: min(26em, 86%); display: flex; flex-direction: column; gap: .5em; text-align: center; }
.ds-laad-vul { transition: transform .3s linear; }
.ds-laad-spoor { height: var(--bar-h); }
[data-thema="b"] .ds-laad-spoor, [data-thema="b"] .ds-aftel-spoor { height: .5em; }
[data-thema="c"] .ds-aftel-spoor::after, [data-thema="c"] .ds-laad-spoor::after { content: ''; position: absolute; left: .4em; right: .4em; top: .15em; height: .3em; border-radius: 1em; background: rgba(255,255,255,.4); }

/* ===== hotbar (toeschouwer) ===== */
.ds-hotbar { position: absolute; left: 50%; bottom: .5em; transform: translateX(-50%); display: flex; gap: .3em; padding: .3em; }
.ds-slot { position: relative; width: 3.3em; padding: 0; margin: 0; font: inherit; color: inherit; text-shadow: inherit; cursor: pointer; background: rgba(0,0,0,.45); border: .16em solid #000; border-radius: var(--slot-r);
  height: 3.3em; transition: transform var(--t) var(--ease); touch-action: manipulation; -webkit-tap-highlight-color: transparent; box-shadow: inset .14em .14em 0 rgba(255,255,255,.16), inset -.14em -.14em 0 rgba(0,0,0,.4); }
.ds-slot:hover { transform: translateY(-.15em); }
.ds-slot.gekozen { border-color: #fff; transform: translateY(-.35em); box-shadow: 0 0 0 .16em var(--accent); }
.ds-slot.leeg { opacity: .35; cursor: default; }
.ds-slot-nr { position: absolute; left: .25em; top: .05em; font-size: .7em; z-index: 2; opacity: .9; }
.ds-gezicht { position: absolute; inset: .45em .4em .35em; background: var(--huid, #c58b64); border-radius: calc(var(--slot-r) * .3);
  background-image: linear-gradient(var(--haar,#3b2a1c), var(--haar,#3b2a1c)), linear-gradient(#1c2230,#1c2230), linear-gradient(#1c2230,#1c2230), linear-gradient(rgba(0,0,0,.3),rgba(0,0,0,.3));
  background-size: 100% 30%, 20% 14%, 20% 14%, 28% 8%; background-position: 0 0, 18% 52%, 82% 52%, 50% 88%; background-repeat: no-repeat; }
.ds-hotbar-naam { position: absolute; left: 50%; bottom: calc(100% + .15em); transform: translateX(-50%); white-space: nowrap; font-size: .85em; padding: .1em .6em; background: rgba(0,0,0,.6); border-radius: var(--knop-r); }
[data-thema="b"] .ds-slot { border: 1px solid rgba(255,255,255,.25); } [data-thema="b"] .ds-slot.gekozen { border-color: var(--accent); box-shadow: 0 0 0 .14em var(--accent); }
[data-thema="c"] .ds-slot { border: .18em solid #fff; background: rgba(20,30,110,.7); } [data-thema="c"] .ds-slot.gekozen { background: #2f7be5; box-shadow: 0 .3em 0 rgba(0,0,0,.4), 0 0 0 .16em var(--accent); }

/* ===== naamkaartje ===== */
.ds-kaartje { display: inline-flex; flex-direction: column; align-items: center; gap: .2em; }
.ds-kaartje-naam { color: var(--k); padding: .15em .75em; background: rgba(0,0,0,.55); border-radius: var(--knop-r); font-size: .95em; white-space: nowrap; }
.ds-kaartje-hp { width: 7em; height: .5em; background: var(--bar-bg); border: .1em solid #000; border-radius: var(--bar-r); overflow: hidden; }
.ds-kaartje-hp i { display: block; height: 100%; transform-origin: left; background: linear-gradient(#ff8a80, #e0332a); }
[data-thema="a"] .ds-kaartje-naam { border: .12em solid #000; } [data-thema="c"] .ds-kaartje-naam { background: var(--k); color: #151515; text-shadow: none; border: .15em solid #fff; }

/* ===== startscherm ===== */
.ds-start { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1em; text-align: center; padding: 1em; box-sizing: border-box;
  background: radial-gradient(ellipse at center, rgba(8,10,18,.55), rgba(5,6,12,.9)); animation: ds-in .4s var(--ease) both; }
.ds-start .ds-pix { filter: drop-shadow(0 .3em 0 rgba(0,0,0,.4)); }
.ds-start-hint { font-size: .95em; opacity: .75; font-weight: 500; }
.ds-start-sub { font-size: .8em; opacity: .55; font-weight: 500; }
[data-thema="c"] .ds-start { background: radial-gradient(ellipse at center, rgba(30,50,160,.5), rgba(6,8,40,.92)); }
`;

// ===== kleine helpers =====
function el(tag, klasse, tekst) {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (tekst != null) e.textContent = tekst;
  return e;
}

// Tekst (string of [[tekst, kleur], ...]) veilig in een element zetten.
export function zetTekst(e, tekst) {
  e.textContent = '';
  if (!Array.isArray(tekst)) { e.textContent = tekst == null ? '' : String(tekst); return e; }
  for (const [t, k] of tekst) {
    const s = document.createElement('span');
    s.textContent = t;
    if (k) s.style.color = kl(k);
    e.appendChild(s);
  }
  return e;
}

export function init(t = 'a') {
  if (!document.getElementById('ds-stijl')) {
    const s = document.createElement('style'); s.id = 'ds-stijl'; s.textContent = CSS; document.head.appendChild(s);
  }
  zetThema(t);
}
export function zetThema(t, wortel = document.documentElement) {
  if (!THEMAS[t]) t = 'a';
  huidig = t; wortel.dataset.thema = t;
}

const cache = new Map();
// Titel in pixelletters als <img>. hoogte in em; breedte volgt de verhouding maar past zich aan (max 100%).
export function pixel(tekst, { kleur = 'geel', hoogte = 3, stops, schade } = {}) {
  const sleutel = [tekst, kleur, hoogte, JSON.stringify(stops), huidig].join('|');
  let c = cache.get(sleutel);
  if (!c) {
    const stopsT = stops || (huidig === 'c' ? [[0, '#fffbe0'], [0.4, mixHex(kl(kleur), '#ffffff', .25)], [1, kl(kleur)]] : undefined);
    const svg = pixelSvg(tekst, { color: kl(kleur), stops: stopsT, schade });
    const m = /viewBox="0 0 (\d+) (\d+)"/.exec(svg);
    c = { url: svgUrl(svg), r: m[1] / m[2] }; cache.set(sleutel, c);
  }
  const img = el('img', 'ds-pix'); img.src = c.url; img.alt = tekst; img.draggable = false;
  img.style.width = `min(${(c.r * hoogte).toFixed(2)}em, 100%)`;
  return img;
}
function mixHex(a, b, t) {
  const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), [x, y] = [p(a), p(b)];
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

// Laag waar HUD-onderdelen in komen (position: absolute; inset: 0). Zet hem in een fixed/relatieve container.
export const laag = () => el('div', 'ds-laag');

// ===== titel + ondertitel =====
export function titel({ tekst, onder, kleur = 'geel', hoogte = 4.6 }) {
  const e = el('div', 'ds-titelblok');
  e.appendChild(pixel(tekst, { kleur, hoogte }));
  if (onder) { const o = el('div', 'ds-ondertitel'); o.style.setProperty('--k', kl(kleur === 'geel' ? 'wit' : kleur)); zetTekst(o, onder); e.appendChild(o); }
  return e;
}

// ===== bossbars: bossbars() geeft een stapel; stapel.voegToe({tekst, kleur, voortgang 0..1, segmenten}) → {el, zet(v), tekst(t), weg()} =====
export function bossbars() {
  const e = el('div', 'ds-bossen');
  const voegToe = ({ tekst, kleur = 'rood', voortgang = 1, segmenten = 0 }) => {
    const b = el('div', 'ds-boss'), tk = el('div', 'ds-boss-tekst'), sp = el('div', 'ds-boss-spoor'), vul = el('div', 'ds-boss-vul');
    b.style.setProperty('--k', kl(kleur)); zetTekst(tk, tekst); sp.appendChild(vul);
    if (segmenten > 1) { const s = el('div', 'ds-boss-seg'); s.style.setProperty('--n', segmenten); sp.appendChild(s); }
    b.append(tk, sp); e.appendChild(b);
    const zet = v => { vul.style.transform = `scaleX(${Math.max(0, Math.min(1, v))})`; }; zet(voortgang);
    return { el: b, zet, tekst: t => zetTekst(tk, t), weg: () => b.remove() };
  };
  return { el: e, voegToe };
}

// ===== scoreboard: {titel, regels: [[label, waarde, kleur?] | null | 'tekst'], voet} → {el, zet(regels)} =====
export function scoreboard({ titel: t = 'Disasters', regels = [], voet }) {
  const e = el('div', 'ds-score ds-vlak'), kop = el('div', 'ds-score-kop'), body = el('div');
  kop.appendChild(pixel(t, { kleur: 'geel', hoogte: 2.1 })); e.append(kop, body);
  const zet = rs => {
    body.textContent = '';
    for (const r of rs) {
      if (r == null) { body.appendChild(el('div', 'ds-rij leeg')); continue; }
      const rij = el('div', 'ds-rij');
      if (typeof r === 'string') { rij.textContent = r; } else {
        rij.appendChild(el('span', '', r[0])); const b = el('b', '', r[1]); if (r[2]) b.style.setProperty('--k', kl(r[2])); rij.appendChild(b);
      }
      body.appendChild(rij);
    }
  };
  zet(regels);
  if (voet) e.appendChild(el('div', 'ds-score-voet', voet));
  return { el: e, zet };
}

// ===== actiebalk, chat, levens =====
export function actiebalk(tekst) { return zetTekst(el('div', 'ds-actie'), tekst); }
export function chat(regels = []) {
  const e = el('div', 'ds-chat');
  const voegToe = t => { const r = zetTekst(el('div', 'ds-chatregel'), t); e.appendChild(r); while (e.children.length > 6) e.firstChild.remove(); return r; };
  regels.forEach(voegToe);
  return { el: e, voegToe };
}
export function levens(hp = 10, max = 10) {
  const e = el('div', 'ds-levens' + (hp <= 3 ? ' laag' : ''));
  for (let i = 0; i < max; i++) e.appendChild(el('span', 'ds-hart' + (i < hp ? '' : ' leeg'), '♥'));
  return e;
}

// ===== knop: soort 'primair' | 'secundair' | 'gevaar' =====
export function knop({ tekst, soort = 'primair', onKlik, groot = false, puls = false, uit = false }) {
  const b = el('button', `ds-knop ${soort}${groot ? ' groot' : ''}${puls ? ' puls' : ''}`); b.type = 'button';
  zetTekst(b, tekst); if (uit) b.disabled = true; if (onKlik) b.addEventListener('click', onKlik);
  return b;
}
export const sluitknop = onKlik => { const b = knop({ tekst: '✕', soort: 'secundair', onKlik }); b.classList.add('ds-sluit'); b.setAttribute('aria-label', 'Sluiten'); return b; };

// ===== tegel: {naam, kleur, beeld (url | {soort}), badge, geselecteerd, uit, onKies} → knop-element; .zetBadge(t), .kies(bool) =====
export function plaatshouder(kleur = 'oranje', soort = 0) {
  const k = kl(kleur), d = el('div', 'ds-beeld');
  const s = (x, w, h, c) => `linear-gradient(${c},${c}) ${x}% 100% / ${w}% ${h}% no-repeat`;
  const lucht = `linear-gradient(180deg, ${mixHex(k, '#ffffff', .55)}, ${mixHex(k, '#ffffff', .15)} 60%, ${mixHex(k, '#000000', .35)})`;
  const sets = [
    [s(8, 18, 55, '#1d2230'), s(30, 14, 75, '#262d40'), s(50, 20, 48, '#1d2230'), s(74, 16, 68, '#2a3248'), s(92, 12, 40, '#1d2230')],
    [s(0, 30, 35, '#223'), s(34, 22, 62, '#2c3350'), s(62, 38, 28, '#1b2030')],
    [s(5, 12, 70, '#242b3d'), s(22, 12, 50, '#1b2030'), s(40, 12, 82, '#2f3752'), s(58, 12, 58, '#1b2030'), s(76, 12, 66, '#242b3d')],
  ][soort % 3];
  d.style.background = [...sets, 'linear-gradient(0deg,#0006 0 12%,transparent 12%)', lucht].join(',');
  return d;
}
export function tegel({ naam, kleur = 'oranje', beeld, badge, geselecteerd = false, uit = false, onKies, soort = 0 }) {
  const b = el('button', 'ds-tegel'); b.type = 'button'; b.style.setProperty('--k', kl(kleur));
  if (typeof beeld === 'string') { const d = el('div', 'ds-beeld'); d.style.background = `center / cover url("${beeld.replace(/"/g, '')}")`; b.appendChild(d); } else b.appendChild(plaatshouder(kleur, soort));
  const n = el('div', 'ds-tegel-naam'); n.appendChild(pixel(naam, { kleur: 'wit', hoogte: 1.5 })); b.appendChild(n);
  let bd = null;
  b.zetBadge = t => { if (!t) { bd?.remove(); bd = null; return; } if (!bd) { bd = el('span', 'ds-badge'); b.appendChild(bd); } bd.textContent = t; };
  b.zetBadge(badge);
  b.kies = v => b.setAttribute('aria-pressed', v ? 'true' : 'false'); b.kies(geselecteerd);
  b.setAttribute('aria-label', naam); if (uit) b.disabled = true; if (onKies) b.addEventListener('click', () => onKies(b));
  return b;
}
export function raster(tegels, { een = false } = {}) {
  const r = el('div', 'ds-raster' + (een ? ' een' : '')); r.setAttribute('role', 'group');
  tegels.forEach(t => r.appendChild(t)); return r;
}

// ===== menupaneel: {titel, kleur, onSluit, inhoud: [elementen], voet: [elementen]} → {el, body, voet} met pijltjestoetsen/Esc =====
export function paneel({ titel: t, kleur = 'wit', onSluit, inhoud = [], voet = [] }) {
  const e = el('div', 'ds-paneel ds-vlak ds-klik'), kop = el('div', 'ds-paneel-kop'), body = el('div'), v = el('div', 'ds-paneel-voet');
  e.setAttribute('role', 'dialog'); e.setAttribute('aria-label', t);
  kop.appendChild(pixel(t, { kleur, hoogte: 2.4 }));
  if (onSluit) kop.appendChild(sluitknop(onSluit));
  inhoud.forEach(x => body.appendChild(x)); voet.forEach(x => v.appendChild(x));
  e.append(kop, body); if (voet.length) e.appendChild(v);
  e.addEventListener('keydown', ev => {
    if (ev.key === 'Escape' && onSluit) { ev.preventDefault(); onSluit(); return; }
    const k = ev.key, pijl = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -2, ArrowDown: 2 }[k];
    if (!pijl) return;
    const items = [...e.querySelectorAll('.ds-tegel:not([disabled]), .ds-knop:not([disabled]), .ds-schakelaar')];
    const i = items.indexOf(document.activeElement); if (i < 0) return;
    ev.preventDefault();
    let n = i;
    if (Math.abs(pijl) === 1) n = i + pijl; else { // omhoog/omlaag: dichtstbijzijnde item in de volgende/vorige rij
      const r = items[i].getBoundingClientRect(), op = pijl < 0;
      let beste = null, bd = 1e9;
      items.forEach((it, j) => { const q = it.getBoundingClientRect(); const dy = op ? r.top - q.top : q.top - r.top;
        if (dy > r.height / 2) { const d = dy * 4 + Math.abs(q.left - r.left); if (d < bd) { bd = d; beste = j; } } });
      if (beste != null) n = beste;
    }
    items[Math.max(0, Math.min(items.length - 1, n))]?.focus();
  });
  return { el: e, body, voet: v, focus: () => (e.querySelector('.ds-tegel[aria-pressed="true"], .ds-tegel, .ds-knop') || e).focus() };
}

// ===== schakelaar met lijstregel: {label, uitleg, waarde, onWissel} =====
export function lijstregel({ label, uitleg, waarde = false, onWissel }) {
  const r = el('div', 'ds-lijstregel'), t = el('div'); t.appendChild(el('span', '', label)); if (uitleg) t.appendChild(el('small', '', uitleg));
  const s = el('button', 'ds-schakelaar'); s.type = 'button'; s.setAttribute('role', 'switch'); s.setAttribute('aria-label', label);
  const zet = v => { s.setAttribute('aria-checked', v ? 'true' : 'false'); };
  zet(waarde); s.addEventListener('click', () => { const v = s.getAttribute('aria-checked') !== 'true'; zet(v); onWissel?.(v); });
  r.append(t, s); r.addEventListener('click', ev => { if (ev.target === r || r.contains(ev.target) && ev.target !== s) s.click(); });
  return r;
}
export const lijst = regels => { const l = el('div', 'ds-lijst'); regels.forEach(r => l.appendChild(r)); return l; };

// ===== aftelbalk: {tekst, duur (s), kleur, opKlaar} → {el, start(duur)} =====
export function aftelbalk({ tekst = 'Stemmen sluiten', duur = 10, kleur = 'groen', opKlaar }) {
  const e = el('div', 'ds-aftel'), t = el('div', 'ds-aftel-tekst'), l = el('span', '', tekst), tijd = el('span', 'tijd'), sp = el('div', 'ds-aftel-spoor'), vul = el('div', 'ds-aftel-vul');
  e.style.setProperty('--k', kl(kleur)); t.append(l, tijd); sp.appendChild(vul); e.append(t, sp);
  let iv = 0;
  const start = d => {
    clearInterval(iv); let rest = d;
    const toon = () => { tijd.textContent = `${Math.floor(rest / 60)}:${String(rest % 60).padStart(2, '0')}`; }; toon();
    vul.style.animation = 'none'; void vul.offsetWidth; vul.style.setProperty('--duur', d + 's'); vul.style.animation = '';
    iv = setInterval(() => { rest--; toon(); if (rest <= 0) { clearInterval(iv); opKlaar?.(); } }, 1000);
  };
  start(duur);
  return { el: e, start, stop: () => clearInterval(iv) };
}

// ===== laadbalk: {tekst, voortgang} → {el, zet(v, tekst?)} =====
export function laadbalk({ tekst = 'Wereld laden...', voortgang = 0, kleur = 'geel' }) {
  const e = el('div', 'ds-laad'), t = el('div', '', tekst), sp = el('div', 'ds-laad-spoor'), vul = el('div', 'ds-laad-vul');
  e.style.setProperty('--k', kl(kleur)); sp.appendChild(vul); e.append(t, sp);
  const zet = (v, tk) => { vul.style.transform = `scaleX(${Math.max(0, Math.min(1, v))})`; if (tk) t.textContent = tk; }; zet(voortgang);
  return { el: e, zet };
}

// ===== hotbar met gezichten (toeschouwer): {spelers: [{naam, huid?, haar?} | null] (max 10), gekozen, onKies(i)} → {el, kies(i)} =====
const HUIDEN = ['#c58b64', '#e8b98f', '#8d5a3b', '#f0c9a0', '#b07a52'], HAREN = ['#3b2a1c', '#e0b84a', '#1c1c1c', '#8a3a1c', '#6b6b78'];
export function hotbar({ spelers = [], gekozen = 0, onKies }) {
  const e = el('div', 'ds-hotbar ds-vlak ds-klik'), naam = el('div', 'ds-hotbar-naam'), slots = [];
  for (let i = 0; i < 10; i++) {
    const sp = spelers[i], b = el('button', 'ds-slot' + (sp ? '' : ' leeg')); b.type = 'button';
    b.appendChild(el('span', 'ds-slot-nr', String((i + 1) % 10)));
    if (sp) { const g = el('div', 'ds-gezicht'); g.style.setProperty('--huid', sp.huid || HUIDEN[i % 5]); g.style.setProperty('--haar', sp.haar || HAREN[(i * 2) % 5]); b.appendChild(g); b.setAttribute('aria-label', sp.naam); b.addEventListener('click', () => kies(i)); } else b.disabled = true;
    slots.push(b); e.appendChild(b);
  }
  function kies(i) {
    slots.forEach((s, j) => s.classList.toggle('gekozen', j === i));
    const sp = spelers[i]; naam.textContent = sp ? sp.naam : ''; naam.style.display = sp ? '' : 'none';
    if (sp) slots[i].appendChild(naam); onKies?.(i);
  }
  kies(gekozen);
  return { el: e, kies };
}

// ===== naamkaartje boven een speler: {naam, kleur, hp 0..1} =====
export function naamkaartje({ naam, kleur = 'wit', hp }) {
  const e = el('div', 'ds-kaartje'), n = el('div', 'ds-kaartje-naam', naam); n.style.setProperty('--k', kl(kleur)); e.appendChild(n);
  if (hp != null) { const b = el('div', 'ds-kaartje-hp'), i = el('i'); i.style.transform = `scaleX(${hp})`; b.appendChild(i); e.appendChild(b); }
  return e;
}

// ===== startscherm: soort 'pc' ("Klik om te spelen") of 'mobiel' ("Start mobiele weergave") =====
export function startscherm({ soort = 'pc', onStart }) {
  const e = el('div', 'ds-start ds-klik');
  e.appendChild(pixel('Disasters', { kleur: 'geel', hoogte: 4.4 }));
  const mob = soort === 'mobiel';
  const k = knop({ tekst: mob ? 'Start mobiele weergave' : 'Klik om te spelen', groot: true, puls: true, onKlik: onStart });
  e.appendChild(k);
  e.appendChild(el('div', 'ds-start-hint', mob ? 'Volledig scherm en liggend' : 'Je muis wordt vastgezet in het spel'));
  e.appendChild(el('div', 'ds-start-sub', mob ? 'Draai je telefoon als hij niet vanzelf kantelt' : 'Druk op Esc om je muis weer vrij te maken'));
  return e;
}
