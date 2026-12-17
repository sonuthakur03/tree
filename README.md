# Tree — Local-Only Windows Desktop Sidebar

**Tree** is a lightweight, local-first Windows 10/11 (`x86_64`) desktop sidebar built with **Tauri v2 (Rust + WebView2)**, **React 19 / TypeScript (`strict: true`)**, **Tailwind CSS v4**, and **SQLite (`rusqlite`)**. It consolidates daily study and productivity tools—notes, ad-free music, timers, RSS/stocks, distraction blocking, screenshots, and hybrid AI—into a single native executable (`tree-sidebar.exe`) without Electron memory bloat, cloud databases, or telemetry.

---

## Features

- **Bubble Bento Shell & Edge-Snapping Logo Tab (`440 × 660 px` ↔ `52 × 56 px`):**
  - Frameless, always-on-top **Bubble Bento** interface (`src/components/BentoHome.tsx`) with bundled `@fontsource/nunito` typography, six circular pastel navigation bubbles, ambient botanical styling, and smooth 10-step ease-out cubic collapse/expand motion (`apply_window_dock_animated`).
  - Collapses to a **`52 × 56 px`** **Nano Banana Tree logo** tab (`src/assets/tree-logo.png`); click to expand or drag `>= 5 px` to reposition and snap flush to the nearest left or right screen edge (`window_snap_nearest_edge`).
  - Includes Windows System Tray controls and a **Save & Exit (`✕`)** header button that flushes unsaved Markdown notes and cleanly stops active audio/Focus Mode before exiting (`app_quit`).
- **Permanent Local Markdown Notes & Global Select-to-Save (`notes.rs`):**
  - Plain `.md` storage inside a user-chosen vault (`Documents\TreeNotes` default) with `std::fs::canonicalize` path-traversal protection (`resolve_safe_note_path`).
  - `1,200 ms` debounced auto-save, flush-on-switch/unmount, and global `Ctrl + Shift + S` clipboard capture (`notes_append_clip`).
- **Ad-Free Music Player & Offline Library (`music.rs`):**
  - Searches YouTube via silent `yt-dlp` (`CREATE_NO_WINDOW = 0x0800_0000`), prioritizes official/topic artist tracks (`rank_official_tracks`), and plays audio on a dedicated `rodio` OS thread.
  - Supports SQLite playlists (`music_playlists`, `music_playlist_tracks` with `ON DELETE CASCADE`), local `.mp3`/`.flac`/`.wav`/`.ogg` playback, and permanent offline `.mp3` downloads into `Music\TreeMusic`.
- **Study Timer (`timer.rs`):**
  - Authoritative Rust `tokio` 1-second tick loop guarded by a monotonic `generation` counter across Pomodoro (`25m` / `5m` / `15m`), custom countdown, and stopwatch modes, with native Windows notifications and SQLite session logging (`timer_sessions`).
- **RSS News & Public Stock Ticker (`feeds.rs`):**
  - Non-blocking `quick-xml` RSS/Atom aggregator and Yahoo Finance v8 quote ticker (zero API keys) with SQLite offline caching (`from_cache`) and URL scheme sanitization.
- **Privilege-Free Focus Mode & Screenshots (`focus.rs` + `extension/`):**
  - **App Blocker:** `sysinfo` process monitor (`2,000 ms` poll only when active) protected by an immutable 16-entry `PROTECTED_PROCESSES` Windows/system allowlist.
  - **Chrome/Brave URL Blocker:** Strictly loopback HTTP bridge (`127.0.0.1:17321`) polled by the companion Manifest V3 browser extension (`extension/`), redirecting blocked domains to `blocked.html` without UAC or `hosts` file edits.
  - **PNG Capture:** Win32 GDI `BitBlt` PNG capture saved to a canonicalized directory (`Pictures\TreeSnaps` default).
- **Hybrid Gemini + Low-RAM Ollama AI (`ai.rs`):**
  - Supports fast Google Gemini (`gemini-2.5-flash`, `gemini-2.5-pro`, `gemini-2.0-flash`, or custom model ID) using a user-supplied local key passed via the `x-goog-api-key` HTTPS header (`0 MB` local model RAM).
  - Automatically or manually falls back to local **Ollama** (`127.0.0.1:11434`, defaulting to `qwen2.5:3b` with `keep_alive: "2m"` and `num_ctx: 2048`), with NDJSON streaming (`ai-token`), `tokio::sync::watch` cancellation, and one-click **Save to Note**.

---

## Architecture Overview

| Layer | Directory | Responsibilities |
|---|---|---|
| **Frontend UI** | `src/` | React 19, TypeScript (`strict: true`), Tailwind CSS v4, `@fontsource/nunito`; renders Bubble Bento shell and module panels via typed `@tauri-apps/api` IPC (`withGlobalTauri: false`). |
| **Rust Core** | `src-tauri/src/` | Tauri v2 shell, `window.rs` edge docking, `notes.rs` vault FS, `music.rs` `yt-dlp` + `rodio` thread, `timer.rs` tick loop, `feeds.rs` RSS/stocks, `focus.rs` process monitor + `127.0.0.1:17321` HTTP server + Win32 GDI, `ai.rs` Gemini/Ollama router, and `db/` SQLite WAL (`8` tables in `schema.sql`). |
| **Browser Extension** | `extension/` | Chrome/Brave Manifest V3 service worker polling `http://127.0.0.1:17321/focus-state` (`tabs`, `alarms`, `storage`). |
| **Documentation** | `docs/` | Requirements, business feasibility, UI/UX design tokens, architecture, IPC contract, security review, test report, learning log, and IEEE reports under `docs/report/`. |

---

## Prerequisites & Build Commands

### Runtime Prerequisites (Windows 10 / 11 `x86_64`)
- **Build Toolchain:** Node.js (LTS), Rust (`rustup` / `cargo`), and Visual Studio 2022 C++ Build Tools (`link.exe`).
- **Music Streaming & MP3 Downloads:** `yt-dlp`, `ffmpeg` (and `deno` for JS extraction) available on `PATH`.
- **Offline Fallback AI *(Optional)*:** [Ollama](https://ollama.com/) running locally on `127.0.0.1:11434` (e.g., `ollama pull qwen2.5:3b`).
- **Focus Mode URL Blocker *(Optional)*:** Open `chrome://extensions` or `brave://extensions`, enable **Developer mode**, click **Load unpacked**, and select `extension/`.

### Development, Testing & Release Commands

```powershell
# Install frontend dependencies
npm install

# Run Tree in development mode
npm run tauri dev

# Build standalone Windows executable & NSIS installer
npm run tauri build

# Frontend TypeScript check + Vite production bundle
npm run build

# Rust formatting, strict Clippy lints, and offline unit tests (20/20)
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo clippy --manifest-path src-tauri/Cargo.toml -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml
```

---

## Keyboard Shortcuts

| Shortcut / Control | Action |
|---|---|
| `Ctrl + Alt + Space` | Global Show / Hide Tree window |
| `Ctrl + Shift + S` | Global **Select-to-Save**: append clipboard text to `inbox.md` |
| `Ctrl + Alt + D` | Flip screen-edge dock (`Left` ↔ `Right`) |
| `Ctrl + 1` .. `Ctrl + 6` | Switch between **Home**, **Timer**, **Music**, **Notes**, **News**, and **AI** |
| Header `‹` / `›` or `✕` | Collapse to `52 × 56 px` edge logo tab (`‹`/`›`) or **Save & Exit** (`✕`) |

---

## Documentation & College Reports

- **[User & Setup Guide](USAGE.md)** — Daily walkthrough for Notes, Music, Timer, News, Focus Mode, and Local AI.
- **[Final IEEE College Project Report](docs/report/final-ieee-report.md)** — Complete 8-chapter consolidated IEEE report (Introduction, Literature Review, System Analysis, System Design with Use Case / ER / Sequence Diagrams, Implementation, Testing & Security Verification, Conclusion, and References).
- **[Reports Index & Sprint Milestones](docs/report/README.md)** — Covers [Proposal](docs/report/proposal.md), [Phase 0](docs/report/phase-0-setup.md), [Phase 1](docs/report/phase-1-shell.md), [Phase 2](docs/report/phase-2-timer-feeds.md), [Phases 3–6](docs/report/phase-3-6-sprint.md), [Sprint 2 Plan](docs/report/sprint-2-plan.md), [Sprint 3 Botanical](docs/report/sprint-3-botanical.md), and [Sprint 4 Bento](docs/report/sprint-4-bento.md).
- **Engineering Specs:** [Requirements](docs/requirements.md) · [Architecture](docs/architecture.md) · [IPC Contract](docs/ipc-api.md) · [Design](docs/design.md) · [Business](docs/business.md) · [Test Report](docs/test-report.md) · [Security Audit](docs/security.md) · [Learning Log](docs/learning-log.md)
