// Verbinding met de Disasters-server (WebSocket /disasters/ws, zie modules/disasters/server.js en plan-multiplayer.md).
//
// const net = new Verbinding();  net.on('toestand', t => …);  net.stuur({ t: 'stem', map: 'complex' });
// - Verbindt opnieuw na wegvallen (1, 2, 4 … tot 10 s), behalve bij 'elders' (4000: tweede tabblad), 'vol' (4001),
//   'vervangen' (4003: een ingelogde speler kreeg voorrang), 'inactief' (4004: te lang niets gedaan als gast) of
//   'gesloten' (4005: Disasters is nog niet open).
// - Klok: net.servertijd() ≈ de tijd op de server (ms), voor aftellen tot toestand.eindigt.
// - Zonder login speel je als gast (geen punten); de server maakt dan automatisch een gastspeler aan. De pagina hoeft
//   dus nooit om een login te vragen.
// - ?gast of ?gast=Naam in de pagina-URL: verbinden als gast met een eigen naam (ook naast je eigen account).
// - Binair: net.on('posities', arrayBuffer) voor de posities van anderen, net.on('blokken', arrayBuffer) voor de
//   blokken die rampen op de server veranderen; net.stuurBin(arrayBuffer) voor je eigen
//   (formaat: modules/disasters/lobby.js en js/spelers.js).

export class Verbinding {
  constructor(url = Verbinding.standaardUrl()) {
    this.url = url;
    this.status = 'verbinden';   // verbinden | open | weg | elders | vol | vervangen | inactief | gesloten
    this.toestand = null;
    this.verschil = 0;           // servertijd - lokale tijd (ms)
    this.luisteraars = new Map();
    this.wachttijd = 1000;
    this.ooitOpen = false;       // al eens verbonden: bij het opnieuw verbinden blijft 'weg' staan (geen knippertje)
    this.verbind();
  }

  static standaardUrl() {
    const p = new URLSearchParams(location.search);
    const gast = p.has('gast') ? `?gast=${encodeURIComponent(p.get('gast') || '')}` : '';
    return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/disasters/ws${gast}`;
  }

  on(type, fn) { (this.luisteraars.get(type) || this.luisteraars.set(type, []).get(type)).push(fn); return this; }
  emit(type, v) { for (const fn of this.luisteraars.get(type) || []) fn(v); }
  zetStatus(s) { if (this.status !== s) { this.status = s; this.emit('status', s); } }
  servertijd() { return Date.now() + this.verschil; }
  // Seconden tot het einde van de huidige fase (0 als er geen timer is).
  // Seconden op de klok. Met tempo 2 (iedereen heeft gestemd) loopt de klok 2× zo snel: echte rest × tempo.
  resterend() { const e = this.toestand?.eindigt; return e ? Math.max(0, (e - this.servertijd()) / 1000) * (this.toestand.tempo || 1) : 0; }

  verbind() {
    // Bij een herverbinding 'weg' laten staan (met de melding en de spinner); alleen de eerste keer 'verbinden'.
    if (!this.ooitOpen) this.zetStatus('verbinden');
    const ws = this.ws = new WebSocket(this.url);
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => { this.ooitOpen = true; this.wachttijd = 1000; this.zetStatus('open'); };
    ws.onmessage = e => {
      // Binair: eerste byte 1 = posities, 2/3 = blokwijzigingen van de rampen (js/blokwereld.js).
      if (typeof e.data !== 'string') return this.emit(new Uint8Array(e.data, 0, 1)[0] === 1 ? 'posities' : 'blokken', e.data);
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'toestand') {
        // Klok: het kleinste verschil telt (een bericht kan alleen te laat komen, nooit te vroeg).
        const v = m.servertijd - Date.now();
        this.verschil = this.toestand ? Math.max(this.verschil * 0.9 + v * 0.1, v) : v;
        this.toestand = m;
      }
      this.emit(m.t, m);
    };
    ws.onclose = e => {
      if (e.code === 4000) return this.zetStatus('elders');
      if (e.code === 4001) return this.zetStatus('vol');
      if (e.code === 4003) return this.zetStatus('vervangen');
      if (e.code === 4004) return this.zetStatus('inactief');
      if (e.code === 4005) return this.zetStatus('gesloten');
      // Geweigerd of weggevallen vóór het openen (server even niet bereikbaar): gewoon opnieuw proberen. Zonder
      // login speel je als gast, dus een login is nooit nodig.
      this.opnieuw();
    };
  }

  opnieuw() {
    this.zetStatus('weg');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.verbind(), this.wachttijd);
    this.wachttijd = Math.min(10000, this.wachttijd * 2);
  }

  stuur(obj) { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(obj)); }
  // Achterstand (trage verbinding): dan een positie overslaan in plaats van op te stapelen.
  stuurBin(buf) { if (this.ws?.readyState === WebSocket.OPEN && this.ws.bufferedAmount < 16 * 1024) this.ws.send(buf); }
}
