# Disasters: rampen-overzicht

We bouwen de rampen één voor één, zodat elke ramp apart getest kan worden.
Bron: Hypixel Wiki, pagina Disasters (zie ook `onderzoek.md` hoofdstuk 3 en 4).

Status: ⬜ nog niet · 🔨 bezig · ✅ klaar (getest) · ⏸ wacht op iets anders (staat erbij waarop)

Debugtoets = toets 1–9 in `disasters.html` (de n-de geregistreerde ramp). Elke ramp heeft `soort: 'primair' | 'secundair'` (voor de golven later).

## Primaire rampen (14)

| # | Ramp | Status | Bestand | Opmerkingen |
|---|---|---|---|---|
| 1 | Overstroming (Flood) | ✅ | `js/rampen/overstroming.js` | Water stijgt elke 4 s een laag tot de vloedhoogte (`header.markers.vloed`, anders y 26; `?vloed=n` om te testen), in tegels van 16×16 per tick (≤ 7 ms). In vloedwater ½ hart per 2 s; onder water luchtbalk (15 s) en daarna verdrinken (1 hart/s). Blijft tot het einde van het potje; het water zakt nooit (Hypixel: "persistent", de map wordt per potje opnieuw geladen). ⏸ Doorstijgen in de laatste 20 s: pas met de golven (fase 6). ⏸ Boot: met de powerups. |
| 2 | Zuurregen (Acid Rain) | ✅ | `js/rampen/zuurregen.js` | Groene regen (`js/regen.js`) en een groengrijze lucht. Zonder dak boven je ogen (`world.roof`) meteen 1 hart en daarna 1 hart per seconde (de wachttijd loopt door onder een dak, dus er snel doorheen rennen helpt niet); water telt als dak. Het bovenste blok van elke kolom lost op naar `sterkte` (1 = ±45 s): bladeren ±14 s, wol/glas ±23 s, hout ±45 s, steen ±2¼ min, metaal ±4½ min, onbreekbaar nooit. Per tick krijgt 5% van de kolommen zuur (alleen optellen); echt weghalen per tegel van 16×16, hooguit één tegel per 4 ticks. Gemeten (echte GPU): ramp 0,2 ms per frame, frame p95 19,2 ms tegenover 18,8 ms zonder ramp. Blijft tot het einde van het potje. ⏸ Hard Hat: met de powerups. |
| 3 | Draken (Dragons) | ⬜ | | 3 draken, slopen blokken, 1,5–3 hartjes schade + knockback. Nodig: knockback, vliegende wezens. |
| 4 | Brekende grond (Fragile Ground) | ⬜ | | Blok onder je barst in 3 stappen. Nodig: barst-textuur. |
| 5 | Bliksem (Lightning) | ⬜ | | Hoge punten, willekeurige spelers en stilstaande spelers; 1 s gele waarschuwing. |
| 6 | Meteorenregen (Meteor Shower) | ⬜ | | Explosies + brand die zich verspreidt. Nodig: explosies, vuur. |
| 7 | Zinkgat (Sinkhole) | ⬜ | | Bol die steeds groter wordt, met afbrokkelen aan de rand. |
| 8 | Zonnevlam (Solar Flare) | ⬜ | | In de zon vlieg je in brand; blokken in de zon gaan soms stuk. Duurt één golf. |
| 9 | Stormloop (Stampede) | ⬜ | | Elke ~20 s waarschuwing op een hoogte, dan een rij dieren over de map. Nodig: knockback. |
| 10 | De vloer is lava (The Floor is Lava) | ✅ | `js/rampen/vloerlava.js` | Debugtoets 5. Zoals de wiki: het blok waar je op staat (altijd maar één tegelijk: het blok onder je midden, of op een rand het steunende blok dat het dichtst bij je midden ligt; tapijt telt ook) kleurt geel → oranje → rood (elk 0,5 s, als wol) en wordt dan een lavabron die niet stroomt; grenst het blok aan water (opzij, erboven of eronder) dan wordt het obsidiaan. Lucht, vloeistoffen, planten en onbreekbare blokken (dus ook obsidiaan) veranderen niet. In lava: 2 hartjes per 0,5 s, je zakt en beweegt stroperig, daarna 15 s in brand (½ hart/s, vlammen onderin het beeld), water blust (zoals Minecraft). Doodsberichten zoals de wiki: "viel voorover terwijl De vloer is lava" / "zag De vloer is lava aan voor water" / "kende de regels van De vloer is lava niet" (ook bij doodgaan aan de brand). Kleuren doet de videokaart: `world.markeerBlok` (zie de markering per blok hieronder), dus 0 ms CPU; de blokken die in een tick lava worden gaan samen in één `ctx.change`. Lava en obsidiaan komen bij het laden achteraan in het palet (`header.blok`, `js/map.js`); lava gloeit (glow-materiaal, geeft licht 15). Gemeten (echte GPU, 8 s zigzag lopen met ±5 blok/s, 46 blokken lava): geen gemiste frames (dt max 16,8 ms); render p50 2,6 → 2,7 ms; CPU per frame p95 3,6 → 7,8 ms, zwaarste 13,2 ms (licht ±3 ms per tick met nieuwe lava, plus chunks). Stoppen: blokken die nog kleuren blijven zoals ze waren, de lava blijft liggen. Wijkt af van de wiki: de duur per kleur staat er niet ("quickly", gekozen 0,5 s); de blokken houden hun vorm en textuur (trap blijft trap, alleen ingekleurd) in plaats van echt wol te worden; per kolom kan maar één blok tegelijk gekleurd zijn (een tweede blok in dezelfde kolom wordt wel lava, maar zonder kleuren vooraf); onbreekbare blokken worden geen lava. ⏸ Einde van de golf: pas met de golven (nu blijft hij aan tot je hem uitzet). |
| 11 | TNT-regen (TNT Rain) | ✅ | `js/rampen/tntregen.js` | Zoals Hypixel: primed TNT valt willekeurig uit de lucht (elke 0,3 s één, alleen boven kolommen waar iets staat), knippert tijdens de val, blijft na het raken van een vast blok nog 2 s liggen en ontploft dan (straal 4; schade tot 6 blokken, kwadratisch afnemend: ernaast ±5 hartjes, op 3 blokken 2 hartjes, op 5 blokken niets). In water zakt hij langzaam en sloopt de knal niets. Kettingreactie: TNT vlak bij een knal vliegt weg (een lont die al loopt, loopt door). Doodsberichten zoals Hypixel: "ontplofte in de TNT-regen" / "ging dansen in de TNT-regen". Alle knallen van een tick in één `ctx.change`, hooguit 2 per tick. Tekenen: `ctx.effecten.tnt(lijst)`, één InstancedMesh met een pixeltextuur, vloeiend tussen de ticks. Gemeten (15 s, 38 knallen, ±2200 blokken weg): 60 fps, zwaarste frame 13 ms. Blijft tot het einde van het potje. |
| 12 | Tornado | ⬜ | | Draaiende kegel die blokken opzuigt en spelers lanceert. |
| 13 | Withers | ⬜ | | 3 withers die spelers in zicht beschieten. Nodig: zichtlijnen, projectielen. |
| 14 | Zombie-apocalyps (Zombie Apocalypse) | ⬜ | | Zombies die blokken slopen om bij je te komen; dood = zombie. Nodig: mobs, slaan. Pas na multiplayer. |

## Secundaire rampen (13)

| # | Ramp | Status | Bestand | Opmerkingen |
|---|---|---|---|---|
| 15 | Aambeeldregen (Anvil Rain) | ⬜ | | Aambeelden doden je; breken blokken behalve materiaalblokken. |
| 16 | Vleermuizen (Bat Swarm) | ⬜ | | Pakken je op, ½ hart per seconde; slaan laat ze los. |
| 17 | Black-out (Blackout) | ⬜ | | Blind, niet sprinten. Duurt één golf. |
| 18 | Disco! | ⬜ | | Blijf bewegen, anders ½ hart schade. Duurt één golf. |
| 19 | Aan de grond (Grounded) | ⬜ | | Springen uit, willekeurige duur. |
| 20 | Half leven (Half Health) | ⬜ | | Max 5 hartjes. |
| 21 | Hete aardappel (Hot Potato) | ⏸ | | Doorgeven door te slaan. Pas met multiplayer. |
| 22 | Hypixel zegt (Hypixel Says) | ⬜ | | Eigen naam nodig ("Vissstick zegt!"). Opdrachten: omhoog/omlaag klikken, springen, sluipen, rondje draaien. |
| 23 | Atoombom (Nuke) | ✅ | `js/rampen/atoombom.js` | Debugtoets 4. Een willekeurig kwart van de map (gesplitst in het midden van het deel waar blokken staan) kleurt geel (4 s) → oranje (4 s) → rood (4 s), dan 5 s aftellen (rood knippert, getal in het midden) en dan is het hele kwart weg; wie er dan in staat gaat dood . Daarna stopt de ramp vanzelf (tot de ontploffing). Kleuren doet de videokaart: `world.markering` (rechthoek, kleur, mate) zit vanaf het laden in de shaders van alle blokken, dus 0 ms CPU en geen haperen bij de start. Weghalen in tegels van 8×8 kolommen van het midden naar buiten, per tick zoveel als in 5 ms past (geschat op het gemiddelde per tegel), tot de dakhoogte + 2 (`world.roof`); knalwolkjes en brokstukken (`ctx.effecten`) elke 4 tegels. Het hele kwart is in ±2,8 s weg. Gemeten (echte GPU): geen gemiste frames (dt max 16,8 ms); CPU per frame zonder ramp p95 1,9 ms, tijdens het weghalen p95 6,6 ms, zwaarste 7,2 ms (met tegels van 16×16 was dat 18 ms: één tegel kostte tot 16 ms licht). Respawn slaat spawnpunten zonder grond over. Secundaire ramp (`soort: 'secundair'`), tijdelijk. Kleuren zoals de gele, oranje en rode hardened clay bij Hypixel (gedekte terracottatinten die het blok bijna helemaal bedekken). Doodsberichten zoals de wiki: "zocht geen dekking voor de Atoombom" / "ontplofte door de Atoombom" / "was niet snel genoeg weg voor de Atoombom". Gecontroleerd met de wikitekst (Nuke). Wijkt af van Hypixel: de duur per kleur staat niet op de wiki (gekozen: 4 s); bij Hypixel kleuren "de meeste" blokken, hier alle; ⏸ waarschuwingsgeluid: pas met geluid; het kwart verdwijnt in ±2,8 s in plaats van in één keer; alles in het kwart gaat weg, ook onbreekbare blokken. |
| 24 | Zuivering (Purge) | ⏸ | | PvP tot de helft over is. Pas met multiplayer. |
| 25 | Rood licht, groen licht | ⬜ | | Bewegen bij rood = veel schade, 1 s speling. |
| 26 | Wisselen (Swappage) | ⏸ | | Spelers ruilen van plek. Pas met multiplayer. |
| 27 | Weerwolf (Werewolf) | ⏸ | | Eén speler wordt weerwolf. Pas met multiplayer. |

## Gedeelde onderdelen die rampen nodig hebben

| Onderdeel | Status | Voor |
|---|---|---|
| Blokken veranderen + licht/chunks (`world.applyChanges`) | ✅ | alles |
| Rampen-systeem (`DisasterManager`, debugtoetsen) | ✅ | alles |
| Luchtbalk + verdrinken | ✅ | Overstroming |
| Regen (`js/regen.js`, via `ctx.lucht.regen/tint`) | ✅ | Zuurregen; later ook voor andere weer-rampen. 5000 strepen in één draw call, alles in de shader, stopt op daken (dakkaart als texture). Shader wordt vooraf gecompileerd. |
| Dakkaart `world.roof` (hoogste blok per kolom dat regen tegenhoudt) | ✅ | Zuurregen; straks Bliksem (hoge punten) en Zonnevlam (in de zon) |
| Deeltjes (vonken, rook, spetters) | ⬜ | Bliksem, Meteoren, Zonnevlam |
| Knockback / wegslingeren | ✅ | `player.knockback(x, y, z)` (blokken per tick, zoals Minecraft): plafond 1,2 per tick, en altijd een beetje omhoog, anders eet de wrijving op de grond de duw op. Voor Draken, Stormloop, Tornado, Meteoren, TNT. |
| Explosies (bol blokken weg + schade) | ✅ | `explodeer(ctx, x, y, z, { straal, schade, kracht })` in `js/explosie.js`, standaard straal 4 (zoals TNT). Bol blokken weg met een rafelige rand; bereik naar sterkte (wol/glas 1,05 × de straal, hout 1, steen 0,83, klei 0,77, kwarts 0,71, metaal 0,67, onbreekbaar/water nooit). Schade en wegslingeren lopen af tot 0 op 1,5 × de straal (schade kwadratisch); een muur ertussen beschermt (3 zichtlijnen). Beeld in `js/effecten.js`, zoals Minecraft: witte wolkjes die kort na elkaar opploppen en grijs wegtrekken (±0,6 s), wat rook (±1,5 s) en brokstukken in de kleur van de weggeslagen blokken die stuiteren (instanced: hooguit één draw call per soort, 0 als er niets is; ±0,4 ms per frame). Geen flits over het hele scherm; de camera schudt alleen vlakbij. Testen: toets 3 (TNT-regen). Gemeten (echte GPU, knal elke 0,5 s, ±55 blokken per knal): explosie 3–6 ms (bijna alles licht), zwaarste frame 13 ms, beeld bleef 60 fps. In een frame met zwaar rampwerk wachten de chunks één frame, en `world.update` stopt als de volgende chunk niet meer in de tijd past. De lichtcode wordt bij het laden opgewarmd (`world.warmLight`). Veel knallen tegelijk: `verzamel`-lijst meegeven en één keer `ctx.change` (zoals TNT-regen); `sloop: false` = geen blokken weg. Voor Meteoren, TNT, Atoombom (alleen het beeld), Hete aardappel. |
| Vuur dat zich verspreidt | ⬜ | Meteoren, Zonnevlam |
| Wezens (draken, withers, zombies, vleermuizen, dieren) | ⬜ | 3, 9, 13, 14, 16 |
| Snel herbouwen van chunks tijdens rampen | ✅ | `buildChunk` werkt op een kopie van de chunk met rand (typed arrays, geen tijdelijke objecten) en licht via typed tabellen/queues: bouwen p50 5 → 1,6 ms (max 35 → ~11), licht per tegel max 16 → ~6 ms. Uitkomst bit-voor-bit gelijk aan de oude code. Als het later toch nog hapert: bouwen in een Web Worker. |
| Markering op de videokaart (`world.markering`) | ✅ | Een rechthoek in x/z die in alle blokshaders wordt ingekleurd (`uMarkBox`, `uMarkKleur`, `uMarkMate`; 0 = uit). Voor Atoombom; later ook De vloer is lava (geel → oranje → rood) of waarschuwingen zoals bij Stormloop. |
| Markering per blok (`world.markeerBlok`, `world.lavaMarkering`) | ✅ | Een textuur van de grootte van de map (x × z) met per kolom één blok (hoogte + fase 0–2), in alle blokshaders: het blok krijgt de kleur van zijn fase (`uLavaKleuren`). Hooguit één upload per tick (`bijwerken()`), alleen als er iets veranderde; `uLavaAan` 0 = uit. Voor De vloer is lava; later misschien Brekende grond (barsten). |
| Lava en brand (speler) | ✅ | `player.inLava`, `player.burning`: zie De vloer is lava. Voor later ook Meteoren en Zonnevlam (in brand vliegen). |
| Geluid | ⬜ | waarschuwingen (fase 7) |
| Markeerblok vloedhoogte in de converter | ⬜ | Overstroming (nu een vaste standaard) |
