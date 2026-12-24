# Disasters: NPC's

Ben je na het kiezen van de map nog steeds de enige, dan vraagt een popup: **Wil je met NPC's spelen?** Niet eerder, want tijdens het
stemmen kunnen er nog mensen bij komen. Het laden wacht op je antwoord (hooguit de laadtijd, 20 s). Bij *Ja* wordt de hele lobby gevuld
(tot 20) en elke ronde na het stemmen opnieuw. Bij *Nee* vraagt hij het niet nog eens; onder het stemmen staat een knop om te wisselen.

- Alleen wie alleen is mag ze aanzetten, en alleen wie ze aanzette mag ze weer wegsturen. Niet tijdens het spel zelf.
- Komt er tijdens een ronde een echte speler bij, dan maakt een NPC plaats (liefst een die al dood is). Zijn er na het stemmen twee of
  meer mensen, dan komen er geen NPC's. Is iedereen weg, dan zijn de NPC's ook weg.
- Een potje met één speler en NPC's geeft geen punten (het minimum van 2 ingelogde spelers blijft) en de balans leert er niet van.
- PvP-rampen doen mee: NPC's tellen als speler, want ze vechten echt.
- Zijn alle echte spelers dood, dan duurt het spel nog hooguit `naDood` (20 s), zodat je niet minutenlang NPC's staat te bekijken.

## Hoe het werkt

Een NPC is een speler zonder scherm. Zijn lijf en het browser-deel van elke ramp zijn dezelfde code als in de browser
(`js/player.js`, `js/rampen/*.js`, `js/items/speler.js`): hij loopt even snel, valt even hard en krijgt dezelfde schade. Een nieuwe
ramp doet dus vanzelf pijn; hoe je hem ontwijkt staat in `gevaar.mjs`. Hij weet alleen wat een browser ook krijgt, nooit wat de
server nog van plan is.

Alles draait in één worker (`modules/disasters/npc/`), die alleen bestaat zolang er NPC's zijn. Gaat de worker stuk, dan speelt de
lobby zonder NPC's verder.

| Bestand | Wat |
|---|---|
| `index.js` | in de bot: worker starten/stoppen, namen |
| `werker.mjs`, `lader.mjs`, `registreer.mjs` | de worker, en browserbestanden laden zonder Three.js |
| `team.mjs` | de gedeelde wereld en alle NPC's; verdeelt de denktijd (7 ms per tick, wie in gevaar is eerst) |
| `npc.mjs` | één NPC: lijf, rampen, items, positie en dood melden |
| `kaart.mjs` | waar kun je staan en hoe kom je er (lopen, springen, gaten, vallen, ladders, water) |
| `gevaar.mjs` | per ramp: hoe gevaarlijk is het daar, nu en straks |
| `brein.mjs` | doel kiezen, pad lopen, springen/bukken/stilstaan op tijd, slaan, items, redden bij een val |

Het brein geeft elke bereikbare plek een cijfer (gevaar daar + gevaar onderweg + omlopen − items) en gaat naar de beste. Bij gevaar dat
groter is dan de buurt (water, zinkgat, tornado) zoekt hij eerst een route over de hele map. Is alles
veilig, dan blijft hij toch in beweging: plekken waar hij net was vindt hij saai (`levendig()`), hij springt, kijkt om zich heen en stopt
hooguit een seconde of twee. Elke NPC heeft een eigen `kunde`
(0,6 tot 1): wie lager zit reageert trager, mikt slechter en mist vaker een sprong.

Een nieuwe ramp: voeg een regel toe aan `RAMP` in `gevaar.mjs` (en in `opTijd()` van `brein.mjs` als je iets op het goede moment moet doen).

## Hoe goed zijn ze?

`node scripts/disasters/simuleer-npcs.js` speelt hele potjes op alle maps; `--ramp overstroming --duur 90` bekijkt één ramp, `--elk` alle
rampen apart. Meting van 24 dec 2026, hele potjes op 8 maps: ongeveer de helft van de NPC's haalt het einde en ze staan 5 tot 39% van de tijd stil (gemiddeld 18%, per potje verschillend) (rondlopers die niets ontwijken: 17%,
`simulatie-gameplay.md`). Moeilijkst: De vloer is lava (±64% na 60 s) en Zuivering (daar moet de helft sterven).
Rekenwerk: gemiddeld 2 tot 5 ms per tick van 50 ms voor alle 19 samen.

Test: `scripts/disasters/test-npc.js`.
