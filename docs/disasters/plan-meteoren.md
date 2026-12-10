# Plan: Meteorenregen (#6) en Vuur dat zich verspreidt

Bron: de wikitekst die de gebruiker plakte (gaat voor), daarna `onderzoek.md` hoofdstuk 3, 4b en 7b. Getallen die daar niet staan, zijn eigen keuzes. Die komen straks bij "Wijkt af" in `rampen.md`.

Wiki (Meteor Shower): *"Fiery meteors rain down from above! Meteors are shot towards the map at random locations and directions. Meteor strikes cause explosions, which destroys and disperses blocks; ignite nearby blocks, which can spread to flammable blocks; and deal damage and knockback to players. Persistent: lasts until the end of the game."* Doodsberichten: "exploded from a meteor impact" / "was struck by a meteor during the Meteor Shower".

## Meteorenregen (#6, primair, blijvend)

- **Ritme:** elke 0,6–1,5 s een meteoor, hooguit 9 tegelijk in de lucht (zwaarder gemaakt 10 dec 2026; was 1–2,5 s en 6).
- **Doel:** 40% (was 25%) binnen 8 blokken van de speler (dan zie je ze ook op je afkomen), verder een willekeurige kolom waar iets staat (`world.roofAt`).
- **Baan (onderzoek 4b: van buiten de map naar binnen, onder 0–90°):** een willekeurige richting in het platte vlak, met een helling van 20–75° (heel plat raakt meteen de rand, recht omlaag ziet er saai uit). Hij begint buiten de map: zo ver terug langs de baan dat hij buiten de rand van de map ligt of ruim boven het hoogste dak. Vliegt in een rechte lijn met 1,2 blok per tick (24 blok/s), dus 3–5 s in beeld.
- **Botsen:** elke tick een DDA van de oude naar de nieuwe positie door `world.blocks`. Het eerste vaste blok (of onder y 0 = weg in de leegte) is de inslag. Water: de inslag sloopt niets (zoals TNT in water) en er komt geen vuur.
- **Inslag:** `explodeer(ctx, x, y, z, { straal: 3, schade: 12, kracht: 1.1, oorzaak: 'meteoren', verzamel })`. Vlakbij zijn dat ±6 hartjes, met wegslingeren, en een muur ertussen beschermt. Alle inslagen van één tick gaan in één `ctx.change`, hooguit 2 per tick (zoals TNT-regen).
- **Brand (wiki: "ignite nearby blocks"):** na de knal steekt `ctx.vuur.ontsteek(x, y, z, 'meteoren')` ±10 blokken aan op de rand van de krater (bol met straal 4,5, alleen blokken met lucht ernaast). Brandbaar spreidt daarna uit, op steen dooft het snel.
- **Beeld van de meteoor (`effecten.js`):** een ruw blok magma van 1,6 blok (donkere steen met gloeiende oranje barsten, pixeltextuur, zonder tonemapping zodat hij gloeit) dat draait. Erachter een spoor van vonken en rook. Eén InstancedMesh voor de meteoren, het spoor via de bestaande `vonk` en `rook`. Vloeiend tussen de ticks (vorige → huidige stand, zoals de TNT).
- **Overal zichtbaar (eis van de gebruiker):**
  - Meteoren vliegen hoog door de lucht met een fel spoor, dus je ziet ze bijna altijd ergens.
  - De lucht wordt donker roodoranje (`ctx.lucht.tint(0x7a3a24, 0.5)`).
  - Rond de speler (25 blokken) dwarrelen gloeiende sintels omlaag (`effecten.sintels`, een paar per tick).
  - Een inslag binnen 40 blokken laat het beeld licht schudden (al in `effecten.explosie`, afstand iets groter maken voor meteoren).
  - Brand rookt (zie Vuur hieronder).
- **Doodsberichten (wiki):** "ontplofte door een meteoorinslag" / "werd geraakt door een meteoor tijdens de Meteorenregen". Brand die door een meteoor is aangestoken geeft dezelfde berichten (oorzaak `meteoren`).
- **Stoppen:** meteoren in de lucht verdwijnen, brand die al loopt brandt gewoon uit.

## Vuur dat zich verspreidt (gedeeld: `js/vuur.js`, `ctx.vuur`)

Wat brandt: een **blok** (niet een vuurblok in de lucht). Brandbaar zijn alle blokken met `material.brandbaar` (hout, wol, bladeren, ladder, zacht, plant). Op niet-brandbare blokken (steen, aarde enzovoort) kan ook vuur liggen, maar dat dooft snel.

- **Vaste bovengrens:** hooguit **320** brandende blokken tegelijk (typed arrays, vooraf gealloceerd). Is de lijst vol, dan slaat ontsteken en uitspreiden over. Een `Uint16Array`/`Map` van blokindex naar plek in de lijst voorkomt dubbel aansteken.
- **Hoe lang:**
  - Brandbaar blok: 4–7 s (wol en bladeren 2–4 s, ze vatten sneller vlam). Daarna is het blok **weg** (wiki: blokken vernietigd, Minecraft-gedrag). Een plant erbovenop gaat mee.
  - Niet-brandbaar blok: 1,5–3 s, dan dooft het (het blok blijft).
- **Uitspreiden:** elk brandend blok probeert elke 0,5 s (verspreid over de ticks, dus ±1/10 van de lijst per tick) één willekeurige buur in een 3×3×3-kubus, met een voorkeur voor boven (vuur kruipt omhoog). Is die buur brandbaar, raakt hij lucht en staat er geen water naast, dan vat hij vlam met een kans van 35% (wol/bladeren 60%). Vuur op steen spreidt niet uit, behalve naar brandbare buren.
- **Blussen:** water naast of boven het blok blust meteen. De speler kan vuur uitslaan met een klik op het brandende blok (onderzoek 4b: "brand kun je met je hand uitslaan"). Dat sloopt het blok niet, dus het past bij de regel dat spelers zelf geen blokken breken. Het gebruikt `player.kliks` plus een straal uit de camera (DDA, 5 blokken).
- **Schade aan de speler (klacht in 7b: brand duurt te lang):** sta je in de vlammen (je lichaam raakt de cel boven of naast een brandend blok), dan `player.ontsteek(60, oorzaak)`: **3 s** nabranden (½ hart/s) en zolang je in de vlammen staat 1 hart per seconde. Dat is veel korter dan de 15 s van lava. Water blust, zoals nu.
- **Blokken weghalen:** opgebrande blokken in één `ctx.change` per tick, hooguit 6 per tick, en alleen binnen 8 blokken van het eerste (anders rekent het licht een te groot gebied, zie Aambeeldregen). De rest schuift een tick op. Chunks bezinken met `settle: 300`.
- **Beeld (één InstancedMesh, aan `ctx.effecten.group`):** vlammen zoals in Minecraft, twee gekruiste vlakken met een geanimeerde vuurtextuur (pixelpatroon van 16×16 dat omhoog schuift in de shader, `uTime`, zonder tonemapping en zonder mist-dimmen zodat het gloeit). Ze staan op de bovenkant van het blok als daar lucht is, anders tegen een open zijkant. Hooguit 320 instanties, dus 1 draw call, en 0 zonder vuur. Per tick af en toe een `rookje` en vonken per brandend blok (hooguit ±8 per tick in totaal). Geen lampen.
- **API:**
  - `ontsteek(x, y, z, oorzaak)` steekt één blok aan. Geeft `false` als dat niet kan (lucht, vloeistof, onbreekbaar, vol of al brandend).
  - `ontsteekRond(x, y, z, r, n, oorzaak)` steekt n blokken met lucht ernaast aan binnen straal r (voor inslagen).
  - `tick(ctx)` (20/s, door de pagina, ook als geen ramp aan is, zodat brand uitbrandt), `update(dt)` (beeld, elk frame), `brandt(x, y, z)`, `aantal`, `wis()`.
- **Zonnevlam later:** in plaats van brandbare blokken in de zon meteen weg te halen, roept Zonnevlam `ctx.vuur.ontsteek(x, top - 1, z, 'zonnevlam')` aan. Daarmee branden ze echt en spreiden ze uit. Dat staat los van deze stap (⏸ in `rampen.md`), zodat Zonnevlam nu niet verandert.

## Prestaties (doel: geen gemiste frames, ramp p95 zo laag mogelijk)

- Meteoren: per tick hooguit 6 × een DDA van ±2 blokken, geen allocaties. Inslagen kosten net als TNT ±3–6 ms (licht), hooguit 2 per tick.
- Vuur: per tick ±32 buurproeven (1/10 van 320), plus één afstandscontrole per brandend blok voor de speler (alleen als de speler binnen 3 blokken van het blok is; kan via een grof raster). Weghalen hooguit 6 blokken binnen 8 blokken per tick. Doel: vuur p95 < 1 ms zonder weghalen.
- Beeld: 2 nieuwe draw calls (meteoren, vlammen), 0 als er niets is. Shaders vooraf compileren (zoals de rest).
- Meten op de echte GPU (`--use-angle=gl`, scratchpad `serve.mjs` en `cdp.mjs`): 10 s Meteorenregen met de speler buiten, en 10 s een volle brand (320 blokken). Daarbij frame p95, ramp p95 en zwaarste frame, en het aantal gemiste frames.

## Verdeling

- **Subagent A (sonnet):** `js/vuur.js` (nieuw gedeeld bestand: logica plus beeld), plus een testpagina `?test=vuur`.
- **Subagent B (sonnet):** `js/effecten.js` (meteoren, spoor, sintels) en `js/rampen/meteoren.js`. Gebruikt `ctx.vuur` volgens de API hierboven.
- **Ik (hoofdsessie):** de pagina (`disasters.html`: `ctx.vuur`, tick en update, doodsberichten, registreren, klikken om te blussen), testen, meten, `rampen.md`, committen.
