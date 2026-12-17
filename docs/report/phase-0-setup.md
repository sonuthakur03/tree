# Phase 0 Setup Report: Environment, Runtime Verification, Storage Footprint, and Feasibility Analysis for Tree

**Project Type:** Solo Student Project (Software Engineering / Desktop Systems)  
**Project Name:** Tree  
**Author:** Sonu Thakur / 6-2-927-110-2023  
**Department / Institution:** Faculty of Humanities and Social Sciences, Tribhuvan University, Swoyambhu International College  
**Academic Term:** VI/ III  
**Status:** Phase 0 Complete (100% — `TC-0.1`–`TC-0.4` All PASS; Phase 1 Unblocked)

---

## Abstract

This report documents the Phase 0 environment setup, toolchain verification, disk storage audit, security provenance review, and commercial feasibility analysis for **Tree**, a local-only, ultra-low-RAM Windows desktop sidebar built with Tauri v2 (Rust + WebView2), Vite/React/TypeScript, SQLite, a Chrome/Brave Manifest V3 (MV3) extension, `yt-dlp` + `rodio`, and Ollama. Automated package installation via `winget` (`task-164`) completed in `11m0s` (exit code `0`), followed by a `17s` PATH and CLI version verification pass (`task-172`, exit code `0`) confirming `Rustlang.Rustup` (`v1.29.3`, `rustc 1.100.1`, `cargo 1.100.1`), `yt-dlp` (`v2026.12.12`), `FFmpeg` (`vN-129398-gbfce5ca571-20261129` / `9.1-full_build-www.gyan.dev`), `Deno` (`v2.9.9`), and `Ollama` (`v0.40.22`). Visual Studio 2022 C++ Build Tools (`Microsoft.VisualStudio.2022.BuildTools` v`17.14.47`) was installed in `7m57s` (`task-201`, exit `0`), with `link.exe` verified at `C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Tools\MSVC\14.44.35207\bin\Hostx64\x64\link.exe` (`TC-0.2` PASS). Local LLM weights (`dolphin-mistral:7b`, Model ID `5dc8c5a2be65`, `4.1 GB` reported by `ollama list`) were pulled in `420.33s` (`7m2s` total task time, `task-218`, exit `0`, `TC-0.3` PASS), and `netstat -ano` confirmed loopback-only binding at `TCP 127.0.0.1:11434 0.0.0.0:0 LISTENING 11820` (`TC-0.4` PASS). Total measured Phase 0 disk usage is `10,202.79 MB` (~`10.20 GB`)—comprising `6,284.19 MB` base runtimes plus `3,918.6 MB` (`4,108,947,121 bytes`) in `C:\Users\Acer\.ollama`—plus VS 2022 Build Tools in `Program Files (x86)`. With `TC-0.1` through `TC-0.4` all passing, Phase 0 is 100% complete and Phase 1 is unblocked. A competitor teardown of Cold Turkey Blocker, Freedom, and Raycast confirms a `BUILD` verdict for a \$0-COGS local-only v1 release.

**Keywords:** Phase 0 Setup, Tauri v2, Rust, `winget`, Storage Footprint, MSVC Linker, Ollama, Local-First Software, Feasibility Analysis.

---

## I. Introduction & Phase 0 Objectives

**Tree** is a local-only, edge-docked (`360 px`) Windows desktop sidebar designed to replace fragmented, high-RAM cloud productivity stacks with a single native application targeting 40–70 MB idle RAM (`< 80 MB` ceiling) and zero external cloud dependencies. Before writing application code in Phase 1, Phase 0 establishes a reproducible, verified local development and runtime environment on the target Windows host.

The specific objectives of Phase 0 were:
1. **Provision Core CLI Runtimes:** Install the Rust toolchain (`rustup`, `rustc`, `cargo`), media extraction/transcoding pipeline (`yt-dlp`, `FFmpeg`, `Deno`), and local LLM runtime (`Ollama`) from official package sources.
2. **Verify PATH & Toolchain Readiness:** Confirm all binaries resolve on `PATH` and check for the native Windows MSVC linker (`link.exe` / Visual Studio 2022 C++ Build Tools) required by the `x86_64-pc-windows-msvc` target.
3. **Measure Baseline Storage Footprint:** Record exact disk consumption of installed runtimes and separate measured Phase 0 usage from projected Phase 1–6 storage growth.
4. **Validate Security Provenance & Threat Controls:** Audit package installation sources, hash verification, and local-only loopback readiness (`127.0.0.1`).
5. **Confirm Business & Hardware Feasibility:** Establish unit economics, competitor pricing benchmarks, and hardware/commercial risk scenarios prior to committing engineering effort to Phase 1.

---

## II. Installation Timeline & Execution Log

Phase 0 provisioning was executed in two automated runs on Windows:

1. **Package Installation (`task-164`) — Measured Duration: `11m0s` (Exit Code: `0`)**  
   All core external runtimes were installed via official `winget` manifests with `winget` hash verification:
   - `Rustlang.Rustup` (`v1.29.3`) — installs `rustup`, `rustc` (`1.100.1`), and `cargo` (`1.100.1`) configured for `stable-x86_64-pc-windows-msvc`.
   - `yt-dlp.yt-dlp` (`v2026.12.12`) — extracts publicly accessible audio/video stream metadata and streams without a full browser.
   - `yt-dlp.FFmpeg` (`vN-129398-gbfce5ca571-20261129`, `ffmpeg version 9.1-full_build-www.gyan.dev`) — remuxes and transcodes audio/video streams for local playback.
   - `DenoLand.Deno` (`v2.9.9`) — lightweight sandboxed JavaScript/TypeScript runtime used by `yt-dlp` as an external JS engine when sites require executing dynamic signature/challenge scripts.
   - `Ollama.Ollama` (`v0.40.22`) — local LLM runtime exposing a loopback HTTP API (`127.0.0.1:11434`) for offline inference at \$0 API cost.

2. **PATH & Version Verification (`task-172`) — Measured Duration: `17s` (Exit Code: `0`)**  
   After refreshing `PATH` in a clean shell session, all five CLI suites (`rustc`, `cargo`, `rustup`, `yt-dlp`, `ffmpeg`, `deno`, `ollama`) resolved cleanly and reported expected versions (`TC-0.1` PASS).

3. **VS 2022 C++ Build Tools Installation (`task-201`) — Measured Duration: `7m57s` (Exit Code: `0`)**  
   Installed `Microsoft.VisualStudio.2022.BuildTools` v`17.14.47` to `C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools` and verified `link.exe` at `C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Tools\MSVC\14.44.35207\bin\Hostx64\x64\link.exe` (`TC-0.2` PASS).

4. **Ollama Model Pull & Loopback Verification (`task-218`) — Measured Duration: `7m2s` total (`420.33s` pull, Exit Code: `0`)**  
   Pulled `dolphin-mistral:7b` (Model ID `5dc8c5a2be65`, `4.1 GB` reported by `ollama list`), bringing `C:\Users\Acer\.ollama` to `3,918.6 MB` (`4,108,947,121 bytes`) (`TC-0.3` PASS). Running `netstat -ano` confirmed loopback-only service binding at `TCP 127.0.0.1:11434 0.0.0.0:0 LISTENING 11820` (`TC-0.4` PASS).

### Native MSVC Linker Resolution (`TC-0.2` PASS)
Although `rustc` (`1.100.1`) and `cargo` (`1.100.1`) compile Rust source files into Windows object files (`.obj`), the `stable-x86_64-pc-windows-msvc` target requires Microsoft's native linker (`link.exe`) and Windows SDK import libraries (such as `kernel32.lib` and `user32.lib`) to link finished executables (`.exe`) and dynamic libraries (`.dll`) and resolve Win32/WebView2 symbols. With `Microsoft.VisualStudio.2022.BuildTools` v`17.14.47` installed (`task-201`, `7m57s`, exit `0`) and `link.exe` verified at `C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Tools\MSVC\14.44.35207\bin\Hostx64\x64\link.exe`, Phase 1 `cargo build` is unblocked.

---

## III. Storage Footprint Analysis (Measured vs. Projected Future)

### A. Measured Phase 0 Disk Usage
Table I records the exact disk footprint measured after `task-164`, `task-172`, `task-201`, and `task-218`.

| Directory / Component | Contents | Measured Size (MB) | Notes |
|---|---|---|---|
| `C:\Users\Acer\.rustup` | `stable-x86_64-pc-windows-msvc` toolchain & docs | `1,339.33 MB` | Installed via `Rustlang.Rustup` `v1.29.3` |
| `C:\Users\Acer\.cargo` | Cargo binary cache & registry metadata | `171.42 MB` | No project crates compiled yet |
| `C:\Users\Acer\AppData\Local\Programs\Ollama` | Ollama runtime binaries & libraries | `3,471.57 MB` | `Ollama.Ollama` `v0.40.22` |
| `C:\Users\Acer\.ollama` | Model weight store (`dolphin-mistral:7b`) | `3,918.60 MB` | `4,108,947,121 bytes` (`5dc8c5a2be65`, `4.1 GB` reported by `ollama list`) |
| `C:\Users\Acer\AppData\Local\Microsoft\WinGet\Packages` | `yt-dlp`, `FFmpeg`, `Deno` packages | `1,301.87 MB` | Extracted CLI media pipeline |
| **Total Measured Phase 0 Footprint** | **Base runtimes (`6,284.19 MB`) + `.ollama` weights (`3,918.60 MB`)** | **`10,202.79 MB` (~`10.20 GB`)** | **Plus VS 2022 Build Tools (`v17.14.47`) in `Program Files (x86)`** |

### B. Projected / Estimated Future Storage (Phases 1–6)
The following storage additions are **projected estimates** (not yet measured on disk) and will be verified during Phases 1–6:

| Future Component | Target Phase | Projected / Estimated Size | Basis & Notes |
|---|---|---|---|
| **Rust `target/` Build Artifacts** (Debug + Release) | Phases 1–6 | **~1.5–4.0 GB** *(estimate)* | Incremental debug symbols and compiled crates (`tauri`, `rusqlite`, `tokio`, `rodio`, `sysinfo`). |
| **SQLite DB, Markdown Vault & PNG Captures** | Phases 2–5 | **< 0.05–0.20 GB** *(estimate)* | Plain `.md` notes, SQLite index/cache, and user-triggered region screenshots. |
| **Optional Alternative LLM Weights (`dolphin-llama3:8b` or `3B` fallback)** | Phase 6 | **~1.8–4.5 GB** *(estimate, optional)* | `dolphin-mistral:7b` (`3,918.6 MB`) is already pulled; additional `8B` (~4.5 GB) or `3B` (~1.8–2.2 GB) weights are optional if RAM tuning is needed. |

### C. Phase 0 Runtime & Storage Layout Diagram

```mermaid
flowchart TB
    classDef verified fill:#E8F5E9,stroke:#2E7D32,stroke-width:2px,color:#1B5E20
    classDef host fill:#E3F2FD,stroke:#1565C0,stroke-width:2px,color:#0D47A1

    HOST["Windows Host (Measured: 10,202.79 MB / ~10.20 GB + VS 2022 Build Tools)"]:::host

    subgraph Toolchain["Rust & MSVC Toolchain (1,510.75 MB + VS 2022 Build Tools)"]
        RUSTUP["C:\Users\Acer\.rustup (1,339.33 MB)"]:::verified
        CARGO["C:\Users\Acer\.cargo (171.42 MB)"]:::verified
        MSVC["VS 2022 Build Tools v17.14.47 / link.exe (TC-0.2 PASS)"]:::verified
    end

    subgraph Media["WinGet Media Pipeline (1,301.87 MB Measured)"]
        YTD["yt-dlp v2026.12.12 + FFmpeg 9.1 + Deno 2.9.9"]:::verified
    end

    subgraph AI["Local AI Runtime (7,390.17 MB Measured)"]
        OLLBIN["AppData\Local\Programs\Ollama (3,471.57 MB)"]:::verified
        OLLMOD["C:\Users\Acer\.ollama (3,918.6 MB / dolphin-mistral:7b - TC-0.3 PASS)"]:::verified
        OLLSVC["Loopback API 127.0.0.1:11434 (PID 11820 - TC-0.4 PASS)"]:::verified
    end

    HOST --> Toolchain
    HOST --> Media
    HOST --> AI
    CARGO -->|"Linked via link.exe for Phase 1 cargo build"| MSVC
    OLLBIN --> OLLSVC
    OLLMOD -->|"Loaded on demand (5dc8c5a2be65)"| OLLSVC
```

---

## IV. Business Context & Feasibility Summary

Per `docs/business.md`, **Tree** executes 100% locally (`NFR-3`), resulting in **\$0.00/user/month** marginal cloud COGS across database/sync, AI inference (local Ollama), audio/feed bandwidth, and GitHub Releases distribution. Potential fixed or conditional costs apply only if Tree is ever commercialized publicly (e.g., Windows code signing estimated at ~\$120–\$400/yr to avoid SmartScreen prompts, and payment processing fees estimated at ~2.9% + \$0.30 or ~5% + \$0.50).

### A. Competitor Pricing Teardown (3 Verified Pricing Pages)

| Competitor | Verified Pricing Model | Paid Capabilities | Strategic Takeaway for Tree |
|---|---|---|---|
| **Cold Turkey Blocker** (`getcoldturkey.com/pricing`) | **Free:** \$0 (website blocks, timed blocks, 7-day Pro trial)<br>**Blocker Pro:** **\$45 USD one-time** (lifetime updates, all personal Windows/macOS devices; 20% student discount; 30-day refund) | App blocking, scheduled blocks, application passwords, strict locking, allowances | Validates **one-time pricing** for strict local Windows focus tools. Tree could plausibly offer a bundled \$19–\$29 one-time tier only if strict locking is rock-solid. |
| **Freedom** (`freedom.to/pricing`) | **Free:** \$0 (2-hr session cap)<br>**Monthly:** **\$8.99/mo**<br>**Yearly:** **\$39.99/yr** (\$3.33/mo)<br>**Forever:** **\$199** (often discounted to **\$99.50**)<br>**Teams:** \$99–\$999/mo | Unlimited sessions, recurring schedules, Locked Mode, ambient sounds, cross-device sync (Windows/Mac/iOS/Android) | Justifies recurring fees and a \$199 lifetime tier via **cross-device mobile+desktop sync**. Because Tree is Windows-only and local-only, subscription pricing is inappropriate. |
| **Raycast** (`raycast.com/pricing`) | **Free:** \$0 (core launcher, window mgmt, extensions, snippets, clipboard)<br>**Pro:** **\$10/mo** (\$8/mo annual = \$96/yr)<br>**Pro+:** **\$20/mo** (\$16/mo annual = \$192/yr)<br>**Pro Max:** **\$50/mo** (\$40/mo annual = \$480/yr)<br>**Team:** \$12/user/mo annual | Cloud Sync, unlimited clipboard history, custom themes, **500–7,500 monthly cloud AI credits** (plus BYOK/MCP on Pro+) | Core productivity shell is free; paid tiers monetize **cloud AI compute and sync**. Tree's Ollama integration shifts AI compute to the user's laptop (\$0 vendor COGS), removing the basis for a monthly AI fee. |

### B. Best / Expected / Worst Case Scenarios (16 GB Ryzen 7 8840HS)

> **Note:** All adoption, conversion, and commercial figures below are **planning guesses/estimates** from `docs/business.md`, not guaranteed outcomes.

| Scenario | Technical & Hardware Fit | Value / Commercial Outcome *(Guesses)* |
|---|---|---|
| **Best Case** | Idle sidebar stays ~45 MB RAM with `< 1.5 s` cold start; `dolphin-llama3:8b` Q4_K_M (~4.5 GB) unloads cleanly after 5 min idle. | Replaces multiple fragmented apps for the solo student. If ever commercialized at \$25 one-time *(guess)*, ~5–15 sales/yr would cover ~\$120/yr code-signing fixed costs due to \$0/user marginal COGS. |
| **Expected Case** | Sidebar runs ~60–75 MB RAM with `rodio` music + RSS/ticker active; occasional `yt-dlp` updates required. | Strong daily-driver utility for the author and niche Windows power users. If offered as freemium, *guess* ~1%–3% free-to-paid conversion (modest side-income at best). |
| **Worst Case** | Heavy browser tabs + `8B` Ollama model push total RAM to 13–14 GB (mitigated by `3B` fallback `dolphin-2.9-llama3-3b` / `qwen2.5:3b`). | Public users bounce off Windows SmartScreen warnings (if unsigned), `yt-dlp` breaks on YouTube changes, or users prefer free Edge/Arc sidebars + Obsidian + uBlock Origin. Commercial revenue = \$0. |

### C. Go/No-Go Verdict
- **Verdict: `BUILD`** — Proceed with v1 as a local-only, \$0-COGS Windows desktop sidebar.
- **Monetization Guardrail:** Keep v1 **free / personal-use** (do not purchase code-signing certificates or build billing UI yet). Only evaluate a **\$19–\$29 one-time Pro tier** after v1 ships and the 3-question user validation script in `docs/business.md` confirms demand.

---

## V. Quality & Security Verification

### A. Phase 0 QA Test Matrix (`docs/test-report.md`)

| Test ID | Phase | Description | Status | Measured Output / Evidence |
|---|---|---|---|---|
| `TC-0.1` | Phase 0 | Core CLI Runtimes on PATH (`rustc`, `cargo`, `rustup`, `yt-dlp`, `ffmpeg`, `ollama`, `deno`) | **PASS** | `task-172` (`17s`, exit `0`): `Rustlang.Rustup` v`1.29.3` (`rustc 1.100.1`, `cargo 1.100.1`, `stable-x86_64-pc-windows-msvc`); `yt-dlp.yt-dlp` v`2026.12.12`; `yt-dlp.FFmpeg` v`N-129398-gbfce5ca571-20261129` (`ffmpeg version 9.1-full_build-www.gyan.dev`); `Ollama.Ollama` v`0.40.22`; `DenoLand.Deno` v`2.9.9`. |
| `TC-0.2` | Phase 0 | Windows MSVC Linker Availability (`link.exe` / VS 2022 C++ Build Tools) | **PASS** | `task-201` (`7m57s`, exit `0`): `Microsoft.VisualStudio.2022.BuildTools` v`17.14.47` installed at `C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools`; `link.exe` verified at `C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Tools\MSVC\14.44.35207\bin\Hostx64\x64\link.exe`. |
| `TC-0.3` | Phase 0 | Local Uncensored LLM Weights (`ollama list`) | **PASS** | `task-218` (`420.33s` / `7m2s` total task time, exit `0`): `dolphin-mistral:7b` (Model ID `5dc8c5a2be65`, `4.1 GB` reported by `ollama list`); `C:\Users\Acer\.ollama` = `3918.6 MB` (`4,108,947,121 bytes`). |
| `TC-0.4` | Phase 0 | Ollama Loopback Binding Check (`127.0.0.1:11434` only, not `0.0.0.0`) | **PASS** | `netstat -ano` confirmed `TCP 127.0.0.1:11434 0.0.0.0:0 LISTENING 11820` (loopback-only, never `0.0.0.0`). |

### B. Security Audit Findings (`docs/security.md`)
1. **Package Provenance (Verified):** All Phase 0 packages (`Rustup`, `yt-dlp`, `FFmpeg`, `Deno`, `Ollama`) were installed from official `winget` repositories (`task-164`, `11m0s`, exit code `0`) with `winget` hash verification.
2. **MSVC Linker Verified (`TC-0.2` PASS):** `Microsoft.VisualStudio.2022.BuildTools` v`17.14.47` was installed via the official Microsoft manifest (`task-201`, `7m57s`, exit `0`), and `link.exe` is verified at `C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Tools\MSVC\14.44.35207\bin\Hostx64\x64\link.exe`.
3. **Ollama Loopback Enforcement (`TC-0.4` PASS):** `netstat -ano` verified that Ollama (`v0.40.22`) binds strictly to `TCP 127.0.0.1:11434 0.0.0.0:0 LISTENING 11820` (loopback-only, never `0.0.0.0`).
4. **Baseline Threat Model Controls Carried Into Phase 1+:**
   - Loopback IPC (`127.0.0.1:17321`) strictly bound to `127.0.0.1` (never `0.0.0.0`).
   - Path canonicalization (`std::fs::canonicalize`) and root-prefix checks on all Notes and Screenshot writes.
   - Subprocess argument arrays (`std::process::Command::arg(...)`) for `yt-dlp` (no `cmd /C` shell interpolation).
   - Immutable OS process protection allowlist (`csrss.exe`, `wininit.exe`, `services.exe`, `lsass.exe`, `svchost.exe`, `dwm.exe`, `explorer.exe`, `System`) for Focus Mode.
   - Zero external telemetry.

---

## VI. Conclusion & Next Steps (Phase 0 -> Phase 1 Handoff)

**Phase 0 is 100% complete (`TC-0.1`–`TC-0.4` All PASS) and Phase 1 is unblocked.** All core CLI runtimes (`TC-0.1` PASS in `17s` after an `11m0s` `winget` install), Visual Studio 2022 C++ Build Tools (`TC-0.2` PASS in `7m57s` with `link.exe` verified), local uncensored LLM weights (`TC-0.3` PASS with `dolphin-mistral:7b` pulled in `420.33s`), and Ollama loopback binding (`TC-0.4` PASS on `127.0.0.1:11434`, PID `11820`) are verified. The total measured Phase 0 disk footprint is `10,202.79 MB` (~`10.20 GB`) (`6,284.19 MB` base + `3,918.6 MB` `.ollama` weights), plus VS 2022 Build Tools in `Program Files (x86)`, and the business analysis confirms a `BUILD` feasibility verdict.

### Phase 1 Handoff Actions
1. **Begin Phase 1 (Core Sidebar Shell):** Initialize the Tauri v2 + Vite/React/TypeScript workspace, implement the `360 px` edge-docked window, global toggle hotkey, and system tray.
2. **Verify Phase 1 Acceptance Criteria:** Execute `TC-1.1` (`< 1.5 s` cold launch and edge docking) and `TC-1.2` (`< 80 MB` idle RAM in Windows Task Manager).

---

## VII. References

[1] Cold Turkey Software, "Cold Turkey Blocker Pricing," https://getcoldturkey.com/pricing/ `[TODO: add exact access date]`.  
[2] Freedom, "Freedom Pricing & Plans," https://freedom.to/pricing `[TODO: add exact access date]`.  
[3] Raycast, "Raycast Pricing," https://www.raycast.com/pricing `[TODO: add exact access date]`.  
[4] Tauri Apps, "Tauri v2 Documentation & Windows Prerequisites," `[TODO: verify exact URL and access date, e.g., https://v2.tauri.app/start/prerequisites/]`.  
[5] Ollama, "Ollama Local LLM Runtime," `[TODO: verify exact URL and access date, e.g., https://github.com/ollama/ollama]`.  
[6] yt-dlp Contributors, "yt-dlp: A feature-rich command-line audio/video downloader," `[TODO: verify exact URL and access date, e.g., https://github.com/yt-dlp/yt-dlp]`.  
