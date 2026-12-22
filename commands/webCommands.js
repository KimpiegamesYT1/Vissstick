/**
 * Website commando's
 * Rocket, Plinko, Mines, Baker's Game, Slots, Roulette, Sterrenrad, Routegok, Wie is JSON, Vissstick Sports, Wapentekenen, Afwassen, Fuiken, Snackmaster, de dagelijkse spin en de blackjack tafel worden op de website gespeeld. Deze commando's geven een persoonlijke,
 * eenmalige inloglink waarmee je je Discord account aan de website koppelt.
 */

const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const rocketAuth = require('../modules/rocketAuth');

const PAGES = {
  rocket: { path: '/rocket', label: 'Open Rocket', intro: '🚀 **Rocket** speel je op de website.' },
  spin: { path: '/spin', label: 'Draai aan het rad', intro: '🎡 Je **dagelijkse spin** staat op de website.' },
  daily: { path: '/spin', label: 'Draai aan het rad', intro: '🎡 Je **dagelijkse spin** staat op de website.' },
  tafel: { path: '/blackjack', label: 'Naar de tafel', intro: '🃏 De **blackjack tafel** staat op de website: speel met maximaal 7 spelers tegen de dealer.' },
  plinko: { path: '/plinko', label: 'Speel Plinko', intro: '🟡 **Plinko** speel je op de website: laat ballen vallen en win tot 1000x je inzet.' },
  mines: { path: '/mines', label: 'Speel Mines', intro: '💣 **Mines** speel je op de website: zoek de diamanten, ontwijk de mijnen en cash uit wanneer je wilt.' },
  freecell: { path: '/bakers-game', label: 'Speel Baker\'s Game', intro: '🃏 **Solitair: Baker\'s Game** speel je op de website: bouw het tableau aflopend in dezelfde soort, speel alle 52 kaarten naar de basisstapels en verdien 200 punten per gewonnen potje. Nieuwe potjes zijn gegarandeerd winbaar.' },
  slots: { path: '/slots', label: 'Speel Slots', intro: '🍒 **Slots** speel je op de website: een fruitautomaat met 10 niveaus, free spins, jackpots en tot 2500x je inzet.' },
  roulette: { path: '/roulette', label: 'Speel Roulette', intro: '🎯 **Roulette** speel je op de website: één gedeelde Europese roulettetafel, speel mee met de rest. Tot 35x je inzet.' },
  sterrenrad: { path: '/sterrenrad', label: 'Naar het Sterrenrad', intro: '🌌 Het **Sterrenrad** staat op de website: een gameshow in de ruimte met host Astro, kometen en vier bonusspellen. Speel mee met iedereen, tot 20.000x je inzet.' },
  routegok: { path: '/routegok', label: 'Naar Routegok', intro: '🗺️ **Routegok** staat op de website: een willekeurige route ergens op de wereld, met de auto, fiets of te voet. Raad hoeveel minuten hij duurt en in welk land hij ligt. Precies goed = JACKPOT (25x).' },
  wieisjson: { path: '/wieisjson', label: 'Zoek JSON', intro: '🔎 **Wie is JSON** staat op de website: zoek JSON (gele vissershoed, turquoise jas met { }, paarse broek, ronde bril) op een drukke zoekplaat, samen met de rest. Hoe sneller je hem vindt, hoe meer je terugkrijgt. Vind je de Appelman, dan regent het appels!' },
  sport: { path: '/sport', label: 'Naar Vissstick Sports', intro: '🎳 **Vissstick Sports** staat op de website: begin met **Bowlen** op één gedeelde baan. Speel om de beurt tegen de rest, met of zonder inzet. De hoogste score pakt de pot.' },
  wapentekenen: { path: '/wapentekenen', label: 'Naar de arena', intro: '✏️ **Wapentekenen** staat op de website: daag iemand uit, teken allebei een wapen en geef het een naam. Daarna vechten jullie stickmannetjes in rondes: typ zelf je aanval ("Gooit de banaan als een boemerang") en een AI bepaalt de schade. Wie eerst knock-out gaat, verliest. De winnaar krijgt de inzet van de ander!' },
  fuik: { path: '/fuik', label: 'Naar de vijver', intro: '🎣 **Fuiken** staan op de website: zet je fuiken uit, haal ze elke 15 minuten op voor een paar punten. Wacht niet te lang, anders zwemt je vangst weg!' },
  snackmaster: { path: '/snackmaster', label: 'Naar je kraam', intro: '🥟 **Snackmaster** speel je op de website: sta in je eigen 3D-loempiakraam, frituur snacks tot ze goudbruin zijn en laat klanten betalen in punten. Pas op voor rush hour!' },
  keys: { path: '/keys', label: 'Naar de kisten', intro: 'Je **keys** staan op de website: open een kist en draai aan het rad voor punten.' },
  weddenschap: { path: '/weddenschappen', label: 'Naar de weddenschappen', intro: '🎲 De **weddenschappen** staan op de website: bekijk alles wat loopt, zet in, of maak zelf een JA/NEE-weddenschap (max 3 per dag, gratis).' },
  shop: { path: '/shop', label: 'Naar de shop', intro: 'De **shop** staat op de website.' },
  afwassen: { path: '/afwas', label: 'Naar de keuken', intro: '🧽 **Afwassen** doe je op de website: heb je minder dan 50 punten, dan verdien je 10 punten per schoon bord.' }
};
PAGES.solitair = PAGES.freecell;
PAGES.bakersgame = PAGES.freecell;

async function handleWebCommands(interaction, client, config) {
  const page = PAGES[interaction.commandName];
  if (!page) return false;

  const webUrl = (config.ROCKET_WEB_URL || '').replace(/\/+$/, '');
  if (!webUrl) {
    await interaction.reply({ content: 'De website is nog niet ingesteld (`ROCKET_WEB_URL` in config.json).', flags: 64 });
    return true;
  }

  const link = rocketAuth.createLoginLink(webUrl, {
    id: interaction.user.id,
    username: interaction.user.username,
    avatar: interaction.user.displayAvatarURL({ extension: 'png', size: 64 })
  }, page.path);

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setLabel(page.label).setStyle(ButtonStyle.Link).setURL(link)
  );

  await interaction.reply({
    content: `${page.intro} Deze knop logt je in als **${interaction.user.username}**.\n` +
      'Deel hem niet: hij werkt één keer en is 10 minuten geldig. Daarna blijf je op dat apparaat ingelogd ' +
      `en kun je gewoon naar ${webUrl}${page.path} gaan.`,
    components: [row],
    flags: 64
  });
  return true;
}

const webCommands = [
  { name: 'rocket', description: 'Krijg je persoonlijke link naar Rocket op de website' },
  { name: 'spin', description: 'Draai aan het dagelijkse rad voor gratis punten' },
  { name: 'daily', description: 'Draai aan het dagelijkse rad voor gratis punten' },
  { name: 'tafel', description: 'Krijg je link naar de online blackjack tafel' },
  { name: 'plinko', description: 'Krijg je persoonlijke link naar Plinko op de website' },
  { name: 'mines', description: 'Krijg je persoonlijke link naar Mines op de website' },
  { name: 'bakersgame', description: 'Krijg je persoonlijke link naar Solitair: Baker\'s Game op de website' },
  { name: 'freecell', description: 'Krijg je persoonlijke link naar Solitair: Baker\'s Game op de website' },
  { name: 'solitair', description: 'Krijg je persoonlijke link naar Solitair: Baker\'s Game op de website' },
  { name: 'slots', description: 'Krijg je persoonlijke link naar de fruitautomaat op de website' },
  { name: 'roulette', description: 'Krijg je link naar de gedeelde roulettetafel op de website' },
  { name: 'sterrenrad', description: 'Krijg je link naar de Sterrenrad gameshow op de website' },
  { name: 'routegok', description: 'Krijg je link naar Routegok: raad de reistijd van een route ergens op de wereld' },
  { name: 'wieisjson', description: 'Krijg je link naar Wie is JSON: zoek JSON op een drukke zoekplaat, samen met de rest' },
  { name: 'sport', description: 'Krijg je link naar Vissstick Sports: bowlen tegen de rest op de website' },
  { name: 'wapentekenen', description: 'Krijg je link naar Wapentekenen: teken een wapen en vecht met zelfgetypte aanvallen' },
  { name: 'fuik', description: 'Zet je fuiken uit en haal elk kwartier je vangst op voor punten' },
  { name: 'snackmaster', description: 'Sta in je eigen loempiakraam: frituren, sauzen en verkopen voor punten' },
  { name: 'keys', description: 'Open je kisten met keys en draai aan het rad voor punten' },
  { name: 'weddenschap', description: 'Bekijk de weddenschappen op de website, zet in of maak er zelf een' },
  { name: 'shop', description: 'Koop een lolly of een skin in de shop op de website' },
  { name: 'afwassen', description: 'Blut? Was borden af in de keuken voor punten (onder 50 punten)' }
];

module.exports = {
  webCommands,
  handleWebCommands
};
