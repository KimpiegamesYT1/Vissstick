// Test Weerwolf.
//   node scripts/disasters/test-weerwolf.js
// 1. Het ramp-object: id = bestandsnaam, soort secundair, geldige HUD-kleur, server-deel erbij.
// 2. Server-deel: kies één willekeurige levende speler (ook als de eerste dood is), rolbericht + toestand, geldige
//    en ongeldige raak, schade 7 (weerwolf) tegen 3 (gewone speler), cooldown, alleen naar het doelwit, en de dood
//    van de weerwolf → { dood } + 'klaar'. Alles gewone JSON en rommel gooit niet.
// 3. Browser-deel: de rol toepassen (buff/immuniteit/snelheid/sprong), een klap door de immuniteit heen, alleen het
//    doelwit krijgt schade, het kompas in de actiebalk, de dood en stop zetten alles terug, en de oefenmodus (één
//    speler, geen ctx.andere) crasht niet.
const assert = require('assert');

(async () => {
  const { WEERWOLF: W, maakServer } = await import('../../web/disasters/js/rampen/server/weerwolf.js');
  const { weerwolf } = await import('../../web/disasters/js/rampen/weerwolf.js');
  const { Player } = await import('../../web/disasters/js/player.js');

  let ok = 0, fout = 0;
  const eis = (naam, v) => { console.log(`  ${v ? 'ok  ' : 'FOUT'} ${naam}`); if (v) ok++; else fout++; };
  const json = o => JSON.parse(JSON.stringify(o));
  const jsonVeilig = (naam, o) => eis(`${naam}: JSON-veilig`, JSON.stringify(json(o)) === JSON.stringify(o));

  // ---------- 1. Het ramp-object ----------
  const def = weerwolf();
  eis('id = bestandsnaam', def.id === 'weerwolf');
  eis('naam en tekst', typeof def.naam === 'string' && !!def.naam && typeof def.tekst === 'string');
  eis('kleur is een HUD-kleur', ['wit', 'grijs', 'rood', 'oranje', 'geel', 'groen', 'blauw', 'paars', 'cyaan'].includes(def.kleur));
  eis('soort secundair', def.soort === 'secundair');
  eis('start/tick/stop/ontvang', ['start', 'tick', 'stop', 'ontvang'].every(k => typeof def[k] === 'function'));
  eis('server-deel met start en tick', typeof def.server?.start === 'function' && typeof def.server?.tick === 'function');
  eis('getallen voor de docs', W.schadeWeerwolf === 7 && W.schadeSpeler === 3 && W.cooldown === 500 && W.snelheid === 1.15 && W.sprong === 1.2);

  // ---------- 2. Server-deel ----------
  function maakSctx(random = () => 0) {
    const spelers = [
      { id: 'a', naam: 'A', levend: true, pos: { x: 0, y: 0, z: 0 } },
      { id: 'b', naam: 'B', levend: true, pos: { x: 2, y: 0, z: 0 } },
      { id: 'e', naam: 'E', levend: true, pos: { x: 3, y: 0, z: 0 } },
      { id: 'f', naam: 'F', levend: true, pos: { x: 40, y: 0, z: 0 } },
      { id: 'd', naam: 'D', levend: false, pos: { x: 1, y: 0, z: 0 } },
    ];
    const uit = { alle: [], naar: [] };
    const ctx = {
      tps: 20,
      random,
      spelers: () => spelers,
      zend: b => uit.alle.push(b),
      zendNaar: (id, b) => uit.naar.push({ id, b }),
    };
    return { ctx, uit, spelers };
  }

  {
    const X = maakSctx();
    const srv = maakServer(), s = {};
    srv.start(X.ctx, s);
    eis('start kiest de eerste levende speler (random 0)', s.weerwolf === 'a');
    eis('rolbericht naar iedereen', X.uit.alle.length === 1 && X.uit.alle[0].soort === 'rol' &&
      X.uit.alle[0].weerwolf === 'a' && X.uit.alle[0].naam === 'A');
    jsonVeilig('rol', X.uit.alle[0]);
    eis('toestand voor een laatkomer', srv.toestand(X.ctx, s).weerwolf === 'a' && srv.toestand(X.ctx, s).naam === 'A');
    jsonVeilig('toestand', srv.toestand(X.ctx, s));

    // De weerwolf slaat: 7 schade (3,5 hart), oorzaak 'weerwolf', alleen naar het doelwit.
    X.uit.naar.length = 0; X.uit.alle.length = 0;
    srv.ontvang(X.ctx, s, 'a', { soort: 'raak', doel: 'b' });
    eis('weerwolf slaat: 7 schade', X.uit.naar.length === 1 && X.uit.naar[0].b.schade === 7);
    eis('weerwolf slaat: oorzaak weerwolf', X.uit.naar[0].b.oorzaak === 'weerwolf' && X.uit.naar[0].b.door === 'a');
    eis('alleen naar het doelwit', X.uit.naar[0].id === 'b');
    eis('het bericht noemt het doelwit (anders negeert de browser het)', X.uit.naar[0].b.doel === 'b');
    eis('geen bericht naar iedereen', X.uit.alle.length === 0);
    jsonVeilig('geraakt', X.uit.naar[0].b);

    // Cooldown van 500 ms: dezelfde aanvaller meteen nog een keer telt niet.
    srv.ontvang(X.ctx, s, 'a', { soort: 'raak', doel: 'b' });
    eis('cooldown: tweede klap meteen erna telt niet', X.uit.naar.length === 1);

    // Een gewone speler raakt de weerwolf: 3 schade (1,5 hart), oorzaak 'weerwolfdood'.
    s.cd.clear(); X.uit.naar.length = 0;
    srv.ontvang(X.ctx, s, 'b', { soort: 'raak', doel: 'a' });
    eis('gewone speler raakt de weerwolf: 3 schade', X.uit.naar.length === 1 && X.uit.naar[0].b.schade === 3);
    eis('doodsbericht van de weerwolf: weerwolfdood', X.uit.naar[0].b.oorzaak === 'weerwolfdood');
    eis('alleen de weerwolf krijgt die klap', X.uit.naar[0].id === 'a');
    eis('het bericht noemt de weerwolf als doelwit', X.uit.naar[0].b.doel === 'a');

    // Gewone spelers onderling mogen ook slaan: 3 schade, oorzaak 'pvp' (niet de weerwolf) en de plek van de aanvaller.
    s.cd.clear(); X.uit.naar.length = 0;
    srv.ontvang(X.ctx, s, 'b', { soort: 'raak', doel: 'e' });
    eis('gewone spelers onderling: 3 schade + oorzaak pvp',
      X.uit.naar.length === 1 && X.uit.naar[0].b.schade === 3 && X.uit.naar[0].b.oorzaak === 'pvp');
    eis('het schadebericht heeft de plek van de aanvaller', JSON.stringify(X.uit.naar[0].b.van) === '[2,0,0]');

    // Ongeldige berichten: niets sturen en niet gooien.
    const ongeldig = [
      null, undefined, 42, 'raak', [], {}, true,
      { soort: 'raak' }, { soort: 'raak', doel: 5 }, { soort: 'raak', doel: null }, { soort: 'raak', doel: '' },
      { soort: 'raak', doel: 'a' },          // zichzelf
      { soort: 'raak', doel: 'd' },          // dood
      { soort: 'raak', doel: 'f' },          // te ver
      { soort: 'raak', doel: 'bestaatniet' },
      { soort: 'anders', doel: 'b' }, { doel: 'b' },
    ];
    let stil = true;
    for (const b of ongeldig) {
      s.cd.clear(); X.uit.naar.length = 0;
      try { srv.ontvang(X.ctx, s, 'a', b); } catch { stil = false; }
      if (X.uit.naar.length) stil = false;
    }
    eis('ongeldige berichten: geen bericht en geen fout', stil);

    // Fuzz: de online-test stuurt van alles; ontvang() mag nooit gooien.
    let fuzz = true;
    for (let i = 0; i < 200; i++) {
      const rommel = [null, 0, '', 'x', [], {}, { soort: 'raak' }, { soort: 'raak', doel: {} },
        { soort: 'raak', doel: i }, { soort: i, doel: 'b' }, true, { soort: 'raak', doel: 'b' }][i % 12];
      try { srv.ontvang(X.ctx, s, i % 2 ? 'b' : null, rommel); } catch { fuzz = false; }
    }
    eis('rommelberichten gooien niet', fuzz);

    // Dood van de weerwolf: { dood: id } naar iedereen en 'klaar'.
    X.spelers.find(p => p.id === 'a').levend = false;
    X.uit.alle.length = 0;
    eis("dood van de weerwolf stopt de ramp ('klaar')", srv.tick(X.ctx, s) === 'klaar' && s.aan === false);
    eis('dood-bericht naar iedereen', X.uit.alle.length === 1 && X.uit.alle[0].dood === 'a');
    jsonVeilig('dood', X.uit.alle[0]);
    eis('geen tweede dood-bericht', srv.tick(X.ctx, s) === 'klaar' && X.uit.alle.length === 1);
    X.uit.naar.length = 0;
    srv.ontvang(X.ctx, s, 'b', { soort: 'raak', doel: 'a' });
    eis('na afloop doet een klap niets meer', X.uit.naar.length === 0);
    srv.stop(X.ctx, s);
  }

  // De eerste speler is dood: de keuze valt op de eerste levende. random 0.999 pakt de laatste levende.
  {
    const Y = maakSctx();
    Y.spelers.unshift({ id: 'dood', naam: 'Dood', levend: false, pos: { x: 0, y: 0, z: 0 } });
    const srv = maakServer(), s = {};
    srv.start(Y.ctx, s);
    eis('dode spelers worden overgeslagen', s.weerwolf === 'a');
    const Z = maakSctx(() => 0.999);
    const srv2 = maakServer(), s2 = {};
    srv2.start(Z.ctx, s2);
    eis('random 0.999 pakt de laatste levende speler', s2.weerwolf === 'f');
    eis('naamloze speler geeft een lege naam', (() => {
      Z.spelers.find(p => p.id === 'f').naam = undefined;
      const srv3 = maakServer(), s3 = {};
      srv3.start(Z.ctx, s3);
      return s3.naam === '';
    })());
  }

  // Geen spelers bij de start: geen crash, geen rol; zodra er iemand is, kiest tick() hem alsnog.
  {
    const X = maakSctx();
    X.spelers.length = 0;
    const srv = maakServer(), s = {};
    srv.start(X.ctx, s);
    eis('zonder spelers geen rol', s.weerwolf === null && X.uit.alle.length === 0);
    eis('zonder spelers blijft de ramp rustig', srv.tick(X.ctx, s) === undefined && s.aan === true);
    X.spelers.push({ id: 'a', naam: 'A', levend: true, pos: { x: 0, y: 0, z: 0 } });
    srv.tick(X.ctx, s);
    eis('zodra er een speler is, wordt hij weerwolf', s.weerwolf === 'a' && X.uit.alle.length === 1);
  }

  // Eén speler: hij is de weerwolf en de ramp stopt niet vanzelf (geen vroege ronde-einde-API).
  {
    const X = maakSctx();
    X.spelers.length = 1;
    const srv = maakServer(), s = {};
    srv.start(X.ctx, s);
    eis('oefenmodus: de enige speler is weerwolf', s.weerwolf === 'a');
    eis('alleen over: de ramp blijft aan tot de timer', srv.tick(X.ctx, s) === undefined && s.aan === true);
  }

  // ---------- 3. Browser-deel ----------
  const maakSpeler = () => {
    const p = new Player({ getBlock: () => 0, header: {}, version: 0 }, []);
    p.pos = { x: 0, y: 10, z: 0 };
    p.invoer.yaw = 0;   // kijkt naar -z
    return p;
  };

  function maakClient(ik, p) {
    const uit = { naar: [], pvp: null, weg: null, titel: null, melding: null, vonken: 0 };
    const andere = new Map();
    const ctx = {
      player: () => p,
      ikId: () => ik,
      naarServer: (id, b) => uit.naar.push([id, b]),
      pvp: {
        registreer(id, fn) { uit.pvp = { id, fn }; },
        weg(id) { uit.weg = id; },
      },
      hud: { title: (t, sub) => { uit.titel = { t, sub }; } },
      melding: t => { uit.melding = t; },
      effecten: { vonken: () => uit.vonken++ },
      andere: { spelers: andere },
    };
    return { ctx, uit, andere };
  }

  {
    const p = maakSpeler(), C = maakClient('a', p), s = {};
    def.start(C.ctx, s);
    eis('pvp-callback geregistreerd', C.uit.pvp?.id === 'weerwolf');
    C.uit.pvp.fn('b', C.ctx);
    eis('treffer gaat als { soort: raak, doel } naar de server',
      C.uit.naar.length === 1 && C.uit.naar[0][0] === 'weerwolf' &&
      C.uit.naar[0][1].soort === 'raak' && C.uit.naar[0][1].doel === 'b');
    jsonVeilig('raak', C.uit.naar[0][1]);

    def.ontvang(C.ctx, s, { soort: 'rol', weerwolf: 'a', naam: 'A' });
    eis('ik ben de weerwolf', s.wolf === 'a' && s.aan === true);
    eis('buff: rampImmuun, snelheid 1,15, sprong 1,2',
      p.rampImmuun === true && p.snelheid === W.snelheid && p.sprong === W.sprong);
    eis('titel zegt dat ik de weerwolf ben', JSON.stringify(C.uit.titel).includes('Jij bent de weerwolf'));
    eis('melding zegt dat ik de weerwolf ben', JSON.stringify(C.uit.melding).includes('Jij bent de weerwolf'));
    eis('rampImmuun blokkeert rampschade', p.damage(5, 'weerwolf') === 0 && p.health === 20);

    // Een klap van een speler komt WEL door de immuniteit; daarna staat rampImmuun weer aan.
    p.hurtTicks = 0;
    def.ontvang(C.ctx, s, { soort: 'geraakt', doel: 'a', door: 'b', schade: 3, oorzaak: 'weerwolfdood' });
    eis('PvP komt door rampImmuun: 3 schade', p.health === 17 && !p.dead);
    eis('rampImmuun staat daarna weer aan', p.rampImmuun === true);
    eis('rode vonken bij de treffer', C.uit.vonken === 1);

    // Alleen het doelwit past schade toe.
    p.hurtTicks = 0;
    def.ontvang(C.ctx, s, { soort: 'geraakt', doel: 'b', schade: 7, oorzaak: 'weerwolf' });
    eis('ander doelwit: geen schade', p.health === 17);

    // Kompas in de actiebalk: afstand + pijl, op basis van ctx.andere.
    C.andere.set('b', { id: 'b', levend: true, zicht: { x: 0, y: 10, z: -10, geest: false } });
    let balk = JSON.stringify(def.balk(C.ctx, s));
    eis('kompas: vooruit + 10 blok', balk.includes('vooruit') && balk.includes('10 blok') && balk.includes('↑'));
    C.andere.get('b').zicht.z = 10;
    balk = JSON.stringify(def.balk(C.ctx, s));
    eis('kompas: achter', balk.includes('achter') && balk.includes('↓'));
    C.andere.get('b').zicht.z = 0;
    C.andere.get('b').zicht.x = -10;
    balk = JSON.stringify(def.balk(C.ctx, s));
    eis('kompas: links', balk.includes('links') && balk.includes('←'));
    C.andere.get('b').zicht.x = 10;
    balk = JSON.stringify(def.balk(C.ctx, s));
    eis('kompas: rechts', balk.includes('rechts') && balk.includes('→'));
    C.andere.get('b').zicht.geest = true;
    eis('toeschouwers tellen niet mee voor het kompas', JSON.stringify(def.balk(C.ctx, s)).includes('jaag iedereen op'));

    // tick() zet de buff terug als iets hem heeft gereset.
    p.rampImmuun = false; p.snelheid = 0.5; p.sprong = 0.5;
    def.tick(C.ctx, s);
    eis('tick herstelt de buff na een reset', p.rampImmuun === true && p.snelheid === W.snelheid && p.sprong === W.sprong);

    // Dodelijke klap: dood, buff weg, geen immuniteit meer.
    p.health = 4; p.hurtTicks = 0;
    def.ontvang(C.ctx, s, { soort: 'geraakt', doel: 'a', door: 'b', schade: 7, oorzaak: 'weerwolfdood' });
    eis('dodelijke klap doodt de weerwolf', p.dead === true);
    eis('buff weg bij dood', p.rampImmuun === false && p.snelheid === 1 && p.sprong === 1 && s.gebufft === false);
    eis('actiebalk stil na de dood', def.balk(C.ctx, s) === null);
    def.stop(C.ctx, s);
    eis('stop haalt de pvp-callback weg', C.uit.weg === 'weerwolf');
  }

  // Gewone speler: geen buff, wel de titel/het kompas voor iedereen, en 7 schade van de weerwolf.
  {
    const p = maakSpeler(), C = maakClient('a', p), s = {};
    def.start(C.ctx, s);
    def.ontvang(C.ctx, s, { soort: 'rol', weerwolf: 'b', naam: 'B' });
    eis('gewone speler: geen buff', p.rampImmuun === false && p.snelheid === 1 && p.sprong === 1);
    eis('titel noemt de weerwolf', JSON.stringify(C.uit.titel).includes('B is de weerwolf'));
    eis('actiebalk noemt de weerwolf', JSON.stringify(def.balk(C.ctx, s)).includes('B is de weerwolf'));
    p.hurtTicks = 0;
    def.ontvang(C.ctx, s, { soort: 'geraakt', doel: 'a', schade: 7, oorzaak: 'weerwolf' });
    eis('gewone speler krijgt 7 schade (3,5 hart)', p.health === 13);
    def.ontvang(C.ctx, s, { dood: 'b' });
    eis('{ dood } stopt de rol in de browser', s.aan === false && def.balk(C.ctx, s) === null);
    def.stop(C.ctx, s);
  }

  // Oefenmodus: één speler, geen ctx.andere; de enige speler is weerwolf en er is geen doelwit.
  {
    const p = maakSpeler();
    let weg = false;
    const ctx = {
      player: () => p,
      ikId: () => 'jij',
      naarServer: () => {},
      pvp: { registreer: () => {}, weg: () => { weg = true; } },
      hud: { title: () => {} },
    };
    const s = {};
    def.start(ctx, s);
    def.ontvang(ctx, s, { soort: 'rol', weerwolf: 'jij', naam: 'jij' });
    eis('oefenmodus: de enige speler wordt weerwolf', p.rampImmuun === true && s.wolf === 'jij');
    eis('zonder andere spelers: geen crash en geen doelwit', Array.isArray(def.balk(ctx, s)) && !JSON.stringify(def.balk(ctx, s)).includes('blok'));
    eis('tick zonder andere spelers crasht niet', (() => { try { def.tick(ctx, s); return true; } catch { return false; } })());
    def.ontvang(ctx, s, { dood: 'jij' });
    eis('dood in de oefenmodus zet de buff terug', p.rampImmuun === false && p.snelheid === 1);
    def.stop(ctx, s);
    eis('stop in de oefenmodus', weg === true && !p.rampImmuun);
  }

  // Zonder pvp/hud/effecten in de ctx (kale Node-omgeving) crasht start/ontvang/tick/stop niet.
  {
    const p = maakSpeler();
    const ctx = { player: () => p, ikId: () => 'a' };
    const s = {};
    let crash = false;
    try {
      def.start(ctx, s);
      def.ontvang(ctx, s, { soort: 'rol', weerwolf: 'b', naam: 'B' });
      def.tick(ctx, s);
      def.ontvang(ctx, s, { soort: 'geraakt', doel: 'a', schade: 3, oorzaak: 'weerwolf' });
      def.ontvang(ctx, s, null);
      def.stop(ctx, s);
    } catch { crash = true; }
    eis('zonder pvp/hud/effecten geen crash', !crash);
  }

  // Onzin in de browser-ontvanger mag nooit gooien.
  {
    const p = maakSpeler(), C = maakClient('a', p), s = {};
    def.start(C.ctx, s);
    let crash = false;
    try {
      for (const m of [null, undefined, 0, 'x', [], {}, { soort: 'geraakt' }, { soort: 'geraakt', doel: 'a' },
        { soort: 'geraakt', doel: 'a', schade: NaN }, { soort: 'geraakt', doel: 'a', schade: -5 },
        { soort: 'geraakt', doel: 'a', schade: 3, oorzaak: 5 }, { weerwolf: 5 }, { dood: 5 }]) def.ontvang(C.ctx, s, m);
    } catch { crash = true; }
    eis('onzin in ontvang() gooit niet', !crash);
    def.stop(C.ctx, s);
  }

  console.log(`\nWeerwolf: ${ok} ok, ${fout} fout`);
  assert.strictEqual(fout, 0);
})();
