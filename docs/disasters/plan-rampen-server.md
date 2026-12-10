# Rampen naar de server (multiplayer stap 6): gedeelde afspraken

Doel: in multiplayer heeft iedereen **precies dezelfde wereld** en ziet iedereen **dezelfde ramp** (zoals Minecraft:
de server rekent, de browsers tekenen). Overstroming is het voorbeeld dat al werkt; de andere 22 rampen volgen, elk
met hetzelfde gedrag als nu (zie `rampen.md` en de commentaren in elk rampbestand). **Niet herontwerpen.**

Lees eerst: de uitleg bovenaan `web/disasters/js/disasters.js` (server-deel, browser-deel, `sctx`, `ctx.naarServer`,
`ctx.luister`), `web/disasters/js/rampen/overstroming.js` + `rampen/server/overstroming.js` (het voorbeeld),
`modules/disasters/rampen.js` (hoe de server het draait) en `web/disasters/js/explosie.js` (explosie in drie delen).

## Hoe een ramp eruitziet

- `web/disasters/js/rampen/server/<id>.js`: het **server-deel**, `export const id = '<id>'` en
  `export function maakServer(opties) { return { start, tick, stop?, toestand?, ontvang?, eindfase? } }`. **Zonder Three.js**
  en zonder iets dat Three.js importeert (ook niet indirect). De server pikt het bestand vanzelf op. Constanten
  (`TNTREGEN = {…}`) horen hier en worden door het browser-deel geïmporteerd.
  Controle: `node -e "require('./web/disasters/js/rampen/server/<id>.js')"` moet zonder fout laden.
  `eindfase(ctx, state)` (optioneel): de laatste 20 s van het spel (golven, `modules/disasters/golven.js`), voor een
  finale zoals de Overstroming die doorstijgt. Wordt één keer aangeroepen.
- `web/disasters/js/rampen/<id>.js`: het **browser-deel** (mag Three.js gebruiken), met `server: maakServer(…)`.
  Ook de factory-naam en -opties blijven gelijk: `disasters.html` registreert de rampen zoals nu.

## Regels

1. **Blokken veranderen alleen in het server-deel**, via `sctx.change(lijst, { settle })`. Online doet `ctx.change`
   in de browser niets. Ook `world.markeerBlok`/markeringen zijn beeld: het server-deel zegt wat, de browser kleurt.
2. **Toeval alleen op de server** (`sctx.random()`) voor alles wat ertoe doet (waar, wanneer, welk blok). In de browser
   mag toeval alleen voor beeld (deeltjes, wiebelen).
3. **Schade aan de eigen speler rekent de browser** (in `tick`/`ontvang`, met `ctx.player()`), zoals nu, uit wat de
   server stuurt (posities van wezens, inslagen, markeringen). De server doet geen schade.
4. **Alle spelers**: wat nu op "de speler" reageert (doelwit, achtervolgen, onder je voeten), doet dat op de server met
   `sctx.spelers()` (alle levende spelers; 1 tot 20). Bijv. elk wezen kiest het dichtstbijzijnde doel; De vloer is
   lava kijkt onder de voeten van elke speler (`pos.grond`). Werkt in de oefenmodus ook (dan is er één: `'jij'`).
5. **Wezens en vallende dingen**: de server houdt de posities bij. Kies het zuinigste dat er goed uitziet:
   - voorspelbare vluchten (vallend TNT, aambeeld, meteoor): één bericht bij het begin (plek, snelheid, tijd) en één bij
     de inslag; de browser rekent de vlucht zelf voor het beeld;
   - wezens die sturen (zombies, draken, vleermuizen, withers, dieren): hooguit 10× per seconde een compacte lijst
     (getallen afgerond op 2 decimalen, arrays in plaats van objecten), en de browser tekent ±100 ms in het verleden
     tussen twee updates in (zoals `js/spelers.js` met andere spelers).
6. **Van speler naar server**: `ctx.naarServer(id, bericht)` (bijv. `{ sla: wezenNr }` vanuit `js/slaan.js`-doelen).
   De server controleert het (leeft de speler, staat hij dichtbij genoeg volgens zijn serverpositie?).
7. **Eén speler raken** (vleermuis pakt speler X, zombie slaat X): de server beslist en zendt `{ …, wie: spelerId }`;
   de browser vergelijkt met `ctx.ikId()`. Of `sctx.zendNaar(spelerId, …)`.
8. **`toestand()`**: alles wat een laatkomer of iemand die herlaadt nodig heeft om de ramp nu goed te zien (wezens,
   markeringen, fase, timers). Blokken hoeven niet: die stuurt de server zelf.
9. **Oefenmodus moet blijven werken**: daar draaien beide delen in de browser (zend gaat direct naar ontvang).
10. **Prestaties** (de gebruiker eist dit bij elke ramp): servertick p95 < 1 ms met 4 spelers; gemiddeld < 5 kB/s per
    speler (korte pieken mogen); geen allocaties in het gewone pad van tick waar dat redelijk kan; geen O(map) per tick.
11. Code en commentaar in het **Nederlands**, in de stijl van de bestaande bestanden. Uitleg bovenaan het bestand
    bijwerken (wat draait waar, welke berichten).

## Bestanden

- Schrijf **alleen** je eigen rampbestanden en de gedeelde bestanden die in je opdracht staan.
- **Niet aanpassen**: `disasters.html`, `js/disasters.js`, `modules/disasters/*`, `js/blokwereld.js`, `js/explosie.js`,
  `js/wezens.js`, `js/effecten.js`, `js/slaan.js`, `js/player.js`, `docs/disasters/*.md`. Heb je daar iets nodig, zet het
  dan in je verslag (de hoofdsessie bouwt het in); werk eromheen als dat kan.
- **Niet committen** (de hoofdsessie commit). Geen git-commando's die iets veranderen (geen stash, checkout of reset):
  er werken andere agents tegelijk in dezelfde map.

## Testen

- `node scripts/disasters/test-ramp.js <id> 60` moet slagen (geen fouten, nep-browser en laatkomer = server,
  controles kloppen, p95 < 1 ms). Laat ook `node scripts/disasters/test-rampen.js` en `test-lobby.js` slagen.
- Schrijf er voor jouw ramp gerust een eigen test bij (`scripts/disasters/test-<id>.js`), bijvoorbeeld dat een
  wezen het dichtstbijzijnde doel kiest, of dat een `ontvang` van te ver weg genegeerd wordt.
- Browser (optioneel, traag): `PORT=<eigen poort> node scripts/disasters/devserver.js` (iedereen beheerder, korte
  timers), dan Playwright uit `~/.npm/_npx/e41f203b7505f1fb/node_modules/playwright` met
  `executablePath: '/usr/bin/chromium-browser'` en `args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader',
  '--ignore-gpu-blocklist']`. Twee pagina's `…/disasters?online&gast=A` en `&gast=B`; wacht tot
  `window.__net.toestand.fase === 'spel'` en `window.__disasters.world` bestaat (laden duurt daar > 15 s); start met
  `window.__disasters.rampen.start('<id>')`; vergelijk daarna de blokken van beide pagina's. Let op `pageerror`.
  Kies een eigen poort (8800 + je nummer) en stop je eigen server na afloop (alleen je eigen proces).

## Verslag (je laatste bericht)

Kort: welke bestanden, wat er nu op de server draait en wat in de browser, welke berichten (en hoe groot), de uitvoer
van `test-ramp.js`, wat je in de browser getest hebt, afwijkingen van het oude gedrag, en wat je nodig hebt in gedeelde
bestanden die je niet mocht aanpassen.
