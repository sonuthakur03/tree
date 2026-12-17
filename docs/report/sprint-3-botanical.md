# Tree v0.3.0: Warm Botanical Bento UI, Music Library v2, and Hybrid AI Release Report

**Project Type:** Solo Student Project (Software Engineering / Desktop Systems)  
**Project Name:** Tree — Local-Only Windows Desktop Sidebar  
**Release Version:** `v0.3.0` (Sprint 3 — Warm Botanical Bento Release)  
**Author:** Sonu Thakur / 6-2-927-110-2023  
**Department / Institution:** Faculty of Humanities and Social Sciences, Tribhuvan University, Swoyambhu International College  
**Academic Term:** VI / III  
**Verification Status:** Automated Build, Lint, Unit Tests (`20/20` PASS) & Release Binary (`18,149,888 bytes`) Verified (`task-567`)

---

## Abstract

This report documents the Sprint 3 release (**`v0.3.0` — Warm Botanical Bento**) of **Tree**, a local-only, low-RAM Windows desktop sidebar built on **Tauri v2 (Rust + Microsoft Edge WebView2)**, **React 19 / TypeScript (`strict: true`)**, **Tailwind CSS v4**, and **SQLite (`rusqlite`)**. Building upon the `v0.1.0` seven-module MVP and Sprint 2 polish foundations, Sprint 3 introduces three major refinements: (1) a comprehensive visual and ergonomic overhaul transitioning the shell from a narrow `360 × 600 px` matte-charcoal panel to a **`440 × 640 px`** **Warm Botanical Bento** interface featuring a 10-token parchment/sage/terracotta palette, round/oval controls, 2-column bento cards, a flush **`52 × 56 px`** edge-attached Tree logo tab when collapsed, and a 10-step ease-out cubic sliding transition (`apply_window_dock_animated`) paired with a `220 ms` panel slide; (2) **Music Library v2**, adding relational SQLite playlists (`music_playlists` and `music_playlist_tracks` with `ON DELETE CASCADE`) and permanent offline MP3 downloads (`download_track_permanently`) into `Music/TreeMusic` via silent `yt-dlp` execution (`CREATE_NO_WINDOW = 0x0800_0000`); and (3) **Hybrid AI Upgrades**, supporting selectable Google Gemini models (`gemini-2.5-flash`, `gemini-2.5-pro`, `gemini-2.0-flash`, or a custom model ID) with automatic and manual fallback to a low-RAM local Ollama model (`qwen2.5:3b`, `keep_alive: "2m"`, `num_ctx: 2048`). In the final verification gate (`task-567`), `npm run build` completed in `1.95 s`, `cargo fmt --check` exited `0`, `cargo clippy -- -D warnings` produced `0` warnings, `cargo test` passed **`20/20`** hermetic unit tests in `0.02 s`, and the standalone Windows executable (`tree-sidebar.exe`) compiled cleanly at **`18,149,888 bytes`**.

**Keywords:** Desktop Sidebar, Tauri v2, Rust, Warm Botanical Bento UI, Ease-Out Animation, SQLite Playlists, `yt-dlp`, `CREATE_NO_WINDOW`, Hybrid AI, Gemini 2.5, Ollama, `qwen2.5:3b`, Windows Desktop Systems.

---

## I. Sprint 3 Objectives & UI Evolution

### A. Sprint 3 Objectives

Following Sprint 1 (`v0.1.0` core delivery across Phases 0–6) and Sprint 2 (`FR-8`–`FR-10` hybrid AI routing, compact draggable window, and silent official-artist `yt-dlp` search), Sprint 3 (`v0.3.0`) focused on transforming **Tree** from a functional dark-mode utility rail into an approachable, high-legibility daily productivity companion while preserving its local-first, low-RAM Rust architecture (`docs/requirements.md`, `docs/design.md`).

Specifically, Sprint 3 targeted four engineering objectives:
1. **Warm Botanical Bento Shell (`440 × 640 px`):** Widen the expanded sidebar to accommodate 2-column bento cards without horizontal crowding, replace harsh dark surfaces with a warm botanical light palette (`src/index.css`), and round all interactive controls into tactile pills and capsules (`src/App.tsx`).
2. **Fluid Window & Panel Motion:** Eliminate abrupt resize jumps when collapsing/expanding via ease-out cubic interpolation in Rust (`apply_window_dock_animated` in `src-tauri/src/window.rs`) and subtle horizontal slide transitions between module tabs (`.panel-slide` in `src/index.css`), while honoring `prefers-reduced-motion`.
3. **Flush Edge Logo Tab (`52 × 56 px`):** Simplify the collapsed footprint into a compact, edge-hugging circular Tree logo tab (`src/assets/tree-logo.png`) that opens the sidebar in one click from anywhere on the tab.
4. **Music Library v2 & Gemini/Ollama Polish:** Persist user-curated playlists in SQLite, support permanent offline MP3 downloads (`Music/TreeMusic`), and upgrade Hybrid AI with Gemini `2.5-flash` / `2.5-pro` / custom model selection alongside `qwen2.5:3b` low-RAM fallback.

### B. Warm Botanical Bento Design System (`440 × 640 px`)

In `src-tauri/src/window.rs` and `src-tauri/tauri.conf.json`, the expanded window footprint increases from `360 × 600 px` (Sprint 2) to **`440 × 640 px`** (`EXPANDED_WIDTH_PX = 440`, `EXPANDED_HEIGHT_PX = 640`), vertically centered on the active monitor's logical bounds (`y = (screen_h - height) / 2`). Transparent window compositing (`"transparent": true` in `src-tauri/tauri.conf.json`) allows the outer container in `src/App.tsx` to render generous edge-facing corners (`rounded-l-3xl border-r-0` when docked right; `rounded-r-3xl border-l-0` when docked left) seamlessly against the Windows desktop.

Table I documents the 10-token **Warm Botanical Bento** color system defined in `src/index.css` and applied consistently across all seven components.

| CSS Token | Hex Value | Semantic Role in `v0.3.0` UI |
|---|---|---|
| `--bg-parchment` | `#FBF7F0` | Primary shell background, collapsed logo tab surface, inner pill inputs, CTA foreground ink |
| `--bg-cream` | `#F4ECE0` | Bento container cards, segmented navigation rail, secondary header buttons |
| `--bg-butter` | `#F9E4B7` | Timer & Focus hero cards, active Music sub-tab pill, `+ Add` / `Save` / `↓` highlight pills |
| `--bg-sage` | `#E6F0EA` | Persistent bottom mini-player pill, AI assistant message bubbles, confirmation status banners |
| `--bg-peach` | `#F3C4AE` | Active top-level module tab, active Focus indicator, active AI provider toggle, alert surface tint |
| `--border-warm` | `#E2D9CB` | `1 px` structural card and pill borders |
| `--text-forest` | `#1F3A2B` | Primary high-contrast body text, headings, tabular timer digits |
| `--text-moss` | `#5C6F63` | Muted labels, timestamps, placeholders, inactive tabs |
| `--accent-terracotta` | `#E07A5F` | Focus Mode active accent, Stop/alert buttons, negative stock delta, `:focus-visible` `2 px` ring |
| `--accent-leaf` | `#3D7A5A` | Primary action pills (`Play`, `Send`, `Find`, `Start 25m`, `Save Note`, `Refresh`), positive stock delta |

### C. Flush `52 × 56 px` Tree Logo Tab & Ease-Out Sliding Animation

- **Collapsed Edge-Attached Logo Tab (`52 × 56 px`):** Replacing the `44 × 180 px` multi-readout pill from Sprint 2, `COLLAPSED_WIDTH_PX = 52` and `COLLAPSED_HEIGHT_PX = 56` produce a compact, flush edge-attached tab (`x = screen_w - 52` on the right edge; `x = 0` on the left edge; centered vertically via `compute_dock_geometry`). In `src/App.tsx`, `winState.collapsed` renders a single full-surface `<button>` (`aria-label="Open Tree sidebar"`, `rounded-l-full border-r-0 pl-1` or `rounded-r-full border-l-0 pr-1`) housing the `36 × 36 px` circular `tree-logo.png` emblem with subtle hover scale (`hover:scale-105`).
- **Ease-Out Cubic Window Slide (`apply_window_dock_animated`):** In `src-tauri/src/window.rs`, `toggle_sidebar_dock` (converted to an `async fn` Tauri command in `src-tauri/src/lib.rs`) invokes `apply_window_dock_animated`. When `from_collapsed != to_collapsed`, the backend interpolates width, height, `x`, and `y` over **`10` steps** spaced **`14 ms` apart** (`~140 ms` total duration) using an ease-out cubic easing curve:

  $$\text{ease}(t) = 1 - (1 - t)^3, \quad t = \frac{\text{step}}{10}$$

  This anchors the outer border flush to the active screen edge throughout every frame before re-asserting `set_always_on_top(true)`.
- **Panel & Reduced-Motion Support (`src/index.css`):** Inside the expanded shell, `<main key={activeTab}>` applies `.panel-slide`, triggering `@keyframes panelSlideIn` (`220 ms cubic-bezier(0.22, 1, 0.36, 1)`, translating `10 px -> 0` while fading `opacity: 0 -> 1`). Under `@media (prefers-reduced-motion: reduce)`, all CSS transition and animation durations collapse to `0.01 ms`.

### D. Round/Oval Controls & 2-Column Bento Cards

Every interactive element in `v0.3.0` adopts pill (`rounded-full`) and soft bento (`rounded-2xl` / `rounded-3xl`) geometry while retaining keyboard accessibility and drag ergonomics:
- **Draggable Header & Oval Navigation (`src/App.tsx`):** The `56 px` (`h-14`) header carries `data-tauri-drag-region` for desktop repositioning, while interactive pills (`Focus` / `Focus ON`, `L`/`R` edge snap via `Ctrl+Alt+D`, and `‹`/`›` collapse) opt out via `data-tauri-drag-region="false"`. Below the header, a 5-column oval pill bar (`role="tablist"`) switches between `Notes`, `Music`, `Timer`, `News`, and `AI` (`Ctrl+1`–`Ctrl+5`), and a `48 px` (`h-12`) sage pill footer hosts persistent mini-player controls (`Play`/`Pause` and `›` next track).
- **2-Column Bento Cards Across Modules:**
  - `MusicPanel.tsx` uses a 2-column bento grid (`grid-cols-2 gap-2`) for both YouTube **Discover** track cards and **Playlists** cards, paired with circular `+` (save to playlist) and `↓` (download MP3) action buttons.
  - `NotesPanel.tsx` organizes saved `.md` vault files into a 2-column pill selector (`grid-cols-2`) inside a `rounded-3xl` container.
  - `TimerPanel.tsx` pairs a butter-tinted `rounded-3xl` countdown card (`tabular-nums` `text-5xl`) with a 4-pill preset row (`25m`, `5m`, `15m`, `Stopwatch`) and a 2-column `Daily Growth` recent-sessions grid.
  - `NewsPanel.tsx` arranges stock watchlist tiles in a 3-column bento grid (`grid-cols-3`) and adds an explicit `^https?://` scheme check before rendering clickable RSS article links (`<a>`).
  - `FocusPanel.tsx` and `AiPanel.tsx` wrap rule chips, duration selectors, model pickers, and chat bubbles inside `rounded-3xl` / `rounded-2xl` cream and sage surfaces with `rounded-full` action buttons.

---

## II. Music Library v2 & Hybrid AI Upgrades

### A. Music Library v2 (SQLite Playlists & Permanent MP3 Downloads)

Sprint 3 elevates the music module from transient queue streaming to a persistent local music library backed by SQLite and user-owned MP3 storage (`src-tauri/src/db/schema.sql`, `src-tauri/src/db/mod.rs`, `src-tauri/src/music.rs`, `src-tauri/src/lib.rs`, `src/components/MusicPanel.tsx`).

1. **Relational Playlist Persistence (`tree.db`):**
   `src-tauri/src/db/schema.sql` introduces two normalized tables under `PRAGMA foreign_keys = ON`:
   - `music_playlists`: Stores `id` (`INTEGER PRIMARY KEY AUTOINCREMENT`), `name` (`TEXT NOT NULL UNIQUE`), and `created_at_unix`.
   - `music_playlist_tracks`: Stores `id`, `playlist_id` (`REFERENCES music_playlists(id) ON DELETE CASCADE`), `track_id`, `kind` (`'youtube' | 'local'`), `title`, `artist`, `duration_secs`, `source`, and `added_at_unix`, indexed via `idx_playlist_tracks_pid (playlist_id, id)`.
   - `DbState` (`src-tauri/src/db/mod.rs`) implements `create_playlist`, `list_playlists`, `add_track_to_playlist`, and `delete_playlist` using parameterized `rusqlite::params!` bindings. These are exposed over Tauri IPC as `playlist_list`, `playlist_create`, `playlist_delete`, `playlist_add_track`, and `playlist_play`.
   - In `src-tauri/src/music.rs`, `MusicController::play_playlist` immediately starts playback of the first track and populates `PlaybackState.queue` with the remaining playlist items. In `MusicPanel.tsx`, clicking `+` on any discovered track adds it to the currently selected playlist (automatically creating a default `"My Garden"` playlist if none exists).
2. **Permanent Offline MP3 Downloads via Silent `yt-dlp` (`CREATE_NO_WINDOW`):**
   - `AppSettings` (`src-tauri/src/db/mod.rs`) adds `music_download_dir: Option<String>`. `resolve_music_download_root` (`src-tauri/src/lib.rs`) resolves user overrides or defaults to the OS audio directory (`audio_dir()/TreeMusic`).
   - `download_track_permanently` (`src-tauri/src/music.rs`) validates that the URL begins with `https://` or `http://`, creates and canonicalizes `download_dir` (`std::fs::canonicalize`), and invokes `Command::new("yt-dlp")` on a Tokio blocking thread (`tokio::task::spawn_blocking` via `music_download`) with typed arguments:
     `-f bestaudio[ext=m4a]/bestaudio/best -x --audio-format mp3 --no-playlist --no-warnings --print after_move:filepath -o "%(title)s [%(id)s].%(ext)s"`
   - All Windows `yt-dlp` invocations (`search_yt_dlp`, `download_yt_audio`, and `download_track_permanently`) call `apply_no_window(&mut cmd)`, applying `cmd.creation_flags(0x0800_0000)` (`CREATE_NO_WINDOW`) via `std::os::windows::process::CommandExt` so zero Command Prompt windows flash on screen.
   - `list_downloaded_tracks` (`music_list_downloads`) canonicalizes the download folder and scans `.mp3`, `.m4a`, `.flac`, `.wav`, and `.ogg` files into `TrackKind::Local` entries displayed in the **Saved** sub-tab.
   - Official-artist filtering (`rank_official_tracks`) continues to prioritize `- Topic` channels (`+50`), `VEVO`/`Official` channels (`+35`), and official audio/video titles (`+20`) while penalizing reactions, 10-hour loops, nightcore, and slowed uploads (`-40`) and filtering durations outside `30–900 s`.

### B. Hybrid AI Upgrades (`Gemini 2.5` + Custom ID + `qwen2.5:3b` Fallback)

Sprint 3 refines `src/components/AiPanel.tsx`, `src-tauri/src/ai.rs`, and `src-tauri/src/db/mod.rs` to deliver responsive cloud reasoning with resilient, low-RAM offline continuity:

1. **Selectable Gemini Models & Custom Model ID (`AiPanel.tsx`, `ai.rs`):**
   - The `Gemini (API)` configuration card provides a model dropdown defaulting to **`gemini-2.5-flash`**, alongside **`gemini-2.5-pro`** and **`gemini-2.0-flash`**, plus an inline **`Custom model ID...`** text input (`customModel.trim() || geminiModel`) allowing users to target newer or specialized Gemini model slugs without recompiling the binary.
   - User-supplied Google AI Studio API keys are entered in a masked `type="password"` field and saved strictly locally in `tree.db` (`app_settings.gemini_api_key`). `call_gemini_once` posts conversation turns to `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent` with the `x-goog-api-key` header over `reqwest` (`rustls-tls`), consuming **`~0 MB`** of local LLM RAM.
2. **Low-RAM `qwen2.5:3b` Ollama Fallback & Note Clipping:**
   - `AppSettings::default()` (`src-tauri/src/db/mod.rs`) configures `ai_provider = "gemini"` and `default_ai_model = "qwen2.5:3b"`, while `AiPanel.tsx` defaults `ollamaModel` to **`qwen2.5:3b`** (or the first locally pulled model discovered from `GET http://127.0.0.1:11434/api/tags`).
   - Inside `AiController::stream_chat` (`src-tauri/src/ai.rs`), if `provider == "gemini"` and either `gemini_api_key` is unset or `call_gemini_once` returns a network/HTTP error, the backend emits an informative notice on `ai-token` and transparently falls back to local Ollama (`POST http://127.0.0.1:11434/api/chat`) using `fallback_model` (`qwen2.5:3b`), `"stream": true`, **`"keep_alive": "2m"`**, and **`"options": { "num_ctx": 2048 }`** to constrain memory footprint and unload weights after two minutes of idle time.
   - Users can switch manually between `Gemini (API)` and `Ollama (Low-RAM)` via the `role="radiogroup"` toggle, abort active streams via `ai_chat_cancel` (`tokio::sync::watch`), or save any assistant reply straight into their local Markdown inbox via `Save to Note` (`notes_append_clip`).

---

## III. Architecture & UI State Diagram

Figure 1 illustrates the `v0.3.0` UI window state transitions (`52 × 56 px` flush logo tab ↔ `10`-step ease-out cubic slide ↔ `440 × 640 px` Warm Botanical Bento shell) alongside the Sprint 3 backend architecture for Music Library v2, Hybrid AI routing, and local persistence.

```mermaid
flowchart LR
    classDef state fill:#F9E4B7,stroke:#8A5A00,stroke-width:2px,color:#1F3A2B
    classDef ui fill:#E6F0EA,stroke:#1F3A2B,stroke-width:2px,color:#1F3A2B
    classDef rust fill:#E3F2FD,stroke:#1565C0,stroke-width:2px,color:#0D47A1
    classDef cloud fill:#EDE7F6,stroke:#4527A0,stroke-width:2px,color:#311B92
    classDef local fill:#FFF3E0,stroke:#BF360C,stroke-width:2px,color:#4E1600
    classDef store fill:#FCE4EC,stroke:#880E4F,stroke-width:2px,color:#4A072B

    subgraph UIState["UI Window State & Warm Botanical Bento Shell (src/App.tsx + window.rs)"]
        COLLAPSED["Collapsed State (52x56 px) - Flush Tree Logo Tab"]:::state
        ANIM["apply_window_dock_animated - 10 Steps x 14 ms Ease-Out Cubic"]:::rust
        EXPANDED["Expanded Shell (440x640 px) - Draggable Header + 5 Oval Tabs + Mini-Player"]:::ui
        PANELS["2-Col Bento Panels (.panel-slide 220 ms): Notes, Music, Timer, News, AI, Focus"]:::ui

        COLLAPSED <-->|"Click Tab / Collapse Button / Ctrl+Alt+Space"| ANIM
        ANIM <-->|"Edge-Anchored L/R Geometry"| EXPANDED
        EXPANDED -->|"Ctrl+1..5 / Tab Click"| PANELS
    end

    subgraph MusicV2["Music Library v2 (music.rs + db/mod.rs)"]
        MUS_UI["MusicPanel: Discover (2-Col) / Playlists / Saved"]:::ui
        MUS_CTL["MusicController + rodio Audio Thread"]:::rust
        YTDLP["yt-dlp.exe (CREATE_NO_WINDOW 0x0800_0000)"]:::local
        MP3DIR["Local Folder (Music/TreeMusic/*.mp3)"]:::store

        PANELS --> MUS_UI
        MUS_UI -->|"music_search / music_play / playlist_play"| MUS_CTL
        MUS_CTL -->|"Typed Args + Official Ranker"| YTDLP
        YTDLP -->|"music_download (MP3)"| MP3DIR
        MP3DIR -->|"music_list_downloads (Local)"| MUS_UI
    end

    subgraph HybridAI["Hybrid AI Router (ai.rs + AiPanel.tsx)"]
        AI_UI["AiPanel: Gemini (API) vs Ollama (Low-RAM)"]:::ui
        AI_CTL["AiController (ai-token stream + watch cancel)"]:::rust
        GEMINI["Primary: Gemini API (gemini-2.5-flash / 2.5-pro / Custom ID)"]:::cloud
        OLLAMA["Fallback: Local Ollama 127.0.0.1:11434 (qwen2.5:3b, keep_alive 2m, num_ctx 2048)"]:::local

        PANELS --> AI_UI
        AI_UI -->|"ai_chat_stream"| AI_CTL
        AI_CTL -->|"HTTPS x-goog-api-key (0 MB local RAM)"| GEMINI
        AI_CTL -.->|"Missing Key / Network Error / Local Mode"| OLLAMA
    end

    subgraph Persistence["Local Storage & Core Services"]
        SQLITE["SQLite WAL (tree.db): app_settings, music_playlists, music_playlist_tracks, rules, feeds"]:::store
        VAULT["Local .md Vault, PNG Snaps & MV3 Focus IPC (127.0.0.1:17321)"]:::store
    end

    MUS_UI <-->|"playlist_create / add_track / list / delete"| SQLITE
    AI_CTL <-->|"Read gemini_api_key & default_ai_model"| SQLITE
    AI_UI -->|"Save to Note (notes_append_clip)"| VAULT
    PANELS <-->|"Notes / Timer / News / Focus IPC"| VAULT
```

---

## IV. Verification & Build Results

### A. Automated Verification & Release Build (`task-567`)

All frontend compilation, Rust formatting, strict linting, hermetic unit testing, and standalone release bundling gates passed in verification run **`task-567`** without warnings or test failures:

| Verification Gate (`task-567`) | Command / Artifact | Measured Result | Status |
|---|---|---|---|
| **Frontend Typecheck & Bundle** | `npm run build` (`tsc && vite build`) | Completed in **`1.95 s`** | **PASS** |
| **Rust Code Formatting** | `cargo fmt --manifest-path src-tauri/Cargo.toml --check` | Exit code **`0`** | **PASS** |
| **Rust Static Linter** | `cargo clippy --manifest-path src-tauri/Cargo.toml -- -D warnings` | **`0`** warnings | **PASS** |
| **Rust Hermetic Unit Suite** | `cargo test --manifest-path src-tauri/Cargo.toml` | **`20 passed; 0 failed`** in **`0.02 s`** | **PASS** |
| **Standalone Windows Binary** | `src-tauri/target/release/tree-sidebar.exe` | **`18,149,888 bytes`** (~`17.31 MiB`) | **BUILT** |

### B. Automated Unit Test Coverage (`20/20` Passed in `0.02 s`)

Sprint 3 expanded the offline unit test suite from `17` to **`20`** tests (`0.02 s` total runtime) by adding playlist cascade-delete verification and updating dock-geometry assertions for the `440 × 640 px` and `52 × 56 px` dimensions:

- **Database & Settings (`db::mod::tests` — 3 tests):** `settings_roundtrip_and_patch` (verifies default `ai_provider = "gemini"` and `default_ai_model = "qwen2.5:3b"`), `rejects_path_traversal_in_inbox_filename`, and **`playlist_crud_and_cascade_delete`** *(Sprint 3)* verifying `music_playlists` / `music_playlist_tracks` creation, retrieval, and foreign-key cascade deletion in SQLite.
- **Window Dock Geometry (`window::tests` — 2 tests):** **`dock_geometry_expanded_wider_centered`** *(Sprint 3)* verifying `(1480.0, 220.0, 440.0, 640.0)` right-docked and `(0.0, 220.0, 440.0, 640.0)` left-docked on `1920 × 1080`, and **`dock_geometry_collapsed_logo_tab_flush_to_edge`** *(Sprint 3)* verifying `(1868.0, 512.0, 52.0, 56.0)` right-docked and `(0.0, 512.0, 52.0, 56.0)` left-docked.
- **Hybrid AI (`ai::tests` — 2 tests):** `parses_ollama_tags_and_stream_chunks_offline` and `parses_gemini_generate_content_response_offline`.
- **Music Engine (`music::tests` — 3 tests):** `parses_yt_dlp_json_line_offline`, `clamps_volume_and_manages_queue`, and `ranks_official_topic_artists_above_noise`.
- **Notes, Timer, Feeds & Focus (`10` tests):** `notes_crud_and_clip_persist_on_disk`, `rejects_path_traversal_outside_vault`, `timer_start_pause_resume_complete_and_reset`, `rejects_zero_second_custom_timer`, `parses_rss_and_atom_feeds_offline`, `parses_yahoo_chart_quote_offline`, `validates_feed_urls_and_stock_symbols`, `protected_process_is_never_blocked`, `blocks_matching_apps_in_blocklist_mode`, and `rejects_starting_focus_with_protected_process`.

### C. Verification Scope & Manual Desktop Checks

While `task-567` fully verifies static types, Clippy rules, SQLite playlist CRUD, dock coordinate math, and release binary compilation offline, interactive Windows runtime behaviors require manual verification in the live desktop session (`tree-sidebar.exe` or `npm run tauri dev`):
1. Live 10-step ease-out cubic collapse/expand motion between `440 × 640 px` and the `52 × 56 px` flush logo tab across DPI scales.
2. End-to-end `yt-dlp` permanent `.mp3` extraction into `Music/TreeMusic` without visible Command Prompt flashes (`CREATE_NO_WINDOW`) and multi-track `playlist_play` progression via `rodio`.
3. Live Gemini (`gemini-2.5-flash` / `gemini-2.5-pro` / custom model ID) HTTPS streaming and automatic offline fallback to local Ollama (`127.0.0.1:11434`, `qwen2.5:3b`).
4. Live Task Manager idle RAM footprint (`< 80 MB` target) and Chrome/Brave MV3 extension URL redirection over `127.0.0.1:17321`.

---

## V. Conclusion & Usage

### A. Conclusion

**Tree `v0.3.0`** successfully brings together an ergonomic, high-clarity **Warm Botanical Bento** desktop interface (`440 × 640 px` shell, `52 × 56 px` flush edge-attached logo tab, `10`-step ease-out cubic slide animation, and 2-column bento layouts), persistent **Music Library v2** workflows (SQLite playlists with cascade deletes and silent offline MP3 downloads), and flexible **Hybrid AI** execution (`gemini-2.5-flash` / `gemini-2.5-pro` / custom model ID with low-RAM `qwen2.5:3b` Ollama fallback). All automated quality gates (`task-567`) pass cleanly (`1.95 s` Vite build, `0` Clippy warnings, `20/20` unit tests in `0.02 s`), producing a single **`18,149,888`-byte** standalone native Windows executable (`tree-sidebar.exe`).

**Housekeeping Note:** `package.json` and `src-tauri/tauri.conf.json` (`src-tauri/Cargo.toml`) currently retain version `"0.1.0"` and should be bumped to `"0.3.0"` prior to creating a GitHub release tag.

### B. Usage Guide (`tree-sidebar.exe` & Development Mode)

1. **Prerequisites (for Streaming Audio & Local Fallback AI):**
   - Ensure `yt-dlp` and `ffmpeg` are installed on `PATH` for Music search and MP3 downloads.
   - *(Optional for offline/uncensored AI fallback)* Install Ollama and pull a lightweight `3B` model: `ollama pull qwen2.5:3b`, ensuring Ollama serves on `127.0.0.1:11434`.
2. **Launch Tree:**
   - Run the standalone binary directly at `src-tauri/target/release/tree-sidebar.exe`, or launch from source via `npm run tauri dev`.
3. **Shell Controls & Shortcuts:**
   - Click **`‹` / `›`** in the header to slide Tree down into the **`52 × 56 px`** flush edge logo tab; click anywhere on the logo tab (or use the system tray **`Expand Sidebar`** action) to smoothly slide back to **`440 × 640 px`**.
   - Click **`L` / `R`** (or press `Ctrl+Alt+D`) to snap between the left and right screen edges, or drag the top header directly.
   - Press `Ctrl+1`–`Ctrl+5` to switch between **Notes**, **Music**, **Timer**, **News**, and **AI**; press `Ctrl+Shift+S` globally to clip highlighted text into your Markdown inbox; press `Ctrl+Alt+Space` to toggle window visibility.
4. **Music Library v2:**
   - Search in **Discover** to rank official/topic artist audio, click **`+`** to save to the active playlist (auto-creates `"My Garden"` if none exists), click **`↓`** to save a permanent `.mp3` into `Music/TreeMusic` (visible under **Saved**), or create and queue custom lists under **Playlists**.
5. **Hybrid AI & Focus Mode:**
   - In **AI**, choose **`Gemini (API)`**, select `gemini-2.5-flash` / `gemini-2.5-pro` / `gemini-2.0-flash` (or enter a custom model ID), paste your Google AI Studio key, and click **`Save`**; if offline or unconfigured, Tree automatically falls back to **`Ollama (Low-RAM)`** (`qwen2.5:3b`). Click **`Save to Note`** on any reply to append it to your local Markdown vault.
   - For browser URL blocking during Focus Mode, load `extension/` as an unpacked MV3 extension in Chrome or Brave (`chrome://extensions` -> Developer mode -> Load unpacked) while Tree's loopback server runs on `127.0.0.1:17321`.

---

## References

[1] Project Proposal: *Tree: A Local-Only, Ultra-Low-RAM Windows Desktop Sidebar for Distraction-Free Productivity and Private AI*, `docs/report/proposal.md`.  
[2] Software Requirements Specification (`FR-1`–`FR-10`, `NFR-1`–`NFR-4`), `docs/requirements.md`.  
[3] UI/UX Design Specification, `docs/design.md`, and Sprint 2 Retrospective & Plan, `docs/report/sprint-2-plan.md`.  
[4] Security Audit & Threat Model, `docs/security.md`, and Test Report, `docs/test-report.md`.  
[5] Tauri Apps, "Tauri v2 Architecture, Window Management, and IPC," `[TODO: verify exact URL and access date, e.g., https://v2.tauri.app/]`.  
[6] Google AI for Developers, "Gemini API (`generateContent`) Documentation," `[TODO: verify exact URL and access date, e.g., https://ai.google.dev/gemini-api/docs]`.  
[7] Ollama & yt-dlp Contributors, "Ollama REST API and yt-dlp Audio Extraction," `[TODO: verify exact URL and access date]`.
