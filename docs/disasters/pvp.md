# PvP-basis (Hete aardappel, Zuivering, Wisselen, Weerwolf)

Gedeelde onderdelen voor de vier multiplayer-rampen. De rampen zelf staan hier niet: dit zijn alleen de detectie in de
browser, de controles op de server en de haken die ze nodig hebben. Alles is gewone JSON; er komt geen Three.js aan te
pas in `js/pvp.js` of `js/rampen/pvp-hulp.js`.

## Wie rekent wat uit

- **Gezondheid is client-side.** De server kent alleen `levend` en de positie. De browser van het doelwit past de schade
  toe (`player.damage`) en meldt zijn eigen dood met `{ t: 'dood', oorzaak }` (bestaand gedrag in `disasters.html`).
- **De aanvaller detecteert, de server controleert.** De browser van de aanvaller ziet de treffer, stuurt hem naar de
  server; de server controleert afstand, levend en cooldown en stuurt pas dan een bericht naar de browser van het
  doelwit. Zo kan een ramp niet op afstand of op dode spelers "slaan".
- De server kan ook zelf iemand laten sterven (`sctx.dood`), bijvoorbeeld bij de regel "meer dan de helft over →
  iedereen dood" van Zuivering.

## `web/disasters/js/pvp.js` (browser)

```js
import { Pvp } from '/disasters/js/pvp.js';

const pvp = new Pvp();
pvp.registreer('mijn-ramp', (doelId, ctx) => { /* treffer! */ });
pvp.weg('mijn-ramp');
pvp.tick(ctx);   // doet DisasterManager.update() één keer per ramp-tick, vóór de rampen
```

- `registreer(id, fn)` / `weg(id)`: een ramp meldt een callback `fn(doelId, ctx)` en haalt hem in `stop()` weer weg.
- `tick(ctx)`: kijkt of `ctx.player().kliks` sinds de vorige tick veranderd is. Zo ja, dan zoekt hij het dichtstbijzijnde
  **levende** speler-lichaam in de kijkrichting (straal tegen een box van 0,6 × 1,8, voeten op `zicht.y`) binnen
  `PVP.bereik` (3,5 blok) en roept **alle** callbacks één keer aan met hetzelfde doelwit-id. Een vol blok tussen het oog
  en het raakpunt blokkeert de treffer (`zichtVrij`), dus je slaat niet door muren. Bij een treffer ziet de aanvaller
  meteen een kleine gele hit-flits op het raakpunt. Eén detectie per klik, dus niet blijven herhalen als de muis
  ingedrukt blijft. Geeft het doelwit-id terug (of `null`).
- `pvpTreffer(ctx, schade, { van, oorzaak })`: het gedeelde treffereffect voor de browser van het doelwit. Past de
  schade toe (`player.damage`), geeft een zetje weg van `van = [x, y, z]` (de aanvaller) en tekent rode vonken. Geeft
  de echte schade terug; bij 0 schade (bijv. onkwetsbaar) gebeurt er niets. `TREFFER` bevat `duw`, `duwOmhoog`,
  `vonken` en `kleur`.
- Bronnen: `ctx.andere.spelers` (Map van `AndereSpelers`), `speler.zicht = { x, y, z, … }`, `speler.levend`,
  `speler.id`. Toeschouwers (`zicht.geest`) en dode spelers worden overgeslagen.
- Zonder `ctx.andere` (oefenmodus, Node-test) of zonder andere spelers doet `tick()` niets. `DisasterManager.update`
  roept hem aan; `disasters.html` zet `rampen.ctx.pvp` en (online) `rampen.ctx.andere`.
- Een fout in één callback stopt de andere callbacks niet (hij wordt met `console.warn` gemeld).

## `web/disasters/js/rampen/pvp-hulp.js` (server + browser, geen Three)

```js
import { PVP, afstand, isLevend, geldigeRaak, magSlaan } from '../pvp-hulp.js';
```

| Functie | Betekenis |
|---|---|
| `PVP` | `{ bereik: 3.5, marge: 1.5, cooldown: 500, half: 0.3, hoogte: 1.8 }`; dezelfde waarden in browser en server. |
| `afstand(a, b)` | Afstand tussen `{x,y,z}` of spelers met `{ pos: {x,y,z} }`. Onzin → `Infinity`. |
| `isLevend(sctx, id)` | Staat deze speler in `sctx.spelers()` en is hij levend? |
| `geldigeRaak(sctx, aanvallerId, doelId, { bereik = 3.5, marge = 1.5 })` | Beide levend, verschillend en dichtbij genoeg. De marge vangt het verschil tussen de straal (vanaf het oog) en de voeten-afstand op. |
| `magSlaan(cooldowns, aanvallerId, ms = 500, nu = Date.now())` | Cooldown per aanvaller in een `Map` (waarde = tijdstip in ms). `true` = toegestaan en de cooldown is meteen gezet. Geef `nu` mee (`t * 1000`) voor een vaste klok in tests. |

`pvp-hulp.js` staat bewust **niet** in `js/rampen/server/`: die map wordt automatisch als server-deel geladen. De
structuurtest probeert ook bestanden in `js/rampen/` als ramp-fabriek; deze functies geven zonder argumenten geen
ramp-object terug, dus dat blijft groen.

## Nieuwe server-ctx (`sctx`) en browser-ctx

In `modules/disasters/rampen.js` en `modules/disasters/lobby.js`:

```js
sctx.dood(spelerId, oorzaak)          // → boolean; alleen tijdens fase 'spel' en alleen levende spelers
sctx.teleporteer(spelerId, x, y, z)   // → boolean; alleen levend in 'spel'
sctx.bijEinde(fn)                     // haak vóór de uitslag; hoort bij de ramp die hem registreert
```

- **`dood`** gebruikt de bestaande `Lobby.dood()`: de speler wordt toeschouwer, iedereen krijgt
  `{ t: 'dood', id, naam, oorzaak }`, de punten/uitslag kloppen en de oorzaak wordt op 40 tekens afgekapt. Buiten het
  spel of voor een dode speler gebeurt er niets (`false`).
- **`teleporteer`** zet meteen de serverpositie en stuurt `{ t: 'terug', x, y, z }` naar die speler. De browser zet
  zich daar neer (bestaande `onlineTerug`), zodat de anti-cheat (`MAX_STAP`, 10 blokken per positiebericht) de sprong
  niet terugdraait. Alleen levende spelers in de fase `spel`; onbekende of niet-eindige coördinaten → `false`.
- **`bijEinde(fn)`** wordt door `Lobby.naarUitslag()` aangeroepen **vóór** het verzamelen van de overlevers, nog in de
  fase `spel`. De ramp mag daar via `sctx.dood` spelers doden; daarna loopt de gewone uitslag. De haken worden na die
  ene keer leeggemaakt en verdwijnen ook als de ramp eerder stopt. `naarUitslag()` heeft een `uitslagBezig`-guard,
  zodat een haak die de laatste speler doodt geen oneindige recursie veroorzaakt (die `dood` roept `naarUitslag`
  opnieuw aan, maar dat stopt meteen; de buitenste aanroep maakt de uitslag af). Een fout in een haak wordt gelogd en
  breekt de uitslag niet.

In de **oefenmodus** (`DisasterManager.serverCtx`) doen ze hetzelfde plaatselijk: `dood` → `player.damage(Infinity,
oorzaak)`, `teleporteer` → `player.teleport(x, y, z)`, `bijEinde` wordt bewaard en kan met
`DisasterManager.draaiEindeHaken()` worden uitgevoerd. Er is lokaal geen automatisch ronde-einde, dus verder is het een
veilige no-op.

### Berichten

Alles is gewone JSON; een ramp hoeft niets om te zetten.

| Van → naar | Bericht |
|---|---|
| browser → server | `{ t: 'ramp', id, b }` (via `ctx.naarServer(id, b)`) |
| server → iedereen | `{ t: 'ramp', id, b }` (via `sctx.zend(b)`) |
| server → één browser | `{ t: 'ramp', id, b }` (via `sctx.zendNaar(spelerId, b)`) |
| server → één browser | schadebericht van een ramp, bijv. `{ soort: 'geraakt', doel, door, schade, oorzaak, van: [x,y,z] }` |
| server → iedereen | `{ t: 'dood', id, naam, oorzaak }` (via `sctx.dood`) |
| server → één browser | `{ t: 'terug', x, y, z }` (via `sctx.teleporteer`) |

## Voorbeeld: een ramp die een treffer afhandelt

Browserdeel (`js/rampen/mijnramp.js`):

```js
export function mijnramp() {
  return {
    id: 'mijnramp', naam: 'Mijn ramp', kleur: 'rood', tekst: 'Sla elkaar!',
    start(ctx) {
      ctx.pvp?.registreer('mijnramp', (doelId, c) => {
        c.naarServer('mijnramp', { soort: 'raak', doel: doelId });   // alleen melden; de server controleert
      });
    },
    stop(ctx) { ctx.pvp?.weg('mijnramp'); },
    ontvang(ctx, state, b) {
      // De server stuurt dit alleen naar het doelwit.
      if (b?.soort === 'geraakt' && b.doel === ctx.ikId()) {
        ctx.player()?.damage(b.schade ?? 2, 'mijnramp');   // eigen health; bij 0 meldt de pagina de dood zelf
      }
    },
  };
}
```

Serverdeel (`js/rampen/server/mijnramp.js`):

```js
import { geldigeRaak, magSlaan } from '../pvp-hulp.js';

export function maakServer() {
  return {
    id: 'mijnramp',
    start(sctx, s) { s.cooldowns = new Map(); s.aan = true; },
    tick(sctx, s) { /* bijvoorbeeld de drager van de aardappel bijhouden */ },
    ontvang(sctx, s, spelerId, b) {
      if (!s.aan || b?.soort !== 'raak') return;
      const doel = typeof b.doel === 'string' ? b.doel : '';
      if (!geldigeRaak(sctx, spelerId, doel)) return;          // levend, niet zichzelf, dichtbij genoeg
      if (!magSlaan(s.cooldowns, spelerId, 500)) return;       // niet sneller dan twee keer per seconde
      sctx.zendNaar(doel, { soort: 'geraakt', door: spelerId, schade: 2 });
    },
  };
}
```

## Veiligheid

- De server vertrouwt **geen** schade of doelwit van de browser: hij controleert `geldigeRaak` (levend, afstand) en de
  cooldown, en alleen het doelwit krijgt het schadebericht.
- De gezondheid blijft client-side (afspraak in `plan-multiplayer.md` §2). Een speler die zijn eigen schade negeert of
  een valse klik stuurt, kan nog steeds valsspelen; dat is bekend en geaccepteerd voor de kleine kring. De server
  voorkomt wel onmogelijke posities (`MAX_STAP`), dood op afstand en dode spelers als doelwit.
- Laat een aanvaller nooit rechtstreeks `sctx.dood(doel)` veroorzaken zonder controle; gebruik daarvoor
  `geldigeRaak` + cooldown, of de eigen doodsafhandeling van het doelwit.
- Stuur alleen gewone objecten (strings, getallen, booleans, arrays, objecten); geen `Map`, `Set`, `undefined` of
  functies in een bericht.

## Per ramp

- **Hete aardappel:** `ctx.pvp.registreer` voor het doorgeven; de server houdt de drager bij, controleert met
  `geldigeRaak` + `magSlaan` en stuurt via `zendNaar` "jij hebt de aardappel" / "je gaf hem door". `teleporteer` is
  niet nodig.
- **Zuivering:** PvP staat aan tot de helft over is. De server telt met `sctx.spelers()` en gebruikt `sctx.bijEinde`
  voor "leven er aan het einde nog meer dan de helft, dan sterft iedereen" (via `sctx.dood`).
- **Wisselen:** de server kiest twee spelers en roept `sctx.teleporteer` aan; de browsers krijgen automatisch
  `{ t: 'terug' }` en de anti-cheat laat de sprong staan.
- **Weerwolf:** de server kiest één speler en stuurt hem een rolbericht. Die browser zet `player.snelheid`,
  `player.sprong` en `player.rampImmuun = true`; bij dood, stoppen of een nieuwe rol zet hij ze terug (of laat
  `resetHealth()`/`spawn()` dat doen). `rampImmuun` blokkeert alle schade behalve `val`, `void` en `test`.
  Een klap van de weerwolf heeft oorzaak `weerwolf`, een klap op de weerwolf `weerwolfdood` en een gevecht tussen twee
  gewone spelers `pvp` (met eigen doodsberichten in `disasters.html`).

## Speler-modifiers (`web/disasters/js/player.js`)

| Veld | Standaard | Werking |
|---|---|---|
| `snelheid` | `1` | × de versnelling in `tick()` (lopen, sprinten, lucht; ook zwemmen en lava). |
| `sprong` | `1` | × `PLAYER.jump` (ook de sprong bovenaan een ladder). `PLAYER.sprintJump` (de extra zet vooruit) gaat **niet** mee. |
| `rampImmuun` | `false` | In `damage()`: geen schade als de oorzaak geen `val`, `void` of `test` is (dus ook geen PvP- of rampenschade, ook niet bij `Infinity`). |

`resetHealth()` zet ze alle drie terug; `spawn()` roept dat aan, dus een respawn begint weer gewoon.

## Testen

```bash
node scripts/disasters/test-pvp.js          # de hulpjes, sctx.dood/teleporteer/bijEinde en Pvp
node scripts/disasters/test.js --alleen lobby rampen structuur syntaxis
```

De vier ramp-agents hoeven alleen hun eigen ramp te bouwen en zich aan deze API te houden; `pvp.js` en `pvp-hulp.js`
hoeven ze niet aan te passen.
