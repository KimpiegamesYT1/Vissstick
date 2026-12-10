// Verbinding met de Disasters-server (WebSocket /disasters/ws, zie modules/disasters/server.js en plan-multiplayer.md).
//
// const net = new Verbinding();  net.on('toestand', t => …);  net.stuur({ t: 'stem', map: 'complex' });
// - Verbindt opnieuw na wegvallen (1, 2, 4 … tot 10 s), behalve bij 'elders' (4000: tweede tabblad) of 'vol' (4001).
// - Klok: net.servertijd() ≈ de tijd op de server (ms), voor aftellen tot toestand.eindigt.
// - Geen login (401): status 'login'; de pagina laat dan zien hoe je inlogt.
// - ?gast of ?gast=Naam in de pagina-URL: verbinden als gast (zonder inloggen, geen punten), om multiplayer te testen.
// - Binair: net.on('posities', arrayBuffer) voor de posities van anderen, net.on('blokken', arrayBuffer) voor de
//   blokken die rampen op de server veranderen; net.stuurBin(arrayBuffer) voor je eigen
//   (formaat: modules/disasters/lobby.js en js/spelers.js).
// Stap 1 heeft alleen een klein testpaneel (Testpaneel hieronder); de echte menu's komen in stap 2.

export class Verbinding {
  constructor(url = Verbinding.standaardUrl()) {
    this.url = url;
    this.status = 'verbinden';   // verbinden | open | weg | login | elders | vol
    this.toestand = null;
    this.verschil = 0;           // servertijd - lokale tijd (ms)
    this.luisteraars = new Map();
    this.wachttijd = 1000;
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
  resterend() { const e = this.toestand?.eindigt; return e ? Math.max(0, (e - this.servertijd()) / 1000) : 0; }

  verbind() {
    this.zetStatus('verbinden');
    const ws = this.ws = new WebSocket(this.url);
    ws.binaryType = 'arraybuffer';
    let geopend = false;
    ws.onopen = () => { geopend = true; this.wachttijd = 1000; this.zetStatus('open'); };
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
      // Geweigerd vóór het openen: bijna altijd geen login (de browser geeft de 401 niet door).
      if (!geopend) return this.inlogCheck();
      this.opnieuw();
    };
  }

  async inlogCheck() {
    try {
      const r = await fetch('/api/me', { credentials: 'same-origin' });
      const j = r.ok ? await r.json() : null;
      if (!j?.user) return this.zetStatus('login');
    } catch { /* server weg: gewoon opnieuw proberen */ }
    this.opnieuw();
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

// Klein testpaneel (stap 1): fase, aftellen, spelers, en voor de beheerder knoppen om het verloop te sturen.
// Tijdelijk; het echte testmenu komt als tabblad in het rampenmenu (stap 5).
export class Testpaneel {
  constructor(net) {
    this.net = net;
    const el = this.el = document.createElement('div');
    el.id = 'net-paneel';
    el.style.cssText = 'position:fixed;left:8px;top:8px;z-index:50;background:rgba(0,0,0,.72);color:#fff;font:12px/1.45 ui-monospace,monospace;' +
      'padding:8px 10px;border-radius:6px;max-width:320px;pointer-events:auto;user-select:none';
    document.body.appendChild(el);
    el.addEventListener('click', e => this.klik(e));
    el.addEventListener('mousedown', e => e.stopPropagation());
    net.on('status', () => this.teken()).on('toestand', () => this.teken());
    net.on('dood', m => this.regel(`☠ ${m.naam}: ${m.oorzaak}`));
    net.on('uitslag', m => this.regel(`Uitslag: ${m.overlevers.map(o => o.naam + (o.punten ? ` +${o.punten}` : '')).join(', ') || 'niemand'} overleefde`));
    net.on('fout', m => this.regel(`Fout: ${m.tekst}`));
    this.log = [];
    setInterval(() => this.teken(), 250);
    this.teken();
  }

  regel(t) { this.log.push(t); if (this.log.length > 4) this.log.shift(); this.teken(); }

  klik(e) {
    const b = e.target.closest('button');
    if (!b) return;
    e.stopPropagation();
    const [soort, waarde] = b.dataset.a.split(':');
    if (soort === 'stem') this.net.stuur({ t: 'stem', map: waarde });
    else if (soort === 'geladen') this.net.stuur({ t: 'geladen', map: this.net.toestand?.map?.id });
    else if (soort === 'dood') this.net.stuur({ t: 'dood', oorzaak: 'test' });
    else if (soort === 'punten') this.net.stuur({ t: 'admin', actie: 'punten', aan: waarde === 'aan' });
    else if (soort === 'golven') this.net.stuur({ t: 'admin', actie: 'golven', aan: waarde === 'aan' });
    else if (soort === 'bot+') this.net.stuur({ t: 'admin', actie: 'bot+', aantal: Number(waarde) });
    else this.net.stuur({ t: 'admin', actie: soort });
  }

  teken() {
    const n = this.net, t = n.toestand;
    const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const knop = (a, tekst) => `<button data-a="${a}" style="margin:2px 2px 0 0;font:inherit;padding:1px 6px">${tekst}</button>`;
    let h = `<b>Online</b>: ${n.status === 'login' ? 'niet ingelogd (log in via de casino-site)' : n.status === 'elders' ? 'elders geopend' : n.status}`;
    if (t && n.status === 'open') {
      const jij = t.spelers.find(s => s.id === t.jij);
      h += `<br>Fase: <b>${t.fase}</b>${t.eindigt ? ` · ${n.resterend().toFixed(0)} s` : ''} · ronde ${t.ronde}`;
      if (t.map) h += ` · map ${esc(t.map.naam)}`;
      h += `<br>Punten: ${t.puntenAan ? 'aan' : 'uit'}${t.puntenRonde ? ' (deze ronde)' : ''}`;
      h += `<br>Jij: ${jij ? `${jij.rol}${jij.levend ? ', levend' : ''}${jij.geladen ? ', geladen' : ''}` : '?'}`;
      h += `<br>Spelers (${t.spelers.length}): ${t.spelers.map(s => `${esc(s.naam)}${s.levend ? '' : s.rol === 'toeschouwer' ? ' 👁' : ''}${s.verbonden ? '' : ' (weg)'}`).join(', ')}`;
      if (t.fase === 'stemmen') h += '<br>' + t.maps.map(m => knop(`stem:${m.id}`, `${esc(m.naam)} (${m.stemmen})${jij?.stem === m.id ? ' ✓' : ''}`)).join('');
      if (t.fase === 'laden' || (t.fase === 'verspreiden' && !jij?.geladen)) h += '<br>' + knop('geladen', 'Ik ben geladen');
      if (t.fase === 'spel' && jij?.levend) h += '<br>' + knop('dood', 'Dood gaan (test)');
      if (t.admin) {
        h += '<br><b>Beheer</b><br>' + knop('volgende', 'Volgende fase') + knop('bot+:1', '+1 bot') + knop('bot+:5', '+5 bots') + knop('bot-', 'Bots weg') +
          knop(`punten:${t.puntenAan ? 'uit' : 'aan'}`, `Punten ${t.puntenAan ? 'uit' : 'aan'}`) +
          knop(`golven:${t.golvenAan ? 'uit' : 'aan'}`, `Golven ${t.golvenAan ? 'uit' : 'aan'}`) +
          (t.fase === 'spel' && t.golf && t.golf.nr < t.golf.van ? knop('golf', 'Volgende golf') : '');
        if (t.golf) h += `<br>Golf ${t.golf.nr}/${t.golf.van}`;
      }
    }
    if (this.log.length) h += '<br>' + this.log.map(esc).join('<br>');
    if (h !== this.vorige) { this.vorige = h; this.el.innerHTML = h; }
  }
}
