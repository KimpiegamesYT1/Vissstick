# Plan: Tornado (#12) en Zonnevlam via het vuur

Bron: de wikitekst die de gebruiker plakte (gaat voor), daarna `onderzoek.md` hoofdstuk 3, 4b en 7b. Getallen die daar niet staan, zijn eigen keuzes. Die komen straks bij "Wijkt af" in `rampen.md`.

Wiki (Tornado): *"A whirlwind rips through the area! While TORNADO is active, a large spinning cone of blocks randomly moves through and destroys the map. As the tornado moves, it picks up and launches blocks which are also added to the tornado. Although it doesn't deal any direct damage, the tornado picks up launches players who are too close, likely killing them with fall damage. A wooshing sound plays when the tornado is close to warn nearby players. Tornado is a persistent disaster and will last until the end of the game."* Doodsberichten: "was caught in the eye of a Tornado" / "was spun around by a Tornado".

Uit het onderzoek: afstand houden en zacht landen (water, slijm) zijn de tegenzetten (hoofdstuk 3). Na een tornado zitten spelers vaak vast in gaten (7b). Tornado was bij Hypixel zwaar voor sommige spelers (7b), dus de prestaties moeten goed zijn.

## Tornado (#12, primair, blijvend)

- **Pad:** hij begint op een willekeurige plek aan de rand van de map en trekt van doel naar doel. Een doel is in 30% van de gevallen een kolom binnen 12 blokken van de speler (zodat hij je ook echt opzoekt), anders een willekeurige kolom waar iets staat (`world.roofAt`), minstens 40% van de kaartmaat van hem vandaan, zodat hij kris-kros over de hele map trekt. Hij draait hooguit 3° per tick naar het doel, met een lichte slinger, zodat de baan rond loopt en niet in rechte lijnen. Is het doel binnen 2 blokken, dan kiest hij een nieuw doel.
- **Snelheid:** 0,12 blok per tick (2,4 blok/s). Sprinten (±5,6 blok/s) is sneller, dus wie hem op tijd ziet kan weg.
- **Grootte:** de trechter is 45 blokken hoog (vanaf de grond onder het midden), onderaan 2,5 blokken breed (straal) en bovenaan 13. De bovenkant loopt wat achter het midden aan, dus de trechter buigt. De grondhoogte (`bodem`) volgt de grond onder het midden geleidelijk (10% per tick), zodat hij niet springt bij een gebouw.
- **Blokken opzuigen:**
  - In een cilinder rond het midden: straal 3,5 op de grond, 5 op 30 blokken hoogte. Per tick 3 pogingen: een willekeurige kolom in de cilinder, een willekeurige hoogte tussen de ondergrens en het dak, en dan hooguit 6 blokken omlaag tot het eerste blok dat weg mag (geen lucht, vloeistof of onbreekbaar).
  - Ondergrens: de grond onder die kolom min 2. De grond per kolom komt uit de grote aaneengesloten dakvlakken (het terrein: straat, plateau, met hun eigen hoogte); een gebouw krijgt de hoogte van het dichtstbijzijnde terrein, via de buren tussen de vlakken (BFS, dus ook als het aan een ander gebouw vastzit en nergens direct aan de straat grenst): de grond waar het op staat en niet het dak. Zo maakt hij een geul en gaan gebouwen kapot, maar graaft hij geen gat tot de leegte, en blijft hij niet op brede daken staan.
  - Weghalen: elke 2 ticks één `ctx.change` met hooguit 6 blokken, die allemaal binnen ±5 blokken van het midden liggen (dus licht over een klein gebied). Chunks bezinken kort (60 ms), zodat je de blokken echt ziet verdwijnen.
- **Rondvliegende blokken (wiki: "picks up and launches blocks which are also added to the tornado"):**
  - Elk weggehaald blok vliegt mee in de trechter. Een vaste bovengrens van **100** tegelijk (vooraf gemaakt, geen allocaties). Is de lijst vol, dan verdwijnt het blok met een paar kruimels.
  - Eerst draait het 2–5 s in een spiraal omhoog: de hoek loopt met 0,25–0,4 rad per tick, de hoogte met 0,2–0,35 blok per tick, de straal volgt de trechter. Daarna wordt het weggeslingerd (langs de draairichting en naar buiten, 0,6–1 blok per tick) en valt het met zwaartekracht. Waar het landt (vast blok of onder y 0) verdwijnt het met een paar stukjes. Het zet geen blok neer: dat zou veel licht en chunks kosten, en de wiki zegt niet waar ze blijven.
  - Geen schade aan de speler (wiki: geen directe schade).
- **Speler (wiki: "picks up launches players who are too close, likely killing them with fall damage"):**
  - Alleen als de speler in de hoogte van de trechter is (van `bodem` − 4 tot `bodem` + 45).
  - **Meetrekken:** binnen 10 blokken (horizontaal) een trek naar het midden, plus een duw langs de draairichting. Hoe dichterbij, hoe sterker (kwadratisch). Aan de rand kun je nog wegsprinten, op 4 blokken nauwelijks nog.
  - **Opgepakt:** binnen 2,5 blokken van het midden ben je gevangen. Je draait in een spiraal (straal 2) omhoog, met 0,6 blok per tick (12 blok/s), tot 28–36 blokken boven de grond. Dan word je weggeslingerd: 1,1 blok per tick langs de draairichting en naar buiten, plus een beetje omhoog. Tijdens het draaien zet de ramp elke tick `player.vel` zelf, dus lopen helpt niet. Na het wegslingeren kan hij je 2 s niet opnieuw pakken.
  - **Schade:** geen directe schade. De val doet het werk: 30 blokken is ±13 halve hartjes (valschade bij ons is 0,5 per blok boven 4). Water en slijm vangen de val op, zoals de wiki-tactiek.
  - **Doodsbericht:** `oorzaak()` zet een dood door val of leegte binnen 10 s na het wegslingeren op naam van de Tornado: "werd gevangen in het oog van een Tornado" / "werd rondgeslingerd door een Tornado".
- **Beeld (`ctx.effecten.tornado(t)`, nieuw):**
  - **Trechter:** twee open kegels (binnen en buiten) met een eigen shader. Daarin draaien spiraalstrepen van stof (ruis die omhoog en rond schuift met `uTime`, tegen elkaar in), grijsbruin en half doorzichtig, met zachte randen. De kegel buigt (de top volgt `t.topX/topZ`). Geen schaduw, niet in GTAO, en weinig mist, zodat je hem van ver ziet.
  - **Stof in de trechter:** ±300 stofdeeltjes die rond het midden draaien. Hun baan rekent de vertex shader uit (per deeltje een zaadje: hoogte, straal en fase), dus de CPU doet er niets voor. Eén draw call.
  - **Stofwolk onderaan:** een paar bruine rookpluimen per tick rond de voet (de rook-pool).
  - **Rondvliegende blokken:** één InstancedMesh (hooguit 100), blokjes van 0,5–0,9 in de kleur van het blok (`info.color`, Lambert zoals de brokstukken), die tollen. Vloeiend tussen de ticks (vorige → huidige stand, `alpha`).
  - Samen 4 draw calls als de tornado er is, 0 als hij er niet is. Shaders vooraf compileren (zoals de rest).
- **Overal te merken (eis van de gebruiker):**
  - De trechter is 45 hoog en dus bijna overal op de map te zien.
  - Een donkere, groengrijze stormlucht (`ctx.lucht.tint(0x5d635a, 0.9, 1)`).
  - **Wind rond de speler** (`ctx.effecten.wind(dx, dz, sterkte)`, nieuw): lichte, uitgerekte stofstreepjes en een paar blaadjes die rond de camera voorbij waaien (hooguit 160, één InstancedMesh, beweging in de shader). De richting is langs de draairichting van de tornado (dus om hem heen), de sterkte groeit van 0,3 ver weg naar 1 dichtbij. Zo voel je waar hij is, ook als je de andere kant op kijkt.
  - **Schudden:** binnen 30 blokken trilt het beeld continu (`effecten.schud` elke tick ophogen): op 30 blokken nauwelijks, op 10 blokken duidelijk en in de trechter flink (de gebruiker: "dichtbij mag flink").
  - **Waarschuwing (in plaats van het wooshgeluid):** binnen 20 blokken een melding in de actiebalk "De Tornado komt eraan!" (⏸ het wooshgeluid zelf, als er geluid is).
- **Stoppen:** de trechter, de rondvliegende blokken en de wind verdwijnen, de lucht wordt weer normaal, een gevangen speler valt.

## Zonnevlam via het vuur (kleine extra)

Brandbare blokken bovenaan een kolom in de zon gaan nu niet meer meteen weg. Als hun dosis vol is, roept de Zonnevlam `ctx.vuur.ontsteek(x, top - 1, z, 'zonnevlam')` aan. Dan branden ze echt (vlammen, rook, uitspreiden, schade als je erin staat) en zijn ze na het opbranden weg. Lukt aansteken niet (het vuur zit vol of het blok brandt al), dan gaat het brandbare blok niet weg, en het probeert het later opnieuw. Niet-brandbare blokken (steen, metaal) gaan weg zoals nu. Het doodsbericht van brand door de Zonnevlam is dat van de Zonnevlam (dat bestaat al).

## Prestaties (doel: geen gemiste frames, ramp p95 zo laag mogelijk)

- Per tick: 3 pogingen om een blok te zoeken (hooguit 6 cellen omlaag), hooguit 100 vliegende blokken bijwerken (getallen in een vaste lijst), plus een paar afstanden voor de speler. Doel: ramp p95 < 1 ms buiten de ticks met weghalen.
- Weghalen: elke 2 ticks hooguit 6 blokken dicht bij elkaar in één `ctx.change`. Doel: zwaarste ramp-tick < 6 ms (zoals een meteorinslag).
- Beeld: alles in de GPU (trechter, stof, wind) of één InstancedMesh met hooguit 100 matrices (blokken).
- Meten op de echte GPU (`--use-angle=gl`, scratchpad `serve.mjs` en `cdp.mjs`): 15 s Tornado met de speler buiten en de tornado vlakbij, frame p95, ramp p95, zwaarste frame en het aantal gemiste frames.

## Verdeling

- **Subagent A (sonnet):** `js/effecten.js`: `tornado(t)` (trechter, stof, blokken), `wind(dx, dz, sterkte)`.
- **Subagent B (sonnet):** `js/rampen/tornado.js` (nieuw): pad, opzuigen, blokken, speler, doodsberichten via `oorzaak()`.
- **Ik (hoofdsessie):** de Zonnevlam-aanpassing, de pagina (`disasters.html`: registreren, doodsberichten, shaders vooraf compileren), testen, meten, `rampen.md`, committen.

### Afspraak tussen A en B: het object `t` dat `effecten.tornado(t)` krijgt (of `null` = weg)

De ramp schrijft het elke tick, het beeld leest het elk frame (alpha = hoe ver tussen twee ticks):

```js
t = {
  x, z, px, pz,          // midden van de voet (nu en vorige tick)
  bodem,                 // y van de voet
  hoogte: 45, rOnder: 2.5, rBoven: 13,
  topX, topZ,            // waar de top boven staat (buigt mee, loopt achter het midden aan)
  draai: 1,              // draairichting: 1 = tegen de klok in van boven gezien, -1 = met de klok mee
  blokken: [             // hooguit 100, hergebruikte objecten; alleen de eerste `nBlokken` tellen
    { x, y, z, px, py, pz, kleur /* THREE.Color uit world.info */, s /* grootte */, rot /* zaadje */ },
  ],
  nBlokken,
}
```
