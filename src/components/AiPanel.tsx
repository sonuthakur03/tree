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

const QUICK_PROMPTS = [
  "Explain this concept simply:",
  "Quiz me with 3 short questions on:",
  "Summarize key points of:",
  "Make a 25-min study plan for:",
];

export function AiPanel() {
  const [provider, setProvider] = useState<Provider>("gemini");
  const [geminiModel, setGeminiModel] = useState("gemini-2.5-flash");
  const [customModel, setCustomModel] = useState("");
  const [ollamaModel, setOllamaModel] = useState("qwen2.5:3b");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [hasKey, setHasKey] = useState(false);
  const [showSetup, setShowSetup] = useState(false);
  const [savedToast, setSavedToast] = useState<string | null>(null);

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
  const bottomRef = useRef<HTMLDivElement | null>(null);

  async function initAi() {
    try {
      const [st, settings] = await Promise.all([
        invoke<OllamaStatus>("ai_health_check"),
        invoke<AppSettings>("settings_get"),
      ]);
      setStatus(st);
      const nextProvider = settings.aiProvider === "ollama" ? "ollama" : "gemini";
      setProvider(nextProvider);
      const keyPresent = Boolean(settings.geminiApiKey);
      setHasKey(keyPresent);
      if (settings.geminiApiKey) setApiKeyInput(settings.geminiApiKey);
      if (nextProvider === "gemini" && !keyPresent) {
        setShowSetup(true);
      }
      if (st.models.length > 0 && !st.models.includes(ollamaModel)) {
        setOllamaModel(st.models[0]);
      }
    } catch {
      // ignore initial offline check errors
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

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streaming]);

  async function switchProvider(next: Provider) {
    setProvider(next);
    await invoke("settings_update", { patch: { aiProvider: next } });
  }

  async function saveApiKey() {
    await invoke("settings_update", { patch: { geminiApiKey: apiKeyInput.trim() } });
    const ok = Boolean(apiKeyInput.trim());
    setHasKey(ok);
    if (ok) {
      setShowSetup(false);
      setSavedToast("API key saved");
      setTimeout(() => setSavedToast(null), 1800);
    }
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
      activeReqRef.current = null;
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
    try {
      setErr(null);
      await invoke("notes_append_clip", {
        text,
        sourceHint:
          provider === "gemini"
            ? `Gemini (${customModel.trim() || geminiModel})`
            : `Ollama (${ollamaModel})`,
      });
      setSavedToast("Saved reply to inbox.md");
      setTimeout(() => setSavedToast(null), 1800);
    } catch (e) {
      const msg = typeof e === "object" && e && "message" in e ? String((e as { message: string }).message) : String(e);
      setErr(`Could not save note: ${msg}`);
    }
  }

  const activeModelLabel =
    provider === "gemini" ? customModel.trim() || geminiModel : ollamaModel;

  return (
    <div className="flex h-full min-h-0 flex-col space-y-2.5">
      {/* Compact Header: Provider Switch + Setup Toggle + Clear */}
      <div className="flex items-center gap-1.5">
        <section
          role="radiogroup"
          aria-label="AI Provider"
          className="grid flex-1 grid-cols-2 gap-1 rounded-full border border-[var(--border-warm)] bg-[var(--bg-card)] p-1"
        >
          <button
            type="button"
            role="radio"
            aria-checked={provider === "gemini"}
            onClick={() => void switchProvider("gemini")}
            className={`h-8 cursor-pointer rounded-full text-[11px] font-bold transition-colors ${
              provider === "gemini"
                ? "bg-[#E07A5F] text-[#FBF7F0]"
                : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
            }`}
          >
            Gemini API
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={provider === "ollama"}
            onClick={() => void switchProvider("ollama")}
            className={`h-8 cursor-pointer rounded-full text-[11px] font-bold transition-colors ${
              provider === "ollama"
                ? "bg-[#3D7A5A] text-[#FBF7F0]"
                : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
            }`}
          >
            Ollama Local
          </button>
        </section>

        <button
          type="button"
          onClick={() => setShowSetup((v) => !v)}
          className={`h-10 shrink-0 cursor-pointer rounded-full border px-3 text-[11px] font-bold transition-colors ${
            showSetup
              ? "border-[#3D7A5A] bg-[#3D7A5A]/15 text-[var(--text-main)]"
              : "border-[var(--border-warm)] bg-[var(--bg-card)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
          }`}
        >
          {showSetup ? "Done" : "Model"}
        </button>

        {messages.length > 0 && !streaming && (
          <button
            type="button"
            onClick={() => setMessages([])}
            className="h-10 shrink-0 cursor-pointer rounded-full border border-[var(--border-warm)] bg-[var(--bg-card)] px-3 text-[11px] font-bold text-[var(--text-muted)] hover:text-[#E07A5F]"
          >
            Clear
          </button>
        )}
      </div>

      {/* Collapsible Model / API Key Drawer */}
      {showSetup && (
        <section className="space-y-2 rounded-3xl border border-[var(--border-warm)] bg-[var(--bg-card)] p-3">
          {provider === "gemini" ? (
            <>
              <div className="flex items-center gap-2">
                <select
                  value={geminiModel}
                  onChange={(e) => setGeminiModel(e.target.value)}
                  className="h-9 rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] px-3 text-[11px] font-semibold text-[var(--text-main)]"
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
              </div>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder="Paste AI Studio API key..."
                  className="h-9 min-w-0 flex-1 rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] px-3.5 text-[12px] text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:border-[#3D7A5A] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void saveApiKey()}
                  className="h-9 shrink-0 cursor-pointer rounded-full bg-[#E8C574] px-4 text-[12px] font-bold text-[#172B24]"
                >
                  Save
                </button>
              </div>
            </>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <span
                  className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                    status.available ? "bg-[#3D7A5A]" : "bg-[var(--text-muted)]"
                  }`}
                />
                <select
                  value={ollamaModel}
                  onChange={(e) => setOllamaModel(e.target.value)}
                  className="h-9 flex-1 rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] px-3 text-[12px] font-bold text-[var(--text-main)]"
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
                className="h-9 shrink-0 cursor-pointer rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] px-3.5 text-[11px] font-bold text-[var(--text-main)] hover:border-[#3D7A5A]"
              >
                Retry
              </button>
            </div>
          )}
        </section>
      )}

      {savedToast && (
        <div className="rounded-full bg-[var(--bg-mint)] px-3 py-1 text-center text-[11px] font-bold">
          {savedToast}
        </div>
      )}

      {err && (
        <div
          role="alert"
          className="rounded-2xl border border-[#E07A5F]/60 bg-[#E07A5F]/15 p-3 text-[12px] text-[var(--text-main)]"
        >
          {err}
        </div>
      )}

      {/* Conversational Chat Feed */}
      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto rounded-3xl border border-[var(--border-warm)] bg-[var(--bg-card)] p-3.5">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col justify-between gap-3 py-2">
            <div className="rounded-2xl bg-[var(--bg-card-alt)] p-3.5 text-center shadow-2xs">
              <div className="text-[14px] font-extrabold">Tree AI Assistant</div>
              <div className="mt-0.5 text-[11px] font-semibold text-[var(--text-muted)]">
                Active: {activeModelLabel}
                {provider === "gemini" && !hasKey ? " (No API key — using local fallback)" : ""}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="px-1 text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                Quick Prompts
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {QUICK_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setPrompt(`${q} `)}
                    className="cursor-pointer rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-card-alt)] p-2.5 text-left text-[11px] font-semibold text-[var(--text-main)] transition-colors hover:border-[#3D7A5A]"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <>
            {messages.map((m, idx) =>
              m.role === "user" ? (
                <div key={idx} className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-[#3D7A5A] px-3.5 py-2.5 text-[12px] font-medium text-[#FBF7F0] shadow-2xs">
                    <div className="whitespace-pre-wrap leading-relaxed">{m.content}</div>
                  </div>
                </div>
              ) : (
                <div key={idx} className="flex justify-start">
                  <div className="max-w-[92%] rounded-2xl rounded-bl-sm border border-[var(--border-warm)] bg-[var(--bg-card-alt)] p-3 text-[12px] text-[var(--text-main)] shadow-2xs">
                    <div className="mb-1 flex items-center justify-between gap-2 text-[10px] font-bold text-[var(--text-muted)]">
                      <span className="text-[var(--accent-primary)]">Tree AI</span>
                      {m.content && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(m.content);
                              setSavedToast("Copied reply");
                              setTimeout(() => setSavedToast(null), 1500);
                            }}
                            className="h-7 cursor-pointer rounded-full px-2.5 text-[10px] font-bold hover:bg-[var(--bg-card)]"
                          >
                            Copy
                          </button>
                          <button
                            type="button"
                            onClick={() => void saveReplyToNote(m.content)}
                            className="h-7 cursor-pointer rounded-full px-2.5 text-[10px] font-bold text-[var(--accent-primary)] hover:bg-[#3D7A5A]/15"
                          >
                            Save Note
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="whitespace-pre-wrap leading-relaxed">
                      {m.content || (streaming ? "Thinking..." : "")}
                    </div>
                  </div>
                </div>
              ),
            )}
            <div ref={bottomRef} />
          </>
        )}
      </div>

      {/* Seamless Pill Composer */}
      <div className="flex items-center gap-2 rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] py-1 pr-1.5 pl-4 shadow-2xs focus-within:ring-2 focus-within:ring-[var(--accent-warm)]">
        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void handleSend()}
          placeholder={provider === "gemini" ? "Ask Gemini..." : "Ask local Ollama..."}
          className="min-w-0 flex-1 bg-transparent text-[12px] font-medium text-[var(--text-main)] placeholder:text-[var(--text-muted)]"
        />
        {streaming ? (
          <button
            type="button"
            onClick={() => void handleCancel()}
            className="h-9 shrink-0 cursor-pointer rounded-full bg-[#E07A5F] px-4 text-[12px] font-bold text-[#FBF7F0]"
          >
            Stop
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void handleSend()}
            className="h-9 shrink-0 cursor-pointer rounded-full bg-[#3D7A5A] px-4 text-[12px] font-bold text-[#FBF7F0]"
          >
            Send
          </button>
        )}
      </div>
    </div>
  );
}
