/**
 * Casino Commands - Slash commands voor het casino systeem
 */

const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, AttachmentBuilder } = require('discord.js');
const casino = require('../modules/casino');
const quiz = require('../modules/quiz');
const crates = require('../modules/crates');
const playerStats = require('../modules/stats');
const { renderStatsCard } = require('../modules/statsCard');
const rocketAuth = require('../modules/rocketAuth');
const { getDatabase } = require('../database');

// =====================================================
// ADMIN APPROVAL SYSTEM
// =====================================================
const SUPER_ADMIN_ID = '617675043735863327'; // @kimpiegamesyt
const pendingApprovals = new Map();

function generateApprovalId() {
  return Date.now().toString(36) + Math.random().toString(36).substr(2, 5);
}

// =====================================================
// OPEN INZETTEN (bescherming tegen herstarts)
// =====================================================
// De spellen hieronder schrijven de inzet af en houden het spel in het geheugen. Het bedrag dat nog in
// een lopend spel zit, staat in open_stakes (casino.setStake); bij het opstarten van de bot wordt dat
// teruggestort. Een StakeMap werkt dat bij als een spel wordt opgeslagen of verwijderd; syncStake() na een
// wijziging van de inzet, settleStake() zodra de uitslag vastligt (vóór de await's van het bericht).
const STAKE_OF = {
  don: g => g.pot || 0
};

class StakeMap extends Map {
  constructor(kind) {
    super();
    this.kind = kind;
  }

  set(key, game) {
    super.set(key, game);
    syncStake(this.kind, key, game);
    return this;
  }

  delete(key) {
    safeStake(() => casino.releaseStake(`discord_${this.kind}`, key));
    return super.delete(key);
  }
}

function safeStake(fn) {
  try {
    fn();
  } catch (error) {
    console.error('Open inzet bijwerken mislukt:', error);
  }
}

function syncStake(kind, key, game) {
  safeStake(() => casino.setStake(`discord_${kind}`, key, game.userId, game.username, STAKE_OF[kind](game)));
}

function settleStake(kind, key, game) {
  if (game) game.settled = true;
  safeStake(() => casino.releaseStake(`discord_${kind}`, key));
}

// =====================================================
// DOUBLE OR NOTHING - Game State
// =====================================================
const activeDoNGames = new StakeMap('don');
const DON_WIN_CHANCE = 0.50;
const DON_MAX_ROUNDS = 5;

function generateDoNGameId() {
  return Date.now().toString(36) + Math.random().toString(36).substr(2, 4);
}

/**
 * Avatar als data-URI voor in de SVG; zonder avatar tekent de kaart de eerste letter
 */
async function fetchAvatarData(user) {
  try {
    const res = await fetch(user.displayAvatarURL({ extension: 'png', size: 256 }), { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    return `data:image/png;base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`;
  } catch {
    return null;
  }
}

function cleanupDoNGame(gameId) {
  const game = activeDoNGames.get(gameId);
  if (game) {
    clearTimeout(game.timeout);
    activeDoNGames.delete(gameId);
  }
}

function resetDoNTimeout(gameId) {
  const game = activeDoNGames.get(gameId);
  if (!game) return;
  clearTimeout(game.timeout);
  game.timeout = setTimeout(() => {
    const g = activeDoNGames.get(gameId);
    if (g && g.pot > 0) {
      casino.addBalance(g.userId, g.username, g.pot, 'Double or Nothing timeout');
    }
    activeDoNGames.delete(gameId);
  }, 120000);
}

// Casino slash commands
const KEY_CHOICES = [
  { name: 'Houten', value: 'wood' },
  { name: 'IJzeren', value: 'iron' },
  { name: 'Gouden', value: 'gold' }
];

const casinoCommands = [
  {
    name: 'casino',
    description: 'Overzicht van alle casino spellen en commando\'s'
  },
  {
    name: 'balance',
    description: 'Bekijk saldo van jezelf of een andere user',
    options: [
      {
        name: 'user',
        description: 'De user waarvan je het saldo wilt zien (optioneel)',
        type: 6, // USER
        required: false
      }
    ]
  },
  {
    name: 'leaderboard',
    description: 'Bekijk de top 10 spelers'
  },
  {
    name: 'bet',
    description: 'Bekijk actieve weddenschappen',
    options: [
      {
        name: 'status',
        description: 'Bekijk alle actieve weddenschappen',
        type: 1 // SUB_COMMAND
      }
    ]
  },
  {
    name: 'admin',
    description: 'Admin commands voor het casino',
    options: [
      {
        name: 'bet',
        description: 'Beheer weddenschappen',
        type: 2, // SUB_COMMAND_GROUP
        options: [
          {
            name: 'create',
            description: 'Maak een nieuwe weddenschap aan',
            type: 1, // SUB_COMMAND
            options: [
              {
                name: 'vraag',
                description: 'De vraag voor de weddenschap (JA/NEE vraag)',
                type: 3, // STRING
                required: true
              }
            ]
          },
          {
            name: 'resolve',
            description: 'Sluit een weddenschap en betaal uit',
            type: 1, // SUB_COMMAND
            options: [
              {
                name: 'id',
                description: 'Het ID van de weddenschap',
                type: 4, // INTEGER
                required: true
              },
              {
                name: 'uitslag',
                description: 'De uitslag: JA of NEE',
                type: 3, // STRING
                required: true,
                choices: [
                  { name: 'JA', value: 'JA' },
                  { name: 'NEE', value: 'NEE' }
                ]
              }
            ]
          },
          {
            name: 'delete',
            description: 'Verwijder een weddenschap (geeft inzetten terug)',
            type: 1, // SUB_COMMAND
            options: [
              {
                name: 'id',
                description: 'Het ID van de weddenschap',
                type: 4, // INTEGER
                required: true
              }
            ]
          }
        ]
      },
      {
        name: 'keys',
        description: 'Beheer keys voor de kisten',
        type: 2, // SUB_COMMAND_GROUP
        options: [
          {
            name: 'add',
            description: 'Geef keys aan een user',
            type: 1,
            options: [
              { name: 'soort', description: 'Soort key', type: 3, required: true, choices: KEY_CHOICES },
              { name: 'user', description: 'De user', type: 6, required: true },
              { name: 'aantal', description: 'Aantal keys (standaard 1)', type: 4, min_value: 1, max_value: crates.MAX_PER_GRANT }
            ]
          },
          {
            name: 'remove',
            description: 'Haal keys weg bij een user',
            type: 1,
            options: [
              { name: 'soort', description: 'Soort key', type: 3, required: true, choices: KEY_CHOICES },
              { name: 'user', description: 'De user', type: 6, required: true },
              { name: 'aantal', description: 'Aantal keys (standaard 1)', type: 4, min_value: 1, max_value: crates.MAX_PER_GRANT }
            ]
          },
          {
            name: 'all',
            description: 'Keyall: geef alle casinospelers een key (ingelogd op de website of ooit gespeeld)',
            type: 1,
            options: [
              { name: 'soort', description: 'Soort key', type: 3, required: true, choices: KEY_CHOICES },
              { name: 'bevestig', description: 'Zet op True om te bevestigen: dit gaat naar iedereen', type: 5, required: true },
              { name: 'aantal', description: 'Aantal keys per persoon (standaard 1)', type: 4, min_value: 1, max_value: crates.MAX_PER_GRANT }
            ]
          },
          {
            name: 'check',
            description: 'Bekijk de keys van een user',
            type: 1,
            options: [
              { name: 'user', description: 'De user', type: 6, required: true }
            ]
          }
        ]
      },
      {
        name: 'balance',
        description: 'Beheer user balances',
        type: 2, // SUB_COMMAND_GROUP
        options: [
          {
            name: 'add',
            description: 'Voeg punten toe aan een user',
            type: 1, // SUB_COMMAND
            options: [
              {
                name: 'user',
                description: 'De user',
                type: 6, // USER
                required: true
              },
              {
                name: 'amount',
                description: 'Aantal punten',
                type: 4, // INTEGER
                required: true
              }
            ]
          },
          {
            name: 'remove',
            description: 'Verwijder punten van een user',
            type: 1, // SUB_COMMAND
            options: [
              {
                name: 'user',
                description: 'De user',
                type: 6, // USER
                required: true
              },
              {
                name: 'amount',
                description: 'Aantal punten',
                type: 4, // INTEGER
                required: true
              }
            ]
          },
          {
            name: 'set',
            description: 'Zet de balance van een user',
            type: 1, // SUB_COMMAND
            options: [
              {
                name: 'user',
                description: 'De user',
                type: 6, // USER
                required: true
              },
              {
                name: 'amount',
                description: 'Nieuwe balance',
                type: 4, // INTEGER
                required: true
              }
            ]
          }
        ]
      },
      {
        name: 'quiz',
        description: 'Beheer quiz systeem',
        type: 2, // SUB_COMMAND_GROUP
        options: [
          {
            name: 'start',
            description: 'Start de dagelijkse quiz handmatig',
            type: 1 // SUB_COMMAND
          },
          {
            name: 'test',
            description: 'Start een test quiz',
            type: 1, // SUB_COMMAND
            options: [
              {
                name: 'tijd',
                description: 'Aantal minuten voordat de quiz eindigt (1-600, standaard: 1)',
                type: 4, // INTEGER
                required: false,
                min_value: 1,
                max_value: 600
              }
            ]
          },
          {
            name: 'reset',
            description: 'Reset quiz data',
            type: 1, // SUB_COMMAND
            options: [
              {
                name: 'type',
                description: 'Welke reset wil je uitvoeren?',
                type: 3, // STRING
                required: true,
                choices: [
                  { name: 'QuizDatabase (verwijder alle vragen)', value: 'database' },
                  { name: 'UsedQuestions (reset gebruikte vragen)', value: 'used' }
                ]
              }
            ]
          }
        ]
      },
      {
        name: 'reset',
        description: 'Voer maandelijkse reset uit (TEST)',
        type: 1 // SUB_COMMAND
      },
      {
        name: 'panel',
        description: 'Inloglink naar het beheerpaneel op de website (alleen de super admin)',
        type: 1 // SUB_COMMAND
      }
    ]
  },
  {
    name: 'double',
    description: 'Speel Double or Nothing - verdubbel je inzet of verlies alles!'
  },
  {
    name: 'stats',
    description: 'Bekijk alle statistieken van een speler',
    options: [
      {
        name: 'user',
        description: 'De speler waarvan je stats wilt zien (optioneel)',
        type: 6, // USER
        required: false
      }
    ]
  }
];

/**
 * Update de casino status embed in het casino kanaal
 */
async function updateCasinoEmbed(client, casinoChannelId) {
  try {
    const channel = await client.channels.fetch(casinoChannelId);
    if (!channel) return;
    
    const bets = casino.getOpenBets();
    const embed = casino.buildCasinoStatusEmbed(bets);
    
    // Zoek bestaand bericht of stuur nieuw
    const messages = await channel.messages.fetch({ limit: 20 });
    const botMessage = messages.find(m => 
      m.author.id === client.user.id && 
      m.embeds.length > 0 && 
      m.embeds[0].title?.includes('Casino')
    );
    
    if (botMessage) {
      await botMessage.edit({ embeds: [embed] });
    } else {
      await channel.send({ embeds: [embed] });
    }
  } catch (error) {
    console.error('Fout bij updaten casino embed:', error);
  }
}

/**
 * Stuur log naar log kanaal
 */
// =====================================================
// KEYS (admin)
// =====================================================
const KEY_DM_DELAY_MS = 1500; // rustig achter elkaar sturen, anders ziet Discord het als spam

function userDisplayName(user, fallback) {
  return (user && (user.globalName || user.username)) || fallback || 'speler';
}

function keyDmText(name, kind, amount, total) {
  const c = crates.CRATES[kind];
  const what = amount === 1 ? `een ${c.keyName}` : `${amount} ${c.keyNamePlural}`;
  return `Beste ${name}, je hebt ${what} ontvangen. Je hebt er nu ${total}. Open je kist op de website met /keys.`;
}

async function sendKeyDm(client, userId, fallbackName, kind, amount) {
  try {
    const user = await client.users.fetch(userId);
    await user.send(keyDmText(userDisplayName(user, fallbackName), kind, amount, crates.getKeys(userId)[kind]));
    return true;
  } catch (error) {
    return false; // DM's staan uit of de gebruiker is weg: de key staat gewoon op de website
  }
}

// Keyall: DM's één voor één, op de achtergrond; de samenvatting komt in het logkanaal
async function sendKeyDmsInBackground(client, config, recipients, kind, amount, actorName) {
  let sent = 0;
  for (let i = 0; i < recipients.length; i++) {
    if (await sendKeyDm(client, recipients[i].id, recipients[i].username, kind, amount)) sent++;
    if (i < recipients.length - 1) await new Promise(resolve => setTimeout(resolve, KEY_DM_DELAY_MS));
  }
  await sendLog(client, config.LOG_CHANNEL_ID, `Keyall van ${actorName} klaar: ${sent} DM's verstuurd, ${recipients.length - sent} niet bezorgd (DM's dicht, die zien de key op de website).`);
}

async function runKeysAdmin(client, config, subCommand, options, actorName) {
  const kind = options.soort;
  if (subCommand !== 'check' && !crates.isKind(kind)) return 'Onbekende soort key.';
  const amount = options.aantal || 1;
  const logChannelId = config.LOG_CHANNEL_ID;

  try {
    if (subCommand === 'add') {
      const total = crates.addKeys(options.user.id, options.user.username, kind, amount);
      const dm = await sendKeyDm(client, options.user.id, options.user.username, kind, amount);
      await sendLog(client, logChannelId, `${actorName} gaf ${amount} ${crates.CRATES[kind].keyNamePlural} aan ${options.user.username}`);
      return `${amount} ${crates.CRATES[kind].keyNamePlural} gegeven aan ${options.user.username} (heeft er nu ${total}). ${dm ? 'DM verstuurd.' : 'DM kon niet worden bezorgd.'}`;
    }

    if (subCommand === 'remove') {
      const { removed, count } = crates.removeKeys(options.user.id, kind, amount);
      await sendLog(client, logChannelId, `${actorName} haalde ${removed} ${crates.CRATES[kind].keyNamePlural} weg bij ${options.user.username}`);
      return `${removed} ${crates.CRATES[kind].keyNamePlural} weggehaald bij ${options.user.username} (heeft er nu ${count}).`;
    }

    if (subCommand === 'all') {
      if (!options.bevestig) return 'Keyall niet uitgevoerd: zet bevestig op True.';
      const { recipients, skipped } = crates.addKeysToAll(kind, amount);
      await sendLog(client, logChannelId, `${actorName} deelde ${amount} ${crates.CRATES[kind].keyNamePlural} uit aan ${recipients.length} casinospelers (keyall, ${skipped} anderen in de database overgeslagen)`);
      sendKeyDmsInBackground(client, config, recipients, kind, amount, actorName).catch(error => console.error('Keyall DM-wachtrij mislukt:', error));
      announceKeyall(client, config, kind, amount).catch(() => {});
      const seconds = Math.ceil(recipients.length * KEY_DM_DELAY_MS / 1000);
      return `${amount} ${crates.CRATES[kind].keyNamePlural} uitgedeeld aan ${recipients.length} casinospelers (${skipped} anderen overgeslagen, die kwamen nooit in het casino). De DM's gaan op de achtergrond de deur uit (ongeveer ${seconds} seconden), de samenvatting komt in het logkanaal.`;
    }

    if (subCommand === 'check') {
      const keys = crates.getKeys(options.user.id);
      const stats = crates.getStats(options.user.id);
      const lines = crates.KINDS.map(k => `${crates.CRATES[k].keyNamePlural}: ${keys[k]}`);
      return `Keys van ${options.user.username}\n${lines.join('\n')}\nGeopend: ${stats.opened}, verdiend: ${stats.earned} punten, beste prijs: ${stats.best}`;
    }
  } catch (error) {
    console.error('Keys admin mislukt:', error);
    return `Mislukt: ${error.message}`;
  }
  return 'Onbekend keys-commando.';
}

// Eén kort bericht in het casinokanaal (verdwijnt vanzelf, net als de hok-melding)
async function announceKeyall(client, config, kind, amount) {
  if (!config.CASINO_CHANNEL_ID) return;
  const channel = await client.channels.fetch(config.CASINO_CHANNEL_ID);
  if (!channel) return;
  const c = crates.CRATES[kind];
  const message = await channel.send(`Keyall! Iedereen heeft ${amount === 1 ? `een ${c.keyName}` : `${amount} ${c.keyNamePlural}`} gekregen. Open je kist met /keys.`);
  setTimeout(() => message.delete().catch(() => {}), 30000);
}


// =====================================================
// BEHEERPANEEL OP DE WEBSITE (/admin)
// =====================================================
// modules/adminPanel.js doet de wijziging in de database; hier volgen dezelfde DM's en logregels als bij de /admin commando's.
async function handleAdminWebAction(client, config, entry) {
  const logChannelId = config.LOG_CHANNEL_ID;
  const by = `${entry.actor} (webpaneel)`;
  const dm = async (userId, text) => {
    try {
      await (await client.users.fetch(userId)).send(text);
      return true;
    } catch (error) {
      return false;
    }
  };

  if (entry.type === 'balance') {
    const { user, mode, amount, before, after } = entry;
    if (entry.notify) {
      if (mode === 'add') await dm(user.id, `💰 Je hebt ${amount} punten ontvangen van een admin! Nieuw saldo: ${after}`);
      else if (mode === 'remove') await dm(user.id, `💸 ${before - after} punten zijn van je account verwijderd. Nieuw saldo: ${after}`);
      else await dm(user.id, `⚙️ Je balance is ingesteld op ${after} punten.`);
    }
    const what = mode === 'add' ? `${amount} punten toegevoegd aan` : mode === 'remove' ? `${before - after} punten verwijderd van` : `de balance gezet naar ${after} van`;
    await sendLog(client, logChannelId, `⚙️ Admin ${by} heeft ${what} ${user.username} (${before} → ${after})`);
  } else if (entry.type === 'keys') {
    const c = crates.CRATES[entry.kind];
    if (entry.notify) await sendKeyDm(client, entry.user.id, entry.user.username, entry.kind, entry.delta);
    await sendLog(client, logChannelId, entry.delta > 0
      ? `${by} gaf ${entry.delta} ${c.keyNamePlural} aan ${entry.user.username}`
      : `${by} haalde ${-entry.delta} ${c.keyNamePlural} weg bij ${entry.user.username}`);
  } else if (entry.type === 'keyall') {
    const c = crates.CRATES[entry.kind];
    await sendLog(client, logChannelId, `${by} deelde ${entry.amount} ${c.keyNamePlural} uit aan ${entry.recipients.length} casinospelers (keyall)`);
    if (entry.notify) sendKeyDmsInBackground(client, config, entry.recipients, entry.kind, entry.amount, by).catch(error => console.error('Keyall DM-wachtrij mislukt:', error));
    if (entry.announce) announceKeyall(client, config, entry.kind, entry.amount).catch(() => {});
  } else if (entry.type === 'balanceall') {
    await sendLog(client, logChannelId, entry.mode === 'add'
      ? `💰 Admin ${by} gaf ${entry.amount} punten aan ${entry.count} casinospelers`
      : `⚙️ Admin ${by} zette het saldo van ${entry.count} casinospelers op ${entry.amount}`);
  } else if (entry.type === 'restart') {
    await sendLog(client, logChannelId, `🔄 ${by} herstart de bot.`);
  }
}

async function sendLog(client, logChannelId, message, embed = null) {
  try {
    const channel = await client.channels.fetch(logChannelId);
    if (!channel) return;
    
    const options = { content: message };
    if (embed) options.embeds = [embed];
    
    await channel.send(options);
  } catch (error) {
    console.error('Fout bij sturen log:', error);
  }
}

// Handle casino commands
async function handleCasinoCommands(interaction, client, config) {
  const { commandName } = interaction;
  const casinoChannelId = config.CASINO_CHANNEL_ID;
  const logChannelId = config.LOG_CHANNEL_ID;
  const winnersChannelId = '1414596895191334925';

  // /casino
  if (commandName === 'casino') {
    const embed = new EmbedBuilder()
      .setTitle('Casino')
      .setColor('#FFD700')
      .setDescription('Alle spellen en commando\'s op een rij.')
      .addFields(
        {
          name: 'Spellen',
          value: [
            '**/mines** — Op de website: zoek de diamanten, ontwijk de mijnen en cash op tijd uit',
            '**/double** — Double or Nothing: verdubbel je inzet of verlies alles',
            '**/rocket** — Multiplayer op de website: cash uit voordat de raket crasht',
            '**/spin** — Draai elke dag gratis aan het rad voor punten',
            '**/tafel** — Online blackjack aan één tafel met maximaal 7 spelers',
            '**/galgje** — Raad het Nederlandse woord met een inzet',
            '**/4opeenrij** `<tegenstander>` — Daag iemand uit met een inzet',
            '**/bet status** — Bekijk de actieve JA/NEE weddenschappen'
          ].join('\n')
        },
        {
          name: 'Punten & info',
          value: [
            '**/balance** `[user]` — Bekijk een saldo',
            '**/leaderboard** — Top 10 spelers',
            '**/shop** — Koop Haribo of een lolly op de website',
            '**/stats** `[user]` — Alle statistieken'
          ].join('\n')
        }
      )
      .setTimestamp();

    await interaction.reply({ embeds: [embed], flags: 64 });
    return true;
  }

  // /balance
  if (commandName === 'balance') {
    const targetUser = interaction.options.getUser('user');
    
    const userId = targetUser ? targetUser.id : interaction.user.id;
    const username = targetUser ? targetUser.username : interaction.user.username;
    
    const embed = casino.buildSaldoEmbed(userId, username);
    await interaction.reply({ embeds: [embed], flags: 64 });
    return true;
  }

  // /leaderboard
  if (commandName === 'leaderboard') {
    const topUsers = casino.getTopUsers(10);
    
    const embed = new EmbedBuilder()
      .setTitle('🏆 Leaderboard - Top 10')
      .setColor('#FFD700')
      .setTimestamp();
    
    if (topUsers.length === 0) {
      embed.setDescription('Er zijn nog geen spelers met punten!');
    } else {
      let description = '';
      topUsers.forEach((user, index) => {
        const medal = index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : `${index + 1}.`;
        description += `${medal} **${user.username}**: ${user.balance} punten\n`;
      });
      embed.setDescription(description);
    }
    
    await interaction.reply({ embeds: [embed] });
    return true;
  }

  // /bet
  if (commandName === 'bet') {
    const subCommand = interaction.options.getSubcommand();
    
    if (subCommand === 'status') {
      const bets = casino.getOpenBets();
      
      if (bets.length === 0) {
        const embed = casino.buildCasinoStatusEmbed(bets);
        await interaction.reply({ embeds: [embed] });
        return true;
      }
      
      // Stuur elke bet als aparte embed met buttons
      await interaction.deferReply();
      
      for (const bet of bets) {
        const { embed } = casino.buildBetEmbed(bet);
        const buttons = casino.buildBetButtons(bet.id);
        await interaction.followUp({ embeds: [embed], components: [buttons] });
      }
      
      return true;
    }
  }

  // /admin
  if (commandName === 'admin') {
    // Check admin permissions
    if (!interaction.member || !interaction.member.permissions.has('Administrator')) {
      await interaction.reply({ content: '❌ Je hebt geen administrator rechten!', flags: 64 });
      return true;
    }
    
    const subCommandGroup = interaction.options.getSubcommandGroup(false);
    const subCommand = interaction.options.getSubcommand();
    
    // Check of dit de super admin is - zo ja, direct uitvoeren
    const isSuperAdmin = interaction.user.id === SUPER_ADMIN_ID;

    // /admin panel: inloglink naar het beheerpaneel, nooit via goedkeuring (het paneel is alleen voor de super admin)
    if (subCommand === 'panel' && !subCommandGroup) {
      const webUrl = (config.ROCKET_WEB_URL || '').replace(/\/+$/, '');
      if (!isSuperAdmin) {
        await interaction.reply({ content: '❌ Het beheerpaneel is alleen voor de super admin.', flags: 64 });
      } else if (!webUrl) {
        await interaction.reply({ content: 'De website is nog niet ingesteld (`ROCKET_WEB_URL` in config.json).', flags: 64 });
      } else {
        const link = rocketAuth.createLoginLink(webUrl, {
          id: interaction.user.id,
          username: interaction.user.username,
          avatar: interaction.user.displayAvatarURL({ extension: 'png', size: 64 })
        }, '/admin');
        const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setLabel('Open beheerpaneel').setStyle(ButtonStyle.Link).setURL(link));
        await interaction.reply({
          content: `Persoonlijke link naar het beheerpaneel (één keer te gebruiken, 10 minuten geldig). Daarna blijf je ingelogd en kun je gewoon naar ${webUrl}/admin.`,
          components: [row],
          flags: 64
        });
      }
      return true;
    }
    
    // Als het niet de super admin is, vraag approval
    if (!isSuperAdmin) {
      const approvalId = generateApprovalId();
      
      // Bouw commando beschrijving
      let commandDescription = '';
      if (subCommandGroup === 'bet' && subCommand === 'create') {
        const vraag = interaction.options.getString('vraag');
        commandDescription = `📝 Nieuwe weddenschap: "${vraag}"`;
      } else if (subCommandGroup === 'bet' && subCommand === 'resolve') {
        const betId = interaction.options.getInteger('id');
        const uitslag = interaction.options.getString('uitslag');
        commandDescription = `🎲 Resolve weddenschap #${betId} met uitslag: ${uitslag}`;
      } else if (subCommandGroup === 'bet' && subCommand === 'delete') {
        const betId = interaction.options.getInteger('id');
        commandDescription = `🗑️ Verwijder weddenschap #${betId}`;
      } else if (subCommandGroup === 'balance' && subCommand === 'add') {
        const user = interaction.options.getUser('user');
        const amount = interaction.options.getInteger('amount');
        commandDescription = `💰 Voeg ${amount} punten toe aan ${user.username}`;
      } else if (subCommandGroup === 'balance' && subCommand === 'remove') {
        const user = interaction.options.getUser('user');
        const amount = interaction.options.getInteger('amount');
        commandDescription = `💸 Verwijder ${amount} punten van ${user.username}`;
      } else if (subCommandGroup === 'balance' && subCommand === 'set') {
        const user = interaction.options.getUser('user');
        const amount = interaction.options.getInteger('amount');
        commandDescription = `⚙️ Zet balance van ${user.username} naar ${amount} punten`;
      } else if (subCommandGroup === 'keys') {
        const kSoort = interaction.options.getString('soort');
        const kAantal = interaction.options.getInteger('aantal') || 1;
        const kLabel = kSoort && crates.isKind(kSoort) ? crates.CRATES[kSoort].keyNamePlural : '';
        const kUser = interaction.options.getUser('user');
        if (subCommand === 'add') commandDescription = `Geef ${kAantal} ${kLabel} aan ${kUser.username}`;
        else if (subCommand === 'remove') commandDescription = `Haal ${kAantal} ${kLabel} weg bij ${kUser.username}`;
        else if (subCommand === 'all') commandDescription = `KEYALL: ${kAantal} ${kLabel} voor iedereen`;
        else commandDescription = `Keys van ${kUser.username} bekijken`;
      } else if (subCommandGroup === 'quiz' && subCommand === 'start') {
        commandDescription = `📝 Start dagelijkse quiz`;
      } else if (subCommandGroup === 'quiz' && subCommand === 'test') {
        const tijd = interaction.options.getInteger('tijd') || 1;
        commandDescription = `🧪 Start test quiz (${tijd} min)`;
      } else if (subCommandGroup === 'quiz' && subCommand === 'reset') {
        const resetType = interaction.options.getString('type');
        commandDescription = `🔄 Reset quiz (type: ${resetType})`;
      } else if (subCommand === 'reset' && !subCommandGroup) {
        commandDescription = `🔄 Maandelijkse reset uitvoeren`;
      } else {
        commandDescription = `⚙️ Admin commando: ${subCommandGroup || ''} ${subCommand}`;
      }
      
      // Sla de approval request op
      pendingApprovals.set(approvalId, {
        requesterId: interaction.user.id,
        requesterName: interaction.user.username,
        commandName,
        subCommandGroup,
        subCommand,
        options: {
          vraag: interaction.options.getString('vraag'),
          betId: interaction.options.getInteger('id'),
          uitslag: interaction.options.getString('uitslag'),
          user: interaction.options.getUser('user'),
          amount: interaction.options.getInteger('amount'),
          tijd: interaction.options.getInteger('tijd'),
          resetType: interaction.options.getString('type'),
          soort: interaction.options.getString('soort'),
          aantal: interaction.options.getInteger('aantal'),
          bevestig: interaction.options.getBoolean('bevestig')
        },
        timestamp: Date.now(),
        interaction
      });
      
      // Maak approval embed
      const approvalEmbed = new EmbedBuilder()
        .setTitle('🔐 Admin Commando Goedkeuring Vereist')
        .setDescription(`<@${SUPER_ADMIN_ID}>, een admin wil een commando uitvoeren dat jouw goedkeuring vereist.`)
        .addFields(
          { name: '👤 Aangevraagd door', value: interaction.user.username, inline: true },
          { name: '⌚ Tijdstip', value: `<t:${Math.floor(Date.now() / 1000)}:R>`, inline: true },
          { name: '📋 Commando', value: commandDescription, inline: false }
        )
        .setColor('#FFA500')
        .setTimestamp();
      
      // Maak approval buttons
      const approvalButtons = new ActionRowBuilder()
        .addComponents(
          new ButtonBuilder()
            .setCustomId(`approval_accept_${approvalId}`)
            .setLabel('✅ Goedkeuren')
            .setStyle(ButtonStyle.Success),
          new ButtonBuilder()
            .setCustomId(`approval_deny_${approvalId}`)
            .setLabel('❌ Afwijzen')
            .setStyle(ButtonStyle.Danger)
        );
      
      // Stuur approval request
      await interaction.reply({ 
        content: `⏳ Je commando is verzonden naar <@${SUPER_ADMIN_ID}> voor goedkeuring...`,
        flags: 64 
      });
      
      // Stuur naar kanaal met ping
      try {
        await interaction.channel.send({ 
          content: `<@${SUPER_ADMIN_ID}>`,
          embeds: [approvalEmbed], 
          components: [approvalButtons] 
        });
      } catch (error) {
        console.error('Fout bij sturen approval request:', error);
      }
      
      // Timeout na 5 minuten
      setTimeout(() => {
        if (pendingApprovals.has(approvalId)) {
          pendingApprovals.delete(approvalId);
        }
      }, 5 * 60 * 1000);
      
      return true;
    }
    
    // /admin bet create
    if (subCommandGroup === 'bet' && subCommand === 'create') {
      const vraag = interaction.options.getString('vraag');
      
      const betId = casino.createBet(vraag, interaction.user.id);
      
      // Stuur bet embed met buttons naar casino kanaal
      try {
        const casinoChannel = await client.channels.fetch(casinoChannelId);
        if (casinoChannel) {
          const bet = { id: betId, question: vraag };
          const { embed } = casino.buildBetEmbed(bet);
          const buttons = casino.buildBetButtons(betId);
          const message = await casinoChannel.send({ embeds: [embed], components: [buttons] });
          
          // Sla message ID op voor later updaten
          casino.updateBetMessageId(betId, message.id);
        }
      } catch (error) {
        console.error('Fout bij sturen bet naar casino kanaal:', error);
      }
      
      await interaction.reply({ 
        content: `✅ Weddenschap #${betId} aangemaakt: "${vraag}"`, 
        flags: 64 
      });
      
      // Log
      await sendLog(client, logChannelId, `📝 Nieuwe weddenschap #${betId} aangemaakt door ${interaction.user.username}: "${vraag}"`);
      
      return true;
    }
    
    // /admin bet resolve
    if (subCommandGroup === 'bet' && subCommand === 'resolve') {
      const betId = interaction.options.getInteger('id');
      const uitslag = interaction.options.getString('uitslag');
      
      await interaction.deferReply();
      
      const result = casino.resolveBet(betId, uitslag);
      
      if (!result.success) {
        await interaction.editReply({ content: `❌ ${result.error}` });
        return true;
      }
      
      const embed = casino.buildResolveEmbed(result);
      const closedEmbed = casino.buildClosedBetEmbed(result);
      
      await interaction.editReply({ embeds: [embed] });
      
      // Update het originele bet bericht in het casino kanaal
      try {
        const casinoChannel = await client.channels.fetch(casinoChannelId);
        if (casinoChannel && result.bet.message_id) {
          const betMessage = await casinoChannel.messages.fetch(result.bet.message_id).catch(() => null);
          if (betMessage) {
            await betMessage.edit({ embeds: [closedEmbed], components: [] });
          } else {
            console.warn(`Bet bericht niet gevonden voor message_id ${result.bet.message_id}`);
          }
        }
      } catch (error) {
        console.error('Fout bij updaten bet embed in casino kanaal:', error);
      }

      // Plaats overzicht van winnaars in apart kanaal
      try {
        const winnersChannel = await client.channels.fetch(winnersChannelId);
        if (winnersChannel) {
          await winnersChannel.send({ embeds: [embed] });
        }
      } catch (error) {
        console.error('Fout bij sturen naar winnaars kanaal:', error);
      }
      
      // Update casino embed
      await updateCasinoEmbed(client, casinoChannelId);
      
      // Log
      await sendLog(client, logChannelId, `🎲 Weddenschap #${betId} resolved met uitslag: ${uitslag}. Winnaars: ${result.winners.length}, Verliezers: ${result.losers.length}`);
      
      return true;
    }
    
    // /admin bet delete
    if (subCommandGroup === 'bet' && subCommand === 'delete') {
      const betId = interaction.options.getInteger('id');
      
      // Gebruik expire functie om inzetten terug te geven
      const { getDatabase } = require('../database');
      const db = getDatabase();
      
      const bet = casino.getBetWithEntries(betId);
      if (!bet) {
        await interaction.reply({ content: '❌ Weddenschap niet gevonden!', flags: 64 });
        return true;
      }
      
      if (bet.status !== 'open') {
        await interaction.reply({ content: '❌ Deze weddenschap is al gesloten!', flags: 64 });
        return true;
      }
      
      // Geef inzetten terug
      bet.entries.forEach(entry => {
        casino.addBalance(entry.user_id, entry.username, entry.amount, `Terugbetaling verwijderde bet #${betId}`);
      });
      
      // Verwijder bet
      db.prepare('DELETE FROM bets WHERE id = ?').run(betId);
      
      await interaction.reply({ content: `✅ Weddenschap #${betId} verwijderd. ${bet.entries.length} inzetten terugbetaald.`, flags: 64 });
      
      // Update casino embed
      await updateCasinoEmbed(client, casinoChannelId);
      
      return true;
    }
    
    // /admin keys *
    if (subCommandGroup === 'keys') {
      await interaction.deferReply({ flags: 64 });
      const message = await runKeysAdmin(client, config, subCommand, {
        soort: interaction.options.getString('soort'),
        user: interaction.options.getUser('user'),
        aantal: interaction.options.getInteger('aantal'),
        bevestig: interaction.options.getBoolean('bevestig')
      }, interaction.user.username);
      await interaction.editReply({ content: message });
      return true;
    }

    // /admin balance add
    if (subCommandGroup === 'balance' && subCommand === 'add') {
      const user = interaction.options.getUser('user');
      const amount = interaction.options.getInteger('amount');
      
      const newBalance = casino.addBalance(user.id, user.username, amount, 'Admin add');
      
      await interaction.reply({ 
        content: `✅ ${amount} punten toegevoegd aan ${user.username}. Nieuw saldo: ${newBalance}`, 
        flags: 64 
      });
      
      // Stuur DM aan de gebruiker
      try {
        await user.send(`💰 Je hebt ${amount} punten ontvangen van een admin! Nieuw saldo: ${newBalance}`);
      } catch (err) {
        console.log(`Kon DM niet verzenden naar ${user.username}`);
      }
      
      await sendLog(client, logChannelId, `💰 Admin ${interaction.user.username} heeft ${amount} punten toegevoegd aan ${user.username}`);
      
      return true;
    }
    
    // /admin balance remove
    if (subCommandGroup === 'balance' && subCommand === 'remove') {
      const user = interaction.options.getUser('user');
      const amount = interaction.options.getInteger('amount');
      
      const newBalance = casino.subtractBalance(user.id, amount);
      
      await interaction.reply({ 
        content: `✅ ${amount} punten verwijderd van ${user.username}. Nieuw saldo: ${newBalance}`, 
        flags: 64 
      });
      
      // Stuur DM aan de gebruiker
      try {
        await user.send(`💸 ${amount} punten zijn van je account verwijderd. Nieuw saldo: ${newBalance}`);
      } catch (err) {
        console.log(`Kon DM niet verzenden naar ${user.username}`);
      }
      
      await sendLog(client, logChannelId, `💸 Admin ${interaction.user.username} heeft ${amount} punten verwijderd van ${user.username}`);
      
      return true;
    }
    
    // /admin balance set
    if (subCommandGroup === 'balance' && subCommand === 'set') {
      const user = interaction.options.getUser('user');
      const amount = interaction.options.getInteger('amount');
      
      const { getDatabase } = require('../database');
      const db = getDatabase();
      
      casino.getOrCreateUser(user.id, user.username);
      db.prepare(`UPDATE users SET balance = ?, last_updated = datetime('now') WHERE user_id = ?`).run(amount, user.id);
      
      await interaction.reply({ 
        content: `✅ Balance van ${user.username} gezet naar ${amount} punten.`, 
        flags: 64 
      });
      
      // Stuur DM aan de gebruiker
      try {
        await user.send(`⚙️ Je balance is ingesteld op ${amount} punten.`);
      } catch (err) {
        console.log(`Kon DM niet verzenden naar ${user.username}`);
      }
      
      await sendLog(client, logChannelId, `⚙️ Admin ${interaction.user.username} heeft balance van ${user.username} gezet naar ${amount}`);
      
      return true;
    }
    
    // /admin quiz start
    if (subCommandGroup === 'quiz' && subCommand === 'start') {
      await interaction.deferReply({ flags: 64 });
      
      try {
        // Check if there's already an active quiz
        const activeQuiz = quiz.getActiveQuiz(config.QUIZ_CHANNEL_ID);
        if (activeQuiz) {
          const quizType = activeQuiz.is_test_quiz ? 'test quiz' : 'dagelijkse quiz';
          await interaction.editReply({ 
            content: `⚠️ Er is al een ${quizType} actief! Sluit deze eerst af voordat je een nieuwe start.` 
          });
          return true;
        }

        // Start a regular daily quiz (no timeout)
        await quiz.startDailyQuiz(client, config.QUIZ_CHANNEL_ID, null);
        
        await interaction.editReply({ 
          content: `✅ Dagelijkse quiz handmatig gestart! De quiz zal normaal om 17:00 eindigen.` 
        });
      } catch (error) {
        console.error('Fout bij handmatig starten dagelijkse quiz:', error);
        await interaction.editReply({ 
          content: '❌ Er is een fout opgetreden bij het starten van de dagelijkse quiz.' 
        });
      }
      return true;
    }
    
    // /admin quiz test
    if (subCommandGroup === 'quiz' && subCommand === 'test') {
      await interaction.deferReply({ flags: 64 });
      
      try {
        // Check if there's already an active quiz (daily or test)
        const activeQuiz = quiz.getActiveQuiz(config.QUIZ_CHANNEL_ID);
        if (activeQuiz) {
          const quizType = activeQuiz.is_test_quiz ? 'test quiz' : 'dagelijkse quiz';
          await interaction.editReply({ 
            content: `⚠️ Er is al een ${quizType} actief! Een test quiz zou deze overschrijven.\n\n` +
                     `Wil je de huidige quiz eerst beëindigen? Gebruik dan eerst een command om de huidige quiz te stoppen.` 
          });
          return true;
        }

        const tijd = interaction.options.getInteger('tijd') || 1;
        
        const result = await quiz.startDailyQuiz(client, config.QUIZ_CHANNEL_ID, tijd);
        const usedMinutes = result && typeof result.timeoutMinutesUsed !== 'undefined' && result.timeoutMinutesUsed !== null ? result.timeoutMinutesUsed : tijd;
        
        await interaction.editReply({ 
          content: `✅ Test quiz gestart! De quiz eindigt automatisch na ${usedMinutes} ${usedMinutes === 1 ? 'minuut' : 'minuten'}.` 
        });
      } catch (error) {
        console.error('Fout bij starten test quiz:', error);
        await interaction.editReply({ 
          content: '❌ Er is een fout opgetreden bij het starten van de test quiz.' 
        });
      }
      return true;
    }
    
    // /admin quiz reset
    if (subCommandGroup === 'quiz' && subCommand === 'reset') {
      await interaction.deferReply({ flags: 64 });

      try {
        const resetType = interaction.options.getString('type');

        if (resetType === 'database') {
          // Remove all quiz questions
          const deleted = quiz.deleteAllQuestions();
          await interaction.editReply({ content: `✅ Alle quiz vragen verwijderd (${deleted} rijen).` });
        } else if (resetType === 'used') {
          // Reset only used questions
          const resetCount = quiz.resetUsedQuestions();
          await interaction.editReply({ content: `✅ Gebruikte vragen gereset (${resetCount} rijen).` });
        } else {
          await interaction.editReply({ content: '❌ Onbekende reset type.' });
        }
      } catch (error) {
        console.error('Fout bij uitvoeren resetquiz:', error);
        await interaction.editReply({ content: '❌ Er is een fout opgetreden bij het uitvoeren van de reset.' });
      }
      return true;
    }
    
    // /admin reset
    if (subCommand === 'reset' && !subCommandGroup) {
      await interaction.deferReply({ flags: 64 });
      
      const result = casino.performMonthlyReset({ force: true });
      
      if (!result.success) {
        await interaction.editReply({ content: `❌ Reset mislukt: ${result.message}` });
        return true;
      }
      
      let message = `✅ Maandelijkse reset uitgevoerd!\n`;
      message += `📊 ${result.totalUsersReset} users gereset\n\n`;
      message += `🏆 **Top 3 met startbonus:**\n`;
      
      result.topUsers.forEach(user => {
        const medal = user.position === 1 ? '🥇' : user.position === 2 ? '🥈' : '🥉';
        message += `${medal} ${user.username}: ${user.final_balance} → ${user.bonus} bonus\n`;
      });
      
      await interaction.editReply({ content: message });
      
      // Log
      await sendLog(client, logChannelId, `🔄 Maandelijkse reset uitgevoerd door ${interaction.user.username}. ${result.totalUsersReset} users gereset.`);
      
      return true;
    }
    
    return true;
  }

  // /double
  if (commandName === 'double') {
    const userId = interaction.user.id;
    const username = interaction.user.username;

    // Check of user al een actief spel heeft
    for (const [, game] of activeDoNGames) {
      if (game.userId === userId) {
        await interaction.reply({ content: 'Je hebt al een actief Double or Nothing spel!', flags: 64 });
        return true;
      }
    }

    const user = casino.getOrCreateUser(userId, username);
    const balance = casino.getUserBalance(userId);

    if (balance < 25) {
      await interaction.reply({ content: 'Je hebt niet genoeg punten om te spelen! Je hebt minimaal 25 punten nodig.', flags: 64 });
      return true;
    }

    const gameId = generateDoNGameId();

    const embed = new EmbedBuilder()
      .setTitle('Double or Nothing')
      .setDescription('Kies je inzet om te beginnen.')
      .setColor(0x57F287)
      .setFooter({ text: `Saldo: ${balance} punten` });

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`don_25_${gameId}`)
        .setLabel('25 punten')
        .setStyle(ButtonStyle.Success)
        .setDisabled(balance < 25),
      new ButtonBuilder()
        .setCustomId(`don_50_${gameId}`)
        .setLabel('50 punten')
        .setStyle(ButtonStyle.Success)
        .setDisabled(balance < 50)
    );

    await interaction.reply({ embeds: [embed], components: [row] });

    activeDoNGames.set(gameId, {
      userId,
      username,
      pot: 0,
      round: 0,
      bet: 0,
      gameId,
      timeout: setTimeout(() => {
        activeDoNGames.delete(gameId);
      }, 120000)
    });

    return true;
  }

  // =====================================================
  // STATS - spelerkaart van de website als afbeelding
  // =====================================================
  if (commandName === 'stats') {
    const targetUser = interaction.options.getUser('user') || interaction.user;
    await interaction.deferReply();

    try {
      const result = playerStats.getPlayer(targetUser.id);
      if (!result) {
        await interaction.editReply(`📊 ${targetUser.username} heeft nog geen stats.`);
        return true;
      }

      const image = await renderStatsCard(result.player, result.ranks, await fetchAvatarData(targetUser));
      await interaction.editReply({ files: [new AttachmentBuilder(image, { name: 'stats.png' })] });
    } catch (error) {
      console.error('[STATS] /stats mislukt:', error);
      await interaction.editReply('❌ Kon de stats niet laden.');
    }
    return true;
  }

  return false;
}
// =====================================================

/**
 * Speel een ronde Double or Nothing
 */
async function playDoNRound(interaction, game, gameId, client, config) {
  // Toon suspense animatie
  const spinEmbed = new EmbedBuilder()
    .setTitle('Double or Nothing')
    .setDescription(`Ronde ${game.round} van ${DON_MAX_ROUNDS}\n\nDe munt wordt opgegooid...`)
    .setColor(0x5865F2)
    .addFields({ name: 'Huidige Pot', value: `${game.pot} punten`, inline: true });

  await interaction.editReply({ embeds: [spinEmbed], components: [] });

  // Wacht 3 seconden voor spanning
  await new Promise(resolve => setTimeout(resolve, 3000));

  // Bepaal uitkomst
  const won = Math.random() < DON_WIN_CHANCE;

  if (won) {
    game.pot *= 2;
    syncStake('don', gameId, game);

    if (game.round >= DON_MAX_ROUNDS) {
      // Maximale rondes bereikt, automatisch uitbetalen
      casino.addBalance(game.userId, game.username, game.pot, 'Double or Nothing');
      const newBalance = casino.getUserBalance(game.userId);
      cleanupDoNGame(gameId);

      const embed = new EmbedBuilder()
        .setTitle('Double or Nothing')
        .setDescription(`Ronde ${game.round} van ${DON_MAX_ROUNDS}\n\nGewonnen! Maximale rondes bereikt, je pot wordt automatisch uitbetaald.`)
        .setColor(0x57F287)
        .addFields({ name: 'Uitbetaling', value: `${game.pot} punten`, inline: true })
        .setFooter({ text: `Nieuw saldo: ${newBalance} punten` });

      await interaction.editReply({ embeds: [embed], components: [] });

      // Jackpot @here ping
      try {
        await interaction.channel.send({ content: `@here **JACKPOT!** ${game.username} heeft ${game.pot} punten gewonnen bij Double or Nothing!`, allowedMentions: { parse: ['everyone'] } });
      } catch (error) {
        console.error('Fout bij sturen jackpot ping:', error);
      }

      // Log
      await sendLog(client, config.LOG_CHANNEL_ID, `Double or Nothing: ${game.username} wint ${game.pot} punten (${game.round} rondes, inzet: ${game.bet})`);
    } else {
      // Toon winst met keuze
      const embed = new EmbedBuilder()
        .setTitle('Double or Nothing')
        .setDescription(`Ronde ${game.round} van ${DON_MAX_ROUNDS}\n\nGewonnen!`)
        .setColor(0x57F287)
        .addFields(
          { name: 'Huidige Pot', value: `${game.pot} punten`, inline: true },
          { name: 'Potentiele Winst', value: `${game.pot * 2} punten`, inline: true }
        );

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`don_double_${gameId}`)
          .setLabel('Verdubbelen')
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(`don_stop_${gameId}`)
          .setLabel('Stoppen en Uitbetalen')
          .setStyle(ButtonStyle.Secondary)
      );

      await interaction.editReply({ embeds: [embed], components: [row] });
    }
  } else {
    // Verloren
    const lostPot = game.pot;
    cleanupDoNGame(gameId);
    const newBalance = casino.getUserBalance(game.userId);

    const embed = new EmbedBuilder()
      .setTitle('Double or Nothing')
      .setDescription(`Ronde ${game.round} van ${DON_MAX_ROUNDS}\n\nVerloren! Je pot van ${lostPot} punten is weg.`)
      .setColor(0xED4245)
      .setFooter({ text: `Saldo: ${newBalance} punten` });

    await interaction.editReply({ embeds: [embed], components: [] });
  }
}

/**
 * Handle Double or Nothing button interactions
 */
async function handleDoubleOrNothingButton(interaction, client, config) {
  const customId = interaction.customId;
  if (!customId.startsWith('don_')) return false;

  // Parse: don_{action}_{gameId}
  const withoutPrefix = customId.substring(4); // Remove 'don_'
  const separatorIndex = withoutPrefix.indexOf('_');
  if (separatorIndex === -1) return false;

  const action = withoutPrefix.substring(0, separatorIndex);
  const gameId = withoutPrefix.substring(separatorIndex + 1);

  const game = activeDoNGames.get(gameId);

  if (!game) {
    await interaction.reply({ content: 'Dit spel is verlopen!', flags: 64 });
    return true;
  }

  // Alleen de speler die het spel startte mag klikken
  if (interaction.user.id !== game.userId) {
    await interaction.reply({ content: 'Dit is niet jouw spel!', flags: 64 });
    return true;
  }

  // Reset inactiviteit timeout
  resetDoNTimeout(gameId);

  // Inzet kiezen (25 of 50)
  if (action === '25' || action === '50') {
    const betAmount = parseInt(action);
    const balance = casino.getUserBalance(game.userId);

    if (balance < betAmount) {
      await interaction.reply({ content: `Je hebt niet genoeg punten! Saldo: ${balance}`, flags: 64 });
      return true;
    }

    // Trek inzet af van saldo
    casino.subtractBalance(game.userId, betAmount);
    game.pot = betAmount;
    game.bet = betAmount;
    game.round = 1;
    syncStake('don', gameId, game);

    await interaction.deferUpdate();
    await playDoNRound(interaction, game, gameId, client, config);
    return true;
  }

  // Verdubbelen
  if (action === 'double') {
    game.round += 1;

    await interaction.deferUpdate();
    await playDoNRound(interaction, game, gameId, client, config);
    return true;
  }

  // Stoppen en uitbetalen
  if (action === 'stop') {
    casino.addBalance(game.userId, game.username, game.pot, 'Double or Nothing');
    const newBalance = casino.getUserBalance(game.userId);
    cleanupDoNGame(gameId);

    await interaction.deferUpdate();

    const embed = new EmbedBuilder()
      .setTitle('Double or Nothing')
      .setDescription(`Uitbetaald na ${game.round} ${game.round === 1 ? 'ronde' : 'rondes'}.`)
      .setColor(0xF0B232)
      .addFields({ name: 'Uitbetaling', value: `${game.pot} punten`, inline: true })
      .setFooter({ text: `Nieuw saldo: ${newBalance} punten` });

    await interaction.editReply({ embeds: [embed], components: [] });

    // Log
    await sendLog(client, config.LOG_CHANNEL_ID, `Double or Nothing: ${game.username} casht uit voor ${game.pot} punten (${game.round} rondes, inzet: ${game.bet})`);
    return true;
  }

  return false;
}

/**
 * Handle bet button interactions
 */
async function handleBetButton(interaction, client, config) {
  const customId = interaction.customId;
  
  // Check of het een bet button is
  if (!customId.startsWith('bet_')) return false;
  
  const parts = customId.split('_');
  if (parts.length !== 3) return false;
  
  const betId = parseInt(parts[1]);
  const choice = parts[2]; // JA of NEE
  
  // Haal bet op
  const bet = casino.getBetWithEntries(betId);
  if (!bet) {
    await interaction.reply({ content: '❌ Deze weddenschap bestaat niet meer!', flags: 64 });
    return true;
  }
  
  if (bet.status !== 'open') {
    await interaction.reply({ content: '❌ Deze weddenschap is al gesloten!', flags: 64 });
    return true;
  }
  
  // Probeer bet te plaatsen
  const result = casino.placeBet(betId, interaction.user.id, interaction.user.username, choice);
  
  if (!result.success) {
    await interaction.reply({ content: `❌ ${result.error}`, flags: 64 });
    return true;
  }
  
  const newBalance = casino.getUserBalance(interaction.user.id);
  await interaction.reply({ 
    content: `✅ Je hebt **${casino.BET_AMOUNT} punten** ingezet op **${choice}**!\n💰 Nieuw saldo: ${newBalance} punten`, 
    flags: 64 
  });
  
  // Update de embed met nieuwe data
  try {
    const { embed } = casino.buildBetEmbed({ id: betId, question: bet.question });
    const buttons = casino.buildBetButtons(betId);
    await interaction.message.edit({ embeds: [embed], components: [buttons] });
  } catch (error) {
    console.error('Fout bij updaten bet embed:', error);
  }
  
  return true;
}

// =====================================================
// APPROVAL BUTTON HANDLER
// =====================================================
async function handleApprovalButton(interaction, client, config) {
  const customId = interaction.customId;
  
  if (!customId.startsWith('approval_')) return false;
  
  // Alleen de super admin mag deze buttons gebruiken
  if (interaction.user.id !== SUPER_ADMIN_ID) {
    await interaction.reply({ 
      content: '❌ Alleen de super admin mag admin commando\'s goedkeuren of afwijzen!', 
      flags: 64 
    });
    return true;
  }
  
  const [, action, approvalId] = customId.split('_');
  const approval = pendingApprovals.get(approvalId);
  
  if (!approval) {
    await interaction.update({ 
      content: '⏱️ Deze approval request is verlopen of al verwerkt.',
      embeds: [],
      components: [] 
    });
    return true;
  }
  
  if (action === 'deny') {
    pendingApprovals.delete(approvalId);
    
    await interaction.update({ 
      content: `❌ Commando afgewezen door <@${SUPER_ADMIN_ID}>`,
      embeds: [],
      components: [] 
    });
    
    // Notify requester
    try {
      const requester = await client.users.fetch(approval.requesterId);
      await requester.send(`❌ Je admin commando is afgewezen door <@${SUPER_ADMIN_ID}>`);
    } catch (err) {
      console.log('Kon DM niet sturen naar requester');
    }
    
    return true;
  }
  
  if (action === 'accept') {
    await interaction.update({ 
      content: `✅ Commando goedgekeurd door <@${SUPER_ADMIN_ID}> - wordt uitgevoerd...`,
      embeds: [],
      components: [] 
    });
    
    const casinoChannelId = config.CASINO_CHANNEL_ID;
    const logChannelId = config.LOG_CHANNEL_ID;
    const winnersChannelId = '1414596895191334925';
    
    const { subCommandGroup, subCommand, options } = approval;
    
    try {
      // Execute the approved command
      if (subCommandGroup === 'bet' && subCommand === 'create') {
        const betId = casino.createBet(options.vraag, approval.requesterId);
        
        try {
          const casinoChannel = await client.channels.fetch(casinoChannelId);
          if (casinoChannel) {
            const bet = { id: betId, question: options.vraag };
            const { embed } = casino.buildBetEmbed(bet);
            const buttons = casino.buildBetButtons(betId);
            const message = await casinoChannel.send({ embeds: [embed], components: [buttons] });
            casino.updateBetMessageId(betId, message.id);
          }
        } catch (error) {
          console.error('Fout bij sturen bet naar casino kanaal:', error);
        }
        
        await interaction.followUp({ 
          content: `✅ Weddenschap #${betId} aangemaakt: "${options.vraag}"` 
        });
        
        await sendLog(client, logChannelId, `📝 Nieuwe weddenschap #${betId} aangemaakt door ${approval.requesterName} (goedgekeurd door super admin): "${options.vraag}"`);
        
      } else if (subCommandGroup === 'bet' && subCommand === 'resolve') {
        const result = casino.resolveBet(options.betId, options.uitslag);
        
        if (!result.success) {
          await interaction.followUp({ content: `❌ ${result.error}` });
        } else {
          const embed = casino.buildResolveEmbed(result);
          const closedEmbed = casino.buildClosedBetEmbed(result);
          
          await interaction.followUp({ embeds: [embed] });
          
          try {
            const casinoChannel = await client.channels.fetch(casinoChannelId);
            if (casinoChannel && result.bet.message_id) {
              const betMessage = await casinoChannel.messages.fetch(result.bet.message_id).catch(() => null);
              if (betMessage) {
                await betMessage.edit({ embeds: [closedEmbed], components: [] });
              }
            }
          } catch (error) {
            console.error('Fout bij updaten bet embed:', error);
          }
          
          try {
            const winnersChannel = await client.channels.fetch(winnersChannelId);
            if (winnersChannel) {
              await winnersChannel.send({ embeds: [embed] });
            }
          } catch (error) {
            console.error('Fout bij sturen naar winnaars kanaal:', error);
          }
          
          await updateCasinoEmbed(client, casinoChannelId);
          await sendLog(client, logChannelId, `🎲 Weddenschap #${options.betId} resolved door ${approval.requesterName} (goedgekeurd door super admin) met uitslag: ${options.uitslag}`);
        }
        
      } else if (subCommandGroup === 'bet' && subCommand === 'delete') {
        const db = getDatabase();
        const bet = casino.getBetWithEntries(options.betId);
        
        if (!bet) {
          await interaction.followUp({ content: '❌ Weddenschap niet gevonden!' });
        } else if (bet.status !== 'open') {
          await interaction.followUp({ content: '❌ Deze weddenschap is al gesloten!' });
        } else {
          bet.entries.forEach(entry => {
            casino.addBalance(entry.user_id, entry.username, entry.amount, `Terugbetaling verwijderde bet #${options.betId}`);
          });
          
          db.prepare('DELETE FROM bets WHERE id = ?').run(options.betId);
          
          await interaction.followUp({ content: `✅ Weddenschap #${options.betId} verwijderd. ${bet.entries.length} inzetten terugbetaald.` });
          await updateCasinoEmbed(client, casinoChannelId);
        }
        
      } else if (subCommandGroup === 'keys') {
        const message = await runKeysAdmin(client, config, subCommand, options, `${approval.requesterName} (goedgekeurd door super admin)`);
        await interaction.followUp({ content: message });

      } else if (subCommandGroup === 'balance' && subCommand === 'add') {
        const newBalance = casino.addBalance(options.user.id, options.user.username, options.amount, 'Admin add');
        
        await interaction.followUp({ 
          content: `✅ ${options.amount} punten toegevoegd aan ${options.user.username}. Nieuw saldo: ${newBalance}` 
        });
        
        try {
          await options.user.send(`💰 Je hebt ${options.amount} punten ontvangen van een admin! Nieuw saldo: ${newBalance}`);
        } catch (err) {
          console.log(`Kon DM niet verzenden naar ${options.user.username}`);
        }
        
        await sendLog(client, logChannelId, `💰 Admin ${approval.requesterName} (goedgekeurd door super admin) heeft ${options.amount} punten toegevoegd aan ${options.user.username}`);
        
      } else if (subCommandGroup === 'balance' && subCommand === 'remove') {
        const newBalance = casino.subtractBalance(options.user.id, options.amount);
        
        await interaction.followUp({ 
          content: `✅ ${options.amount} punten verwijderd van ${options.user.username}. Nieuw saldo: ${newBalance}` 
        });
        
        try {
          await options.user.send(`💸 ${options.amount} punten zijn van je account verwijderd. Nieuw saldo: ${newBalance}`);
        } catch (err) {
          console.log(`Kon DM niet verzenden naar ${options.user.username}`);
        }
        
        await sendLog(client, logChannelId, `💸 Admin ${approval.requesterName} (goedgekeurd door super admin) heeft ${options.amount} punten verwijderd van ${options.user.username}`);
        
      } else if (subCommandGroup === 'balance' && subCommand === 'set') {
        const db = getDatabase();
        casino.getOrCreateUser(options.user.id, options.user.username);
        db.prepare(`UPDATE users SET balance = ?, last_updated = datetime('now') WHERE user_id = ?`).run(options.amount, options.user.id);
        
        await interaction.followUp({ 
          content: `✅ Balance van ${options.user.username} gezet naar ${options.amount} punten.` 
        });
        
        try {
          await options.user.send(`⚙️ Je balance is ingesteld op ${options.amount} punten.`);
        } catch (err) {
          console.log(`Kon DM niet verzenden naar ${options.user.username}`);
        }
        
        await sendLog(client, logChannelId, `⚙️ Admin ${approval.requesterName} (goedgekeurd door super admin) heeft balance van ${options.user.username} gezet naar ${options.amount}`);
        
      } else if (subCommandGroup === 'quiz' && subCommand === 'start') {
        const activeQuiz = quiz.getActiveQuiz(config.QUIZ_CHANNEL_ID);
        if (activeQuiz) {
          const quizType = activeQuiz.is_test_quiz ? 'test quiz' : 'dagelijkse quiz';
          await interaction.followUp({ 
            content: `⚠️ Er is al een ${quizType} actief!` 
          });
        } else {
          await quiz.startDailyQuiz(client, config.QUIZ_CHANNEL_ID, null);
          await interaction.followUp({ 
            content: `✅ Dagelijkse quiz handmatig gestart door ${approval.requesterName} (goedgekeurd door super admin)!` 
          });
        }
        
      } else if (subCommandGroup === 'quiz' && subCommand === 'test') {
        const activeQuiz = quiz.getActiveQuiz(config.QUIZ_CHANNEL_ID);
        if (activeQuiz) {
          const quizType = activeQuiz.is_test_quiz ? 'test quiz' : 'dagelijkse quiz';
          await interaction.followUp({ 
            content: `⚠️ Er is al een ${quizType} actief!` 
          });
        } else {
          const tijd = options.tijd || 1;
          const result = await quiz.startDailyQuiz(client, config.QUIZ_CHANNEL_ID, tijd);
          const usedMinutes = result && typeof result.timeoutMinutesUsed !== 'undefined' ? result.timeoutMinutesUsed : tijd;
          await interaction.followUp({ 
            content: `✅ Test quiz gestart door ${approval.requesterName} (goedgekeurd door super admin)! Eindigt na ${usedMinutes} ${usedMinutes === 1 ? 'minuut' : 'minuten'}.` 
          });
        }
        
      } else if (subCommandGroup === 'quiz' && subCommand === 'reset') {
        if (options.resetType === 'database') {
          const deleted = quiz.deleteAllQuestions();
          await interaction.followUp({ content: `✅ Alle quiz vragen verwijderd (${deleted} rijen).` });
        } else if (options.resetType === 'used') {
          const resetCount = quiz.resetUsedQuestions();
          await interaction.followUp({ content: `✅ Gebruikte vragen gereset (${resetCount} rijen).` });
        }
        
      } else if (subCommand === 'reset' && !subCommandGroup) {
        const result = casino.performMonthlyReset({ force: true });
        
        if (!result.success) {
          await interaction.followUp({ content: `❌ Reset mislukt: ${result.message}` });
        } else {
          let message = `✅ Maandelijkse reset uitgevoerd door ${approval.requesterName} (goedgekeurd door super admin)!\n`;
          message += `📊 ${result.totalUsersReset} users gereset\n\n`;
          message += `🏆 **Top 3 met startbonus:**\n`;
          
          result.topUsers.forEach(user => {
            const medal = user.position === 1 ? '🥇' : user.position === 2 ? '🥈' : '🥉';
            message += `${medal} ${user.username}: ${user.final_balance} → ${user.bonus} bonus\n`;
          });
          
          await interaction.followUp({ content: message });
          await sendLog(client, logChannelId, `🔄 Maandelijkse reset uitgevoerd door ${approval.requesterName} (goedgekeurd door super admin))`);
        }
      }
      
      // Notify requester of success
      try {
        const requester = await client.users.fetch(approval.requesterId);
        await requester.send(`✅ Je admin commando is goedgekeurd door <@${SUPER_ADMIN_ID}> en uitgevoerd!`);
      } catch (err) {
        console.log('Kon DM niet sturen naar requester');
      }
      
    } catch (error) {
      console.error('Fout bij uitvoeren goedgekeurd commando:', error);
      await interaction.followUp({ content: `❌ Er is een fout opgetreden: ${error.message}` });
    }
    
    pendingApprovals.delete(approvalId);
    return true;
  }
  
  return false;
}

module.exports = {
  casinoCommands,
  handleCasinoCommands,
  handleBetButton,
  handleDoubleOrNothingButton,
  handleApprovalButton,
  updateCasinoEmbed,
  handleAdminWebAction,
  sendLog
};
