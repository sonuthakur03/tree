PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS notes_index (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    title           TEXT NOT NULL,
    path            TEXT NOT NULL UNIQUE,
    tags_json       TEXT NOT NULL DEFAULT '[]',
    size_bytes      INTEGER NOT NULL DEFAULT 0,
    created_at_unix INTEGER NOT NULL,
    updated_at_unix INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notes_updated ON notes_index (updated_at_unix DESC);

CREATE TABLE IF NOT EXISTS timer_sessions (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    mode            TEXT NOT NULL CHECK (mode IN (
                        'pomodoro_work',
                        'pomodoro_short_break',
                        'pomodoro_long_break',
                        'custom',
                        'stopwatch'
                    )),
    label           TEXT,
    target_secs     INTEGER,
    actual_secs     INTEGER NOT NULL,
    completed       INTEGER NOT NULL CHECK (completed IN (0, 1)),
    started_at_unix INTEGER NOT NULL,
    ended_at_unix   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_timer_started ON timer_sessions (started_at_unix DESC);

CREATE TABLE IF NOT EXISTS focus_rules (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    kind            TEXT NOT NULL CHECK (kind IN ('app', 'domain')),
    value           TEXT NOT NULL,
    mode            TEXT NOT NULL CHECK (mode IN ('blocklist', 'allowlist')),
    enabled         INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
    created_at_unix INTEGER NOT NULL,
    UNIQUE (kind, value, mode)
);

CREATE TABLE IF NOT EXISTS rss_feeds (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    url               TEXT NOT NULL UNIQUE,
    title             TEXT NOT NULL,
    enabled           INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
    last_fetched_unix INTEGER,
    cached_items_json TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS stock_watchlist (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    symbol          TEXT NOT NULL UNIQUE,
    display_name    TEXT,
    last_price      REAL,
    last_change_abs REAL,
    last_change_pct REAL,
    currency        TEXT DEFAULT 'USD',
    updated_at_unix INTEGER
);

CREATE TABLE IF NOT EXISTS app_settings (
    key             TEXT PRIMARY KEY,
    value_json      TEXT NOT NULL,
    updated_at_unix INTEGER NOT NULL
);
