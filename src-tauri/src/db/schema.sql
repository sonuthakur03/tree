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

-- 6. Key-value application settings store
CREATE TABLE IF NOT EXISTS app_settings (
    key             TEXT PRIMARY KEY,
    value_json      TEXT NOT NULL,
    updated_at_unix INTEGER NOT NULL
);

-- 7. Saved music playlists
CREATE TABLE IF NOT EXISTS music_playlists (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    name            TEXT NOT NULL UNIQUE,
    created_at_unix INTEGER NOT NULL
);

-- 8. Tracks inside playlists
CREATE TABLE IF NOT EXISTS music_playlist_tracks (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    playlist_id     INTEGER NOT NULL REFERENCES music_playlists(id) ON DELETE CASCADE,
    track_id        TEXT NOT NULL,
    kind            TEXT NOT NULL CHECK (kind IN ('youtube', 'local')),
    title           TEXT NOT NULL,
    artist          TEXT NOT NULL,
    duration_secs   INTEGER,
    source          TEXT NOT NULL,
    thumbnail_url   TEXT,
    added_at_unix   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_playlist_tracks_pid ON music_playlist_tracks (playlist_id, id);
