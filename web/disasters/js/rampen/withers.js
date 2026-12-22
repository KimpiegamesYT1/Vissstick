// Withers (#13), zoals bij Hypixel: "3 Withers spawn above the map and will shoot wither skulls at players they can see.
// Wither skulls explode on impact and inflict the Wither effect. Persistent." Zie docs/disasters/plan-withers.md.
// - Drie withers zweven in een ring om hun doelwit (op hoogte boven zijn hoofd en nooit in het dak). Raken ze hem niet in het
//   oog (geen zichtlijn), dan komen ze dichterbij. Elke wither kiest zelf een doelwit uit alle spelers (eerlijk verdeeld).
// - Zichtlijn, schieten (elke wither om de 2-3 s een schedel, 1 op 5 blauw) en de vlucht en inslag van de schedels: alles in
//   het server-deel (rampen/server/withers.js). Online draait dat op de server, in de oefenmodus ook hier.
// - Hier (browser): ontvang() krijgt { w: positie van de withers (10× per s) }, { sch: schedel afgevuurd } en { knal: inslag }.
//   De withers schuiven zacht naar de laatste positie; de schedels vliegen rechtdoor (js/projectielen.js, alleen beeld) tot de
//   knal. Een knal: vuurbal en brokken (explosieBeeld) en schade aan de eigen speler (explosieSpeler); wie geraakt wordt krijgt
//   het Wither-effect: 1 schade per seconde (oorzaak 'wither') en zwarte hartjes in de HUD; een nieuwe treffer verlengt hem.
// - Het beeld: ctx.wezens.zet('withers', k) met de soort uit js/soorten/wither.js.
// - Geen allocaties in het gewone pad: typed arrays.

import { explosieSpeler, explosieBeeld } from '../explosie.js';
import { Projectielen } from '../projectielen.js';
import { WITHER } from '../soorten/wither.js';
import { WITHERS, maakServer } from './server/withers.js';

export { WITHERS };

const S = WITHERS;

// Zwarte hartjes: één stijlregel, één klasse op de HUD-balk (alleen bij verandering). Alleen het VOLLE deel wordt
// donkergrijs (niet zwart) en de lege hartjes krijgen een lichte rand: eerst werd alles zwart en zag je niet meer
// hoeveel levens je nog had (15 dec 2026).
const CSS = '.dh-health.wither .heart .full path:first-of-type { fill: #6e6873; stroke: #111; }' +
  '.dh-health.wither .heart .full path:last-of-type { stroke: #cfc8d6; }' +
  '.dh-health.wither .heart svg:first-child path { fill: rgba(0,0,0,.55); stroke: rgba(255,255,255,.45); stroke-opacity: 1; }';

export function withers() {
  return {
    id: 'withers',
    naam: 'Withers',
    soort: 'primair',
    kleur: 'grijs',
    tekst: '3 withers jagen op je!',

    server: maakServer(),

    start(ctx, s) {
      const n = S.aantal;
      s.stijl = document.createElement('style'); s.stijl.textContent = CSS; document.head.appendChild(s.stijl);
      s.k = {
        n: 0, soort: new Uint8Array(n).fill(WITHER),
        x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n),
        px: new Float32Array(n), py: new Float32Array(n), pz: new Float32Array(n),
        hoek: new Float32Array(n), schaal: new Float32Array(n).fill(S.schaal),
        fase: new Float32Array(n), tempo: new Float32Array(n).fill(S.tempo),
      };
      for (let i = 0; i < n; i++) s.k.fase[i] = Math.random() * 6.28;
      s.dx = new Float32Array(n); s.dy = new Float32Array(n); s.dz = new Float32Array(n); s.dh = new Float32Array(n);   // laatste serverstand
      s.vx = new Float32Array(n); s.vy = new Float32Array(n); s.vz = new Float32Array(n); s.vh = new Float32Array(n);   // stand bij dat bericht
      s.t = 0; s.duur = S.stuurElke; s.sinds = 0;   // ticks sinds het laatste bericht, en hoe lang er (gemiddeld) tussen twee zit
      s.effectTot = -1; s.zwart = false; s.laatsteTreffer = -1e9; s.tikken = 0;
      const groep = ctx.effecten?.group;
      s.pr = groep ? new Projectielen({ groep }) : null;   // zonder bijInslag: alleen beeld, de server beslist
      ctx.wezens?.zet?.('withers', s.k);
      ctx.effecten?.sfeer?.('withers', 'wither', 0.8);
    },

    // Bericht van het server-deel (zie bovenaan).
    ontvang(ctx, s, m) {
      if (!s.k) return;
      if (m.w) zetStand(s, m.w);
      if (m.sch) schedel(ctx, s, m.sch);
      if (m.knal) knal(ctx, s, m.knal);
    },

    tick(ctx, s) {
      s.tikken++;
      const k = s.k;
      // Met gelijke snelheid van de stand bij het vorige bericht naar de nieuwe schuiven, verspreid over de tijd tussen twee
      // berichten (±2 ticks). Zo beweegt hij even vloeiend als op de server, ±1 bericht later; geen schokjes van
      // "elke tick de helft", ook niet als berichten wat onregelmatig binnenkomen.
      s.t++; s.sinds++;
      const f = Math.min(1, s.t / s.duur);
      for (let i = 0; i < k.n; i++) {
        k.px[i] = k.x[i]; k.py[i] = k.y[i]; k.pz[i] = k.z[i];
        k.x[i] = s.vx[i] + (s.dx[i] - s.vx[i]) * f;
        k.y[i] = s.vy[i] + (s.dy[i] - s.vy[i]) * f;
        k.z[i] = s.vz[i] + (s.dz[i] - s.vz[i]) * f;
        let dh = s.dh[i] - s.vh[i];
        dh -= Math.round(dh / 6.2832) * 6.2832;
        k.hoek[i] = s.vh[i] + dh * f;
      }
      s.pr?.tick(ctx.world, null);
      if (ctx.effecten?.flits) spoor(ctx.effecten, s);
      // Wither-effect: schade over tijd en zwarte hartjes.
      const p = ctx.player(), aan = p && !p.dead && s.tikken < s.effectTot;
      if (aan !== s.zwart) { s.zwart = aan; ctx.hud?.healthEl?.classList.toggle('wither', aan); }
      if (aan && s.tikken % ctx.tps === 0) p.damage(S.schadeEffect, 'wither');
    },

    balk(ctx, s) {
      if (!s?.k) return null;
      const p = ctx.player();
      if (p && !p.dead && s.tikken < s.effectTot) return [['WITHER! ', 'grijs'], [Math.ceil((s.effectTot - s.tikken) / ctx.tps) + ' s', 'wit']];
      return null;
    },

    // Een val of de leegte vlak na een wither-treffer komt op rekening van de Withers.
    oorzaak(ctx, s, cause) {
      if (cause !== 'val' && cause !== 'void') return null;
      return s && s.tikken - s.laatsteTreffer <= 8 * ctx.tps ? 'withers' : null;
    },

    stop(ctx, s) {
      ctx.wezens?.zet?.('withers', null);
      ctx.effecten?.sfeer?.('withers', null);
      if (s.k) s.k.n = 0;
      if (s.pr) { s.pr.wis(); s.pr.verwijder(); s.pr = null; }
      ctx.hud?.healthEl?.classList.remove('wither');
      s.stijl?.remove();
    },
  };
}

// Beeld: de schedels gloeien en trekken rook, onder de withers hangt een zwarte walm.
function spoor(fx, s) {
  const pr = s.pr;
  for (let i = 0; pr && i < pr.n; i++) {
    const blauw = pr.blauw[i];
    fx.flits(pr.x[i], pr.y[i], pr.z[i], blauw ? 3.5 : 2.4, blauw ? 0x3f8cff : 0x8a3ad0, 0.2, 0.8, 0.5);
    if ((s.tikken + i) % 2 === 0) fx.rookje(pr.x[i], pr.y[i] - 0.2, pr.z[i]);
  }
  const k = s.k;
  for (let i = 0; i < k.n; i++) {
    // Donkerpaarse gloed om elke wither, zwarte walm eronder en paarse sintels die eraf druipen.
    fx.flits(k.x[i], k.y[i] + 1, k.z[i], 7, 0x5a0f8c, 0.15, 0.4);
    if ((s.tikken + i) % 2 === 0) fx.rookje(k.x[i] + (Math.random() - 0.5) * 1.5, k.y[i] - 0.3, k.z[i] + (Math.random() - 0.5) * 1.5);
    fx.decoVonk?.(k.x[i] + (Math.random() - 0.5) * 2, k.y[i] + Math.random() * 2, k.z[i] + (Math.random() - 0.5) * 2,
      (Math.random() - 0.5), -1 - Math.random(), (Math.random() - 0.5), 0.9, 0.18, Math.random() < 0.5 ? 0x9a35e0 : 0x3a0a60, 3);
  }
}

// { w: [x, y, z, hoek, …] }: de eerste keer meteen op de plek zetten, daarna schuiven.
function zetStand(s, a) {
  const k = s.k, n = Math.min(S.aantal, a.length >> 2);
  const eerste = k.n === 0;
  // Tijd tussen berichten (gemiddeld, 1-6 ticks): daarover wordt de volgende stap uitgesmeerd.
  if (!eerste && s.sinds > 0) s.duur += (Math.min(6, Math.max(1, s.sinds)) - s.duur) * 0.3;
  s.sinds = 0; s.t = 0;
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    if (eerste) { k.x[i] = k.px[i] = a[j]; k.y[i] = k.py[i] = a[j + 1]; k.z[i] = k.pz[i] = a[j + 2]; k.hoek[i] = a[j + 3]; }
    s.vx[i] = k.x[i]; s.vy[i] = k.y[i]; s.vz[i] = k.z[i]; s.vh[i] = k.hoek[i];   // vanaf waar hij nu staat (geen sprong)
    s.dx[i] = a[j]; s.dy[i] = a[j + 1]; s.dz[i] = a[j + 2]; s.dh[i] = a[j + 3];
  }
  k.n = n;
}

// { sch: [id, x, y, z, vx, vy, vz, blauw] } (of bij een laatkomer een lijst daarvan in toestand().sch)
function schedel(ctx, s, a) {
  if (!s.pr) return;
  if (!Array.isArray(a[0])) ctx.effecten?.klank?.los('witherschot', a[1], a[2], a[3], { toon: a[7] === 1 ? 0.8 : 1 });
  if (Array.isArray(a[0])) { for (const e of a) s.pr.schiet(e[1], e[2], e[3], e[4], e[5], e[6], e[7] === 1, e[0]); return; }
  s.pr.schiet(a[1], a[2], a[3], a[4], a[5], a[6], a[7] === 1, a[0]);
}

// { knal: [id, x, y, z, blauw] }: de blokken zijn nog heel (de server stuurt ze erna), dus schade en brokken kloppen.
function knal(ctx, s, [id, x, y, z, blauw]) {
  s.pr?.wegId(id);
  explosieBeeld(ctx, x, y, z, blauw ? S.straalBlauw : S.straal);
  ctx.effecten?.ring?.(x, y + 0.4, z, 7, 0.6, blauw ? 0x6aa0ff : 0x7a2ab0, 0.6);
  ctx.effecten?.sintelregen?.(x, y + 0.3, z, 14, 8, blauw ? 0x3f8cff : 0xa040e0);
  const schade = explosieSpeler(ctx, x, y, z, {
    straal: blauw ? S.straalBlauw : S.straal, schade: blauw ? S.schadeBlauw : S.schade, kracht: S.kracht, oorzaak: 'withers',
  });
  if (schade > 0) {
    s.effectTot = s.tikken + Math.round(S.duur * ctx.tps);
    s.laatsteTreffer = s.tikken;
  }
}
