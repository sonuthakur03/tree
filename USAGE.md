# Tree — User & Setup Guide (`USAGE.md`)

**Tree** is a 100% local, low-RAM Windows desktop sidebar built with **Tauri v2 + Rust**. Once built, it runs directly on your laptop as a standalone `.exe` with no Node.js or dev server required.

---

## 1. Running the Standalone `.exe`
After building (`npm run tauri build`), you can run **Tree** in either of two ways:
- **Portable Executable:** Double-click `src-tauri\target\release\tree-sidebar.exe` (you can pin it to your Taskbar or copy a shortcut to your Desktop).
- **Windows Installer (NSIS):** Run `src-tauri\target\release\bundle\nsis\Tree_0.1.0_x64-setup.exe` to install **Tree** into your Start Menu.

> **Prerequisite Runtimes (Already Installed on Your Laptop):**
> - **Ad-Free Music:** Requires `yt-dlp` and `ffmpeg` on `PATH` (installed in Phase 0).
> - **Local AI:** Requires `Ollama` running locally (`127.0.0.1:11434`) with `dolphin-mistral:7b` pulled (installed in Phase 0).

---

## 2. Keyboard Shortcuts & Window Controls
| Shortcut / Button | Action |
|---|---|
| `Ctrl + Alt + Space` | Global Show / Hide **Tree** window |
| `Ctrl + Alt + D` *(or `Snap L/R`)* | Dock sidebar to Left or Right screen edge |
| `Hide` button | Collapse sidebar to a compact `44px` edge pill |
| `Ctrl + 1` .. `Ctrl + 5` | Switch between **Notes**, **Music**, **Timer**, **News**, and **AI** |
| `Ctrl + Shift + S` | Global **Select-to-Save**: saves current clipboard text into `inbox.md` |
| System Tray Icon | Right-click to *Show / Hide Tree*, *Expand Sidebar*, or *Quit Tree* |

---

## 3. Feature Walkthrough

### Notes (Permanent Local Markdown)
1. By default, notes are saved as `.md` files in `Documents\TreeNotes`. You can change this folder anytime using **Set Dir**.
2. Create a new note, edit Markdown directly, and click **Save Note**.
3. **Select-to-Save:** Highlight text in any app (Chrome, Brave, PDF, VS Code), press `Ctrl + C`, then press `Ctrl + Shift + S`. Tree appends the clipped text with a timestamp to `inbox.md` automatically.

### Music (Ad-Free `yt-dlp` + Local Audio)
1. Open the **Music** tab (`Ctrl + 2`), type a song or artist, and press **Search**.
2. Click **Play** (extracts audio stream via `yt-dlp` and plays natively with `rodio` — zero ads) or **+Q** to add to your queue.
3. You can also paste any local `.mp3`, `.flac`, `.wav`, or `.ogg` file path and click **Play File**.
4. Use the persistent bottom bar to **Play/Pause** or skip **Next** from any tab.

### Timer (Pomodoro, Custom & Stopwatch)
1. Open **Timer** (`Ctrl + 3`).
2. Choose **25m** (Work), **5m** (Short Break), **15m** (Long Break), **Count Up**, or enter custom minutes.
3. When a countdown hits `00:00`, Tree sends a native Windows notification and logs the completed session in local SQLite (`tree.db`).

### News & Stocks
1. Open **News** (`Ctrl + 4`) and click **Load defaults** (or add your own RSS/Atom URLs and stock symbols like `NVDA`, `AAPL`, `BTC-USD`).
2. Click **Refresh** anytime. Cached headlines and last-known quotes remain visible offline.

### Focus Mode (App Blocker + Chrome/Brave URL Blocker + Screenshots)
1. **Install the Chrome/Brave Extension (One-Time Setup):**
   - Open `chrome://extensions` (or `brave://extensions`).
   - Enable **Developer mode** (top-right toggle).
   - Click **Load unpacked** and select `e:\codes\Sidebar\extension`.
2. **Start Focus Mode:**
   - Click **Focus: OFF** in the top bar of Tree.
   - Add distracting domains (e.g., `youtube.com`, `reddit.com`) and/or desktop `.exe` names (e.g., `discord.exe`), set duration in minutes, and click **Start Focus Mode**.
   - Critical Windows system processes (`explorer.exe`, `svchost.exe`, etc.) are permanently protected and can never be blocked.
3. **Screenshot Capture:**
   - Set your desired screenshot folder (default: `Pictures\TreeSnaps`) and click **Capture Screenshot PNG** to save a timestamped PNG.

### Local Uncensored AI (Ollama)
1. Ensure Ollama is running (`ollama serve` or the Ollama tray app).
2. Open the **AI** tab (`Ctrl + 5`), select `dolphin-mistral:7b`, and chat privately on `127.0.0.1:11434`.
3. Click **Save to Note** on any AI reply to append it directly to your local Notes vault.
