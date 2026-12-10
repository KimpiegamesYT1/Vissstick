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

## 4b. Details uit een spelersgids (forum, dec 2024 – feb 2025)

> Bron: forumgids *How to survive disaster? [Guide]* van DrBeako (Hypixel Forums, Arcade › Disasters, gestart 25 dec 2024, laatst bewerkt 18 feb 2025), plus de reacties eronder. **Let op:** dit is de prototypeversie (v0.1–0.2), niet v1.0. Toen waren er nog maar 12 rampen. Getallen zijn waarnemingen van spelers, niet officieel. Waar dit botst met de wiki (hoofdstuk 3–4), heeft de wiki voorrang. Dit zijn bruikbare richtwaarden voor wat de wiki niet zegt.

**Algemene regels**
- Valschade staat aan. Leven komt **niet vanzelf terug** (zo hebben wij het ook).
- Brand duurt 9 ticks en doet in totaal **4,5 hartjes**. Je kunt het vuur met je hand uitslaan.
- Geen critical hits: springen tijdens het slaan heeft geen zin.
- Tab-lijst: HP als getal per speler, plus tags **[H]** (heeft de hete aardappel) en **[W]** (weerwolf). Zijbalk: de huidige rampen (afgelopen rampen doorgestreept), resterende tijd en het aantal levende spelers. Bovenin een tijdbalk, die bij Draken wordt vervangen door de levensbalk van de draak.
- Sluipen verbergt je naamkaartje. Dat is belangrijk tegen Purge en Weerwolf.

**Golven (toen)**
- Golf 1 start **10 s** na het begin. Golf 2 komt tussen **2:30 en 2:00** op de klok, golf 3 tussen **1:20 en 0:50**. Het moment varieert.
- Per golf 1–2 rampen: meestal 1 primaire + 1 secundaire, soms alleen een primaire of 2 secundaire.
- **Gewicht per ramp**, samen per golf hooguit **1,75**: Bliksem, Meteoren, Overstroming, Draken, Zombies en De vloer is lava 1; Zuurregen, Rood licht, Hete aardappel, Purge en Weerwolf 0,75. Een handig idee voor onze golven (fase 6).

**Per ramp**
- **Bliksem:** slaat in op willekeurige hoge punten en vlak bij spelers die onder de open hemel staan. Waarschuwing: gele deeltjes en een geluid, 1–2 s van tevoren. De inslag is een **explosie met knockback**, maar **zonder vuur** en (toen) zonder dat er blokken wegvliegen.
- **Meteoren:** komen vrij vaak, uit de lucht onder een hoek van 0–90°, **van buiten de map naar binnen**. Bij de inslag een explosie en brand. Brand kun je met je hand uitslaan. Gebouwen in het midden en laag zijn het veiligst.
- **Overstroming:** het water doet **½ hart per 0,5 s** als je het aanraakt, ook als je er niet helemaal in staat ("eigenlijk een hete bron"). Het water stopte meestal op Y=110 (dat hangt af van de map). *Wij doen nu hetzelfde (10 dec 2026; eerst ½ hart per 2 s). De teller loopt door als je bij het zwemmen even boven water komt, anders kreeg je aan het oppervlak nooit schade.*
- **Draken:** aantal = golfnummer + 1 (in golf 1 dus 2, in golf 2 dus 3). **4 hartjes** per treffer plus wegduwen. Alleen het middenstuk van het lijf raakt (±5 hoog × 7 breed); de vleugels doen niets en slopen niets. Vlieggedrag: kies een willekeurig punt in de map, versnel ernaartoe, kies bij aankomst het volgende punt, rem af afhankelijk van de hoek (scherpe bocht = trager), draai pas na het eerste punt, met een grote bocht die buiten de map kan komen. Verticale snelheid constant. Het midden is het gevaarlijkst, de randen het veiligst. Spelers vonden dit veel te sterk. Er kwam een nerf (minder schade of een lagere topsnelheid).
- **Zombies:** zoals spawneieren, dus ook met harnas of wapen, babyzombies en chicken jockeys. Sommige worden met een kip op hun hoofd **gedropt** op het dichtstbijzijnde oppervlak. Ze hebben een beperkt aantal levens en sterven dus ook aan andere rampen. Ze kunnen slecht parkouren, maar babyzombies zijn snel en gevaarlijk. Later sloopten ze ook blokken ("soms 20 zombies op je").
- **Zuurregen:** ½ hart per seconde onder de open hemel, en losse blokken lossen langzaam maar gestaag op. *Wij doen bewust 1 hart (keuze van de gebruiker).* Laag in een ruim gebouw is het veiligst: er zitten meer blokken boven je en je kunt uitwijken.
- **De vloer is lava:** ongeveer **2 s** van waarschuwing tot lava ("3D TNT run"). *Wij doen 3 × 0,5 s = 1,5 s.*
- **Rood licht, groen licht:** blijf volledig stil bij de opdracht. Lastig in combinatie met andere rampen.
- **Hete aardappel:** gaat naar een willekeurige speler (bij uitloggen naar een andere). Doorgeven door te slaan, zoals TNT-tag. De tijd is willekeurig (1–40 s) en doorgeven verlengt hem een beetje. Het tikgeluid gaat steeds sneller. De ontploffing kost **al je leven**.
- **Purge:** bij een oneven aantal spelers wordt "de helft" naar beneden afgerond. De dood van een weerwolf telt mee.
- **Weerwolf:** krijgt een zwaard met Sharpness II (2,5 hartjes), een harnas, Jump Boost III en Night Vision. Immuun voor rampen, **behalve de hete aardappel**. Je kunt hem doden door hem in de void te duwen of met meerdere spelers tegelijk. Lukt het hem niet iedereen te doden, dan sterft hij in de laatste seconde.

**Goud en de automaat**
- Op de map ligt **goud**. In een **automaat** (op een willekeurige plek) koop je voor 3 goud een **mysteriedrankje** (een buittabel zoals bij Murder Mystery). Het effect is klein.
- De automaat is het enige op de map dat **nooit kapotgaat**, dus een vast punt om op te staan. Een idee voor onze powerups.

**Tactiek van spelers (handig om onze maps op te testen)**
- In de eerste 10 s een gebouw kiezen en daar blijven: liefst een hoog gebouw (tegen de overstroming), maar niet op het dak (tegen bliksem, zuurregen en meteoren). Een afgesloten kamer, tegen de muur. Altijd een uitweg naar beneden hebben.
- Per ramp: meteoren → binnen en laag; bliksem → laag en weg van andere spelers; draken → aan de rand; overstroming → hoog; weerwolf → hoog (hij doet er langer over om je te bereiken); hete aardappel → hoger dan de rest staan, zodat je op iemand kunt springen.
- Les voor ons: maps hebben gebouwen van **verschillende hoogtes** nodig, met meerdere verdiepingen, binnenkamers en trappen naar beneden. Anders werkt deze afweging niet.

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

### 5b. Details per item (forumlijst, jan 2026)

> Bron: forumlijst van BreadLoaf87 over alle items in Disasters (Hypixel Forums, 11 jan 2026, dus v1.0). Waarnemingen van een speler, niet officieel. Cosmetische items en items van zombies/skeletten staan er niet in.

**Pantser en slots**
- **Gouden pantser:** vaste vermindering van de schade. Borst en broek hebben geen alternatief. Een stuk in powerup-vorm kun je **niet oppakken als dat slot al bezet is**.
- **Flippers** (laarzenslot): sneller zwemmen, weinig bescherming. Handig op maps met water en bij Overstroming.
- **Feather Falling-laarzen** (FF V): bijna geen bescherming, maar **bijna geen valschade meer**. Val je op de powerup terwijl je nog geen laarzen hebt, dan gaan ze aan vóór de landing.
- **Hard Hat** (helmslot): in totaal **10 s immuniteit voor Zuurregen** of **één extra leven tegen een aambeeld**. Verder bescherming als een gouden helm, maar hij slijt sneller.
- Flippers, Hard Hat en FF-laarzen worden altijd opgepakt. Is het slot al bezet, dan gaan ze in je inventaris. Pantser kun je uittrekken om een gouden stuk te kunnen pakken.

**Wapens en gooien**
- **Stenen zwaard:** meer schade. Tegen zombies, bij Purge en tegen de weerwolf. Dode spelers laten hun items vallen.
- **Sneeuwballen** (×16): sturen **draken een andere kant op**, duwen zombies en spelers weg (ook zonder Purge, dus ook de void in) en jagen vleermuizen weg. Een duw tijdens rood licht doet schade (het telt als bewegen).
- **Throwing TNT:** een explosie zoals bij TNT-regen. Doet ook jezelf pijn. Je kunt er een gat mee maken in een muur of vloer.

**Bewegen en ontsnappen**
- **Boot:** bestuurt als in 1.8, dus lastig, en **breekt bij een botsing**. Tornado trekt je eruit. In een boot krijg je **geen valschade**. Een boot staat op meerdere blokken, dus **De vloer is lava en Brekende grond pakken je niet** (die kijken naar één blok). Lava ernaast kan je nog wel in brand zetten. Bij rood licht in een boot overleef je bijna niet.
- **Ender Pearl:** teleport **zonder schade**. Om te ontsnappen, om in te halen en om je te redden bij een val of de void.
- **Water Bucket:** eenmalig, maar het water blijft liggen. Breekt een val, remt spelers af, maakt lava koud (obsidiaan), blust brand. Bij **Aan de grond** kun je erin omhoog zwemmen. Geplaatst water stroomt niet vanzelf, maar wel zodra een blok ernaast verandert (dan stroomt het naar beneden: een pad omhoog en een zachte landing).
- **Launch Pad:** plaats hem neer, dan blijft hij de hele ronde liggen. Stap erop en je vliegt **heel hoog**, zonder valschade op de terugweg. Iedereen kan hem gebruiken. Wie er van bovenaf op landt, krijgt wél valschade.
- **Milk Bucket:** haalt **alleen negatieve effecten** weg (anders dan in Minecraft): blindheid door Black-out of door een drankje. Positieve effecten blijven.

**Gooidrankjes** (de duur is korter als de fles verder van je weg breekt)
| Drankje | Effect | Max. duur |
|---|---|---|
| Instant Health | +4 hartjes. Doet 4 hartjes **schade** aan zombies/skeletten | direct |
| Jump Boost | Jump Boost III, **heft Aan de grond op** | 30 s |
| Invisibility | Speler onzichtbaar (geen spoor, wel pantser/items zichtbaar). **Vleermuizen, zombies en withers zien je niet** | 30 s |
| Speed | Speed II | 30 s |
| Fire Resistance | geen schade van lava of vuur | 30 s |
| Slowness (−) | alleen in de automaat op Monorail | 10 s |
| Blindness (−) | alleen in de automaat op Monorail. Mist zoals bij Black-out | 5 s |
| Regeneration | alleen in de automaat op Monorail. 3 hartjes in 8 s | 8 s |

Drankjes uit de automaat op Monorail duren meestal de helft (max. 15 s), behalve Instant Health.

**Ramp-items**
- **Hete aardappel:** de drager is **sneller**. Doorgeven door **iemand te slaan, met welk item dan ook** (hij hoeft niet in je hand te zijn). Ontploft hij, dan ga je meteen dood, en de **grote explosie raakt ook spelers in de buurt**. Gaat de drager op een andere manier dood, dan ontploft de aardappel meteen.
- **Weerwolf-tand:** iets zwakker dan een stenen zwaard. De weerwolf krijgt blijvend snelheid en springkracht, een leren pantser (kan niet uit) en is immuun voor bijna alle schade. Haalt hij niet iedereen neer, dan verliest hij meteen.

**Map-specifiek**
- **Dig Site Shovel** (Arctic Lab): **3 keer** een aarde-blok met groene vonkjes uitgraven voor een powerup. Een pijl in beeld wijst naar de dichtstbijzijnde plek. Ook iets meer schade. *(Let op: bij ons slopen spelers geen blokken. Dit zou de enige uitzondering zijn, alleen voor gemarkeerde blokken.)*
- **Goudstaaf** (Melon Mall): alleen om te ruilen bij winkeliers. Prijzen verschillen per winkelier. Kun je niet weggooien, valt pas bij je dood.

**Lessen voor ons**
- Een item heeft vaak meerdere toepassingen (water: val breken, lava koelen, blussen, omhoog bij Aan de grond). Dat maakt kiezen leuk.
- Combinaties tussen rampen en items die we moeten onthouden: boot ↔ Lava/Brekende grond/Rood licht, onzichtbaar ↔ mobs, Jump Boost ↔ Aan de grond, Hard Hat ↔ Zuurregen/Aambeelden.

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

## 7b. Update van feb 2025 en kritiek van spelers

> Bron: forumtopic *An Honest Review of Disasters After the Update* (WeirdHamster, 24 feb 2025) met de officiële patchnotes van Hypixel erin en de reacties eronder. Prototypeversie, vóór v1.0. De patchnotes zijn officieel, de kritiek zijn meningen van spelers.

**Uit de patchnotes (officieel)**
- Nieuw in die update: Tornado, Withers, De vloer is lava, Zinkgat, Wisselen, Rood licht, Aan de grond en Aambeeldregen. Ook de maps Gondola (Venetië) en Castle.
- **Goud is weggehaald** ("niet te veel soorten munten"). In de plaats kwamen **powerups**. De automaten op Monorail werden gratis, met een **wachttijd van 60 s per speler**. Drankjes worden niet meer versleuteld: je ziet meteen wat je krijgt.
- Kans op een secundaire ramp: **75% → 50%**.
- **Sommige rampen komen nooit samen**, bijvoorbeeld Withers + Draken en **Overstroming + De vloer is lava**. Voor onze golven (fase 6) hebben we dus een lijst nodig van paren die niet samen mogen.
- **De eerste 2 s van het potje kan niemand schade krijgen.**
- Val je van grote hoogte op een **slimeblok**, dan krijg je bij de volgende landing geen valschade.
- Namen: tijdens het spel zijn alle namen groen. Bij Purge zijn vijanden rood en ben je zelf groen. Voorvoegsels **[HOT POTATO]** en **[WEREWOLF]**.
- **Winnaars worden na afloop toeschouwer**, zodat ze de verwoeste map kunnen bekijken (spelers vonden dat leuk). Bij winst komt er meer vuurwerk.
- Levende spelers en toeschouwers zien elkaars chat.
- Gaan niet kapot door rampen: automaten. Toeschouwers krijgen geen schade van rampen.
- Bugfixes die laten zien wat de bedoeling is:
  - zuurregen lost ook valluiken en halve blokken op;
  - het vloedwater sloopt struikeldraadhaken, hendels en muurtjes;
  - de weerwolf krijgt geen brandschade;
  - een drankje overschrijft de vaste effecten van de weerwolf niet. Na Speed II krijgt hij Speed I terug;
  - Instant Health uit de automaat geeft 4 hartjes, niet je volle leven.
- Hete aardappel (in die versie): **doorgeven bij de dood van de drager**, in plaats van ontploffen. Spelers vonden dat slecht: zie hieronder.

**Kritiek van spelers (meningen, maar wel nuttig)**
- **PvP-rampen** (Weerwolf, Purge, Hete aardappel) vinden veel spelers vervelend: "dood door een ramp is leuker dan dood door een speler", "ik kom voor overleven, niet voor PvP". De weerwolf is gevaarlijk voor wie hij achterna zit, maar niet voor de rest van het potje. Of hij wint, hangt vooral van geluk af. Purge voelt als een "doodsspons" die er alleen is om genoeg spelers te laten doodgaan.
- **Hete aardappel:** loopt vaak vast (de drager kan niemand bereiken) of geeft een kettingreactie als de aardappel bij elke dood naar iemand anders gaat. Spelers willen dat hij ontploft als de drager doodgaat, en niet wordt doorgegeven.
- **Wisselen:** één speler die boven de void gaat staan, kan de helft van alle doden veroorzaken. Samen met De vloer is lava is het te wreed. Voorstel: maak het een tijdelijke ramp.
- **Brand duurt te lang:** 1 s in de lava en je brandt dood als er geen water is. "Twee seconden in vuur kost 6 hartjes", en healen kan bijna niet. Wens: kortere brand en meer healdrankjes. *Bij ons: 15 s brand na de lava, dus 7,5 hartjes. Dat is dezelfde klacht. Misschien korter maken?*
- **Zuurregen** voelt beperkend: je moet onder een dak blijven, en mensen sterven doordat ze de regen ontwijken. Wens: een paar seconden **respijt** voordat de schade begint, zoals De vloer is lava ook even op gang moet komen. *Wij doen juist meteen 1 hart (keuze van de gebruiker).* Een ander geluid: "samen onder een paar blokken schuilen is juist leuk".
- **Aan de grond:** de een vindt het nutteloos, de ander gevaarlijk als je in een gat zit of bij De vloer is lava. Er zijn veel halve blokken en ladders op de maps, anders zou het samen met Overstroming dodelijk zijn.
- **Vastzitten (softlock):** in een gat van 1×1×2 onder zuurregen kun je niets doen. Dat gebeurt vooral na een Tornado. Wensen: **glas en bladeren** zelf kunnen breken, of een **houweel als powerup** met een beperkt aantal keer. *Bij ons breken spelers geen blokken (keuze van de gebruiker). Dit is wel iets om te onthouden: een uitweg voor wie vastzit.*
- **Withers** deden te weinig schade ("een bijensteek") en schoten zonder pauze. Wens: meer schade, met een wachttijd tussen schoten.
- **Moeilijkheid:** vaak 10+ overlevenden, dat is te makkelijk. Maar het hangt sterk van de combinatie af: Rood licht + Zuurregen is tam, Overstroming + Bliksem + Rood licht is "de hel".
- **Te veel wachten:** "de helft van het potje zit je in een gebouw te wachten". Powerups geven je iets te doen. Spelers willen meer rampen waarbij je slim of handig moet zijn, en minder rampen die van geluk afhangen.
- **Maps:** compacte, "blokkerige" maps met gebouwen dicht op elkaar (Castle) zijn het populairst: bij zuurregen kun je toch nog van gebouw naar gebouw. Een map die overal hetzelfde lijkt en geen hoge plekken heeft (Gondola), is verwarrend. Een kasteel waarvan de muren kapotgaan, past goed bij het spel.
- **Lag:** Tornado en Overstroming waren zwaar voor sommige spelers. Zombies werden tijdelijk weggehaald vanwege de prestaties.
- Idee van een speler: een ramp **Hongersnood** (honger, dus niet te veel rennen of lopen).

**Lessen voor ons**
1. Eén vaste lijst van rampen die **niet samen** mogen komen (Overstroming + Lava, Wisselen + Lava, twee vliegende wezens).
2. **2 s onkwetsbaar** aan het begin, en na afloop **toeschouwen** op de verwoeste map.
3. Een **uitweg bij vastzitten** bedenken die past bij "spelers breken geen blokken". Bijvoorbeeld: een ramp zorgt altijd voor een opening, of een powerup.
4. Brand en zuurregen zijn de rampen waar spelers het meest over klagen. Daar het eerst opnieuw naar kijken bij het balanceren.
5. PvP-rampen zijn optioneel en komen pas later: de meeste spelers komen voor overleven.
6. Maps compact maken, met hoogteverschil en herkenbare plekken.

## 7c. Ideeën en kritiek na v1.0 (jan 2026)

> Bron: forumtopic *Disasters update/improvement ideas* (ButterStutter, 23 jan 2026) en de reacties eronder. Eén reactie komt van een **ontwikkelaar van Hypixel** (2008Choco). Al het andere zijn meningen van spelers.

**Bevestigd door de ontwikkelaar**
- **Vleermuizen kun je niet doden. Dat is zo bedoeld.** Slaan schrikt ze alleen af, waardoor ze je laten vallen.

**Wat spelers zeggen over bestaande rampen (v1.0)**
- **Rood licht, groen licht:** volgens een speler 4–5 hartjes schade per fout. Dat vinden ze veel te veel; voorstel: hooguit 2, net als een fout bij Hypixel Says. Het blijft het hele potje actief en is dodelijk samen met rampen die je wegduwen (Stormloop): stilstaan terwijl een kudde op je af komt. Voorstellen: maak het een ramp van één golf, of geef een paar seconden bescherming tegen rood licht als je net schade kreeg.
- **Zuurregen** is nog steeds "de meest irritante ramp". Voorstel: niet over de hele map, maar in een **gebied dat rondtrekt** (zoals de tornado, maar groter en trager), zodat delen van de map even rust hebben. Om dat te compenseren lossen blokken sneller op.
- **Stormloop** is te zwaar als je vastzit, en sloopt de onderste lagen zodat de trappen om te ontsnappen weg zijn. Voorstellen: minder vaak, een lagere rij (minder van de map tegelijk) of minder schade. Volgens een speler is het wegduwen de kern van deze ramp, niet de schade. Tactiek van spelers: met een waterbak water van een hoge plek laten stromen en dat als lift gebruiken.
- **Zinkgat** is volgens spelers de makkelijkste primaire ramp. Voorstellen: sneller groeien, in het midden van de map beginnen, blokken die boven het gat zweven sneller laten breken, of er een **zwart gat** van maken dat blokken en de dichtstbijzijnde spelers naar zich toe trekt.
- **Disco** straft je al als je je omdraait, en geeft soms schade terwijl je duidelijk beweegt. Wens: meer speling bij draaien. Een mooi principe van een speler: **elke ramp heeft meerdere manieren om te overleven** (bij lava: ladder, water, boot, rennen of een drankje), behalve Disco.
- **Zombie-apocalyps:** te veel zombies tegelijk, direct boven op je als je laag staat. Wens: in het begin weinig zombies en steeds meer, en zombies die géén blokken slopen. Skeletten horen er volgens spelers niet in.
- **Vleermuizen:** makkelijk te ontwijken in een ruimte van 2 hoog met een blok, valluik of halve plaat boven je hoofd. Dat werkt ook tegen **withers**, al is meer dan één laag dak beter omdat withers blokken slopen. Wensen: óf schade, óf meeslepen (niet allebei), en niet meteen wegvliegen zodra ze je pakken.
- **Overstroming** is prima in golf 1, maar in golf 2 of 3 stijgt het water te snel: haal je in 10–20 s geen hoge plek, dan ben je verloren.
- **Brekende grond** en **TNT-regen**: spelers willen dat ze maar één golf duren (TNT vooral omdat het knallen oorverdovend is). Brekende grond is makkelijk te ontwijken: in water, aan een ladder of klimplant, of in een boot. *Bij ons blijven ze tot het einde, zoals op de wiki. Aan een ladder of in water ben je bij ons al veilig, want dan sta je niet op een blok (`blokkenOnderVoeten` geeft niets). De boot komt met de powerups.*
- **Withers** zijn voor sommige spelers de vervelendste ramp.

**Ideeën voor nieuwe rampen**
- **Nether-invasie** (primair): delen van de map worden nether (andere blokken, vuur en lava) met nether-mobs.
- **Sneeuwstorm** (secundair): al het water bevriest en veel blokken worden ijs, dus glad lopen en geen water.
- (eerder al) **Hongersnood**: niet te veel rennen.

**Ideeën voor nieuwe items**
- **Stevig borstpantser:** weinig bescherming, maar veel minder knockback.
- **Brugbouwer:** gooi hem en er komt even een brug, voor iedereen. *(Past bij ons idee van een uitweg voor wie vastzit, zie 7b.)*
- **Onkwetsbaarheidsamulet:** wordt verbruikt bij je volgende schade: die schade gaat niet door en je bent 3 s onkwetsbaar, ook voor knockback. Gaat ook op aan een beetje valschade.

**Lessen voor ons**
1. Zorg dat er per ramp **altijd meer dan één manier** is om te overleven.
2. Golf 2 en 3 zijn al zwaar door het stapelen. Rampen die later komen (zoals de Overstroming) mogen misschien **langzamer** zijn.
3. Let op wrede combinaties: **Rood licht + alles wat je wegduwt** (Stormloop, Draken, Tornado, Vleermuizen).
4. Rampen die het hele potje doorgaan, zijn vermoeiend (vooral geluid). Houd het volume van herhaalde knallen in de gaten.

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
  - **Gebouwd (gekozen blokken):** goud- en smaragdblok zijn niet gebruikt, want goudblok komt als decoratie voor in de bronwereld van de complex-map (165 stuks in het gebied). In plaats daarvan creatief-only blokken die in gewone bouwwerken niet voorkomen: `barrier` = vloedhoogte, `command_block` = spawnpunt, `structure_block` = powerup-plek (te krijgen met `/give @s <blok>`). Logica in `scripts/disasters/markers.js` (test: `node scripts/disasters/test-markers.js`), uitleg bovenaan `scripts/disasters/convert.js`.
  - **Vloed:** de y (mapcoordinaten) van de barrier-laag is `markers.vloed` = de eerste laag boven het water (water tot y-1). Bij meerdere lagen telt de y met de meeste barriers, bij gelijkstand de hoogste; leg dus een hele laag of één barrier. Spawn: voeten op het markeerblok (y+1, midden van het blok); geen markeerblokken = `findSpawns` als terugval. Powerups: `markers.powerups = [[x,y,z],...]` (positie van het markeerblok). De markeerblokken zelf worden lucht.
- Uitvoer: een compact eigen bestand (blokken als `Uint8Array` + afmetingen + palet + spawns/powerups/vloedhoogte), gecomprimeerd met gzip.
- **Decoraties (entiteiten)**: schilderijen, item frames en harnasstandaards zijn geen blokken maar entities. De converter leest ze uit `entities/*.mca` en zet ze in `header.decoraties`: `{ soort: 'schilderij' | 'itemframe' | 'harnasstandaard', x, y, z, facing, variant, … }`. De browser tekent ze in `web/disasters/js/decoraties.js`; schilderijen krijgen eigen pixel-art per variant (geen Mojang-texturen). Wat nog niet meegaat: signs, banners, deuren, knoppen, toortsen en andere kleine decoratieblokken (die staan in de `DROP`-lijst van `materials.js`).
- **Kaarten van Hide & Seek-maps repareren** (`scripts/disasters/fix-map.js`, test: `node scripts/disasters/test-fix-map.js`): in zulke kaarten is het water uit het meer gehaald en met een onzichtbare `barrier`-deksel op het maaiveld plus een barrier-muur dichtgemaakt; in Disasters zie je dan een lege kuil en loop je tegen een onzichtbare muur. Ook zit de natuurlijke ondergrond (grotten) er nog in. Het script werkt op een bestaand `.vdm` (de bronwereld is niet nodig): `--water <y>` vult het meer tot het wateroppervlak (kolommen onder de barrier-deksel en waar het water tot de onderkant van de kaart komt), `--grotten <y>` vult alles onder y buiten het meer met steen, `--geen-barriers` haalt de deksel en de muren weg, `--oever <n>` maakt van de buitenste kolommen van het meer weer land (zodat er geen water tegen de rand van de kaart staat en er geen muur nodig is) en `--spawns` zoekt de spawnpunten opnieuw (een spawnpunt op een barrier-vloer hangt anders boven het water). Panda Village is ermee gedaan: `node scripts/disasters/fix-map.js panda-village --water 36 --grotten 36 --geen-barriers --oever 3 --spawns`, daarna `preview.mjs panda-village` voor het plaatje in het stemmenu.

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
- Hypixel Forums – *How to survive disaster? [Guide]* (DrBeako, dec 2024; tekst geplakt door de gebruiker op 8 dec 2026, zie hoofdstuk 4b)
- Hypixel Forums – lijst van alle items in Disasters (BreadLoaf87, 11 jan 2026; tekst geplakt door de gebruiker op 8 dec 2026, zie hoofdstuk 5b)
- Hypixel Forums – *An Honest Review of Disasters After the Update* (WeirdHamster, 24 feb 2025, met de patchnotes van die update; tekst geplakt door de gebruiker op 8 dec 2026, zie hoofdstuk 7b)
- Hypixel Forums – *Disasters update/improvement ideas* (ButterStutter, 23 jan 2026, met een reactie van ontwikkelaar 2008Choco; tekst geplakt door de gebruiker op 8 dec 2026, zie hoofdstuk 7c)
- SchematicJS (EngineHub): https://www.npmjs.com/package/@enginehub/schematicjs
- ObjToSchematic: https://github.com/LucasDower/ObjToSchematic
- Lodestone (.litematic in de browser): https://github.com/mattzh72/lodestone
