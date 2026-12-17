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
        <div role="alert" className="rounded-2xl border border-[#E07A5F] bg-[#F3C4AE]/40 p-2.5 text-[12px]">
          {err}
        </div>
      )}

      <section className="rounded-[24px] bg-[#FDE2D2]/85 p-4 text-center shadow-xs">
        <span className="inline-block rounded-full bg-white/90 px-3 py-0.5 text-[11px] font-bold text-[#5B6E65]">
          {state.mode.replace(/_/g, " ")} · {state.status}
        </span>
        <div
          aria-live="polite"
          className="tabular-nums my-2 text-5xl font-extrabold tracking-tight text-[#172B24]"
        >
          {formatDuration(displaySecs)}
        </div>

        <input
          type="text"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="What are you studying?"
          className="mb-3 w-full rounded-full border border-[#E5DED2] bg-white/95 px-4 py-1.5 text-[12px] font-medium text-[#172B24] placeholder-[#5B6E65]"
        />

        <div className="flex gap-2">
          {state.status === "running" || state.status === "paused" ? (
            <button
              type="button"
              onClick={() => void handlePauseResume()}
              className="flex-1 cursor-pointer rounded-full bg-[#172B24] py-2 text-[12px] font-bold text-[#FBF9F5]"
            >
              {state.status === "running" ? "Pause" : "Resume"}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void startMode("pomodoro_work")}
              className="flex-1 cursor-pointer rounded-full bg-[#172B24] py-2 text-[12px] font-bold text-[#FBF9F5]"
            >
              Start 25m
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleReset()}
            className="cursor-pointer rounded-full border border-[#E5DED2] bg-white/90 px-4 py-2 text-[12px] font-bold text-[#172B24]"
          >
            Reset
          </button>
        </div>
      </section>

      {/* Circular & Pill Preset Bubbles */}
      <section className="rounded-[24px] bg-[#F3EFE7]/95 p-3 shadow-xs">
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
              className="flex h-12 w-12 cursor-pointer items-center justify-center rounded-full border border-[#E5DED2] bg-white/95 text-[12px] font-bold text-[#172B24] shadow-2xs hover:bg-[#FDE2D2]"
            >
              {txt as string}
            </button>
          ))}
          <button
            type="button"
            onClick={() => void startMode("stopwatch")}
            className="flex-1 cursor-pointer rounded-full border border-[#E5DED2] bg-[#DDF3E4] py-3 text-[12px] font-bold text-[#172B24] shadow-2xs hover:bg-[#CBEAD4]"
          >
            Stopwatch
          </button>
        </div>

        <div className="mt-2.5 flex gap-2">
          <input
            type="number"
            min={1}
            max={240}
            value={customMinutes}
            onChange={(e) => setCustomMinutes(e.target.value)}
            aria-label="Custom minutes"
            className="tabular-nums w-20 rounded-full border border-[#E2D9CB] bg-[#FBF7F0] px-3 py-1 text-center text-[12px] font-semibold"
          />
          <button
            type="button"
            onClick={() => {
              const mins = Math.max(1, Number(customMinutes) || 10);
              void startMode("custom", mins * 60);
            }}
            className="flex-1 cursor-pointer rounded-full border border-[#E2D9CB] bg-[#E6F0EA] py-1 text-[12px] font-semibold text-[#1F3A2B] hover:bg-[#F3C4AE]"
          >
            Start Custom (min)
          </button>
        </div>
      </section>

      {/* Recent Sessions */}
      <section className="rounded-3xl border border-[#E2D9CB] bg-[#F4ECE0] p-3">
        <div className="mb-1.5 text-[11px] font-semibold text-[#5C6F63]">Daily Growth</div>
        {sessions.length === 0 ? (
          <p className="text-[12px] text-[#5C6F63]">Complete a sprint to log your study streak.</p>
        ) : (
          <div className="grid grid-cols-2 gap-1.5">
            {sessions.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between rounded-full border border-[#E2D9CB] bg-[#FBF7F0] px-3 py-1 text-[11px]"
              >
                <span className="truncate font-medium">
                  {s.label ?? s.mode.replace(/_/g, " ")}
                </span>
                <span className="tabular-nums text-[#3D7A5A]">{formatDuration(s.actualSecs)}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
