# Learning Log (`docs/learning-log.md`)
**Owner:** `leo` (Junior Developer & Learner) | **Status:** Initialized

> leo reads this file before every task and updates it after each phase with concepts, trade-offs, mistakes to avoid, and likely viva/defense questions.

## Phase Setup — Key Decisions
- **Why Tauri v2 instead of Electron or Next.js+Postgres?**
  - *Concept:* Tauri uses the OS-provided WebView2 engine instead of bundling Chromium + Node.js, and runs backend logic in compiled Rust.
  - *Viva Question:* "Why didn't you use Electron or a web server for a desktop sidebar?" -> *Answer:* Idle RAM stays around 40–70 MB instead of 300+ MB, and Rust gives direct Win32/filesystem/audio performance without a background database daemon.

---

## Phase 0: Environment & Runtime Setup

### 1. What Each Installed Tool Does
- **Rust Toolchain (`rustup`, `rustc`, `cargo`):**
  - `rustup`: The toolchain manager—installs, updates, and switches Rust compiler versions and compilation targets (such as `x86_64-pc-windows-msvc`).
  - `rustc`: The Rust compiler—turns `.rs` source files into native machine code.
  - `cargo`: The build system and package manager—resolves crates from `Cargo.toml`, compiles dependencies, and runs tests (`cargo test`), formatting (`cargo fmt`), and linting (`cargo clippy`).
- **Media & Audio Pipeline (`yt-dlp`, `ffmpeg`, `deno`):**
  - `yt-dlp`: Extracts audio/video stream metadata and downloads media streams from supported URLs without needing a full browser.
  - `ffmpeg`: Transcodes, remuxes, and normalizes audio/video streams (e.g., converting downloaded streams into formats/bitrates suitable for local playback or caching).
  - `deno`: A lightweight, sandboxed JavaScript/TypeScript runtime used by `yt-dlp` as an external JS engine when sites require executing dynamic signature/challenge scripts to resolve stream URLs.
- **Local AI Runtime (`ollama`):**
  - Runs quantized LLMs locally on CPU/GPU and exposes a local HTTP API (default `127.0.0.1:11434`), keeping prompts, notes, and context completely offline with zero cloud API cost.

### 2. Why `link.exe` (MSVC C++ Build Tools) Is Still Needed for `x86_64-pc-windows-msvc`
- `rustc` compiles Rust code into object files (`.obj`), **not** a finished Windows `.exe` or `.dll` on its own.
- On Windows, the `x86_64-pc-windows-msvc` target relies on Microsoft's native linker (`link.exe`) and Windows SDK import libraries (like `kernel32.lib`, `user32.lib`) from Visual Studio C++ Build Tools to link those object files, resolve Win32 API symbols, and produce the final native binary.
- Without `link.exe` on `PATH` (or discoverable via the VS Build Tools installation), `cargo build` fails at the linking step even though `rustc` itself is installed.

### 3. Common Mistakes to Avoid
- **Not refreshing `PATH` after `winget install`:** New terminals or existing shells won't see newly installed binaries (`cargo`, `yt-dlp`, `ffmpeg`, `deno`, `ollama`) until the shell is restarted or `PATH` is reloaded from the registry.
- **Pulling oversized LLM models on 16 GB RAM:** Pulling 14B–32B+ models (or unquantized weights) exhausts system/VRAM, triggers heavy disk swapping, and starves the desktop sidebar and browser. Stick to compact quantized models (e.g., 3B–8B Q4) that fit comfortably alongside the OS and WebView2.
- **Installing only `rustup` without MSVC Build Tools (or missing the C++ workload):** Causes `linker 'link.exe' not found` errors on the first `cargo build`.
- **Running `yt-dlp` without `ffmpeg` or `deno` on `PATH`:** Downloads may fail to merge/convert audio formats or fail to resolve JS-protected stream signatures.

### 4. Likely Viva Questions & Concise Answers
1. **Q: Why use `x86_64-pc-windows-msvc` instead of the GNU (`-gnu`) toolchain on Windows?**
   - **A:** `msvc` links natively against the Windows SDK and WebView2/Win32 libraries without needing a separate MinGW runtime DLL layer, which is the standard, best-supported target for Tauri v2 on Windows.
2. **Q: Why shell out to `yt-dlp` + `ffmpeg` + `deno` instead of re-implementing media extraction in Rust?**
   - **A:** Streaming platforms change extraction logic frequently; `yt-dlp` (backed by `deno` for JS challenges and `ffmpeg` for muxing/transcoding) is actively maintained and isolated as a replaceable external CLI boundary, keeping our Rust core small and focused.
3. **Q: How does `ollama` fit our offline-first, low-RAM constraint?**
   - **A:** Ollama runs models locally over loopback without cloud telemetry, and because it runs as an on-demand local service with selectable small quantized models (e.g., 3B–8B), the Tauri sidebar itself stays at ~40–70 MB idle RAM when AI isn't actively loaded.

---

## Phase 1: Core Sidebar Shell, Edge Docking & SQLite

### 1. What Was Built
- **Tauri v2 Edge Docking (`src-tauri/src/window.rs`, `src-tauri/src/lib.rs`):**
  - `WindowController` tracks `WindowState` (`edge`, `collapsed`, `width_px`, `always_on_top`) behind a `Mutex`.
  - `apply_window_dock` reads the active monitor's physical size and `scale_factor()` to convert to logical pixels, computes coordinates via `compute_dock_geometry`, and positions/resizes the `"main"` `WebviewWindow` with `set_always_on_top(true)`.
  - Exposed via `window_get_state` and `toggle_sidebar_dock` IPC commands (which also persists `dock_edge` to SQLite).
- **`44×220` Collapsed Pill vs. `360px` Expanded Shell (`src/App.tsx`, `src-tauri/src/window.rs`):**
  - Expanded mode docks full screen height at `EXPANDED_WIDTH_PX = 360`, with a 36px top status bar (`Snap L/R`, `Hide`), 36px 5-tab bar (`Notes`, `Music`, `Timer`, `News`, `AI`), scrollable workspace, and 44px mini-player footer.
  - Collapsed mode shrinks to a vertically centered `44×220` (`COLLAPSED_WIDTH_PX` × `COLLAPSED_HEIGHT_PX`) pill with an expand button, vertical `TREE` label, and Focus indicator.
  - Keyboard shortcuts in `App.tsx`: `Ctrl+Alt+D` flips between left/right edge; `Ctrl+1..5` switches tabs.
- **System Tray (`setup_tray` in `src-tauri/src/lib.rs`):**
  - Builds a tray icon (`Tree Sidebar`) with three menu items: `Show / Hide Tree`, `Expand Sidebar` (uncollapses and emits `"window-state-changed"` so React updates in sync), and `Quit Tree`.
- **SQLite WAL Persistence (`src-tauri/src/db/mod.rs`, `src-tauri/src/db/schema.sql`):**
  - `DbState::open` creates the app data directory if needed, opens `tree.db`, and executes `schema.sql`, enabling `PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = ON`, and `PRAGMA busy_timeout = 5000`.
  - `get_settings` and `update_settings` read/patch `AppSettings` as JSON in `app_settings`, with validation rejecting `..`, `/`, or `\` in `inbox_note_filename`.
- **Typed `AppError` (`src-tauri/src/error.rs`):**
  - Uses `thiserror::Error` and `#[serde(tag = "code", content = "message", rename_all = "SCREAMING_SNAKE_CASE")]` so Rust errors serialize cleanly across Tauri IPC as `{ code, message }` objects instead of panicking or returning opaque strings.

### 2. Core Concepts
- **Tauri IPC `invoke` (`camelCase` ↔ `snake_case`):**
  - Tauri's `#[tauri::command]` macro automatically maps `camelCase` keys passed from TypeScript `invoke("cmd", { myArg })` to `snake_case` Rust parameters (`my_arg`), while `#[serde(rename_all = "camelCase")]` on structs (`WindowState`, `AppSettings`, `AppSettingsPatch`) ensures JSON payloads use idiomatic `camelCase` in TypeScript (`widthPx`, `alwaysOnTop`, `dockEdge`).
- **Why `Mutex<Connection>` for SQLite Thread Safety:**
  - `rusqlite::Connection` is `Send` but **not** `Sync` (it cannot be shared across threads concurrently without synchronization). Because Tauri's `app.manage(db)` shares `State<'_, DbState>` across multiple IPC command threads, wrapping `Connection` in `std::sync::Mutex` guarantees exclusive, data-race-free access per query.
- **Why Pure Geometry Functions (`compute_dock_geometry`) Make Offline Unit Testing Easy:**
  - Separating math `(screen_w, screen_h, edge, collapsed) -> (x, y, width, height)` from Tauri's `WebviewWindow` API means unit tests can verify left/right edge snapping and vertical pill centering deterministically in milliseconds with `cargo test`—no display server, monitor handle, or running GUI window required. Similarly, `DbState::open_in_memory()` lets `db::mod::tests` run hermetic SQLite tests without touching disk.

### 3. Mistakes to Avoid
- **Holding a `Mutex` lock across `.await`:** Locking `std::sync::Mutex` and then awaiting an async operation can deadlock the executor thread or block unrelated IPC calls. Keep critical sections synchronous and drop the guard before any `.await`.
- **Using `unwrap()` in IPC commands:** A panic in a Tauri command aborts the command/thread and can crash the app rather than surfacing a recoverable UI error. Always return `Result<T, AppError>` and map errors with `?` or `.map_err(...)`.
- **Forgetting `capabilities/default.json` permissions:** Tauri v2 denies window/core/plugin capabilities by default. If a frontend `invoke` or event listener (`listen`) needs core or plugin permissions not listed in `src-tauri/capabilities/default.json` (`"core:default"`, etc.), calls will fail at runtime with permission errors even though the Rust code compiles.

### 4. Likely Viva Questions & Concise Answers
1. **Q: Why use `compute_dock_geometry` as a separate pure function instead of computing coordinates inline inside `apply_window_dock`?**
   - **A:** `apply_window_dock` depends on a live `WebviewWindow` and OS monitor handle, which aren't available in headless unit tests. Extracting `compute_dock_geometry` as a pure function lets us test edge snapping, DPI-independent logical sizing, and pill centering offline with `cargo test`.
2. **Q: How does `AppError` cross the Rust-to-TypeScript boundary cleanly?**
   - **A:** `AppError` derives `serde::Serialize` with `#[serde(tag = "code", content = "message", rename_all = "SCREAMING_SNAKE_CASE")]`. When a `#[tauri::command]` returns `Err(AppError::Validation(...))`, Tauri serializes it to JSON `{ "code": "VALIDATION", "message": "..." }`, which `App.tsx` catches and displays in the alert banner.
3. **Q: Why does `schema.sql` enable `WAL` mode and `busy_timeout = 5000`, and why is `Connection` wrapped in `Mutex`?**
   - **A:** `Mutex<Connection>` satisfies Rust's `Sync` requirement for Tauri's shared `State<'_, DbState>` so concurrent IPC calls don't race on the SQLite handle. `WAL` (Write-Ahead Logging) improves write concurrency and crash safety, and `busy_timeout = 5000` prevents transient `SQLITE_BUSY` errors if a read/write overlaps.

---

## Phase 2: Study Timer, RSS News & Stock Ticker

### 1. What Was Built
- **Rust-Owned Study Timer (`src-tauri/src/timer.rs`, `src/components/TimerPanel.tsx`):**
  - `TimerController` wraps `InnerTimer` (`state`, `started_at_unix`, `generation`) in `Arc<Mutex<InnerTimer>>`.
  - Supports `PomodoroWork` (25m), `PomodoroShortBreak` (5m), `PomodoroLongBreak` (15m), `Custom` (validated `> 0` seconds), and `Stopwatch` (count-up with `target_secs: None`).
  - `spawn_tick_loop` runs a `tokio::time::interval(1s)` background task that emits `"timer-tick"` events to `TimerPanel.tsx`, persists completed sessions to SQLite (`insert_timer_session`), emits `"timer-completed"`, and fires a desktop notification via `tauri_plugin_notification`.
  - `TimerPanel.tsx` subscribes to `"timer-tick"` and `"timer-completed"` via `@tauri-apps/api/event` and renders a `tabular-nums` countdown/count-up display (`aria-live="polite"`), presets, custom minute input, and recent session history.
- **RSS/Atom & Stock Quote Parsers + Offline Caching (`src-tauri/src/feeds.rs`, `src-tauri/src/lib.rs`, `src-tauri/src/db/mod.rs`):**
  - `parse_rss_or_atom` streams RSS 2.0 (`<item>`) and Atom (`<entry>`) XML using `quick-xml` (`Reader::from_str`), extracting up to 15 items with title, link (supporting both `<link>url</link>` text and Atom `<link href="..."/>` attributes), and a 180-char summary.
  - `parse_yahoo_chart_quote` extracts `regularMarketPrice`, `chartPreviousClose`/`previousClose`, `symbol`, `shortName`/`longName`, and `currency` from Yahoo Finance v8 chart JSON.
  - `validate_http_url` (requires `http://` or `https://`) and `validate_stock_symbol` (uppercase, 1–16 chars, ASCII alphanumeric plus `-`, `.`, `^`) guard inputs before network calls or DB writes.
  - `fetch_news` and `fetch_stocks` in `src-tauri/src/lib.rs` update SQLite on live success and fall back to cached SQLite rows on network failure, setting `from_cache: true` alongside `failed_feeds` / `failed_symbols`.

### 2. Core Concepts
- **Why `TimerController` Uses a `generation` Counter in `spawn_tick_loop`:**
  - `spawn_tick_loop` detaches an async task (`tauri::async_runtime::spawn`) that wakes every second and calls `ctrl.tick_once(gen)`.
  - Every state transition (`start`, `pause`, `resume`, `reset`, and completion inside `tick_once`) increments `guard.generation += 1`.
  - Inside `tick_once(expected_gen)`, if `guard.generation != expected_gen` or `status != Running`, it immediately returns `Ok(None)` and the loop breaks.
  - **Why this matters:** Without a generation token, pausing and quickly resuming—or resetting and starting a new sprint—would leave the old background task alive, causing two loops to double-tick the same timer or emit stale `"timer-tick"` events. A monotonic `u64` counter makes old tasks self-terminate cleanly without needing to store and abort `JoinHandle`s across `Mutex` boundaries.
- **How `quick-xml` Streaming Parsing + Offline Unit Tests Work:**
  - `quick_xml::Reader::from_str(xml)` scans XML as a state machine of events (`Event::Start`, `Event::Empty`, `Event::Text`, `Event::End`, `Event::Eof`) without allocating a full DOM tree in memory, keeping RAM low.
  - Pure parsing functions (`parse_rss_or_atom(&str, ...)` and `parse_yahoo_chart_quote(&str, ...)`) are completely decoupled from `reqwest::Client` HTTP calls (`fetch_live_rss`, `fetch_live_quote`).
  - Unit tests in `feeds::tests` pass inline RSS/Atom XML and Yahoo JSON fixtures directly to the pure parsers, and `timer::tests` drives `TimerController::tick_once` synchronously—so `cargo test` runs deterministically and offline with zero network requests.
- **Why SQLite Caches RSS Items and Stock Quotes:**
  - `rss_feeds` stores `cached_items_json` and `last_fetched_unix`; `stock_watchlist` stores `display_name`, `last_price`, `last_change_pct`, and `updated_at_unix`.
  - When the user is offline, on a flaky connection, or rate-limited by a feed/Yahoo endpoint, `fetch_news` (`load_cached_news`) and `fetch_stocks` (`load_cached_quote`) still return the last known good data with `from_cache: true` and surface which sources failed, instead of showing an empty broken panel.

### 3. Mistakes to Avoid
- **Computing timer countdowns only in React `setInterval`:** Browser/WebView timers drift or pause when minimized or throttled. Keeping the authoritative tick in Rust (`TimerController` + `tokio::time::interval`) ensures accurate timing and reliable completion notifications even when the sidebar is collapsed.
- **Testing HTTP parsers against live URLs in `cargo test`:** Live network tests are flaky, slow, and fail in offline CI/sandboxed environments. Always separate `fetch_*` (network I/O) from `parse_*` (pure `&str -> Result`) so tests stay hermetic.
- **Ignoring Atom `<link href="..."/>` self-closing tags:** RSS 2.0 puts URLs in `<link>text</link>`, whereas Atom uses `Event::Empty` (`<link href="..."/>`) or `Event::Start` attributes. Handling both `Event::Start` and `Event::Empty` in `parse_rss_or_atom` avoids blank links on Atom feeds.

### 4. Likely Viva Questions & Concise Answers
1. **Q: Why use a `generation: u64` counter in `TimerController` instead of storing a `JoinHandle` and calling `.abort()` on pause or reset?**
   - **A:** Storing and aborting task handles adds lifecycle bookkeeping and potential race conditions if a task is mid-tick when aborted. With a `generation` counter checked inside `tick_once(expected_gen)` under the same `Mutex`, any stale tick task atomically sees the mismatch and exits cleanly on its next wakeup—and it also makes `tick_once` trivial to unit-test synchronously.
2. **Q: How do you test RSS, Atom, and Yahoo Finance parsing without hitting live internet endpoints?**
   - **A:** Network I/O (`fetch_live_rss`, `fetch_live_quote` using `reqwest::Client`) is separated from pure string parsing (`parse_rss_or_atom` with `quick-xml` and `parse_yahoo_chart_quote` with `serde_json`). Unit tests pass inline XML/JSON strings directly to the parsers, keeping `cargo test` fast and 100% offline.
3. **Q: What happens in `fetch_news` and `fetch_stocks` when the user is offline or one feed fails?**
   - **A:** Each feed or symbol is fetched independently; successful responses update SQLite (`rss_feeds.cached_items_json` or `stock_watchlist` columns). If a request fails, the error is recorded in `failed_feeds` / `failed_symbols`, and the backend falls back to `load_cached_news` / `load_cached_quote` from SQLite, setting `from_cache: true` so the UI remains useful offline.

---

## Phases 3–6: Notes, Music, Focus Mode & Local AI

### 1. What Was Built
- **Phase 3 — Local Markdown Notes & Quick Clip (`src-tauri/src/notes.rs`):**
  - CRUD operations (`list_markdown_notes`, `read_note`, `write_note`, `delete_note`) plus `append_clip` and `read_clipboard_text` (via `arboard`), all guarded by `resolve_safe_note_path` so notes stay inside the user's vault.
- **Phase 4 — Dedicated Audio Thread & `yt-dlp` Integration (`src-tauri/src/music.rs`):**
  - `MusicController` manages `PlaybackState` (`Stopped`, `Loading`, `Playing`, `Paused`, queue, volume) and dispatches `AudioCmd` messages over an `mpsc` channel to a dedicated `rodio` playback thread, while `search_yt_dlp` and `download_yt_audio` shell out to `yt-dlp` safely.
- **Phase 5 — Focus Mode, Win32 Screenshots & MV3 Extension (`src-tauri/src/focus.rs`, `extension/service-worker.js`):**
  - `FocusController` enforces `Blocklist`/`Allowlist` app rules every 2 seconds via `sysinfo` (skipping `PROTECTED_PROCESSES`), captures screen regions via Win32 GDI `BitBlt` -> `png` (`capture_screen_png`), and serves `/health` and `/focus-state` on `127.0.0.1:17321` for the Chrome/Brave MV3 extension.
- **Phase 6 — Local Ollama Streaming Chat (`src-tauri/src/ai.rs`):**
  - `AiController` checks `/api/tags` (`health_check`), streams NDJSON tokens from `127.0.0.1:11434/api/chat` (`stream_chat`) as `"ai-token"` / `"ai-error"` Tauri events, and supports per-request cancellation via `tokio::sync::watch`.

### 2. Core Concepts
- **How `resolve_safe_note_path` Prevents `../` Path Traversal (`src-tauri/src/notes.rs`):**
  - First, it trims the input, rejects empty strings (`AppError::Validation`), and rejects any `".."` substring (`AppError::PathTraversal`).
  - Next, `ensure_canonical_root(root)` creates the vault directory if missing and calls `std::fs::canonicalize(root)` to resolve symlinks, junctions, and drive-relative quirks into an absolute canonical path (`canon_root`).
  - Because a new note file may not exist yet on disk (and `fs::canonicalize` fails on non-existent files), `resolve_safe_note_path` extracts `full.parent()`, creates any missing parent directories, calls `fs::canonicalize(parent)` to get `canon_parent`, and verifies `canon_parent.starts_with(&canon_root)`. This catches both `../` escapes and absolute paths pointing outside the vault, then rejoins `file_name` (defaulting to `.md`).
- **Why `rodio` Runs on a Dedicated OS Thread with `mpsc`, and Why `yt-dlp` Uses `Command::args` (`src-tauri/src/music.rs`):**
  - **`rodio` + `mpsc`:** On Windows (WASAPI/CPAL), `rodio::OutputStream` is tied to the audio thread and is not `Send`/`Sync` across async worker threads. Spawning one dedicated `std::thread::spawn` that owns `OutputStream` and `Option<Sink>`, and sending `AudioCmd` (`PlayFile`, `Pause`, `Resume`, `Stop`, `Volume`) over `std::sync::mpsc::channel`, keeps Tauri IPC commands non-blocking and thread-safe.
  - **`Command::args` vs. `cmd /C`:** `search_yt_dlp` and `download_yt_audio` use `Command::new("yt-dlp").args([...])`, passing each flag and user query/URL as a discrete OS argument vector without invoking `cmd.exe`. Using `cmd /C` would allow shell metacharacters (`&`, `|`, `>`, `%VAR%`) in search queries or URLs to cause command injection.
- **How the Chrome/Brave MV3 Extension Talks to `127.0.0.1:17321` Without Admin Rights (`src-tauri/src/focus.rs`, `extension/service-worker.js`):**
  - Instead of modifying `C:\Windows\System32\drivers\etc\hosts` (which requires Administrator/UAC elevation and affects the whole OS), `FocusController::spawn_loopback_server` binds a lightweight `tokio::net::TcpListener` strictly to `127.0.0.1:17321` (never `0.0.0.0`) and exposes `GET /focus-state` returning JSON (`active`, `mode`, `domains`, `endsAtUnix`) with `Cache-Control: no-store`.
  - In `extension/service-worker.js`, the MV3 service worker polls `http://127.0.0.1:17321/focus-state` via `fetch` on a `chrome.alarms` schedule (`"tree-focus-poll"`) and on `chrome.tabs.onUpdated` / `chrome.tabs.onActivated`. `isUrlBlocked` parses `new URL(rawUrl).hostname`, checks exact or subdomain matches against `focusState.domains` according to `blocklist`/`allowlist` mode, and redirects blocked tabs to `blocked.html?url=...` using `chrome.tabs.update`.
- **How `ai.rs` Streams NDJSON Tokens from Ollama and Cancels Cleanly with `tokio::sync::watch` (`src-tauri/src/ai.rs`):**
  - `stream_chat` sends `POST http://127.0.0.1:11434/api/chat` with `"stream": true` and reads chunks via `resp.chunk()`. Because HTTP chunks may split mid-line, bytes are appended to a `String` buffer and drained at each `'\n'` so `parse_ollama_stream_line` parses complete NDJSON objects and emits `"ai-token"` events (`AiTokenEvent { request_id, token, done }`).
  - Before spawning, `stream_chat` creates `let (tx, mut rx) = watch::channel(false)` and stores `tx` in `cancels: Arc<Mutex<HashMap<String, watch::Sender<bool>>>>` under `request_id`. Inside the loop, `tokio::select!` races `rx.changed()` against `resp.chunk()`. Calling `AiController::cancel(&request_id)` removes `tx` and sends `true`, waking `rx.changed()` immediately so the task exits without waiting for the next Ollama token.

### 3. Likely Viva Questions & Concise Answers
1. **Q: Why does `resolve_safe_note_path` canonicalize `parent` instead of calling `std::fs::canonicalize` directly on the full target file path?**
   - **A:** `std::fs::canonicalize` requires the path to exist on disk, which would fail whenever creating a new note or clipping to a new `inbox.md`. Canonicalizing `parent` (after `create_dir_all`) and checking `canon_parent.starts_with(&canon_root)` validates both existing and brand-new files against symlink or `../` escapes.
2. **Q: Why not store `rodio::Sink` directly inside Tauri's `State<'_, MusicController>` behind a `Mutex`?**
   - **A:** `rodio::OutputStream` is not `Send`/`Sync` on Windows audio backends, so it cannot be shared inside `Arc<Mutex<...>>` across Tauri's multi-threaded IPC runtime. Keeping `OutputStream` and `Sink` on one dedicated OS thread and sending `AudioCmd` values over `mpsc` avoids thread-safety issues and keeps IPC calls fast.
3. **Q: How does Focus Mode block websites without asking the user for Windows Administrator privileges?**
   - **A:** Rather than editing the system `hosts` file (which needs Admin/UAC), the Rust backend serves the active domain list on loopback `127.0.0.1:17321/focus-state`, and the Chrome/Brave MV3 extension checks tab navigations and activations in user space, redirecting blocked domains to `blocked.html`.
4. **Q: How does `AiController` stop an in-flight Ollama stream immediately when the user clicks Cancel?**
   - **A:** Each request registers a `tokio::sync::watch::Sender<bool>` in `cancels`. The streaming task uses `tokio::select!` to await `rx.changed()` alongside `resp.chunk()`. When `cancel(request_id)` sends `true`, `select!` wakes the cancellation branch right away and breaks out of the read loop instead of waiting for Ollama to finish generating.
