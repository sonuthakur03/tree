import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { AppSettings, NoteClipEvent, NoteMeta } from "../types/ipc";

export function NotesPanel() {
  const [notes, setNotes] = useState<NoteMeta[]>([]);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [content, setContent] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [vaultDir, setVaultDir] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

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

  async function openNote(path: string) {
    try {
      setErr(null);
      const body = await invoke<string>("notes_read", { path });
      setSelectedPath(path);
      setContent(body);
    } catch (e) {
      setErr(String(e));
    }
  }

  async function handleSave() {
    if (!selectedPath) return;
    try {
      setErr(null);
      await invoke<NoteMeta>("notes_write", { path: selectedPath, content });
      setStatusMsg("Saved");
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
        <div role="alert" className="border border-[#E5A93C]/50 bg-[#191B1F] p-2 text-[12px]">
          {err}
        </div>
      )}
      {statusMsg && (
        <div className="border border-[#272A30] bg-[#191B1F] px-2 py-1 text-[11px] text-[#E5A93C]">
          {statusMsg}
        </div>
      )}

      {/* Vault Folder & New Note */}
      <section className="space-y-1.5 border border-[#272A30] bg-[#191B1F] p-2">
        <div className="flex gap-1.5">
          <input
            type="text"
            value={vaultDir}
            onChange={(e) => setVaultDir(e.target.value)}
            placeholder="Default: Documents/TreeNotes"
            aria-label="Notes folder path"
            className="flex-1 border border-[#272A30] bg-[#111214] px-2 py-1 text-[11px] text-[#ECEEF2] placeholder-[#8B92A0]"
          />
          <button
            type="button"
            onClick={() => void handleSaveVaultDir()}
            className="border border-[#272A30] bg-[#111214] px-2 py-1 text-[11px] hover:border-[#E5A93C]"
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
            className="flex-1 border border-[#272A30] bg-[#111214] px-2 py-1 text-[12px] text-[#ECEEF2] placeholder-[#8B92A0]"
          />
          <button
            type="button"
            onClick={() => void handleCreate()}
            className="border border-[#E5A93C] bg-[#E5A93C]/15 px-2.5 py-1 text-[11px] font-medium"
          >
            New
          </button>
        </div>
      </section>

      {/* Note List */}
      <section className="border border-[#272A30] bg-[#191B1F] p-2">
        {notes.length === 0 ? (
          <p className="text-[12px] text-[#8B92A0]">
            Copy text in any window and press <kbd className="text-[#ECEEF2]">Ctrl+Shift+S</kbd> to clip it here.
          </p>
        ) : (
          <ul className="max-h-32 space-y-1 overflow-y-auto">
            {notes.map((n) => (
              <li
                key={n.path}
                className={`flex items-center justify-between px-1.5 py-1 text-[12px] ${
                  selectedPath === n.path ? "bg-[#111214] text-[#E5A93C]" : "text-[#ECEEF2]"
                }`}
              >
                <button
                  type="button"
                  onClick={() => void openNote(n.path)}
                  className="flex-1 truncate text-left"
                >
                  {n.title}.md
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(n.path)}
                  aria-label={`Delete ${n.title}`}
                  className="ml-2 text-[#8B92A0] hover:text-[#ECEEF2]"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Markdown Editor */}
      {selectedPath && (
        <section className="space-y-1.5 border border-[#272A30] bg-[#191B1F] p-2">
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            rows={10}
            className="w-full resize-y border border-[#272A30] bg-[#111214] p-2 font-mono text-[12px] text-[#ECEEF2]"
          />
          <button
            type="button"
            onClick={() => void handleSave()}
            className="w-full border border-[#E5A93C] bg-[#E5A93C]/15 py-1.5 text-[12px] font-medium"
          >
            Save Note
          </button>
        </section>
      )}
    </div>
  );
}
