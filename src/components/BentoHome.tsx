import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { FocusState, NoteMeta, PlaybackState, TimerState } from "../types/ipc";

interface Props {
  playback: PlaybackState;
  focusState: FocusState;
  onPlaybackChange: (next: PlaybackState) => void;
  onFocusChange: (next: FocusState) => void;
  onNavigate: (tab: "notes" | "music" | "timer" | "news" | "ai" | "focus") => void;
}

function formatDuration(totalSecs: number): string {
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function BentoHome({
  playback,
  focusState,
  onPlaybackChange,
  onFocusChange,
  onNavigate,
}: Props) {
  const [timer, setTimer] = useState<TimerState>({
    mode: "pomodoro_work",
    status: "idle",
    elapsedSecs: 0,
    targetSecs: 1500,
    label: null,
  });
  const [latestNote, setLatestNote] = useState<string>("Tap to view or clip notes anytime.");
  const [quickNote, setQuickNote] = useState("");
  const [musicSourceTab, setMusicSourceTab] = useState<"offline" | "online">("offline");
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    invoke<TimerState>("timer_get_state").then(setTimer).catch(() => {});
    invoke<NoteMeta[]>("notes_list", {})
      .then(async (list) => {
        if (list.length > 0) {
          const text = await invoke<string>("notes_read", { path: list[0].path });
          const snippet = text.replace(/^#.*\n?/gm, "").trim().slice(0, 90);
          if (snippet) setLatestNote(snippet);
        }
      })
      .catch(() => {});

    const unTick = listen<TimerState>("timer-tick", (ev) => setTimer(ev.payload));
    return () => {
      unTick.then((f) => f());
    };
  }, []);

  async function startBubbleMinutes(mins: number) {
    const mode = mins === 25 ? "pomodoro_work" : mins === 5 ? "pomodoro_short_break" : "custom";
    const next = await invoke<TimerState>("timer_start", {
      req: { mode, durationSecs: mins * 60 },
    });
    setTimer(next);
  }

  async function toggleTimer() {
    if (timer.status === "running") {
      setTimer(await invoke<TimerState>("timer_pause"));
    } else if (timer.status === "paused") {
      setTimer(await invoke<TimerState>("timer_resume"));
    } else {
      await startBubbleMinutes(25);
    }
  }

  async function togglePlay() {
    if (playback.status === "playing") {
      onPlaybackChange(await invoke<PlaybackState>("music_pause"));
    } else if (playback.status === "paused") {
      onPlaybackChange(await invoke<PlaybackState>("music_resume"));
    } else {
      const saved = await invoke<PlaybackState>("music_queue_next").catch(() => playback);
      if (saved.status === "stopped") {
        onNavigate("music");
      } else {
        onPlaybackChange(saved);
      }
    }
  }

  async function handleQuickNote() {
    const clean = quickNote.trim();
    if (!clean) return;
    await invoke("notes_append_clip", { text: clean, sourceHint: "Quick Bento" });
    setLatestNote(clean);
    setQuickNote("");
    setToast("Saved to inbox.md");
    setTimeout(() => setToast(null), 2200);
  }

  async function toggleQuickFocus() {
    if (focusState.active) {
      onFocusChange(await invoke<FocusState>("focus_stop"));
    } else {
      onNavigate("focus");
    }
  }

  const total = timer.targetSecs ?? 1500;
  const remaining = timer.targetSecs !== null ? Math.max(0, total - timer.elapsedSecs) : timer.elapsedSecs;
  const progress = total > 0 ? Math.min(1, timer.elapsedSecs / total) : 0;
  const circumference = 2 * Math.PI * 52;
  const strokeDashoffset = circumference * (1 - progress);

  return (
    <div className="space-y-3">
      {toast && (
        <div className="rounded-full bg-[#DDF3E4] px-3 py-1 text-center text-[11px] font-semibold text-[#1F3A2B]">
          {toast}
        </div>
      )}

      {/* Row 1: Circular Timer Ring + Pop-a-Bubble Presets */}
      <section className="flex items-center justify-between gap-3 px-1 py-1">
        <div className="relative flex h-32 w-32 shrink-0 items-center justify-center">
          <svg className="h-32 w-32 -rotate-90" viewBox="0 0 120 120" aria-hidden="true">
            <circle
              cx="60"
              cy="60"
              r="52"
              fill="#FBF7F0"
              stroke="#F7CBB2"
              strokeWidth="8"
            />
            <circle
              cx="60"
              cy="60"
              r="52"
              fill="none"
              stroke="#E07A5F"
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="tabular-nums text-[22px] font-bold tracking-tight text-[#1F3A2B]">
              {formatDuration(remaining)}
            </span>
            <button
              type="button"
              onClick={() => void toggleTimer()}
              className="mt-1 cursor-pointer rounded-full bg-[#1F3A2B] px-4 py-1 text-[11px] font-semibold text-[#FBF7F0] hover:bg-[#3D7A5A]"
            >
              {timer.status === "running" ? "Pause" : timer.status === "paused" ? "Resume" : "Start"}
            </button>
          </div>
        </div>

        <div className="flex-1">
          <div className="mb-2 text-[12px] font-semibold text-[#1F3A2B]">
            Pop a bubble to set time
          </div>
          <div className="flex flex-wrap gap-2">
            {[5, 15, 25, 50].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => void startBubbleMinutes(m)}
                className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-[#E2D9CB] bg-[#FBF7F0] text-[12px] font-semibold text-[#1F3A2B] shadow-xs transition-transform hover:scale-105 hover:bg-[#FDE2D2]"
              >
                {m}m
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Row 2: Mint Music Bento Card */}
      <section className="rounded-3xl bg-[#DDF3E4] p-3.5 text-[#1F3A2B] shadow-xs">
        <div className="mb-2.5 flex items-center justify-between">
          <div className="inline-flex rounded-full bg-[#CBEAD4] p-0.5">
            <button
              type="button"
              onClick={() => {
                setMusicSourceTab("offline");
                onNavigate("music");
              }}
              className={`cursor-pointer rounded-full px-3 py-0.5 text-[11px] font-semibold ${
                musicSourceTab === "offline" ? "bg-[#FBF7F0] shadow-2xs" : "text-[#426653]"
              }`}
            >
              Offline
            </button>
            <button
              type="button"
              onClick={() => {
                setMusicSourceTab("online");
                onNavigate("music");
              }}
              className={`cursor-pointer rounded-full px-3 py-0.5 text-[11px] font-semibold ${
                musicSourceTab === "online" ? "bg-[#FBF7F0] shadow-2xs" : "text-[#426653]"
              }`}
            >
              Online
            </button>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("music")}
            className="cursor-pointer text-[11px] font-semibold text-[#3D7A5A] hover:underline"
          >
            Library ›
          </button>
        </div>

        <div className="flex items-center justify-between gap-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#3D7A5A]">
              <div className="h-5 w-5 rounded-full bg-[#8AD1A8]" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-[13px] font-bold">
                {playback.currentTrack ? playback.currentTrack.title : "Rain on leaves"}
              </div>
              <div className="truncate text-[11px] text-[#426653]">
                {playback.currentTrack ? playback.currentTrack.artist : "Tap Online or Offline"}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => onNavigate("music")}
              aria-label="Open music queue"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-[#FBF7F0] text-[11px] font-bold shadow-2xs"
            >
              ‹‹
            </button>
            <button
              type="button"
              onClick={() => void togglePlay()}
              aria-label="Play or pause"
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[#1F3A2B] text-[11px] font-bold text-[#FBF7F0] shadow-xs"
            >
              {playback.status === "playing" ? "❚❚" : "▶"}
            </button>
            <button
              type="button"
              onClick={() => void invoke("music_queue_next").then((s) => onPlaybackChange(s as PlaybackState)).catch(() => {})}
              aria-label="Next track"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-[#FBF7F0] text-[11px] font-bold shadow-2xs"
            >
              ››
            </button>
          </div>
        </div>

        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#FBF7F0]/70">
          <div
            className="h-full rounded-full bg-[#3D7A5A] transition-all"
            style={{ width: playback.status === "playing" ? "58%" : "22%" }}
          />
        </div>
      </section>

      {/* Row 3: 2-Column Pastel Bento Tiles */}
      <section className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => onNavigate("notes")}
          className="cursor-pointer rounded-3xl bg-[#EDE4FF] p-3.5 text-left transition-transform hover:scale-[1.01]"
        >
          <div className="text-[13px] font-bold text-[#1F3A2B]">Quick note</div>
          <p className="mt-1.5 line-clamp-3 text-[11px] leading-relaxed text-[#4E4566]">
            {latestNote}
          </p>
        </button>

        <div className="flex flex-col justify-between rounded-3xl bg-[#FEF3C7] p-3.5">
          <div>
            <div className="text-[13px] font-bold text-[#1F3A2B]">Focus & AI</div>
            <div className="mt-1.5 space-y-1 text-[11px] text-[#5C5331]">
              <button
                type="button"
                onClick={() => void toggleQuickFocus()}
                className="flex w-full cursor-pointer items-center gap-1.5 text-left hover:underline"
              >
                <span className="inline-block h-3 w-3 rounded border border-[#5C5331]" />
                <span>{focusState.active ? "Focus Active (Stop)" : "Start Focus Mode"}</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate("ai")}
                className="flex w-full cursor-pointer items-center gap-1.5 text-left hover:underline"
              >
                <span className="inline-block h-3 w-3 rounded border border-[#5C5331]" />
                <span>Ask Gemini / Ollama</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate("news")}
                className="flex w-full cursor-pointer items-center gap-1.5 text-left hover:underline"
              >
                <span className="inline-block h-3 w-3 rounded border border-[#5C5331]" />
                <span>News & Markets</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Row 4: Quick Note Pill Input */}
      <div className="flex items-center gap-2 pt-0.5">
        <input
          type="text"
          value={quickNote}
          onChange={(e) => setQuickNote(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void handleQuickNote()}
          placeholder="Write a note..."
          className="flex-1 rounded-full border border-[#E2D9CB] bg-[#FBF7F0] px-4 py-2 text-[12px] text-[#1F3A2B] placeholder-[#5C6F63]"
        />
        <button
          type="button"
          onClick={() => void handleQuickNote()}
          aria-label="Save quick note"
          className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#1F3A2B] text-[16px] font-bold text-[#FBF7F0] hover:bg-[#3D7A5A]"
        >
          +
        </button>
      </div>
    </div>
  );
}
