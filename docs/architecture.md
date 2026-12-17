# System Architecture (`docs/architecture.md`)
**Owner:** `rohan` (Rust Backend Engineer) | **Status:** Draft (Pending Plan Approval)

## 1. Component Overview

```mermaid
flowchart LR
    classDef ui fill:#87CEEB,stroke:#333,stroke-width:2px,color:darkblue
    classDef rust fill:#90EE90,stroke:#333,stroke-width:2px,color:darkgreen
    classDef ext fill:#E6E6FA,stroke:#333,stroke-width:2px,color:darkblue

    subgraph Frontend["Tauri WebView2 UI (src/)"]
        UI["Sidebar Shell & Modules (TS/CSS)"]:::ui
    end

    subgraph Backend["Rust Core (src-tauri/)"]
        WM["Window Dock & Global Hotkeys"]:::rust
        AUD["yt-dlp + Rodio Audio Engine"]:::rust
        FOC["Process Monitor & Screen Snipper"]:::rust
        FS["Markdown Notes FS Manager"]:::rust
        NET["RSS & Stock Quote Fetcher"]:::rust
        IPC["Loopback HTTP Server 127.0.0.1:17321"]:::rust
    end

    subgraph External["Local External Tools"]
        EXT["Chrome/Brave MV3 Extension"]:::ext
        OLL["Ollama Local API :11434"]:::ext
        YTD["yt-dlp.exe Sidecar/CLI"]:::ext
    end

    UI <-->|"Tauri IPC"| Backend
    AUD -->|"spawn"| YTD
    IPC <-->|"HTTP GET/POST"| EXT
    UI -->|"Streaming via Rust"| OLL
```

## 2. Threading & Memory Model
- **Async Runtime:** Tokio handles RSS/stock HTTP polling, Ollama streaming, and `127.0.0.1:17321` IPC without blocking the UI thread.
- **Dedicated Audio Thread:** `rodio` / `symphonia` runs on a dedicated OS thread with bounded ring buffer.
- **Process Monitor Loop:** Polls `sysinfo` / Win32 process list every 2,000 ms only while Focus Mode is active (0% CPU when Focus Mode is off).
