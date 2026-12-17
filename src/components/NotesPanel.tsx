import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { AppSettings, NoteClipEvent, NoteMeta } from "../types/ipc";

interface Props {
  registerFlush?: (fn: (() => Promise<void>) | null) => void;
}

export function NotesPanel({ registerFlush }: Props) {
  const [notes, setNotes] = useState<NoteMeta[]>([]);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [content, setContent] = useState("");
  const [dirty, setDirty] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [vaultDir, setVaultDir] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const latestRef = useRef({ path: selectedPath, content, dirty });
  latestRef.current = { path: selectedPath, content, dirty };

  async function loadNotes() {
    try {
      setErr(null);
      const [list, settings] = await Promise.all([
        invoke<NoteMeta[]>("notes_list", {}),
        invoke<AppSettings>("settings_get"),
      ]);
      setNotes(list);
      setVaultDir(settings.notesVaultDir ?? "");
      if (list.length > 0 && !selectedPath) {
        setSelectedPath(list[0].path);
        const body = await invoke<string>("notes_read", { path: list[0].path });
        setContent(body);
      }
    } catch (e) {
      setErr(typeof e === "object" && e && "message" in e ? String((e as { message: string }).message) : String(e));
    }
  }

  useEffect(() => {
    void loadNotes();
    const unlisten = listen<NoteClipEvent>("notes-clip-saved", (ev) => {
      setStatusMsg(`Clipped: "${ev.payload.preview}"`);
      void loadNotes();
    });
    return () => {
      unlisten.then((f) => f());
    };
  }, []);

  useEffect(() => {
    if (!registerFlush) return;
    const flushFn = async () => {
      const { path, content: body, dirty: isDirty } = latestRef.current;
      if (path && isDirty) {
        await invoke<NoteMeta>("notes_write", { path, content: body });
      }
    };
    registerFlush(flushFn);
    return () => {
      registerFlush(null);
      void flushFn();
    };
  }, [registerFlush]);

  useEffect(() => {
    if (!selectedPath || !dirty) return;
    const timer = setTimeout(() => {
      void invoke<NoteMeta>("notes_write", { path: selectedPath, content })
        .then(() => {
          setDirty(false);
          setStatusMsg("Auto-saved");
        })
        .catch(() => {});
    }, 1200);
    return () => clearTimeout(timer);
  }, [selectedPath, content, dirty]);

  async function openNote(path: string) {
    try {
      setErr(null);
      if (selectedPath && dirty) {
        await invoke<NoteMeta>("notes_write", { path: selectedPath, content });
      }
      const body = await invoke<string>("notes_read", { path });
      setSelectedPath(path);
      setContent(body);
      setDirty(false);
    } catch (e) {
      setErr(String(e));
    }
  }

  async function handleSave() {
    if (!selectedPath) return;
    try {
      setErr(null);
      await invoke<NoteMeta>("notes_write", { path: selectedPath, content });
      setDirty(false);
      setStatusMsg("Saved locally");
      await loadNotes();
    } catch (e) {
      setErr(typeof e === "object" && e && "message" in e ? String((e as { message: string }).message) : String(e));
    }
  }

  async function handleCreate() {
    const clean = newTitle.trim();
    if (!clean) return;
    const filename = clean.endsWith(".md") ? clean : `${clean}.md`;
    try {
      setErr(null);
      const meta = await invoke<NoteMeta>("notes_write", {
        path: filename,
        content: `# ${clean}\n\n`,
      });
      setNewTitle("");
      setSelectedPath(meta.path);
      setContent(`# ${clean}\n\n`);
      await loadNotes();
    } catch (e) {
      setErr(typeof e === "object" && e && "message" in e ? String((e as { message: string }).message) : String(e));
    }
  }

  async function handleDelete(path: string) {
    try {
      await invoke("notes_delete", { path });
      if (selectedPath === path) {
        setSelectedPath(null);
        setContent("");
      }
      await loadNotes();
    } catch (e) {
      setErr(String(e));
    }
  }

  async function handleSaveVaultDir() {
    try {
      await invoke("settings_update", {
        patch: { notesVaultDir: vaultDir.trim() || null },
      });
      setSelectedPath(null);
      setStatusMsg("Notes folder updated");
      await loadNotes();
    } catch (e) {
      setErr(String(e));
    }
  }

  return (
    <div className="space-y-2.5">
      {err && (
        <div role="alert" className="rounded-2xl border border-[#E07A5F] bg-[#F3C4AE]/40 p-2.5 text-[12px]">
          {err}
        </div>
      )}
      {statusMsg && (
        <div className="rounded-full border border-[#3D7A5A]/40 bg-[#E6F0EA] px-3 py-1 text-[11px] font-medium text-[#1F3A2B]">
          {statusMsg}
        </div>
      )}

      <section className="space-y-2 rounded-3xl border border-[#E2D9CB] bg-[#F4ECE0] p-3">
        <div className="flex gap-1.5">
          <input
            type="text"
            value={vaultDir}
            onChange={(e) => setVaultDir(e.target.value)}
            placeholder="Default: Documents/TreeNotes"
            aria-label="Notes folder path"
            className="flex-1 rounded-full border border-[#E2D9CB] bg-[#FBF7F0] px-3 py-1 text-[11px] text-[#1F3A2B] placeholder-[#5C6F63]"
          />
          <button
            type="button"
            onClick={() => void handleSaveVaultDir()}
            className="cursor-pointer rounded-full border border-[#E2D9CB] bg-[#F9E4B7] px-3 py-1 text-[11px] font-semibold"
          >
            Set Dir
          </button>
        </div>
        <div className="flex gap-1.5">
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="New note title..."
            className="flex-1 rounded-full border border-[#E2D9CB] bg-[#FBF7F0] px-3 py-1.5 text-[12px] text-[#1F3A2B] placeholder-[#5C6F63]"
          />
          <button
            type="button"
            onClick={() => void handleCreate()}
            className="cursor-pointer rounded-full bg-[#3D7A5A] px-3.5 py-1.5 text-[11px] font-semibold text-[#FBF7F0]"
          >
            + Note
          </button>
        </div>
      </section>

      <section className="rounded-[24px] bg-[#EDE4FF]/90 p-3 shadow-xs">
        {notes.length === 0 ? (
          <p className="p-2 text-center text-[12px] font-medium text-[#4E4566]">
            Copy text anywhere and press <kbd className="font-bold text-[#172B24]">Ctrl+Shift+S</kbd> to save it here.
          </p>
        ) : (
          <div className="grid max-h-32 grid-cols-2 gap-2 overflow-y-auto">
            {notes.map((n) => (
              <div
                key={n.path}
                className={`flex items-center justify-between rounded-2xl border px-3 py-1.5 text-[11px] font-bold ${
                  selectedPath === n.path
                    ? "border-[#172B24] bg-white text-[#172B24] shadow-2xs"
                    : "border-[#E5DED2] bg-white/75 text-[#4E4566]"
                }`}
              >
                <button
                  type="button"
                  onClick={() => void openNote(n.path)}
                  className="flex-1 cursor-pointer truncate text-left"
                >
                  {n.title}.md
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(n.path)}
                  aria-label={`Delete ${n.title}`}
                  className="ml-1.5 cursor-pointer text-[#5B6E65] hover:text-[#172B24]"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {selectedPath && (
        <section className="space-y-2 rounded-3xl border border-[#E2D9CB] bg-[#F4ECE0] p-3">
          <textarea
            value={content}
            onChange={(e) => {
              setContent(e.target.value);
              setDirty(true);
            }}
            rows={8}
            className="w-full resize-y rounded-2xl border border-[#E2D9CB] bg-[#FBF7F0] p-2.5 font-mono text-[12px] text-[#1F3A2B]"
          />
          <button
            type="button"
            onClick={() => void handleSave()}
            className="w-full cursor-pointer rounded-full bg-[#3D7A5A] py-1.5 text-[12px] font-semibold text-[#FBF7F0]"
          >
            Save Note
          </button>
        </section>
      )}
    </div>
  );
}
