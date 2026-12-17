# Tree: Sprint 1 Retrospective & Sprint 2 Polish Plan (`v0.1.0` to `v0.2.0`)

**Project Type:** Solo Student Project (Software Engineering / Desktop Systems)  
**Project Name:** Tree — Local-Only Windows Desktop Sidebar  
**Author:** Sonu Thakur / 6-2-927-110-2023  
**Department / Institution:** Faculty of Humanities and Social Sciences, Tribhuvan University, Swoyambhu International College  
**Academic Term:** VI / III  
**Document Status:** Sprint 1 Retrospective & Sprint 2 Execution Plan (`FR-8`–`FR-10`)  

---

## Abstract

Following the initial `v0.1.0` standalone release of **Tree** (`tree-sidebar.exe`, 17.3 MB), end-to-end live testing confirmed that all seven core productivity modules—edge-docked sidebar shell, Pomodoro/custom timer, RSS news and stock ticker, local Markdown notes with global select-to-save, ad-free `yt-dlp` + `rodio` music playback, Focus Mode (Win32 process monitor, Chrome/Brave Manifest V3 extension over `127.0.0.1:17321`, and region screenshot), and local Ollama AI streaming—operate cohesively on Windows. All 17 automated Rust unit tests, `cargo clippy -- -D warnings`, and TypeScript/Vite production builds pass. However, live desktop usage surfaced three concrete friction points: (1) high RAM consumption (~5–6 GB) and warmup latency from `7B`–`8B` local Ollama models, (2) an intrusive full-work-area-height window with a small, misclick-prone unhide target on the collapsed `44 px` pill, and (3) transient Windows Command Prompt flashes during `yt-dlp` execution alongside unfiltered YouTube search results. This report documents the Sprint 1 retrospective, Mira's **GO for Sprint 2 Polish** verdict, and the engineering, UI/UX, security, and verification plan for Sprint 2 (`FR-8`–`FR-10`, slices `S2-1`–`S2-3`).

**Keywords:** Desktop Sidebar, Tauri v2, Rust, Hybrid AI, Gemini API, Ollama, Low-RAM Architecture, `CREATE_NO_WINDOW`, Sprint Retrospective, Windows Desktop Systems.

---

## I. `v0.1.0` Release Summary & Mira's Product Verdict

### A. Sprint 1 (`v0.1.0` MVP) Delivery Summary

Sprint 1 delivered the complete vertical-slice MVP across Phases 0–6 (`docs/tasks.md`, `docs/test-report.md`), producing a standalone Windows executable (`tree-sidebar.exe`, **17.3 MB**) with zero Electron runtime overhead:

| Phase | Vertical Slice | Verified Status |
|---|---|---|
| **Phase 0** | Environment Setup (`rustup` 1.29.3 / `rustc` 1.100.1, VS 2022 Build Tools, `yt-dlp` v2026.12.12, `FFmpeg`, `Deno` v2.9.9, `Ollama` v0.40.22 + `dolphin-mistral:7b`) | **Done** (`TC-0.1`–`TC-0.4` PASS; Ollama loopback `127.0.0.1:11434` verified) |
| **Phase 1** | Core Sidebar Shell, Edge Docking, System Tray, 6-Token Matte Charcoal UI (`src/`, `src-tauri/`) | **Done** (`TC-1.3` PASS; `4 passed` unit tests, `0` clippy warnings) |
| **Phase 2** | Study Timer (Pomodoro/Custom/Stopwatch) + Async RSS News + Public Stock Ticker | **Done** (`TC-2.1`/`TC-2.2` offline unit tests PASS; `9 passed`) |
| **Phase 3** | Permanent Local Markdown Notes + Path Traversal Guards + Global Select-to-Save (`Ctrl+Shift+S`) | **Done** (`TC-3.1`/`TC-3.2` offline unit tests PASS; `17 passed`) |
| **Phase 4** | Ad-Free Music Player (`yt-dlp` + `rodio` + Local `.mp3`/`.flac`/`.wav` Playback + Mini-Player) | **Done** (`TC-4.1` offline unit tests PASS) |
| **Phase 5** | Focus Mode (Protected-Allowlist Process Monitor, `127.0.0.1:17321` Loopback HTTP, Chrome/Brave MV3 Extension, Win32 GDI Region Screenshot) | **Done** (`TC-5.1` offline unit tests PASS; live extension & snip manual check ready) |
| **Phase 6** | Local Uncensored AI Agent (Ollama Streaming Chat via `ai-token` + Model Picker) | **Done** (`TC-6.1` offline unit tests PASS; `17 passed; 0 failed` in `0.04s`) |

### B. Live Friction Points Identified in `v0.1.0`

During live desktop evaluation of `tree-sidebar.exe` (`docs/tasks.md`), three usability and resource-efficiency friction points were identified:

1. **Heavy AI RAM & Latency (`FR-7`):** Local `7B`–`8B` Ollama models (such as `dolphin-mistral:7b`, `4.1 GB` weights) allocate ~5–6 GB of system RAM and exhibit noticeable cold-start warmup latency on 16 GB laptop hardware.
2. **Overly Tall Shell & Small Unhide Target (`FR-1`):** Occupying 100% of the monitor work-area height feels visually intrusive on the desktop, and expanding from the collapsed `44 px` edge pill requires hitting a small expand icon rather than clicking anywhere on the pill surface.
3. **Music Console Flash & Search Clutter (`FR-5`):** Spawning `yt-dlp` without Windows creation-flag suppression causes a brief Command Prompt window flash, while unfiltered YouTube searches surface covers, reactions, and non-music clutter ahead of official artist tracks.

### C. Mira's Product Verdict

> **Verdict: GO for Sprint 2 Polish.**  
> Execute the three targeted polish slices (`FR-8`–`FR-10` / `S2-1`–`S2-3`) to resolve RAM contention, window ergonomics, and `yt-dlp` polish. Hold all net-new feature requests out of scope until `v0.2.0` polish is verified.

---

## II. Sprint 2 Planned Changes (`FR-8`–`FR-10`, `S2-1`–`S2-3`)

Sprint 2 refines the existing architecture without altering the core local-first, privilege-free design principles (`docs/requirements.md`, `docs/design.md`).

### A. `S2-1` / `FR-8`: Hybrid AI Mode (Gemini Free API + Low-RAM `3B` Ollama Fallback)

- **Primary Fast Cloud Mode (`FR-8.1`):** Integrates a free-tier Gemini API (or compatible free cloud LLM API) over HTTPS (`reqwest` with `rustls-tls`) using a user-supplied API key stored locally on disk (`tree.db` `app_settings` or gitignored `.env`, never hardcoded). Cloud mode consumes **~0 MB** of local model RAM and eliminates CPU/GPU warmup delays.
- **Lightweight Local Fallback (`FR-8.2`):** Retains local Ollama (`http://127.0.0.1:11434`) as the offline and uncensored fallback, defaulting to quantized `3B` models (`qwen2.5:3b` or `llama3.2:3b`, ~2 GB RAM) and sending `keep_alive: "2m"` on chat requests so weights unload promptly after 2 minutes of idle time.
- **Mode Toggle & Fallback UX (`FR-8.3`, `Sora`):** Adds a 2-option segmented control (`role="radiogroup"`, `role="radio"`) in the AI tab header (`Gemini (Free API)` vs. `Local Ollama (Low-RAM 3B)`) alongside `[Clr]`. Switching modes preserves the active chat transcript; if the cloud key is missing or the network is offline, the UI surfaces a clear status prompt allowing immediate fallback to local Ollama.

### B. `S2-2` / `FR-9`: Compact & Draggable Sidebar UI (`Sora`)

- **Compact Centered Geometry (`FR-9.1`):** Replaces the full work-area height shell with a floating **`360 × 600 px`** compact window (`~560–640 px` target), vertically centered on the primary monitor's work area (`y = (workAreaHeight - 600) / 2`) and inset `12 px` from the docked screen edge (`6 px` border-radius, `1px solid var(--border-hairline)`).
- **Draggable Header & Position Persistence:** The `36 px` top status bar carries `data-tauri-drag-region` (with `grab`/`grabbing` cursor feedback) so users can reposition Tree vertically/freely, while interactive controls (`[●] Focus`, `[Snap]`, `[Hide]`) opt out via `data-tauri-drag-region="false"`. Vertical offset is persisted locally, and `[Snap]` / `Ctrl+Alt+D` cleanly re-docks to the left or right edge.
- **Click-Anywhere Unhide Pill (`FR-9.2`):** Slims the collapsed rail to **`44 × 180 px`** (vertically centered on the docked edge) as a single full-surface `<button>` (`aria-label="Expand Tree sidebar"`). Nested per-icon click targets are removed in favor of read-only status indicators (chevron, `#E5A93C`/`#8B92A0` focus dot, `tabular-nums` timer minutes, playback dot) so clicking anywhere on the pill immediately expands the sidebar.

### C. `S2-3` / `FR-10`: Silent & Official-Artist Music (`Rohan` / `Kael`)

- **Silent Subprocess Execution (`FR-10.1`):** Applies `std::os::windows::process::CommandExt::creation_flags(0x08000000)` (`CREATE_NO_WINDOW`) to all Windows `Command::new("yt-dlp")` invocations (both search and audio download), eliminating transient Command Prompt flashes.
- **Official / Real Artist Ranking (`FR-10.2`):** Enhances music search query construction and result ranking/filtering to prioritize official artist releases (YouTube Music, ` - Topic` auto-generated artist channels, Official Artist Channels, and VEVO) while filtering or demoting covers, reaction videos, and non-music clutter.

---

## III. Architecture & UI Flow Diagram

Figure 1 illustrates the Sprint 2 architecture across the three polish slices: the draggable `360 × 600 px` shell and `44 × 180 px` click-anywhere pill, Hybrid AI routing (Gemini Free API primary with `3B` local Ollama fallback), and silent `yt-dlp` execution with official-artist ranking.

```mermaid
flowchart LR
    classDef ui fill:#E3F2FD,stroke:#1565C0,stroke-width:2px,color:#0D47A1
    classDef rust fill:#E8F5E9,stroke:#2E7D32,stroke-width:2px,color:#1B5E20
    classDef cloud fill:#EDE7F6,stroke:#4527A0,stroke-width:2px,color:#311B92
    classDef local fill:#FFF3E0,stroke:#EF6C00,stroke-width:2px,color:#E65100
    classDef store fill:#FCE4EC,stroke:#AD1457,stroke-width:2px,color:#880E4F

    subgraph Shell["S2-2: Compact & Draggable UI (src/)"]
        PILL["Collapsed Pill (44x180px)<br/>Click-Anywhere Unhide"]:::ui
        EXP["Expanded Shell (360x600px)<br/>Draggable Header + [Snap]/[Hide]"]:::ui
        PILL <-->|"Click / Ctrl+Alt+Space"| EXP
    end

    subgraph Core["Rust Backend (src-tauri/)"]
        AI_R["Hybrid AI Router<br/>(ai-token stream)"]:::rust
        MUS_R["Silent Music Engine<br/>CREATE_NO_WINDOW (0x08000000)"]:::rust
        DB["SQLite (tree.db)<br/>Settings, Key, Drag Offset"]:::store
    end

    subgraph AI["S2-1: Hybrid AI Providers"]
        GEM["Primary: Gemini Free API<br/>HTTPS (rustls-tls) | 0 MB RAM"]:::cloud
        OLL["Fallback: Local Ollama (127.0.0.1:11434)<br/>qwen2.5:3b / llama3.2:3b | keep_alive: 2m"]:::local
    end

    subgraph Music["S2-3: Official-Artist Audio"]
        YTD["yt-dlp.exe (Typed Args)<br/>Official / -Topic / VEVO Ranker"]:::local
        ROD["rodio Audio Thread<br/>Ad-Free Playback"]:::rust
    end

    EXP -->|"Mode Toggle + Prompt"| AI_R
    EXP -->|"Search / Play"| MUS_R
    AI_R <-->|"Read Key / Prefs"| DB
    EXP <-->|"Persist Y-Offset"| DB

    AI_R -->|"Cloud (Fast)"| GEM
    AI_R -.->|"Offline / Missing Key / Local Mode"| OLL
    MUS_R -->|"spawn (no CMD flash)"| YTD
    YTD -->|"Audio Stream"| ROD
```

---

## IV. Sprint 2 Security Controls & Planned Test Cases (`TC-7.1`–`TC-7.3`)

### A. Sprint 2 Security Controls (`docs/security.md`)

1. **Gemini / Cloud API Key Hygiene:**
   - User-supplied Gemini / Cloud API keys are stored strictly locally in `tree.db` (`app_settings`) or a gitignored `.env` file; zero keys may be hardcoded in source files or committed to GitHub.
   - Cloud requests execute exclusively over HTTPS (`reqwest` with pure-Rust `rustls-tls`) and only when Cloud AI mode is active; Local Ollama mode (`127.0.0.1:11434`) remains zero-egress.
   - Frontend API key inputs must use `type="password"` masking, and raw secrets must never appear in console logs, error messages, or diagnostic outputs.
2. **Silent Subprocess Execution (`CREATE_NO_WINDOW`):**
   - Adding `.creation_flags(0x08000000)` suppresses the Windows console window only and does **not** alter command-line parsing safety. All `yt-dlp` arguments must continue to be passed via typed `.arg(...)` / `.args([...])` slices with zero `cmd /C` shell interpolation.

### B. Planned Verification Matrix (`docs/test-report.md`)

| ID | Slice | Test Case Description | Verification & Pass Criteria | Status |
|---|---|---|---|---|
| **`TC-7.1`** | `S2-1` (`FR-8`) | **Gemini API + Ollama Fallback** | Verify user-supplied Gemini API key persists locally in `tree.db` (`app_settings`) or `.env`, Cloud AI streams over HTTPS (`rustls-tls`) with `0 MB` local model RAM, and missing key / offline network falls back cleanly to `127.0.0.1:11434` (`3B` model, `keep_alive: "2m"`) without exposing raw keys in logs or UI. | **Planned (Sprint 2)** |
| **`TC-7.2`** | `S2-2` (`FR-9`) | **Click-Anywhere Unhide + Draggable Shorter Window** | Verify clicking anywhere on the `44 × 180 px` collapsed pill expands the shell; verify `360 × 600 px` vertically centered default, vertical drag repositioning with persisted offset, intact `[Snap]` edge docking, and zero clipped controls. | **Planned (Sprint 2)** |
| **`TC-7.3`** | `S2-3` (`FR-10`) | **Silent `yt-dlp` + Official Artist Filter** | Verify `Command::new("yt-dlp")` with `CREATE_NO_WINDOW` (`0x08000000`) produces zero visible Command Prompt flashes during search/download on Windows, and official/real artist (` - Topic` / Official Artist / YT Music) ranking filters out non-official clutter without shell injection. | **Planned (Sprint 2)** |

All Sprint 2 code changes must also preserve existing Sprint 1 verification gates: `cargo fmt --check`, `cargo clippy -- -D warnings`, `cargo test` (offline hermetic unit tests), and `npm run build` (`tsc && vite build`).

---

## V. Conclusion & GitHub Repository Readiness

### A. Conclusion

**Tree `v0.1.0`** validated the core architectural thesis: a single **17.3 MB** Tauri v2 + Rust binary can unify notes, timers, feeds, ad-free audio, Focus Mode, and local AI without Electron memory bloat. Sprint 2 (`FR-8`–`FR-10`) directly resolves the three friction points surfaced in live testing—cutting AI RAM overhead to `0 MB` in primary Cloud mode (with `3B` `keep_alive: "2m"` local fallback), refining the desktop shell to a draggable `360 × 600 px` window with a click-anywhere `44 × 180 px` pill, and eliminating `yt-dlp` console flashes alongside official-artist search ranking.

### B. GitHub Repository Readiness Checklist

- **Secrets & Environment Hygiene:** Confirm `.gitignore` excludes `.env`, `tree.db`, `src-tauri/target/`, `node_modules/`, and local audio/screenshot caches; verify zero API keys or tokens exist in tracked files.
- **Code & Build Gates:** Confirm `cargo fmt --check`, `cargo clippy -- -D warnings`, `cargo test`, and `npm run build` pass cleanly prior to tagging `v0.2.0`.
- **Documentation Alignment:** Ensure `README.md`, `docs/requirements.md`, `docs/design.md`, `docs/security.md`, `docs/test-report.md`, and `docs/report/sprint-2-plan.md` remain synchronized with implemented Sprint 2 behavior.
- **MV3 Extension Packaging:** Verify `extension/manifest.json` and `extension/service-worker.js` are cleanly documented for unpacked Chrome/Brave loading alongside `tree-sidebar.exe`.
