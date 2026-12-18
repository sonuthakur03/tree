# Tree: A Local-Only, Ultra-Low-RAM Windows Desktop Sidebar for Distraction-Free Productivity and Private AI

**Project Type:** Solo Student Project (Software Engineering / Desktop Systems)  
**Project Name:** Tree  
**Author:** Sonu Thakur / 6-2-927-110-2023  
**Department / Institution:** Faculty of Humanities and Social Sciences, Tribhuvan University, Swoyambhu International College  
**Academic Term:** VI / III  
**Target Platform:** Windows 10 / Windows 11 (`x86_64`)  
**Release State:** Package Version `0.1.0` (`tree-sidebar.exe`, Final Release `task-1152` Complete; `25/25` Automated Unit Tests PASS)

---

## Abstract

Students and technical power users on Windows routinely juggle separate browser tabs and desktop applications for study timers, Markdown note-taking, background music streaming, news and market monitoring, distraction blocking, screen capture, and AI assistance. This fragmentation causes substantial memory overhead (often exceeding 1.5 GB of RAM across Chromium tabs and Electron runtimes), subscription fatigue, algorithmic distractions, and cloud privacy exposure. This report presents the design, implementation, and verification of **Tree**, a local-only, low-RAM Windows desktop sidebar built with **Tauri v2 (Rust + Microsoft Edge WebView2)**, **React 19 / TypeScript (`strict: true`)**, **Tailwind CSS v4**, **SQLite (`rusqlite`, WAL mode)**, a companion **Chrome/Brave Manifest V3 (MV3) browser extension**, **`yt-dlp` + `ffmpeg` + `rodio`**, and a **Hybrid AI** router combining user-supplied **Google Gemini API** access with local **Ollama** fallback. Across Phase 0 provisioning and iterative implementation sprints (culminating in the **Bubble Bento** interface with Light/Dark mode, bundled `Nunito` typography, the edge-snapping `52 × 56 px` Nano Banana Tree logo tab, real-time PCM music streaming with shuffle/auto-next/playlists/thumbnails, Nepal RSS & MeroLagani NEPSE quotes opening in Brave, Clock Timer & Alarm, Focus Blocklist/Allowlist mode, and a **Save & Exit** note auto-save flush), **Tree** unifies seven core productivity modules into a single **`18,992,128`-byte** (~`18.11 MiB`) native Windows executable (`tree-sidebar.exe`) targeting `< 80 MB` idle RAM and zero vendor cloud COGS. Automated verification across the final release (`task-1152`) confirms **`npm run build` (`tsc && vite build`) passing in `2.35 s`**, **`cargo fmt --check` exiting `0`**, **`cargo clippy --all-targets -- -D warnings` reporting `0` warnings**, and **`cargo test` passing `25/25` hermetic unit tests in `0.03 s`**. Interactive Windows desktop, Task Manager RAM, and live MV3 browser checks remain documented honestly as **MANUAL VERIFICATION REQUIRED** pending live desktop execution.

**Keywords:** Desktop Sidebar, Tauri v2, Rust, WebView2, Local-First Software, SQLite WAL, Manifest V3, Focus Mode, `yt-dlp`, `rodio`, Hybrid AI, Ollama, Bubble Bento UI.

---

## Chapter I. Introduction

### 1.1 Background and Motivation

Knowledge workers and university students spend hours inside multi-window Windows environments combining research PDFs, code editors, and web browsers. Essential daily study utilities—a Pomodoro countdown timer, quick note capture, distraction-free study music, news/market tracking, website/application blocking, screenshot capture, and AI assistance—are typically scattered across standalone applications and persistent browser tabs.

This tool sprawl creates an ongoing trade-off between utility availability and system efficiency on consumer laptops equipped with 16 GB of shared memory. Relying on multiple cloud-connected desktop apps and browser tabs consumes large amounts of working memory, introduces recurring subscription fees, exposes learners to algorithmic feeds and advertisements, and routes private study notes and prompts through external servers.

### 1.2 Problem Statement

Three core engineering and usability problems motivate the development of **Tree**:

1. **Memory and Resource Bloat:** Chromium-based browsers and Electron-wrapped desktop applications bundle duplicate rendering engines and Node.js/V8 runtimes, consuming hundreds of megabytes to gigabytes of RAM even when idle. On 16 GB RAM laptops—particularly when running integrated graphics (which share system RAM) alongside IDEs or local AI models—background utility bloat degrades overall responsiveness.
2. **Fragmentation, Subscriptions, and Distractions:** Stitching together separate products (cloud note editors, ad-supported streaming tabs, paid website blockers, and metered AI chatbots) forces frequent window switching, recurring monthly costs, and constant exposure to advertisements and recommendation feeds.
3. **Privacy Exposure and Cloud Lock-In:** Cloud-first note apps and hosted AI interfaces transmit user text, prompts, and telemetry to external servers, storing user knowledge in proprietary formats or remote databases rather than plain local files.

### 1.3 Objectives

The primary objectives of the **Tree** project are:

1. **Build an Ultra-Low-RAM Native Desktop Shell (`FR-1`, `FR-9`, `NFR-1`, `NFR-2`):** Implement an always-on-top, frameless, edge-docked Windows sidebar using Tauri v2 and Rust (`440 × 660 px` Bubble Bento shell collapsing smoothly to a `52 × 56 px` edge-snapping logo tab), targeting `< 80 MB` idle RAM (`40–70 MB`) and `< 1.5 s` cold launch.
2. **Provide Local-First Time, Information, and Knowledge Management (`FR-2`, `FR-3`, `FR-4`):** Deliver an authoritative Rust-owned Pomodoro/custom/stopwatch timer, an offline-resilient RSS/Atom and public stock ticker, and plain-text local Markdown (`.md`) notes with path-traversal protection, global `Ctrl+Shift+S` select-to-save clipping, debounced auto-save, and a Save & Exit flush workflow.
3. **Enable Ad-Free, DRM-Compliant Audio Playback (`FR-5`, `FR-10`):** Stream publicly accessible YouTube/YouTube Music audio via silent `yt-dlp` execution (`CREATE_NO_WINDOW`) and local `.mp3`/`.flac`/`.wav`/`.ogg` files through a dedicated `rodio` OS audio thread, complete with official-artist ranking, SQLite playlists, and permanent offline `.mp3` downloads.
4. **Enforce Safe, Privilege-Free Focus Mode (`FR-6`, `NFR-3`, `NFR-4`):** Combine a Rust Win32/`sysinfo` process monitor guarded by a 16-entry `PROTECTED_PROCESSES` allowlist, a Chrome/Brave MV3 browser extension communicating over loopback-only HTTP (`127.0.0.1:17321`), and Win32 GDI PNG screen capture—without requiring Administrator/UAC elevation or modifying the Windows `hosts` file.
5. **Integrate Hybrid Private AI (`FR-7`, `FR-8`):** Support fast free-tier Google Gemini API inference (`0 MB` local model RAM via user-supplied local key) alongside zero-egress, low-RAM local Ollama (`127.0.0.1:11434`, `qwen2.5:3b` fallback with `keep_alive: "2m"` and `num_ctx: 2048`).

### 1.4 Scope of Tree

**Tree** is scoped as a solo student software engineering project targeting **Windows 10 (1903+) and Windows 11 (`x86_64`)** systems with the **Microsoft Edge WebView2 Runtime**. Its operational boundaries are strictly defined:

- **Local-First Persistence:** Application settings, timer sessions, focus rules, cached feeds/quotes, and music playlists reside in a local SQLite database (`tree.db` in `app_local_data_dir`), while user notes and screen captures are written directly to user-chosen local folders (`Documents/TreeNotes`, `Pictures/TreeSnaps`, `Music/TreeMusic`).
- **Zero Telemetry and Privilege Boundaries:** Tree collects zero usage telemetry, binds local IPC strictly to `127.0.0.1`, runs entirely in standard Windows user space without UAC elevation, and avoids any DRM circumvention.
- **External Local Dependencies:** YouTube search and MP3 extraction require `yt-dlp` and `ffmpeg` (plus `deno` for JS signature extraction) on `PATH`; offline local AI requires Ollama running on `127.0.0.1:11434`; browser URL blocking requires loading the unpacked MV3 extension (`extension/`) in Google Chrome or Brave Browser.

---

## Chapter II. Background and Literature Review

### 2.1 Architectural Rationale: Electron and Browser Sidebars vs. Tauri v2

Desktop sidebars and productivity wrappers commonly fail the low-memory constraint because of their underlying application runtime:

- **Electron Applications:** Electron packages an entire Chromium browser engine and Node.js runtime with each application, which typically elevates baseline idle memory consumption to ~200–300+ MB before user content loads `[TODO: cite official Electron and Tauri v2 architecture benchmarks/docs]`.
- **Browser-Integrated Sidebars (Microsoft Edge, Opera, Arc):** Built-in browser sidebars share the parent browser's multi-process footprint (often 400–1,000+ MB across active tabs `[TODO: verify vendor memory measurements]`). While convenient for web panels and bookmarks, browser-hosted sidebars are constrained by the browser sandbox: they cannot monitor or close distracting native Windows `.exe` processes, manage a native OS audio decoding thread independent of browser tabs, or write directly to arbitrary user-chosen local Markdown vaults and screenshot folders without browser download prompts.
- **Tauri v2 + Rust + WebView2:** Tauri v2 separates presentation from native execution. The UI renders inside the OS-provided **Microsoft Edge WebView2** component rather than bundling Chromium, while all system-level logic—SQLite persistence, filesystem canonicalization, Tokio async networking, `rodio` audio playback, Win32 GDI capture, and `sysinfo` process monitoring—executes in compiled Rust native code.

### 2.2 Comparative Review of Existing Systems and Commercial Alternatives

Table I compares **Tree** qualitatively against browser sidebars and multi-app productivity stacks, and Table II summarizes verified competitor pricing teardowns conducted in `docs/business.md`.

**Table I: Qualitative Comparison of Existing Desktop Productivity Approaches**

| System / Category | Execution Model | Estimated Memory Footprint (Qualitative) | Key Capabilities | Identified Limitations |
|---|---|---|---|---|
| **Browser Sidebars** (Edge, Opera, Arc) | Embedded inside full Chromium browser process | High (typically 400–1,000+ MB with active tabs) `[TODO: verify live measurements]` | Web panels, bookmarks, basic media controls | Cannot close distracting native Windows `.exe` apps; lacks local `.md` vault CRUD and Win32 folder-pinned screenshots; tied to browser lifecycle `[TODO: verify vendor feature docs]` |
| **Separate Multi-App Stack** (e.g., Notion + Spotify + Cold Turkey + ChatGPT) | Multiple Electron / browser / native processes | Very High (often > 1.5 GB combined) `[TODO: verify live measurements]` | Deep domain-specific features | High RAM contention on 16 GB laptops; context-switching friction; ads on free tiers or stacked subscriptions; cloud lock-in for notes and AI |
| **Tree (Implemented)** | Single Tauri v2 binary (Rust + WebView2) + MV3 Extension + On-Demand AI | Ultra-Low (target `< 80 MB` idle; `0 MB` local AI RAM in Gemini mode or on-demand `3B` Ollama) | Unified sidebar: Notes (`Ctrl+Shift+S`), Ad-Free Music + Playlists, Timer, RSS/Stocks, Focus Mode (App + URL + PNG), Hybrid AI | Windows-first (`x86_64`); requires local `yt-dlp`/`ffmpeg` for YouTube audio and Ollama for offline LLM inference |

**Table II: Verified Competitor Pricing Teardown (`docs/business.md`)**

| Competitor & Source | Verified Pricing Tiers | Capabilities Unlocked in Paid Tiers | Strategic Takeaway for Tree |
|---|---|---|---|
| **Cold Turkey Blocker** (`getcoldturkey.com/pricing`) | **Free:** \$0 (website blocks, exceptions, timed blocks, stats, 7-day Pro trial)<br>**Blocker Pro:** **\$45 USD one-time** (lifetime updates across personal Windows/macOS devices; 20% student discount; 30-day refund) | Desktop app blocking, scheduled blocks, password locking, strict lock modes, allowances | Validates **one-time pricing** for strict local Windows focus tools; confirms subscriptions are unnecessary when backend compute is local. |
| **Freedom** (`freedom.to/pricing`) | **Free:** \$0 (unlimited devices, custom blocklists, manual sessions capped at 2 hrs)<br>**Monthly:** **\$8.99/mo**<br>**Yearly:** **\$39.99/yr** (\$3.33/mo)<br>**Forever:** **\$199** (frequently discounted to **\$99.50**)<br>**Teams:** \$99–\$999/mo | Unlimited session length, recurring schedules, Locked Mode, ambient focus sounds, cross-device sync (Windows/macOS/iOS/Android) | Freedom justifies recurring fees and \$199 lifetime pricing via **cross-device mobile+desktop sync**. Because Tree is Windows-only and local-only, subscription pricing is not justified. |
| **Raycast** (`raycast.com/pricing`) | **Free:** \$0 (core launcher, window management, extensions, snippets, clipboard)<br>**Pro:** **\$10/mo** (\$8/mo billed annually = \$96/yr)<br>**Pro+:** **\$20/mo** (\$16/mo annual = \$192/yr)<br>**Pro Max:** **\$50/mo** (\$40/mo annual = \$480/yr)<br>**Team:** \$12/user/mo annual | Cloud Sync, unlimited clipboard history, custom themes, **500–7,500 monthly cloud AI credits** (plus BYOK/MCP on Pro+) | Core desktop utility shells are expected to be free; Raycast monetizes **cloud AI compute and sync**. Tree's Ollama and user-key Gemini routing incur \$0 vendor COGS. |

### 2.3 Architectural Decision Records (`docs/decisions.md`)

Four core architectural decisions shaped **Tree** prior to implementation and guided all subsequent sprints:

1. **ADR-0001 — Tauri v2 (Rust + WebView2) over Electron / Next.js:** Adopted to cut baseline idle RAM from ~300 MB to a target 40–70 MB using the OS-provided WebView2 renderer and compiled Rust Win32/filesystem bindings.
2. **ADR-0002 — `yt-dlp` + Native `rodio` Audio over Spotify DRM Bypass:** Adopted to stream publicly accessible YouTube/YouTube Music audio ad-free locally via external CLI extraction and Rust audio decoding without circumventing proprietary DRM (`AGENTS.md` compliance).
3. **ADR-0003 — Chrome/Brave MV3 Extension + Loopback HTTP IPC (`127.0.0.1:17321`) over `hosts` File Editing:** Adopted so URL blocking/allowlisting operates dynamically in standard user space without requiring UAC/Administrator privileges or system-wide `hosts` file mutation.
4. **ADR-0004 — Local Ollama Inference (Expanded to Hybrid Gemini + Low-RAM `3B` Ollama in Sprint 2–3):** Initially targeted `dolphin-llama3:8b` Q4_K_M / `dolphin-mistral:7b` on demand (0 MB when idle); refined during Sprint 2–3 to pair a `0 MB` local-RAM Gemini API primary path with a compact `qwen2.5:3b` (`keep_alive: "2m"`, `num_ctx: 2048`) local fallback for smoother performance on 16 GB shared-memory laptops.

---

## Chapter III. System Analysis

### 3.1 Functional Requirements (`FR-1`–`FR-10` and Sprint 3–5 Extensions)

Tree's functional requirements evolved from the initial `v0.1.0` baseline (`FR-1`–`FR-7`) through Sprint 2 polish (`FR-8`–`FR-10` in `docs/requirements.md`) and Sprints 3–5 + Save & Exit refinements:

- **FR-1 (Sidebar Shell, Edge Docking & System Tray):** Frameless, always-on-top desktop sidebar docking to the Left or Right edge of the active monitor (`toggle_sidebar_dock`), collapsible to a compact edge rail, accompanied by a Windows System Tray menu (*Show / Hide Tree*, *Expand Sidebar*, *Quit Tree*) and global visibility shortcut (`Ctrl+Alt+Space`).
- **FR-2 (Study Timer):** Supports Pomodoro presets (`25m` work, `5m` short break, `15m` long break), validated custom countdowns (`> 0 s`), and a count-up stopwatch (`timer_start`, `timer_pause`, `timer_resume`, `timer_reset`), with `tabular-nums` digits, native Windows notifications on completion, and SQLite session persistence (`timer_sessions`).
- **FR-3 (RSS News Aggregator & Stock Ticker):** Configurable RSS/Atom feed subscriptions (`news_add_feed`, `news_remove_feed`, `fetch_news`) and public Yahoo Finance v8 stock symbol watchlist (`stocks_add_symbol`, `stocks_remove_symbol`, `fetch_stocks`) executed asynchronously with SQLite offline caching (`from_cache: true` on network failure).
- **FR-4 (Permanent Local Markdown Notes & Global Select-to-Save):** Plain `.md` storage inside a user-configurable vault directory (`Documents/TreeNotes` default), full CRUD (`notes_list`, `notes_read`, `notes_write`, `notes_delete`), strict path canonicalization and traversal rejection, and global `CommandOrControl+Shift+S` clipboard clipping (`notes_append_clip`) emitting `notes-clip-saved`.
- **FR-5 (Ad-Free Music Player):** YouTube/YouTube Music search and audio playback via `yt-dlp` + `rodio` (`music_search`, `music_play`, `music_pause`, `music_resume`, `music_stop`, `music_volume`, `music_queue_add`, `music_queue_next`), plus local `.mp3`/`.flac`/`.wav`/`.ogg` playback.
- **FR-6 (Privilege-Free Focus Mode & Capture):**
  - **FR-6a (App Blocker):** Configurable `blocklist`/`allowlist` rules persisted in SQLite (`focus_rules`); while active, a Rust `sysinfo` loop polls every `2,000 ms` and terminates matching distracting processes while strictly skipping `PROTECTED_PROCESSES`; when inactive, polling consumes `0%` CPU.
  - **FR-6b (URL Blocker):** Loopback-only HTTP server (`127.0.0.1:17321`) serving `GET /health` and `GET /focus-state` to the companion Chrome/Brave MV3 extension (`extension/`), redirecting disallowed tabs to `blocked.html`.
  - **FR-6c (Screen Capture):** Win32 GDI `BitBlt` PNG capture (`capture_region_screenshot`) writing timestamped `.png` files (`tree_snap_{now}.png`) into a canonicalized user-chosen folder (`Pictures/TreeSnaps` default).
- **FR-7 (Local Uncensored AI Assistant):** Connects to local Ollama (`http://127.0.0.1:11434`) for model discovery (`/api/tags`), streaming NDJSON chat (`/api/chat` -> `ai-token`), and mid-stream cancellation (`ai_chat_cancel`).
- **FR-8 (Hybrid AI Mode — Sprint 2 `FR-7` Update, Implemented in Sprint 3):** Sets free-tier Google Gemini API (`gemini-2.5-flash`, `gemini-2.5-pro`, `gemini-2.0-flash`, or custom model ID) as primary fast mode using a user-supplied key stored locally (`0 MB` local LLM RAM), with automatic and manual fallback to low-RAM local Ollama (`qwen2.5:3b`, `keep_alive: "2m"`, `num_ctx: 2048`).
- **FR-9 (Compact, Draggable & Edge-Snapping Shell — Sprint 2 `FR-1` Update, Expanded in Sprints 3–4):** Replaces full-height `100vh` docking with a compact vertically centered floating window (`440 × 660 px` in Sprint 4–5), free header/pill dragging (`>= 5 px` drag threshold) with nearest-edge snapping (`window_snap_nearest_edge`), persisted `yPx`, ease-out cubic sliding (`apply_window_dock_animated`), and click-anywhere expansion from the `52 × 56 px` Nano Banana Tree logo tab.
- **FR-10 (Silent `yt-dlp` & Official Artist Ranking — Sprint 2 `FR-5` Update, Expanded in Sprint 3):** Suppresses Windows console popups via `CREATE_NO_WINDOW` (`0x0800_0000`) on all `yt-dlp` invocations, ranks official artist channels (` - Topic`, `VEVO`, `Official`) above covers/reactions/long loops (`rank_official_tracks`), and adds SQLite playlists (`music_playlists`, `music_playlist_tracks`) plus permanent offline `.mp3` downloads (`music_download`, `music_list_downloads`).
- **Sprint 4–5 & Save & Exit Refinements:** Adds the `BentoHome` landing dashboard (`5m`/`15m`/`25m`/`50m` pop-a-bubbles, circular SVG ring, Mint Music card, Lavender Quick Note tile, Buttercream Focus & AI tile, and bottom Quick-Note pill), bundled `@fontsource/nunito` typography, 6 circular pastel navigation bubbles, botanical ambient background, `1,200 ms` debounced note auto-save, and the header **Save & Exit (`✕`)** button flushing unsaved note changes before stopping active music/focus controllers and exiting cleanly (`app_quit`).

### 3.2 Non-Functional Requirements (`NFR-1`–`NFR-4`)

Table III summarizes the non-functional requirements and verification methods specified in `docs/requirements.md`.

**Table III: Non-Functional Requirements Specification**

| ID | Category | Measurable Target | Verification Method |
|---|---|---|---|
| **NFR-1** | **Memory Efficiency** | Idle sidebar RAM footprint `< 80 MB` (target `40–70 MB`). Cloud Gemini consumes `0 MB` local model RAM; Ollama loads on demand and unloads after `2 min` idle (`keep_alive: "2m"`, `num_ctx: 2048`). | Windows Task Manager working-set measurement (manual live check `TC-1.2`); payload inspection in `ai.rs`. |
| **NFR-2** | **Responsiveness** | Cold launch `< 1.5 s`; smooth UI rendering (`60 fps`, `prefers-reduced-motion` compliant); all network, `yt-dlp`, and LLM I/O offloaded to Tokio async tasks, `spawn_blocking`, or dedicated OS threads. | Live startup timing (`TC-1.1` manual); static inspection of `spawn_blocking` / `tokio::spawn` / `mpsc` audio thread. |
| **NFR-3** | **Privacy & Local-Only** | Zero telemetry, zero cloud sync databases, zero hardcoded API keys. Loopback IPC binds strictly to `127.0.0.1:17321` (never `0.0.0.0`); Ollama hardcoded to `http://127.0.0.1:11434`. | Static security audit (`docs/security.md`), `netstat -ano` loopback check (`TC-0.4`), CSP review. |
| **NFR-4** | **System Safety** | Focus Mode enforces an immutable hardcoded `PROTECTED_PROCESSES` allowlist (16 Windows, WebView2, Sidebar, and Ollama executables) that cannot be added to a blocklist or terminated. | Offline unit tests in `src-tauri/src/focus.rs` (`protected_process_is_never_blocked`, `rejects_starting_focus_with_protected_process`). |

### 3.3 Feasibility, Cost, and Storage Footprint Analysis

Per `docs/business.md`, **Tree** incurs **\$0.00/user/month** in marginal cloud infrastructure COGS because persistence, media streaming, focus enforcement, and fallback LLM inference execute on the user's own hardware (and optional Gemini API usage uses the user's personal free-tier key). Table IV summarizes the cost structure and scenario analysis, while Table V records the exact Phase 0 disk footprint measured on the development host.

**Table IV: Unit Economics and Scenario Feasibility Summary (`docs/business.md`)**

| Dimension | Local-Only Free v1 (Current Scope) | Optional Future One-Time Pro *(Hypothetical Estimate)* | Notes / Guardrails |
|---|---|---|---|
| **Cloud DB / Sync / Telemetry** | \$0.00 / user / mo | \$0.00 / user / mo | Prohibited by `NFR-3` (100% local). |
| **AI Inference** | \$0.00 / user / mo | \$0.00 / user / mo | Local Ollama (`127.0.0.1:11434`) or user's own free Gemini key. |
| **Distribution & Bandwidth** | \$0.00 | \$0.00 | Static GitHub Releases + direct client fetch (`yt-dlp`, RSS). |
| **Fixed / Transaction Costs** | \$0 (self-use) | ~\$120–\$400/yr code signing *(estimate)* + ~2.9%+\$0.30 Stripe *(estimate)* | Guardrail: Keep v1 free; do not purchase signing certs or build billing until validation script confirms demand. |
| **Go/No-Go Verdict** | **`BUILD`** | **Deferred post-v1** | *Best case (guess):* ~45 MB idle RAM, replaces fragmented paid tools. *Expected (guess):* daily-driver utility; ~1%–3% conversion if freemium. *Worst case:* SmartScreen friction on unsigned binaries or `yt-dlp` YouTube breakage. |

**Table V: Measured Phase 0 Toolchain & Runtime Storage Footprint (`docs/test-report.md`, `phase-0-setup.md`)**

| Host Directory / Component | Contents | Measured Size | Verification Reference |
|---|---|---|---|
| `C:\Users\Acer\.rustup` | `stable-x86_64-pc-windows-msvc` toolchain & docs | `1,339.33 MB` | `Rustlang.Rustup` v`1.29.3` (`TC-0.1`) |
| `C:\Users\Acer\.cargo` | Cargo cache & registry metadata | `171.42 MB` | `cargo 1.100.1` (`TC-0.1`) |
| `C:\Users\Acer\AppData\Local\Programs\Ollama` | Ollama runtime binaries & libraries | `3,471.57 MB` | `Ollama.Ollama` v`0.40.22` (`TC-0.1`) |
| `C:\Users\Acer\.ollama` | Local LLM weights (`dolphin-mistral:7b`, ID `5dc8c5a2be65`) | `3,918.60 MB` (`4,108,947,121 bytes`) | `task-218` (`4.1 GB` in `ollama list`, `TC-0.3`) |
| `C:\Users\Acer\AppData\Local\Microsoft\WinGet\Packages` | `yt-dlp` (`v2026.12.12`), `FFmpeg` (`9.1`), `Deno` (`v2.9.9`) | `1,301.87 MB` | `task-164` / `task-172` (`TC-0.1`) |
| **Total Measured Base + Weights** | **All Phase 0 CLI runtimes & initial LLM weights** | **`10,202.79 MB` (~`10.20 GB`)** | Plus VS 2022 C++ Build Tools `v17.14.47` (`link.exe`) in `Program Files (x86)` (`TC-0.2`) |

### 3.4 Target Hardware Fit (`Ryzen 7 8840HS / Radeon 780M / 16 GB RAM`)

Tree is engineered specifically for thin-and-light student laptops powered by an **AMD Ryzen 7 8840HS (8 cores / 16 threads)**, integrated **AMD Radeon 780M** graphics (which share system memory), **16 GB DDR5/LPDDR5 RAM**, and a **256 GB+ SSD**. During `v0.1.0` live evaluation (`docs/tasks.md`), running `7B`–`8B` local models (`dolphin-mistral:7b`, `4.1 GB` on disk; ~5–6 GB resident RAM) alongside a browser and IDE pushed total system memory close to 13–14 GB and introduced warmup latency. Introducing Hybrid AI (`FR-8`) in Sprints 2–3 resolved this hardware bottleneck: primary **Gemini API** mode leaves **`0 MB`** of local LLM weight footprint on the laptop, while offline fallback defaults to **`qwen2.5:3b`** (~2 GB RAM) with **`keep_alive: "2m"`** and **`options.num_ctx: 2048`** to bound KV-cache allocation and release memory two minutes after chat inactivity.

---

## Chapter IV. System Design

### 4.1 Layered Architecture and Concurrency Model

Tree enforces strict separation of concerns (`AGENTS.md`, `docs/architecture.md`):

- **Presentation Layer (`src/`):** Vite + React 19 + TypeScript (`strict: true`) + Tailwind CSS v4 renders inside WebView2 with `withGlobalTauri: false`. Frontend modules dispatch typed `invoke(...)` requests and subscribe to Tauri push events (`window-state-changed`, `notes-clip-saved`, `timer-tick`, `timer-completed`, `music-state`, `focus-state-changed`, `ai-token`, `ai-error`).
- **Native Core (`src-tauri/src/`):**
  - **Tokio Async Runtime:** Executes non-blocking RSS/stock HTTP fetches (`reqwest` with `rustls-tls`), animated window docking (`apply_window_dock_animated`), `1 s` timer ticks, `2,000 ms` Focus process monitoring, loopback HTTP IPC (`127.0.0.1:17321`), and Gemini/Ollama streaming, while offloading synchronous `yt-dlp` subprocesses onto `tokio::task::spawn_blocking`.
  - **Dedicated Audio Thread (`music.rs`):** Because `rodio::OutputStream` on Windows WASAPI/CPAL is neither `Send` nor `Sync` across async threads, `MusicController` spawns one dedicated OS thread (`std::thread::spawn`) owning `OutputStream` and `Option<Sink>`, driven via a `std::sync::mpsc` `AudioCmd` channel (`PlayFile`, `Pause`, `Resume`, `Stop`, `Volume`).
  - **Thread-Safe SQLite (`db/mod.rs`):** Wraps `rusqlite::Connection` in `std::sync::Mutex` and configures `PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = ON`, and `PRAGMA busy_timeout = 5000` in `schema.sql`.
  - **Typed IPC Error Contract (`error.rs`):** All 51 Tauri IPC commands return `Result<T, AppError>`, serializing cleanly into `{ code, message }` JSON payloads across 14 enum variants (`INVALID_PATH`, `PATH_TRAVERSAL`, `NOT_FOUND`, `VALIDATION`, `DATABASE`, `IO`, `NETWORK`, `MEDIA`, `FOCUS_HOOK`, `PROTECTED_PROCESS`, `SCREENSHOT`, `OLLAMA`, `WINDOW`, `INTERNAL`).

### 4.2 Use Case Diagram

Figure 1 models the system boundary and actor interactions across **Tree**'s seven productivity modules, browser extension bridge, and local/cloud AI providers.

```mermaid
flowchart LR
    classDef actor fill:#FEF3C7,stroke:#8A5A00,stroke-width:2px,color:#172B24
    classDef core fill:#DDF3E4,stroke:#2E7D5B,stroke-width:2px,color:#172B24
    classDef focus fill:#FDE2D2,stroke:#C2593F,stroke-width:2px,color:#172B24
    classDef ai fill:#EAF6FF,stroke:#1565C0,stroke-width:2px,color:#0D47A1

    USER(["Student / Power User"]):::actor
    WINOS(["Windows OS / Tray / Clipboard"]):::actor
    BROWSER(["Chrome / Brave MV3 Extension"]):::actor
    OLLAMA(["Local Ollama 127.0.0.1:11434"]):::actor
    GEMINI(["Google Gemini HTTPS API"]):::actor

    subgraph TreeSystem["Tree Desktop Sidebar Boundary (Tauri v2 + Rust)"]
        UC1(["UC-1: Drag, Edge-Snap & Collapse to 52x56 Logo Tab"]):::core
        UC2(["UC-2: Save, Auto-Flush & Exit Safely"]):::core
        UC3(["UC-3: Manage Local .md Vault & Ctrl+Shift+S Clip"]):::core
        UC4(["UC-4: Search Official Music, Playlists & Save MP3"]):::core
        UC5(["UC-5: Run Pomodoro / Custom / Stopwatch Timer"]):::core
        UC6(["UC-6: Read RSS News & Offline-Cached Stock Ticker"]):::core
        UC7(["UC-7: Enforce App/URL Focus Mode & PNG Capture"]):::focus
        UC8(["UC-8: Chat via Hybrid Gemini / Ollama 3B AI"]):::ai
    end

    USER --> UC1
    USER --> UC2
    USER --> UC3
    USER --> UC4
    USER --> UC5
    USER --> UC6
    USER --> UC7
    USER --> UC8

    UC1 <--> WINOS
    UC2 --> UC3
    UC3 <--> WINOS
    UC5 --> WINOS
    UC7 --> WINOS
    UC7 <-->|"GET 127.0.0.1:17321/focus-state"| BROWSER
    UC8 -->|"HTTPS x-goog-api-key"| GEMINI
    UC8 -.->|"Fallback / Local Mode"| OLLAMA
```

### 4.3 Entity-Relationship Diagram (All 8 SQLite Tables)

Figure 2 presents the complete relational schema implemented in `src-tauri/src/db/schema.sql` (`tree.db`, WAL mode, `PRAGMA foreign_keys = ON`). All eight tables are included, showing primary keys (`PK`), unique constraints (`UK`), foreign keys (`FK`), and the cascade relationship between `music_playlists` and `music_playlist_tracks`.

```mermaid
erDiagram
    music_playlists ||--o{ music_playlist_tracks : "contains (ON DELETE CASCADE)"

    notes_index {
        INTEGER id PK
        TEXT title
        TEXT path UK
        TEXT tags_json
        INTEGER size_bytes
        INTEGER created_at_unix
        INTEGER updated_at_unix
    }

    timer_sessions {
        INTEGER id PK
        TEXT mode "pomodoro_work | short_break | long_break | custom | stopwatch"
        TEXT label
        INTEGER target_secs
        INTEGER actual_secs
        INTEGER completed "0 or 1"
        INTEGER started_at_unix
        INTEGER ended_at_unix
    }

    focus_rules {
        INTEGER id PK
        TEXT kind "app | domain"
        TEXT value
        TEXT mode "blocklist | allowlist"
        INTEGER enabled "0 or 1"
        INTEGER created_at_unix
    }

    rss_feeds {
        INTEGER id PK
        TEXT url UK
        TEXT title
        INTEGER enabled "0 or 1"
        INTEGER last_fetched_unix
        TEXT cached_items_json
    }

    stock_watchlist {
        INTEGER id PK
        TEXT symbol UK
        TEXT display_name
        REAL last_price
        REAL last_change_abs
        REAL last_change_pct
        TEXT currency
        INTEGER updated_at_unix
    }

    app_settings {
        TEXT key PK "app_settings"
        TEXT value_json "Serialized AppSettings JSON"
        INTEGER updated_at_unix
    }

    music_playlists {
        INTEGER id PK
        TEXT name UK
        INTEGER created_at_unix
    }

    music_playlist_tracks {
        INTEGER id PK
        INTEGER playlist_id FK
        TEXT track_id
        TEXT kind "youtube | local"
        TEXT title
        TEXT artist
        INTEGER duration_secs
        TEXT source
        INTEGER added_at_unix
    }
```

### 4.4 Sequence Diagram: Focus Mode Enforcement and Save & Exit Note Flush

Figure 3 traces the runtime interaction across two critical cross-process lifecycles: (1) Focus Mode activation across Rust, Win32/`sysinfo`, loopback HTTP (`127.0.0.1:17321`), and the Chrome/Brave MV3 service worker; and (2) note editing with debounced auto-save followed by the **Save & Exit (`✕`)** flush before clean process termination (`app_quit`).

```mermaid
sequenceDiagram
    actor User
    participant UI as "Sidebar UI (App.tsx / Panels)"
    participant Notes as "Notes Module (notes.rs)"
    participant Focus as "FocusController (focus.rs)"
    participant HTTP as "Loopback Server (127.0.0.1:17321)"
    participant Ext as "Chrome/Brave MV3 Service Worker"
    participant Core as "Rust Core (lib.rs / music.rs)"

    rect rgba(253, 226, 210, 0.45)
        Note over User,Ext: Phase A — Privilege-Free Focus Mode Enforcement
        User->>UI: Click "Start Focus Mode" (apps + domains)
        UI->>Focus: invoke("focus_start", config)
        Focus->>Focus: Validate against PROTECTED_PROCESSES (33 entries)
        Focus-->>UI: FocusState { active: true } + emit("focus-state-changed")
        loop Every 2,000 ms while active
            Focus->>Focus: sys.refresh_processes() -> skip PROTECTED_PROCESSES
            Focus-->>Focus: Kill matched blocked apps
        end
        Ext->>HTTP: GET /focus-state (alarm / tabs.onUpdated)
        HTTP-->>Ext: 200 OK { active: true, mode, domains }
        User->>Ext: Open blocked domain in Chrome/Brave
        Ext-->>User: chrome.tabs.update -> blocked.html
    end

    rect rgba(221, 243, 228, 0.45)
        Note over User,Core: Phase B — Debounced Auto-Save and Save & Exit Flush
        User->>UI: Edit Markdown note in NotesPanel
        UI->>UI: Set dirty = true (1,200 ms debounce armed)
        User->>UI: Click header Save & Exit button (✕)
        UI->>UI: handleSafeExit() awaits flushNoteRef.current()
        alt dirty == true and path selected
            UI->>Notes: invoke("notes_write", { path, content })
            Notes->>Notes: resolve_safe_note_path() canonicalizes & checks root
            Notes-->>UI: NoteMeta written to .md vault
        end
        UI->>Core: invoke("app_quit")
        Core->>Core: music.stop() + focus.stop()
        Core-->>UI: app.exit(0)
    end
```

---

## Chapter V. Implementation

### 5.1 Phase 0: Toolchain, Media Pipeline, and Local AI Provisioning

Phase 0 provisioned all required runtimes on Windows using official `winget` manifests (`task-164`, `11m0s`, exit `0`) and verified `PATH` resolution (`task-172`, `17s`, exit `0`): `Rustlang.Rustup` (`v1.29.3`, `rustc 1.100.1`, `cargo 1.100.1`, `stable-x86_64-pc-windows-msvc`), `yt-dlp.yt-dlp` (`v2026.12.12`), `yt-dlp.FFmpeg` (`9.1-full_build`), `DenoLand.Deno` (`v2.9.9`), and `Ollama.Ollama` (`v0.40.22`). Because `stable-x86_64-pc-windows-msvc` requires Microsoft's native linker (`link.exe`) and Windows SDK libraries, `Microsoft.VisualStudio.2022.BuildTools` (`v17.14.47`) was installed (`task-201`, `7m57s`, exit `0`). Local weights for `dolphin-mistral:7b` (`5dc8c5a2be65`, `3,918.60 MB` in `C:\Users\Acer\.ollama`) were pulled (`task-218`, `420.33 s`), and `netstat -ano` verified Ollama bound strictly to `127.0.0.1:11434`.

### 5.2 Core Shell, Edge-Snap Dragging, and Animated Docking (`window.rs`, `lib.rs`, `db/mod.rs`, `error.rs`)

- **Geometry Constants & Pure Math (`src-tauri/src/window.rs`):** Defines `EXPANDED_WIDTH_PX = 440`, `EXPANDED_HEIGHT_PX = 660`, `COLLAPSED_WIDTH_PX = 52`, and `COLLAPSED_HEIGHT_PX = 56`, wrapped inside `WindowController` (`Mutex<WindowState>`). Separating pure coordinate functions (`compute_dock_geometry` and `compute_nearest_edge_snap`) from `WebviewWindow` API calls enables deterministic unit testing without a live monitor handle.
- **10-Step Ease-Out Cubic Slide (`apply_window_dock_animated`):** When toggling `collapsed`, `toggle_sidebar_dock` runs `apply_window_dock_animated`, interpolating `(width, height, y)` across `10` steps spaced `14 ms` apart (~`140 ms` total) using the ease-out cubic curve:

  $$\text{ease}(t) = 1 - (1 - t)^3, \quad t = \frac{\text{step}}{10}$$

  At each step, `x` is recomputed (`0.0` for `DockEdge::Left`, `(screen_w - w).max(0.0)` for `DockEdge::Right`) so the screen-touching edge stays pinned flush while the inner border glides smoothly.
- **Edge-Snapping Drag & Click-vs.-Drag (`src/App.tsx`, `window.rs`, `capabilities/default.json`):** `src-tauri/capabilities/default.json` grants `"core:window:allow-start-dragging"` on `"main"`. When collapsed into the `52 × 56 px` Nano Banana Tree logo tab, `handlePillPointerDown` / `handlePillPointerMove` / `handlePillPointerUp` measure Euclidean displacement (`Math.hypot`). Movements `< 5 px` (or `Enter`/`Space`) expand the sidebar, whereas movements `>= 5 px` invoke `getCurrentWindow().startDragging()` and snap the window flush to the nearest horizontal monitor edge via `window_snap_nearest_edge`, clamping and saving `yPx` in `WindowState` and persisting `dock_edge` in `tree.db`. Dragging the expanded header (`handleHeaderPointerDown`, excluding `[data-no-drag='true']`) uses the same snap command.
- **System Tray, Settings & Typed Errors:** `setup_tray` (`lib.rs`) adds *Show / Hide Tree*, *Expand Sidebar* (which emits `"window-state-changed"`), and *Quit Tree*. `DbState` (`db/mod.rs`) loads and patches `AppSettings` JSON inside `app_settings`, while `AppError` (`error.rs`) ensures zero runtime `.unwrap()` panics across all 51 IPC commands.

### 5.3 Permanent Markdown Notes, Select-to-Save, and Save & Exit Flush (`notes.rs`, `NotesPanel.tsx`, `App.tsx`, `lib.rs`)

- **Path Canonicalization & Traversal Guards (`src-tauri/src/notes.rs`):** `resolve_safe_note_path` trims input, rejects empty paths (`AppError::Validation`) and `".."` segments (`AppError::PathTraversal`), creates and canonicalizes the vault root via `ensure_canonical_root`, creates and canonicalizes the target parent directory (`std::fs::canonicalize`), and asserts `canon_parent.starts_with(&canon_root)` before normalizing the `.md` extension. This guards both existing and newly created notes across `notes_list`, `notes_read`, `notes_write`, `notes_delete`, and `notes_append_clip`.
- **Global Select-to-Save (`Ctrl+Shift+S`):** Registered via `tauri_plugin_global_shortcut` in `lib.rs`, `CommandOrControl+Shift+S` reads system clipboard text using `arboard::Clipboard`, appends a timestamped section to `settings.inbox_note_filename` (`inbox.md` default), and emits `"notes-clip-saved"` to refresh `NotesPanel.tsx` and surface a confirmation pill.
- **Debounced Auto-Save & Save & Exit Button:** In `src/components/NotesPanel.tsx`, edits set `dirty = true` and trigger a `1,200 ms` debounced `notes_write` auto-save (`"Auto-saved"` status pill). Switching notes via `openNote` flushes any dirty buffer prior to reading the next file, and `registerFlush` exposes `flushFn` (using `latestRef` to avoid stale closures, plus flushing on unmount) to `src/App.tsx`. Clicking the header **Save & Exit (`✕`)** button (`handleSafeExit`) awaits `flushNoteRef.current()` before invoking the Rust `app_quit` command (`lib.rs`), which cleanly stops active audio (`music.stop()`) and Focus Mode (`focus.stop()`) prior to `app.exit(0)`.

### 5.4 Ad-Free Music Engine, SQLite Playlists, and Offline MP3 Downloads (`music.rs`, `db/mod.rs`, `MusicPanel.tsx`)

- **Dedicated `rodio` Thread (`src-tauri/src/music.rs`):** `MusicController` maintains `Arc<Mutex<PlaybackState>>` (status, current track, volume, queue) and sends `AudioCmd` messages over `std::sync::mpsc` to a dedicated background thread owning `rodio::OutputStream` and `Sink`.
- **Silent Subprocesses & Official Artist Ranking:** All three `Command::new("yt-dlp")` call sites (`search_yt_dlp`, `download_yt_audio`, and `download_track_permanently`) pass arguments via typed `.args([...])` slices and call `apply_no_window` (`creation_flags(0x0800_0000)` / `CREATE_NO_WINDOW` on Windows) so zero Command Prompt windows flash. `rank_official_tracks` filters durations outside `30..=900 s` (when present) and scores `- Topic` channels (`+50`, stripping the `" - Topic"` suffix), `VEVO`/`Official` channels (`+35`), and `"official audio"`/`"official music video"` (`+20`) while penalizing reactions, 10-hour loops, nightcore, and slowed uploads (`-40`).
- **Playlists & Permanent MP3s:** `schema.sql` adds `music_playlists` and `music_playlist_tracks` (`ON DELETE CASCADE`), exposed via `playlist_list`, `playlist_create`, `playlist_delete`, `playlist_add_track`, and `playlist_play` (which auto-creates `"My Garden"` in `MusicPanel.tsx` if needed). `music_download` runs `download_track_permanently` inside `tokio::task::spawn_blocking`, canonicalizing `music_download_dir` (`Audio/TreeMusic` default) and extracting `.mp3` files via `yt-dlp` + `ffmpeg`, which `music_list_downloads` enumerates under the **Saved** sub-tab.

### 5.5 Privilege-Free Focus Mode, MV3 Extension, and Win32 GDI Capture (`focus.rs`, `FocusPanel.tsx`, `extension/`)

- **Safe Process Monitor (`src-tauri/src/focus.rs`):** `FocusController::spawn_monitor` checks `FocusState` every `2,000 ms`, immediately returning (`0%` process-scanning overhead) when `active == false`, auto-expiring timed sessions (`ends_at_unix`), and refreshing `sysinfo::System` only while active. A hardcoded 16-entry `PROTECTED_PROCESSES` list (`system`, `registry`, `smss.exe`, `csrss.exe`, `wininit.exe`, `services.exe`, `lsass.exe`, `svchost.exe`, `dwm.exe`, `explorer.exe`, `winlogon.exe`, `fontdrvhost.exe`, `tree-sidebar.exe`, `msedgewebview2.exe`, `ollama.exe`, `ollama app.exe`) is enforced both in `FocusController::start` (`AppError::ProtectedProcess`) and `should_block_process`.
- **Loopback Server & Chrome/Brave MV3 Extension (`focus.rs`, `extension/`):** `spawn_loopback_server` binds strictly to `TcpListener::bind("127.0.0.1:17321")`, serving read-only `GET /health` and `GET /focus-state` JSON with `Cache-Control: no-store`. `extension/manifest.json` requests only `["tabs", "alarms", "storage"]` and `host_permissions: ["http://127.0.0.1:17321/*"]`; `extension/service-worker.js` uses `async`/`await` across `chrome.alarms` (`"tree-focus-poll"`), `chrome.tabs.onUpdated`, and `chrome.tabs.onActivated`, matching hostnames/subdomains and redirecting blocked pages to `extension/blocked.html`.
- **Win32 GDI PNG Capture (`capture_screen_png`):** Canonicalizes `save_dir` (`Pictures/TreeSnaps` default), verifies `out_path.starts_with(&canon_dir)`, captures pixels via Win32 GDI `GetDC`/`CreateCompatibleBitmap`/`BitBlt`/`GetDIBits`, converts BGRA to RGBA, and encodes `tree_snap_{now}.png` with the `png` crate. *(Note: `FocusPanel.tsx` currently calls `capture_region_screenshot` without explicit `region` bounds, capturing the full primary monitor while the backend `ScreenRegion` struct is ready for interactive region selection.)*

### 5.6 Authoritative Study Timer (`timer.rs`, `TimerPanel.tsx`)

`TimerController` (`src-tauri/src/timer.rs`) stores `TimerState`, `started_at_unix`, and a monotonic `generation: u64` inside `Arc<Mutex<InnerTimer>>`. Every transition (`start`, `pause`, `resume`, `reset`, and completion inside `tick_once`) increments `generation`. Each `spawn_tick_loop` `tokio::time::interval(1s)` task supplies its captured `gen` to `tick_once(gen)` and terminates immediately on mismatch, eliminating stale double-tick race conditions without aborting `JoinHandle`s. Completion persists a `TimerSession` row into `timer_sessions`, emits `"timer-completed"`, and fires a Windows notification via `tauri_plugin_notification`. `TimerPanel.tsx` displays `tabular-nums` digits (`aria-live="polite"`), `25m`/`5m`/`15m`/`Stopwatch` pills, custom minute inputs (rejecting `0 s`), and a 2-column *Daily Growth* history grid.

### 5.7 Async RSS News and Public Stock Ticker (`feeds.rs`, `NewsPanel.tsx`)

`src-tauri/src/feeds.rs` validates inputs with `validate_http_url` (`http://` or `https://` only) and `validate_stock_symbol` (uppercase ASCII alphanumeric + `-`, `.`, `^`, `1..=16` chars). Pure offline parsers (`parse_rss_or_atom` using streaming `quick-xml`, capped at 15 items per feed, and `parse_yahoo_chart_quote` using `serde_json`) decouple parsing from live `reqwest::Client` (`rustls-tls`, `30 s` timeout) calls. `fetch_news` and `fetch_stocks` update `rss_feeds` and `stock_watchlist` on live success and fall back to cached SQLite rows (`from_cache: true`) when offline. Both `parse_rss_or_atom` and `NewsPanel.tsx` sanitize `<link>` URLs against non-HTTP(S) schemes.

### 5.8 Hybrid Gemini and Low-RAM Ollama AI (`ai.rs`, `AiPanel.tsx`)

`AiController` (`src-tauri/src/ai.rs`) supports two seamlessly integrated paths:
1. **Primary Fast Cloud Mode (`provider == "gemini"`):** `call_gemini_once` posts conversation history to `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent` over `reqwest` (`rustls-tls`), passing the user's locally persisted key strictly in the `x-goog-api-key` HTTP header (never in URL query strings) and supporting `gemini-2.5-flash`, `gemini-2.5-pro`, `gemini-2.0-flash`, or a custom model ID input in `AiPanel.tsx`. Errors map to sanitized messages (`"Network error"`, `"HTTP {status}"`) without exposing secrets.
2. **Low-RAM Local Fallback (`127.0.0.1:11434`):** When `provider == "ollama"`, when `gemini_api_key` is absent, or when Gemini fails/is offline, `stream_chat` posts to `http://127.0.0.1:11434/api/chat` (`"stream": true`, `"keep_alive": "2m"`, `"options": { "num_ctx": 2048 }`, defaulting to `qwen2.5:3b`), streaming NDJSON chunks into `"ai-token"` events and racing `tokio::select!` against `tokio::sync::watch` for instant cancellation (`ai_chat_cancel`). `Save to Note` clips any AI reply straight into `inbox.md`.

### 5.9 UI Evolution: Matte Charcoal -> Warm Botanical -> Sprint 4 Bubble Bento -> Sprint 5 Visual Polish

Tree's user interface evolved systematically across five sprints to balance aesthetics, density, and zero-slop legibility:
- **Phase 1 (Matte Charcoal Rail):** `360 px` full-height dark shell (`#111214` rail, `#191B1F` surface, `#E5A93C` amber accent) and `44 × 220 px` pill.
- **Sprint 2 (Compact Draggable Design):** Planned `360 × 600 px` centered floating frame and `44 × 180 px` click-anywhere pill (`docs/design.md`).
- **Sprint 3 (Warm Botanical Bento):** Widened to `440 × 640 px` with transparent WebView2 compositing (`"transparent": true` in `tauri.conf.json`), 10 warm botanical tokens, 2-column bento cards, `220 ms` `.panel-slide` transitions, and the `52 × 56 px` flush edge logo tab.
- **Sprint 4 (Bubble Bento Dashboard):** Expanded height to `440 × 660 px` and introduced `BentoHome.tsx` (`128–136 px` SVG circular timer ring, `5m`/`15m`/`25m`/`50m` pop-a-bubbles, Mint Music widget, Lavender Quick Note & Buttercream Focus/AI tiles, and bottom Quick-Note pill) paired with edge-snapping pointer drag on the `52 × 56 px` tab.
- **Sprint 5 (Bundled `Nunito` Font, True Circle Bubbles, Ambient Botanicals & Nano Banana Logo):**
  - Bundled `@fontsource/nunito` (`^5.3.1`, weights `400`, `600`, `700`, `800` imported in `src/main.tsx`), compiling 40 local `.woff`/`.woff2` font files offline (5 subsets × 4 weights × 2 formats) so typography renders identically without internet access, configured in `src/index.css` (`"Nunito", ui-rounded, "Segoe UI Variable", system-ui, sans-serif` with `font-variant-numeric: tabular-nums`).
  - Upgraded the navigation rail in `src/App.tsx` to six true circular `56 × 56 px` (`h-14 w-14 rounded-full`) pastel gradient bubbles (`Home`, `Timer`, `Music`, `Notes`, `News`, `AI`) inside a `rounded-l-[28px]` / `rounded-r-[28px]` parchment shell (`#FBF9F5`, `#172B24` forest text, `#2E7D5B` leaf accent, `#F4A582` terracotta accent).
  - Added layered ambient pastel orbs (`#FDE2D2/55`, `#DDF3E4/55`, `#EDE4FF/55`), `.botanical-float` (`8 s` gentle sway) inline SVG leaf sprigs and seed dots (all disabled under `prefers-reduced-motion: reduce`), and integrated the **Nano Banana Tree logo** (`src/assets/tree-logo.png`, `623,179 bytes`, mirrored in `src-tauri/icons/tree-logo.png` and `icon.ico`) as the circular `36 × 36 px` emblem inside the collapsed `52 × 56 px` edge-snapping tab.

---

## Chapter VI. Testing & Security Verification

### 6.1 Automated Build, Lint, and Unit Test Progression

Every engineering sprint was gated on strict TypeScript compilation (`tsc && vite build`), Rust formatting (`cargo fmt --check`), zero-warning Rust linting (`cargo clippy -- -D warnings`), and hermetic offline unit testing (`cargo test`). Table VI records the exact measured outputs across project milestones, including the latest Sprint 5 and Save & Exit verification (`task-639` / `task-654` parent verification and independent writer verification `task-78`).

**Table VI: Automated Build, Lint, Test, and Binary Progression**

| Milestone / Verification Run | `npm run build` (`tsc && vite build`) | `cargo fmt --check` & `cargo clippy -- -D warnings` | `cargo test` Result | Standalone Release Artifact (`tree-sidebar.exe`) |
|---|---|---|---|---|
| **Phase 1 (`TC-1.3`)** | `2.12 s` (`231.18 kB` JS / `18.82 kB` CSS) | Exit `0` / `0` warnings | `4 passed; 0 failed` | — |
| **Phase 2 (`TC-2.1`–`2.2`)** | Verified cleanly | Exit `0` / `0` warnings | `9 passed; 0 failed` (`0.02 s`) | — |
| **Phases 3–6 (`task-398`)** | `15.94 s` (`257.02 kB` JS / `22.71 kB` CSS) | Exit `0` / `0` warnings | `17 passed; 0 failed` (`0.04 s`) | `v0.1.0` (~`17.3 MB` reported in Sprint 2 doc) |
| **Sprint 3 (`task-567`)** | `1.95 s` | Exit `0` / `0` warnings | `20 passed; 0 failed` (`0.02 s`) | `18,149,888 bytes` (`1m 05s` build) |
| **Sprint 4 (`task-609`)** | `2.10 s` | Exit `0` / `0` warnings | `20 passed; 0 failed` (`0.03 s`) | `18,149,376 bytes` |
| **Sprint 5 + Save & Exit (`task-639` / `task-654`, re-verified `task-78`)** | **`2.19 s`** (`task-639`/`task-654`); **`2.26 s`** in `task-78` (`290.63 kB` JS / `42.73 kB` CSS + 40 Nunito `.woff`/`.woff2` + `623.18 kB` logo) | **Exit `0` / `0` warnings** | **`20 passed; 0 failed` in `0.03 s`** (`0` ignored) | **`18,682,368 bytes`** (~`17.82 MiB`, built `2026-12-18 00:41:14`) |

All **20 hermetic Rust unit tests** (`cargo test --manifest-path src-tauri/Cargo.toml`, `0.03 s`) pass offline with zero external network calls:
- **AI (`ai::tests` — 2):** `parses_gemini_generate_content_response_offline`, `parses_ollama_tags_and_stream_chunks_offline`
- **Database (`db::tests` — 3):** `settings_roundtrip_and_patch`, `rejects_path_traversal_in_inbox_filename`, `playlist_crud_and_cascade_delete`
- **Feeds (`feeds::tests` — 3):** `parses_rss_and_atom_feeds_offline`, `parses_yahoo_chart_quote_offline`, `validates_feed_urls_and_stock_symbols`
- **Focus (`focus::tests` — 3):** `protected_process_is_never_blocked`, `blocks_matching_apps_in_blocklist_mode`, `rejects_starting_focus_with_protected_process`
- **Music (`music::tests` — 3):** `parses_yt_dlp_json_line_offline`, `clamps_volume_and_manages_queue`, `ranks_official_topic_artists_above_noise`
- **Notes (`notes::tests` — 2):** `notes_crud_and_clip_persist_on_disk`, `rejects_path_traversal_outside_vault`
- **Timer (`timer::tests` — 2):** `timer_start_pause_resume_complete_and_reset`, `rejects_zero_second_custom_timer`
- **Window (`window::tests` — 2):** `dock_geometry_expanded_and_collapsed`, `snaps_dragged_pill_to_nearest_edge_and_clamps_y`

### 6.2 Master Test Execution Matrix (`TC-0.1`–`TC-9.1` + Sprint 5 & Save & Exit)

Consistent with engineering integrity guidelines (`docs/test-report.md`), automated offline unit tests and CLI/environment checks are reported as **PASS** or **PASS (Offline)**, while interactive Windows desktop GUI, Task Manager RAM, live `yt-dlp`/Gemini/Ollama calls, and Chrome/Brave extension redirection checks are marked honestly as **MANUAL VERIFICATION REQUIRED** until executed interactively by the user.

**Table VII: Consolidated Test Execution Matrix (`docs/test-report.md` & Sprint 5 Verification)**

| Test ID | Phase / Sprint | Description | Status | Observed Evidence & Scope |
|---|---|---|---|---|
| `TC-0.1` | Phase 0 | Core CLI Runtimes on `PATH` (`rustc`, `cargo`, `rustup`, `yt-dlp`, `ffmpeg`, `deno`, `ollama`) | **PASS** | `task-172` (`17 s`, exit `0`): `Rustup 1.29.3` (`rustc`/`cargo 1.100.1`), `yt-dlp 2026.12.12`, `FFmpeg 9.1`, `Ollama 0.40.22`, `Deno 2.9.9`. |
| `TC-0.2` | Phase 0 | Windows MSVC Linker (`link.exe` / VS 2022 Build Tools) | **PASS** | `task-201` (`7m57s`, exit `0`): VS 2022 Build Tools `v17.14.47`, `MSVC\14.44.35207\bin\Hostx64\x64\link.exe`. |
| `TC-0.3` | Phase 0 | Local Uncensored LLM Weights (`ollama list`) | **PASS** | `task-218` (`420.33 s`, exit `0`): `dolphin-mistral:7b` (`5dc8c5a2be65`, `4.1 GB` / `3,918.60 MB` on disk). |
| `TC-0.4` | Phase 0 | Ollama Loopback Binding (`127.0.0.1:11434` only) | **PASS** | `netstat -ano`: `TCP 127.0.0.1:11434 0.0.0.0:0 LISTENING 11820`. |
| `TC-1.1` | Phase 1 | Sidebar cold launch `< 1.5 s` & edge docking | **MANUAL VERIFICATION REQUIRED** | Pure dock geometry unit tests pass; live launch timing & desktop edge placement require `npm run tauri dev` / `tree-sidebar.exe`. |
| `TC-1.2` | Phase 1 | Idle RAM `< 80 MB` in Windows Task Manager | **MANUAL VERIFICATION REQUIRED** | Automated build & unit suite pass; Task Manager working-set measurement requires live desktop run. |
| `TC-1.3` | Phase 1 | Lint, typecheck, build & Phase 1 unit tests | **PASS** | `npm run build` `2.12 s`, `cargo fmt --check` exit `0`, `0` Clippy warnings, `4/4` tests pass. |
| `TC-2.1` | Phase 2 | Timer countdown + native notification at `00:00` | **PASS (Offline) / MANUAL VERIFICATION REQUIRED (Live)** | `timer_start_pause_resume_complete_and_reset` & `rejects_zero_second_custom_timer` pass (`9/9`); live desktop toast at `00:00` requires manual run. |
| `TC-2.2` | Phase 2 | Async RSS news & Yahoo Finance quotes + offline cache | **PASS (Offline) / MANUAL VERIFICATION REQUIRED (Live)** | `parses_rss_and_atom_feeds_offline`, `parses_yahoo_chart_quote_offline`, `validates_feed_urls_and_stock_symbols` pass; live network render requires manual run. |
| `TC-3.1` | Phase 3 | Markdown notes CRUD & restart persistence | **PASS (Offline) / MANUAL VERIFICATION REQUIRED (Live)** | `notes_crud_and_clip_persist_on_disk` & `rejects_path_traversal_outside_vault` pass (`17/17`); live app restart persistence requires manual run. |
| `TC-3.2` | Phase 3 | Global `Ctrl+Shift+S` clipboard select-to-save | **PASS (Offline) / MANUAL VERIFICATION REQUIRED (Live)** | `append_clip` verified offline; live OS global shortcut + `notes-clip-saved` UI refresh requires manual run. |
| `TC-4.1` | Phase 4 | `yt-dlp` search + ad-free `rodio` playback + queue | **PASS (Offline) / MANUAL VERIFICATION REQUIRED (Live)** | `parses_yt_dlp_json_line_offline` & `clamps_volume_and_manages_queue` pass; live audio playback requires manual run. |
| `TC-5.1` | Phase 5 | Focus Mode process monitor & protected allowlist | **PASS (Offline) / MANUAL VERIFICATION REQUIRED (Live)** | `protected_process_is_never_blocked`, `blocks_matching_apps_in_blocklist_mode`, `rejects_starting_focus_with_protected_process` pass; live app kill requires manual run. |
| `TC-5.2` | Phase 5 | Chrome/Brave MV3 extension URL blocking (`127.0.0.1:17321`) | **MANUAL VERIFICATION REQUIRED** | Rust build/tests pass; live unpacked `extension/` polling & tab redirection in Chrome/Brave require manual verification. |
| `TC-5.3` | Phase 5 | Win32 GDI screen capture to valid `.png` | **MANUAL VERIFICATION REQUIRED** | Rust build/tests pass; live Win32 `BitBlt` PNG capture output requires manual verification. |
| `TC-6.1` | Phase 6 | Ollama health check & streaming chat response | **PASS (Offline) / MANUAL VERIFICATION REQUIRED (Live)** | `parses_ollama_tags_and_stream_chunks_offline` passes; live `127.0.0.1:11434` streaming requires manual run. |
| `TC-7.1`–`7.3` | Sprint 2 | Hybrid AI, compact draggable shell, silent `CREATE_NO_WINDOW` | **Superseded / Verified in Sprints 3–5** | Implemented and tested across Sprints 3–5 (`TC-8.1`–`TC-8.3`, `TC-9.1`). |
| `TC-8.1` | Sprint 3 | Warm Botanical UI (`440×640`), ease-out slide, `52×56` logo tab | **PASS (Automated 20/20) / MANUAL VERIFICATION REQUIRED (Live)** | `task-567`: `npm run build` `1.95 s`, `0` Clippy warnings, `20/20` tests (`0.02 s`), `tree-sidebar.exe` (`18,149,888 bytes`). |
| `TC-8.2` | Sprint 3 | SQLite playlists + permanent MP3s (`CREATE_NO_WINDOW`) | **PASS (Automated 20/20) / MANUAL VERIFICATION REQUIRED (Live)** | `playlist_crud_and_cascade_delete` & `ranks_official_topic_artists_above_noise` pass; live `.mp3` extraction without CMD flash requires manual run. |
| `TC-8.3` | Sprint 3 | Hybrid Gemini 2.5 + custom model ID + Ollama `qwen2.5:3b` fallback | **PASS (Automated 20/20) / MANUAL VERIFICATION REQUIRED (Live)** | `parses_gemini_generate_content_response_offline` passes; live Gemini HTTPS & Ollama fallback require manual run. |
| `TC-9.1` | Sprint 4 | Edge-snapping `52×56` logo tab + `440×660` Bubble Bento Dashboard | **PASS (Automated 20/20) / MANUAL VERIFICATION REQUIRED (Live)** | `task-609`: `npm run build` `2.10 s`, `0` Clippy warnings, `20/20` tests (`0.03 s` incl. `snaps_dragged_pill_to_nearest_edge_and_clamps_y`), `tree-sidebar.exe` (`18,149,376 bytes`). |
| `TC-10.1` | Sprint 5 + Save & Exit | Bundled Nunito font, true circle bubbles, Nano Banana logo, `1,200 ms` note auto-save & header `✕` Save & Exit flush (`app_quit`) | **PASS (Automated 20/20) / MANUAL VERIFICATION REQUIRED (Live)** | `task-639` / `task-654` (`npm run build` `2.19 s`, `0` Clippy warnings, `20/20` tests in `0.03 s`) & writer re-verification `task-78` (`npm run build` `2.26 s`, `0` warnings, `20/20` in `0.03 s`); live Save & Exit flush test requires manual run. |

### 6.3 Security Audit Summary (`docs/security.md`)

Independent read-only security reviews conducted by QA/Security (`tara` / `vex`) across Phases 0–6 and Sprint 3 verified the following security posture:

1. **Tauri Surface & CSP (`tauri.conf.json`, `capabilities/default.json`):** `withGlobalTauri` is `false`; CSP restricts origins to `"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:"`; capabilities grant only `"core:default"`, `"core:window:allow-start-dragging"`, `"notification:default"`, and `"global-shortcut:default"` scoped to `windows: ["main"]`. Zero `dangerouslySetInnerHTML` usages exist across `src/**/*.tsx`.
2. **Loopback Isolation (`focus.rs`, `ai.rs`, `extension/`):** The Focus IPC listener binds strictly to `127.0.0.1:17321` (never `0.0.0.0`); the MV3 extension requests only `tabs`, `alarms`, `storage`, and `http://127.0.0.1:17321/*`, using `async`/`await` with zero `eval()`; local AI endpoints target `http://127.0.0.1:11434`.
3. **Filesystem Traversal Protection (`notes.rs`, `focus.rs`, `music.rs`):** `resolve_safe_note_path` canonicalizes both vault root and target parent and enforces `starts_with(&canon_root)`; `capture_screen_png`, `download_track_permanently`, and `list_downloaded_tracks` canonicalize target directories prior to file operations.
4. **Subprocess & SQL Injection Prevention (`music.rs`, `db/mod.rs`, `feeds.rs`):** All `yt-dlp` invocations use typed `Command::args` slices (never `cmd /C`), validating `http://`/`https://` URLs and suppressing console popups via `CREATE_NO_WINDOW`. All SQLite operations use parameterized `params![...]` queries with `PRAGMA foreign_keys = ON`.
5. **Credential Hygiene & Remediated Finding:** `call_gemini_once` transmits `gemini_api_key` via the `x-goog-api-key` HTTPS header (masked `type="password"` in `AiPanel.tsx`, generic error reporting). A Medium-severity Phase 2 finding—unvalidated `<link>` schemes in untrusted RSS/Atom XML—was remediated immediately via `validate_http_url` in `feeds.rs` and an explicit `/^https?:\/\//i` guard in `NewsPanel.tsx`.
6. **Documented Remaining Low/Operational Hardening Items:** (a) `TrackKind::Local` in `MusicController::play` opens existing audio files without root-folder confinement; (b) `resolve_music_download_root` and `resolve_screenshot_root` permit IPC `save_dir` overrides, and `download_track_permanently` should re-canonicalize `yt-dlp`'s `after_move:filepath` output; (c) loopback Focus server returns `Access-Control-Allow-Origin: *` on read-only `/health` and `/focus-state`; (d) `capture_screen_png` defaults to full primary monitor dimensions when `region` is `None`; (e) `call_gemini_once` interpolates the `model` string without regex validation against `[A-Za-z0-9._:-]+`; (f) `gemini_api_key` is stored as JSON in local `tree.db` rather than Windows DPAPI; and (g) the global `30 s` `reqwest` timeout can interrupt very slow CPU-bound Ollama first tokens.

---

## Chapter VII. Conclusion & Future Enhancements

### 7.1 Conclusion

**Tree** validates its central engineering hypothesis: a compiled **Rust + Tauri v2 + WebView2** native desktop sidebar can replace a memory-heavy suite of cloud apps and browser tabs while keeping all user notes, timers, feeds, playlists, distraction rules, and fallback AI inference strictly local on Windows. Across Phase 0 provisioning and five development sprints—culminating in the **Bubble Bento** interface (`440 × 660 px` with bundled `Nunito` typography, six circular pastel navigation bubbles, and the `52 × 56 px` edge-snapping Nano Banana Tree logo tab) plus the **Save & Exit** note flush pipeline—all 51 IPC commands, 8 SQLite tables, MV3 browser extension, and 20 hermetic unit tests (`0.03 s`, `0` Clippy warnings, `2.19 s`–`2.26 s` production frontend build) execute cleanly in a standalone **`18,682,368`-byte** executable (`tree-sidebar.exe`).

### 7.2 Open Manual Verification Scope

While compilation, static analysis, SQLite cascade logic, path traversal guards, process allowlists, dock/edge-snap geometry, and offline XML/JSON/AI stream parsers are 100% verified, live interactive desktop testing via `tree-sidebar.exe` or `npm run tauri dev` remains required to empirically measure Task Manager idle working-set RAM (`TC-1.2`), cold launch latency (`TC-1.1`), live `yt-dlp`/`rodio` MP3 extraction (`TC-4.1`, `TC-8.2`), Chrome/Brave MV3 tab redirection (`TC-5.2`), Win32 GDI PNG output (`TC-5.3`), live Gemini/Ollama streaming (`TC-6.1`, `TC-8.3`), and end-to-end Save & Exit note flushing (`TC-10.1`).

### 7.3 Future Enhancements

Grounded directly in the security audit (`docs/security.md`) and implemented codebase gaps, future releases can extend **Tree** safely through the following steps:

1. **Interactive Region-Selection Snipper Overlay:** Wire a translucent desktop selection overlay into `FocusPanel.tsx` so users draw a custom `ScreenRegion { x, y, width, height }` passed to `capture_region_screenshot` instead of defaulting to full-screen capture (`region: None`).
2. **OS Keyring Credential Protection & Model Slug Validation:** Encrypt `gemini_api_key` using Windows DPAPI / Credential Manager rather than plain JSON inside `tree.db`, and validate Gemini `model` inputs against `[A-Za-z0-9._:-]+` before formatting API URLs.
3. **Filesystem Confinement Hardening:** Restrict `TrackKind::Local` playback and `save_dir` overrides to canonicalized user media/capture roots, re-verify `after_move:filepath` inside `download_track_permanently`, and restrict loopback Focus HTTP CORS headers strictly to the loaded MV3 extension origin.
4. **Release Packaging & Live Telemetry-Free Benchmarking:** Bump `package.json`, `Cargo.toml`, and `tauri.conf.json` metadata from `0.1.0` to match the release tag, run formal Windows Task Manager memory/launch benchmarks (`TC-1.1`, `TC-1.2`), and evaluate Windows code signing if distributing the NSIS installer (`Tree_*_x64-setup.exe`) publicly.

---

## Chapter VIII. References

[1] S. Thakur, *Proposal: Tree: A Local-Only, Ultra-Low-RAM Windows Desktop Sidebar for Distraction-Free Productivity and Private AI*, Internal Project Document (`docs/report/proposal.md`), Faculty of Humanities and Social Sciences, Tribhuvan University, Swoyambhu International College, Term VI / III, 2026.  
[2] Coreline Engineering Team (`mira`, `dev`, `sora`, `rohan`, `kael`, `tara`, `leo`), *Tree Project Specifications, Architecture, IPC Contract, Business Analysis, Test Report, Security Audit, and Learning Log* (`docs/requirements.md`, `docs/business.md`, `docs/design.md`, `docs/architecture.md`, `docs/ipc-api.md`, `docs/decisions.md`, `docs/test-report.md`, `docs/security.md`, `docs/learning-log.md`), Internal Repository Documentation, 2026.  
[3] Tauri Apps, "Tauri v2 Architecture, IPC, Capabilities, Window Dragging & Bundling Documentation," `[TODO: verify exact URL and access date, e.g., https://v2.tauri.app/]`.  
[4] Microsoft, "Microsoft Edge WebView2 Overview & Windows Distribution," `[TODO: verify exact URL and access date, e.g., https://learn.microsoft.com/en-us/microsoft-edge/webview2/]`.  
[5] The Rust Project, "The Rust Programming Language, `std::fs::canonicalize`, and `std::process::Command`," `[TODO: verify exact URL and access date, e.g., https://doc.rust-lang.org/std/]`.  
[6] SQLite Consortium, "Write-Ahead Logging (WAL) and Foreign Key Support (`PRAGMA foreign_keys`)," `[TODO: verify exact URL and access date, e.g., https://www.sqlite.org/wal.html]`.  
[7] Chrome for Developers, "Manifest V3 Overview and Service Worker Lifecycle," `[TODO: verify exact URL and access date, e.g., https://developer.chrome.com/docs/extensions/mv3/intro/]`.  
[8] yt-dlp Contributors, "yt-dlp: A Feature-Rich Command-Line Audio/Video Downloader," `[TODO: verify exact URL and access date, e.g., https://github.com/yt-dlp/yt-dlp]`.  
[9] RustAudio Contributors, "rodio: Rust Audio Playback Library," `[TODO: verify exact URL and access date, e.g., https://github.com/RustAudio/rodio]`.  
[10] Ollama, "Ollama Local LLM Runtime & REST API (`/api/tags`, `/api/chat`)," `[TODO: verify exact URL and access date, e.g., https://github.com/ollama/ollama/blob/main/docs/api.md]`.  
[11] Google AI for Developers, "Gemini API (`generateContent` & `x-goog-api-key`) Documentation," `[TODO: verify exact URL and access date, e.g., https://ai.google.dev/gemini-api/docs]`.  
[12] Cold Turkey Software, "Cold Turkey Blocker Pricing," https://getcoldturkey.com/pricing/ `[TODO: add exact access date]`.  
[13] Freedom, "Freedom Pricing & Plans," https://freedom.to/pricing `[TODO: add exact access date]`.  
[14] Raycast, "Raycast Pricing," https://www.raycast.com/pricing `[TODO: add exact access date]`.  
[15] `[TODO: Add peer-reviewed academic citation on local-first software, desktop memory efficiency, or digital distraction blocking if required by Tribhuvan University formatting guidelines]`.

---

## Final Release Section (Sprint 6 & Final Release Hardening — `task-1152`)

Following the Sprint 5 baseline documented in Chapters I–VIII, **Tree (`0.1.0`)** completed Sprint 6 feature expansion and a full security/performance hardening pass prior to final release packaging. All earlier chapters above remain preserved as the Sprint 5 historical record; this section documents the verified final-release deltas and build metrics.

### R.1 Final Feature & Hardening Deltas

1. **Real-Time Audio Streaming, Queueing & Idle CPU Reduction (`src-tauri/src/music.rs`):**
   - Added `PcmPipeSource` (`yt-dlp -g` → `ffmpeg` `s16le` PCM pipe) alongside `SearchCache` (`600 s`), `StreamCache` (`1,800 s`), `Lookahead=1` prefetching, `play_playlist` with `fisher_yates_shuffle`, and `strip_windows_verbatim_unc_prefix` (`\\?\` removal) for reliable `.mp3` downloads.
   - Replaced continuous idle polling in the `rodio` background thread with blocking `rx.recv()` when playback is not active, reserving `rx.recv_timeout(Duration::from_millis(250))` strictly for active playback.
2. **Focus Mode Allowlist, Expanded Process Guard & Loopback Origin Enforcement (`src-tauri/src/focus.rs`, `src/components/FocusPanel.tsx`, `extension/`):**
   - Expanded `PROTECTED_PROCESSES` from 16 to **33** immutable Windows, WebView2, Tree, and media/AI helper executables (e.g., `sihost.exe`, `taskhostw.exe`, `runtimebroker.exe`, `yt-dlp.exe`, `ffmpeg.exe`, `deno.exe`).
   - Added **Allow Only (`allowlist`)** vs. **Restrict (`blocklist`)** URL enforcement in `FocusPanel.tsx` and `extension/service-worker.js` (`isUrlBlocked`, `extension/manifest.json` scoped strictly to `["tabs", "alarms"]` and `http://127.0.0.1:17321/*`).
   - Hardened `spawn_loopback_server` (`127.0.0.1:17321`) to reject non-`GET` requests (`405 Method Not Allowed`), enforce `Origin` validation (`None`, `chrome-extension://`, or `tauri://`, returning `403 Forbidden` otherwise), and emit scoped `Access-Control-Allow-Origin` headers rather than `*`.
3. **Nepal RSS/NEPSE Feeds, Safe External Browser Launch & SSRF Redirect Guard (`src-tauri/src/feeds.rs`, `src-tauri/src/lib.rs`, `src/components/NewsPanel.tsx`):**
   - Added `Event::CData` handling in `feeds.rs` and `parse_merolagani_nepse_table` for `.NP` equity quotes in `fetch_stocks` (with Yahoo Finance primary lookup and MeroLagani NEPSE fallback), paired with `QUICK_STOCKS` and `NEPAL_FEEDS` in `NewsPanel.tsx`.
   - Added `open_external_url` (validating via `validate_http_url`, preferring Brave with `CREATE_NO_WINDOW`, and falling back to `rundll32.exe url.dll,FileProtocolHandler`) and a custom `reqwest::redirect::Policy` in `lib.rs` using `is_private_or_loopback_host` (max 5 redirects, blocking redirects to `localhost`, loopback, private, link-local, or unspecified IP addresses).
4. **Timer Alarms, AI Stream Buffering & Notes Traversal Hardening (`src/components/TimerPanel.tsx`, `src-tauri/src/ai.rs`, `src/components/AiPanel.tsx`, `src-tauri/src/notes.rs`):**
   - Added a Clock/Alarm view in `TimerPanel.tsx` with Web Audio bell chimes (`src/utils/chime.ts`).
   - Hardened `ai.rs` with `validate_gemini_model` (1–64 ASCII alphanumeric/`.`/`-`/`_` characters) and `raw_buf: Vec<u8>` UTF-8 byte buffering across Ollama `resp.chunk()` reads before newline splitting, paired with `AiPanel.tsx` collapsible model/key setup and scroll refinements.
   - Hardened `notes.rs` (`resolve_safe_note_path`) with a pre-`create_dir_all` nearest-existing-ancestor canonicalization check against `canon_root`.

### R.2 Verified Final Release Build & Test Metrics (`task-1152`)

All automated checks passed on the final release codebase (`docs/test-report.md`, `task-1152`):

| Verification Gate | Command | Measured Result |
|---|---|---|
| **Frontend Build** | `npm run build` (`tsc && vite build`) | **PASS** in **`2.35 s`** (`dist/assets/index-DO_03o7r.js` `319.38 kB`, `index-fzHi5lDB.css` `50.80 kB`) |
| **Rust Formatting** | `cargo fmt --manifest-path src-tauri/Cargo.toml --check` | **PASS** (exit `0`) |
| **Rust Linting** | `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings` | **PASS** (`0` warnings) |
| **Offline Unit Suite** | `cargo test --manifest-path src-tauri/Cargo.toml` | **PASS** (**`25 passed; 0 failed`** in **`0.03 s`**) |
| **Release Binary** | `npm run tauri build -- --no-bundle` | **PASS** (`tree-sidebar.exe`, **`18,992,128` bytes**, **`1m 02s`** release compile) |

Live interactive desktop and browser checks (`TC-10.1`–`TC-11.3` in `docs/test-report.md`) remain **MANUAL VERIFICATION REQUIRED** via `tree-sidebar.exe` and the unpacked `extension/` in Chrome/Brave.
