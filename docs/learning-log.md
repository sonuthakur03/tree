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

---

## Sprint 3: Warm Botanical Bento UI, Smooth Sliding & Music Library

### 1. What Was Built
- **Warm Botanical Bento UI & Edge-Attached Logo Tab (`src-tauri/tauri.conf.json`, `src/index.css`, `src/App.tsx`, `src-tauri/src/window.rs`):**
  - Redesigned the shell around warm parchment/cream/sage/peach palette tokens (`#FBF7F0`, `#F4ECE0`, `#E6F0EA`, `#F3C4AE`, `#1F3A2B`, `#E07A5F`), rounded bento pills, and an animated edge-docked `440×640` panel that collapses into a `52×56px` logo tab flush against the left or right monitor edge.
- **Gemini API Primary + Low-RAM Ollama Fallback (`src-tauri/src/ai.rs`, `src-tauri/src/lib.rs`, `src/components/AiPanel.tsx`):**
  - Added `call_gemini_once` as the default primary path (`provider == "gemini"`) using the `x-goog-api-key` header, with automatic fallback to local Ollama (`OLLAMA_ENDPOINT/api/chat`) configured with `keep_alive: "2m"` and `num_ctx: 2048` if Gemini is unconfigured or unreachable.
- **SQLite Music Playlists & Permanent Offline MP3 Downloads (`src-tauri/src/db/schema.sql`, `src-tauri/src/db/mod.rs`, `src-tauri/src/music.rs`, `src/components/MusicPanel.tsx`):**
  - Added `music_playlists` and `music_playlist_tracks` tables (`ON DELETE CASCADE`), playlist IPC commands (`playlist_list`, `playlist_create`, `playlist_delete`, `playlist_add_track`, `playlist_play`), official-track ranking (`rank_official_tracks`), and `download_track_permanently` / `list_downloaded_tracks` backed by `yt-dlp` with `CREATE_NO_WINDOW`.

### 2. Core Concepts
- **Why `transparent: true` + Ease-Out Cubic Interpolation Creates a Smooth Rounded Window & `52×56px` Logo Tab:**
  - **Window transparency & rounded edges (`tauri.conf.json` + `src/index.css` + `src/App.tsx`):** Native Windows windows default to opaque rectangular frames. Setting `"decorations": false` and `"transparent": true` in `tauri.conf.json`, paired with `background: transparent` on `html, body, #root` in `src/index.css`, prevents an ugly opaque rectangular backdrop from poking out behind CSS `rounded-l-3xl`/`rounded-r-3xl` (expanded `440×640`) or `rounded-l-full`/`rounded-r-full` (collapsed `52×56px` logo button). Dropping the outer border on the screen-touching side (`border-r-0` on right dock, `border-l-0` on left dock) makes the tab and bento panel sit flush against the monitor edge.
  - **Ease-out cubic sliding (`apply_window_dock_animated` in `src-tauri/src/window.rs`):** When toggling `collapsed`, `apply_window_dock_animated` steps `1..=10` every `14 ms` (~140 ms total) using `ease = 1.0 - (1.0 - t).powi(3)` to interpolate `(width, height, y)` between `EXPANDED_WIDTH_PX × EXPANDED_HEIGHT_PX` (`440×640`) and `COLLAPSED_WIDTH_PX × COLLAPSED_HEIGHT_PX` (`52×56`). Recomputing `x` on every step (`0.0` for `DockEdge::Left`, `(screen_w - w).max(0.0)` for `DockEdge::Right`) keeps the screen-side edge pinned stationary while the inner edge decelerates smoothly instead of jumping abruptly.
- **Why `x-goog-api-key` Header Is Safer Than Query URLs, and How `keep_alive: "2m"` + `num_ctx: 2048` Reduce Ollama's RAM Footprint:**
  - **`x-goog-api-key` header (`call_gemini_once` in `src-tauri/src/ai.rs`):** Sending the Gemini key in `.header("x-goog-api-key", api_key)` rather than `?key=...` on the URL keeps the secret out of URL paths that are routinely persisted or echoed in proxy/server access logs, client HTTP error traces, and telemetry. In transit, TLS encrypts HTTP headers alongside the request body, and `call_gemini_once` maps request errors to generic strings (`"Network error"`, `"HTTP {status}"`) so the key is never surfaced in logs or UI alerts.
  - **Low-RAM Ollama settings (`stream_chat` in `src-tauri/src/ai.rs`):** Sending `"keep_alive": "2m"` tells Ollama to evict loaded model weights from RAM/VRAM after 2 minutes of idle time so memory is freed quickly once chat stops, while `"options": { "num_ctx": 2048 }` caps the prompt/KV-cache context window at 2,048 tokens instead of larger model defaults (4k–32k+), significantly cutting the KV-cache memory allocation alongside compact quantized models like `qwen2.5:3b`.
- **How `music_playlists` + `music_playlist_tracks` (`ON DELETE CASCADE`) Work Alongside `download_track_permanently`:**
  - **Relational cleanup (`src-tauri/src/db/schema.sql`, `src-tauri/src/db/mod.rs`):** `schema.sql` enables `PRAGMA foreign_keys = ON;` on every connection (essential because SQLite leaves foreign key enforcement off by default). `music_playlist_tracks.playlist_id` declares `REFERENCES music_playlists(id) ON DELETE CASCADE`. Calling `DbState::delete_playlist(id)` executes a single `DELETE FROM music_playlists WHERE id = ?1`, and SQLite automatically removes all child track rows in `music_playlist_tracks` in the same operation with zero orphaned records.
  - **Streaming vs. permanent offline tracks (`src-tauri/src/music.rs`, `src-tauri/src/lib.rs`):** Playlist tracks store `kind CHECK (kind IN ('youtube', 'local'))` and `source`, so a playlist can mix streamed YouTube URLs and offline files. When a user saves a track permanently, `music_download` runs `download_track_permanently` inside `tokio::task::spawn_blocking` (keeping the async Tauri runtime responsive), canonicalizes `download_dir` (default `audio_dir()/TreeMusic`), invokes `yt-dlp` with typed `Command::args` + `CREATE_NO_WINDOW` (`0x0800_0000`) to extract an `.mp3` named `%(title)s [%(id)s].%(ext)s`, and returns a `TrackResult` with `kind: TrackKind::Local` whose `source` points to the saved MP3 on disk (discovered later by `list_downloaded_tracks`).

### 3. Mistakes to Avoid
- **Forgetting `background: transparent` in CSS when `transparent: true` is set in `tauri.conf.json`:** Even if the OS window supports alpha transparency, an opaque `body` or `#root` background paints square corners over the desktop.
- **Omitting `PRAGMA foreign_keys = ON;` in SQLite:** Without enabling foreign keys per connection in `schema.sql`, `ON DELETE CASCADE` is silently ignored and deleting a playlist leaves orphan rows in `music_playlist_tracks`.
- **Blocking Tauri's async command runtime with `yt-dlp` downloads:** `download_track_permanently` uses synchronous `std::process::Command::output()`. Running it via `tokio::task::spawn_blocking` in `music_download` avoids stalling other async IPC commands while MP3 extraction finishes.

### 4. Likely Viva Questions & Concise Answers
1. **Q: How does `apply_window_dock_animated` make the sidebar appear to slide out of the screen edge rather than jumping or drifting away from the monitor border?**
   - **A:** With `"transparent": true` and `"decorations": false`, it interpolates `(width, height, y)` over 10 `14 ms` steps using ease-out cubic `1.0 - (1.0 - t).powi(3)` and recalculates `x` at every step (`0.0` for left, `screen_w - w` for right) so the docked edge stays pinned flush while the inner edge glides smoothly to or from the `52×56px` logo tab.
2. **Q: Why does `ai.rs` send the Gemini key in `x-goog-api-key` instead of `?key=...`, and what prevents local Ollama from consuming too much RAM during fallback?**
   - **A:** Headers keep credentials out of URLs that end up in proxy/access logs and error strings while remaining encrypted over HTTPS. On fallback, Ollama receives `keep_alive: "2m"` (unloading weights after 2 minutes idle) and `num_ctx: 2048` (capping KV-cache memory) so local inference fits low-RAM machines.
3. **Q: How do SQLite playlists remain consistent when deleted, and how does `download_track_permanently` integrate with playback?**
   - **A:** `PRAGMA foreign_keys = ON` activates `REFERENCES music_playlists(id) ON DELETE CASCADE` on `music_playlist_tracks`, so deleting a playlist cascades cleanly to all child tracks. `download_track_permanently` runs `yt-dlp` (`CREATE_NO_WINDOW`) in `spawn_blocking` to save a local `.mp3` and returns a `TrackKind::Local` `TrackResult` that plays directly from disk via `rodio` even when offline.

---

## Final Release Grill & Hardening

### 1. What Was Built
- **Non-Blocking Audio Streaming & Idle CPU Reduction (`src-tauri/src/music.rs`):**
  - `PcmPipeSource` decouples `ffmpeg` stdout PCM decoding from `rodio`'s real-time WASAPI callback using a bounded `mpsc::sync_channel::<Vec<f32>>(64)` and initial frame pre-buffering (`4096` bytes).
  - The background audio loop checks `is_playing_now` and blocks on `rx.recv()` when idle/paused instead of polling `rx.recv_timeout(250ms)`.
- **Safe External Browser Launch & SSRF Redirect Guard (`src-tauri/src/lib.rs`):**
  - `open_external_url` validates `http(s)` URLs (`validate_http_url`), checks standard Brave install paths (`brave.exe`) with `rundll32.exe` fallback, and passes typed `Command::arg`/`args` with `CREATE_NO_WINDOW` (`0x0800_0000`) and null stdio.
  - The shared `reqwest::Client` enforces `reqwest::redirect::Policy::custom` (max 5 hops, rejecting redirects to `is_private_or_loopback_host`).
- **Loopback IPC & Process Monitor Hardening (`src-tauri/src/focus.rs`):**
  - `spawn_loopback_server` (`127.0.0.1:17321`) wraps `socket.read` in a 2-second `tokio::time::timeout`, rejects non-`GET` methods (`405`), and restricts `Origin` headers to `None`, `chrome-extension://`, or `tauri://` (`403` otherwise, echoing `Access-Control-Allow-Origin` only for allowed origins).
  - `sysinfo::System::refresh_processes` runs inside `tokio::task::spawn_blocking` so process enumeration never blocks the async executor.
- **UTF-8-Safe NDJSON Buffering (`src-tauri/src/ai.rs`):**
  - `stream_chat` accumulates incoming HTTP chunks in `raw_buf: Vec<u8>` and drains complete `\n`-delimited lines before calling `String::from_utf8_lossy`.
- **Pre-Creation Vault Traversal Guard (`src-tauri/src/notes.rs`):**
  - `resolve_safe_note_path` walks `probe` up to the nearest existing ancestor, canonicalizes it, and verifies `canon_ancestor.starts_with(&canon_root)` **before** calling `fs::create_dir_all(parent)`.
- **Tailwind v4 Class-Based Dark Mode (`src/index.css`):**
  - Added `@custom-variant dark (&:where(.dark, .dark *));` and `color-scheme: light` (`:root`) / `color-scheme: dark` (`.dark`) alongside theme CSS variables.

### 2. Core Concepts
- **Decoupling Real-Time Audio Callbacks & Eliminating Idle Wakeups (`music.rs`):**
  - Audio callbacks cannot block on `ffmpeg` process startup or pipe I/O without causing buffer underruns/glitches. Pre-buffering in `PcmPipeSource::spawn` and feeding `Iterator::next` via `sync_channel(64)` isolates I/O jitter onto a dedicated reader thread. Meanwhile, switching from `recv_timeout(250ms)` to `rx.recv()` when not playing eliminates 4 wakeups/sec so the audio thread sleeps at 0% CPU when idle.
- **Command Injection & SSRF Defense-in-Depth (`lib.rs`, `focus.rs`):**
  - Passing URLs as discrete OS arguments (`Command::arg(&clean)`) with `CREATE_NO_WINDOW` avoids `cmd.exe` shell parsing and console flashes. On outbound HTTP, validating the initial URL is insufficient if a public server returns a `302` to `127.0.0.1` or a private subnet; `redirect::Policy::custom` closes that SSRF gap on every redirect hop. On the inbound `127.0.0.1:17321` server, `GET`-only + `Origin` allowlisting + a 2s read timeout prevent arbitrary web pages from probing or holding open local sockets.
- **Byte-Level Line Framing vs. Chunk-Level UTF-8 (`ai.rs`) & Pre-Create Canonicalization (`notes.rs`):**
  - Calling `from_utf8_lossy` on each raw `resp.chunk()` can split a 2–4 byte UTF-8 character across chunk boundaries and insert `U+FFFD` replacement characters; buffering `Vec<u8>` until `b'\n'` guarantees complete UTF-8 sequences per JSON line. In `notes.rs`, checking the nearest existing ancestor before `create_dir_all` prevents an attacker-supplied absolute path from creating empty directories outside the vault prior to the post-creation `starts_with` check.
- **Tailwind v4 `@custom-variant dark` + `color-scheme` (`src/index.css`):**
  - Tailwind v4 defaults `dark:` to `prefers-color-scheme`; `@custom-variant dark (&:where(.dark, .dark *));` binds `dark:` utilities to the `.dark` class toggled by the app, while `color-scheme: light/dark` aligns native WebView2 scrollbars and form controls.

### 3. Mistakes to Avoid
- **Calling `fs::create_dir_all(parent)` before checking vault containment:** Even if a later `canonicalize(parent).starts_with(&canon_root)` rejects the path, `create_dir_all` would have already mutated the filesystem outside the vault.
- **Converting HTTP stream chunks to `String` before `\n` framing:** Multi-byte UTF-8 characters (emoji, accented text, CJK) split across TCP/HTTP frames corrupt into `` unless buffered as `Vec<u8>` first.
- **Relying only on initial URL validation against SSRF:** Without a `reqwest::redirect::Policy`, an external URL can redirect (`301`/`302`) to `http://127.0.0.1:...` or internal metadata/LAN IPs.
- **Using `rx.recv_timeout` unconditionally in a background audio thread:** Polling every 250 ms even when `Stopped` or `Paused` wastes CPU wakeups and battery on a sidebar meant to stay lightweight.

### 4. Likely Viva Questions & Concise Answers
1. **Q: Why does `resolve_safe_note_path` walk up to the nearest existing ancestor before calling `fs::create_dir_all`?**
   - **A:** `fs::canonicalize` fails on paths that don't exist yet, so if you call `create_dir_all(parent)` first and then canonicalize, an absolute path outside the vault would create directories on disk before being rejected. Walking up to the nearest existing ancestor and checking `canon_ancestor.starts_with(&canon_root)` blocks any out-of-vault write before creating a single directory.
2. **Q: Why does `ai.rs` buffer `Vec<u8>` instead of `String` when reading Ollama's NDJSON stream, and why does `music.rs` use `PcmPipeSource` with a `sync_channel`?**
   - **A:** In `ai.rs`, HTTP chunks can split a multi-byte UTF-8 character in half, so buffering raw bytes until `b'\n'` ensures `String::from_utf8_lossy` only decodes complete lines. In `music.rs`, `PcmPipeSource` pre-buffers initial PCM bytes and reads from a bounded `sync_channel(64)` so `rodio`'s real-time WASAPI callback never stalls on `ffmpeg` startup or pipe I/O.
3. **Q: How does `focus.rs` protect `127.0.0.1:17321` from malicious websites in the user's browser?**
   - **A:** Besides binding strictly to loopback `127.0.0.1`, the server enforces a 2-second `socket.read` timeout (preventing slowloris-style socket exhaustion), rejects any non-`GET` method with `405`, and rejects any `Origin` header not starting with `chrome-extension://` or `tauri://` with `403`, echoing `Access-Control-Allow-Origin` only for allowed origins.
