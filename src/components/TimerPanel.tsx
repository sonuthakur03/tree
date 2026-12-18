import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { loadAlarms, playBellChime, saveAlarms, type AlarmItem } from "../utils/chime";
import type { TimerMode, TimerSession, TimerState } from "../types/ipc";

function formatDuration(totalSecs: number): string {
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function TimerPanel() {
  const [view, setView] = useState<"clock" | "alarm">("clock");
  const [nowStr, setNowStr] = useState(() =>
    new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
  );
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
  const [alarms, setAlarms] = useState<AlarmItem[]>(() => loadAlarms());
  const [alarmTime, setAlarmTime] = useState("07:00");
  const [alarmLabel, setAlarmLabel] = useState("");
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    invoke<TimerState>("timer_get_state").then(setState).catch(() => {});
    invoke<TimerSession[]>("timer_list_sessions", { limit: 6 })
      .then(setSessions)
      .catch(() => {});

    const clockTick = setInterval(() => {
      setNowStr(
        new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
      );
      setAlarms(loadAlarms());
    }, 1000);

    const unTick = listen<TimerState>("timer-tick", (ev) => setState(ev.payload));
    const unDone = listen<TimerSession>("timer-completed", (ev) => {
      setSessions((prev) => [ev.payload, ...prev].slice(0, 6));
    });

    return () => {
      clearInterval(clockTick);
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

  function handleAddAlarm() {
    if (!alarmTime) return;
    const item: AlarmItem = {
      id: `alarm-${Date.now()}`,
      time: alarmTime,
      label: alarmLabel.trim() || "Study Alarm",
      enabled: true,
    };
    const next = [...alarms, item].sort((a, b) => a.time.localeCompare(b.time));
    setAlarms(next);
    saveAlarms(next);
    setAlarmLabel("");
  }

  function toggleAlarm(id: string) {
    const next = alarms.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a));
    setAlarms(next);
    saveAlarms(next);
  }

  function deleteAlarm(id: string) {
    const next = alarms.filter((a) => a.id !== id);
    setAlarms(next);
    saveAlarms(next);
  }

  const displaySecs =
    state.targetSecs !== null
      ? Math.max(0, state.targetSecs - state.elapsedSecs)
      : state.elapsedSecs;

  const totalSecs = state.targetSecs ?? 60;
  const progress =
    state.targetSecs !== null && totalSecs > 0
      ? Math.min(1, state.elapsedSecs / totalSecs)
      : (state.elapsedSecs % 60) / 60;

  const radius = 84;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - progress);
  const handAngleDeg = progress * 360;
  const activeAlarmCount = alarms.filter((a) => a.enabled).length;

  return (
    <div className="space-y-3">
      {/* Sub-view Switch: Clock Timer | Alarm */}
      <div className="grid grid-cols-2 gap-2 rounded-full border border-[var(--border-warm)] bg-[var(--bg-card)] p-1">
        <button
          type="button"
          onClick={() => setView("clock")}
          className={`h-9 cursor-pointer rounded-full text-[12px] font-bold transition-colors ${
            view === "clock"
              ? "bg-[#3D7A5A] text-[#FBF7F0]"
              : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
          }`}
        >
          Clock Timer
        </button>
        <button
          type="button"
          onClick={() => setView("alarm")}
          className={`h-9 cursor-pointer rounded-full text-[12px] font-bold transition-colors ${
            view === "alarm"
              ? "bg-[#E07A5F] text-[#FBF7F0]"
              : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
          }`}
        >
          Alarm ({activeAlarmCount})
        </button>
      </div>

      {err && (
        <div
          role="alert"
          className="rounded-2xl border border-[#E07A5F]/60 bg-[#E07A5F]/15 p-3 text-[12px] text-[var(--text-main)]"
        >
          {err}
        </div>
      )}

      {view === "clock" ? (
        <>
          <section className="rounded-[26px] border border-[var(--border-warm)] bg-[var(--bg-card)] p-4 text-center shadow-xs">
            <div className="mb-1 flex items-center justify-between text-[11px] font-bold text-[var(--text-muted)]">
              <span className="rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] px-3 py-0.5">
                {state.mode.replace(/_/g, " ")} · {state.status}
              </span>
              <span className="tabular-nums">{nowStr}</span>
            </div>

            {/* Analog + Progress Clock Face */}
            <div className="relative mx-auto my-2 flex h-52 w-52 items-center justify-center">
              <svg className="h-52 w-52" viewBox="0 0 220 220" aria-hidden="true">
                {/* Outer clock bezel */}
                <circle
                  cx="110"
                  cy="110"
                  r="96"
                  fill="var(--bg-card-alt)"
                  stroke="var(--border-warm)"
                  strokeWidth="3"
                />
                {/* 12 Hour & 60 Minute Tick Marks */}
                {Array.from({ length: 60 }).map((_, idx) => {
                  const isHour = idx % 5 === 0;
                  const angle = (idx * 6 * Math.PI) / 180;
                  const rOuter = 92;
                  const rInner = isHour ? 82 : 87;
                  const x1 = 110 + rInner * Math.sin(angle);
                  const y1 = 110 - rInner * Math.cos(angle);
                  const x2 = 110 + rOuter * Math.sin(angle);
                  const y2 = 110 - rOuter * Math.cos(angle);
                  return (
                    <line
                      key={idx}
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={isHour ? "var(--text-main)" : "var(--border-warm)"}
                      strokeWidth={isHour ? "2.4" : "1.2"}
                      strokeLinecap="round"
                    />
                  );
                })}
                {/* Progress Track & Sweep */}
                <g transform="rotate(-90 110 110)">
                  <circle
                    cx="110"
                    cy="110"
                    r={radius}
                    fill="none"
                    stroke="var(--border-warm)"
                    strokeOpacity="0.45"
                    strokeWidth="7"
                  />
                  <circle
                    cx="110"
                    cy="110"
                    r={radius}
                    fill="none"
                    stroke={state.mode === "stopwatch" ? "var(--accent-primary)" : "var(--accent-warm)"}
                    strokeWidth="7"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={strokeDashoffset}
                    className="transition-all duration-500"
                  />
                </g>
                {/* Rotating Clock Hand */}
                <g transform={`rotate(${handAngleDeg} 110 110)`}>
                  <line
                    x1="110"
                    y1="110"
                    x2="110"
                    y2="34"
                    stroke={state.mode === "stopwatch" ? "var(--accent-primary)" : "var(--accent-warm)"}
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    opacity="0.7"
                  />
                  <circle
                    cx="110"
                    cy="34"
                    r="4"
                    fill={state.mode === "stopwatch" ? "var(--accent-primary)" : "var(--accent-warm)"}
                  />
                </g>
              </svg>

              {/* Center Digital Readout */}
              <div className="absolute inset-0 flex flex-col items-center justify-center rounded-full">
                <div
                  aria-live="polite"
                  className="tabular-nums rounded-2xl bg-[var(--bg-card-alt)]/85 px-3 py-0.5 text-4xl font-extrabold tracking-tight text-[var(--text-main)]"
                >
                  {formatDuration(displaySecs)}
                </div>
                {state.label && (
                  <span className="mt-1 max-w-[120px] truncate text-[10px] font-bold text-[var(--text-muted)]">
                    {state.label}
                  </span>
                )}
              </div>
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
                    <span className="tabular-nums font-bold text-[var(--accent-primary)]">
                      {formatDuration(s.actualSecs)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      ) : (
        <section className="space-y-3 rounded-3xl border border-[var(--border-warm)] bg-[var(--bg-card)] p-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[14px] font-extrabold">Alarms</div>
              <div className="tabular-nums text-[11px] font-semibold text-[var(--text-muted)]">
                Current time: {nowStr}
              </div>
            </div>
            <button
              type="button"
              onClick={() => playBellChime()}
              className="h-8 cursor-pointer rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] px-3 text-[11px] font-bold hover:border-[#3D7A5A]"
            >
              Test Chime
            </button>
          </div>

          <div className="flex gap-2">
            <input
              type="time"
              value={alarmTime}
              onChange={(e) => setAlarmTime(e.target.value)}
              aria-label="Alarm time"
              className="tabular-nums h-9 rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] px-3 text-[12px] font-bold text-[var(--text-main)] focus:border-[#3D7A5A] focus:outline-none"
            />
            <input
              type="text"
              value={alarmLabel}
              onChange={(e) => setAlarmLabel(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleAddAlarm()}
              placeholder="Label (e.g. Revision)"
              className="h-9 min-w-0 flex-1 rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] px-3.5 text-[12px] text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:border-[#3D7A5A] focus:outline-none"
            />
            <button
              type="button"
              onClick={handleAddAlarm}
              className="h-9 shrink-0 cursor-pointer rounded-full bg-[#3D7A5A] px-4 text-[12px] font-bold text-[#FBF7F0]"
            >
              + Set
            </button>
          </div>

          {alarms.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-[var(--border-warm)] bg-[var(--bg-card-alt)] p-4 text-center text-[12px] text-[var(--text-muted)]">
              No alarms set yet. Pick a time above and Tree will chime even while you use other tabs.
            </p>
          ) : (
            <div className="space-y-2">
              {alarms.map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-card-alt)] px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="tabular-nums text-[16px] font-extrabold">{a.time}</div>
                    <div className="truncate text-[11px] text-[var(--text-muted)]">{a.label}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => toggleAlarm(a.id)}
                      className={`h-8 cursor-pointer rounded-full px-3 text-[11px] font-bold ${
                        a.enabled
                          ? "bg-[#3D7A5A] text-[#FBF7F0]"
                          : "border border-[var(--border-warm)] bg-[var(--bg-card)] text-[var(--text-muted)]"
                      }`}
                    >
                      {a.enabled ? "ON" : "OFF"}
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteAlarm(a.id)}
                      aria-label={`Delete alarm ${a.time}`}
                      className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-sm text-[var(--text-muted)] hover:bg-[#E07A5F]/20 hover:text-[#E07A5F]"
                    >
                      ×
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
