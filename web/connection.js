/**
 * Verbindingsbewaking voor de casino-pagina's (Rocket, Blackjack, Plinko, Slots, Roulette, Sterrenrad, Routegok, Daily spin).
 *
 * Als de server even weg is (bot herstart, internet weg, proxy geeft 502/503/504) loopt het scherm vol water
 * en zwemt er een vis rond, terwijl we vanzelf opnieuw verbinden. Is de server terug, dan wordt de pagina onder water
 * herladen zodat alles (saldo, lopende rondes) weer klopt met de server (zie OVERGANG BIJ EEN HERSTART).
 *
 * Bouwt ook de navigatie op (Casino-menu met alle spellen, incl. Fuiken, + Daily spin + Keys + Shop + Weddenschappen + Afwassen; Stats zit in het profielmenu), zie GAMES hieronder.
 * De super admin krijgt daar ook een Beheer-knop naar /admin (zie setAdminLink).
 *
 * Daarnaast regelt dit script de "Afwassen" knop in de navigatie: die is verborgen, behalve als je
 * minder dan 50 punten hebt. Het saldo komt uit /api/me en uit elke actie die een saldo teruggeeft.
 *
 * Werkt door fetch en EventSource te omwikkelen, dus de pagina's zelf hoeven niets te doen: dit script moet
 * alleen vóór het eigen script van de pagina geladen worden.
 *
 * De kopregel (menu, profiel, online-spelers) wordt al ingevuld terwijl de pagina nog laadt, met de gegevens van de
 * vorige pagina uit localStorage: zo staat alles op elke pagina meteen op dezelfde plek en verspringt er niets.
 * Je saldo in het profiel is live: de server meldt via /api/live (event 'me') elke verandering.
 *
 * Toont daarnaast in de menubalk hoeveel ingelogde spelers er nu actief zijn (met hun profielfoto's en saldo).
 * Alleen een zichtbaar tabblad meldt zich als actief, dus wie wegklikt verdwijnt vanzelf uit de lijst.
 *
 * Rechtsonder zit op elke pagina een kleine chat (zie CHAT hieronder): doorzichtig in rust, volgt de kleuren van de pagina.
 *
 * Daarnaast krijgen Firefox-gebruikers max. 1x per week een melding linksonder dat een Chromium-browser beter presteert.
 *
 * Vindt iemand bij Wie is JSON de Appelman, dan regent het 30 seconden appels op elke open pagina (zie APPELREGEN).
 */
(() => {
  'use strict';

  const PROBE_URL = '/api/me';
  const OUTSIDE_URL = 'https://www.gstatic.com/generate_204';  // om te zien of het aan jouw internet ligt
  const BLIP_PROBES = 3;          // zo vaak controleren we een haperende verbinding voor we een melding tonen
  const BLIP_GAP_MS = 1200;
  const RETRY_RESTART_MS = 1000;  // bot herstart: elke seconde proberen
  const RETRY_OFFLINE_MS = 3000;  // geen internet: elke 3 seconden
  const HEARTBEAT_MS = 15000;
  // 5xx van de server/proxy/Cloudflare betekent: de bot is er niet (herstart). Meteen melden, geen wachttijd.
  const DOWN_STATUS = new Set([502, 503, 504, 521, 522, 523, 524, 530]);

  const nativeFetch = window.fetch.bind(window);
  let down = false;
  let kind = 'restart';           // 'restart' = server herstart, 'offline' = jij hebt geen internet
  let checking = false;
  let recovering = false;         // server is terug, de pagina wordt zo herladen
  let oldBoot = null;             // herstart vanuit beheer: zolang deze opstart nog antwoordt is hij nog niet herstart
  let oldBootUntil = 0;
  let retryTimer = null;
  let ui = null;

  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

  // =====================================================
  // CONTROLEREN
  // =====================================================
  // 'ok' | 'restart' (server geeft aan er niet te zijn) | 'fail' (helemaal geen antwoord)
  async function probe() {
    try {
      const res = await nativeFetch(`${PROBE_URL}?t=${Date.now()}`, { credentials: 'same-origin', cache: 'no-store' });
      return res.status < 500 ? 'ok' : 'restart';
    } catch (error) {
      return 'fail';
    }
  }

  async function internetReachable() {
    if (navigator.onLine === false) return false;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 4000);
      await nativeFetch(`${OUTSIDE_URL}?t=${Date.now()}`, { mode: 'no-cors', cache: 'no-store', signal: ctrl.signal });
      clearTimeout(timer);
      return true;
    } catch (error) {
      return false;
    }
  }

  // null = alles goed, anders de soort storing. Een herstart wordt meteen herkend,
  // een haperende verbinding krijgt een paar kansen om vanzelf te herstellen.
  async function diagnose() {
    let result = await probe();
    for (let i = 1; result === 'fail' && i < BLIP_PROBES; i++) {
      await sleep(BLIP_GAP_MS);
      result = await probe();
    }
    if (result === 'ok') return null;
    if (result === 'restart') return 'restart';
    return (await internetReachable()) ? 'restart' : 'offline';
  }

  async function suspect() {
    if (down || checking) return;
    checking = true;
    const found = await diagnose();
    checking = false;
    if (found) goDown(found);
  }

  function goDown(why) {
    if (down) {
      if (why && why !== kind) { kind = why; render(); }
      return;
    }
    down = true;
    kind = why || 'restart';
    show();
    scheduleRetry(retryDelay());
  }

  function retryDelay() {
    return kind === 'offline' ? RETRY_OFFLINE_MS : RETRY_RESTART_MS;
  }

  function scheduleRetry(ms) {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(retry, ms);
  }

  async function retry() {
    if (recovering) return;
    clearTimeout(retryTimer);
    const result = await probe();
    if (recovering) return;
    if (result === 'ok' && !(await stillOldBoot())) {
      if (recovering) return;
      recovering = true;
      leaveAndReload();
      return;
    }
    if (result === 'fail') {
      // Een aangekondigde herstart blijft een herstart, tenzij de browser zelf zegt dat er geen netwerk is
      if (kind === 'restart') kind = navigator.onLine === false ? 'offline' : 'restart';
      else kind = (await internetReachable()) ? 'restart' : 'offline';
    } else kind = 'restart';
    render();
    scheduleRetry(retryDelay());
  }

  async function stillOldBoot() {
    if (!oldBoot || Date.now() > oldBootUntil) return false;
    try {
      const res = await nativeFetch('/api/admin/status', { credentials: 'same-origin', cache: 'no-store' });
      return !res.ok || (await res.json()).bootId === oldBoot;
    } catch (error) {
      return true;
    }
  }

  // =====================================================
  // FETCH + EVENTSOURCE OMWIKKELEN
  // =====================================================
  window.fetch = async function (...args) {
    try {
      noteRequest(args);
      const res = await nativeFetch(...args);
      if (DOWN_STATUS.has(res.status)) suspect();
      else watchBalance(args, res);
      return res;
    } catch (error) {
      // Afgebroken verzoeken (bijv. bij wegnavigeren) zijn geen storing
      if (!(error && error.name === 'AbortError')) suspect();
      throw error;
    }
  };

  if (window.EventSource) {
    const NativeEventSource = window.EventSource;
    class WatchedEventSource extends NativeEventSource {
      constructor(url, options) {
        super(url, options);
        // De server meldt zelf dat hij herstart: dan hoeft er niets meer gecontroleerd te worden
        this.addEventListener('restart', () => goDown('restart'));
        // Verbinding weg: meteen controleren. Een herstart wordt direct gemeld, een hapering krijgt een paar kansen.
        this.addEventListener('error', () => {
          if (this.readyState !== NativeEventSource.OPEN) suspect();
        });
      }
    }
    window.EventSource = WatchedEventSource;
  }

  // Lichte live-verbinding op élke pagina: de server meldt hiermee een herstart (ook voor pagina's zonder eigen stream).
  // Krijgen we na een verbinding een andere bootId, dan is de bot tussendoor herstart (ook als dat heel kort duurde).
  let liveSource = null;
  if (window.EventSource) {
    let bootId = null;
    const live = new window.EventSource('/api/live');
    liveSource = live;
    live.addEventListener('message', event => {
      let boot = null;
      try { boot = JSON.parse(event.data).boot; } catch (error) { return; }
      if (!boot) return;
      if (bootId && boot !== bootId) {
        goDown('restart');
        retry();
      }
      bootId = boot;
    });
  }

  // Pagina's zonder live-verbinding merken een storing anders pas bij de volgende klik
  setInterval(() => {
    if (!down && !checking && !document.hidden) suspect();
  }, HEARTBEAT_MS);

  window.addEventListener('offline', () => suspect());
  window.addEventListener('online', () => { if (down) retry(); });

  // =====================================================
  // ONLINE SPELERS IN DE MENUBALK
  // =====================================================
  const ONLINE_URL = '/api/online';
  const ONLINE_POLL_MS = 15000;
  const ONLINE_AVATARS = 4;
  const IDLE_MS = 10 * 60 * 1000; // zo lang geen input → je staat als idle in de lijst en telt niet mee
  let lastInput = Date.now();
  const markInput = () => { lastInput = Date.now(); };
  for (const type of ['mousemove', 'mousedown', 'keydown', 'wheel', 'touchstart', 'pointerdown', 'scroll']) {
    window.addEventListener(type, markInput, { passive: true, capture: true });
  }
  const ONLINE_CSS = `
    .vso { position: relative; pointer-events: auto; font-family: inherit; }
    .vso[hidden] { display: none; }
    .vso-btn { display: flex; align-items: center; gap: 8px; box-sizing: border-box; height: var(--vso-h, 38px); padding: 0 12px 0 6px; border-radius: 999px; cursor: pointer;
      background: var(--panel, #16181b); border: 1px solid var(--line, rgba(255,255,255,.07)); color: var(--text, #eceae6);
      font: inherit; font-size: 13px; font-weight: 700; }
    .vso-btn:hover { background: var(--raise, #262a2f); }
    .vso-stack { display: flex; }
    .vso-av { width: 26px; height: 26px; border-radius: 50%; object-fit: cover; flex: none; background: var(--raise, #262a2f);
      border: 2px solid var(--panel, #16181b); display: grid; place-items: center; font-size: 11px; font-weight: 800; color: var(--muted, #8d9299); }
    .vso-stack .vso-av { width: var(--vso-av, 26px); height: var(--vso-av, 26px); }
    .vso-stack > * + * { margin-left: -9px; }
    .vso-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--green, #4cd47b); box-shadow: 0 0 0 3px rgba(76,212,123,.18); flex: none; }
    .vso-stack:empty + .vso-dot { margin-left: 6px; }
    .vso-count { font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; max-width: 90px;
      transition: max-width .35s ease, opacity .25s ease, margin .35s ease; }
    .vso-btn { transition: padding .35s ease, gap .35s ease; }
    .vso.collapsed:not(:hover) .vso-btn { padding-right: 8px; gap: 6px; }
    .vso.collapsed:not(:hover) .vso-count { max-width: 0; opacity: 0; margin-left: -6px; }
    .vso.instant .vso-btn, .vso.instant .vso-count { transition: none; }
    .vso-pop { position: fixed; inset: auto; margin: 0; z-index: 2147483647; box-sizing: border-box; min-width: 200px; max-width: 260px; max-height: 320px; overflow: auto;
      background: var(--side, #1b1d21); border: 1px solid var(--line, rgba(255,255,255,.07)); border-radius: 12px; padding: 6px;
      color: var(--text, #eceae6); font-family: inherit; box-shadow: 0 16px 40px rgba(0,0,0,.5); }
    .vso-pop[hidden] { display: none; }
    .vso-pop[popover]:not(:popover-open) { display: none; }
    .vso-pop h3 { margin: 4px 8px 6px; font-size: 11px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: var(--muted, #8d9299); }
    .vso-row { display: flex; align-items: center; gap: 10px; padding: 6px 8px; border-radius: 8px; font-size: 14px; font-weight: 600; color: var(--text, #eceae6); }
    .vso-row .vso-av { border: 0; width: 28px; height: 28px; }
    a.vso-row { text-decoration: none; cursor: pointer; }
    a.vso-row:hover { background: var(--raise, #262a2f); }
    .vso-info { display: flex; flex-direction: column; min-width: 0; line-height: 1.25; }
    .vso-info span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .vso-game { font-size: 12px; font-weight: 600; color: var(--muted, #8d9299); }
    a.vso-row .vso-game { color: var(--green, #4cd47b); }
    .vso-bal { margin-left: auto; padding-left: 8px; flex: none; font-size: 12px; font-weight: 800; color: var(--gold, #f2c14e);
      font-variant-numeric: tabular-nums; white-space: nowrap; }
    .vso-row.idle { opacity: .55; }
    .vso-row.idle .vso-av, .vso-row.idle .vsk { filter: grayscale(1); }
    .vso-idle { margin-left: auto; padding-left: 8px; flex: none; font-size: 12px; font-weight: 700; color: var(--muted, #8d9299); }
    .vso-more { padding: 6px 8px; font-size: 12px; color: var(--muted, #8d9299); }
    @media (max-width: 640px) {
      .vso { margin-left: auto; }
      .vso + .user { margin-left: 0 !important; }
      .vso-btn { padding: 0 10px 0 4px; gap: 6px; }
      .vso-stack > :nth-child(n+3) { display: none; }
      .vso-label { display: none; }
    }
    @media (max-width: 400px) {
      .vso-stack > :nth-child(n+2) { display: none; }
      .vso-btn { padding: 0 9px 0 4px; }
    }
  `;
  let onlineUi = null;
  let onlineTimer = null;
  const ONLINE_COLLAPSE_MS = 3000; // daarna klapt de tekst in en blijven alleen de foto's staan (hover toont hem weer)

  function avatarEl(user) {
    if (user.avatar) {
      const img = document.createElement('img');
      img.className = 'vso-av';
      img.alt = '';
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      img.src = user.avatar;
      return img;
    }
    const span = document.createElement('span');
    span.className = 'vso-av';
    span.textContent = (user.username || '?').charAt(0).toUpperCase();
    return span;
  }

  // Profielfoto met de skin van die speler erboven (web/skins.js)
  function skinnedAvatar(user) {
    const av = avatarEl(user);
    return window.VSkin ? window.VSkin.wrap(av, user.skin, { small: true }) : av;
  }

  function buildOnline() {
    const header = document.querySelector('header');
    if (!header) return null;
    const style = document.createElement('style');
    style.textContent = ONLINE_CSS;
    document.head.append(style);
    const root = document.createElement('div');
    root.className = 'vso';
    root.hidden = true;
    root.innerHTML = `
      <button class="vso-btn" type="button" aria-haspopup="true" aria-expanded="false">
        <span class="vso-stack"></span><span class="vso-dot" aria-hidden="true"></span>
        <span class="vso-count"></span>
      </button>
      <div class="vso-pop" hidden><h3></h3><div class="vso-list"></div></div>`;
    const user = header.querySelector('#user');
    if (user) header.insertBefore(root, user); else header.append(root);
    // Even hoog als de gebruikerspil ernaast, met profielfoto's van dezelfde maat
    if (user && window.ResizeObserver) {
      const match = () => {
        const h = Math.round(user.getBoundingClientRect().height);
        if (h < 28) return;
        root.style.setProperty('--vso-h', `${h}px`);
        const img = user.querySelector('img');
        const av = img ? Math.round(img.getBoundingClientRect().height) : h - 12;
        root.style.setProperty('--vso-av', `${Math.max(20, av - 4)}px`);
      };
      new ResizeObserver(match).observe(user);
      match();
    }
    // Alleen de eerste pagina van een bezoek toont de tekst even; daarna staat hij meteen ingeklapt (geen gespring bij elke klik)
    let seen = false;
    try { seen = sessionStorage.getItem('vso-seen') === '1'; sessionStorage.setItem('vso-seen', '1'); } catch (error) { /* geen opslag */ }
    if (seen) root.classList.add('collapsed', 'instant');
    else setTimeout(() => root.classList.add('collapsed'), ONLINE_COLLAPSE_MS);
    root.addEventListener('pointerenter', () => root.classList.remove('instant'), { once: true });
    const ui = {
      root,
      button: root.querySelector('.vso-btn'),
      stack: root.querySelector('.vso-stack'),
      count: root.querySelector('.vso-count'),
      pop: root.querySelector('.vso-pop'),
      list: root.querySelector('.vso-list')
    };
    // De lijst staat in de top layer (Popover API), zodat hij altijd boven alles op de pagina ligt, wat de
    // stacking context van de kopregel ook is. Zonder Popover API: position fixed met de hoogste z-index.
    const usePopover = typeof ui.pop.showPopover === 'function';
    if (usePopover) { ui.pop.setAttribute('popover', 'manual'); ui.pop.hidden = false; }
    const place = () => {
      const r = ui.button.getBoundingClientRect();
      ui.pop.style.top = `${Math.round(r.bottom + 8)}px`;
      ui.pop.style.right = `${Math.max(8, Math.round(document.documentElement.clientWidth - r.right))}px`;
    };
    let open = false;
    const setOpen = next => {
      if (next === open) return;
      open = next;
      if (open) place();
      if (usePopover) { if (open) ui.pop.showPopover(); else ui.pop.hidePopover(); }
      else ui.pop.hidden = !open;
      ui.button.setAttribute('aria-expanded', String(open));
    };
    window.addEventListener('resize', () => { if (open) place(); });
    window.addEventListener('scroll', () => { if (open) place(); }, { passive: true, capture: true });
    ui.button.addEventListener('click', event => {
      event.stopPropagation();
      setOpen(!open);
    });
    document.addEventListener('click', event => { if (!root.contains(event.target)) setOpen(false); });
    document.addEventListener('keydown', event => { if (event.key === 'Escape') setOpen(false); });
    return ui;
  }

  function renderOnline(data) {
    if (!onlineUi) onlineUi = buildOnline();
    if (!onlineUi) return;
    const users = Array.isArray(data.users) ? data.users : [];
    const count = Number(data.count) || 0;
    onlineUi.root.hidden = users.length === 0;
    onlineUi.stack.replaceChildren(...users.filter(user => !user.idle).slice(0, ONLINE_AVATARS).map(skinnedAvatar));
    onlineUi.count.innerHTML = '';
    onlineUi.count.append(String(count));
    const label = document.createElement('span');
    label.className = 'vso-label';
    label.textContent = ' online';
    onlineUi.count.append(label);
    onlineUi.button.title = `${count} ${count === 1 ? 'speler' : 'spelers'} online`;
    onlineUi.pop.querySelector('h3').textContent = `Nu online · ${count}`;
    onlineUi.list.replaceChildren(...users.map(user => {
      // Met een bekend spel wordt de rij een link naar dat spel
      const game = user.game && typeof user.game.path === 'string' && user.game.path.startsWith('/') ? user.game : null;
      const row = document.createElement(game ? 'a' : 'div');
      row.className = user.idle ? 'vso-row idle' : 'vso-row';
      if (game) {
        row.href = game.path;
        row.title = `Naar ${game.name}`;
      }
      const info = document.createElement('div');
      info.className = 'vso-info';
      const name = document.createElement('span');
      name.textContent = user.username;
      info.append(name);
      if (game) {
        const where = document.createElement('span');
        where.className = 'vso-game';
        where.textContent = game.name;
        info.append(where);
      }
      row.append(skinnedAvatar(user), info);
      if (user.idle) {
        const tag = document.createElement('span');
        tag.className = 'vso-idle';
        tag.textContent = 'Idle';
        tag.title = 'Pagina staat open maar doet al een tijdje niets';
        row.append(tag);
      } else if (Number.isFinite(user.balance)) {
        const bal = document.createElement('span');
        bal.className = 'vso-bal';
        bal.textContent = `${user.balance.toLocaleString('nl-NL')} pt`;
        bal.title = `${user.balance.toLocaleString('nl-NL')} punten`;
        row.append(bal);
      }
      return row;
    }));
    const shownActive = users.filter(user => !user.idle).length;
    if (count > shownActive) {
      const more = document.createElement('div');
      more.className = 'vso-more';
      more.textContent = `+ ${count - shownActive} meer`;
      onlineUi.list.append(more);
    }
  }

  async function pollOnline() {
    clearTimeout(onlineTimer);
    // Een verborgen tabblad telt niet als actief en hoeft ook niets op te halen
    if (!document.hidden && !down) {
      try {
        const res = await nativeFetch(`${ONLINE_URL}?active=1&page=${encodeURIComponent(location.pathname)}&idle=${Date.now() - lastInput >= IDLE_MS ? 1 : 0}&t=${Date.now()}`, { credentials: 'same-origin', cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          renderOnline(data);
          store.online = { at: Date.now(), data };
          saveStore();
        }
      } catch (error) {
        // Storingen worden al door de verbindingsbewaking afgehandeld
      }
    }
    onlineTimer = setTimeout(pollOnline, ONLINE_POLL_MS);
  }

  // Meteen tonen met de lijst van de vorige pagina (max. 2 minuten oud), de echte komt direct daarna
  function startOnline() {
    if (onlineUi) return;
    onlineUi = buildOnline();
    if (onlineUi && store.online && Date.now() - store.online.at < 120000) renderOnline(store.online.data);
  }

  document.addEventListener('visibilitychange', () => { if (!document.hidden) pollOnline(); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', pollOnline);
  else pollOnline();

  // =====================================================
  // NAVIGATIE (één keer opgebouwd voor alle pagina's)
  // =====================================================
  // Nieuwe game? Voeg hem hier toe (plus een tekening in GAME_ART), de pagina's hoeven niets te doen.
  const GAMES = [
    { key: 'disasters', name: 'Disasters', desc: 'Overleef drie golven vol rampen, samen met iedereen', big: true, soon: true },
    { key: 'rocket', name: 'Rocket', desc: 'Cash out voordat de raket ontploft', live: true },
    { key: 'blackjack', name: 'Blackjack', desc: 'Versla de dealer zonder over de 21 te gaan', live: true },
    { key: 'plinko', name: 'Plinko', desc: 'Laat ballen vallen en jaag op de randen' },
    { key: 'mines', name: 'Mines', desc: 'Zoek de diamanten en cash uit vóór de mijn' },
    { key: 'freecell', name: "Baker's Game", desc: 'Solitair: bouw aflopend in dezelfde soort, 200 punten per winst' },
    { key: 'slots', name: 'Slots', desc: 'Draai de rollen en mik op drie op een rij' },
    { key: 'roulette', name: 'Roulette', desc: 'Europese roulette: zet in op je geluksgetal', live: true },
    { key: 'sterrenrad', name: 'Sterrenrad', desc: 'Gameshow in de ruimte met vier bonusspellen', live: true },
    { key: 'routegok', name: 'Routegok', desc: 'Raad de reistijd van een route ergens op aarde', live: true },
    { key: 'wieisjson', name: 'Wie is JSON', desc: 'Zoek JSON in de menigte, hoe sneller hoe meer', live: true },
    { key: 'sport', name: 'Sports', desc: 'Vissstick Sports: bowlen tegen de rest, om de beurt', live: true },
    { key: 'wapentekenen', name: 'Wapentekenen', desc: 'Teken een wapen en vecht ermee in rondes', live: true },
    { key: 'snackmaster', name: 'Snackmaster', desc: 'Je eigen loempiakraam in 3D: frituur, verkoop en verdien' },
    { key: 'fuik', name: 'Fuiken', desc: 'Zet je fuiken uit en haal elk kwartier je vangst op' }
  ];

  const r2 = n => Math.round(n * 100) / 100;

  // Spade/hart rond (0,0), ongeveer 14 breed
  const HEART = 'M0 5C-8-1-7-7-3.5-7C-1.5-7 0-5.5 0-4.5C0-5.5 1.5-7 3.5-7C7-7 8-1 0 5Z';
  const SPADE = 'M0-6C-8 0-7 6-3.5 6C-1.5 6 0 4.5 0 3.5C0 4.5 1.5 6 3.5 6C7 6 8 0 0-6ZM0 3L-2.6 9H2.6Z';

  function rocketArt() {
    const stars = [[14, 12], [38, 8], [62, 18], [90, 10], [140, 14], [150, 44], [28, 36], [70, 40], [132, 66], [104, 58]]
      .map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i % 3 ? 0.8 : 1.3}" fill="#fff" opacity="${i % 2 ? 0.45 : 0.8}"/>`).join('');
    return `<svg viewBox="0 0 160 90" aria-hidden="true"><defs>
      <linearGradient id="vn-rk-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#26306a"/><stop offset="1" stop-color="#0c1022"/></linearGradient>
      <linearGradient id="vn-rk-ln" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#f2c14e" stop-opacity=".1"/><stop offset="1" stop-color="#f2c14e"/></linearGradient>
      <radialGradient id="vn-rk-gl" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ff8a3d" stop-opacity=".55"/><stop offset="1" stop-color="#ff8a3d" stop-opacity="0"/></radialGradient></defs>
      <rect width="160" height="90" fill="url(#vn-rk-bg)"/>${stars}
      <path d="M0 70H160M0 50H160M0 30H160" stroke="#fff" stroke-opacity=".05"/>
      <path d="M8 84Q78 82 116 36" fill="none" stroke="url(#vn-rk-ln)" stroke-width="3" stroke-linecap="round"/>
      <circle cx="116" cy="38" r="16" fill="url(#vn-rk-gl)"/>
      <g transform="translate(106 12) scale(.95) rotate(45 20 20)">
        <path d="M16.6 28.6h6.8L20 38z" fill="#ff7a2f"/><path d="M18.2 28.6h3.6L20 34z" fill="#ffd36b"/>
        <path d="M20 5.5c4.2 3.6 5.8 8.8 5.8 14v8H14.2v-8c0-5.2 1.6-10.4 5.8-14z" fill="#eceae6"/>
        <path d="M14.2 20.5l-4.2 5.6v3.4l4.2-2.4zM25.8 20.5l4.2 5.6v3.4l-4.2-2.4z" fill="#ef5b4c"/>
        <circle cx="20" cy="16.5" r="2.7" fill="#4fa3ff"/>
      </g>
      <text x="12" y="76" font-family="system-ui,sans-serif" font-size="15" font-weight="800" fill="#f2c14e">2.47×</text>
    </svg>`;
  }

  function blackjackArt() {
    const card = (x, y, rot, letter, suit, color) => `<g transform="rotate(${rot} ${x + 19} ${y + 26})">
      <rect x="${x}" y="${y}" width="38" height="52" rx="5" fill="#f7f4ec" stroke="#000" stroke-opacity=".15"/>
      <text x="${x + 5}" y="${y + 13}" font-family="system-ui,sans-serif" font-size="11" font-weight="800" fill="${color}">${letter}</text>
      <path d="${suit}" fill="${color}" transform="translate(${x + 19} ${y + 29}) scale(1.25)"/></g>`;
    const chip = (cx, cy, color) => `<ellipse cx="${cx}" cy="${cy + 2}" rx="12" ry="4.5" fill="#000" opacity=".3"/>
      <ellipse cx="${cx}" cy="${cy}" rx="12" ry="4.5" fill="${color}"/>
      <ellipse cx="${cx}" cy="${cy}" rx="12" ry="4.5" fill="none" stroke="#fff" stroke-width="1.6" stroke-dasharray="3 3.3"/>
      <ellipse cx="${cx}" cy="${cy}" rx="6" ry="2.2" fill="none" stroke="#fff" stroke-opacity=".6"/>`;
    return `<svg viewBox="0 0 160 90" aria-hidden="true"><defs>
      <radialGradient id="vn-bj-bg" cx=".5" cy=".2" r=".9"><stop offset="0" stop-color="#2a8a58"/><stop offset="1" stop-color="#0d3a24"/></radialGradient></defs>
      <rect width="160" height="90" fill="url(#vn-bj-bg)"/>
      <path d="M-10 100A92 64 0 0 1 170 100" fill="none" stroke="#f2c14e" stroke-opacity=".35" stroke-width="1.2"/>
      <path d="M-10 108A92 64 0 0 1 170 108" fill="none" stroke="#f2c14e" stroke-opacity=".2" stroke-width="1.2"/>
      ${card(42, 16, -13, 'A', SPADE, '#16181b')}${card(74, 14, 10, 'K', HEART, '#d0342c')}
      ${chip(132, 78, '#16181b')}${chip(132, 72, '#ef5b4c')}${chip(132, 66, '#2f6fd4')}
      <text x="12" y="80" font-family="system-ui,sans-serif" font-size="15" font-weight="800" fill="#f2c14e">21</text>
    </svg>`;
  }

  function plinkoArt() {
    let pegs = '';
    for (let row = 0; row < 6; row++) {
      for (let i = 0; i <= row + 2; i++) {
        pegs += `<circle cx="${r2(80 + (i - (row + 2) / 2) * 15)}" cy="${r2(12 + row * 10.5)}" r="1.9" fill="#fff" opacity=".8"/>`;
      }
    }
    const colors = ['#ef5b4c', '#f28a4e', '#f2c14e', '#4cd47b', '#f2c14e', '#f28a4e', '#ef5b4c'];
    const slots = colors.map((c, i) => `<rect x="${28.5 + i * 15}" y="77" width="13" height="9" rx="2.5" fill="${c}"/>`).join('');
    return `<svg viewBox="0 0 160 90" aria-hidden="true"><defs>
      <linearGradient id="vn-pl-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3d2475"/><stop offset="1" stop-color="#160d2c"/></linearGradient>
      <radialGradient id="vn-pl-gl" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ff5fa2" stop-opacity=".6"/><stop offset="1" stop-color="#ff5fa2" stop-opacity="0"/></radialGradient></defs>
      <rect width="160" height="90" fill="url(#vn-pl-bg)"/>${pegs}${slots}
      <path d="M80 0Q80 8 76 14T84 26T88 40" fill="none" stroke="#ff5fa2" stroke-opacity=".5" stroke-width="1.4" stroke-dasharray="2 3" stroke-linecap="round"/>
      <circle cx="88" cy="42" r="9" fill="url(#vn-pl-gl)"/>
      <circle cx="88" cy="42" r="3.6" fill="#ff5fa2"/><circle cx="86.9" cy="40.8" r="1.2" fill="#fff" opacity=".8"/>
    </svg>`;
  }

  function slotsArt() {
    const reels = [0, 1, 2].map(i => {
      const x = 39 + i * 28;
      return `<rect x="${x}" y="26" width="25" height="36" rx="4" fill="url(#vn-sl-reel)"/>
        <text x="${x + 12.5}" y="52" text-anchor="middle" font-family="system-ui,sans-serif" font-size="22" font-weight="900" fill="#d0342c">7</text>`;
    }).join('');
    const bulbs = Array.from({ length: 9 }, (_, i) => `<circle cx="${40 + i * 10}" cy="19" r="1.7" fill="${i % 2 ? '#fff6d2' : '#ffb347'}"/>`).join('');
    return `<svg viewBox="0 0 160 90" aria-hidden="true"><defs>
      <radialGradient id="vn-sl-bg" cx=".5" cy=".4" r=".8"><stop offset="0" stop-color="#7a1e33"/><stop offset="1" stop-color="#22080f"/></radialGradient>
      <linearGradient id="vn-sl-fr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd977"/><stop offset="1" stop-color="#c9902a"/></linearGradient>
      <linearGradient id="vn-sl-reel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cfcac0"/><stop offset=".3" stop-color="#fbf8f1"/><stop offset=".7" stop-color="#fbf8f1"/><stop offset="1" stop-color="#cfcac0"/></linearGradient></defs>
      <rect width="160" height="90" fill="url(#vn-sl-bg)"/>
      <path d="M140 46V24" stroke="#9aa0a8" stroke-width="3" stroke-linecap="round"/><circle cx="140" cy="21" r="4.5" fill="#ef5b4c"/>
      <rect x="30" y="12" width="104" height="60" rx="11" fill="url(#vn-sl-fr)"/>
      <rect x="35" y="22" width="94" height="44" rx="7" fill="#16181b"/>${bulbs}${reels}
      <path d="M36 44H128" stroke="#ef5b4c" stroke-width="1.2" stroke-opacity=".7"/>
      <rect x="56" y="74" width="52" height="8" rx="4" fill="#16181b" stroke="#c9902a"/>
    </svg>`;
  }

  function rouletteArt() {
    const cx = 80, cy = 46, r = 32, n = 19;
    let seg = '';
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * Math.PI * 2 - Math.PI / 2;
      const a1 = ((k + 1) / n) * Math.PI * 2 - Math.PI / 2;
      const color = k === 0 ? '#2fb862' : (k % 2 ? '#d0342c' : '#16181b');
      seg += `<path d="M${cx} ${cy}L${r2(cx + r * Math.cos(a0))} ${r2(cy + r * Math.sin(a0))}A${r} ${r} 0 0 1 ${r2(cx + r * Math.cos(a1))} ${r2(cy + r * Math.sin(a1))}Z" fill="${color}"/>`;
    }
    const ball = -0.7;
    return `<svg viewBox="0 0 160 90" aria-hidden="true"><defs>
      <radialGradient id="vn-rl-bg" cx=".5" cy=".5" r=".75"><stop offset="0" stop-color="#16603f"/><stop offset="1" stop-color="#072216"/></radialGradient>
      <radialGradient id="vn-rl-wd" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#9a6a3a"/><stop offset="1" stop-color="#4a2c14"/></radialGradient></defs>
      <rect width="160" height="90" fill="url(#vn-rl-bg)"/>
      <circle cx="${cx}" cy="${cy + 3}" r="38" fill="#000" opacity=".35"/>
      <circle cx="${cx}" cy="${cy}" r="37" fill="url(#vn-rl-wd)"/>${seg}
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#e8c27a" stroke-opacity=".5" stroke-width=".6"/>
      <circle cx="${cx}" cy="${cy}" r="19" fill="url(#vn-rl-wd)" stroke="#e8c27a" stroke-width="1.2"/>
      <path d="M${cx - 11} ${cy}H${cx + 11}M${cx} ${cy - 11}V${cy + 11}" stroke="#e8c27a" stroke-width="2" stroke-linecap="round"/>
      <circle cx="${cx}" cy="${cy}" r="4" fill="#f2d48a"/>
      <circle cx="${r2(cx + 26 * Math.cos(ball))}" cy="${r2(cy + 26 * Math.sin(ball))}" r="2.8" fill="#fff"/>
    </svg>`;
  }

  function sterrenradArt() {
    const cx = 80, cy = 70, r = 46, n = 18;
    const colors = ['#2fc4d6', '#f2b233', '#2fc4d6', '#e0459b', '#2fc4d6', '#7ad94a', '#f2b233', '#2fc4d6', '#c9a6ff'];
    let seg = '';
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * Math.PI * 2 - Math.PI / 2;
      const a1 = ((k + 1) / n) * Math.PI * 2 - Math.PI / 2;
      seg += `<path d="M${cx} ${cy}L${r2(cx + r * Math.cos(a0))} ${r2(cy + r * Math.sin(a0))}A${r} ${r} 0 0 1 ${r2(cx + r * Math.cos(a1))} ${r2(cy + r * Math.sin(a1))}Z" fill="${colors[k % colors.length]}"/>`;
    }
    const bulbs = Array.from({ length: 14 }, (_, i) => {
      const a = Math.PI + (i / 13) * Math.PI;
      return `<circle cx="${r2(cx + 50 * Math.cos(a))}" cy="${r2(cy + 50 * Math.sin(a))}" r="1.6" fill="${i % 2 ? '#fff6d2' : '#ffb347'}"/>`;
    }).join('');
    const stars = [[12, 10], [30, 26], [140, 14], [150, 40], [118, 8], [20, 50], [46, 8]]
      .map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i % 2 ? 0.8 : 1.2}" fill="#fff" opacity=".7"/>`).join('');
    return `<svg viewBox="0 0 160 90" aria-hidden="true"><defs>
      <radialGradient id="vn-sr-bg" cx=".7" cy=".1" r=".9"><stop offset="0" stop-color="#3b2a7a"/><stop offset=".6" stop-color="#120c2c"/><stop offset="1" stop-color="#05040e"/></radialGradient>
      <radialGradient id="vn-sr-pl" cx=".35" cy=".35" r=".7"><stop offset="0" stop-color="#ffb46b"/><stop offset="1" stop-color="#7a2d18"/></radialGradient></defs>
      <rect width="160" height="90" fill="url(#vn-sr-bg)"/>${stars}
      <circle cx="136" cy="22" r="11" fill="url(#vn-sr-pl)"/>
      <ellipse cx="136" cy="22" rx="18" ry="4" fill="none" stroke="#ffd9a8" stroke-opacity=".6"/>
      <circle cx="${cx}" cy="${cy}" r="52" fill="#1a1530" stroke="#c9a6ff" stroke-opacity=".5"/>${seg}${bulbs}
      <circle cx="${cx}" cy="${cy}" r="11" fill="#1a1530" stroke="#f2c14e" stroke-width="2"/>
      <path d="M${cx - 5} 14L${cx + 5} 14L${cx} 26Z" fill="#f2c14e"/>
    </svg>`;
  }

  function routegokArt() {
    const fields = [[0, 0, 70, 40, '#3f5a2c'], [70, 0, 90, 34, '#5b6b3a'], [0, 40, 52, 50, '#4d6a34'], [52, 34, 60, 56, '#6b6a45'], [112, 34, 48, 56, '#3a5530']]
      .map(([x, y, w, h, c]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`).join('');
    return `<svg viewBox="0 0 160 90" aria-hidden="true"><defs>
      <linearGradient id="vn-rg-w" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1d4b6e"/><stop offset="1" stop-color="#0f2c44"/></linearGradient></defs>
      ${fields}
      <path d="M118 0Q128 30 160 40V0Z" fill="url(#vn-rg-w)"/>
      <path d="M0 62L160 50M44 0L58 90M96 0L104 90" stroke="#c9c2a8" stroke-opacity=".35" stroke-width="1.4"/>
      <path d="M22 72C40 70 48 52 62 50S86 58 96 44S118 26 134 22" fill="none" stroke="#000" stroke-opacity=".45" stroke-width="6" stroke-linecap="round"/>
      <path d="M22 72C40 70 48 52 62 50S86 58 96 44S118 26 134 22" fill="none" stroke="#3fc6b0" stroke-width="3.4" stroke-linecap="round"/>
      <circle cx="22" cy="72" r="6" fill="#4cd47b" stroke="#fff" stroke-width="1.6"/><text x="22" y="75.5" text-anchor="middle" font-family="system-ui,sans-serif" font-size="8" font-weight="900" fill="#062612">A</text>
      <circle cx="134" cy="22" r="6" fill="#ef5b4c" stroke="#fff" stroke-width="1.6"/><text x="134" y="25.5" text-anchor="middle" font-family="system-ui,sans-serif" font-size="8" font-weight="900" fill="#fff">B</text>
      <rect x="8" y="8" width="52" height="18" rx="9" fill="#000" opacity=".55"/>
      <text x="34" y="21" text-anchor="middle" font-family="system-ui,sans-serif" font-size="12" font-weight="800" fill="#f2c14e">37 min?</text>
    </svg>`;
  }

  function wieisjsonArt() {
    // Een stukje menigte met JSON onder het vergrootglas
    const crowd = [[14, 30, '#d94b3d', '#2f4b7c'], [30, 24, '#3d6fd9', '#24262b'], [46, 34, '#f3c623', '#6b5a45'], [60, 26, '#2f9e5b', '#7b3fb8'],
      [22, 56, '#e8508a', '#2f4b7c'], [40, 62, '#1fb5a8', '#24262b'], [58, 52, '#7a4fbf', '#c9b48a'], [126, 28, '#e87d2f', '#2f4b7c'],
      [142, 36, '#f2f2ee', '#7b3fb8'], [118, 60, '#d94b3d', '#24262b'], [136, 66, '#3d6fd9', '#6b5a45'], [150, 58, '#f3c623', '#2f4b7c'],
      [10, 82, '#2f9e5b', '#24262b'], [30, 88, '#d9488f', '#2f4b7c'], [128, 90, '#7a4fbf', '#24262b'], [150, 86, '#1fb5a8', '#2f4b7c']];
    const skins = ['#f6d3b3', '#e0ac7e', '#a8714a', '#6b4026'];
    const tiny = (x, y, top, legs, i, k = 1) => `<g transform="translate(${x} ${y}) scale(${k})"><rect x="-2.6" y="-7" width="2.2" height="7" fill="${legs}"/><rect x=".4" y="-7" width="2.2" height="7" fill="${legs}"/>`
      + `<rect x="-3.6" y="-14" width="7.2" height="7.6" rx="1.6" fill="${top}"/><circle cx="0" cy="-16.6" r="2.8" fill="${skins[i % skins.length]}"/></g>`;
    const people = crowd.map(([x, y, top, legs], i) => tiny(x, y, top, legs, i)).join('');
    const json = `<g transform="translate(86 60) scale(1.9)"><rect x="-2.6" y="-7" width="2.2" height="7" fill="#7b3fb8"/><rect x=".4" y="-7" width="2.2" height="7" fill="#7b3fb8"/>`
      + `<rect x="-3.6" y="-14" width="7.2" height="7.6" rx="1.6" fill="#1fb5a8"/><path d="M-.9 -13Q-1.7 -13 -1.7 -12.2V-10.9L-2.2 -10.6L-1.7 -10.3V-9Q-1.7 -8.2 -.9 -8.2M.9 -13Q1.7 -13 1.7 -12.2V-10.9L2.2 -10.6L1.7 -10.3V-9Q1.7 -8.2 .9 -8.2" fill="none" stroke="#fff" stroke-width=".55"/>`
      + `<circle cx="0" cy="-16.6" r="2.8" fill="#e8b48a"/><circle cx="-1" cy="-16.6" r=".85" fill="none" stroke="#111" stroke-width=".4"/><circle cx="1" cy="-16.6" r=".85" fill="none" stroke="#111" stroke-width=".4"/>`
      + `<ellipse cx="0" cy="-18.4" rx="4.4" ry="1.1" fill="#d9ad1f"/><path d="M-2.6 -18.4L-2.2 -21Q0 -21.8 2.2 -21L2.6 -18.4Z" fill="#f3c623"/><rect x="-2.5" y="-19.6" width="5" height=".8" fill="#a8790c"/></g>`;
    return `<svg viewBox="0 0 160 90" aria-hidden="true"><defs>
      <linearGradient id="vn-js-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7ab955"/><stop offset="1" stop-color="#4f8f36"/></linearGradient>
      <radialGradient id="vn-js-lens" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset="1" stop-color="#bfe8ff" stop-opacity=".08"/></radialGradient>
      <clipPath id="vn-js-clip"><circle cx="86" cy="46" r="27"/></clipPath></defs>
      <rect width="160" height="90" fill="url(#vn-js-bg)"/>${people}
      <circle cx="86" cy="46" r="27" fill="#6fae4a"/><g clip-path="url(#vn-js-clip)">${tiny(66, 62, '#d94b3d', '#24262b', 1, 1.9)}${tiny(108, 66, '#3d6fd9', '#2f4b7c', 2, 1.9)}${json}</g>
      <circle cx="86" cy="46" r="27" fill="url(#vn-js-lens)" stroke="#2a2f36" stroke-width="5"/><circle cx="86" cy="46" r="27" fill="none" stroke="#9aa0a8" stroke-width="1.6"/>
      <path d="M106 66L124 84" stroke="#2a2f36" stroke-width="8" stroke-linecap="round"/><path d="M107 67L123 83" stroke="#8a5a34" stroke-width="5" stroke-linecap="round"/>
      <rect x="6" y="6" width="52" height="16" rx="8" fill="#000" opacity=".55"/>
      <text x="32" y="18" text-anchor="middle" font-family="system-ui,sans-serif" font-size="11" font-weight="800" fill="#f3c623">{ JSON }</text>
    </svg>`;
  }

  function wapentekenenArt() {
    // Twee stickmannetjes op ruitjespapier: een getekend zwaard tegen een kladderige waterpistool-banaan
    const grid = Array.from({ length: 9 }, (_, i) => `<path d="M0 ${i * 10 + 5}H160" stroke="#9fc3e8" stroke-width=".5"/>`).join('')
      + Array.from({ length: 16 }, (_, i) => `<path d="M${i * 10 + 5} 0V90" stroke="#9fc3e8" stroke-width=".5"/>`).join('');
    const stick = (x, dir, head) => `<g transform="translate(${x} 0)" stroke="#16181b" stroke-width="2.6" stroke-linecap="round" fill="none">
        <path d="M0 44V64M0 64L-8 80M0 64L8 80M0 50L${dir * 12} 56M0 50L${-dir * 9} 60"/>
        <circle cx="0" cy="33" r="10" fill="${head}"/><circle cx="${dir * 3}" cy="31" r="1.4" fill="#16181b" stroke="none"/></g>`;
    return `<svg viewBox="0 0 160 90" aria-hidden="true">
      <rect width="160" height="90" fill="#fbf8ef"/>${grid}<path d="M14 0V90" stroke="#ef8a8a" stroke-width="1"/>
      <path d="M8 82Q80 78 152 83" stroke="#16181b" stroke-width="1.4" fill="none" stroke-dasharray="3 2"/>
      ${stick(38, 1, '#f2c14e')}${stick(122, -1, '#5ec8ff')}
      <g stroke-linecap="round" stroke-linejoin="round"><path d="M50 56L72 22" stroke="#7a7f87" stroke-width="5"/><path d="M50 56L72 22" stroke="#d9dde2" stroke-width="2.4"/>
        <path d="M45 50L56 58" stroke="#a0522d" stroke-width="3.4"/><path d="M48 59L52 54" stroke="#6b3a1e" stroke-width="3"/></g>
      <path d="M110 56Q100 54 96 46Q104 50 112 48Z" fill="#f7d33b" stroke="#a37d00" stroke-width="1.4" stroke-linejoin="round"/>
      <path d="M94 45Q88 40 80 41M93 47Q86 47 79 50M94 49Q88 54 82 57" stroke="#5ec8ff" stroke-width="1.8" stroke-linecap="round" fill="none" stroke-dasharray="2.5 3"/>
      <path d="M72 18l3 -6M76 22l6 -2M68 16l-1 -6" stroke="#ff7a59" stroke-width="1.6" stroke-linecap="round"/>
      <g transform="rotate(-8 80 14)"><rect x="66" y="5" width="28" height="15" rx="4" fill="#ff7a59"/><text x="80" y="16.5" text-anchor="middle" font-family="system-ui,sans-serif" font-size="10" font-weight="900" fill="#fff">VS</text></g>
      <path d="M130 70l12 -26l4 2l-12 26l-5 2z" fill="#f2c14e" stroke="#16181b" stroke-width="1.2" stroke-linejoin="round"/><path d="M130 70l-1 5l5 -3" fill="#16181b"/>
    </svg>`;
  }

  function fuikArt() {
    const bubbles = [[22, 70, 2.2], [30, 56, 1.4], [128, 64, 2], [138, 48, 1.3], [118, 30, 1.6], [48, 24, 1.2], [96, 74, 1.5]]
      .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#bff3e4" stroke-opacity=".55" stroke-width=".9"/>`).join('');
    const hoops = [42, 56, 70, 84, 98].map((x, i) => {
      const ry = 17 - i * 1.8;
      return `<ellipse cx="${x}" cy="52" rx="4.2" ry="${ry}" fill="none" stroke="#c8b58a" stroke-width="1.7"/>`;
    }).join('');
    return `<svg viewBox="0 0 160 90" aria-hidden="true"><defs>
      <linearGradient id="vn-fk-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1f7f86"/><stop offset=".55" stop-color="#0f4a5c"/><stop offset="1" stop-color="#082a38"/></linearGradient>
      <linearGradient id="vn-fk-net" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#e7d9b0" stop-opacity=".5"/><stop offset="1" stop-color="#b9a46f" stop-opacity=".22"/></linearGradient>
      <linearGradient id="vn-fk-fish" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe08a"/><stop offset="1" stop-color="#e49b2c"/></linearGradient></defs>
      <rect width="160" height="90" fill="url(#vn-fk-bg)"/>
      <path d="M0 0H160V9Q140 4 120 9T80 9T40 9T0 9Z" fill="#8fe3d0" opacity=".35"/>
      <path d="M30 0L52 90H18ZM92 0L120 90H84Z" fill="#fff" opacity=".05"/>
      <path d="M0 84Q40 76 80 82T160 80V90H0Z" fill="#0a1f29"/>
      <path d="M26 86c1-8 0-12-2-16M138 88c0-9 2-14 4-18" stroke="#2f8f64" stroke-width="2.2" stroke-linecap="round" fill="none"/>
      <path d="M112 48L152 40V64L112 56Z" fill="#000" opacity=".15"/>
      <path d="M36 36L106 40V64L36 68Z" fill="url(#vn-fk-net)" stroke="#c8b58a" stroke-width="1.3" stroke-linejoin="round"/>
      <path d="M36 44H106M36 52H106M36 60H106" stroke="#e7d9b0" stroke-opacity=".28" stroke-width=".7"/>
      ${hoops}
      <path d="M36 36Q20 52 36 68" fill="none" stroke="#c8b58a" stroke-width="2" stroke-linecap="round"/>
      <path d="M34 40Q56 52 34 64" fill="#06202b" fill-opacity=".85" stroke="#c8b58a" stroke-width="1.3"/>
      <g transform="translate(62 50)"><path d="M0 4c4-6 10-7 15-3l5-4v11l-5-4c-5 4-11 3-15-0z" fill="url(#vn-fk-fish)"/><circle cx="4.5" cy="2.6" r="1.1" fill="#3b2400"/></g>
      <g transform="translate(78 57) scale(.7)"><path d="M0 4c4-6 10-7 15-3l5-4v11l-5-4c-5 4-11 3-15-0z" fill="#b9c6cf"/><circle cx="4.5" cy="2.6" r="1.1" fill="#26323a"/></g>
      <path d="M106 52C122 46 136 30 140 12" fill="none" stroke="#e7d9b0" stroke-width="1.4" stroke-dasharray="3 2.2"/>
      <circle cx="140" cy="9" r="5.2" fill="#ef5b4c" stroke="#fff" stroke-width="1.2"/><path d="M134.8 9h10.4" stroke="#fff" stroke-width="1.2"/>
      ${bubbles}
    </svg>`;
  }

  function minesArt() {
    const gem = (x, y) => `<path d="M${x + 5} ${y + 5}h8l5 6-9 10-9-10z" fill="#3ee68a"/><path d="M${x} ${y + 11}h18l-9 10z" fill="#12a957"/><path d="M${x + 5} ${y + 5}l2 6 2-6 2 6 2-6z" fill="#c9ffe0"/>`;
    const bomb = (x, y) => `<path d="M${x + 9} ${y + 4}v18M${x} ${y + 13}h18M${x + 3} ${y + 7}l12 12M${x + 15} ${y + 7}L${x + 3} ${y + 19}" stroke="#9c1c1a" stroke-width="2.4" stroke-linecap="round"/><circle cx="${x + 9}" cy="${y + 13}" r="7" fill="#e0332b"/><circle cx="${x + 6.5}" cy="${y + 10.5}" r="1.9" fill="#fff" opacity=".7"/>`;
    const open = { '0,1': gem, '1,3': bomb, '2,0': gem, '2,2': gem };
    let grid = '';
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 5; col++) {
        const x = 21 + col * 24, y = 9 + row * 25;
        const draw = open[`${row},${col}`];
        grid += draw
          ? `<rect x="${x}" y="${y + 2}" width="22" height="22" rx="4" fill="#071d2a"/>${draw(x + 2, y)}`
          : `<rect x="${x}" y="${y + 2}" width="22" height="22" rx="4" fill="#1c2b35"/><rect x="${x}" y="${y}" width="22" height="22" rx="4" fill="#3d5868"/>`;
      }
    }
    return `<svg viewBox="0 0 160 90" aria-hidden="true"><defs>
      <radialGradient id="vn-mn-bg" cx=".5" cy=".35" r=".8"><stop offset="0" stop-color="#17506b"/><stop offset="1" stop-color="#081c28"/></radialGradient></defs>
      <rect width="160" height="90" fill="url(#vn-mn-bg)"/>${grid}
    </svg>`;
  }

  function freecellArt() {
    const card = (x, y, rot, letter, suit, color) => `<g transform="rotate(${rot} ${x + 14} ${y + 17})">
      <rect x="${x}" y="${y}" width="28" height="36" rx="4" fill="#f7f4ec" stroke="#000" stroke-opacity=".18"/>
      <text x="${x + 4}" y="${y + 11}" font-family="system-ui,sans-serif" font-size="10" font-weight="800" fill="${color}">${letter}</text>
      <path d="${suit}" fill="${color}" transform="translate(${x + 14} ${y + 22}) scale(.8)"/></g>`;
    const slot = (i, foundation) => {
      const x = 6 + i * 19;
      return `<rect x="${x}" y="8" width="15" height="20" rx="3" fill="#0a2e1c" fill-opacity=".45" stroke="${foundation ? '#e7c56a' : '#cfe8d8'}" stroke-opacity="${foundation ? '.45' : '.3'}" stroke-width="1"/>`
        + (foundation ? `<circle cx="${x + 7.5}" cy="18" r="2.2" fill="none" stroke="#cfe8d8" stroke-opacity=".35" stroke-width="1"/>` : '');
    };
    const slots = [0, 1, 2, 3].map(i => slot(i, false)).join('') + [4, 5, 6, 7].map(i => slot(i, true)).join('');
    return `<svg viewBox="0 0 160 90" aria-hidden="true"><defs>
      <radialGradient id="vn-fc-bg" cx=".5" cy=".35" r=".85"><stop offset="0" stop-color="#2a8a58"/><stop offset="1" stop-color="#0b3320"/></radialGradient>
      <radialGradient id="vn-fc-gl" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#f2c14e" stop-opacity=".25"/><stop offset="1" stop-color="#f2c14e" stop-opacity="0"/></radialGradient>
      <filter id="vn-fc-sh" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="2" stdDeviation="1.6" flood-color="#000" flood-opacity=".35"/></filter></defs>
      <rect width="160" height="90" fill="url(#vn-fc-bg)"/>
      <path d="M-8 96A90 58 0 0 1 168 96" fill="none" stroke="#f2c14e" stroke-opacity=".22" stroke-width="1.2"/>
      <path d="M-8 102A90 58 0 0 1 168 102" fill="none" stroke="#f2c14e" stroke-opacity=".12" stroke-width="1.2"/>
      ${slots}
      <g filter="url(#vn-fc-sh)">${card(50, 38, -8, '9', HEART, '#d0342c')}${card(82, 38, 8, '8', HEART, '#d0342c')}</g>
      <circle cx="132" cy="62" r="20" fill="url(#vn-fc-gl)"/>
      <rect x="112" y="52" width="40" height="20" rx="10" fill="#f2c14e" stroke="#fff6d2" stroke-opacity=".7" stroke-width="1"/>
      <text x="132" y="66.5" text-anchor="middle" font-family="system-ui,sans-serif" font-size="12" font-weight="900" fill="#3a2a05">+50</text>
    </svg>`;
  }

  function sportArt() {
    const pin = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0-22C-3-22-4-19-3.6-15C-3.3-12-2.2-10-2.6-7C-3.4-3-7 1-7 8C-7 14-4 18-3 20H3C4 18 7 14 7 8C7 1 3.4-3 2.6-7C2.2-10 3.3-12 3.6-15C4-19 3-22 0-22Z" fill="#fff" stroke="#c9d3dc" stroke-width=".8"/><path d="M-3.1-9.5H3.1M-2.8-7.6H2.8" stroke="#e8413c" stroke-width="1.3"/></g>`;
    return `<svg viewBox="0 0 160 90" aria-hidden="true"><defs>
      <linearGradient id="vn-sp-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eaf6fd"/><stop offset="1" stop-color="#b9def3"/></linearGradient>
      <linearGradient id="vn-sp-ln" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e9c79a"/><stop offset="1" stop-color="#c9955c"/></linearGradient>
      <radialGradient id="vn-sp-bl" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#7fb4ff"/><stop offset=".6" stop-color="#2f7bf5"/><stop offset="1" stop-color="#173f8f"/></radialGradient></defs>
      <rect width="160" height="90" fill="url(#vn-sp-bg)"/>
      <path d="M0 18H160M0 30H160M0 42H160" stroke="#fff" stroke-opacity=".55" stroke-width="5"/>
      <path d="M62 50H98L134 90H26Z" fill="url(#vn-sp-ln)"/>
      <path d="M80 50V90M71 50L60 90M89 50L100 90" stroke="#a8743f" stroke-opacity=".35"/>
      ${pin(80, 46, .62)}${pin(73, 47, .62)}${pin(87, 47, .62)}${pin(66, 48, .62)}${pin(94, 48, .62)}
      <circle cx="54" cy="74" r="11" fill="url(#vn-sp-bl)"/><circle cx="51" cy="69" r="1.5" fill="#0c2552"/><circle cx="56" cy="68.5" r="1.5" fill="#0c2552"/><circle cx="53.5" cy="73" r="1.6" fill="#0c2552"/>
      <text x="10" y="22" font-family="system-ui,sans-serif" font-size="13" font-weight="800" fill="#3d6f93" letter-spacing=".5">SPORTS</text>
    </svg>`;
  }

  // Uitgelichte banner bovenaan het casino: een breed apocalyptisch tafereel (vulkaan, bliksem, tornado,
  // meteoren en water). De actie staat rechts; links blijft het donker, daar komt de tekst over.
  function disastersArt() {
    const rain = Array.from({ length: 34 }, (_, i) => {
      const x = 250 + (i * 53 + 13) % 390, y = (i * 37 + 7) % 150;
      return `<path d="M${x} ${y}l-3 9" stroke="#a9dcff" stroke-opacity="${i % 3 ? 0.3 : 0.55}" stroke-width="1.1" stroke-linecap="round"/>`;
    }).join('');
    const stars = [[40, 22], [92, 48], [150, 18], [210, 40], [268, 14], [330, 30], [120, 80], [24, 70]]
      .map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i % 2 ? 0.9 : 1.3}" fill="#fff" opacity="${i % 2 ? 0.35 : 0.6}"/>`).join('');
    const meteor = (x, y, len, r) => `<g transform="rotate(24 ${x} ${y})">
      <path d="M${x - len} ${y}h${len}" stroke="#ff8a3d" stroke-width="${r * 1.6}" stroke-linecap="round" opacity=".16"/>
      <rect x="${x - len}" y="${y - r * 0.38}" width="${len}" height="${r * 0.76}" rx="${r * 0.38}" fill="#ffb347" opacity=".7"/>
      <circle cx="${x}" cy="${y}" r="${r}" fill="#ffe69a"/><circle cx="${x}" cy="${y}" r="${r * 1.8}" fill="#ffb347" opacity=".2"/></g>`;
    return `<svg viewBox="0 0 640 180" preserveAspectRatio="xMaxYMid slice" aria-hidden="true"><defs>
      <linearGradient id="vn-ds-sky" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#140f26"/><stop offset=".55" stop-color="#3d1b47"/><stop offset="1" stop-color="#b8452a"/></linearGradient>
      <radialGradient id="vn-ds-glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffc35c" stop-opacity=".9"/><stop offset="1" stop-color="#ff5f2a" stop-opacity="0"/></radialGradient>
      <linearGradient id="vn-ds-lava" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe067"/><stop offset="1" stop-color="#ff4c1a"/></linearGradient>
      <linearGradient id="vn-ds-water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#20527f"/><stop offset="1" stop-color="#081b2e"/></linearGradient>
      <linearGradient id="vn-ds-tor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c3ccda"/><stop offset="1" stop-color="#69768c"/></linearGradient></defs>
      <rect width="640" height="180" fill="url(#vn-ds-sky)"/>${stars}
      <circle cx="575" cy="58" r="70" fill="url(#vn-ds-glow)"/>
      <circle cx="575" cy="58" r="20" fill="#ffd27b"/>
      ${rain}
      <path d="M300 160L382 52l14 18 12-12 96 102z" fill="#1c1628"/>
      <path d="M380 58l9 13 8-8 12 18-14 79h-46z" fill="#2b1d35"/>
      <path d="M392 54c6 4 9 9 9 16" fill="none" stroke="#ffd166" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M388 82c-3 18-2 38 3 58" fill="none" stroke="url(#vn-ds-lava)" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M383 40c-10-10-6-22 6-24 4-10 20-10 24 0 12 0 14 14 4 20" fill="#3a2f45" opacity=".75"/>
      <path d="M462 0L448 38l18-6-15 42" fill="none" stroke="#ffe96a" stroke-width="8" stroke-linejoin="round" stroke-linecap="round" opacity=".16"/>
      <path d="M462 0L448 38l18-6-15 42" fill="none" stroke="#fff3a6" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round"/>
      <g transform="translate(540 38)" fill="none" stroke="url(#vn-ds-tor)" stroke-linecap="round" opacity=".88">
        <ellipse cx="0" cy="0" rx="32" ry="7" stroke-width="5"/>
        <ellipse cx="-4" cy="15" rx="27" ry="6" stroke-width="5"/>
        <ellipse cx="2" cy="30" rx="22" ry="5.5" stroke-width="4.5"/>
        <ellipse cx="-5" cy="45" rx="17" ry="5" stroke-width="4"/>
        <ellipse cx="1" cy="59" rx="13" ry="4.5" stroke-width="3.5"/>
        <ellipse cx="-5" cy="72" rx="9" ry="4" stroke-width="3"/>
        <ellipse cx="-1" cy="84" rx="6" ry="3.5" stroke-width="2.5"/>
        <path d="M-3 91c-4 5-10 8-17 10" stroke-width="2.4"/>
      </g>
      ${meteor(300, 46, 46, 5)}${meteor(498, 104, 30, 3.6)}${meteor(250, 20, 26, 3)}
      <path d="M240 150c30-6 50 2 80-3s42-9 72-2 46 3 70 0 40-4 60 0 40 2 58-2 40 0 60 2v35H240z" fill="#10141c"/>
      <path d="M240 164c30-4 50 4 82-1s46-7 76-2 36 5 60 2 42-3 60 2 40 1 62-2 40 0 60 2v15H240z" fill="url(#vn-ds-water)"/>
      <path d="M240 164c30-4 50 4 82-1s46-7 76-2 36 5 60 2 42-3 60 2 40 1 62-2 40 0 60 2" fill="none" stroke="#4b9bd4" stroke-width="2" opacity=".55"/>
      <path d="M330 152l14 5-5 7m112-12l11 4 2 8m80-11l13 5-3 7" fill="none" stroke="url(#vn-ds-lava)" stroke-width="2.4" stroke-linecap="round"/>
      <g transform="translate(470 129)">
        <rect x="-5" y="1" width="4" height="7" rx="1.4" fill="#e9eef5"/>
        <rect x="9" y="1" width="4" height="7" rx="1.4" fill="#e9eef5"/>
        <rect x="0" y="0" width="8" height="11" rx="1.4" fill="#e9eef5"/>
        <rect x="-1" y="10" width="3.4" height="9" fill="#243045"/>
        <rect x="5.6" y="10" width="3.4" height="9" fill="#243045"/>
        <rect x="0" y="10" width="8" height="5" fill="#ef5b4c"/>
      </g>
    </svg>`;
  }

  function snackmasterArt() {
    const stripes = Array.from({ length: 8 }, (_, i) => `<path d="M${12 + i * 17} 12h17v14a8.5 7 0 0 1-17 0z" fill="${i % 2 ? '#fff4e0' : '#e2483d'}"/>`).join('');
    const roll = (x, y, r) => `<g transform="translate(${x} ${y}) rotate(${r})"><rect x="-17" y="-5.5" width="34" height="11" rx="5.5" fill="url(#vn-sm-l)"/><path d="M-9-5.2l5 10.4M0-5.2l5 10.4" stroke="#8a4a14" stroke-opacity=".45" stroke-width="1.2"/><ellipse cx="16" cy="0" rx="2" ry="4" fill="#8a4a14" opacity=".55"/></g>`;
    return `<svg viewBox="0 0 160 90" aria-hidden="true"><defs>
      <linearGradient id="vn-sm-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b2a5c"/><stop offset="1" stop-color="#f08a4b"/></linearGradient>
      <linearGradient id="vn-sm-l" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3b85a"/><stop offset="1" stop-color="#b9681f"/></linearGradient></defs>
      <rect width="160" height="90" fill="url(#vn-sm-bg)"/>
      <circle cx="128" cy="44" r="12" fill="#ffd98a" opacity=".8"/>
      <rect x="16" y="20" width="4" height="60" fill="#6b3f22"/><rect x="140" y="20" width="4" height="60" fill="#6b3f22"/>
      <rect x="8" y="66" width="144" height="24" fill="#8a5230"/><rect x="8" y="63" width="144" height="5" rx="2" fill="#c98a55"/>
      ${stripes}<rect x="10" y="8" width="140" height="6" rx="3" fill="#b5352c"/>
      <path d="M50 52h60l-6 13H56z" fill="#fff4e0"/><path d="M50 52h60l-1.4 3H51.4z" fill="#e2483d"/>
      ${roll(68, 48, -14)}${roll(92, 47, 12)}${roll(80, 42, -3)}
      <path d="M62 43q5-5 9 0t9 0 9 0 9 0" fill="none" stroke="#e8321f" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M70 33q-4-5 0-9M82 32q-4-5 0-9M94 33q-4-5 0-9" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="1.8" stroke-linecap="round"/>
    </svg>`;
  }

  const GAME_ART = { snackmaster: snackmasterArt, disasters: disastersArt, mines: minesArt, freecell: freecellArt, rocket: rocketArt, blackjack: blackjackArt, plinko: plinkoArt, slots: slotsArt, roulette: rouletteArt, sterrenrad: sterrenradArt, routegok: routegokArt, wieisjson: wieisjsonArt, sport: sportArt, wapentekenen: wapentekenenArt, fuik: fuikArt };

  // ---------- Iconen voor de menuknoppen (op telefoon staan ze boven de tekst, als tabbalk) ----------
  const ICONS = {
    casino: '<svg class="vn-ic" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.6" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="3.6 2.3"/><circle cx="10" cy="10" r="3.6" fill="currentColor"/></svg>',
    spin: '<svg class="vn-ic" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 11V4M10 11l6 3.5M10 11l-6 3.5" stroke="currentColor" stroke-width="1.6"/><path d="M7.5 1.5h5L10 5z" fill="currentColor"/></svg>',
    keys: '<svg class="vn-ic" viewBox="0 0 20 20" aria-hidden="true"><circle cx="6.5" cy="10" r="3.6" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M10 10h8M15 10v3.5M18 10v2.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
    shop: '<svg class="vn-ic" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 7h12l-1.2 10.5H5.2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M7 8V6a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    stats: '<svg class="vn-ic" viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 17.5h13" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><rect x="4" y="10" width="3.2" height="5.5" rx="1" fill="currentColor"/><rect x="8.4" y="4" width="3.2" height="11.5" rx="1" fill="currentColor"/><rect x="12.8" y="7.5" width="3.2" height="8" rx="1" fill="currentColor"/></svg>',
    weddenschappen: '<svg class="vn-ic" viewBox="0 0 20 20" aria-hidden="true"><rect x="2.5" y="2.5" width="15" height="15" rx="4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="7" cy="7" r="1.6" fill="currentColor"/><circle cx="13" cy="7" r="1.6" fill="currentColor"/><circle cx="10" cy="10" r="1.6" fill="currentColor"/><circle cx="7" cy="13" r="1.6" fill="currentColor"/><circle cx="13" cy="13" r="1.6" fill="currentColor"/></svg>',
    afwas: '<svg class="vn-ic" viewBox="0 0 20 20" aria-hidden="true"><circle cx="9" cy="11.5" r="6" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="9" cy="11.5" r="2.6" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="15.5" cy="4.5" r="2" fill="currentColor"/></svg>',
    admin: '<svg class="vn-ic" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2l6.5 2.6v4.6c0 4.4-2.8 7.4-6.5 8.6-3.7-1.2-6.5-4.2-6.5-8.6V4.6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M7 10l2.2 2.2L13.3 8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };

  const NAV_CSS = `
    .nav { display: flex; align-items: center; gap: 4px; background: var(--nav-bg, var(--panel, #16181b)); border: 1px solid var(--line, rgba(255,255,255,.07));
      border-radius: 999px; padding: 4px; margin-right: auto; margin-left: 18px; backdrop-filter: var(--nav-blur, none); -webkit-backdrop-filter: var(--nav-blur, none);
      -webkit-tap-highlight-color: transparent; }
    .nav > a, .vn-trigger { position: relative; display: flex; align-items: center; justify-content: center; gap: 7px; color: var(--muted, #8d9299); text-decoration: none;
      font: inherit; font-size: 14px; font-weight: 700; line-height: 1.2; padding: 7px 14px; border-radius: 999px; white-space: nowrap;
      background: none; border: 0; cursor: pointer; box-sizing: border-box; transition: color .15s ease, background-color .15s ease; touch-action: manipulation; }
    .nav > a:hover, .vn-trigger:hover { color: var(--text, #eceae6); }
    .nav > a.active, .vn-trigger.active, .vn-trigger[aria-expanded="true"] { background: var(--raise, #262a2f); color: var(--text, #eceae6); }
    /* Glijdende markering onder de huidige pagina: schuift bij het wisselen van de vorige naar de nieuwe knop */
    .nav { position: relative; isolation: isolate; }
    .nav.vn-has-ind > a.active, .nav.vn-has-ind > .vn-trigger.active:not([aria-expanded="true"]) { background: transparent; }
    .vn-ind { position: absolute; top: 0; left: 0; z-index: -1; border-radius: 999px; background: var(--raise, #262a2f); pointer-events: none;
      box-shadow: inset 0 0 0 1px rgba(255,255,255,.05), 0 2px 10px rgba(0,0,0,.25); opacity: 0; }
    .vn-ind.on { opacity: 1; }
    .vn-ind.go { transition: transform .42s cubic-bezier(.3,1.25,.45,1), width .42s cubic-bezier(.3,1.25,.45,1), height .3s ease; }
    .nav > a:active, .vn-trigger:active { transform: scale(.95); }
    .nav > a, .vn-trigger { transition: color .15s ease, background-color .15s ease, transform .12s ease; }
    .nav > a:focus-visible, .vn-trigger:focus-visible { outline: 2px solid var(--gold, #f2c14e); outline-offset: 1px; }
    .nav .vn-ic { display: none; width: 18px; height: 18px; flex: none; }
    .nav .vn-s { display: none; }
    .vn-trigger .vn-chip { width: 15px; height: 15px; flex: none; color: #f2c14e; }
    .vn-trigger .vn-chev { width: 10px; height: 10px; flex: none; opacity: .7; transition: transform .2s ease; }
    .vn-trigger[aria-expanded="true"] .vn-chev { transform: rotate(180deg); }
    /* Alle spelnamen liggen op elkaar: de knop is dus altijd zo breed als de langste naam en verspringt nooit */
    .vn-label { display: grid; justify-items: center; }
    .vn-label > span { grid-area: 1 / 1; visibility: hidden; }
    .vn-label > span.on { visibility: visible; }
    .brand .word b { white-space: nowrap; }

    .vn-panel { position: absolute; top: 0; left: 0; z-index: 2147482000; box-sizing: border-box; padding: 14px; border-radius: 18px; overflow: auto; overscroll-behavior: contain;
      background: var(--side, #1b1d21); border: 1px solid var(--line, rgba(255,255,255,.07)); box-shadow: 0 24px 60px rgba(0,0,0,.55);
      font-family: system-ui, -apple-system, "Segoe UI", Roboto, "DejaVu Sans", sans-serif; color: var(--text, #eceae6);
      opacity: 0; visibility: hidden; transform: translateY(-6px) scale(.985); transform-origin: top left;
      transition: opacity .16s ease, transform .22s cubic-bezier(.2,1,.3,1), visibility 0s linear .22s; }
    .vn-panel.open { opacity: 1; visibility: visible; transform: none; transition-delay: 0s; }
    /* Dicht menu: de geanimeerde spelplaatjes en LIVE-puntjes staan stil. Anders rekent de browser ze
       elk frame opnieuw uit (stijl + layout), op elke pagina, ook al zie je ze niet. */
    .vn-panel:not(.open) *, .vn-panel:not(.open) *::before, .vn-panel:not(.open) *::after { animation-play-state: paused !important; }
    .vn-head { display: flex; justify-content: space-between; align-items: baseline; margin: 0 4px 12px; }
    .vn-head span { font-size: 11px; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; color: var(--muted, #8d9299); }
    .vn-head small { font-size: 12px; color: var(--muted, #8d9299); }
    .vn-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; }
    .vn-card { display: flex; flex-direction: column; gap: 3px; padding: 6px 6px 10px; border-radius: 14px; text-decoration: none;
      color: var(--text, #eceae6); border: 1px solid transparent; transition: background .15s ease, transform .15s ease, border-color .15s ease; -webkit-tap-highlight-color: transparent; }
    .vn-card:hover, .vn-card:focus-visible { background: var(--raise, #262a2f); transform: translateY(-2px); outline: none; }
    .vn-card.active { border-color: rgba(242,193,78,.5); background: rgba(242,193,78,.06); }
    .vn-art { position: relative; display: block; aspect-ratio: 16 / 9; border-radius: 10px; overflow: hidden; margin-bottom: 6px;
      box-shadow: inset 0 0 0 1px rgba(255,255,255,.06), 0 6px 16px rgba(0,0,0,.35); }
    .vn-art svg { display: block; width: 100%; height: 100%; transition: transform .4s ease; }
    .vn-card:hover .vn-art svg { transform: scale(1.07); }
    .vn-live { position: absolute; top: 6px; right: 6px; font-size: 9px; font-weight: 800; letter-spacing: .08em; line-height: 1;
      padding: 3px 6px 3px 13px; border-radius: 999px; background: rgba(0,0,0,.6); color: #fff; }
    .vn-live::before { content: ''; position: absolute; left: 5px; top: 50%; width: 5px; height: 5px; margin-top: -2.5px; border-radius: 50%;
      background: #ef5b4c; animation: vn-pulse 1.4s ease-out infinite; }
    .vn-now { position: absolute; left: 6px; bottom: 6px; font-size: 9px; font-weight: 800; letter-spacing: .08em; line-height: 1;
      padding: 3px 6px; border-radius: 999px; background: #f2c14e; color: #16181b; }
    /* Uitgelichte game: brede banner over de hele breedte bovenaan, tekst links over het tafereel. */
    .vn-card.big { position: relative; grid-column: 1 / -1; display: block; height: 152px; padding: 0; margin-bottom: 6px; overflow: hidden;
      border: 1px solid rgba(255,255,255,.08); box-shadow: 0 10px 28px rgba(0,0,0,.4); isolation: isolate; }
    .vn-card.big:hover, .vn-card.big:focus-visible { border-color: rgba(255,170,90,.35); background: none; }
    .vn-card.big .vn-art { position: absolute; inset: 0; z-index: -1; aspect-ratio: auto; margin: 0; border-radius: 0; box-shadow: none; }
    .vn-card.big .vn-art::after { content: ''; position: absolute; inset: 0;
      background: linear-gradient(90deg, rgba(14,11,24,.96) 0%, rgba(14,11,24,.82) 34%, rgba(14,11,24,.25) 62%, rgba(14,11,24,0) 80%); }
    .vn-card.big:hover .vn-art svg { transform: scale(1.04); }
    .vn-card.big .vn-big-info { position: absolute; left: 22px; top: 50%; transform: translateY(-50%); width: min(46%, 340px);
      display: flex; flex-direction: column; gap: 6px; }
    .vn-card.big .vn-big-kicker { font-size: 10px; font-weight: 900; letter-spacing: .14em; text-transform: uppercase; color: #ffb36b; }
    .vn-card.big .vn-name { font-size: 32px; font-weight: 900; line-height: 1; padding: 0; letter-spacing: -.02em; text-shadow: 0 2px 12px rgba(0,0,0,.5); }
    .vn-card.big .vn-desc { display: block; padding: 0; font-size: 13px; line-height: 1.35; color: rgba(236,234,230,.72); }
    .vn-card.big .vn-big-foot { position: absolute; right: 16px; bottom: 14px; display: flex; align-items: center; gap: 10px; }
    .vn-card.big .vn-big-fact { font-size: 11px; font-weight: 700; color: rgba(255,255,255,.85); padding: 5px 9px; border-radius: 999px;
      background: rgba(0,0,0,.45); backdrop-filter: blur(4px); }
    .vn-card.big .vn-big-status { font-size: 11px; font-weight: 900; letter-spacing: .08em; line-height: 1; padding: 8px 14px; border-radius: 999px;
      background: rgba(20,16,30,.7); color: var(--gold, #f2c14e); border: 1px solid rgba(242,193,78,.5); backdrop-filter: blur(4px); }
    .vn-card.big .vn-big-status.open { background: var(--green, #4cd47b); color: #0f1a12; border-color: transparent; box-shadow: 0 4px 14px rgba(76,212,123,.35); }
    .vn-card.big .vn-soon { display: none; }
    .vn-card.big .vn-live { top: 12px; right: 12px; }
    .vn-soon { position: absolute; top: 6px; right: 6px; z-index: 1; font-size: 9px; font-weight: 900; letter-spacing: .08em; line-height: 1;
      padding: 3px 7px; border-radius: 999px; background: #f2c14e; color: #16181b; box-shadow: 0 3px 10px rgba(0,0,0,.35); }
    .vn-card.big.soon .vn-art svg { filter: saturate(.85) brightness(.9); }
    .vn-card.big.soon:hover .vn-art svg { transform: none; }
    .vn-card.big.soon { cursor: default; }
    @keyframes vn-no { 25% { transform: translateX(-4px); } 75% { transform: translateX(4px); } }
    .vn-card.big.no { animation: vn-no .26s ease; }
    .vn-name { font-size: 14px; font-weight: 800; padding: 0 4px; }
    .vn-desc { font-size: 12px; line-height: 1.3; color: var(--muted, #8d9299); padding: 0 4px; }
    @keyframes vn-pulse { 50% { opacity: .35; transform: scale(.7); } }

    .vu-menu { position: absolute; z-index: 2147482000; box-sizing: border-box; width: 240px; padding: 8px; border-radius: 16px;
      background: var(--side, #1b1d21); border: 1px solid var(--line, rgba(255,255,255,.07)); box-shadow: 0 20px 50px rgba(0,0,0,.55);
      font-family: system-ui, -apple-system, "Segoe UI", Roboto, "DejaVu Sans", sans-serif; color: var(--text, #eceae6);
      opacity: 0; visibility: hidden; transform: translateY(-6px) scale(.98); transform-origin: top right;
      transition: opacity .15s ease, transform .2s cubic-bezier(.2,1,.3,1), visibility 0s linear .2s; }
    .vu-menu.open { opacity: 1; visibility: visible; transform: none; transition-delay: 0s; }
    .vu-top { padding: 10px 10px 12px; border-bottom: 1px solid var(--line, rgba(255,255,255,.07)); margin-bottom: 6px; }
    .vu-name { font-size: 15px; font-weight: 800; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .vu-bal { margin-top: 4px; font-size: 22px; font-weight: 900; color: var(--gold, #f2c14e); font-variant-numeric: tabular-nums; letter-spacing: -.01em; }
    .vu-bal small { font-size: 12px; font-weight: 700; color: var(--muted, #8d9299); margin-left: 4px; letter-spacing: 0; }
    .vu-live { display: inline-flex; align-items: center; gap: 5px; margin-top: 6px; font-size: 11px; font-weight: 700; color: var(--muted, #8d9299); }
    .vu-live::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: var(--green, #4cd47b); box-shadow: 0 0 0 3px rgba(76,212,123,.18); }
    .vu-item { display: flex; align-items: center; gap: 10px; width: 100%; box-sizing: border-box; padding: 9px 10px; border: 0; border-radius: 10px; background: none;
      font: inherit; font-size: 14px; font-weight: 700; color: var(--text, #eceae6); text-decoration: none; cursor: pointer; text-align: left; }
    .vu-item:hover, .vu-item:focus-visible { background: var(--raise, #262a2f); outline: none; }
    .vu-item svg { width: 16px; height: 16px; flex: none; color: var(--muted, #8d9299); }
    .vu-item.out { color: #ff9a8f; }
    .vu-item.out svg { color: currentColor; }

    /* Saldo verandert live: kort oplichten */
    #user .balance.vs-up { animation: vs-bal-up .9s ease-out; }
    #user .balance.vs-down { animation: vs-bal-down .9s ease-out; }
    @keyframes vs-bal-up { 0% { color: #4cd47b; text-shadow: 0 0 10px rgba(76,212,123,.8); } 100% { } }
    @keyframes vs-bal-down { 0% { color: #ef5b4c; text-shadow: 0 0 10px rgba(239,91,76,.7); } 100% { } }

    @media (max-width: 760px) { .vn-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
    @media (max-width: 520px) {
      .vn-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .vn-panel { padding: 10px; border-radius: 16px; }
      .vn-desc { display: none; }
      .vn-name { font-size: 13px; }
      .vn-card.big { height: 118px; }
      .vn-card.big .vn-desc { display: none; }
      .vn-card.big .vn-big-info { left: 14px; width: 60%; gap: 4px; }
      .vn-card.big .vn-name { font-size: 24px; }
      .vn-card.big .vn-big-kicker { font-size: 9px; }
      .vn-card.big .vn-big-foot { right: 10px; bottom: 10px; }
      .vn-card.big .vn-big-fact { display: none; }
    }
    @media (prefers-reduced-motion: reduce) {
      .vn-panel, .vn-card, .vn-art svg, .vn-trigger .vn-chev { transition: none; }
    }
  `;

  // Vóór de eigen stijl van de pagina, zodat die nog kan overschrijven
  const navStyle = document.createElement('style');
  navStyle.textContent = NAV_CSS;
  document.head.prepend(navStyle);

  // Kopregel: op elke pagina exact dezelfde maat en plek (logo, menu, profiel), los van hoe breed de pagina zelf is.
  // De selector is specifieker dan de 'header'/'.nav'/'.user'-regels van de pagina's, dus deze indeling wint altijd.
  const H = 'header:has(> nav.nav)';
  const SHELL_CSS = `
    html { scrollbar-gutter: stable; }
    /* Wisselen tussen pagina's: de kopregel blijft staan, de rest vervaagt kort (Chrome/Edge/Safari) */
    @view-transition { navigation: auto; }
    ::view-transition-group(*) { animation-duration: .3s; }
    /* Pagina schuift in de richting van het menu: knop rechts = van rechts erin */
    ::view-transition-old(root) { animation: vs-vt-out .2s ease-in both; }
    ::view-transition-new(root) { animation: vs-vt-in .34s cubic-bezier(.2,.85,.25,1) both; }
    html[data-vt-dir="back"]::view-transition-old(root) { animation-name: vs-vt-out-back; }
    html[data-vt-dir="back"]::view-transition-new(root) { animation-name: vs-vt-in-back; }
    @keyframes vs-vt-out { to { opacity: 0; transform: translateX(-28px); } }
    @keyframes vs-vt-in { from { opacity: 0; transform: translateX(36px); } }
    @keyframes vs-vt-out-back { to { opacity: 0; transform: translateX(28px); } }
    @keyframes vs-vt-in-back { from { opacity: 0; transform: translateX(-36px); } }
    @media (prefers-reduced-motion: reduce) {
      ::view-transition-old(root), ::view-transition-new(root) { animation: none; }
      .vn-ind.go { transition: none; }
    }
    ::view-transition-old(vs-nav), ::view-transition-new(vs-nav),
    ::view-transition-old(vs-user), ::view-transition-new(vs-user),
    ::view-transition-old(vs-online), ::view-transition-new(vs-online) { animation: none; mix-blend-mode: normal; }
    ${H} > nav.nav { view-transition-name: vs-nav; }
    ${H} > #user:not([hidden]) { view-transition-name: vs-user; }
    ${H} > .vso:not([hidden]) { view-transition-name: vs-online; }

    ${H} { box-sizing: border-box; width: 100%; max-width: var(--vn-head-max, 1248px); margin-left: auto; margin-right: auto;
      min-height: var(--vn-head-minh, 42px); display: flex; flex-wrap: nowrap; align-items: center; gap: 12px; --vso-h: 42px; --vso-av: 26px; }
    ${H} > .brand { flex: none; width: 162px; min-height: 42px; margin-right: 0; }
    ${H} > .brand svg { width: 36px; height: 36px; }
    ${H} > nav.nav { flex: none; order: 0; width: auto; margin: 0 auto 0 6px; }
    ${H} > nav.nav > a, ${H} > nav.nav > .vn-trigger { flex: none; }
    ${H} > :not(.brand):not(nav) { flex: none; order: 0; margin-left: 0; }
    /* Profiel: op elke pagina dezelfde pil (uitloggen zit in het menu dat opent als je erop klikt) */
    ${H} > .user { box-sizing: border-box; height: 42px; padding: 0 14px 0 5px; gap: 10px; cursor: pointer; user-select: none; -webkit-user-select: none;
      transition: background-color .15s ease, border-color .15s ease; -webkit-tap-highlight-color: transparent; }
    ${H} > .user:hover, ${H} > .user[aria-expanded="true"] { border-color: rgba(255,255,255,.16); }
    ${H} > .user:focus-visible { outline: 2px solid var(--gold, #f2c14e); outline-offset: 2px; }
    ${H} > .user > button { display: none; }
    ${H} > .user img { width: 30px; height: 30px; border-radius: 50%; object-fit: cover; }
    ${H} > .user > div { line-height: 1.2; min-width: 0; }
    ${H} > .user .name { max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    ${H} > .user .balance { white-space: nowrap; font-variant-numeric: tabular-nums; }
    @media (max-width: 1140px) {
      ${H} > .brand { width: auto; }
      ${H} > .brand .word { display: none; }
    }
    /* Tablet: menu op een eigen regel over de volle breedte, alles past zonder scrollen */
    @media (max-width: 960px) {
      ${H} { flex-wrap: wrap; gap: 10px; }
      ${H} > .brand { margin-right: auto; }
      ${H} > :not(.brand):not(nav) { order: 2; }
      ${H} > nav.nav { order: 3; width: 100%; margin: 0; }
      ${H} > nav.nav > a, ${H} > nav.nav > .vn-trigger { flex: 1 1 auto; min-width: 0; padding-left: 8px; padding-right: 8px; }
    }
    /* Telefoon: tabbalk met icoon boven een kort woord, alle knoppen even breed */
    @media (max-width: 720px) {
      .app:has(> header > nav.nav) { padding-top: 10px; padding-left: 10px; padding-right: 10px; }
      ${H} { gap: 8px; }
      ${H} > .user { padding: 0 12px 0 5px; gap: 8px; }
      ${H} > .user .name { display: none; }
      ${H} > .user .balance { font-size: 13px; }
      ${H} > nav.nav { border-radius: 18px; padding: 4px; gap: 2px; }
      ${H} > nav.nav > a, ${H} > nav.nav > .vn-trigger { flex: 1 1 0; flex-direction: column; gap: 3px; padding: 6px 2px 5px; border-radius: 14px;
        font-size: 10.5px; letter-spacing: .01em; min-height: 46px; }
      ${H} > nav.nav .vn-ic { display: block; }
      ${H} > nav.nav .vn-t, ${H} > nav.nav .vn-label, ${H} > nav.nav .vn-chip, ${H} > nav.nav .vn-chev { display: none; }
      ${H} > nav.nav .vn-s { display: block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
      ${H} > nav.nav > .vn-trigger .vn-ic { color: #f2c14e; }
      .nav a.has-pulse::before { border-radius: 14px; }
    }
  `;
  const shellStyle = document.createElement('style');
  shellStyle.textContent = SHELL_CSS;
  document.head.append(shellStyle);
  // Breedte van een vaste scrollbalk (0 bij zwevende scrollbalken), voor pagina's zonder scrollbalk-ruimte zoals Blackjack
  let scrollbarMeasured = false;
  function measureScrollbar() {
    if (scrollbarMeasured || !document.body) return;
    scrollbarMeasured = true;
    const probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;top:-999px;width:100px;height:100px;overflow:scroll;visibility:hidden';
    document.body.append(probe);
    document.documentElement.style.setProperty('--vn-sbw', `${probe.offsetWidth - probe.clientWidth}px`);
    probe.remove();
  }
  if (document.body) measureScrollbar(); else document.addEventListener('DOMContentLoaded', measureScrollbar);

  // =====================================================
  // GEDEELDE STATUS (onthouden tussen pagina's, zodat de kopregel meteen compleet is)
  // =====================================================
  const STORE_KEY = 'vs-head-v1';
  const store = (() => {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (error) { return {}; }
  })();
  let storeTimer = null;
  function saveStore(now) {
    clearTimeout(storeTimer);
    const write = () => { try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch (error) { /* privémodus */ } };
    if (now) write(); else storeTimer = setTimeout(write, 400);
  }
  window.addEventListener('pagehide', () => saveStore(true));

  const CURRENT_RAW = location.pathname.replace(/\/+$/, '').split('/')[1] || 'rocket';
  const CURRENT = CURRENT_RAW === 'bakers-game' ? 'freecell' : CURRENT_RAW;
  const fmtPoints = n => `${Number(n).toLocaleString('nl-NL')} punten`;
  // Pagina's met een live spel tonen winst pas na hun eigen animatie: daar wachten we iets langer met bijwerken
  const LIVE_PAGE = GAMES.some(game => game.key === CURRENT && game.live);

  // Waar kwam je vandaan? (voor de glijdende markering en de richting van de pagina-overgang)
  const NAV_ORDER = [...GAMES.map(game => game.key), 'spin', 'keys', 'shop', 'weddenschappen', 'stats', 'afwas', 'admin'];
  let cameFrom = null;
  try {
    const from = JSON.parse(sessionStorage.getItem('vn-from') || 'null');
    if (from && from.key !== CURRENT && Date.now() - from.t < 15000) cameFrom = from.key;
  } catch (error) { /* geen opslag */ }
  if (cameFrom && NAV_ORDER.indexOf(cameFrom) > NAV_ORDER.indexOf(CURRENT) && NAV_ORDER.includes(CURRENT)) {
    document.documentElement.dataset.vtDir = 'back';
  }
  window.addEventListener('pagehide', () => {
    try { sessionStorage.setItem('vn-from', JSON.stringify({ key: CURRENT, t: Date.now() })); } catch (error) { /* geen opslag */ }
  });

  const isGame = key => GAMES.some(game => game.key === key);
  function navItemFor(key) {
    if (!navEl || !key) return null;
    if (isGame(key)) return trigger;
    const link = navEl.querySelector(`:scope > a[href="/${key}"]`);
    return link && link.offsetWidth ? link : null;
  }
  let indicator = null;
  function moveIndicator(el, animate) {
    if (!indicator) return;
    if (!el || !el.offsetWidth) { indicator.classList.remove('on'); navEl.classList.remove('vn-has-ind'); return; }
    if (!animate) indicator.classList.remove('go');
    indicator.style.width = `${el.offsetWidth}px`;
    indicator.style.height = `${el.offsetHeight}px`;
    indicator.style.borderRadius = getComputedStyle(el).borderRadius;
    indicator.style.transform = `translate(${el.offsetLeft}px, ${el.offsetTop}px)`;
    indicator.classList.add('on');
    navEl.classList.add('vn-has-ind');
  }
  function setupIndicator() {
    indicator = document.createElement('span');
    indicator.className = 'vn-ind';
    indicator.setAttribute('aria-hidden', 'true');
    navEl.append(indicator);
    const target = () => navItemFor(CURRENT);
    const start = navItemFor(cameFrom);
    const run = () => {
      if (start && target() && start !== target()) {
        moveIndicator(start, false);
        void indicator.offsetWidth;
        requestAnimationFrame(() => { indicator.classList.add('go'); moveIndicator(target(), true); });
      } else {
        moveIndicator(target(), false);
      }
    };
    // Pas meten als de pagina-stijl en lettertypes er zijn
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run, { once: true }); else run();
    // Menu verandert van maat (scherm draaien, Afwassen/Beheer erbij): markering direct mee, zonder animatie
    let lastSize = '';
    if (window.ResizeObserver) {
      new ResizeObserver(() => {
        const size = `${navEl.offsetWidth}x${navEl.offsetHeight}`;
        if (size === lastSize) return;
        const first = !lastSize;
        lastSize = size;
        if (!first) moveIndicator(target(), false);
      }).observe(navEl);
    }
  }

  // =====================================================
  // MENU OPBOUWEN (zodra <nav> geparsed is, nog vóór het eerste beeld)
  // =====================================================
  let navEl = null;
  let panel = null;
  let trigger = null;

  // Disasters is standaard dicht ("binnenkort"). De stand komt van de server (schakelaar in Beheer);
  // de kaart past zich aan zonder de pagina opnieuw te laden.
  let disastersOpen = false;
  let disastersStatusAt = 0;
  function zetDisastersStatus(open) {
    disastersOpen = open === true;
    const game = GAMES.find(g => g.key === 'disasters');
    if (game) game.soon = !disastersOpen;
    if (!panel) return;
    const card = panel.querySelector('.vn-card[data-key="disasters"]');
    if (!card) return;
    card.dataset.soon = disastersOpen ? '0' : '1';
    card.classList.toggle('soon', !disastersOpen);
    if (disastersOpen) { card.removeAttribute('aria-disabled'); card.removeAttribute('title'); }
    else { card.setAttribute('aria-disabled', 'true'); card.title = 'Binnenkort beschikbaar'; }
    const soon = card.querySelector('.vn-soon');
    if (soon) soon.hidden = disastersOpen;
    const live = card.querySelector('.vn-live');
    if (live) live.hidden = !disastersOpen;
    const status = card.querySelector('.vn-big-status');
    if (status) {
      status.textContent = disastersOpen ? 'SPEEL NU' : 'BINNENKORT';
      status.classList.toggle('open', disastersOpen);
    }
  }
  async function refreshDisastersStatus(force = false) {
    if (!force && Date.now() - disastersStatusAt < 20000) return;
    disastersStatusAt = Date.now();
    try {
      const res = await fetch('/api/disasters/status', { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      // `toegang` is dezelfde regel als de pagina en de WebSocket (open, beheerder of eigen machine);
      // val terug op open/admin voor een oude server zonder dat veld.
      zetDisastersStatus(data.toegang === true || data.open === true || data.admin === true);
    } catch (error) { /* geen verbinding: de kaart blijft op binnenkort */ }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => refreshDisastersStatus(true));
  else refreshDisastersStatus(true);

  function navLinksHtml() {
    const links = [
      { key: 'spin', name: 'Daily spin', short: 'Spin' },
      { key: 'keys', name: 'Keys', short: 'Keys' },
      { key: 'shop', name: 'Shop', short: 'Shop' },
      { key: 'weddenschappen', name: 'Weddenschappen', short: 'Wedden' },
      // Afwassen en Beheer achteraan: verschijnen/verdwijnen ze, dan blijft de rest staan
      { key: 'afwas', name: 'Afwassen', short: 'Afwas', cls: 'wash-link' + (store.canWash || CURRENT === 'afwas' ? '' : ' locked') }
    ];
    if (store.linked && store.isAdmin) links.push({ key: 'admin', name: 'Beheer', short: 'Beheer', cls: 'admin-link' });
    return links.map(link => {
      const cls = [link.cls, link.key === CURRENT ? 'active' : ''].filter(Boolean).join(' ');
      return `<a href="/${link.key}"${cls ? ` class="${cls}"` : ''}${link.key === CURRENT ? ' aria-current="page"' : ''}>${ICONS[link.key]}<span class="vn-t">${link.name}</span><span class="vn-s">${link.short}</span></a>`;
    }).join('');
  }

  function buildNav(nav) {
    navEl = nav;
    const activeGame = GAMES.find(game => game.key === CURRENT);
    const names = GAMES.map(game => `<span${activeGame === game ? ' class="on"' : ''}>${game.name}</span>`).join('')
      + `<span${activeGame ? '' : ' class="on"'}>Casino</span>`;
    nav.innerHTML = `<button type="button" class="vn-trigger${activeGame ? ' active' : ''}" aria-haspopup="true" aria-expanded="false" aria-controls="vn-casino">`
      + ICONS.casino
      + `<svg class="vn-chip" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-dasharray="3.1 1.9"/><circle cx="8" cy="8" r="3" fill="currentColor"/></svg>`
      + `<span class="vn-label">${names}</span><span class="vn-s">Casino</span>`
      + `<svg class="vn-chev" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.5l3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`
      + navLinksHtml();
    trigger = nav.firstElementChild;
    applyNavState();
    setupIndicator();

    trigger.addEventListener('click', () => setOpen(!isOpen()));
    // Paneel alvast klaarzetten zodra iemand richting de knop gaat: openen is dan meteen
    for (const type of ['pointerenter', 'focus', 'touchstart']) trigger.addEventListener(type, ensurePanel, { passive: true, once: true });
  }

  function gameCard(game) {
    const actief = game.key === CURRENT ? ' active' : '';
    const art = GAME_ART[game.key] ? GAME_ART[game.key]() : '';
    const now = game.key === CURRENT ? '<span class="vn-now">JE SPEELT</span>' : '';
    if (game.big) {
      const soon = Boolean(game.soon);
      return `<a class="vn-card big${soon ? ' soon' : ''}${actief}" href="/${game.key}" data-key="${game.key}" data-soon="${soon ? 1 : 0}"${soon ? ' aria-disabled="true" title="Binnenkort beschikbaar"' : ''}>
        <span class="vn-art">${art}<span class="vn-live"${soon ? ' hidden' : ''}>LIVE</span><span class="vn-soon"${soon ? '' : ' hidden'}>BINNENKORT</span></span>
        <span class="vn-big-info"><span class="vn-big-kicker">Nieuw · multiplayer</span><span class="vn-name">${game.name}</span><span class="vn-desc">${game.desc}</span></span>
        <span class="vn-big-foot"><span class="vn-big-fact">3 golven · 23 rampen · 20 spelers</span><span class="vn-big-status${soon ? '' : ' open'}">${soon ? 'BINNENKORT' : 'SPEEL NU'}</span></span>
      </a>`;
    }
    return `<a class="vn-card${actief}" href="/${game.key}">
      <span class="vn-art">${art}${game.live ? '<span class="vn-live">LIVE</span>' : ''}${now}</span>
      <span class="vn-name">${game.name}</span><span class="vn-desc">${game.desc}</span></a>`;
  }

  function ensurePanel() {
    if (panel || !document.body) return panel;
    panel = document.createElement('div');
    panel.className = 'vn-panel';
    panel.id = 'vn-casino';
    panel.innerHTML = `<div class="vn-head"><span>Casino</span><small>${GAMES.length} spellen</small></div><div class="vn-grid">${
      GAMES.map(gameCard).join('')
    }</div>`;
    document.body.append(panel);
    zetDisastersStatus(disastersOpen);
    refreshDisastersStatus();
    return panel;
  }

  // Het paneel hangt aan de body (de kopregel van Blackjack heeft een blur die 'fixed' zou breken) en wordt onder het menu gezet
  function placePanel() {
    const rect = navEl.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const width = Math.min(820, vw - 16);
    const left = Math.max(8, Math.min(rect.left, vw - width - 8));
    panel.style.width = `${width}px`;
    panel.style.left = `${left + window.scrollX}px`;
    panel.style.top = `${rect.bottom + window.scrollY + 8}px`;
    panel.style.maxHeight = `${Math.max(220, window.innerHeight - rect.bottom - 16)}px`;
  }
  const isOpen = () => Boolean(panel && panel.classList.contains('open'));
  function setOpen(open) {
    if (open) { ensurePanel(); refreshDisastersStatus(); placePanel(); if (userMenuOpen()) setUserMenu(false); }
    if (!panel) return;
    panel.classList.toggle('open', open);
    trigger.setAttribute('aria-expanded', String(open));
  }
  document.addEventListener('click', e => {
    if (isOpen() && !panel.contains(e.target) && !trigger.contains(e.target)) setOpen(false);
  });
  // Nog niet open: niet doorklikken, maar met een klein schudje laten merken dat hij er wel is.
  document.addEventListener('click', e => {
    const kaart = e.target.closest && e.target.closest('.vn-card[data-soon="1"]');
    if (!kaart) return;
    e.preventDefault();
    kaart.classList.remove('no');
    void kaart.offsetWidth;
    kaart.classList.add('no');
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && isOpen()) { setOpen(false); trigger.focus(); }
  });
  window.addEventListener('resize', () => { if (isOpen()) placePanel(); });
  // Terug naar deze pagina via de terugknop (bfcache): menu dicht
  window.addEventListener('pageshow', () => { if (isOpen()) setOpen(false); });

  // Links alvast ophalen zodra je erop gaat staan, zodat de volgende pagina direct klaar is
  (() => {
    if (HTMLScriptElement.supports && HTMLScriptElement.supports('speculationrules')) {
      const rules = document.createElement('script');
      rules.type = 'speculationrules';
      rules.textContent = JSON.stringify({ prefetch: [{ where: { selector_matches: '.nav a[href^="/"], a.vn-card, a.vso-row' }, eagerness: 'moderate' }] });
      document.head.append(rules);
      return;
    }
    const done = new Set();
    const warm = e => {
      const a = e.target.closest && e.target.closest('.nav a[href^="/"], a.vn-card, a.vso-row');
      if (!a || done.has(a.href) || a.href === location.href) return;
      done.add(a.href);
      const link = document.createElement('link');
      link.rel = 'prefetch';
      link.href = a.href;
      document.head.append(link);
    };
    document.addEventListener('pointerover', warm, { passive: true });
    document.addEventListener('touchstart', warm, { passive: true });
  })();

  // =====================================================
  // KNOPPEN IN HET MENU (Afwassen, Beheer, pulse bij Keys en Daily spin)
  // =====================================================
  function setLink(href, fn) {
    if (navEl) navEl.querySelectorAll(`a[href="${href}"]`).forEach(fn);
  }

  function applyNavState() {
    if (!navEl) return;
    const washBelow = Number.isFinite(store.washBelow) ? store.washBelow : 50;
    const canWash = Boolean(store.linked && store.canWash) || CURRENT === 'afwas';
    setLink('/afwas', link => {
      link.classList.toggle('locked', !canWash);
      link.title = canWash ? 'Blut? Was borden af voor punten' : `Alleen beschikbaar als je minder dan ${washBelow} punten hebt`;
      if (canWash) link.removeAttribute('aria-disabled'); else link.setAttribute('aria-disabled', 'true');
    });
    const keys = store.linked ? Number(store.keys) || 0 : 0;
    const spins = store.linked ? Number(store.spins) || 0 : 0;
    setPulse('/keys', keys, keys === 1 ? 'Je hebt 1 key: open een kist!' : `Je hebt ${keys} keys: open een kist!`);
    setPulse('/spin', spins, spins === 1 ? 'Je daily spin staat klaar!' : `Je hebt nog ${spins} spins vandaag!`);
    // Beheer-knop: alleen voor de super admin
    const admin = navEl.querySelector('a.admin-link');
    const isAdmin = Boolean(store.linked && store.isAdmin);
    if (!isAdmin && admin) admin.remove();
    if (isAdmin && !admin) {
      navEl.insertAdjacentHTML('beforeend', `<a href="/admin" class="admin-link${CURRENT === 'admin' ? ' active' : ''}">${ICONS.admin}<span class="vn-t">Beheer</span><span class="vn-s">Beheer</span></a>`);
    }
  }

  function setPulse(href, count, title) {
    setLink(href, link => {
      link.classList.toggle('has-pulse', count > 0);
      link.title = count > 0 ? title : '';
    });
  }

  // =====================================================
  // PROFIEL + LIVE SALDO
  // =====================================================
  // Het profiel (#user) wordt door elke pagina zelf getekend, maar pas als zijn eigen /api/me binnen is.
  // Tot die tijd laten we de vorige versie (uit localStorage) zien, zodat er niets verspringt.
  // Het saldo erin houden we live bij via /api/live (de server meldt elke verandering).
  let userEl = null;
  let userObserver = null;
  let loggedOut = false;
  let serverBalance = Number.isFinite(store.balance) ? store.balance : null;
  let serverAt = 0;
  let lastActionAt = 0;
  let reconcileTimer = null;
  const SETTLE_MS = 9000;                    // na je eigen actie: de pagina toont de uitslag zelf (animaties)
  const FRESH_MS = LIVE_PAGE ? 3000 : 400;   // een nieuw saldo eerst even laten bezinken

  function hydrateUser(el) {
    userEl = el;
    el.setAttribute('role', 'button');
    el.setAttribute('tabindex', '0');
    el.setAttribute('aria-haspopup', 'true');
    el.setAttribute('aria-expanded', 'false');
    el.setAttribute('aria-controls', 'vu-menu');
    el.title = 'Jouw profiel';
    if (store.linked && store.userHtml && !el.childElementCount) {
      if (store.skin && window.VSkin) window.VSkin.wrap(document.createElement('span'), store.skin); // zet de skin-CSS klaar
      el.innerHTML = store.userHtml;
      el.hidden = false;
      el.dataset.vsCached = '1';
      const bal = el.querySelector('.balance');
      if (bal && serverBalance !== null) bal.textContent = fmtPoints(serverBalance);
    }
    userObserver = new MutationObserver(onUserChange);
    userObserver.observe(el, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
  }

  function onUserChange() {
    const el = userEl;
    if (el.dataset.vsCached) {
      if (!el.hidden && el.childElementCount) {
        delete el.dataset.vsCached;            // de pagina heeft zijn eigen profiel getekend
      } else if (store.linked && store.userHtml && !loggedOut) {
        // De pagina verbergt het profiel alleen omdat zijn gegevens nog niet binnen zijn: laten staan
        el.innerHTML = store.userHtml;
        el.hidden = false;
        const bal = el.querySelector('.balance');
        if (bal && serverBalance !== null) bal.textContent = fmtPoints(serverBalance);
        userObserver.takeRecords();
        return;
      } else {
        delete el.dataset.vsCached;
      }
    }
    if (el.hidden || !el.childElementCount) {
      if (!el.dataset.vsCached && (loggedOut || store.linked === false)) { store.userHtml = null; saveStore(); }
    } else {
      store.userHtml = el.innerHTML;
      saveStore();
    }
    reconcileBalance();
  }

  // Klik op je profiel: klein menu met je saldo (live), Stats en Uitloggen
  let userMenu = null;
  function buildUserMenu() {
    userMenu = document.createElement('div');
    userMenu.className = 'vu-menu';
    userMenu.id = 'vu-menu';
    userMenu.innerHTML = `<div class="vu-top"><div class="vu-name"></div><div class="vu-bal"></div><div class="vu-live">Live bijgewerkt</div></div>
      <a class="vu-item" href="/stats"><svg viewBox="0 0 20 20" aria-hidden="true"><rect x="3" y="10" width="3.4" height="7" rx="1" fill="currentColor"/><rect x="8.3" y="4" width="3.4" height="13" rx="1" fill="currentColor"/><rect x="13.6" y="7.5" width="3.4" height="9.5" rx="1" fill="currentColor"/></svg>Ranglijst &amp; stats</a>
      <a class="vu-item" href="/shop"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 7h12l-1.2 10.5H5.2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M7 8V6a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>Skins &amp; shop</a>
      <button class="vu-item out" type="button"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M8 4H5a1.5 1.5 0 0 0-1.5 1.5v9A1.5 1.5 0 0 0 5 16h3M12 6.5 15.5 10 12 13.5M15.5 10H8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>Uitloggen</button>`;
    userMenu.querySelector('.out').addEventListener('click', logout);
    document.body.append(userMenu);
  }
  function fillUserMenu() {
    if (!userMenu || !userEl) return;
    const name = userEl.querySelector('.name');
    userMenu.querySelector('.vu-name').textContent = name ? name.textContent : '';
    const bal = serverBalance !== null ? serverBalance : parsePoints((userEl.querySelector('.balance') || {}).textContent);
    userMenu.querySelector('.vu-bal').innerHTML = bal === null ? '' : `${Number(bal).toLocaleString('nl-NL')}<small>punten</small>`;
  }
  const userMenuOpen = () => Boolean(userMenu && userMenu.classList.contains('open'));
  function setUserMenu(open) {
    if (open && !userMenu) buildUserMenu();
    if (!userMenu) return;
    if (open) {
      if (isOpen()) setOpen(false);
      fillUserMenu();
      const rect = userEl.getBoundingClientRect();
      const vw = document.documentElement.clientWidth;
      userMenu.style.left = `${Math.max(8, Math.min(rect.right - 240, vw - 248)) + window.scrollX}px`;
      userMenu.style.top = `${rect.bottom + window.scrollY + 8}px`;
    }
    userMenu.classList.toggle('open', open);
    userEl.setAttribute('aria-expanded', String(open));
  }
  async function logout() {
    setUserMenu(false);
    const own = !userEl.dataset.vsCached && userEl.querySelector(':scope > button');
    if (own) { own.click(); return; }   // de pagina ruimt zelf op (auto-spel stoppen e.d.)
    noteRequest(['/api/logout', { method: 'POST' }]);
    try { await nativeFetch('/api/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', credentials: 'same-origin' }); } catch (error) { /* toch herladen */ }
    location.reload();
  }
  document.addEventListener('click', e => {
    if (!userEl) return;
    if (userEl.contains(e.target) && !userEl.hidden && userEl.childElementCount) {
      if (e.target.closest('a, button')) return;
      setUserMenu(!userMenuOpen());
      return;
    }
    if (userMenuOpen() && !userMenu.contains(e.target)) setUserMenu(false);
  });
  document.addEventListener('keydown', e => {
    if (!userEl) return;
    if ((e.key === 'Enter' || e.key === ' ') && e.target === userEl) { e.preventDefault(); setUserMenu(!userMenuOpen()); }
    if (e.key === 'Escape' && userMenuOpen()) { setUserMenu(false); userEl.focus(); }
  });
  window.addEventListener('resize', () => { if (userMenuOpen()) setUserMenu(false); });

  const parsePoints = text => {
    const digits = String(text || '').replace(/[^\d-]/g, '');
    return digits ? Number(digits) : null;
  };

  // Zet het live saldo in het profiel, behalve vlak na je eigen actie (dan toont de pagina de uitslag zelf, op het juiste moment)
  function reconcileBalance() {
    clearTimeout(reconcileTimer);
    if (!userEl || serverBalance === null || loggedOut) return;
    const node = userEl.querySelector('.balance');
    if (!node) return;
    const shown = parsePoints(node.textContent);
    if (shown === serverBalance) return;
    const wait = Math.max(lastActionAt + SETTLE_MS, serverAt + FRESH_MS) - Date.now();
    if (wait > 0) { reconcileTimer = setTimeout(reconcileBalance, wait + 30); return; }
    node.textContent = fmtPoints(serverBalance);
    if (shown !== null) {
      node.classList.remove('vs-up', 'vs-down');
      void node.offsetWidth;
      node.classList.add(serverBalance > shown ? 'vs-up' : 'vs-down');
    }
    if (userObserver) userObserver.takeRecords();
    store.userHtml = userEl.innerHTML;
    saveStore();
  }

  // Nieuwe gegevens van de server (/api/me, de live stream of een actie)
  function applyMe(data, full) {
    if (!data) return;
    if (full) {
      store.linked = data.linked !== false;
      if (!store.linked) { store.userHtml = null; serverBalance = null; }
      if (data.user) store.skin = data.user.skin || null;
      store.isAdmin = store.linked && data.isAdmin === true;
    }
    if (store.linked === false) {
      // Niet (meer) ingelogd: een bewaard profiel weghalen
      if (userEl && userEl.dataset.vsCached) { delete userEl.dataset.vsCached; userEl.replaceChildren(); userEl.hidden = true; }
      saveStore();
      applyNavState();
      return;
    }
    if (Number.isFinite(data.washBelow)) store.washBelow = data.washBelow;
    if (typeof data.canWash === 'boolean') store.canWash = data.canWash;
    if (Number.isFinite(data.keys)) store.keys = data.keys;
    if (Number.isFinite(data.spins)) store.spins = data.spins;
    if (Number.isFinite(data.balance)) {
      if (data.balance !== serverBalance) serverAt = Date.now();
      serverBalance = data.balance;
      store.balance = data.balance;
      if (!Number.isFinite(data.washBelow) && typeof data.canWash !== 'boolean') store.canWash = data.balance < (store.washBelow || 50);
    }
    saveStore();
    applyNavState();
    reconcileBalance();
    if (userMenuOpen()) fillUserMenu();
    window.dispatchEvent(new CustomEvent('vs:me', { detail: { balance: serverBalance, keys: store.keys, spins: store.spins, canWash: store.canWash } }));
  }

  async function refreshMe() {
    try {
      const res = await nativeFetch(`${PROBE_URL}?t=${Date.now()}`, { credentials: 'same-origin', cache: 'no-store' });
      const me = await res.json();
      loggedOut = me.linked === false;
      applyMe(me, true);
    } catch (error) { /* menu blijft zoals het is */ }
  }

  // Elke fetch van de pagina: acties onthouden (voor de wachttijd) en een meegestuurd saldo gebruiken
  function noteRequest(args) {
    const req = args[0];
    const url = String(req && req.url ? req.url : req || '');
    if (!url.includes('/api/')) return;
    const method = String((args[1] && args[1].method) || (req && req.method) || 'GET').toUpperCase();
    if (method !== 'GET') lastActionAt = Date.now();
    if (/logout/.test(url)) { loggedOut = true; store.linked = false; store.userHtml = null; saveStore(true); }
  }

  function watchBalance(args, res) {
    const url = String(args[0] && args[0].url ? args[0].url : args[0] || '');
    // Beheer gaat over andere spelers: dat saldo is niet het jouwe (de live stream houdt het jouwe bij)
    if (!url.includes('/api/') || url.includes(PROBE_URL) || url.includes('/api/online') || url.includes('/api/admin')) return;
    if (!String(res.headers.get('content-type') || '').includes('application/json')) return;
    const method = String((args[1] && args[1].method) || (args[0] && args[0].method) || 'GET').toUpperCase();
    res.clone().json().then(data => {
      if (!data || data.linked === false) return;
      if (method !== 'GET') lastActionAt = Date.now();
      const update = {};
      if (Number.isFinite(data.balance)) update.balance = data.balance;
      if (Number.isFinite(data.spinsLeft)) update.spins = data.spinsLeft;
      if (data.keys && typeof data.keys === 'object') update.keys = Object.values(data.keys).reduce((a, b) => a + (Number(b) || 0), 0);
      if (Object.keys(update).length) applyMe(update, false);
    }).catch(() => {});
  }

  // Live: de server stuurt een 'me'-bericht zodra je saldo, keys, spins of afwas-status verandert (ook vanuit Discord of een ander tabblad)
  if (liveSource) {
    liveSource.addEventListener('me', event => {
      if (loggedOut) return;
      try { applyMe(JSON.parse(event.data), false); } catch (error) { /* kapot bericht */ }
    });
  }

  const WASH_CSS = `
    .nav a.admin-link:not(.active) { color: var(--teal, #3fbf9f); }
    .nav a.wash-link:not(.locked):not(.active) { color: #7fd3ff; }
    .nav a.wash-link:not(.locked):not(.active)::after { content: ''; position: absolute; top: 5px; right: 6px; width: 6px; height: 6px;
      border-radius: 50%; background: #7fd3ff; animation: vsc-bub 1.8s ease-out infinite; }
    .nav a.wash-link.locked { display: none; }
    .nav a.has-pulse { color: #ffd978; text-shadow: 0 0 10px rgba(242,193,78,.45); }
    .nav a.has-pulse::before { content: ''; position: absolute; inset: 0; border-radius: 999px; pointer-events: none;
      border: 2px solid rgba(242,193,78,.55); box-sizing: border-box; animation: vsc-keyring 2s ease-out infinite; }
    .nav a.has-pulse::after { content: ''; position: absolute; top: 4px; right: 5px; width: 7px; height: 7px; border-radius: 50%;
      background: #f2c14e; box-shadow: 0 0 8px #f2c14e; animation: vsc-keydot 1s ease-in-out infinite; }
    @keyframes vsc-keyring { 0% { transform: scale(1); opacity: 1; } 70%, 100% { transform: scale(1.12, 1.5); opacity: 0; } }
    @keyframes vsc-keydot { 50% { transform: scale(1.35); opacity: .65; } }
    @keyframes vsc-bub { 50% { opacity: .4; transform: scale(.7); } }
    @media (max-width: 720px) {
      .nav a.has-pulse::before { border-radius: 14px; animation-name: vsc-keyring-tab; }
      @keyframes vsc-keyring-tab { 0% { transform: scale(1); opacity: 1; } 70%, 100% { transform: scale(1.08, 1.15); opacity: 0; } }
    }
    @media (prefers-reduced-motion: reduce) {
      .nav a.has-pulse::before, .nav a.has-pulse::after, .nav a.wash-link::after { animation: none; }
    }
  `;
  const washStyle = document.createElement('style');
  washStyle.textContent = WASH_CSS;
  document.head.append(washStyle);

  document.addEventListener('click', e => {
    if (e.target.closest && e.target.closest('.nav a.wash-link.locked')) e.preventDefault();
  });

  // =====================================================
  // ALLES ZO VROEG MOGELIJK NEERZETTEN
  // =====================================================
  // Dit script staat in de <head>: we kijken mee terwijl de browser de pagina inleest en vullen
  // het menu, het profiel en de online-spelers in zodra ze bestaan, nog vóór het eerste beeld.
  function earlyScan() {
    measureScrollbar();
    if (!navEl) {
      const nav = document.querySelector('header nav.nav, nav.nav');
      if (nav) buildNav(nav);
    }
    if (!userEl) {
      const user = document.getElementById('user');
      if (user) hydrateUser(user);
    }
    if (userEl && !onlineUi) startOnline();
    return Boolean(navEl && userEl);
  }
  if (!earlyScan()) {
    const scanner = new MutationObserver(() => { if (earlyScan()) scanner.disconnect(); });
    scanner.observe(document.documentElement, { childList: true, subtree: true });
    document.addEventListener('DOMContentLoaded', () => {
      scanner.disconnect();
      earlyScan();
      if (!onlineUi) startOnline();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', refreshMe);
  else refreshMe();
  window.addEventListener('focus', refreshMe);
  // Panelen alvast bouwen als de browser niets te doen heeft
  window.addEventListener('load', () => {
    (window.requestIdleCallback || (fn => setTimeout(fn, 1500)))(() => ensurePanel(), { timeout: 4000 });
  });

  // =====================================================
  // OVERGANG BIJ EEN HERSTART (of als je offline bent)
  // =====================================================
  // Water stijgt over het scherm en een vis zwemt rondjes tot de server terug is. Dan schiet de vis weg, herlaadt de
  // pagina onder water, en trekt het water op de nieuwe pagina verder omhoog weg: één doorlopende beweging.
  // Alles beweegt met alleen transform en opacity, zodat het vloeiend blijft als de pagina zelf druk is (of net laadt).
  const BACK_KEY = 'vsc_terug';      // sessionStorage: de vorige pagina herlaadde onder water
  const COVER_MS = 1150;             // zo lang duurt het tot het water boven is
  const SHOW_MIN_MS = 1700;          // korter zou alleen een flits zijn
  const LEAVE_MS = 650;              // de vis schiet weg
  const LIFT_MS = 1300;
  const SLOW_MS = 45000;             // daarna zeggen we eerlijk dat het langer duurt

  const crest = (color, flip) => `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 60" preserveAspectRatio="none"><path fill="${color}" ${flip ? 'transform="matrix(1 0 0 -1 0 60)"' : ''} d="M0 30C100 4 200 4 300 28S500 58 640 34 860 2 960 14 1130 42 1200 30V60H0Z"/></svg>`)}")`;
  const CSS = `
    .vsc-ov { position: fixed; inset: 0; z-index: 2147483000; overflow: hidden; contain: strict; cursor: default; user-select: none; -webkit-user-select: none;
      font-family: system-ui, -apple-system, "Segoe UI", Roboto, "DejaVu Sans", sans-serif; color: #f2c14e; --ease: cubic-bezier(.62,.02,.2,1); }
    .vsc-ov.out { pointer-events: none; }
    html.vsc-under body { visibility: hidden; }
    html.vsc-full { overflow: hidden !important; scrollbar-gutter: auto !important; } /* ook de strook van de scrollbalk onder water */

    .vsc-sheet { position: absolute; inset: 0; transform: translate3d(0, calc(100% + 80px), 0); transition: transform .95s var(--ease); will-change: transform; }
    .vsc-sheet:nth-child(1) { background: #2f9c95; }
    .vsc-sheet:nth-child(2) { background: #17596a; transition-delay: .09s; }
    .vsc-sheet:nth-child(3) { background: linear-gradient(#0e3444, #071a24); transition-delay: .18s; }
    .vsc-ov.in .vsc-sheet { transform: none; }
    .vsc-ov.out .vsc-sheet { transform: translate3d(0, calc(-100% - 80px), 0); transition-duration: 1.05s; }
    .vsc-ov.out .vsc-sheet:nth-child(1) { transition-delay: .18s; }
    .vsc-ov.out .vsc-sheet:nth-child(3) { transition-delay: 0s; }
    .vsc-sheet i { position: absolute; left: 0; width: 200%; height: 60px; background-size: 50% 100%; animation: vsc-wave 5s linear infinite; will-change: transform; }
    .vsc-sheet i:first-child { bottom: calc(100% - 1px); }
    .vsc-sheet i:last-child { top: calc(100% - 1px); }
    .vsc-sheet:nth-child(1) i { animation-duration: 3.6s; }
    .vsc-sheet:nth-child(2) i { animation-duration: 4.6s; animation-direction: reverse; }
    .vsc-sheet:nth-child(1) i:first-child { background-image: ${crest('#2f9c95')}; }
    .vsc-sheet:nth-child(1) i:last-child { background-image: ${crest('#2f9c95', true)}; }
    .vsc-sheet:nth-child(2) i:first-child { background-image: ${crest('#17596a')}; }
    .vsc-sheet:nth-child(2) i:last-child { background-image: ${crest('#17596a', true)}; }
    .vsc-sheet:nth-child(3) i:first-child { background-image: ${crest('#0e3444')}; }
    .vsc-sheet:nth-child(3) i:last-child { background-image: ${crest('#071a24', true)}; }

    .vsc-bub { position: absolute; bottom: -30px; border-radius: 50%; border: 1.5px solid rgba(160,225,230,.4); opacity: 0;
      animation: vsc-bub 6s linear infinite; will-change: transform; }

    .vsc-mid { position: absolute; left: 50%; top: 50%; width: 190px; height: 190px; margin: -120px 0 0 -95px;
      opacity: 0; transform: scale(.6); transition: opacity .5s ease .55s, transform .9s cubic-bezier(.2,1.1,.3,1) .55s; }
    .vsc-ov.in .vsc-mid { opacity: 1; transform: none; }
    .vsc-orbit { position: absolute; inset: 0; animation: vsc-rot 2.8s linear infinite; will-change: transform; }
    .vsc-trail { position: absolute; inset: 14px; border-radius: 50%; background: conic-gradient(from 0deg, transparent 25%, currentColor 97%, transparent 97%);
      -webkit-mask: radial-gradient(closest-side, transparent calc(100% - 5px), #000 calc(100% - 4px)); mask: radial-gradient(closest-side, transparent calc(100% - 5px), #000 calc(100% - 4px));
      opacity: .5; transition: opacity .3s ease; }
    .vsc-fish { position: absolute; left: 53px; top: -6px; width: 84px; height: 44px; will-change: transform; }
    .vsc-fish svg { position: absolute; inset: 0; width: 84px; height: 44px; overflow: visible; fill: currentColor; }
    .vsc-seg, .vsc-tail { position: absolute; inset: 0; will-change: transform; }
    .vsc-seg { transform-origin: 46px 22px; animation: vsc-seg .7s ease-in-out infinite alternate; }
    .vsc-tail { transform-origin: 21px 22px; animation: vsc-tail .7s ease-in-out -.52s infinite alternate; }
    .vsc-mid, .vsc-word { color: #f2c14e; }
    .vsc-mid { transition-property: opacity, transform, color; }
    .vsc-ov.offline .vsc-mid { color: #8fb0bb; }

    .vsc-word { position: absolute; left: 16px; right: 16px; top: calc(50% + 100px); margin: 0; text-align: center; font-size: 17px; font-weight: 700; color: #d9ecee;
      opacity: 0; transition: opacity .4s ease; }
    .vsc-ov.in .vsc-word.on { opacity: 1; transition-delay: .8s; }

    /* Terug: de vis verlaat zijn rondje, daarna blijft alleen water over (precies zoals de nieuwe pagina begint) */
    .vsc-ov.leave .vsc-fish { transform: translate3d(75vmax, 0, 0); transition: transform .65s cubic-bezier(.6,0,.9,.5); }
    .vsc-ov.leave .vsc-trail, .vsc-ov.leave .vsc-word.on { opacity: 0; transition-delay: 0s; }
    .vsc-ov.leave .vsc-bubs { opacity: 0; transition: opacity .5s ease; }
    .vsc-ov.still .vsc-sheet { transition: none; }

    @keyframes vsc-wave { to { transform: translate3d(-50%, 0, 0); } }
    @keyframes vsc-rot { to { transform: rotate(360deg); } }
    @keyframes vsc-seg { from { transform: rotate(-15deg); } to { transform: rotate(1deg); } }
    @keyframes vsc-tail { from { transform: rotate(-30deg); } to { transform: rotate(12deg); } }
    @keyframes vsc-bub { 0% { transform: none; opacity: 0; } 12%, 70% { opacity: .8; } 100% { transform: translate3d(24px, -105vh, 0); opacity: 0; } }
    @media (prefers-reduced-motion: reduce) {
      .vsc-ov { opacity: 0; transition: opacity .4s ease; }
      .vsc-ov.in { opacity: 1; }
      .vsc-ov.out { opacity: 0; }
      .vsc-ov.still { transition: none; }
      .vsc-ov .vsc-sheet, .vsc-ov.out .vsc-sheet { transform: none; transition: none; }
      .vsc-ov *, .vsc-ov.leave .vsc-fish { animation: none !important; }
      .vsc-ov.leave .vsc-fish { transform: none; }
      .vsc-ov.leave .vsc-mid { opacity: 0; transition: opacity .4s ease; }
      .vsc-bubs { display: none; }
    }
  `;
  // Vis van bovenaf in drie delen (kop, romp, staart), zodat hij echt golft tijdens het zwemmen
  const FISH = `
    <div class="vsc-seg">
      <div class="vsc-tail"><svg viewBox="0 0 84 44"><path opacity=".8" d="M24 22C15 18 9 11 1 7c3 7 4 11 4 15s-1 8-4 15c8-4 14-11 23-15Z"/></svg></div>
      <svg viewBox="0 0 84 44"><path d="M50 10.5C37 12 27 17 17 20.6q-1.500 1.400 0 2.800C27 27 37 32 50 33.500Z"/></svg>
    </div>
    <svg viewBox="0 0 84 44"><path opacity=".7" d="M66 12C62 3 54-2 46-2c2 7 7 12 14 15ZM66 32c-4 9-12 14-20 14 2-7 7-12 14-15Z"/>
      <path d="M83 22C81 13 69 9 57 9.700 51 10 46 11 42 13q-3 9 0 18c4 2 9 3 15 3.300C69 35 81 31 83 22Z"/>
      <path fill="#fff" opacity=".85" d="M66 14c4 2 6 5 5 9s-6 7-11 6-8-4-7-8 8-9 13-7Z"/><g fill="#0b2a37"><circle cx="75.500" cy="15.800" r="1.700"/><circle cx="75.500" cy="28.200" r="1.700"/></g></svg>`;
  const BUBBLES = [[8, 14, 0], [19, 8, 3.1], [31, 20, 1.6], [43, 7, 4.4], [57, 11, 2.3], [68, 18, 5.2], [79, 9, .8], [91, 15, 3.7]];

  function build() {
    if (!build.styled) {
      const style = document.createElement('style');
      style.textContent = CSS;
      document.head.append(style);
      build.styled = true;
    }
    const ov = document.createElement('div');
    ov.className = 'vsc-ov';
    ov.setAttribute('role', 'status');
    ov.innerHTML = `${'<div class="vsc-sheet"><i></i><i></i></div>'.repeat(3)}`;
    document.documentElement.append(ov);   // niet in <body>: die is er bij het laden nog niet, en verbergen we onder water
    ui = { ov, word: null, orbit: null, shownAt: Date.now() };
  }

  function show() {
    if (ui) ui.ov.remove();
    build();
    const { ov } = ui;
    ov.insertAdjacentHTML('beforeend', `
      <div class="vsc-bubs">${BUBBLES.map(([x, size, delay]) => `<span class="vsc-bub" style="left:${x}%;width:${size}px;height:${size}px;animation-delay:${delay}s"></span>`).join('')}</div>
      <div class="vsc-mid" aria-hidden="true"><div class="vsc-orbit"><div class="vsc-trail"></div><div class="vsc-fish">${FISH}</div></div></div>
      <p class="vsc-word"></p>`);
    ui.word = ov.querySelector('.vsc-word');
    ui.orbit = ov.querySelector('.vsc-orbit');
    for (const pop of document.querySelectorAll('[popover]')) {
      try { pop.hidePopover(); } catch (error) { /* was al dicht */ }
    }
    ov.getBoundingClientRect();            // beginstand vastleggen, anders is er geen overgang
    ov.classList.add('in');
    render();
    // Onder water hoeft de browser de pagina zelf niet meer te tekenen
    setTimeout(() => { if (down) document.documentElement.classList.add('vsc-under', 'vsc-full'); }, COVER_MS);
    setTimeout(render, SLOW_MS);
  }

  function render() {
    if (!ui || !ui.word || recovering) return;
    const offline = kind === 'offline';
    const text = offline ? 'Geen internet' : Date.now() - ui.shownAt >= SLOW_MS ? 'Duurt iets langer' : 'Zo terug';
    ui.ov.classList.toggle('offline', offline);
    if (ui.word.textContent !== text) ui.word.textContent = text;
    ui.word.classList.add('on');
    // Offline zwemt hij rustig verder in plaats van te haasten
    if (ui.orbit.getAnimations) for (const anim of ui.orbit.getAnimations({ subtree: true })) if (anim.animationName) anim.updatePlaybackRate(offline ? .45 : 1);
  }

  async function leaveAndReload() {
    await sleep(Math.max(0, ui.shownAt + SHOW_MIN_MS - Date.now()));
    ui.ov.classList.add('leave');
    // De gewone schuif-animatie tussen pagina's zou het water laten verspringen
    const style = document.createElement('style');
    style.textContent = '@view-transition { navigation: none; }';
    document.head.append(style);
    await sleep(LEAVE_MS);
    try { sessionStorage.setItem(BACK_KEY, String(Date.now())); } catch (error) { /* geen opslag: dan zonder slot */ }
    location.reload();
  }

  // Net herladen: deze pagina begint onder water en komt tevoorschijn zodra hij er staat
  function surface() {
    let at = 0;
    try {
      at = Number(sessionStorage.getItem(BACK_KEY)) || 0;
      sessionStorage.removeItem(BACK_KEY);
    } catch (error) { /* geen opslag */ }
    if (!at || Date.now() - at > 20000) return;
    build();
    const { ov } = ui;
    ov.classList.add('still', 'in');
    document.documentElement.classList.add('vsc-full');
    let lifted = false;
    const lift = () => {
      if (lifted) return;
      lifted = true;
      requestAnimationFrame(() => requestAnimationFrame(() => {
        document.documentElement.classList.remove('vsc-full');
        ov.classList.remove('still');
        ov.getBoundingClientRect();
        ov.classList.replace('in', 'out');
        setTimeout(() => {
          ov.remove();
          if (ui && ui.ov === ov) ui = null;
        }, LIFT_MS);
      }));
    };
    if (document.readyState === 'complete') lift();
    else window.addEventListener('load', lift, { once: true });
    setTimeout(lift, 2000);                // een trage afbeelding mag de pagina niet tegenhouden
  }
  surface();

  // Voor het beheerpaneel: meteen de overgang tonen, en wachten tot er echt een nieuwe opstart antwoordt
  window.VRestart = bootId => {
    oldBoot = bootId || null;
    oldBootUntil = Date.now() + 30000;
    goDown('restart');
  };

  // =====================================================
  // FIREFOX MELDING
  // =====================================================
  const FIREFOX_KEY = 'firefoxNoticeAt';
  const FIREFOX_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;

  function showFirefoxNotice() {
    if (!/firefox|fxios/i.test(navigator.userAgent)) return;
    try {
      const last = Number(localStorage.getItem(FIREFOX_KEY)) || 0;
      if (Date.now() - last < FIREFOX_INTERVAL_MS) return;
      localStorage.setItem(FIREFOX_KEY, String(Date.now()));
    } catch (error) {
      // Geen opslag: dan maar elke keer tonen
    }

    const style = document.createElement('style');
    style.textContent = `
      .vsc-ff { position: fixed; left: 16px; bottom: 16px; z-index: 2147482000; width: min(340px, calc(100vw - 32px));
        display: flex; gap: 10px; align-items: flex-start; padding: 12px 12px 12px 14px; border-radius: 12px;
        background: #1b1d21; border: 1px solid rgba(242,193,78,.3); box-shadow: 0 12px 32px rgba(0,0,0,.5);
        font-family: system-ui, -apple-system, "Segoe UI", Roboto, "DejaVu Sans", sans-serif; color: #eceae6;
        font-size: 13px; line-height: 1.5; opacity: 0; transform: translateY(10px); transition: opacity .25s ease, transform .25s ease; }
      .vsc-ff.show { opacity: 1; transform: none; }
      .vsc-ff b { color: #f2c14e; }
      .vsc-ff p { margin: 0; flex: 1; }
      .vsc-ff button { flex: none; width: 24px; height: 24px; margin: -2px -2px 0 0; border: 0; border-radius: 6px; padding: 0;
        background: transparent; color: #8d9299; font-size: 18px; line-height: 24px; cursor: pointer; }
      .vsc-ff button:hover { background: rgba(255,255,255,.08); color: #eceae6; }
    `;
    document.head.append(style);

    const box = document.createElement('div');
    box.className = 'vsc-ff';
    box.setAttribute('role', 'status');
    box.innerHTML = `
      <p><b>Je gebruikt Firefox.</b> Het kan zijn dat de game-performance niet optimaal is. Probeer een Chromium-based browser (zoals Chrome, Edge of Brave) voor betere performance.</p>
      <button type="button" aria-label="Sluiten" title="Sluiten">×</button>`;
    box.querySelector('button').addEventListener('click', () => {
      box.classList.remove('show');
      setTimeout(() => box.remove(), 250);
    });
    document.body.append(box);
    requestAnimationFrame(() => box.classList.add('show'));
  }

  // =====================================================
  // CHAT (rechtsonder, op elke pagina)
  // =====================================================
  // Een klein glazen bolletje dat de kleuren van de pagina volgt (--panel/--line/--text/--raise/--gold).
  // In rust is het doorzichtig; nieuwe berichten verschijnen als losse bubbels erboven die na een paar seconden vervagen,
  // zodat meerdere berichten kort na elkaar op elkaar stapelen in plaats van elkaar te vervangen.
  // Berichten komen live binnen via de /api/live stream, versturen gaat via POST /api/chat/send.
  const CHAT_MAX_SHOWN = 60;
  const CHAT_TOAST_MS = 5000;
  const CHAT_TOAST_MAX = 4;
  const CHAT_CSS = `
    .vch { position: fixed; right: 16px; bottom: 16px; z-index: 2147481000; font-family: inherit; color: var(--text, #eceae6); pointer-events: none;
      display: flex; flex-direction: column; align-items: flex-end; gap: 8px; }
    .vch > * { pointer-events: auto; }
    .vch-btn { display: flex; align-items: center; justify-content: center; gap: 0; height: 38px; min-width: 38px; max-width: 280px; padding: 0 10px; box-sizing: border-box; border-radius: 999px; cursor: pointer;
      background: color-mix(in srgb, var(--panel, #16181b) 92%, transparent); border: 1px solid var(--line, rgba(255,255,255,.07));
      color: var(--muted, #8d9299); font: inherit; font-size: 13px; font-weight: 700; opacity: .55;
      box-shadow: 0 6px 20px rgba(0,0,0,.25); transition: opacity .25s ease, background .25s ease, color .25s ease; }
    .vch-btn:hover, .vch-btn:focus-visible, .vch.open .vch-btn, .vch.peek .vch-btn { opacity: 1; color: var(--text, #eceae6); }
    .vch-btn svg { width: 17px; height: 17px; flex: none; }
    .vch > .vch-toasts { pointer-events: none; display: flex; flex-direction: column; align-items: flex-end; gap: 6px; }
    .vch-toasts:empty, .vch.open .vch-toasts { display: none; }
    .vch-toast { pointer-events: auto; cursor: pointer; max-width: 260px; padding: 8px 12px; box-sizing: border-box; border-radius: 16px;
      background: color-mix(in srgb, var(--panel, #16181b) 95%, transparent); border: 1px solid var(--line, rgba(255,255,255,.07));
      box-shadow: 0 6px 20px rgba(0,0,0,.25);
      font-size: 13px; font-weight: 600; line-height: 1.35; text-align: left; overflow-wrap: anywhere;
      display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 6; line-clamp: 6; overflow: hidden;
      animation: vch-in .25s ease; transition: opacity .35s ease, transform .35s ease; }
    .vch-toast b { font-weight: 800; margin-right: 6px; }
    .vch-toast.out { opacity: 0; transform: translateY(4px) scale(.97); }
    @keyframes vch-in { from { opacity: 0; transform: translateY(8px) scale(.97); } }
    .vch-badge { margin-left: 6px; }
    .vch-badge { min-width: 17px; height: 17px; padding: 0 5px; border-radius: 999px; background: var(--gold, #f2c14e); color: #1a1405;
      font-size: 11px; font-weight: 900; display: grid; place-items: center; font-variant-numeric: tabular-nums; }
    .vch-badge[hidden] { display: none; }
    .vch-panel { width: 300px; max-width: calc(100vw - 32px); display: flex; flex-direction: column; border-radius: 16px; overflow: hidden;
      background: color-mix(in srgb, var(--side, #1b1d21) 97%, transparent); border: 1px solid var(--line, rgba(255,255,255,.07));
      box-shadow: 0 16px 40px rgba(0,0,0,.5);
      transform-origin: bottom right; transition: opacity .18s ease, transform .18s ease; }
    .vch-panel[hidden] { display: none; }
    .vch-panel.pre { opacity: 0; transform: translateY(8px) scale(.97); }
    .vch-head { display: flex; align-items: center; padding: 9px 12px 7px; font-size: 11px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: var(--muted, #8d9299); }
    .vch-head button { margin-left: auto; background: none; border: 0; color: inherit; cursor: pointer; font-size: 16px; line-height: 1; padding: 0 2px; }
    .vch-head button:hover { color: var(--text, #eceae6); }
    .vch-list { height: 220px; overflow-y: auto; padding: 2px 12px 8px; display: flex; flex-direction: column; gap: 5px; overscroll-behavior: contain;
      scrollbar-width: thin; scrollbar-color: var(--raise, #262a2f) transparent; }
    .vch-msg { font-size: 13px; line-height: 1.35; font-weight: 500; overflow-wrap: anywhere; }
    .vch-msg b { font-weight: 800; margin-right: 6px; }
    .vch-empty { margin: auto; font-size: 12px; color: var(--muted, #8d9299); text-align: center; }
    .vch-note { padding: 0 12px 6px; font-size: 12px; font-weight: 600; color: var(--red, #ef5b4c); min-height: 0; }
    .vch-note:empty { display: none; }
    .vch-note.info { color: var(--gold, #f2c14e); }
    .vch-form { display: flex; gap: 6px; padding: 8px; border-top: 1px solid var(--line, rgba(255,255,255,.07)); }
    .vch-form input { flex: 1; min-width: 0; height: 32px; padding: 0 11px; border-radius: 999px; font: inherit; font-size: 13px; color: var(--text, #eceae6);
      background: var(--field, rgba(0,0,0,.25)); border: 1px solid var(--line, rgba(255,255,255,.07)); outline: none; }
    .vch-form input:focus { border-color: var(--gold, #f2c14e); }
    .vch-form input::placeholder { color: var(--muted, #8d9299); }
    .vch-form button { height: 32px; padding: 0 12px; border-radius: 999px; border: 0; cursor: pointer; font: inherit; font-size: 12px; font-weight: 800;
      background: var(--raise, #262a2f); color: var(--text, #eceae6); }
    .vch-form button:hover { background: var(--gold, #f2c14e); color: #1a1405; }
    .vch-form button:disabled, .vch-form input:disabled { opacity: .5; cursor: not-allowed; }
    @media (max-width: 640px) {
      .vch { right: 10px; bottom: 10px; }
      .vch-list { height: 180px; }
    }
    @media (prefers-reduced-motion: reduce) { .vch *, .vch { transition: none !important; animation: none !important; } }
  `;
  const CHAT_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.6A8 8 0 1 1 21 12z"/></svg>';

  function initChat() {
    if (document.getElementById('vch-root')) return;
    const style = document.createElement('style');
    style.textContent = CHAT_CSS;
    document.head.append(style);
    const root = document.createElement('div');
    root.id = 'vch-root';
    root.className = 'vch';
    root.innerHTML = `
      <div class="vch-panel" hidden role="dialog" aria-label="Chat">
        <div class="vch-head"><span>Chat</span><button type="button" class="vch-close" aria-label="Sluiten" title="Sluiten">×</button></div>
        <div class="vch-list" aria-live="polite"></div>
        <div class="vch-note" role="status"></div>
        <form class="vch-form" autocomplete="off">
          <input type="text" maxlength="200" placeholder="Typ een bericht…" aria-label="Bericht">
          <button type="submit">Stuur</button>
        </form>
      </div>
      <div class="vch-toasts" aria-hidden="true"></div>
      <button class="vch-btn" type="button" aria-expanded="false" title="Chat">
        ${CHAT_ICON}<span class="vch-badge" hidden></span>
      </button>`;
    document.body.append(root);

    const panel = root.querySelector('.vch-panel');
    const list = root.querySelector('.vch-list');
    const note = root.querySelector('.vch-note');
    const form = root.querySelector('.vch-form');
    const input = form.querySelector('input');
    const sendBtn = form.querySelector('button');
    const btn = root.querySelector('.vch-btn');
    const toasts = root.querySelector('.vch-toasts');
    const badge = root.querySelector('.vch-badge');

    let open = false;
    let unread = 0;
    let lastId = 0;
    let noteTimer = null;
    let sending = false;
    let loggedIn = null;
    const seen = new Set();

    const colorFor = name => {
      let h = 0;
      for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 360;
      return `hsl(${h} 70% 68%)`;
    };

    function showNote(text, info) {
      clearTimeout(noteTimer);
      note.textContent = text || '';
      note.classList.toggle('info', Boolean(info));
      if (text) noteTimer = setTimeout(() => { note.textContent = ''; }, 5000);
    }

    function setLogin(value) {
      loggedIn = value;
      input.disabled = sendBtn.disabled = !value;
      input.placeholder = value ? 'Typ een bericht…' : 'Log in via Discord om te chatten';
    }

    function nearBottom() { return list.scrollHeight - list.scrollTop - list.clientHeight < 40; }

    function addMessage(msg, fresh) {
      if (!msg || seen.has(msg.id)) return;
      seen.add(msg.id);
      lastId = Math.max(lastId, msg.id);
      list.querySelector('.vch-empty')?.remove();
      const stick = nearBottom();
      const row = document.createElement('div');
      row.className = 'vch-msg';
      const name = document.createElement('b');
      name.textContent = msg.username;
      name.style.color = colorFor(String(msg.username));
      row.append(name, document.createTextNode(msg.text));
      list.append(row);
      while (list.children.length > CHAT_MAX_SHOWN) list.firstChild.remove();
      if (stick || !fresh) list.scrollTop = list.scrollHeight;
      if (fresh && !open) {
        unread++;
        badge.hidden = false;
        badge.textContent = unread > 9 ? '9+' : String(unread);
        showToast(msg);
      }
    }

    // Elk nieuw bericht krijgt een eigen bubbel boven het knopje; oudere schuiven omhoog en verdwijnen na CHAT_TOAST_MS
    function removeToast(toast) {
      if (toast.classList.contains('out')) return;
      toast.classList.add('out');
      setTimeout(() => {
        toast.remove();
        if (!toasts.children.length) root.classList.remove('peek');
      }, 350);
    }

    function showToast(msg) {
      const toast = document.createElement('div');
      toast.className = 'vch-toast';
      const who = document.createElement('b');
      who.textContent = msg.username;
      who.style.color = colorFor(String(msg.username));
      toast.append(who, document.createTextNode(msg.text));
      toast.addEventListener('click', () => setOpen(true));
      toasts.append(toast);
      root.classList.add('peek');
      const live = [...toasts.children].filter(el => !el.classList.contains('out'));
      for (const old of live.slice(0, Math.max(0, live.length - CHAT_TOAST_MAX))) removeToast(old);
      setTimeout(() => removeToast(toast), CHAT_TOAST_MS);
    }

    function renderEmpty() {
      if (list.children.length) return;
      const empty = document.createElement('div');
      empty.className = 'vch-empty';
      empty.textContent = 'Nog geen berichten. Zeg eens hallo!';
      list.append(empty);
    }

    async function loadHistory() {
      try {
        const res = await nativeFetch(`/api/chat?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        for (const msg of data.messages || []) addMessage(msg, false);
        renderEmpty();
      } catch (error) {
        // Storingen worden al door de verbindingsbewaking afgehandeld
      }
    }

    async function checkLogin() {
      try {
        const res = await nativeFetch('/api/me', { credentials: 'same-origin', cache: 'no-store' });
        if (res.ok) setLogin(Boolean((await res.json()).linked));
      } catch (error) { /* zie hierboven */ }
    }

    function setOpen(value) {
      open = value;
      root.classList.toggle('open', value);
      btn.setAttribute('aria-expanded', String(value));
      if (value) {
        panel.hidden = false;
        panel.classList.add('pre');
        requestAnimationFrame(() => requestAnimationFrame(() => panel.classList.remove('pre')));
        unread = 0;
        badge.hidden = true;
        root.classList.remove('peek');
        toasts.replaceChildren();
        list.scrollTop = list.scrollHeight;
        if (loggedIn === null) checkLogin();
        if (loggedIn) setTimeout(() => input.focus(), 50);
      } else {
        panel.hidden = true;
      }
      try { localStorage.setItem('vch-open', value ? '1' : '0'); } catch (error) { /* privémodus */ }
    }

    btn.addEventListener('click', () => setOpen(!open));
    root.querySelector('.vch-close').addEventListener('click', () => setOpen(false));
    document.addEventListener('keydown', event => { if (event.key === 'Escape' && open) setOpen(false); });
    // Toetsen in het invoerveld mogen nooit de sneltoetsen van een spel activeren (spatie, pijltjes, enz.)
    // Escape sluit de chat ook als het invoerveld focus heeft (daar komt hij anders nooit bij document aan)
    for (const type of ['keydown', 'keyup', 'keypress']) panel.addEventListener(type, event => {
      event.stopPropagation();
      if (type === 'keydown' && event.key === 'Escape' && open) {
        event.preventDefault();
        setOpen(false);
        btn.focus();
      }
    });

    form.addEventListener('submit', async event => {
      event.preventDefault();
      const text = input.value.trim();
      if (!text || sending || !loggedIn) return;
      sending = true;
      try {
        const res = await window.fetch('/api/chat/send', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text })
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 401) setLogin(false);
        if (data.ok) {
          input.value = '';
          if (data.notice) showNote(data.notice, true);
        } else {
          showNote(data.message || 'Versturen mislukt.');
        }
      } catch (error) {
        showNote('Versturen mislukt.');
      }
      sending = false;
      if (!input.disabled) input.focus();
    });

    if (liveSource) {
      liveSource.addEventListener('chat', event => {
        try { addMessage(JSON.parse(event.data), true); } catch (error) { /* kapot bericht */ }
      });
      // Na een herverbinding kunnen er berichten gemist zijn
      let opened = false;
      liveSource.addEventListener('open', () => {
        if (opened) loadHistory();
        opened = true;
      });
    }

    // In volledig scherm toont de browser alleen dat element (bijv. het Sterrenrad), dus de chat verhuist er tijdelijk in mee
    const followFullscreen = () => {
      const target = document.fullscreenElement || document.webkitFullscreenElement || document.body;
      if (root.parentNode !== target) target.append(root);
    };
    document.addEventListener('fullscreenchange', followFullscreen);
    document.addEventListener('webkitfullscreenchange', followFullscreen);

    loadHistory();
    checkLogin();
    let wasOpen = false;
    try { wasOpen = localStorage.getItem('vch-open') === '1'; } catch (error) { /* privémodus */ }
    if (wasOpen && window.innerWidth > 640) setOpen(true);
  }

  if (document.body) initChat();
  else document.addEventListener('DOMContentLoaded', initChat);

  if (document.body) showFirefoxNotice();
  else document.addEventListener('DOMContentLoaded', showFirefoxNotice);

  // =====================================================
  // APPELREGEN (Wie is JSON: iemand vond de Appelman)
  // =====================================================
  // De server stuurt via /api/live 'apples' {until, by, serverNow}. Tot 'until' vallen er appels over de hele pagina,
  // klikken gaat er gewoon doorheen (pointer-events: none). Een nieuwe vondst verlengt de regen (een paar seconden per vondst).
  const APPLE_CSS = `
    .vap-cv { position: fixed; inset: 0; width: 100vw; height: 100vh; z-index: 2147481500; pointer-events: none; }
    .vap-bn { position: fixed; left: 50%; top: 14px; z-index: 2147481600; transform: translate(-50%, -24px); opacity: 0; pointer-events: none;
      display: flex; align-items: center; gap: 10px; padding: 9px 16px 9px 10px; border-radius: 999px; max-width: calc(100vw - 32px);
      background: #2a0f10; border: 1px solid #d8262c; box-shadow: 0 10px 30px rgba(0,0,0,.45), 0 0 24px rgba(216,38,44,.35);
      font-family: system-ui, -apple-system, "Segoe UI", Roboto, "DejaVu Sans", sans-serif; color: #ffe1dc; font-size: 14px; font-weight: 700;
      transition: transform .35s cubic-bezier(.2,1.4,.4,1), opacity .25s ease; }
    .vap-bn.show { transform: translate(-50%, 0); opacity: 1; }
    .vap-bn svg { width: 26px; height: 26px; flex: none; }
    .vap-bn b { color: #fff; }
    .vap-bn span.t { font-variant-numeric: tabular-nums; color: #ff9a8a; margin-left: 4px; }
  `;
  const APPLE_ICON = '<svg viewBox="-12 -34 24 30" aria-hidden="true"><path d="M0 -27C-3 -30 -10.6 -28.6 -10.2 -19.8C-9.8 -12.2 -5.2 -9.2 -2.6 -9.6Q0 -10.4 2.6 -9.6C5.2 -9.2 9.8 -12.2 10.2 -19.8C10.6 -28.6 3 -30 0 -27Z" fill="#d8262c"/><ellipse cx="-5" cy="-23" rx="2.2" ry="3.4" fill="#fff" opacity=".35"/><path d="M0 -27Q.4 -30.4 1.8 -32" fill="none" stroke="#5a3a1e" stroke-width="1.6" stroke-linecap="round"/><path d="M1.4 -30.4Q4.6 -33.6 7.6 -31.4Q4.6 -28.6 1.4 -30.4Z" fill="#3fae4a"/></svg>';
  const appleState = { until: 0, cv: null, ctx: null, banner: null, apples: [], raf: 0, last: 0, sprites: null, spawnAcc: 0, by: '' };

  function appleSprites() {
    // Drie varianten (rood, donkerrood, groen), één keer getekend
    const make = (body, dark) => {
      const c = document.createElement('canvas');
      c.width = 64; c.height = 72;
      const g = c.getContext('2d');
      g.translate(32, 66);
      g.scale(2.4, 2.4);
      const apple = new Path2D('M0 -27C-3 -30 -10.6 -28.6 -10.2 -19.8C-9.8 -12.2 -5.2 -9.2 -2.6 -9.6Q0 -10.4 2.6 -9.6C5.2 -9.2 9.8 -12.2 10.2 -19.8C10.6 -28.6 3 -30 0 -27Z');
      g.fillStyle = body; g.fill(apple);
      g.fillStyle = dark; g.globalAlpha = 0.55;
      g.fill(new Path2D('M2.6 -9.6C5.2 -9.2 9.8 -12.2 10.2 -19.8C10.4 -24 8.6 -26.6 6 -27.6C8.4 -24 8.6 -14.4 2.6 -9.6Z'));
      g.globalAlpha = 0.35; g.fillStyle = '#fff';
      g.beginPath(); g.ellipse(-5, -23, 2.2, 3.4, -0.35, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 1; g.strokeStyle = '#5a3a1e'; g.lineWidth = 1.5; g.lineCap = 'round';
      g.stroke(new Path2D('M0 -27Q.4 -30.4 1.8 -32'));
      g.fillStyle = '#3fae4a'; g.fill(new Path2D('M1.4 -30.4Q4.6 -33.6 7.6 -31.4Q4.6 -28.6 1.4 -30.4Z'));
      return c;
    };
    return [make('#d8262c', '#9e161c'), make('#e8342a', '#a8201a'), make('#b51d24', '#7a1016'), make('#7dc242', '#4f8f24')];
  }

  function appleFrame(now) {
    const st = appleState;
    const dt = Math.min(0.05, (now - (st.last || now)) / 1000);
    st.last = now;
    const w = st.cv.width = Math.round(innerWidth * Math.min(2, devicePixelRatio || 1));
    const h = st.cv.height = Math.round(innerHeight * Math.min(2, devicePixelRatio || 1));
    const k = w / innerWidth;
    const raining = Date.now() < st.until;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (raining && !document.hidden) {
      st.spawnAcc += dt * (reduced ? 8 : Math.min(70, 24 + innerWidth / 30));
      while (st.spawnAcc >= 1 && st.apples.length < 220) {
        st.spawnAcc -= 1;
        const size = 20 + Math.random() * 22;
        st.apples.push({
          x: Math.random() * innerWidth, y: -40 - Math.random() * 60, vx: (Math.random() - 0.5) * 40, vy: 200 + Math.random() * 220,
          rot: Math.random() * Math.PI * 2, vr: (Math.random() - 0.5) * 5, size, img: Math.random() < 0.12 ? 3 : Math.floor(Math.random() * 3), bounced: 0, alpha: 1
        });
      }
    }
    const ctx = st.ctx;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    const floor = innerHeight - 4;
    st.apples = st.apples.filter(a => {
      a.vy += 520 * dt;
      a.x += a.vx * dt; a.y += a.vy * dt; a.rot += a.vr * dt;
      if (a.y > floor - a.size * 0.4 && a.vy > 0) {
        if (a.bounced < 2) { a.y = floor - a.size * 0.4; a.vy *= -0.38; a.vx *= 0.7; a.vr *= 0.6; a.bounced++; }
      }
      if (a.bounced >= 2) a.alpha -= dt * 1.6;
      if (a.alpha <= 0 || a.y > innerHeight + 80) return false;
      ctx.save();
      ctx.globalAlpha = Math.max(0, a.alpha);
      ctx.translate(a.x, a.y);
      ctx.rotate(a.rot);
      ctx.drawImage(st.sprites[a.img], -a.size / 2, -a.size * 0.56, a.size, a.size * 1.125);
      ctx.restore();
      return true;
    });
    if (st.banner) {
      const left = Math.max(0, Math.ceil((st.until - Date.now()) / 1000));
      const t = st.banner.querySelector('.t');
      if (t) t.textContent = left ? `${left}s` : '';
      if (!raining) st.banner.classList.remove('show');
    }
    if (raining || st.apples.length) {
      st.raf = requestAnimationFrame(appleFrame);
    } else {
      st.cv.remove(); st.cv = null;
      if (st.banner) { const b = st.banner; setTimeout(() => b.remove(), 400); st.banner = null; }
      st.raf = 0;
    }
  }

  function startAppleRain(data) {
    if (!data || !Number.isFinite(data.until)) return;
    const offset = Number.isFinite(data.serverNow) ? Date.now() - data.serverNow : 0;
    const until = data.until + offset;
    if (until <= Date.now()) return;
    const st = appleState;
    if (!document.getElementById('vap-style')) {
      const style = document.createElement('style');
      style.id = 'vap-style';
      style.textContent = APPLE_CSS;
      document.head.append(style);
    }
    if (!st.sprites) st.sprites = appleSprites();
    st.until = until;
    const host = document.fullscreenElement || document.body;
    if (!st.cv) {
      st.cv = document.createElement('canvas');
      st.cv.className = 'vap-cv';
      st.cv.setAttribute('aria-hidden', 'true');
      st.ctx = st.cv.getContext('2d');
    }
    host.append(st.cv);
    if (!st.banner) {
      st.banner = document.createElement('div');
      st.banner.className = 'vap-bn';
      st.banner.setAttribute('role', 'status');
    }
    st.banner.innerHTML = `${APPLE_ICON}<span></span><span class="t"></span>`;
    st.banner.children[1].append(Object.assign(document.createElement('b'), { textContent: data.by || 'Iemand' }), ' vond de Appelman! Appels voor iedereen');
    host.append(st.banner);
    requestAnimationFrame(() => st.banner && st.banner.classList.add('show'));
    window.dispatchEvent(new CustomEvent('vs-apples', { detail: { until, by: data.by } }));
    if (!st.raf) { st.last = 0; st.raf = requestAnimationFrame(appleFrame); }
  }

  if (liveSource) {
    liveSource.addEventListener('apples', event => {
      let data = null;
      try { data = JSON.parse(event.data); } catch (error) { return; }
      const go = () => startAppleRain(data);
      if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
    });
  }
})();
