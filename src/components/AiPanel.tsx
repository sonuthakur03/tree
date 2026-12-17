import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { AiErrorEvent, AiTokenEvent, ChatMessage, OllamaStatus } from "../types/ipc";

export function AiPanel() {
  const [status, setStatus] = useState<OllamaStatus>({
    available: false,
    endpoint: "http://127.0.0.1:11434",
    models: [],
  });
  const [model, setModel] = useState("dolphin-mistral:7b");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [prompt, setPrompt] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const activeReqRef = useRef<string | null>(null);

  async function checkOllama() {
    const st = await invoke<OllamaStatus>("ai_health_check");
    setStatus(st);
    if (st.models.length > 0 && !st.models.includes(model)) {
      setModel(st.models[0]);
    }
  }

  useEffect(() => {
    void checkOllama();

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
        model,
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
    await invoke("notes_append_clip", { text, sourceHint: `Ollama (${model})` });
  }

  return (
    <div className="flex h-full flex-col space-y-2.5">
      <section className="flex items-center justify-between border border-[#272A30] bg-[#191B1F] px-2.5 py-1.5">
        <div className="flex items-center gap-1.5">
          <span
            className={`h-2 w-2 rounded-full ${status.available ? "bg-emerald-400" : "bg-[#8B92A0]"}`}
          />
          <select
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className="bg-[#191B1F] text-[11px] text-[#ECEEF2]"
          >
            {status.models.length > 0 ? (
              status.models.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))
            ) : (
              <option value="dolphin-mistral:7b">dolphin-mistral:7b</option>
            )}
          </select>
        </div>
        <button
          type="button"
          onClick={() => void checkOllama()}
          className="text-[11px] text-[#8B92A0] hover:text-[#ECEEF2]"
        >
          Retry
        </button>
      </section>

      {!status.available && (
        <div className="border border-[#E5A93C]/50 bg-[#191B1F] p-2 text-[12px] text-[#8B92A0]">
          Ollama is not running on <span className="text-[#ECEEF2]">127.0.0.1:11434</span>. Start Ollama and click Retry.
        </div>
      )}

      {err && (
        <div role="alert" className="border border-[#E5A93C]/50 bg-[#191B1F] p-2 text-[12px]">
          {err}
        </div>
      )}

      <div className="flex-1 space-y-2 overflow-y-auto border border-[#272A30] bg-[#191B1F] p-2">
        {messages.length === 0 ? (
          <p className="text-[12px] text-[#8B92A0]">
            Private local AI ready. Everything stays on your laptop.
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
          placeholder="Ask local AI..."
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
