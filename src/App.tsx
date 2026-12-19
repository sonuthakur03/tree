import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import treeLogo from "./assets/tree-logo.png";
import { AiPanel } from "./components/AiPanel";
import { BentoHome } from "./components/BentoHome";
import { FocusPanel } from "./components/FocusPanel";
import { MusicPanel } from "./components/MusicPanel";
import { NewsPanel } from "./components/NewsPanel";
import { NotesPanel } from "./components/NotesPanel";
import { TimerPanel } from "./components/TimerPanel";
import {
  currentHm,
  loadAlarms,
  playBellChime,
  saveAlarms,
  todayDateKey,
  type AlarmItem,
} from "./utils/chime";
import type { AppSettings, DockEdge, FocusState, PlaybackState, WindowState } from "./types/ipc";

type TabId = "home" | "timer" | "music" | "notes" | "news" | "ai" | "focus";

const BUBBLES: { id: TabId; label: string; lightBg: string; darkBg: string }[] = [
  {
    id: "home",
    label: "Home",
    lightBg: "bg-gradient-to-b from-[#EDF7F1] to-[#CFEAD9]",
    darkBg: "bg-gradient-to-b from-[#1F3A2F] to-[#162921]",
  },
  {
    id: "timer",
    label: "Timer",
    lightBg: "bg-gradient-to-b from-[#FFF1E8] to-[#FBD5BE]",
    darkBg: "bg-gradient-to-b from-[#432B24] to-[#2F1E19]",
  },
  {
    id: "music",
    label: "Music",
    lightBg: "bg-gradient-to-b from-[#E7FAF0] to-[#BCEFD4]",
    darkBg: "bg-gradient-to-b from-[#1C3C2D] to-[#142A20]",
  },
  {
    id: "notes",
    label: "Notes",
    lightBg: "bg-gradient-to-b from-[#F4EEFF] to-[#DECFFD]",
    darkBg: "bg-gradient-to-b from-[#2F2747] to-[#221C34]",
  },
  {
    id: "news",
    label: "News",
    lightBg: "bg-gradient-to-b from-[#FFF9E6] to-[#FCE59E]",
    darkBg: "bg-gradient-to-b from-[#3C331A] to-[#2B2412]",
  },
  {
    id: "ai",
    label: "AI",
    lightBg: "bg-gradient-to-b from-[#EAF6FF] to-[#C5E5FC]",
    darkBg: "bg-gradient-to-b from-[#1B3549] to-[#132534]",
  },
];

function BubbleIcon({ id }: { id: TabId }) {
  const cls = "h-4 w-4 stroke-current";
  switch (id) {
    case "home":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="3" width="7.5" height="7.5" rx="2" />
          <rect x="13.5" y="3" width="7.5" height="5" rx="2" />
          <rect x="13.5" y="10.5" width="7.5" height="10.5" rx="2" />
          <rect x="3" y="13.5" width="7.5" height="7.5" rx="2" />
        </svg>
      );
    case "timer":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="13" r="8" />
          <path d="M12 9v4l2.5 2M9.5 2.5h5" />
        </svg>
      );
    case "music":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 18V5l11-2v13" />
          <circle cx="6" cy="18" r="3" />
          <circle cx="17" cy="16" r="3" />
        </svg>
      );
    case "notes":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 4h10l4 4v12a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 20V5.5A1.5 1.5 0 0 1 5 4z" />
          <path d="M8 12h8M8 16h5" />
        </svg>
      );
    case "news":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9" />
          <path d="M3.5 9h17M3.5 15h17M12 3a13 14 0 0 0 0 18" />
        </svg>
      );
    default:
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3l2 5.5L19.5 10.5 14 12.5 12 18l-2-5.5-5.5-2 5.5-2z" />
        </svg>
      );
  }
}

export function App() {
  const [winState, setWinState] = useState<WindowState>({
    edge: "right",
    collapsed: false,
    widthPx: 440,
    alwaysOnTop: true,
    yPx: null,
  });
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [focusState, setFocusState] = useState<FocusState>({
    active: false,
    mode: "blocklist",
    apps: [],
    domains: [],
    endsAtUnix: null,
  });
  const [playback, setPlayback] = useState<PlaybackState>({
    status: "stopped",
    currentTrack: null,
    positionSecs: 0,
    durationSecs: null,
    volume: 0.8,
    shuffle: false,
    queue: [],
  });
  const [activeTab, setActiveTab] = useState<TabId>("home");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [ringingAlarm, setRingingAlarm] = useState<AlarmItem | null>(null);
  const [exiting, setExiting] = useState(false);
  const dragOriginRef = useRef<{ x: number; y: number } | null>(null);
  const flushNoteRef = useRef<(() => Promise<void>) | null>(null);
  const registerFlush = useCallback((fn: (() => Promise<void>) | null) => {
    flushNoteRef.current = fn;
  }, []);

  useEffect(() => {
    invoke<WindowState>("window_get_state").then(setWinState).catch(() => {});
    invoke<FocusState>("focus_get_state").then(setFocusState).catch(() => {});
    invoke<PlaybackState>("music_get_state").then(setPlayback).catch(() => {});
    invoke<AppSettings>("settings_get")
      .then((s) => {
        if (s.themeMode === "dark" || s.themeMode === "light") {
          setTheme(s.themeMode);
        }
      })
      .catch(() => {});

    const unWin = listen<WindowState>("window-state-changed", (ev) => setWinState(ev.payload));
    const unFoc = listen<FocusState>("focus-state-changed", (ev) => setFocusState(ev.payload));
    const unMus = listen<PlaybackState>("music-state", (ev) => setPlayback(ev.payload));
    const unTimDone = listen("timer-completed", () => {
      playBellChime();
    });

    const alarmTimer = setInterval(() => {
      const now = new Date();
      const hm = currentHm(now);
      const today = todayDateKey(now);
      const alarms = loadAlarms();
      let changed = false;
      const nextAlarms = alarms.map((a) => {
        if (a.enabled && a.time === hm && a.lastTriggeredDate !== today) {
          changed = true;
          playBellChime();
          setRingingAlarm(a);
          return { ...a, lastTriggeredDate: today };
        }
        return a;
      });
      if (changed) {
        saveAlarms(nextAlarms);
      }
    }, 1000);

    return () => {
      clearInterval(alarmTimer);
      unWin.then((f) => f());
      unFoc.then((f) => f());
      unMus.then((f) => f());
      unTimDone.then((f) => f());
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  async function toggleTheme() {
    const next = theme === "light" ? "dark" : "light";
    setTheme(next);
    await invoke("settings_update", { patch: { themeMode: next } }).catch(() => {});
  }

  async function updateDock(edge: DockEdge, collapsed: boolean) {
    try {
      setErrorMsg(null);
      const next = await invoke<WindowState>("toggle_sidebar_dock", { edge, collapsed });
      setWinState(next);
    } catch (err) {
      setErrorMsg(String(err));
    }
  }

  async function handleSafeExit() {
    if (exiting) return;
    setExiting(true);
    try {
      if (flushNoteRef.current) {
        await flushNoteRef.current();
      }
      await invoke("app_quit");
    } catch (err) {
      setErrorMsg(String(err));
      setExiting(false);
    }
  }

  async function handlePillPointerDown(e: React.PointerEvent) {
    if (e.button !== 0) return;
    dragOriginRef.current = { x: e.clientX, y: e.clientY };
  }

  async function handlePillPointerMove(e: React.PointerEvent) {
    const start = dragOriginRef.current;
    if (!start) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) >= 5) {
      dragOriginRef.current = null;
      try {
        await getCurrentWindow().startDragging();
        const snapped = await invoke<WindowState>("window_snap_nearest_edge");
        setWinState(snapped);
      } catch {
        // ignore cancelled drag
      }
    }
  }

  function handlePillPointerUp() {
    if (dragOriginRef.current) {
      dragOriginRef.current = null;
      void updateDock(winState.edge, false);
    }
  }

  async function handleHeaderPointerDown(e: React.PointerEvent) {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("[data-no-drag='true']")) return;
    try {
      await getCurrentWindow().startDragging();
      const snapped = await invoke<WindowState>("window_snap_nearest_edge");
      setWinState(snapped);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.ctrlKey && e.altKey && e.key.toLowerCase() === "d") {
        e.preventDefault();
        const nextEdge: DockEdge = winState.edge === "right" ? "left" : "right";
        void updateDock(nextEdge, winState.collapsed);
      } else if (e.ctrlKey && !e.altKey && !e.shiftKey) {
        const idx = Number(e.key) - 1;
        if (idx >= 0 && idx < BUBBLES.length) {
          e.preventDefault();
          setActiveTab(BUBBLES[idx].id);
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [winState.edge, winState.collapsed]);

  if (winState.collapsed) {
    const isRight = winState.edge === "right";
    return (
      <div
        role="button"
        tabIndex={0}
        onPointerDown={(e) => void handlePillPointerDown(e)}
        onPointerMove={(e) => void handlePillPointerMove(e)}
        onPointerUp={handlePillPointerUp}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && void updateDock(winState.edge, false)}
        title="Click to open Tree • Drag to move along edge"
        aria-label="Open Tree sidebar or drag along screen edge"
        className={`flex h-full w-full cursor-grab items-center justify-center border border-[var(--border-warm)] bg-[var(--bg-shell)] shadow-md active:cursor-grabbing ${
          isRight ? "rounded-l-full border-r-0 pl-1" : "rounded-r-full border-l-0 pr-1"
        }`}
      >
        <img
          src={treeLogo}
          alt="Tree"
          draggable={false}
          className="h-9 w-9 rounded-full object-cover shadow-sm"
        />
      </div>
    );
  }

  const isRight = winState.edge === "right";
  const todayStr = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <div
      className={`tree-canvas-bg relative flex h-full w-full flex-col overflow-hidden border border-[var(--border-warm)] text-[var(--text-main)] shadow-xl transition-colors duration-200 ${
        isRight ? "rounded-l-[28px] border-r-0" : "rounded-r-[28px] border-l-0"
      }`}
    >
      {/* Layered Botanical Wallpaper & Moving Ambient Shapes (Light & Dark) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {/* Bottom-right layered organic botanical waves + sprouting leaf silhouette */}
        <svg
          className="absolute right-0 bottom-0 h-64 w-72 opacity-50 dark:opacity-35"
          viewBox="0 0 288 256"
          fill="none"
        >
          <path
            d="M40 256C58 190 120 156 184 148C226 142 260 118 288 76V256H40Z"
            fill="var(--bg-mint)"
          />
          <path
            d="M118 256C136 210 184 188 232 182C258 179 274 166 288 148V256H118Z"
            fill="var(--accent-primary)"
            fillOpacity="0.16"
          />
          {/* Stylized botanical branch */}
          <g className="shape-drift-2" style={{ transformOrigin: "235px 245px" }}>
            <path
              d="M236 250C226 206 206 168 174 128"
              stroke="var(--accent-primary)"
              strokeWidth="3"
              strokeLinecap="round"
              strokeOpacity="0.5"
            />
            <path
              d="M214 196C188 194 176 178 182 162C200 166 212 178 214 196Z"
              fill="var(--accent-primary)"
              fillOpacity="0.32"
            />
            <path
              d="M216 196C240 184 252 166 244 150C228 158 218 174 216 196Z"
              fill="var(--accent-primary)"
              fillOpacity="0.28"
            />
            <path
              d="M194 158C168 154 158 138 164 122C182 128 192 140 194 158Z"
              fill="var(--accent-primary)"
              fillOpacity="0.36"
            />
            <path
              d="M195 156C216 144 226 126 218 110C202 120 194 136 195 156Z"
              fill="var(--accent-primary)"
              fillOpacity="0.26"
            />
            <circle cx="170" cy="120" r="6" fill="var(--accent-warm)" fillOpacity="0.48" />
          </g>
        </svg>

        {/* Bottom-left abstract pastel arch & floating shapes */}
        <svg
          className="shape-drift-1 absolute -bottom-6 -left-6 h-48 w-52 opacity-55 dark:opacity-35"
          viewBox="0 0 210 192"
          fill="none"
        >
          <path
            d="M0 192V84C36 74 78 88 102 122C122 150 148 164 194 192H0Z"
            fill="var(--bg-lavender)"
          />
          <rect
            x="28"
            y="38"
            width="42"
            height="42"
            rx="14"
            transform="rotate(-14 28 38)"
            stroke="var(--accent-warm)"
            strokeWidth="2.5"
            strokeOpacity="0.55"
          />
          <circle cx="114" cy="76" r="18" fill="var(--bg-butter)" stroke="var(--accent-warm)" strokeWidth="1.5" strokeOpacity="0.45" />
          <circle cx="72" cy="112" r="7" fill="var(--accent-warm)" fillOpacity="0.4" />
        </svg>

        {/* Mid-right spinning dotted halo + sun shape (well below nav bar) */}
        <svg
          className="shape-drift-3 absolute top-44 -right-5 h-28 w-28 opacity-40 dark:opacity-30"
          viewBox="0 0 112 112"
          fill="none"
        >
          <circle
            cx="56"
            cy="56"
            r="42"
            stroke="var(--accent-primary)"
            strokeWidth="2.5"
            strokeDasharray="7 8"
          />
          <circle cx="56" cy="56" r="22" fill="var(--bg-butter)" stroke="var(--accent-warm)" strokeWidth="2" strokeOpacity="0.55" />
          <circle cx="24" cy="28" r="5" fill="var(--accent-primary)" fillOpacity="0.55" />
        </svg>

        {/* Mid-left gentle floating organic pebble */}
        <svg
          className="shape-float absolute top-[54%] -left-5 h-28 w-24 opacity-45 dark:opacity-30"
          viewBox="0 0 96 112"
          fill="none"
        >
          <path
            d="M12 18C44 6 82 26 78 60C74 92 40 108 16 96C-6 84 -10 26 12 18Z"
            fill="var(--bg-peach)"
          />
          <circle cx="48" cy="48" r="8" fill="var(--accent-warm)" fillOpacity="0.35" />
          <circle cx="62" cy="70" r="4" fill="var(--accent-primary)" fillOpacity="0.45" />
        </svg>

        {/* Floating ambient mini bubbles across canvas */}
        <span className="shape-float absolute top-[68%] left-[44%] h-4 w-4 rounded-full border border-[var(--accent-primary)]/40 bg-[var(--bg-mint)]/70" />
        <span
          className="shape-drift-3 absolute top-[76%] left-[28%] h-6 w-6 rounded-full border border-[var(--accent-warm)]/35 bg-[var(--bg-peach)]/65"
          style={{ animationDelay: "1.4s" }}
        />
        <span
          className="shape-float absolute top-[82%] right-[32%] h-5 w-5 rounded-full border border-[var(--accent-primary)]/35 bg-[var(--bg-lavender)]/75"
          style={{ animationDelay: "2.2s" }}
        />
        <span
          className="shape-drift-2 absolute top-[38%] left-[48%] h-3 w-3 rounded-full bg-[var(--accent-warm)]/35"
          style={{ animationDelay: "0.8s" }}
        />
      </div>

      {/* Top Draggable Header (generous 36px+ click targets) */}
      <header
        onPointerDown={(e) => void handleHeaderPointerDown(e)}
        className="relative z-10 flex shrink-0 cursor-move items-center justify-between px-4 pt-3.5 pb-2.5"
      >
        <div className="flex min-w-0 items-baseline gap-2.5">
          <span className="shrink-0 text-[22px] font-extrabold tracking-tight">tree</span>
          <span className="min-w-0 truncate text-[11px] font-semibold text-[var(--text-muted)]">
            {todayStr}
          </span>
        </div>

        <div data-no-drag="true" className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void toggleTheme()}
            title={theme === "light" ? "Switch to Dark Mode" : "Switch to Light Mode"}
            aria-label="Toggle Light and Dark theme"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] text-[14px] shadow-xs transition-transform hover:scale-105"
          >
            {theme === "light" ? "☾" : "☀"}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab(activeTab === "focus" ? "home" : "focus")}
            className={`h-9 cursor-pointer rounded-full border px-3.5 text-[12px] font-bold transition-colors ${
              focusState.active
                ? "border-[var(--accent-warm)] bg-[var(--bg-peach)]"
                : "border-[var(--border-warm)] bg-[var(--bg-card-alt)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
            }`}
          >
            {focusState.active ? "Focus ON" : "Focus"}
          </button>

          <button
            type="button"
            onClick={() => void updateDock(winState.edge, true)}
            title="Collapse to edge logo"
            aria-label="Collapse sidebar"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] text-[16px] font-bold shadow-xs hover:bg-[var(--bg-card)]"
          >
            {isRight ? "›" : "‹"}
          </button>

          <button
            type="button"
            disabled={exiting}
            onClick={() => void handleSafeExit()}
            title="Save notes & exit Tree"
            aria-label="Save notes and exit Tree"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[var(--accent-warm)] bg-[var(--bg-peach)] text-[14px] font-bold shadow-xs transition-colors hover:bg-[#E07A5F] hover:text-white disabled:opacity-50"
          >
            ✕
          </button>
        </div>
      </header>

      {/* Circular Bubble Navigation */}
      <nav
        aria-label="Tree modules"
        role="tablist"
        className="relative z-10 flex shrink-0 items-center justify-between gap-1.5 px-4 pb-3 pt-0.5"
      >
        {BUBBLES.map((b, i) => {
          const selected = b.id === activeTab;
          const bgClass = theme === "dark" ? b.darkBg : b.lightBg;
          return (
            <button
              key={b.id}
              role="tab"
              type="button"
              aria-selected={selected}
              title={`${b.label} (Ctrl+${i + 1})`}
              onClick={() => setActiveTab(b.id)}
              className={`flex h-14 w-14 shrink-0 cursor-pointer flex-col items-center justify-center rounded-full border border-[var(--border-warm)] text-[var(--text-main)] shadow-xs transition-transform ${bgClass} ${
                selected
                  ? "scale-105 ring-2 ring-[var(--text-main)] shadow-sm"
                  : "hover:scale-105"
              }`}
            >
              <BubbleIcon id={b.id} />
              <span className="mt-0.5 text-[10px] font-bold tracking-tight">{b.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Bento Workspace */}
      <main
        key={activeTab}
        className={`panel-slide relative z-10 min-h-0 flex-1 px-4 pb-4 ${
          activeTab === "ai" ? "overflow-hidden" : "overflow-y-auto"
        }`}
      >
        {ringingAlarm && (
          <div
            role="alert"
            className="mb-2.5 flex items-center justify-between gap-2 rounded-2xl border border-[var(--accent-warm)] bg-[var(--bg-peach)] px-3.5 py-2.5 text-[12px] font-bold"
          >
            <span>
              ⏰ Alarm: {ringingAlarm.time} — {ringingAlarm.label || "Time's up!"}
            </span>
            <button
              type="button"
              onClick={() => setRingingAlarm(null)}
              className="h-9 shrink-0 cursor-pointer rounded-full bg-[var(--text-main)] px-3.5 text-[11px] font-bold text-[var(--bg-shell)]"
            >
              Dismiss
            </button>
          </div>
        )}
        {errorMsg && (
          <div
            role="alert"
            className="mb-2.5 rounded-2xl border border-[var(--accent-warm)] bg-[var(--bg-peach)] p-2.5 text-[12px] font-semibold"
          >
            {errorMsg}
          </div>
        )}

        {activeTab === "home" && (
          <BentoHome
            playback={playback}
            focusState={focusState}
            onPlaybackChange={setPlayback}
            onFocusChange={setFocusState}
            onNavigate={setActiveTab}
          />
        )}
        {activeTab === "notes" && (
          <NotesPanel registerFlush={registerFlush} />
        )}
        {activeTab === "music" && (
          <MusicPanel
            playback={playback}
            onStateChange={setPlayback}
            onOpenHome={() => setActiveTab("home")}
          />
        )}
        {activeTab === "timer" && <TimerPanel />}
        {activeTab === "news" && <NewsPanel />}
        {activeTab === "ai" && <AiPanel />}
        {activeTab === "focus" && (
          <FocusPanel focusState={focusState} onFocusChange={setFocusState} />
        )}
      </main>
    </div>
  );
}
