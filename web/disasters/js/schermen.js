// Alle schermen van het rondeverloop van Disasters, in stijl B (strak): startscherm, mapstemmen, laadscherm,
// verspreiden, spel (bossbar + toeschouwer), uitslag en verbindingsmeldingen. Gebouwd met de componenten uit stijl.js.
//
//   const sch = new Schermen({ mobiel, opStart(), opStem(mapId), opTeleport(spelerId), opModus(), opNpcs(aan), opNieuw() });
//   sch.kijkModus(volgen, naam)  toeschouwer: toont of 'speler volgen' (toets 0) aan staat, en wie je volgt
//   sch.verbinding(status)      'verbinden' | 'open' | 'weg' | 'elders' | 'vol' | 'vervangen' | 'inactief' | 'gesloten'
//   sch.toestand(t, resterend)  lobby-snapshot + seconden tot het einde van de fase (vaak aanroepen is goedkoop)
//   sch.laden(voortgang, tekst) 0..1 tijdens het laden van een map
//   sch.uitslag(m)              uitslag-bericht van de server
//   Ben je alleen na het stemmen (snapshot: npcVraag), dan vraagt een popup of je met NPC's wilt spelen (docs/disasters/npcs.md).
//   sch.gestart                 true na het startscherm
//   sch.blokkeertInvoer         true als er een menu open staat dat muis/toetsen nodig heeft
//
// Alles komt via textContent (spelersnamen zijn onbetrouwbaar). Er wordt niets per frame opgebouwd: toestand()
// vergelijkt en past alleen aan wat verandert; het aftellen werkt alleen tekst en balkbreedte bij.

import * as ds from './stijl.js';

const CSS = `
.sch { position: fixed; z-index: 40; }
.sch [hidden] { display: none !important; }
.sch-s { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; padding: .6em; box-sizing: border-box; }
.sch-dim { background: radial-gradient(ellipse at center, rgba(8,10,18,.5), rgba(5,6,12,.78)); animation: ds-fade .3s both; }
.sch-dim.donker { background: radial-gradient(ellipse at center, rgba(8,10,18,.78), rgba(5,6,12,.95)); }
.sch-stem { width: min(60em, 96%); max-height: calc(100% - .4em); display: flex; }
.sch-stem .ds-raster:not(.een) { grid-template-columns: repeat(auto-fill, minmax(12em, 1fr)); }
.sch-stem.ds-paneel { flex-direction: column; }
.sch-stem .sch-scroll { overflow-y: auto; overflow-x: hidden; padding: .5em .4em .6em; margin: -.5em -.4em -.6em; min-height: 0; scrollbar-width: thin; }
.sch-stem .ds-paneel-kop, .sch-uitslag .ds-paneel-kop { justify-content: center; }
.sch-stem > div:nth-child(2) { min-height: 0; display: flex; flex-direction: column; }
.sch-aftel .ds-aftel-vul { animation: none; transition: transform .25s linear; transform-origin: left center; }
.sch-laadvlak { width: min(28em, 94%); padding: 1.3em 1.5em 1.4em; display: flex; flex-direction: column; align-items: center; gap: .8em; text-align: center; box-sizing: border-box; }
.sch-laadvlak .ds-laad { width: 100%; }
.sch-sub { font-size: .95em; opacity: .8; font-weight: 500; }
.sch-top { position: absolute; inset: 0; pointer-events: none; }
.sch-top .ds-bossen { top: .6em; }
.sch-top .ds-ondertitel, .sch-top .ds-boss-tekst { font-weight: 700; text-shadow: 0 0 .5em rgba(0,0,0,.85), 0 1px 3px #000; }
.sch-toekijk { position: absolute; left: 0; right: 0; margin: 0 auto; width: fit-content; top: 4.3em; padding: .45em 1.2em; font-size: .95em; white-space: nowrap; max-width: 94%; overflow: hidden; text-overflow: ellipsis; animation: ds-in .35s var(--ease) both; }
.sch-modus { position: absolute; left: 0; right: 0; margin: 0 auto; width: fit-content; bottom: 5.4em; padding: .35em .9em .35em .4em; font-size: .95em; display: flex; align-items: center; gap: .6em; white-space: nowrap; max-width: 94%; }
.sch-modus-toets { display: inline-flex; align-items: center; justify-content: center; min-width: 1.6em; height: 1.6em; border-radius: .3em; background: rgba(255,255,255,.18); border: 1px solid rgba(255,255,255,.35); font-weight: 800; }
.sch-nieuw { position: absolute; left: 0; right: 0; margin: 0 auto; width: fit-content; top: 7.6em; }
.sch-nieuw .ds-knop { display: flex; align-items: center; gap: .6em; }
.sch-modus-tekst b { font-weight: 800; }
.sch-modus.aan { box-shadow: 0 0 0 .14em #4cb85d inset; }
.sch-modus.aan .sch-modus-toets { background: #3fae56; border-color: #6fe08a; }
.sch-modus .uit { opacity: .55; }
.sch-modus.cinema { box-shadow: 0 0 0 .14em #ffd23f inset; }
.sch-modus.cinema .sch-modus-toets { background: #d9a400; border-color: #ffe27a; }
/* Naast de hotbar als los blokje (anders viel hij over het naamlabel boven de hotbar). */
.sch-modus.naast { left: calc(100% + .6em); right: auto; bottom: auto; top: 50%; margin: 0; transform: translateY(-50%); max-width: none; }
.sch-uitslag { width: min(30em, 96%); max-height: calc(100% - .4em); display: flex; flex-direction: column; }
.sch-uitslag > div:nth-child(2) { min-height: 0; display: flex; flex-direction: column; }
.sch-uitslag .sch-scroll { overflow-y: auto; padding: .1em .1em; scrollbar-width: thin; }
.sch-sectie { font-size: .85em; opacity: .7; text-transform: uppercase; letter-spacing: .1em; margin: 0 0 .5em; }
.sch-leeg { text-align: center; padding: .9em .4em; font-size: 1.15em; opacity: .9; }
.sch-punten { color: #6fe08a; font-weight: 700; }
.sch-geenpunten { margin-top: .7em; text-align: center; font-size: .85em; opacity: .7; font-weight: 500; }
.sch-voet { text-align: center; font-size: .95em; opacity: .85; }
.sch-voet b { color: var(--accent); font-weight: inherit; }
.sch-melding { width: min(30em, 94%); padding: 1.4em 1.5em 1.5em; text-align: center; display: flex; flex-direction: column; align-items: center; gap: .8em; box-sizing: border-box; animation: ds-in .3s var(--ease) both; }
.sch-melding { background: rgba(11,15,23,.98); }
.sch-melding > div:first-child { align-self: stretch; text-align: center; }
.sch-melding .ds-pix { margin: 0 auto; }
.sch-melding p { margin: 0; font-weight: 500; line-height: 1.4; }
.sch-npc-knoppen { display: flex; gap: .7em; width: 100%; margin-top: .3em; }
.sch-npc-knoppen .ds-knop { flex: 1; }
.sch-npc-wissel { font-size: .85em; }
.sch-npc-voet { display: flex; justify-content: center; margin-top: .6em; }
.sch-status { font-size: .8em; opacity: .65; font-weight: 500; display: flex; align-items: center; gap: .5em; }
.sch-status::before { content: ''; width: .6em; height: .6em; border-radius: 50%; background: var(--sk, #9aa7b4); }
.sch-hotbar { position: absolute; left: 0; right: 0; bottom: 0; height: 0; }
.sch .ds-hotbar-naam:not(.sch-naam) { display: none !important; }
.sch-av { position: absolute; inset: .45em .4em .35em; border-radius: calc(var(--slot-r) * .5); overflow: hidden; display: grid; place-items: center; font-size: .85em; font-weight: 700; color: #fff; text-shadow: 0 1px 2px rgba(0,0,0,.6); }
.sch-av img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.sch .vsk.sch-avbox { position: absolute; inset: .45em .4em .35em; display: block; }
.sch .vsk.sch-avbox > .sch-av { inset: 0; }
.sch-wie { display: flex; align-items: center; gap: .6em; min-width: 0; }
.sch-wie .sch-av { position: relative; inset: auto; flex: none; width: 2em; height: 2em; border-radius: .3em; }
.sch-uitslag .ds-lijstregel.sch-metskin { padding-top: 1.1em; }
.sch-spin { width: 1.6em; height: 1.6em; border-radius: 50%; border: .2em solid rgba(255,255,255,.2); border-top-color: var(--accent); animation: sch-draai .9s linear infinite; }
@keyframes sch-draai { to { transform: rotate(360deg) } }
`;

const TEGELKLEUREN = ['oranje', 'blauw', 'groen', 'paars', 'cyaan', 'rood'];
const STATUS = {
  verbinden: ['Verbinden met de server...', '#ffd84a'], open: ['Verbonden', '#6fe08a'],
  weg: ['Verbinding weg, opnieuw verbinden...', '#ffa53a'],
  elders: ['Al geopend in een ander tabblad', '#ff5a4e'], vol: ['Lobby vol', '#ff5a4e'],
  vervangen: ['Plaats gemaakt voor een ingelogde speler', '#ff5a4e'], inactief: ['Te lang inactief', '#ff5a4e'],
  gesloten: ['Disasters is nog niet open', '#ffd84a'], versie: ['Nieuwe versie beschikbaar', '#ffd84a'],
  achtergrond: ['Spel op de achtergrond', '#ff5a4e'],
};
const AVATAR_OK = /^(https?:\/\/|data:image\/)/i;

function el(tag, klasse, tekst) {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (tekst != null) e.textContent = tekst;
  return e;
}
const tijd = s => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const hash = str => { let h = 0; for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0; return Math.abs(h); };
const initialen = naam => { const w = String(naam || '?').trim().split(/\s+/); return ((w[0]?.[0] || '?') + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase(); };

// Aftelbalk die van buitenaf wordt bijgewerkt (de server bepaalt de tijd): alleen tekst en breedte.
function aftel(label, kleur) {
  const e = el('div', 'ds-aftel sch-aftel'), t = el('div', 'ds-aftel-tekst'), l = el('span', '', label), tj = el('span', 'tijd'), sp = el('div', 'ds-aftel-spoor'), vul = el('div', 'ds-aftel-vul');
  e.style.setProperty('--k', ds.KLEUREN[kleur] || kleur); t.append(l, tj); sp.appendChild(vul); e.append(t, sp);
  let vt = '', vb = -1;
  return {
    el: e,
    label: x => { if (l.textContent !== x) l.textContent = x; },
    zet(rest, totaal) {
      const x = tijd(rest), b = totaal > 0 ? Math.max(0, Math.min(1, rest / totaal)) : 0;
      if (x !== vt) { vt = x; tj.textContent = x; }
      if (Math.abs(b - vb) > 0.002) { vb = b; vul.style.transform = `scaleX(${b})`; }
    },
  };
}

export class Schermen {
  constructor({ mobiel = false, opStart, opStem, opTeleport, opModus, opNpcs, opNieuw, geluid, wortel = document.body } = {}) {
    Object.assign(this, { mobiel, cb: { opStart, opStem, opTeleport, opModus, opNpcs, opNieuw, geluid } });
    ds.init('b');
    if (!document.getElementById('sch-stijl')) { const s = el('style'); s.id = 'sch-stijl'; s.textContent = CSS; document.head.appendChild(s); }
    this.gestart = false;
    this.status = 'verbinden';
    this.t = null; this.rest = 0; this.totaal = 0; this.faseSleutel = '';
    this.laadV = -1; this.laadTekst = '';
    this.m = null;              // uitslag-bericht
    this.stemVis = false; this.terminaal = false;
    this.lokaleStem = null;
    this.tegels = []; this.kaartSig = '';
    this.hbSig = ''; this.hb = null; this.hbLijst = []; this.hbBouw = false; this.hbKeuze = null; this.hbNaam = el('div', 'ds-hotbar-naam sch-naam');
    this.probe = new Map();

    const root = this.root = el('div', 'ds-laag sch'); root.dataset.thema = 'b';
    root.style.cssText = 'position:fixed;inset:0;';

    // Laadscherm
    this.sLaad = el('div', 'sch-s sch-dim donker'); this.sLaad.hidden = true;
    const lv = el('div', 'sch-laadvlak ds-vlak ds-klik');
    this.laadBalk = ds.laadbalk({ tekst: 'Wereld laden...', voortgang: 0, kleur: 'blauw' });
    this.laadSub = el('div', 'sch-sub');
    lv.append(ds.pixel('Laden', { kleur: 'wit', hoogte: 2.4 }), this.laadBalk.el, this.laadSub);
    this.sLaad.appendChild(lv);

    // Bovenlaag: titel + bossbar + toeschouwerbalk
    this.sTop = el('div', 'sch-top'); this.sTop.hidden = true;
    this.titelEl = ds.titel({ tekst: 'Verspreid je!', onder: 'Het spel begint zo', kleur: 'geel', hoogte: 4 });
    this.titelOnder = this.titelEl.querySelector('.ds-ondertitel');
    this.bossen = ds.bossbars();
    this.boss = this.bossen.voegToe({ tekst: '', kleur: 'groen', voortgang: 1 });
    this.toekijk = el('div', 'sch-toekijk ds-vlak', 'Je kijkt toe tot de volgende ronde');
    // Toeschouwer: kijkmodus (toets 0 wisselt tussen vrij rondvliegen en een speler volgen in first person).
    this.modus = el('div', 'sch-modus ds-vlak');
    this.modusToets = el('span', 'sch-modus-toets', '0');
    this.modusTekst = el('span', 'sch-modus-tekst');
    this.modus.append(this.modusToets, this.modusTekst);
    this.isToekijk = false;
    this.kijkModus(false, null);
    // Dood terwijl er alleen nog NPC's leven (snapshot: nieuweRonde): meteen opnieuw kunnen beginnen. Toets N, want de muis zit vast.
    this.nieuw = el('div', 'sch-nieuw ds-klik'); this.nieuw.hidden = true;
    const nk0 = ds.knop({ tekst: 'Nieuwe ronde', onKlik: () => this.nieuweRonde() });
    if (!mobiel) nk0.append(el('span', 'sch-modus-toets', 'N'));
    this.nieuw.appendChild(nk0);
    this.sTop.append(this.titelEl, this.bossen.el, this.toekijk, this.modus, this.nieuw);
    this.titelEl.hidden = true; this.toekijk.hidden = true; this.modus.hidden = true;

    // Hotbar-houder
    this.sHb = el('div', 'sch-hotbar'); this.sHb.hidden = true;

    // Mapstemmen
    this.sStem = el('div', 'sch-s sch-dim'); this.sStem.hidden = true;
    this.stemAftel = aftel('Stemmen sluit', 'groen');
    this.stemRaster = ds.raster([]);
    const scroll = el('div', 'sch-scroll'); scroll.appendChild(this.stemRaster);
    // Van gedachten veranderen over de NPC's kan hier ook.
    this.npcWissel = ds.knop({ tekst: '', soort: 'secundair', onKlik: () => this.kiesNpcs(!this.t?.npcs) });
    this.npcWissel.classList.add('sch-npc-wissel');
    this.npcVoet = el('div', 'sch-npc-voet'); this.npcVoet.hidden = true; this.npcVoet.appendChild(this.npcWissel);
    this.stemPaneel = ds.paneel({ titel: 'Kies een map', kleur: 'blauw', inhoud: [scroll], voet: [this.stemAftel.el, this.npcVoet] });
    this.stemPaneel.el.classList.add('sch-stem');
    this.sStem.appendChild(this.stemPaneel.el);

    // Uitslag
    this.sUit = el('div', 'sch-s sch-dim'); this.sUit.hidden = true;
    this.uitBody = el('div', 'sch-scroll'); this.uitVoet = el('div', 'sch-voet');
    this.uitPaneel = ds.paneel({ titel: 'Uitslag', kleur: 'geel', inhoud: [this.uitBody], voet: [this.uitVoet] });
    this.uitPaneel.el.classList.add('sch-uitslag');
    this.sUit.appendChild(this.uitPaneel.el);
    this.uitSig = ''; this.uitVoetT = '';

    // Alleen in de lobby: met NPC's spelen?
    this.npcRonde = null; this.npcVis = false;   // de ronde waarin al geantwoord is
    this.sNpc = el('div', 'sch-s sch-dim donker'); this.sNpc.hidden = true; this.sNpc.style.zIndex = 1;
    const nk = el('div', 'sch-melding ds-vlak ds-klik'), nt = el('div'), nb = el('div', 'sch-npc-knoppen');
    nk.setAttribute('role', 'dialog'); nk.setAttribute('aria-label', 'Met NPC\'s spelen?');
    nt.appendChild(ds.pixel('Je bent alleen', { kleur: 'geel', hoogte: 2.4 }));
    this.npcJa = ds.knop({ tekst: 'Ja', groot: true, onKlik: () => this.kiesNpcs(true) });
    nb.append(this.npcJa, ds.knop({ tekst: 'Nee', soort: 'secundair', groot: true, onKlik: () => this.kiesNpcs(false) }));
    nk.append(nt, el('p', '', 'Wil je met NPC\'s spelen?'), el('p', 'sch-sub', 'De hele lobby wordt gevuld met computerspelers die echt meespelen. Je verdient dan geen punten, net als wanneer je alleen speelt.'), nb);
    this.sNpc.appendChild(nk);

    // Startscherm (onderaan klein de verbindingsstatus)
    this.sStart = ds.startscherm({ soort: mobiel ? 'mobiel' : 'pc', onStart: () => this.start() });
    this.sStart.style.zIndex = 2;
    this.sStart.addEventListener('click', () => this.start());
    this.statusEl = el('div', 'sch-status'); this.sStart.appendChild(this.statusEl);

    // Meldingen bij een verbinding die niet werkt
    this.sMeld = el('div', 'sch-s sch-dim donker'); this.sMeld.hidden = true; this.sMeld.style.zIndex = 3;
    this.meldKaart = el('div', 'sch-melding ds-vlak ds-klik');
    this.meldTitel = el('div'); this.meldTekst = el('p'); this.meldHint = el('p', 'sch-sub'); this.meldSpin = el('div', 'sch-spin');
    this.meldKaart.append(this.meldTitel, this.meldTekst, this.meldHint, this.meldSpin);
    this.sMeld.appendChild(this.meldKaart);
    this.meldSig = '';

    root.append(this.sLaad, this.sTop, this.sHb, this.sStem, this.sUit, this.sNpc, this.sStart, this.sMeld);
    wortel.appendChild(root);
    this.verbinding('verbinden');

    window.addEventListener('keydown', e => this.toets(e), true);
  }

  // Ook bij de uitslag: dan sta je stil (geen lopen meer) en is de muis vrij om de uitslag te lezen.
  get blokkeertInvoer() { return !this.gestart || this.stemVis || this.uitVis || this.npcVis || this.terminaal; }

  // ===== NPC's =====
  nieuweRonde() { if (this.nieuw.hidden) return; this.zet(this.nieuw, false); this.nieuwNa = Date.now() + 1500; this.cb.geluid?.('ui_kies'); this.cb.opNieuw?.(); }
  kiesNpcs(aan) {
    this.npcRonde = this.t?.ronde;
    this.cb.geluid?.('ui_kies');
    this.cb.opNpcs?.(aan);
    if (this.t) this.toestand(this.t, this.rest);
  }
  werkNpcs(t, klaar) {
    // De vraag komt na het stemmen. Wie al eens antwoordde kan tijdens het stemmen met een knop wisselen.
    const vraag = klaar && !!t.npcVraag && this.npcRonde !== t.ronde;
    this.zet(this.npcVoet, klaar && !!t.magNpcs);
    const tekst = t.npcs ? 'Stop met NPC\'s' : 'Speel met NPC\'s';
    if (this.npcWissel.textContent !== tekst) this.npcWissel.textContent = tekst;
    this.zet(this.sNpc, vraag);
    if (vraag && !this.npcVis) { this.cb.geluid?.('ui_bericht'); this.npcJa.focus?.({ preventScroll: true }); }
    this.npcVis = vraag;
  }

  start() {
    if (this.gestart) return;
    this.gestart = true;
    this.sStart.hidden = true;
    this.cb.opStart?.();            // synchroon binnen de klik: de pagina vraagt hier pointer lock/volledig scherm aan
    this.verbinding(this.status);
    if (this.t) this.toestand(this.t, this.rest);
  }

  // ===== verbinding =====
  verbinding(status) {
    this.status = status;
    const [tekst, kleur] = STATUS[status] || STATUS.verbinden;
    if (this.statusEl.textContent !== tekst) { this.statusEl.textContent = tekst; this.statusEl.style.setProperty('--sk', kleur); }
    this.statusEl.hidden = status === 'open';
    const fataal = status === 'elders' || status === 'vol' || status === 'vervangen' || status === 'inactief' || status === 'gesloten' || status === 'achtergrond' || status === 'versie';
    const toon = fataal || (status === 'weg' && this.gestart);
    this.terminaal = fataal;
    if (toon) {
      const sig = status;
      if (sig !== this.meldSig) {
        this.meldSig = sig;
        this.cb.geluid?.('ui_fout');
        const m = {
          weg: ['Verbinding weg', 'Opnieuw verbinden...', 'Je plek blijft even bewaard. Het spel gaat vanzelf verder.', '#ffa53a'],
          elders: ['Al geopend', 'Disasters is al open in een ander tabblad of venster.', 'Sluit dat tabblad en laad deze pagina opnieuw.', '#ff5a4e'],
          vol: ['Lobby vol', 'Er zitten al 20 spelers in de lobby.', 'Probeer het zo meteen opnieuw: laad deze pagina opnieuw.', '#ff5a4e'],
          vervangen: ['Plaats gemaakt', 'Een ingelogde speler kreeg voorrang in de volle lobby.', 'Log in met je casino-account voor voorrang, of probeer het later opnieuw.', '#ff5a4e'],
          inactief: ['Te lang inactief', 'Je deed een tijdje niets en bent uit de lobby gehaald.', 'Laad de pagina opnieuw om weer mee te doen.', '#ff5a4e'],
          achtergrond: ['Spel op de achtergrond', 'Je had het spel tijdens een ronde op de achtergrond staan en bent daarom gekickt.', 'Houd dit tabblad zichtbaar als je meespeelt, of laad de pagina opnieuw.', '#ff5a4e'],
          gesloten: ['Binnenkort', 'Disasters is nog niet open.', 'De beheerder opent het spel binnenkort. Kom dan terug!', '#ffd84a'],
          versie: ['Nieuwe versie', 'Disasters is bijgewerkt. De pagina wordt opnieuw geladen…', '', '#ffd84a'],
        }[status];
        this.meldTitel.textContent = ''; this.meldTitel.appendChild(ds.pixel(m[0], { kleur: status === 'weg' ? 'oranje' : (status === 'gesloten' || status === 'versie') ? 'geel' : 'rood', hoogte: 2.4 }));
        this.meldTekst.textContent = m[1]; this.meldHint.textContent = m[2];
        this.meldSpin.hidden = status !== 'weg';
      }
    } else { if (this.meldSig === 'weg' && status === 'open') this.cb.geluid?.('ui_goed'); this.meldSig = ''; }
    this.sMeld.hidden = !toon;
  }

  // Automatisch herladen na een update is al geprobeerd en lukte niet (bijv. oude cache): geen reload-lus,
  // maar een duidelijke melding waar de gebruiker zelf verder kan.
  versieFout() {
    this.terminaal = true;
    this.meldSig = 'versie-fout';
    this.meldTitel.textContent = '';
    this.meldTitel.appendChild(ds.pixel('Nieuwe versie', { kleur: 'geel', hoogte: 2.4 }));
    this.meldTekst.textContent = 'Disasters is bijgewerkt, maar deze browser gebruikt nog een oude versie.';
    this.meldHint.textContent = 'Sluit dit tabblad en open Disasters opnieuw. Werkt dat niet, vernieuw dan de pagina met Ctrl+F5.';
    this.meldSpin.hidden = true;
    this.sMeld.hidden = false;
  }

  // ===== laden =====
  laden(voortgang, tekst) {
    this.laadV = voortgang;
    this.laadTekst = tekst || '';
    this.laadBalk.zet(voortgang, this.laadTekst || 'Wereld laden...');
    if (voortgang >= 1) this.laadV = 1;
    if (this.t) this.toestand(this.t, this.rest);
  }

  uitslag(m) {
    if (this.gestart && !this.terminaal && m) this.cb.geluid?.((m.overlevers || []).some(o => o.id === this.t?.jij) ? 'ui_winst' : 'ui_verlies');
    this.m = m; this.uitSig = ''; if (this.t) this.toestand(this.t, this.rest); }

  // ===== toestand =====
  toestand(t, resterend = 0) {
    this.t = t; this.rest = resterend;
    const fase = t.fase, me = t.spelers?.find(s => s.id === t.jij) || null;
    const sleutel = `${t.ronde ?? ''}|${fase}|${t.eindigt ?? ''}`;
    if (sleutel !== this.faseSleutel) {
      // Nieuwe fase (of nieuwe eindtijd, bijv. door het testmenu): de balk loopt vanaf de totale duur.
      this.faseSleutel = sleutel;
      this.totaal = Math.max(resterend, t.instellingen?.[fase] || 0);
      // Alleen bij een echt nieuwe stemronde, niet als de eindtijd verschuift (iedereen gestemd: de klok gaat sneller).
      if (fase === 'spel' && this.vorigeFase === 'verspreiden' && this.gestart) this.cb.geluid?.('ui_start');
      this.vorigeFase = fase;
      const faseRonde = `${t.ronde ?? ''}|${fase}`;
      if (fase === 'stemmen' && faseRonde !== this.faseRonde) { this.lokaleStem = null; this.m = null; this.laadV = -1; }
      this.faseRonde = faseRonde;
    } else if (resterend > this.totaal) this.totaal = resterend;

    const klaar = this.gestart && !this.terminaal;  // bij een fatale melding verdwijnt de rest
    // Welk scherm
    const laadBezig = this.laadV >= 0 && this.laadV < 1 && (fase === 'verspreiden' || fase === 'spel');
    const laadScherm = klaar && (fase === 'laden' || laadBezig);
    const stem = klaar && fase === 'stemmen' && !!t.maps?.length;
    const versp = klaar && fase === 'verspreiden' && !laadScherm;
    const spel = klaar && fase === 'spel' && !laadScherm;
    const uit = klaar && fase === 'uitslag' && !!this.m;

    this.zet(this.sLaad, laadScherm);
    this.zet(this.sStem, stem);
    this.zet(this.sUit, uit);
    this.zet(this.sTop, versp || spel);
    this.stemVis = stem;
    this.uitVis = fase === 'uitslag';
    this.werkNpcs(t, klaar);
    this.zet(this.nieuw, spel && !!t.nieuweRonde && !(Date.now() < this.nieuwNa));

    if (laadScherm) this.werkLaad(t, me);
    if (stem) this.werkStem(t, me, resterend);
    if (versp) this.werkVersp(t, resterend);
    if (spel) this.werkSpel(t, me, resterend);
    // Buiten het spel geen toeschouwer-balken (ook 'druk op 0' niet): anders bleven ze bij een nieuw potje staan.
    else if (this.isToekijk || !this.modus.hidden || !this.toekijk.hidden) {
      this.isToekijk = false; this.zet(this.toekijk, false); this.zet(this.modus, false);
    }
    if (uit) this.werkUitslag(t, resterend);
    this.werkHotbar(klaar && fase === 'spel' && !laadScherm ? t : null, me);
  }

  // De laatste seconden van een fase tikken hoorbaar weg; de laatste drie hoger.
  tel(s, vanaf, volume = 1) {
    if (s === this.getikt) return;
    this.getikt = s;
    if (s > 0 && s <= vanaf) this.cb.geluid?.('ui_aftel', { volume, toon: s <= 3 ? 1.26 : 1 });
  }

  zet(e, aan) { if (e.hidden === aan) e.hidden = !aan; }

  // ----- laden -----
  werkLaad(t) {
    const sp = t.spelers.filter(s => s.rol === 'speler');
    let g = 0; for (const s of sp) if (s.geladen) g++;
    const tekst = t.fase === 'laden' && sp.length > 0 ? `Wachten op andere spelers (${g}/${sp.length})` : '';
    if (this.laadSub.textContent !== tekst) this.laadSub.textContent = tekst;
    this.laadSub.hidden = !tekst;
  }

  // ----- mapstemmen -----
  bouwKaart(maps) {
    this.tegels = maps.map((k, i) => {
      const tg = ds.tegel({ naam: k.naam, kleur: TEGELKLEUREN[i % TEGELKLEUREN.length], soort: i, onKies: () => this.stem(k.id) });
      tg._id = k.id; tg._n = -1;
      this.preview(tg, k.id);
      return tg;
    });
    this.stemRaster.textContent = '';
    this.stemRaster.classList.toggle('een', maps.length === 1);
    this.tegels.forEach(tg => this.stemRaster.appendChild(tg));
  }
  // Preview vervangt de plaatshouder alleen als het bestand echt bestaat.
  preview(tg, id) {
    // ?v=versie: de server mag de preview dan lang (immutable) laten cachen; een update geeft een nieuwe URL.
    const versie = document.querySelector('meta[name="disasters-versie"]')?.content || '';
    const url = `/disasters/maps/${encodeURIComponent(id)}.webp${versie ? `?v=${encodeURIComponent(versie)}` : ''}`;
    let p = this.probe.get(id);
    if (!p) {
      p = new Promise(ok => { const im = new Image(); im.onload = () => ok(true); im.onerror = () => ok(false); im.src = url; });
      this.probe.set(id, p);
    }
    p.then(ja => { if (ja) { const d = tg.querySelector('.ds-beeld'); if (d) d.style.background = `center / cover url("${url}")`; } });
  }
  stem(id) {
    if (!this.stemVis) return;
    this.lokaleStem = id;
    this.cb.geluid?.('ui_kies');
    this.tegels.forEach(tg => tg.kies(tg._id === id));
    this.cb.opStem?.(id);
  }
  werkStem(t, me, rest) {
    const sig = t.maps.map(k => k.id + '\u0001' + k.naam).join('\u0002');
    if (sig !== this.kaartSig) { this.kaartSig = sig; this.bouwKaart(t.maps); }
    const eigen = me ? me.stem : this.lokaleStem;
    this.tegels.forEach((tg, i) => {
      const n = t.maps[i].stemmen | 0, gekozen = eigen === tg._id;
      if (tg._n !== n) { if (n > tg._n && tg._n >= 0 && !gekozen) this.cb.geluid?.('ui_stem'); tg._n = n; tg.zetBadge(n > 0 ? `${n} ${n === 1 ? 'stem' : 'stemmen'}` : ''); }
      if (tg._gek !== gekozen) { tg._gek = gekozen; tg.kies(gekozen); }
    });
    this.stemAftel.zet(rest, this.totaal);
    this.tel(Math.ceil(rest), 5, 0.6);
  }

  // ----- verspreiden / spel -----
  bossKleur(k) { this.boss.el.style.setProperty('--k', ds.KLEUREN[k] || k); }
  zetBoss(tekst, voortgang, kleur) {
    if (this._bt !== tekst) { this._bt = tekst; this.boss.tekst(tekst); }
    this.boss.zet(voortgang);
    if (this._bk !== kleur) { this._bk = kleur; this.bossKleur(kleur); }
  }
  werkVersp(t, rest) {
    this.zet(this.titelEl, true); this.zet(this.toekijk, false);
    const s = Math.max(0, Math.ceil(rest));
    this.tel(s, 5);
    const o = s > 0 ? `Het spel begint over ${s} s` : 'Daar gaan we!';
    if (this.titelOnder.textContent !== o) this.titelOnder.textContent = o;
    this.zetBoss(`Verspreiden: ${s} s`, this.totaal > 0 ? rest / this.totaal : 0, 'geel');
  }
  werkSpel(t, me, rest) {
    this.zet(this.titelEl, false);
    let levend = 0; for (const s of t.spelers) if (s.levend && s.rol === 'speler') levend++;
    const kleur = rest < 10 ? 'rood' : rest < 30 ? 'oranje' : 'groen';
    this.zetBoss(`Speltijd ${tijd(rest)}  ·  ${levend} ${levend === 1 ? 'speler' : 'spelers'} over`, this.totaal > 0 ? rest / this.totaal : 0, kleur);
    this.tel(Math.ceil(rest), 10, 0.8);
    this.isToekijk = !!me && me.rol === 'toeschouwer';
    this.zet(this.toekijk, this.isToekijk);
    this.zet(this.modus, this.isToekijk);
  }

  // Toeschouwer-kijkmodus in beeld: 'Speler volgen: AAN · Naam' of 'Speler volgen: UIT (vrij vliegen)'.
  kijkModus(volgen, naam) {
    const cin = volgen === 'cinema';
    this.modus.classList.toggle('aan', !!volgen && !cin);
    this.modus.classList.toggle('cinema', cin);
    const t = this.modusTekst;
    t.textContent = '';
    if (cin) {
      t.append('Kijken: ', Object.assign(el('b'), { textContent: 'CINEMA' }), ' · ',
        naam ? Object.assign(el('b'), { textContent: naam }) : Object.assign(el('span', 'uit'), { textContent: 'wacht op een speler' }));
    } else if (volgen) {
      t.append('Speler volgen: ', Object.assign(el('b'), { textContent: 'AAN' }), ' · ',
        naam ? Object.assign(el('b'), { textContent: naam }) : Object.assign(el('span', 'uit'), { textContent: 'kies een speler (1-9)' }));
    } else {
      t.append('Speler volgen: ', Object.assign(el('b'), { textContent: 'UIT' }), ' ', Object.assign(el('span', 'uit'), { textContent: '(vrij vliegen)' }));
    }
  }

  // ----- uitslag -----
  werkUitslag(t, rest) {
    const m = this.m, ov = m.overlevers || [];
    const wie = new Map(t.spelers.map(s => [s.id, s]));   // profielfoto en skin van de winnaars
    const sig = JSON.stringify([ov.map(o => [o.id, o.naam, o.punten, wie.get(o.id)?.avatar, wie.get(o.id)?.skin]), m.deelnemers, m.puntenAan]);
    if (sig !== this.uitSig) {
      this.uitSig = sig;
      const b = this.uitBody; b.textContent = '';
      if (!ov.length) b.appendChild(el('div', 'sch-leeg', 'Niemand overleefde'));
      else {
        b.appendChild(el('div', 'sch-sectie', ov.length === 1 ? 'Overleefd (1)' : `Overleefd (${ov.length})`));
        const l = el('div', 'ds-lijst');
        for (const o of ov) {
          const r = el('div', 'ds-lijstregel'), nm = el('span', 'sch-wie'), s = wie.get(o.id) || o;
          const foto = this.gezicht(s), metSkin = window.VSkin?.wrap(foto, s.skin) || foto;
          if (metSkin !== foto) r.classList.add('sch-metskin');
          nm.append(metSkin, el('span', '', o.naam));
          r.appendChild(nm);
          if (o.punten) r.appendChild(el('span', 'sch-punten', `+${o.punten}`));
          l.appendChild(r);
        }
        b.appendChild(l);
      }
      if (!m.puntenAan) b.appendChild(el('div', 'sch-geenpunten', (m.deelnemers | 0) < 2 ? 'Geen punten: er waren minder dan 2 deelnemers.' : 'Geen punten deze ronde: punten staan uit.'));
    }
    const s = Math.max(0, Math.ceil(rest));
    if (s !== this._uv) {
      this._uv = s;
      this.uitVoet.textContent = ''; this.uitVoet.append('Volgende ronde over ', Object.assign(el('b'), { textContent: `${s} s` }));
    }
  }

  // Profielfoto (of gekleurd letterblokje) van een speler.
  gezicht(s) {
    const av = el('div', 'sch-av');
    av.style.background = `hsl(${hash(String(s.id)) % 360} 50% 42%)`;
    av.textContent = initialen(s.naam);
    if (s.avatar && AVATAR_OK.test(s.avatar)) {
      const im = el('img'); im.alt = ''; im.referrerPolicy = 'no-referrer'; im.draggable = false;
      im.onload = () => { av.textContent = ''; av.appendChild(im); };
      im.src = s.avatar;
    }
    return av;
  }

  // ----- toeschouwer-hotbar -----
  werkHotbar(t, me) {
    let lijst = [];
    if (t && me && me.rol === 'toeschouwer') {
      for (const s of t.spelers) if (s.levend && s.rol === 'speler' && s.verbonden !== false) lijst.push(s);
      if (lijst.length >= 10) lijst = [];   // hooguit 9: toetsen 1-9 (0 is de kijkmodus)
    }
    if (!lijst.length) {
      this.zet(this.sHb, false); this.hbSig = '';
      // Geen hotbar: het blokje terug bovenin (gecentreerd), zodat toets 0 zichtbaar blijft.
      if (this.modus.parentElement !== this.sTop) { this.modus.classList.remove('naast'); this.sTop.appendChild(this.modus); }
      return;
    }
    const sig = lijst.map(s => s.id + '\u0001' + s.naam + '\u0001' + (s.avatar || '') + '\u0001' + (s.skin || '')).join('\u0002');
    if (sig !== this.hbSig) { this.hbSig = sig; this.bouwHotbar(lijst); }
    this.zet(this.sHb, true);
  }
  bouwHotbar(lijst) {
    this.hb?.el.remove();
    this.hbLijst = lijst;
    const keuze = lijst.findIndex(s => s.id === this.hbKeuze);
    this.hbBouw = true;
    const hb = this.hb = ds.hotbar({ spelers: lijst.map(s => ({ naam: s.naam })), gekozen: keuze, onKies: i => { if (!this.hbBouw) this.kiesSpeler(i); } });
    this.hbBouw = false;
    const slots = hb.el.querySelectorAll('.ds-slot');
    lijst.forEach((s, i) => {
      const slot = slots[i]; if (!slot) return;
      slot.querySelector('.ds-gezicht')?.remove();
      const av = this.gezicht(s), metSkin = window.VSkin?.wrap(av, s.skin, { small: true }) || av;
      if (metSkin !== av) metSkin.classList.add('sch-avbox');
      slot.appendChild(metSkin);
      slot.addEventListener('pointerenter', () => this.toonNaam(i));
      slot.addEventListener('pointerleave', () => this.toonNaam(this.hbLijst.findIndex(x => x.id === this.hbKeuze)));
    });
    this.sHb.appendChild(hb.el);
    // Het toets-0-blokje als los blokje rechts naast de hotbar.
    this.modus.classList.add('naast');
    hb.el.appendChild(this.modus);
    this.toonNaam(keuze);
  }
  toonNaam(i) {
    const s = this.hbLijst[i], slots = this.hb?.el.querySelectorAll('.ds-slot');
    if (!s || !slots?.[i]) { this.hbNaam.remove(); return; }
    this.hbNaam.textContent = s.naam; slots[i].appendChild(this.hbNaam);
  }
  kiesSpeler(i) {
    const s = this.hbLijst[i]; if (!s) return;
    this.hbKeuze = s.id;
    this.cb.geluid?.('ui_vak');
    this.toonNaam(i);
    this.cb.opTeleport?.(s.id);
  }

  // ===== toetsenbord =====
  toets(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tg = e.target;
    if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.isContentEditable)) return;
    const cijfer = /^(?:Digit|Numpad)(\d)$/.exec(e.code);
    if (this.stemVis && this.tegels.length) {
      if (cijfer && cijfer[1] !== '0') {
        const k = this.tegels[+cijfer[1] - 1];
        if (k) { e.preventDefault(); e.stopPropagation(); this.stem(k._id); }
        return;
      }
      if (e.key.startsWith('Arrow') && !this.stemPaneel.el.contains(document.activeElement)) {
        e.preventDefault(); e.stopPropagation();
        (this.tegels.find(x => x._gek) || this.tegels[0]).focus();
      }
      return;
    }
    if (e.code === 'KeyN' && !e.repeat && !this.nieuw.hidden && !this.sTop.hidden) { e.preventDefault(); e.stopPropagation(); this.nieuweRonde(); return; }
    // Toeschouwer: 0 = speler volgen aan/uit (de hotbar gebruikt alleen 1-9).
    if (this.isToekijk && cijfer && cijfer[1] === '0') { e.preventDefault(); e.stopPropagation(); this.cb.geluid?.('ui_vak'); this.cb.opModus?.(); return; }
    if (this.hb && !this.sHb.hidden && cijfer && cijfer[1] !== '0') {
      const i = +cijfer[1] - 1;
      if (i < this.hbLijst.length) { e.preventDefault(); e.stopPropagation(); this.hb.kies(i); }
    }
  }
}
