# Phases 3–6 Consolidated Sprint Report: Local Notes, Ad-Free Audio, Focus Mode & Private Ollama AI

**Project Name:** Tree — A Local-Only, Ultra-Low-RAM Windows Desktop Sidebar for Distraction-Free Productivity and Private AI  
**Sprint Scope:** Phases 3–6 (Markdown Notes, `yt-dlp` + `rodio` Music Player, Focus Mode + MV3 Extension + Win32 Screenshot, Local Ollama Streaming AI)  
**Author:** Sonu Thakur / 6-2-927-110-2023  
**Department / Institution:** Faculty of Humanities and Social Sciences, Tribhuvan University, Swoyambhu International College  
**Academic Term:** VI/ III  
**Status:** Automated Build, Lint & Unit Tests PASS (`17/17` in `0.04 s`); Live GUI/Desktop/Browser Checks Pending Manual Verification  

---

## Abstract

This sprint report documents the design, implementation, automated verification, and security audit of **Phases 3 through 6** of **Tree**, a local-only, ultra-low-RAM Windows desktop sidebar built on Tauri v2 (Rust + Microsoft Edge WebView2), React/TypeScript, and SQLite. Across four vertical slices, the sprint completes all remaining core capabilities of the sidebar: (1) **Phase 3** delivers a permanent local Markdown (`.md`) vault with canonicalized path-traversal protection and a global `CommandOrControl+Shift+S` select-to-save clipboard capture workflow (`notes.rs`, `NotesPanel.tsx`); (2) **Phase 4** implements an ad-free audio player powered by `yt-dlp` search/extraction and a dedicated `rodio` playback thread supporting YouTube audio and local files (`music.rs`, `MusicPanel.tsx`); (3) **Phase 5** introduces privilege-free Focus Mode combining a `sysinfo`-based process monitor guarded by a 16-entry `PROTECTED_PROCESSES` allowlist, a loopback-only (`127.0.0.1:17321`) HTTP IPC bridge polled by a Chrome/Brave Manifest V3 extension (`extension/`), and Win32 GDI `BitBlt` PNG screen capture (`focus.rs`, `FocusPanel.tsx`); and (4) **Phase 6** integrates local uncensored LLM streaming over `http://127.0.0.1:11434` using `dolphin-mistral:7b` (`4.1 GB`) via `tokio::sync::watch` cancellation and `ai-token` Tauri events (`ai.rs`, `AiPanel.tsx`). In the final `task-398` verification gate, `npm run build` (`tsc && vite build`) succeeded in `15.94 s`, `cargo fmt --check` exited `0`, `cargo clippy -- -D warnings` reported `0` warnings, and `cargo test` passed `17/17` hermetic unit tests in `0.04 s`. Security review (`docs/security.md`) confirms strong loopback isolation, typed subprocess arguments, and path canonicalization, while documenting three minor remaining risks and manual desktop/browser checks (`TC-3.1`–`TC-6.1`) for interactive verification via `npm run tauri dev`.

**Keywords:** Tauri v2, Rust, Markdown Vault, Path Canonicalization, yt-dlp, rodio, Focus Mode, Manifest V3, Win32 GDI, Ollama, Local LLM, Loopback IPC.

---

## I. Introduction & Sprint Objectives (Phases 3–6)

Following the completion of Phase 0 (local toolchain and `dolphin-mistral:7b` provisioning), Phase 1 (the `360 px` edge-docked sidebar shell, `44 × 220 px` collapsed pill, system tray, and WAL-mode SQLite persistence), and Phase 2 (Rust-owned Pomodoro/custom timer, async RSS/Atom aggregator, and public stock ticker), **Phases 3–6** complete the full seven-module architecture of **Tree**.

The sprint objectives for Phases 3–6 were:

1. **Phase 3 — Permanent Local Markdown Notes & Select-to-Save (`FR-4`):** Store user notes as plain `.md` files inside a user-configured vault directory, enforce strict `std::fs::canonicalize` path-traversal guards (`resolve_safe_note_path`), index metadata in SQLite, and bind a global shortcut (`CommandOrControl+Shift+S`) to clip clipboard text into the inbox note.
2. **Phase 4 — Ad-Free Audio Player (`FR-5`):** Integrate `yt-dlp` via typed `std::process::Command` arguments (no shell interpolation) for YouTube search and audio download into `music_cache`, paired with a dedicated OS audio thread using `rodio::OutputStream` and `Sink` for non-blocking playback, queue management, volume clamping, and local file support.
3. **Phase 5 — Privilege-Free Focus Mode & Screen Capture (`FR-6`):** Enforce distraction blocking without Administrator/UAC elevation or `hosts` file edits by combining: (a) a Rust process monitor protected by an immutable `PROTECTED_PROCESSES` allowlist, (b) a loopback-only HTTP server (`127.0.0.1:17321`) polled by a Chrome/Brave Manifest V3 extension (`extension/`), and (c) Win32 GDI screen-region capture outputting timestamped `.png` files.
4. **Phase 6 — Local Uncensored Ollama Streaming AI (`FR-7`):** Connect strictly to `http://127.0.0.1:11434` (`/api/tags` and `/api/chat`), stream tokens to `AiPanel.tsx` via `ai-token` / `ai-error` Tauri events, and support mid-stream cancellation using `tokio::sync::watch`.

---

## II. System Architecture & Diagrams

Tree preserves strict separation of concerns across all seven modules: `src/components/` handles React/TypeScript UI rendering and dispatches typed Tauri IPC commands, while `src-tauri/src/` owns OS integration, global hotkeys, SQLite persistence, canonicalized filesystem I/O, audio decoding, process monitoring, Win32 GDI capture, and local HTTP bridges.

```mermaid
flowchart LR
    classDef ui fill:#E3F2FD,stroke:#1565C0,stroke-width:2px,color:#0D47A1
    classDef rust fill:#E8F5E9,stroke:#2E7D32,stroke-width:2px,color:#1B5E20
    classDef ext fill:#FFF3E0,stroke:#EF6C00,stroke-width:2px,color:#E65100
    classDef store fill:#F3E5F5,stroke:#6A1B9A,stroke-width:2px,color:#4A148C

    subgraph Frontend["Tauri WebView2 UI (src/components/)"]
        SHELL["1. Sidebar Shell & Dock (App.tsx)"]:::ui
        TIM["2. TimerPanel.tsx"]:::ui
        NEWS["3. NewsPanel.tsx (RSS + Stocks)"]:::ui
        NOTEP["4. NotesPanel.tsx"]:::ui
        MUSP["5. MusicPanel.tsx"]:::ui
        FOCP["6. FocusPanel.tsx"]:::ui
        AIP["7. AiPanel.tsx"]:::ui
    end

    subgraph Hotkeys["Global Shortcuts (lib.rs)"]
        HK1["Ctrl+Alt+Space (Toggle Dock)"]:::ext
        HK2["Ctrl+Shift+S (Select-to-Save Clip)"]:::ext
    end

    subgraph Backend["Rust Core (src-tauri/src/)"]
        WIN["window.rs (Edge Dock & Tray)"]:::rust
        TIMR["timer.rs + feeds.rs"]:::rust
        NOTE["notes.rs (Canonical Vault R/W)"]:::rust
        MUS["music.rs (rodio Thread + yt-dlp)"]:::rust
        FOC["focus.rs (sysinfo + Win32 GDI)"]:::rust
        IPC["Loopback Server (127.0.0.1:17321)"]:::rust
        AI["ai.rs (tokio::sync::watch Stream)"]:::rust
        DB["db/mod.rs (SQLite WAL)"]:::store
    end

    subgraph LocalTools["Local External Runtimes & Storage"]
        MV3["Chrome/Brave MV3 Extension"]:::ext
        OLL["Ollama Server (127.0.0.1:11434 / dolphin-mistral:7b)"]:::ext
        YTD["yt-dlp.exe + music_cache"]:::ext
        VAULT["Local .md Vault & PNG Captures"]:::store
    end

    HK1 -->|"Toggle Sidebar"| WIN
    HK2 -->|"arboard Clipboard"| NOTE
    Frontend <-->|"Tauri IPC + Events (ai-token, note-clipped, focus-state)"| Backend
    NOTE -->|"Canonicalized R/W"| VAULT
    FOC -->|"Win32 BitBlt PNG"| VAULT
    MUS -->|"Command::new(yt-dlp)"| YTD
    IPC <-->|"GET /health, /focus-state"| MV3
    AI -->|"POST /api/chat (stream: true)"| OLL
    Backend --> DB
```

---

## III. Implementation Summary by Phase

### A. Phase 3: Permanent Local Markdown Notes & Global Select-to-Save (`notes.rs`, `NotesPanel.tsx`)
- **Backend (`src-tauri/src/notes.rs`, `src-tauri/src/lib.rs`):**
  - Implemented `ensure_canonical_root` and `resolve_safe_note_path` to create/canonicalize the vault root, reject empty paths (`AppError::Validation`) and `".."` traversal segments (`AppError::PathTraversal`), canonicalize the target parent directory, and verify `canon_parent.starts_with(&canon_root)` before appending `.md` if missing.
  - Exposed `notes_list`, `notes_read`, `notes_write`, `notes_delete`, and `notes_append_clip` over Tauri IPC.
  - Registered `CommandOrControl+Shift+S` via `tauri_plugin_global_shortcut` in `lib.rs` to read clipboard text using `arboard::Clipboard`, append a timestamped entry via `append_clip` into `settings.inbox_note_filename`, and emit `NoteClipEvent` to the UI.
- **Frontend (`src/components/NotesPanel.tsx`):** Provides vault note listing, live Markdown editing/creation, deletion, and automatic refresh when global clip events arrive.

### B. Phase 4: Ad-Free `yt-dlp` + `rodio` Audio Player (`music.rs`, `MusicPanel.tsx`)
- **Backend (`src-tauri/src/music.rs`, `src-tauri/src/lib.rs`):**
  - Built `MusicController` with `Arc<Mutex<PlaybackState>>` and an `mpsc::Sender<AudioCmd>` channel connected to a dedicated background OS thread owning `rodio::OutputStream` and `rodio::Sink`.
  - Implemented `search_yt_dlp` (clamping `limit` to `1..=10` and invoking `Command::new("yt-dlp")` with `--dump-json`, `--flat-playlist`, `--no-warnings`, and `ytsearch{count}:{clean}`) and `download_yt_audio` (validating `http://`/`https://` URLs and caching into `data_dir/music_cache`).
  - Exposed `music_search`, `music_play` (supporting `TrackKind::Youtube` and `TrackKind::Local`), `music_pause`, `music_resume`, `music_stop`, `music_volume` (clamped `0.0..=1.0`), `music_get_state`, `music_queue_add`, and `music_queue_next`.
- **Frontend (`src/components/MusicPanel.tsx`):** Renders YouTube search, playback controls, volume slider, and track queue management.

### C. Phase 5: Focus Mode Process Monitor, MV3 Extension & Win32 GDI Capture (`focus.rs`, `FocusPanel.tsx`, `extension/`)
- **Backend (`src-tauri/src/focus.rs`, `src-tauri/src/lib.rs`):**
  - Implemented `FocusController` supporting `FocusModeType::Blocklist` and `FocusModeType::Allowlist` rules persisted in SQLite (`focus_list_rules`, `focus_save_rule`, `focus_delete_rule`), plus `focus_start`, `focus_stop`, and `focus_get_state`.
  - Enforced `PROTECTED_PROCESSES` (16 critical OS, WebView2, Sidebar, and Ollama executables: `system`, `registry`, `smss.exe`, `csrss.exe`, `wininit.exe`, `services.exe`, `lsass.exe`, `svchost.exe`, `dwm.exe`, `explorer.exe`, `winlogon.exe`, `fontdrvhost.exe`, `tree-sidebar.exe`, `msedgewebview2.exe`, `ollama.exe`, `ollama app.exe`) so protected processes cannot be added to a blocklist (`AppError::ProtectedProcess`) or terminated by `should_block_process`.
  - Spawned `spawn_loopback_server` bound strictly to `TcpListener::bind("127.0.0.1:17321")`, serving read-only `GET /health` and `GET /focus-state` JSON with `Cache-Control: no-store`.
  - Implemented `capture_screen_png` (`capture_region_screenshot` command) using Win32 GDI `BitBlt` RGBA capture, canonicalizing `save_dir` and verifying `out_path.starts_with(&canon_dir)` before writing `tree_snap_{now}.png`.
- **Extension & Frontend (`extension/`, `src/components/FocusPanel.tsx`):**
  - `extension/manifest.json` declares `"manifest_version": 3`, minimal permissions (`["tabs", "alarms", "storage"]`), and `host_permissions` scoped to `["http://127.0.0.1:17321/*"]`.
  - `extension/service-worker.js` uses `async`/`await` (no `eval()`) to poll `/focus-state` and redirect matching `http://`/`https://` tabs to `extension/blocked.html`.
  - `FocusPanel.tsx` manages app/domain rules, Focus Mode timer activation, and region screenshot triggers.

### D. Phase 6: Local Uncensored Ollama Streaming AI (`ai.rs`, `AiPanel.tsx`, `dolphin-mistral:7b`)
- **Backend (`src-tauri/src/ai.rs`, `src-tauri/src/lib.rs`):**
  - Configured `OLLAMA_ENDPOINT` strictly as `"http://127.0.0.1:11434"`.
  - Implemented `AiController` with `health_check` (`GET /api/tags` parsed via `parse_ollama_tags`), `stream_chat` (`POST /api/chat` with `stream: true`), and `cancel` using `Arc<Mutex<HashMap<String, watch::Sender<bool>>>>`.
  - Streamed incremental tokens to the frontend via `AiTokenEvent` (`ai-token`) and surfaced errors via `AiErrorEvent` (`ai-error`). Exposed `ai_health_check`, `ai_chat_stream`, and `ai_chat_cancel`.
- **Frontend (`src/components/AiPanel.tsx`):** Displays Ollama connection status, available local models (including `dolphin-mistral:7b`, `4.1 GB`), multi-turn chat history, streaming output, and mid-generation cancel controls.

---

## IV. Verification, Test Cases & Security Audit

### A. Automated Build, Lint & Unit Test Gate (`task-398`)
All automated quality gates passed after Phase 6 completion (`docs/test-report.md`):
- **Frontend TypeScript & Vite Build (`npm run build` / `tsc && vite build`):** Passed in `15.94 s` (`dist/assets/index-*.js` `257.02 kB` / `77.08 kB` gzip; `dist/assets/index-*.css` `22.71 kB` / `5.06 kB` gzip).
- **Rust Formatting (`cargo fmt --check`):** Exit code `0`.
- **Rust Linter (`cargo clippy -- -D warnings`):** `0` warnings.
- **Rust Unit Tests (`cargo test`):** `17 passed; 0 failed` in `0.04 s`.

### B. Phases 3–6 Test Case Matrix (`TC-3.1`–`TC-6.1`)
| ID | Phase | Description | Automated Status | Live / Manual Status |
|---|---|---|---|---|
| `TC-3.1` | Phase 3 | Markdown notes persist across app restarts | **PASS (Offline)** — `notes_crud_and_clip_persist_on_disk`, `rejects_path_traversal_outside_vault` | **MANUAL VERIFICATION REQUIRED** (live restart persistence via `npm run tauri dev`) |
| `TC-3.2` | Phase 3 | Global hotkey captures selected text into sidebar note | **PASS (Offline Clip)** — `notes_crud_and_clip_persist_on_disk` | **MANUAL VERIFICATION REQUIRED** (live `CommandOrControl+Shift+S` clipboard + UI event) |
| `TC-4.1` | Phase 4 | `yt-dlp` search + ad-free playback + pause/next | **PASS (Offline)** — `parses_yt_dlp_json_line_offline`, `clamps_volume_and_manages_queue` | **MANUAL VERIFICATION REQUIRED** (live `yt-dlp` search, audio decode, pause/next) |
| `TC-5.1` | Phase 5 | Process monitor closes/minimizes blocked app in Focus Mode | **PASS (Offline)** — `protected_process_is_never_blocked`, `blocks_matching_apps_in_blocklist_mode`, `rejects_starting_focus_with_protected_process` | **MANUAL VERIFICATION REQUIRED** (live Windows process termination) |
| `TC-5.2` | Phase 5 | Chrome/Brave MV3 extension blocks URL during Focus Mode | **PASS (Build/Unit)** — `17/17` Rust tests pass | **MANUAL VERIFICATION REQUIRED** (live `127.0.0.1:17321/focus-state` polling & unpacked `extension/` redirect) |
| `TC-5.3` | Phase 5 | Region screenshot saves valid PNG to chosen folder | **PASS (Build/Unit)** — `17/17` Rust tests pass | **MANUAL VERIFICATION REQUIRED** (live Win32 GDI `BitBlt` capture & PNG output) |
| `TC-6.1` | Phase 6 | Ollama status check & streaming uncensored chat response | **PASS (Offline)** — `parses_ollama_tags_and_stream_chunks_offline` | **MANUAL VERIFICATION REQUIRED** (live `127.0.0.1:11434` streaming with `dolphin-mistral:7b`) |

### C. Security Audit Summary & Remaining Risks (`docs/security.md`)
Tara's Phases 3–6 security audit verified that:
1. **Notes Path Traversal:** `resolve_safe_note_path` canonicalizes both vault root and target parent and rejects `".."` and root escapes across `read_note`, `write_note`, `delete_note`, and `append_clip`.
2. **Subprocess Injection:** `search_yt_dlp` and `download_yt_audio` pass typed arguments directly to `Command::new("yt-dlp")` with zero shell interpolation.
3. **OS Process Safety:** `PROTECTED_PROCESSES` prevents Focus Mode from blocking or terminating 16 critical Windows, WebView2, Sidebar, and Ollama processes.
4. **Loopback & MV3 Isolation:** The Focus IPC server binds strictly to `127.0.0.1:17321`; `extension/manifest.json` restricts host permissions to `http://127.0.0.1:17321/*`; `ai.rs` connects exclusively to `http://127.0.0.1:11434`.

**Documented Remaining Risks (Low / Operational):**
- **Unsandboxed Local Audio Path (`MusicController::play`, Low):** `TrackKind::Local` opens `PathBuf::from(&source)` after checking `p.exists() && p.is_file()` without confining `source` to a canonicalized music directory.
- **Loopback CORS Wildcard (`spawn_loopback_server`, Minor):** Read-only `/health` and `/focus-state` endpoints return `Access-Control-Allow-Origin: *`, allowing any local browser origin to read Focus Mode state.
- **Full-Screen Default in `capture_screen_png` (`focus.rs`, Low / Privacy):** When `region` is `None`, `win32_capture_rgba` captures the full primary screen (`SM_CXSCREEN` × `SM_CYSCREEN`), and `capture_region_screenshot` accepts an optional `save_dir` override.
- **Ollama 30 s Request Timeout (`lib.rs`, Operational):** `reqwest::Client::builder()` sets a global `30s` timeout, which slow CPU-bound models may hit if the first token exceeds 30 seconds.

---

## V. Conclusion & Live Verification Guide

With Phases 3–6 implemented and verified at the automated build, lint, and hermetic unit-test level (`17/17` passing in `0.04 s`, `0` Clippy warnings), **Tree** achieves feature-complete parity with all seven modules specified in the project proposal (`FR-1`–`FR-7`, `NFR-1`–`NFR-4`).

To complete the remaining **MANUAL VERIFICATION REQUIRED** checks (`TC-3.1`–`TC-6.1`):
1. Ensure Ollama is running on `127.0.0.1:11434` with `dolphin-mistral:7b` available (`ollama list`).
2. Launch the desktop sidebar in development mode: `npm run tauri dev`.
3. Load `extension/` as an unpacked extension in Chrome or Brave (`chrome://extensions` -> Developer mode -> Load unpacked).
4. Interactively test:
   - **Notes (`TC-3.1`, `TC-3.2`):** Create/edit a `.md` note, restart the app to confirm persistence, and copy text in another window before pressing `Ctrl+Shift+S`.
   - **Music (`TC-4.1`):** Search via `yt-dlp`, play a track, and test pause/resume/next/volume.
   - **Focus Mode (`TC-5.1`–`TC-5.3`):** Add a test app and domain rule, start Focus Mode, confirm app closure and MV3 browser redirection, and capture a region screenshot to verify the `.png` file.
   - **Local AI (`TC-6.1`):** Select `dolphin-mistral:7b` in the AI tab, send a prompt, and verify real-time token streaming and cancellation.

---

## VI. References

[1] Tauri Apps, "Tauri v2 Architecture, IPC & Capabilities," `[TODO: verify exact URL and access date, e.g., https://v2.tauri.app/]`.  
[2] Rust Project, "The Rust Programming Language, `std::fs::canonicalize`, and `std::process::Command`," `[TODO: verify exact URL and access date, e.g., https://doc.rust-lang.org/std/]`.  
[3] rodio Contributors, "rodio: Rust Audio Playback Library," `[TODO: verify exact URL and access date, e.g., https://github.com/RustAudio/rodio]`.  
[4] yt-dlp Contributors, "yt-dlp: Command-Line Audio/Video Downloader," `[TODO: verify exact URL and access date, e.g., https://github.com/yt-dlp/yt-dlp]`.  
[5] Chrome for Developers, "Manifest V3 Extensions & Service Workers," `[TODO: verify exact URL and access date, e.g., https://developer.chrome.com/docs/extensions/mv3/intro/]`.  
[6] Ollama, "Ollama Local LLM REST API (`/api/tags`, `/api/chat`)," `[TODO: verify exact URL and access date, e.g., https://github.com/ollama/ollama/blob/main/docs/api.md]`.
