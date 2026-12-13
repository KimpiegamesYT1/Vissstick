# Forumonderzoek Hypixel Disasters (aanvulling op onderzoek.md)

> Gemaakt op 13 dec 2026. Bron: ongeveer 35 threads op hypixel.net (zie bronnenlijst). De fandom-wiki was onbereikbaar en is niet gebruikt.
> Lees dit samen met `onderzoek.md` en `rampen.md`. Er is geen code aangepast.
>
> **Hoe betrouwbaar?** Elk feit heeft een label:
> - **[DEV]** = developer/staff (2008Choco = Minigame Developer, of het account "Hypixel Team", of ConnorLinfoot). Telt het zwaarst.
> - **[PATCH]** = officiële patchnotes (Hypixel Team of 2008Choco als startpost).
> - **[SPELER]** = waarneming of gok van een speler, niet officieel.
> - **NIEUW** = staat niet in onderzoek.md. **AFWIJKING** = botst met onderzoek.md of rampen.md.
> - Oudere versies zijn gemarkeerd (v0.1 dec 2024, v0.2 feb 2025, v0.3 apr 2025, v0.4 sep 2025, v1.0 16 dec 2025, patch 4 feb 2026).
>
> Beperking: de webtool gaf soms een 429 (te veel verzoeken) en gaf alleen samenvattingen van pagina's. Niet elke pagina 2+ van elke thread is gelezen. Een speler-claim zonder getal in de bron staat hier ook zonder getal.

## Belangrijkste nieuwe dingen (top 15)

1. **Stampede doet maar één keer schade/knockback per golf** [PATCH, patch 4 feb 2026]. NIEUW. Waarschuwingsdeeltjes zijn verticaal strakker, en waarschuwingsgeluid en titel komen alleen als je in de gevarenzone staat. Spelers: de ramp blijft het hele potje actief en slopen veel blokken (speler: tot ±90% van de blokken op een korte map).
2. **Hoe lang duurt een potje echt:** elke ramp duurt **50–80 s** (pseudo-willekeurig), een potje dus **150–240 s plus 10 s voorbereiding**; "2:30–4:00 is standaard" [DEV, 2008Choco, jan 2026]. NIEUW (cijfers). Eerder was het potje 3:30 en in v0.2 ingekort naar 2:30 (vraag van een speler bij de patch; niet door staff bevestigd). Dit AFWIJKT van "ongeveer elke minuut een golf" in onderzoek.md.
3. **Dragons zijn bij de eerste versie goed voor "net iets meer dan 50% van alle spelerdoden"** [PATCH, 12 dec 2024]. Daarna: v0.2 = 2/2/3 draken per golf, 70% snelheid, schade 4 → **2 hartjes** [PATCH]; v0.3 = altijd **3 draken** [PATCH]; 28 feb 2025 snelheid weer normaal ("vanilla") [PATCH + DEV]. AFWIJKING van "1,5–3 hartjes" en van "aantal = golfnummer + 1" (4b, oud).
4. **Aambeeldregen veroorzaakt "< 3% van alle doden"** [DEV, 2008Choco, 28 feb 2025]. NIEUW. Aambeeldregen is sinds 28 feb 2025 **blijvend** [PATCH] en doodt in één klap zonder Hard Hat.
5. **Private-game modifiers** [PATCH v1.0]: levensbuffer x1/x2/x3, natuurlijk herstel (traag = ½ hart per 8 s, snel = ½ hart per 4 s), geen valschade, permanente PvP, powerup-hoeveelheid x0/x1/x2/x4, en een instelbaar rampenschema. NIEUW. Goed voor onze eigen lobby-opties.
6. **Disco meet de positie één keer per seconde** en straft terugkeren naar een recente plek; dat is bewust zo gekozen om te voorkomen dat spelers in kleine cirkels lopen [DEV, 2008Choco, jan 2026]. NIEUW (precieze regel).
7. **Rood licht, groen licht (v1.0):** de marge van 1 blok is weg; ook springen, klimmen (ladders, klimop) geeft schade [PATCH]. Duwen door water, draken, tornado's en zombies telt als bewegen [SPELER]. Schade volgens spelers 4–5 hartjes per fout, niet bevestigd [SPELER]. AFWIJKING: onderzoek.md noemt nog "~1 s respijt".
8. **Powerups verdwijnen niet zolang een speler binnen 20 blokken (vierkant) en 1,5 blok hoogte staat** [PATCH, 28 feb 2025]. NIEUW. Powerups kunnen sinds v0.3 altijd spawnen (geen extra voorwaarden). Op Melon Mall spawnen ze niet natuurlijk; daar koop je ze van dorpelingen met goud.
9. **Muntbeloning** (Arcade-coins): winst +100, 30 s overleven +10, kill bij Purge/als weerwolf +5, powerup +5, dood na ≥30 s +25, Purge overleefd +25 [SPELER, Rayjer, bevestigd door een DEV-opmerking over multipliers]. NIEUW. Multipliers gelden **niet** voor Disasters-coins (gemeld als bug in feb 2026, als "bekend" bevestigd).
10. **Solar Flare staat sinds feb 2026 "voor onbepaalde tijd" uit** [PATCH + DEV] wegens FPS-problemen op 1.8-clients. Flood + Nuke samen laat 1.8-clients vastlopen (fluids boven de void) [DEV]; daarom is Flood uit op Monorail. Patch 4 feb 2026: water vult de Nuke-krater niet meer. Bevestigt wat onderzoek.md zei, maar nu met de reden.
11. **Hot Potato en Purge hebben spelersminima** [PATCH v0.2]: Purge niet bij ≤5 spelers, Hot Potato niet bij ≤4, Weerwolf niet in golf 3 en niet bij ≤3 spelers. NIEUW. Hot Potato geeft 1 s respijt na doorgeven, drager Speed II, explosie 25% groter [PATCH].
12. **Rampen die nooit samen komen** (geverifieerd): Withers + Dragons, Flood + The Floor is Lava [PATCH v0.2]; Rood licht + Floor is Lava [SPELER, Rayjer]. 2008Choco: "exclusivity is in the cards" en rampen kunnen anders gedragen afhankelijk van wat al actief is [DEV, dec 2024]. Spelers vragen ook Withers + Rood licht te schrappen (niet bevestigd).
13. **De vloer is lava heeft bewust een vertraging op slabs en trappen**, zodat spelers niet in blokken glitchen [DEV]. Lava doet 2 hartjes schade bij aanraking [SPELER]. Vuur verdwijnt als het blok eronder lava wordt [PATCH v0.4].
14. **Withers en tornado bij weinig spelers:** bij 1 speler blijft een wither "nooit weg" (lock-on); de tornado volgt overlevenden veel vaker [SPELER, jan–mei 2026]. In v0.3 is al gefixt dat Withers "verveeld raken" en de laatste speler negeren [PATCH]. NIEUW: dit is het gewenste gedrag van de ontwikkelaars niet duidelijk; waarschijnlijk een randgeval dat we moeten begrenzen.
15. **Schrapt/afgevoerde rampen en ideeën met cijfers** [PATCH + DEV, "Where are the v0.1 ideas" feb 2026]: Tsunami (45–60 s na waarschuwing, ~8 hartjes bij directe treffer), Quick Maths en Scrambled (geschrapt om toegankelijkheid: rekenen, typen, dyslexie), Orbital Laser en Blizzard (wachten op moderne clients). NIEUW.

## 1. Algemeen en rondeverloop

| Feit | Bron | Label |
|---|---|---|
| Elk potje: **3 golven**, per golf meestal 1 ramp, soms meer. Secundaire rampen komen alleen samen met een primaire. Doel: 20+ rampvarianten. Gemaakt tijdens game jam 2023. | new-prototype-game-disasters (4 dec 2024) | PATCH, v0.1. Bevestigt |
| Start Prototype-lobby 4 dec 2024 met **9 rampen** (primair: Zombie Apocalypse, Meteor Shower, Lightning, Flood, Dragons; secundair: Acid Rain, Hot Potato, Werewolf, Purge) en **2 maps** (Paradise, Monorail). | idem | PATCH, NIEUW (precieze startlijst; Acid Rain was toen nog secundair) |
| v0.2 (18 feb 2025): Acid Rain promoveert naar primair. | v0.2-thread | PATCH. Bevestigt |
| Elke ramp duurt **50–80 s**, willekeurig, geen patroon per map of ramp. Een potje: 150–240 s plus 10 s voorbereiding. "2:30–4:00 is standaard." 6:43 = uitschieter, door serverprestaties. | nitpicks-thread (jan 2026) | **DEV**. NIEUW |
| Rayjer meldt in spelersgames min. 2:30 en max. 4:00 als timer. | worst-combinations | SPELER, stemt overeen met DEV |
| Een speler (T2Turtlegirl) noemt de vorm "golven die elk twee rampen koppelen". | worst-combinations | SPELER |
| Eerste **2 s** van het potje: schade-onkwetsbaar. Slimeblok: valschade bij volgende landing geneutraliseerd. | v0.2-thread | PATCH. Bevestigt |
| Namen groen; Purge: vijanden rood. Prefix [HOT POTATO] en [WEREWOLF]. Winnaars worden toeschouwer. Levenden en toeschouwers zien elkaars chat. | v0.2-thread | PATCH. Bevestigt |
| Vuur is het enige blok dat je met je vuist kunt breken (uitslaan van vuur). | basic-guide | SPELER |
| Door een speler verlaten potje telt **niet** als dood (opzettelijk). Achievement "Full House" telt dat ook niet mee. Ranglijsten gebruiken wins; het woord "Wins" op de stats-NPC was een fout (moet "Survivals"). | nitpicks-thread | **DEV**. NIEUW |
| "Winner" is sinds v1.0 hernoemd naar **"Survivor"**; men kan meerdere survivors hebben. | v1.0-thread | PATCH. NIEUW |
| Items vallen bij dood (behalve bij de weerwolf). Items kunnen sinds v0.3 aan anderen worden gegeven (powerups die items opleveren). In v0.2 was droppen nog verboden. | v0.2/v0.3/v1.0 | PATCH. NIEUW (verloop) |
| Prestaties: Disasters werkt het best op moderne clients (1.21.x); 1.8 heeft problemen met licht en veranderende wereld; 1.21 heeft geen "winning buff". | v1.0-thread (2008Choco) | **DEV**. NIEUW |
| De Spaceship-map gebruikt de End-dimensie (skybox). Daardoor spint het weerwolf-kompas willekeurig op de client (vanilla 1.8-beperking), opgelost met een lore-notitie. | patch 4 feb 2026 | **DEV**. NIEUW |
| Statistiek van een speler (150 potjes, bekend uit onderzoek.md): 60% winst, max. 15 overlevenden, 55 Purge-potjes waarvan er 5 verloren gingen doordat de PvP-voorwaarde niet werd gehaald (~9% van Purge-potjes), Castle het meest gespeeld. | 150-games-thread | SPELER. Bevestigt |

**Lessen voor ons:** onze golflengte kan uit een tabel komen: 50–80 s per ramp, 10 s start, totaal ±2:30–4:00 (AFWIJKING t.o.v. "elke minuut"). Prestatie-instellingen per client zijn bij ons minder een probleem, maar het patroon "ramp met veel wereldwijzigingen = hoogste last" geldt ook voor ons (Flood + Nuke).

## 2. Per ramp

### Primair

**Acid Rain** [meeste SPELER, enkele PATCH]
- Is sinds v0.2 primair. Vernietigt volgens een speler "ongeveer 70% van het speelbare gebied" [SPELER, noDivinity]. Lost de bovenste laag water of lava niet meer op (fix 28 feb 2025) [PATCH]. Lost ook valluiken/halve blokken op (v0.2 [PATCH]).
- Spelers kunnen zich tussen gebouwen verplaatsen zonder meer dan 1 hart schade [SPELER, KipPaardKoe]. Veel spelers noemen het nog steeds de meest irritante ramp en willen één golf (zie onderzoek.md 7c).
- Hard Hat: 10 s totale immuniteit tegen Acid Rain, of één extra leven tegen een aambeeld; durability 10 (gouden helm: 32) [SPELER, BreadLoaf87 powerup-guide].

**Dragons** [PATCH tenzij anders]
- v0.1: net iets meer dan 50% van alle doden, "worden verzwakt" (12 dec 2024).
- v0.2: 2/2/3 draken, snelheid 70%, schade 2 hartjes (was 4), minder langs de rand, sneeuwballen sturen ze om.
- v0.3: **altijd 3** ongeacht golf.
- 28 feb 2025: snelheid weer normaal (DEV: "They do be zoomin'", vanilla snelheid).
- Draken kunnen onzichtbare spookblokken achterlaten waarin je een paar seconden vastzit [SPELER, Rayjer].
- Schade 2 hartjes en "raken zelden" [SPELER, BubbuKitty0000]. Vallen na een lancering telt als Dragons-schade (v0.3 [PATCH]). Launch Pad werkt voor niet-spelers, behalve draken en withers (patch feb 2026).
- AFWIJKING: onderzoek.md zegt 1,5–3 hartjes en 3 draken. Huidig: 3 draken, 2 hartjes (uit patchnotes; de huidige schade is niet opnieuw vermeld).

**Flood** [PATCH]
- Paradise: maximum Y 110 → 120 (v0.2). Basis-guide noemt "Y119" (water tot y-1?). Stijging kan 2 blokken tegelijk zijn. Laatste 20 s na het maximum: stijgingsinterval altijd het **traagste** (als golf 1), vroeger afhankelijk van de golf (28 feb 2025). AFWIJKING van "In de laatste 20 seconden stijgt het verder dan dat maximum": de interval is nu vast traag.
- Als primaire ramp in de laatste golf stijgt het water "veel sneller" [SPELER, Rayjer].
- Vervangt alle niet-volle blokken: valluiken, borden, deuren, drukplaten, sneeuwlagen (v1.0), stenen knoppen (dec 2024), struikeldraadhaken, hendels (v0.2). Saplings (patch feb 2026).
- Flood doet niet langer schade aan boten (28 feb 2025) [PATCH]. Spelers in een boot krijgen geen schade. Staan in luchtspleten van hekken telt niet meer als veilig (v0.4).
- Flood werkt niet op **Monorail** (void; 1.8 loopt vast bij fluids boven de void) en niet op **Castle**; volgens spelers ook niet op Arctic Lab [DEV voor Monorail, SPELER voor de rest]. Flood doet geen velocity-reset meer bij schade (dec 2024 [PATCH]).
- Flood + Nuke: lag/limbo op 1.8; opgelost in patch 4 feb 2026 (water vult de krater niet meer).

**Fragile Ground** [SPELER]
- Mr_Pixel456 geeft 10/10 en wil de grond ¼ minder breekbaar; een andere speler wil één golf. Niet bevestigd. NIEUW (weinig cijfers).

**Lightning** [PATCH/SPELER]
- v0.2: treft ook spelers die "bijna stilstaan" (willekeurige tijd), met waarschuwing. Waarschuwing 1–2 s (gele deeltjes + statisch geluid). Fix 28 feb 2025: slaat niet meer door gebouwen heen als je stilstaat.
- Meeste schade komt van de val erna [SPELER]. Ontwijken kan als je binnen 0,3 blok van een rand staat; Floor is Lava binnen 0,001 blok [SPELER, PitGlitch, eerste patch]. Lightning doodt zelden en geeft meestal de genadeklap [SPELER].

**Meteor Shower** [PATCH]
- v0.2: vuurverspreiding aan. Op Spaceship vallen meteoren van alle kanten (boven, onder, zijkant) [DEV, v0.4]. Meteorieten volgen de deeltjesinstelling van de client (dec 2024).

**Sinkhole** [SPELER + PATCH]
- Eet volgens spelers "een kwart tot een derde" van de map (afhankelijk van de golf), tot ongeveer 2/3 [SPELER]. Void-dood na het zinkgat telt als Sinkhole (v0.3). Fluids worden volledig verwijderd, inclusief hologrammen van opgegeten vuilnisbakken en automaten (v1.0).

**Solar Flare** [DEV/PATCH]
- In het v1.0-rooster, daarna **uitgezet** (patch 4 feb 2026, "voor onbepaalde tijd"); reden: constante licht- en wereldupdates op 1.8-clients. Aanvankelijk idee (dec 2024): blokken in zonlicht vatten willekeurig vuur dat zich verspreidt.
- Ook 1 poster: zet spelers in brand zonder waarschuwing. In de poll "ramp die je zou schrappen" kreeg hij 13 van 64 stemmen.

**Stampede** [PATCH/SPELER]
- Lanceert dieren over de hele breedte; "23 dieren" (grap/waarneming [SPELER, BLORP]).
- Alleen **één keer per golf** schade of knockback (patch 4 feb 2026). Waarschuwingen: deeltjes verticaal strakker, geluid en titel in de gevarenzone.
- Spelers (voor de patch): treft ver buiten het pad (gevarengebied), geen waarschuwing, kan blokken ver slopen; sommige maps onleefbaar. Voorstellen: breedte 20–30 blokken, de helft van de maplengte, één golf [SPELER].
- Spelerstellingen: "75% kans op dood bij een treffer" (SPELER), "zekere dood op ongeveer de helft van de maps in ronde 1-2" (SPELER). Niet bevestigd.
- Tegenmaatregel: water als lift, ladders, stenen om hoogte te wisselen (zie ook onderzoek.md 7c). Gaten in de stoot ontwijken [SPELER].

**The Floor is Lava** [PATCH + DEV]
- Titel-melding bij start voor iedereen (28 feb 2025). Drukplaten boven omgezette blokken verdwijnen (v1.0). Wol-voortgang vat geen vuur meer (v1.0). Vuur boven een lava-blok verdwijnt (v0.4).
- Boot beschermt niet tegen "kijken naar één blok" (zie 5b). De "wolkenstap" op slabs en trappen is bewust (DEV).
- Lava = 2 hartjes bij aanraking [SPELER, HyrMC]. Vlammend lava en vuur blijven schade doen na afloop van de ramp [SPELER, NK53]. Blijft één golf.
- Rood licht en Floor is Lava komen nooit samen [SPELER]; Floor is Lava met Flood nooit [PATCH].

**TNT Rain** [SPELER]
- Opties: "blocks"-geluid vermindert het lawaai (client-instelling). Soms zijn explosie en animatie niet synchroon (serverlag [DEV]). Lont is "prima" [SPELER, Mr_Pixel456].

**Tornado** [PATCH]
- v1.0: pakt spelers uit boten (ze worden uit het voertuig gegooid), minder verticale trilling, geen clientlag meer door water. Val na uitwerpen telt als Tornado-schade (v0.3). Kleur Gray (feb 2025). Ongeveer 80 blokken hoog [SPELER, basic-guide].
- Een speler: "tornado's kunnen sommige spelers niet eens oppakken" (afhankelijk van dak) [SPELER].

**Withers** [PATCH]
- v0.2: slopen blokken waar ze doorheen gaan (28 feb 2025 [PATCH]); negeren onzichtbare spelers; vallen geen powerups meer aan; stoppen na een dood (feb 2025). v0.3: altijd **3 withers**; bored-bug opgelost. v0.4: onzichtbare laatste speler wordt niet meer geviseerd. Spelers zien: schade te laag, geen cooldown tussen schoten; bij weinig spelers lock-on.
- Nooit samen met Dragons [PATCH].

**Zombie Apocalypse** [PATCH]
- Giants stampen elke **10 s** (dec 2024). Pyro-zombies slopen blokken op hun pad. Zombies met vis krijgen Knockback II, er zijn skeletten en TNT-zombies. Dode spelers worden zombie. Re-enabled na een tijdelijke uitschakeling (feb 2025). Onzichtbaarheid stopt aanvallen van zombies en skeletten (v0.4). Volgen geen toeschouwers meer. Weerwolf wordt niet door skeletten geviseerd.
- Diamant-zwaard-zombie: 7 hartjes per klap; een zombie sloopt een driedubbele muur "bijna direct" [SPELER, v0.2-era].
- "Skeletten zijn de hoofdbedreiging" en 1.8-pijlen zijn bijna niet te ontwijken [SPELER].

### Secundair

**Anvil Rain:** één-slag-dood zonder Hard Hat. Blijvend sinds 28 feb 2025. < 3% van alle doden [DEV].

**Bat Swarm:** v1.0. Bats kunnen niet gedood worden [DEV, onderzoek 7c]. Weerwolf wordt niet geviseerd (feb 2026) en toeschouwers kunnen er niet meer naar slaan. Een speler: 90% van zijn doden [SPELER]. Spelers: staan onder een blok (2 hoog) is genoeg; meer lagen tegen withers.

**Blackout:** v0.3. Duurt tot de volgende golf. Weerwolf is immuun (v0.4). Alleen Milk Bucket herstelt (haalt negatieve effecten weg [DEV], geen positieve).

**Disco:** zie top 15 punt 6. Positie per seconde vergeleken; terugkeren naar een plek waar je net was = schade. Spelers klagen: draaien van 180° en zwemmen lijken te tellen.

**Grounded:** springen uit. "ongeveer 50 s" [SPELER, basic-guide]; "een paar seconden tot ongeveer een minuut" [SPELER, ontwerplijst]. Jump Boost heft het op (v1.0 [PATCH]); een speler wil ook Milk. Grounded en Jump Boost bij weerwolf: bugfix voor 1.20.4 en lager.

**Half Health:** v0.3. Max 5 hartjes (10 HP). Effect en schade blijven niet hangen als je weggaat (v0.4).

**Hot Potato:** v0.2: 1 s respijt na doorgeven, drager Speed II, explosie +25%, minimaal 5 spelers (niet bij ≤4), weerwolven kunnen hem niet krijgen. 28 feb 2025: explodeert als de drager doodgaat of weggaat. Alleen **één** aardappel per ronde (een speler vraagt 2–3 in golf 1). Explosie vernietigt alleen blokken, geen vuur [SPELER]. Fix feb 2026: kleine schade bij doorgeven kon dodelijk zijn.

**Hypixel Says:** v1.0. "Jump" wordt niet meer gevraagd tijdens Rood licht (patch feb 2026). Je krijgt schade als je een actie doet **zonder** "Hypixel Says". Er is een timer, geen snelheidsbonus [SPELER]. Opgeven (2 hartjes, onderzoek.md) niet opnieuw bevestigd.

**Nuke:** v1.0. Een vierde van de map [SPELER], eenmalig. Slimeblokken veranderen niet meer in overgangsblokken (patch feb 2026), zodat je kunt stuiteren. Jump Pad in het kwadrant gaf foute bloktoestanden (gefixt). "Mijn favoriete ramp om te maken" [DEV, 2008Choco].

**Purge:** minimum **6 spelers** (niet bij ≤5) [PATCH]. Eindigt direct bij drempel 0 of lager (alleen private games). Grens is de helft; een speler stelt 1/3 voor, een ander 3/4.

**Red Light, Green Light:** zie top 15 punt 7. Tijdens rood licht jagen Withers je; dat is bijna zeker de dood [SPELER]. Samen met schade door een vleermuis of een duw door water/tornado/zombie: "geen invoer" is genoeg voor dood [SPELER]. Voorstellen: schade eenmaal per kleurwissel; cap van 1 hart met 5 s cooldown; onkwetsbaarheid voor andere rampen tijdens rood licht [SPELER, geen DEV].

**Swappage:** v0.3 niet meer persistent (eindigt bij de volgende ramp). Spel eindigt als nog maar één speler leeft. Schade bij wisselen is gefixt (Rood licht). Weerwolf immuun (v1.0). Spelers kunnen vastraken in niet-solide blokken (gefixt voor cauldrons).

**Werewolf:** v0.2: permanente Speed I, Depth Strider II-laarzen, volledig genezen bij kit, afstand in actiebalk, deeltjesaura voor anderen, Blindness (een paar seconden) in plaats van Slowness II, niet in golf 3 en niet bij ≤3 spelers. v0.3: kompas wijst richting (geen afstand). v0.4: kan geen armor-powerups pakken, immuun voor Blackout. v1.0: laat items niet vallen bij dood. Weerwolf en kompas: op Spaceship werkt het niet (End-dimensie). Weerwolf is niet immuun voor drowning of void [SPELER].

### Ideeën die de ontwikkelaars (in dec 2024) noemden, maar niet gebouwd zijn
Tsunami, Earthquake, Creepers From Outer Space, Blizzard, Famine, Plague, Corruption, Killer Slime (+1 hart per kill, bij 9 kills one-shot), Silverfish Infestation (25% kans per geblokt blok door explosie), Sabotage (Stun 5 s, Ground 10 s, Blindness 30 s, Damage 2 hartjes + 2 s stun, TNT cooldown 20 s, landmijn 4-blok trigger, max 2), Quick Maths en Scrambled (geschrapt). Zie onderzoek-thread "Where are the v0.1 ideas today" voor cijfers (bijv. Tsunami 8 hartjes bij direct treffen en 3 hartjes aan het einde; Earthquake: scheur wordt 3–5 blokken breed; Creepers: golven van 15–30 s; Plague: ~½ hart per paar seconden, Milk geneest). Alleen de cijfers uit het officiële ontwerpvoorstel zijn [PATCH]; de rest komt van een speler (BreadLoaf87) die de ideeën opnoemt en 2008Choco bevestigt alleen de bevindingen over Tsunami, Blizzard, Orbital Laser en Quick Maths/Scrambled.

## 3. Powerups

| Item | Feit | Bron / label |
|---|---|---|
| Spawn | Sinds v0.3 geen extra voorwaarden: elk powerup kan altijd spawnen. Aantal per potje niet vermeld. **Power Up Abundance**: x0, x1 (standaard), x2, x4. Melon Mall heeft geen natuurlijke powerups (dorpelingen verkopen ze voor goud). | PATCH. NIEUW |
| Verdwijnen | Powerups blijven bestaan zolang een speler binnen 20 blokken (vierkant) en 1,5 blok hoogte staat; anders verdwijnen ze (na een tijd, niet vermeld). | PATCH 28 feb 2025. NIEUW |
| Oppakken | Niet bij volledig inventaris (v0.4; snowballs geven 16 items, twee snowballpowerups kunnen alles vullen). Gouden pantser niet als het slot bezet is (v0.4). Weerwolf kan geen armor-powerups pakken. Bij volle inventaris worden powerups nu niet meer vernietigd. Powerups blokkeren geen projectielen (parels, pijlen) meer. | PATCH. NIEUW |
| Flippers | Spawnen **alleen terwijl Flood actief is** (28 feb 2025). | PATCH. NIEUW |
| Hard Hat | Glans-effect; 10 durability; 10 s immuniteit tegen zuurregen of één aambeeld. | PATCH + SPELER |
| Sword | IJzeren zwaard vervangen door **stenen zwaard** (28 feb 2025). Ook handig tegen zombies. | PATCH + DEV |
| Potions | Altijd splash-potions; je kunt ze op anderen gooien ("volle effect") [DEV]. Duur staat in de naam, bijv. "Splash Potion of Speed (0:30)". Duur is 30 s voor Health II, Jump Boost III, Invisibility, Speed II, Fire Resistance [PATCH]. Niet-spelers worden niet geraakt door potion-powerups (feb 2026). | PATCH |
| Automaat (Monorail) | Gratis, **60 s cooldown per speler**. Potion-duren: Slowness II 10 s, Blindness I 5 s, Instant Health II direct (+4 hartjes), Regeneration II 4 s (v0.3: 8 s), Invisibility 15 s, Jump Boost III 30 s, Speed II 15 s. Potion-namen zijn aangepast (feb 2026). | PATCH. NIEUW (volledige duren) |
| Vuilnisbakken (Paradise) | Springen erin = teleport, met cooldown; op cooldown word je eruit gegooid (feb 2025). Gesloopte bakken zijn geen doel meer. | PATCH |
| Water Bucket | Eén keer; water verdwijnt niet meer (v0.3) en stroomt; niet in cauldrons plaatsbaar. | PATCH |
| Milk Bucket | Haalt **alleen negatieve effecten** weg. | DEV |
| Launch Pad | Blijft liggen; ook voor niet-spelers behalve draken en withers (feb 2026). Spelers rapporteren valschade bij landing van bovenaf. | PATCH + SPELER |
| Dig Site Shovel | Arctic Lab. Wijst naar dichtstbijzijnde dig site; **tot 3** extra powerups; veel sites spawnen willekeurig bij start; durability werd gecorrigeerd (feb 2026). Een speler: meer dan 3 items in ongeveer 1 van 15 games. | DEV + PATCH. Bevestigt 5b |
| Melon Mall | Goud (alleen daar), niet weggooibaar, valt bij dood; dorpelingen verkopen powerups; invisibility werkt niet op NPC's. Goud spawnt binnen, meest op de 2e verdieping. | DEV + SPELER |
| Spaceship | Ruimtehelm bij start (kan door een helm-powerup worden vervangen); zombies/skeletten dragen er ook één. Onzichtbaarheid maakt de helm ook onzichtbaar. | DEV + PATCH |
| Nieuwe in v1.0 | Throwing TNT, Launch Pad, Fire Resistance Potion, **Random**. | PATCH |
| Slechte combos | Launch Pad zonder Feather Falling = "doodsval" [SPELER]. Snowballs: een duw "tijdens rood licht" telt niet als bewegen [SPELER, BubbuKitty0000, tegen de guide]. | SPELER |
| Gebruik snowballs | 2008Choco: snowballs hebben "nog een gebruik dat maar weinig mensen kennen" (niet uitgelegd). | **DEV**. NIEUW |

Afwijkingen: onderzoek.md zegt Hard Hat "10 duurzaamheid" (klopt), Instant Health II "+4 hartjes" (klopt), "Slowness 10 s, Blindness 5 s" (klopt), "Regeneration 3 hartjes in 8 s" (klopt sinds v0.3). Automaat-potions duren 15 s behalve Jump Boost (30 s) [SPELER].

## 4. Golven en timing

- Basis: 3 golven, 1 primaire ramp per golf, kans op secundair [PATCH]. Kans-verloop (exact): **20% (v0.1) → 75% (12 dec 2024) → 50% (v0.2) → 75% (v0.3, apr 2025)**; staff vraagt feedback. Een speler (NK53) wil 60% [SPELER]. Wij hebben dit al in onderzoek.md; de data van wijziging zijn nu zeker.
- Ramp-duur: **50–80 s** per ramp [DEV]. Geen vaste golftijd per minuut.
- Voorbereiding: 10 s. Eerste 2 s zonder schade.
- Basis-guide noemt 3 "rolls" per ronde: één gegarandeerd primair plus soms secundair [SPELER].
- v0.2: een speler vraagt waarom de potjes van 3:30 naar 2:30 gingen [SPELER, onbeantwoord]; v0.2 poster wil 3,5 min houden [SPELER].
- Ramp-gewicht uit onderzoek.md 4b (1,75 per golf) is v0.1; geen nieuwe bevestiging gevonden.
- "Disaster exclusivity" bevestigd (dec 2024) door DEV.
- Spelers tellen vaak 5 rampen per potje; maximum 6 verschillende voor "Maximum Overload" (achievement).
- Een speler: Flood als laatste golf stijgt veel sneller (interval volgt de golf) — in 28 feb 2025 aangepast voor de laatste 20 s.
- Een speler (Atwer) stelde "tiers" voor (golf 1 makkelijk, golf 3 moeilijk). Niet overgenomen [SPELER].
- Slow lobbies: tickklok kan 2–3 echte seconden per timerseconde duren (server lag) [SPELER].

## 5. Punten en beloningen

- Coins [SPELER, Rayjer, ondersteund door een DEV die zegt dat multipliers niet gelden]: winst/overleven +100, 30 s overleven +10, kill bij Purge of als weerwolf +5, powerup +5, dood na ≥30 s +25, Purge overleefd +25. Geen multipliers.
- Achievements (22, 2 verborgen) [PATCH v1.0]. Survivalist en Prepared 25/100/250/500/1000. Maximum Overload (6 rampen), Juggler (aardappel 5x terug), Shieldwall (volledig goud), Peacekeeper (Purge zonder iemand te raken), Half a Heart and a Dream, Like a Statue (niet bewegen; DEV: bewegen mag tijdens de pre-ramp-aftelling, niet erna; de server kan geen invoer van omgeving scheiden), Full House (geen doden), Untouchable (geen schade), Warwick, Always a Bigger Fish, Final Destination (eerste speler die door aambeeldregen vermorzeld wordt). NIEUW.
- Uitleg: speler schat ~60–100 uur voor 1000 wins/survivals [SPELER].
- Stats: "Survivals" in plaats van "Wins" (feb 2026).
- Progressie: een staff-lid zei ooit in de suggestie-megathread dat het spel geen progressiesysteem krijgt "om het eerlijk te houden" (zoekresultaat, thread zelf niet gelezen) [DEV, onbevestigd].
- Voor ons: een muntmodel met "30 s overleven", "powerup", "Purge-kill" is bruikbaar.

## 6. Maps

- **Lijst op moment van schrijven (v1.0): 11** (zie onderzoek.md). Volgorde van komst: Paradise, Monorail (v0.1); Gondola, Castle (v0.2); Cruise Ship (v0.3); Melon Mall, Arctic Lab, Library, Spaceship (v0.4); Oil Rig, Area 52 (v1.0).
- Flood uit op: Monorail (void, DEV), Castle en volgens spelers Arctic Lab. Flood-max per map: Paradise 120.
- Kenmerken uit een map-tier-list [SPELER]: Castle (compact, veel schuilplaatsen), Spaceship (krap, meteoren overal), Paradise (open, kraan, reuzenrad), Monorail (hoge gebouwen, automaten), Cruise Ship (grote binnenruimte, geheime gangen, zombies erg moeilijk), Gondola (moeilijkst: weinig hoge gebouwen), Arctic Lab, Library (gaten, plat dak), Melon Mall (strategische items, eerlijk, weinig powerups).
- Map-hoogtes/verstopplekken: Paradise kwartsgebouw op (34, 110, -39); Library (-25, 82, -22) [SPELER, basic-guide]. Oil Rig: ladder midden en vier losse trappen [SPELER].
- Lucht-pockets: 1 breed x 2 hoog met niet-breekbare blokken (deur, hek, bord) [SPELER]. Eén bekende clip-plek op Cruise Ship.
- Bewuste glitch: een speler gebruikt "twee blokken hoog" als plek voor "Like a Statue" [SPELER].

## 7. Toeschouwers en einde

- Winnaars (nu "survivors") worden toeschouwer; toeschouwers zien en horen geen schade van rampen; chat is gedeeld met levenden [PATCH v0.2].
- Toeschouwers kunnen geen powerups/bats/boten/launchpads meer aanraken (v0.4 en feb 2026), geen bakken gebruiken, en zombies volgen ze niet.
- Spectator-menu heeft meer informatie (v1.0 [PATCH]). Replays beschikbaar (DEV).
- Spelers wensen een bericht 10 s voor het einde met geluid [SPELER].
- Victory-dance NPC's: Twerk Apocalypse (cosmetisch).

## 8. Bugs die iets over de mechanica verraden

- Flood + Nuke: lag/limbo op 1.8. Oorzaak: fluids boven de void [DEV].
- Dragons: "ghost blocks" [SPELER].
- Hot Potato: random keuze koos spelers die weg waren (feb 2026 fix) en doorgeven kon kleine schade doen.
- Floor is Lava: pressure plates bleven liggen (v1.0 fix); wol-vuur (v1.0 fix).
- Lightning: sloeg door gebouwen heen bij stilstaan (feb 2025 fix).
- Withers: aanval op powerups en dode spelers (feb 2025 fix).
- Powerups blokkeerden projectielen (v0.4).
- Fall damage na een tornado of draak telde als "void" (v0.3).
- Grounded verwijderde Jump Boost van de weerwolf (1.20.4 en lager).
- No Fall Damage werkte alleen voor de host (patch feb 2026).
- Fix: spelers die tijdens pregame in brand werden gezet bleven branden (v0.3).
- Nuke: Jump Pad in het kwadrant gaf fout (feb 2026).
- Blokken brandden terwijl ze beschermd moesten zijn (v0.3, onbekende oorzaak) [DEV].

## 9. Overige

- Spelers willen, als verstopte checks, dat veel rampen "maar één golf" duren: Acid Rain, Fragile Ground, Stampede, Rood licht, TNT Rain. De ontwikkelaars hebben dat tot nu toe alleen voor Stampede gedeeltelijk gedaan (schade één keer per golf), en voor Swappage (niet persistent) en Grounded/Blackout (golf-duur).
- Wensen voor nieuwe items [SPELER]: ladders, bedrock-blok, houweel/schep/bijl met 1 gebruik, waterademhaling-drankje 30 s (thread "ladders, tools, powerups").
- Tier-lijst van moeilijkheid per spelers: Zombie Apocalypse en Rood licht worden het meest als moeilijk of "doodvonnis" genoemd; "moeilijkste" combinatie volgens een speler: Stampede, Half Health, Withers, Rood licht, Zombie Apocalypse, Blackout (4:00); "makkelijkste": Sinkhole, Fragile Ground, TNT Rain (2:30) [SPELER].
- Poll "ramp die je zou verwijderen" (64 stemmen): Solar Flare 20%, Bat Swarm 16%, Stampede 14%, Rood licht 11%, Swappage 9%, daarna elk ≤5% [SPELER].
- Mr_Pixel456 beoordeelt v1.0-rampen: Stampede 1,21/10, Solar Flare 0,5/10, TNT Rain 5,5/10, Fragile Ground 10/10, Nuke 7,6/10 (een vierde van de map, hij wil 1/8), Bat Swarm 8/10, Disco 8/10, Hypixel Says 4/10 [SPELER, mening].
- Voor de hele lijst "Rampen" geldt nog: "Disasters is en blijft vooral lucky"; een speler heeft 10+ overlevenden zelden gezien (v0.2).

## Afwijkingen kort (t.o.v. onderzoek.md en rampen.md)

| Onderwerp | Onderzoek/rampen | Forum |
|---|---|---|
| Golftempo | ongeveer elke minuut een golf | Elke ramp 50–80 s, totaal 150–240 s + 10 s |
| Dragons | 3 draken, 1,5–3 hartjes | 3 draken, 2 hartjes (v0.2), vanilla-snelheid; v0.1 was 4 hartjes en meer draken; zorgden voor >50% van de doden |
| Rood licht | ~1 s respijt | Geen marge, ook springen/klimmen telt |
| Stampede | schade bij elke raak | 1x per golf |
| Flood eind | stijgt verder dan max in laatste 20 s | Interval blijft traagst (golf-1-tempo) in die laatste 20 s |
| Purge-minimum | niet vermeld | geen Purge bij ≤5 spelers |
| Hot Potato | ontploft of doorgeven (v0.2) | ontploft altijd bij dood van drager (28 feb 2025) |
| Anvil Rain | "treffer dodelijk" | Blijvend sinds 28 feb 2025, < 3% van doden |
| Withers | "3 withers" | 3 altijd (v0.3) |

## Bronnenlijst (hypixel.net)

DEV = bevat staff/developer-tekst. Alle URL's zijn gelezen of geraadpleegd in deze sessie.

1. Disasters v1.0 Official Release (16 dec 2025, DEV/PATCH; pagina 1-7): https://hypixel.net/threads/disasters-v1-0-official-release.6006962/
2. [February 4th] Disasters Bug Fix and Balancing Patch (4 feb 2026, DEV/PATCH; 2 pagina's): https://hypixel.net/threads/february-4th-disasters-bug-fix-and-balancing-patch.6043956/
3. Disasters v0.4 Update (18 sep 2025, DEV; pagina 1-5): https://hypixel.net/threads/disasters-v0-4-update-new-maps-qol.5946944/
4. Disasters v0.3 Update (30 apr 2025, PATCH/DEV; pagina 1-3): https://hypixel.net/threads/disasters-v0-3-update.5879135/
5. Disasters Update: New Disasters, Maps, Powerups (18 feb 2025, PATCH/DEV; pagina 1-3): https://hypixel.net/threads/disasters-update-new-disasters-maps-powerups-and-more.5821689/
6. [February 28] Disasters Follow-Up Patch (28 feb 2025, PATCH/DEV; pagina 1-3): https://hypixel.net/threads/february-28-disasters-follow-up-patch.5862868/
7. Disasters - Initial Patch & What's Coming Next (12 dec 2024, PATCH/DEV; pagina 1-2): https://hypixel.net/threads/disasters-initial-patch-whats-coming-next.5813029/
8. New Prototype Game: Disasters (4 dec 2024, PATCH; pagina 1-2): https://hypixel.net/threads/new-prototype-game-disasters.5799097/
9. Minigame Developer Update January 2025 (DEV): https://hypixel.net/threads/minigame-developer-update-january-2025.5794198/
10. Where are the v0.1 disaster ideas today? (feb–mrt 2026, DEV; pagina 1-2): https://hypixel.net/threads/where-are-the-v0-1-disaster-ideas-today.6065888/
11. Some disasters nitpicks and random things I've noticed (jan 2026, DEV; pagina 1-2): https://hypixel.net/threads/some-disasters-nitpicks-and-random-things-ive-noticed.6038203/
12. Worst Disasters combinations experienced? (jan 2026, DEV-quote; pagina 1-2): https://hypixel.net/threads/worst-disasters-combinations-experienced.6049037/
13. Nerfs needed (jan 2026, DEV Disco-uitleg; pagina 1-2): https://hypixel.net/threads/nerfs-needed.6041801/
14. Disasters - Powerup/Item Guide (2026, DEV Milk Bucket): https://hypixel.net/threads/disasters-powerup-item-guide.6045352/
15. Basic Disasters Guide: https://hypixel.net/threads/basic-disasters-guide.5814974/
16. Disaster rebalancing (mrt 2025): https://hypixel.net/threads/disaster-rebalancing.5867671/
17. Disasters Update v0.2: My thoughts! (SPELER, DEV: 2008Choco over Flood/Monorail): https://hypixel.net/threads/disasters-update-v0-2-my-thoughts.5859817/
18. State of the Disasters Address (feb 2025, SPELER): https://hypixel.net/threads/state-of-the-disasters-address-lag-powerups-maps-other-things.5861700/
19. Disasters Map Tier List (SPELER): https://hypixel.net/threads/disasters-map-tier-list.6018990/
20. If you could remove one disaster, which one would you choose? (poll, SPELER): https://hypixel.net/threads/if-you-could-remove-one-disaster-which-one-would-you-choose.6031884/
21. Fix Withers and tornado at low player count (SPELER): https://hypixel.net/threads/fix-withers-and-tornado-at-low-player-count.6145425/
22. My thoughts on the Disasters release (SPELER): https://hypixel.net/threads/my-thoughts-on-the-disasters-release.6031492/
23. Disasters Feedback (v0.1, SPELER): https://hypixel.net/threads/disasters-feedback.5817289/
24. Some feedback from my initial games (v0.1, SPELER): https://hypixel.net/threads/some-feedback-from-my-initial-games-and-some-ideas-for-future-achievements-cosmetics.5813384/
25. Suggestions, balance, and new ideas thread (SPELER): https://hypixel.net/threads/suggestions-balance-and-new-ideas-thread-my-and-others-opinions.5983849/
26. My suggestions, how to make the game feel more "disastrous" (mrt 2025, SPELER; pagina 1-2): https://hypixel.net/threads/my-suggestions-how-to-make-the-game-feel-more-disastrous.5871219/
27. Original disasters + balance suggestions (dec 2024, SPELER): https://hypixel.net/threads/original-disasters-balance-suggestions.5813849/
28. Disaster Tiers? (SPELER): https://hypixel.net/threads/disaster-tiers.5832034/
29. Disasters ideas and feedback (SPELER): https://hypixel.net/threads/disasters-ideas-and-feedback.5823341/
30. 150 Disaster games analysis (mrt–apr 2025, SPELER): https://hypixel.net/threads/150-disaster-games-analysis.5879159/
31. Achievement Points for Disasters (SPELER): https://hypixel.net/threads/achievement-points-for-disasters.5896616/
32. [GUIDE] How To Win Most Of Your Games In Disasters (SPELER): https://hypixel.net/threads/guide-how-to-win-most-of-your-games-in-disasters.6113400/
33. Any tips for surviving different disasters? (v0.1, SPELER): https://hypixel.net/threads/any-tips-for-surviving-different-disasters.5813643/
34. (suggestion) Ladders, Tools, and more 1-time use Powerups (SPELER): https://hypixel.net/threads/suggestion-ladders-tools-and-more-1-time-use-powerups.6095266/
35. Disasters update/improvement ideas (al in onderzoek.md): https://hypixel.net/threads/disasters-update-improvement-ideas.6050771/

Niet gelezen of niet bereikt (429 of niet gevonden): thread "How to survive disaster? [Guide]" (al in onderzoek.md), "An Honest Review of Disasters After the Update" (al in onderzoek.md), de megathread "Minigame Suggestion: Disasters" (alleen via zoekresultaat), "Disasters - Play the gold pickup sound only for the picker", en pagina's 4-6 van de v0.3-thread, 6 van v0.4, en 2-4 van de initial-patch-thread.
