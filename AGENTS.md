# AGENTS.md — Tree Operating Manual & Governance Rules

> Companion to `CLAUDE.md` generated via `init-ai`. Applies to all AI agents and subagents working in `e:\codes\Sidebar`.

## 1. Project Identity
- **What this IS:** A local-only, low-RAM Windows desktop sidebar executable (Tauri v2 + Rust + minimal TS/CSS + Chrome/Brave MV3 extension + Ollama local AI).
- **What this IS NOT:** Not a cloud SaaS web app, not an Electron bloatware app, not a paid subscription service, and never bypasses DRM or system access controls illegally.

## 2. Architectural Principles
- **Separation of Concerns:** UI (`src/`) handles rendering and user intent only; Rust (`src-tauri/`) owns OS interactions, filesystem notes, process monitoring, audio playback, screenshots, and local IPC (`127.0.0.1:17321`).
- **Offline-First & Hermetic Tests:** Unit tests in `src-tauri/` must run offline without hitting live YouTube, Yahoo Finance, or Ollama endpoints.

## 3. Coding Standards
- **Rust:** Zero `unwrap()`/`expect()` on fallible runtime paths; return typed `Result<T, AppError>` serialized cleanly to Tauri IPC. Format with `cargo fmt` and pass `cargo clippy -- -D warnings`.
- **Frontend (TS/CSS):** Strict TypeScript (`strict: true`), minimal DOM nodes, zero AI slop (no generic gradient cards, no fake eyebrows, intentional typography and tokens per `DESIGN.md`).
- **Extension:** Manifest V3 compliant (`chrome-extensions` rules: `async/await` only, no `eval()`, explicit `tabs` permission).

## 4. Security Rules
- Local HTTP IPC server (`127.0.0.1:17321`) binds strictly to loopback (`127.0.0.1`), never `0.0.0.0`, and validates origin/schema.
- Path canonicalization & traversal guards on all Notes and Screenshot file writes.
- No hardcoded secrets or external telemetry.

## 5. Mandatory Workflow
`Inspect -> Plan -> Write Tests -> Implement -> Lint & Test -> QA & Security Review -> IEEE Phase Report & Learning Log`.
