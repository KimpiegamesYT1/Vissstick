# Onderzoek: Hypixel Disasters

> Doel: begrijpen hoe Hypixel *Disasters* werkt, als basis voor een eigen 3D-variant in Vissstick.
> Er wordt nog niets gebouwd. Onze eigen draai komt later (zie "Open vragen" onderaan).
> Bronnen: Hypixel Wiki (Fandom), pagina *Disasters*, en het Hypixel-forum (zie onderaan).

## 1. Wat is het?

*Disasters* is een overlevingsspel uit de Arcade-lobby van Hypixel (Minecraft). Spelers starten samen op een kleine map vol gebouwen. Ze moeten drie golven van rampen overleven. Iedereen die het einde haalt, wint. Er kunnen meerdere winnaars zijn, maar ook geen enkele.

- **Spelers:** 12–16 per potje
- **Geschiedenis:** gemaakt tijdens de game jam van 2023, in de Prototype-lobby gezet op 4 dec 2024 (v0.1) en officieel uitgebracht op 16 dec 2025 (v1.0)
- **Inhoud bij v1.0:** 14 primaire rampen, 13 secundaire rampen, ongeveer 20 powerups, 11 maps en 29 achievements

## 2. Verloop van een potje

| Fase | Wat gebeurt er |
|---|---|
| Spawn | Iedereen spawnt op de map en heeft **10 seconden** om te verspreiden en een veilige plek te zoeken. |
| Golf 1, 2, 3 | Ongeveer **elke minuut** komt er een nieuwe golf. Elke golf heeft **altijd 1 primaire ramp** en **een kans op 1 secundaire ramp**. |
| Stapelen | De meeste rampen blijven **tot het einde van het potje** actief. Daardoor wordt het steeds chaotischer: in golf 3 lopen er tot 3 primaire en 3 secundaire rampen door elkaar. |
| Einde | Wie nog leeft, wint. Weerwolven winnen alleen als ze iedereen hebben gedood. |

Een potje duurt dus ongeveer **3–4 minuten**. Dat is kort en goed om nog een keer te spelen.

**Kans op een secundaire ramp:** die is vaak bijgesteld. Eerst 20%, daarna 75%, toen 50% en weer 75%. De wiki noemt bij de gameplay 50%. Hypixel heeft hier dus duidelijk mee lopen tunen: het is een belangrijke knop voor de moeilijkheid.

**Duur van rampen**, drie soorten:
- **Blijvend:** actief tot het einde van het potje (de meeste)
- **Tijdelijk:** actief tot het einde van de golf (bijv. Floor is Lava, Blackout, Disco)
- **Voorwaardelijk:** stopt zodra iets gebeurt (Hot Potato ontploft, Nuke ontploft, Purge heeft genoeg doden)

**Cijfers van spelers** (forumanalyse van één speler over 150 potjes, maart 2025, versie 0.2, dus niet officieel):
- Ongeveer **60% van de potjes** had minstens één winnaar. Er zijn potjes met 15 overlevenden, en volgens een reactie zelfs 16 van 16.
- Meestal **5 rampen** per potje (3 primaire + 2 secundaire). Het aantal maakte voor de moeilijkheid weinig uit: van de potjes met 3 rampen werden er 14 van 15 gewonnen, van die met 6 rampen 18 van 21.
- In **bijna twee derde van de potjes** zat een vorm van PvP.
- **Purge** was de grootste oorzaak van verlies: bijna een derde van alle verloren potjes kwam doordat de Purge-voorwaarde niet gehaald werd. De speler stelt voor om de grens te verlagen naar 1/3.
- **Werewolf** won maar 2 van de 18 keer (en beide keren samen met Zombie Apocalypse). Dat is te zwak.
- Flood komt maar op ongeveer de helft van de maps voor. **Rampen zijn dus per map aan of uit te zetten.**
- Les voor ons: PvP- en "iedereen-verliest"-regels moeten goed gebalanceerd zijn. Een potje waarin samenwerken niet loont, voelt oneerlijk.

**Leven:** 10 hartjes (20 HP). *Half Health* verlaagt dat naar 5.

**Verwoestbare wereld:** bijna alle rampen slopen blokken. Materiaal maakt verschil: wol en hout gaan het eerst kapot, steen later en metaal/kwarts als laatste. De map wordt dus tijdens het potje echt afgebroken. Dat is een kernonderdeel van het spel.

## 3. Primaire rampen (14)

Dit zijn de rampen die echt gevaarlijk zijn. Er komt er één per golf.

| Ramp | Wat het doet | Duur | Tegenactie |
|---|---|---|---|
| **Acid Rain** | Regen doet ½ hart schade aan wie onder de open hemel staat en lost blokken op die blootstaan aan de lucht (zwak materiaal eerst). | Blijvend | Onder steen/metaal staan, met meerdere daken. Hard Hat. |
| **Dragons** | 3 draken vliegen willekeurig rond, slopen blokken en doen 1,5–3 hartjes schade met veel knockback. | Blijvend | Laag blijven. Sneeuwballen sturen een draak een andere kant op. |
| **Flood** | Het water stijgt blok voor blok tot een maximum per map. In de laatste 20 seconden stijgt het verder dan dat maximum. Het water doet schade. | Blijvend | Hoog gaan, geen doodlopende stukken. Boot. |
| **Fragile Ground** | Blokken waar je op staat barsten in 3 stappen en breken dan. | Blijvend | Op een ladder of in water blijven. |
| **Lightning** | Bliksem slaat in op hoge punten, op willekeurige spelers en op spelers die stilstaan. 1 seconde van tevoren zijn er gele deeltjes en gezoem als waarschuwing. | Blijvend | Blijven bewegen. |
| **Meteor Shower** | Meteoren uit willekeurige richtingen veroorzaken explosies en brand die zich verspreidt. | Blijvend | Uit de buurt blijven, branden blussen. |
| **Sinkhole** | Vanaf een willekeurig punt valt de grond weg in een bol die steeds groter wordt. | Blijvend | Naar de andere kant van de map. |
| **Solar Flare** | Wie in direct zonlicht staat, vliegt in brand. Blokken in de zon gaan soms kapot. *(Op Hypixel uitgezet om prestatieredenen.)* | Golf | Schuilen onder materiaal dat niet brandt. |
| **Stampede** | Ongeveer elke 20 seconden een waarschuwing op een bepaalde hoogte, daarna dendert een rij dieren over de volle breedte van de map, sloopt blokken en lanceert spelers. | Blijvend | Op tijd van hoogte wisselen. |
| **The Floor is Lava** | Blokken waar je op staat worden geel, dan oranje, dan rood en dan lava. | Golf | In of naast water staan (lava wordt dan obsidiaan). Ladder. |
| **TNT Rain** | Er valt TNT uit de lucht die bij de landing ontploft. | Blijvend | Binnen blijven, onder meerdere lagen. |
| **Tornado** | Een draaiende kegel trekt over de map, zuigt blokken op en slingert ze weg. Doet zelf geen schade, maar lanceert spelers (die vallen dan dood). Een wooshgeluid waarschuwt. | Blijvend | Afstand houden, zacht landen (water, slime, parel). |
| **Withers** | 3 withers jagen op spelers die ze kunnen zien en schieten snel schedels (1–3 hartjes). | Blijvend | Binnen blijven, uit het zicht. |
| **Zombie Apocalypse** | Zombies en skeletten spawnen en slopen blokken om bij je te komen. **Wie doodgaat, wordt zelf een zombie.** Varianten: baby, chicken jockey, vuur, knockback, TNT, speler-zombie en een zeldzame Giant. | Blijvend | Op het dak gaan staan. Mobs kun je wegslaan. |

## 4. Secundaire rampen (13)

Dit zijn kleinere dreigingen en vaak een speciale regel. Ze maken de primaire rampen extra vervelend.

| Ramp | Wat het doet | Duur |
|---|---|---|
| **Anvil Rain** | Er vallen aambeelden. Een treffer is dodelijk, behalve met een Hard Hat. Breken niet-metalen blokken. | Blijvend |
| **Bat Swarm** | Vleermuizen pakken spelers op (½ hart per seconde) en laten ze ergens vallen. Wegslaan helpt. | Blijvend |
| **Blackout** | Iedereen is blind en kan niet sprinten. | Golf |
| **Disco!** | Wie stilstaat, krijgt schade. | Golf |
| **Grounded** | Springen is uitgeschakeld. | Willekeurige tijd |
| **Half Health** | Maximaal 5 hartjes in plaats van 10. | Blijvend |
| **Hot Potato** | Eén speler heeft de hete aardappel en geeft hem door door iemand te slaan. De drager is sneller. Wie hem vasthoudt als de tijd op is, ontploft. | Tot de ontploffing |
| **Hypixel Says** | Simon Says: opdrachten (springen, sluipen, omhoog/omlaag klikken, een rondje draaien) binnen 5 seconden uitvoeren, maar alleen als ze met "Hypixel Says" beginnen. Fout = 2 hartjes schade. | Golf |
| **Nuke** | Een willekeurig kwart van de map kleurt geel, dan oranje, dan rood, dan volgt een aftelling van 5 seconden en wordt dat kwart **gewist**. | Tot de ontploffing |
| **Purge** | PvP staat aan tot de helft van de spelers dood is. Leven er aan het einde nog meer, dan sterft **iedereen**. | Tot de helft dood is |
| **Red Light, Green Light** | Wie beweegt bij rood licht (na ~1 s respijt), krijgt veel schade. | Blijvend |
| **Swappage** | Spelers wisselen willekeurig van plek met elkaar. | Golf |
| **Werewolf** | Eén speler wordt weerwolf: immuun voor rampen, met een zwaard, springkracht en een kompas naar de dichtstbijzijnde speler. Hij wint als iedereen dood is. | Tot het einde of tot hij dood is |

**Opvallend:** secundaire rampen draaien vaak het speltype om. Ineens is het PvP (Purge, Werewolf, Hot Potato), een reactietest (Hypixel Says, Red Light) of moet je je bewegingen beperken (Grounded, Disco, Blackout). Daardoor voelt elk potje anders.

## 5. Powerups

Losse items die rondzweven op de map en na een tijd verdwijnen. Pantser kun je niet laten vallen, andere items wel. Sinds v1.0 laten spelers die doodgaan hun items vallen.

| Categorie | Items |
|---|---|
| Bescherming | Gouden pantser (helm/borst/broek/laarzen), **Hard Hat** (tegen zuur en aambeelden, 10 duurzaamheid), Feather Falling-laarzen, Flippers (sneller zwemmen) |
| Ontsnappen / bewegen | **Boot** (bij Flood), Ender Pearl (zonder schade), **Launch Pad** (slime, schiet je omhoog), drankjes voor snelheid en springen |
| Herstel | Instant Health II, Milk Bucket (haalt negatieve effecten weg), Fire Resistance, Water Bucket |
| Aanval / chaos | Stenen zwaard (3 hartjes), Throwing TNT, Snowballs ×16 (sturen draken een andere kant op), Invisibility |
| Map-specifiek | Dig Site Shovel (Arctic Lab: graven naar een powerup), automaat met Blindness (Monorail) |
| Overig | **Random**: een willekeurige andere powerup |

Veel powerups zijn een **tegenactie voor één specifieke ramp** (boot ↔ Flood, Hard Hat ↔ Acid/Anvil Rain, sneeuwbal ↔ Dragons, melk ↔ Blackout). Zo heb je een beslissing te maken: houd ik deze boot vast voor het geval dat?

## 6. Maps (11)

Area 52, Oil Rig, Arctic Lab, Library, Melon Mall, Spaceship, Cruise Ship, Castle, Gondola, Monorail en Paradise.

Kenmerken:
- **Klein en dicht**, met veel gebouwen en verdiepingen. Hoogteverschil is belangrijk (Flood vs. Lightning/Dragons).
- **Een duidelijk thema per map** (schip, ruimteschip, winkelcentrum, kasteel).
- **Mix van materialen**: wat sterk is (metaal) is veilig tegen zuur en aambeelden, hout brandt en lost snel op.
- **Water, ladders en daken** zijn bewust geplaatst als plekken waar je kunt overleven.
- Sommige maps hebben een **eigen mechaniek** (graafplek op Arctic Lab, automaten op Monorail).
- Per map een ingesteld **maximum voor de vloed**.

## 7. Wat het spel leuk maakt

1. **Korte potjes (~3–4 min)** met een duidelijk doel: blijf leven.
2. **Escalatie:** rampen stapelen zich op, dus golf 3 is pure chaos.
3. **Elk potje anders:** willekeurige combinaties van map, primaire ramp en secundaire ramp.
4. **De omgeving is het gevaar:** de map gaat kapot en veilige plekken verdwijnen.
5. **Elke ramp heeft een tegenactie** die je kunt leren (zie de tips per ramp). Ervaren spelers zijn daardoor beter, terwijl beginners het toch snappen.
6. **Waarschuwingen vóór gevaar** (geluid, deeltjes, kleurverloop) zodat het eerlijk voelt.
7. **Sociale chaos:** PvP-twists, de weerwolf en spelers die zombie worden.
8. **Humor:** grappige doodsberichten per ramp ("<speler> forgot to wear sunscreen during the Solar Flare").

## 8. Eerste technische observaties voor Vissstick (nog geen keuzes)

- **3D:** Vissstick heeft Three.js al in huis (`/vendor/three/three.module.js`, gebruikt in `web/sport.html` voor bowlen).
- **Realtime:** de webpagina's gebruiken nu **SSE + fetch-POST** (`/api/live`, `api/casinoWeb.js`). Voor een 3D-multiplayerspel waarin spelers rondlopen is dat waarschijnlijk te traag of te omslachtig. Een WebSocket ligt meer voor de hand (`ws` zit al als afhankelijkheid in het project via discord.js). Dit nog onderzoeken.
- **Server bepaalt de waarheid:** de rampen, de schade en wie wint moeten op de server worden berekend, ook omdat er waarschijnlijk casino-punten aan vastzitten.
- **Verwoestbare wereld:** het grootste technische punt. Opties: een blokken- of voxelwereld (zoals in Minecraft, makkelijk te slopen en te synchroniseren) of gebouwen uit onderdelen die kapot kunnen. Een voxelaanpak maakt Acid Rain, Sinkhole, Nuke en Fragile Ground veel eenvoudiger.
- **Prestaties:** Hypixel heeft Solar Flare uitgezet omdat de FPS te laag werd. Aantallen deeltjes, mobs en vallende blokken moeten we dus begrenzen.
- **Moeilijk vs. makkelijk:** het eenvoudigst zijn rampen op basis van regels of gebieden (Flood, Nuke, Red Light, Disco, Half Health, Blackout, Floor is Lava, Acid Rain). Zwaarder zijn rampen met AI-vijanden en natuurkunde (Zombies, Withers, Dragons, Tornado, Bat Swarm).

## 9. Werelden en engine (onderzoek 8 dec 2026)

**Keuze: een blokkenwereld (voxels).** Sloopbaarheid is de kern van het spel. Met blokken is elke ramp "blok X verdwijnt" of "blok X wordt lava". Synchroniseren tussen spelers is dan alleen een lijst met blokwijzigingen. Met gewone 3D-modellen (glTF) is slopen veel moeilijker: dan moet je modellen vooraf in stukken breken en natuurkunde toevoegen.

**Waar halen we de werelden vandaan?**

| Optie | Moeite | Opmerking |
|---|---|---|
| **A. Zelf bouwen in Minecraft** (creative + WorldEdit, `//copy` en `//schem save`) | Laag tot middel | Minecraft is de beste map-editor die er is en het formaat `.schem` laden we zelf in. Geen gedoe met licenties. |
| **B. Bestaande Minecraft-maps downloaden** (Planet Minecraft, CurseForge, ook kant-en-klare "disaster survival"-maps) | Laagst | De licentie verschilt per map en vaak is aanpassen of verder verspreiden niet toegestaan (bijv. CC BY-NC-ND). Alleen maps kiezen waarvan de licentie het toestaat, of de maker om toestemming vragen. |
| **C. Gratis 3D-pakketten omzetten naar blokken** (bijv. Kenney/Quaternius, CC0, via ObjToSchematic → `.schem`) | Middel | Volledig vrij te gebruiken. Een stad of gebouwen uit een pakket zetten we om in blokken. |

In alle gevallen wordt `.schem` ons formaat voor maps. Zo'n bestand bevat Minecraft-bloknamen. Die zetten we om naar ons **eigen palet van ongeveer 20–30 materialen** (hout, steen, metaal, glas, wol, water, ladder, ...), elk met een eigen sterkte. **Minecraft-textures gebruiken we niet** (die zijn van Mojang). We nemen eigen of CC0-textures. Daardoor krijgt het ook direct een eigen look.

Grootte: Hypixel-maps zijn ongeveer 100×100×60 blokken. Dat is ruim haalbaar in de browser met chunks en greedy meshing.

**Engine** (npm gecontroleerd op 8 dec 2026)

| Optie | Laatste release | Oordeel |
|---|---|---|
| noa-engine (Babylon.js) | mei 2023 | Niet meer onderhouden, valt af. |
| divine-voxel-engine | okt 2023 | Niet meer onderhouden, valt af. |
| Voxelize (`@voxelize/core`, Three.js) | aug 2026 | Actief, maar de server is in Rust. Dat past niet bij onze Node-server en het is een grote afhankelijkheid. |
| **Three.js + eigen voxelcode** | Three.js is actief | **Keuze.** Zit al in het project. Het eigen deel is overzichtelijk (zie hieronder) en de logica voor het slopen moeten we toch zelf schrijven. |
| Godot / Unity (web-export) | – | Grote downloads en een losse toolchain, past slecht bij de bestaande Node-server. Niet doen. |

Wat we zelf schrijven met Three.js:
- **Chunks + mesher:** de wereld in stukken van 16³ blokken. Per stuk maken we één mesh met alleen de zichtbare vlakken (later eventueel greedy meshing). Verandert er een blok, dan bouwen we alleen dat stuk opnieuw op.
- **Speler en botsingen:** een kader rond de speler (AABB) tegen het blokkenraster. Dat is eenvoudig, omdat alles uit blokken bestaat.
- **Effecten:** rondvliegende brokstukken en vallende blokken als losse objecten (eventueel met Rapier, `@dimforge/rapier3d-compat`, wordt actief onderhouden).
- **Server (Node):** houdt de echte wereld bij (blokken als array), voert de rampen uit en stuurt de blokwijzigingen via WebSocket naar de spelers.

Hulpmiddelen om `.schem` te lezen: `@enginehub/schematicjs` (Sponge `.schem` en `.nbt`). Voor `.litematic`: Lodestone of schematic-renderer.

**Voorgestelde aanpak**
1. Prototype: één `.schem` laden en omzetten naar ons palet, rondlopen met Three.js, blokken slopen.
2. Werkt dat goed, dan 3 maps kiezen of bouwen (optie A of C, en B alleen met een geschikte licentie).
3. Daarna pas multiplayer (WebSocket) en rampen.

## 10. Bouwplan (voorstel)

Het idee: **Minecraft is alleen het bouwgereedschap.** Het spel zelf weet niets van Minecraft.

```
Minecraft (bouwen) → .schem → [converter-script] → eigen mapbestand → server + Three.js-client
```

**Converter (script, draait één keer per map)**
- Leest `.schem` (`@enginehub/schematicjs` of `prismarine-nbt`).
- Vertaalt Minecraft-bloknamen naar ons palet via een tabel, met regels voor wat er niet in staat (`*_planks` → hout, `*glass*` → glas, `*_stairs`/`*_slab` → eerst gewoon een heel blok, onbekend → steen). Het script meldt welke blokken het niet kent.
- **Speciale blokken als markering**, zodat de map-info gewoon in Minecraft gebouwd wordt: bijv. goudblok = spawnpunt, smaragdblok = plek voor een powerup, een barrier-laag = maximale hoogte van de vloed. De converter haalt ze eruit en zet ze in het mapbestand.
- Uitvoer: een compact eigen bestand (blokken als `Uint8Array` + afmetingen + palet + spawns/powerups/vloedhoogte), gecomprimeerd met gzip.

**Fases**
1. **Kijken (klaar):** converter + Three.js-pagina die één map laat zien, met chunks en alleen de zichtbare vlakken. Rondvliegen met een vrije camera.
2. **Lopen (klaar):** speler met zwaartekracht, springen, botsingen met de blokvormen, ladders, zwemmen; natuurkunde zoals Minecraft (20 ticks/s).
3. **Basis van het spel:** levens (20), schade met oorzaak (vallen: 1 per blok boven 3, void, later rampen), onkwetsbaar na een klap, herstel, doodgaan en respawnen. HUD: titels, actiebalk, scoreboard, levensbalk, berichten, uitslag. Instellingen (max fps, kwaliteit).
4. **Wereld die verandert:** rampen halen blokken weg of zetten ze neer (spelers slopen zelf niets), alleen de betrokken chunks en het licht eromheen opnieuw berekenen. Eerste rampen die alleen de client nodig hebben, om te testen (Overstroming, Zuurregen), te starten met een debugtoets.
5. **Multiplayer:** WebSocket-server in Node, de server houdt de wereld bij, spelers zien elkaar, blokwijzigingen worden naar iedereen gestuurd.
6. **Spel:** golven, rampen, toeschouwen na doodgaan, winnaars en koppeling met casino-punten.
7. **Inhoud:** 3 maps, meer rampen, powerups, geluid.

Elke fase levert iets op dat je kunt bekijken. Fase 1–4 kunnen zonder iets aan de bot te veranderen.

## 11. Open vragen (voor onze eigen draai)

- Thema/stijl: Minecraft-blokken, low-poly of iets eigens (bijv. Syntaxis/het HOK als map)?
- Hoeveel spelers tegelijk? Spelen we via Discord-activity of via een webpagina met login (zoals de casinopagina's)?
- Koppeling met casino-punten: inzet, beloning voor overlevenden, achievements?
- Welke maps? Een HOK- of Syntaxis-map ligt voor de hand.
- Welke eigen rampen bedenken we in plaats van de Minecraft-specifieke (Withers, Ender Dragons)?
- Welke kleine eerste versie (MVP): 1 map, ~4 rampen, geen mobs?

## Bronnen

- Hypixel Wiki – *Disasters* (Fandom): https://hypixel.fandom.com/wiki/Disasters
- Hypixel Forums – *150 Disaster games analysis*: https://hypixel.net/threads/150-disaster-games-analysis.5879159
- SchematicJS (EngineHub): https://www.npmjs.com/package/@enginehub/schematicjs
- ObjToSchematic: https://github.com/LucasDower/ObjToSchematic
- Lodestone (.litematic in de browser): https://github.com/mattzh72/lodestone
