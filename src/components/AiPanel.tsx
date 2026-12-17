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
    if (settings.geminiApiKey) {
      setApiKeyInput(settings.geminiApiKey);
    }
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
    await invoke("settings_update", {
      patch: { geminiApiKey: apiKeyInput.trim() },
    });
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

    const history: ChatMessage[] = [...messages, { role: "user", content: text }];
    setMessages([...history, { role: "assistant", content: "" }]);

    try {
      await invoke("ai_chat_stream", {
        requestId: reqId,
        provider,
        model: provider === "gemini" ? geminiModel : ollamaModel,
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
      sourceHint: provider === "gemini" ? `Gemini (${geminiModel})` : `Ollama (${ollamaModel})`,
    });
  }

  return (
    <div className="flex h-full flex-col space-y-2">
      {/* Hybrid Provider Selector */}
      <section
        role="radiogroup"
        aria-label="AI Provider"
        className="grid grid-cols-2 gap-1 border border-[#272A30] bg-[#191B1F] p-1"
      >
        <button
          type="button"
          role="radio"
          aria-checked={provider === "gemini"}
          onClick={() => void switchProvider("gemini")}
          className={`py-1 text-[11px] font-medium ${
            provider === "gemini"
              ? "bg-[#E5A93C] text-[#111214]"
              : "text-[#8B92A0] hover:text-[#ECEEF2]"
          }`}
        >
          Gemini (Free API)
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={provider === "ollama"}
          onClick={() => void switchProvider("ollama")}
          className={`py-1 text-[11px] font-medium ${
            provider === "ollama"
              ? "bg-[#E5A93C] text-[#111214]"
              : "text-[#8B92A0] hover:text-[#ECEEF2]"
          }`}
        >
          Ollama (Low-RAM)
        </button>
      </section>

      {/* Provider Config */}
      {provider === "gemini" ? (
        <section className="space-y-1.5 border border-[#272A30] bg-[#191B1F] p-2">
          <div className="flex items-center justify-between gap-1.5">
            <select
              value={geminiModel}
              onChange={(e) => setGeminiModel(e.target.value)}
              className="border border-[#272A30] bg-[#111214] px-1.5 py-0.5 text-[11px] text-[#ECEEF2]"
            >
              <option value="gemini-2.5-flash">gemini-2.5-flash</option>
              <option value="gemini-2.0-flash">gemini-2.0-flash</option>
            </select>
            <span className="text-[10px] text-[#8B92A0]">
              {hasKey ? "Key saved locally" : "Fallback: Ollama"}
            </span>
          </div>
          <div className="flex gap-1">
            <input
              type="password"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder="Paste free Gemini API key..."
              className="flex-1 border border-[#272A30] bg-[#111214] px-2 py-1 text-[11px] text-[#ECEEF2]"
            />
            <button
              type="button"
              onClick={() => void saveApiKey()}
              className="border border-[#272A30] bg-[#111214] px-2 py-1 text-[11px] hover:border-[#E5A93C]"
            >
              Save
            </button>
          </div>
        </section>
      ) : (
        <section className="flex items-center justify-between border border-[#272A30] bg-[#191B1F] px-2.5 py-1.5">
          <div className="flex items-center gap-1.5">
            <span
              className={`h-2 w-2 rounded-full ${status.available ? "bg-emerald-400" : "bg-[#8B92A0]"}`}
            />
            <select
              value={ollamaModel}
              onChange={(e) => setOllamaModel(e.target.value)}
              className="bg-[#191B1F] text-[11px] text-[#ECEEF2]"
            >
              {status.models.length > 0 ? (
                status.models.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))
              ) : (
                <option value="qwen2.5:3b">qwen2.5:3b</option>
              )}
            </select>
          </div>
          <button
            type="button"
            onClick={() => void initAi()}
            className="text-[11px] text-[#8B92A0] hover:text-[#ECEEF2]"
          >
            Retry
          </button>
        </section>
      )}

      {err && (
        <div role="alert" className="border border-[#E5A93C]/50 bg-[#191B1F] p-2 text-[12px]">
          {err}
        </div>
      )}

      <div className="flex-1 space-y-2 overflow-y-auto border border-[#272A30] bg-[#191B1F] p-2">
        {messages.length === 0 ? (
          <p className="text-[12px] text-[#8B92A0]">
            {provider === "gemini"
              ? "Fast free Gemini API ready (falls back to local Ollama if offline)."
              : "Low-RAM local Ollama ready (auto-unloads after 2m idle)."}
          </p>
        ) : (
          messages.map((m, idx) => (
            <div
              key={idx}
              className={`border p-2 text-[12px] ${
                m.role === "user"
                  ? "border-[#272A30] bg-[#111214] text-[#ECEEF2]"
                  : "border-[#E5A93C]/30 bg-[#111214] text-[#ECEEF2]"
              }`}
            >
              <div className="mb-1 flex items-center justify-between text-[10px] text-[#8B92A0]">
                <span>{m.role}</span>
                {m.role === "assistant" && m.content && (
                  <button
                    type="button"
                    onClick={() => void saveReplyToNote(m.content)}
                    className="text-[#E5A93C] hover:underline"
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

      <div className="flex gap-1.5">
        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void handleSend()}
          placeholder={provider === "gemini" ? "Ask Gemini (with Ollama fallback)..." : "Ask local Ollama..."}
          className="flex-1 border border-[#272A30] bg-[#191B1F] px-2.5 py-1.5 text-[12px] text-[#ECEEF2] placeholder-[#8B92A0]"
        />
        {streaming ? (
          <button
            type="button"
            onClick={() => void handleCancel()}
            className="border border-[#E5A93C] bg-[#191B1F] px-3 py-1.5 text-[12px]"
          >
            Stop
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void handleSend()}
            className="border border-[#E5A93C] bg-[#E5A93C]/15 px-3 py-1.5 text-[12px] font-medium"
          >
            Send
          </button>
        )}
      </div>
    </div>
  );
}
