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
    <div className="space-y-3.5">
      {toast && (
        <div className="rounded-full bg-[#DDF3E4] px-3 py-1 text-center text-[11px] font-bold text-[#172B24]">
          {toast}
        </div>
      )}

      {/* Row 1: Circular Timer Ring + Pop-a-Bubble Time Circles */}
      <section className="flex items-center justify-between gap-3 px-1 py-1">
        <div className="relative flex h-34 w-34 shrink-0 items-center justify-center">
          <svg className="h-34 w-34 -rotate-90" viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="60" r="52" fill="#FFFFFF" stroke="#FAD2BB" strokeWidth="8" />
            <circle
              cx="60"
              cy="60"
              r="52"
              fill="none"
              stroke="#E88D67"
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="tabular-nums text-[26px] font-extrabold tracking-tight text-[#172B24]">
              {formatDuration(remaining)}
            </span>
            <button
              type="button"
              onClick={() => void toggleTimer()}
              className="mt-1 cursor-pointer rounded-full bg-[#172B24] px-4 py-1 text-[11px] font-bold text-[#FBF9F5] shadow-xs hover:bg-[#2E7D5B]"
            >
              {timer.status === "running" ? "Pause" : timer.status === "paused" ? "Resume" : "Start"}
            </button>
          </div>
        </div>

        <div className="flex-1">
          <div className="mb-2.5 text-[12px] font-bold text-[#172B24]">
            Pop a bubble to set time
          </div>
          <div className="flex flex-wrap gap-2">
            {[5, 15, 25, 50].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => void startBubbleMinutes(m)}
                className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-[#E5DED2] bg-white/95 text-[12px] font-bold text-[#172B24] shadow-xs transition-transform hover:scale-105 hover:bg-[#FDE2D2]"
              >
                {m}m
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Row 2: Mint Music Bento Widget */}
      <section className="rounded-[24px] bg-[#DDF3E4]/95 p-3.5 text-[#172B24] shadow-xs">
        <div className="mb-2.5 flex items-center justify-between">
          <div className="inline-flex rounded-full bg-[#CBEAD4] p-0.5">
            <button
              type="button"
              onClick={() => {
                setMusicSourceTab("offline");
                onNavigate("music");
              }}
              className={`cursor-pointer rounded-full px-3.5 py-0.5 text-[11px] font-bold ${
                musicSourceTab === "offline" ? "bg-white shadow-2xs" : "text-[#426653]"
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
              className={`cursor-pointer rounded-full px-3.5 py-0.5 text-[11px] font-bold ${
                musicSourceTab === "online" ? "bg-white shadow-2xs" : "text-[#426653]"
              }`}
            >
              Online
            </button>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("music")}
            className="cursor-pointer text-[11px] font-bold text-[#2E7D5B] hover:underline"
          >
            Library ›
          </button>
        </div>

        <div className="flex items-center justify-between gap-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#2E7D5B] shadow-2xs">
              <div className="h-5 w-5 rounded-full bg-[#8AD1A8]" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-[13px] font-extrabold">
                {playback.currentTrack ? playback.currentTrack.title : "Rain on leaves"}
              </div>
              <div className="truncate text-[11px] font-medium text-[#426653]">
                {playback.currentTrack ? playback.currentTrack.artist : "From your Music folder"}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => onNavigate("music")}
              aria-label="Open music queue"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-white text-[11px] font-extrabold shadow-2xs"
            >
              ‹‹
            </button>
            <button
              type="button"
              onClick={() => void togglePlay()}
              aria-label="Play or pause"
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-[#172B24] text-[12px] font-bold text-[#FBF9F5] shadow-xs"
            >
              {playback.status === "playing" ? "❚❚" : "▶"}
            </button>
            <button
              type="button"
              onClick={() => void invoke("music_queue_next").then((s) => onPlaybackChange(s as PlaybackState)).catch(() => {})}
              aria-label="Next track"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-white text-[11px] font-extrabold shadow-2xs"
            >
              ››
            </button>
          </div>
        </div>

        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/80">
          <div
            className="h-full rounded-full bg-[#2E7D5B] transition-all"
            style={{ width: playback.status === "playing" ? "58%" : "32%" }}
          />
        </div>
      </section>

      {/* Row 3: 2-Column Pastel Bento Tiles */}
      <section className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => onNavigate("notes")}
          className="cursor-pointer rounded-[24px] bg-[#EDE4FF]/95 p-3.5 text-left shadow-xs transition-transform hover:scale-[1.01]"
        >
          <div className="text-[13px] font-extrabold text-[#172B24]">Quick note</div>
          <p className="mt-1.5 line-clamp-3 text-[11px] font-medium leading-relaxed text-[#4E4566]">
            {latestNote}
          </p>
        </button>

        <div className="flex flex-col justify-between rounded-[24px] bg-[#FEF3C7]/95 p-3.5 shadow-xs">
          <div>
            <div className="text-[13px] font-extrabold text-[#172B24]">Focus & AI</div>
            <div className="mt-2 space-y-1.5 text-[11px] font-semibold text-[#5C5331]">
              <button
                type="button"
                onClick={() => void toggleQuickFocus()}
                className="flex w-full cursor-pointer items-center gap-2 text-left hover:underline"
              >
                <span className="inline-block h-3.5 w-3.5 rounded-md border border-[#5C5331]/60 bg-white/70" />
                <span>{focusState.active ? "Focus Active" : "Start Focus"}</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate("ai")}
                className="flex w-full cursor-pointer items-center gap-2 text-left hover:underline"
              >
                <span className="inline-block h-3.5 w-3.5 rounded-md border border-[#5C5331]/60 bg-white/70" />
                <span>Ask AI Assistant</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate("news")}
                className="flex w-full cursor-pointer items-center gap-2 text-left hover:underline"
              >
                <span className="inline-block h-3.5 w-3.5 rounded-md border border-[#5C5331]/60 bg-white/70" />
                <span>News & Markets</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Row 4: Quick Note Pill Bar */}
      <div className="flex items-center gap-2 pt-0.5">
        <input
          type="text"
          value={quickNote}
          onChange={(e) => setQuickNote(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void handleQuickNote()}
          placeholder="Write a note..."
          className="flex-1 rounded-full border border-[#E5DED2] bg-white/95 px-4 py-2 text-[12px] font-medium text-[#172B24] placeholder-[#5B6E65] shadow-2xs"
        />
        <button
          type="button"
          onClick={() => void handleQuickNote()}
          aria-label="Save quick note"
          className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#172B24] text-[18px] font-bold text-[#FBF9F5] shadow-xs hover:bg-[#2E7D5B]"
        >
          +
        </button>
      </div>
    </div>
  );
}
