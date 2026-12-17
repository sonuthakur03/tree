# Tasks & Vertical Slices (`docs/tasks.md`)
**Owner:** `mira` (Product Manager) | **Status:** v0.1.0 Shipped — Sprint 2 Polish Active

## v0.1.0 Product Verdict (`tree-sidebar.exe` Live Testing)
- **What Works:** End-to-end v0.1.0 binary (`tree-sidebar.exe`) launches cleanly on Windows; edge-docked sidebar shell, system tray, Pomodoro/custom timer, RSS/stock feeds, local Markdown notes + global select-to-save, Focus Mode (process monitor, MV3 extension, region screenshot), `yt-dlp` + `rodio` music playback, and local Ollama streaming all work.
- **Friction Points Found in Live Testing:**
  1. **Heavy AI RAM & Latency (`FR-7`):** Local `7B`–`8B` Ollama models consume ~5–6 GB RAM and take noticeable time to warm up on laptop hardware.
  2. **Overly Tall Shell & Small Unhide Target (`FR-1`):** Full work-area height feels intrusive on desktop, and unhiding from the collapsed `44 px` pill requires clicking a small icon rather than anywhere on the pill.
  3. **Music Console Flash & Search Clutter (`FR-5`):** `yt-dlp` spawns a visible Windows Command Prompt flash, and unfiltered YouTube search surfaces covers/reactions instead of official/real artist tracks.
- **Verdict:** **GO for Sprint 2 Polish** — execute the 3 targeted polish slices (`FR-8`–`FR-10`) below; hold all new feature requests out of scope.

---

## Sprint 1: v0.1.0 MVP (Shipped)

| Phase | Slice | Owners | Status |
|---|---|---|---|
| **Phase 0** | Environment Setup (`rustup`/`cargo`, `yt-dlp`, `ollama` + uncensored model) | User / `rohan` / `tara` | **Done** (`TC-0.1`–`TC-0.4` All PASS) |
| **Phase 1** | Core Sidebar Shell, Edge Docking, Tray, Design Tokens (`src/`, `src-tauri/`) | `sora`, `rohan`, `kael`, `tara`, `iris`, `leo` | **Done** (`TC-1.3` PASS; `TC-1.1`/`TC-1.2` Manual Check Ready) |
| **Phase 2** | Timer (Pomodoro/Custom) + RSS News + Public Stock Ticker | `rohan`, `kael`, `tara`, `iris`, `leo` | **Done** (`TC-2.1`/`TC-2.2` Unit Tests PASS; Live Check Ready) |
| **Phase 3** | Permanent Local Markdown Notes + Global Select-to-Save Hotkey | `rohan`, `kael`, `tara`, `iris`, `leo` | **Done** (Unit Tests PASS; Hotkey Manual Check Ready) |
| **Phase 4** | Ad-Free Music Player (`yt-dlp` + `rodio` + Local Audio) | `rohan`, `kael`, `tara`, `iris`, `leo` | **Done** (Unit Tests PASS; Live Audio Check Ready) |
| **Phase 5** | Focus Mode (Process Monitor + Chrome/Brave MV3 Extension + Region Screenshot) | `rohan`, `kael`, `tara`, `iris`, `leo` | **Done** (Unit Tests PASS; Extension/Snap Check Ready) |
| **Phase 6** | Local Uncensored AI Agent (Ollama Streaming Chat + Model Picker) | `rohan`, `kael`, `tara`, `iris`, `leo` | **Done** (Unit Tests PASS; `dolphin-mistral:7b` Ready) |

---

## Sprint 2: Polish Backlog (`FR-8`–`FR-10`)

| Slice | Mapped FR | Scope & Done Criteria | Owners | Status |
|---|---|---|---|---|
| **S2-1: AI Hybrid Mode** | `FR-8` (`FR-7` update) | Add primary free Gemini API (or compatible free cloud LLM API) using a user-supplied key stored locally (`0 MB` local model RAM); retain local Ollama (`qwen2.5:3b` / `llama3.2:3b`, ~2 GB RAM, `keep_alive: "2m"`) as offline/uncensored fallback; add Cloud/Local mode toggle + hermetic unit tests. | `rohan`, `kael`, `tara`, `iris`, `leo` | **Planned** |
| **S2-2: Compact & Draggable Sidebar** | `FR-9` (`FR-1` update) | Default expanded height to `~560–640 px` (`600 px`) centered vertically on the docked edge; support vertical dragging with persisted position; make the entire collapsed `44 px` pill clickable to unhide. | `sora`, `rohan`, `kael`, `tara`, `iris`, `leo` | **Planned** |
| **S2-3: Silent & Filtered Music** | `FR-10` (`FR-5` update) | Pass `CREATE_NO_WINDOW` (`0x08000000`) on all Windows `yt-dlp` subprocess calls to eliminate Command Prompt flashes; filter/rank music search toward official/real artists (YouTube Music / ` - Topic` / Official Artist channels) + unit tests. | `rohan`, `kael`, `tara`, `iris`, `leo` | **Planned** |
