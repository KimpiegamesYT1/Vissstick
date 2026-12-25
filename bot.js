// installeer eerst met: npm install discord.js node-fetch better-sqlite3
const { Client, GatewayIntentBits, Partials, Options, ActivityType, EmbedBuilder } = require("discord.js");
const config = require('./config.json');
const cron = require('node-cron');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { initDatabase } = require('./database');
const quiz = require('./modules/quiz.js');
const hok = require('./modules/hok.js');
const rooster = require('./modules/rooster.js');
const casino = require('./modules/casino.js');
const mathChallenge = require('./modules/mathChallenge.js');
const { handleCountingMessage } = require('./modules/tellen.js');
const { allCommands, handleCommands } = require('./commands');
const { handleChatResponse } = require('./modules/chatResponses.js');
const { createHokPublicApiHandler } = require('./api/hokPublicApi');
const { updateCasinoEmbed, sendLog, handleBetButton, handleBetApprovalButton, attachBetEvents, handleDoubleOrNothingButton, handleApprovalButton, handleAdminWebAction } = require('./commands/casinoCommands.js');
const adminPanel = require('./modules/adminPanel.js');
const { handleConnectFourButton } = require('./commands/connectFourCommands.js');
const { handleHangmanButton } = require('./commands/hangmanCommands.js');
const rocketGame = require('./modules/rocketGame.js');
const dailySpin = require('./modules/dailySpin.js');
const nieuwjaar = require('./modules/nieuwjaar.js');
const { createCasinoWebHandler } = require('./api/casinoWeb');
const { attachDisasters } = require('./modules/disasters/server');
const disastersInstellingen = require('./modules/disasters/instellingen');
const { BalansDienst } = require('./modules/disasters/balans-dienst');
const metrics = require('./modules/metrics.js');

// Config wordt nu geïmporteerd uit config.json
const { TOKEN, CHANNEL_ID, QUIZ_CHANNEL_ID, SCOREBOARD_CHANNEL_ID, API_URL, ROLE_ID, CASINO_CHANNEL_ID, LOG_CHANNEL_ID, CHATBOT_CHANNEL_ID, STARBOARD_CHANNEL_ID, GROQ_API_KEY, COUNTING_CHANNEL_ID: RAW_COUNTING_CHANNEL_ID } = config;
const DEFAULT_MATH_CHALLENGE_CHANNEL_ID = '1414596895191334928';
const MATH_CHALLENGE_CHANNEL_ID = config.MATH_CHALLENGE_CHANNEL_ID || DEFAULT_MATH_CHALLENGE_CHANNEL_ID;
const DEFAULT_COUNTING_CHANNEL_ID = '1501912049460969565';
const COUNTING_CHANNEL_ID = RAW_COUNTING_CHANNEL_ID || DEFAULT_COUNTING_CHANNEL_ID;
const MATH_CHALLENGE_REWARD_POINTS = Number.isFinite(Number(config.MATH_CHALLENGE_REWARD_POINTS))
  ? Number(config.MATH_CHALLENGE_REWARD_POINTS)
  : mathChallenge.DEFAULT_REWARD_POINTS;
const PUBLIC_API_ENABLED = config.PUBLIC_API_ENABLED !== false;
const PUBLIC_API_PORT = Number.isFinite(Number(config.PUBLIC_API_PORT))
  ? Number(config.PUBLIC_API_PORT)
  : 3000;
const PUBLIC_API_CACHE_SECONDS = Number.isFinite(Number(config.PUBLIC_API_CACHE_SECONDS))
  ? Number(config.PUBLIC_API_CACHE_SECONDS)
  : 30;
const PUBLIC_API_RATE_LIMIT_WINDOW_MS = Number.isFinite(Number(config.PUBLIC_API_RATE_LIMIT_WINDOW_MS))
  ? Number(config.PUBLIC_API_RATE_LIMIT_WINDOW_MS)
  : 60 * 1000;
const PUBLIC_API_RATE_LIMIT_MAX_REQUESTS = Number.isFinite(Number(config.PUBLIC_API_RATE_LIMIT_MAX_REQUESTS))
  ? Number(config.PUBLIC_API_RATE_LIMIT_MAX_REQUESTS)
  : 60;
const PUBLIC_API_CORS_ORIGIN = config.PUBLIC_API_CORS_ORIGIN || '*';

function logMath(message) {
  console.log(`[MATH] ${message}`);
}

function logMathError(message, error) {
  console.error(`[MATH] ${message}`, error);
}

function ensureLogDirectory() {
  const logDir = path.join(__dirname, 'logs');
  if (!fs.existsSync(logDir)) {
    fs.mkdirSync(logDir, { recursive: true });
  }
  return logDir;
}

function getDailyLogFilePath() {
  const now = new Date();
  const date = now.toISOString().slice(0, 10);
  const logDir = ensureLogDirectory();
  return path.join(logDir, `bot-${date}.log`);
}

function setupFileLogging() {
  const originalLog = console.log.bind(console);
  const originalError = console.error.bind(console);
  const originalWarn = console.warn.bind(console);

  const writeLine = (level, args) => {
    const timestamp = new Date().toISOString();
    const message = args
      .map((value) => {
        if (value instanceof Error) return value.stack || value.message;
        if (typeof value === 'object') {
          try {
            return JSON.stringify(value);
          } catch (err) {
            return String(value);
          }
        }
        return String(value);
      })
      .join(' ');

    const line = `[${timestamp}] [${level}] ${message}\n`;
    try {
      fs.appendFileSync(getDailyLogFilePath(), line, 'utf8');
    } catch (err) {
      originalError('Kon niet schrijven naar logbestand:', err);
    }
  };

  console.log = (...args) => {
    writeLine('INFO', args);
    originalLog(...args);
  };

  console.warn = (...args) => {
    writeLine('WARN', args);
    originalWarn(...args);
  };

  console.error = (...args) => {
    writeLine('ERROR', args);
    originalError(...args);
  };
}

setupFileLogging();
// Telt fouten/waarschuwingen voor monitoring (na setupFileLogging, zodat het logbestand blijft werken)
metrics.instrumentConsole();
// White-box monitoring endpoint voor Zabbix (alleen 127.0.0.1, zie modules/metrics.js)
metrics.startMetricsServer(config);

// Load active quizzes on bot startup
async function loadActiveQuizzes() {
  try {
    const activeQuizzes = quiz.loadActiveQuizzes();
    
    if (activeQuizzes.length === 0) {
      console.log('Geen actieve quizzes bij opstarten');
      return;
    }
    
    console.log(`${activeQuizzes.length} actieve quiz(zes) gevonden in database`);
    
    for (const quizInfo of activeQuizzes) {
      try {
        const channel = await client.channels.fetch(quizInfo.channel_id);
        if (channel) {
          const message = await channel.messages.fetch(quizInfo.message_id);
          if (message) {
            activeQuizMessages.set(quizInfo.message_id, message);
            console.log(`✓ Herladen actieve quiz in kanaal ${quizInfo.channel_id}`);
          }
        }
      } catch (error) {
        console.error(`Kon quiz niet herladen voor kanaal ${quizInfo.channel_id}:`, error);
        // Quiz wordt automatisch uit database gehaald bij volgende cleanup
      }
    }
  } catch (error) {
    console.error('Fout bij laden actieve quizzes:', error);
  }
}

// Discord client
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildVoiceStates,
  ],
  partials: [Partials.Message, Partials.Channel, Partials.Reaction],
  // Berichten ouder dan 6 uur niet in het geheugen houden (standaard blijven er 200 per kanaal staan). Reacties op oude
  // berichten (starboard, 🔔) blijven werken: die komen als partial binnen en worden dan opgehaald, net als na een
  // herstart. Leden en gebruikers blijven wel staan: zonder gebruiker in de cache valt een weggehaalde ster weg.
  sweepers: { ...Options.DefaultSweeperSettings, messages: { interval: 3600, lifetime: 6 * 3600 } },
});
metrics.attachDiscordClient(client);

// Global error handler
client.on('error', (error) => {
  console.error('Discord client error:', error);
});

process.on('unhandledRejection', (reason, promise) => {
  metrics.recordUnhandledRejection();
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

// Bij een update/herstart: eerst alle open pagina's laten weten dat de bot herstart (popup),
// dan pas afsluiten. Zonder korte pauze zou het proces stoppen voordat de melding verstuurd is.
let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  closePublicApiServer();
  setTimeout(() => process.exit(0), 600);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

let activeQuizMessages = new Map(); // Store active quiz message references
let hokState = null; // State voor hok monitoring
const chatbotChannelQueues = new Map(); // Voorkom overlappende chatbot requests per kanaal
let publicApiServer = null;
let casinoWebHandler = null;
let disastersServer = null;   // WebSocket van Disasters op /disasters/ws

// Aankopen in de web shop ook in het Discord logkanaal melden
casino.shopEvents.on('skin', ({ userId, username, name, price }) => {
  sendLog(client, LOG_CHANNEL_ID, `<@${userId}> (${username}) heeft de skin ${name} gekocht voor ${price} punten!`);
});

// Acties uit het beheerpaneel (/admin op de website): logkanaal + DM's, zelfde als de /admin commando's
adminPanel.events.on('action', entry => {
  handleAdminWebAction(client, config, entry).catch(error => console.error('[ADMIN] Discord-melding mislukt:', error));
});

casino.shopEvents.on('purchase', ({ userId, username, name, remainingStock, maxStock }) => {
  sendLog(client, LOG_CHANNEL_ID, `<@${userId}> (${username}) heeft een ${name} gekocht! Voorraad over: ${remainingStock}/${maxStock}`);
});

function startPublicApiServer() {
  if (!PUBLIC_API_ENABLED) {
    console.log('[PUBLIC_API] Uitgeschakeld via config (PUBLIC_API_ENABLED=false)');
    return;
  }

  const hokStatusHandler = createHokPublicApiHandler(hok, {
    corsOrigin: PUBLIC_API_CORS_ORIGIN,
    cacheSeconds: PUBLIC_API_CACHE_SECONDS,
    rateLimitWindowMs: PUBLIC_API_RATE_LIMIT_WINDOW_MS,
    rateLimitMaxRequests: PUBLIC_API_RATE_LIMIT_MAX_REQUESTS,
  });

  casinoWebHandler = createCasinoWebHandler();
  metrics.setCasinoStatsProvider(casinoWebHandler.getMonitoringStats);

  publicApiServer = http.createServer((req, res) => {
    metrics.trackHttpRequest(req, res);
    let requestUrl;
    try {
      requestUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    } catch (error) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'bad_request' }));
      return;
    }

    if (requestUrl.pathname === '/api/public/hok/status') {
      hokStatusHandler(req, res);
      return;
    }

    if (casinoWebHandler(req, res, requestUrl)) {
      return;
    }

    res.statusCode = 404;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'not_found' }));
  });

  // Keep request handling bounded to reduce abuse impact.
  publicApiServer.requestTimeout = 5000;
  publicApiServer.headersTimeout = 6000;
  publicApiServer.keepAliveTimeout = 5000;

  publicApiServer.listen(PUBLIC_API_PORT, () => {
    metrics.setPublicServerListening(true);
    console.log(`[PUBLIC_API] Endpoint actief op poort ${PUBLIC_API_PORT}: /api/public/hok/status`);
  });

  try {
    disastersServer = attachDisasters(publicApiServer, {
      getUser: req => casinoWebHandler.getUser(req),
      isAdmin: id => id === casino.SHOP_ADMIN_ID,
      geefPunten: (id, naam, punten) => casino.addBalance(id, naam, punten, 'Disasters overleefd'),
      isOpen: () => disastersInstellingen.isOpen(),
      balans: new BalansDienst({ db: () => require('./database').getDatabase(), log: (...a) => console.log('[DISASTERS]', ...a) }),
    });
  } catch (error) {
    console.error('[DISASTERS] Kon de WebSocket niet starten:', error);
  }

  publicApiServer.on('error', (error) => {
    metrics.setPublicServerListening(publicApiServer?.listening);
    console.error('[PUBLIC_API] Serverfout:', error);
  });
}

function closePublicApiServer() {
  if (casinoWebHandler) casinoWebHandler.announceRestart();
  if (disastersServer) { disastersServer.close(); disastersServer = null; }
  metrics.closeMetricsServer();
  if (!publicApiServer) return;
  metrics.setPublicServerListening(false);

  publicApiServer.close((error) => {
    if (error) {
      console.error('[PUBLIC_API] Fout bij afsluiten server:', error);
      return;
    }
    console.log('[PUBLIC_API] Server netjes afgesloten');
  });

  publicApiServer = null;
}

function timeToMinutes(timeText) {
  const [hours, minutes] = String(timeText || '').split(':').map((value) => Number(value));
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null;
  if (hours < 0 || hours > 24 || minutes < 0 || minutes > 59) return null;
  if (hours === 24) {
    return minutes === 0 ? 0 : null;
  }
  return (hours * 60) + minutes;
}

function minutesToTime(totalMinutes) {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

async function startPendingMathChallenge(challengeDate) {
  try {
    const challenge = mathChallenge.getChallengeByDate(challengeDate);
    if (!challenge || challenge.status !== 'pending') {
      logMath(`Geen pending challenge om te starten voor ${challengeDate}`);
      return;
    }

    const channel = await client.channels.fetch(challenge.channel_id);
    if (!channel) {
      logMathError(`Kanaal niet gevonden: ${challenge.channel_id}`);
      return;
    }

    const embed = mathChallenge.buildChallengeEmbed(challenge.question_text, challenge.reward_points);
    const challengeMessage = await channel.send({ embeds: [embed] });
    const activated = mathChallenge.activateChallenge(challengeDate, challengeMessage.id);

    if (!activated || activated.status !== 'active') {
      console.warn(`[MATH] Challenge kon niet geactiveerd worden voor ${challengeDate}`);
      return;
    }

    logMath(`Dagelijkse rekensom gestart voor ${challengeDate} (gepland: ${challenge.scheduled_for})`);
  } catch (error) {
    logMathError('Fout bij starten dagelijkse rekensom challenge:', error);
  }
}

async function ensureDailyMathChallengeScheduled() {
  if (!MATH_CHALLENGE_CHANNEL_ID) return;

  const dateKey = mathChallenge.getDateKeyAmsterdam();
  const nowTime = mathChallenge.getCurrentTimeAmsterdam();
  const nowMinutes = timeToMinutes(nowTime);
  const challenge = mathChallenge.getChallengeByDate(dateKey);

  // Na 16:00 plannen we niet meer voor vandaag.
  if (nowMinutes === null || nowMinutes >= 16 * 60) {
    logMath(`Geen planning uitgevoerd voor ${dateKey}; buiten venster (nu ${nowTime})`);
    return;
  }

  if (challenge) {
    if (challenge.status === 'pending') {
      const scheduledMinutes = timeToMinutes(challenge.scheduled_for);
      if (scheduledMinutes === null) {
        logMathError(`Ongeldige scheduled_for tijd voor challenge ${challenge.id}: ${challenge.scheduled_for}`);
        return;
      }

      // Als de bot tijdens het geplande moment offline was, start nu alsnog.
      if (scheduledMinutes <= nowMinutes) {
        logMath(`Catch-up: challenge voor ${dateKey} gepland om ${challenge.scheduled_for}, nu ${nowTime}. Start alsnog.`);
        await startPendingMathChallenge(dateKey);
        return;
      }

      logMath(`Challenge voor ${dateKey} staat gepland om ${challenge.scheduled_for}, nu ${nowTime}`);
    }
    return;
  }

  const earliestMinute = 7 * 60;
  const latestMinute = (16 * 60) - 1;
  if (earliestMinute > latestMinute) {
    return;
  }

  const randomMinute = randomInt(earliestMinute, latestMinute);
  const scheduledFor = minutesToTime(randomMinute);
  const created = mathChallenge.createPendingChallenge({
    dateKey,
    channelId: MATH_CHALLENGE_CHANNEL_ID,
    rewardPoints: MATH_CHALLENGE_REWARD_POINTS,
    scheduledFor
  });

  logMath(`Dagelijkse rekensom ingepland voor ${dateKey} om ${created.scheduled_for}`);

  const createdMinutes = timeToMinutes(created.scheduled_for);
  if (createdMinutes !== null && createdMinutes <= nowMinutes) {
    logMath(`Nieuw ingeplande challenge-tijd ligt in het verleden (${created.scheduled_for}); start alsnog direct.`);
    await startPendingMathChallenge(dateKey);
  }
}

async function processDailyMathChallengeTick() {
  if (!MATH_CHALLENGE_CHANNEL_ID) return;

  const dateKey = mathChallenge.getDateKeyAmsterdam();
  const nowTime = mathChallenge.getCurrentTimeAmsterdam();
  const nowMinutes = timeToMinutes(nowTime);
  const challenge = mathChallenge.getChallengeByDate(dateKey);

  if (!challenge || challenge.status !== 'pending') {
    return;
  }

  const scheduledMinutes = timeToMinutes(challenge.scheduled_for);
  if (scheduledMinutes === null || nowMinutes === null) {
    logMath(`Tick overgeslagen door ongeldige tijd (challenge=${challenge.scheduled_for}, now=${nowTime})`);
    return;
  }

  if (nowMinutes >= scheduledMinutes) {
    if (nowMinutes > scheduledMinutes) {
      logMath(`Tick catch-up voor ${dateKey}: gepland ${challenge.scheduled_for}, nu ${nowTime}.`);
    }
    await startPendingMathChallenge(dateKey);
    return;
  }
}

async function closeDailyMathChallengeAtSixteen() {
  if (!MATH_CHALLENGE_CHANNEL_ID) return;

  const activeChallenge = mathChallenge.getActiveChallenge(MATH_CHALLENGE_CHANNEL_ID);
  if (activeChallenge) {
    const expired = mathChallenge.expireActiveChallenge(MATH_CHALLENGE_CHANNEL_ID);
    if (expired && expired.status === 'expired') {
      try {
        const channel = await client.channels.fetch(MATH_CHALLENGE_CHANNEL_ID);
        if (channel) {
          const embed = mathChallenge.buildExpiredEmbed(expired.correct_answer);
          await channel.send({ embeds: [embed] });
        }
      } catch (error) {
        logMathError('Fout bij sturen rekensom verlopen bericht:', error);
      }

      logMath(`Dagelijkse rekensom verlopen om 16:00 voor ${expired.challenge_date}`);
    }
    return;
  }

  const dateKey = mathChallenge.getDateKeyAmsterdam();
  const todayChallenge = mathChallenge.getChallengeByDate(dateKey);
  if (todayChallenge && todayChallenge.status === 'pending') {
    mathChallenge.expireChallenge(dateKey);
    logMath(`Pending rekensom challenge gemarkeerd als verlopen voor ${dateKey}`);
  }
}

function enqueueChatbotTask(channelId, task) {
  const currentQueue = chatbotChannelQueues.get(channelId) || Promise.resolve();

  const nextTask = currentQueue
    .catch(() => {})
    .then(task);

  chatbotChannelQueues.set(channelId, nextTask);

  nextTask.finally(() => {
    if (chatbotChannelQueues.get(channelId) === nextTask) {
      chatbotChannelQueues.delete(channelId);
    }
  }).catch(() => {}); // de fout zelf gaat via nextTask naar de aanroeper

  return nextTask;
}

// Geplande taak: een fout wordt gelogd (en telt als mislukte run) in plaats van onafgevangen te blijven
async function runCronJob(name, fn) {
  try {
    await metrics.runJob(name, fn);
  } catch (error) {
    console.error(`Fout bij geplande taak ${name}:`, error);
  }
}

// Show monthly scoreboard
async function showMonthlyScoreboard(client, channelId) {
  try {
    const channel = await client.channels.fetch(channelId);
    if (!channel) {
      console.error('Quiz channel niet gevonden');
      return [];
    }

    const scores = quiz.getQuizScores();
    const monthKey = quiz.getCurrentMonthKey();

    if (!scores || scores.length === 0) {
      await channel.send('📊 Er zijn nog geen quiz scores voor deze maand!');
      return [];
    }

    // Scores zijn al gesorteerd uit database
    const sortedScores = scores.map(data => ({
      userId: data.user_id,
      username: data.username,
      correct: data.correct_count,
      total: data.total_count,
      percentage: data.total_count > 0 ? ((data.correct_count / data.total_count) * 100).toFixed(1) : 0
    }));

    // Calculate totals
    const totalCorrect = sortedScores.reduce((sum, s) => sum + s.correct, 0);

    // Create embed
    const embed = new EmbedBuilder()
      .setTitle('🏆 Maandelijks Quiz Scoreboard')
      .setColor('#FFD700')
      .setTimestamp();

    // Get month name
    const date = new Date(monthKey + '-01');
    const monthName = date.toLocaleDateString('nl-NL', { month: 'long', year: 'numeric' });

    // Add top 10 (or all if less)
    let description = `**Resultaten voor ${monthName}**\n\n`;
    const topScores = sortedScores.slice(0, 10);
    topScores.forEach((score, index) => {
      const medal = index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : `${index + 1}.`;
      description += `${medal} **${score.username}**: ${score.correct}/${score.total} correct (${score.percentage}%)\n`;
    });
    
    // Add top 3 bonus info
    description += `\n📢 **De top 3 ontvangt direct hierna een startbonus voor de nieuwe maand:**\n`;
    description += `🥇 ${casino.START_BONUSES[1]} punten | 🥈 ${casino.START_BONUSES[2]} punten | 🥉 ${casino.START_BONUSES[3]} punten`;

    embed.setDescription(description);
    embed.setFooter({ text: `${sortedScores.length} deelnemers • ${totalCorrect} goede antwoorden` });

    // Send @everyone first, then the embed (so the mention works properly)
    await channel.send({ content: '@everyone 🏆 De maandelijkse quiz resultaten zijn binnen!', embeds: [embed] });
    console.log('Maandelijks scoreboard verstuurd!');
    return sortedScores.slice(0, 3);
  } catch (error) {
    console.error('Fout bij tonen maandelijks scoreboard:', error);
    return [];
  }
}

// Reactie handler (voor hok notificaties en starboard)
client.on('messageReactionAdd', async (reaction, user) => {
  if (user.bot) return;
  
  // Hok notificaties (🔔)
  if (hokState && reaction.message.id === hokState.lastMessage?.id && reaction.emoji.name === '🔔') {
    try {
      const guild = reaction.message.guild;
      const member = await guild.members.fetch(user.id);
      const role = await guild.roles.fetch(ROLE_ID);
      
      if (role) {
        // Toggle role
        if (member.roles.cache.has(ROLE_ID)) {
          await member.roles.remove(role);
          await reaction.message.channel.send(`<@${user.id}> ontvangt niet langer notificaties!`).then(msg => {
            setTimeout(() => msg.delete().catch(() => {}), 5000);
          });
        } else {
          await member.roles.add(role);
          await reaction.message.channel.send(`<@${user.id}> ontvangt nu notificaties!`).then(msg => {
            setTimeout(() => msg.delete().catch(() => {}), 5000);
          });
        }
        // Remove user's reaction
        await reaction.users.remove(user.id);
      }
    } catch (err) {
      console.error("Fout bij toevoegen rol:", err);
    }
  }

  // Rooster notificaties (🔔) - toggle de rooster-rol
  if (reaction.emoji.name === '🔔') {
    try {
      let message = reaction.message;
      if (message.partial) message = await message.fetch();

      const roosterChannelId = rooster.getLogChannelId(config);
      const isRoosterMelding =
        message.channelId === roosterChannelId &&
        message.author?.id === client.user.id &&
        message.embeds.length > 0;

      if (isRoosterMelding) {
        const guild = message.guild;
        const member = await guild.members.fetch(user.id);
        const roleId = rooster.getRoosterRoleId(config);
        const role = await guild.roles.fetch(roleId);

        if (role) {
          if (member.roles.cache.has(roleId)) {
            await member.roles.remove(role);
            await message.channel.send(`<@${user.id}> ontvangt niet langer roostermeldingen!`).then(msg => {
              setTimeout(() => msg.delete().catch(() => {}), 5000);
            });
          } else {
            await member.roles.add(role);
            await message.channel.send(`<@${user.id}> ontvangt nu roostermeldingen!`).then(msg => {
              setTimeout(() => msg.delete().catch(() => {}), 5000);
            });
          }
          await reaction.users.remove(user.id);
        }
      }
    } catch (err) {
      console.error('Fout bij rooster rol toggle:', err);
    }
  }

  // Starboard functionaliteit (⭐)
  if (reaction.emoji.name === '⭐' && STARBOARD_CHANNEL_ID) {
    try {
      const { handleReactionChange } = require('./modules/starboard');
      await handleReactionChange(reaction, user.id, true, client, STARBOARD_CHANNEL_ID);
    } catch (error) {
      console.error('Starboard reaction add error:', error);
    }
  }
});

// Reaction removal handler
client.on('messageReactionRemove', async (reaction, user) => {
  if (user.bot) return;

  // Starboard functionaliteit (⭐ verwijderen)
  if (reaction.emoji.name === '⭐' && STARBOARD_CHANNEL_ID) {
    try {
      const { handleReactionChange } = require('./modules/starboard');
      await handleReactionChange(reaction, user.id, false, client, STARBOARD_CHANNEL_ID);
    } catch (error) {
      console.error('Starboard reaction remove error:', error);
    }
  }
});

// Message handler voor chat responses and chatbot
client.on('messageCreate', (message) => {
  handleMessage(message).catch(error => console.error('Fout bij verwerken bericht:', error));
});

async function handleMessage(message) {
  // Hok status uit het bron-kanaal van de vereniging oppikken
  if (hokState && hok.isTrustedSourceMessage(message, config)) {
    try {
      await hok.handleHokSourceMessage(message, client, config, hokState);
    } catch (error) {
      console.error('Fout bij verwerken hok bron-bericht:', error);
    }
    return;
  }

  // Handle chatbot first if in chatbot channel
  if (CHATBOT_CHANNEL_ID && GROQ_API_KEY && message.channel.id === CHATBOT_CHANNEL_ID) {
    // Ignore bot messages
    if (message.author.bot) {
      return;
    }

    await enqueueChatbotTask(message.channel.id, async () => {
      const cleanedMessage = (message.content || '').trim();
      if (!cleanedMessage) {
        return;
      }

      // Import chatbot module
      const { generateResponse } = require('./modules/chatbot');
      let typingInterval = null;

      try {
        // Send typing indicator (lasts ~10 seconds)
        await message.channel.sendTyping();

        // Keep typing indicator alive during processing
        typingInterval = setInterval(() => {
          message.channel.sendTyping().catch(() => clearInterval(typingInterval));
        }, 8000);

        // Generate AI response
        const aiResult = await metrics.runJob('chatbot', () => generateResponse(
          message.channel.id,
          cleanedMessage,
          message.author.id,
          message.author.username,
          GROQ_API_KEY
        ));

        const reply = typeof aiResult === 'string' ? aiResult : aiResult.message;
        const conversationId = typeof aiResult === 'string' ? 'onbekend' : aiResult.conversationId;
        const startedNewConversation = typeof aiResult === 'string' ? false : aiResult.startedNewConversation;
        const startedNewConversationReason = typeof aiResult === 'string'
          ? null
          : aiResult.startedNewConversationReason;
        const usedFallbackModel = typeof aiResult === 'string' ? false : Boolean(aiResult.usedFallbackModel);
        const fallbackModelName = typeof aiResult === 'string' ? null : aiResult.fallbackModelName;
        const isInvalidAiReply = typeof reply === 'string' &&
          reply.trim() === 'Ik kreeg geen geldig antwoord van de AI, probeer het nog eens.';

        if (startedNewConversation) {
          const newChatEmbed = new EmbedBuilder()
            .setDescription(
              `Nieuwe chat gestart • Chat ID: ${conversationId}` +
              (startedNewConversationReason ? `\nReden: ${startedNewConversationReason}` : '')
            )
            .setColor('#FFA500')
            .setTimestamp();

          await message.channel.send({ embeds: [newChatEmbed] }).catch(err =>
            console.error('[CHATBOT] Kon nieuwe-chat embed niet versturen:', err)
          );
        }

        const footerText = `Chat ID: ${conversationId} • Gevraagd door ${message.author.username}` +
          (usedFallbackModel && fallbackModelName ? ` • Alternatief model: ${fallbackModelName}` : '');

        // Send response as embed
        const embed = new EmbedBuilder()
          .setDescription(reply)
          .setColor(isInvalidAiReply ? '#FF0000' : '#0099ff')
          .setFooter({ 
            text: footerText,
            iconURL: message.author.displayAvatarURL() 
          })
          .setTimestamp();

        await message.reply({ embeds: [embed] }).catch(async (replyError) => {
          console.error('[CHATBOT] Kon embed reply niet versturen, fallback naar plain text:', replyError);
          await message.reply(reply);
        });

      } catch (error) {
        console.error('[CHATBOT]', error);

        // Send error embed to channel
        const errorEmbed = new EmbedBuilder()
          .setTitle('❌ Chatbot Error')
          .setDescription(
            error.message || 'Er ging iets mis met de AI. Probeer het later opnieuw.'
          )
          .setColor('#FF0000')
          .setTimestamp();

        await message.reply({ embeds: [errorEmbed] }).catch(err => 
          console.error('[CHATBOT] Kon error embed niet versturen:', err)
        );
      } finally {
        if (typingInterval) {
          clearInterval(typingInterval);
        }
      }
    });

    return; // Don't process chat responses if in chatbot channel
  }

  if (COUNTING_CHANNEL_ID) {
    const handledCounting = await handleCountingMessage(message, COUNTING_CHANNEL_ID);
    if (handledCounting) {
      return;
    }
  }

  if (MATH_CHALLENGE_CHANNEL_ID && message.channel.id === MATH_CHALLENGE_CHANNEL_ID && !message.author.bot) {
    const activeChallenge = mathChallenge.getActiveChallenge(MATH_CHALLENGE_CHANNEL_ID);
    if (activeChallenge) {
      const answerResult = mathChallenge.submitAnswer({
        challengeId: activeChallenge.id,
        userId: message.author.id,
        username: message.author.username,
        submittedAnswer: message.content
      });

      if (answerResult.success) {
        const rewardPoints = activeChallenge.reward_points || MATH_CHALLENGE_REWARD_POINTS;
        casino.addBalance(
          message.author.id,
          message.author.username,
          rewardPoints,
          'Dagelijkse rekensom challenge gewonnen'
        );

        const winnerEmbed = mathChallenge.buildWinnerEmbed({
          username: message.author.username,
          correctAnswer: activeChallenge.correct_answer,
          rewardPoints
        });

        await message.channel.send({ embeds: [winnerEmbed] });
        logMath(`Winnaar: ${message.author.username} (${message.author.id}) won ${rewardPoints} punten op ${activeChallenge.challenge_date}`);
        return;
      }
    }
  }

  // Handle regular chat responses
  await handleChatResponse(message);
}

// Replace the messageCreate handler with slash commands
client.on('interactionCreate', async (interaction) => {
  try {
    await handleInteraction(interaction);
  } catch (error) {
    // Bijvoorbeeld een verlopen interactie (Unknown interaction) of een fout in een commando
    console.error(`Fout bij interactie ${interaction.commandName || interaction.customId}:`, error);
    if (!interaction.isRepliable()) return;
    const melding = { content: '❌ Er ging iets mis. Probeer het opnieuw.', flags: 64 };
    await (interaction.replied || interaction.deferred ? interaction.followUp(melding) : interaction.reply(melding))
      .catch(err => console.error('Kon foutmelding niet sturen:', err.message));
  }
});

async function handleInteraction(interaction) {
  // Handle button interactions
  if (interaction.isButton()) {
    // Try approval buttons first
    if (interaction.customId.startsWith('approval_')) {
      await handleApprovalButton(interaction, client, config);
      return;
    }
    // Uitslag van een weddenschap goedkeuren/afwijzen
    if (interaction.customId.startsWith('betok_') || interaction.customId.startsWith('betdeny_')) {
      await handleBetApprovalButton(interaction, client, config);
      return;
    }
    // Try bet buttons
    if (interaction.customId.startsWith('bet_')) {
      await handleBetButton(interaction, client, config);
      return;
    }
    // Try Double or Nothing buttons
    if (interaction.customId.startsWith('don_')) {
      await handleDoubleOrNothingButton(interaction, client, config);
      return;
    }
    // Try Connect Four buttons
    if (interaction.customId.startsWith('c4_')) {
      await handleConnectFourButton(interaction, client, config);
      return;
    }
    // Try Hangman buttons
    if (interaction.customId.startsWith('hm_')) {
      await handleHangmanButton(interaction, client, config);
      return;
    }
    // "Meldingen uitzetten" onder de ochtend-DM van de dagelijkse spin
    if (interaction.customId === 'spinreminder_off') {
      await dailySpin.handleReminderButton(interaction);
      return;
    }
    // Then quiz buttons
    await quiz.handleQuizButton(interaction);
    return;
  }

  // Handle autocomplete interactions
  if (interaction.isAutocomplete()) {
    await handleCommands(interaction, client, config, hokState);
    return;
  }

  // Handle slash commands
  if (!interaction.isChatInputCommand()) return;

  await handleCommands(interaction, client, config, hokState);
}

// Start de bot
client.once("clientReady", async () => {
  console.log(`🤖 Bot ingelogd als ${client.user.tag}`);
  
  // Initialiseer database
  try {
    initDatabase();
    metrics.markDatabaseReady();
    console.log('✅ Database geïnitialiseerd');
    // Inzetten van spellen die door de vorige herstart zijn afgebroken teruggeven,
    // voordat de website en de casino-commando's weer nieuwe spellen kunnen starten
    const refunded = casino.refundOpenStakes();
    if (refunded.length > 0) {
      const total = refunded.reduce((sum, row) => sum + row.amount, 0);
      console.log(`💸 ${refunded.length} open inzet(ten) teruggestort na herstart (${total} punten):`);
      refunded.forEach(row => console.log(`   - ${row.username}: ${row.amount} (${row.game})`));
    }
    rocketGame.init(client, config);
    dailySpin.init(client, config);
    // Weddenschappen: Discord-berichten volgen alles wat er gebeurt (ook op de website), sluittijden elke 30 s
    attachBetEvents(client, config);
    casino.closeDueBets();
    setInterval(() => {
      try { casino.closeDueBets(); } catch (error) { console.error('[BETS] Sluiten mislukt:', error); }
    }, 30000).unref();
  } catch (error) {
    console.error('❌ Database initialisatie mislukt:', error);
    process.exit(1);
  }

  // Valideer chatbot configuratie
  if (CHATBOT_CHANNEL_ID && GROQ_API_KEY) {
    console.log('✅ Chatbot configuratie gevonden');
  } else if (CHATBOT_CHANNEL_ID || GROQ_API_KEY) {
    console.warn('⚠️ Chatbot configuratie incompleet - chatbot uitgeschakeld');
    console.warn('   Voeg zowel CHATBOT_CHANNEL_ID als GROQ_API_KEY toe aan config.json');
  }

  // Importeer nieuwe quiz vragen uit quiz-import.json (en maak bestand daarna weer leeg)
  try {
    const result = quiz.importQuestionsFromJson();
    if (result.inserted > 0 || result.skipped > 0 || result.invalid > 0) {
      console.log(
        `📝 Quiz import: ${result.inserted} toegevoegd, ${result.skipped} overgeslagen, ${result.invalid} ongeldig (quiz-import.json is geleegd)`
      );
    }
  } catch (error) {
    console.error('❌ Fout bij importeren quiz vragen uit quiz-import.json:', error);
  }
  
  // Set initial bot status
  client.user.setActivity('Hok status laden...', { type: ActivityType.Watching });

  // Monitoring: dagelijkse taken mogen hooguit ~26 uur stil zijn
  const DAILY_SILENCE_SECONDS = 26 * 60 * 60;
  ['quiz_start', 'quiz_end', 'spin_reminders', 'math_schedule', 'math_close'].forEach((name) => {
    metrics.defineJob(name, { maxSilenceSeconds: DAILY_SILENCE_SECONDS });
  });
  metrics.defineJob('math_tick');
  metrics.defineJob('monthly_reset');
  metrics.defineJob('new_year');

  // Schedule daily quiz at 7:00
  cron.schedule('0 7 * * *', () => runCronJob('quiz_start', () => {
      console.log('Daily quiz cron triggered.');
      console.log(`Daily quiz channel: ${QUIZ_CHANNEL_ID}`);
    // Check if there's already an active quiz (e.g., test quiz)
    const activeQuiz = quiz.getActiveQuiz(QUIZ_CHANNEL_ID);
    if (activeQuiz) {
      const quizType = activeQuiz.is_test_quiz ? 'test quiz' : 'dagelijkse quiz';
        console.log(`Active quiz detected: ${quizType}. Skipping daily quiz start.`);
        console.log(`Active quiz message_id=${activeQuiz.message_id}, question_id=${activeQuiz.question_id}`);
      return;
    }
      console.log('No active quiz found. Starting daily quiz now.');
    return quiz.startDailyQuiz(client, QUIZ_CHANNEL_ID);
  }), {
    timezone: "Europe/Amsterdam"
  });

  // Ochtend-DM voor de dagelijkse spin
  cron.schedule('0 8 * * *', () => runCronJob('spin_reminders', () => {
    return dailySpin.sendMorningReminders(client, config).catch(error => {
      metrics.markJobFailure('spin_reminders', error);
      console.error('Fout bij versturen spin-meldingen:', error);
    });
  }), {
    timezone: 'Europe/Amsterdam'
  });

  // Schedule quiz results at 17:00
  cron.schedule('0 17 * * *', () => runCronJob('quiz_end', () => {
    console.log('Ending daily quiz...');
    return quiz.endDailyQuiz(client, QUIZ_CHANNEL_ID);
  }), {
    timezone: "Europe/Amsterdam"
  });

  // Plan een nieuwe dagelijkse rekensom om middernacht.
  cron.schedule('0 0 * * *', () => runCronJob('math_schedule', () => ensureDailyMathChallengeScheduled()), {
    timezone: 'Europe/Amsterdam'
  });

  // Check elke minuut of het random startmoment bereikt is.
  cron.schedule('* 7-15 * * *', () => runCronJob('math_tick', () => processDailyMathChallengeTick()), {
    timezone: 'Europe/Amsterdam'
  });

  // Sluit challenge om 16:00 als niemand heeft gewonnen.
  cron.schedule('0 16 * * *', () => runCronJob('math_close', () => closeDailyMathChallengeAtSixteen()), {
    timezone: 'Europe/Amsterdam'
  });

  // Nieuwjaarswens om middernacht; het hele eerste uur elke minuut als vangnet (wordt maar één keer verstuurd)
  cron.schedule('* 0 1 1 *', () => runCronJob('new_year', () => nieuwjaar.sendNewYearWish(client, config)), {
    timezone: 'Europe/Amsterdam'
  });

  // Schedule monthly scoreboard + reset on last day of month at 18:00
  // Check daily at 18:00 if it's the last day of the month
  cron.schedule('0 18 28-31 * *', async () => {
    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    
    // Check if tomorrow is the first day of next month (meaning today is last day)
    if (tomorrow.getDate() === 1) {
      await metrics.runJob('monthly_reset', async () => {
      console.log('Showing monthly scoreboard...');
      const quizTopScorers = await showMonthlyScoreboard(client, SCOREBOARD_CHANNEL_ID);
      
      // Weddenschappen lopen door over de reset heen (de winst komt bij het nieuwe saldo)
      // Update casino embed
      await updateCasinoEmbed(client, CASINO_CHANNEL_ID);

      // Voer maandelijkse reset direct uit
      console.log('Performing monthly balance reset...');
      try {
        const result = casino.performMonthlyReset({ quizTop3: quizTopScorers });

        if (result.success && !result.skipped && result.topUsers.length > 0) {
          // Stuur melding naar log kanaal
          let logMessage = `🔄 **Maandelijkse Reset Uitgevoerd**\n`;
          logMessage += `📊 ${result.totalUsersReset} users gereset\n\n`;
          logMessage += `🏆 **Top 3 met startbonus:**\n`;

          result.topUsers.forEach(user => {
            const medal = user.position === 1 ? '🥇' : user.position === 2 ? '🥈' : '🥉';
            const scoreInfo = user.quizScore
              ? `${user.quizScore.correct}/${user.quizScore.total} correct (${user.quizScore.percentage}%)`
              : `${user.final_balance} punten`;
            logMessage += `${medal} ${user.username}: ${scoreInfo} → ${user.bonus} bonus\n`;
          });

          await sendLog(client, LOG_CHANNEL_ID, logMessage);

          // Stuur ook melding naar scoreboard kanaal
          try {
            const scoreboardChannel = await client.channels.fetch(SCOREBOARD_CHANNEL_ID);
            if (scoreboardChannel) {
              const resetEmbed = new EmbedBuilder()
                .setTitle('🎊 Nieuwe Maand - Balances Gereset!')
                .setColor('#00FF00')
                .setDescription('Alle balances zijn gereset naar 0.\n\nDe top 3 van de maandelijkse quiz heeft een startbonus ontvangen!')
                .addFields(
                  result.topUsers.map(user => ({
                    name: `${user.position === 1 ? '🥇' : user.position === 2 ? '🥈' : '🥉'} ${user.username}`,
                    value: user.quizScore
                      ? `Had ${user.quizScore.correct}/${user.quizScore.total} correct (${user.quizScore.percentage}%) → Start met ${user.bonus} bonus`
                      : `Had ${user.final_balance} punten → Start met ${user.bonus} bonus`,
                    inline: true
                  }))
                )
                .setTimestamp();

              await scoreboardChannel.send({ embeds: [resetEmbed] });
            }
          } catch (error) {
            console.error('Fout bij sturen reset melding:', error);
          }
        } else if (result.success && result.skipped) {
          console.log(`Monthly reset overgeslagen: ${result.message}`);
        }

        console.log('Monthly reset completed!');
      } catch (error) {
        metrics.markJobFailure('monthly_reset', error);
        console.error('Fout bij maandelijkse reset:', error);
      }

      // Update casino embed opnieuw na reset zodat leaderboard direct klopt
      await updateCasinoEmbed(client, CASINO_CHANNEL_ID);
      });
    }
  }, {
    timezone: "Europe/Amsterdam"
  });

  // Register slash commands
  try {
    console.log('Registreer slash commands...');
    await metrics.runJob('register_commands', () => client.application.commands.set(allCommands));
    console.log('Slash commands geregistreerd!');
  } catch (error) {
    console.error('Fout bij registreren commands:', error);
  }

  // Start hok monitoring
  hokState = hok.startHokMonitoring(client, config);

  // Rooster monitoring: eerste check bij opstarten + periodiek daarna
  rooster.herstelFoutenteller();
  metrics.runJob('rooster_check', () => rooster.startRoosterMonitoring(client, config)).catch((error) => {
    console.error('Fout bij starten rooster monitoring:', error);
  });
  const roosterCheckMinutes = Number.isFinite(Number(config.ROOSTER_CHECK_MINUTES)) && Number(config.ROOSTER_CHECK_MINUTES) > 0
    ? Number(config.ROOSTER_CHECK_MINUTES)
    : 5;
  metrics.defineJob('rooster_check', { maxSilenceSeconds: Math.max(30 * 60, roosterCheckMinutes * 60 * 6) });
  setInterval(() => {
    metrics.runJob('rooster_check', () => rooster.checkRoosterChanges(client, config)).catch((error) => {
      console.error('Fout bij rooster check:', error);
    });
  }, roosterCheckMinutes * 60 * 1000);
  console.log(`Rooster monitoring actief (check elke ${roosterCheckMinutes} min)`);

  // Pauze-meldingen: elke minuut checken of een pauze op een lesdag bijna voorbij is
  metrics.defineJob('rooster_pause_check', { maxSilenceSeconds: 10 * 60 });
  setInterval(() => {
    metrics.runJob('rooster_pause_check', () => rooster.checkPauseReminders(client, config)).catch((error) => {
      console.error('Fout bij rooster pauze-check:', error);
    });
  }, 60 * 1000);

  // Start publieke read-only API voor hokstatus
  startPublicApiServer();

  // Plan/restore dagelijkse rekensom voor vandaag.
  await ensureDailyMathChallengeScheduled();
  await processDailyMathChallengeTick();
  
  // Load active quizzes after startup
  await loadActiveQuizzes();
});

client.login(TOKEN);
