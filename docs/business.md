# Business & Feasibility Analysis (`docs/business.md`)

**Owner:** `dev` (Business Analyst) | **Status:** Updated (Go/No-Go Review)  
**Scope Reference:** [CLAUDE.md](../CLAUDE.md), [docs/requirements.md](requirements.md)

---

## 1. Problem & Target User

Solo students and Windows power users need a distraction-free workspace combining study timers, permanent local Markdown notes, ad-free study music, app/URL focus blocking, region screenshots, and private AI—without paying recurring SaaS subscriptions or sacrificing 1–2 GB of RAM to Electron apps and browser tabs.

---

## 2. Unit Economics (Local-Only vs. Monetized)

Because Tree executes **100% locally** (Tauri v2 + Rust + SQLite + local Markdown + `yt-dlp` + local Ollama), it incurs **zero per-user cloud infrastructure cost**.

### A. Cost Per Active User (COGS)
| Cost Component | Local-Only Free App | Commercialized (One-Time Pro / Freemium) | Notes |
|---|---|---|---|
| **Cloud DB / Sync / Telemetry** | \$0.00 / user / mo | \$0.00 / user / mo | Prohibited by `NFR-3` (100% local). |
| **AI Inference (Ollama)** | \$0.00 / user / mo | \$0.00 / user / mo | Runs on user's own hardware (`127.0.0.1:11434`). |
| **Audio / Feed Bandwidth** | \$0.00 / user / mo | \$0.00 / user / mo | Direct client-side fetch (`yt-dlp`, RSS, public quotes). |
| **Distribution (GitHub Releases)** | \$0.00 | \$0.00 | Static installer hosting. |
| **Payment Processing** *(if paid)* | N/A | ~2.9% + \$0.30 (Stripe) or ~5% + \$0.50 (MoR) *(estimate)* | Only incurred on paid conversions. |
| **Windows Code Signing** *(fixed)* | \$0 (self-use / SmartScreen prompt) | ~\$120–\$400 / yr *(guess: e.g. Azure Trusted Signing / OV cert)* | Required to avoid Windows SmartScreen warnings for public distribution. |
| **Support & `yt-dlp` Maintenance** | Developer time only | *Guess:* ~5–15 min / 100 MAU / mo | Driven by YouTube/MV3/WebView2 updates. |

### B. Realistic Monetization Options
1. **Personal / Open-Source Free (\$0 — Current Scope):**
   - **Unit Economics:** \$0 CAC, \$0 LTV, \$0 marginal COGS. Value is **personal cost avoidance** (avoiding fragmented SaaS subscriptions) and portfolio/academic utility.
2. **Freemium + One-Time Pro License (e.g., \$19–\$29 one-time, ~20% student discount — *hypothetical guess*):**
   - **Free Tier:** Sidebar shell, Pomodoro/stopwatch, local Markdown notes, RSS/stock ticker, basic Focus Mode.
   - **One-Time Pro:** Strict Focus Mode locking, global select-to-save hotkey, region screenshot, custom workspace profiles.
   - **Why One-Time > Subscription:** With \$0/mo marginal AI or server cost, a one-time license yields ~90–95% gross margin after payment fees *(estimate)* and matches student aversion to subscriptions. Charging \$8–\$10/mo without cloud sync or hosted AI is unlikely to convert against established cloud tools.

---

## 3. Competitor Pricing Teardown (3 Real Pricing Pages)

| Competitor | Pricing Tiers (Verified) | What Paid Tiers Unlock | Takeaway for Tree |
|---|---|---|---|
| **Cold Turkey Blocker**<br>([getcoldturkey.com/pricing](https://getcoldturkey.com/pricing/)) | **Free:** \$0 (website blocks, exceptions, timed blocks, stats, 7-day Pro trial)<br>**Blocker Pro:** **\$45 USD one-time** (lifetime updates, all personal Windows/macOS devices; 20% student discount; 30-day refund) | App blocking, scheduled blocks, application passwords, strict locking features, allowances | **Validates one-time pricing** for strict local Windows focus tools. Tree cannot charge \$45 for blocking alone, but a bundled \$19–\$29 one-time tier is plausible if strict locking is rock-solid. |
| **Freedom**<br>([freedom.to/pricing](https://freedom.to/pricing)) | **Free:** \$0 (unlimited devices, custom blocklists, manual sessions capped at 2 hrs)<br>**Monthly:** **\$8.99/mo**<br>**Yearly:** **\$39.99/yr** (\$3.33/mo, 7-day trial)<br>**Forever:** **\$199** (frequently discounted to **\$99.50**)<br>**Teams:** \$99–\$999/mo | Unlimited session length, recurring schedules, Locked Mode, ambient focus sounds, cross-device sync (Windows/Mac/iOS/Android) | Freedom justifies recurring fees and a \$199 lifetime price via **cross-device mobile+desktop sync**. Tree is Windows-only and local-only, so it should **not** attempt subscription pricing. |
| **Raycast**<br>([raycast.com/pricing](https://www.raycast.com/pricing)) | **Free:** \$0 (core launcher, window mgmt, extensions, snippets, clipboard)<br>**Pro:** **\$10/mo** (\$8/mo billed annually = \$96/yr)<br>**Pro+:** **\$20/mo** (\$16/mo annual = \$192/yr)<br>**Pro Max:** **\$50/mo** (\$40/mo annual = \$480/yr)<br>**Team:** \$12/user/mo annual | Cloud Sync, unlimited clipboard history, custom themes, and **500–7,500 monthly cloud AI credits** (plus BYOK/MCP on Pro+) | Raycast's core productivity shell is free; paid tiers monetize **cloud AI compute and sync**. Tree's Ollama integration shifts AI compute to the user's laptop (\$0 vendor COGS), removing the justification for a monthly AI fee. |

---

## 4. Best / Expected / Worst Cases

> **Note:** All adoption, conversion, and cost-avoidance figures below are **guesses** for planning only—never guaranteed or promised earnings.

| Scenario | Technical & Hardware Fit (16 GB Ryzen 7 8840HS) | Value / Commercial Outcome *(Guesses)* |
|---|---|---|
| **Best Case** | Idle sidebar stays ~45 MB RAM, `< 1.5 s` cold start; `dolphin-llama3:8b` Q4_K_M (~4.5 GB) unloads cleanly after 5 min idle. | Replaces multiple fragmented apps for the solo student. If ever commercialized at \$25 one-time *(guess)*, only ~5–15 sales/year would cover ~\$120/yr code-signing fixed costs due to \$0/user marginal COGS. |
| **Expected Case** | Sidebar runs ~60–75 MB RAM with `rodio` music + RSS/ticker active; occasional `yt-dlp` updates needed. | Strong daily-driver utility for the author and niche Windows power users. If offered as freemium, *guess* ~1%–3% free-to-paid conversion (typical for indie desktop utilities), meaning modest side-income at best rather than a standalone business. |
| **Worst Case** | Heavy browser tabs + `8B` Ollama model push total RAM to 13–14 GB (mitigated by `3B` fallback `dolphin-2.9-llama3-3b` / `qwen2.5:3b`). | Public users bounce off Windows SmartScreen warnings (if unsigned), `yt-dlp` breaks frequently on YouTube changes, or users prefer free Edge/Arc sidebars + Obsidian + uBlock Origin. Commercial revenue = \$0. |

---

## 5. User Validation Script (3 Questions)

Ask 5–10 target users (students / Windows power users) before investing in any monetization or public packaging:

1. **Current Workflow & Pain:** *"Walk me through the last time you sat down to study or deep-work on Windows—which apps or tabs did you open for music, notes, timers, and blocking distractions, and what annoyed you most about that setup?"*
2. **Existing Spend & Friction:** *"Have you ever paid for (or stopped using) a focus blocker, note app, or AI tool in the last 6 months? What made you pay—or what made you quit?"*
3. **Switching & Value Test:** *"If a single lightweight Windows sidebar (~60 MB RAM, 100% offline/local, no account required) handled your timer, local Markdown notes, ad-free study audio, and app/site blocking, which single feature would you actually use every day—and would you pay a one-time \$20–\$25 fee for strict lock + quick-capture, or only use it if it's free?"*

---

## 6. Verdict

**Verdict: `BUILD`**

- **Build as scoped** in [docs/requirements.md](requirements.md): a local-only, \$0-COGS Windows desktop sidebar for the solo student/power-user workflow. The unit economics are uniquely forgiving because every expensive component (AI inference, storage, audio streaming) runs on the user's hardware at **\$0 marginal cost**.
- **Monetization Guardrail:** Keep v1 **free / personal-use** (do not spend money on code-signing certs, payment processors, or billing UI yet). Only consider adding a **\$19–\$29 one-time Pro tier** (Cold Turkey model) *after* v1 ships and the 3-question validation script confirms demand for strict Focus Mode locking and global capture.
