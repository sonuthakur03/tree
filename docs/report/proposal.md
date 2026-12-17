# Tree: A Local-Only, Ultra-Low-RAM Windows Desktop Sidebar for Distraction-Free Productivity and Private AI

**Project Type:** Solo Student Project (Software Engineering / Desktop Systems)  
**Project Name:** Tree  
**Author:** Sonu Thakur / 6-2-927-110-2023 
**Department / Institution:** Faculty of Humanities and Social Sciences, Tribhuvan University  , Swoyambhu International College
**Academic Term:** VI/ III 
**Status:** Proposal (Phase 0 / Pre-Implementation)

---

## Abstract

Modern knowledge workers and students frequently rely on fragmented suites of cloud-connected desktop applications, browser extensions, and web-based AI assistants to manage notes, timers, media playback, distraction blocking, and information feeds. This fragmentation introduces high memory overhead (often exceeding 1.5 GB of RAM across Electron-based apps and browser tabs), recurring subscription costs, advertising interruptions, and privacy risks from cloud telemetry. This proposal presents **Tree**, a local-only, ultra-low-RAM Windows desktop sidebar built with **Tauri v2 (Rust + WebView2)**, **Vite/React/TypeScript/Tailwind CSS**, **SQLite**, a companion **Chrome/Brave Manifest V3 (MV3) browser extension**, **`yt-dlp` + `rodio`**, and **Ollama**. Tree unifies seven core capabilities—an edge-docked sidebar shell, Pomodoro/custom timer, RSS news and stock ticker, permanent local Markdown notes with global select-to-save, ad-free audio playback, Focus Mode (desktop app blocker, browser URL blocker, and region screenshot), and a local uncensored LLM assistant—into a single native executable targeting 40–70 MB idle RAM and zero external cloud dependencies.

**Keywords:** Desktop Sidebar, Tauri v2, Rust, Local-First Software, Focus Mode, Manifest V3, Local LLM, Ollama, Low-RAM Architecture.

---

## I. Introduction & Problem Statement

Students and power users working on Windows laptops face a persistent trade-off between tool availability and system efficiency. Essential daily utilities—music streaming, study timers, quick note-taking, news/market monitoring, website/application blocking, screen capture, and AI assistance—are typically split across separate web tabs and heavy desktop applications.

Three core problems motivate the development of **Tree**:

1. **Memory & Resource Bloat:** Chromium-based browsers and Electron-wrapped desktop applications duplicate rendering engines and JavaScript runtimes, consuming hundreds of megabytes to gigabytes of RAM even when idle. On 16 GB RAM laptops—especially when running local developer tools or AI models—this overhead degrades responsiveness.
2. **Fragmentation, Subscriptions & Distractions:** Combining separate tools (e.g., cloud note apps, ad-supported music players, paid website blockers, and cloud AI chatbots) creates context-switching friction, recurring subscription costs, and exposure to algorithmic feeds and advertisements.
3. **Privacy & Cloud Lock-In:** Cloud-hosted note platforms and AI assistants transmit user text, prompts, and usage telemetry to third-party servers, limiting offline usability and user data ownership.

**Tree** addresses these issues by consolidating all seven workflows into a single, native, edge-docked Windows sidebar (`360 px` width) backed by Rust and native WebView2, keeping all user data, notes, and AI inference strictly local.

---

## II. Objectives

The primary objectives of the **Tree** project are:

1. **Build an Ultra-Low-RAM Desktop Shell:** Implement an always-on-top, edge-docked Windows sidebar using Tauri v2 and Rust with an idle memory footprint below 80 MB (targeting 40–70 MB) and cold launch under 1.5 seconds.
2. **Provide Local-First Knowledge & Time Management:** Deliver a Pomodoro/custom timer, an offline-resilient RSS news and public stock ticker, and permanent local Markdown (`.md`) notes indexed in SQLite with a global select-to-save hotkey.
3. **Enable Ad-Free, DRM-Compliant Audio Playback:** Stream publicly accessible YouTube/YouTube Music audio via `yt-dlp` and local `.mp3`/`.flac`/`.wav` files through a dedicated Rust audio thread (`rodio`) without browser tab overhead.
4. **Enforce Safe, Privilege-Free Focus Mode:** Combine a Rust Win32 process monitor (protected by a strict Windows system process allowlist), a Chrome/Brave MV3 URL-blocking extension communicating over loopback HTTP (`127.0.0.1:17321`), and a region screenshot snipper—without requiring Administrator/UAC privileges or modifying the OS `hosts` file.
5. **Integrate Private Local AI:** Connect to a local Ollama server (`127.0.0.1:11434`) to stream responses from quantized uncensored models (e.g., `dolphin-llama3:8b` Q4_K_M, with `3B` fallback options) at \$0 API cost and zero cloud exposure.

---

## III. Literature / Existing Systems Review

Existing productivity and sidebar tools fall into two main categories: **browser-integrated sidebars** and **standalone multi-app ecosystems**. Table I summarizes a qualitative comparison against the proposed **Tree** architecture.

| System / Category | Execution Model | Estimated Memory Footprint (Qualitative) | Key Capabilities | Limitations Identified |
|---|---|---|---|---|
| **Browser Sidebars** (e.g., Edge, Opera, Arc) | Embedded in full browser process | High (typically 400–1,000+ MB with active tabs) | Built-in web panels, bookmarks, basic media controls | Cannot monitor or close distracting desktop apps; lacks custom-folder global region screenshots; tied to browser lifecycle and cloud accounts `[TODO: verify vendor docs]` |
| **Separate App Stack** (e.g., Notion + Spotify + Cold Turkey + ChatGPT) | Multiple Electron / web / native processes | Very High (often > 1.5 GB combined) | Rich feature depth per domain | Fragmented UX; paid tiers or ads on free plans; cloud-dependent notes and AI; high RAM contention `[TODO: verify current pricing/tiers]` |
| **Tree (Proposed)** | Single Tauri v2 (Rust + WebView2) + MV3 Extension + On-Demand Ollama | Ultra-Low (~40–70 MB idle; AI loads on demand) | Unified sidebar: Notes, Music, Timer, RSS/Stocks, Focus Mode, Local AI | Windows-first target; requires local `yt-dlp` and Ollama installation for streaming/AI |

### Architectural Rationale from Existing Approaches
- **Tauri v2 vs. Electron:** Electron bundles a full Chromium binary and Node.js runtime per application, driving baseline idle RAM to ~200–300+ MB `[TODO: cite official Tauri/Electron architecture docs]`. Tauri v2 delegates rendering to the OS-provided Microsoft Edge WebView2 runtime and executes backend logic in compiled Rust, substantially reducing binary size and idle memory.
- **MV3 Extension + Loopback IPC vs. `hosts` File Modification:** Modifying `C:\Windows\System32\drivers\etc\hosts` requires Administrator elevation and lacks dynamic allowlist/timer awareness. A Manifest V3 browser extension polling a loopback-only (`127.0.0.1:17321`) Rust HTTP server achieves clean URL redirection in standard user space.

---

## IV. System Requirements

### A. Functional Requirements
- **FR-1 (Sidebar Shell & Tray):** Dockable left/right Windows sidebar (`360 px` fixed width), collapsible via UI button or global hotkey, with Windows system tray integration and single-row module navigation (`Notes`, `Music`, `Timer`, `News`, `AI`).
- **FR-2 (Timer):** Pomodoro presets (25/5/15 min), custom countdown, and stopwatch with tabular-numeral display, native Windows completion notifications, and SQLite session logging.
- **FR-3 (RSS News & Stock Ticker):** Configurable RSS/Atom feeds and public stock quote polling (zero API keys) with SQLite offline caching.
- **FR-4 (Local Markdown Notes & Select-to-Save):** Plain `.md` storage in a user-chosen vault directory, SQLite metadata indexing, path-traversal protection, and a global hotkey to clip selected text from any Windows application.
- **FR-5 (Ad-Free Music Player):** YouTube/YouTube Music search and audio streaming via `yt-dlp` + `rodio`, local `.mp3`/`.flac`/`.wav` playback, queue management, and a persistent mini-player bar.
- **FR-6 (Focus Mode):**
  - **FR-6a (App Blocker):** Configurable blocklist/allowlist; Rust process monitor polls every 2,000 ms only while active and minimizes/closes distracting apps.
  - **FR-6b (URL Blocker):** Chrome/Brave MV3 extension polls `http://127.0.0.1:17321/focus-state` and redirects blocked domains to a local focus page.
  - **FR-6c (Region Screenshot):** Screen-region selection overlay saving timestamped `.png` files to a user-selected directory.
- **FR-7 (Local Uncensored AI):** Connects to local Ollama (`127.0.0.1:11434`), supports model selection (e.g., `dolphin-llama3:8b` Q4_K_M or `3B` fallback), and streams tokens via Tauri events (`ai-token`).

### B. Non-Functional Requirements
- **NFR-1 (Memory):** Idle sidebar working set `< 80 MB` RAM (target `40–70 MB`); Ollama loads models only on demand and unloads after 5 minutes of inactivity.
- **NFR-2 (Responsiveness):** Cold launch `< 1.5 s`; `60 fps` UI rendering; all network, `yt-dlp`, and LLM I/O offloaded to Tokio async tasks or dedicated OS threads.
- **NFR-3 (Privacy & Local-Only):** 100% local execution, zero telemetry, no cloud databases, and loopback HTTP strictly bound to `127.0.0.1` (never `0.0.0.0`).
- **NFR-4 (System Safety):** App blocker enforces a hardcoded protected Windows system process allowlist (`explorer.exe`, `csrss.exe`, `svchost.exe`, `dwm.exe`, `winlogon.exe`, `lsass.exe`, `services.exe`, `smss.exe`, `System`, and Tree's own PID).

---

## V. Proposed Methodology & System Architecture

Tree follows a **vertical-slice, test-driven development (TDD)** methodology with strict separation of concerns:
- **Frontend (`src/`):** Vite + React + TypeScript (`strict: true`) + Tailwind CSS renders the UI using a matte charcoal/slate palette (`#111214` rail, `#191B1F` surface, `#E5A93C` focus accent) and dispatches user intent via typed Tauri IPC commands.
- **Backend (`src-tauri/`):** Rust + Tokio manages OS integration, SQLite persistence (`rusqlite`), canonicalized filesystem I/O, audio playback (`rodio`), process monitoring (`sysinfo`/Win32), and the loopback HTTP server (`127.0.0.1:17321`).
- **Browser Extension (`extension/`):** Chrome/Brave MV3 service worker polls `/focus-state` and enforces URL rules.

### A. System Architecture Diagram

```mermaid
flowchart LR
    classDef ui fill:#E3F2FD,stroke:#1565C0,stroke-width:2px,color:#0D47A1
    classDef rust fill:#E8F5E9,stroke:#2E7D32,stroke-width:2px,color:#1B5E20
    classDef ext fill:#FFF3E0,stroke:#EF6C00,stroke-width:2px,color:#E65100
    classDef store fill:#F3E5F5,stroke:#6A1B9A,stroke-width:2px,color:#4A148C

    subgraph Frontend["Tauri WebView2 UI (src/)"]
        UI["Sidebar Shell & 5 Modules (React + TS)"]:::ui
    end

    subgraph Backend["Rust Core (src-tauri/)"]
        WM["Window Dock & Global Hotkeys"]:::rust
        AUD["yt-dlp + Rodio Audio Engine"]:::rust
        FOC["Process Monitor & Screen Snipper"]:::rust
        FS["Markdown Notes FS Manager"]:::rust
        NET["RSS & Stock Quote Fetcher"]:::rust
        IPC["Loopback HTTP Server (127.0.0.1:17321)"]:::rust
        DB["SQLite Metadata & Cache (rusqlite)"]:::store
    end

    subgraph LocalTools["Local External Tools & Storage"]
        EXT["Chrome / Brave MV3 Extension"]:::ext
        OLL["Ollama Local API (127.0.0.1:11434)"]:::ext
        YTD["yt-dlp.exe CLI"]:::ext
        VAULT["Local .md Vault & PNG Captures"]:::store
    end

    UI <-->|"Tauri IPC + Events"| Backend
    AUD -->|"spawn"| YTD
    FS -->|"Canonicalized R/W"| VAULT
    FOC -->|"Save PNG"| VAULT
    IPC <-->|"HTTP GET /focus-state"| EXT
    Backend -->|"Streaming HTTP"| OLL
```

### B. Focus Mode Sequence Diagram

```mermaid
sequenceDiagram
    actor User
    participant UI as "Sidebar UI (React)"
    participant Rust as "Rust Core (Tauri)"
    participant Proc as "Win32 Process Monitor"
    participant HTTP as "Loopback Server (127.0.0.1:17321)"
    participant Ext as "Chrome/Brave MV3 Extension"

    User->>UI: Click "Start Focus Mode" (blocklist + domains)
    UI->>Rust: invoke("focus_start", config)
    Rust->>HTTP: Update state (active=true, domains, ends_at)
    Rust->>Proc: Spawn 2000ms polling loop

    loop Every 2000ms while active
        Proc->>Proc: Scan running processes
        Proc->>Proc: Skip protected system allowlist
        Proc-->>Proc: Minimize/close blocked apps
    end

    loop Periodic poll / navigation check
        Ext->>HTTP: GET /focus-state
        HTTP-->>Ext: { active: true, domains: [...] }
        User->>Ext: Navigate to blocked domain
        Ext-->>User: Redirect to local focus screen
    end

    User->>UI: Click "Stop Focus Mode"
    UI->>Rust: invoke("focus_stop")
    Rust->>Proc: Halt polling loop (0% CPU)
    Rust->>HTTP: Update state (active=false)
```

---

## VI. Phased Development Plan

Development is structured into seven incremental vertical slices (Phases 0–6), each ending with automated tests, Rust linting (`cargo clippy -- -D warnings`), and security verification:

| Phase | Vertical Slice | Key Deliverables |
|---|---|---|
| **Phase 0** | Environment Setup | Install and verify `rustup`/`cargo`, Node.js, Tauri v2 CLI, `yt-dlp`, and Ollama with quantized model. |
| **Phase 1** | Core Sidebar Shell | Frameless 360 px edge-docked window (left/right snap), global toggle hotkey, system tray, and design tokens. |
| **Phase 2** | Timer, RSS & Stocks | Pomodoro/custom/stopwatch timer with Windows notifications, async RSS aggregator, and public stock ticker with SQLite cache. |
| **Phase 3** | Notes & Select-to-Save | Local `.md` vault CRUD, path-traversal guards, SQLite index, and global select-to-save hotkey. |
| **Phase 4** | Ad-Free Music Player | `yt-dlp` search/stream integration, `rodio` dedicated audio thread, local file playback, queue, and persistent mini-player. |
| **Phase 5** | Focus Mode | Protected-allowlist process monitor, loopback HTTP server (`127.0.0.1:17321`), Chrome/Brave MV3 extension, and region screenshot capture. |
| **Phase 6** | Local Uncensored AI | Ollama (`127.0.0.1:11434`) status check, model selector (`8B` / `3B`), and streaming chat via `ai-token` Tauri events. |

---

## VII. Hardware & Software Requirements

### A. Target Hardware Environment
- **Processor:** AMD Ryzen 7 8840HS (8 cores / 16 threads) or equivalent x86_64 CPU.
- **Graphics:** Integrated AMD Radeon 780M (shared system memory).
- **Memory (RAM):** 16 GB DDR5/LPDDR5 (expected footprint: ~45–75 MB for Tree sidebar; ~4.5 GB transient allocation when Ollama runs an 8B Q4_K_M model, mitigated by a 5-minute idle unload and `3B` fallback model).
- **Storage:** 256 GB+ SSD (at least ~6–10 GB free for Rust toolchain, build artifacts, and local GGUF model weights).

### B. Software & Toolchain Requirements
- **Operating System:** Windows 10 (1903+) or Windows 11 with Microsoft Edge WebView2 Runtime.
- **Backend & Build:** Rust (`rustup`, `cargo`), Tauri v2, `rusqlite` (SQLite), `tokio`, `rodio`, `sysinfo`.
- **Frontend:** Node.js (LTS), Vite, React, TypeScript (`strict: true`), Tailwind CSS.
- **External Local Tools:** `yt-dlp.exe`, Ollama (`127.0.0.1:11434`), Google Chrome or Brave Browser (for MV3 extension).

---

## VIII. Conclusion

**Tree** demonstrates how a local-first, native-backed architecture using Tauri v2 and Rust can replace a fragmented, memory-heavy stack of cloud applications with a single, cohesive desktop sidebar. By combining strict memory discipline (< 80 MB idle), privilege-free Focus Mode enforcement, permanent plain-text Markdown ownership, ad-free audio, and on-demand local LLM inference, Tree delivers a practical, zero-cost productivity environment tailored for modern student hardware.

---

## References

[1] Tauri Apps, "Tauri v2 Architecture & Documentation," `[TODO: verify exact URL and access date, e.g., https://v2.tauri.app/]`.  
[2] Ollama, "Ollama Local LLM Runtime & API Reference," `[TODO: verify exact URL and access date, e.g., https://github.com/ollama/ollama]`.  
[3] Chrome for Developers, "Manifest V3 Overview," `[TODO: verify exact URL and access date, e.g., https://developer.chrome.com/docs/extensions/mv3/intro/]`.  
[4] yt-dlp Contributors, "yt-dlp: A feature-rich command-line audio/video downloader," `[TODO: verify exact URL and access date, e.g., https://github.com/yt-dlp/yt-dlp]`.  
[5] `[TODO: Add peer-reviewed or academic citation on local-first software / distraction blocking / desktop memory efficiency if required by college guidelines]`.
