# Tree Sprint 4 Release Report: Edge-Snapping Logo Tab & Bubble Bento Dashboard

**Project Type:** Solo Student Project (Software Engineering / Desktop Systems)  
**Project Name:** Tree — Local-Only Windows Desktop Sidebar  
**Release Milestone:** Sprint 4 — Edge-Snapping Logo Tab & Bubble Bento Dashboard  
**Author:** Sonu Thakur / 6-2-927-110-2023  
**Department / Institution:** Faculty of Humanities and Social Sciences, Tribhuvan University, Swoyambhu International College  
**Academic Term:** VI / III  
**Verification Status:** Automated Build, Lint, Unit Tests (`20/20` PASS in `0.03 s`) & Release Binary (`18,149,376 bytes`) Verified (`task-609`)

---

## Abstract

This report documents the **Sprint 4** release of **Tree**, a local-only, low-RAM Windows desktop sidebar implemented with **Tauri v2 (Rust + Microsoft Edge WebView2)**, **React 19 / TypeScript (`strict: true`)**, **Tailwind CSS v4**, and **SQLite (`rusqlite`)**. Building on the Sprint 3 Warm Botanical Bento shell, Sprint 4 delivers two primary user-experience upgrades: (1) an **edge-snapping draggable minimized Tree logo tab (`52 × 56 px`)** that distinguishes clicks from drags (`>= 5 px` threshold), permits free vertical and horizontal repositioning via Tauri's `startDragging()`, and snaps flush to the nearest left or right screen edge with clamped vertical coordinates through `window_snap_nearest_edge` and `compute_nearest_edge_snap`; and (2) the **Bubble Bento Dashboard** (`src/components/BentoHome.tsx` and `src/App.tsx`), unifying a 6-bubble pastel navigation bar, an SVG circular progress-ring timer with `5m`/`15m`/`25m`/`50m` pop-a-bubbles, a mint Music bento card (`#DDF3E4`), lavender Quick Note (`#EDE4FF`) and buttercream Focus & AI (`#FEF3C7`) tiles, and a bottom quick-note pill into a `440 × 660 px` window shell. All automated checks in verification gate **`task-609`** passed cleanly (`npm run build` in `2.10 s`, `cargo fmt --check` exit `0`, `cargo clippy -- -D warnings` with `0` warnings, `cargo test` **`20 passed; 0 failed`** in `0.03 s`), producing a standalone `tree-sidebar.exe` binary of **`18,149,376 bytes`**.

**Keywords:** Desktop Sidebar, Tauri v2, Rust, Edge Snapping, Bubble Bento UI, React, TypeScript, WebView2, Windows Desktop Systems.

---

## I. Sprint 4 Objectives & Implementation

### A. Sprint 4 Engineering Objectives

Sprint 4 refined desktop ergonomics and daily glanceability across the shell and home workspace while preserving Tree's zero-telemetry, local-first Rust core:

1. **Edge-Snapping Draggable `52 × 56 px` Logo Tab:** Allow users to drag the collapsed Tree logo pill freely up, down, left, or right across the monitor and automatically snap flush to the nearest horizontal screen edge while persisting the vertical resting offset (`yPx`).
2. **Bubble Bento Dashboard (`440 × 660 px`):** Introduce a tactile Bubble Bento landing view (`BentoHome.tsx`) as the default home workspace alongside a 6-bubble pastel top navigation bar (`App.tsx`), surfacing timer presets, music transport, latest notes, Focus Mode, AI chat, and instant note capture in one glanceable screen.

### B. Edge-Snapping Draggable Logo Tab (`52 × 56 px`)

To support both one-click expansion and unconstrained screen-edge repositioning without adding window chrome, Sprint 4 coordinates frontend pointer disambiguation (`src/App.tsx`), Tauri drag capabilities (`src-tauri/capabilities/default.json`), and Rust geometry snapping (`src-tauri/src/window.rs`, `src-tauri/src/lib.rs`):

- **Window Constants & Permissions:** `src-tauri/src/window.rs` sets `COLLAPSED_WIDTH_PX = 52`, `COLLAPSED_HEIGHT_PX = 56`, `EXPANDED_WIDTH_PX = 440`, and `EXPANDED_HEIGHT_PX = 660` (matching `src-tauri/tauri.conf.json`). `src-tauri/capabilities/default.json` grants `"core:window:allow-start-dragging"` on `"main"` so the frameless WebView2 window can initiate native OS drag moves.
- **Click-vs.-Drag Threshold (`src/App.tsx`):** When `winState.collapsed` is `true`, the collapsed view renders a full-surface `role="button"` container (`rounded-l-full border-r-0 pl-1` on the right edge; `rounded-r-full border-l-0 pr-1` on the left edge) enclosing the `36 × 36 px` circular `tree-logo.png` emblem:
  - `handlePillPointerDown` records the initial client coordinates in `dragOriginRef`.
  - `handlePillPointerMove` measures Euclidean pointer displacement (`Math.hypot(e.clientX - start.x, e.clientY - start.y)`). Once displacement reaches **`>= 5 px`**, it calls `getCurrentWindow().startDragging()`, allowing the user to move the `52 × 56 px` tab vertically or across to the opposite side of the screen, and immediately invokes `window_snap_nearest_edge` upon drag release.
  - `handlePillPointerUp` (or `Enter` / `Space` keyboard activation) triggers `updateDock(winState.edge, false)` when movement stays below `5 px`, expanding the sidebar cleanly via `toggle_sidebar_dock`.
  - In the expanded `440 × 660 px` view, `handleHeaderPointerDown` similarly enables dragging the `<header>` (`data-no-drag="true"` excludes the `Focus` and `‹`/`›` collapse buttons) and calls `window_snap_nearest_edge` on release.
- **Nearest-Edge Computation & Vertical Persistence (`window.rs` & `lib.rs`):**
  - `window_snap_nearest_edge` reads the active monitor's logical dimensions `(screen_w, screen_h, scale)` and the window's physical `outer_position()`, then invokes `compute_nearest_edge_snap(cur_x, cur_y, win_w, win_h, screen_w, screen_h)`.
  - `compute_nearest_edge_snap` compares the window's horizontal midpoint `cur_x + win_w / 2.0` against `screen_w / 2.0` to select `DockEdge::Left` (`snap_x = 0.0`) or `DockEdge::Right` (`snap_x = (screen_w - win_w).max(0.0)`), and clamps vertical position via `snap_y = cur_y.clamp(0.0, (screen_h - win_h).max(0.0))`.
  - `WindowController::set_state` records `y_px: Some(snap_y)` (`WindowState.yPx` in `src/types/ipc.ts`), and `DbState::update_settings` persists `dock_edge` to SQLite (`tree.db`). When collapsing (`toggle_sidebar_dock` with `collapsed = true`), `keep_y = prev.y_px` preserves the tab's custom vertical height through `apply_window_dock_animated` and `compute_dock_geometry`.

### C. Bubble Bento Dashboard (`src/App.tsx` & `src/components/BentoHome.tsx`)

The expanded shell (`440 × 660 px`) opens directly onto the **`Bento`** (`"home"`) view defined in `src/components/BentoHome.tsx`, framed by a parchment shell (`#FBF7F0`) and warm borders (`#E2D9CB`):

1. **6-Bubble Pastel Navigation Rail (`src/App.tsx`):** A 6-column grid (`grid-cols-6 gap-1.5`, `role="tablist"`) renders `BubbleIcon` (`16 × 16 px` inline vector icons) inside circular/pill pastel buttons (`BUBBLES`) mapped to `Ctrl+1`–`Ctrl+6`: **Bento** (`#E6F0EA`), **Timer** (`#FDE2D2`), **Music** (`#DDF3E4`), **Notes** (`#EDE4FF`), **News** (`#FEF3C7`), and **AI** (`#E0F2FE`). Active selection applies `scale-105 ring-2 ring-[#1F3A2B]`, while **Focus** (`Focus` / `Focus ON`) and collapse (`‹` / `›`) sit in the draggable top header.
2. **Circular Progress Ring Timer & Pop-a-Bubble Presets (`BentoHome.tsx` Row 1):**
   - A `128 × 128 px` (`h-32 w-32`) SVG progress ring (`viewBox="0 0 120 120"`, `r="52"`, `#F7CBB2` base ring, `#E07A5F` rounded progress stroke using `circumference = 2 * Math.PI * 52` and `strokeDashoffset`) displays `tabular-nums` remaining time (`MM:SS`) and a central `Start` / `Pause` / `Resume` pill (`#1F3A2B`) synchronized with `timer_get_state`, `timer_start`, `timer_pause`, `timer_resume`, and `"timer-tick"` events.
   - Beside the ring, *"Pop a bubble to set time"* offers four `44 × 44 px` (`h-11 w-11`) circular duration bubbles—**`5m`**, **`15m`**, **`25m`**, and **`50m`**—that immediately invoke `timer_start` (`pomodoro_short_break` for `5m`, `pomodoro_work` for `25m`, `custom` for `15m` and `50m`).
3. **Mint Music Bento Card (`BentoHome.tsx` Row 2):** A `rounded-3xl` mint card (`#DDF3E4`) surfaces an **`Offline` / `Online`** segmented pill (`#CBEAD4`), a **`Library ›`** shortcut into `MusicPanel`, track metadata (defaulting to `"Rain on leaves"` / `"Tap Online or Offline"` when stopped), circular transport controls (`‹‹` open queue, `▶`/`❚❚` `music_pause`/`music_resume`/`music_queue_next`, `››` `music_queue_next`), and a `#3D7A5A` status bar.
4. **Lavender Quick Note & Buttercream Focus/AI Tiles (`BentoHome.tsx` Row 3):** A 2-column bento row (`grid-cols-2 gap-2.5`) pairs:
   - **Lavender Tile (`#EDE4FF`):** `"Quick note"` previews up to `90` characters (`line-clamp-3`) of the latest Markdown file via `notes_list` + `notes_read` and navigates to `Notes` on click.
   - **Buttercream Tile (`#FEF3C7`):** `"Focus & AI"` exposes one-click actions for **`Start Focus Mode` / `Focus Active (Stop)`** (`focus_stop` or `focus` panel), **`Ask Gemini / Ollama`** (`ai` panel), and **`News & Markets`** (`news` panel).
5. **Bottom Quick-Note Pill (`BentoHome.tsx` Row 4):** A pill input (`"Write a note..."`) and circular `+` button (`#1F3A2B`, `Enter` key or click) append text straight to `inbox.md` via `notes_append_clip` (`sourceHint: "Quick Bento"`), update the lavender tile preview live, and show a `2,200 ms` `"Saved to inbox.md"` mint toast.

---

## II. Architecture & Interaction Diagram

Figure 1 shows the end-to-end Sprint 4 window interaction loop (collapsed `52 × 56 px` drag/snap vs. click expansion) and the Bubble Bento component-to-Rust IPC architecture across `src/App.tsx`, `src/components/BentoHome.tsx`, and `src-tauri/`.

```mermaid
flowchart LR
    classDef collapsed fill:#FEF3C7,stroke:#7A4E00,stroke-width:2px,color:#1F3A2B
    classDef ui fill:#DDF3E4,stroke:#1F3A2B,stroke-width:2px,color:#1F3A2B
    classDef bento fill:#EDE4FF,stroke:#4527A0,stroke-width:2px,color:#1F3A2B
    classDef rust fill:#E0F2FE,stroke:#0D47A1,stroke-width:2px,color:#0D47A1
    classDef store fill:#FDE2D2,stroke:#9A2B12,stroke-width:2px,color:#1F3A2B

    subgraph DragSnap["Collapsed Tab & Edge-Snap Loop (src/App.tsx + window.rs)"]
        PILL["Collapsed Logo Tab (52x56 px) - Pointer Down/Move/Up"]:::collapsed
        DRAG["Drag >= 5 px -> startDragging()"]:::ui
        SNAP["window_snap_nearest_edge -> compute_nearest_edge_snap()"]:::rust
        DOCK["toggle_sidebar_dock -> apply_window_dock_animated()"]:::rust

        PILL -->|"Drag up/down/left/right"| DRAG
        DRAG -->|"Release pointer"| SNAP
        SNAP -->|"Snap L/R + Clamp yPx"| PILL
        PILL <-->|"Click < 5 px or Collapse button"| DOCK
    end

    subgraph BentoShell["Expanded Bubble Bento Shell (440x660 px)"]
        HEADER["Draggable Header (Focus pill + Collapse)"]:::ui
        NAV["6-Bubble Pastel Nav (Bento, Timer, Music, Notes, News, AI)"]:::ui
        TIMER["Circular SVG Ring + 5m/15m/25m/50m Pop-a-Bubbles"]:::bento
        MUSIC["Mint Music Card (#DDF3E4 - Offline/Online + Controls)"]:::ui
        TILES["2-Col Tiles: Lavender Quick Note + Buttercream Focus & AI"]:::bento
        QPILL["Bottom Quick-Note Pill (+ -> inbox.md)"]:::bento

        DOCK -->|"Expanded Shell"| HEADER
        HEADER -->|"Header Drag Release"| SNAP
        HEADER --> NAV
        NAV -->|"Bento Home (Ctrl+1)"| TIMER
        NAV -->|"Bento Home"| MUSIC
        NAV -->|"Bento Home"| TILES
        NAV -->|"Bento Home"| QPILL
    end

    subgraph Backend["Rust Core & Local Storage (src-tauri/)"]
        WINCTRL["WindowController + SQLite (tree.db dock_edge, notes, playlists)"]:::store
        TIMERRS["TimerController (timer_start/pause/resume + timer-tick)"]:::rust
        MUSICRS["MusicController (music_* + rodio + yt-dlp)"]:::rust
        NOTESRS["Notes FS + Focus IPC (127.0.0.1:17321) + Hybrid AI"]:::rust
    end

    SNAP -->|"Persist dock_edge & yPx"| WINCTRL
    TIMER <-->|"IPC + timer-tick"| TIMERRS
    MUSIC <-->|"IPC + music-state"| MUSICRS
    TILES <-->|"notes_list/read + focus_*/ai/news"| NOTESRS
    QPILL -->|"notes_append_clip (Quick Bento)"| NOTESRS
```

---

## III. Verification Results (`task-609`)

### A. Automated Verification Gate Summary (`task-609`)

All frontend typechecking, production bundling, Rust formatting, strict Clippy linting, offline unit tests, and native Windows executable compilation passed in verification run **`task-609`** (`TC-9.1` in `docs/test-report.md`):

| Verification Gate (`task-609`) | Command / Artifact | Measured Result | Status |
|---|---|---|---|
| **Frontend Typecheck & Bundle** | `npm run build` (`tsc && vite build`) | Completed in **`2.10 s`** | **PASS** |
| **Rust Code Formatting** | `cargo fmt --manifest-path src-tauri/Cargo.toml --check` | Exit code **`0`** | **PASS** |
| **Rust Static Linter** | `cargo clippy --manifest-path src-tauri/Cargo.toml -- -D warnings` | **`0`** warnings | **PASS** |
| **Rust Hermetic Unit Suite** | `cargo test --manifest-path src-tauri/Cargo.toml` | **`20 passed; 0 failed`** in **`0.03 s`** | **PASS** |
| **Standalone Windows Binary** | `src-tauri/target/release/tree-sidebar.exe` | **`18,149,376 bytes`** (~`17.31 MiB`) | **BUILT** |

### B. Unit Test Coverage Highlights (`20/20` Passed in `0.03 s`)

The hermetic Rust suite (`src-tauri/src/`) validates window edge snapping, geometry clamping, persistence, and all seven core modules offline:

- **Window Edge-Snap & Dock Geometry (`src-tauri/src/window.rs` — 2 tests):**
  - `snaps_dragged_pill_to_nearest_edge_and_clamps_y`: Verifies that dragging a `52 × 56 px` pill on a `1920 × 1080` monitor to `(300.0, -40.0)` snaps to `DockEdge::Left` at `(0.0, 0.0)` (clamping negative `y`), and dragging to `(1500.0, 900.0)` snaps to `DockEdge::Right` at `(1868.0, 900.0)`.
  - `dock_geometry_expanded_and_collapsed`: Verifies expanded right-docked geometry `(1480.0, 210.0, 440.0, 660.0)` and collapsed left-docked geometry with preserved vertical offset `(0.0, 120.0, 52.0, 56.0)`.
- **Core Modules (`18` additional passing tests):** `db::mod::tests` (`settings_roundtrip_and_patch`, `rejects_path_traversal_in_inbox_filename`, `playlist_crud_and_cascade_delete`), `ai::tests` (`2`), `music::tests` (`3`), `feeds::tests` (`3`), `focus::tests` (`3`), `notes::tests` (`2`), and `timer::tests` (`2`).

### C. Verification Scope & Manual Desktop Checks

Automated verification (`task-609`) covers TypeScript strict compilation, Vite bundling, Clippy (`-D warnings`), offline coordinate/clamping math, and release binary generation. Interactive Windows desktop verification (`tree-sidebar.exe` or `npm run tauri dev`) remains required to visually confirm live pointer drag-and-snap across display DPI scaling, `startDragging()` smoothness on the `52 × 56 px` pill, and end-to-end Bubble Bento UI interactions (`TC-9.1`).

---

## IV. Conclusion

Sprint 4 advances **Tree** with two cohesive usability upgrades: a **`52 × 56 px` edge-snapping draggable logo tab** backed by `window_snap_nearest_edge` and `compute_nearest_edge_snap` (`window.rs`), and the **`440 × 660 px` Bubble Bento Dashboard** (`BentoHome.tsx` and `App.tsx`) uniting circular `5m`/`15m`/`25m`/`50m` pop-a-bubble timers, mint music controls, lavender quick-note previews, buttercream Focus/AI shortcuts, and an instant bottom quick-note pill. Verification gate **`task-609`** confirms clean compilation, formatting, zero Clippy warnings, **`20/20` passing unit tests in `0.03 s`**, and a standalone **`18,149,376`-byte** `tree-sidebar.exe` release executable.

---

## References

[1] Project Proposal: *Tree: A Local-Only, Ultra-Low-RAM Windows Desktop Sidebar for Distraction-Free Productivity and Private AI*, `docs/report/proposal.md`.  
[2] Test Execution Matrix (`TC-9.1`, `task-609`), `docs/test-report.md`.  
[3] Sprint 3 Release Report (`v0.3.0` Warm Botanical Bento), `docs/report/sprint-3-botanical.md`.  
[4] Software Requirements & UI Design Specifications, `docs/requirements.md` and `docs/design.md`.  
[5] Tauri Apps, "Tauri v2 Window Dragging, Capabilities, and IPC Reference," `[TODO: verify exact URL and access date, e.g., https://v2.tauri.app/]`.
