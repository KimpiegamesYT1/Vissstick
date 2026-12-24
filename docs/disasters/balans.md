# Disasters: zelflerende balans

De server meet elk potje, leert **tussen** potjes hoe dodelijk elke ramp en combinatie is, en stelt kleine dingen bij.
Tijdens een potje verandert er niets: het plan ligt bij de start vast en is bevroren (`Object.freeze`).

| Bestand | Wat |
|---|---|
| `modules/disasters/balans.js` | het rekenwerk: leren, plannen, advies (geen database, geen klok) |
| `modules/disasters/balans-meting.js` | meet één potje (haken in `lobby.js` en `rampen.js`) |
| `modules/disasters/balans-dienst.js` | opslag en timing; `bot.js` geeft hem mee aan `attachDisasters` |
| `web/disasters/js/intensiteit.js` | wat een server-deel met zijn intensiteit doet |
| `scripts/disasters/balans-rapport.js` | rapport, alleen lezen |
| `scripts/disasters/balans.js` | `aan`, `uit`, `reset` |
| `scripts/disasters/test-balans.js` | test en simulatie |

## Doel

Gemiddeld **45% overlevers**; tussen 40 en 50% stuurt hij het geheel niet bij, 35-55% is goed. Met vier spelers is er dan in
±9 van de 10 potjes een winnaar. Vergelijking (`onderzoek.md`): bij een Hypixel-speler had ±60% van de potjes een winnaar, en
10+ overlevers van de 16 vonden spelers te makkelijk. Aanpassen: `DOEL` in `balans.js`.

## Meten

Per potje: map, aantal echte deelnemers, speltijd, per ramp golf, start en stop, per speler de geleefde seconden en de oorzaak,
en de intensiteit die gold. Geen namen of id's; een onbekende oorzaak wordt `anders` (de browser stuurt vrije tekst).
Tabel `disasters_potjes`: hooguit 600 meetellende en 100 andere potjes. Schrijven en leren gebeurt na de uitslag, buiten de tick.

Alleen status `telt` telt mee. Niet: `beheerd` (de beheerder deed iets in het verspreiden of het spel, of een ramp kwam niet
uit de golven), `bots`, `test` (vaste speltijd of eigen golfinstellingen), `afgebroken` (iedereen weg), `onvolledig`.
Wie wegging of eruit gezet werd telt mee tot dat moment en niet als dood.

## Leren

Elke ramp heeft een normale kans per seconde om iemand te doden (secundair de helft van primair, korte rampen per seconde wat
meer), zo gekozen dat gewone golven op 45% uitkomen. De server schat per ramp hoeveel keer dodelijker of tammer hij echt is.

- **Blootstelling:** gerekend per seconde dat spelers leven terwijl de ramp aan staat. Golf 3 krijgt dus geen schuld van golf 1.
- **Schuld:** een dood op naam telt 70% voor die ramp; de rest (en een val of de leegte) wordt verdeeld over wat er aan stond.
- **Omstandigheden:** golfnummer, groepsgrootte (1, 2-3, 4-7, 8+) en map krijgen een eigen factor.
- **Weinig data:** krimp naar het gemiddelde. Spelers in één potje en potjes op één avond tellen samen minder zwaar, zodat een
  klein groepje of één slechte speler weinig verschuift.
- **Oud:** een potje van 150 potjes geleden telt half.
- **Combinaties:** gingen er samen meer mensen dood dan de losse rampen voorspellen?

## Bijstellen

1. **Kans om gekozen te worden:** geleerd 0,5 tot 1,5. Ramp van vorig potje × 0,15, daarvoor × 0,4, daarvoor × 0,7 (24 dec 2026; was
   0,45 / 0,65 / 0,85), met een ondergrens van 0,1: elke ramp blijft langskomen. Daarna telt nog of de golf als geheel genoeg te doen geeft
   (`druk.js`, zie `rampkeuze.md`). Combinaties × 0,5 tot 1,15.
2. **Intensiteit:** 0,75 tot 1,3, hooguit 0,02 per meetellend potje. Verschillen onder 0,04 blijven staan. Een ramp mag ±25%
   van normaal afwijken zonder eigen bijstelling. Wat al weinig doet wordt niet zwakker, wat al dodelijk is niet sterker.

`NOOIT_SAMEN`, `PVP_MIN` en `NIET_IN_GOLF` gaan altijd voor.

| Ramp | Intensiteit verandert |
|---|---|
| Aambeeldregen, TNT-regen, Meteorenregen, Bliksem, Withers | tijd tussen twee vallende dingen, inslagen of schoten |
| Stormloop, Zombies, Overstroming | tijd tussen kuddes, golven, waterlagen |
| Draken | tijd tussen duiken |
| Tornado | kans dat hij richting een speler trekt |
| Vleermuizen | aantal vleermuizen |
| Aardbeving | aantal en tempo van de instortingen, lengte van de scheuren bij naschokken |
| Zuurregen, Zonnevlam | hoe snel blokken verdwijnen (niet de schade) |
| Rood licht, Vissstick zegt | lengte van groen, pauze tussen opdrachten |

Schade, waarschuwingstijden en maxima blijven gelijk. De andere rampen krijgen alleen een kans: bij Brekende grond en De vloer
is lava is de tussentijd de waarschuwing zelf, en bij Zinkgat rekent de browser de groei zelf na.
Een nieuwe ramp doet vanzelf mee. Gebruikt zijn server-deel `intensiteit(ctx)`, zet hem dan in `MET_INTENSITEIT`.

## Bekijken, uitzetten, opnieuw beginnen

```
node scripts/disasters/balans-rapport.js [--db pad] [--combinaties 20]
node scripts/disasters/balans.js uit      # standaardbalans, meten gaat door
node scripts/disasters/balans.js aan
node scripts/disasters/balans.js reset    # oude potjes tellen niet meer mee, blijven wel bewaard
```

`uit`, `aan` en `reset` werken zonder herstart: de bot leest ze als een ronde begint te laden. `DISASTERS_BALANS=0` als omgevingsvariabele zet
het ook uit. Doe een `reset` als je zelf veel aan de getallen van rampen verandert.
Hulp van items is apart verrekend (`items.md`, Meting en zelflerende balans); daarvoor is geen reset nodig.

## Grenzen

- De test speelt potjes na met **verzonnen** dodelijkheid. Dat bewijst dat het rekenwerk klopt, niet hoe dodelijk onze rampen zijn.
- De knoppen zijn bewust klein. Is het spel twee keer te zwaar, dan komt hij in de simulatie van 15% naar ±23% overlevers en niet
  verder. Het rapport zegt dan welke rampen met de hand anders moeten.
- De doodsoorzaak en het tijdstip komen van de browser. Wie valsspeelt en zijn dood niet meldt, telt als overlever.
