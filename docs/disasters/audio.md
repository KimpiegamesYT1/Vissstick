# Disasters: geluid

Drie bronnen, één volumeknop:
- **De geluidsengine** (`web/disasters/js/klank/`): alles van de wereld en de rampen. Geen opnames maar uitgerekend geluid
  (48 kHz, 32-bit float), dus geen downloads en geen licenties. Ook de
  discotrack van Disco! (120 bpm, 32 s, loopt naadloos rond).
- **Kenney Impact Sounds** (CC0, .ogg): voetstappen, landen, hoofd stoten en schade (zie onder).

Voordeur voor de pagina: `js/geluid.js`. Volume in Instellingen (Uit / 25 / 50 / 75 / 100%, standaard 25%).

## Muziek

`js/muziek.js`, bestanden `web/disasters/audio/muziek_<naam>.ogg` (Suno, omgezet met `ffmpeg -c:a libvorbis -q:a 2`):
`lobby` (wachten, stemmen, laden), `rust` (het potje; iets zachter zodra er een ramp is), `eng` (Black-out, zombies, Weerwolf) en
`winst` (één keer, als je het overleeft). Stil bij verlies en tijdens Disco!. `kiesTrack()` kiest, `TRACKS` heeft lengte, overloop en
sterkte. Eigen knop Muziek in Instellingen (standaard 50%); Geluid is de hoofdknop en regelt de muziek mee.
Andere track: bestand vervangen en `sec` in `TRACKS` aanpassen (de test vergelijkt de lengte).

## De geluidsengine

| Bestand | Wat |
|---|---|
| `klank/dsp.js` | bouwstenen: ruis, filters, modale trillingen, bellen (Minnaert), N-golven (donder), stembron met formanten, galm |
| `klank/recepten.js` | per geluid hoe het is opgebouwd: `recept(r, variant) → [mono]` of `[links, rechts]` |
| `klank/menu.js` | hetzelfde voor menu's, meldingen (`ui_…`), items (`item_…`) en de discotrack |
| `klank/omgeving.js` | hetzelfde voor plekken en situaties: sfeer per map, regen op het dak, onder water, rakelings, stoom, de laser |
| `klank/catalogus.js` | per geluid sterkte (dB), afstand, varianten, lus of los, maximum tegelijk; materiaal → breukgeluid; wat elke ramp klaarzet |
| `klank/bouw.js`, `werker.js` | rekent één geluid uit (vast zaad: altijd hetzelfde), in een Web Worker zodat het spel niet hapert |
| `klank/motor.js` | mixer: `speel()` voor losse geluiden, `lus()` voor doorlopende |
| `klank/regie.js` | kijkt elke frame naar rampen, vuur, wezens en speler en bepaalt wat er klinkt |

De mixer: HRTF-richting, afstand (sterkte en hoge tonen), 343 m/s vertraging, Doppler voor bewegende bronnen, demping door
blokken tussen jou en de bron, galm en gedempte omgeving naar de ruimte waarin je staat (stralen rond de camera), dof onder
water en even na een klap vlakbij, limiter. Hooguit 44 losse stemmen (mobiel 20, zonder HRTF, met minder varianten) en
110 MB geluid in het geheugen (mobiel 48 MB); wat het langst stil was gaat eerst weg.

**Sfeer per map:** `SFEER` in `catalogus.js` (op `header.id`): sterkte van de wind, doorlopende geluiden (buiten/binnen) en losse
geluiden. Een nieuwe map krijgt daar een regel; de test controleert dat. Dieren zwijgen tijdens een ramp, en de
rest van de sfeer is dan zachter en zeldzamer (`sfeer` in `regie.js`).

**Keuzemenu:** bij wachten, stemmen en laden krijgt de regie geen wereld (`stilleWereld` in `disasters.html`): dan zwijgt de map en
klinkt alleen de muziek en het menu.

**Situaties** (allemaal in `regie.js`): voetstappen en landingen van anderen (`spelers`, sluipen is bijna stil), landende blokken
(`landt`), iets dat rakelings langsgaat (`langs`), regen op het dak boven je (`opDak`), explosies in of onder water, puin en
aangewakkerde brand bij de tornado, stoom waar water vuur of lava raakt. In de Black-out wijkt de omgeving en zijn monsters en
voetstappen harder. Is het druk (`motor.drukte`), dan worden geluiden verder dan 14 blokken zachter en gaat dichtbij voor.

**Bliksem** bestaat uit drie lagen: `donder_dichtbij` (scheur, klap en stoot op de plek zelf), `donder_rol` (14 s laag gerommel,
stereo rondom, 35-400 Hz) en ver weg `donder_ver`. Daarnaast storm, regen en de knetterende lading vóór de inslag.

**Een geluid toevoegen:** recept in `recepten.js` (ook in `RECEPTEN`), regel in `catalogus.js`, en aanroepen: uit een ramp met
`ctx.effecten?.klank?.los('naam', x, y, z, { volume, toon })`, of een doorlopend geluid in `regie.js` met
`m.lus(id, 'naam', { x, y, z, volume })` (elke frame opnieuw; niet meer aanroepen = uitfaden).
Explosies, bliksem, brokken, kruimels en spetters uit `ctx.effecten` klinken vanzelf.

**Menu's en meldingen** gaan buiten de wereld om (geen galm, niet dof onder water): `geluid.menu('ui_…')`. `hud.title(…, { geluid })`,
`ctx.melding(tekst, s, geluid)` en `hud.count()` klinken vanzelf; `null` = stil. Een gewone melding vlak na een aankondiging zwijgt.
Knoppen klikken via één luisteraar in `disasters.html`; stemmen, aftellen, start en uitslag zitten in `js/schermen.js`.

**Luisteren zonder het spel:** `node scripts/disasters/klank-wav.mjs <map> [naam …]` schrijft WAV's.
**Test:** `node scripts/disasters/test-klank.js` (`-v`: wat elke ramp laat horen); doet ook mee in `test.js`.

## Kenney-packs

Bron: Kenney-packs (CC0, vermelding niet verplicht), uitgepakt in `audio/kenney_*/` (niet in git, zie `.gitignore`).
Wat het spel gebruikt, wordt gekopieerd naar `web/disasters/audio/` en geserveerd op `/disasters/audio/<naam>.ogg`
(`api/casinoWeb.js`). Code: `web/disasters/js/geluid.js` (varianten willekeurig, ±8% toonhoogte,
volume per groep gelijkgetrokken).

## Inventaris van de packs

| Pack | Inhoud | Gebruik |
|---|---|---|
| impact-sounds (130) | voetstappen beton/hout/gras/sneeuw/tapijt; klappen hout, metaal, glas, plaat, plank, blik, soft, punch, mining, bel (licht/medium/zwaar), 5 varianten elk | **fase 1 (nu)** + rampen later |
| interface-sounds (~100) | click, select, toggle, switch, open/close, maximize/minimize, confirmation, error, tick, scroll, glitch, drop, bong | fase 2: menu's |
| ui-audio (~50) | 38× switch, rollover, click, mouseclick/release | fase 2: alternatief voor menu's |
| rpg-audio (~50) | leren voetstappen, deuren, boeken, munten, messen, pannen, riem, kraken | later: munten bij powerups |

Wat in de packs ontbreekt (water, zand, brekend glas, vuur, wind, regen, donder, explosies) komt uit de engine.

## Fase 1: wereldinteractie met impact-sounds (klaar)

Speler-gebeurtenissen (`player.js`, via `takeEvents()`): `stap` (elke ~1,67 blok over de grond of langs een ladder,
met materiaal, sluipen/sprinten), `land` (valhoogte, materiaal), `stuiter` (slijm), `hoofd` (hoofd gestoten).

| Gebeurtenis | Geluid |
|---|---|
| stap op steen, baksteen, klei, kwarts, zandsteen, onbreekbaar, licht | `footstep_concrete` |
| stap op hout, ladder klimmen | `footstep_wood` |
| stap op gras, aarde, bladeren, plant, zacht | `footstep_grass` (×2,2: zachter opgenomen) |
| stap op wol/tapijt | `footstep_carpet` |
| stap op ijs | `footstep_snow` |
| stap op zand | `stap_zand` (engine) |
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
- [x] Actiebalk-meldingen / titels, knoppen, stemmen, aftellen, golf, dood en uitslag: engine (`ui_…`)

### Fase 3 en 4: wereld en rampen (klaar, geluidsengine)
- [x] Ramp-aankondiging: `ui_ramp` (engine)

### Overig
- [ ] Munten (rpg-audio `handleCoins`) bij powerups
- [ ] Aparte volumes (effecten / interface / omgeving) zodra er meer dan één soort is
