import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { FocusState, NoteClipEvent, NoteMeta, PlaybackState, TimerState } from "../types/ipc";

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
    const unClip = listen<NoteClipEvent>("notes-clip-saved", (ev) => {
      if (ev.payload.preview) setLatestNote(ev.payload.preview);
    });
    return () => {
      unTick.then((f) => f());
      unClip.then((f) => f());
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

  async function toggleShuffle() {
    onPlaybackChange(await invoke<PlaybackState>("music_toggle_shuffle"));
  }

  async function handleQuickNote() {
    const clean = quickNote.trim();
    if (!clean) return;
    try {
      await invoke("notes_append_clip", { text: clean, sourceHint: "Quick Bento" });
      setLatestNote(clean);
      setQuickNote("");
      setToast("Saved to inbox.md");
      setTimeout(() => setToast(null), 2200);
    } catch (e) {
      const msg = typeof e === "object" && e && "message" in e ? String((e as { message: string }).message) : String(e);
      setToast(`Save failed: ${msg}`);
      setTimeout(() => setToast(null), 3500);
    }
  }

  async function toggleQuickFocus() {
    if (focusState.active) {
      onFocusChange(await invoke<FocusState>("focus_stop"));
    } else {
      onNavigate("focus");
    }
  }

  const total = timer.targetSecs ?? 1500;
  const remaining =
    timer.targetSecs !== null ? Math.max(0, total - timer.elapsedSecs) : timer.elapsedSecs;
  const progress = total > 0 ? Math.min(1, timer.elapsedSecs / total) : 0;
  const circumference = 2 * Math.PI * 50;
  const strokeDashoffset = circumference * (1 - progress);

  const track = playback.currentTrack;

  return (
    <div className="space-y-3.5">
      {toast && (
        <div className="rounded-full bg-[var(--bg-mint)] px-3 py-1.5 text-center text-[12px] font-bold">
          {toast}
        </div>
      )}

      {/* Big Playing Music Hero Card when a track is loaded */}
      {track ? (
        <section className="overflow-hidden rounded-[24px] bg-[var(--bg-mint)] shadow-xs">
          <div className="relative h-36 w-full overflow-hidden bg-[#1D352B]">
            {track.thumbnailUrl ? (
              <img
                src={track.thumbnailUrl}
                alt={track.title}
                className="h-full w-full object-cover opacity-90"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#2E7D5B] to-[#172B24]">
                <div className="h-16 w-16 rounded-full border-4 border-[#8AD1A8]/60 bg-[#172B24]" />
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
            <div className="absolute bottom-2.5 left-3.5 right-3.5 text-white">
              <div className="truncate text-[14px] font-extrabold">{track.title}</div>
              <div className="flex items-center justify-between text-[11px] text-white/85">
                <span className="truncate">{track.artist}</span>
                <span className="tabular-nums ml-2 shrink-0">{formatDuration(playback.positionSecs)}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between px-3.5 py-2.5">
            <button
              type="button"
              onClick={() => void toggleShuffle()}
              title="Toggle Shuffle"
              className={`h-9 cursor-pointer rounded-full px-3 text-[11px] font-bold ${
                playback.shuffle
                  ? "bg-[var(--text-main)] text-[var(--bg-shell)]"
                  : "bg-[var(--bg-card-alt)] text-[var(--text-main)]"
              }`}
            >
              {playback.shuffle ? "Shuffle ON" : "Shuffle"}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate("music")}
                className="h-9 cursor-pointer rounded-full bg-[var(--bg-card-alt)] px-3 text-[11px] font-bold"
              >
                Queue ({playback.queue.length})
              </button>
              <button
                type="button"
                onClick={() => void togglePlay()}
                aria-label="Play or pause"
                className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-[var(--text-main)] text-[13px] font-bold text-[var(--bg-shell)] shadow-xs"
              >
                {playback.status === "playing" ? "❚❚" : "▶"}
              </button>
              <button
                type="button"
                disabled={playback.queue.length === 0}
                onClick={() =>
                  void invoke("music_queue_next")
                    .then((s) => onPlaybackChange(s as PlaybackState))
                    .catch(() => {})
                }
                aria-label="Next track"
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[var(--bg-card-alt)] text-[12px] font-extrabold disabled:opacity-40"
              >
                ››
              </button>
            </div>
          </div>
        </section>
      ) : (
        <section className="flex items-center justify-between rounded-[24px] bg-[var(--bg-mint)] p-3.5 shadow-xs">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#2E7D5B]">
              <div className="h-5 w-5 rounded-full bg-[#8AD1A8]" />
            </div>
            <div className="min-w-0">
              <div className="text-[13px] font-extrabold">Music in full bloom</div>
              <div className="text-[11px] text-[var(--text-muted)]">
                Search YT Music or play offline MP3s
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("music")}
            className="h-9 shrink-0 cursor-pointer rounded-full bg-[var(--text-main)] px-4 text-[12px] font-bold text-[var(--bg-shell)]"
          >
            Open
          </button>
        </section>
      )}

      {/* Circular Timer Ring + Pop-a-Bubble Time Circles */}
      <section className="flex items-center justify-between gap-3 px-1">
        <div className="relative flex h-32 w-32 shrink-0 items-center justify-center">
          <svg className="h-32 w-32 -rotate-90" viewBox="0 0 120 120" aria-hidden="true">
            <circle
              cx="60"
              cy="60"
              r="50"
              fill="var(--bg-card-alt)"
              stroke="var(--accent-warm)"
              strokeOpacity="0.25"
              strokeWidth="8"
            />
            <circle
              cx="60"
              cy="60"
              r="50"
              fill="none"
              stroke="var(--accent-warm)"
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="tabular-nums text-[22px] font-extrabold tracking-tight">
              {formatDuration(remaining)}
            </span>
            <button
              type="button"
              onClick={() => void toggleTimer()}
              className="mt-1 h-8 cursor-pointer rounded-full bg-[var(--text-main)] px-4 text-[11px] font-bold text-[var(--bg-shell)] hover:opacity-90"
            >
              {timer.status === "running" ? "Pause" : timer.status === "paused" ? "Resume" : "Start"}
            </button>
          </div>
        </div>

        <div className="flex-1">
          <div className="mb-2 text-[12px] font-bold">Pop a bubble to set time</div>
          <div className="flex flex-wrap gap-2">
            {[5, 15, 25, 50].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => void startBubbleMinutes(m)}
                className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] text-[12px] font-bold shadow-xs transition-transform hover:scale-105 hover:bg-[var(--bg-peach)]"
              >
                {m}m
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 2-Column Pastel Bento Tiles */}
      <section className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => onNavigate("notes")}
          className="cursor-pointer rounded-[24px] bg-[var(--bg-lavender)] p-3.5 text-left shadow-xs transition-transform hover:scale-[1.01]"
        >
          <div className="text-[13px] font-extrabold">Quick note</div>
          <p className="mt-1.5 line-clamp-3 text-[11px] font-medium leading-relaxed text-[var(--text-muted)]">
            {latestNote}
          </p>
        </button>

        <div className="flex flex-col justify-between rounded-[24px] bg-[var(--bg-butter)] p-3.5 shadow-xs">
          <div className="text-[13px] font-extrabold">Focus & AI</div>
          <div className="mt-2 space-y-1.5 text-[11px] font-bold text-[var(--text-main)]">
            <button
              type="button"
              onClick={() => void toggleQuickFocus()}
              className="flex h-8 w-full cursor-pointer items-center gap-2 rounded-full bg-[var(--bg-card-alt)]/75 px-3 text-left hover:bg-[var(--bg-card-alt)]"
            >
              <span
                className={`inline-block h-2.5 w-2.5 rounded-full ${
                  focusState.active ? "bg-[var(--accent-warm)]" : "bg-[var(--accent-primary)]"
                }`}
              />
              <span>{focusState.active ? "Focus Active" : "Start Focus"}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate("ai")}
              className="flex h-8 w-full cursor-pointer items-center gap-2 rounded-full bg-[var(--bg-card-alt)]/75 px-3 text-left hover:bg-[var(--bg-card-alt)]"
            >
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-[var(--accent-primary)]" />
              <span>Ask AI Assistant</span>
            </button>
          </div>
        </div>
      </section>

      {/* Quick Note Pill Input (clean outer ring, zero inner box) */}
      <div className="flex items-center gap-2">
        <div className="flex min-w-0 flex-1 items-center rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] px-4 py-1.5 shadow-2xs focus-within:ring-2 focus-within:ring-[var(--accent-warm)]">
          <input
            type="text"
            value={quickNote}
            onChange={(e) => setQuickNote(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void handleQuickNote()}
            placeholder="Write a note..."
            className="w-full bg-transparent text-[12px] font-medium text-[var(--text-main)] placeholder-[var(--text-muted)]"
          />
        </div>
        <button
          type="button"
          onClick={() => void handleQuickNote()}
          aria-label="Save quick note"
          className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--text-main)] text-[18px] font-bold text-[var(--bg-shell)] shadow-xs hover:opacity-90"
        >
          +
        </button>
      </div>
    </div>
  );
}
