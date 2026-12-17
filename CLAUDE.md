# CLAUDE.md — Tree (Local Desktop Sidebar)

## Project Summary
**Tree** is a fast, ultra-low-RAM (~40–70 MB idle), local-only Windows desktop sidebar built with **Tauri v2 (Rust + WebView2)**.
Core features: ad-free YouTube/YT Music player (`yt-dlp` + native audio), Focus Mode (app blocker + Chrome/Brave MV3 extension + region screenshot), permanent local Markdown notes + SQLite metadata with global select-to-save, Pomodoro/custom timer, RSS news & stock ticker, and local uncensored AI via Ollama.

## Tech Stack
- **Frontend (`src/`):** Vite + React + TypeScript + Tailwind CSS (minimal DOM, zero AI slop).
- **Backend (`src-tauri/`):** Rust, Tauri v2 (always-on-top, edge docking, tray), Tokio, SQLite (`rusqlite`), local Markdown FS, `rodio` audio + `yt-dlp`, Win32 process monitor, region screenshot, loopback HTTP (`127.0.0.1:17321`).
- **Browser Extension (`extension/`):** Chrome & Brave Manifest V3 extension for Focus Mode URL blocking.
- **Local AI:** Ollama (`127.0.0.1:11434`) running uncensored quantized models (e.g., `dolphin-llama3:8b` Q4_K_M on Ryzen 7 8840HS / Radeon 780M / 16 GB RAM).

## Team Coreline (Streamlined for Solo Student)
- **Hydro** (Lead Orchestrator)
- **Mira** (Product Manager — `docs/requirements.md`, `docs/tasks.md`)
- **Dev** (Business Analyst, on-demand — `docs/business.md`)
- **Sora** (UI/UX Designer — `docs/design.md`)
- **Kael** (Frontend Engineer — `src/`, `extension/`)
- **Rohan** (Rust & Tauri Backend Engineer — `src-tauri/`, `docs/ipc-api.md`, `docs/architecture.md`)
- **Tara** (QA & Security Engineer — `tests/`, `docs/test-report.md`, `docs/security.md`)
- **Iris** (Technical Writer, on-demand — `docs/report/`, `README.md`)
- **Leo** (Viva Coach & Diff Explainer, read-only on code — `docs/learning-log.md`)

## Installed Skills
- `.agents/skills/`: `mattpocock/skills` (`tdd`, `to-spec`, `to-tickets`, `implement`, `code-review`, `diagnosing-bugs`, `research`, `handoff`, `teach`, `grill-me`, `grill-with-docs`, etc.), `frontend-design`, `webapp-testing`, `docx`, `pdf`, `rust-skills`, `market-research`.
- Global: `init-ai`, `impeccable`, `design-doc-mermaid`, `archify`, `architecture-decision-records`, `chrome-extensions`, `chrome-devtools`, `a11y-debugging`.

## Commands
- `npm run tauri dev` — Run desktop sidebar in dev mode
- `npm run tauri build` — Build standalone Windows `.exe` / `.msi`
- `cargo test --manifest-path src-tauri/Cargo.toml` — Run Rust unit & integration tests
- `cargo clippy --manifest-path src-tauri/Cargo.toml -- -D warnings` — Lint Rust code
- `cargo fmt --manifest-path src-tauri/Cargo.toml --check` — Check Rust formatting

## Workflow Rules
- Planning: `mira` -> `dev` (go/no-go) -> `sora` -> `rohan` & `kael` agree on `docs/ipc-api.md`.
- Build one vertical slice at a time: tests -> code -> `tara` QA & security review -> fixes -> `leo` logs lessons -> `iris` updates IEEE college report at milestones.
- Handoffs state: `done`, `files changed`, `how to verify`, `open questions`, `risks`.
- Agents share knowledge through `docs/`, not chat memory.
- After 2 failed attempts at the same problem, stop and ask the user.
- Ask before deleting files, adding paid services, modifying system-level OS files (like `hosts`), or touching real user data.
