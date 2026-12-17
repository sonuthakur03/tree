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
        rule: {
          kind,
          value: value.trim(),
          mode: "blocklist",
          enabled: true,
        },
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
        const domains = rules
          .filter((r) => r.enabled && r.kind === "domain")
          .map((r) => r.value);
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
    await invoke("settings_update", {
      patch: { screenshotDir: snapDir.trim() || null },
    });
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
        <div role="alert" className="border border-[#E5A93C]/50 bg-[#191B1F] p-2 text-[12px]">
          {err}
        </div>
      )}
      {snapMsg && (
        <div className="border border-[#272A30] bg-[#191B1F] px-2 py-1 text-[11px] text-[#E5A93C]">
          {snapMsg}
        </div>
      )}

      {/* Focus Session Control */}
      <section className="space-y-2 border border-[#272A30] bg-[#191B1F] p-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[12px] font-medium text-[#ECEEF2]">
            Focus Mode: {focusState.active ? "ACTIVE" : "OFF"}
          </span>
          <input
            type="number"
            min={1}
            max={240}
            value={durationMins}
            onChange={(e) => setDurationMins(e.target.value)}
            aria-label="Focus duration minutes"
            className="tabular-nums w-16 border border-[#272A30] bg-[#111214] px-2 py-0.5 text-[12px]"
          />
        </div>
        <button
          type="button"
          onClick={() => void handleToggleFocus()}
          className={`w-full border py-1.5 text-[12px] font-medium ${
            focusState.active
              ? "border-[#E5A93C] bg-[#E5A93C] text-[#111214]"
              : "border-[#E5A93C] bg-[#E5A93C]/15 text-[#ECEEF2]"
          }`}
        >
          {focusState.active ? "Stop Focus Mode" : "Start Focus Mode"}
        </button>
      </section>

      {/* Block Rules */}
      <section className="space-y-1.5 border border-[#272A30] bg-[#191B1F] p-2">
        <div className="text-[11px] font-medium text-[#8B92A0]">
          Blocked Apps & Chrome/Brave Domains
        </div>
        <div className="flex gap-1">
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as FocusRuleKind)}
            className="border border-[#272A30] bg-[#111214] px-1.5 py-1 text-[11px] text-[#ECEEF2]"
          >
            <option value="domain">Domain</option>
            <option value="app">App .exe</option>
          </select>
          <input
            type="text"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={kind === "domain" ? "youtube.com" : "discord.exe"}
            className="flex-1 border border-[#272A30] bg-[#111214] px-2 py-1 text-[12px] text-[#ECEEF2]"
          />
          <button
            type="button"
            onClick={() => void handleAddRule()}
            className="border border-[#272A30] bg-[#111214] px-2 py-1 text-[11px] hover:border-[#E5A93C]"
          >
            Add
          </button>
        </div>

        {rules.length === 0 ? (
          <p className="text-[11px] text-[#8B92A0]">
            Add domains (for Chrome/Brave extension) or .exe app names to block.
          </p>
        ) : (
          <ul className="space-y-1">
            {rules.map((r) => (
              <li
                key={r.id}
                className="flex items-center justify-between border-b border-[#272A30]/60 py-1 text-[12px] last:border-b-0"
              >
                <span className="truncate">
                  <span className="mr-1.5 text-[10px] text-[#8B92A0]">[{r.kind}]</span>
                  {r.value}
                </span>
                <button
                  type="button"
                  onClick={() => void handleDeleteRule(r.id)}
                  className="text-[#8B92A0] hover:text-[#ECEEF2]"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Screenshot Capture */}
      <section className="space-y-1.5 border border-[#272A30] bg-[#191B1F] p-2">
        <div className="flex gap-1.5">
          <input
            type="text"
            value={snapDir}
            onChange={(e) => setSnapDir(e.target.value)}
            placeholder="Default: Pictures/TreeSnaps"
            className="flex-1 border border-[#272A30] bg-[#111214] px-2 py-1 text-[11px] text-[#ECEEF2]"
          />
          <button
            type="button"
            onClick={() => void handleSaveSnapDir()}
            className="border border-[#272A30] bg-[#111214] px-2 py-1 text-[11px]"
          >
            Set Dir
          </button>
        </div>
        <button
          type="button"
          onClick={() => void handleScreenshot()}
          className="w-full border border-[#272A30] bg-[#111214] py-1.5 text-[12px] hover:border-[#E5A93C]"
        >
          Capture Screenshot PNG
        </button>
      </section>
    </div>
  );
}
