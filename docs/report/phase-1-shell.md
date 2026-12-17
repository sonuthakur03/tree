# Phase 1 Technical Report: Core Sidebar Shell, Edge Docking, System Tray & SQLite Persistence

**Project Name:** Tree — A Local-Only, Ultra-Low-RAM Windows Desktop Sidebar for Distraction-Free Productivity and Private AI  
**Phase:** Phase 1 (Core Sidebar Shell)  
**Author:** Sonu Thakur / 6-2-927-110-2023  
**Department / Institution:** Faculty of Humanities and Social Sciences, Tribhuvan University, Swoyambhu International College  
**Academic Term:** VI/ III  
**Status:** Automated Build, Lint & Unit Tests PASS (`TC-1.3`); Live GUI Verification Pending (`TC-1.1`, `TC-1.2`)

---

## Abstract

Phase 1 establishes the foundational desktop shell of **Tree**, a local-only Windows productivity sidebar built on **Tauri v2 (Rust + Microsoft Edge WebView2)**, **React 19 / TypeScript (`strict: true`)**, **Tailwind CSS**, and **SQLite** (`rusqlite`). Rather than bundling a full Chromium and Node.js runtime, Tree delegates UI rendering to the OS-provided WebView2 engine while confining state management, monitor-aware edge docking, system tray lifecycle, and database persistence to a compiled Rust backend. This report documents the Phase 1 system architecture, the eight implemented backend and frontend modules, the zero-slop matte charcoal design system (`#111214` rail, `#191B1F` surface, `#E5A93C` focus accent), and the verification results. Automated quality gates (`TC-1.3`) passed with `tsc && vite build` completing in `2.12 s`, `cargo fmt --check` exiting `0`, `cargo clippy -- -D warnings` reporting `0` warnings, and `cargo test` passing `4/4` hermetic unit tests. Live GUI metrics (`TC-1.1` cold launch/docking and `TC-1.2` idle RAM in Windows Task Manager) remain marked **MANUAL VERIFICATION REQUIRED** pending interactive execution via `npm run tauri dev`.

**Keywords:** Tauri v2, Rust, WebView2, Desktop Sidebar, Edge Docking, SQLite WAL, IPC, System Tray, Low-RAM Architecture.

---

## I. Introduction & Phase 1 Objectives

Modern desktop productivity workflows are commonly fragmented across heavy Electron applications and numerous browser tabs, resulting in excessive memory consumption and constant context switching. Following the completion of Phase 0 (toolchain and local runtime provisioning for `rustc 1.100.1`, `cargo 1.100.1`, MSVC `link.exe`, `yt-dlp`, `FFmpeg`, `Deno`, and `Ollama`), **Phase 1** delivers the core structural shell of the **Tree** desktop application.

The specific objectives of Phase 1 are:

1. **Frameless Edge-Docked Window (`FR-1`):** Implement an always-on-top, DPI-aware sidebar window capable of snapping to either the **Left** or **Right** edge of the active monitor (`360 px` expanded width × full monitor height) and collapsing into a vertically centered `44 × 220 px` hardware-style pill.
2. **Typed Rust–TypeScript IPC Boundary:** Establish a panic-free Tauri v2 `invoke` and event contract (`window_get_state`, `toggle_sidebar_dock`, `settings_get`, `settings_update`, and `"window-state-changed"`) backed by typed `AppError` serialization.
3. **Local SQLite Persistence (`WAL` Mode):** Initialize the local `tree.db` schema covering all planned modules (`notes_index`, `timer_sessions`, `focus_rules`, `rss_feeds`, `stock_watchlist`, and `app_settings`) with Write-Ahead Logging (`WAL`) and input validation.
4. **Windows System Tray Integration:** Provide background tray controls (`Show / Hide Tree`, `Expand Sidebar`, `Quit Tree`) that synchronize window visibility and collapsed state with the React UI.
5. **Minimalist "Zero-Slop" UI Shell:** Implement the 6-token matte charcoal/slate interface (`#111214`, `#191B1F`, `#272A30`, `#ECEEF2`, `#8B92A0`, `#E5A93C`) with a `36 px` status bar, `36 px` 5-tab navigation bar (`Notes`, `Music`, `Timer`, `News`, `AI`), scrollable workspace, `44 px` mini-player footer, and keyboard shortcuts (`Ctrl+Alt+D`, `Ctrl+1..5`).

---

## II. System Design & Architecture

Tree enforces strict separation of concerns between the presentation layer (`src/`) and the native system layer (`src-tauri/`):

- **Frontend (`src/`):** Renders the UI inside WebView2 with `withGlobalTauri: false`, communicating exclusively via `@tauri-apps/api/core` (`invoke`) and `@tauri-apps/api/event` (`listen`).
- **Backend (`src-tauri/`):** Owns `WindowController` (thread-safe `Mutex<WindowState>`), `DbState` (`Mutex<Connection>`), monitor geometry calculations, and the Windows system tray lifecycle.
- **Persistence (`tree.db`):** Stored in the OS local app data directory (`app_local_data_dir()`), configured with `PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = ON`, and `PRAGMA busy_timeout = 5000`.

### A. Phase 1 Architecture & IPC Flow

```mermaid
flowchart LR
    classDef ui fill:#E3F2FD,stroke:#1565C0,stroke-width:2px,color:#0D47A1
    classDef rust fill:#E8F5E9,stroke:#2E7D32,stroke-width:2px,color:#1B5E20
    classDef tray fill:#FFF3E0,stroke:#EF6C00,stroke-width:2px,color:#E65100
    classDef store fill:#F3E5F5,stroke:#6A1B9A,stroke-width:2px,color:#4A148C

    subgraph Frontend["WebView2 UI (src/App.tsx)"]
        UI["React Shell (360px / 44x220 Pill)"]:::ui
        Keys["Keyboard Shortcuts (Ctrl+Alt+D, Ctrl+1..5)"]:::ui
    end

    subgraph Backend["Tauri v2 Rust Core (src-tauri/src/)"]
        IPC["IPC Commands (lib.rs)"]:::rust
        WinCtrl["WindowController + compute_dock_geometry (window.rs)"]:::rust
        Err["Typed AppError (error.rs)"]:::rust
        DB["DbState Mutex Connection (db/mod.rs)"]:::rust
    end

    subgraph OS["Windows OS & Tray"]
        Tray["System Tray Menu (Show/Hide, Expand, Quit)"]:::tray
        Monitor["Monitor DPI & WebviewWindow"]:::tray
    end

    SQLite[("SQLite tree.db (WAL Mode)")]:::store

    UI -- "invoke window_get_state / toggle_sidebar_dock" --> IPC
    Keys --> UI
    IPC --> WinCtrl
    IPC --> DB
    IPC -. "Result Err -> JSON code/message" .-> Err
    Err -. "Error Banner" .-> UI
    WinCtrl -- "set_size / set_position / set_always_on_top" --> Monitor
    DB -- "Parameterized SQL" --> SQLite
    Tray -- "Show / Hide / Exit" --> Monitor
    Tray -- "Expand + emit window-state-changed" --> UI
```

---

## III. Implementation Summary

Phase 1 comprises eight core source files across the Rust backend and TypeScript/React frontend.

### A. Backend Modules (`src-tauri/src/`)

| Module | Primary Responsibility | Key Symbols & Behavior |
|---|---|---|
| `src-tauri/src/error.rs` | Typed IPC error boundary | Defines `AppError` (`thiserror::Error`) with `#[serde(tag = "code", content = "message", rename_all = "SCREAMING_SNAKE_CASE")]` covering 14 variants (`InvalidPath`, `PathTraversal`, `NotFound`, `Validation`, `Database`, `Io`, `Network`, `Media`, `FocusHook`, `ProtectedProcess`, `Screenshot`, `Ollama`, `Window`, `Internal`). |
| `src-tauri/src/db/schema.sql` | Relational schema & pragmas | Enables `WAL` journal mode, `foreign_keys = ON`, and `busy_timeout = 5000`. Creates tables `notes_index`, `timer_sessions`, `focus_rules`, `rss_feeds`, `stock_watchlist`, and `app_settings` with supporting indexes. |
| `src-tauri/src/db/mod.rs` | Thread-safe SQLite access | Defines `DockEdge` (`Left`, `Right`), `AppSettings`, `AppSettingsPatch`, and `DbState` (`Mutex<Connection>`). Provides `DbState::open`, `open_in_memory` (`#[cfg(test)]`), `get_settings`, and `update_settings` (with path-traversal rejection on `inbox_note_filename`). |
| `src-tauri/src/window.rs` | Edge-docking & geometry | Defines constants `EXPANDED_WIDTH_PX = 360`, `COLLAPSED_WIDTH_PX = 44`, `COLLAPSED_HEIGHT_PX = 220`, `WindowState`, and `WindowController` (`Mutex<WindowState>`). Separates pure math `compute_dock_geometry` from `apply_window_dock` for deterministic offline testing. |
| `src-tauri/src/lib.rs` | Tauri app entry, IPC & tray | Registers `window_get_state`, `toggle_sidebar_dock`, `settings_get`, and `settings_update`. Implements `setup_tray` (`Show / Hide Tree`, `Expand Sidebar` emitting `"window-state-changed"`, `Quit Tree`) and initializes `DbState` and `WindowController` inside `run()`. |

### B. Frontend Modules (`src/`)

| Module | Primary Responsibility | Key Symbols & Behavior |
|---|---|---|
| `src/types/ipc.ts` | TypeScript IPC contract | Mirrors Rust serialization with `DockEdge`, `AppErrorCode` (14 union members), `AppError`, `WindowState`, `AppSettings`, and `AppSettingsPatch`. |
| `src/index.css` | Design tokens & base styles | Imports Tailwind CSS and defines the 6 CSS custom properties (`--bg-rail: #111214`, `--bg-surface: #191B1F`, `--border-hairline: #272A30`, `--text-primary: #ECEEF2`, `--text-muted: #8B92A0`, `--accent-focus: #E5A93C`), `.tabular-nums` monospace rules, `:focus-visible` outlines, and `prefers-reduced-motion` support. |
| `src/App.tsx` | Sidebar shell & pill UI | Hydrates `winState` via `window_get_state` and subscribes to `"window-state-changed"`. Renders either the `44 × 220` collapsed pill or the `360 px` expanded shell (`36 px` status bar with `Snap L/R` and `Hide`, `36 px` 5-tab bar, scrollable workspace, `44 px` mini-player footer) and binds `Ctrl+Alt+D` and `Ctrl+1..5`. |

---

## IV. Quality, Build & Security Verification

### A. Test Execution Summary (`docs/test-report.md`)

All automated Phase 1 checks (`TC-1.3`) passed. Live interactive GUI checks (`TC-1.1` and `TC-1.2`) require a running desktop session and are explicitly marked **MANUAL VERIFICATION REQUIRED**—no synthetic runtime or RAM figures are reported.

| Test ID | Description | Status | Measured Output |
|---|---|---|---|
| `TC-1.1` | Sidebar cold launch `< 1.5 s` & docks to screen edge | **MANUAL VERIFICATION REQUIRED** | Automated `compute_dock_geometry` unit tests pass; live GUI window launch time and desktop edge docking to be confirmed via `npm run tauri dev`. |
| `TC-1.2` | Idle RAM `< 80 MB` in Windows Task Manager | **MANUAL VERIFICATION REQUIRED** | Automated unit/build checks pass; live WebView2 + Rust process idle RAM in Windows Task Manager to be confirmed via `npm run tauri dev`. |
| `TC-1.3` | Phase 1 lint, typecheck, build & unit tests | **PASS** | `npm run build` (`tsc && vite build`): passed in `2.12 s` (`dist/assets/index-*.js` `231.18 kB` / `71.85 kB` gzip; `index-*.css` `18.82 kB` / `4.47 kB` gzip). `cargo fmt --check`: exit `0`. `cargo clippy -- -D warnings`: `0` warnings. `cargo test`: `4 passed; 0 failed` (`dock_geometry_expanded_right_and_left`, `dock_geometry_collapsed_pill_centered_vertically`, `rejects_path_traversal_in_inbox_filename`, `settings_roundtrip_and_patch`). |

### B. Security Audit Findings (`docs/security.md`)

Security verification conducted for Phase 1 confirmed the following controls:

1. **Tauri Configuration & CSP (`src-tauri/tauri.conf.json`):** `app.withGlobalTauri` is `false` (preventing global `window.__TAURI__` exposure), and `app.security.csp` is set to `"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:"`, blocking external script, frame, and network origins.
2. **Least-Privilege Capabilities (`src-tauri/capabilities/default.json`):** Capabilities are scoped strictly to `windows: ["main"]` with only `"core:default"` permission—no `fs:*`, `shell:*`, `http:*`, or `process:*` webview capabilities are granted.
3. **SQLite & Input Validation (`src-tauri/src/db/mod.rs`, `schema.sql`):** `get_settings` and `update_settings` use static/parameterized SQLite queries (`params![json, now]`), preventing SQL injection. `update_settings` rejects empty strings, `".."`, `'/'`, and `'\\'` in `inbox_note_filename` with `AppError::Validation`. *Follow-up requirement:* `notes_vault_dir` and `screenshot_dir` are currently stored as configuration strings and must enforce `std::fs::canonicalize` + root-prefix containment checks when Phase 3 (Notes) and Phase 5 (Screenshots) introduce filesystem read/write commands.
4. **Panic-Free IPC & UI Safety (`lib.rs`, `window.rs`, `error.rs`, `App.tsx`):** All four Tauri commands return `Result<_, AppError>` with zero `unwrap()` or `expect()` on fallible runtime IPC paths; mutex poisoning maps to `AppError::Database` or `AppError::Window`. `setup_tray` maps setup failures to `AppError::Window` and uses `win.is_visible().unwrap_or(true)`. `src/App.tsx` renders no `dangerouslySetInnerHTML` and surfaces IPC failures via React `errorMsg` state.

---

## V. Conclusion & Next Steps (Phase 2 Handoff)

Phase 1 delivers a verified, panic-free Tauri v2 desktop shell with edge docking, system tray controls, WAL-mode SQLite persistence, and a strict 6-token UI layout. All automated compilation, formatting, linting, and unit-test gates (`TC-1.3`) are green.

**Next Steps for Phase 2 (Timer, RSS News & Stock Ticker):**
1. Complete manual live verification of `TC-1.1` (cold launch `< 1.5 s` and edge docking) and `TC-1.2` (Task Manager idle RAM `< 80 MB`) via `npm run tauri dev`.
2. Implement **Timer (`FR-2`)**: Pomodoro presets (25/5/15 min), custom countdown, stopwatch, native Windows notification at `00:00`, and `timer_sessions` logging (`TC-2.1`).
3. Implement **RSS News & Stock Ticker (`FR-3`)**: Non-blocking Tokio async feed/quote polling with `rss_feeds` and `stock_watchlist` SQLite caching (`TC-2.2`).

---

## VI. References

[1] Tauri Apps, "Tauri v2 Architecture & Capabilities," `[TODO: verify exact URL and access date, e.g., https://v2.tauri.app/]`.  
[2] SQLite Consortium, "Write-Ahead Logging (WAL)," `[TODO: verify exact URL and access date, e.g., https://www.sqlite.org/wal.html]`.  
[3] Microsoft, "Microsoft Edge WebView2 Overview," `[TODO: verify exact URL and access date, e.g., https://learn.microsoft.com/en-us/microsoft-edge/webview2/]`.
