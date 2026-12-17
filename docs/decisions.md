# Architecture Decision Records (`docs/decisions.md`)
**Owner:** `rohan` (with ADR review)

| ADR | Title | Status | Summary |
|---|---|---|---|
| ADR-0001 | Tauri v2 (Rust + WebView2) over Electron / Next.js | Accepted | Cuts idle RAM from ~300 MB to ~40–70 MB using native Windows WebView2 and Rust Win32 bindings. |
| ADR-0002 | `yt-dlp` + Native Audio over Spotify DRM Bypass | Accepted | Streams YouTube/YT Music audio ad-free locally without violating Spotify DRM. |
| ADR-0003 | Chrome/Brave MV3 Extension + Loopback IPC over Hosts File | Accepted | Blocks/allows URLs cleanly without requiring UAC/Administrator privileges. |
| ADR-0004 | Ollama Uncensored Model (`dolphin-llama3:8b` Q4_K_M) | Accepted | Runs locally on 16 GB RAM / Ryzen 7 8840HS / Radeon 780M only when needed; 0 MB when idle. |
