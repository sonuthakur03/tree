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
      className={`relative flex h-full w-full flex-col overflow-hidden border border-[var(--border-warm)] bg-[var(--bg-shell)] text-[var(--text-main)] shadow-xl transition-colors duration-200 ${
        isRight ? "rounded-l-[28px] border-r-0" : "rounded-r-[28px] border-l-0"
      }`}
    >
      {/* Moving Ambient Botanical Shapes Background (works in Light & Dark) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div className="shape-drift-1 absolute -top-10 -left-10 h-48 w-48 rounded-full bg-[var(--bg-peach)] opacity-60 blur-2xl" />
        <div className="shape-drift-2 absolute top-48 -right-12 h-52 w-52 rounded-full bg-[var(--bg-mint)] opacity-60 blur-2xl" />
        <div className="shape-drift-1 absolute -bottom-12 left-6 h-48 w-48 rounded-full bg-[var(--bg-lavender)] opacity-55 blur-2xl" />

        {/* Soft geometric drifting shapes */}
        <svg
          className="shape-drift-3 absolute top-44 right-6 h-20 w-20 text-[var(--accent-primary)] opacity-15"
          viewBox="0 0 80 80"
          fill="none"
        >
          <circle cx="40" cy="40" r="24" stroke="currentColor" strokeWidth="2.5" strokeDasharray="6 6" />
          <path d="M24 52C32 38 42 28 56 20" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M35 38C28 33 29 24 37 23C42 27 41 34 35 38Z" fill="currentColor" />
        </svg>

        <svg
          className="shape-drift-2 absolute bottom-20 left-3 h-20 w-24 text-[var(--accent-warm)] opacity-15"
          viewBox="0 0 96 80"
          fill="none"
        >
          <rect x="14" y="18" width="24" height="24" rx="8" stroke="currentColor" strokeWidth="2" />
          <circle cx="66" cy="46" r="14" fill="currentColor" fillOpacity="0.35" />
          <circle cx="28" cy="64" r="4" fill="currentColor" />
        </svg>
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
