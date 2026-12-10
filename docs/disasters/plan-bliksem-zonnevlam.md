# Plan: Bliksem (#5) en Zonnevlam (#8)

Bron: de wikitekst die de gebruiker plakte (gaat voor), daarna `onderzoek.md` hoofdstuk 3 (wiki-samenvatting) en 4b (spelersgids). Getallen die daar niet staan zijn eigen keuzes en staan straks bij "Wijkt af" in `rampen.md`.

## Bliksem (#5, primair, blijvend)

Wiki: slaat in op hoge punten, op willekeurige spelers en op spelers die stilstaan; 1 s van tevoren gele deeltjes en gezoem.
Wiki: de inslag sloopt blokken en slingert ze weg (de gids, prototypeversie, zei nog: niet). Dus `sloop: true` met een kleine straal (±2), hooguit één inslag per tick in één `ctx.change`.

- **Ritme:** elke 0,8–1,8 s een nieuwe inslag (hooguit 6 tegelijk in de waarschuwing; was 1,5–3 s en 4).
- **Doel kiezen** (goedkoop, geen voorberekening):
  - 50% hoog punt: 24 willekeurige kolommen met `world.roof > 0`, de hoogste wint (toernooi), dus vanzelf vaak hoge punten.
  - 30% de speler: de kolom waar de speler staat (of een kolom binnen 3 blokken).
  - Stilstaan: heeft de speler zich 3 s lang minder dan 1 blok verplaatst, dan is de volgende inslag zeker op hem.
  - Rest: willekeurige kolom met blokken.
  - Altijd op het hoogste blok van die kolom (`world.roof`): wie onder een dak staat, wordt dus niet geraakt (het dak wel).
- **Waarschuwing:** 1 s gele vonken die opstijgen op het inslagpunt (nieuw `ctx.effecten.vonken`), en binnen 12 blokken ook "BLIKSEM! Blijf bewegen!" in de actiebalk (10 dec 2026).
- **Inslag:** `explodeer(ctx, x, y, z, { straal: 2, schade: 10, kracht: 1.0, oorzaak: 'bliksem' })`: vlakbij ±5 hartjes, wegslingeren, een muur ertussen beschermt. Plus de flits (nieuw `ctx.effecten.bliksem(x, y, z)`): een kartelige straal uit de lucht, 0,5 s, flikkert 2× (10 dec 2026 langer gemaakt, was 0,25 s). Geen schermflits (keuze van de gebruiker).
- **Lucht:** iets donkerder grijs (`ctx.lucht.tint(0x50566a, 0.5)`).
- **Doodsberichten (wiki):** "ontdekte elektriciteit tijdens het Bliksemonweer" / "speelde te lang in de Bliksem" / "werd geraakt door de Bliksem".

## Zonnevlam (#8, primair, één golf)

Wiki: wie in direct zonlicht staat, vliegt in brand; blokken in de zon gaan soms kapot. Hypixel zette hem uit om de FPS: hier extra letten op prestaties.

- **In de zon (wiki):** "direct sky access (no blocks directly above them)": geen blok recht boven je (`world.roof`, zoals Zuurregen). Geen schuine zichtlijn naar de zon nodig, dus ook goedkoper.
- **Schade:** in de zon vlieg je in brand (`player.ontsteek(ticks, 'zonnevlam')`, nieuw, de bestaande brand van lava: ½ hart/s, vlammen in beeld, water blust), en zolang je in de zon staat elke seconde ½ hart extra. Dus 1 hart/s in de zon, ½ hart/s nog 4 s nadat je in de schaduw bent.
- **Blokken (wiki):** "blocks exposed to sun will occasionally be destroyed": het bovenste blok van een kolom, alle breekbare blokken; brandbare (`material.brandbaar`) ±3× sneller, steen en metaal traag (naar sterkte, zoals Zuurregen). Weghalen zoals Zuurregen: per tegel van 16×16, hooguit één tegel per 4 ticks, chunks bezinken.
- **Lucht:** fel oranjegeel (`ctx.lucht.tint(0xffc46b, 0.55)`), zon feller.
- **Duur:** één golf. Golven bestaan nog niet, dus aan tot je hem uitzet (⏸ zoals de andere).
- **Doodsberichten (wiki):** "vloog in brand terwijl je in de Zonnevlam stond" / "vergat zonnebrand tijdens de Zonnevlam" / "ontdekte dat de Zonnevlam een dodelijke laser is!".

## Gedeelde onderdelen

- `effecten.js`: `vonken(x, y, z, n, kleur)`: kleine gloeiende blokjes, één InstancedMesh (1 draw call, 0 als er niets is), hooguit 300. `bliksem(x, y, z)`: kartelige straal uit dunne blokjes in één InstancedMesh (hooguit 4 stralen × 24 stukken). Shaders vooraf compileren, zoals de rest.
- `player.js`: `ontsteek(ticks, oorzaak)` en `brandOorzaak`, zodat doodgaan aan de brand de goede ramp noemt (nu altijd 'lava').
- Pagina: doodsberichten, registreren, uitleg.

## Prestaties (eis van de gebruiker: weinig impact)

- Per tick (20/s): Bliksem ±50 roof-lookups, Zonnevlam alleen roof-lookups, zoals Zuurregen. Geen allocaties per frame.
- Bliksem breekt niets: geen licht en geen chunks. Zonnevlam: blokken weg via tegels, zoals Zuurregen (gemeten 0,2 ms per frame).
- Beeld: 2 nieuwe draw calls, alleen zichtbaar als er iets is. Geen lampen.
- Meten zoals eerder: echte GPU (`--use-angle=gl`), 10 s per ramp en beide samen, frame p95 en ramp p95 vergelijken met zonder ramp. Doel: ramp p95 < 1 ms, geen gemiste frames.

## Verdeling

- Subagent A (sonnet): `effecten.js` (vonken + bliksem) en `js/rampen/bliksem.js`.
- Subagent B (sonnet): `player.js` (ontsteek) en `js/rampen/zonnevlam.js`.
- Ik (hoofdsessie): de pagina (`disasters.html`), testen in de browser, prestaties meten, `rampen.md`, committen.
