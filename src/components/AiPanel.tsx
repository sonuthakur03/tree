import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type {
  AiErrorEvent,
  AiTokenEvent,
  AppSettings,
  ChatMessage,
  OllamaStatus,
} from "../types/ipc";

type Provider = "gemini" | "ollama";

export function AiPanel() {
  const [provider, setProvider] = useState<Provider>("gemini");
  const [geminiModel, setGeminiModel] = useState("gemini-2.5-flash");
  const [customModel, setCustomModel] = useState("");
  const [ollamaModel, setOllamaModel] = useState("qwen2.5:3b");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [hasKey, setHasKey] = useState(false);

  const [status, setStatus] = useState<OllamaStatus>({
    available: false,
    endpoint: "http://127.0.0.1:11434",
    models: [],
  });
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [prompt, setPrompt] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const activeReqRef = useRef<string | null>(null);

  async function initAi() {
    const [st, settings] = await Promise.all([
      invoke<OllamaStatus>("ai_health_check"),
      invoke<AppSettings>("settings_get"),
    ]);
    setStatus(st);
    setProvider(settings.aiProvider === "ollama" ? "ollama" : "gemini");
    setHasKey(Boolean(settings.geminiApiKey));
    if (settings.geminiApiKey) setApiKeyInput(settings.geminiApiKey);
    if (st.models.length > 0 && !st.models.includes(ollamaModel)) {
      setOllamaModel(st.models[0]);
    }
  }

  useEffect(() => {
    void initAi();

    const unTok = listen<AiTokenEvent>("ai-token", (ev) => {
      if (ev.payload.requestId !== activeReqRef.current) return;
      if (ev.payload.token) {
        setMessages((prev) => {
          const copy = [...prev];
          const last = copy[copy.length - 1];
          if (last && last.role === "assistant") {
            copy[copy.length - 1] = { ...last, content: last.content + ev.payload.token };
          }
          return copy;
        });
      }
      if (ev.payload.done) {
        setStreaming(false);
        activeReqRef.current = null;
      }
    });

    const unErr = listen<AiErrorEvent>("ai-error", (ev) => {
      if (ev.payload.requestId !== activeReqRef.current) return;
      setErr(ev.payload.error.message);
      setStreaming(false);
      activeReqRef.current = null;
    });

    return () => {
      unTok.then((f) => f());
      unErr.then((f) => f());
    };
  }, []);

  async function switchProvider(next: Provider) {
    setProvider(next);
    await invoke("settings_update", { patch: { aiProvider: next } });
  }

  async function saveApiKey() {
    await invoke("settings_update", { patch: { geminiApiKey: apiKeyInput.trim() } });
    setHasKey(Boolean(apiKeyInput.trim()));
  }

  async function handleSend() {
    const text = prompt.trim();
    if (!text || streaming) return;

    const reqId = `req-${Date.now()}`;
    activeReqRef.current = reqId;
    setErr(null);
    setPrompt("");
    setStreaming(true);

    const activeModel =
      provider === "gemini" ? customModel.trim() || geminiModel : ollamaModel;
    const history: ChatMessage[] = [...messages, { role: "user", content: text }];
    setMessages([...history, { role: "assistant", content: "" }]);

    try {
      await invoke("ai_chat_stream", {
        requestId: reqId,
        provider,
        model: activeModel,
        messages: history,
      });
    } catch (e) {
      setErr(String(e));
      setStreaming(false);
    }
  }

  async function handleCancel() {
    if (activeReqRef.current) {
      await invoke("ai_chat_cancel", { requestId: activeReqRef.current });
      setStreaming(false);
      activeReqRef.current = null;
    }
  }

  async function saveReplyToNote(text: string) {
    await invoke("notes_append_clip", {
      text,
      sourceHint: provider === "gemini" ? `Gemini (${customModel.trim() || geminiModel})` : `Ollama (${ollamaModel})`,
    });
  }

  return (
    <div className="flex h-full flex-col space-y-2.5">
      <section
        role="radiogroup"
        aria-label="AI Provider"
        className="grid grid-cols-2 gap-1.5 rounded-full border border-[var(--border-warm)] bg-[var(--bg-card)] p-1"
      >
        <button
          type="button"
          role="radio"
          aria-checked={provider === "gemini"}
          onClick={() => void switchProvider("gemini")}
          className={`h-9 cursor-pointer rounded-full text-[12px] font-bold transition-colors ${
            provider === "gemini"
              ? "bg-[#E07A5F] text-[#FBF7F0]"
              : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
          }`}
        >
          Gemini (API)
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={provider === "ollama"}
          onClick={() => void switchProvider("ollama")}
          className={`h-9 cursor-pointer rounded-full text-[12px] font-bold transition-colors ${
            provider === "ollama"
              ? "bg-[#3D7A5A] text-[#FBF7F0]"
              : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
          }`}
        >
          Ollama (Low-RAM)
        </button>
      </section>

      {provider === "gemini" ? (
        <section className="space-y-2 rounded-3xl border border-[var(--border-warm)] bg-[var(--bg-card)] p-3">
          <div className="flex items-center justify-between gap-2">
            <select
              value={geminiModel}
              onChange={(e) => setGeminiModel(e.target.value)}
              className="h-9 rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] px-3 text-[11px] font-semibold text-[var(--text-main)] focus:border-[#3D7A5A] focus:outline-none"
            >
              <option value="gemini-2.5-flash">gemini-2.5-flash</option>
              <option value="gemini-2.5-pro">gemini-2.5-pro</option>
              <option value="gemini-2.0-flash">gemini-2.0-flash</option>
            </select>
            <input
              type="text"
              value={customModel}
              onChange={(e) => setCustomModel(e.target.value)}
              placeholder="Custom model ID..."
              className="h-9 min-w-0 flex-1 rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] px-3 text-[11px] text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:border-[#3D7A5A] focus:outline-none"
            />
            <span className="shrink-0 text-[10px] font-bold text-[var(--text-muted)]">
              {hasKey ? "Saved" : "Fallback"}
            </span>
          </div>
          <div className="flex gap-2">
            <input
              type="password"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder="Paste AI Studio API key..."
              className="h-9 flex-1 rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] px-3.5 text-[12px] text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:border-[#3D7A5A] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void saveApiKey()}
              className="h-9 shrink-0 cursor-pointer rounded-full bg-[#E8C574] px-4 text-[12px] font-bold text-[#172B24] transition-transform hover:brightness-95 active:scale-95"
            >
              Save
            </button>
          </div>
        </section>
      ) : (
        <section className="flex items-center justify-between rounded-full border border-[var(--border-warm)] bg-[var(--bg-card)] px-3.5 py-1.5">
          <div className="flex items-center gap-2">
            <span
              className={`h-2.5 w-2.5 rounded-full ${status.available ? "bg-[#3D7A5A]" : "bg-[var(--text-muted)]"}`}
            />
            <select
              value={ollamaModel}
              onChange={(e) => setOllamaModel(e.target.value)}
              className="h-8 bg-transparent text-[12px] font-bold text-[var(--text-main)] focus:outline-none"
            >
              {status.models.length > 0 ? (
                status.models.map((m) => (
                  <option key={m} value={m} className="bg-[var(--bg-card)] text-[var(--text-main)]">
                    {m}
                  </option>
                ))
              ) : (
                <option value="qwen2.5:3b" className="bg-[var(--bg-card)] text-[var(--text-main)]">
                  qwen2.5:3b
                </option>
              )}
            </select>
          </div>
          <button
            type="button"
            onClick={() => void initAi()}
            className="h-8 cursor-pointer rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] px-3.5 text-[11px] font-bold text-[var(--text-main)] hover:border-[#3D7A5A]"
          >
            Retry
          </button>
        </section>
      )}

      {err && (
        <div
          role="alert"
          className="rounded-2xl border border-[#E07A5F]/60 bg-[#E07A5F]/15 p-3 text-[12px] text-[var(--text-main)]"
        >
          {err}
        </div>
      )}

      <div className="flex-1 space-y-2 overflow-y-auto rounded-3xl border border-[var(--border-warm)] bg-[var(--bg-card)] p-3.5">
        {messages.length === 0 ? (
          <p className="text-center text-[12px] text-[var(--text-muted)]">
            {provider === "gemini"
              ? "Fast Gemini API ready (auto-falls back to local Ollama if offline)."
              : "Low-RAM local Ollama ready (unloads after 2m idle)."}
          </p>
        ) : (
          messages.map((m, idx) => (
            <div
              key={idx}
              className={`rounded-2xl border p-3 text-[12px] text-[var(--text-main)] ${
                m.role === "user"
                  ? "border-[var(--border-warm)] bg-[var(--bg-card-alt)]"
                  : "border-[#3D7A5A]/40 bg-[#3D7A5A]/12"
              }`}
            >
              <div className="mb-1 flex items-center justify-between text-[10px] font-bold uppercase text-[var(--text-muted)]">
                <span>{m.role}</span>
                {m.role === "assistant" && m.content && (
                  <button
                    type="button"
                    onClick={() => void saveReplyToNote(m.content)}
                    className="h-7 cursor-pointer rounded-full px-2.5 text-[11px] font-bold text-[#3D7A5A] hover:bg-[#3D7A5A]/15"
                  >
                    Save to Note
                  </button>
                )}
              </div>
              <div className="whitespace-pre-wrap leading-relaxed">{m.content || "..."}</div>
            </div>
          ))
        )}
      </div>

      <div className="flex gap-2">
        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void handleSend()}
          placeholder={provider === "gemini" ? "Ask Gemini..." : "Ask local Ollama..."}
          className="h-10 flex-1 rounded-full border border-[var(--border-warm)] bg-[var(--bg-card)] px-4 text-[12px] text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:border-[#3D7A5A] focus:outline-none"
        />
        {streaming ? (
          <button
            type="button"
            onClick={() => void handleCancel()}
            className="h-10 shrink-0 cursor-pointer rounded-full bg-[#E07A5F] px-5 text-[12px] font-bold text-[#FBF7F0] transition-transform hover:brightness-95 active:scale-95"
          >
            Stop
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void handleSend()}
            className="h-10 shrink-0 cursor-pointer rounded-full bg-[#3D7A5A] px-5 text-[12px] font-bold text-[#FBF7F0] transition-transform hover:bg-[#2F6347] active:scale-95"
          >
            Send
          </button>
        )}
      </div>
    </div>
  );
}
