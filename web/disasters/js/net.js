// Verbinding met de Disasters-server (WebSocket /disasters/ws, zie modules/disasters/server.js en plan-multiplayer.md).
//
// const net = new Verbinding(undefined, { versie });  net.on('toestand', t => …);  net.stuur({ t: 'stem', map: 'complex' });
// - Verbindt opnieuw na wegvallen (1, 2, 4 … tot 10 s), behalve bij 'elders' (4000: tweede tabblad), 'vol' (4001),
//   'vervangen' (4003: een ingelogde speler kreeg voorrang), 'inactief' (4004: te lang niets gedaan als gast),
//   'gesloten' (4005: Disasters is nog niet open), 'achtergrond' (4006: te lang op de achtergrond tijdens het spel) of
//   'versie' (server heeft een nieuwere versie dan deze pagina).
// - Versie: de server zet zijn versie in elke toestand. Klopt die niet met `versie` (de meta-tag in disasters.html),
//   dan stopt de verbinding en volgt net.on('versie', …); de pagina herlaadt dan veilig (met lus-beveiliging).
// - Hartslag: de client stuurt elke 10 s { t: 'ping' } en de server antwoordt met pong; zonder enig bericht
//   gedurende 30 s (alleen als het tabblad zichtbaar is) wordt de verbinding als half-open beschouwd en vervangen.
//   Een verbindingspoging die niet binnen 10 s opengaat, wordt ook opnieuw geprobeerd.
// - Klok: net.servertijd() ≈ de tijd op de server (ms), voor aftellen tot toestand.eindigt.
// - Zonder login speel je als gast (geen punten); de server maakt dan automatisch een gastspeler aan. De pagina hoeft
//   dus nooit om een login te vragen.
// - ?gast of ?gast=Naam in de pagina-URL: verbinden als gast met een eigen naam (ook naast je eigen account).
// - Binair: net.on('posities', arrayBuffer) voor de posities van anderen, net.on('blokken', arrayBuffer) voor de
//   blokken die rampen op de server veranderen; net.stuurBin(arrayBuffer) voor je eigen
//   (formaat: modules/disasters/lobby.js en js/spelers.js).
// - net.stuur() geeft true/false terug (false als de verbinding niet open is); belangrijke berichten herhaalt de
//   pagina zelf na open/reconnect (zie disasters.html: 'geladen', 'stem', 'dood').

export class Verbinding {
  constructor(url = Verbinding.standaardUrl(), opties = {}) {
    this.url = url;
    // versie = null: geen versiecontrole (bijv. losse tests); een lege string betekent wel controleren (meta ontbreekt).
    this.versie = opties.versie ?? null;
    this.pingElke = opties.pingElke ?? 10000;
    this.dodeNa = opties.dodeNa ?? 30000;
    this.hartslag = opties.hartslag ?? 5000;
    this.verbindTimeout = opties.verbindTimeout ?? 10000;
    this.status = 'verbinden';   // verbinden | open | weg | elders | vol | vervangen | inactief | gesloten | achtergrond | versie
    this.toestand = null;
    this.verschil = 0;           // servertijd - lokale tijd (ms)
    this.luisteraars = new Map();
    this.wachttijd = 1000;
    this.ooitOpen = false;       // al eens verbonden: bij het opnieuw verbinden blijft 'weg' staan (geen knippertje)
    this.gestopt = false;        // definitief gestopt (fatale sluitcode, versieverschil of stop())
    this.ws = null;
    this.timer = null;
    this.verbindTimer = null;
    this.hartslagTimer = null;
    this.laatstOntvangen = 0;
    this.laatstPing = 0;
    this.verbind();
  }

  static standaardUrl() {
    const p = new URLSearchParams(location.search);
    const gast = p.has('gast') ? `?gast=${encodeURIComponent(p.get('gast') || '')}` : '';
    return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/disasters/ws${gast}`;
  }

  on(type, fn) { (this.luisteraars.get(type) || this.luisteraars.set(type, []).get(type)).push(fn); return this; }
  emit(type, v) {
    for (const fn of this.luisteraars.get(type) || []) {
      try { fn(v); } catch (e) { console.error('Disasters netwerk-listener:', e); }
    }
  }
  zetStatus(s) { if (this.status !== s) { this.status = s; this.emit('status', s); } }
  servertijd() { return Date.now() + this.verschil; }
  // Seconden tot het einde van de huidige fase (0 als er geen timer is).
  // Seconden op de klok. Met tempo 2 (iedereen heeft gestemd) loopt de klok 2× zo snel: echte rest × tempo.
  resterend() { const e = this.toestand?.eindigt; return e ? Math.max(0, (e - this.servertijd()) / 1000) * (this.toestand.tempo || 1) : 0; }

  verbind() {
    if (this.gestopt) return;
    // Bij een herverbinding 'weg' laten staan (met de melding en de spinner); alleen de eerste keer 'verbinden'.
    if (!this.ooitOpen) this.zetStatus('verbinden');
    clearTimeout(this.timer); this.timer = null;
    clearTimeout(this.verbindTimer); this.verbindTimer = null;
    let ws;
    try { ws = this.ws = new WebSocket(this.url); }
    catch { this.ws = null; this.opnieuw(); return; }
    ws.binaryType = 'arraybuffer';
    if (this.verbindTimeout > 0) {
      this.verbindTimer = setTimeout(() => {
        this.verbindTimer = null;
        if (this.ws !== ws || this.gestopt || ws.readyState !== WebSocket.CONNECTING) return;
        this.ws = null;
        try { ws.close(); } catch { /* al weg */ }
        this.opnieuw();
      }, this.verbindTimeout);
      this.verbindTimer?.unref?.();
    }
    ws.onopen = () => {
      if (this.ws !== ws || this.gestopt) return;
      clearTimeout(this.verbindTimer); this.verbindTimer = null;
      this.ooitOpen = true; this.wachttijd = 1000;
      this.laatstOntvangen = Date.now(); this.laatstPing = 0;
      this.zetStatus('open');
      this.startHartslag();
    };
    ws.onmessage = e => {
      if (this.ws !== ws) return;
      this.laatstOntvangen = Date.now();
      // Binair: eerste byte 1 = posities, 2/3/4 = blokken/controle van de rampen (js/blokwereld.js).
      if (typeof e.data !== 'string') {
        if (!e.data || typeof e.data.byteLength !== 'number' || e.data.byteLength < 1) return;
        const soort = new Uint8Array(e.data, 0, 1)[0];
        if (soort === 1 || soort === 5) this.emit('posities', e.data);   // volledig of verschillen
        else if (soort === 2 || soort === 3 || soort === 4) this.emit('blokken', e.data);
        return;
      }
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (!m || typeof m !== 'object' || Array.isArray(m)) return;
      if (m.t === 'toestand') {
        // Versie-handshake: oude modules in een open tabblad mogen geen nieuwe servertoestand verwerken.
        if (this.versie !== null && m.versie != null && m.versie !== this.versie) return this.versieAfwijkend(m.versie);
        // Klok: het kleinste verschil telt (een bericht kan alleen te laat komen, nooit te vroeg).
        if (typeof m.servertijd === 'number' && Number.isFinite(m.servertijd)) {
          const v = m.servertijd - Date.now();
          this.verschil = this.toestand ? Math.max(this.verschil * 0.9 + v * 0.1, v) : v;
        }
        this.toestand = m;
      }
      this.emit(m.t, m);
    };
    ws.onclose = e => {
      if (this.ws !== ws) return;
      clearTimeout(this.verbindTimer); this.verbindTimer = null;
      this.stopHartslag();
      this.ws = null;
      if (this.gestopt) return;
      if (e.code === 4000) return this.eindig('elders');
      if (e.code === 4001) return this.eindig('vol');
      if (e.code === 4003) return this.eindig('vervangen');
      if (e.code === 4004) return this.eindig('inactief');
      if (e.code === 4005) return this.eindig('gesloten');
      if (e.code === 4006) return this.eindig('achtergrond');
      // Geweigerd of weggevallen vóór het openen (server even niet bereikbaar): gewoon opnieuw proberen. Zonder
      // login speel je als gast, dus een login is nooit nodig.
      this.opnieuw();
    };
    ws.onerror = () => { /* de browser brengt hierna altijd een close-event */ };
  }

  eindig(status) {
    this.gestopt = true;
    clearTimeout(this.timer); this.timer = null;
    clearTimeout(this.verbindTimer); this.verbindTimer = null;
    this.stopHartslag();
    this.zetStatus(status);
  }

  versieAfwijkend(serverVersie) {
    if (this.gestopt) return;
    this.gestopt = true;
    clearTimeout(this.timer); this.timer = null;
    clearTimeout(this.verbindTimer); this.verbindTimer = null;
    this.stopHartslag();
    const ws = this.ws; this.ws = null;
    this.zetStatus('versie');
    try { ws?.close(1000, 'versie'); } catch { /* al weg */ }
    this.emit('versie', { versie: serverVersie, eigen: this.versie });
  }

  opnieuw() {
    if (this.gestopt) return;
    this.zetStatus('weg');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.timer = null; this.verbind(); }, this.wachttijd);
    this.timer?.unref?.();
    this.wachttijd = Math.min(10000, this.wachttijd * 2);
  }

  startHartslag() {
    this.stopHartslag();
    if (this.hartslag <= 0) return;
    this.laatstOntvangen = Date.now(); this.laatstPing = 0;
    this.hartslagTimer = setInterval(() => {
      const ws = this.ws;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      const nu = Date.now();
      const verborgen = typeof document !== 'undefined' && document.hidden;
      if (!verborgen && nu - this.laatstOntvangen > this.dodeNa) {
        // Half-open verbinding (geen antwoord op ping, ook geen posities): oude socket loslaten en meteen opnieuw.
        this.ws = null;
        this.stopHartslag();
        try { ws.close(); } catch { /* al weg */ }
        this.opnieuw();
        return;
      }
      if (nu - this.laatstPing >= this.pingElke) {
        this.laatstPing = nu;
        try { ws.send(JSON.stringify({ t: 'ping' })); } catch { /* sluit-event volgt */ }
      }
    }, this.hartslag);
    this.hartslagTimer?.unref?.();
  }

  stopHartslag() {
    if (this.hartslagTimer) { clearInterval(this.hartslagTimer); this.hartslagTimer = null; }
  }

  /** Definitief stoppen (bijv. bij het verlaten van de pagina); er wordt niet meer opnieuw verbonden. */
  stop(code = 1000, reden = 'gestopt') {
    this.gestopt = true;
    clearTimeout(this.timer); this.timer = null;
    clearTimeout(this.verbindTimer); this.verbindTimer = null;
    this.stopHartslag();
    const ws = this.ws; this.ws = null;
    try { ws?.close(code, reden); } catch { /* al weg */ }
  }

  stuur(obj) {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    try { this.ws.send(JSON.stringify(obj)); return true; } catch { return false; }
  }
  // Achterstand (trage verbinding): dan een positie overslaan in plaats van op te stapelen.
  stuurBin(buf) {
    if (this.ws?.readyState !== WebSocket.OPEN || this.ws.bufferedAmount >= 16 * 1024) return false;
    try { this.ws.send(buf); return true; } catch { return false; }
  }
}
