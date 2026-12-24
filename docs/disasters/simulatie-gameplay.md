# Simulatie van de gameplay: gebeurt er genoeg? (22 dec 2026)

Vraag van de gebruiker: is het niet te saai qua rampen? Uitkomst bewaard voor later; **er is niets aan het spel veranderd**.
Opnieuw draaien: `node scripts/disasters/simuleer.js` (±1,5 minuut; geen database).

## Hoe gemeten
53 verschillende potjes op alle 8 maps, 4 nepspelers per potje, met de echte golven, server-rampen en browser-delen. De
spelers lopen rond, keren om bij een afgrond en ontwijken rampen niet. "Rustig" = geen schade, geen verdwenen blok binnen
12 blokken, geen wezen binnen 10 blokken en geen ramp met een regel die je bezighoudt (zoals Disco of Vissstick zegt).

Beperkingen: geen echte spelers; dodelijkheid is dus een bovengrens. Wat je in de verte ziet telt als rustig. Zonder
items, Laserveger, Aan de ketting en de nieuwe omgezette maps. Per ramp maar 4 tot 15 potjes. De oude versie is met 11
potjes te weinig gemeten om te vergelijken.

## Uitkomst
| | Golf 1 | Golf 2 | Golf 3 |
|---|---|---|---|
| Rustig | 27% | 21% | 12% |
| Schade | 15% | 18% | 34% |

- 83% van de spelers gaat dood, mediaan na 62 s. Meestal 2 tot 4 rampen tegelijk.
- 44 stiltes van 25 s of langer, waarvan 27 in golf 1, vooral bij rampen op één plek.
- Rustig in de golf waarin de ramp begon: Weerwolf 66%, Aardbeving 48%, Zinkgat 45%, Tornado 45%, Atoombom 39%,
  TNT-regen 35%. Rond 0%: Disco, Brekende grond, Rood licht, Zonnevlam, Vissstick zegt, Vloer is lava, Zuurregen.
- Saaiste potje (77% rustig): Zinkgat + Black-out, Stormloop + Drunk, Aardbeving op castle.

Sloop: gemiddeld 74% van de blokken over, laagst 20% (dat saaiste potje op castle). Eén ramp alleen, 180 s, stilstaande
spelers, één run per map (castle / area-51 / gondola, % blokken over):

| Ramp | Over | Ramp | Over |
|---|---|---|---|
| Stormloop | 45 / 40 / 62 | Atoombom | 72 / 75 / 70 |
| Zinkgat | 65 / 66 / 70 | Meteoren | 92 / 94 / 94 |
| Draken | 66 / 62 / 68 | Tornado | 93 / 94 / 97 |
| TNT-regen | 66 / 69 / 77 | Aambeeldregen, Aardbeving | 98 of meer |

## Ideeën voor later (niet gebouwd, de gebruiker wil het eerst zo laten)
Idee 1 is op 24 dec 2026 breder gebouwd: zie `rampkeuze.md`, ook voor nieuwe metingen.
1. Komt er in golf 1 een ramp op één plek (Zinkgat, Tornado, Atoombom), kies er dan altijd een secundaire bij die
   iedereen bezighoudt (Vissstick zegt, Disco).
2. Tornado en Zinkgat vaker in de buurt van spelers.
3. Sloopbudget: rampen die veel slopen minder vaak samen, en Stormloop sloopt minder als de map al flink kapot is.

Vergelijk dit eerst met de echte potjes uit `node scripts/disasters/balans-rapport.js`.
