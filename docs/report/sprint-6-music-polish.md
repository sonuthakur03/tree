# Tree Sprint 6 Release Report: Real-Time Audio Streaming, Shuffle & Auto-Next, Windows Path Fix & Dark-Mode UI Polish

**Project Type:** Solo Student Project (Software Engineering / Desktop Systems)  
**Project Name:** Tree — Local-Only Windows Desktop Sidebar  
**Release Milestone:** Sprint 6 — Real-Time Audio Streaming, Playlist Polish & Dark-Mode UI Overhaul  
**Author:** Sonu Thakur / 6-2-927-110-2023  
**Department / Institution:** Faculty of Humanities and Social Sciences, Tribhuvan University, Swoyambhu International College  
**Academic Term:** VI / III  
**Verification Status:** Automated Build (`npm run build` in `2.60 s`), Lint (`cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`), Unit Tests (`21/21` PASS in `0.07 s`), & Standalone Release Binary (`18,851,840 bytes`, `1m 04s`) Verified (`task-726`, `task-735`, `task-808`)

---

## Abstract

This report documents the **Sprint 6** release of **Tree**, a local-only, low-RAM Windows desktop sidebar built with **Tauri v2 (Rust + Microsoft Edge WebView2)**, **React 19 / TypeScript (`strict: true`)**, **Tailwind CSS v4**, and **SQLite (`rusqlite`)**. Sprint 6 addresses the major audio latency, playback continuity, Windows path-handling, and visual polish bottlenecks identified after Sprint 4/5 across four engineering fronts: (1) **Real-Time Audio Streaming & Caching (`src-tauri/src/music.rs`, `src-tauri/src/lib.rs`)**, replacing full-file pre-downloads (`download_yt_audio`) with `PcmPipeSource` (`yt-dlp -f bestaudio[ext=m4a]/bestaudio/best -g` piped through `ffmpeg` `s16le` 44.1 kHz stereo PCM), in-memory TTL caches (`SearchCache` at `600 s`, `StreamCache` at `1800 s`), `Lookahead=1` background URL prefetching (`prefetch_next_track`), and faster `--skip-download --extractor-args youtube:skip=dash,hls` metadata search executed off the async runtime via `tokio::task::spawn_blocking`; (2) **Auto-Next Queue Progression & Fisher-Yates Shuffle**, replacing the blocking `for cmd in rx` audio loop with `rx.recv_timeout(Duration::from_millis(250))` polling `sink.empty()`, advancing tracks automatically via `pop_next_from_state`, emitting `"music-state"` ticks, and adding `O(N)` `fisher_yates_shuffle` (`music_toggle_shuffle`, `playlist_play`); (3) **Windows Download Reliability & Thumbnail Pipeline**, resolving `"Download completed but file not found"` via `strip_verbatim_prefix` (`\\?\`), `--restrict-filenames`, and `[video_id]` directory fallback scanning, while propagating `thumbnail_url` from `yt-dlp` / `https://i.ytimg.com/vi/<id>/mqdefault.jpg` through `music_playlist_tracks.thumbnail_url` and `tauri.conf.json` CSP (`img-src 'self' data: https://i.ytimg.com https://*.ytimg.com`); and (4) **Dark Mode & UI Polish Across All 7 Views**, persisting `theme_mode` in `app_settings`, migrating `:root`/`.dark` CSS custom properties across `BentoHome`, `MusicPanel`, `NotesPanel`, `TimerPanel`, `NewsPanel`, `FocusPanel`, and `AiPanel`, adding `.shape-drift-1`–`.shape-drift-3` drifting background shapes, introducing a list-view `MusicPanel` with openable playlist detail (`playlist_remove_track`) and a `BentoHome` Music Hero Card, fixing rounded pill input focus rings, and enlarging interactive targets to `h-9`+ (`36 px`+). Automated verification gates passed (`task-726`: `npm run build` in `2.60 s`; `task-735`: `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings` with `0` warnings, `cargo test` **`21 passed; 0 failed`** in `0.07 s`; `task-808`: `npm run tauri build -- --no-bundle` producing `tree-sidebar.exe` at **`18,851,840 bytes`** in `1m 04s` and launching cleanly on desktop).

**Keywords:** Desktop Sidebar, Tauri v2, Rust, Real-Time Audio Streaming, `ffmpeg` PCM Pipe, `yt-dlp`, Fisher-Yates Shuffle, Windows UNC Path, Content Security Policy, Dark Mode CSS Variables, React, TypeScript.

---

## I. Sprint 6 Objectives & Implementation

### A. Audio Latency Root Causes & Real-Time Streaming Architecture

Inspection of the pre-Sprint 6 media subsystem (`src-tauri/src/music.rs` and `src-tauri/src/lib.rs`) revealed three structural causes of high YouTube playback and search startup latency:

1. **Full-Track Download & Transcode Before Playback:** Previously, `MusicController::play` called `download_yt_audio(&source, &self.cache_dir)` synchronously for every `TrackKind::Youtube` item, downloading the entire audio payload and transcoding it to an `.mp3` file on disk via `yt-dlp -x --audio-format mp3` before `rodio::Decoder::new` could begin playback (`AudioCmd::PlayFile`).
2. **Blocking Tauri Invoke Paths & Repeated `yt-dlp` Lookups:** Both `music_play` and `playlist_play` blocked inside `MusicController` without `tokio::task::spawn_blocking` isolation (`playlist_play` was a synchronous `fn` command), while repeated queries and playlist transitions re-invoked `yt-dlp` cold without caching or lookahead resolution.
3. **Full Extractor Manifest Parsing During Search:** `search_yt_dlp` previously omitted `--skip-download` and `--extractor-args youtube:skip=dash,hls` when querying `ytsearch{fetch_count}:{clean}`.

Sprint 6 eliminates download-before-play stalling and reduces redundant subprocess overhead through four coordinated changes in `src-tauri/src/music.rs` and `src-tauri/src/lib.rs`:

- **Direct Stream URL Resolution + `PcmPipeSource` (`ffmpeg` `s16le` Pipe):**
  - `resolve_direct_audio_url_cached` invokes `yt-dlp` with `CREATE_NO_WINDOW` (`0x0800_0000` via `apply_no_window`) and typed arguments `["-f", "bestaudio[ext=m4a]/bestaudio/best", "-g", "--no-playlist", "--no-warnings", url]` to obtain a direct CDN audio URL without touching disk.
  - `MusicController::play` dispatches `AudioCmd::PlayStreamUrl(stream_url, vol)` to the audio thread, which constructs `PcmPipeSource::spawn(&url)` (`src-tauri/src/music.rs`).
  - `PcmPipeSource` spawns `ffmpeg` silently (`Stdio::null()` stdin/stderr, `Stdio::piped()` stdout, `CREATE_NO_WINDOW`) with HTTP reconnection flags and raw PCM output:
    ```text
    ffmpeg -reconnect 1 -reconnect_streamed 1 -reconnect_delay_max 4 -loglevel quiet -i <stream_url> -vn -f s16le -ar 44100 -ac 2 pipe:1
    ```
  - `PcmPipeSource` wraps `ChildStdout` in a **`64 KiB` `BufReader`** (`BufReader::with_capacity(64 * 1024, stdout)`), implements `Iterator<Item = f32>` by reading little-endian 16-bit PCM pairs (`f32::from(i16::from_le_bytes(buf)) / 32768.0`), implements `rodio::Source` (`channels() = 2`, `sample_rate() = 44_100`), and implements `Drop` (`self.child.kill()` + `self.child.wait()`) so skipping, stopping, or replacing a stream immediately reaps the child `ffmpeg` process.
- **Bounded In-Memory TTL Caches (`SearchCache` & `StreamCache`):**
  - `SearchCache` (`Arc<Mutex<HashMap<String, (Instant, Vec<TrackResult>)>>>`) caches `search_cached(query, limit)` responses keyed by `"{query.trim().to_lowercase()}:{limit}"` with a **`600 s` (`10 min`) TTL**, clearing on overflow at **`32` entries**.
  - `StreamCache` (`Arc<Mutex<HashMap<String, (Instant, String)>>>`) caches resolved direct CDN stream URLs keyed by source URL with an **`1800 s` (`30 min`) TTL**, clearing on overflow at **`32` entries**.
- **`Lookahead=1` Background Prefetch (`prefetch_next_track`):**
  - Immediately after `MusicController::play` begins playback (and after `pop_next_from_state` advances the queue), `prefetch_next_track(&state, &stream_cache)` peeks at `queue.first()`. If the next track has `TrackKind::Youtube`, it spawns a detached worker thread calling `resolve_direct_audio_url_cached(&url, &cache)`, warming `StreamCache` before the active song completes.
- **Non-Blocking IPC & Leaner `yt-dlp` Search Flags:**
  - `music_search`, `music_play`, `playlist_play`, and `music_download` in `src-tauri/src/lib.rs` all execute subprocess work inside `tokio::task::spawn_blocking`.
  - `search_yt_dlp` adds `--skip-download` and `--extractor-args youtube:skip=dash,hls` alongside `--dump-json --flat-playlist --no-warnings`, avoiding unnecessary DASH/HLS manifest parsing during search dumps while preserving `rank_official_tracks` scoring (`- Topic` `+50`, `VEVO`/`Official` `+35`, official audio/video `+20`, reaction/10-hour/nightcore/slowed `-40`, `30–900 s` duration filter).

### B. Auto-Next Queue Playback & Fisher-Yates Shuffle

In the prior architecture, the `MusicController::new` audio worker thread blocked indefinitely on `for cmd in rx`. Because the thread only woke upon receiving an explicit `AudioCmd`, it could neither observe `rodio::Sink::empty()` when a song ended naturally nor emit elapsed playback time updates.

Sprint 6 transforms the worker loop and queue manager in `src-tauri/src/music.rs` and `src-tauri/src/lib.rs`:

1. **Non-Blocking `250 ms` Worker Tick & `AppHandle` Attachment:**
   - During Tauri `.setup(...)` in `src-tauri/src/lib.rs`, `music_ctrl.attach_app(app.handle().clone())` sends `AudioCmd::SetApp(app)` to the audio thread.
   - The audio thread replaces `for cmd in rx` with `match rx.recv_timeout(Duration::from_millis(250))`.
2. **Automatic Track Progression (`sink.empty()`) & Position Updates:**
   - While `PlaybackStatus::Playing` and `sink` is active:
     - When `s.empty()` becomes true, `pop_next_from_state(&state_bg)` removes the next track (index `0`, or `pseudo_rand_index(g.queue.len())` when `g.shuffle && g.queue.len() > 1`; transitions to `PlaybackStatus::Stopped` and resets `position_secs = 0` when the queue is empty), resolves local or cached stream playback (`AudioCmd::PlayLocal` / `AudioCmd::PlayStreamUrl`), queues `tx_bg.send(cmd)`, triggers `prefetch_next_track(&state_bg, &stream_cache_bg)`, and emits `"music-state"` to the WebView2 frontend.
     - Otherwise, whenever `last_tick.elapsed() >= Duration::from_secs(1)`, the loop increments `g.position_secs` (`saturating_add(1)`) and emits `"music-state"`, keeping both `BentoHome` and `MusicPanel` synchronized.
3. **In-Place `O(N)` Fisher-Yates Shuffle (`fisher_yates_shuffle`):**
   - `PlaybackState` adds `pub shuffle: bool` (`shuffle: boolean` in `src/types/ipc.ts`).
   - `fisher_yates_shuffle<T>(items: &mut [T])` performs a standard backward in-place swap (`for i in (1..items.len()).rev()`) using a 64-bit linear congruential generator (`6364136223846793005`, increment `1`) seeded from nanosecond Unix epoch time.
   - `MusicController::toggle_shuffle` (exposed via the new `music_toggle_shuffle` IPC command in `lib.rs`) toggles `guard.shuffle`, shuffles any queued tracks immediately when enabled (`queue.len() > 1`), and emits `"music-state"`.
   - `MusicController::play_playlist(tracks, shuffle)` (`playlist_play` with `shuffle: Option<bool>`) applies `fisher_yates_shuffle` to the entire track list prior to popping the opening track when `shuffle` is true.

### C. Windows MP3 Download Path Fix

On Windows, calling `std::fs::canonicalize(download_dir)` produces an extended-length verbatim UNC path prefixed with `\\?\` (e.g., `\\?\C:\Users\Acer\Music\TreeMusic`). Previously, `download_track_permanently` passed this `\\?\`-prefixed path together with an unrestricted `"%(title)s [%(id)s].%(ext)s"` template to `yt-dlp`. Interactions between the verbatim prefix, special Unicode characters in video titles, and post-processing (`-x --audio-format mp3`) caused `--print after_move:filepath` and `PathBuf::from(&printed).exists()` checks to disagree, intermittently failing with `"Download completed but file not found"`.

Sprint 6 resolves this defect across three layers in `src-tauri/src/music.rs`:

1. **`strip_verbatim_prefix(path: &Path) -> PathBuf`:** Strips any leading `r"\\?\"` prefix immediately after `std::fs::canonicalize` in both `download_track_permanently` and `list_downloaded_tracks` (verified by unit test `music::tests::strips_windows_verbatim_unc_prefix`).
2. **Filename Sanitization & Length Bounding:** Passes `--restrict-filenames` to `yt-dlp` and truncates the title segment in the output template to 80 characters (`canon_dir.join("%(title).80s [%(id)s].%(ext)s")`).
3. **Deterministic `[video_id]` Fallback Scan:** If `!path.exists()` after `yt-dlp` exits with status `0`, `download_track_permanently` parses the YouTube video ID from the `v=` query parameter and scans `canon_dir` via `std::fs::read_dir(&canon_dir)` for a file whose name contains `format!("[{vid_id}]")`, before raising `"Download finished but output file could not be located in folder"`.

### D. Thumbnails Pipeline, CSP Hardening & Architectural Trade-offs

Sprint 6 introduces album/video artwork across search results, SQLite playlists, saved offline downloads, and the Bento Hero Card (`src-tauri/src/music.rs`, `src-tauri/src/db/schema.sql`, `src-tauri/src/db/mod.rs`, `src-tauri/tauri.conf.json`, `src/types/ipc.ts`):

- **Metadata Extraction & Fallback:** `TrackResult` gains `pub thumbnail_url: Option<String>` (`thumbnailUrl?: string | null` in `src/types/ipc.ts`). In `parse_yt_dlp_json_line`, Tree reads `v.get("thumbnail")` or the highest-resolution entry in `v.get("thumbnails")`, falling back to `https://i.ytimg.com/vi/{id}/mqdefault.jpg`. During `MusicController::play`, `thumbnail_url.or_else(|| infer_yt_thumbnail(&source))` resolves artwork from `v=` watch URLs when omitted.
- **Offline Download ID Recovery (`extract_bracket_yt_id`):** `download_track_permanently` attaches `infer_yt_thumbnail(url)` to the saved `TrackResult`, while `list_downloaded_tracks` inspects each filename stem via `extract_bracket_yt_id(&title)` (matching a trailing `[id]` segment of length `>= 8`) to reconstruct `https://i.ytimg.com/vi/{id}/mqdefault.jpg` without external network calls.
- **SQLite Schema & Non-Destructive Migration:** `src-tauri/src/db/schema.sql` adds `thumbnail_url TEXT` to `music_playlist_tracks`. For existing `tree.db` files created in earlier sprints, `DbState::open` (`src-tauri/src/db/mod.rs`) runs `ALTER TABLE music_playlist_tracks ADD COLUMN thumbnail_url TEXT` safely, while `add_track_to_playlist` and `list_playlists` persist and hydrate the column.
- **Tauri CSP Expansion (`src-tauri/tauri.conf.json`):** `app.security.csp` is updated from `"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:"` to:
  ```text
  default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://i.ytimg.com https://*.ytimg.com
  ```

**Trade-Offs & Constraints:**
1. **Strict Origin Allowlist vs. External CDN Coverage:** Constraining `img-src` to `https://i.ytimg.com` and `https://*.ytimg.com` preserves zero-telemetry hygiene and blocks arbitrary remote tracking pixels, but implies that any non-`ytimg.com` thumbnail URL returned verbatim by `yt-dlp` would be blocked by WebView2 unless normalized to `i.ytimg.com`.
2. **Online Dependency for Saved MP3 Artwork:** Because `list_downloaded_tracks` reconstructs remote `i.ytimg.com` URLs rather than caching `.jpg` bytes on disk, thumbnails for saved tracks require network access and fall back cleanly to the `♪` / vinyl icon when completely offline.
3. **No Embedded ID3 Art Parsing:** Arbitrary user-supplied `.mp3` files lacking a `[video_id]` filename tag or embedded ID3v2 `APIC` frame extraction render the botanical placeholder instead of extracting embedded binary cover frames.

### E. UI/UX & Dark Mode Overhaul Across All 7 Views

Sprint 6 upgrades visual comfort, touch/click ergonomics, and playlist navigation across the entire React/Tailwind frontend (`src/index.css`, `src/App.tsx`, `src/types/ipc.ts`, `src-tauri/src/db/mod.rs`, and all seven views in `src/components/`):

1. **Persisted Light/Dark Mode (`theme_mode` & 12 Semantic CSS Variables):**
   - `AppSettings` (`src-tauri/src/db/mod.rs` and `src/types/ipc.ts`) adds `theme_mode: String` (`themeMode: "light" | "dark"`, defaulting to `"light"`). `DbState::update_settings` validates `"light"` / `"dark"` values and persists them in SQLite `app_settings`.
   - `src/App.tsx` loads `settings_get` on startup, synchronizes `document.documentElement.classList.toggle("dark", theme === "dark")`, and provides a `☾` / `☀` toggle button (`h-9 w-9`) in the draggable header that writes back via `settings_update`.
   - `src/index.css` replaces the prior fixed light variables (`--bg-parchment`, `--bg-cream`, `--text-forest`, `--text-moss`, `--accent-leaf`, `--accent-terracotta`) with **12 dual-mode CSS custom properties** across `:root` (Light) and `.dark` (Dark), summarized in Table I.

   | CSS Custom Property | `:root` (Light) | `.dark` (Dark) | Semantic Role Across All 7 Views |
   |---|---|---|---|
   | `--bg-shell` | `#FBF9F5` | `#101A16` | Outer sidebar shell, collapsed pill, active pill ink |
   | `--bg-card` | `#F3EFE7` | `#182620` | Primary section cards, inactive tabs, empty-state containers |
   | `--bg-card-alt` | `#FFFFFF` | `#20312A` | Nested track/note/stock cards, pill inputs, header controls |
   | `--bg-mint` | `#DDF3E4` | `#1B362A` | Bento Music Hero Card, thumbnail fallbacks, ambient glow blob |
   | `--bg-peach` | `#FDE2D2` | `#3B2621` | Error alerts, Focus ON / Save & Exit pill, `+ Plant` button |
   | `--bg-lavender` | `#EDE4FF` | `#29233D` | Quick Note Bento tile, bottom ambient glow blob |
   | `--bg-butter` | `#FEF3C7` | `#362E19` | Focus & AI Bento tile, active Music sub-tab, playlist header |
   | `--border-warm` | `#E5DED2` | `#2A3D34` | `1 px` card, pill, and input borders |
   | `--text-main` | `#172B24` | `#EAF3ED` | Primary text, headings, active tab ring, high-contrast pills |
   | `--text-muted` | `#5B6E65` | `#98B0A3` | Artist subtitles, timestamps, placeholders, inactive labels |
   | `--accent-primary` | `#2E7D5B` | `#4ADE80` | Botanical SVG background accent (`opacity-15` in `App.tsx`) |
   | `--accent-warm` | `#E07A5F` | `#F4A582` | Focus rings (`focus-within`, `:focus-visible`), active/alert borders, warm SVG accent |

   - All seven views (`BentoHome.tsx`, `MusicPanel.tsx`, `NotesPanel.tsx`, `TimerPanel.tsx`, `NewsPanel.tsx`, `FocusPanel.tsx`, `AiPanel.tsx`) plus `App.tsx` (which also defines paired `lightBg` and `darkBg` gradients for the 6 `BUBBLES` navigation tabs) migrate surface, border, and text styling to `--bg-*`, `--border-warm`, `--text-main`, and `--text-muted`, with Ollama `<option>` items in `AiPanel.tsx` explicitly styled via `bg-[var(--bg-card)]` and `text-[var(--text-main)]` for readable dark dropdowns.

2. **Animated Drifting Botanical Background Shapes (`src/index.css` & `src/App.tsx`):**
   - `src/index.css` defines `@keyframes driftOne` (`14 s`), `driftTwo` (`18 s`), and `driftThree` (`11 s`) mapped to `.shape-drift-1`, `.shape-drift-2`, and `.shape-drift-3` (all collapsed to `0.01 ms` under `prefers-reduced-motion: reduce`).
   - `src/App.tsx` renders an `aria-hidden="true"` `pointer-events-none` ambient layer combining three blurred pastel orbs (`--bg-peach`, `--bg-mint`, `--bg-lavender`) with two slowly drifting geometric botanical SVGs (`--accent-primary` and `--accent-warm` at `opacity-15`).

3. **List-View `MusicPanel`, Openable Playlist Detail & `playlist_remove_track` (`src/components/MusicPanel.tsx`, `src-tauri/src/lib.rs`, `src-tauri/src/db/mod.rs`):**
   - Both **Discover** search results and **Saved** offline downloads transition to single-column list cards (`flex items-center gap-3 rounded-2xl ...`) featuring `44 × 44 px` (`h-11 w-11`) square rounded artwork, untruncated horizontal metadata breathing room, and `h-9` pill buttons (`Play`, `+`, `↓`).
   - In **Playlists**, selecting a playlist card sets `openedPlaylistId` to reveal an inline drill-down panel with a `‹` back button, `Play All` and `Shuffle` actions, and per-track rows equipped with `Play` and `×` removal (`handleRemovePlaylistTrack` parses the row ID prefix from `compositeId` `"{row_id}:{track_id}"` returned by `DbState::list_playlists` and invokes `playlist_remove_track` -> `DbState::remove_track_from_playlist`).

4. **Bento Music Hero Card (`src/components/BentoHome.tsx`):**
   - When a track is loaded (`playback.currentTrack`), `BentoHome` displays a `rounded-[24px]` `--bg-mint` hero card featuring a `144 px` (`h-36`) artwork header with a bottom gradient scrim (`from-black/75 via-black/20 to-transparent`), live `tabular-nums` elapsed time (`positionSecs`), and a transport footer containing `Shuffle` / `Shuffle ON` (`music_toggle_shuffle`), `Queue ({playback.queue.length})`, `Play`/`Pause` (`h-10 w-10`), and `››` (`music_queue_next`). When stopped with no active track, it displays a compact `"Music in full bloom"` launcher card (`Open`).

5. **Pill Input Focus Fix & Enlarged `h-9`+ Click Targets:**
   - `src/index.css` suppresses inner browser focus rectangles on form inputs (`input:focus, input:focus-visible, textarea:focus-visible, select:focus-visible { outline: none; }`) while preserving accessible keyboard rings on buttons (`button:focus-visible { outline: 2px solid var(--accent-warm); outline-offset: 2px; }`).
   - Pill inputs in `BentoHome.tsx` (quick-note capture) and `MusicPanel.tsx` (search bar and new playlist input) wrap borderless `bg-transparent` `<input>` elements inside `rounded-full` containers styled with `focus-within:ring-2 focus-within:ring-[var(--accent-warm)]`.
   - Primary controls across the shell and panels—including header buttons (`toggleTheme`, `Focus`, `Collapse`, `Save & Exit` at `h-9`), navigation bubbles (`h-14 w-14`), search/playlist/timer/AI primary buttons (`h-9` to `h-10`), and Bento timer preset bubbles (`h-11 w-11`)—meet or exceed `36 px` (`h-9`) height for reliable mouse interaction.

---

## II. Architecture & Interaction Diagrams

### A. Real-Time Audio Streaming, Caching, Lookahead=1 Prefetch & Auto-Next Loop

Figure 1 illustrates the Sprint 6 non-blocking IPC flow, TTL cache lookups, `Lookahead=1` stream pre-resolution, `PcmPipeSource` stdout piping, and `250 ms` `recv_timeout` auto-next polling loop.

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant UI as "Frontend (MusicPanel / BentoHome)"
    participant IPC as "Tauri IPC (lib.rs spawn_blocking)"
    participant Ctrl as "MusicController + SearchCache / StreamCache"
    participant YTDLP as "yt-dlp CLI (CREATE_NO_WINDOW)"
    participant Audio as "Audio Thread (rx.recv_timeout 250ms)"
    participant FFmpeg as "ffmpeg -> PcmPipeSource -> rodio::Sink"

    User->>UI: "Search query & click Play / Playlist"
    UI->>IPC: "invoke('music_search', { query, limit: 8 })"
    IPC->>Ctrl: "spawn_blocking -> search_cached()"
    alt "SearchCache hit (< 600 s TTL)"
        Ctrl-->>IPC: "Return cached TrackResult[]"
    else "Cache miss"
        Ctrl->>YTDLP: "--dump-json --flat-playlist --skip-download --extractor-args youtube:skip=dash,hls"
        YTDLP-->>Ctrl: "JSON lines -> parse_yt_dlp_json_line + rank_official_tracks"
        Ctrl-->>IPC: "Store in SearchCache (cap 32) & return"
    end
    IPC-->>UI: "Render list items + i.ytimg.com thumbnails"

    UI->>IPC: "invoke('music_play', { source, kind, thumbnailUrl })"
    IPC->>Ctrl: "spawn_blocking -> play()"
    alt "StreamCache hit (< 1800 s TTL)"
        Ctrl->>Ctrl: "Reuse cached direct audio URL"
    else "StreamCache miss"
        Ctrl->>YTDLP: "yt-dlp -f bestaudio[ext=m4a]/bestaudio/best -g --no-playlist"
        YTDLP-->>Ctrl: "Direct CDN stream URL -> StreamCache (cap 32)"
    end
    Ctrl->>Audio: "tx.send(AudioCmd::PlayStreamUrl(url, vol))"
    Ctrl--)YTDLP: "prefetch_next_track() thread (Lookahead=1 on queue[0])"
    Ctrl-->>IPC: "PlaybackState (Playing)"
    IPC-->>UI: "emit('music-state')"

    Audio->>FFmpeg: "PcmPipeSource::spawn (s16le, 44.1 kHz, stereo, 64 KiB BufReader)"
    FFmpeg-->>Audio: "Stream f32 PCM samples to rodio::Sink"
    loop "Every 250 ms recv_timeout"
        alt "sink.empty() while Playing"
            Audio->>Audio: "pop_next_from_state() (next or pseudo_rand_index)"
            Audio->>FFmpeg: "Start next local file or cached stream URL"
            Audio--)YTDLP: "prefetch_next_track() next queued URL"
            Audio-->>UI: "emit('music-state', updated track)"
        else "last_tick >= 1 s"
            Audio-->>UI: "positionSecs += 1 -> emit('music-state')"
        end
    end
```

### B. Dark-Mode Theme System, Thumbnail Pipeline & UI Component Flow

Figure 2 maps the persistence and styling flow linking `app_settings.theme_mode`, `:root`/`.dark` CSS tokens, all seven UI views, `music_playlist_tracks.thumbnail_url`, `tauri.conf.json` CSP, and Windows download sanitization.

```mermaid
flowchart LR
    classDef state fill:#FEF3C7,stroke:#7A4E00,stroke-width:2px,color:#172B24
    classDef ui fill:#DDF3E4,stroke:#2E7D5B,stroke-width:2px,color:#172B24
    classDef rust fill:#E0F2FE,stroke:#0D47A1,stroke-width:2px,color:#0D47A1
    classDef db fill:#EDE4FF,stroke:#4527A0,stroke-width:2px,color:#172B24
    classDef sec fill:#FDE2D2,stroke:#9A2B12,stroke-width:2px,color:#172B24

    subgraph ThemeSys["Dark Mode & CSS Token Architecture (src/index.css + App.tsx)"]
        DB_THEME["SQLite app_settings.theme_mode ('light' | 'dark')"]:::db
        APP_THEME["App.tsx: settings_get / toggleTheme() -> .dark class"]:::ui
        CSS_VARS[":root / .dark 12 CSS Vars (--bg-shell..--accent-warm) + .shape-drift-1..3"]:::state
        VIEWS["All 7 Views (BentoHome, Music, Notes, Timer, News, Focus, Ai) + h-9+ & Pill Focus"]:::ui

        DB_THEME <-->|"settings_get / settings_update"| APP_THEME
        APP_THEME -->|"Toggle html.dark"| CSS_VARS
        CSS_VARS --> VIEWS
    end

    subgraph ArtSys["Playlists, Windows Path Fix & Thumbnail CSP"]
        YTDLP_DL["download_track_permanently (--restrict-filenames)"]:::rust
        STRIP["strip_verbatim_prefix (strips Windows verbatim UNC prefix) + [video_id] Scan"]:::rust
        LOCAL_SCAN["list_downloaded_tracks + extract_bracket_yt_id()"]:::rust
        PL_DB["SQLite music_playlists & music_playlist_tracks.thumbnail_url"]:::db
        CSP["tauri.conf.json CSP (img-src 'self' data: i.ytimg.com *.ytimg.com)"]:::sec
        HERO["BentoHome Hero Card & MusicPanel List / Playlist Detail (playlist_remove_track)"]:::ui

        YTDLP_DL --> STRIP --> LOCAL_SCAN
        LOCAL_SCAN -->|"thumbnailUrl (mqdefault.jpg)"| CSP
        PL_DB <-->|"playlist_add_track / remove_track / list"| HERO
        CSP -->|"Permitted Artwork"| HERO
    end

    VIEWS --- HERO
```

---

## III. Verification Results (`task-726` & `task-735`)

### A. Automated Build, Lint & Unit Test Gate Summary

All TypeScript compilation, Tailwind/Vite production bundling, Rust formatting, strict Clippy linting across all targets, and hermetic offline Rust unit tests passed cleanly in verification runs **`task-726`** and **`task-735`** (`TC-10.1`–`TC-10.5` in `docs/test-report.md`):

| Verification Gate | Task ID | Command / Target | Measured Result | Status |
|---|---|---|---|---|
| **Frontend Typecheck & Bundle** | `task-726` | `npm run build` (`tsc && vite build`) | Completed in **`2.60 s`** (`dist/assets/index-BPokOA36.js` **`301.74 kB`**, `index-D0ot1Dva.css` **`49.17 kB`**) | **PASS** |
| **Rust Code Formatting** | `task-735` | `cargo fmt --manifest-path src-tauri/Cargo.toml -- --check` | Exit code **`0`** | **PASS** |
| **Rust Static Linter** | `task-735` | `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings` | **`0`** warnings | **PASS** |
| **Rust Hermetic Unit Suite** | `task-735` | `cargo test --manifest-path src-tauri/Cargo.toml` | **`21 passed; 0 failed`** in **`0.07 s`** | **PASS** |
| **Standalone Windows Binary** | `task-808` | `npm run tauri build -- --no-bundle` -> `src-tauri/target/release/tree-sidebar.exe` | **`18,851,840` bytes** (`1m 04s` release compile; launched cleanly) | **PASS** |

### B. Unit Test Suite Coverage (`21/21` Passed in `0.07 s`)

Sprint 6 expanded the offline Rust suite from `20` to **`21` unit tests** (`0.07 s` total execution time) across all eight test modules (`src-tauri/src/`):

- **Music Engine (`src-tauri/src/music.rs` — 4 tests):**
  - `strips_windows_verbatim_unc_prefix` *(new in Sprint 6)*: Verifies `strip_verbatim_prefix` converts `\\?\C:\Users\Acer\Music\TreeMusic` cleanly into `C:\Users\Acer\Music\TreeMusic`.
  - `parses_yt_dlp_json_line_offline`: Verifies JSON metadata extraction including `thumbnail_url` fallback (`https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg`).
  - `clamps_volume_and_manages_queue`: Verifies `MusicController` construction, volume clamping (`[0.0, 1.0]`), and queue insertion.
  - `ranks_official_topic_artists_above_noise`: Verifies official artist ranking (`- Topic` suffix trimming and filtering).
- **Database & Settings (`src-tauri/src/db/mod.rs` — 3 tests):** `settings_roundtrip_and_patch`, `rejects_path_traversal_in_inbox_filename`, and `playlist_crud_and_cascade_delete` (including `thumbnail_url` persistence on `music_playlist_tracks`).
- **Remaining Core Modules (`14` passing tests):** `ai::tests` (`2`), `feeds::tests` (`3`), `focus::tests` (`3`), `notes::tests` (`2`), `timer::tests` (`2`), and `window::tests` (`2`).

### C. Release Binary Rebuild Status & Manual Verification Scope

1. **Standalone `.exe` Build & Stale Cache Cleanup (`task-808`):** After the older desktop instance (`PID 11176`) exited and `2` stale pre-Sprint-6 `.mp3` files (`6,527,822 bytes`) were cleared from `%LOCALAPPDATA%\com.sonuthakur.tree\music_cache`, `npm run tauri build -- --no-bundle` compiled `src-tauri/target/release/tree-sidebar.exe` (`18,851,840 bytes`, `1m 04s` release profile) and launched it cleanly as a running desktop window (`32.7 MB` Rust working set).
2. **Pending Interactive Desktop Checks (`TC-10.1`–`TC-10.5`):** Live streaming startup latency, cache hit behavior, continuous auto-next queue transitions, Fisher-Yates playlist shuffle order, live Windows `yt-dlp` MP3 downloads into `Music/TreeMusic`, WebView2 thumbnail loading from `i.ytimg.com`, and Light/Dark Mode contrast & `.shape-drift-*` motion require manual verification against the running `tree-sidebar.exe` instance. No synthetic audio latency benchmarks or unmeasured runtime timings are reported.

---

## IV. Conclusion

Sprint 6 resolves **Tree**'s core media responsiveness, continuity, Windows file-path, and visual polish gaps without adding external runtime dependencies or cloud telemetry. On the Rust backend (`src-tauri/src/music.rs`, `db/mod.rs`, `lib.rs`), `PcmPipeSource` streams `yt-dlp -g` audio directly through `ffmpeg` `s16le` stdout pipes with `600 s` search and `1800 s` stream URL TTL caches, `Lookahead=1` next-track prefetching, `250 ms` `recv_timeout` auto-next polling, `O(N)` `fisher_yates_shuffle`, `strip_verbatim_prefix` (`\\?\`) path sanitization, and SQLite-backed `thumbnail_url` and `theme_mode` persistence. On the frontend (`src/index.css`, `src/App.tsx`, and all seven modules), a 12-token `:root`/`.dark` palette, drifting ambient botanical shapes, list-view `MusicPanel` with openable playlist track management, the `BentoHome` Music Hero Card, clean pill input focus rings, and `h-9`+ targets modernize daily ergonomics. Verification gates **`task-726`** (`npm run build` in `2.60 s`), **`task-735`** (`cargo fmt --check`, `cargo clippy --all-targets -- -D warnings` with `0` warnings, and **`21/21` `cargo test` passes in `0.07 s`**), and **`task-808`** (release `tree-sidebar.exe` at **`18,851,840 bytes`** built in `1m 04s` and verified running) confirm Sprint 6 build, unit-level, and packaging readiness.

---

## References

[1] Project Proposal: *Tree: A Local-Only, Ultra-Low-RAM Windows Desktop Sidebar for Distraction-Free Productivity and Private AI*, `docs/report/proposal.md`.  
[2] Test Execution Matrix (`TC-10.1`–`TC-10.5`, `task-726`, `task-735`), `docs/test-report.md`.  
[3] Sprint 4 Release Report (Edge-Snapping Logo Tab & Bubble Bento Dashboard), `docs/report/sprint-4-bento.md`.  
[4] Sprint 3 Release Report (`v0.3.0` Warm Botanical Bento, Music Library v2 & Hybrid AI), `docs/report/sprint-3-botanical.md`.  
[5] Tauri Apps, "Tauri v2 Content Security Policy (CSP), Async Commands, and Events Reference," `[TODO: verify exact URL and access date, e.g., https://v2.tauri.app/]`.  
[6] `yt-dlp` & FFmpeg Contributors, "`yt-dlp` Format Selection (`-g`, `--restrict-filenames`, `--extractor-args`) and FFmpeg `s16le` Pipe Output Documentation," `[TODO: verify exact URL and access date]`.
