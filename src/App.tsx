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

const BUBBLES: { id: TabId; label: string; bg: string }[] = [
  { id: "home", label: "Bento", bg: "bg-[#E6F0EA]" },
  { id: "timer", label: "Timer", bg: "bg-[#FDE2D2]" },
  { id: "music", label: "Music", bg: "bg-[#DDF3E4]" },
  { id: "notes", label: "Notes", bg: "bg-[#EDE4FF]" },
  { id: "news", label: "News", bg: "bg-[#FEF3C7]" },
  { id: "ai", label: "AI", bg: "bg-[#E0F2FE]" },
];

function BubbleIcon({ id }: { id: TabId }) {
  const cls = "h-4 w-4 stroke-[#1F3A2B]";
  switch (id) {
    case "home":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" strokeWidth="2">
          <rect x="3" y="3" width="8" height="8" rx="2" />
          <rect x="13" y="3" width="8" height="5" rx="2" />
          <rect x="13" y="10" width="8" height="11" rx="2" />
          <rect x="3" y="13" width="8" height="8" rx="2" />
        </svg>
      );
    case "timer":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" strokeWidth="2">
          <circle cx="12" cy="13" r="8" />
          <path d="M12 9v4l2.5 2.5M9 2h6" />
        </svg>
      );
    case "music":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" strokeWidth="2">
          <path d="M9 18V5l12-2v13" />
          <circle cx="6" cy="18" r="3" />
          <circle cx="18" cy="16" r="3" />
        </svg>
      );
    case "notes":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" strokeWidth="2">
          <path d="M4 5a2 2 0 0 1 2-2h9l5 5v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />
          <path d="M8 12h8M8 16h5" />
        </svg>
      );
    case "news":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" strokeWidth="2">
          <circle cx="12" cy="12" r="9" />
          <path d="M3.6 9h16.8M3.6 15h16.8M12 3a14 14 0 0 0 0 18" />
        </svg>
      );
    default:
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" strokeWidth="2">
          <path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z" />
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
  const dragOriginRef = useRef<{ x: number; y: number } | null>(null);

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

  async function handlePillPointerDown(e: React.PointerEvent) {
    if (e.button !== 0) return;
    dragOriginRef.current = { x: e.clientX, y: e.clientY };
  }

  async function handlePillPointerMove(e: React.PointerEvent) {
    const start = dragOriginRef.current;
    if (!start) return;
    const dist = Math.hypot(e.clientX - start.x, e.clientY - start.y);
    if (dist >= 5) {
      dragOriginRef.current = null;
      try {
        await getCurrentWindow().startDragging();
        const snapped = await invoke<WindowState>("window_snap_nearest_edge");
        setWinState(snapped);
      } catch {
        // ignore if cancelled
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

  // Edge-attached draggable Tree logo tab (click to open, drag up/down/left/right -> sticks to nearest edge)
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
        className={`flex h-full w-full cursor-grab items-center justify-center border border-[#E2D9CB] bg-[#FBF7F0] shadow-md active:cursor-grabbing ${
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
      className={`flex h-full w-full flex-col overflow-hidden border border-[#E2D9CB] bg-[#FBF7F0] text-[#1F3A2B] shadow-xl ${
        isRight ? "rounded-l-3xl border-r-0" : "rounded-r-3xl border-l-0"
      }`}
    >
      {/* Top Header (draggable -> snaps to nearest edge on release) */}
      <header
        onPointerDown={(e) => void handleHeaderPointerDown(e)}
        className="flex shrink-0 cursor-move items-center justify-between px-4 pt-3 pb-2"
      >
        <div className="flex items-baseline gap-2.5">
          <span className="text-[20px] font-extrabold tracking-tight text-[#1F3A2B]">
            tree
          </span>
          <span className="text-[11px] font-medium text-[#5C6F63]">{todayStr}</span>
        </div>

        <div data-no-drag="true" className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab(activeTab === "focus" ? "home" : "focus")}
            className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              focusState.active
                ? "border-[#E07A5F] bg-[#FDE2D2] text-[#1F3A2B]"
                : "border-[#E2D9CB] bg-[#F4ECE0] text-[#5C6F63] hover:text-[#1F3A2B]"
            }`}
          >
            {focusState.active ? "Focus ON" : "Focus"}
          </button>

          <button
            type="button"
            onClick={() => void updateDock(winState.edge, true)}
            title="Collapse to edge logo"
            aria-label="Collapse sidebar"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[#E2D9CB] bg-[#FBF7F0] text-[14px] font-bold text-[#1F3A2B] shadow-xs hover:bg-[#F4ECE0]"
          >
            {isRight ? "›" : "‹"}
          </button>
        </div>
      </header>

      {/* Circular Bubble Nav */}
      <nav
        aria-label="Tree modules"
        role="tablist"
        className="grid shrink-0 grid-cols-6 gap-1.5 px-4 pb-3"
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
              className={`flex cursor-pointer flex-col items-center justify-center rounded-full py-2 transition-transform ${b.bg} ${
                selected ? "scale-105 ring-2 ring-[#1F3A2B]" : "opacity-90 hover:scale-105"
              }`}
            >
              <BubbleIcon id={b.id} />
              <span className="mt-0.5 text-[10px] font-semibold text-[#1F3A2B]">
                {b.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Bento Workspace */}
      <main key={activeTab} className="panel-slide flex-1 overflow-y-auto px-4 pb-4">
        {errorMsg && (
          <div
            role="alert"
            className="mb-2.5 rounded-2xl border border-[#E07A5F] bg-[#F3C4AE]/40 p-2.5 text-[12px]"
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
        {activeTab === "notes" && <NotesPanel />}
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
