# Software Requirements Specification (`docs/requirements.md`)

**Project:** Tree — Local-Only Windows Desktop Sidebar  
**Owners:** `mira` (Product Manager), `iris` (Technical Writer)  
**Status:** v0.1.0 Shipped — Sprint 2 Polish Planned (`FR-8`–`FR-10`)  
**Target Platform:** Windows 10 / Windows 11 (x86_64)  
**Tech Stack:** Tauri v2 (Rust + WebView2), Vite + React + TypeScript + Tailwind CSS, SQLite (`rusqlite`), Chrome/Brave MV3 Extension, `yt-dlp`, `rodio`, Ollama (`127.0.0.1:11434`)

---

## 1. Scope & System Constraints

- **Local-Only Execution (with Optional Free-Tier Cloud AI):** All data storage, media playback, focus enforcement, and fallback AI inference execute locally on the user's machine. Zero cloud databases, zero user telemetry, and zero paid external APIs are permitted. In Sprint 2 (`FR-8`), the AI module optionally supports a user-supplied free-tier cloud LLM API key (e.g., Gemini API) stored locally on disk (never hardcoded).
- **OS & Privilege Boundaries:** The application runs in standard user space without requiring Administrator/UAC elevation (e.g., URL blocking uses a browser extension + loopback HTTP IPC rather than modifying `C:\Windows\System32\drivers\etc\hosts`).
- **Legal & Safety Boundaries:** Audio playback streams publicly accessible YouTube/YouTube Music audio via `yt-dlp` and local files; no DRM circumvention is performed. Process monitoring enforces a strict protected Windows system process allowlist.

---

## 2. Functional Requirements

### FR-1: Sidebar Shell, Edge Docking & System Tray
- **FR-1.1 (Edge Docking):** The application shall render as a frameless, always-on-top desktop sidebar (default width `360 px`; compact height `560–640 px` centered vertically per `FR-9`) capable of snapping/docking to either the left or right edge of the primary Windows monitor.
- **FR-1.2 (Collapse & Expand):** The user shall be able to collapse and expand the sidebar via a dedicated header toggle button (`Hide`/`Snap`), a configurable global keyboard shortcut, or clicking anywhere on the collapsed `44 px` pill (`FR-9.2`).
- **FR-1.3 (System Tray Integration):** Minimizing or hiding the sidebar shall keep the process alive in the Windows system tray with a context menu offering *Show/Hide*, *Toggle Focus Mode*, and *Quit*.
- **FR-1.4 (Single-Row Navigation):** The shell shall provide a single-row navigation bar switching between five core modules (`Notes`, `Music`, `Timer`, `News`, `AI`) plus a persistent top status bar (Focus indicator, Snap, Hide) and a persistent bottom mini-player bar.

### FR-2: Study Timer (Pomodoro, Custom & Stopwatch)
- **FR-2.1 (Preset & Custom Modes):** The timer module shall support Pomodoro presets (25 min work / 5 min short break / 15 min long break), user-defined custom countdown durations, and a count-up stopwatch mode.
- **FR-2.2 (Tabular Display):** Time readouts shall use a monospace tabular-numeral font (`tabular-nums`) to prevent horizontal layout jitter during ticks.
- **FR-2.3 (Completion Notification):** Upon countdown completion, the Rust backend shall trigger a native Windows desktop notification and optional subtle audio chime, and log session metadata to SQLite.

### FR-3: RSS News Aggregator & Stock Quote Ticker
- **FR-3.1 (Configurable RSS Feeds):** Users shall be able to add, remove, and refresh RSS/Atom feed URLs; the Rust backend shall fetch and parse feeds asynchronously without blocking the UI.
- **FR-3.2 (Public Stock Ticker):** Users shall be able to track a configurable list of stock ticker symbols using public quote endpoints requiring zero API keys.
- **FR-3.3 (Offline & Error Resilience):** Cached feed items and last-known quotes shall be stored in SQLite so the panel remains readable offline; network failures shall display a clear inline retry state.

### FR-4: Permanent Local Markdown Notes & Global Select-to-Save
- **FR-4.1 (User-Chosen Vault Directory):** Notes shall be stored as plain `.md` files in a user-selected local directory, indexed with metadata (title, tags, timestamps, file path) in SQLite.
- **FR-4.2 (CRUD & Path Safety):** Users shall be able to create, read, edit, and delete `.md` notes from the sidebar; all file operations shall canonicalize paths and reject directory traversal attempts outside the configured vault.
- **FR-4.3 (Global Select-to-Save Hotkey):** Pressing a configurable global hotkey (e.g., `Ctrl+Shift+S`) from any active Windows application shall capture the currently highlighted text (via clipboard-preserving copy) and append it—with an optional timestamp and source hint—to the active or designated inbox Markdown note.

### FR-5: Ad-Free Music Player
- **FR-5.1 (YouTube / YT Music Search & Stream):** The music module shall allow searching YouTube / YouTube Music via silent `yt-dlp` execution (`FR-10.1`), filtering results toward official/real artists (`FR-10.2`), and streaming audio ad-free through the native Rust audio engine (`rodio` / `symphonia`).
- **FR-5.2 (Local Audio Playback):** Users shall be able to load and play local audio files (`.mp3`, `.flac`, `.wav`) from disk.
- **FR-5.3 (Playback Controls & Queue):** The module and persistent mini-player bar shall support play, pause, next/previous track, queue management, and volume adjustment.

### FR-6: Focus Mode (App Blocker, URL Blocker & Region Screenshot)
- **FR-6a (Desktop App Blocker):**
  - Users shall configure a blocklist or allowlist of desktop application executable names (e.g., `discord.exe`, `steam.exe`).
  - While Focus Mode is active, the Rust process monitor shall poll running processes (at a 2,000 ms interval) and minimize or close non-permitted distracting windows/processes.
  - When Focus Mode is inactive, the process monitor loop shall be completely suspended (0% CPU usage).
- **FR-6b (Chrome & Brave URL Blocker):**
  - The Rust backend shall host a loopback-only HTTP server on `http://127.0.0.1:17321` exposing `GET /health` and `GET /focus-state`.
  - A companion Manifest V3 (MV3) browser extension for Chrome and Brave shall poll `/focus-state` and redirect or block navigation to disallowed domains (in blocklist or allowlist mode) by displaying a local extension focus screen.
- **FR-6c (Select-to-Screenshot):**
  - While Focus Mode (or quick-capture) is active, the user shall be able to trigger a screen-region selection overlay.
  - The selected region shall be captured and saved as a timestamped `.png` file in a user-selected local screenshot directory (with path canonicalization).

### FR-7: Local Uncensored AI Assistant *(Extended by `FR-8` Hybrid Mode in Sprint 2)*
- **FR-7.1 (Ollama Integration):** The AI module shall connect to a local Ollama instance (`http://127.0.0.1:11434`) and verify service availability via a status check.
- **FR-7.2 (Model Selection):** Users shall be able to select from locally installed Ollama models (defaulting in Sprint 2 to lightweight `3B` models such as `qwen2.5:3b` or `llama3.2:3b` with `keep_alive: "2m"` per `FR-8.2`, with optional larger uncensored models when desired).
- **FR-7.3 (Streaming Chat & Context):** The Rust backend shall stream tokens from the active AI provider (cloud or local Ollama) to the frontend via Tauri events (`ai-token`) so responses render incrementally without freezing the UI, and optionally persist conversation history in SQLite.

---

## 2.1 Sprint 2 Polish Requirements (`FR-8`–`FR-10`)

### FR-8: AI Hybrid Mode (`FR-7` Update)
- **FR-8.1 (Primary Fast Cloud Mode):** The AI module shall support a free-tier Gemini API (or compatible free cloud LLM API) as the primary fast mode using a user-supplied API key stored locally on disk (never hardcoded, zero telemetry), consuming `~0 MB` of local model RAM.
- **FR-8.2 (Lightweight Local Offline/Uncensored Fallback):** Local Ollama (`http://127.0.0.1:11434`) shall serve as the offline and uncensored fallback, defaulting to lightweight `3B` models (`qwen2.5:3b` or `llama3.2:3b`, ~2 GB RAM) and sending `keep_alive: "2m"` on requests so models unload quickly after idle.
- **FR-8.3 (Mode Toggle & Fallback UX):** Users shall be able to switch between `Cloud (Fast)` and `Local (Offline/Uncensored)` in the AI panel; if the cloud key is missing or the network is unavailable, the UI shall display a clear status and allow immediate fallback to local Ollama.

### FR-9: Compact & Draggable Sidebar (`FR-1` Update)
- **FR-9.1 (Compact Height & Vertical Drag):** The expanded sidebar shall default to a compact height of `~560–640 px` (e.g., `600 px`) centered vertically on the primary monitor's work area, and shall support user vertical dragging along the docked edge with the chosen vertical offset persisted locally.
- **FR-9.2 (Click-Anywhere Pill Unhide):** When collapsed to the `44 px` edge pill, clicking anywhere on the pill surface shall expand/unhide the sidebar.

### FR-10: Silent & Filtered Music (`FR-5` Update)
- **FR-10.1 (Silent Subprocess Execution):** All `yt-dlp` subprocess invocations on Windows shall set the `CREATE_NO_WINDOW` (`0x08000000`) creation flag so no Command Prompt window flashes during search or stream resolution.
- **FR-10.2 (Official / Real Artist Filtering):** Music search queries and result filtering/ranking shall prioritize official and real artist tracks (e.g., YouTube Music, ` - Topic` auto-generated artist channels, Official Artist Channels / VEVO), filtering out or demoting unrelated covers, reactions, and non-music clutter.

---

## 3. Non-Functional Requirements

| ID | Category | Requirement & Measurable Target | Verification Method |
|---|---|---|---|
| **NFR-1** | **Memory Efficiency** | Idle sidebar RAM footprint shall remain `< 80 MB` (target `40–70 MB`). Ollama models shall load on demand and unload after idle timeout (e.g., 5 min), consuming `0 MB` when unused. | Windows Task Manager / `sysinfo` process working-set measurement at idle and with modules active. |
| **NFR-2** | **Responsiveness** | Cold launch to interactive UI shall complete in `< 1.5 s`. UI animations and scrolling shall run at `60 fps` without blocking the main thread on network, `yt-dlp`, or Ollama I/O. | Startup timestamp logging; DevTools frame-time inspection during background I/O. |
| **NFR-3** | **Privacy & Local-Only** | 100% local execution. Zero telemetry, zero cloud sync, zero external analytics, and no hardcoded API keys. Loopback HTTP IPC shall bind strictly to `127.0.0.1` (never `0.0.0.0`). | Static code audit, `netstat` socket binding check, and outbound traffic inspection. |
| **NFR-4** | **System Safety** | The Focus Mode app blocker shall enforce a hardcoded protected Windows system process allowlist (`explorer.exe`, `csrss.exe`, `svchost.exe`, `dwm.exe`, `winlogon.exe`, `lsass.exe`, `services.exe`, `smss.exe`, `System`, and Tree's own PID) that cannot be terminated or minimized. | Unit tests in `src-tauri/` asserting protected processes are always skipped. |

---

## 4. User Stories

| ID | Mapped FR | User Story |
|---|---|---|
| **US-1** | FR-1 | As a student, I want a slim sidebar docked to the edge of my screen that hides with a hotkey, so that my main workspace stays uncluttered while tools remain one keypress away. |
| **US-2** | FR-2 | As a student, I want a Pomodoro and custom timer built into the sidebar, so that I can structure study blocks without opening a browser tab. |
| **US-3** | FR-3 | As a power user, I want to glance at my chosen RSS feeds and stock tickers in the sidebar, so that I stay informed without falling into social media feeds. |
| **US-4** | FR-4 | As a researcher, I want to press a global hotkey to clip highlighted text into local Markdown files, so that I own my notes permanently in plain text without cloud lock-in. |
| **US-5** | FR-5 | As a listener, I want to stream YouTube/YT Music audio and local files ad-free from a lightweight player, so that I can listen to study music without browser tab bloat or ads. |
| **US-6** | FR-6a, FR-6b | As a distracted learner, I want Focus Mode to close distracting desktop apps and block distracting websites in Chrome/Brave, so that I stay on task during study sessions. |
| **US-7** | FR-6c | As a student, I want to snip a region of my screen directly into a chosen folder during Focus Mode, so that I can save lecture slides or diagrams cleanly. |
| **US-8** | FR-7 | As a privacy-conscious user, I want to chat with a local uncensored LLM via Ollama inside the sidebar, so that my prompts never leave my laptop and cost \$0. |

---

## 5. Acceptance Criteria

1. **Shell & Docking (FR-1, NFR-1, NFR-2):**
   - **Given** Tree is launched on Windows 10/11, **when** the main window initializes, **then** it docks cleanly to the left or right screen edge at `360 px` width in `< 1.5 s` with `< 80 MB` working-set RAM.
   - **Given** the user presses the global toggle hotkey or clicks `Hide`, **when** the window collapses, **then** the tray icon remains active and restores the window on click or hotkey.
2. **Timer & Feeds (FR-2, FR-3):**
   - **Given** a 25-minute Pomodoro timer is started, **when** the countdown reaches `00:00`, **then** a Windows desktop notification fires and the session is recorded in SQLite.
   - **Given** valid RSS URLs and stock symbols are configured, **when** refreshed, **then** items render in the UI without freezing scrolling or timer ticks; **when** offline, **then** cached items remain visible with a non-blocking status indicator.
3. **Notes & Select-to-Save (FR-4):**
   - **Given** a valid local vault folder is configured, **when** the user edits and saves a note, **then** a standard `.md` file is written to disk and any path containing `..` outside the vault is rejected with a typed `AppError`.
   - **Given** text is highlighted in an external app (e.g., Chrome or PDF reader), **when** the global select-to-save hotkey is pressed, **then** the text is appended to the target `.md` file in the vault.
4. **Music Player (FR-5):**
   - **Given** a valid search query or local `.mp3`/`.flac`/`.wav` path, **when** playback is started, **then** audio plays through the system output device via `rodio` and can be paused/resumed/adjusted from the persistent mini-player bar.
5. **Focus Mode & Safety (FR-6, NFR-3, NFR-4):**
   - **Given** Focus Mode is active with `discord.exe` and `reddit.com` blocked, **when** `discord.exe` is running, **then** the Rust monitor closes/minimizes it within ~2 seconds while never touching `explorer.exe` or other protected system processes; **when** the user visits `reddit.com` in Chrome/Brave, **then** the MV3 extension redirects the tab to the local focus screen.
   - **Given** the user triggers region screenshot, **when** a screen rectangle is selected, **then** a valid `.png` is saved to the configured screenshot directory.
   - **Given** Focus Mode is turned OFF, **when** inspecting CPU and network activity, **then** the process monitor consumes `0%` CPU and `/focus-state` returns `active: false`.
6. **Local AI (FR-7, NFR-1):**
   - **Given** Ollama is running on `127.0.0.1:11434`, **when** the user sends a prompt, **then** tokens stream incrementally into the chat view; **when** Ollama is stopped, **then** the UI displays a plain-language error with a Retry action without crashing.
7. **AI Hybrid Mode (FR-8, NFR-1, NFR-3):**
   - **Given** a valid user-supplied free Gemini API key is saved locally and `Cloud (Fast)` mode is selected, **when** the user sends a prompt, **then** the response streams/returns without loading a local Ollama model (`0 MB` Ollama RAM).
   - **Given** `Local (Offline/Uncensored)` mode is selected (or the machine is offline), **when** the user sends a prompt, **then** Ollama runs `qwen2.5:3b` or `llama3.2:3b` with `keep_alive: "2m"` and unloads after 2 minutes of inactivity.
8. **Compact & Draggable Sidebar (FR-9, FR-1):**
   - **Given** Tree launches, **when** the main window renders, **then** it defaults to `~560–640 px` height centered vertically on the docked edge and can be dragged vertically by the user.
   - **Given** the sidebar is collapsed to the `44 px` pill, **when** the user clicks anywhere on the pill, **then** the sidebar immediately expands.
9. **Silent & Filtered Music (FR-10, FR-5):**
   - **Given** the user searches for or plays a track on Windows, **when** `yt-dlp` runs, **then** zero Command Prompt windows flash on screen (`CREATE_NO_WINDOW`).
   - **Given** the user searches for a song/artist, **when** results are returned, **then** official/real artist channels (e.g., YouTube Music / ` - Topic` / Official Artist channels) are prioritized and non-official clutter is filtered out.
