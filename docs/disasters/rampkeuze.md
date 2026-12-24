# Disasters: welke rampen in welke golf (24 dec 2026)

Vraag van de gebruiker: soms is het spel saai door saaie combinaties, en sommige rampen passen beter in het begin. Onderzoek naar alle 32 rampen
en een nieuwe keuze. De getallen staan in `modules/disasters/druk.js`, het kiezen in `kiesGolf` (`golven.js`).

## Hoe gemeten

Elke ramp **alleen**, 80 s, op alle 8 maps, met 4 nepspelers die rondlopen en niets ontwijken (de nepbrowsers van `simuleer.js`). Per seconde: is er
schade, een verdwenen blok binnen 12 blokken of een wezen binnen 10? Er is 0-1% ruis (valschade van het rondlopen).
Alleen meten zegt meer dan hele potjes: daar lijkt een saaie ramp druk als er toevallig iets anders bij aan staat.

## Uitkomst per ramp

% van de tijd dat er iets bij jou gebeurt, in de eerste 25 s en daarna. "Nooit" = deel van de spelers dat 80 s lang niets merkt.

| Ramp | 0-25 s | 25-80 s | Nooit | Oordeel |
|---|---|---|---|---|
| Vloer is lava, Brekende grond | 90, 69 | 96, 73 | 0 | altijd goed |
| Vleermuizen | 88 | 52 (stopt na 60 s) | 0 | maakt elke rustige ramp leuk |
| Withers | 53 | 64 | 6 | meteen spannend |
| Zonnevlam, Zuurregen | 53, 40 | 55, 39 | 0 | druk, maar vooral schuilen |
| TNT-regen, Bliksem | 31, 22 | 38, 30 | 0 | overal, bij Bliksem moet je blijven lopen |
| Zombies, Overstroming | 23, 25 | 59, 48 | 0 | bouwt op: vroeg beginnen |
| Aardbeving, Draken, Stormloop | 20, 16, 14 | 26, 30, 21 | 0 | golven met rust ertussen |
| Zinkgat | 4 | 38 | 9 | eerste halve minuut niets; pas na 75 s uitgegroeid |
| Meteoren, Aambeeldregen | 14, 15 | 17, 20 | 0-3 | veel te zien, weinig raak |
| Tornado | 8 | 9 | 25 | meestal ergens anders |
| Atoombom | 3 | 2 | 34 | één klap, alleen voor een kwart van de map |
| Disco, Vissstick zegt, Rood licht, Laserveger, Ketting | - | - | - | de opdracht zelf houdt je bezig; dat ziet de meting niet |
| Zuivering, Hete aardappel, Weerwolf, Wisselen | - | - | - | hangt van de spelers af |
| Half leven, Aan de grond, Black-out, Drunk, Gravity Shift | 0-1 | 1 | 56-78 | versterker: alleen leuk als er al gevaar is |

De waarden in `DRUK` volgen deze meting. Waar `*` bij staat is het een schatting, omdat de opdracht of de andere spelers het werk doen.

## Wat anderen doen

- Spelers van Hypixel noemen Zinkgat de makkelijkste hoofdramp en klagen over "de helft van het potje wachten in een gebouw"
  (`onderzoek.md` 7b en 7c). Een voorstel voor vaste niveaus per golf is daar niet overgenomen (`forum-onderzoek.md` 4).
- Spanningscurve (Jesse Schell, en de AI Director van Left 4 Dead): open met iets pakkends, bouw daarna op naar een finale, en wissel af.
  <https://www.gamedeveloper.com/design/trinity-part-6-intensity-ramps>, <https://arxiv.org/abs/2408.15001>

## Hoe er nu gekozen wordt

Eerst gelden de harde regels (`NOOIT_SAMEN`, `PVP_MIN`, `NIET_IN_GOLF`, geen ramp twee keer). Daarna wegen we elke toegestane golf als geheel:

1. **Genoeg te doen** (`DOEL_DRUK`): 0,6 in golf 1, 0,65 in golf 2 en 0,75 in golf 3, samen met wat al aan staat. Rustiger = snel minder kans.
   Een Zinkgat krijgt zo bijna altijd Vleermuizen, Disco of Vissstick zegt erbij, en een versterker komt bij een ramp die al druk is.
2. **De juiste golf** (`GOLF_FACTOR`): Overstroming, Zombies en Zinkgat hebben tijd nodig en komen weinig in golf 3. Zuivering, Hete aardappel en
   Half leven komen weinig in golf 1: wie dan al doodgaat, kijkt minutenlang toe. Rood licht blijft tot het einde aan en komt daarom liever later.
3. **Afwisseling en balans** (`balans.md`): wat je net had komt veel minder vaak.

Niets is helemaal verboden (`MINST`), dus elke ramp blijft langskomen.

## Resultaat

Hele potjes met `simuleer.js` (4 nepspelers, alle maps), 97 potjes met de oude en 172 met de nieuwe keuze. Die simulator kent `druk.js` niet.
"Rustig" zoals in `simulatie-gameplay.md`; ± = 95%-marge.

| | Oud | Nieuw |
|---|---|---|
| Golf 1 rustig | 37% (±7) | **17%** (±4) |
| Golf 2 rustig | 20% (±6) | 17% (±4) |
| Golf 3 rustig | 10% (±4) | 9% (±2) |
| Eerste golven die meer dan 60% rustig zijn | 34% | 13% |
| Spelers met een stilte van 25 s of langer in golf 1 | 17% | 5% |
| Blokken over aan het eind | 68% | 80% |
| Dood in golf 1 (nepspelers) | 34% | 45% |

- **Meer doden in golf 1:** vooral door opdrachten die nepspelers nooit opvolgen, zoals stilstaan bij Rood licht (16% → 25% van de spelers); door
  al het andere 18% → 20%. Echte spelers luisteren wel, maar golf 1 wordt iets spannender. De balans (`balans.md`) stuurt bij.
- **Hoe vaak:** met 4 spelers komt elke ramp in 12 tot 23% van de spellen, alleen in 15 tot 29%. Aan de ketting en de PvP-rampen komen niet als je alleen speelt.
- **Herhaling:** een ramp uit het vorige spel komt terug in 21% van de spellen (was 44%).
- Een eerste versie schatte Aan de ketting en Weerwolf te hoog in; die golven bleven rustig. Zo controleer je een schatting: kijk welke ramp in golf 1
  rustig blijft.

## Bijstellen

- Te rustig of te druk: `DOEL_DRUK`. Eén ramp verkeerd ingeschat: `DRUK`. Verkeerde golf: `GOLF_FACTOR`.
- Een nieuwe ramp moet in `DRUK` (de test controleert dat).
- Niet gedaan: Tornado en Zinkgat vaker bij spelers laten beginnen. Dat verandert de rampen zelf, niet de keuze.
