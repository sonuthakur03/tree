import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type {
  AppSettings,
  FocusRule,
  FocusRuleKind,
  FocusState,
  ScreenshotResult,
} from "../types/ipc";

interface Props {
  focusState: FocusState;
  onFocusChange: (next: FocusState) => void;
}

export function FocusPanel({ focusState, onFocusChange }: Props) {
  const [rules, setRules] = useState<FocusRule[]>([]);
  const [kind, setKind] = useState<FocusRuleKind>("domain");
  const [value, setValue] = useState("");
  const [durationMins, setDurationMins] = useState("25");
  const [snapDir, setSnapDir] = useState("");
  const [snapMsg, setSnapMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function loadRules() {
    const [rList, settings] = await Promise.all([
      invoke<FocusRule[]>("focus_list_rules"),
      invoke<AppSettings>("settings_get"),
    ]);
    setRules(rList);
    setSnapDir(settings.screenshotDir ?? "");
  }

  useEffect(() => {
    void loadRules();
  }, []);

  async function handleAddRule() {
    if (!value.trim()) return;
    try {
      setErr(null);
      await invoke("focus_save_rule", {
        rule: { kind, value: value.trim(), mode: "blocklist", enabled: true },
      });
      setValue("");
      await loadRules();
    } catch (e) {
      setErr(String(e));
    }
  }

  async function handleDeleteRule(id: number) {
    await invoke("focus_delete_rule", { id });
    await loadRules();
  }

  async function handleToggleFocus() {
    try {
      setErr(null);
      if (focusState.active) {
        onFocusChange(await invoke<FocusState>("focus_stop"));
      } else {
        const apps = rules.filter((r) => r.enabled && r.kind === "app").map((r) => r.value);
        const domains = rules.filter((r) => r.enabled && r.kind === "domain").map((r) => r.value);
        const next = await invoke<FocusState>("focus_start", {
          config: {
            mode: "blocklist",
            durationMins: Math.max(1, Number(durationMins) || 25),
            apps,
            domains,
          },
        });
        onFocusChange(next);
      }
    } catch (e) {
      setErr(typeof e === "object" && e && "message" in e ? String((e as { message: string }).message) : String(e));
    }
  }

  async function handleSaveSnapDir() {
    await invoke("settings_update", { patch: { screenshotDir: snapDir.trim() || null } });
    setSnapMsg("Screenshot folder updated");
  }

  async function handleScreenshot() {
    try {
      setErr(null);
      const res = await invoke<ScreenshotResult>("capture_region_screenshot", {});
      setSnapMsg(`Saved ${res.width}×${res.height} PNG`);
    } catch (e) {
      setErr(typeof e === "object" && e && "message" in e ? String((e as { message: string }).message) : String(e));
    }
  }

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
      {snapMsg && (
        <div className="rounded-full border border-[#3D7A5A]/45 bg-[#3D7A5A]/15 px-3.5 py-1.5 text-[11px] font-semibold text-[var(--text-main)]">
          {snapMsg}
        </div>
      )}

      <section className="space-y-2.5 rounded-3xl border border-[var(--border-warm)] bg-[var(--bg-card)] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] font-extrabold text-[var(--text-main)]">
            Focus Mode: {focusState.active ? "ACTIVE" : "OFF"}
          </span>
          <input
            type="number"
            min={1}
            max={240}
            value={durationMins}
            onChange={(e) => setDurationMins(e.target.value)}
            aria-label="Focus duration minutes"
            className="tabular-nums h-9 w-20 rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] px-3 text-center text-[12px] font-bold text-[var(--text-main)] focus:border-[#3D7A5A] focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => void handleToggleFocus()}
          className={`h-10 w-full cursor-pointer rounded-full text-[13px] font-bold text-[#FBF7F0] transition-transform active:scale-[0.98] ${
            focusState.active
              ? "bg-[#E07A5F] hover:brightness-95"
              : "bg-[#3D7A5A] hover:bg-[#2F6347]"
          }`}
        >
          {focusState.active ? "Stop Focus Mode" : "Start Focus Mode"}
        </button>
      </section>

      <section className="space-y-2.5 rounded-3xl border border-[var(--border-warm)] bg-[var(--bg-card)] p-3.5">
        <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
          Blocked Apps & Chrome/Brave Domains
        </div>
        <div className="flex gap-2">
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as FocusRuleKind)}
            className="h-9 rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] px-3 text-[12px] font-medium text-[var(--text-main)] focus:border-[#3D7A5A] focus:outline-none"
          >
            <option value="domain">Domain</option>
            <option value="app">App .exe</option>
          </select>
          <input
            type="text"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void handleAddRule()}
            placeholder={kind === "domain" ? "youtube.com" : "discord.exe"}
            className="h-9 flex-1 rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] px-3.5 text-[12px] text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:border-[#3D7A5A] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void handleAddRule()}
            className="h-9 shrink-0 cursor-pointer rounded-full bg-[#E8C574] px-4 text-[12px] font-bold text-[#172B24] transition-transform hover:brightness-95 active:scale-95"
          >
            + Add
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {rules.map((r) => (
            <span
              key={r.id}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] pl-3 pr-1 text-[11px] text-[var(--text-main)]"
            >
              <span className="text-[10px] font-bold text-[var(--text-muted)]">{r.kind}</span>
              <span className="font-medium">{r.value}</span>
              <button
                type="button"
                onClick={() => void handleDeleteRule(r.id)}
                aria-label={`Delete rule ${r.value}`}
                className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-sm text-[var(--text-muted)] hover:bg-[#E07A5F]/20 hover:text-[#E07A5F]"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      </section>

      <section className="space-y-2.5 rounded-3xl border border-[var(--border-warm)] bg-[var(--bg-card)] p-3.5">
        <div className="flex gap-2">
          <input
            type="text"
            value={snapDir}
            onChange={(e) => setSnapDir(e.target.value)}
            placeholder="Default: Pictures/TreeSnaps"
            className="h-9 flex-1 rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] px-3.5 text-[12px] text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:border-[#3D7A5A] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void handleSaveSnapDir()}
            className="h-9 shrink-0 cursor-pointer rounded-full bg-[#E8C574] px-4 text-[12px] font-bold text-[#172B24] transition-transform hover:brightness-95 active:scale-95"
          >
            Set Dir
          </button>
        </div>
        <button
          type="button"
          onClick={() => void handleScreenshot()}
          className="h-10 w-full cursor-pointer rounded-full border border-[#3D7A5A]/45 bg-[#3D7A5A]/15 text-[12px] font-bold text-[var(--text-main)] transition-colors hover:bg-[#3D7A5A]/25"
        >
          Capture Screenshot PNG
        </button>
      </section>
    </div>
  );
}
