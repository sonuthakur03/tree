import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { TimerMode, TimerSession, TimerState } from "../types/ipc";

function formatDuration(totalSecs: number): string {
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function TimerPanel() {
  const [state, setState] = useState<TimerState>({
    mode: "pomodoro_work",
    status: "idle",
    elapsedSecs: 0,
    targetSecs: 1500,
    label: null,
  });
  const [sessions, setSessions] = useState<TimerSession[]>([]);
  const [customMinutes, setCustomMinutes] = useState("15");
  const [label, setLabel] = useState("");
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    invoke<TimerState>("timer_get_state").then(setState).catch(() => {});
    invoke<TimerSession[]>("timer_list_sessions", { limit: 6 })
      .then(setSessions)
      .catch(() => {});

    const unTick = listen<TimerState>("timer-tick", (ev) => setState(ev.payload));
    const unDone = listen<TimerSession>("timer-completed", (ev) => {
      setSessions((prev) => [ev.payload, ...prev].slice(0, 6));
    });

    return () => {
      unTick.then((f) => f());
      unDone.then((f) => f());
    };
  }, []);

  async function startMode(mode: TimerMode, durationSecs?: number) {
    try {
      setErr(null);
      const next = await invoke<TimerState>("timer_start", {
        req: { mode, durationSecs, label: label || undefined },
      });
      setState(next);
    } catch (e) {
      setErr(typeof e === "object" && e && "message" in e ? String((e as { message: string }).message) : String(e));
    }
  }

  async function handlePauseResume() {
    if (state.status === "running") {
      setState(await invoke<TimerState>("timer_pause"));
    } else if (state.status === "paused") {
      setState(await invoke<TimerState>("timer_resume"));
    }
  }

  async function handleReset() {
    setState(await invoke<TimerState>("timer_reset"));
  }

  const displaySecs =
    state.targetSecs !== null
      ? Math.max(0, state.targetSecs - state.elapsedSecs)
      : state.elapsedSecs;

  return (
    <div className="space-y-3">
      {err && (
        <div
          role="alert"
          className="rounded-2xl border border-[#E07A5F]/60 bg-[#E07A5F]/15 p-3 text-[12px] text-[var(--text-main)]"
        >
          {err}
        </div>
      )}

      <section className="rounded-[24px] border border-[var(--border-warm)] bg-[var(--bg-card)] p-4 text-center shadow-xs">
        <span className="inline-block rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] px-3 py-1 text-[11px] font-bold text-[var(--text-muted)]">
          {state.mode.replace(/_/g, " ")} · {state.status}
        </span>
        <div
          aria-live="polite"
          className="tabular-nums my-2.5 text-5xl font-extrabold tracking-tight text-[var(--text-main)]"
        >
          {formatDuration(displaySecs)}
        </div>

        <input
          type="text"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="What are you studying?"
          className="mb-3 h-9 w-full rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] px-4 text-[12px] font-medium text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:border-[#3D7A5A] focus:outline-none"
        />

        <div className="flex gap-2">
          {state.status === "running" || state.status === "paused" ? (
            <button
              type="button"
              onClick={() => void handlePauseResume()}
              className="h-10 flex-1 cursor-pointer rounded-full bg-[#3D7A5A] text-[13px] font-bold text-[#FBF7F0] transition-transform hover:bg-[#2F6347] active:scale-[0.98]"
            >
              {state.status === "running" ? "Pause" : "Resume"}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void startMode("pomodoro_work")}
              className="h-10 flex-1 cursor-pointer rounded-full bg-[#3D7A5A] text-[13px] font-bold text-[#FBF7F0] transition-transform hover:bg-[#2F6347] active:scale-[0.98]"
            >
              Start 25m
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleReset()}
            className="h-10 cursor-pointer rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] px-5 text-[13px] font-bold text-[var(--text-main)] transition-colors hover:border-[#3D7A5A]"
          >
            Reset
          </button>
        </div>
      </section>

      {/* Circular & Pill Preset Bubbles */}
      <section className="rounded-[24px] border border-[var(--border-warm)] bg-[var(--bg-card)] p-3.5 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          {[
            ["25m", () => void startMode("pomodoro_work")],
            ["5m", () => void startMode("pomodoro_short_break")],
            ["15m", () => void startMode("pomodoro_long_break")],
          ].map(([txt, fn]) => (
            <button
              key={txt as string}
              type="button"
              onClick={fn as () => void}
              className="flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] text-[12px] font-bold text-[var(--text-main)] shadow-2xs transition-colors hover:border-[#E07A5F] hover:bg-[#E07A5F]/15"
            >
              {txt as string}
            </button>
          ))}
          <button
            type="button"
            onClick={() => void startMode("stopwatch")}
            className="h-12 flex-1 cursor-pointer rounded-full border border-[#3D7A5A]/40 bg-[#3D7A5A]/15 text-[12px] font-bold text-[var(--text-main)] shadow-2xs transition-colors hover:bg-[#3D7A5A]/25"
          >
            Stopwatch
          </button>
        </div>

        <div className="mt-3 flex gap-2">
          <input
            type="number"
            min={1}
            max={240}
            value={customMinutes}
            onChange={(e) => setCustomMinutes(e.target.value)}
            aria-label="Custom minutes"
            className="tabular-nums h-9 w-20 rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] px-3 text-center text-[12px] font-bold text-[var(--text-main)] focus:border-[#3D7A5A] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => {
              const mins = Math.max(1, Number(customMinutes) || 10);
              void startMode("custom", mins * 60);
            }}
            className="h-9 flex-1 cursor-pointer rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] text-[12px] font-bold text-[var(--text-main)] transition-colors hover:border-[#3D7A5A] hover:bg-[#3D7A5A]/15"
          >
            Start Custom (min)
          </button>
        </div>
      </section>

      {/* Recent Sessions */}
      <section className="rounded-3xl border border-[var(--border-warm)] bg-[var(--bg-card)] p-3.5">
        <div className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
          Daily Growth
        </div>
        {sessions.length === 0 ? (
          <p className="text-[12px] text-[var(--text-muted)]">
            Complete a sprint to log your study streak.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {sessions.map((s) => (
              <div
                key={s.id}
                className="flex h-8 items-center justify-between rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] px-3 text-[11px] text-[var(--text-main)]"
              >
                <span className="truncate font-semibold">
                  {s.label ?? s.mode.replace(/_/g, " ")}
                </span>
                <span className="tabular-nums font-bold text-[#3D7A5A]">
                  {formatDuration(s.actualSecs)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
