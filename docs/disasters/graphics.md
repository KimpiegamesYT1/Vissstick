# Disasters: graphics (blokken, lucht, licht)

Vastgesteld door alle .vdm-bestanden te decoderen en het palet met aantallen te vergelijken met atlas.js en shapes.js.

## Wat ontbrak of zwak was (aantal blokken over de 8 maps) en nu gebouwd is

| Blok | Aantal | Was | Nu |
|---|---|---|---|
| Lampen in plafonds (converter), zeelantaarn, gloeisteen | ±5900 | algemene ruit "licht" | lamp in metalen lijst, zeelantaarn, gloeisteen |
| Bruine en rode paddenstoel | 11500 | dezelfde grote vlekken | rustig bruin, rood met stippen |
| Netherrack | 14600 | gewone steen | netherrack |
| IJzeren luiken | 9400 | gladde witte tegel | plaat met vakken en nagels |
| IJzeren tralies | 3700 | dichte metalen plaat | open spijlen (cutout; botsing gelijk) |
| Houten luiken | 3200 | planken | lijst met ijzeren banden |
| Kisten, tonnen, werkbanken | 1200 | planken | krat met band en sluiting |
| Bloempotten | 380 | oranje blokje | pot met aarde en een plantje |
| Hooi, meloen, pompoen, lantaarnpompoen, cactus, obsidiaan | ±550 | strepen of steen | eigen tiles, ook boven |
| Rode bedden | 250 | wol | deken, laken en houten pootjes |

De keuze per paletregel staat in `toonTex` (js/atlas.js). Palet, licht en botsing zijn niet veranderd.

## Lucht en licht (js/lucht.js)
Koepel met kleurverloop, warme nevel, gloed en zachte stralen rond de zon, vierkante pixelzon, blokwolken van twee
lagen. Warmere zon, koeler hemellicht. Schaduwrand en bias per kaartgrootte. Geen bloom of volumetrische stralen
(extra render-passes); de stralen zitten in de shader van de koepel.

## Sierblokken (deuren, fakkels, borden, banners, hoofden, ketels, rails enz.)
Vertaling in modules/disasters/world/sier.js, vormen en steunregel in js/siervormen.js. Materiaal sier/sierhout/sierlicht:
niet vast (geen botsing, geen dak), telt voor rampen als plant, brandt alleen als het sierhout is, verdwijnt als de steun
wegvalt (alleen de server, offline de browser) en spoelt weg bij overstroming. Hekpoorten staan altijd open.
**Deuren** staan zoals hun plek het vraagt (`modules/disasters/world/deuren.js`): in een looppad altijd open tegen de deurpost, anders
plat dicht, want bouwers gebruiken ze vooral als paneel tegen een muur of als stoelrug. convert.js en aanvullen.js doen dit vanzelf;
los: `node scripts/disasters/deuren-richten.js [id ...] [--droogloop]`.
Bestaande maps aanvullen zonder iets anders te veranderen:
`node scripts/disasters/aanvullen.js <wereldmap> <id> [--uit <map>]`. Controle: `node scripts/disasters/test-sier.js <map> <id>`.
Borden hebben geen tekst (alle borden in de bronwerelden zijn leeg).
