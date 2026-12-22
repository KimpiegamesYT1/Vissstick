// Controle van alles wat het geheugen van de bot begrenst (geen Discord-login, geen netwerk, tijdelijke database).
//   node scripts/perf/geheugen-test.js
const assert = require('assert');
const { EventEmitter } = require('events');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const REPO = path.join(__dirname, '..', '..');
const MAP = fs.mkdtempSync(path.join(os.tmpdir(), 'vissstick-geheugen-'));
process.env.VISSTICK_DB_PATH = path.join(MAP, 'test.db');
process.on('exit', () => fs.rmSync(MAP, { recursive: true, force: true }));

const wacht = ms => new Promise(r => setTimeout(r, ms));
async function tot(fn, ms, wat) {
  const eind = Date.now() + ms;
  while (!fn()) { if (Date.now() > eind) throw new Error(`duurde te lang: ${wat}`); await wacht(20); }
}
const klaar = naam => console.log(`ok  ${naam}`);

// Een kijker die niets meer ophaalt mag niet onbeperkt opstapelen; een gewone kijker krijgt alles.
async function testStreams() {
  const chat = require(REPO + '/modules/chat');
  const handler = require(REPO + '/api/casinoWeb').createCasinoWebHandler();
  let slaper = null;
  const server = http.createServer((req, res) => {
    if (req.headers['x-slaper']) slaper = res;
    handler(req, res, new URL(req.url, 'http://localhost'));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const open = extra => {
    const s = net.connect(server.address().port, '127.0.0.1');
    s.on('error', () => {});
    s.write(`GET /api/live HTTP/1.1\r\nHost: x\r\n${extra}\r\n`);
    return s;
  };
  const slapend = open('x-slaper: 1\r\n'); slapend.pause();
  let ontvangen = 0;
  const wakker = open(''); wakker.on('data', d => { ontvangen += d.length; });
  await tot(() => slaper && ontvangen > 0, 3000, 'streams openen');
  let hoogste = 0;
  const bericht = { text: 'x'.repeat(50000) };
  for (let i = 0; i < 400; i++) {
    chat.events.emit('message', bericht);
    hoogste = Math.max(hoogste, slaper.writableLength);
    if (i % 5 === 0) await wacht(1);
  }
  await tot(() => ontvangen > 400 * 50000, 5000, 'wakkere kijker krijgt alles');
  assert(slaper.destroyed, 'slapende kijker is losgekoppeld');
  assert(hoogste < 1.2 * 1024 * 1024, `buffer bleef klein (${hoogste})`);
  assert(!wakker.destroyed);
  slapend.destroy(); wakker.destroy(); server.close();
  klaar(`live streams: slapende kijker dicht bij ${(hoogste / 1048576).toFixed(2)} MB, gewone kijker krijgt alles`);
}

async function testTegels() {
  const routegok = require(REPO + '/modules/routegok');
  const echt = global.fetch;
  let opgehaald = 0;
  global.fetch = async () => { opgehaald++; return { ok: true, arrayBuffer: async () => new ArrayBuffer(100000) }; };
  try {
    for (let i = 0; i < 400; i++) await routegok.getTile(12, i, 5);
    assert.strictEqual(opgehaald, 400);
    await routegok.getTile(12, 399, 5);
    assert.strictEqual(opgehaald, 400, 'recente tegel komt uit de cache');
    await routegok.getTile(12, 0, 5);
    assert.strictEqual(opgehaald, 401, 'oudste tegel was opgeruimd (24 MB)');
  } finally { global.fetch = echt; }
  klaar('routegok: tegelcache begrensd op bytes');
}

// Uit het spraakkanaal gezet → speler en ffmpeg stoppen. En de opruiming van een oud nummer raakt het nieuwe niet.
async function testAudio() {
  const voice = require('@discordjs/voice');
  const verbindingen = [];
  class NepVerbinding extends EventEmitter {
    constructor() { super(); this.state = { status: 'ready' }; verbindingen.push(this); }
    zet(status) { const oud = this.state; this.state = { status }; this.emit('stateChange', oud, this.state); this.emit(status, oud, this.state); }
    subscribe(speler) { this.speler = speler; }
    destroy() { assert.notStrictEqual(this.state.status, 'destroyed', 'niet twee keer sluiten'); this.zet('destroyed'); }
  }
  class NepSpeler extends EventEmitter {
    play() { this.speelt = true; }
    stop() { if (this.speelt) { this.speelt = false; this.emit('idle'); } }
  }
  const eigenschappen = Object.getOwnPropertyDescriptors(voice);
  const nep = Object.create(null, eigenschappen);
  const pad = require.resolve('@discordjs/voice');
  const echt = require.cache[pad].exports;
  require.cache[pad].exports = { ...nep, ...Object.fromEntries(Object.keys(voice).map(k => [k, voice[k]])),
    joinVoiceChannel: () => new NepVerbinding(), createAudioPlayer: () => new NepSpeler(), createAudioResource: () => ({}) };
  const { handleAudioCommands } = require(REPO + '/commands/audioCommands');
  require.cache[pad].exports = echt;
  const bestand = fs.readdirSync(REPO + '/audio').find(f => f.endsWith('.mp3')).replace('.mp3', '');
  const speel = () => handleAudioCommands({ commandName: 'audioplay', isAutocomplete: () => false, options: { getString: () => bestand },
    member: { voice: { channel: { id: '1' } } }, guildId: 'g', guild: {}, deferReply: async () => {}, editReply: async () => {}, reply: async () => {} });

  await speel(); await speel();
  const [een, twee] = verbindingen;
  assert.strictEqual(een.state.status, 'destroyed');
  await wacht(1200);
  assert.strictEqual(twee.state.status, 'ready', 'nieuw nummer blijft spelen na het opruimen van het oude');

  twee.zet('disconnected');
  await tot(() => twee.state.status === 'destroyed', 7000, 'verbinding opruimen na wegvallen');
  assert.strictEqual(twee.speler.speelt, false);

  await speel();
  const drie = verbindingen[2];
  drie.zet('disconnected'); drie.zet('signalling'); drie.zet('ready');
  await wacht(5300);
  assert(drie.speler.speelt && drie.state.status === 'ready', 'verplaatsen naar een ander kanaal speelt door');
  klaar('audio: wegvallen ruimt op, verplaatsen en een nieuw nummer spelen door');
}

// Opgeruimde berichten: een ster erbij of eraf op een oud bericht telt nog steeds.
async function testSterren() {
  const { Client, Events, Partials, Options } = require('discord.js');
  const { getDatabase } = require(REPO + '/database');
  const { handleReactionChange } = require(REPO + '/modules/starboard');
  const handlers = require(REPO + '/node_modules/discord.js/src/client/websocket/handlers');
  // Dezelfde instelling als bot.js, maar meteen
  const client = new Client({ intents: [1, 512, 1024, 32768, 2], partials: [Partials.Message, Partials.Channel, Partials.Reaction],
    sweepers: { ...Options.DefaultSweeperSettings, messages: { interval: 3600, lifetime: 6 * 3600 } } });
  client.ws.status = 0;
  const G = '1400000000000000001', K = '1400000000000000002', U = '900000000000000001', S = '900000000000000002';
  client.user = { id: '900000000000000009' };
  const user = id => ({ id, username: 'u' + id.slice(-1), discriminator: '0', avatar: null });
  handlers.GUILD_CREATE(client, { d: { id: G, name: 'G', roles: [{ id: G, name: '@everyone', permissions: '0', position: 0 }],
    channels: [{ id: K, type: 0, name: 'k', position: 0, permission_overwrites: [] }], threads: [], members: [{ user: user(U), roles: [] }, { user: user(S), roles: [] }],
    emojis: [], stickers: [], voice_states: [], presences: [], stage_instances: [], guild_scheduled_events: [], soundboard_sounds: [], member_count: 2 } }, { id: 0 });
  const bericht = uren => { const t = Date.now() - uren * 3600e3; return { id: String((BigInt(t) - 1420070400000n) << 22n), channel_id: K, guild_id: G, author: user(U), content: 'hoi',
    timestamp: new Date(t).toISOString(), edited_timestamp: null, tts: false, mention_everyone: false, mentions: [], mention_roles: [], attachments: [], embeds: [], type: 0, pinned: false, components: [] }; };
  const oud = bericht(8), nieuw = bericht(1);
  handlers.MESSAGE_CREATE(client, { d: oud }, { id: 0 });
  handlers.MESSAGE_CREATE(client, { d: nieuw }, { id: 0 });
  client.sweepers.sweepMessages(Options.DefaultSweeperSettings && require('discord.js').Sweepers.filterByLifetime({ lifetime: 6 * 3600, getComparisonTimestamp: m => m.editedTimestamp ?? m.createdTimestamp })());
  const cache = client.channels.cache.get(K).messages.cache;
  assert(!cache.has(oud.id) && cache.has(nieuw.id), 'alleen het oude bericht is weg');
  client.rest.get = async route => { assert(route.includes(oud.id)); return { ...oud, reactions: [{ emoji: { id: null, name: '⭐' }, count: 1, me: false, count_details: { burst: 0, normal: 1 }, burst_colors: [], me_burst: false }] }; };
  const bezig = [];
  client.on(Events.MessageReactionAdd, (r, u) => bezig.push(handleReactionChange(r, u.id, true, client, K)));
  client.on(Events.MessageReactionRemove, (r, u) => bezig.push(handleReactionChange(r, u.id, false, client, K)));
  const stemmen = () => getDatabase().prepare('SELECT COUNT(*) AS n FROM starboard_votes WHERE original_message_id = ? AND is_vote = 1').get(oud.id).n;
  const d = { user_id: S, channel_id: K, message_id: oud.id, guild_id: G, emoji: { id: null, name: '⭐' }, burst: false, type: 0 };
  handlers.MESSAGE_REACTION_ADD(client, { d: { ...d, member: { user: user(S), roles: [] } } }, { id: 0 });
  await Promise.all(bezig); assert.strictEqual(bezig.length, 1); assert.strictEqual(stemmen(), 1);
  cache.delete(oud.id);
  handlers.MESSAGE_REACTION_REMOVE(client, { d }, { id: 0 });
  await Promise.all(bezig); assert.strictEqual(bezig.length, 2); assert.strictEqual(stemmen(), 0);
  klaar('discord: ster erbij en eraf werkt op een opgeruimd bericht');
}

async function testBord() {
  const { rasterize } = require(REPO + '/modules/wieisjson/tekenaar');
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><rect width="40" height="30" fill="red"/></svg>';
  const [a, b] = await Promise.all([rasterize(svg, 72, 85), rasterize(svg, 144, 85)]);
  assert(a.toString('latin1', 8, 12) === 'WEBP' && b.length !== a.length);
  await assert.rejects(rasterize('geen svg', 72, 85));
  klaar('wie is json: tekenproces tekent en meldt fouten');
}

(async () => {
  const log = console.log;
  console.log = () => {};
  require(REPO + '/database').initDatabase();
  console.log = log;
  await testStreams();
  await testTegels();
  await testAudio();
  await testSterren();
  await testBord();
  console.log('Alles goed');
  process.exit(0);
})().catch(error => { console.error('FOUT', error); process.exit(1); });
