# Plan: Stormloop (#9) en Wezens

Bron: de wikitekst die de gebruiker plakte (gaat voor), daarna `onderzoek.md` hoofdstuk 3, 4b en 7b. Getallen die daar niet staan, zijn eigen keuzes. Die komen straks bij "Wijkt af" in `rampen.md`.

Wiki (Stampede): *"A stampede of animals will come barreling through the map at high speed! While STAMPEDE is active, farm animals will fly across the map and destroy blocks in their path. Approximately every 20 seconds red dust and barrier particles will appear around the y-level the stampede will be at. After a short time, a line of animals spanning the width of the map travel horizontally across it, breaking blocks in their path and launching players ahead of them. Stampede is a persistent disaster that will last until the end of the game."* Doodsberichten: "couldn't outrun the Stampede" / "was caught in the middle of a Stampede" / "was trampled during the Stampede".

Uit het onderzoek (7b, 7c): spelers vinden hem te zwaar als je vastzit, en hij sloopt de onderste lagen, waardoor de trappen om te ontsnappen weg zijn. Het wegduwen is de kern, niet de schade. Rood licht samen met Stormloop is wreed (voor de golven later).

## Wezens (`js/wezens.js`, gedeeld, nieuw)

Blokkige dieren zoals in Minecraft, uit een paar boxen per soort. Nu koe, varken en schaap; later zombie, vleermuis en draak met dezelfde code.

- **Soorten** (`SOORTEN`): per soort een lijst delen. Elk deel is een box met een maat, een plek, een draaipunt, een draaias en een zwaai (amplitude en fase). Poten zwaaien om de heup (as x), vleugels later om de schouder (as z), het hoofd licht mee.
  - Koe: lijf 0,9 × 0,8 × 1,4, kop met hoorntjes en snuit, 4 poten van 0,75; zwart-wit gevlekt.
  - Varken: lijf 0,8 × 0,7 × 1,1, kop met snuit, 4 korte poten; roze.
  - Schaap: wollig lijf, grijze kop, wol op de bovenpoten; wit.
- **Tekenen:** per soort één `InstancedMesh`, waarvan de geometrie alle boxen van die soort samen is. Per vertex de attributen `aDraaipunt` (vec3), `aZwaai` (amplitude, fase) en `aAs` (0 = x, 1 = z). De loopanimatie zit in de vertex shader: hoek = amplitude · sin(uTijd · tempo + fase van het wezen + fase van het deel), draaien om het draaipunt (de normaal draait mee). Per instance: `instanceMatrix` (plek, richting, schaal) en `aLoop` (vec2: fase en tempo; tempo 0 = stil). Dus één draw call per soort, 0 als er geen zijn.
- **Materiaal:** `MeshLambertMaterial` met `onBeforeCompile` (scènelicht en mist zoals de rest), een kleine pixelatlas uit een canvas (`NearestFilter`) met per deel een eigen pixeltextuur (vlekken, snuit, ogen, wol), geen schaduw, niet in GTAO.
- **Vaste bovengrens:** per soort `max` instances (standaard 128), vooraf gemaakt. Geen allocaties per frame.
- **API** (`ctx.wezens`, de pagina maakt hem en zet `group` in de scène):
  ```js
  const wezens = new Wezens({ max: 128 });   // group, klaar (de pagina zet klaar = true na het compileren)
  wezens.zet(id, kudde)   // een kudde tonen (id: 'stormloop', later 'draken', ...), of null = weg
  wezens.update(dt, alpha) // elk frame: vult per soort de matrices uit alle kuddes, vloeiend tussen de ticks
  // kudde = { n, soort: Uint8Array (index in SOORT_NAMEN), x, y, z, px, py, pz, hoek, schaal, fase, tempo: Float32Array }
  //   y = onderkant van de poten, hoek = looprichting (0 = +x, tegen de klok in van boven gezien), vooraf gemaakt door de ramp
  ```
  Tot `klaar` staat elke soort met `count = 1` zichtbaar, zodat de shader meecompileert (zoals `effecten`).
- **Testen:** `?test=wezens` op de pagina zet een rijtje van elke soort lopend bij de spawn (voor screenshots).

## Stormloop (#9, primair, blijvend)

- **Ritme:** 2 s na de start de eerste waarschuwing, daarna elke 18–22 s een nieuwe (vanaf het begin van de vorige waarschuwing; nooit terwijl er nog een kudde loopt).
- **Richting:** een van de vier richtingen (+x, −x, +z, −z). De kudde begint net buiten de map en loopt naar de overkant; de rij beslaat de volle breedte (dwars op de richting).
- **Hoogte** (`y0` = onderkant van de dieren, waar je zou staan): 50% de hoogte van de voeten van de speler (als die leeft), anders een hoogte waarop je kunt staan: een willekeurige kolom, een willekeurige y met een vast blok eronder en lucht erin (zo kiest hij de straat (y ±12), het plateau (y ±43) of een verdieping, niet alleen de daken).
- **Waarschuwing (3 s, wiki: "red dust and barrier particles ... around the y-level"):**
  - Rood stof (vonken-pool, rood, niet opstijgend maar langzaam in de looprichting drijvend) in de sleepsleuf (y0 − 2 … y0 + 2): rond de speler binnen ±24 blokken (±30 per tick) en langs de rand waar hij vandaan komt.
  - Barrièredeeltjes: het rode bordje met een schuine streep (zoals de barrier-particle van Minecraft), billboards op elke laag van de sleepsleuf (y0 − 2 … y0 + 2) in een raster van 6 blokken rond de speler, alleen in lucht, 3 s zichtbaar.
  - Actiebalk: "STORMLOOP! Hoogte y 43 (jij: 44) · komt van ← links" met een pijl ten opzichte van waar je kijkt (elke tick bijgewerkt). Melding bij de start van de waarschuwing.
- **De kudde:**
  - Per plek over de breedte (elke 1,5 blok) 3 dieren (±0,75 jitter), willekeurig koe 40%, varken 30%, schaap 30%; elk dier op een willekeurige hoogte in de 5 lagen (y0 − 2 … y0 + 2), dus geen strakke rij maar overal en nergens. De voorkant verspringt 0–1,5 blok. Bij 114 breed zijn dat ±210 dieren (hooguit 256).
  - Snelheid 0,6 blok per tick (12 blok/s, "at high speed"): sprinten (±5,6 blok/s) is te traag ("couldn't outrun"). De map over in ±9 s.
  - Ze vliegen in de 5 lagen rond y0 (wiki: "fly across the map", "travel horizontally"), met galopperende poten en een klein hupje.
- **Slopen (wiki: "breaking blocks in their path"):**
  - Elke keer dat de voorkant een nieuwe lijn passeert: een TNT-golf. Per strook van 16 kolommen ontploffen per lijn 4 kleine explosies (straal 3,4) op willekeurige blokken in de 5 lagen rond y0 (y0 − 2 … y0 + 2); alles binnen de straal vliegt weg met een rafelige rand (geen lucht, vloeistof of onbreekbaar), dus gaten en pilaren in plaats van een platte laag (10 dec 2026; was een band met een breekkans per laag). Een plant bovenop gaat mee als de bovenste laag van die kolom weg is. De explosiepunten dicht bij een speler (binnen 40 blokken, hooguit 6 per bericht) gaan als `knal`-bericht naar de browser, die ze als echte explosie tekent (vuurbal, rook, brokstukken).
  - **Licht in kleine groepen:** de breedte is verdeeld in stroken van 16 kolommen. Elke strook verzamelt zijn lijnen; elke tick gaat hooguit **één strook** in één `ctx.change` (een wijziging kost vast ±3,5 ms, en het licht wordt gerekend van y 0 tot y0 + 17 rond het vak, dus een rij over de volle breedte in één keer kost veel). Voorrang: de strook die het langst wacht, × 4 als hij binnen 32 blokken van de speler is; een strook wacht hooguit 8 lijnen (dan gaat hij zeker). Zo verdwijnen de blokken bij jou meteen en verder weg hooguit ±0,7 s na de kudde. Lege stroken kosten niets.
  - Brokken: per wijziging een paar brokstukken (`effecten.brokken`, hooguit 6) die in de looprichting wegvliegen.
- **Speler (wiki: "launching players ahead of them"):**
  - Geraakt als de voorkant van de kudde je passeert en je lijf (van voeten tot hoofd) de laag y0 − 0,5 tot y0 + 1,8 raakt. Je wordt weggeslingerd in de looprichting (`player.knockback`, 1,2 vooruit en 0,7 omhoog: ±3 blokken hoog, dus de kudde loopt meestal onder je door) en krijgt **2 hartjes** schade (`'stormloop'`). Daarna 1 s niet opnieuw te raken.
  - Doodsberichten: "kon de Stormloop niet ontlopen" / "werd midden in een Stormloop gevangen" / "werd vertrapt tijdens de Stormloop". `oorzaak()` zet een dood door val of leegte binnen 8 s na een treffer op naam van de Stormloop.
- **Overal te merken:**
  - De waarschuwing komt rond de speler, waar hij ook staat en kijkt (stof, bordjes, actiebalk met pijl).
  - **Gedreun:** zolang de kudde loopt, trilt het beeld naar de afstand tot de voorkant (loodrecht op de rij, plus het hoogteverschil): binnen 8 blokken flink (1,3), 20 blokken 0,6, 40 blokken 0,25, verder 0,1 (zoals de wind van de Tornado: in stappen, niet over de hele map heftig). Actiebalk tijdens het lopen: "De kudde komt eraan! ←" met de afstand.
  - **Stof:** bruine stofwolken achter de voorkant (rook-pool, hooguit 6 per tick, verdeeld over de breedte, de helft binnen 20 blokken van de speler).
- **Stoppen:** kudde weg (`wezens.zet('stormloop', null)`), waarschuwing en stof weg, wachtende stroken nog in één keer slopen; wat weg is blijft weg.

## Effecten (`js/effecten.js`, nieuw)

- `barriere(x, y, z, duur)`: een billboard (vlak, altijd naar de camera) van 0,8 blok met een pixeltextuur van het barrier-bordje (rood rondje met een schuine streep, 16 × 16), eigen InstancedMesh, hooguit 512 (een stapel van 5 per rasterpunt, over de hele sleepsleuf), licht pulserend, 0 draw calls zonder.
- `stofRood(x, y, z, vx, vz)`: rood stof (de vonken-pool met rode kleur, nauwelijks opstijgend, drijft met vx/vz, ±1 s).
- `stofwolk(x, y, z, vx, vz)`: een bruine stofwolk (rook-pool, iets bruiner via een kleur per instantie als dat goedkoop kan, anders gewone rook) die laag blijft en in de looprichting meedrijft.

## Prestaties (doel: geen gemiste frames, ramp p95 zo laag mogelijk)

- Per tick: hooguit 256 dieren verplaatsen (getallen in typed arrays), een nieuwe lijn scannen (per strook 4 explosiepunten zoeken en de band van 16 × 5 cellen controleren), hooguit één `ctx.change` (één strook van 16 × hooguit 8 × 5). Doel: ramp p95 < 5 ms tijdens een kudde, < 0,3 ms ertussen; zwaarste tick < 8 ms.
- Beeld: 3 draw calls voor de dieren (shader-animatie, CPU alleen matrices), 1 voor de bordjes.
- Pas op met het plateau (y ±43): daar is het licht per strook duurder (van y 0 tot 60). Meten op beide hoogtes; is het te duur, dan smallere stroken op hoogte.
- Meten op de echte GPU (`--use-angle=gl`, scratchpad `serve.mjs` en `cdp.mjs`): 2 kuddes, speler buiten op de straat en op het plateau.

## Verdeling

- **Subagent A (sonnet):** `js/wezens.js` (nieuw): soorten, geometrie, shader, `Wezens`.
- **Subagent B (sonnet):** `js/rampen/stormloop.js` (nieuw): ritme, hoogte, waarschuwing, kudde, slopen, speler, doodsberichten.
- **Subagent C (sonnet):** `js/effecten.js`: `barriere`, `stofRood`, `stofwolk`.
- **Ik (hoofdsessie):** de pagina (`disasters.html`: `Wezens` maken en tekenen, `ctx.wezens`, registreren, doodsberichten, `?test=wezens`), testen, meten, `rampen.md`, committen.
