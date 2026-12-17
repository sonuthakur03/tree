# IPC & Local API Contract (`docs/ipc-api.md`)

**Owners:** `rohan` (Rust & Tauri Backend) & `kael` (Frontend & MV3 Extension)  
**Status:** Agreed Contract (v1.0)  
**Target Stack:** Tauri v2 (`src-tauri/`), TypeScript (`src/`), SQLite (`rusqlite`), Loopback HTTP (`127.0.0.1:17321`)

---

## 0. Serialization & Naming Conventions

1. **Tauri v2 Command Arguments:** Tauri v2 maps `camelCase` keys in TypeScript `invoke("command_name", { ... })` payloads to `snake_case` Rust function parameters. Both sides below are shown explicitly.
2. **Structs & Enums:** All Rust IPC structs use `#[serde(rename_all = "camelCase")]` so TypeScript interfaces use idiomatic `camelCase` fields.
3. **Timestamps:** All Unix timestamps are 64-bit signed integers in **seconds** (`i64` in Rust, `number` in TS) unless suffixed with `_ms`.
4. **Path Safety:** All filesystem paths (`notes_*`, `capture_region_screenshot`, local `music_play`) are canonicalized by Rust (`std::fs::canonicalize`) and verified to stay inside the user-configured root directory.

---

## 1. Typed `AppError` Serialization

Every Tauri command returns `Result<T, AppError>`.

### Rust (`src-tauri/src/error.rs`)
```rust
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, thiserror::Error)]
#[serde(tag = "code", content = "message", rename_all = "SCREAMING_SNAKE_CASE")]
pub enum AppError {
    #[error("Invalid path: {0}")]
    InvalidPath(String),

    #[error("Path traversal rejected: {0}")]
    PathTraversal(String),

    #[error("Resource not found: {0}")]
    NotFound(String),

    #[error("Invalid input: {0}")]
    Validation(String),

    #[error("Database error: {0}")]
    Database(String),

    #[error("Filesystem I/O error: {0}")]
    Io(String),

    #[error("Network request failed: {0}")]
    Network(String),

    #[error("Media engine / yt-dlp error: {0}")]
    Media(String),

    #[error("Focus Mode OS hook error: {0}")]
    FocusHook(String),

    #[error("Protected system process cannot be modified: {0}")]
    ProtectedProcess(String),

    #[error("Screenshot capture failed: {0}")]
    Screenshot(String),

    #[error("Ollama AI service unavailable or failed: {0}")]
    Ollama(String),

    #[error("Window operation failed: {0}")]
    Window(String),

    #[error("Internal error: {0}")]
    Internal(String),
}
```

### TypeScript (`src/types/ipc.ts`)
```ts
export type AppErrorCode =
  | "INVALID_PATH"
  | "PATH_TRAVERSAL"
  | "NOT_FOUND"
  | "VALIDATION"
  | "DATABASE"
  | "IO"
  | "NETWORK"
  | "MEDIA"
  | "FOCUS_HOOK"
  | "PROTECTED_PROCESS"
  | "SCREENSHOT"
  | "OLLAMA"
  | "WINDOW"
  | "INTERNAL";

export interface AppError {
  code: AppErrorCode;
  message: string;
}
```

---

## 2. Tauri v2 IPC Commands & Events

### 2.1 Window Dock / Collapse & App Settings

#### Shared Types
```rust
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum DockEdge {
    Left,
    Right,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowState {
    pub edge: DockEdge,
    pub collapsed: bool,
    pub width_px: u32,
    pub always_on_top: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub dock_edge: DockEdge,
    pub notes_vault_dir: Option<String>,
    pub inbox_note_filename: String,
    pub screenshot_dir: Option<String>,
    pub toggle_hotkey: String,
    pub clip_hotkey: String,
    pub default_ai_model: String,
    pub timer_chime_enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct AppSettingsPatch {
    pub dock_edge: Option<DockEdge>,
    pub notes_vault_dir: Option<String>,
    pub inbox_note_filename: Option<String>,
    pub screenshot_dir: Option<String>,
    pub toggle_hotkey: Option<String>,
    pub clip_hotkey: Option<String>,
    pub default_ai_model: Option<String>,
    pub timer_chime_enabled: Option<bool>,
}
```

```ts
export type DockEdge = "left" | "right";

export interface WindowState {
  edge: DockEdge;
  collapsed: boolean;
  widthPx: number;
  alwaysOnTop: boolean;
}

export interface AppSettings {
  dockEdge: DockEdge;
  notesVaultDir: string | null;
  inboxNoteFilename: string;
  screenshotDir: string | null;
  toggleHotkey: string;
  clipHotkey: string;
  defaultAiModel: string;
  timerChimeEnabled: boolean;
}

export type AppSettingsPatch = Partial<AppSettings>;
```

#### Commands
| Command | Rust Signature | TypeScript `invoke` Signature |
|---|---|---|
| `toggle_sidebar_dock` | `toggle_sidebar_dock(edge: DockEdge, collapsed: bool) -> Result<WindowState, AppError>` | `invoke<WindowState>("toggle_sidebar_dock", { edge, collapsed })` |
| `window_get_state` | `window_get_state() -> Result<WindowState, AppError>` | `invoke<WindowState>("window_get_state")` |
| `settings_get` | `settings_get() -> Result<AppSettings, AppError>` | `invoke<AppSettings>("settings_get")` |
| `settings_update` | `settings_update(patch: AppSettingsPatch) -> Result<AppSettings, AppError>` | `invoke<AppSettings>("settings_update", { patch })` |

---

### 2.2 Notes FS + Global Select-to-Save

#### Shared Types
```rust
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteMeta {
    pub id: i64,
    pub title: String,
    pub path: String,
    pub tags: Vec<String>,
    pub size_bytes: u64,
    pub created_at_unix: i64,
    pub updated_at_unix: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteClipEvent {
    pub path: String,
    pub preview: String,
    pub saved_at_unix: i64,
}
```

```ts
export interface NoteMeta {
  id: number;
  title: string;
  path: string;
  tags: string[];
  sizeBytes: number;
  createdAtUnix: number;
  updatedAtUnix: number;
}

export interface NoteClipEvent {
  path: string;
  preview: string;
  savedAtUnix: number;
}
```

#### Commands & Events
| Command | Rust Signature | TypeScript `invoke` Signature |
|---|---|---|
| `notes_list` | `notes_list(dir: Option<String>) -> Result<Vec<NoteMeta>, AppError>` | `invoke<NoteMeta[]>("notes_list", { dir })` |
| `notes_read` | `notes_read(path: String) -> Result<String, AppError>` | `invoke<string>("notes_read", { path })` |
| `notes_write` | `notes_write(path: String, content: String) -> Result<NoteMeta, AppError>` | `invoke<NoteMeta>("notes_write", { path, content })` |
| `notes_delete` | `notes_delete(path: String) -> Result<(), AppError>` | `invoke<void>("notes_delete", { path })` |
| `notes_append_clip` | `notes_append_clip(text: String, source_hint: Option<String>) -> Result<NoteMeta, AppError>` | `invoke<NoteMeta>("notes_append_clip", { text, sourceHint })` |

- **Event `notes-clip-saved`:** Emitted by Rust when the global Select-to-Save hotkey (`Ctrl+Shift+S`) succeeds. Payload: `NoteClipEvent`.

---

### 2.3 Study Timer (Pomodoro, Custom & Stopwatch)

#### Shared Types
```rust
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum TimerMode {
    PomodoroWork,
    PomodoroShortBreak,
    PomodoroLongBreak,
    Custom,
    Stopwatch,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum TimerStatus {
    Idle,
    Running,
    Paused,
    Completed,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TimerStartRequest {
    pub mode: TimerMode,
    pub duration_secs: Option<u32>,
    pub label: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TimerState {
    pub mode: TimerMode,
    pub status: TimerStatus,
    pub elapsed_secs: u32,
    pub target_secs: Option<u32>,
    pub label: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TimerSession {
    pub id: i64,
    pub mode: TimerMode,
    pub label: Option<String>,
    pub target_secs: Option<u32>,
    pub actual_secs: u32,
    pub completed: bool,
    pub started_at_unix: i64,
    pub ended_at_unix: i64,
}
```

```ts
export type TimerMode =
  | "pomodoro_work"
  | "pomodoro_short_break"
  | "pomodoro_long_break"
  | "custom"
  | "stopwatch";

export type TimerStatus = "idle" | "running" | "paused" | "completed";

export interface TimerStartRequest {
  mode: TimerMode;
  durationSecs?: number;
  label?: string;
}

export interface TimerState {
  mode: TimerMode;
  status: TimerStatus;
  elapsedSecs: number;
  targetSecs: number | null;
  label: string | null;
}

export interface TimerSession {
  id: number;
  mode: TimerMode;
  label: string | null;
  targetSecs: number | null;
  actualSecs: number;
  completed: boolean;
  startedAtUnix: number;
  endedAtUnix: number;
}
```

#### Commands & Events
| Command | Rust Signature | TypeScript `invoke` Signature |
|---|---|---|
| `timer_start` | `timer_start(req: TimerStartRequest) -> Result<TimerState, AppError>` | `invoke<TimerState>("timer_start", { req })` |
| `timer_pause` | `timer_pause() -> Result<TimerState, AppError>` | `invoke<TimerState>("timer_pause")` |
| `timer_resume` | `timer_resume() -> Result<TimerState, AppError>` | `invoke<TimerState>("timer_resume")` |
| `timer_reset` | `timer_reset() -> Result<TimerState, AppError>` | `invoke<TimerState>("timer_reset")` |
| `timer_get_state` | `timer_get_state() -> Result<TimerState, AppError>` | `invoke<TimerState>("timer_get_state")` |
| `timer_list_sessions` | `timer_list_sessions(limit: Option<u32>) -> Result<Vec<TimerSession>, AppError>` | `invoke<TimerSession[]>("timer_list_sessions", { limit })` |

- **Event `timer-tick`:** Emitted every 1,000 ms while running. Payload: `TimerState`.
- **Event `timer-completed`:** Emitted when a countdown finishes (triggers Windows notification + optional chime). Payload: `TimerSession`.

---

### 2.4 RSS News Aggregator & Stock Ticker

#### Shared Types
```rust
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RssFeed {
    pub id: i64,
    pub url: String,
    pub title: String,
    pub enabled: bool,
    pub last_fetched_unix: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewsItem {
    pub id: String,
    pub feed_url: String,
    pub feed_title: String,
    pub title: String,
    pub link: String,
    pub published_at_unix: Option<i64>,
    pub summary: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FeedError {
    pub feed_url: String,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewsFetchResult {
    pub items: Vec<NewsItem>,
    pub failed_feeds: Vec<FeedError>,
    pub from_cache: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StockWatchItem {
    pub id: i64,
    pub symbol: String,
    pub display_name: Option<String>,
    pub last_price: Option<f64>,
    pub last_change_pct: Option<f64>,
    pub updated_at_unix: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StockQuote {
    pub symbol: String,
    pub name: String,
    pub price: f64,
    pub change_abs: f64,
    pub change_pct: f64,
    pub currency: String,
    pub updated_at_unix: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StocksFetchResult {
    pub quotes: Vec<StockQuote>,
    pub failed_symbols: Vec<String>,
    pub from_cache: bool,
}
```

```ts
export interface RssFeed {
  id: number;
  url: string;
  title: string;
  enabled: boolean;
  lastFetchedUnix: number | null;
}

export interface NewsItem {
  id: string;
  feedUrl: string;
  feedTitle: string;
  title: string;
  link: string;
  publishedAtUnix: number | null;
  summary: string | null;
}

export interface FeedError {
  feedUrl: string;
  reason: string;
}

export interface NewsFetchResult {
  items: NewsItem[];
  failedFeeds: FeedError[];
  fromCache: boolean;
}

export interface StockWatchItem {
  id: number;
  symbol: string;
  displayName: string | null;
  lastPrice: number | null;
  lastChangePct: number | null;
  updatedAtUnix: number | null;
}

export interface StockQuote {
  symbol: string;
  name: string;
  price: number;
  changeAbs: number;
  changePct: number;
  currency: string;
  updatedAtUnix: number;
}

export interface StocksFetchResult {
  quotes: StockQuote[];
  failedSymbols: string[];
  fromCache: boolean;
}
```

#### Commands
| Command | Rust Signature | TypeScript `invoke` Signature |
|---|---|---|
| `news_list_feeds` | `news_list_feeds() -> Result<Vec<RssFeed>, AppError>` | `invoke<RssFeed[]>("news_list_feeds")` |
| `news_add_feed` | `news_add_feed(url: String, title: Option<String>) -> Result<RssFeed, AppError>` | `invoke<RssFeed>("news_add_feed", { url, title })` |
| `news_remove_feed` | `news_remove_feed(id: i64) -> Result<(), AppError>` | `invoke<void>("news_remove_feed", { id })` |
| `fetch_news` | `fetch_news(feeds: Option<Vec<String>>) -> Result<NewsFetchResult, AppError>` | `invoke<NewsFetchResult>("fetch_news", { feeds })` |
| `stocks_list_watchlist` | `stocks_list_watchlist() -> Result<Vec<StockWatchItem>, AppError>` | `invoke<StockWatchItem[]>("stocks_list_watchlist")` |
| `stocks_add_symbol` | `stocks_add_symbol(symbol: String) -> Result<StockWatchItem, AppError>` | `invoke<StockWatchItem>("stocks_add_symbol", { symbol })` |
| `stocks_remove_symbol` | `stocks_remove_symbol(symbol: String) -> Result<(), AppError>` | `invoke<void>("stocks_remove_symbol", { symbol })` |
| `fetch_stocks` | `fetch_stocks(symbols: Option<Vec<String>>) -> Result<StocksFetchResult, AppError>` | `invoke<StocksFetchResult>("fetch_stocks", { symbols })` |

---

### 2.5 Ad-Free Music Player (`yt-dlp` + `rodio`)

#### Shared Types
```rust
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum TrackKind {
    Youtube,
    Local,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackResult {
    pub id: String,
    pub kind: TrackKind,
    pub title: String,
    pub artist: String,
    pub duration_secs: Option<u32>,
    pub source: String, // YouTube URL/ID or canonical local file path
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum PlaybackStatus {
    Stopped,
    Loading,
    Playing,
    Paused,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaybackState {
    pub status: PlaybackStatus,
    pub current_track: Option<TrackResult>,
    pub position_secs: u32,
    pub duration_secs: Option<u32>,
    pub volume: f32, // 0.0 ..= 1.0
    pub queue: Vec<TrackResult>,
}
```

```ts
export type TrackKind = "youtube" | "local";

export interface TrackResult {
  id: string;
  kind: TrackKind;
  title: string;
  artist: string;
  durationSecs: number | null;
  source: string;
}

export type PlaybackStatus = "stopped" | "loading" | "playing" | "paused";

export interface PlaybackState {
  status: PlaybackStatus;
  currentTrack: TrackResult | null;
  positionSecs: number;
  durationSecs: number | null;
  volume: number;
  queue: TrackResult[];
}
```

#### Commands & Events
| Command | Rust Signature | TypeScript `invoke` Signature |
|---|---|---|
| `music_search` | `music_search(query: String, limit: Option<u8>) -> Result<Vec<TrackResult>, AppError>` | `invoke<TrackResult[]>("music_search", { query, limit })` |
| `music_play` | `music_play(source: String, kind: Option<TrackKind>, title: Option<String>, artist: Option<String>) -> Result<PlaybackState, AppError>` | `invoke<PlaybackState>("music_play", { source, kind, title, artist })` |
| `music_pause` | `music_pause() -> Result<PlaybackState, AppError>` | `invoke<PlaybackState>("music_pause")` |
| `music_resume` | `music_resume() -> Result<PlaybackState, AppError>` | `invoke<PlaybackState>("music_resume")` |
| `music_stop` | `music_stop() -> Result<PlaybackState, AppError>` | `invoke<PlaybackState>("music_stop")` |
| `music_volume` | `music_volume(volume: f32) -> Result<PlaybackState, AppError>` | `invoke<PlaybackState>("music_volume", { volume })` |
| `music_seek` | `music_seek(position_secs: u32) -> Result<PlaybackState, AppError>` | `invoke<PlaybackState>("music_seek", { positionSecs })` |
| `music_get_state` | `music_get_state() -> Result<PlaybackState, AppError>` | `invoke<PlaybackState>("music_get_state")` |
| `music_queue_add` | `music_queue_add(track: TrackResult) -> Result<PlaybackState, AppError>` | `invoke<PlaybackState>("music_queue_add", { track })` |
| `music_queue_next` | `music_queue_next() -> Result<PlaybackState, AppError>` | `invoke<PlaybackState>("music_queue_next")` |
| `music_queue_prev` | `music_queue_prev() -> Result<PlaybackState, AppError>` | `invoke<PlaybackState>("music_queue_prev")` |

- **Event `music-state`:** Emitted on play/pause/track-end/progress. Payload: `PlaybackState`.

---

### 2.6 Focus Mode & Region Screenshot

#### Shared Types
```rust
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum FocusModeType {
    Blocklist,
    Allowlist,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum FocusRuleKind {
    App,
    Domain,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FocusConfig {
    pub mode: FocusModeType,
    pub duration_mins: Option<u32>,
    pub apps: Vec<String>,
    pub domains: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FocusState {
    pub active: bool,
    pub mode: FocusModeType,
    pub apps: Vec<String>,
    pub domains: Vec<String>,
    pub ends_at_unix: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FocusRule {
    pub id: i64,
    pub kind: FocusRuleKind,
    pub value: String,
    pub mode: FocusModeType,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FocusRuleInput {
    pub kind: FocusRuleKind,
    pub value: String,
    pub mode: FocusModeType,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScreenshotResult {
    pub path: String,
    pub width: u32,
    pub height: u32,
    pub created_at_unix: i64,
}
```

```ts
export type FocusModeType = "blocklist" | "allowlist";
export type FocusRuleKind = "app" | "domain";

export interface FocusConfig {
  mode: FocusModeType;
  durationMins?: number;
  apps: string[];
  domains: string[];
}

export interface FocusState {
  active: boolean;
  mode: FocusModeType;
  apps: string[];
  domains: string[];
  endsAtUnix: number | null;
}

export interface FocusRule {
  id: number;
  kind: FocusRuleKind;
  value: string;
  mode: FocusModeType;
  enabled: boolean;
}

export interface FocusRuleInput {
  kind: FocusRuleKind;
  value: string;
  mode: FocusModeType;
  enabled: boolean;
}

export interface ScreenshotResult {
  path: string;
  width: number;
  height: number;
  createdAtUnix: number;
}
```

#### Commands & Events
| Command | Rust Signature | TypeScript `invoke` Signature |
|---|---|---|
| `focus_start` | `focus_start(config: FocusConfig) -> Result<FocusState, AppError>` | `invoke<FocusState>("focus_start", { config })` |
| `focus_stop` | `focus_stop() -> Result<FocusState, AppError>` | `invoke<FocusState>("focus_stop")` |
| `focus_get_state` | `focus_get_state() -> Result<FocusState, AppError>` | `invoke<FocusState>("focus_get_state")` |
| `focus_list_rules` | `focus_list_rules() -> Result<Vec<FocusRule>, AppError>` | `invoke<FocusRule[]>("focus_list_rules")` |
| `focus_save_rule` | `focus_save_rule(rule: FocusRuleInput) -> Result<FocusRule, AppError>` | `invoke<FocusRule>("focus_save_rule", { rule })` |
| `focus_delete_rule` | `focus_delete_rule(id: i64) -> Result<(), AppError>` | `invoke<void>("focus_delete_rule", { id })` |
| `capture_region_screenshot` | `capture_region_screenshot(save_dir: Option<String>) -> Result<ScreenshotResult, AppError>` | `invoke<ScreenshotResult>("capture_region_screenshot", { saveDir })` |

- **Event `focus-state-changed`:** Emitted when Focus Mode starts, stops, or expires. Payload: `FocusState`.

---

### 2.7 Local Uncensored AI (Ollama Streaming)

#### Shared Types
```rust
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ChatRole {
    System,
    User,
    Assistant,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatMessage {
    pub role: ChatRole,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OllamaStatus {
    pub available: bool,
    pub endpoint: String,
    pub models: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiTokenEvent {
    pub request_id: String,
    pub token: String,
    pub done: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiErrorEvent {
    pub request_id: String,
    pub error: AppError,
}
```

```ts
export type ChatRole = "system" | "user" | "assistant";

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

export interface OllamaStatus {
  available: boolean;
  endpoint: string;
  models: string[];
}

export interface AiTokenEvent {
  requestId: string;
  token: string;
  done: boolean;
}

export interface AiErrorEvent {
  requestId: string;
  error: AppError;
}
```

#### Commands & Events
| Command | Rust Signature | TypeScript `invoke` Signature |
|---|---|---|
| `ai_health_check` | `ai_health_check() -> Result<OllamaStatus, AppError>` | `invoke<OllamaStatus>("ai_health_check")` |
| `ai_chat_stream` | `ai_chat_stream(request_id: String, model: String, messages: Vec<ChatMessage>) -> Result<(), AppError>` | `invoke<void>("ai_chat_stream", { requestId, model, messages })` |
| `ai_chat_cancel` | `ai_chat_cancel(request_id: String) -> Result<(), AppError>` | `invoke<void>("ai_chat_cancel", { requestId })` |

- **Event `ai-token`:** Streamed incrementally from Ollama (`http://127.0.0.1:11434/api/chat`). Payload: `AiTokenEvent`.
- **Event `ai-error`:** Emitted if the active stream fails mid-response. Payload: `AiErrorEvent`.

---

## 3. SQLite Schema (`src-tauri/src/db/schema.sql`)

Database file: `<app_local_data_dir>/tree.db`.  
Connection pragmas on open:
```sql
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;
```

### Tables

```sql
-- 1. Notes metadata index (Markdown files live on disk in notes_vault_dir)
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

-- 2. Study timer completed/cancelled session log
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

-- 3. Focus Mode app & domain rules
CREATE TABLE IF NOT EXISTS focus_rules (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    kind            TEXT NOT NULL CHECK (kind IN ('app', 'domain')),
    value           TEXT NOT NULL,
    mode            TEXT NOT NULL CHECK (mode IN ('blocklist', 'allowlist')),
    enabled         INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
    created_at_unix INTEGER NOT NULL,
    UNIQUE (kind, value, mode)
);

-- 4. RSS/Atom feed subscriptions & offline cache metadata
CREATE TABLE IF NOT EXISTS rss_feeds (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    url               TEXT NOT NULL UNIQUE,
    title             TEXT NOT NULL,
    enabled           INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
    last_fetched_unix INTEGER,
    cached_items_json TEXT NOT NULL DEFAULT '[]'
);

-- 5. Stock ticker watchlist & last-known offline quote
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
```

---

## 4. Localhost Loopback HTTP API (`http://127.0.0.1:17321`)

Used exclusively by the **Chrome & Brave MV3 Extension** (`extension/`).

### Security & Binding Constraints
- **Bind Address:** `127.0.0.1:17321` strictly (never `0.0.0.0`).
- **Headers:** `Content-Type: application/json`, `Cache-Control: no-store`.
- **Origin Handling:** Allows loopback / `chrome-extension://*` requests; rejects non-loopback `Host` headers.

### Endpoints

#### `GET /health`
Verifies the Tree desktop sidebar is running and reachable.
- **Response `200 OK`:**
```json
{
  "ok": true,
  "version": "0.1.0"
}
```
- **TypeScript (`extension/`):**
```ts
export interface HealthResponse {
  ok: boolean;
  version: string;
}
```

#### `GET /focus-state`
Polled by the MV3 service worker (e.g., via `chrome.alarms` / `fetch`) to enforce URL blocking/allowing.
- **Response `200 OK`:**
```json
{
  "active": true,
  "mode": "blocklist",
  "domains": ["reddit.com", "youtube.com", "x.com"],
  "ends_at_unix": 1765947600
}
```
- **Field Definitions:**
  - `active` (`boolean`): Whether Focus Mode is currently enforcing URL rules.
  - `mode` (`"blocklist" | "allowlist"`): Rule evaluation strategy.
  - `domains` (`string[]`): Lowercased hostnames (e.g., `"reddit.com"` matches `reddit.com` and `*.reddit.com`).
  - `ends_at_unix` (`number | null`): Unix timestamp in seconds when Focus Mode auto-ends, or `null` for indefinite sessions.
- **TypeScript (`extension/`):**
```ts
export interface ExtensionFocusState {
  active: boolean;
  mode: "blocklist" | "allowlist";
  domains: string[];
  ends_at_unix: number | null;
}
```
