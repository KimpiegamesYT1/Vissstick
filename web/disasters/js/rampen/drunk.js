// Drunk, zoals bij Hypixel: een tijdelijke ramp die je beneveld maakt. Zie docs/disasters/rampen.md.
// - Alleen voor de eigen levende speler (dood of toeschouwer niet): de ramp blijft wel lopen op de server; na een
//   respawn komen de effecten terug zolang de ramp nog duurt.
// - Nausea: het beeld wiebelt en kantelt (dosis zwaaien, dutch angle) via een CSS-transform op het
//   renderer-canvas. 16 dec 2026 (tweede keer) nog heftiger en gevarieerder: per ronde andere frequenties/fases,
//   basis tot ±5,8° kantelen, ±1,75° scheef en ±1,4% heen-en-weer schuiven, plus een lichte ongelijkmatige
//   uitrekking (scaleX/scaleY). Af en toe (elke ±4-9 s) een korte, sterkere vervormingsgolf (1,3-2,7 s, vloeiend in
//   en uit): extra kanteling tot ±10,8°, scheef trekken tot ±5° en inzoomen. De schaal groeit mee met hoeken/skew/
//   verschuiving/strek (bovengrens 1,9) zodat er nooit randen van het canvas in beeld komen. Geen flitsen.
// - Kleuren: de kleurtoon draait langzaam rond (CSS hue-rotate, ±16°/s) met een zacht wisselende verzadiging en
//   helderheid, plus een zachte kleurwaas/vignette-overlay over het beeld (onder de HUD, pointer-events: none).
// - Hallucineren: af en toe verschijnt een nep-blok in de lucht rond de speler (2,2-4 s, langzaam in- en uitfaden,
//   maximaal 4 tegelijk). Het ziet eruit als een echt blok uit de map: textuur uit de atlas van de wereld, kleur en
//   boven/zij/onder-kanten zoals in de chunks (één InstancedMesh aan ctx.effecten.group). Het is ALLEEN beeld: nooit
//   ctx.change of wereldblokken, geen botsing, geen server-state; andere spelers zien het niet.
// - Tijdelijk: de server kiest 35-50 s (DRUNK.duur, server/drunk.js) en stopt de ramp zelf. Berichten: { duur } bij de
//   start, { einde: true } vlak voor het stoppen; toestand() voor laatkomers geeft { duur, nu } (ticks).
// - Geen schade: leuk en desoriënterend, maar eerlijk en speelbaar. De browser rekent dus niets aan de speler.
// - Zuinig: de servertick is één teller; in de browser geen allocaties in het gewone tick-pad (op de CSS-strings na),
//   en de hallucinatie-mesh tekent alleen als er blokken zijn. Zonder DOM/WebGL (Node-tests) slaan we DOM-beeld over;
//   de mesh komt er alleen als ctx.effecten?.group bestaat. Bij stop: DOM-stijlen terug, overlay weg, alles disposed.

import * as THREE from '/vendor/three/three.module.js';
import { DRUNK, maakServer } from './server/drunk.js';

export { DRUNK };

const MAX_BLOK = 4;          // hallucinatieblokken tegelijk
const TAU = 6.283185307179586;

const VERTEX = `
attribute vec4 aTop;
attribute vec4 aZij;
attribute vec4 aOnder;
attribute vec3 aKTop;
attribute vec3 aKZij;
attribute vec3 aKOnder;
attribute float aAlpha;
varying vec2 vUv;
varying vec3 vKleur;
varying float vShade;
varying float vAlpha;
#include <fog_pars_vertex>
void main() {
  bool boven = normal.y > 0.5, onder = normal.y < -0.5;
  vec4 r = boven ? aTop : onder ? aOnder : aZij;
  vKleur = boven ? aKTop : onder ? aKOnder : aKZij;
  vUv = r.xy + uv * r.zw;
  vShade = boven ? 1.0 : onder ? 0.5 : abs(normal.x) > 0.5 ? 0.8 : 0.68;
  vAlpha = aAlpha;
  vec4 mvPosition = viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const FRAG = `
uniform sampler2D uMap;
varying vec2 vUv;
varying vec3 vKleur;
varying float vShade;
varying float vAlpha;
#include <fog_pars_fragment>
void main() {
  vec4 t = texture2D(uMap, vUv);
  gl_FragColor = vec4(t.rgb * vKleur * vShade, t.a * vAlpha);
  #include <fog_fragment>
}`;

// Het canvas van de renderer (document.body.prepend(renderer.domElement) in disasters.html). In de Node-tests geeft
// document.querySelector null terug: dan slaan we alle DOM-effecten gewoon over.
function vindCanvas() {
  if (typeof document === 'undefined') return null;
  try {
    const c = document.querySelector?.('body > canvas') || document.querySelector?.('canvas');
    return c && c.style ? c : null;
  } catch { return null; }
}

function herstelCanvas(s) {
  const c = s.canvas, o = s.origStijl;
  if (c?.style) {
    if (o) {
      c.style.transform = o.transform;
      c.style.filter = o.filter;
      c.style.transformOrigin = o.transformOrigin;
      c.style.willChange = o.willChange;
    } else { c.style.transform = ''; c.style.filter = ''; }
  }
  if (s.overlay) s.overlay.style.display = 'none';
}

// De hallucinatie-mesh: één InstancedMesh met de atlas van de wereld (zoals js/valbeeld.js). Alleen als de groep bestaat.
function maakMesh(ctx, s) {
  const w = ctx.world;
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const at = n => new THREE.InstancedBufferAttribute(new Float32Array(MAX_BLOK * n), n).setUsage(THREE.DynamicDrawUsage);
  const attrs = {
    aTop: at(4), aZij: at(4), aOnder: at(4), aKTop: at(3), aKZij: at(3), aKOnder: at(3), aAlpha: at(1),
  };
  for (const [k, a] of Object.entries(attrs)) geo.setAttribute(k, a);
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uMap: { value: w.atlas.texture } },
    vertexShader: VERTEX, fragmentShader: FRAG, fog: true, transparent: true, depthWrite: false,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, MAX_BLOK);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  mesh.userData.noAO = true;
  mesh.count = MAX_BLOK;
  mesh.visible = false;
  ctx.effecten.group.add(mesh);
  s.mesh = mesh;
  s.attrs = attrs;
}

function ruimMeshOp(s) {
  const m = s.mesh;
  if (!m) return;
  s.mesh = null;
  s.attrs = null;
  m.visible = false;
  m.removeFromParent?.();
  m.geometry?.dispose?.();
  m.material?.dispose?.();
}

// Dood/toeschouwer: niets meer zien (stijlen terug, overlay uit, blokken weg). De elementen blijven tot stop bestaan.
function verbergBeeld(s) {
  herstelCanvas(s);
  if (s.fb) s.fb.fill(0);
  if (s.attrs) { s.attrs.aAlpha.array.fill(0); s.attrs.aAlpha.needsUpdate = true; }
  if (s.mesh) s.mesh.visible = false;
}

function activeerBeeld(s) {
  if (s.canvas?.style) {
    s.canvas.style.transformOrigin = '50% 50%';
    s.canvas.style.willChange = 'transform, filter';
  }
  if (s.overlay) s.overlay.style.display = 'block';
}

function schrijfVlak(attr, kattr, f, slot) {
  const o = slot * 4, k = slot * 3;
  const a = attr.array, b = kattr.array;
  a[o] = f.u0; a[o + 1] = f.v0; a[o + 2] = f.du; a[o + 3] = f.dv;
  b[k] = f.r; b[k + 1] = f.g; b[k + 2] = f.b;
  attr.needsUpdate = true; kattr.needsUpdate = true;
}

// Eén nep-blok rond de speler kiezen: in lucht, binnen de map, 2,8-8 blokken weg (vaak een beetje in de kijkrichting).
// Alleen dit browser-beeld; de wereld en de botsing veranderen niets.
function spawnFantasie(ctx, s) {
  let slot = -1;
  for (let i = 0; i < MAX_BLOK; i++) if (!s.fb[i]) { slot = i; break; }
  if (slot < 0 || !s.blokIds?.length || !s.attrs) return false;
  const p = ctx.player?.();
  const w = ctx.world;
  if (!p?.pos || !w?.inside || !w.getBlock) return false;
  const [sx, sy, sz] = w.size;
  const px = p.pos.x, py = p.pos.y, pz = p.pos.z;
  const yaw = p.invoer?.yaw ?? p.yaw ?? 0;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);   // vooruit (zoals in disasters.html)
  const rx = Math.cos(yaw), rz = -Math.sin(yaw);    // rechts
  for (let poging = 0; poging < 16; poging++) {
    let dx, dz;
    if (Math.random() < 0.55) {
      const hoek = (Math.random() - 0.5) * 1.9;      // meestal vóór de speler, soms naast/achter
      const c = Math.cos(hoek), sn = Math.sin(hoek);
      dx = fx * c + rx * sn; dz = fz * c + rz * sn;
    } else {
      const hoek = Math.random() * TAU;
      dx = Math.cos(hoek); dz = Math.sin(hoek);
    }
    const afstand = 2.8 + Math.random() * 5.2;
    const x = Math.floor(px + dx * afstand), z = Math.floor(pz + dz * afstand);
    let y = Math.floor(py) + Math.floor(Math.random() * 3);
    if (x < 1 || z < 1 || x >= sx - 1 || z >= sz - 1) continue;
    if (y < 1 || y >= sy - 1) continue;
    if (w.getBlock(x, y, z) !== 0) continue;          // alleen in lucht, nooit over een echt blok heen
    let bots = false;
    for (let j = 0; j < MAX_BLOK; j++) {
      if (!s.fb[j]) continue;
      const ex = x - s.fx[j], ey = y - s.fy[j], ez = z - s.fz[j];
      if (ex * ex + ey * ey + ez * ez < 1.5) { bots = true; break; }
    }
    if (bots) continue;
    const blok = s.blokIds[Math.floor(Math.random() * s.blokIds.length)];
    const info = w.info[blok];
    const fd = info?.faceData;
    if (!fd) continue;
    s.fb[slot] = 1;
    s.fx[slot] = x; s.fy[slot] = y; s.fz[slot] = z;
    s.fblok[slot] = blok;
    s.fage[slot] = 0;
    s.fduur[slot] = 2.2 + Math.random() * 1.8;        // 2,2-4 s, daarna langzaam vervagen
    s.fa[slot] = 0;
    const a = s.attrs;
    schrijfVlak(a.aTop, a.aKTop, fd[2], slot);
    schrijfVlak(a.aZij, a.aKZij, fd[0], slot);
    schrijfVlak(a.aOnder, a.aKOnder, fd[3], slot);
    return true;
  }
  return false;
}

function golfEnvelope(s) {
  let golf = 0;
  if (s.golfStart >= 0) {
    const u = (s.t - s.golfStart) / s.golfDuur;
    if (u >= 1) {
      s.golfStart = -1;
      s.volgendeGolf = s.t + 4.2 + Math.random() * 4.5;
    } else if (u > 0) {
      const sn = Math.sin(Math.PI * u);
      golf = sn * sn * s.golfSterkte;                 // vloeiend in en uit, geen sprong
    }
  } else if (s.t >= s.volgendeGolf) {
    s.golfStart = s.t;
    s.golfDuur = 1.3 + Math.random() * 1.4;
    s.golfSterkte = 0.65 + Math.random() * 0.45;
    s.golfRichting = Math.random() < 0.5 ? -1 : 1;
    s.golfKant = Math.random() < 0.5 ? -1 : 1;
  }
  return golf;
}

// Het wiebelen, kantelen, vervormen en de kleurtoon. Alleen het canvas (en de waas erover) veranderen; de HUD blijft
// leesbaar. Elke ronde heeft eigen frequenties/fases (s.variatie), zodat het niet steeds hetzelfde patroon is. De
// schaal groeit mee met de hoeken, scheefte, verschuiving en strek, zodat er nooit randen zichtbaar worden.
function pasBeeldToe(s, golf) {
  if (!s.canvas && !s.overlay) return;
  const t = s.t, v = s.variatie;
  const w = v ? v.sterkte : 1;
  const p = v ? v.fase : [0, 1.1, 0.6, 0.9];
  const f = v ? v.freq : [0.68, 1.12, 0.5, 1.63];
  const adem = 0.8 + 0.2 * Math.sin(t * f[3] * 0.45 + p[3]);   // langzame golf in hoe hard het zwalkt
  const rot = w * adem * (3.4 * Math.sin(t * f[0] + p[0]) + 1.3 * Math.sin(t * f[1] + p[1]) + 0.6 * Math.sin(t * 2.05 + p[2]))
    + golf * 5.0 * (s.golfKant || s.golfRichting);
  const skew = w * adem * (1.15 * Math.sin(t * f[0] * 0.78 + p[2]) + 0.45 * Math.sin(t * f[1] * 1.25 + p[3]))
    + golf * 3.2 * s.golfRichting;
  const tx = 0.95 * Math.sin(t * f[0] * 0.95 + p[1]) + 0.45 * Math.sin(t * f[1] * 1.1 + p[3]) + golf * 1.5 * Math.sin(t * 1.1 + p[0]);
  const ty = 0.85 * Math.cos(t * f[0] * 1.12 + p[2]) + 0.4 * Math.cos(t * f[1] * 0.9 + p[0]) + golf * 1.25 * Math.cos(t * 0.95 + p[1]);
  const strek = 0.04 * Math.sin(t * f[3] + p[1]) + 0.025 * Math.sin(t * 1.7 + p[2]) + golf * 0.06 * s.golfRichting;
  // Hoeveel de canvas moet inzoomen zodat de gedraaide/geschoven/scheefgetrokken/gestrekte rechthoek de viewport
  // altijd vult: draaien vraagt (cos + R·sin) met R = max(breedte/hoogte, hoogte/breedte); scheef, verschuiven en
  // strekken tellen erbij. scaleX/scaleY verschillen licht (strek), dus deel door (1 - |strek|).
  const rad = Math.abs(rot) * Math.PI / 180, R = s.verhouding || 1.78;
  const nodig = Math.cos(rad) + R * Math.sin(rad) + R * 0.0174533 * Math.abs(skew) + 2 * (Math.abs(tx) + Math.abs(ty)) / 100;
  const zoom = Math.min(1.9, Math.max(1.03, (nodig + 0.015) / Math.max(0.5, 1 - Math.abs(strek))));
  const sx = zoom * (1 + strek), sy = zoom * (1 - strek);
  const hue = t * 16 + 25 * Math.sin(t * 0.31 + 0.5);
  const sat = 1.12 + 0.22 * Math.sin(t * 0.47 + 0.8) + 0.16 * golf;
  const bri = 1 + 0.035 * Math.sin(t * 0.6) + 0.025 * golf;
  const filter = `hue-rotate(${hue.toFixed(1)}deg) saturate(${sat.toFixed(2)}) brightness(${bri.toFixed(3)})`;
  if (s.canvas) {
    s.canvas.style.transform = `translate(${tx.toFixed(2)}%, ${ty.toFixed(2)}%) rotate(${rot.toFixed(2)}deg) skewX(${skew.toFixed(2)}deg) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
    s.canvas.style.filter = filter;
  }
  if (s.overlay) {
    s.overlay.style.filter = filter;
    s.overlay.style.opacity = Math.max(0.12, Math.min(1, 0.42 + 0.2 * Math.sin(t * 0.38 + 1) + 0.3 * golf)).toFixed(2);
  }
}

function updateFantasie(ctx, s, dt) {
  const m = s.mesh, a = s.attrs;
  if (!m || !a) return;
  for (let i = 0; i < MAX_BLOK; i++) {
    if (!s.fb[i]) continue;
    s.fage[i] += dt;
    if (s.fage[i] >= s.fduur[i]) s.fb[i] = 0;
  }
  s.verschijnT -= dt;
  if (s.verschijnT <= 0) {
    s.verschijnT = 2.0 + Math.random() * 2.2;
    spawnFantasie(ctx, s);
  }
  let actief = 0;
  const mat = m.instanceMatrix.array, alfa = a.aAlpha.array;
  for (let i = 0; i < MAX_BLOK; i++) {
    let alpha = 0;
    if (s.fb[i]) {
      actief++;
      const age = s.fage[i], dur = s.fduur[i];
      const inF = Math.min(1, age / 0.25);
      const outF = Math.min(1, (dur - age) / 1.2);
      alpha = inF * inF * (3 - 2 * inF) * (outF * outF * (3 - 2 * outF));
      const o = i * 16;
      mat[o] = 1; mat[o + 1] = 0; mat[o + 2] = 0; mat[o + 3] = 0;
      mat[o + 4] = 0; mat[o + 5] = 1; mat[o + 6] = 0; mat[o + 7] = 0;
      mat[o + 8] = 0; mat[o + 9] = 0; mat[o + 10] = 1; mat[o + 11] = 0;
      mat[o + 12] = s.fx[i] + 0.5; mat[o + 13] = s.fy[i] + 0.5; mat[o + 14] = s.fz[i] + 0.5; mat[o + 15] = 1;
    }
    alfa[i] = alpha;
    s.fa[i] = alpha;
  }
  a.aAlpha.needsUpdate = true;
  m.instanceMatrix.needsUpdate = true;
  m.visible = actief > 0;
}

export function drunk() {
  return {
    id: 'drunk',
    naam: 'Drunk',
    soort: 'secundair',   // Hypixel: tijdelijk (de wiki noemt geen duur; gekozen 35-50 s)
    kleur: 'geel',
    tekst: 'Je bent dronken!',

    server: maakServer(),

    start(ctx, s) {
      // Bestaande resten (kan alleen bij hergebruik van dezelfde state) eerst opruimen.
      if (s.mesh) ruimMeshOp(s);
      if (s.overlay) { s.overlay.remove?.(); s.overlay = null; }
      if (s.canvas) herstelCanvas(s);
      s.duur = Infinity;        // de server zegt hoe lang (ontvang); in ticks
      s.nu = 0;
      s.levend = false;         // pas aan als de eerste tick ziet dat de eigen speler leeft
      s.verhouding = 1.78;      // max(breedte/hoogte, hoogte/breedte) voor de veilige inzoom bij draaien (standaard 16:9)
      if (typeof window !== 'undefined' && window.innerWidth > 0 && window.innerHeight > 0) {
        const vr = window.innerWidth / window.innerHeight;
        s.verhouding = Math.max(vr, 1 / vr);
      }
      s.t = 0;
      s.variatie = {
        fase: [Math.random() * TAU, Math.random() * TAU, Math.random() * TAU, Math.random() * TAU],
        freq: [0.55 + Math.random() * 0.25, 0.95 + Math.random() * 0.35, 1.35 + Math.random() * 0.4, 0.38 + Math.random() * 0.22],
        sterkte: 0.85 + Math.random() * 0.25,
      };
      s.golfStart = -1; s.volgendeGolf = 2.0 + Math.random() * 2.5;
      s.golfDuur = 2; s.golfSterkte = 1; s.golfRichting = 1; s.golfKant = 1;
      s.verschijnT = 1.0 + Math.random() * 1.8;
      s.fb = new Uint8Array(MAX_BLOK);
      s.fx = new Float32Array(MAX_BLOK); s.fy = new Float32Array(MAX_BLOK); s.fz = new Float32Array(MAX_BLOK);
      s.fblok = new Uint16Array(MAX_BLOK);
      s.fage = new Float32Array(MAX_BLOK); s.fduur = new Float32Array(MAX_BLOK); s.fa = new Float32Array(MAX_BLOK);
      s.mesh = null; s.attrs = null; s.overlay = null; s.canvas = null; s.origStijl = null; s.blokIds = null;

      // Kleurwaas/vignette boven het canvas, onder de HUD (na het canvas in de body geplaatst; de HUD komt later).
      const canvas = vindCanvas();
      if (canvas) {
        s.canvas = canvas;
        s.origStijl = {
          transform: canvas.style.transform || '', filter: canvas.style.filter || '',
          transformOrigin: canvas.style.transformOrigin || '', willChange: canvas.style.willChange || '',
        };
        try {
          const ov = document.createElement('div');
          if (ov?.style) {
            s.overlay = ov;
            ov.className = 'drunk-waas';
            ov.style.position = 'fixed'; ov.style.inset = '0';
            ov.style.pointerEvents = 'none'; ov.style.display = 'none';
            ov.style.background = 'radial-gradient(ellipse at center, rgba(255,240,160,0) 42%, rgba(150,90,255,0.32) 76%, rgba(40,15,90,0.55) 100%)';
            const body = document.body;
            let geplaatst = false;
            try {
              if (canvas.parentNode?.insertBefore) { canvas.parentNode.insertBefore(ov, canvas.nextSibling || null); geplaatst = true; }
              else if (body?.insertBefore) { body.insertBefore(ov, body.firstChild || null); geplaatst = true; }
            } catch { /* hieronder proberen */ }
            if (!geplaatst) { try { body?.appendChild?.(ov); } catch { /* geen DOM */ } }
          }
        } catch { s.overlay = null; }
      }

      // Hallucinatie-mesh: alleen als de effecten-groep en de atlas van de wereld er zijn (in Node-tests wel, in een
      // pagina zonder WebGL niet). De kandidaten zijn massieve, ondoorzichtige blokken uit het palet van de kaart.
      const groep = ctx.effecten?.group;
      const w = ctx.world;
      if (groep && w?.atlas?.texture && w.info) {
        const kandidaten = [];
        for (let i = 1; i < w.info.length; i++) {
          const b = w.info[i];
          if (b?.faceData && b.solidFull && b.kind === 'opaque') kandidaten.push(i);
        }
        if (!kandidaten.length) {
          for (let i = 1; i < w.info.length; i++) {
            const b = w.info[i];
            if (b?.faceData && !b.air) kandidaten.push(i);
          }
        }
        if (kandidaten.length) {
          s.blokIds = kandidaten;
          try { maakMesh(ctx, s); } catch { s.mesh = null; s.attrs = null; }
        }
      }

      ctx.melding?.([['DRUNK! ', 'geel'], ['Je bent dronken!', 'wit']], DRUNK.einde);
    },

    // Bericht van het server-deel: { duur } bij de start, { einde: true } vlak voor het stoppen, of toestand { duur, nu }.
    ontvang(ctx, s, m) {
      if (!m || typeof m !== 'object') return;
      if (m.einde) {
        ctx.melding?.([['DRUNK! ', 'geel'], ['Je bent weer nuchter!', 'groen']], DRUNK.einde);
        ctx.hud?.message?.([['DRUNK! ', 'geel'], ['Je bent weer nuchter!', 'groen']]);
        return;
      }
      if (Number.isFinite(m.duur)) s.duur = Math.max(0, Math.round(m.duur));
      if (Number.isFinite(m.nu)) s.nu = Math.max(0, Math.round(m.nu));
    },

    tick(ctx, s) {
      if (!s.fb) return;
      if (s.duur !== Infinity && s.nu < s.duur) s.nu++;
      const p = ctx.player?.();
      const levend = !!p && !p.dead && !p.items?.heeft('melk');   // een emmer melk (items.md): even nuchter
      if (!levend) {
        if (s.levend) { s.levend = false; verbergBeeld(s); }
        return;
      }
      if (!s.levend) {
        s.levend = true;
        s.t = 0;
        s.golfStart = -1;
        s.volgendeGolf = 2.0 + Math.random() * 2.5;
        s.golfDuur = 2; s.golfSterkte = 1; s.golfRichting = 1; s.golfKant = 1;
        s.verschijnT = 1.0 + Math.random() * 1.8;
        s.fb.fill(0);
        if (s.attrs) { s.attrs.aAlpha.array.fill(0); s.attrs.aAlpha.needsUpdate = true; }
        if (s.mesh) s.mesh.visible = false;
        activeerBeeld(s);
      }
      const dt = 1 / (ctx.tps || 20);
      s.t += dt;
      const golf = golfEnvelope(s);
      pasBeeldToe(s, golf);
      if (s.mesh) updateFantasie(ctx, s, dt);
    },

    balk(ctx, s) {
      if (!s) return null;
      const p = ctx.player?.();
      if (p && (p.dead || p.items?.heeft('melk'))) return null;
      const rest = Number.isFinite(s.duur) ? Math.max(0, Math.ceil((s.duur - s.nu) / (ctx.tps || 20))) : null;
      return [['DRUNK! ', 'geel'], [rest == null ? 'Beneveld' : 'Beneveld · nog ' + rest + ' s', 'wit']];
    },

    stop(ctx, s) {
      if (!s) return;
      if (s.canvas) herstelCanvas(s);
      if (s.overlay) { s.overlay.remove?.(); s.overlay = null; }
      s.canvas = null; s.origStijl = null;
      if (s.fb) s.fb.fill(0);
      if (s.attrs) { s.attrs.aAlpha.array.fill(0); s.attrs.aAlpha.needsUpdate = true; }
      ruimMeshOp(s);
      s.levend = false;
      s.blokIds = null;
    },
  };
}

// Geen doodsberichten nodig: Drunk doet geen schade (alleen beeld), dus er is geen DOOD-tabel-entry nodig.
