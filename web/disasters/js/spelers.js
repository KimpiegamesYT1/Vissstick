// Andere spelers in multiplayer (plan-multiplayer.md, stap 3): posities ontvangen, vloeiend tekenen, naamkaartjes.
//
//   const andere = new AndereSpelers({ scene, wezens });
//   andere.lijst(toestand);            // wie er is (nr, naam, profielfoto), na elke toestand van de server
//   andere.ontvang(arrayBuffer);       // binaire posities van de server (zie modules/disasters/lobby.js)
//   andere.update(dt, servertijd);     // elk frame, vóór wezens.update
//   andere.positie(id)                 // { x, y, z, yaw, pitch } of null (teleporteren als toeschouwer)
//   andere.binnen = id | null          // toeschouwer volgt deze speler in first person: zijn lijf, kop en kaartje niet tekenen
//   maakPositie(x, y, z, yaw, pitch, vlag)  // het bericht dat de browser zelf ±20× per seconde stuurt
//
// Beeld: het lijf (armen en benen die lopen) is soort 'speler' in js/wezens.js (één InstancedMesh voor iedereen). De kop
// is per speler een eigen box: voorop de Discord-profielfoto als 32 x 32 pixels, en hij kijkt omhoog/omlaag (pitch).
// Op de kop zit zijn skin uit de shop als 3D-hoofddeksel (js/hoofddeksels.js).
// Toeschouwers (vlag 8) zijn alleen een doorzichtige zwevende kop, zoals in Minecraft; de server stuurt ze alleen naar
// andere toeschouwers. Naamkaartjes zijn door muren heen te zien, behalve als die speler sluipt.
// Elke speler wordt VERTRAGING ms in het verleden getekend, tussen twee ontvangen posities in.

import * as THREE from '/vendor/three/three.module.js';
import { SPELER } from './soorten/speler.js';
import { maakHoofddeksel, toonHoofddeksel, beweegHoofddeksel, ruimHoofddekselsOp } from './hoofddeksels.js';

// Compact positieformaat (zie modules/disasters/lobby.js): 11 bytes per speler i.p.v. 18.
// u8 1 · u8 vlaggen · i16 x · i16 y · i16 z (1/64 blok) · i16 yaw · i8 pitch (±127 = ±π/2).
export const POS = { type: 1, bytes: 11, kop: 10, schaal: 64, verschil: 5, stil: 0x80, delta: 0x40 };
export const VLAG = { sluip: 1, sprint: 2, grond: 4, toeschouwer: 8 };
const VERTRAGING = 100;     // ms achter de server tekenen: dan liggen er bijna altijd twee posities om tussen te zitten
const VERTRAGING_MAX = 250; // ms: bij een haperende verbinding (zie pasVertragingAan)
const OUD = 1500;           // ms zonder nieuwe positie: niet meer tekenen (weg, of in een andere fase)
const NEK = 1.5, NEK_SLUIP = 1.2, OOG = 1.62;
const KAARTJE_VER = 64;     // blokken: verder weg geen naamkaartje (zoals Minecraft)
// Op afstand groeit het kaartje mee, zodat de naam leesbaar blijft (15 dec 2026): tot KAARTJE_VAST blokken de echte
// grootte, daarna evenredig met de afstand (dus even groot op het scherm), hooguit KAARTJE_GROEI keer zo groot.
const KAARTJE_HOOGTE = 0.3, KAARTJE_VAST = 10, KAARTJE_GROEI = 4;
const MAX = 32;
// Toeschouwer: de speler die je met 1-9 koos (gemarkeerd) krijgt een gele omlijning om zijn lijf en kop, en door muren
// heen een doorzichtig silhouet (wezens.markeer voor het lijf, hier voor de kop). 15 dec 2026.
const MARK = { kleur: 0xffd23f, dik: 0.045, xray: 0.35 };

const YAW_S = 32767 / Math.PI, PITCH_S = 127;
const hoekIn = a => Math.atan2(Math.sin(a), Math.cos(a));   // naar [-π, π]
const klim = (v, max) => Number.isFinite(v) ? Math.max(-max, Math.min(max, Math.round(v))) : 0;

export function maakPositie(x, y, z, yaw, pitch, vlag = 0) {
  const b = new ArrayBuffer(POS.bytes), v = new DataView(b);
  v.setUint8(0, POS.type); v.setUint8(1, vlag & 7);
  v.setInt16(2, klim(x * POS.schaal, 32767), true);
  v.setInt16(4, klim(y * POS.schaal, 32767), true);
  v.setInt16(6, klim(z * POS.schaal, 32767), true);
  v.setInt16(8, klim(hoekIn(yaw) * YAW_S, 32767), true);
  v.setInt8(10, klim(Math.max(-1.5707, Math.min(1.5707, pitch)) / (Math.PI / 2) * PITCH_S, PITCH_S));
  return b;
}

// ---------- Kop: gedeelde texturen + gezicht per speler ----------

const HUID = '#d6a680', HAAR = '#4a3426', HAAR2 = '#3a281d';
// Het hoofd is 0,5 blok; 32 x 32 houdt de profielfoto herkenbaar zonder dat de blokkige huidlook verdwijnt
// (de tekening hieronder blijft op een 8 x 8-rooster staan, elk blokje wordt 4 x 4 pixels).
const KOP_N = 32;
function tex(cv) {
  const t = new THREE.CanvasTexture(cv);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function doek(teken, n = KOP_N) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = n;
  teken(cv.getContext('2d'), n);
  return cv;
}
let kopTex = null;
function kopTexturen() {
  if (kopTex) return kopTex;
  // De huidige kop is 8 x 8 "Minecraft-pixels"; die tekenen we op KOP_N x KOP_N.
  const s = KOP_N / 8;
  const haarRuis = (g, y0 = 0, y1 = 8) => {
    for (let y = y0; y < y1; y++) for (let x = 0; x < 8; x++) {
      g.fillStyle = (x * 7 + y * 13) % 5 ? HAAR : HAAR2;
      g.fillRect(x * s, y * s, s, s);
    }
  };
  const vlak = (g, x, y, w, h, kleur) => { g.fillStyle = kleur; g.fillRect(x * s, y * s, w * s, h * s); };
  kopTex = {
    boven: tex(doek((g) => haarRuis(g))),
    achter: tex(doek((g) => { haarRuis(g, 0, 6); vlak(g, 0, 6, 8, 2, HUID); })),
    zij: tex(doek((g) => { vlak(g, 0, 0, 8, 8, HUID); haarRuis(g, 0, 2); vlak(g, 6, 2, 2, 2, HAAR); })),
    onder: tex(doek((g) => vlak(g, 0, 0, 8, 8, HUID))),
  };
  return kopTex;
}
// Standaardgezicht (geen of geen bruikbare profielfoto), op hetzelfde 8 x 8-rooster.
function standaardGezicht() {
  return doek((g) => {
    const s = KOP_N / 8;
    const vlak = (x, y, w, h, kleur) => { g.fillStyle = kleur; g.fillRect(x * s, y * s, w * s, h * s); };
    vlak(0, 0, 8, 8, HUID);
    vlak(0, 0, 8, 2, HAAR); vlak(0, 2, 1, 1, HAAR); vlak(7, 2, 1, 1, HAAR);
    vlak(1, 4, 2, 1, '#fff'); vlak(5, 4, 2, 1, '#fff');
    vlak(2, 4, 1, 1, '#3b3f8f'); vlak(5, 4, 1, 1, '#3b3f8f');
    vlak(3, 5, 2, 1, '#9a6a50');
    vlak(2, 6, 4, 1, '#7a4434');
  });
}
const AVATAR_OK = /^https:\/\/cdn\.discordapp\.com\//i;   // de enige andere bron die de CSP toestaat (img-src)

function maakKaartje(naam) {
  const cv = document.createElement('canvas'), g = cv.getContext('2d');
  // Scherp en duidelijk (15 dec 2026): dubbele resolutie, vet, donkerdere achtergrond en een zwarte rand om de letters.
  const font = '700 60px system-ui, "Segoe UI", sans-serif';
  g.font = font;
  const w = Math.ceil(g.measureText(naam).width) + 40, h = 84;
  cv.width = w; cv.height = h;
  g.font = font;
  g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, 0, w, h);
  g.textBaseline = 'middle'; g.textAlign = 'center'; g.lineJoin = 'round';
  g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,.85)'; g.strokeText(naam, w / 2, h / 2 + 2);
  g.fillStyle = '#fff'; g.fillText(naam, w / 2, h / 2 + 2);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  const mat = new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false, fog: false });
  const sp = new THREE.Sprite(mat);
  sp.userData.breed = w / h;
  sp.scale.set(KAARTJE_HOOGTE * w / h, KAARTJE_HOOGTE, 1);
  sp.renderOrder = 20;
  sp.userData.noAO = true;
  return sp;
}

// ---------- Andere spelers ----------

export class AndereSpelers {
  constructor({ scene, wezens }) {
    this.wezens = wezens;
    // Spelers WEL in de diepte voor GTAO (schaduw in hoeken): sloeg je ze over, dan rekende GTAO de schaduw van de muur
    // erachter uit en tekende die over de speler heen, zodat hij doorzichtig leek. (wezens.js doet dit nu voor alle
    // soorten, dus deze regel is vooral een vangnet.)
    wezens.meshes[SPELER].userData.noAO = false;
    this.groep = new THREE.Group();
    scene.add(this.groep);
    this.spelers = new Map();   // nr -> speler (zie maak)
    this.jijNr = 0;
    this.onzichtbaar = null;   // (id) => bool, gezet door de pagina: levende spelers zien hem niet (items.md), toeschouwers wel
    this.vertraging = VERTRAGING; this.piek = 0; this.nieuwste = NaN;   // zie pasVertragingAan
    // (id) => bool: draagt deze speler zichtbaar een helm (js/items/)? Dan geen skin-hoofddeksel eroverheen.
    this.helm = null;
    this.tijd = 0;   // s, voor het zwevende aureool
    this.kopGeo = new THREE.BoxGeometry(0.5, 0.5, 0.5);
    this.kopGeo.translate(0, 0.25, 0);   // draaipunt = de nek
    this.gemarkeerd = null;   // spelerId met omlijning (de pagina zet dit: toeschouwer en met 1-9 gekozen)
    // Omlijning van de kop: een iets grotere kop met alleen de achterkanten (rand), en de kop zelf door muren heen.
    const randGeo = new THREE.BoxGeometry(0.5 + 2 * MARK.dik, 0.5 + 2 * MARK.dik, 0.5 + 2 * MARK.dik);
    randGeo.translate(0, 0.25, 0);
    const rand = new THREE.Mesh(randGeo, new THREE.MeshBasicMaterial({ color: MARK.kleur, side: THREE.BackSide, depthWrite: false, fog: false }));
    const xray = new THREE.Mesh(this.kopGeo, new THREE.MeshBasicMaterial({ color: MARK.kleur, transparent: true, opacity: MARK.xray,
      depthWrite: false, depthFunc: THREE.GreaterDepth, fog: false }));
    xray.renderOrder = 17;
    rand.userData.noAO = xray.userData.noAO = true;
    this.kopMark = new THREE.Group();
    this.kopMark.add(rand, xray);
    this.kopMark.visible = false;
    this.groep.add(this.kopMark);
    const f = () => new Float32Array(MAX);
    this.kudde = { n: 0, soort: new Uint8Array(MAX).fill(SPELER), x: f(), y: f(), z: f(), px: f(), py: f(), pz: f(), hoek: f(), schaal: f().fill(1), fase: f(), tempo: f() };
    this.tmp = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, vlag: 0, snel: 0 };
  }

  // Wie er is: uit toestand.spelers (met nr). Nieuwe spelers krijgen een kop en kaartje, vertrokken spelers gaan weg.
  lijst(t) {
    if (!t || !Array.isArray(t.spelers)) return;
    const jij = t.spelers.find(s => s.id === t.jij);
    this.jijNr = jij?.nr || 0;
    // Levend: toeschouwers meteen niet meer tekenen (de server stuurt ze niet meer, maar er liggen nog posities).
    this.jijLevend = !!jij?.levend;
    const nu = new Set();
    for (const s of t.spelers) {
      if (!s.nr || s.nr === this.jijNr) continue;
      nu.add(s.nr);
      const oud = this.spelers.get(s.nr);
      // Een andere skin wisselt alleen het hoofddeksel: de speler opnieuw maken zou zijn posities kwijtraken.
      if (oud && oud.id === s.id && oud.naam === s.naam && oud.avatar === s.avatar) { oud.levend = s.levend; this.zetSkin(oud, s.skin); continue; }
      if (oud) this.verwijder(s.nr);
      const sp = this.maak(s);
      sp.levend = s.levend;
      this.zetSkin(sp, s.skin);
      this.spelers.set(s.nr, sp);
    }
    for (const nr of [...this.spelers.keys()]) if (!nu.has(nr)) this.verwijder(nr);
  }

  maak(s) {
    const k = kopTexturen();
    const lambert = map => new THREE.MeshLambertMaterial({ map });
    const gezicht = tex(standaardGezicht());
    // Volgorde van BoxGeometry: +x, -x, +y, -y, +z, -z. De kop kijkt naar -z (zoals de camera), dus het gezicht is -z.
    const mats = [lambert(k.zij), lambert(k.zij), lambert(k.boven), lambert(k.onder), lambert(k.achter), lambert(gezicht)];
    const kop = new THREE.Mesh(this.kopGeo, mats);
    kop.rotation.order = 'YXZ';
    kop.visible = false;
    const kaartje = maakKaartje(s.naam);
    kaartje.visible = false;
    this.groep.add(kop, kaartje);
    const sp = { id: s.id, naam: s.naam, avatar: s.avatar, kop, mats, gezicht, kaartje, monsters: [], fase: s.nr * 1.7, geest: false, zicht: null,
      skin: null, hoed: null };
    // Profielfoto als gezicht, op KOP_N x KOP_N (32 x 32): meer detail dan de oude 16 x 16, nog steeds blokkig.
    if (s.avatar && AVATAR_OK.test(s.avatar)) {
      const im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = () => {
        if (this.spelers.get(s.nr) !== sp) return;
        const cv = doek(g => { g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, KOP_N, KOP_N); }, KOP_N);
        const nieuw = tex(cv);
        sp.gezicht.dispose();
        sp.gezicht = nieuw; mats[5].map = nieuw; mats[5].needsUpdate = true;
      };
      im.src = s.avatar;
    }
    return sp;
  }

  // Het skin-hoofddeksel (js/hoofddeksels.js) is een kind van de kop: draait, verdwijnt en gaat weg met de kop.
  // Geometrie en materialen zijn gedeeld, dus hier valt niets vrij te geven. Onbekende of geen skin: niets.
  zetSkin(sp, skin) {
    skin = skin || null;
    if (skin === sp.skin) return;
    sp.skin = skin;
    sp.hoed?.removeFromParent();
    sp.hoed = maakHoofddeksel(skin);
    if (sp.hoed) sp.kop.add(sp.hoed);
  }

  verwijder(nr) {
    const sp = this.spelers.get(nr);
    if (!sp) return;
    sp.kop.removeFromParent(); sp.kaartje.removeFromParent();
    for (const m of sp.mats) m.dispose();
    sp.gezicht.dispose();
    sp.kaartje.material.map.dispose(); sp.kaartje.material.dispose();
    this.spelers.delete(nr);
  }

  // Binaire posities van de server.
  ontvang(buf) {
    if (!(buf instanceof ArrayBuffer) || buf.byteLength < POS.kop) return;
    const v = new DataView(buf);
    const soort = v.getUint8(0);
    if (soort !== POS.type && soort !== POS.verschil) return;
    const n = v.getUint8(1), tijd = v.getFloat64(2, true);
    if (!Number.isFinite(tijd)) return;
    if (!(tijd <= this.nieuwste)) this.nieuwste = tijd;
    // Volledig (type 1) of verschillen (type 5, zie modules/disasters/lobby.js): per speler 2, 8 of 11 bytes.
    for (let i = 0, o = POS.kop; i < n; i++) {
      if (o + 2 > buf.byteLength) return;
      const sp = this.spelers.get(v.getUint8(o)), vlag = v.getUint8(o + 1);
      const stil = soort === POS.verschil && !!(vlag & POS.stil), delta = soort === POS.verschil && !!(vlag & POS.delta);
      const lengte = stil ? 2 : delta ? 8 : POS.bytes;
      if (o + lengte > buf.byteLength) return;
      const begin = o;
      o += lengte;
      if (!sp) continue;
      const m = sp.monsters, vorig = m[m.length - 1];
      // Een verschil zonder beginpunt (net binnen): wachten op het volgende volledige bericht.
      if ((stil || delta) && !vorig) continue;
      if (vorig && vorig.t >= tijd) continue;
      let { x, y, z, yaw, pitch } = vorig || {};
      if (delta) { x += v.getInt8(begin + 2) / POS.schaal; y += v.getInt8(begin + 3) / POS.schaal; z += v.getInt8(begin + 4) / POS.schaal; }
      else if (!stil) { x = v.getInt16(begin + 2, true) / POS.schaal; y = v.getInt16(begin + 4, true) / POS.schaal; z = v.getInt16(begin + 6, true) / POS.schaal; }
      if (!stil) {
        const h = begin + (delta ? 5 : 8);
        yaw = v.getInt16(h, true) / YAW_S; pitch = v.getInt8(h + 2) * (Math.PI / 2) / PITCH_S;
      }
      m.push({ t: tijd, vlag: vlag & 15, x, y, z, yaw, pitch });
      if (m.length > 30) m.splice(0, m.length - 30);
    }
  }

  // Hoe ver in het verleden we tekenen: groeit mee als berichten onregelmatig binnenkomen (haperende verbinding),
  // en zakt langzaam terug. Zo staan andere spelers niet telkens even stil.
  pasVertragingAan(dt, servertijd) {
    const leeftijd = servertijd - this.nieuwste;   // zo oud is het nieuwste bericht
    this.piek = Math.max(this.piek - dt * 20, leeftijd > 0 && leeftijd < 400 ? leeftijd : 0);
    const doel = Math.min(VERTRAGING_MAX, Math.max(VERTRAGING, this.piek + 10));
    this.vertraging += Math.max(-dt * 20, Math.min(dt * 200, doel - this.vertraging));
  }

  // Nieuwe wereld of nieuwe ronde: oude posities vergeten (anders glijdt iemand van de oude plek naar het spawnpunt).
  leeg() { for (const sp of this.spelers.values()) { sp.monsters.length = 0; sp.zicht = null; } }

  // Stand van sp op servertijd t (tussen twee posities in), in this.tmp. false als er niets (recents) is.
  stand(sp, t, nu) {
    const m = sp.monsters;
    if (!m.length || nu - m[m.length - 1].t > OUD) return false;
    let a = m[0], b = m[0];
    if (t >= m[m.length - 1].t) a = b = m[m.length - 1];
    else if (t > m[0].t) for (let i = 1; i < m.length; i++) if (m[i].t >= t) { a = m[i - 1]; b = m[i]; break; }
    const f = b.t > a.t ? (t - a.t) / (b.t - a.t) : 1;
    const o = this.tmp;
    o.x = a.x + (b.x - a.x) * f; o.y = a.y + (b.y - a.y) * f; o.z = a.z + (b.z - a.z) * f;
    o.yaw = a.yaw + hoekIn(b.yaw - a.yaw) * f;
    o.pitch = a.pitch + (b.pitch - a.pitch) * f;
    o.vlag = f < 0.5 ? a.vlag : b.vlag;
    // Loopsnelheid (blokken/s over de grond) voor de beenanimatie.
    const dt = (b.t - a.t) / 1000;
    o.snel = dt > 0 ? Math.hypot(b.x - a.x, b.z - a.z) / dt : 0;
    return true;
  }

  update(dt, servertijd, camera) {
    this.pasVertragingAan(dt, servertijd);
    this.tijd += dt;
    const t = servertijd - this.vertraging, k = this.kudde, o = this.tmp;
    let n = 0, markN = -1, kopMark = false;
    for (const sp of this.spelers.values()) {
      if ((this.jijLevend && !sp.levend) || !this.stand(sp, t, servertijd)) { sp.kop.visible = sp.kaartje.visible = false; sp.zicht = null; continue; }
      const geest = !!(o.vlag & VLAG.toeschouwer), sluip = !!(o.vlag & VLAG.sluip);
      sp.zicht = { x: o.x, y: o.y, z: o.z, yaw: o.yaw, pitch: o.pitch, geest, sluip, grond: !!(o.vlag & VLAG.grond), sprint: !!(o.vlag & VLAG.sprint) };
      // Een toeschouwer kijkt door de ogen van deze speler: dan zie je zijn eigen model niet.
      if (this.binnen !== null && this.binnen !== undefined && sp.id === this.binnen) { sp.kop.visible = sp.kaartje.visible = false; continue; }
      if (this.jijLevend && this.onzichtbaar?.(sp.id)) { sp.kop.visible = sp.kaartje.visible = false; continue; }
      const mark = !this.jijLevend && !geest && sp.id === this.gemarkeerd;
      if (geest !== sp.geest) {
        sp.geest = geest;
        sp.kop.userData.noAO = geest;   // een doorzichtige kop niet in de diepte voor GTAO
        for (const m of sp.mats) { m.transparent = geest; m.opacity = geest ? 0.45 : 1; m.depthWrite = !geest; m.needsUpdate = true; }
      }
      // Lijf (niet voor toeschouwers): via wezens.js. Hoek: kijkrichting (-sin yaw, -cos yaw) als atan2(dz, dx).
      if (!geest && n < MAX) {
        k.x[n] = k.px[n] = o.x; k.y[n] = k.py[n] = o.y - (sluip ? 0.15 : 0); k.z[n] = k.pz[n] = o.z;
        k.hoek[n] = Math.atan2(-Math.cos(o.yaw), -Math.sin(o.yaw));
        k.tempo[n] = o.snel > 0.4 ? Math.min(14, 5 + o.snel * 1.3) : 0;
        k.fase[n] = sp.fase;
        if (mark) markN = n;
        n++;
      }
      const nek = geest ? OOG - 0.25 : sluip ? NEK_SLUIP : NEK;
      sp.kop.position.set(o.x, o.y + nek, o.z);
      sp.kop.rotation.set(o.pitch, o.yaw, 0);
      sp.kop.visible = true;
      if (mark) { this.kopMark.position.copy(sp.kop.position); this.kopMark.rotation.copy(sp.kop.rotation); kopMark = true; }
      const ver = camera ? camera.position.distanceTo(sp.kop.position) : 0;
      // Verder weg groter (even groot op het scherm) en iets hoger, zodat het niet in de kop zakt.
      const groei = Math.min(KAARTJE_GROEI, Math.max(1, ver / KAARTJE_VAST)), hk = KAARTJE_HOOGTE * groei;
      sp.kaartje.scale.set(hk * sp.kaartje.userData.breed, hk, 1);
      // Met een hoofddeksel schuift het kaartje zoveel omhoog als dat boven de kop uitsteekt.
      let extra = 0;
      const hoed = sp.hoed;
      if (hoed) {
        hoed.visible = !this.helm?.(sp.id);
        if (hoed.visible) {
          toonHoofddeksel(hoed, geest, mark);
          beweegHoofddeksel(hoed, this.tijd + sp.fase);
          extra = hoed.userData.hoogte;
        }
      }
      sp.kaartje.position.set(o.x, o.y + nek + 0.6 + extra + hk / 2, o.z);
      sp.kaartje.visible = ver < KAARTJE_VER;
      // Sluipen: kaartje niet door muren heen en vager (zoals Minecraft).
      const mat = sp.kaartje.material;
      if (mat.depthTest !== sluip) { mat.depthTest = sluip; mat.opacity = sluip ? 0.55 : 1; mat.needsUpdate = true; }
    }
    k.n = n;
    this.wezens.zet('spelers', n ? k : null);
    this.wezens.markeer?.(markN >= 0 ? 'spelers' : null, markN, MARK.kleur);
    this.kopMark.visible = kopMark;
  }

  // Waar is speler `id` nu (zoals getekend)? Voor teleporteren als toeschouwer.
  positie(id) {
    for (const sp of this.spelers.values()) if (sp.id === id) return sp.zicht;
    return null;
  }

  weg() {
    for (const nr of [...this.spelers.keys()]) this.verwijder(nr);
    this.groep.removeFromParent();
    this.kopGeo.dispose();
    ruimHoofddekselsOp();
    this.wezens.zet('spelers', null);
  }
}
