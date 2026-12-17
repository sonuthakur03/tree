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
    <div className="flex h-full flex-col space-y-2">
      <section
        role="radiogroup"
        aria-label="AI Provider"
        className="grid grid-cols-2 gap-1.5 rounded-full border border-[#E2D9CB] bg-[#F4ECE0] p-1"
      >
        <button
          type="button"
          role="radio"
          aria-checked={provider === "gemini"}
          onClick={() => void switchProvider("gemini")}
          className={`cursor-pointer rounded-full py-1 text-[11px] font-semibold ${
            provider === "gemini" ? "bg-[#F3C4AE] text-[#1F3A2B]" : "text-[#5C6F63]"
          }`}
        >
          Gemini (API)
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={provider === "ollama"}
          onClick={() => void switchProvider("ollama")}
          className={`cursor-pointer rounded-full py-1 text-[11px] font-semibold ${
            provider === "ollama" ? "bg-[#F3C4AE] text-[#1F3A2B]" : "text-[#5C6F63]"
          }`}
        >
          Ollama (Low-RAM)
        </button>
      </section>

      {provider === "gemini" ? (
        <section className="space-y-1.5 rounded-3xl border border-[#E2D9CB] bg-[#F4ECE0] p-2.5">
          <div className="flex items-center justify-between gap-1.5">
            <select
              value={geminiModel}
              onChange={(e) => setGeminiModel(e.target.value)}
              className="rounded-full border border-[#E2D9CB] bg-[#FBF7F0] px-2.5 py-0.5 text-[11px]"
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
              className="w-28 rounded-full border border-[#E2D9CB] bg-[#FBF7F0] px-2.5 py-0.5 text-[11px]"
            />
            <span className="text-[10px] text-[#5C6F63]">{hasKey ? "Saved" : "Fallback"}</span>
          </div>
          <div className="flex gap-1.5">
            <input
              type="password"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder="Paste AI Studio API key..."
              className="flex-1 rounded-full border border-[#E2D9CB] bg-[#FBF7F0] px-3 py-1 text-[11px]"
            />
            <button
              type="button"
              onClick={() => void saveApiKey()}
              className="cursor-pointer rounded-full bg-[#F9E4B7] px-3 py-1 text-[11px] font-semibold"
            >
              Save
            </button>
          </div>
        </section>
      ) : (
        <section className="flex items-center justify-between rounded-full border border-[#E2D9CB] bg-[#F4ECE0] px-3 py-1.5">
          <div className="flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${status.available ? "bg-[#3D7A5A]" : "bg-[#5C6F63]"}`}
            />
            <select
              value={ollamaModel}
              onChange={(e) => setOllamaModel(e.target.value)}
              className="bg-transparent text-[11px] font-semibold"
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
            className="cursor-pointer text-[11px] font-medium text-[#5C6F63] hover:text-[#1F3A2B]"
          >
            Retry
          </button>
        </section>
      )}

      {err && (
        <div role="alert" className="rounded-2xl border border-[#E07A5F] bg-[#F3C4AE]/40 p-2 text-[12px]">
          {err}
        </div>
      )}

      <div className="flex-1 space-y-2 overflow-y-auto rounded-3xl border border-[#E2D9CB] bg-[#F4ECE0] p-3">
        {messages.length === 0 ? (
          <p className="text-center text-[12px] text-[#5C6F63]">
            {provider === "gemini"
              ? "Fast Gemini API ready (auto-falls back to local Ollama if offline)."
              : "Low-RAM local Ollama ready (unloads after 2m idle)."}
          </p>
        ) : (
          messages.map((m, idx) => (
            <div
              key={idx}
              className={`rounded-2xl border p-2.5 text-[12px] ${
                m.role === "user"
                  ? "border-[#E2D9CB] bg-[#FBF7F0]"
                  : "border-[#E07A5F]/40 bg-[#E6F0EA]"
              }`}
            >
              <div className="mb-1 flex items-center justify-between text-[10px] font-semibold text-[#5C6F63]">
                <span>{m.role}</span>
                {m.role === "assistant" && m.content && (
                  <button
                    type="button"
                    onClick={() => void saveReplyToNote(m.content)}
                    className="cursor-pointer text-[#3D7A5A] hover:underline"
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
          placeholder={provider === "gemini" ? "Ask Gemini..." : "Ask local Ollama..."}
          className="flex-1 rounded-full border border-[#E2D9CB] bg-[#F4ECE0] px-3.5 py-1.5 text-[12px] text-[#1F3A2B]"
        />
        {streaming ? (
          <button
            type="button"
            onClick={() => void handleCancel()}
            className="cursor-pointer rounded-full bg-[#E07A5F] px-4 py-1.5 text-[12px] font-semibold text-[#FBF7F0]"
          >
            Stop
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void handleSend()}
            className="cursor-pointer rounded-full bg-[#3D7A5A] px-4 py-1.5 text-[12px] font-semibold text-[#FBF7F0]"
          >
            Send
          </button>
        )}
      </div>
    </div>
  );
}
