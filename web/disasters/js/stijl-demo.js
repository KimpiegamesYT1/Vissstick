// Voorbeeldpagina voor de stijlbasis: toont per richting (A/B/C) alle onderdelen. Alleen voor het kiezen van de stijl.
import * as ds from './stijl.js';

const DEMO_CSS = `
html, body { margin: 0; min-height: 100%; background: #1a2030; }
.demo-bg { position: fixed; inset: 0; z-index: 0;
  background:
    linear-gradient(180deg, transparent 58%, rgba(0,0,0,.18) 58%) ,
    repeating-linear-gradient(90deg, transparent 0 10%, rgba(255,255,255,.08) 10% 10.4%) 0 70% / 100% 4% no-repeat,
    linear-gradient(180deg, #6fb4ff 0%, #a9d5ff 38%, #e8d6c4 56%, #7d7468 56.1%, #5f5850 100%); }
.demo-bg::before { content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 44%;
  background: linear-gradient(0deg, #4a443e, #6b635b); }
.demo-bg::after { content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 56%;
  background:
    linear-gradient(#8b3a2a,#8b3a2a) 6% 100% / 11% 62% no-repeat, linear-gradient(#a24a34,#a24a34) 20% 100% / 9% 78% no-repeat,
    linear-gradient(#7a3225,#7a3225) 34% 100% / 12% 50% no-repeat, linear-gradient(#a8a29a,#a8a29a) 62% 100% / 14% 66% no-repeat,
    linear-gradient(#8e8880,#8e8880) 80% 100% / 10% 84% no-repeat, linear-gradient(#b0553a,#b0553a) 94% 100% / 12% 58% no-repeat;
  opacity: .9; }
.demo-bar { scrollbar-width: none; flex-wrap: nowrap !important; overflow-x: auto; position: sticky; top: 0; z-index: 20; display: flex; align-items: center; gap: .6em; flex-wrap: wrap; padding: .5em .8em; background: rgba(8,10,16,.88); }
.demo-bar span { opacity: .8; font-size: .9em; }
.demo-main { position: relative; z-index: 1; padding: .8em; display: flex; flex-direction: column; gap: 1.4em; max-width: 70em; margin: 0 auto; }
section { scroll-margin-top: 3.8em; }
.demo-kop { margin: 0 0 .4em; }
.demo-scene { position: relative; height: min(38em, calc(100vh - 5em)); min-height: 24em; border: .2em solid rgba(255,255,255,.25); overflow: hidden; background: rgba(0,0,0,.08); }
.demo-podium { position: relative; display: flex; justify-content: center; padding: 1em 0; }
.demo-rij { display: flex; flex-wrap: wrap; gap: .6em; align-items: center; }
.demo-kader { position: relative; height: 17em; border: .2em solid rgba(255,255,255,.25); overflow: hidden; flex: 1 1 18em; min-width: 16em; }
.demo-twee { display: flex; gap: 1em; flex-wrap: wrap; }
.demo-kolom { display: flex; flex-direction: column; gap: 1em; flex: 1 1 18em; }
.demo-blok { padding: 1em; }
.demo-cap { font-size: .8em; opacity: .85; margin-bottom: .3em; text-shadow: 0 1px 2px #000; color: #fff; }
.demo-mock { position: relative; height: 16em; }
.demo-bar .ds-knop { flex: none; }
@media (max-height: 520px) { .demo-scene { min-height: 0; height: calc(100vh - 7.2em); } .demo-bar { padding: .3em .6em; } }
`;

const SPELERS = ['Noa', 'Sem', 'Lisa', 'Daan', 'Fleur', 'Bram', 'Eva', null, null, null].map(n => n && { naam: n });

export function start(wortel, { achtergrond } = {}) {
  const st = document.createElement('style'); st.textContent = DEMO_CSS; document.head.appendChild(st);
  ds.init(new URLSearchParams(location.search).get('thema') || 'a');
  const bg = document.createElement('div'); bg.className = 'demo-bg';
  if (achtergrond) bg.style.cssText = `background: center / cover url("${achtergrond}")`;
  document.body.prepend(bg);
  const root = document.createElement('div'); wortel.appendChild(root);
  const bouw = () => { root.textContent = ''; root.appendChild(pagina()); };
  const wissel = t => { ds.zetThema(t); bouw(); };
  window.__wissel = wissel;
  bouw();

  function pagina() {
    const p = document.createElement('div');
    const bar = document.createElement('div'); bar.className = 'demo-bar';
    const l = document.createElement('span'); l.textContent = 'Stijlrichting:'; bar.appendChild(l);
    for (const [k, v] of Object.entries(ds.THEMAS)) {
      const b = ds.knop({ tekst: v.naam, soort: ds.thema() === k ? 'primair' : 'secundair', onKlik: () => wissel(k) }); b.dataset.t = k; bar.appendChild(b);
    }
    for (const [id, naam] of [['spel', 'Spel'], ['kaart', 'Mapstem'], ['menu', 'Menu'], ['knoppen', 'Knoppen'], ['start', 'Start'], ['laden', 'Laden']]) {
      const b = ds.knop({ tekst: naam, soort: 'secundair', onKlik: () => document.getElementById(id).scrollIntoView() }); b.style.minHeight = '2.4em'; bar.appendChild(b);
    }
    p.appendChild(bar);
    const m = document.createElement('div'); m.className = 'demo-main'; p.appendChild(m);
    m.append(sectie('spel', 'Spelweergave', spel()), sectie('kaart', 'Mapstem menu', mapstem()), sectie('menu', 'Rampenmenu met tegels', rampenmenu()),
      sectie('knoppen', 'Knoppen en instellingen', knoppen()), sectie('start', 'Startscherm pc en mobiel', startschermen()), sectie('laden', 'Laden, aftellen, naamkaartjes', overig()));
    return p;
  }
  function sectie(id, kop, inhoud) {
    const s = document.createElement('section'); s.id = id; const h = document.createElement('div'); h.className = 'demo-kop'; h.appendChild(ds.pixel(kop, { kleur: 'wit', hoogte: 1.6 })); s.append(h, inhoud); return s;
  }

  function spel() {
    const sc = document.createElement('div'); sc.className = 'demo-scene';
    const lg = ds.laag(); sc.appendChild(lg);
    const b = ds.bossbars(); lg.appendChild(b.el);
    b.voegToe({ tekst: [['Zombie-apocalyps', 'rood'], [' · 24 zombies']], kleur: 'rood', voortgang: .62, segmenten: 6 });
    b.voegToe({ tekst: [['Volgende ramp over ', 'wit'], ['0:42', 'geel']], kleur: 'geel', voortgang: .35 });
    lg.appendChild(ds.titel({ tekst: 'Zombies!', onder: [['Sla ze weg ', 'wit'], ['voordat ze je pakken', 'grijs']], kleur: 'rood', hoogte: 4.2 }));
    lg.appendChild(ds.scoreboard({ titel: 'Disasters', regels: [['Tijd over', '4:12', 'groen'], ['Spelers levend', '7', 'groen'], null, 'Rampen:', '\u25CF Zombie-apocalyps'], voet: 'Ronde 2 van 5' }).el);
    const ch = ds.chat([[['Noa', 'cyaan'], [' is gestorven door zombies']], [['Sem', 'groen'], [': ik zit op het dak!']], [['Lisa', 'oranje'], [' doet mee als toeschouwer']]]);
    lg.appendChild(ch.el);
    const kaart = document.createElement('div'); kaart.className = 'ds-mid'; kaart.style.top = '58%'; kaart.appendChild(ds.naamkaartje({ naam: 'Daan', kleur: 'wit', hp: .7 })); lg.appendChild(kaart);
    lg.appendChild(ds.actiebalk([['ZOMBIES! ', 'rood'], ['5 zombies', 'wit'], [' · sla ze weg', 'grijs']]));
    lg.appendChild(ds.levens(4));
    lg.appendChild(ds.hotbar({ spelers: SPELERS, gekozen: 2 }).el);
    return sc;
  }

  function mapstem() {
    const pod = document.createElement('div'); pod.className = 'demo-podium';
    const aftel = ds.aftelbalk({ tekst: 'Stemmen sluiten', duur: 10, kleur: 'groen' });
    const t = ds.tegel({ naam: 'Het Complex', kleur: 'oranje', badge: '2 stemmen', geselecteerd: true, onKies: x => { const aan = x.getAttribute('aria-pressed') !== 'true'; x.kies(aan); x.zetBadge(aan ? '2 stemmen' : '1 stem'); } });
    const pn = ds.paneel({ titel: 'Kies een kaart', kleur: 'geel', onSluit: () => {}, inhoud: [ds.raster([t], { een: true })], voet: [aftel.el] });
    pod.appendChild(pn.el); return pod;
  }

  function rampenmenu() {
    const pod = document.createElement('div'); pod.className = 'demo-podium';
    const lijstTeg = [['Zuurregen', 'groen'], ['Aardbeving', 'oranje'], ['Draken', 'paars'], ['Zombies', 'rood'], ['Storm', 'cyaan'], ['Meteoren', 'geel'], ['Vloed', 'blauw'], ['Withers', 'grijs']];
    const tegels = lijstTeg.map(([n, k], i) => ds.tegel({ naam: n, kleur: k, soort: i, badge: i === 3 ? '3 stemmen' : i === 5 ? 'Nieuw' : undefined, geselecteerd: i === 3, uit: i === 7, onKies: x => x.kies(x.getAttribute('aria-pressed') !== 'true') }));
    pod.appendChild(ds.paneel({ titel: 'Rampen', kleur: 'cyaan', onSluit: () => {}, inhoud: [ds.raster(tegels)], voet: [] }).el);
    return pod;
  }

  function knoppen() {
    const w = document.createElement('div'); w.className = 'demo-twee';
    const a = document.createElement('div'); a.className = 'demo-kolom';
    const rij = document.createElement('div'); rij.className = 'demo-rij';
    rij.append(ds.knop({ tekst: 'Primair' }), ds.knop({ tekst: 'Secundair', soort: 'secundair' }), ds.knop({ tekst: 'Gevaar', soort: 'gevaar' }), ds.knop({ tekst: 'Uitgeschakeld', uit: true }), ds.sluitknop(() => {}));
    a.appendChild(rij);
    const inst = ds.paneel({ titel: 'Instellingen', kleur: 'blauw', onSluit: () => {}, inhoud: [ds.lijst([
      ds.lijstregel({ label: 'Geluid', uitleg: 'Muziek en effecten', waarde: true }), ds.lijstregel({ label: 'Trillen', uitleg: 'Alleen op mobiel', waarde: false }),
      ds.lijstregel({ label: 'FPS tonen', waarde: true }), ds.lijstregel({ label: 'Rampen: Zombies', waarde: true })])], voet: [ds.knop({ tekst: 'Opslaan' })] });
    inst.el.style.width = '100%'; w.append(a, inst.el); a.style.maxWidth = '24em';
    const chatBlok = ds.chat([[['Server', 'geel'], [': ronde 3 begint zo']], [['Eva', 'paars'], [' heeft het overleefd!']]]); chatBlok.el.style.cssText = 'position:static;width:auto'; chatBlok.el.classList.add('ds-vlak'); chatBlok.el.style.padding = '.5em';
    const cap = document.createElement('div'); cap.className = 'demo-cap'; cap.textContent = 'Chatregels / meldingen'; a.append(cap, chatBlok.el);
    return w;
  }

  function startschermen() {
    const w = document.createElement('div'); w.className = 'demo-twee';
    for (const [soort, cap] of [['pc', 'Op pc'], ['mobiel', 'Op mobiel']]) {
      const d = document.createElement('div'); d.style.flex = '1 1 18em';
      const c = document.createElement('div'); c.className = 'demo-cap'; c.textContent = cap;
      const k = document.createElement('div'); k.className = 'demo-kader'; k.style.fontSize = '.8em'; k.appendChild(ds.startscherm({ soort, onStart: () => {} }));
      d.append(c, k); w.appendChild(d);
    }
    return w;
  }

  function overig() {
    const w = document.createElement('div'); w.className = 'demo-twee';
    const k1 = document.createElement('div'); k1.className = 'demo-kader'; const l = ds.laag(); k1.appendChild(l);
    const lb = ds.laadbalk({ tekst: 'Wereld laden... 40%', voortgang: .4 }); const mid = document.createElement('div'); mid.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.55)';
    mid.appendChild(lb.el); k1.appendChild(mid);
    let v = .4; const iv = setInterval(() => { if (!k1.isConnected) return clearInterval(iv); v = v >= 1 ? 0 : v + .1; lb.zet(v, `Wereld laden... ${Math.round(v * 100)}%`); }, 900);
    const k2 = document.createElement('div'); k2.className = 'demo-kader'; k2.style.cssText += ';display:flex;flex-direction:column;gap:1.2em;align-items:center;justify-content:center;padding:1em';
    const a = ds.aftelbalk({ tekst: 'Ronde start over', duur: 15, kleur: 'oranje' }); a.el.style.width = '80%';
    const kaartjes = document.createElement('div'); kaartjes.className = 'demo-rij';
    kaartjes.append(ds.naamkaartje({ naam: 'Noa', kleur: 'cyaan', hp: 1 }), ds.naamkaartje({ naam: 'Sem', kleur: 'groen', hp: .5 }), ds.naamkaartje({ naam: 'Lisa', kleur: 'oranje', hp: .15 }));
    k2.append(a.el, kaartjes);
    w.append(k1, k2); return w;
  }
}
