# Vissstick Discord Bot 🐔

Discord bot voor het weergeven van het HOK van Syntaxis.

## Features

- **Hok Monitoring** - Realtime status of het hok open/dicht is met tijdsschatting
- **Publieke Hok API** - Read-only endpoint voor apps/website (`/api/public/hok/status`)
- **Rooster Monitoring** - Volgt de Saxion-agenda en meldt roosterwijzigingen en pauzes in een apart rooster-kanaal
- **Dagelijkse Quiz** - Elke dag om 7:00 een nieuwe vraag, antwoord om 17:00 (1 ijzeren key bij een goed antwoord, plus 1 houten key voor meedoen)
- **Dagelijkse Rekensom** - Elke dag 1x willekeurig tussen 07:00 en 16:00, eerste juiste chatantwoord wint 200 punten
- **Casino Systeem** - Wedden op JA/NEE vragen, verdien punten
- **Solitair: Baker's Game** - Speel op de website (`/bakers-game` of `/freecell`): tableau aflopend in dezelfde soort, gegarandeerd winbare deals, automatisch klikken/hints/undo/redo en 200 punten per gewonnen potje (een hint kost 50 punten)
- **Wapentekenen** - Duel op de website (`/wapentekenen`): beide spelers tekenen een wapen en geven het een naam, een AI met beeldherkenning (Groq, `GROQ_API_KEY`, model instelbaar met `WAPEN_MODEL`) bekijkt de wapens. Daarna vechten de stickmannetjes in rondes met 100 HP: elke ronde typen de spelers zelf hun aanval, de AI bepaalt de schade (max 30, nooit in één klap) en animeert elke aanval zelf (eigen vormen, banen, deeltjes en geluiden), precies zoals hij getypt is. De winnaar krijgt zijn inzet terug plus de inzet van de tegenstander
- **Snackmaster** - Je eigen 3D-snackkraam op de website (`/snackmaster`): klanten bestellen loempia's en 13 andere snacks met saus en zout, jij frituurt ze. Elke snack heeft zijn eigen baktijd: wat eerder in het mandje ging is eerder klaar en vis je er los uit met de schuimspaan, te laat is zwart en onverkoopbaar. De klant betaalt in punten (prijs + fooi voor snelheid en kwaliteit, vanaf niveau 3 is er rush hour × 1,5) en hoe meer klanten je helpt, hoe groter je kaart. Het begint rustig met één klant als uitleg, loopt per niveau op en wordt vanzelf rustiger als klanten weglopen. Pauzeren kan altijd; na het hoogste niveau verdien je meestersterren en het snackboek telt wat je van elke snack verkocht hebt
- **Shop** - Koop op de website (`/shop`) Haribo zakjes voor 5.000 punten (max 2 per persoon en 3 in totaal per maand) en lolly's voor 2.000 punten (10 in totaal per maand), per product 24 uur tussen twee aankopen per persoon
- **Maandelijks Scoreboard** - Laatste dag om 18:00 resultaten + directe maandreset met top 3 startbonus (2000/1000/500 punten)
- **Nieuwjaarswens** - Op 1 januari om 00:00 een nieuwjaarswens met @everyone (kanaal: `NIEUWJAAR_CHANNEL_ID`; de bot heeft daar het recht "@everyone vermelden" nodig)
- **Audio Player** - Speel MP3 bestanden af in voice channels
- **Chat Responses** - Automatische grappige reacties
- **/io** - Stuurt een random .io game in een embed

## Installatie (Server)

```bash
# Download en start met het startscript
curl -O https://raw.githubusercontent.com/KimpiegamesYT1/Vissstick/main/startscript
chmod +x startscript
./startscript
```

Het startscript regelt automatisch:
- Clonen/updaten van de repository
- Database backups
- Dependencies installeren
- Migratie van oude data

## Lokaal draaien

```bash
npm install
cp config.example.json config.json
# Vul je config.json in
npm start
```

## Configuratie

Zie `config.example.json` voor de benodigde instellingen.

### Bron van de hokstatus

De bot leest de hokstatus standaard uit een Discord-kanaal: het mededelingen-kanaal
van Syntaxis wordt via "Kanaal volgen" gekoppeld aan een kanaal in onze eigen
server. Dat kanaal-ID staat hardcoded als `DEFAULT_HOK_SOURCE_CHANNEL_ID` in
`modules/hok.js`.

- `HOK_USE_API` - zet op `true` om terug te vallen op de oude API (`API_URL`)
- `HOK_SOURCE_CHANNEL_ID` - overschrijft het hardcoded bron-kanaal-ID
- `HOK_SOURCE_AUTHOR_IDS` - optionele lijst met vertrouwde bot-/webhook-ID's;
  leeg = elk statusbericht in dat kanaal wordt geaccepteerd
- `HOK_SOURCE_RESYNC_MINUTES` - hoe vaak het kanaal opnieuw wordt uitgelezen als
  vangnet voor gemiste berichten tijdens downtime (default: `1`)

De `Message Content` intent moet aan staan (staat hij al).

### Rooster monitoring

De bot haalt standaard elke 5 minuten de Saxion iCal-feed op en vergelijkt de events
binnen de komende 2 weken met een snapshot in de database. Bij een toegevoegd,
vervallen of gewijzigd event (naam, tijd of locatie) stuurt de bot een embed
naar het rooster-kanaal. Alleen wijzigingen in de toekomst tellen; de eerste run
bouwt de snapshot stil op zonder melding.

Omdat de feed bij elke request nieuwe UID's genereert, worden events
geïdentificeerd via een afgeleide sleutel (vak + startdatum).

- `ROOSTER_FEED_URL` - iCal/webcal feed-URL (default staat hardcoded in `modules/rooster.js`). Mislukt de check met status 410 of 404, dan is de link ingetrokken: maak in MyX een nieuwe en herstart de bot
- `ROOSTER_LOG_CHANNEL_ID` - doelkanaal voor alle roostermeldingen (wijzigingen + pauze-herinneringen); default staat hardcoded in `modules/rooster.js`
- `ROOSTER_ROLE_ID` - rol die via de 🔔-reactie onder een roostermelding wordt getoggled; default staat hardcoded in `modules/rooster.js`
- `ROOSTER_CHECK_MINUTES` - check-interval in minuten (default: `5`)
- `ROOSTER_MAX_PAUSE_MINUTES` - een gat tussen twee lessen telt als pauze tot dit aantal minuten (default: `90`)
- `ROOSTER_PAUSE_LEAD_MINUTES` - hoeveel minuten vóór de volgende les de pauze-melding komt (default: `7`)

**Pauze-meldingen:** op lesdagen met twee lessen met een gat ertussen (minstens
5 en hoogstens `ROOSTER_MAX_PAUSE_MINUTES` minuten, default 90) stuurt de bot `ROOSTER_PAUSE_LEAD_MINUTES`
minuten voor de volgende les één herinnering naar het rooster-kanaal. Alleen echte
lessen tellen mee (event met locatie en starttijd); vakanties en hele-dag events
worden genegeerd. De check draait elke minuut op basis van de opgeslagen snapshot.

De melding pingt `ROOSTER_ROLE_ID` in de berichttekst (buiten de embed, zodat
mobiele notificaties tekst tonen) en wordt automatisch verwijderd zodra de les
begonnen is.

Bij het opstarten plaatst de bot één vast (gepind) abonneer-bericht met een
🔔-reactie in het rooster-kanaal. Wie daarop klikt krijgt de rol `ROOSTER_ROLE_ID`
toegewezen (of verwijderd), met een korte bevestiging die na 5 seconden verdwijnt
— net als bij de hok-meldingen. Elke roosterwijzig-melding krijgt ook een 🔔, maar
omdat pauze-meldingen verdwijnen is het vaste bericht het blijvende abonneerpunt.
De bot herplaatst het bericht als het verwijderd is (bij de eerstvolgende start).

### Publieke Hok API

De bot kan een publieke read-only API starten in dezelfde process.

- Endpoint: `GET /api/public/hok/status`
- Doel: status open/dicht + voorspelde open/sluit tijd (geen gevoelige data)
- Security: rate limiting, cache, method guard (`GET`/`OPTIONS`), security headers

Config keys:

- `PUBLIC_API_ENABLED` - `true`/`false` (default: `true`)
- `PUBLIC_API_PORT` - poort voor de API server (default: `3000`)
- `PUBLIC_API_CACHE_SECONDS` - response cache TTL (default: `30`)
- `PUBLIC_API_RATE_LIMIT_WINDOW_MS` - rate-limit window in ms (default: `60000`)
- `PUBLIC_API_RATE_LIMIT_MAX_REQUESTS` - max requests per IP per window (default: `60`)
- `PUBLIC_API_CORS_ORIGIN` - `*` of CSV-lijst met toegestane origins

### Monitoring (Zabbix)

De bot meet zichzelf van binnenuit (white-box) en serveert dat als JSON op een aparte poort die alleen op `127.0.0.1` luistert, dus niet via de Cloudflare tunnel bereikbaar is:

- `GET http://127.0.0.1:9464/metrics` - proces (geheugen, CPU, event loop lag, fouten), Discord gateway (status, ping, reconnects, rate limits), webserver (requests, 4xx/5xx, responstijd p95/p99, live SSE-verbindingen per spel, spelers online, per routegroep), SQLite (bereikbaar, querytijd, grootte, WAL), back-ups en elke periodieke taak (quiz, rekensom, spin-meldingen, hok-sync, rooster, pauze-meldingen, maandreset, chatbot): runs, fouten op rij, laatste succes, laatste fout
- `GET http://127.0.0.1:9464/health` - `200` of `503` met de lijst problemen

Config keys: `METRICS_ENABLED` (default `true`), `METRICS_HOST` (default `127.0.0.1`), `METRICS_PORT` (default `9464`), `METRICS_BACKUP_DIR` (default `/root/discord-bot-backup`).

Koppelen aan Zabbix agent 2 (in dezelfde LXC):

```bash
cp zabbix/userparameter_vissstick.conf /etc/zabbix/zabbix_agent2.d/
systemctl restart zabbix-agent2
zabbix_agent2 -t 'vissstick.metrics[9464]'   # moet JSON teruggeven
```

Importeer daarna `zabbix/vissstick_template.yaml` in Zabbix (*Data collection → Templates → Import*) en koppel het template **Vissstick Discord Bot** aan de host, naast *Linux by Zabbix agent* voor CPU/geheugen/schijf van de LXC zelf. Drempels zijn `{$VISSSTICK.*}` macro's die je per host kunt aanpassen. Na een wijziging in het template: `node zabbix/generate-template.js` en opnieuw importeren.

## Quiz vragen toevoegen (import)

De bot kan automatisch nieuwe vragen importeren uit `quiz-import.json` in de projectroot.

- Bij bot startup:
	- Als `quiz-import.json` niet bestaat: de bot maakt automatisch een lege `[]` aan.
	- Als er vragen in staan: de bot verwerkt ze in de SQLite database en zet het bestand daarna weer terug naar `[]`.
	- Als er niks in staat: er gebeurt niks.

### Formaat

Gebruik een JSON array. Dit legacy-format werkt:

```json
[
	{
		"vraag": "Wat is 2 + 2?",
		"opties": { "A": "3", "B": "4", "C": "5", "D": "22" },
		"antwoord": "B"
	}
]
```

Na het starten van de bot worden de vragen geïmporteerd en wordt `quiz-import.json` automatisch geleegd.

## Audio bestanden toevoegen

De bot kan .MP3 bestanden afspelen in voice channels.

- Plaats `.mp3` bestanden in de `audio/` folder
- De bot detecteert automatisch nieuwe bestanden
- `/audio` voor een lijst van beschikbare audio
- `/audioplay <bestand>` om een bestand af te spelen in je huidige voice channel
- `/audiosend <bestand>` om een bestand te sturen in je huidige channel
- `/audiostop` om het afspelen te stoppen

De bot joint automatisch je voice channel en verlaat deze na het afspelen.
