import { useEffect, useRef, useState } from "react";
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
import type { DockEdge, FocusState, PlaybackState, WindowState } from "./types/ipc";

type TabId = "home" | "timer" | "music" | "notes" | "news" | "ai" | "focus";

const BUBBLES: { id: TabId; label: string; bubbleStyle: string }[] = [
  {
    id: "home",
    label: "Home",
    bubbleStyle: "bg-gradient-to-b from-[#EDF7F1] to-[#CFEAD9]",
  },
  {
    id: "timer",
    label: "Timer",
    bubbleStyle: "bg-gradient-to-b from-[#FFF1E8] to-[#FBD5BE]",
  },
  {
    id: "music",
    label: "Music",
    bubbleStyle: "bg-gradient-to-b from-[#E7FAF0] to-[#BCEFD4]",
  },
  {
    id: "notes",
    label: "Notes",
    bubbleStyle: "bg-gradient-to-b from-[#F4EEFF] to-[#DECFFD]",
  },
  {
    id: "news",
    label: "News",
    bubbleStyle: "bg-gradient-to-b from-[#FFF9E6] to-[#FCE59E]",
  },
  {
    id: "ai",
    label: "AI",
    bubbleStyle: "bg-gradient-to-b from-[#EAF6FF] to-[#C5E5FC]",
  },
];

function BubbleIcon({ id }: { id: TabId }) {
  const cls = "h-4 w-4 stroke-[#172B24]";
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
          <path d="M3.5 9h17M3.5 15h17M12 3a13 13 0 0 0 0 18" />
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
    queue: [],
  });
  const [activeTab, setActiveTab] = useState<TabId>("home");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exiting, setExiting] = useState(false);
  const dragOriginRef = useRef<{ x: number; y: number } | null>(null);
  const flushNoteRef = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    invoke<WindowState>("window_get_state").then(setWinState).catch(() => {});
    invoke<FocusState>("focus_get_state").then(setFocusState).catch(() => {});
    invoke<PlaybackState>("music_get_state").then(setPlayback).catch(() => {});

    const unWin = listen<WindowState>("window-state-changed", (ev) => setWinState(ev.payload));
    const unFoc = listen<FocusState>("focus-state-changed", (ev) => setFocusState(ev.payload));
    const unMus = listen<PlaybackState>("music-state", (ev) => setPlayback(ev.payload));

    return () => {
      unWin.then((f) => f());
      unFoc.then((f) => f());
      unMus.then((f) => f());
    };
  }, []);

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
        className={`flex h-full w-full cursor-grab items-center justify-center border border-[#E5DED2] bg-[#FBF9F5] shadow-md active:cursor-grabbing ${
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
      className={`relative flex h-full w-full flex-col overflow-hidden border border-[#E5DED2] bg-[#FBF9F5] text-[#172B24] shadow-xl ${
        isRight ? "rounded-l-[28px] border-r-0" : "rounded-r-[28px] border-l-0"
      }`}
    >
      {/* Playful Ambient Botanical Background Elements */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -top-12 -left-10 h-44 w-44 rounded-full bg-[#FDE2D2]/55 blur-2xl" />
        <div className="absolute top-52 -right-12 h-48 w-48 rounded-full bg-[#DDF3E4]/55 blur-2xl" />
        <div className="absolute -bottom-14 left-6 h-44 w-44 rounded-full bg-[#EDE4FF]/55 blur-2xl" />

        {/* Subtle botanical leaf sprig & floating seed dots */}
        <svg
          className="botanical-float absolute top-2 right-16 h-16 w-16 text-[#3D7A5A]/15"
          viewBox="0 0 80 80"
          fill="none"
        >
          <path
            d="M12 64C24 44 42 28 66 16"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M32 43C22 39 20 26 30 22C38 25 40 36 32 43Z"
            fill="currentColor"
          />
          <path
            d="M47 30C45 19 56 12 66 18C63 29 55 34 47 30Z"
            fill="currentColor"
          />
          <circle cx="18" cy="22" r="2.5" fill="#E07A5F" fillOpacity="0.25" />
          <circle cx="64" cy="48" r="3" fill="#F59E0B" fillOpacity="0.25" />
        </svg>

        <svg
          className="absolute bottom-4 left-3 h-14 w-20 text-[#3D7A5A]/15"
          viewBox="0 0 90 60"
          fill="none"
        >
          <circle cx="14" cy="42" r="3" fill="#8B5CF6" fillOpacity="0.2" />
          <circle cx="32" cy="48" r="2" fill="currentColor" />
          <path
            d="M52 54C56 40 68 30 82 26"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path d="M62 39C54 34 56 23 65 23C71 27 70 35 62 39Z" fill="currentColor" />
        </svg>
      </div>

      {/* Top Draggable Header */}
      <header
        onPointerDown={(e) => void handleHeaderPointerDown(e)}
        className="relative z-10 flex shrink-0 cursor-move items-center justify-between px-4 pt-3.5 pb-2.5"
      >
        <div className="flex items-baseline gap-2.5">
          <span className="text-[22px] font-extrabold tracking-tight text-[#172B24]">
            tree
          </span>
          <span className="text-[11px] font-semibold text-[#5B6E65]">{todayStr}</span>
        </div>

        <div data-no-drag="true" className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab(activeTab === "focus" ? "home" : "focus")}
            className={`cursor-pointer rounded-full border px-3 py-1 text-[11px] font-bold transition-colors ${
              focusState.active
                ? "border-[#F4A582] bg-[#FDE2D2] text-[#172B24]"
                : "border-[#E5DED2] bg-white/80 text-[#5B6E65] hover:text-[#172B24]"
            }`}
          >
            {focusState.active ? "Focus ON" : "Focus"}
          </button>

          <button
            type="button"
            onClick={() => void updateDock(winState.edge, true)}
            title="Collapse to edge logo"
            aria-label="Collapse sidebar"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[#E5DED2] bg-white/90 text-[15px] font-bold text-[#172B24] shadow-xs hover:bg-[#F3EFE7]"
          >
            {isRight ? "›" : "‹"}
          </button>

          <button
            type="button"
            disabled={exiting}
            onClick={() => void handleSafeExit()}
            title="Save notes & exit Tree"
            aria-label="Save notes and exit Tree"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[#F4A582] bg-[#FDE2D2]/85 text-[14px] font-bold text-[#172B24] shadow-xs transition-colors hover:bg-[#E07A5F] hover:text-white disabled:opacity-50"
          >
            ✕
          </button>
        </div>
      </header>

      {/* True Circular Bubble Navigation */}
      <nav
        aria-label="Tree modules"
        role="tablist"
        className="relative z-10 flex shrink-0 items-center justify-between px-4 pb-3"
      >
        {BUBBLES.map((b, i) => {
          const selected = b.id === activeTab;
          return (
            <button
              key={b.id}
              role="tab"
              type="button"
              aria-selected={selected}
              title={`${b.label} (Ctrl+${i + 1})`}
              onClick={() => setActiveTab(b.id)}
              className={`flex h-14 w-14 cursor-pointer flex-col items-center justify-center rounded-full shadow-xs transition-transform ${b.bubbleStyle} ${
                selected
                  ? "scale-105 ring-2 ring-[#172B24] shadow-sm"
                  : "opacity-95 hover:scale-105"
              }`}
            >
              <BubbleIcon id={b.id} />
              <span className="mt-0.5 text-[10px] font-bold text-[#172B24]">
                {b.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Bento Workspace */}
      <main key={activeTab} className="panel-slide relative z-10 flex-1 overflow-y-auto px-4 pb-4">
        {errorMsg && (
          <div
            role="alert"
            className="mb-2.5 rounded-2xl border border-[#F4A582] bg-[#FDE2D2]/80 p-2.5 text-[12px] font-semibold"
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
          <NotesPanel
            registerFlush={(fn) => {
              flushNoteRef.current = fn;
            }}
          />
        )}
        {activeTab === "music" && (
          <MusicPanel playback={playback} onStateChange={setPlayback} />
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
