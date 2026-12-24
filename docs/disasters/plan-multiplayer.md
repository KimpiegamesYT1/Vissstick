# Plan: multiplayer (fase 5) en het rondeverloop

Doel: één openbare lobby waarin iedereen steeds meespeelt. Eerst moet het **systeem** werken: verbinden, map stemmen, laden, spawnen,
verspreiden, spelen, doodgaan, toeschouwen, punten. De rampvolgorde en de speltijden komen later. Tot die tijd start je rampen en
fases met een **testmenu**.

## 1. Afspraken (van de gebruiker, 9 dec 2026)

- **Eén openbare lobby**, maximaal **20 spelers**. Er loopt altijd één spel zolang er minstens 1 speler is.
- **Iedereen kan meedoen**, ook zonder login (dan speel je als gast en krijg je geen punten). **Ingelogde spelers hebben
  altijd voorrang:** is de lobby vol, dan maakt een gast plaats (een bot maakt ook plaats). **Gasten die inactief zijn
  (5 minuten geen bericht) worden verwijderd**; ingelogde spelers worden nooit om inactiviteit gekickt.
- **Punten** alleen als er bij de start van het spel **minstens 2 deelnemers** waren: **200 punten** voor wie tot het einde overleeft.
- **Dood** = je wordt **toeschouwer** in het midden van de kaart, tot de volgende ronde begint.
- **Onzichtbare muur** rond de map, ook voor toeschouwers: niemand komt ver uit de wereld.
- **Verloop:** site openen → (mobiel: "Start mobiele weergave" = volledig scherm + liggend) → **map stemmen (20 s; heeft iedereen gestemd, dan telt de klok 2× zo snel af)**, tegels met
  een preview in de stijl van een server-navigator (zie hieronder) → iedereen op **één centrale plek** in de map → **10 s
  verspreiden** (joinen mag nog; valschade staat dan uit, zodat een val van je spawnpunt je niet doodt — dat staat nergens
  op het scherm) → **spel** (wie dan joint wordt toeschouwer en wacht op de volgende ronde).
- **Taakverdeling:** de **server bepaalt de wereld en de rampen**. De browser mag zelf dingen uitrekenen waar dat goed kan.
- Het testmenu was er om het spel te bedienen. Het is inmiddels weg; de golven kiezen de rampen automatisch.

## 2. Wie rekent wat uit

| Server (de waarheid) | Browser (zelf uitrekenen) |
|---|---|
| Rondefases en timers, wie meedoet, wie levend is | Eigen beweging en natuurkunde (zoals nu, 20 ticks/s) |
| Welke map (stemmen), spawnplek, midden van de kaart | Eigen schade en doodgaan: de browser meldt `dood(oorzaak)` aan de server |
| Blokwijzigingen (later: rampen), naar iedereen gestuurd | Al het beeld: chunks, licht, effecten, wezens, geluid |
| Rampen starten/stoppen, met een seed voor toeval (later) | Andere spelers tekenen en vloeiend tussen updates in laten bewegen |
| Punten (`casino.addBalance`), alleen op de server | De onzichtbare muur (de server controleert het ook) |
| Controle op posities: snelheid, buiten de muur → terugzetten | |

**Waarom de browser zijn eigen speler blijft bewegen:** de besturing voelt dan direct aan, zonder vertraging. De natuurkunde
bestaat al en werkt. Server en browser zouden anders dezelfde natuurkunde dubbel moeten draaien.

**Risico:** wie valsspeelt, kan een dood verzwijgen en zo 200 punten halen. Voor nu nemen we dat voor lief: het is een kleine kring
en de server let op onmogelijke posities. Later kan de server zelf ook de schade uitrekenen bij rampen waar dat makkelijk is
(Overstroming: onder de waterlijn; Atoombom: in het vlak; De vloer is lava).

## 3. Server

- **Waar:** in het botproces. De bestaande `http`-server in `bot.js` krijgt een `upgrade` voor `/disasters/ws` (pakket `ws`, zit al
  in het project). Code in `modules/disasters/` (lobby, ronde, map, protocol). De server heeft de wereld nodig als **kale data**
  (blokken als `Uint8Array`, `getBlock`, dakkaart), zonder Three.js: een `world`-kern die zowel de server als de browser kunnen
  gebruiken. Mappen inlezen gebeurt met de `decodeMap` die de converter al heeft.
- **Inloggen:** met de casino-cookie `rk_session` (`getUser`), net als de andere casinospelen. Zonder login krijg je de
  loginmelding. `/disasters` komt in `LOGIN_TARGETS`. Opent iemand een tweede tabblad, dan gaat de oudere verbinding dicht.
- **Belasting:** 20 ticks/s, alleen arrays en berichten (geen meshes of licht op de server). Dat is licht genoeg voor de
  hoofdthread. Wordt het later met rampen te zwaar, dan verhuist de ronde naar een `worker_thread` (de kern staat dan al los).
- **Berichten:** JSON voor gebeurtenissen (fase, stemmen, dood, uitslag) en binair voor posities (per speler id + vlaggen +
  x/y/z in 1/64 blok + yaw + pitch, 11 bytes). Posities 20 keer per seconde. 20 spelers kost dan per speler ±4,6 KB/s
  binnenkomend (±4,8 KB/s inclusief eigen positie), dat is goed te doen.
- **Herverbinden:** valt iemand tijdens het spel weg, dan houdt de server zijn plek 10 s vast. Komt hij niet terug, dan telt
  hij als dood ("verliet het spel").

## 4. Rondeverloop (toestanden op de server)

```
WACHTEN ──(1e speler)──▶ STEMMEN 20 s ──▶ LADEN ──▶ VERSPREIDEN 10 s ──▶ SPEL ──▶ UITSLAG 8 s ──▶ STEMMEN …
   ▲                                                                                     │
   └──────────────────────────────(niemand meer verbonden)──────────────────────────────┘
```

- **WACHTEN:** geen spelers, de server doet niets.
- **STEMMEN (20 s):** iedereen ziet het mapmenu en kiest een map. Gelijke stand: willekeurig. Niemand gestemd: willekeurig.
  Met één map staat die ene tegel er gewoon.
- **LADEN:** iedereen laadt de gekozen map (downloaden, chunks bouwen, shaders). De server wacht tot iedereen "geladen" meldt,
  of hooguit 20 s. Wie dan nog laadt, komt erbij zodra hij klaar is (in VERSPREIDEN als speler, daarna als toeschouwer).
  De map in de browser bewaren: dezelfde map in de volgende ronde hoeft niet opnieuw gedownload te worden, alleen teruggezet naar
  de oorspronkelijke blokken.
- **VERSPREIDEN (10 s):** iedereen staat op het **centrale spawnpunt** en mag rondlopen. Nieuwe spelers mogen nog joinen en
  verschijnen ook daar. Spelers kunnen elkaar niet duwen (geen botsing tussen spelers), anders staat iedereen in de knoop.
- **SPEL:** deelnemers = wie er bij de start was. Joinen kan alleen nog als toeschouwer. De server kiest de rampen in
  **3 golven** (zie §11); de beheerder kan daarnaast rampen aan/uit zetten (menu M). Het spel eindigt na **3:00** of als er
  niemand meer levend is.
- **UITSLAG (8 s):** wie overleefde, en wie punten kreeg (alleen bij ≥ 2 deelnemers: 200 punten per overlever, via
  `casino.addBalance(id, naam, 200, 'Disasters overleefd')`). Daarna weer STEMMEN.

## 5. Spelers, toeschouwers en de muur

- **Andere spelers:** een blokkig spelermodel via `wezens.js` (nieuwe soort `speler`, met loop- en armanimatie), met een
  naamkaartje erboven (één canvas-textuur per speler, alleen bij joinen gemaakt). Elke browser tekent de anderen ±100 ms in het
  verleden en laat ze vloeiend tussen twee updates bewegen.
- **Toeschouwer:** vliegt vrij overal (binnen de onzichtbare muur, ook door blokken), kan niet doodgaan en is voor levende
  spelers **helemaal onzichtbaar** (de server stuurt hun posities niet eens naar levende spelers). Toeschouwers zien elkaar wel,
  doorzichtig. Start in het midden van de kaart, boven het hoogste dak.
- **Toeschouwer-balk:** zijn er nog **minder dan 10** levende spelers, dan staat onder de hartjes een balk zoals de hotbar van
  Minecraft met hun gezichten (Discord-profielfoto) op de toetsen **1–9 en 0** (op mobiel: tikken). Een toets of tik teleporteert
  je naar die speler (achter en iets boven hem, kijkend in zijn richting). Wie doodgaat, verdwijnt uit de balk en de rest schuift
  op; het nummer staat klein in de hoek van elk vakje en de naam verschijnt boven de balk als je erop wijst of hem kiest.
- **Centraal spawnpunt / midden van de kaart:** een markeerblok in de converter (`markers.midden`, bijvoorbeeld `jigsaw`, zelfde
  aanpak als de andere markeerblokken). Zonder markeerblok: het spawnpunt dat het dichtst bij het midden van de map ligt.
  Het Complex: `markers.midden = [32.5, 13, 52.5]` (midden van de lobby, voor de plantenbak tussen de twee trappen), met de
  hand in `complex.vdm` gezet. De converter kent sinds stap 3 het markeerblok **`jigsaw`** (`/give @s jigsaw`): zet er één
  in de bronwereld vóór je Het Complex opnieuw converteert, anders valt het midden terug op het dichtstbijzijnde spawnpunt.
- **Spelen zonder login (gast):** de server maakt automatisch een gast aan (`Gast 1234`) als je geen geldige sessie hebt;
  `?gast=Naam` geeft een gast met een eigen naam (ook naast je eigen account in een tweede tabblad). Gasten krijgen
  geen punten en tellen niet mee voor het minimum van 2 deelnemers. Ze hebben geen voorrang: bij een volle lobby sluit de
  server de gast die het langst niets deed (code 4003). Een gast die `gastInactief` seconden (standaard 300) geen bericht
  stuurt, gaat eruit (code 4004); de browser laat dan "Te lang inactief" zien en verbindt niet opnieuw.
  Toeschouwers (dood of tijdens het spel binnengekomen) worden nooit om inactiviteit gekickt, ook gasten niet.
  Een levende speler die tijdens `spel` zijn tabblad op de achtergrond heeft (de browser pauzeert dan de spellus, dus
  hij loopt geen schade op) wordt gekickt met sluitcode 4006: een gast na `achtergrond` seconden
  (10 s), wie is ingelogd pas na `achtergrondLid` seconden (60 s; 24 dec 2026).
- **Onzichtbare muur:** het kader van de map plus 4 blokken aan elke kant, en hooguit 24 blokken boven het hoogste blok. In de
  speler-natuurkunde is het een botsing zoals tegen een blok (ook bij vliegen). De server zet spelers die er toch buiten komen
  terug. Onder de map blijft de leegte (void) zoals nu.

## 6. Menu's en schermen

Alle menu's komen uit **één menusysteem** (`js/menu.js`): dezelfde stijl, toetsenbord, muis en touch, in- en uitschuiven. De
schermen:

1. **Startscherm:** op pc eerst klikken op "Klik om te spelen" (dat neemt de muis over, pointer lock); op mobiel
   "Start mobiele weergave" (volledig scherm + liggend, bestaat al in `js/mobiel.js`). Hier maakt de browser ook de verbinding.
2. **Mapstemmen:** navigator-stijl zoals de voorbeeldafbeelding: titel in pixelletters met een sluitknop (de titel kan
   `pixeltekst.js` gebruiken), tegels met een dikke gekleurde rand, een preview-afbeelding en de mapnaam in pixelletters, het
   aantal stemmen op de tegel en een balk met de resterende seconden. Je eigen stem is duidelijk te zien.
3. **Laadscherm:** de bestaande laadbalk, met "wachten op andere spelers (3/5)".
4. **Tijdens het spel:** de huidige HUD; het scoreboard krijgt echte waarden (tijd over, spelers levend). Aftellen van het
   verspreiden in de titel.
5. **Toeschouwer:** een balk "Je kijkt toe tot de volgende ronde".
6. **Uitslag:** de bestaande `hud.demoResults()` met echte data.
7. **Chat:** de bestaande casino-chat, in het spel te openen met **T** zoals in Minecraft (Enter verstuurt, Escape sluit).
   Spelers en toeschouwers praten gewoon met elkaar.
8. **Testmenu (vervallen):** dit was een extra tabblad in het rampenmenu op M. Het menu is inmiddels weg; de server
   kiest de rampen via de golven. Voor tests blijven de admin-berichten bestaan (fase, timers, ramp starten/stoppen, bots).

**Map-previews:** een script maakt per map een screenshot met headless Chromium (vaste camera, mooie hoek) en slaat het op als
`web/disasters/maps/<id>.webp`. Zo hoeft het stemmenu geen 3D-wereld te laden.

## 7. Werelden laden (browser)

Nu laadt de pagina meteen één vaste map. Dat wordt:
- **Pagina laden** = alleen de engine, het menu en de verbinding, nog geen map.
- **Map laden op verzoek:** `.vdm` downloaden (bewaard per map-id), wereld bouwen, shaders voorbereiden. Laadbalk zoals nu.
- **Wisselen van map:** de oude wereld helemaal opruimen (geometrie, texturen, wezens, effecten, rampen stoppen) en dan de nieuwe
  bouwen. Controleren dat het geheugen na een paar wissels niet blijft groeien.
- **Opnieuw dezelfde map:** blokken terugzetten naar het origineel (kopie van de gedecodeerde blokken) en alleen de veranderde
  chunks opnieuw bouwen.
- **Laat binnenkomen:** wie tijdens het spel joint, krijgt de map plus alle blokwijzigingen sinds de start (de server houdt die
  lijst bij), en past ze toe voordat hij als toeschouwer verschijnt.

## 8. Stappen (één voor één, elk met een test)

1. ✅ (9 dec 2026) **Server-skelet:** de WebSocket op `/disasters/ws` met login, de lobby met fases en timers, en het verzenden van de toestand.
   Getest met een Node-script dat meerdere nep-browsers laat verbinden.
2. ✅ (9 dec 2026) **Menusysteem en wereld laden:** startscherm, mapstemmen (navigator-stijl, preview-script), laadscherm, map laden, wisselen en
   terugzetten. De pagina volgt de fases van de server.
3. ✅ (9 dec 2026) **Elkaar zien:** posities heen en weer, spelermodel met naamkaartjes, vloeiend bewegen; centraal spawnpunt
   (`markers.midden`); onzichtbare muur.
4. ✅ (9 dec 2026, al gebouwd in stap 1–3) **Ronde afmaken:** dood → toeschouwer; laat joinen → toeschouwer; einde van de ronde, uitslag en punten (≥ 2 deelnemers,
   200 per overlever); herverbinden.
5. **Testmenu + nep-spelers:** het hele verloop met 1 echte speler testen, en een belastingtest met 20 (nep-)spelers: bandbreedte,
   CPU van de bot, fps in de browser.
6. ✅ (10 dec 2026: alle 23 rampen; rampvolgorde en golven nog niet) **Rampen naar de server:** per ramp de **logica** (welke blokken, wanneer, waar wezens zijn) en het **beeld** splitsen.
   De server stuurt blokwijzigingen en gebeurtenissen; de browser tekent. Ramp voor ramp, te beginnen bij de eenvoudige
   (Overstroming, Zuurregen, De vloer is lava). Daarna de rampvolgorde, golven en de multiplayer-rampen (Hete aardappel,
   Zuivering, Wisselen, Weerwolf, en bij Zombies "wie doodgaat wordt zombie").
7. ✅ (10 dec 2026) **Rampvolgorde en golven** zoals Hypixel (§11). Test: `node scripts/disasters/test-golven.js`.
8. ✅ (10 dec 2026, de vier PvP-rampen) **Multiplayer-rampen:** Hete aardappel, Zuivering, Wisselen en Weerwolf (plus de
   gedeelde PvP-basis in `web/disasters/js/pvp.js` + `js/rampen/pvp-hulp.js`, zie `pvp.md`). "Wie doodgaat wordt zombie"
   (`nieuweZombie` in `rampen/server/zombies.js`) hoort bij de Zombie-apocalyps en valt buiten deze vier.

## 9. Beslist (9 dec 2026)

- Chat: de casino-chat, met T te openen zoals Minecraft; toeschouwers en spelers praten met elkaar.
- Levende spelers zien toeschouwers helemaal niet; toeschouwers vliegen overal.
- Spelermodel: een blokkig poppetje zoals Minecraft, met de Discord-profielfoto als gezicht en eventuele casino-skins
  (`skins.js`) in 3D erboven (stap 3).
- PvP: alleen tijdens rampen die het aanzetten (Zuivering, Hete aardappel, Weerwolf); verder kun je elkaar niet raken of duwen.
- Hosting: de bot draait in een LXC-container achter een Cloudflare-tunnel (cloudflared). Die laat WebSockets standaard door;
  in stap 1 testen we het via de echte URL.
- Speltijd: zoals Hypixel, 3 minuten met 3 golven (§11, 10 dec 2026).

## 10. Stand

- **Stap 1 klaar:** `modules/disasters/lobby.js` (fases, stemmen, laden, verspreiden, spel, uitslag, terugkomen, punten,
  bots, beheer) en `modules/disasters/server.js` (WebSocket `/disasters/ws` op de server van `bot.js`, login met de
  casino-cookie, Origin-controle, tweede tabblad sluit het eerste, limiet op berichten, ping). Test:
  `node scripts/disasters/test-lobby.js` (43 controles). In de browser: `/disasters` was toen nog een testpagina
  (`js/net.js`: verbinding, opnieuw verbinden, servertijd). Het oude testpaneel is inmiddels weg.
  Nog te doen bij de eerste echte start: controleren dat de WebSocket door de Cloudflare-tunnel komt.
- **Stap 2 klaar:** stijl B als basis (`js/stijl.js`; HUD en instellingen in die stijl, `hud.bossbar`; het rampenmenu is later verwijderd),
  `js/schermen.js` (startscherm pc/mobiel, mapstemmen met preview, laadscherm, verspreiden, spel-bossbar,
  toeschouwer-balk en -hotbar, uitslag, verbindingsmeldingen; testpagina `schermen.html`), previews
  (`scripts/disasters/preview.mjs` → `maps/<id>.webp`), en in `disasters.html` `bouwWereld`/`ruimWereldOp`
  (wisselen kost ±0,5 s, geheugen blijft gelijk) plus de online-flow op `/disasters`. De oefenmodus is alleen nog
  lokaal bereikbaar met `?lokaal` (voor previews en tests). Teleporteren in de hotbar werkt sinds stap 3.
- **Stap 3 klaar:** posities binair (11 bytes per speler, formaat bovenaan `lobby.js`): de browser stuurt 20× per seconde
  zijn voeten, kijkrichting en vlaggen (sluipen, sprinten, op de grond); de server stuurt elke tick één bericht met
  iedereen. Levende spelers krijgen alleen levenden, toeschouwers krijgen iedereen. De server zet je terug (`terug`) als je
  buiten de muur komt of in het spel als levende meer dan 10 blokken in één bericht springt. Elke speler heeft een nummer
  `nr` (1..255) in de toestand. In de browser: `js/spelers.js` (andere spelers, 100 ms in het verleden tussen twee
  posities in getekend) en `js/soorten/speler.js` (het lijf als soort in `wezens.js`: één InstancedMesh voor iedereen,
  lopende armen en benen). De kop is per speler een eigen box met de Discord-profielfoto als 16×16 gezicht (alleen
  `cdn.discordapp.com`, dat staat de CSP toe) en kijkt omhoog/omlaag; toeschouwers zijn een doorzichtige zwevende kop.
  Naamkaartjes zijn door muren te zien (tot 64 blokken), behalve bij sluipen. Onzichtbare muur: `player.muur` (botsing
  zoals een blok, ook bij lopen in de oefenmodus) en voor toeschouwers een klem op de camera. Teleporteren via de
  toeschouwer-hotbar werkt. Converter: markeerblok `jigsaw` → `markers.midden`. Test: `node scripts/disasters/test-lobby.js`
  (59 controles, ook posities, zichtbaarheid, muur en snelheid).
  **Afwijking van het plan:** de kop zit niet in `wezens.js` maar is per speler een eigen mesh (eigen gezicht en
  kijkhoek per speler kan niet in de gedeelde atlas). Casino-skins in 3D boven het hoofd zijn er nog niet.
  **Klaar:** `/disasters` is de online-lobby. De oefenmodus is alleen lokaal (`?lokaal`) voor previews en tests.
- **Stap 4 klaar** (zat al in stap 1–3): dood → toeschouwer, laat joinen → toeschouwer, uitslag en punten in `lobby.js`;
  herverbinden en verder op je laatste plek in `disasters.html` (commit 003ba4b).
- **Stap 6 begonnen (10 dec 2026), gekozen: "manier 2" zoals Minecraft.** De server rekent de rampen, de browsers tekenen.
  - Een ramp heeft een `server`-deel (`start/tick/stop/toestand`, zonder Three.js) en een browser-deel (`start/tick/stop`
    plus `ontvang` voor berichten van het server-deel). Uitleg bovenaan `js/disasters.js`.
  - Server: `modules/disasters/rampen.js` (`ServerRampen`) op een `BlokWereld` (`js/blokwereld.js`: blokken, palet-
    eigenschappen en dakkaart, dezelfde regels als `VoxelWorld`). De rampbestanden zijn dezelfde ES-modules als in de
    browser (Node 22 laadt ze met `require`). De lobby maakt per ronde een verse wereld (`map.laad()`), tikt de rampen in
    verspreiden en spel, en stopt ze bij de uitslag.
  - Berichten: `rampen { actief }`, `ramp { id, b }` (naar `ontvang`), binair type 2 (live blokken, 6 bytes per blok)
    en type 3 (alles sinds het laden, gzip; de hele vloed is ±15 kB). Blokken gaan via `sendBlok`, dat nooit iets
    overslaat. Wie (opnieuw) laadt of terugkomt, krijgt alles bij `geladen` of bij de volgende tick (`inhalen`).
  - Browser: modus `online` (alleen het browser-deel; het menu vraagt de server via `admin { actie: 'ramp' }`) of
    `lokaal` (oefenmodus: beide delen in de browser, `zend` gaat meteen naar `ontvang`). Rampen zonder server-deel
    draaien online alleen bij jou; het menu zet "(alleen bij jou)" erachter.
  - **Overstroming** is de eerste: het water stijgt op de server, het peil gaat via `ontvang` naar de browser, die de
    schade voor de eigen speler rekent. Test: `node scripts/disasters/test-rampen.js` (18 controles: twee spelers, een
    laatkomer en iemand die terugkomt hebben precies dezelfde wereld als de server; oefenmodus = server). Servertick
    p95 0,07 ms; tijdens het vollopen ±30 kB/s per speler. Ook getest met twee echte browsers.
  - **Nog te doen:** de andere rampen één voor één (volgende: Zuurregen, De vloer is lava), daarna de rampvolgorde en
    golven, en de multiplayer-rampen. Rampen starten kan online nu alleen de beheerder (menu M).
- **Stap 6: alle 23 rampen op de server (10 dec 2026).** Elke ramp heeft een server-deel in `js/rampen/server/<id>.js`
  (afspraken: `plan-rampen-server.md`), omgezet door 12 parallelle agents. Online kan de browser zelf geen blokken meer
  veranderen; elke 5 s een **controle** (vingerafdruk van de wereld, binair type 4); klopt die niet, dan vraagt de
  browser alles opnieuw (`herstel`) en wordt hij weer gelijk aan de server. Vuur loopt na de ramp door via
  `sctx.naloop('vuur', fn, { toestand, ontvang })` (laatkomers zien het, klikken blussen nog).
  - **Testsuite:** `node scripts/disasters/test.js` (±20 s): syntaxis, server-delen zonder Three.js, structuur, elke
    ramp op de server (`test-ramp.js`), lokaal en online in Node met de echte browser-delen, combinaties, en alle
    `test-*.js`. `--browser` (2–4,5 min) test twee echte pagina's; `--alleen <naam>` voor één onderdeel.
  - Gemeten: elke ramp servertick p95 < 1 ms met 4 spelers (Zombies ±0,6 ms, ook met 20 spelers); meestal < 2 kB/s
    per speler (Zinkgat ±4 kB/s, Zombies tot 4,3 kB/s bij 36 zombies).
  - Gedragsverschillen: zie de verslagen in de commitberichten; o.a. doelwitten = dichtstbijzijnde/willekeurige levende
    speler, wezens ±100 ms achter de server getekend, Vissstick zegt-opdrachten duren voor iedereen even lang.
  - **Nog te doen:** "wie doodgaat wordt zombie" (aansluitpunt `nieuweZombie` in `rampen/server/zombies.js`) en in
    echte browsers nog niet alle rampen met de hand bekeken.
- **Stap 7: rampvolgorde en golven (10 dec 2026).** Zie §11.
- **Stap 8: de vier PvP-rampen (10 dec 2026).** Hete aardappel, Zuivering, Wisselen en Weerwolf zijn gebouwd, met een
  gedeelde basis: de browser detecteert een klik op een andere speler (`js/pvp.js`), de server controleert afstand,
  levend en cooldown (`js/rampen/pvp-hulp.js`) en stuurt de schade alleen naar de browser van het doelwit (health blijft
  client-side). Server-ctx kreeg `dood`, `teleporteer` en `bijEinde`; `player` kreeg `snelheid`, `sprong` en
  `rampImmuun`. Uitleg en API: `pvp.md`. Alle vier hebben een eigen test (`scripts/disasters/test-<id>.js`).

## 10b. Live op de website (10 dec 2026)

- `/disasters` is nu standaard de online-lobby; `?lokaal` op de eigen machine start nog de oefenmodus (previews/tests).
- De beheerder zet Disasters open of dicht in `/admin` (tabel `app_settings`, sleutel `disasters_open`). Zolang hij dicht
  staat, toont de grote kaart in het casino "binnenkort" en stuurt de server bezoekers naar de wachtpagina.
- De beheerder en verbindingen vanaf de eigen machine mogen al testen; de WebSocket sluit anderen met code 4005.
- Debugtoetsen (F3, K, P, O) en de test-URL's werken alleen nog op de eigen machine; de FPS-teller staat standaard uit.
- De kaart in het casino is 2×2 blokken met eigen artwork en de link wordt pas actief als de schakelaar aan staat.

## 11. Golven (beslist 10 dec 2026)

Keuzes van de gebruiker, met wat Hypixel doet als uitgangspunt:

| Wat | Keuze |
|---|---|
| Golven | **3**, spel **3:00**. Golf 1 **meteen** bij de start (15 dec 2026; van 10 tot 15 dec 5 s adempauze), golf 2 op **30–60 s**, golf 3 op **100–130 s** (willekeurig binnen het venster; Hypixel volgens de spelersgids). Het moment van de volgende golf zie je niet. |
| Per golf | Altijd **1 primaire** ramp en **75%** kans op **1 secundaire** (de vroegere Hypixel-instelling; de wiki zegt nu 50%); golf 1 altijd allebei (15 dec 2026). Geen ramp twee keer in één spel. Primair en secundair worden samen gekozen op hoeveel er te doen is (24 dec 2026, `rampkeuze.md`). |
| Alleen spelen | Met minder dan **2 levende spelers** geen **PvP-rampen** (Hete aardappel, Zuivering, Wisselen, Weerwolf): die vragen om een tweede speler. De andere rampen doen gewoon mee, zodat solo spelen leuk blijft. Per golf gekeken, want spelers kunnen tussendoor weggaan of bijkomen. Wie alleen is kan met NPC's spelen (24 dec 2026, `npcs.md`): die tellen mee, dus dan doen de PvP-rampen ook mee. |
| Duur | Precies de wiki: de meeste rampen blijven tot het einde. **Tot de volgende golf:** De vloer is lava, Zonnevlam, Black-out, Disco!, Vissstick zegt, Wisselen. **Stoppen zelf:** Atoombom, Aan de grond, Vleermuizen (60 s), Hete aardappel (na de knal), Zuivering (halve groep dood), Weerwolf (wolf dood). Rood licht blijft tot het einde. |
| Nooit samen | Door Claude gekozen (de gebruiker liet het aan mij): Overstroming + De vloer is lava, Draken + Withers (beide Hypixel); Rood licht + Disco! (stilstaan en bewegen tegelijk); Rood licht + Vissstick zegt ("spring" tijdens rood); Rood licht + Stormloop (kritiek van spelers); sinds 24 dec 2026 Rood licht + Brekende grond (stilstaan = je blok valt weg), Bliksem (3 s stilstaan = een zekere inslag) en Hete aardappel (de drager moet iemand tikken); Rood licht + Aardbeving en Vissstick zegt + Aardbeving (over een bevingsgolf moet je springen); De vloer is lava + Brekende grond (beide het blok onder je voeten, dezelfde markering); Zuivering + Rood licht; Weerwolf + Zuivering/Hete aardappel/Rood licht (twee PvP-modi of stilstaan); Wisselen + De vloer is lava/Zinkgat/Overstroming (te wreed of niet te overzien). |
| Laatste 20 s | **Overstroming** stijgt door, 1 laag per seconde tot 20 lagen boven de vloedhoogte (Hypixel). Sinds 15 dec 2026 wordt alles heftiger (`eindfase` in `rampen/server/*.js`): Meteoren 4× zoveel (was 2×, 15 dec 2026); TNT-regen, Aambeeldregen en Zuurregen 2× zoveel; Bliksem 2× zo vaak; Draken 1,3× zo snel, 3× zo vaak duiken, twee tegelijk; Withers 2× zo vaak schieten; Zombies meteen een dubbele golf en daarna 2× zo vaak; Tornado 1,8× zo snel en 2× zoveel slopen; Stormloop kuddes 2× zo snel achter elkaar; Zinkgat groeit 2× zo snel; Brekende grond 2× zo snel. In beeld: titel "LAATSTE 20 SECONDEN! Alles wordt heftiger!" en een kloppende rode rand (`hud.eindfase`, volgt `toestand.eind`, dus ook na herladen). |
| Bossbar / scoreboard | Zoals Hypixel. Bossbar: speltijd en spelers over (bestond al). Scoreboard: tijd over, spelers levend x/y, **golf n/3**, rampen (afgelopen rampen grijs en doorgestreept). Nieuwe golf: één titel met alle rampen van die golf ("Meteorenregen + Vleermuizen", ondertitel "Golf 2 van 3 · …"). |

**Hoe het werkt**
- `modules/disasters/golven.js`: `Golven` (momenten, golf, eindfase) en `kiesGolf` (de regels, los te testen). Tabellen
  `GOLVEN`, `DUUR`, `NOOIT_SAMEN` en `PVP_RAMPEN` staan bovenaan. Primair/secundair komt uit `soort:` in het browser-deel
  van elke ramp (`leesSoorten`), dus maar op één plek. Een ramp zonder server-deel of soort komt nooit in een golf.
  De lobby geeft `pvp: () => spelers().length >= 2` mee (levend en met een positie, net als de PvP-rampen zelf);
  `kiesGolf` slaat de PvP-rampen dan over.
- De lobby maakt bij de start van het spel een `Golven` (als `cfg.golven` aan staat) en tikt die elke tick. Een golf kiest
  pas op zijn moment, rekening houdend met wat dan aan staat (ook rampen die de beheerder zelf aanzette). Golframpen van
  de vorige golf stoppen eerst.
- Per map uitzetten (zoals Hypixel Overstroming op de helft van de maps): `header.rampenUit = ['overstroming', …]` in de
  `.vdm`-kop (nog geen map gebruikt het).
- Eindfase: `ServerRampen.eindfase()` roept `server.eindfase?.(ctx, state)` aan bij elke ramp die aan staat (afspraak in
  `plan-rampen-server.md`). Overstroming: `max += 20`, een laag per seconde (meerdere tegels per tick) en een melding.
- Berichten: `golf { nr, van, rampen }` (vlak voor de rampen zelf), `rampen { actief, gehad }`, toestand `golf { nr, van }`
  en `golvenAan`. Beheer (alleen via server-berichten, geen UI meer): **Golven aan/uit** (uit = gepauzeerd) en **Volgende golf**.
  Devserver: `GOLVEN=0` en `SPEL=<s>`; de browsertest draait zonder golven (die zet zelf rampen aan).
- **Gemeten:** test-golven speelt 4 hele spellen op de echte map met 2 lopende spelers: servertick p95 ±0,55 ms (alle
  rampen van een spel samen), zwaarste losse tick ±25 ms (het begin van een zware ramp, Zinkgat/Overstroming). Eindfase van
  Overstroming: server p95 0,52 ms, maar **±53 kB/s per speler** zolang die 20 s duurt (20 hele lagen). In een echte
  browser (GPU via ANGLE) geen lange taken en geen gemiste frames tijdens de eindfase.
- **Nog open:** de oefenmodus heeft geen golven (alleen het menu M). De "2 s onkwetsbaar aan het begin" van Hypixel is er
  nog niet.

## 12. Verbindingen, updates en herverbinden (16 dec 2026)

De verbindings- en laadcyclus is gestandaardiseerd zodat een update, reconnect of gemist bericht de lobby of browser niet
meer kan laten hangen:

- **Versie-handshake:** `modules/disasters/versie.js` berekent één hash over `disasters.html`, `js/**`, de `.vdm`-maps en
  `modules/disasters/**`. De server zet die in elke `toestand` (`versie`) en in `api/casinoWeb.js` als
  `<meta name="disasters-versie">` in `/disasters`. `js/net.js` vergelijkt de twee: klopt het niet (oude modules in een
  open tabblad na een update), dan stopt de verbinding met status `versie` en volgt `net.on('versie')`. De pagina
  herlaadt één keer (`sessionStorage`-lusbeveiliging, 30 s) en toont anders `schermen.versieFout()` — nooit een
  reload-lus. `beforeunload` blokkeert die automatische herlaad niet. Cache: pagina en `/disasters/js` staan al op
  `Cache-Control: no-cache` met ETag (revalidatie), er is geen Service Worker; het probleem was de oude JS in het
  geheugen van een open tabblad.
- **Hartslag en dode verbindingen:** de server antwoordt op `{ t: 'ping' }` met `{ t: 'pong', servertijd }` (telt niet
  als lobby-activiteit) en telt elk bericht als leven. `net.js` pingt elke 10 s, vervangt de verbinding na 30 s zonder
  bericht (niet als het tabblad verborgen is) en probeert een verbinding die niet binnen 10 s opengaat opnieuw. Oude
  sockets kunnen geen events meer van een nieuwe verbinding doorgeven. `stuur()` geeft `true/false`.
- **Betrouwbare 'geladen'-handshake:** de browser stuurt `{ t: 'geladen', map, ronde }`. De server negeert een oude
  ronde en is idempotent: elke herhaling stuurt de rampen en alle blokken opnieuw (`rampenBijLaden`). De browser houdt
  `geladenRonde` lokaal bij en herzendt zodra een open verbinding een toestand geeft waarin `jij.geladen` nog `false` is
  (bij open, reconnect en als 250 ms-vangnet). Ook een `stem` of `dood` die tijdens het wegvallen niet aankwam wordt
  zo herhaald. Een laat geladen speler tijdens het verspreiden wordt alsnog levend; de server-timer blijft het uiterste
  vangnet.
- **Laad-races:** `ladenBezig` voorkomt dubbele laadacties; `laadRonde` meldt alleen `geladen` als de ronde/map nog
  actueel is, probeert een mislukte download na 2,5 s opnieuw (met foutmelding) en een mislukte achtergrondload wacht
  5 s. Reconnecten tijdens laden/verspreiden/spel, herladen van de pagina en laatkomer krijgen zo weer de juiste wereld
  en toestand; bij terugkomen tijdens het spel blijft de plek (10 s) en stuurt de server de gemiste blokken/rampen.
- **Tests:** `scripts/disasters/test-verbinding.js` (versie, nep-WebSocket voor net.js, echte WebSocket voor reconnect
  en `geladen`), naast `test-lobby.js` en `test-rampen.js`. Devserver: `LADEN=<s>` voor de laadtimer.
