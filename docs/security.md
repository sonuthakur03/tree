# Security Review (`docs/security.md`)
**Owner:** `tara` / `vex` (QA & Security, Read-Only on Code) | **Status:** Baseline Threat Model + Phases 0–6 Audits + Sprint 2 Security Controls + Sprint 3 Audit

## Threat Model & Mandatory Controls
1. **Loopback IPC (`127.0.0.1:17321`):** Must bind strictly to `127.0.0.1` (never `0.0.0.0`) so LAN devices cannot query or mutate Focus Mode state.
2. **Path Traversal (Notes & Screenshots):** Canonicalize user-selected root directories (`std::fs::canonicalize`) and verify every read/write target starts with that root prefix.
3. **Subprocess Injection (`yt-dlp`):** Always pass arguments via `std::process::Command::arg(...)` (never shell interpolation via `cmd /C`).
4. **Process Blocker Safety:** Maintain an immutable OS protection allowlist (`csrss.exe`, `wininit.exe`, `services.exe`, `lsass.exe`, `svchost.exe`, `dwm.exe`, `explorer.exe`, `System`) so Focus Mode can never terminate critical Windows processes.
5. **Local Privacy:** Zero external telemetry; Ollama traffic stays strictly on `127.0.0.1:11434`.

## Phase 0 Audit
- **Toolchain & Linker Gap:** `link.exe` and `vswhere` are not present (VS 2022 C++ Build Tools not yet installed). This blocks Phase 1 Rust/Tauri compilation (`TC-0.2` FAIL / BLOCKED) and must be resolved via official Visual Studio 2022 Build Tools installer before `cargo build`.
- **Package Provenance:** `yt-dlp` (`v2026.12.12`), `FFmpeg` (`vN-129398-gbfce5ca571-20261129` / `9.1-full_build-www.gyan.dev`), `Deno` (`v2.9.9`), `Ollama` (`v0.40.22`), and `Rustup` (`v1.29.3`) were installed from official `winget` sources (`task-164`, `11m0s`, exit code `0`) with `winget` hash verification.
- **Ollama Loopback Enforcement:** Ollama (`v0.40.22`) is installed (`3471.57 MB` in `C:\Users\Acer\AppData\Local\Programs\Ollama`, `0 MB` / `2535 bytes` in `C:\Users\Acer\.ollama` with no weights pulled). When the Ollama service is started and tested (`TC-0.4`), verify it binds strictly to `127.0.0.1:11434` (never `0.0.0.0`).

## Phase 1 Audit (Core Sidebar Shell, Edge Docking & Zero-Slop UI)
- **Tauri Config & CSP (`src-tauri/tauri.conf.json`):** `app.withGlobalTauri` is `false` (no global `window.__TAURI__` exposure; frontend imports `@tauri-apps/api/core` and `@tauri-apps/api/event` explicitly). `app.security.csp` is set to `"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:"`, blocking external script, frame, and network origins.
- **Least-Privilege Capabilities (`src-tauri/capabilities/default.json`):** Scoped strictly to `windows: ["main"]` with only `"core:default"` permission (no `fs:*`, `shell:*`, `http:*`, or `process:*` webview capabilities).
- **SQLite Persistence & Path Validation (`src-tauri/src/db/mod.rs`, `src-tauri/src/db/schema.sql`):**
  - `schema.sql` enables `PRAGMA journal_mode = WAL;`, `PRAGMA foreign_keys = ON;`, and `PRAGMA busy_timeout = 5000;`.
  - `get_settings` and `update_settings` use static/parameterized SQLite queries (`params![json, now]`), preventing SQL injection.
  - `update_settings` rejects empty strings, `".."`, `'/'`, and `'\\'` in `inbox_note_filename` with `AppError::Validation` (verified by `rejects_path_traversal_in_inbox_filename`).
  - *Phase 3/5 Follow-Up Note:* `notes_vault_dir` and `screenshot_dir` are currently stored as configuration strings; `std::fs::canonicalize` + root-prefix containment checks must be enforced when Phase 3 (Notes) and Phase 5 (Screenshots) introduce filesystem read/write commands.
- **Panic-Free IPC & Error Handling (`src-tauri/src/lib.rs`, `src-tauri/src/window.rs`, `src-tauri/src/error.rs`):**
  - All four Tauri commands (`window_get_state`, `toggle_sidebar_dock`, `settings_get`, `settings_update`) return `Result<_, AppError>` with zero `unwrap()` or `expect()` on fallible runtime IPC paths; mutex poisoning maps to `AppError::Database` / `AppError::Window`.
  - `setup_tray` maps menu/icon/builder failures to `AppError::Window` and uses `win.is_visible().unwrap_or(true)` for non-panicking visibility checks. Only the top-level `tauri::Builder::run` entry point uses `.expect(...)`.
  - `src/App.tsx` renders no `dangerouslySetInnerHTML` and surfaces IPC errors via React `errorMsg` state.

## Phase 2 Audit (Timer, RSS News & Stock Ticker)
- **RSS Feed URL Validation (`src-tauri/src/feeds.rs`, `src-tauri/src/lib.rs`):**
  - `validate_http_url` trims input and enforces `https://` or `http://` prefixes, rejecting `file://`, `javascript:`, `data:`, and other non-HTTP(S) schemes with `AppError::Validation` (verified by `validates_feed_urls_and_stock_symbols`).
  - Applied on `news_add_feed` and on explicit `feeds` overrides passed to `fetch_news`.
- **Stock Symbol Validation (`src-tauri/src/feeds.rs`, `src-tauri/src/lib.rs`):**
  - `validate_stock_symbol` trims, uppercases, caps length at `1..=16`, and restricts characters strictly to ASCII alphanumeric plus `-`, `.`, and `^` (verified by `validates_feed_urls_and_stock_symbols`).
  - Prevents path/query injection (`/`、`?`、`&`、`#`, spaces) when interpolating into `https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?range=1d&interval=1d`. Applied in `stocks_add_symbol`, `stocks_remove_symbol`, and `fetch_stocks`.
- **HTTP Client Hardening (`src-tauri/Cargo.toml`, `src-tauri/src/lib.rs`):**
  - `reqwest` (`0.12`) is configured with `default-features = false` and `features = ["rustls-tls", "json"]` (pure-Rust TLS via `rustls-tls`, no OpenSSL).
  - `reqwest::Client::builder()` in `run()` sets `.timeout(Duration::from_secs(8))` and `.user_agent("TreeSidebar/0.1")`.
- **SQLite Parameterization (`src-tauri/src/db/mod.rs`, `src-tauri/src/lib.rs`):**
  - All Phase 2 queries (`insert_timer_session`, `list_timer_sessions`, `list_rss_feeds`, `add_rss_feed`, `remove_rss_feed`, `update_rss_cache`, `load_cached_news`, `list_stock_watchlist`, `add_stock_symbol`, `remove_stock_symbol`, `update_stock_quote`, `load_cached_quote`) use parameterized `params![...]` bindings. `timer_list_sessions` caps `limit` at `.min(100)`.
- **Timer State & UI Safety (`src-tauri/src/timer.rs`, `src/components/TimerPanel.tsx`):**
  - `TimerController` uses `Arc<Mutex<InnerTimer>>` with generation counters (`generation: u64`) so stale tick loops exit cleanly on pause/reset/restart, rejects 0-second custom timers (`rejects_zero_second_custom_timer`), and maps mutex poisoning to `AppError::Internal`.
  - `TimerPanel.tsx` renders all state/labels/errors as React text nodes with no `dangerouslySetInnerHTML`.
- **OPEN FINDING — Untrusted RSS `<link>` Scheme Risk (`src/components/NewsPanel.tsx`, `src-tauri/src/feeds.rs`):**
  - **Severity:** Medium (XSS / unsafe scheme navigation on click).
  - **Detail:** `parse_rss_or_atom` extracts `<link>` text / `href` attributes from untrusted RSS/Atom XML into `NewsItem.link` without validating `http://`/`https://`, and `NewsPanel.tsx` renders `<a href={item.link} target="_blank" rel="noreferrer">` directly. A malicious or compromised feed could supply `javascript:...`, `data:...`, or `file:///...` in `item.link`.
  - **Recommended Remediation:** Validate/sanitize `item.link` with `validate_http_url` in `parse_rss_or_atom` (dropping or clearing non-HTTP(S) links) and/or guard `href` in `NewsPanel.tsx` so only `^https?://` URLs are rendered as clickable links.

## Phases 3–6 Audit (Notes, Music, Focus Mode, Screenshot, MV3 Extension & Local Ollama AI)

### Phase 3: Markdown Notes & Global Hotkey Clip (`src-tauri/src/notes.rs`, `src-tauri/src/lib.rs`)
- **Path Canonicalization & Traversal Guards (`resolve_safe_note_path`):**
  - Trims input and rejects empty targets (`AppError::Validation`) and any `".."` component (`AppError::PathTraversal`).
  - Canonicalizes the vault root via `ensure_canonical_root` (`fs::create_dir_all` + `fs::canonicalize`), resolves/creates the target parent directory, canonicalizes the parent (`fs::canonicalize`), and enforces `canon_parent.starts_with(&canon_root)` before returning the `.md` path.
  - Enforced across `read_note`, `write_note`, `delete_note`, and `append_clip` (verified offline by `notes_crud_and_clip_persist_on_disk` and `rejects_path_traversal_outside_vault`).
- **Global Hotkey Clipboard Capture (`src-tauri/src/lib.rs`):**
  - `CommandOrControl+Shift+S` reads clipboard text via `arboard::Clipboard` and appends to `settings.inbox_note_filename` through `append_clip` (which routes through `resolve_safe_note_path`).

### Phase 4: Music Player & `yt-dlp` Integration (`src-tauri/src/music.rs`, `src-tauri/src/lib.rs`)
- **Subprocess Injection Prevention:**
  - `search_yt_dlp` validates a non-empty query, clamps `limit` to `1..=10`, and invokes `Command::new("yt-dlp")` with a typed argument slice (`--dump-json`, `--flat-playlist`, `--no-warnings`, `ytsearch{count}:{clean}`), avoiding any shell interpolation (`cmd /C`).
  - `download_yt_audio` validates an `http://` or `https://` URL prefix and invokes `Command::new("yt-dlp")` with typed arguments, writing into `cache_dir` (`data_dir/music_cache`).
  - Verified offline by `parses_yt_dlp_json_line_offline` and `clamps_volume_and_manages_queue`.
- **Remaining Risk — Unsandboxed Local Audio Path (`MusicController::play`):**
  - **Severity:** Low.
  - **Detail:** When `TrackKind::Local` is selected, `MusicController::play` constructs `PathBuf::from(&source)` and opens it for read-only audio decoding (`File::open` + `rodio::Decoder::new`) after checking `p.exists() && p.is_file()`, without restricting `source` to a designated music directory or canonicalized root.
  - **Recommended Remediation:** Canonicalize and confine `TrackKind::Local` paths to a user-configured music folder (or validate audio file extensions) if untrusted callers can invoke `music_play`.

### Phase 5: Focus Mode, Loopback IPC, Screenshot & MV3 Extension (`src-tauri/src/focus.rs`, `extension/`)
- **Immutable OS Process Protection (`PROTECTED_PROCESSES`):**
  - `PROTECTED_PROCESSES` protects 16 critical Windows, WebView2, Sidebar, and Ollama processes (`system`, `registry`, `smss.exe`, `csrss.exe`, `wininit.exe`, `services.exe`, `lsass.exe`, `svchost.exe`, `dwm.exe`, `explorer.exe`, `winlogon.exe`, `fontdrvhost.exe`, `tree-sidebar.exe`, `msedgewebview2.exe`, `ollama.exe`, `ollama app.exe`).
  - `FocusController::start` rejects any blocklist rule matching a protected process (`AppError::ProtectedProcess`), and `should_block_process` returns `false` for protected processes in both `Blocklist` and `Allowlist` modes (verified by `protected_process_is_never_blocked`, `blocks_matching_apps_in_blocklist_mode`, and `rejects_starting_focus_with_protected_process`).
- **Loopback-Only HTTP IPC Server (`spawn_loopback_server`):**
  - Binds strictly to `TcpListener::bind("127.0.0.1:17321")` (never `0.0.0.0`).
  - Exposes read-only `GET /health` and `GET /focus-state` endpoints with `Cache-Control: no-store`; all other paths return `404 Not Found`.
  - *Minor Risk:* Responses include `Access-Control-Allow-Origin: *`, allowing any local browser origin to read `/health` and `/focus-state` (read-only). Consider restricting CORS to the extension origin if stricter isolation is needed.
- **Chrome/Brave MV3 Extension (`extension/manifest.json`, `extension/service-worker.js`):**
  - Uses `"manifest_version": 3` with minimal permissions (`["tabs", "alarms", "storage"]`) and `host_permissions` scoped strictly to `["http://127.0.0.1:17321/*"]`.
  - `service-worker.js` uses `async`/`await` throughout, contains zero `eval()` or dynamic code execution, and only evaluates `http://` and `https://` tab URLs (ignoring internal browser pages and `blocked.html`).
- **Remaining Risk — Full-Screen Default in `capture_screen_png` (`src-tauri/src/focus.rs`):**
  - **Severity:** Low / Privacy.
  - **Detail:** `capture_screen_png` canonicalizes `save_dir` and verifies `out_path.starts_with(&canon_dir)` before writing `tree_snap_{now}.png`, but when `region` is `None` (no region coordinates passed), `win32_capture_rgba` captures the **entire primary screen** (`SM_CXSCREEN` × `SM_CYSCREEN`). Additionally, `capture_region_screenshot` accepts an optional `save_dir` override from IPC.
  - **Recommended Remediation:** Ensure the UI always passes explicit `ScreenRegion` bounds for region captures and consider requiring user confirmation or restricting `save_dir` overrides to `Pictures/TreeSnaps`.

### Phase 6: Local Ollama AI (`src-tauri/src/ai.rs`, `src-tauri/src/lib.rs`)
- **Loopback-Only Endpoint (`OLLAMA_ENDPOINT`):**
  - Hardcoded to `"http://127.0.0.1:11434"` (`health_check` calls `/api/tags`; `stream_chat` posts to `/api/chat` with `stream: true` and supports cancellation via `tokio::sync::watch`). Zero external cloud AI endpoints or telemetry.
  - Verified offline by `parses_ollama_tags_and_stream_chunks_offline`.
- **Operational Note:** `reqwest::Client::builder()` in `lib.rs` sets a global `30s` request timeout; slow CPU-bound Ollama models may hit this timeout if the first token takes longer than 30 seconds.

## Sprint 2 Security Controls (v0.1.0 Live Findings & Planning)
1. **Gemini / Cloud API Key Hygiene (`tree.db` / `.env`):**
   - User-supplied Gemini / Cloud API keys must be stored locally in `tree.db` (`app_settings`) or `.env` (explicitly gitignored), and must never be hardcoded in source files or committed to GitHub.
   - Keys are transmitted strictly over HTTPS (`reqwest` with `rustls-tls`) and only when the user explicitly selects Cloud AI mode; Local Ollama mode (`127.0.0.1:11434`) remains zero-egress by default.
   - UI inputs for API keys must mask the key (`type="password"`) and never log the raw secret in console output, error messages, or Tauri IPC payloads beyond local settings persistence.
2. **Silent Subprocess (`CREATE_NO_WINDOW`):**
   - On Windows, `Command::new("yt-dlp")` uses `.creation_flags(0x08000000)` (`CREATE_NO_WINDOW`) via `std::os::windows::process::CommandExt` to suppress transient CMD console popups during search and audio download.
   - `CREATE_NO_WINDOW` only controls window visibility and does **not** relax argument-array injection safety: all arguments must continue to be passed via `.arg(...)` / `.args([...])` (never `cmd /C` shell interpolation).

## Sprint 3 Audit (Wider Botanical UI, Offline MP3 Library & Playlists, Hybrid Gemini + Ollama AI)
Verified against `src-tauri/src/window.rs`, `src-tauri/src/music.rs`, `src-tauri/src/db/mod.rs`, `src-tauri/src/db/schema.sql`, `src-tauri/src/ai.rs`, `src-tauri/src/lib.rs`, `src-tauri/tauri.conf.json`, `src-tauri/capabilities/default.json`, and `src/` (`task-567`: `npm run build` `1.95s`, `cargo fmt --check` exit `0`, `cargo clippy -- -D warnings` `0` warnings, `cargo test` `20 passed; 0 failed` in `0.02s`, release `tree-sidebar.exe` `18,149,888` bytes in `1m 05s`).

1. **Offline MP3 Downloads & Directory Canonicalization (`src-tauri/src/music.rs`, `src-tauri/src/lib.rs`):**
   - `download_track_permanently` and `list_downloaded_tracks` both invoke `std::fs::create_dir_all(download_dir)` followed by `std::fs::canonicalize(download_dir)` (`AppError::InvalidPath` on failure) before writing or enumerating files inside `canon_dir`.
   - `download_track_permanently` validates that the source URL starts with `https://` or `http://` (`AppError::Validation` otherwise), targets `canon_dir.join("%(title)s [%(id)s].%(ext)s")`, and invokes `yt-dlp` via typed `cmd.args([...])`.
   - `list_downloaded_tracks` iterates `std::fs::read_dir(&canon_dir)`, ignores non-files (`!path.is_file()`), and restricts enumerated extensions to `mp3`, `m4a`, `flac`, `wav`, and `ogg`.
   - *Remaining Low Risks & Recommendations:*
     - `resolve_music_download_root` (`src-tauri/src/lib.rs`) allows an optional IPC `save_dir` override (similar to `capture_region_screenshot`) and `download_track_permanently` builds `TrackResult.source` from `yt-dlp`'s `--print after_move:filepath` output without re-canonicalizing and asserting `canon_path.starts_with(&canon_dir)`. Recommend restricting arbitrary `save_dir` overrides and validating post-move path containment inside `canon_dir`.
     - `MusicController::play` (`TrackKind::Local`) still opens arbitrary existing files (`p.exists() && p.is_file()`) without confining paths to the music download directory (carried forward from Phase 4).
     - `std::fs::canonicalize` on Windows yields `\\?\` verbatim paths; confirm `yt-dlp` + `ffmpeg` handle `\\?\` output paths cleanly during live manual testing (`TC-8.2`).

2. **Silent Subprocess Execution (`CREATE_NO_WINDOW`, `src-tauri/src/music.rs`):**
   - `apply_no_window` sets `cmd.creation_flags(0x0800_0000)` (`CREATE_NO_WINDOW`) under `#[cfg(target_os = "windows")]` on all three `Command::new("yt-dlp")` call sites: `search_yt_dlp`, `download_yt_audio`, and `download_track_permanently`.
   - All `yt-dlp` invocations pass arguments exclusively via typed `cmd.args([...])` slices (zero `cmd /C` shell interpolation). `search_yt_dlp` prefixes queries with `ytsearch{fetch_count}:{clean}` and the download functions require `http://`/`https://` prefixes, preventing leading-`-` CLI flag injection.
   - `rank_official_tracks` performs pure in-memory duration filtering (`30..=900` seconds when present) and title/artist scoring with zero network or shell side effects (verified by `ranks_official_topic_artists_above_noise`).

3. **Hybrid Gemini HTTPS Header Auth & Low-RAM Ollama Fallback (`src-tauri/src/ai.rs`, `src-tauri/src/lib.rs`, `src-tauri/src/db/mod.rs`, `src/components/AiPanel.tsx`):**
   - `call_gemini_once` posts to `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent` (`GEMINI_API_BASE`) over `reqwest` (`rustls-tls`, `30s` timeout) and transmits `gemini_api_key` strictly via `.header("x-goog-api-key", api_key)` — **not** in the URL query string.
   - `call_gemini_once` maps transport/status/parse errors to generic strings (`"Network error"`, `"HTTP {status}"`, `"Read error"`, `"Empty Gemini response"`) without leaking `gemini_api_key` in error events or UI messages.
   - `AiPanel.tsx` masks the API key field using `<input type="password" ...>` and `db::update_settings` trims blank keys to `None` while restricting `ai_provider` to `"gemini"` or `"ollama"`.
   - When `provider == "gemini"` lacks a key or returns an error, `AiController::stream_chat` emits a fallback notice and routes to loopback-only Ollama (`http://127.0.0.1:11434/api/chat`) using `fallback_model` (`settings.default_ai_model`, default `qwen2.5:3b`) with `keep_alive: "2m"` and `options.num_ctx: 2048` (verified offline by `parses_gemini_generate_content_response_offline` and `parses_ollama_tags_and_stream_chunks_offline`).
   - *Remaining Low Risks & Recommendations:*
     - `call_gemini_once` formats `{GEMINI_API_BASE}/{model}:generateContent` without validating `model` characters (including free-text `Custom model ID...` input in `AiPanel.tsx`). Recommend validating `model` against `[A-Za-z0-9._:-]+` (`AppError::Validation`) to reject `/`, `?`, `#`, or `..` path/query characters.
     - `gemini_api_key` is stored as JSON inside local `tree.db` (`app_local_data_dir`) and returned in `settings_get` IPC payloads rather than encrypted with Windows DPAPI/Credential Manager; acceptable for local-only user storage, with OS keyring encryption recommended for defense-in-depth.

4. **SQLite Playlist Parameterization & Cascade Integrity (`src-tauri/src/db/schema.sql`, `src-tauri/src/db/mod.rs`):**
   - `schema.sql` enforces `PRAGMA foreign_keys = ON;` and defines `music_playlists` and `music_playlist_tracks` with `playlist_id INTEGER NOT NULL REFERENCES music_playlists(id) ON DELETE CASCADE` and `kind TEXT NOT NULL CHECK (kind IN ('youtube', 'local'))`.
   - `create_playlist`, `list_playlists`, `add_track_to_playlist`, and `delete_playlist` execute parameterized `rusqlite::params![...]` queries (`?1`..`?8`), with `create_playlist` rejecting empty names via `AppError::Validation`.
   - Verified offline by `playlist_crud_and_cascade_delete`.

5. **Window Geometry, CSP & Frontend Hardening (`src-tauri/tauri.conf.json`, `src-tauri/src/window.rs`, `src-tauri/capabilities/default.json`, `src/`):**
   - `tauri.conf.json` configures `440×640` transparent undecorated window bounds with `withGlobalTauri: false` and strict CSP (`default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:`).
   - `capabilities/default.json` grants only `core:default`, `notification:default`, and `global-shortcut:default` scoped to `windows: ["main"]`.
   - `apply_window_dock_animated` (`window.rs`) runs a bounded 10-step (`14ms`/step) ease-out cubic transition between `440×640` expanded and `52×56` collapsed coordinates (verified by `dock_geometry_expanded_wider_centered` and `dock_geometry_collapsed_logo_tab_flush_to_edge`).
   - Zero `dangerouslySetInnerHTML` usages exist across `src/**/*.tsx`. (Phase 2 Medium finding on untrusted RSS `<link>` URL validation remains open.)
