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
    <div className="space-y-2.5">
      {err && (
        <div role="alert" className="rounded-2xl border border-[#E07A5F] bg-[#F3C4AE]/40 p-2 text-[12px]">
          {err}
        </div>
      )}
      {snapMsg && (
        <div className="rounded-full border border-[#3D7A5A]/40 bg-[#E6F0EA] px-3 py-1 text-[11px] font-medium">
          {snapMsg}
        </div>
      )}

      <section className="space-y-2 rounded-3xl border border-[#E2D9CB] bg-[#F9E4B7]/75 p-3">
        <div className="flex items-center justify-between">
          <span className="text-[13px] font-bold">
            Focus Mode: {focusState.active ? "ACTIVE" : "OFF"}
          </span>
          <input
            type="number"
            min={1}
            max={240}
            value={durationMins}
            onChange={(e) => setDurationMins(e.target.value)}
            aria-label="Focus duration minutes"
            className="tabular-nums w-16 rounded-full border border-[#E2D9CB] bg-[#FBF7F0] px-2.5 py-0.5 text-center text-[12px] font-semibold"
          />
        </div>
        <button
          type="button"
          onClick={() => void handleToggleFocus()}
          className={`w-full cursor-pointer rounded-full py-2 text-[12px] font-semibold ${
            focusState.active
              ? "bg-[#E07A5F] text-[#FBF7F0]"
              : "bg-[#3D7A5A] text-[#FBF7F0]"
          }`}
        >
          {focusState.active ? "Stop Focus Mode" : "Start Focus Mode"}
        </button>
      </section>

      <section className="space-y-2 rounded-3xl border border-[#E2D9CB] bg-[#F4ECE0] p-3">
        <div className="text-[11px] font-semibold text-[#5C6F63]">
          Blocked Apps & Chrome/Brave Domains
        </div>
        <div className="flex gap-1.5">
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as FocusRuleKind)}
            className="rounded-full border border-[#E2D9CB] bg-[#FBF7F0] px-2.5 py-1 text-[11px]"
          >
            <option value="domain">Domain</option>
            <option value="app">App .exe</option>
          </select>
          <input
            type="text"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={kind === "domain" ? "youtube.com" : "discord.exe"}
            className="flex-1 rounded-full border border-[#E2D9CB] bg-[#FBF7F0] px-3 py-1 text-[12px]"
          />
          <button
            type="button"
            onClick={() => void handleAddRule()}
            className="cursor-pointer rounded-full bg-[#F9E4B7] px-3 py-1 text-[11px] font-semibold"
          >
            + Add
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {rules.map((r) => (
            <span
              key={r.id}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E2D9CB] bg-[#FBF7F0] px-3 py-1 text-[11px]"
            >
              <span className="text-[10px] font-semibold text-[#5C6F63]">{r.kind}</span>
              <span>{r.value}</span>
              <button
                type="button"
                onClick={() => void handleDeleteRule(r.id)}
                className="cursor-pointer text-[#5C6F63] hover:text-[#1F3A2B]"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      </section>

      <section className="space-y-2 rounded-3xl border border-[#E2D9CB] bg-[#F4ECE0] p-3">
        <div className="flex gap-1.5">
          <input
            type="text"
            value={snapDir}
            onChange={(e) => setSnapDir(e.target.value)}
            placeholder="Default: Pictures/TreeSnaps"
            className="flex-1 rounded-full border border-[#E2D9CB] bg-[#FBF7F0] px-3 py-1 text-[11px]"
          />
          <button
            type="button"
            onClick={() => void handleSaveSnapDir()}
            className="cursor-pointer rounded-full border border-[#E2D9CB] bg-[#F9E4B7] px-3 py-1 text-[11px] font-semibold"
          >
            Set Dir
          </button>
        </div>
        <button
          type="button"
          onClick={() => void handleScreenshot()}
          className="w-full cursor-pointer rounded-full border border-[#E2D9CB] bg-[#E6F0EA] py-1.5 text-[12px] font-semibold text-[#1F3A2B] hover:bg-[#F3C4AE]"
        >
          Capture Screenshot PNG
        </button>
      </section>
    </div>
  );
}
