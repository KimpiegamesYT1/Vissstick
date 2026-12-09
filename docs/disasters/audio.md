# Disasters: geluid

Bron: Kenney-packs (CC0, vermelding niet verplicht), uitgepakt in `audio/kenney_*/` (niet in git, zie `.gitignore`).
Wat het spel gebruikt, wordt gekopieerd naar `web/disasters/audio/` en geserveerd op `/disasters/audio/<naam>.ogg`
(`api/casinoWeb.js`). Code: `web/disasters/js/geluid.js` (Web Audio, varianten willekeurig, ±8% toonhoogte,
volume per groep gelijkgetrokken), volume in Instellingen (Uit / 25 / 50 / 75 / 100%, standaard 25%).

## Inventaris van de packs

| Pack | Inhoud | Gebruik |
|---|---|---|
| impact-sounds (130) | voetstappen beton/hout/gras/sneeuw/tapijt; klappen hout, metaal, glas, plaat, plank, blik, soft, punch, mining, bel (licht/medium/zwaar), 5 varianten elk | **fase 1 (nu)** + rampen later |
| interface-sounds (~100) | click, select, toggle, switch, open/close, maximize/minimize, confirmation, error, tick, scroll, glitch, drop, bong | fase 2: menu's |
| ui-audio (~50) | 38× switch, rollover, click, mouseclick/release | fase 2: alternatief voor menu's |
| rpg-audio (~50) | leren voetstappen, deuren, boeken, munten, messen, pannen, riem, kraken | later: munten bij powerups |

Ontbreekt in alle packs: water (plons, zwemmen, bubbels), zand/grind-stappen, glas dat echt kapotgaat, vuurgeknetter,
wind, regen, donder, explosie. Daarvoor is later een extra pack nodig.

## Fase 1: wereldinteractie met impact-sounds (klaar)

Speler-gebeurtenissen (`player.js`, via `takeEvents()`): `stap` (elke ~1,67 blok over de grond of langs een ladder,
met materiaal, sluipen/sprinten), `land` (valhoogte, materiaal), `stuiter` (slijm), `hoofd` (hoofd gestoten).

| Gebeurtenis | Geluid |
|---|---|
| stap op steen, baksteen, klei, kwarts, zandsteen, onbreekbaar, licht | `footstep_concrete` |
| stap op hout, ladder klimmen | `footstep_wood` |
| stap op gras, aarde, bladeren, plant, zacht | `footstep_grass` (×2,2: zachter opgenomen) |
| stap op wol/tapijt | `footstep_carpet` |
| stap op zand, ijs | `footstep_snow` (zand-noodoplossing) |
| stap op metaal / glas | `footstep_concrete` (metaal iets hogere toon; de metaalklap klonk raar) |
| stap op slijm, stuiteren | `impactSoft_medium` (stuiteren hoger van toon) |
| landen (val ≥ 0,4 blok) | voetstap van de ondergrond, harder bij een diepere val; vanaf 3,5 blok plus `impactSoft_heavy` |
| hoofd stoten | `impactGeneric_light` |
| schade (alle oorzaken) | `impactPunch_medium`, vanaf 2 hartjes `impactPunch_heavy` |
| dood | `impactPunch_heavy`, lage toon |

Sluipen 0,3, lopen 0,5, sprinten 0,7 volume.

## Todo

### Fase 2: interface (interface-sounds / ui-audio)
- [ ] Rampenmenu (M): `open` / `close`, ramp aan/uit `toggle` of `switch`
- [ ] Pauze (pointer lock kwijt) en hervatten: `minimize` / `maximize`
- [ ] Instellingen: knoppen `click` / `select`, hover `rollover` (ui-audio)
- [ ] Respawn: `confirmation`; doodscherm eventueel `error`
- [ ] Mobiele knoppen: zachte `click`
- [ ] Actiebalk-meldingen / titels: `bong` of `tick`

### Fase 3: geluid bij de wereld (nog geen rampen)
- [ ] Water: in/uit plons, zwemmen, bubbels bij verdrinken (**nieuw pack nodig**)
- [ ] Lava/branden: gesis, geknetter (**nieuw pack nodig**)
- [ ] Zand/grind-stappen met een echte zandopname (**nieuw pack nodig**)
- [ ] Ruimtelijk geluid (PannerNode / `AudioListener` gekoppeld aan de camera) voor geluiden in de wereld

### Fase 4: rampen (los per ramp, status in rampen.md)
- [ ] Blok breekt door een ramp: per materiaal `impactWood_heavy`, `impactGlass_heavy`, `impactPlate_heavy`, `impactMining`
- [ ] Ramp-aankondiging: `impactBell_heavy`
- [ ] Aambeeldregen: `impactMetal_heavy` bij inslag
- [ ] Wezens (Stormloop): leren voetstappen uit rpg-audio of `impactSoft` laag van toon
- [ ] Explosies, donder, wind, regen, meteoren, tornado (**nieuw pack nodig**)

### Overig
- [ ] Munten (rpg-audio `handleCoins`) bij powerups
- [ ] Aparte volumes (effecten / interface / omgeving) zodra er meer dan één soort is
