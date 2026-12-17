import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import treeLogo from "./assets/tree-logo.png";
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
    widthPx: 440,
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
  const [activeTab, setActiveTab] = useState<TabId>("music");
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

  // Edge-attached collapsed logo tab (only the Tree logo, flush to the screen side)
  if (winState.collapsed) {
    const isRight = winState.edge === "right";
    return (
      <button
        type="button"
        onClick={() => void updateDock(winState.edge, false)}
        title="Click to open Tree"
        aria-label="Open Tree sidebar"
        className={`flex h-full w-full cursor-pointer items-center justify-center border border-[#E2D9CB] bg-[#FBF7F0] shadow-md transition-transform duration-200 hover:scale-105 ${
          isRight ? "rounded-l-full border-r-0 pl-1" : "rounded-r-full border-l-0 pr-1"
        }`}
      >
        <img
          src={treeLogo}
          alt="Tree"
          className="h-9 w-9 rounded-full object-cover shadow-sm"
        />
      </button>
    );
  }

  const isRight = winState.edge === "right";

  return (
    <div
      className={`flex h-full w-full flex-col overflow-hidden border border-[#E2D9CB] bg-[#FBF7F0] text-[#1F3A2B] shadow-xl transition-all duration-200 ${
        isRight ? "rounded-l-3xl border-r-0" : "rounded-r-3xl border-l-0"
      }`}
    >
      {/* Top Draggable Header */}
      <header
        data-tauri-drag-region
        className="flex h-14 shrink-0 cursor-move items-center justify-between px-4 pt-1"
      >
        <div className="flex items-center gap-2.5" data-tauri-drag-region>
          <img
            src={treeLogo}
            alt="Tree logo"
            className="h-9 w-9 rounded-full border border-[#E2D9CB] object-cover shadow-xs"
          />
          <div data-tauri-drag-region>
            <div className="text-[15px] font-bold leading-tight tracking-tight text-[#1F3A2B]">
              Tree
            </div>
            <div className="text-[11px] text-[#5C6F63]">in full bloom</div>
          </div>
        </div>

        <div data-tauri-drag-region="false" className="flex items-center gap-1.5">
          <button
            type="button"
            data-tauri-drag-region="false"
            onClick={() => setActiveTab(activeTab === "focus" ? "music" : "focus")}
            className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium transition-colors ${
              focusState.active
                ? "border-[#E07A5F] bg-[#F3C4AE] text-[#1F3A2B]"
                : "border-[#E2D9CB] bg-[#F4ECE0] text-[#5C6F63] hover:text-[#1F3A2B]"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                focusState.active ? "bg-[#E07A5F]" : "bg-[#3D7A5A]"
              }`}
            />
            {focusState.active ? "Focus ON" : "Focus"}
          </button>

          <button
            type="button"
            data-tauri-drag-region="false"
            onClick={() => void updateDock(isRight ? "left" : "right", false)}
            title={`Snap to ${isRight ? "left" : "right"} edge (Ctrl+Alt+D)`}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-[#E2D9CB] bg-[#F4ECE0] text-[11px] font-semibold text-[#1F3A2B] hover:bg-[#F9E4B7]"
          >
            {isRight ? "L" : "R"}
          </button>

          <button
            type="button"
            data-tauri-drag-region="false"
            onClick={() => void updateDock(winState.edge, true)}
            title="Collapse to edge logo"
            aria-label="Collapse sidebar"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-[#E2D9CB] bg-[#F4ECE0] text-[13px] font-semibold text-[#1F3A2B] hover:bg-[#F3C4AE]"
          >
            {isRight ? "›" : "‹"}
          </button>
        </div>
      </header>

      {/* Oval Pill Navigation */}
      <nav
        aria-label="Tree modules"
        role="tablist"
        className="mx-4 mb-2 grid shrink-0 grid-cols-5 gap-1.5 rounded-full border border-[#E2D9CB] bg-[#F4ECE0] p-1"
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
              className={`cursor-pointer rounded-full py-1.5 text-[11px] font-semibold transition-all ${
                selected
                  ? "bg-[#F3C4AE] text-[#1F3A2B] shadow-xs"
                  : "text-[#5C6F63] hover:text-[#1F3A2B]"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      {/* Active Workspace with Smooth Slide */}
      <main key={activeTab} className="panel-slide flex-1 overflow-y-auto px-4 pb-3">
        {errorMsg && (
          <div
            role="alert"
            className="mb-2.5 rounded-2xl border border-[#E07A5F] bg-[#F3C4AE]/40 p-2.5 text-[12px]"
          >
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

      {/* Rounded Pill Mini-Player */}
      <footer className="mx-4 mb-3 flex h-12 shrink-0 items-center justify-between rounded-full border border-[#E2D9CB] bg-[#E6F0EA] px-3 shadow-xs">
        <div className="min-w-0 flex-1 pr-2">
          <div className="truncate text-[12px] font-semibold text-[#1F3A2B]">
            {playback.currentTrack ? playback.currentTrack.title : "Ready to bloom"}
          </div>
          <div className="truncate text-[10px] text-[#5C6F63]">
            {playback.currentTrack ? playback.currentTrack.artist : "Pick a track or playlist"}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={!playback.currentTrack}
            onClick={() => void togglePlayPause()}
            className="cursor-pointer rounded-full bg-[#3D7A5A] px-3 py-1 text-[11px] font-semibold text-[#FBF7F0] disabled:opacity-40"
          >
            {playback.status === "playing" ? "Pause" : "Play"}
          </button>
          <button
            type="button"
            disabled={playback.queue.length === 0}
            onClick={() => void nextTrack()}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-[#E2D9CB] bg-[#FBF7F0] text-[11px] font-bold text-[#1F3A2B] disabled:opacity-40"
          >
            ›
          </button>
        </div>
      </footer>
    </div>
  );
}
