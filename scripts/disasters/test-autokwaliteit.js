// Test: de automatische kwaliteit (AutoKwaliteit in web/disasters/js/settings.js) met gesimuleerde frametijden.
//   node scripts/disasters/test-autokwaliteit.js
// Een nep-machine zegt hoe lang de videokaart en de processor over een frame doen op elke trap; een nep-scherm laat alleen
// hele vernieuwingen door. Alles is berekend (geen klok, geen toeval), dus de uitkomst is elke keer gelijk.
const assert = require('assert');
const { AutoKwaliteit, AUTO_TRAPPEN, NIVEAUS, DEFAULTS } = require('../../web/disasters/js/settings.js');

let ok = 0;
const check = (naam, v, extra = '') => { assert.ok(v, `${naam}${extra !== '' ? ` (${extra})` : ''}`); ok++; };
const LAATSTE = AUTO_TRAPPEN.length - 1;

// Kosten voor de videokaart van een niveau, ten opzichte van Middel (1).
function kosten(l) {
  const punten = l.schaal * l.schaal;
  return punten * (0.55 + 0.2 * l.msaa) + (l.ao ? 0.25 * punten : 0) + (l.schaduw > 2048 ? 0.12 : l.schaduw > 1024 ? 0.05 : 0.02);
}
const MIDDEL = kosten(NIVEAUS.middel);

// hz: scherm, gpu: ms op Middel, cpu: ms rekentijd (cpuZuinig: als `zuinig` aan staat); allemaal een getal of functie van de tijd (s).
function machine({ hz = 60, gpu = 5, cpu = 3, cpuZuinig = null, maxFps = 0, trap = DEFAULTS.autoTrap, los = false }) {
  const w = v => (typeof v === 'function' ? v : () => v);
  const m = { t: 0, wissels: [], hz: w(hz), gpu: w(gpu), cpu: w(cpu), cpuZuinig: cpuZuinig === null ? null : w(cpuZuinig), maxFps, laatste: 0, volgende: 0, reken: 0, getekend: 0 };
  m.auto = new AutoKwaliteit(l => m.wissels.push({ t: m.t / 1000, trap: m.auto.trap, zuinig: m.auto.zuinig, l }), trap);
  // Draait `sec` seconden; geeft de fps van de laatste 5 s.
  m.draai = sec => {
    const eind = m.t + sec * 1000;
    let n = 0, sinds = null;
    while (m.t < eind) {
      const s = m.t / 1000, v = 1000 / m.hz(s);
      m.auto.tik(m.t);
      let duur = 0;
      const interval = m.maxFps ? 1000 / m.maxFps : 0;   // zelfde begrenzer als de lus in disasters.html
      if (!interval || m.t >= m.volgende - 2) {
        if (interval) m.volgende = m.t - m.volgende > interval ? m.t + interval : m.volgende + interval;
        m.auto.frame(m.t - m.laatste, m.maxFps, m.reken);
        m.laatste = m.t;
        m.reken = m.auto.zuinig && m.cpuZuinig ? m.cpuZuinig(s) : m.cpu(s);
        duur = Math.max(m.reken, m.gpu(s) * kosten(m.auto.niveau()) / MIDDEL);
        if (m.t > eind - 5000) { sinds ??= m.t; n++; }
      }
      // los: het beeld wacht niet op hele vernieuwingen (drie buffers), anders wel.
      m.t += los ? Math.max(v, duur) : Math.max(1, Math.ceil(duur / v - 1e-6)) * v;
    }
    return sinds === null ? 0 : (n - 1) * 1000 / (m.laatste - sinds);
  };
  // Eerst het startscherm ("Klik om te spelen", 15 fps): de lus tikt daar op de snelheid van het scherm.
  for (; m.t < 3000; m.t += 1000 / m.hz(0)) m.auto.tik(m.t);
  m.auto.reset(); m.laatste = m.t;
  m.pauze = sec => { m.t += sec * 1000; };
  return m;
}
const lijst = m => m.wissels.map(w => `${w.t.toFixed(0)}s:${w.trap}${w.zuinig ? 'z' : ''}`).join(' ');

// 1. De trappen zelf: elke stap is lichter, en de vaste niveaus zitten erin.
for (let i = 1; i <= LAATSTE; i++) check(`trap ${i} is lichter dan ${i - 1}`, kosten(AUTO_TRAPPEN[i]) < kosten(AUTO_TRAPPEN[i - 1]) - 0.01);

// 2. Snelle machine: klimt binnen een halve minuut naar Hoog en blijft daar, op elk scherm.
for (const hz of [60, 75, 120, 144, 165, 240]) {
  const m = machine({ hz, gpu: 2, cpu: 1.5 });
  m.draai(30);
  check(`snel op ${hz} Hz: Hoog binnen 30 s`, m.auto.trap === 0, lijst(m));
  const n = m.wissels.length;
  m.draai(300);
  check(`snel op ${hz} Hz: daarna geen wissels meer`, m.wissels.length === n, lijst(m));
}

// 3. Trage videokaart: zakt tot het doel gehaald wordt, en slingert daarna niet.
for (const hz of [60, 120, 144]) for (const los of [false, true]) {
  const m = machine({ hz, gpu: 1000 / Math.min(hz, 120) * 1.5, los });
  m.draai(40);
  check(`trage videokaart op ${hz} Hz: gezakt`, m.auto.trap >= 3, lijst(m));
  check(`trage videokaart op ${hz} Hz: niet verder dan nodig`, m.auto.trap < LAATSTE, lijst(m));
  const n = m.wissels.length, fps = m.draai(600);
  check(`trage videokaart op ${hz} Hz: haalt het doel`, fps > Math.min(hz, 120) * 0.95, `${fps.toFixed(0)} fps, ${lijst(m)}`);
  check(`trage videokaart op ${hz} Hz: hooguit 4 proeven in 10 minuten`, m.wissels.length - n <= 8, lijst(m));
}

// 4. Veel te zwaar: binnen 25 s op de laagste stand, en daar blijven.
{
  const m = machine({ gpu: 110, los: true });
  m.draai(35);
  check('veel te zwaar: laagste stand', m.auto.trap === LAATSTE, lijst(m));
}

// 5. Max fps: het doel gaat mee, en een begrenzing die niet op het scherm past telt niet als haperen.
for (const [hz, maxFps] of [[60, 30], [60, 60], [120, 60], [144, 30], [144, 60], [144, 120], [165, 120], [240, 120], [75, 60], [60, 120]]) {
  const m = machine({ hz, maxFps, gpu: 2, cpu: 1.5 });
  m.draai(40);
  check(`max ${maxFps} fps op ${hz} Hz: Hoog`, m.auto.trap === 0, lijst(m));
  check(`max ${maxFps} fps op ${hz} Hz: doel klopt`, Math.abs(m.auto.doelFps - Math.min(hz, maxFps)) < 2, m.auto.doelFps);
}
{
  // 12 ms op Middel: te traag voor 120, ruim genoeg voor 60.
  const m = machine({ hz: 120, gpu: 12, maxFps: 60 });
  m.draai(60);
  check('max 60 fps op 120 Hz: hoeft niet te zakken', m.auto.trap <= 2, lijst(m));
}

// 6. Korte pieken: uitschieters en een ramp van 2 s veranderen niets.
{
  const m = machine({ hz: 120, gpu: 3, cpu: t => (Math.floor(t * 120) % 60 === 0 ? 30 : 2) });
  m.draai(120);
  check('twee uitschieters per seconde: gewoon Hoog', m.auto.trap === 0 && !m.auto.zuinig, lijst(m));
  const p = machine({ hz: 60, gpu: t => (t > 60 && t % 40 > 38 ? 40 : 4) });
  p.draai(60);
  const n = p.wissels.length;
  p.draai(200);
  check('ramp van 2 s: geen wissel', p.wissels.length === n, lijst(p));
}

// 7. Lange zware ramp (30 s): zakt, en komt daarna binnen een minuut of anderhalf terug.
{
  const m = machine({ hz: 60, gpu: t => (t > 63 && t < 93 ? 25 : 6) });
  m.draai(60);
  check('voor de ramp: Hoog', m.auto.trap === 0, lijst(m));
  m.draai(28);
  check('tijdens de ramp: gezakt', m.auto.trap >= 3, lijst(m));
  m.draai(120);
  check('na de ramp: weer Hoog', m.auto.trap === 0, lijst(m));
}

// 8. Processor als knelpunt: de resolutie blijft staan, alleen het rekenwerk gaat omlaag.
{
  const m = machine({ hz: 60, gpu: 5, cpu: 22, cpuZuinig: 21 });
  m.draai(120);
  check('processor te traag: zuinig aan', m.auto.zuinig, lijst(m));
  check('processor te traag: resolutie blijft', m.auto.niveau().schaal === 1 && m.auto.niveau().ao === 0, lijst(m));
  check('processor te traag: één wissel', m.wissels.length === 1, lijst(m));
  const p = machine({ hz: 60, gpu: 5, cpu: t => (t < 40 ? 20 : 5), cpuZuinig: t => (t < 40 ? 14 : 4) });
  p.draai(39);
  check('piek voor de processor: zuinig en scherp', p.auto.zuinig && p.auto.niveau().schaal === 1, lijst(p));
  p.draai(90);
  check('daarna weer alles aan', !p.auto.zuinig && p.auto.trap === 0, lijst(p));
  // Allebei traag: dan moet de resolutie wél omlaag.
  const b = machine({ hz: 60, gpu: 45, cpu: 13, los: true });
  const fps = b.draai(80);
  check('allebei traag: resolutie omlaag', b.auto.trap >= 4, lijst(b));
  check('allebei traag: haalt 60', fps > 57, `${fps.toFixed(0)} fps, ${lijst(b)}`);
}

// 9. Ander scherm of spaarstand: 144 Hz wordt 60 Hz (of 60 wordt 30) zonder dat de machine het zwaar heeft.
for (const [van, naar] of [[144, 60], [120, 60], [60, 30]]) {
  const m = machine({ hz: t => (t < 63 ? van : naar), gpu: 2, cpu: 1.5 });
  m.draai(60);
  check(`${van} Hz: Hoog`, m.auto.trap === 0, lijst(m));
  m.draai(60);
  check(`${van} naar ${naar} Hz: weer op Hoog`, m.auto.trap === 0, lijst(m));
  const n = m.wissels.length;
  m.draai(1200);
  check(`${van} naar ${naar} Hz: hooguit één keer opnieuw gekeken`, m.wissels.length - n <= 4 && m.auto.trap === 0, lijst(m));
  check(`${van} naar ${naar} Hz: doel is ${naar}`, Math.abs(m.auto.doelFps - naar) < 2, m.auto.doelFps);
}

{
  // Telefoon in spaarstand die al op Laag staat: daar kan het werk niet meer gehalveerd worden.
  const m = machine({ hz: t => (t < 3 ? 60 : 30), gpu: 1, cpu: 1, trap: LAATSTE - 1 });
  m.draai(90);
  check('spaarstand vanaf Laag: komt weer omhoog', m.auto.trap === 0 && Math.abs(m.auto.doelFps - 30) < 1, `${lijst(m)}, doel ${m.auto.doelFps}`);
}

// 10. Verborgen tabblad: een lange pauze en trage eerste frames erna geven geen wissel.
{
  const m = machine({ hz: 60, gpu: t => (t > 103 && t < 104 ? 50 : 4) });
  m.draai(40);
  const n = m.wissels.length;
  m.pauze(60);
  m.draai(60);
  check('na een verborgen tabblad: geen wissel', m.wissels.length === n && m.auto.trap === 0, lijst(m));
}

// 11. Telefoon: zwaar beeld, 60 Hz; komt tot rust op een stand die 60 haalt.
{
  const m = machine({ hz: 60, gpu: 26, cpu: 9, trap: 3 });
  m.draai(60);
  const n = m.wissels.length, fps = m.draai(300);
  check('telefoon: haalt 60', fps > 57, `${fps.toFixed(0)} fps, ${lijst(m)}`);
  check('telefoon: rustig', m.wissels.length - n <= 6, lijst(m));
}

// 12. Opnieuw Auto kiezen begint op de onthouden trap, zonder oude blokkades.
{
  const m = machine({ gpu: 40, los: true });
  m.draai(40);
  m.auto.begin(2);
  check('begin(): schone lei', m.auto.trap === 2 && !m.auto.zuinig && !m.auto.blok.size && !m.auto.proef && !m.auto.daling);
}

console.log(`alles goed (${ok} controles)`);
