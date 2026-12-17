# Phase 2 Technical Report: Study Timer, Async RSS News Aggregator & Stock Ticker

**Project Name:** Tree — A Local-Only, Ultra-Low-RAM Windows Desktop Sidebar for Distraction-Free Productivity and Private AI  
**Phase:** Phase 2 (Study Timer, RSS News & Stock Ticker)  
**Author:** Sonu Thakur / 6-2-927-110-2023  
**Department / Institution:** Faculty of Humanities and Social Sciences, Tribhuvan University, Swoyambhu International College  
**Academic Term:** VI/ III  
**Status:** Automated Lint & Offline Unit Tests PASS (`TC-2.1`, `TC-2.2`); Live GUI Notification & Network Fetch Verification Pending  

---

## Abstract

Phase 2 extends the **Tree** Tauri v2 desktop sidebar with two core productivity and information modules: a Rust-owned study timer (`FR-2`) and an offline-resilient RSS/Atom news aggregator paired with a public stock ticker (`FR-3`). Rather than relying on browser `setInterval` timers—which drift or throttle when a WebView2 window is collapsed—`TimerController` executes an authoritative 1-second Tokio async tick loop in Rust (`src-tauri/src/timer.rs`), using a monotonic `generation` counter to prevent stale tick loops on pause, resume, or reset, persisting completed sprints to SQLite (`timer_sessions`), and triggering native Windows desktop notifications at `00:00`. Concurrently, `src-tauri/src/feeds.rs` performs non-blocking HTTP requests via a hardened `reqwest::Client` (`rustls-tls`, 8 s timeout), parses RSS 2.0/Atom XML with `quick-xml` and Yahoo Finance v8 chart JSON with `serde_json`, and falls back to SQLite-cached entries (`rss_feeds`, `stock_watchlist`) whenever the host is offline or an upstream feed fails. Automated quality gates passed with `cargo fmt --check` exiting `0`, `cargo clippy -- -D warnings` reporting `0` warnings, and `cargo test` passing `9/9` hermetic offline unit tests. A Medium-severity security finding identified during Phase 2 review—untrusted `<link>` schemes in RSS/Atom payloads—was immediately remediated using `validate_http_url` in `feeds.rs` and an `https?://` guard in `NewsPanel.tsx`. Live Windows notification delivery (`TC-2.1`) and live network fetch rendering (`TC-2.2`) remain marked **MANUAL VERIFICATION REQUIRED** pending interactive execution via `npm run tauri dev`.

**Keywords:** Tauri v2, Rust, Tokio, Study Timer, Generation Counter, RSS/Atom, quick-xml, Yahoo Finance, SQLite Cache, Input Sanitization.

---

## I. Introduction & Phase 2 Objectives

Following the completion of Phase 1 (the `360 px` edge-docked sidebar shell, `44 × 220 px` collapsed pill, system tray integration, and WAL-mode SQLite persistence), **Phase 2** delivers the first two interactive user-facing modules inside the sidebar workspace: the **Timer** tab and the **News** tab.

The specific objectives of Phase 2 are:

1. **Authoritative Rust-Owned Timer (`FR-2`):** Implement Pomodoro presets (`25 min` work, `5 min` short break, `15 min` long break), a validated custom countdown (`> 0 s`), and a count-up stopwatch backed by a Tokio 1-second tick loop, Tauri event streaming (`"timer-tick"`, `"timer-completed"`), SQLite session logging (`timer_sessions`), and native Windows completion notifications via `tauri_plugin_notification`.
2. **Non-Blocking RSS/Atom & Stock Ticker (`FR-3`):** Implement configurable RSS 2.0 / Atom feed aggregation and public stock quote polling (Yahoo Finance v8 chart endpoint, zero API keys) on async Tokio tasks so network I/O never blocks the WebView2 UI thread.
3. **Offline-Resilient SQLite Caching:** Persist the latest successfully parsed RSS items (`rss_feeds.cached_items_json`) and stock quotes (`stock_watchlist`) in SQLite, automatically falling back to cached records with `from_cache: true` when offline or when individual feeds/symbols fail.
4. **Hermetic Offline Testability:** Decouple pure XML/JSON parsing and timer state transitions from network and OS notification side effects so `cargo test` runs deterministically without internet access.
5. **Input & Link Scheme Hardening:** Enforce strict HTTP(S) URL validation on RSS feeds and character-set validation on stock symbols, and sanitize untrusted feed `<link>` attributes before rendering clickable anchors in WebView2.

---

## II. System Design & Architecture

Phase 2 preserves the strict separation of concerns established in Phase 1: React components (`TimerPanel.tsx`, `NewsPanel.tsx`) render state and dispatch user intent over typed Tauri IPC, while Rust owns all timing, async networking, parsing, validation, and SQLite persistence.

- **Timer Concurrency (`TimerController`):** Wraps `InnerTimer` (`state`, `started_at_unix`, `generation: u64`) in `Arc<Mutex<InnerTimer>>`. Every state transition (`start`, `pause`, `resume`, `reset`, and completion inside `tick_once`) increments `generation`. Each spawned `tokio::time::interval(1s)` task passes its captured `gen` to `tick_once(gen)` and terminates immediately if `guard.generation != expected_gen`, eliminating double-tick race conditions without storing or aborting `JoinHandle`s across mutex boundaries.
- **Feed & Quote Pipeline (`feeds.rs` + `db/mod.rs`):** `fetch_news` and `fetch_stocks` iterate over enabled feeds/watchlist symbols using a shared `reqwest::Client` (`rustls-tls`, `8 s` timeout, `TreeSidebar/0.1` user agent). Successful responses update SQLite caches; failed requests record diagnostics (`failed_feeds`, `failed_symbols`) and fall back to `load_cached_news` / `load_cached_quote`.

### A. Phase 2 Architecture & Data Flow

```mermaid
flowchart LR
    classDef ui fill:#E3F2FD,stroke:#1565C0,stroke-width:2px,color:#0D47A1
    classDef rust fill:#E8F5E9,stroke:#2E7D32,stroke-width:2px,color:#1B5E20
    classDef ext fill:#FFF3E0,stroke:#EF6C00,stroke-width:2px,color:#E65100
    classDef store fill:#F3E5F5,stroke:#6A1B9A,stroke-width:2px,color:#4A148C

    subgraph Frontend["WebView2 UI (src/components/)"]
        TP["TimerPanel.tsx (tabular-nums UI)"]:::ui
        NP["NewsPanel.tsx (https?:// link guard)"]:::ui
    end

    subgraph TimerCore["Timer Subsystem (src-tauri/src/timer.rs)"]
        TC["TimerController (Arc Mutex InnerTimer + generation)"]:::rust
        TOK["Tokio 1s Interval Loop (spawn_tick_loop)"]:::rust
        NOTIF["Windows Desktop Notification (00:00)"]:::ext
    end

    subgraph FeedsCore["Feeds Subsystem (src-tauri/src/feeds.rs)"]
        VAL["validate_http_url & validate_stock_symbol"]:::rust
        REQ["reqwest Client (rustls-tls, 8s timeout)"]:::rust
        PARSE["quick-xml RSS/Atom & Yahoo JSON Parsers"]:::rust
        WEB["External RSS/Atom & Yahoo Finance v8 API"]:::ext
    end

    DB["DbState Mutex Connection (db/mod.rs)"]:::rust
    SQLite[("SQLite tree.db (timer_sessions, rss_feeds, stock_watchlist)")]:::store

    TP -- "invoke timer_start / pause / resume / reset" --> TC
    TC -- "spawn with gen token" --> TOK
    TOK -- "emit timer-tick & timer-completed" --> TP
    TOK -- "insert_timer_session" --> DB
    TOK -- "show notification" --> NOTIF

    NP -- "invoke fetch_news / fetch_stocks" --> VAL
    VAL --> REQ
    REQ <-->|"Async HTTP GET"| WEB
    REQ --> PARSE
    PARSE -- "Live OK: update cache" --> DB
    DB -. "Network Err: offline cache fallback" .-> NP
    PARSE -- "NewsFetchResult / StocksFetchResult" --> NP
    DB -- "Parameterized SQL" --> SQLite
```

---

## III. Implementation Summary

Phase 2 introduces two new Rust modules (`timer.rs`, `feeds.rs`), two React panels (`TimerPanel.tsx`, `NewsPanel.tsx`), and extends `db/mod.rs`, `lib.rs`, and `src/types/ipc.ts`.

### A. Backend Modules (`src-tauri/src/`)

| Module | Primary Responsibility | Key Symbols & Behavior |
|---|---|---|
| `src-tauri/src/timer.rs` | Authoritative timer & tick loop | Defines `TimerMode` (`PomodoroWork` 25m, `PomodoroShortBreak` 5m, `PomodoroLongBreak` 15m, `Custom`, `Stopwatch`), `TimerStatus`, `TimerStartRequest`, `TimerState`, `TimerSession`, and `TimerController`. Rejects `0 s` custom timers with `AppError::Validation`. `spawn_tick_loop` emits `"timer-tick"`, persists completed sessions via `DbState::insert_timer_session`, emits `"timer-completed"`, and fires `tauri_plugin_notification`. |
| `src-tauri/src/feeds.rs` | RSS/Atom & stock quote parsing + HTTP | Defines `RssFeed`, `NewsItem`, `FeedError`, `NewsFetchResult`, `StockWatchItem`, `StockQuote`, and `StocksFetchResult`. Implements `validate_http_url`, `validate_stock_symbol` (1–16 chars, ASCII alphanumeric + `-`, `.`, `^`), streaming `parse_rss_or_atom` (`quick-xml`, up to 15 items, sanitizing `<link>` via `validate_http_url`), `parse_yahoo_chart_quote`, `fetch_live_rss`, and `fetch_live_quote`. |
| `src-tauri/src/db/mod.rs` | Parameterized SQLite persistence & cache | Adds `insert_timer_session`, `list_timer_sessions`, `list_rss_feeds`, `add_rss_feed`, `remove_rss_feed`, `update_rss_cache`, `load_cached_news`, `list_stock_watchlist`, `add_stock_symbol`, `remove_stock_symbol`, `update_stock_quote`, and `load_cached_quote` using parameterized `params![...]` bindings. |
| `src-tauri/src/lib.rs` | Tauri IPC commands & HTTP client setup | Registers 12 Phase 2 commands (`timer_start`, `timer_pause`, `timer_resume`, `timer_reset`, `timer_get_state`, `timer_list_sessions`, `news_list_feeds`, `news_add_feed`, `news_remove_feed`, `fetch_news`, `stocks_list_watchlist`, `stocks_add_symbol`, `stocks_remove_symbol`, `fetch_stocks`). Caps `timer_list_sessions` limit at `.min(100)`. Initializes `reqwest::Client` (`8 s` timeout, `TreeSidebar/0.1`), `TimerController`, and `tauri_plugin_notification`. |

### B. Frontend Modules (`src/`)

| Module | Primary Responsibility | Key Symbols & Behavior |
|---|---|---|
| `src/types/ipc.ts` | TypeScript IPC contract | Adds `TimerMode`, `TimerStatus`, `TimerStartRequest`, `TimerState`, `TimerSession`, `RssFeed`, `NewsItem`, `FeedError`, `NewsFetchResult`, `StockWatchItem`, `StockQuote`, and `StocksFetchResult` matching Rust `#[serde(rename_all = "camelCase")]` payloads. |
| `src/components/TimerPanel.tsx` | Study timer UI | Hydrates `timer_get_state` and `timer_list_sessions` (`limit: 8`), subscribes to `"timer-tick"` and `"timer-completed"`, renders a `tabular-nums` `aria-live="polite"` display, preset buttons (`25m`, `5m`, `15m`, `Count Up`), custom minute input, optional session label, and recent completed sessions list. |
| `src/components/NewsPanel.tsx` | Markets & RSS UI | Manages stock watchlist (`stocks_add_symbol`, `stocks_remove_symbol`, `fetch_stocks`) and RSS feeds (`news_add_feed`, `news_remove_feed`, `fetch_news`), provides a `Load defaults` starter pack (`NVDA`, `AAPL`, `BTC-USD`, Hacker News, BBC World), indicates `(Cached)` state when offline fallback is active, and guards rendered `<a href>` links with `/^https?:\/\//i`. |

---

## IV. Quality & Security Verification

### A. Test Execution Summary (`docs/test-report.md`)

All automated Phase 2 formatting, linting, and hermetic offline unit tests (`TC-2.1` offline, `TC-2.2` offline) passed. Live Windows notification delivery (`TC-2.1`) and live network fetch/UI rendering (`TC-2.2`) require an interactive desktop session and are marked **MANUAL VERIFICATION REQUIRED**.

| Test ID | Description | Status | Measured Output |
|---|---|---|---|
| `TC-2.1` | Timer countdown + local notification at `00:00` | **PASS (Offline) / MANUAL VERIFICATION REQUIRED (Live Notification)** | `cargo fmt --check`: exit `0`; `cargo clippy -- -D warnings`: `0` warnings; `cargo test`: `9 passed; 0 failed` (`0.02 s`), including `timer_start_pause_resume_complete_and_reset` and `rejects_zero_second_custom_timer`. Live Windows desktop notification at `00:00` requires manual verification via `npm run tauri dev`. |
| `TC-2.2` | RSS news & public stock quotes render non-blocking | **PASS (Offline) / MANUAL VERIFICATION REQUIRED (Live Fetch)** | `cargo test`: `parses_rss_and_atom_feeds_offline`, `parses_yahoo_chart_quote_offline`, and `validates_feed_urls_and_stock_symbols` passed (`9 passed; 0 failed`, `0.02 s`). Live RSS/Atom & Yahoo Finance fetch + non-blocking UI render require manual verification via `npm run tauri dev`. |

### B. Security Audit & Immediate Remediation (`docs/security.md`)

Security verification conducted by QA/Security (`tara` / `vex`) confirmed the following Phase 2 controls and resolved one Medium-severity finding:

1. **Feed URL & Stock Symbol Validation (`feeds.rs`, `lib.rs`):** `validate_http_url` rejects `file://`, `javascript:`, `data:`, and other non-HTTP(S) schemes with `AppError::Validation`. `validate_stock_symbol` normalizes symbols to uppercase, enforces `1..=16` characters, and restricts characters to ASCII alphanumeric plus `-`, `.`, and `^`—preventing path/query injection when constructing Yahoo Finance chart URLs.
2. **HTTP Client & SQLite Hardening (`Cargo.toml`, `lib.rs`, `db/mod.rs`):** `reqwest` (`0.12`) uses pure-Rust TLS (`rustls-tls`, `default-features = false`) with an `8 s` request timeout. All Phase 2 SQLite reads and writes use parameterized `params![...]` bindings, and `timer_list_sessions` caps `limit` at `100`.
3. **Medium Finding & Immediate Fix — Untrusted RSS `<link>` Schemes (`feeds.rs`, `NewsPanel.tsx`):**
   - **Finding:** During Phase 2 audit, `tara` identified that `parse_rss_or_atom` initially extracted `<link>` text and Atom `href` attributes from untrusted RSS/Atom XML into `NewsItem.link` without scheme validation, and `NewsPanel.tsx` rendered `<a href={item.link}>` directly—exposing a potential `javascript:` / `data:` / `file:///` navigation risk on click.
   - **Immediate Remediation:** `parse_rss_or_atom` in `src-tauri/src/feeds.rs` now sanitizes every extracted link through `validate_http_url(&link).unwrap_or_default()`, dropping non-HTTP(S) schemes at parse time. As defense-in-depth, `src/components/NewsPanel.tsx` additionally guards anchor rendering with `item.link && /^https?:\/\//i.test(item.link)`, falling back to a plain `<span>` for non-HTTP(S) or empty links.

---

## V. Conclusion & Next Steps (Phase 3: Permanent Local Notes & Select-to-Save)

Phase 2 delivers a deterministic, Rust-owned study timer with SQLite session history and a non-blocking RSS/stock aggregator with offline SQLite caching. All automated Rust formatting, Clippy linting (`-D warnings`), and `9/9` offline unit tests pass, and the untrusted RSS `<link>` scheme finding has been remediated in both backend parsing and frontend rendering.

**Next Steps for Phase 3 (Permanent Local Notes & Select-to-Save):**
1. Complete manual live verification of `TC-2.1` (Windows desktop notification at `00:00`) and `TC-2.2` (live RSS/Yahoo Finance fetch in `NewsPanel.tsx`) via `npm run tauri dev`.
2. Implement **Local Markdown Notes (`FR-4`, `TC-3.1`):** Plain `.md` file CRUD inside a user-chosen vault directory (`notes_vault_dir`), SQLite metadata indexing (`notes_index`), and strict `std::fs::canonicalize` + root-prefix path-traversal guards.
3. Implement **Global Select-to-Save Hotkey (`FR-4`, `TC-3.2`):** Register a global Windows shortcut to capture selected text from any active application and append it cleanly to the configured inbox Markdown note.

---

## VI. References

[1] Tauri Apps, "Tauri v2 Notification Plugin & Event System," `[TODO: verify exact URL and access date, e.g., https://v2.tauri.app/plugin/notification/]`.  
[2] Tokio Contributors, "Tokio Asynchronous Runtime (`tokio::time::interval`)," `[TODO: verify exact URL and access date, e.g., https://tokio.rs/]`.  
[3] quick-xml Contributors, "quick-xml: High-Performance Streaming XML Reader/Writer for Rust," `[TODO: verify exact URL and access date, e.g., https://github.com/tafia/quick-xml]`.  
[4] reqwest Contributors, "reqwest: Ergonomic Rust HTTP Client (`rustls-tls`)," `[TODO: verify exact URL and access date, e.g., https://github.com/seanmonstar/reqwest]`.  
