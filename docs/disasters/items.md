# Disasters: items en inventaris

Items zoals in Hypixel Disasters: ze zweven op lastige plekken in de map, je loopt erheen, stopt ze in je hotbar en gebruikt ze.
De server beslist alles; de browser vraagt en tekent. **Alle getallen staan in `web/disasters/js/items/gegevens.js`.**

> Stand 22 dec 2026: de **serverkant is gekoppeld** (fase 2a): items verschijnen, tellen mee in de meting en werken met de rampen.
> De **browserkant nog niet** (fase 2b, zie Koppelen): spelers zien en gebruiken ze dus nog niet.

## Bestanden

| Bestand | Wat |
|---|---|
| `web/disasters/js/items/gegevens.js` | alle getallen, kansen, vluchtbaan (server en browser) |
| `web/disasters/js/items/logica.js` | spelregels: verschijnen, oppakken, gebruiken, vallen (zonder Three.js) |
| `modules/disasters/items.js` | koppeling aan `ServerRampen`, laadt de plekken |
| `modules/disasters/itemplekken/<map>.json` | 24 plekken per map |
| `web/disasters/js/items/speler.js` | effecten op de eigen speler (schade, snelheid, platform, boot) |
| `web/disasters/js/items/{items,beeld,hotbar,icoon}.js` | browser: berichten en invoer, 3D-beeld, hotbar, eigen pixelart |
| `scripts/disasters/items-plekken.js` | plekken kiezen, controleren (`--controle`), bovenaanzicht (`--plaat map`), ideeën (`--kandidaten map`) |
| `scripts/disasters/items-wensen.json` | de met de hand gekozen plekken met een naam |
| `scripts/disasters/test-items.js` | test |

## De items

Duur en wachttijd in seconden, ♥ = heel hartje. "Kans" is het gewicht op een makkelijke / gewone / lastige plek.

| Item | Wat het doet | Duur | Max | Kans | Bij Hypixel |
|---|---|---|---|---|---|
| Geneesdrank | +4 ♥, nooit boven je maximum; wachttijd 12 | – | 2 | 5/8/13 | Instant Health II |
| Snelheidsdrank | × 1,3 (met een ramp samen hooguit × 1,4) | 20 | 2 | 11/8/5 | Speed II, 30 s |
| Springdrank | 2 blokken hoog; heft Aan de grond op | 20 | 2 | 9/8/5 | Jump Boost III, 30 s |
| Onzichtbaarheid | zombies, withers, vleermuizen en spelers zien je niet; slaan = voorbij | 15 | 1 | 3/6/8 | 30 s |
| Vuurdrank | geen schade van lava en vuur | 12 | 1 | 4/6/7 | Fire Resistance, 30 s |
| Emmer melk | Black-out, Drunk en verdorren werken niet | 15 | 1 | 3/3/2 | haalt effecten weg |
| Emmer water | één waterblok in de lucht; lava ernaast wordt obsidiaan | – | 2 | 8/8/7 | eenmalig |
| Lanceerplatform | ±13 blokken omhoog, die val doet geen pijn; voor iedereen | 60 | 2 | 5/8/8 | kan wel valschade geven |
| Teleportparel | je landt waar hij landt, zonder schade; in de leegte gebeurt niets | – | 2 | 3/7/13 | zelfde |
| Sneeuwballen | 8 per keer, een zetje (hooguit 1× per s per speler) | – | 16 | 11/8/5 | 16 stuks |
| Gooi-TNT | knal na 2 s, straal 3, **sloopt nooit blokken**; jezelf hooguit 3,5 ♥, anderen een duw | – | 2 | 6/7/6 | Throwing TNT |
| Stenen zwaard | +1 ♥ per klap, 12 klappen; in Zuivering, Weerwolf en tegen zombies | – | 1 | 2/3/3 | 3 ♥ |
| Veiligheidshelm | houdt 10 tikken zuur tegen, of één aambeeld | – | 1 | 4/6/8 | breekt na 10 |
| Veerlaarzen | 80% minder valschade, 4 keer | – | 1 | 4/6/8 | Feather Falling |
| Flippers | × 1,7 zwemmen; alleen bij Overstroming | – | 1 | 12/12/10 | zelfde |
| Boot | varen boven het water; breekt bij een harde klap of 1 s op het droge; alleen bij Overstroming | 25 | 1 | 14/12/10 | breekt bij botsing |
| Gouden helm, borst, broek, laarzen | 5, 11, 8 en 4% minder schade (samen 28%) | – | 1 | 2-3 | goud |
| Verrassing | wordt bij het oppakken een willekeurig ander item | – | – | 5/6/6 | Random |

Goud helpt niet tegen vallen, de leegte, verdrinken, Overstroming, zuur, verdorren, Atoombom, Rood licht, Disco en Vissstick zegt.
Een item dat bij een actieve ramp past (`bij`) komt drie keer zo vaak.

Niet gebouwd: Dig Site Shovel (hoort bij een map die wij niet hebben), de automaten van Monorail en goud als geld.
Drankjes drink je zelf; bij Hypixel gooi je ze.

## Regels

- **Verschijnen:** het eerste na 6 s, daarna elke 24 / √(levende spelers) s (± 25%, minstens 5 s). Tegelijk 2 + spelers/3, tussen 3 en 10.
  Nooit binnen 6 blokken van een speler; van drie vrije plekken wint die met de dichtste speler op ±25 blokken. Gemeten in 3 minuten:
  8 items bij 1 speler, 11 bij 4, 30 bij 20.
- **Verdwijnen:** na 45 s, langer (tot 100 s) als iemand binnen 20 blokken en 1,5 blok hoogte is. Is de grond weg, dan zakt het item mee.
- **Oppakken:** vanzelf binnen 1 blok. De dichtstbijzijnde wint, bij gelijke afstand het lot.
- **Inventaris:** 9 vakjes. Beschermende kleding gaat meteen aan; is die plek bezet, dan blijft goud liggen.
- **Bediening:** 1-9 of scrollwiel kiezen, rechtermuisknop gebruiken, Q laten vallen. 0 blijft van de toeschouwers. Telefoon: tik op een
  vakje, tik nog eens of op de knop boven springen.
- **Dood:** hooguit 5 stapels vallen en blijven 25 s; kleding niet, in de leegte en bij de Weerwolf niets.
- **Herverbinden:** je houdt alles zolang je nog levend in het spel staat (10 s). Een nieuwe ronde begint leeg.

## Plekken

**Alle plekken zijn eigen keuzes.** De originele Hypixel-plekken zijn nergens te vinden: niet in onze mapbestanden (geen
structure_block-markeringen) en niet online. Wij kozen op leuk én lastig: herkenbare plekken met een eigen verhaaltje, bekeken op ooghoogte.

- 24 per map. 17 tot 24 daarvan staan met naam in `items-wensen.json` (herkomst `hand`); de rest vult het script aan (`gekozen`).
- 11 tot 17 per map liggen binnen, en ze liggen laag, midden en hoog, minstens 9 blokken uit elkaar en 14 van het begin. Bij het
  aanvullen komt er niets meer bij langs de buitenrand zodra daar 4 plekken liggen.
- Een robot met de echte botsingen loopt elke route heen en terug zonder schade, dus je kunt er nooit vast komen te zitten.
- Niveau 1, 2 of 3 = het makkelijkste, middelste en lastigste derde deel (omweg, hoogte, sprongen, ladders, open lucht, diepe rand).
  Niveau 3 geeft de beste items.

| Map | De vijf leukste |
|---|---|
| area-51 | top van de oostkoepel · plantenbak van de kweekkamer · bassin in de donkere kelderhal · dakbalk boven het atrium · proefkamer met de blauwe buizen |
| castle | top van de hoogste kasteeltoren · balkon boven de troonzaal · galerij van de bibliotheek · op het standbeeld op het plein · torenkamer met het bed |
| complex | bovenin de glazen koepel · balkon van de glazenwasser · tussen de aquaria · zolder van de rode winkel · gele stoelenkamer |
| crouse-ship | rand van de schoorsteen · in het schoepenrad · stuurhut van de kapitein · reddingsboot op het water · machinekamer |
| gondola | in de gondel onder de brug · waslijnbrug hoog boven de gracht · trap in de domkerk · boekenkamer aan het water · achter de klimop |
| monoroal | naast de monorailtrein · bij de zendmast · balkon in de smalle steeg · dakrand boven de monorailbaan · keldertrap van het oranje huis |
| oil-rig | arm van de grote kraan · top van de zendtoren · kier tussen de containers · top van de kleine kraan · onder de uitkijkpost in zee |
| paradise | midden op de achtbaanbrug · voet van de achtbaan · balkon naast het reuzenrad · huisje op het dak · dakterras van het hotel |

Na een wijziging aan een map of aan de wensen: `items-plekken.js <map>`, daarna `items-plekken.js --controle <map>`. Krijgt een map later
`markers.powerups`, dan gebruikt het script die in plaats van de wensen.

## Met de rampen

| Ramp | Wisselwerking |
|---|---|
| Half leven | genezing stopt bij het lagere maximum |
| Aan de grond | springdrank, parel en lanceerplatform werken wel |
| Gravity Shift | platform, sneeuwbal en TNT duwen niet, boot vaart niet |
| Zuivering, Weerwolf | zwaard telt; gooi-TNT doet dan ook anderen pijn (hooguit 3,5 ♥); de weerwolf draagt geen kleding |
| Wisselen | je inventaris blijft bij jou |
| Hete aardappel | een parel helpt je weg; snelheid samen hooguit × 1,4 |
| Overstroming | boot en flippers; water van een emmer is gewoon water |
| Lava, vuur, Zonnevlam | vuurdrank tegen `lava` en `vuur`, niet tegen de zon zelf |
| Zuurregen, Aambeeldregen | veiligheidshelm |
| Zombies, Withers, Vleermuizen | onzichtbaar = geen doelwit (zie hieronder als iedereen het is); een schedel die al vliegt raakt je wel |
| Vleermuizen | sneeuwbal of TNT: ze laten los en vluchten |
| Zombies | sneeuwbal: een zetje; TNT: 3 klappen; zwaard: 2 klappen |
| Draken | nog niet gekoppeld (fase 2b) |
| Atoombom, Rood licht, Disco, Vissstick zegt | niets beschermt |

**Iedereen onzichtbaar?** Zolang er iemand zichtbaar is, kiezen wezens die. Is iedereen die nog leeft onzichtbaar (ook als je alleen speelt),
dan wordt om de beurt één speler 2 s opgemerkt, daarna 2 s niemand (`OPGEMERKT`). Zo helpt het de helft van de tijd en is het nooit
onkwetsbaarheid. Rampen gebruiken `ctx.doelen()` voor wie ze zien en `ctx.spelers()` voor botsingen en wie nog leeft.

### Een ramp beperkt items

Een ramp die beweging beperkt (Aan de ketting, Laserveger) zet dit in zijn server-deel. Verder hoeft hij niets:

```js
itemMag(ctx, state, { wie, soort, naar }) {
  if (naar) return binnenKetting(state, wie, naar);           // landende parel: true, een tekst, of een andere plek [x, y, z]
  if (soort === 'lanceer') return 'De ketting houdt je vast'; // nee, met uitleg; het item blijft bewaard
}
```

- Niets of `true` = mag. `false` of een tekst = nee.
- Bij elk gebruik gevraagd vóór het item op is, en nog eens als een parel landt. Past de speler niet op de andere plek, dan gebeurt er niets.
- Platform, veerlaarzen, snelheid, springdrank, boot en flippers (`PASSIEF`) vraagt de server elke halve seconde per speler. Nee = het werkt
  niet: `speler.js` krijgt het in `inv.u`. Zo helpt andermans platform ook niet.

## Balans

- Bescherming is kort of raakt op, en alles heeft een maximum. Onkwetsbaar word je nooit.
- Het beste ligt op de gevaarlijkste plekken; je bent er 6 tot 60 s mee bezig (enkele reis).
- De getallen zijn beredeneerd en **niet met echte spelers getest**.

### Meting en zelflerende balans

Een potje bewaart (kolom `items` in `disasters_potjes`), zonder wie het was:
`{ soort: { genezing: [verschenen, opgepakt, gebruikt] }, ramp: { tntregen: [aantal gebruikt, geschatte hulp] } }`.

- **Hulp** is hoeveel van een leven één keer gebruiken ongeveer redt (`hulp` in `gegevens.js`, genezing 0,4). Een geneesdrank maakt een ramp niet
  makkelijker, hij verbergt alleen hoe gevaarlijk die was.
- Gebruik telt bij de rampen die dan aan staan. Past het item bij een daarvan (`bij`, `alleen`), dan alleen daarbij. De hulp wordt verdeeld.
- **Leren:** we verwachten bij die ramp `1 / (1 + hulp per speler)` keer zoveel doden, minstens de helft. Minder doden door genezing maken de
  geleerde dodelijkheid dus niet lager: die blijft "zonder items".
- **Vooruitrekenen:** het doel geldt voor echte potjes, dus daar telt de gemiddelde hulp wel mee (`model.hulp`).
- **Oude rijen** hebben geen itemgegevens: die tellen gewoon mee met factor 1. De kolom komt er vanzelf bij; ontbrekende of kapotte gegevens
  kosten geen potje. Een `reset` is niet nodig.
- De hulpgetallen zijn schattingen. Eigen TNT heeft oorzaak `explosie`.

## Koppelen

Klaar (2a): `rampen.js`, `lobby.js` (`beginItems`), meting en balans, zuivering, weerwolf, zombies, vleermuizen, withers, en
`spelers.js` (`onzichtbaar = id => bool`, alleen voor levende kijkers; toeschouwers zien iedereen).

Nog te doen (2b):

1. `disasters.html`: `ItemsBrowser` maken in `maakSysteem`, `koppelSpeler(player)` bij elke nieuwe `Player`, `leeg()` in `ruimWereldOp`,
   `update({ actief, yaw, pitch, spelers: andere })` in de lus; keydown → `toets(e.code)`, wheel → `wiel(e.deltaY)`, mousedown knop 2 →
   `gebruik(yaw, pitch)`, contextmenu tegenhouden; `spelers.onzichtbaar = id => items.onzichtbaar(id)`.
2. **Mobiel:** de gebruikknop valt nu over het scorebord. Hij moet naar een vrije plek rechtsonder, met grote genoeg tikvlakken.
   Maak een screenshot zonder titel en startmenu ervoor.
3. Oefenmodus (`disasters.js`, `serverCtx`): `new Items(…)` met een naloop, en `doelen` en `slagExtra` in de ctx. Zonder die twee werken de rampen
   gewoon door.
4. `blackout.js`, `drunk.js`: overslaan als `player.items?.heeft('melk')`. Verdorren, schade, sprong en snelheid gaan al via `speler.js`.
5. `rampen/server/draken.js`: `projectiel(ctx, state, { soort, van, naar, v, straal, door })`, true = raak.
6. Testen in de browser: twee spelers tegelijk oppakken, echte verbreking, dood, rondewissel, varen en flippers.

De hoogte van hartjes, adem en actiebalk regelt `hotbar.js` zelf (klasse `met-items` op body); `hud.js` en `mobiel.js` hoeven niet mee.

## Bronnen

- <https://hypixel.minecraft.wiki/w/Disasters> (gelezen): lijst van items, sterktes en duur, loslaten bij dood, changelog.
- <https://hypixel.minecraft.wiki/w/Monorail_(Disasters)> (gelezen): geen plekken.
- hypixel.net-threads over v0.3, v1.0, de follow-up patch en de powerup-gids: alleen via zoeksamenvattingen, de pagina's zelf weigerden (403).
  Daaruit: flippers alleen bij Flood, niet verdwijnen met een speler binnen 20 blokken en 1,5 hoogte.
- Nergens gevonden: hoe vaak items verschijnen, hoeveel, hoe zeldzaam en waar. Dat hebben wij gekozen.
