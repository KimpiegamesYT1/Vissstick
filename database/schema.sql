-- Vissstick Discord Bot Database Schema
-- SQLite database voor veilige en schaalbare data opslag

-- Quiz vragen (master lijst)
CREATE TABLE IF NOT EXISTS quiz_questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vraag TEXT NOT NULL,
    optie_a TEXT NOT NULL,
    optie_b TEXT NOT NULL,
    optie_c TEXT NOT NULL,
    optie_d TEXT NOT NULL,
    correct_antwoord TEXT NOT NULL CHECK(correct_antwoord IN ('A','B','C','D')),
    is_used BOOLEAN DEFAULT 0,
    used_date DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Actieve quizzes
CREATE TABLE IF NOT EXISTS active_quizzes (
    channel_id TEXT PRIMARY KEY,
    message_id TEXT NOT NULL,
    question_id INTEGER NOT NULL,
    is_test_quiz BOOLEAN DEFAULT 0,
    timeout_minutes INTEGER,
    started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (question_id) REFERENCES quiz_questions(id)
);

-- Quiz antwoorden (responses)
CREATE TABLE IF NOT EXISTS quiz_responses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    channel_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    username TEXT NOT NULL,
    answer TEXT NOT NULL CHECK(answer IN ('A','B','C','D')),
    submitted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (channel_id) REFERENCES active_quizzes(channel_id) ON DELETE CASCADE,
    UNIQUE(channel_id, user_id)
);

-- Wie al een houten key kreeg voor meedoen aan een quiz (max 1 per speler per quizbericht)
CREATE TABLE IF NOT EXISTS quiz_key_rewards (
    message_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    PRIMARY KEY (message_id, user_id)
);

-- Quiz scores (maandelijks en all-time)
CREATE TABLE IF NOT EXISTS quiz_scores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    username TEXT NOT NULL,
    month_key TEXT NOT NULL, -- Format: YYYY-MM (of 'all-time')
    correct_count INTEGER DEFAULT 0,
    total_count INTEGER DEFAULT 0,
    last_updated DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, month_key)
);

-- Hok status history
CREATE TABLE IF NOT EXISTS hok_status_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date_key TEXT NOT NULL, -- Format: YYYY-MM-DD
    time_logged TEXT NOT NULL, -- Format: HH:MM
    is_opening BOOLEAN NOT NULL, -- TRUE = opening, FALSE = closing
    logged_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Hok state (huidige status)
CREATE TABLE IF NOT EXISTS hok_state (
    id INTEGER PRIMARY KEY CHECK(id = 1), -- Altijd maar 1 rij
    is_open BOOLEAN NOT NULL,
    last_message_id TEXT,
    last_updated DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Notificatie subscriptions (voor bell emoji)
CREATE TABLE IF NOT EXISTS hok_notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    username TEXT NOT NULL,
    subscribed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id)
);

-- =====================================================
-- ROOSTER MONITORING
-- =====================================================

-- Snapshot van de rooster-events die momenteel binnen het volgvenster
-- (max 2 weken vooruit) vallen. Wordt bij elke check vergeleken en herschreven.
-- De feed regenereert UID's per request, dus events worden geïdentificeerd via
-- een afgeleide sleutel (vak + datum), opgeslagen als event_key.
CREATE TABLE IF NOT EXISTS rooster_events (
    event_key TEXT PRIMARY KEY,
    summary TEXT NOT NULL,
    location TEXT,
    start_stamp TEXT NOT NULL, -- Genormaliseerd: YYYYMMDDTHHMMSS (Europe/Amsterdam)
    end_stamp TEXT,
    last_seen DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_rooster_events_start ON rooster_events(start_stamp);

-- Meta-status voor de rooster monitor (of de eerste seed al gedaan is)
CREATE TABLE IF NOT EXISTS rooster_meta (
    id INTEGER PRIMARY KEY CHECK(id = 1),
    initialized INTEGER NOT NULL DEFAULT 0,
    last_checked DATETIME,
    subscribe_message_id TEXT, -- vast abonneer-bericht met de 🔔-reactie
    failures_in_row INTEGER NOT NULL DEFAULT 0 -- mislukte checks op rij, telt door na een herstart
);

INSERT OR IGNORE INTO rooster_meta (id, initialized) VALUES (1, 0);

-- Al verstuurde pauze-meldingen (1 per les-start per dag), zodat we niet
-- elke minuut dezelfde melding herhalen. Wordt na 2 dagen opgeruimd.
-- message_id/channel_id: zodat we de melding kunnen verwijderen zodra de les
-- begonnen is. starts_at: YYYYMMDDTHHMMSS van de lesstart.
CREATE TABLE IF NOT EXISTS rooster_pause_reminders (
    reminder_key TEXT PRIMARY KEY, -- Format: YYYYMMDD|<event_key>
    message_id TEXT,
    channel_id TEXT,
    starts_at TEXT,
    notified_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- =====================================================
-- ECONOMIE & CASINO SYSTEEM
-- =====================================================

-- Users tabel voor economie (balance tracking)
CREATE TABLE IF NOT EXISTS users (
    user_id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    balance INTEGER DEFAULT 0,
    total_earned INTEGER DEFAULT 0,
    total_spent INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    last_updated DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Bets tabel (actieve en afgesloten weddenschappen)
CREATE TABLE IF NOT EXISTS bets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    question TEXT NOT NULL,
    status TEXT DEFAULT 'open' CHECK(status IN ('open', 'closed', 'resolved', 'expired')),
    outcome TEXT CHECK(outcome IN ('JA', 'NEE', NULL)),
    total_pool INTEGER DEFAULT 0,
    month_key TEXT NOT NULL, -- Format: YYYY-MM
    message_id TEXT, -- Discord message ID voor embed updates
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    resolved_at DATETIME,
    created_by TEXT NOT NULL,
    creator_name TEXT,
    created_day TEXT, -- Format: YYYY-MM-DD (Europe/Amsterdam), voor max weddenschappen per dag
    closes_at INTEGER, -- ms; daarna kan er niet meer ingezet worden (NULL: oude bets, open tot de uitslag)
    proposed_outcome TEXT, -- uitslag doorgegeven door de maker, wacht op goedkeuring van een admin
    proposed_by TEXT,
    proposed_at INTEGER
);

-- Dagelijkse rekensom challenge (persistente daily reactie test)
CREATE TABLE IF NOT EXISTS daily_math_challenges (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    challenge_date TEXT NOT NULL UNIQUE, -- Format: YYYY-MM-DD (Europe/Amsterdam)
    channel_id TEXT NOT NULL,
    message_id TEXT,
    question_text TEXT NOT NULL,
    correct_answer TEXT NOT NULL,
    reward_points INTEGER NOT NULL DEFAULT 200,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'active', 'won', 'expired', 'skipped')),
    scheduled_for TEXT NOT NULL, -- Format: HH:MM (Europe/Amsterdam)
    started_at DATETIME,
    ended_at DATETIME,
    winner_user_id TEXT,
    winner_username TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Tellen kanaal state
CREATE TABLE IF NOT EXISTS counting_state (
    channel_id TEXT PRIMARY KEY,
    current_number INTEGER NOT NULL DEFAULT 0,
    fail_count INTEGER NOT NULL DEFAULT 0,
    highest_number INTEGER NOT NULL DEFAULT 0,
    last_user_id TEXT,
    last_message_id TEXT,
    last_updated DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Bet entries (individuele inzetten)
CREATE TABLE IF NOT EXISTS bet_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bet_id INTEGER NOT NULL,
    user_id TEXT NOT NULL,
    username TEXT NOT NULL,
    choice TEXT NOT NULL CHECK(choice IN ('JA', 'NEE')),
    amount INTEGER NOT NULL DEFAULT 400,
    payout INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (bet_id) REFERENCES bets(id) ON DELETE CASCADE,
    UNIQUE(bet_id, user_id)
);

-- Shop voorraad per maand
CREATE TABLE IF NOT EXISTS shop_inventory (
    id INTEGER PRIMARY KEY CHECK(id = 1), -- Altijd maar 1 rij
    month_key TEXT NOT NULL, -- Format: YYYY-MM
    haribo_stock INTEGER DEFAULT 3,
    lolly_stock INTEGER DEFAULT 10,
    last_updated DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Aankoop geschiedenis
CREATE TABLE IF NOT EXISTS shop_purchases (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    username TEXT NOT NULL,
    item TEXT NOT NULL,
    price INTEGER NOT NULL,
    month_key TEXT NOT NULL,
    purchased_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Skins boven je profielfoto: één keer kopen, voor altijd (maandreset raakt dit niet)
CREATE TABLE IF NOT EXISTS skin_purchases (
    user_id TEXT NOT NULL,
    username TEXT NOT NULL,
    skin TEXT NOT NULL,
    price INTEGER NOT NULL,
    purchased_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, skin)
);

-- Welke skin iemand nu draagt
CREATE TABLE IF NOT EXISTS skin_equipped (
    user_id TEXT PRIMARY KEY,
    skin TEXT NOT NULL
);

-- Maandelijkse reset log (voor top 3 bonussen)
CREATE TABLE IF NOT EXISTS monthly_reset_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    month_key TEXT NOT NULL, -- De maand die gereset werd
    user_id TEXT NOT NULL,
    username TEXT NOT NULL,
    final_balance INTEGER NOT NULL,
    position INTEGER, -- 1, 2, 3 voor top 3
    bonus_received INTEGER DEFAULT 0,
    reset_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- =====================================================
-- STARBOARD SYSTEEM
-- =====================================================

-- Starboard berichten mapping en stats
CREATE TABLE IF NOT EXISTS starboard (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    original_message_id TEXT NOT NULL UNIQUE,
    starboard_message_id TEXT,
    channel_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    username TEXT NOT NULL,
    content TEXT,
    star_count INTEGER DEFAULT 1,
    starred_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Starboard individuele stemmen (deduplicatie)
CREATE TABLE IF NOT EXISTS starboard_votes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    original_message_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    is_vote BOOLEAN DEFAULT 1, 
    voted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(original_message_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_starboard_votes_count ON starboard_votes(original_message_id, is_vote);


-- =====================================================
-- INDEXES
-- =====================================================

-- Quiz indexes
CREATE INDEX IF NOT EXISTS idx_quiz_questions_used ON quiz_questions(is_used);
CREATE INDEX IF NOT EXISTS idx_quiz_scores_month ON quiz_scores(month_key);
CREATE INDEX IF NOT EXISTS idx_quiz_scores_user ON quiz_scores(user_id);
CREATE INDEX IF NOT EXISTS idx_quiz_responses_channel ON quiz_responses(channel_id);

-- Hok indexes
CREATE INDEX IF NOT EXISTS idx_hok_status_date ON hok_status_log(date_key);
CREATE INDEX IF NOT EXISTS idx_hok_status_logged ON hok_status_log(logged_at);

-- Economie & Casino indexes
CREATE INDEX IF NOT EXISTS idx_users_balance ON users(balance DESC);
CREATE INDEX IF NOT EXISTS idx_bets_status ON bets(status);
CREATE INDEX IF NOT EXISTS idx_bets_month ON bets(month_key);
CREATE INDEX IF NOT EXISTS idx_bet_entries_bet ON bet_entries(bet_id);
CREATE INDEX IF NOT EXISTS idx_bet_entries_user ON bet_entries(user_id);
CREATE INDEX IF NOT EXISTS idx_shop_purchases_user ON shop_purchases(user_id);
CREATE INDEX IF NOT EXISTS idx_shop_purchases_month ON shop_purchases(month_key);
CREATE INDEX IF NOT EXISTS idx_math_challenge_status_date ON daily_math_challenges(status, challenge_date);
CREATE INDEX IF NOT EXISTS idx_math_challenge_channel_status ON daily_math_challenges(channel_id, status);

-- Blackjack stats
CREATE TABLE IF NOT EXISTS blackjack_stats (
    user_id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    games_played INTEGER DEFAULT 0,
    wins INTEGER DEFAULT 0,
    losses INTEGER DEFAULT 0,
    pushes INTEGER DEFAULT 0,
    blackjacks INTEGER DEFAULT 0,
    total_bet INTEGER DEFAULT 0,
    total_won INTEGER DEFAULT 0,
    total_lost INTEGER DEFAULT 0,
    biggest_win INTEGER DEFAULT 0,
    current_streak INTEGER DEFAULT 0,
    best_streak INTEGER DEFAULT 0,
    last_played DATETIME
);
CREATE INDEX IF NOT EXISTS idx_blackjack_stats_games ON blackjack_stats(games_played DESC);

-- Dagelijkse spin: aantal spins per dag (1 gratis + gewonnen extra spins)
CREATE TABLE IF NOT EXISTS daily_spin_days (
    user_id TEXT NOT NULL,
    day TEXT NOT NULL,
    spins_used INTEGER DEFAULT 0,
    bonus_spins INTEGER DEFAULT 0,
    total_won INTEGER DEFAULT 0,
    PRIMARY KEY (user_id, day)
);

CREATE TABLE IF NOT EXISTS daily_spin_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    username TEXT NOT NULL,
    day TEXT NOT NULL,
    prize_key TEXT NOT NULL,
    amount INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_daily_spin_log_user ON daily_spin_log(user_id, day);

-- Ochtendmelding (DM) voor de dagelijkse spin. enabled = 0 betekent: bewust uitgezet
CREATE TABLE IF NOT EXISTS daily_spin_reminders (
    user_id TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL DEFAULT 1,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Eenmalige inlogcodes voor de website (alleen de hash wordt opgeslagen)
CREATE TABLE IF NOT EXISTS web_login_codes (
    code_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    username TEXT NOT NULL,
    avatar_url TEXT,
    expires_at INTEGER NOT NULL
);

-- Rocket website sessies (gekoppeld via een eenmalige link uit Discord)
CREATE TABLE IF NOT EXISTS rocket_web_sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    username TEXT NOT NULL,
    avatar_url TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    last_seen DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_rocket_web_sessions_user ON rocket_web_sessions(user_id);

-- Mines stats
CREATE TABLE IF NOT EXISTS mines_stats (
    user_id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    games_played INTEGER DEFAULT 0,
    wins INTEGER DEFAULT 0,
    losses INTEGER DEFAULT 0,
    total_bet INTEGER DEFAULT 0,
    total_payout INTEGER DEFAULT 0,
    biggest_win INTEGER DEFAULT 0,
    current_streak INTEGER DEFAULT 0,
    best_streak INTEGER DEFAULT 0,
    last_played DATETIME
);
CREATE INDEX IF NOT EXISTS idx_mines_stats_games ON mines_stats(games_played DESC);

-- Lopend potje Mines (website), maximaal één per speler; positions/revealed zijn JSON-lijsten
CREATE TABLE IF NOT EXISTS mines_games (
    user_id TEXT PRIMARY KEY,
    game_id TEXT NOT NULL,
    bet INTEGER NOT NULL,
    mines INTEGER NOT NULL,
    positions TEXT NOT NULL,
    revealed TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Baker's Game / Solitair (website): gratis potjes, 50 punten per gewonnen potje (tabelnamen blijven freecell_* voor bestaande data)
CREATE TABLE IF NOT EXISTS freecell_stats (
    user_id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    games_played INTEGER DEFAULT 0,
    wins INTEGER DEFAULT 0,
    losses INTEGER DEFAULT 0,
    points_earned INTEGER DEFAULT 0,
    best_time_ms INTEGER,
    best_moves INTEGER,
    current_streak INTEGER DEFAULT 0,
    best_streak INTEGER DEFAULT 0,
    last_played DATETIME
);

-- Lopend potje Baker's Game (website), maximaal één per speler; state/history/redo zijn JSON
CREATE TABLE IF NOT EXISTS freecell_games (
    user_id TEXT PRIMARY KEY,
    game_id TEXT NOT NULL,
    number INTEGER NOT NULL,
    state TEXT NOT NULL,
    history TEXT NOT NULL DEFAULT '[]',
    redo TEXT NOT NULL DEFAULT '[]',
    moves INTEGER NOT NULL DEFAULT 0,
    started_at INTEGER NOT NULL,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    mode TEXT NOT NULL DEFAULT 'winnable',
    winnable INTEGER
);

-- Plinko stats (website)
CREATE TABLE IF NOT EXISTS plinko_stats (
    user_id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    games_played INTEGER DEFAULT 0,
    total_bet INTEGER DEFAULT 0,
    total_payout INTEGER DEFAULT 0,
    biggest_win INTEGER DEFAULT 0,
    biggest_multiplier REAL DEFAULT 0,
    last_played DATETIME
);

-- Roulette (website)
CREATE TABLE IF NOT EXISTS roulette_stats (
    user_id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    games_played INTEGER DEFAULT 0,
    total_bet INTEGER DEFAULT 0,
    total_payout INTEGER DEFAULT 0,
    biggest_win INTEGER DEFAULT 0,
    last_played DATETIME
);

-- Sterrenrad (website)
CREATE TABLE IF NOT EXISTS sterrenrad_stats (
    user_id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    games_played INTEGER DEFAULT 0,
    total_bet INTEGER DEFAULT 0,
    total_payout INTEGER DEFAULT 0,
    biggest_win INTEGER DEFAULT 0,
    biggest_multiplier REAL DEFAULT 0,
    bonuses INTEGER DEFAULT 0,
    last_played DATETIME
);

-- Wie is JSON (website)
CREATE TABLE IF NOT EXISTS json_stats (
    user_id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    games_played INTEGER DEFAULT 0,
    total_bet INTEGER DEFAULT 0,
    total_payout INTEGER DEFAULT 0,
    biggest_win INTEGER DEFAULT 0,
    best_time_ms INTEGER,
    finds INTEGER DEFAULT 0,
    apples INTEGER DEFAULT 0,
    misses INTEGER DEFAULT 0,
    comets INTEGER DEFAULT 0,
    last_played DATETIME
);

-- Vissstick Sports: Bowlen (best_score alleen van volledige potjes van 10 frames)
CREATE TABLE IF NOT EXISTS bowling_stats (
    user_id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    games_played INTEGER DEFAULT 0,
    total_bet INTEGER DEFAULT 0,
    total_payout INTEGER DEFAULT 0,
    biggest_win INTEGER DEFAULT 0,
    wins INTEGER DEFAULT 0,
    best_score INTEGER,
    strikes INTEGER DEFAULT 0,
    spares INTEGER DEFAULT 0,
    gutters INTEGER DEFAULT 0,
    last_played DATETIME
);

-- Wapentekenen (website): duels met getekende wapens, beoordeeld door een LLM
CREATE TABLE IF NOT EXISTS wapen_stats (
    user_id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    games_played INTEGER DEFAULT 0,
    wins INTEGER DEFAULT 0,
    losses INTEGER DEFAULT 0,
    draws INTEGER DEFAULT 0,
    total_bet INTEGER DEFAULT 0,
    total_payout INTEGER DEFAULT 0,
    biggest_win INTEGER DEFAULT 0,
    last_played DATETIME
);

-- Routegok (website)
CREATE TABLE IF NOT EXISTS routegok_stats (
    user_id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    games_played INTEGER DEFAULT 0,
    total_bet INTEGER DEFAULT 0,
    total_payout INTEGER DEFAULT 0,
    biggest_win INTEGER DEFAULT 0,
    best_error REAL,
    jackpots INTEGER DEFAULT 0,
    countries_right INTEGER DEFAULT 0,
    last_played DATETIME
);

-- Rocket (website): één rij per speler, bijgewerkt na elke ronde
CREATE TABLE IF NOT EXISTS rocket_stats (
    user_id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    games_played INTEGER DEFAULT 0,
    wins INTEGER DEFAULT 0, -- op tijd uitgecasht
    total_bet INTEGER DEFAULT 0,
    total_payout INTEGER DEFAULT 0,
    biggest_win INTEGER DEFAULT 0,
    best_multiplier REAL DEFAULT 0,
    last_played DATETIME
);

-- Afwassen (website): borden schoonmaken voor punten als je blut bent
CREATE TABLE IF NOT EXISTS afwas_stats (
    user_id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    plates_cleaned INTEGER DEFAULT 0,
    plates_rejected INTEGER DEFAULT 0,
    points_earned INTEGER DEFAULT 0,
    last_played DATETIME
);

-- Snackmaster (website): je eigen 3D-snackkraam, klanten betalen in punten. customers_served bepaalt het niveau
CREATE TABLE IF NOT EXISTS snackmaster_stats (
    user_id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    customers_served INTEGER DEFAULT 0,
    customers_missed INTEGER DEFAULT 0,
    snacks_sold INTEGER DEFAULT 0,
    snacks_burnt INTEGER DEFAULT 0,
    points_earned INTEGER DEFAULT 0,
    best_order INTEGER DEFAULT 0,
    best_streak INTEGER DEFAULT 0,
    last_played DATETIME,
    level_floor INTEGER NOT NULL DEFAULT 1 -- niveau dat iemand al had voordat de niveaus zwaarder werden
);

-- Snackboek: hoeveel iemand van elke snack verkocht heeft
CREATE TABLE IF NOT EXISTS snackmaster_book (
    user_id TEXT NOT NULL,
    snack TEXT NOT NULL,
    count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, snack)
);

-- Fuiken (website): elke 15 minuten ophalen, na 45 minuten is de vangst weggezwommen
CREATE TABLE IF NOT EXISTS fuik_traps (
    user_id TEXT NOT NULL,
    slot INTEGER NOT NULL,
    set_at INTEGER NOT NULL, -- ms sinds epoch
    PRIMARY KEY (user_id, slot)
);

CREATE TABLE IF NOT EXISTS fuik_stats (
    user_id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    hauls INTEGER DEFAULT 0,
    fish_caught INTEGER DEFAULT 0,
    escaped INTEGER DEFAULT 0,
    points_earned INTEGER DEFAULT 0,
    best_points INTEGER DEFAULT 0,
    best_key TEXT,
    last_played DATETIME
);

-- Vangstboek: hoe vaak iemand elke soort gevangen heeft
CREATE TABLE IF NOT EXISTS fuik_book (
    user_id TEXT NOT NULL,
    species TEXT NOT NULL,
    count INTEGER DEFAULT 0,
    PRIMARY KEY (user_id, species)
);

-- Keys (kistjes): een admin deelt ze uit (en de quiz geeft keys), op de website open je er een kist mee en draai je aan het rad
CREATE TABLE IF NOT EXISTS crate_keys (
    user_id TEXT NOT NULL,
    kind TEXT NOT NULL, -- wood | iron | gold
    count INTEGER DEFAULT 0,
    PRIMARY KEY (user_id, kind)
);

CREATE TABLE IF NOT EXISTS crate_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    username TEXT NOT NULL,
    kind TEXT NOT NULL,
    segment INTEGER NOT NULL, -- plek op het rad
    points INTEGER NOT NULL,
    opened_at INTEGER NOT NULL -- ms sinds epoch
);

CREATE INDEX IF NOT EXISTS idx_crate_log_user ON crate_log(user_id, id);

-- Inzetten die nog in een lopend spel zitten (Rocket, blackjack, mines, ...).
-- Bij het opstarten van de bot wordt alles wat hier nog staat teruggestort,
-- zodat een herstart midden in een spel geen punten kost.
CREATE TABLE IF NOT EXISTS open_stakes (
    game TEXT NOT NULL,
    ref TEXT NOT NULL,
    user_id TEXT NOT NULL,
    username TEXT NOT NULL,
    amount INTEGER NOT NULL,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (game, ref)
);

-- Slots stats + voortgang (website)
CREATE TABLE IF NOT EXISTS slots_stats (
    user_id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    spins INTEGER DEFAULT 0,
    total_bet INTEGER DEFAULT 0,
    total_payout INTEGER DEFAULT 0,
    biggest_win INTEGER DEFAULT 0,
    biggest_multiplier REAL DEFAULT 0,
    free_spins INTEGER DEFAULT 0,
    holds INTEGER DEFAULT 0,
    fevers INTEGER DEFAULT 0,
    xp INTEGER DEFAULT 0,
    fever_spins INTEGER DEFAULT 0,
    fever_wagered INTEGER DEFAULT 0,
    last_played DATETIME
);

-- =====================================================
-- CHATBOT MODULE
-- =====================================================

-- Chatbot conversations
CREATE TABLE IF NOT EXISTS chatbot_conversations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    channel_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    last_message_at INTEGER NOT NULL,
    total_tokens INTEGER DEFAULT 0,
    status TEXT DEFAULT 'active' CHECK(status IN ('active', 'archived')),
    UNIQUE(channel_id, status) -- Only one active conversation per channel
);

CREATE INDEX IF NOT EXISTS idx_chatbot_conversations_status ON chatbot_conversations(status, last_message_at);

-- Chatbot messages
CREATE TABLE IF NOT EXISTS chatbot_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id INTEGER NOT NULL,
    user_id TEXT,
    username TEXT,
    role TEXT NOT NULL CHECK(role IN ('user', 'assistant', 'system')),
    content TEXT NOT NULL,
    tokens INTEGER DEFAULT 0,
    timestamp INTEGER NOT NULL,
    FOREIGN KEY (conversation_id) REFERENCES chatbot_conversations(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_chatbot_messages_conversation ON chatbot_messages(conversation_id, timestamp);

-- Chatbot compact memory snapshots (per conversation/chat ID)
CREATE TABLE IF NOT EXISTS chatbot_memory_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id INTEGER NOT NULL,
    start_message_id INTEGER NOT NULL,
    end_message_id INTEGER NOT NULL,
    summary TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (conversation_id) REFERENCES chatbot_conversations(id) ON DELETE CASCADE,
    FOREIGN KEY (start_message_id) REFERENCES chatbot_messages(id) ON DELETE CASCADE,
    FOREIGN KEY (end_message_id) REFERENCES chatbot_messages(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_chatbot_memory_snapshots_conversation ON chatbot_memory_snapshots(conversation_id, id);

-- Website-instellingen die de beheerder kan omzetten (o.a. Disasters open/dicht)
CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Disasters is nog niet open: de kaart zegt "binnenkort" tot de beheerder hem opent.
INSERT OR IGNORE INTO app_settings (key, value) VALUES ('disasters_open', '0');

-- Disasters: gemeten potjes voor de zelflerende balans (docs/disasters/balans.md). Anoniem: alleen aantallen, tijden en
-- oorzaken, geen namen of id's. Begrensd: de laatste 600 meetellende en 100 andere potjes (modules/disasters/balans-dienst.js).
CREATE TABLE IF NOT EXISTS disasters_potjes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    op INTEGER NOT NULL,          -- ms, einde van het potje
    map TEXT NOT NULL,
    deelnemers INTEGER NOT NULL,  -- echte spelers bij de start (geen bots of toeschouwers)
    speltijd REAL NOT NULL,       -- s
    status TEXT NOT NULL,         -- 'telt', of waarom niet: afgebroken, beheerd, bots, test, onvolledig
    rampen TEXT NOT NULL,         -- JSON [[ramp, van s, tot s, golf], ...]
    spelers TEXT NOT NULL,        -- JSON [[s geleefd, oorzaak of null, 1 = ging weg], ...], op tijd gesorteerd
    intensiteit TEXT NOT NULL     -- JSON { ramp: intensiteit } voor zover niet 1
);

-- De geleerde stand (intensiteit en gewicht per ramp), één rij.
CREATE TABLE IF NOT EXISTS disasters_balans (
    sleutel TEXT PRIMARY KEY,
    waarde TEXT NOT NULL,
    op INTEGER NOT NULL
);

-- =====================================================
-- INITIAL DATA
-- =====================================================

-- Initialiseer hok state met standaard waarden
INSERT OR IGNORE INTO hok_state (id, is_open) VALUES (1, 0);

-- Initialiseer shop inventory
INSERT OR IGNORE INTO shop_inventory (id, month_key, haribo_stock) 
VALUES (1, strftime('%Y-%m', 'now'), 3);
