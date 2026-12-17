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
    invoke<TimerSession[]>("timer_list_sessions", { limit: 8 })
      .then(setSessions)
      .catch(() => {});

    const unTick = listen<TimerState>("timer-tick", (ev) => setState(ev.payload));
    const unDone = listen<TimerSession>("timer-completed", (ev) => {
      setSessions((prev) => [ev.payload, ...prev].slice(0, 8));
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
    try {
      setErr(null);
      if (state.status === "running") {
        setState(await invoke<TimerState>("timer_pause"));
      } else if (state.status === "paused") {
        setState(await invoke<TimerState>("timer_resume"));
      }
    } catch (e) {
      setErr(String(e));
    }
  }

  async function handleReset() {
    try {
      setErr(null);
      setState(await invoke<TimerState>("timer_reset"));
    } catch (e) {
      setErr(String(e));
    }
  }

  const displaySecs =
    state.targetSecs !== null
      ? Math.max(0, state.targetSecs - state.elapsedSecs)
      : state.elapsedSecs;

  return (
    <div className="space-y-3">
      {err && (
        <div role="alert" className="border border-[#E5A93C]/50 bg-[#191B1F] p-2 text-[12px]">
          {err}
        </div>
      )}

      {/* Main Countdown / Stopwatch */}
      <section className="border border-[#272A30] bg-[#191B1F] p-3 text-center">
        <div className="text-[11px] text-[#8B92A0]">
          {state.mode.replace(/_/g, " ")} · {state.status}
        </div>
        <div
          aria-live="polite"
          className="tabular-nums my-2 text-4xl font-semibold tracking-tight text-[#ECEEF2]"
        >
          {formatDuration(displaySecs)}
        </div>

        <input
          type="text"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Session label (optional)"
          className="mb-2.5 w-full border border-[#272A30] bg-[#111214] px-2.5 py-1.5 text-[12px] text-[#ECEEF2] placeholder-[#8B92A0]"
        />

        <div className="grid grid-cols-3 gap-1.5">
          {state.status === "running" || state.status === "paused" ? (
            <button
              type="button"
              onClick={() => void handlePauseResume()}
              className="col-span-2 border border-[#E5A93C] bg-[#E5A93C]/15 py-1.5 text-[12px] font-medium text-[#ECEEF2]"
            >
              {state.status === "running" ? "Pause" : "Resume"}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void startMode("pomodoro_work")}
              className="col-span-2 border border-[#E5A93C] bg-[#E5A93C]/15 py-1.5 text-[12px] font-medium text-[#ECEEF2]"
            >
              Start 25m
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleReset()}
            className="border border-[#272A30] bg-[#111214] py-1.5 text-[12px] text-[#8B92A0] hover:text-[#ECEEF2]"
          >
            Reset
          </button>
        </div>
      </section>

      {/* Presets & Custom */}
      <section className="border border-[#272A30] bg-[#191B1F] p-2.5">
        <div className="mb-2 text-[11px] font-medium text-[#8B92A0]">Presets</div>
        <div className="grid grid-cols-4 gap-1.5">
          <button
            type="button"
            onClick={() => void startMode("pomodoro_work")}
            className="border border-[#272A30] bg-[#111214] py-1 text-[11px] hover:border-[#E5A93C]"
          >
            25m
          </button>
          <button
            type="button"
            onClick={() => void startMode("pomodoro_short_break")}
            className="border border-[#272A30] bg-[#111214] py-1 text-[11px] hover:border-[#E5A93C]"
          >
            5m
          </button>
          <button
            type="button"
            onClick={() => void startMode("pomodoro_long_break")}
            className="border border-[#272A30] bg-[#111214] py-1 text-[11px] hover:border-[#E5A93C]"
          >
            15m
          </button>
          <button
            type="button"
            onClick={() => void startMode("stopwatch")}
            className="border border-[#272A30] bg-[#111214] py-1 text-[11px] hover:border-[#E5A93C]"
          >
            Count Up
          </button>
        </div>

        <div className="mt-2 flex gap-1.5">
          <input
            type="number"
            min={1}
            max={240}
            value={customMinutes}
            onChange={(e) => setCustomMinutes(e.target.value)}
            aria-label="Custom minutes"
            className="tabular-nums w-20 border border-[#272A30] bg-[#111214] px-2 py-1 text-[12px] text-[#ECEEF2]"
          />
          <button
            type="button"
            onClick={() => {
              const mins = Math.max(1, Number(customMinutes) || 10);
              void startMode("custom", mins * 60);
            }}
            className="flex-1 border border-[#272A30] bg-[#111214] py-1 text-[12px] text-[#ECEEF2] hover:border-[#E5A93C]"
          >
            Start Custom (min)
          </button>
        </div>
      </section>

      {/* Recent Completed Sessions */}
      <section className="border border-[#272A30] bg-[#191B1F] p-2.5">
        <div className="mb-1.5 text-[11px] font-medium text-[#8B92A0]">Recent Sessions</div>
        {sessions.length === 0 ? (
          <p className="text-[12px] text-[#8B92A0]">
            Complete a timer sprint to log your study history.
          </p>
        ) : (
          <ul className="space-y-1">
            {sessions.map((s) => (
              <li
                key={s.id}
                className="flex items-center justify-between border-b border-[#272A30]/60 py-1 text-[12px] last:border-b-0"
              >
                <span className="truncate text-[#ECEEF2]">
                  {s.label ?? s.mode.replace(/_/g, " ")}
                </span>
                <span className="tabular-nums text-[#8B92A0]">
                  {formatDuration(s.actualSecs)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
