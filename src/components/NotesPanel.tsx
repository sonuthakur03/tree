import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { AppSettings, NoteClipEvent, NoteMeta } from "../types/ipc";

interface Props {
  registerFlush?: (fn: (() => Promise<void>) | null) => void;
}

function errMsg(e: unknown): string {
  if (typeof e === "object" && e && "message" in e) {
    return String((e as { message: string }).message);
  }
  return String(e);
}

function sanitizeNoteTitle(raw: string): string {
  return raw
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "-")
    .replace(/\.\.+/g, ".")
    .replace(/^[.\s]+|[.\s]+$/g, "");
}

export function NotesPanel({ registerFlush }: Props) {
  const [notes, setNotes] = useState<NoteMeta[]>([]);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [content, setContent] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [vaultDir, setVaultDir] = useState("");
  const [resolvedVaultPath, setResolvedVaultPath] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const latestRef = useRef({ path: selectedPath, content, dirty });
  latestRef.current = { path: selectedPath, content, dirty };

  async function loadNotes(autoSelect = true) {
    try {
      setErr(null);
      const [list, settings, activeDir] = await Promise.all([
        invoke<NoteMeta[]>("notes_list", {}),
        invoke<AppSettings>("settings_get"),
        invoke<string>("notes_get_vault_path").catch(() => ""),
      ]);
      setNotes(list);
      setVaultDir(settings.notesVaultDir ?? "");
      if (activeDir) setResolvedVaultPath(activeDir);

      const curPath = latestRef.current.path;
      const curDirty = latestRef.current.dirty;
      if (autoSelect && list.length > 0 && !curPath) {
        setSelectedPath(list[0].path);
        const body = await invoke<string>("notes_read", { path: list[0].path });
        setContent(body);
        setDirty(false);
      } else if (curPath && !curDirty && list.some((n) => n.path === curPath)) {
        const body = await invoke<string>("notes_read", { path: curPath });
        setContent(body);
      }
    } catch (e) {
      setErr(errMsg(e));
    }
  }

  useEffect(() => {
    void loadNotes(true);
    const unlisten = listen<NoteClipEvent>("notes-clip-saved", (ev) => {
      setStatusMsg(`Clipped: "${ev.payload.preview}"`);
      void loadNotes(true);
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
      void flushFn().catch(() => {});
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
        .catch((e) => {
          setErr(`Auto-save failed: ${errMsg(e)}`);
        });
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
      setErr(errMsg(e));
    }
  }

  async function handleSave() {
    if (!selectedPath) return;
    try {
      setErr(null);
      setSaving(true);
      await invoke<NoteMeta>("notes_write", { path: selectedPath, content });
      setDirty(false);
      setStatusMsg("Saved locally");
      await loadNotes(false);
    } catch (e) {
      setErr(`Save failed: ${errMsg(e)}`);
    } finally {
      setSaving(false);
    }
  }

  async function handleCreate() {
    const clean = sanitizeNoteTitle(newTitle);
    if (!clean) {
      if (newTitle.trim()) {
        setErr("Note title contains only invalid filename characters.");
      }
      return;
    }
    const filename = clean.toLowerCase().endsWith(".md") ? clean : `${clean}.md`;
    const body = `# ${newTitle.trim()}\n\n`;
    try {
      setErr(null);
      const meta = await invoke<NoteMeta>("notes_write", {
        path: filename,
        content: body,
      });
      setNewTitle("");
      setSelectedPath(meta.path);
      setContent(body);
      setDirty(false);
      setStatusMsg(`Created ${meta.title}.md`);
      await loadNotes(false);
    } catch (e) {
      setErr(`Create failed: ${errMsg(e)}`);
    }
  }

  async function handleDelete(path: string) {
    try {
      setErr(null);
      await invoke("notes_delete", { path });
      if (selectedPath === path) {
        setSelectedPath(null);
        setContent("");
        setDirty(false);
      }
      await loadNotes(false);
    } catch (e) {
      setErr(errMsg(e));
    }
  }

  async function handleSaveVaultDir() {
    try {
      setErr(null);
      const cleaned = vaultDir.trim().replace(/^"+|"+$/g, "");
      await invoke("settings_update", {
        patch: { notesVaultDir: cleaned || null },
      });
      setSelectedPath(null);
      setContent("");
      setDirty(false);
      setStatusMsg("Notes folder updated");
      await loadNotes(true);
    } catch (e) {
      setErr(errMsg(e));
    }
  }

  async function handleOpenFolder() {
    try {
      setErr(null);
      await invoke("notes_open_folder");
    } catch (e) {
      setErr(errMsg(e));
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
      {statusMsg && (
        <div className="rounded-full border border-[#3D7A5A]/45 bg-[#3D7A5A]/15 px-3.5 py-1.5 text-[11px] font-semibold text-[var(--text-main)]">
          {statusMsg}
        </div>
      )}

      <section className="space-y-2.5 rounded-3xl border border-[var(--border-warm)] bg-[var(--bg-card)] p-3.5">
        <div className="flex gap-2">
          <input
            type="text"
            value={vaultDir}
            onChange={(e) => setVaultDir(e.target.value)}
            placeholder={resolvedVaultPath || "Default: Documents/TreeNotes"}
            aria-label="Notes folder path"
            className="h-9 min-w-0 flex-1 rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] px-3.5 text-[12px] text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:border-[#3D7A5A] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void handleSaveVaultDir()}
            className="h-9 shrink-0 cursor-pointer rounded-full bg-[#E8C574] px-3.5 text-[12px] font-bold text-[#172B24] transition-transform hover:brightness-95 active:scale-95"
          >
            Set Dir
          </button>
        </div>

        {resolvedVaultPath && (
          <div className="flex items-center justify-between gap-2 px-1 text-[10px] text-[var(--text-muted)]">
            <span className="min-w-0 truncate" title={resolvedVaultPath}>
              Saving to: <strong className="text-[var(--text-main)]">{resolvedVaultPath}</strong>
            </span>
            <button
              type="button"
              onClick={() => void handleOpenFolder()}
              className="h-7 shrink-0 cursor-pointer rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] px-2.5 text-[10px] font-bold text-[var(--text-main)] hover:border-[#3D7A5A]"
            >
              Open
            </button>
          </div>
        )}

        <div className="flex gap-2">
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void handleCreate()}
            placeholder="New note title..."
            className="h-9 min-w-0 flex-1 rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] px-3.5 text-[12px] text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:border-[#3D7A5A] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void handleCreate()}
            className="h-9 shrink-0 cursor-pointer rounded-full bg-[#3D7A5A] px-4 text-[12px] font-bold text-[#FBF7F0] transition-transform hover:bg-[#2F6347] active:scale-95"
          >
            + Note
          </button>
        </div>
      </section>

      <section className="rounded-[24px] border border-[var(--border-warm)] bg-[var(--bg-card)] p-3.5 shadow-xs">
        {notes.length === 0 ? (
          <p className="p-2 text-center text-[12px] font-medium text-[var(--text-muted)]">
            Create a note above, or copy text (<kbd className="font-bold text-[var(--text-main)]">Ctrl+C</kbd>) and press{" "}
            <kbd className="font-bold text-[var(--text-main)]">Ctrl+Shift+S</kbd> to save it here.
          </p>
        ) : (
          <div className="grid max-h-36 grid-cols-2 gap-2 overflow-y-auto pr-0.5">
            {notes.map((n) => (
              <div
                key={n.path}
                className={`flex min-h-10 items-center justify-between rounded-2xl border pl-3 pr-1.5 py-1 text-[12px] font-bold transition-colors ${
                  selectedPath === n.path
                    ? "border-[#3D7A5A] bg-[#3D7A5A]/15 text-[var(--text-main)] shadow-2xs"
                    : "border-[var(--border-warm)] bg-[var(--bg-card-alt)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
                }`}
              >
                <button
                  type="button"
                  onClick={() => void openNote(n.path)}
                  className="min-h-8 min-w-0 flex-1 cursor-pointer truncate text-left"
                >
                  {n.title}.md
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(n.path)}
                  aria-label={`Delete ${n.title}`}
                  className="ml-1 inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-sm text-[var(--text-muted)] hover:bg-[#E07A5F]/20 hover:text-[#E07A5F]"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {selectedPath && (
        <section className="space-y-2.5 rounded-3xl border border-[var(--border-warm)] bg-[var(--bg-card)] p-3.5">
          <textarea
            value={content}
            onChange={(e) => {
              setContent(e.target.value);
              setDirty(true);
            }}
            rows={8}
            className="w-full resize-y rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-card-alt)] p-3 font-mono text-[12px] text-[var(--text-main)] focus:border-[#3D7A5A] focus:outline-none"
          />
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="h-9 w-full cursor-pointer rounded-full bg-[#3D7A5A] text-[12px] font-bold text-[#FBF7F0] transition-transform hover:bg-[#2F6347] active:scale-[0.99] disabled:opacity-60"
          >
            {saving ? "Saving..." : dirty ? "Save Note *" : "Save Note"}
          </button>
        </section>
      )}
    </div>
  );
}
