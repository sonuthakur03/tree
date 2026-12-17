# UI/UX Design Specification (`docs/design.md`)

**Owner:** `sora` (UI/UX Designer) | **Status:** Refined Specification (Ready for `rohan` & `kael` IPC/UI alignment)  
**Target Platform:** Windows 10 / Windows 11 (`x86_64`), Tauri v2 WebView2  
**Related Docs:** [requirements.md](file:///e:/codes/Sidebar/docs/requirements.md), [CLAUDE.md](file:///e:/codes/Sidebar/CLAUDE.md)

---

## 1. Aesthetic Direction (Zero AI Slop)

- **Mode:** `Operate` — utility-first desktop instrument; high scanability, low cognitive load, zero decorative clutter.
- **Visual World:** **Matte Charcoal & Slate Instrument** — inspired by Braun/Teenage Engineering hardware panels and quiet terminal tools.
- **Hard Exclusions:**
  - No glassmorphism / backdrop-blur bloat (saves WebView2 GPU compositing RAM).
  - No neon gradients, drop-shadow halos, or generic rounded SaaS cards.
  - No fake `"01 / 02"` section numbers, decorative eyebrow labels, or marketing copy.
  - Every pixel earns its place via `1px` structural hairlines, crisp alignment, and active-voice controls.

---

## 2. Design Tokens

### 2.1 Color Palette (6 Named Hex Tokens)

Strict 6-token palette. No ad-hoc hex values in components.

| Token | Hex | Role | Contrast vs `--bg-rail` / `--bg-surface` |
|---|---|---|---|
| `--bg-rail` | `#111214` | Primary sidebar shell, collapsed pill, header & mini-player | — |
| `--bg-surface` | `#191B1F` | Active panel cards, inputs, code/AI bubbles, hover states | — |
| `--border-hairline` | `#272A30` | `1px` structural dividers, input borders, screen-edge border | — |
| `--text-primary` | `#ECEEF2` | Primary readable text, active tab labels, timer digits | `15.5:1` / `14.2:1` (WCAG AAA) |
| `--text-muted` | `#8B92A0` | Secondary metadata, timestamps, inactive tabs, placeholders | `5.8:1` / `5.3:1` (WCAG AA) |
| `--accent-focus` | `#E5A93C` | Warm amber: Focus active state, active tab indicator, primary CTA, focus ring | `8.9:1` / `8.3:1` (WCAG AAA) |

> **Semantic Mapping Without Extra Hexes:**  
> - **Error / Destructive:** `--accent-focus` border/icon + high-contrast `--text-primary` message inside `--bg-surface` with an explicit `[Retry]` or `[Fix]` action button (avoids noisy red/green RGB clutter).  
> - **Stock Up / Down:** `▲` / `▼` glyphs in `--text-primary` (up) and `--text-muted` (down) paired with `tabular-nums` percentage deltas.

### 2.2 Typography Scale

- **UI Sans:** `'Segoe UI Variable', 'Inter', system-ui, sans-serif`
- **Monospace / Numeric:** `'JetBrains Mono', 'Cascadia Mono', monospace` with `font-variant-numeric: tabular-nums`

| Role | Font Family | Size / Line-Height | Weight | Usage |
|---|---|---|---|---|
| **Timer Hero** | Mono (`tabular-nums`) | `36px` / `1.1` | `600` | Main Pomodoro / stopwatch readout |
| **Module Title** | UI Sans | `14px` / `1.3` | `600` | Panel headers, active note title |
| **Body / UI** | UI Sans | `13px` / `1.45` | `400` / `500` | Notes, AI chat, RSS titles, buttons |
| **Mono Data** | Mono (`tabular-nums`) | `12px` / `1.4` | `500` | Stock quotes, mini-player time, shortcuts |
| **Micro / Meta** | UI Sans | `11px` / `1.3` | `500` | Timestamps, feed source, hotkey hints |

### 2.3 Spacing & Geometry

- **Base Unit:** `4px` (`4`, `8`, `12`, `16`, `24`).
- **Workspace Padding:** `12px` horizontal and vertical.
- **Border Radius:** `4px` for buttons/inputs/pills; `6px` for inner containers; `0px` for outer docked window shell.
- **Dividers:** `1px solid var(--border-hairline)` — never use spacing alone or heavy shadows to separate regions.

---

## 3. Sidebar Ergonomics

### 3.1 Collapsed Pill (`44px`) vs. Expanded (`360px`)

| State | Dimensions | Behavior |
|---|---|---|
| **Expanded** | `360px` wide × `100%` monitor work-area height | Always-on-top frameless window docked to left or right screen edge. Shows Status Bar (`36px`), Nav Bar (`36px`), Scrollable Module Workspace (`flex-1`), and Mini-Player (`44px`). |
| **Collapsed Pill** | `44px` wide × `220px` tall (vertically centered on docked edge) | Slim hardware-style rail pill. Displays: Expand button (`>` or `<` depending on edge), Focus status dot + timer mini-ring/minutes, Play/Pause icon, and Quick-Note/AI icon. Clicking Expand or pressing the global toggle hotkey restores `360px` immediately. |
| **Tray-Hidden** | `0px` (window hidden) | Triggered via `[Hide]` or tray menu; process stays alive in Windows System Tray (`Show/Hide`, `Toggle Focus Mode`, `Quit`). |

### 3.2 Left / Right Screen-Edge Docking

- **Dock Toggle (`[Snap]`):** Clicking `[Snap]` in the top status bar (or pressing `Ctrl+Alt+D` locally) flips the window between the **Left** and **Right** edges of the primary monitor's work area (respecting Windows taskbar bounds).
- **Visual Mirroring:**
  - **Docked Right:** `1px solid var(--border-hairline)` on the **left** edge; `[Hide]` sits on the outer-right corner.
  - **Docked Left:** `1px solid var(--border-hairline)` on the **right** edge; `[Hide]` sits on the outer-left corner.
- **Collapsed Pill Alignment:** The `44px` pill hugs the active docked edge with `4px` inner-corner rounding on the screen-facing side (`border-radius: 6px 0 0 6px` when docked right; `0 6px 6px 0` when docked left).

### 3.3 Keyboard Shortcuts

#### Global Shortcuts (System-Wide via Tauri Global Shortcut)
| Shortcut | Action | Notes |
|---|---|---|
| `Ctrl+Alt+Space` | Toggle Sidebar (Expanded ↔ Collapsed Pill) | Restores from tray if hidden |
| `Ctrl+Shift+S` | Global Select-to-Save | Copies highlighted text in active app and appends to target `.md` note |
| `Ctrl+Alt+F` | Toggle Focus Mode (ON / OFF) | Starts/stops `src-tauri` process monitor & `/focus-state` |
| `Ctrl+Alt+X` | Region Screenshot | Opens snipping overlay; saves `.png` to configured folder |

#### Local Shortcuts (When Sidebar Window Has Focus)
| Shortcut | Action | Scope |
|---|---|---|
| `Ctrl+1` .. `Ctrl+5` | Switch tab (`Notes`, `Music`, `Timer`, `News`, `AI`) | Shell |
| `Ctrl+0` | Open Focus Mode configuration & screenshot drawer | Shell |
| `Ctrl+Alt+D` | Flip screen-edge dock (Left ↔ Right) | Shell |
| `Esc` | Collapse to `44px` pill (or close open modal/overlay first) | Shell |
| `Ctrl+N` | Create new Markdown note | Notes |
| `Space` | Play / Pause audio (Music) or Start / Pause countdown (Timer) | Active module (when not typing in `<input>`/`<textarea>`) |
| `Ctrl+Enter` | Send prompt to local Ollama | AI |

---

## 4. ASCII Wireframes

### 4.1 Collapsed Pill (`44px × 220px`, Docked Right)
```text
+----+
| << |  <- Expand to 360px (Ctrl+Alt+Space)
+----+
| ●  |  <- Focus indicator (#E5A93C when ON, #8B92A0 when OFF)
| 18 |  <- Active timer minutes remaining (tabular-nums)
+----+
| ♪  |  <- Play/Pause mini toggle
+----+
| ✎  |  <- Jump to Notes
| ✦  |  <- Jump to AI
+----+
```

### 4.2 Expanded Shell Frame (`360px` Fixed Width, Full Work-Area Height)
```text
+-----------------------------------+
| [●] Focus: OFF     [Snap] [Hide]  |  <- Status bar (36px); clicking Focus opens Focus drawer
+-----------------------------------+
| Notes | Music | Timer | News | AI |  <- Single-row nav (36px); active tab has 2px #E5A93C underline
+-----------------------------------+
|                                   |
|  [Active Module Workspace]        |  <- Scrollable body, 12px padding
|                                   |
+-----------------------------------+
| ♪ Track Name — Artist   [||] [>>] |  <- Persistent mini-player bar (44px)
+-----------------------------------+
```

### 4.3 Module Views (Inside `360px` Workspace)

#### Notes (`FR-4`)
```text
+-----------------------------------+
| [v] inbox.md          [+ New] [⚙] |  <- Note selector + Vault folder settings
+-----------------------------------+
| # Study Inbox                     |
|                                   |
| > "Zero-copy IPC reduces..."      |  <- Clipped via Ctrl+Shift+S
|   — 14:22, Chrome                 |
|                                   |
| - Review Rust Result<T, AppError> |  <- Plain Markdown editor (auto-saves)
|                                   |
+-----------------------------------+
| Saved locally • 1.2 KB            |  <- Micro status footer (11px)
+-----------------------------------+
```

#### Focus Drawer (`FR-6` — opened via `[●] Focus` header button or `Ctrl+0`)
```text
+-----------------------------------+
| Focus Mode       [ ON / ● ] [←]   |  <- Master toggle + Back to active tab
+-----------------------------------+
| [ Snip Region (Ctrl+Alt+X) ]      |  <- Full-width action button
+-----------------------------------+
| Blocked Apps (2000ms poll)        |
|  • discord.exe               [x]  |
|  • steam.exe                 [x]  |
|  [+ Add executable...]            |
+-----------------------------------+
| Blocked Domains (MV3 Extension)   |
|  • reddit.com                [x]  |
|  • x.com                     [x]  |
|  [+ Add domain...]                |
+-----------------------------------+
| Extension: Connected (127.0.0.1)  |  <- Loopback health indicator
+-----------------------------------+
```

#### Music (`FR-5`)
```text
+-----------------------------------+
| [ Search YT Music or local... ]   |  <- Search bar + [Local File] icon button
+-----------------------------------+
| Now Playing                       |
| +-------------------------------+ |
| | Lofi Beats to Study           | |
| | 01:42 ────●─────────── 03:18  | |  <- tabular-nums time + seek bar
| | [<<]   [  ||  ]   [>>]  Vol ◉ | |
| +-------------------------------+ |
| Queue (3)                         |
|  1. Rain on Glass          02:55  |
|  2. Analog Warmth          04:10  |
|  3. Midnight Terminal      03:40  |
+-----------------------------------+
```

#### Timer (`FR-2`)
```text
+-----------------------------------+
| [Pomodoro] [Custom] [Stopwatch]   |  <- Mode segmented control
+-----------------------------------+
|                                   |
|             24:59                 |  <- 36px Mono tabular-nums
|         WORK SESSION #2           |  <- 11px muted label
|                                   |
|      [ Pause ]     [ Reset ]      |  <- Active-voice controls
|                                   |
+-----------------------------------+
| Presets: [25m] [5m] [15m]         |
| Today: 2 sessions • 50m logged    |  <- SQLite session summary
+-----------------------------------+
```

#### News & Stocks (`FR-3`)
```text
+-----------------------------------+
| Tickers               [↻] [+ Sym] |
|  AAPL  228.40  ▲ +1.12%           |  <- Mono tabular-nums
|  NVDA  138.15  ▼ -0.45%           |
+-----------------------------------+
| Feeds                 [↻] [+ RSS] |
|  Rust Blog • 2h ago               |
|  Announcing Rust 1.84.0           |
| --------------------------------- |
|  Lobsters • 4h ago                |
|  Building low-RAM Tauri apps      |
+-----------------------------------+
```

#### AI (`FR-7` — Local Ollama)
```text
+-----------------------------------+
| Model: [dolphin-llama3:8b v] [Clr]|  <- Model selector + Clear chat
+-----------------------------------+
| You:                              |
| Summarize my last 3 clips.        |
| --------------------------------- |
| Ollama:                           |
| 1. Zero-copy IPC avoids...        |  <- Streams incrementally via `ai-token`
| ▊                                 |
+-----------------------------------+
| [ Ask local AI...      ] [ Send ] |  <- Ctrl+Enter to submit
+-----------------------------------+
```

---

## 5. Accessibility

- **Keyboard Focus Rings:** Visible only on keyboard navigation (`:focus-visible`). Style: `2px solid #E5A93C` with `2px` outline offset. Never suppress focus outlines without replacement.
- **Contrast Ratios:** All primary text (`#ECEEF2` on `#111214` / `#191B1F`) exceeds **14:1 (WCAG AAA)**. Muted metadata (`#8B92A0`) exceeds **5.3:1 (WCAG AA)**. Amber accent (`#E5A93C`) exceeds **8.3:1 (WCAG AAA)**.
- **Reduced Motion:** Respect `@media (prefers-reduced-motion: reduce)`. Disable width transitions between `44px` and `360px`, disable tab underline slides, and render static Focus indicator dots instead of pulse animations.
- **ARIA & Screen Reader Semantics:**
  - Navigation bar uses `role="tablist"` with `role="tab"` and `aria-selected="true|false"`.
  - Collapsed pill buttons require explicit `aria-label` (e.g., `"Expand sidebar"`, `"Toggle Focus Mode"`).
  - Timer completion, network/Ollama errors, and AI streaming state use `aria-live="polite"` regions.
  - Minimum interactive hit target: `32px × 32px` (header/mini-player buttons) and `36px` height for nav tabs.

---

## 6. Module State Matrix (Empty, Loading, Error, Focus-Locked)

Every module must implement all four states explicitly without blocking tab switching.

| Module | Empty State | Loading State | Error State | Focus-Locked State (Focus Mode ON) |
|---|---|---|---|---|
| **Notes** | *"No notes yet. Click + New or highlight text in any app and press Ctrl+Shift+S to clip it here."* | Inline spinner beside note selector (`Loading vault...`); editor remains responsive. | *"Vault folder not found or path rejected. [Choose Vault Folder]"* | **Unlocked (Productivity):** Full read/write + `Ctrl+Shift+S` clipping remain active. |
| **Focus** | *"No blocked apps or domains added. Add an executable (e.g., discord.exe) or domain (e.g., reddit.com) below."* | *"Checking loopback server & extension..."* inline in footer. | *"Extension unreachable on 127.0.0.1:17321. [Retry] or check Chrome/Brave extension."* | **Active Indicator:** Shows live session timer, count of blocked attempts, and `[Snip Region]` button; removing items from blocklist requires `[Unlock Focus]` confirmation. |
| **Music** | *"Queue is empty. Search YouTube Music above or load a local .mp3/.flac/.wav file."* | Inline `1px` progress bar under search input (`Searching via yt-dlp...`); mini-player stays active. | *"yt-dlp failed or audio device unavailable. [Retry] or [Open Local File]"* | **Play-Only / Safe:** Active queue and local playback continue; YouTube search input is disabled with *"Search paused during Focus Mode. Local files & queue remain available."* |
| **Timer** | *(Never empty — defaults to `25:00` Pomodoro ready state.)* | *"Loading session history..."* in bottom summary line only. | *"Could not save session to SQLite. [Retry]"* (countdown continues uninterrupted). | **Synced:** Timer runs normally; starting a Pomodoro can optionally auto-enable Focus Mode if user toggled *"Link Pomodoro to Focus"*. |
| **News** | *"No RSS feeds or tickers added. Click + RSS or + Sym to add your first source."* | Inline `↻` spin in section header; cached SQLite items remain readable below. | *"Offline or feed unreachable. Showing cached items from [timestamp]. [Retry]"* | **Focus-Locked:** Feed list is replaced by a calm single-line lock banner: *"News & tickers hidden during Focus Mode to prevent context switching. [Pause Focus]"* |
| **AI** | *"Local Ollama ready (0 MB until first prompt). Ask a question or press Ctrl+Enter."* | Streaming cursor `▊` + *"Generating..."* with `[Stop]` button replacing `[Send]`. | *"Ollama is not running on 127.0.0.1:11434. Start Ollama, then click [Retry]."* | **Unlocked (Study Aid):** Full chat remains available; quick-action chip *"Explain my last clipped note"* is surfaced above input. |

---

## 7. Sprint 2 UI/UX Refinement

Addresses live user feedback on window footprint, collapsed-pill ergonomics, and low-RAM AI routing. Supersedes the full-height (`100vh`) shell and multi-button pill layout from Sections 3–4 while preserving the 6-token palette, typography scale, and zero-slop rules.

### 7.1 Shorter, Centered & Draggable Geometry

- **Expanded Window Dimensions:** `360px` wide × `600px` tall default (replaces `100%` monitor work-area height), vertically centered on the primary monitor's work area (`y = (workAreaHeight - 600) / 2`) and docked `12px` inset from the active screen edge (`right` default, or `left`).
- **Outer Shell Rounding & Border:** `6px` border-radius on the floating compact shell with a crisp `1px solid var(--border-hairline)` perimeter (replaces `0px` full-height edge-only border).
- **Free-Drag Header (`data-tauri-drag-region`):**
  - The `36px` top status bar carries `data-tauri-drag-region` on its background container so the user can drag Tree anywhere on screen.
  - Interactive controls inside the status bar (`[●] Focus`, `[Snap]`, `[Hide]`) must opt out of dragging (`data-tauri-drag-region="false"` / `pointer-events: auto`) so clicks never trigger window drag.
  - Cursor feedback: `grab` on the draggable header surface, `grabbing` while dragging, `pointer` on buttons.
- **Snap Left / Right Preservation:** `[Snap]` (and `Ctrl+Alt+D`) continues to snap Tree cleanly to the Left or Right work-area edge (vertically centered at `600px` height), even after the user has dragged it to a custom position.

```text
+-----------------------------------+  <- 360px × 600px floating compact shell
| [●] Focus: OFF  ::  [Snap] [Hide] |  <- 36px draggable header (data-tauri-drag-region)
+-----------------------------------+
| Notes | Music | Timer | News | AI |  <- 36px nav bar
+-----------------------------------+
|                                   |
|  [Active Module Workspace]        |  <- flex-1 scrollable body (484px)
|                                   |
+-----------------------------------+
| ♪ Track Name — Artist   [||] [>>] |  <- 44px mini-player bar
+-----------------------------------+
```

### 7.2 Click-Anywhere-to-Unhide Pill (`44px × 180px`)

- **Dimensions & Position:** Slim `44px` wide × `180px` tall pill, vertically centered on the active docked edge (`border-radius: 6px 0 0 6px` when docked right; `0 6px 6px 0` when docked left).
- **Single Full-Surface Interactive Target:**
  - The entire `44px × 180px` pill surface is a single `<button>` (or `role="button"` with `tabindex="0"`) with `aria-label="Expand Tree sidebar"`.
  - Clicking **anywhere** on the pill — or pressing `Enter`/`Space` when focused, or `Ctrl+Alt+Space` globally — immediately expands Tree to `360px × 600px`.
  - Remove nested per-icon click targets from the collapsed state to eliminate misclicks on a `44px` rail.
- **Visual Readout (Read-Only Inside Button):**
  - Top chevron (`<<` when docked right, `>>` when docked left)
  - Focus status dot (`#E5A93C` ON / `#8B92A0` OFF) + active timer minutes (`tabular-nums`)
  - Compact `TREE` vertical/micro label or active audio indicator dot
- **Hover / Focus:** Surface shifts from `--bg-rail` (`#111214`) to `--bg-surface` (`#191B1F`) on hover; `2px solid var(--accent-focus)` inset ring on `:focus-visible`.

```text
+----+
| << |  <- Single full-surface button (44px × 180px)
|    |     role="button" aria-label="Expand Tree sidebar"
| ●  |  <- Focus status dot (#E5A93C / #8B92A0)
| 18 |  <- Timer minutes (read-only)
|    |
| ♪  |  <- Playback active indicator (read-only)
+----+
```

### 7.3 Hybrid AI Selector (AI Tab Header)

- **Placement:** Compact 2-option segmented toggle pinned in the AI tab header (`36px` row), paired with `[Clr]` (Clear chat).
- **Options:**
  1. `Gemini (Free API)` — Cloud-routed via free-tier Gemini API key stored locally; `0 MB` local model RAM.
  2. `Local Ollama (Low-RAM 3B)` — Offline loopback (`127.0.0.1:11434`) targeting a `3B` quantized model (e.g., `llama3.2:3b` / `qwen2.5:3b`) for low-RAM laptops.
- **Interaction & Accessibility:**
  - Uses `role="radiogroup"` with two `role="radio"` buttons (`aria-checked="true|false"`).
  - Active option uses `--bg-surface` fill with a `1px solid var(--accent-focus)` border and `--text-primary` label; inactive option uses transparent fill and `--text-muted` text.
  - Switching providers preserves the visible chat transcript and updates the input placeholder (`"Ask Gemini (Free API)..."` vs `"Ask Local Ollama (3B)..."`) and error/empty-state copy accordingly.

```text
+-----------------------------------+
| [Gemini (Free API)|Ollama 3B] [Clr]|  <- Hybrid AI segmented toggle + Clear
+-----------------------------------+
| You:                              |
| Summarize my last 3 clips.        |
| --------------------------------- |
| Gemini:                           |
| 1. Zero-copy IPC avoids...        |  <- Streams via active provider
| ▊                                 |
+-----------------------------------+
| [ Ask Gemini (Free API)... ] [Send]|
+-----------------------------------+
```
