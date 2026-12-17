import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { AiPanel } from "./components/AiPanel";
import { FocusPanel } from "./components/FocusPanel";
import { MusicPanel } from "./components/MusicPanel";
import { NewsPanel } from "./components/NewsPanel";
import { NotesPanel } from "./components/NotesPanel";
import { TimerPanel } from "./components/TimerPanel";
import type { DockEdge, FocusState, PlaybackState, WindowState } from "./types/ipc";

type TabId = "notes" | "music" | "timer" | "news" | "ai" | "focus";

const TABS: { id: TabId; label: string }[] = [
  { id: "notes", label: "Notes" },
  { id: "music", label: "Music" },
  { id: "timer", label: "Timer" },
  { id: "news", label: "News" },
  { id: "ai", label: "AI" },
];

export function App() {
  const [winState, setWinState] = useState<WindowState>({
    edge: "right",
    collapsed: false,
    widthPx: 360,
    alwaysOnTop: true,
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
  const [activeTab, setActiveTab] = useState<TabId>("notes");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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

  async function togglePlayPause() {
    if (playback.status === "playing") {
      setPlayback(await invoke<PlaybackState>("music_pause"));
    } else if (playback.status === "paused") {
      setPlayback(await invoke<PlaybackState>("music_resume"));
    }
  }

  async function nextTrack() {
    setPlayback(await invoke<PlaybackState>("music_queue_next"));
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.ctrlKey && e.altKey && e.key.toLowerCase() === "d") {
        e.preventDefault();
        const nextEdge: DockEdge = winState.edge === "right" ? "left" : "right";
        void updateDock(nextEdge, winState.collapsed);
      } else if (e.ctrlKey && !e.altKey && !e.shiftKey) {
        const idx = Number(e.key) - 1;
        if (idx >= 0 && idx < TABS.length) {
          e.preventDefault();
          setActiveTab(TABS[idx].id);
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [winState.edge, winState.collapsed]);

  if (winState.collapsed) {
    return (
      <button
        type="button"
        onClick={() => void updateDock(winState.edge, false)}
        title="Click anywhere to expand Tree"
        aria-label="Expand Tree sidebar"
        className="flex h-full w-full cursor-pointer flex-col items-center justify-between bg-[#111214] py-3 text-left hover:bg-[#191B1F]"
        style={{
          borderLeft: winState.edge === "right" ? "1px solid #272A30" : "none",
          borderRight: winState.edge === "left" ? "1px solid #272A30" : "none",
        }}
      >
        <span className="flex h-7 w-7 items-center justify-center border border-[#272A30] bg-[#191B1F] text-xs font-medium text-[#ECEEF2]">
          {winState.edge === "right" ? "←" : "→"}
        </span>
        <span
          className="tabular-nums text-[11px] font-medium tracking-widest text-[#8B92A0]"
          style={{ writingMode: "vertical-rl" }}
        >
          TREE
        </span>
        <span
          title={focusState.active ? "Focus Mode: ON" : "Focus Mode: OFF"}
          className={`h-2.5 w-2.5 rounded-full ${focusState.active ? "bg-[#E5A93C]" : "bg-[#272A30]"}`}
        />
      </button>
    );
  }

  return (
    <div
      className="flex h-full w-full flex-col bg-[#111214] text-[#ECEEF2]"
      style={{
        borderLeft: winState.edge === "right" ? "1px solid #272A30" : "none",
        borderRight: winState.edge === "left" ? "1px solid #272A30" : "none",
      }}
    >
      {/* Top Status Bar (36px, draggable) */}
      <header
        data-tauri-drag-region
        className="flex h-9 shrink-0 cursor-move items-center justify-between border-b border-[#272A30] px-3"
      >
        <button
          type="button"
          data-tauri-drag-region="false"
          onClick={() => setActiveTab(activeTab === "focus" ? "notes" : "focus")}
          className="flex cursor-pointer items-center gap-2 text-[12px] font-medium text-[#ECEEF2] hover:text-[#E5A93C]"
        >
          <span
            className={`h-2 w-2 rounded-full ${focusState.active ? "bg-[#E5A93C]" : "bg-[#8B92A0]"}`}
          />
          <span>Focus: {focusState.active ? "ON" : "OFF"}</span>
        </button>

        <div data-tauri-drag-region="false" className="flex items-center gap-1.5">
          <button
            type="button"
            data-tauri-drag-region="false"
            onClick={() => void updateDock(winState.edge === "right" ? "left" : "right", false)}
            title={`Snap to ${winState.edge === "right" ? "left" : "right"} edge (Ctrl+Alt+D)`}
            className="border border-[#272A30] bg-[#191B1F] px-2 py-0.5 text-[11px] text-[#8B92A0] hover:text-[#ECEEF2]"
          >
            Snap {winState.edge === "right" ? "L" : "R"}
          </button>
          <button
            type="button"
            data-tauri-drag-region="false"
            onClick={() => void updateDock(winState.edge, true)}
            title="Collapse to 44px pill"
            className="border border-[#272A30] bg-[#191B1F] px-2 py-0.5 text-[11px] text-[#8B92A0] hover:text-[#ECEEF2]"
          >
            Hide
          </button>
        </div>
      </header>

      {/* Single-Row Module Navigation (36px) */}
      <nav
        aria-label="Tree modules"
        role="tablist"
        className="grid h-9 shrink-0 grid-cols-5 border-b border-[#272A30] bg-[#111214]"
      >
        {TABS.map((tab, i) => {
          const selected = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              role="tab"
              type="button"
              aria-selected={selected}
              title={`${tab.label} (Ctrl+${i + 1})`}
              onClick={() => setActiveTab(tab.id)}
              className={`border-b-2 text-[12px] font-medium ${
                selected
                  ? "border-[#E5A93C] bg-[#191B1F] text-[#ECEEF2]"
                  : "border-transparent text-[#8B92A0] hover:text-[#ECEEF2]"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      {/* Active Module Workspace */}
      <main className="flex-1 overflow-y-auto p-3">
        {errorMsg && (
          <div role="alert" className="mb-3 border border-[#E5A93C]/50 bg-[#191B1F] p-2 text-[12px]">
            {errorMsg}
          </div>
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

      {/* Persistent Mini-Player Bar (44px) */}
      <footer className="flex h-11 shrink-0 items-center justify-between border-t border-[#272A30] bg-[#191B1F] px-3">
        <div className="min-w-0 flex-1 pr-2 truncate text-[12px] text-[#ECEEF2]">
          {playback.currentTrack ? (
            playback.currentTrack.title
          ) : (
            <span className="text-[#8B92A0]">No track playing</span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            disabled={!playback.currentTrack}
            onClick={() => void togglePlayPause()}
            className="border border-[#272A30] px-2 py-0.5 text-[11px] text-[#ECEEF2] disabled:text-[#8B92A0]/40"
          >
            {playback.status === "playing" ? "Pause" : "Play"}
          </button>
          <button
            type="button"
            disabled={playback.queue.length === 0}
            onClick={() => void nextTrack()}
            className="border border-[#272A30] px-2 py-0.5 text-[11px] text-[#ECEEF2] disabled:text-[#8B92A0]/40"
          >
            Next
          </button>
        </div>
      </footer>
    </div>
  );
}
