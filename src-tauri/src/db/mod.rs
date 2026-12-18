use std::path::Path;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

use crate::error::AppError;
use crate::feeds::{NewsItem, RssFeed, StockQuote, StockWatchItem};
use crate::focus::{FocusModeType, FocusRule, FocusRuleInput, FocusRuleKind};
use crate::music::{TrackKind, TrackResult};
use crate::timer::{NewTimerSession, TimerMode, TimerSession};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MusicPlaylist {
    pub id: i64,
    pub name: String,
    pub tracks: Vec<TrackResult>,
    pub created_at_unix: i64,
}

const SCHEMA_SQL: &str = include_str!("schema.sql");

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum DockEdge {
    Left,
    Right,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct AppSettings {
    pub dock_edge: DockEdge,
    pub notes_vault_dir: Option<String>,
    pub inbox_note_filename: String,
    pub screenshot_dir: Option<String>,
    pub music_download_dir: Option<String>,
    pub toggle_hotkey: String,
    pub clip_hotkey: String,
    pub default_ai_model: String,
    pub ai_provider: String,
    pub gemini_api_key: Option<String>,
    pub timer_chime_enabled: bool,
    pub theme_mode: String,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            dock_edge: DockEdge::Right,
            notes_vault_dir: None,
            inbox_note_filename: "inbox.md".to_string(),
            screenshot_dir: None,
            music_download_dir: None,
            toggle_hotkey: "Ctrl+Alt+Space".to_string(),
            clip_hotkey: "Ctrl+Shift+S".to_string(),
            default_ai_model: "qwen2.5:3b".to_string(),
            ai_provider: "gemini".to_string(),
            gemini_api_key: None,
            timer_chime_enabled: true,
            theme_mode: "light".to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct AppSettingsPatch {
    pub dock_edge: Option<DockEdge>,
    pub notes_vault_dir: Option<String>,
    pub inbox_note_filename: Option<String>,
    pub screenshot_dir: Option<String>,
    pub music_download_dir: Option<String>,
    pub toggle_hotkey: Option<String>,
    pub clip_hotkey: Option<String>,
    pub default_ai_model: Option<String>,
    pub ai_provider: Option<String>,
    pub gemini_api_key: Option<String>,
    pub timer_chime_enabled: Option<bool>,
    pub theme_mode: Option<String>,
}

/// Thread-safe SQLite handle for Tree's local persistence.
pub struct DbState {
    conn: Mutex<Connection>,
}

impl DbState {
    /// Opens (or creates) the SQLite database at `path` and applies WAL + schema DDL.
    pub fn open(path: &Path) -> Result<Self, AppError> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| AppError::Io(e.to_string()))?;
        }
        let conn = Connection::open(path).map_err(|e| AppError::Database(e.to_string()))?;
        conn.execute_batch(SCHEMA_SQL)
            .map_err(|e| AppError::Database(e.to_string()))?;
        let _ = conn.execute(
            "ALTER TABLE music_playlist_tracks ADD COLUMN thumbnail_url TEXT",
            [],
        );
        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    /// Opens an in-memory SQLite database for hermetic unit tests.
    #[cfg(test)]
    pub fn open_in_memory() -> Result<Self, AppError> {
        let conn = Connection::open_in_memory().map_err(|e| AppError::Database(e.to_string()))?;
        conn.execute_batch(SCHEMA_SQL)
            .map_err(|e| AppError::Database(e.to_string()))?;
        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    /// Reads persisted `AppSettings` or returns defaults if not yet saved.
    pub fn get_settings(&self) -> Result<AppSettings, AppError> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| AppError::Database("Database mutex poisoned".to_string()))?;
        let raw: Option<String> = conn
            .query_row(
                "SELECT value_json FROM app_settings WHERE key = 'app_settings'",
                [],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| AppError::Database(e.to_string()))?;

        match raw {
            Some(json) => serde_json::from_str(&json)
                .map_err(|e| AppError::Database(format!("Corrupt app_settings JSON: {e}"))),
            None => Ok(AppSettings::default()),
        }
    }

    /// Applies a partial patch to `AppSettings` and persists it in SQLite.
    pub fn update_settings(&self, patch: AppSettingsPatch) -> Result<AppSettings, AppError> {
        let mut current = self.get_settings()?;
        if let Some(edge) = patch.dock_edge {
            current.dock_edge = edge;
        }
        if let Some(dir) = patch.notes_vault_dir {
            current.notes_vault_dir = if dir.trim().is_empty() {
                None
            } else {
                Some(dir)
            };
        }
        if let Some(inbox) = patch.inbox_note_filename {
            let trimmed = inbox.trim();
            if trimmed.is_empty() || trimmed.contains("..") || trimmed.contains(['/', '\\']) {
                return Err(AppError::Validation(
                    "Invalid inbox note filename".to_string(),
                ));
            }
            current.inbox_note_filename = trimmed.to_string();
        }
        if let Some(dir) = patch.screenshot_dir {
            current.screenshot_dir = if dir.trim().is_empty() {
                None
            } else {
                Some(dir)
            };
        }
        if let Some(dir) = patch.music_download_dir {
            current.music_download_dir = if dir.trim().is_empty() {
                None
            } else {
                Some(dir)
            };
        }
        if let Some(hk) = patch.toggle_hotkey {
            current.toggle_hotkey = hk;
        }
        if let Some(hk) = patch.clip_hotkey {
            current.clip_hotkey = hk;
        }
        if let Some(model) = patch.default_ai_model {
            current.default_ai_model = model;
        }
        if let Some(provider) = patch.ai_provider {
            let p = provider.trim().to_lowercase();
            if p == "gemini" || p == "ollama" {
                current.ai_provider = p;
            }
        }
        if let Some(key) = patch.gemini_api_key {
            current.gemini_api_key = if key.trim().is_empty() {
                None
            } else {
                Some(key.trim().to_string())
            };
        }
        if let Some(chime) = patch.timer_chime_enabled {
            current.timer_chime_enabled = chime;
        }
        if let Some(theme) = patch.theme_mode {
            let t = theme.trim().to_lowercase();
            if t == "light" || t == "dark" {
                current.theme_mode = t;
            }
        }

        let json = serde_json::to_string(&current)
            .map_err(|e| AppError::Internal(format!("Failed to serialize settings: {e}")))?;
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|e| AppError::Internal(e.to_string()))?
            .as_secs() as i64;

        let conn = self
            .conn
            .lock()
            .map_err(|_| AppError::Database("Database mutex poisoned".to_string()))?;
        conn.execute(
            "INSERT INTO app_settings (key, value_json, updated_at_unix)
             VALUES ('app_settings', ?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at_unix = excluded.updated_at_unix",
            params![json, now],
        )
        .map_err(|e| AppError::Database(e.to_string()))?;

        Ok(current)
    }

    pub fn insert_timer_session(&self, sess: &NewTimerSession) -> Result<TimerSession, AppError> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| AppError::Database("Database mutex poisoned".to_string()))?;
        conn.execute(
            "INSERT INTO timer_sessions (mode, label, target_secs, actual_secs, completed, started_at_unix, ended_at_unix)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                sess.mode.as_db_str(),
                sess.label,
                sess.target_secs,
                sess.actual_secs,
                if sess.completed { 1 } else { 0 },
                sess.started_at_unix,
                sess.ended_at_unix,
            ],
        )
        .map_err(|e| AppError::Database(e.to_string()))?;
        let id = conn.last_insert_rowid();
        Ok(TimerSession {
            id,
            mode: sess.mode,
            label: sess.label.clone(),
            target_secs: sess.target_secs,
            actual_secs: sess.actual_secs,
            completed: sess.completed,
            started_at_unix: sess.started_at_unix,
            ended_at_unix: sess.ended_at_unix,
        })
    }

    pub fn list_timer_sessions(&self, limit: u32) -> Result<Vec<TimerSession>, AppError> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| AppError::Database("Database mutex poisoned".to_string()))?;
        let mut stmt = conn
            .prepare(
                "SELECT id, mode, label, target_secs, actual_secs, completed, started_at_unix, ended_at_unix
                 FROM timer_sessions ORDER BY started_at_unix DESC LIMIT ?1",
            )
            .map_err(|e| AppError::Database(e.to_string()))?;
        let rows = stmt
            .query_map(params![limit], |row| {
                let mode_str: String = row.get(1)?;
                let mode = TimerMode::from_db_str(&mode_str).unwrap_or(TimerMode::Custom);
                let completed_int: i64 = row.get(5)?;
                Ok(TimerSession {
                    id: row.get(0)?,
                    mode,
                    label: row.get(2)?,
                    target_secs: row.get(3)?,
                    actual_secs: row.get(4)?,
                    completed: completed_int == 1,
                    started_at_unix: row.get(6)?,
                    ended_at_unix: row.get(7)?,
                })
            })
            .map_err(|e| AppError::Database(e.to_string()))?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| AppError::Database(e.to_string()))
    }

    pub fn list_rss_feeds(&self) -> Result<Vec<RssFeed>, AppError> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| AppError::Database("Database mutex poisoned".to_string()))?;
        let mut stmt = conn
            .prepare(
                "SELECT id, url, title, enabled, last_fetched_unix FROM rss_feeds ORDER BY id ASC",
            )
            .map_err(|e| AppError::Database(e.to_string()))?;
        let rows = stmt
            .query_map([], |row| {
                let enabled_int: i64 = row.get(3)?;
                Ok(RssFeed {
                    id: row.get(0)?,
                    url: row.get(1)?,
                    title: row.get(2)?,
                    enabled: enabled_int == 1,
                    last_fetched_unix: row.get(4)?,
                })
            })
            .map_err(|e| AppError::Database(e.to_string()))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| AppError::Database(e.to_string()))
    }

    pub fn add_rss_feed(&self, url: &str, title: &str) -> Result<RssFeed, AppError> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| AppError::Database("Database mutex poisoned".to_string()))?;
        conn.execute(
            "INSERT INTO rss_feeds (url, title, enabled) VALUES (?1, ?2, 1)",
            params![url, title],
        )
        .map_err(|e| AppError::Database(e.to_string()))?;
        let id = conn.last_insert_rowid();
        Ok(RssFeed {
            id,
            url: url.to_string(),
            title: title.to_string(),
            enabled: true,
            last_fetched_unix: None,
        })
    }

    pub fn remove_rss_feed(&self, id: i64) -> Result<(), AppError> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| AppError::Database("Database mutex poisoned".to_string()))?;
        conn.execute("DELETE FROM rss_feeds WHERE id = ?1", params![id])
            .map_err(|e| AppError::Database(e.to_string()))?;
        Ok(())
    }

    pub fn update_rss_cache(
        &self,
        url: &str,
        items: &[NewsItem],
        fetched_unix: i64,
    ) -> Result<(), AppError> {
        let json = serde_json::to_string(items).map_err(|e| AppError::Internal(e.to_string()))?;
        let conn = self
            .conn
            .lock()
            .map_err(|_| AppError::Database("Database mutex poisoned".to_string()))?;
        conn.execute(
            "UPDATE rss_feeds SET cached_items_json = ?1, last_fetched_unix = ?2 WHERE url = ?3",
            params![json, fetched_unix, url],
        )
        .map_err(|e| AppError::Database(e.to_string()))?;
        Ok(())
    }

    pub fn load_cached_news(&self, url: &str) -> Result<Vec<NewsItem>, AppError> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| AppError::Database("Database mutex poisoned".to_string()))?;
        let raw: Option<String> = conn
            .query_row(
                "SELECT cached_items_json FROM rss_feeds WHERE url = ?1",
                params![url],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| AppError::Database(e.to_string()))?;
        match raw {
            Some(j) => Ok(serde_json::from_str(&j).unwrap_or_default()),
            None => Ok(Vec::new()),
        }
    }

    pub fn list_stock_watchlist(&self) -> Result<Vec<StockWatchItem>, AppError> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| AppError::Database("Database mutex poisoned".to_string()))?;
        let mut stmt = conn
            .prepare(
                "SELECT id, symbol, display_name, last_price, last_change_pct, updated_at_unix
                 FROM stock_watchlist ORDER BY id ASC",
            )
            .map_err(|e| AppError::Database(e.to_string()))?;
        let rows = stmt
            .query_map([], |row| {
                Ok(StockWatchItem {
                    id: row.get(0)?,
                    symbol: row.get(1)?,
                    display_name: row.get(2)?,
                    last_price: row.get(3)?,
                    last_change_pct: row.get(4)?,
                    updated_at_unix: row.get(5)?,
                })
            })
            .map_err(|e| AppError::Database(e.to_string()))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| AppError::Database(e.to_string()))
    }

    pub fn add_stock_symbol(&self, symbol: &str) -> Result<StockWatchItem, AppError> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| AppError::Database("Database mutex poisoned".to_string()))?;
        conn.execute(
            "INSERT INTO stock_watchlist (symbol) VALUES (?1)",
            params![symbol],
        )
        .map_err(|e| AppError::Database(e.to_string()))?;
        let id = conn.last_insert_rowid();
        Ok(StockWatchItem {
            id,
            symbol: symbol.to_string(),
            display_name: None,
            last_price: None,
            last_change_pct: None,
            updated_at_unix: None,
        })
    }

    pub fn remove_stock_symbol(&self, symbol: &str) -> Result<(), AppError> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| AppError::Database("Database mutex poisoned".to_string()))?;
        conn.execute(
            "DELETE FROM stock_watchlist WHERE symbol = ?1",
            params![symbol],
        )
        .map_err(|e| AppError::Database(e.to_string()))?;
        Ok(())
    }

    pub fn update_stock_quote(&self, q: &StockQuote) -> Result<(), AppError> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| AppError::Database("Database mutex poisoned".to_string()))?;
        conn.execute(
            "UPDATE stock_watchlist
             SET display_name = ?1, last_price = ?2, last_change_abs = ?3, last_change_pct = ?4, currency = ?5, updated_at_unix = ?6
             WHERE symbol = ?7",
            params![
                q.name,
                q.price,
                q.change_abs,
                q.change_pct,
                q.currency,
                q.updated_at_unix,
                q.symbol,
            ],
        )
        .map_err(|e| AppError::Database(e.to_string()))?;
        Ok(())
    }

    pub fn load_cached_quote(&self, symbol: &str) -> Result<Option<StockQuote>, AppError> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| AppError::Database("Database mutex poisoned".to_string()))?;
        conn.query_row(
            "SELECT symbol, display_name, last_price, last_change_abs, last_change_pct, currency, updated_at_unix
             FROM stock_watchlist WHERE symbol = ?1",
            params![symbol],
            |row| {
                let price: Option<f64> = row.get(2)?;
                let updated: Option<i64> = row.get(6)?;
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, Option<String>>(1)?,
                    price,
                    row.get::<_, Option<f64>>(3)?,
                    row.get::<_, Option<f64>>(4)?,
                    row.get::<_, Option<String>>(5)?,
                    updated,
                ))
            },
        )
        .optional()
        .map_err(|e| AppError::Database(e.to_string()))
        .map(|opt| {
            opt.and_then(|(sym, name, price, chg_abs, chg_pct, cur, upd)| {
                Some(StockQuote {
                    symbol: sym.clone(),
                    name: name.unwrap_or(sym),
                    price: price?,
                    change_abs: chg_abs.unwrap_or(0.0),
                    change_pct: chg_pct.unwrap_or(0.0),
                    currency: cur.unwrap_or_else(|| "USD".to_string()),
                    updated_at_unix: upd.unwrap_or(0),
                })
            })
        })
    }

    pub fn list_focus_rules(&self) -> Result<Vec<FocusRule>, AppError> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| AppError::Database("Database mutex poisoned".to_string()))?;
        let mut stmt = conn
            .prepare("SELECT id, kind, value, mode, enabled FROM focus_rules ORDER BY id ASC")
            .map_err(|e| AppError::Database(e.to_string()))?;
        let rows = stmt
            .query_map([], |row| {
                let kind_str: String = row.get(1)?;
                let mode_str: String = row.get(3)?;
                let enabled_int: i64 = row.get(4)?;
                Ok(FocusRule {
                    id: row.get(0)?,
                    kind: if kind_str == "app" {
                        FocusRuleKind::App
                    } else {
                        FocusRuleKind::Domain
                    },
                    value: row.get(2)?,
                    mode: if mode_str == "allowlist" {
                        FocusModeType::Allowlist
                    } else {
                        FocusModeType::Blocklist
                    },
                    enabled: enabled_int == 1,
                })
            })
            .map_err(|e| AppError::Database(e.to_string()))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| AppError::Database(e.to_string()))
    }

    pub fn save_focus_rule(&self, rule: &FocusRuleInput) -> Result<FocusRule, AppError> {
        let val = rule.value.trim().to_lowercase();
        if val.is_empty() {
            return Err(AppError::Validation(
                "Focus rule value cannot be empty".to_string(),
            ));
        }
        let kind_str = match rule.kind {
            FocusRuleKind::App => "app",
            FocusRuleKind::Domain => "domain",
        };
        let mode_str = match rule.mode {
            FocusModeType::Blocklist => "blocklist",
            FocusModeType::Allowlist => "allowlist",
        };
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|e| AppError::Internal(e.to_string()))?
            .as_secs() as i64;
        let conn = self
            .conn
            .lock()
            .map_err(|_| AppError::Database("Database mutex poisoned".to_string()))?;
        conn.execute(
            "INSERT INTO focus_rules (kind, value, mode, enabled, created_at_unix)
             VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(kind, value, mode) DO UPDATE SET enabled = excluded.enabled",
            params![
                kind_str,
                val,
                mode_str,
                if rule.enabled { 1 } else { 0 },
                now
            ],
        )
        .map_err(|e| AppError::Database(e.to_string()))?;
        let id = conn.last_insert_rowid();
        Ok(FocusRule {
            id,
            kind: rule.kind,
            value: val,
            mode: rule.mode,
            enabled: rule.enabled,
        })
    }

    pub fn delete_focus_rule(&self, id: i64) -> Result<(), AppError> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| AppError::Database("Database mutex poisoned".to_string()))?;
        conn.execute("DELETE FROM focus_rules WHERE id = ?1", params![id])
            .map_err(|e| AppError::Database(e.to_string()))?;
        Ok(())
    }

    pub fn create_playlist(&self, name: &str) -> Result<MusicPlaylist, AppError> {
        let clean = name.trim();
        if clean.is_empty() {
            return Err(AppError::Validation(
                "Playlist name cannot be empty".to_string(),
            ));
        }
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|e| AppError::Internal(e.to_string()))?
            .as_secs() as i64;
        let conn = self
            .conn
            .lock()
            .map_err(|_| AppError::Database("Database mutex poisoned".to_string()))?;
        conn.execute(
            "INSERT INTO music_playlists (name, created_at_unix) VALUES (?1, ?2)",
            params![clean, now],
        )
        .map_err(|e| AppError::Database(e.to_string()))?;
        let id = conn.last_insert_rowid();
        Ok(MusicPlaylist {
            id,
            name: clean.to_string(),
            tracks: Vec::new(),
            created_at_unix: now,
        })
    }

    pub fn list_playlists(&self) -> Result<Vec<MusicPlaylist>, AppError> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| AppError::Database("Database mutex poisoned".to_string()))?;
        let mut stmt = conn
            .prepare("SELECT id, name, created_at_unix FROM music_playlists ORDER BY id DESC")
            .map_err(|e| AppError::Database(e.to_string()))?;
        let playlists = stmt
            .query_map([], |row| {
                Ok((
                    row.get::<_, i64>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, i64>(2)?,
                ))
            })
            .map_err(|e| AppError::Database(e.to_string()))?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| AppError::Database(e.to_string()))?;

        let mut out = Vec::new();
        for (pid, name, created) in playlists {
            let mut tstmt = conn
                .prepare(
                    "SELECT id, track_id, kind, title, artist, duration_secs, source, thumbnail_url
                     FROM music_playlist_tracks WHERE playlist_id = ?1 ORDER BY id ASC",
                )
                .map_err(|e| AppError::Database(e.to_string()))?;
            let tracks = tstmt
                .query_map(params![pid], |row| {
                    let kind_str: String = row.get(2)?;
                    Ok(TrackResult {
                        id: format!("{}:{}", row.get::<_, i64>(0)?, row.get::<_, String>(1)?),
                        kind: if kind_str == "local" {
                            TrackKind::Local
                        } else {
                            TrackKind::Youtube
                        },
                        title: row.get(3)?,
                        artist: row.get(4)?,
                        duration_secs: row.get(5)?,
                        source: row.get(6)?,
                        thumbnail_url: row.get(7)?,
                    })
                })
                .map_err(|e| AppError::Database(e.to_string()))?
                .collect::<Result<Vec<_>, _>>()
                .map_err(|e| AppError::Database(e.to_string()))?;
            out.push(MusicPlaylist {
                id: pid,
                name,
                tracks,
                created_at_unix: created,
            });
        }
        Ok(out)
    }

    pub fn add_track_to_playlist(
        &self,
        playlist_id: i64,
        track: &TrackResult,
    ) -> Result<(), AppError> {
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|e| AppError::Internal(e.to_string()))?
            .as_secs() as i64;
        let kind_str = match track.kind {
            TrackKind::Youtube => "youtube",
            TrackKind::Local => "local",
        };
        let conn = self
            .conn
            .lock()
            .map_err(|_| AppError::Database("Database mutex poisoned".to_string()))?;
        conn.execute(
            "INSERT INTO music_playlist_tracks
             (playlist_id, track_id, kind, title, artist, duration_secs, source, thumbnail_url, added_at_unix)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![
                playlist_id,
                track.id,
                kind_str,
                track.title,
                track.artist,
                track.duration_secs,
                track.source,
                track.thumbnail_url,
                now
            ],
        )
        .map_err(|e| AppError::Database(e.to_string()))?;
        Ok(())
    }

    pub fn delete_playlist(&self, id: i64) -> Result<(), AppError> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| AppError::Database("Database mutex poisoned".to_string()))?;
        conn.execute("DELETE FROM music_playlists WHERE id = ?1", params![id])
            .map_err(|e| AppError::Database(e.to_string()))?;
        Ok(())
    }

    pub fn remove_track_from_playlist(&self, track_row_id: i64) -> Result<(), AppError> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| AppError::Database("Database mutex poisoned".to_string()))?;
        conn.execute(
            "DELETE FROM music_playlist_tracks WHERE id = ?1",
            params![track_row_id],
        )
        .map_err(|e| AppError::Database(e.to_string()))?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn settings_roundtrip_and_patch() {
        let db = DbState::open_in_memory().expect("in-memory db should open");
        let initial = db.get_settings().expect("default settings");
        assert_eq!(initial.dock_edge, DockEdge::Right);
        assert_eq!(initial.ai_provider, "gemini");
        assert_eq!(initial.default_ai_model, "qwen2.5:3b");

        let updated = db
            .update_settings(AppSettingsPatch {
                dock_edge: Some(DockEdge::Left),
                timer_chime_enabled: Some(false),
                ..Default::default()
            })
            .expect("patch should succeed");
        assert_eq!(updated.dock_edge, DockEdge::Left);
        assert!(!updated.timer_chime_enabled);

        let reloaded = db.get_settings().expect("reloaded settings");
        assert_eq!(reloaded, updated);
    }

    #[test]
    fn rejects_path_traversal_in_inbox_filename() {
        let db = DbState::open_in_memory().expect("in-memory db should open");
        let err = db
            .update_settings(AppSettingsPatch {
                inbox_note_filename: Some("../secret.md".to_string()),
                ..Default::default()
            })
            .expect_err("path traversal must fail");
        assert!(matches!(err, AppError::Validation(_)));
    }

    #[test]
    fn playlist_crud_and_cascade_delete() {
        let db = DbState::open_in_memory().expect("in-memory db");
        let pl = db
            .create_playlist("Morning Sunshine")
            .expect("create playlist");
        db.add_track_to_playlist(
            pl.id,
            &TrackResult {
                id: "abc".into(),
                kind: TrackKind::Youtube,
                title: "Sunny Acoustic".into(),
                artist: "Botanical Band".into(),
                duration_secs: Some(190),
                source: "https://youtube.com/watch?v=abc".into(),
                thumbnail_url: Some("https://i.ytimg.com/vi/abc/mqdefault.jpg".into()),
            },
        )
        .expect("add track");

        let all = db.list_playlists().expect("list playlists");
        assert_eq!(all.len(), 1);
        assert_eq!(all[0].tracks.len(), 1);
        assert_eq!(all[0].tracks[0].title, "Sunny Acoustic");

        db.delete_playlist(pl.id).expect("delete playlist");
        assert!(db.list_playlists().expect("list empty").is_empty());
    }
}
