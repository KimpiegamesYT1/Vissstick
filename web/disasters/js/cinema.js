// Cinema-modus voor toeschouwers (toets 0: uit → volgen → cinema): de camera volgt een speler als in een film.
//
// - Shots: een reeks camera-instellingen (baan om de speler, achtervolging, meelopen van opzij, laag vanaf de grond,
//   kraan van boven, statief op afstand met tele-zoom, inzoomen). Elk shot duurt een paar seconden; daarna een nieuw
//   shot (nooit twee keer hetzelfde achter elkaar), met een korte dip naar zwart als harde overgang.
// - Alles is gedempt: de camera-plek en het kijkpunt veren naar hun doel (exponentieel, per shot een eigen tempo), het
//   kijkpunt kijkt een stukje vooruit in de looprichting, en er zit een heel licht 'handheld' wiebeltje op.
// - De camera blijft uit de muren: van de speler naar de gewenste plek wordt een straal afgelopen; zit er een blok in de
//   weg, dan komt de camera vlak daarvoor (en verder in- of uitzoomen veert gewoon mee).
// - Beeld: zwarte balken boven en onder (breedbeeld), een dip naar zwart bij een harde wissel, en bij een nieuwe speler
//   een 'lower third' met zijn naam.
// Zuinig: per frame een paar vectoren en hooguit ±40 blokopzoekingen voor de straal.
//
//   const cin = new Cinema(document.body);
//   cin.aan(true|false);                      // balken in/uit
//   cin.update(dt, doel, camera, world)        // doel = { id, naam, x, y, z, yaw, pitch } (voeten), elke frame
//   cin.reset()                                // nieuw shot met een harde wissel (bijv. een andere speler gekozen)

import * as THREE from '/vendor/three/three.module.js';

const OOG = 1.5;   // kijkpunt: ongeveer de borst/nek van de speler

const CSS = `
.cin-balk { position: fixed; left: 0; right: 0; height: 9vh; background: #000; z-index: 30; pointer-events: none;
  transition: transform .9s cubic-bezier(.2,.7,.2,1); }
.cin-balk.boven { top: 0; transform: translateY(-100%); }
.cin-balk.onder { bottom: 0; transform: translateY(100%); }
.cin-aan .cin-balk { transform: none; }
.cin-zwart { position: fixed; inset: 0; background: #000; opacity: 0; z-index: 31; pointer-events: none; }
.cin-titel { position: fixed; left: 4vw; bottom: calc(9vh + 2.2em); z-index: 32; pointer-events: none; opacity: 0;
  transform: translateX(-1.5em); transition: opacity .6s, transform .8s cubic-bezier(.2,.7,.2,1);
  font: 600 1.05em system-ui, "Segoe UI", sans-serif; color: #fff; text-shadow: 0 2px 8px rgba(0,0,0,.7); }
.cin-titel.toon { opacity: 1; transform: none; }
.cin-titel small { display: block; font-size: .72em; letter-spacing: .25em; opacity: .75; text-transform: uppercase; }
.cin-titel b { display: block; font-size: 1.6em; font-weight: 800; border-left: .18em solid #ffd23f; padding-left: .45em; margin-top: .15em; }
`;

// Shots. afstand/hoogte in blokken t.o.v. de speler; hoek t.o.v. zijn kijkrichting (0 = achter hem, π = voor hem).
// tempo: hoe snel de camera naar zijn plek veert (hoger = strakker); fov in graden; duur [min, max] s.
const SHOTS = {
  baan:     { duur: [7, 10], fov: 62, tempo: 2.2, kijkTempo: 5 },   // langzaam rondjes om de speler
  achter:   { duur: [6, 9], fov: 70, tempo: 2.8, kijkTempo: 6 },    // achtervolging, iets boven en achter
  zij:      { duur: [6, 8], fov: 58, tempo: 2.5, kijkTempo: 5 },    // meelopen van opzij
  laag:     { duur: [5, 7], fov: 74, tempo: 3, kijkTempo: 6 },      // vanaf de grond, voor hem, omhoog kijken
  kraan:    { duur: [6, 9], fov: 55, tempo: 1.6, kijkTempo: 4 },    // hoog boven hem, zakt langzaam
  statief:  { duur: [5, 8], fov: 38, tempo: 0, kijkTempo: 3 },      // vaste plek op afstand, draait mee (tele)
  inzoomen: { duur: [5, 7], fov: 50, tempo: 2, kijkTempo: 5 },      // van ver naar dichtbij
};
const NAMEN = Object.keys(SHOTS);

export class Cinema {
  constructor(root = document.body) {
    if (!document.getElementById('cin-stijl')) {
      const s = document.createElement('style'); s.id = 'cin-stijl'; s.textContent = CSS; document.head.appendChild(s);
    }
    this.root = root;
    const el = (cls, html = '') => { const e = document.createElement('div'); e.className = cls; e.innerHTML = html; root.appendChild(e); return e; };
    el('cin-balk boven'); el('cin-balk onder');
    this.zwart = el('cin-zwart');
    this.titel = el('cin-titel');
    this.pos = new THREE.Vector3(); this.kijk = new THREE.Vector3();   // huidige camera-plek en kijkpunt (gedempt)
    this.wens = new THREE.Vector3(); this.wensKijk = new THREE.Vector3();
    this.tmp = new THREE.Vector3();
    this.vel = new THREE.Vector3(); this.vorig = null;   // snelheid van de speler (blokken/s, gedempt)
    this.shot = null; this.t = 0; this.duur = 0; this.dip = 0; this.fov = 60; this.geblokt = 1; this.afstand = 0; this.blokTijd = 0;
    this.vast = new THREE.Vector3();   // statief: de plek
    this.doelId = null;
    this.tijd = 0;
  }

  aan(aan) {
    this.root.classList.toggle('cin-aan', !!aan);
    if (!aan) { this.titel.classList.remove('toon'); this.zwart.style.opacity = 0; this.doelId = null; this.shot = null; }
  }

  reset() { this.shot = null; }

  // Nieuw shot: een ander dan het vorige; bij een harde wissel (snap) springt de camera meteen en dipt het beeld.
  // Een paar kandidaten proberen en de eerste met vrij zicht nemen (anders de beste): zo komt de camera niet tegen
  // de speler aan omdat er een muur tussen zit.
  kies(d, camera, world, snap) {
    const vorig = this.shot;
    let beste = null;
    for (let poging = 0; poging < 6; poging++) {
      let n;
      do n = NAMEN[Math.floor(Math.random() * NAMEN.length)]; while (n === vorig && NAMEN.length > 1);
      const keuze = { n, kant: Math.random() < 0.5 ? -1 : 1, hoek0: Math.random() * Math.PI * 2 };
      this.zetShot(d, world, keuze);
      keuze.vrij = this.geblokt;
      if (!beste || keuze.vrij > beste.vrij) beste = keuze;
      if (keuze.vrij > 0.8) break;
    }
    this.zetShot(d, world, beste);
    const S = SHOTS[this.shot];
    this.blokTijd = 0;
    if (snap) {
      this.pos.copy(this.wens); this.kijk.copy(this.wensKijk); this.fov = S.fov;
      this.dip = 1;   // beeld komt vanuit zwart op
    }
  }

  zetShot(d, world, { n, kant, hoek0 }) {
    const S = SHOTS[n];
    this.shot = n; this.t = 0; this.duur = S.duur[0] + Math.random() * (S.duur[1] - S.duur[0]);
    this.kant = kant;            // links of rechts om / langs
    this.hoek0 = hoek0;          // startpunt van de baan
    if (n === 'statief') {
      // Een plek 9-14 blokken weg, wat hoger, met vrij zicht (anders een paar keer opnieuw proberen).
      for (let k = 0; k < 8; k++) {
        const a = Math.random() * Math.PI * 2, r = 9 + Math.random() * 5;
        this.vast.set(d.x + Math.cos(a) * r, d.y + 2 + Math.random() * 4, d.z + Math.sin(a) * r);
        if (this.vrij(world, d, this.vast) > r * 0.85) break;
      }
    }
    this.doelPlek(d, world, 0);
  }

  // Hoe ver de straal van het kijkpunt van de speler naar p vrij is (blokken).
  vrij(world, d, p) {
    if (!world) return Infinity;
    const ox = d.x, oy = d.y + OOG, oz = d.z, dx = p.x - ox, dy = p.y - oy, dz = p.z - oz;
    const l = Math.hypot(dx, dy, dz), stap = 0.3, n = Math.ceil(l / stap);
    for (let i = 1; i <= n; i++) {
      const f = (i * stap) / l;
      if (world.occludesAt(Math.floor(ox + dx * f), Math.floor(oy + dy * f), Math.floor(oz + dz * f))) return Math.max(0, i * stap - 0.45);
    }
    return l;
  }

  // De gewenste camera-plek en het kijkpunt voor dit shot op tijd t.
  doelPlek(d, world, t) {
    const S = this.shot, fx = -Math.sin(d.yaw), fz = -Math.cos(d.yaw);   // kijkrichting van de speler
    const rx = -fz, rz = fx;                                               // rechts van hem
    const v = this.vel, lead = 0.45;
    const kx = d.x + v.x * lead, ky = d.y + OOG, kz = d.z + v.z * lead;   // kijkpunt: iets vooruit in de looprichting
    const w = this.wens, k = this.wensKijk, p = t / Math.max(1, this.duur);
    k.set(kx, ky, kz);
    if (S === 'baan') {
      const a = this.hoek0 + this.kant * t * 0.28, r = 6.5;
      w.set(d.x + Math.cos(a) * r, d.y + 2.6 + Math.sin(t * 0.4) * 0.6, d.z + Math.sin(a) * r);
    } else if (S === 'achter') {
      w.set(d.x - fx * 5 + rx * this.kant * 1.2, d.y + 2.4, d.z - fz * 5 + rz * this.kant * 1.2);
      k.set(kx + fx * 3, ky, kz + fz * 3);
    } else if (S === 'zij') {
      w.set(d.x + rx * this.kant * 5.5 + fx * 1.5, d.y + 1.6, d.z + rz * this.kant * 5.5 + fz * 1.5);
    } else if (S === 'laag') {
      w.set(d.x + fx * 4 + rx * this.kant * 1.5, d.y + 0.35, d.z + fz * 4 + rz * this.kant * 1.5);
      k.y = d.y + OOG + 0.3;
    } else if (S === 'kraan') {
      const h = 10 - 4 * p, a = this.hoek0 + this.kant * t * 0.12;
      w.set(d.x + Math.cos(a) * 5, d.y + h, d.z + Math.sin(a) * 5);
    } else if (S === 'statief') {
      w.copy(this.vast);
    } else {   // inzoomen: van 13 naar 3,5 blokken, vanaf schuin voor hem
      const r = 13 - 9.5 * Math.min(1, p * 1.15), a = Math.atan2(fz, fx) + this.kant * 0.6;
      w.set(d.x + Math.cos(a) * r, d.y + 1.4 + r * 0.18, d.z + Math.sin(a) * r);
    }
    // Uit de muren: niet verder dan de straal vrij is (statief: niet inkorten, wel bijhouden hoe vrij het zicht is).
    const l = Math.hypot(w.x - d.x, w.y - d.y - OOG, w.z - d.z), vrij = this.vrij(world, d, w);
    this.geblokt = l > 0 ? Math.min(1, vrij / l) : 1;
    this.afstand = l;
    if (S !== 'statief') {
      if (vrij < l) {
        const f = Math.max(0.15, vrij / l);
        w.set(d.x + (w.x - d.x) * f, d.y + OOG + (w.y - d.y - OOG) * f, d.z + (w.z - d.z) * f);
      }
    }
  }

  update(dt, d, camera, world) {
    this.tijd += dt;
    // Snelheid van de speler (voor het vooruitkijken), gedempt.
    if (this.vorig && dt > 0) {
      const a = 1 - Math.exp(-dt * 3);
      this.vel.x += ((d.x - this.vorig.x) / dt - this.vel.x) * a;
      this.vel.z += ((d.z - this.vorig.z) / dt - this.vel.z) * a;
      if (Math.hypot(this.vel.x, this.vel.z) > 15) this.vel.set(0, 0, 0);   // teleport: niet meenemen
    }
    this.vorig = { x: d.x, z: d.z };
    // Nieuwe speler: harde wissel en zijn naam in beeld.
    if (d.id !== this.doelId) {
      this.doelId = d.id; this.vel.set(0, 0, 0);
      this.titel.innerHTML = '';
      const s = document.createElement('small'); s.textContent = 'Je kijkt naar';
      const b = document.createElement('b'); b.textContent = d.naam || 'speler';
      this.titel.append(s, b);
      this.titel.classList.add('toon');
      clearTimeout(this.titelTimer);
      this.titelTimer = setTimeout(() => this.titel.classList.remove('toon'), 3500);
      this.kies(d, camera, world, true);
    } else if (!this.shot) this.kies(d, camera, world, true);
    // Shot voorbij: de helft van de keren een harde wissel (dip), anders een zachte overgang (de camera veert naar het nieuwe shot).
    this.t += dt;
    if (this.t > this.duur) this.kies(d, camera, world, Math.random() < 0.5);
    this.doelPlek(d, world, this.t);
    // Zit er lang een muur tussen (de camera zou tegen de speler aan komen), of is hij bij het statief te ver weg:
    // een nieuw shot met een harde wissel.
    this.blokTijd = this.geblokt < 0.5 || (this.shot === 'statief' && this.afstand > 20) ? this.blokTijd + dt : 0;
    if (this.blokTijd > 0.8 && this.t > 1.5) { this.kies(d, camera, world, true); this.doelPlek(d, world, this.t); }
    const S = SHOTS[this.shot];
    // Veren: de camera naar zijn plek (statief: staat al), het kijkpunt naar de speler.
    const a = S.tempo ? 1 - Math.exp(-dt * S.tempo) : 1, b = 1 - Math.exp(-dt * S.kijkTempo);
    this.pos.lerp(this.wens, a);
    this.kijk.lerp(this.wensKijk, b);
    // Nooit in een blok: zit de gedempte plek erin, dan meteen naar de vrije plek.
    if (world?.occludesAt(Math.floor(this.pos.x), Math.floor(this.pos.y), Math.floor(this.pos.z))) this.pos.copy(this.wens);
    // Licht wiebelen, als een camera uit de hand (heel klein, langzaam).
    const tt = this.tijd;
    camera.position.set(this.pos.x + Math.sin(tt * 0.9) * 0.04, this.pos.y + Math.sin(tt * 1.3 + 1) * 0.03, this.pos.z + Math.cos(tt * 0.7) * 0.04);
    camera.lookAt(this.kijk);
    // Een heel klein beetje kantelen (dutch angle) bij de lage en de baan-shots.
    if (this.shot === 'laag' || this.shot === 'baan') camera.rotateZ(Math.sin(tt * 0.35) * 0.03 * this.kant);
    // FOV veert mee.
    const fov = this.fov + (S.fov - this.fov) * (1 - Math.exp(-dt * 1.5));
    this.fov = fov;
    let fovVuil = false;
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); fovVuil = true; }
    // Dip naar zwart wegfaden.
    if (this.dip > 0) { this.dip = Math.max(0, this.dip - dt * 2.2); this.zwart.style.opacity = this.dip.toFixed(3); }
    return fovVuil;
  }
}
