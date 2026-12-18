import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { MusicPlaylist, PlaybackState, TrackResult } from "../types/ipc";

interface Props {
  playback: PlaybackState;
  onStateChange: (next: PlaybackState) => void;
  onOpenHome?: () => void;
}

type MusicTab = "discover" | "playlists" | "downloads";

export function MusicPanel({ playback, onStateChange, onOpenHome }: Props) {
  const [subTab, setSubTab] = useState<MusicTab>("discover");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<TrackResult[]>([]);
  const [playlists, setPlaylists] = useState<MusicPlaylist[]>([]);
  const [downloads, setDownloads] = useState<TrackResult[]>([]);
  const [newPlaylistName, setNewPlaylistName] = useState("");
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<number | null>(null);
  const [openedPlaylistId, setOpenedPlaylistId] = useState<number | null>(null);
  const [searching, setSearching] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function refreshLibrary() {
    try {
      const [pls, dls] = await Promise.all([
        invoke<MusicPlaylist[]>("playlist_list"),
        invoke<TrackResult[]>("music_list_downloads", {}),
      ]);
      setPlaylists(pls);
      setDownloads(dls);
      if (pls.length > 0 && selectedPlaylistId === null) {
        setSelectedPlaylistId(pls[0].id);
      }
    } catch {
      // ignore initial hiccups
    }
  }

  useEffect(() => {
    void refreshLibrary();
  }, []);

  async function handleSearch() {
    if (!query.trim()) return;
    setSearching(true);
    setErr(null);
    try {
      const list = await invoke<TrackResult[]>("music_search", {
        query: query.trim(),
        limit: 8,
      });
      setResults(list);
      setSubTab("discover");
    } catch (e) {
      setErr(typeof e === "object" && e && "message" in e ? String((e as { message: string }).message) : String(e));
    } finally {
      setSearching(false);
    }
  }

  async function handlePlayTrack(track: TrackResult) {
    setBusyId(track.id);
    setErr(null);
    try {
      const next = await invoke<PlaybackState>("music_play", {
        source: track.source,
        kind: track.kind,
        title: track.title,
        artist: track.artist,
        thumbnailUrl: track.thumbnailUrl ?? null,
      });
      onStateChange(next);
      setMsg(`Playing: ${track.title}`);
      onOpenHome?.();
    } catch (e) {
      setErr(typeof e === "object" && e && "message" in e ? String((e as { message: string }).message) : String(e));
    } finally {
      setBusyId(null);
    }
  }

  async function handleDownload(track: TrackResult) {
    setBusyId(track.id);
    setErr(null);
    setMsg(null);
    try {
      const saved = await invoke<TrackResult>("music_download", { url: track.source });
      setMsg(`Saved offline: ${saved.title}.mp3`);
      await refreshLibrary();
    } catch (e) {
      setErr(typeof e === "object" && e && "message" in e ? String((e as { message: string }).message) : String(e));
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreatePlaylist() {
    const clean = newPlaylistName.trim();
    if (!clean) return;
    try {
      setErr(null);
      const pl = await invoke<MusicPlaylist>("playlist_create", { name: clean });
      setNewPlaylistName("");
      setSelectedPlaylistId(pl.id);
      setOpenedPlaylistId(pl.id);
      await refreshLibrary();
    } catch (e) {
      setErr(String(e));
    }
  }

  async function handleAddToPlaylist(track: TrackResult) {
    let targetId = selectedPlaylistId;
    if (targetId === null) {
      const created = await invoke<MusicPlaylist>("playlist_create", { name: "My Garden" });
      targetId = created.id;
      setSelectedPlaylistId(targetId);
    }
    await invoke("playlist_add_track", { playlistId: targetId, track });
    setMsg("Added to playlist");
    await refreshLibrary();
  }

  async function handleRemovePlaylistTrack(compositeId: string) {
    const rowId = Number(compositeId.split(":")[0]);
    if (!Number.isFinite(rowId)) return;
    await invoke("playlist_remove_track", { trackRowId: rowId });
    await refreshLibrary();
  }

  async function handlePlayPlaylist(tracks: TrackResult[], shuffle: boolean) {
    if (tracks.length === 0) return;
    setErr(null);
    try {
      const next = await invoke<PlaybackState>("playlist_play", { tracks, shuffle });
      onStateChange(next);
      onOpenHome?.();
    } catch (e) {
      setErr(String(e));
    }
  }

  async function handleDeletePlaylist(id: number) {
    await invoke("playlist_delete", { id });
    if (selectedPlaylistId === id) setSelectedPlaylistId(null);
    if (openedPlaylistId === id) setOpenedPlaylistId(null);
    await refreshLibrary();
  }

  async function handleVolume(v: number) {
    const next = await invoke<PlaybackState>("music_volume", { volume: v });
    onStateChange(next);
  }

  async function handleToggleShuffle() {
    const next = await invoke<PlaybackState>("music_toggle_shuffle");
    onStateChange(next);
  }

  const openedPlaylist = playlists.find((p) => p.id === openedPlaylistId) ?? null;

  return (
    <div className="space-y-3">
      {/* Clean Search Pill (outer ring only, zero inner focus box) */}
      <div className="flex items-center gap-2 rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] py-1 pr-1.5 pl-4 shadow-2xs focus-within:ring-2 focus-within:ring-[var(--accent-warm)]">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void handleSearch()}
          placeholder="Search tracks, artists, playlists..."
          className="flex-1 bg-transparent text-[13px] font-medium text-[var(--text-main)] placeholder-[var(--text-muted)]"
        />
        <button
          type="button"
          disabled={searching}
          onClick={() => void handleSearch()}
          className="h-9 cursor-pointer rounded-full bg-[#2E7D5B] px-5 text-[12px] font-bold text-white hover:opacity-95"
        >
          {searching ? "..." : "Find"}
        </button>
      </div>

      {/* Generous Sub-navigation Pills */}
      <div className="grid grid-cols-3 gap-2">
        {(
          [
            ["discover", "Discover"],
            ["playlists", `Playlists (${playlists.length})`],
            ["downloads", `Saved (${downloads.length})`],
          ] as [MusicTab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setSubTab(id);
              if (id !== "playlists") setOpenedPlaylistId(null);
            }}
            className={`h-9 cursor-pointer rounded-full border text-[12px] font-bold transition-colors ${
              subTab === id
                ? "border-[var(--accent-warm)] bg-[var(--bg-butter)] text-[var(--text-main)]"
                : "border-[var(--border-warm)] bg-[var(--bg-card)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {err && (
        <div role="alert" className="rounded-2xl border border-[var(--accent-warm)] bg-[var(--bg-peach)] px-3.5 py-2.5 text-[12px] font-semibold">
          {err}
        </div>
      )}
      {msg && (
        <div className="rounded-2xl border border-[#2E7D5B]/40 bg-[var(--bg-mint)] px-3.5 py-2 text-[12px] font-semibold">
          {msg}
        </div>
      )}

      {/* Volume + Shuffle Controls */}
      <div className="flex items-center justify-between gap-2 rounded-full border border-[var(--border-warm)] bg-[var(--bg-card)] px-3.5 py-1.5">
        <span className="text-[11px] font-bold text-[var(--text-muted)]">Vol</span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={playback.volume}
          onChange={(e) => void handleVolume(Number(e.target.value))}
          aria-label="Volume"
          className="flex-1 accent-[#2E7D5B]"
        />
        <button
          type="button"
          onClick={() => void handleToggleShuffle()}
          className={`h-8 cursor-pointer rounded-full px-3 text-[11px] font-bold ${
            playback.shuffle
              ? "bg-[var(--text-main)] text-[var(--bg-shell)]"
              : "bg-[var(--bg-card-alt)] text-[var(--text-muted)]"
          }`}
        >
          {playback.shuffle ? "Shuffle ON" : "Shuffle"}
        </button>
      </div>

      {/* Live Now Playing Activity Banner */}
      {playback.currentTrack && (
        <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-[#2E7D5B]/40 bg-[var(--bg-mint)] px-3 py-2 shadow-2xs">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={`h-2.5 w-2.5 shrink-0 rounded-full bg-[#2E7D5B] ${
                playback.status === "playing" ? "animate-pulse" : "opacity-50"
              }`}
            />
            <div className="min-w-0">
              <div className="truncate text-[12px] font-extrabold">
                {playback.status === "playing" ? "Now Playing: " : "Paused: "}
                {playback.currentTrack.title}
              </div>
              <div className="truncate text-[10px] font-semibold text-[var(--text-muted)]">
                {playback.currentTrack.artist}
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                void invoke<PlaybackState>(
                  playback.status === "playing" ? "music_pause" : "music_resume",
                )
                  .then(onStateChange)
                  .catch(() => {})
              }
              className="h-8 cursor-pointer rounded-full bg-[var(--text-main)] px-3 text-[11px] font-bold text-[var(--bg-shell)]"
            >
              {playback.status === "playing" ? "Pause" : "Resume"}
            </button>
            {onOpenHome && (
              <button
                type="button"
                onClick={onOpenHome}
                className="h-8 cursor-pointer rounded-full bg-[var(--bg-card-alt)] px-2.5 text-[11px] font-bold"
              >
                Home ›
              </button>
            )}
          </div>
        </div>
      )}

      {/* LIST VIEW for Search Results */}
      {subTab === "discover" && (
        <section className="space-y-2">
          {results.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-[var(--border-warm)] bg-[var(--bg-card)] p-5 text-center text-[12px] font-medium text-[var(--text-muted)]">
              Search any song above for ad-free official artist streaming, add to playlists, or download MP3s.
            </div>
          ) : (
            results.map((t) => (
              <div
                key={t.id}
                className="flex items-center gap-3 rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-card-alt)] p-2.5 shadow-2xs"
              >
                <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl bg-[var(--bg-mint)]">
                  {t.thumbnailUrl ? (
                    <img
                      src={t.thumbnailUrl}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[14px]">♪</div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-bold">{t.title}</div>
                  <div className="truncate text-[11px] text-[var(--text-muted)]">{t.artist}</div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busyId === t.id}
                    onClick={() => void handlePlayTrack(t)}
                    className="h-9 cursor-pointer rounded-full bg-[#2E7D5B] px-3.5 text-[11px] font-bold text-white"
                  >
                    {busyId === t.id ? "..." : "Play"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleAddToPlaylist(t)}
                    title="Add to playlist"
                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[var(--border-warm)] bg-[var(--bg-card)] text-[14px] font-bold"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    disabled={busyId === t.id}
                    onClick={() => void handleDownload(t)}
                    title="Download MP3 offline"
                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[var(--border-warm)] bg-[var(--bg-butter)] text-[14px] font-bold"
                  >
                    ↓
                  </button>
                </div>
              </div>
            ))
          )}
        </section>
      )}

      {/* PLAYLISTS: Openable Playlist Detail View */}
      {subTab === "playlists" && (
        <section className="space-y-2.5">
          {openedPlaylist ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between rounded-2xl bg-[var(--bg-butter)] p-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setOpenedPlaylistId(null)}
                    className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-[var(--bg-card-alt)] font-bold"
                  >
                    ‹
                  </button>
                  <div>
                    <div className="text-[14px] font-extrabold">{openedPlaylist.name}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {openedPlaylist.tracks.length} tracks
                    </div>
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={openedPlaylist.tracks.length === 0}
                    onClick={() => void handlePlayPlaylist(openedPlaylist.tracks, false)}
                    className="h-9 cursor-pointer rounded-full bg-[#2E7D5B] px-3.5 text-[11px] font-bold text-white disabled:opacity-40"
                  >
                    Play All
                  </button>
                  <button
                    type="button"
                    disabled={openedPlaylist.tracks.length === 0}
                    onClick={() => void handlePlayPlaylist(openedPlaylist.tracks, true)}
                    className="h-9 cursor-pointer rounded-full bg-[var(--text-main)] px-3.5 text-[11px] font-bold text-[var(--bg-shell)] disabled:opacity-40"
                  >
                    Shuffle
                  </button>
                </div>
              </div>

              {openedPlaylist.tracks.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-[var(--border-warm)] bg-[var(--bg-card)] p-4 text-center text-[12px] text-[var(--text-muted)]">
                  Empty playlist. Search songs in Discover and click + to add them here!
                </div>
              ) : (
                <div className="space-y-1.5">
                  {openedPlaylist.tracks.map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center gap-2.5 rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-card-alt)] p-2"
                    >
                      <div className="h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-[var(--bg-mint)]">
                        {t.thumbnailUrl ? (
                          <img src={t.thumbnailUrl} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center">♪</div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[12px] font-bold">{t.title}</div>
                        <div className="truncate text-[10px] text-[var(--text-muted)]">{t.artist}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handlePlayTrack(t)}
                        className="h-8 cursor-pointer rounded-full bg-[#2E7D5B] px-3 text-[11px] font-bold text-white"
                      >
                        Play
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRemovePlaylistTrack(t.id)}
                        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-[var(--bg-card)] text-[13px] font-bold"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="flex gap-2">
                <div className="flex flex-1 items-center rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] px-3.5 py-1.5 focus-within:ring-2 focus-within:ring-[var(--accent-warm)]">
                  <input
                    type="text"
                    value={newPlaylistName}
                    onChange={(e) => setNewPlaylistName(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && void handleCreatePlaylist()}
                    placeholder="New playlist name..."
                    className="w-full bg-transparent text-[12px] font-medium"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void handleCreatePlaylist()}
                  className="h-10 cursor-pointer rounded-full border border-dashed border-[var(--accent-warm)] bg-[var(--bg-peach)] px-4 text-[12px] font-bold"
                >
                  + Plant
                </button>
              </div>

              <div className="space-y-2">
                {playlists.map((pl) => (
                  <div
                    key={pl.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      setSelectedPlaylistId(pl.id);
                      setOpenedPlaylistId(pl.id);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedPlaylistId(pl.id);
                        setOpenedPlaylistId(pl.id);
                      }
                    }}
                    className="flex cursor-pointer items-center justify-between rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-card-alt)] p-3 shadow-2xs transition-colors hover:bg-[var(--bg-butter)]/50"
                  >
                    <div className="min-w-0 flex-1 pr-2">
                      <div className="truncate text-[13px] font-extrabold">{pl.name}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {pl.tracks.length} {pl.tracks.length === 1 ? "track" : "tracks"} · Tap to open
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={pl.tracks.length === 0}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handlePlayPlaylist(pl.tracks, true);
                        }}
                        className="h-9 cursor-pointer rounded-full bg-[var(--text-main)] px-3 text-[11px] font-bold text-[var(--bg-shell)] disabled:opacity-40"
                      >
                        Shuffle
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDeletePlaylist(pl.id);
                        }}
                        className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[var(--bg-card)] text-[14px] font-bold"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {/* LIST VIEW for Saved Offline Downloads */}
      {subTab === "downloads" && (
        <section className="space-y-2">
          {downloads.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-[var(--border-warm)] bg-[var(--bg-card)] p-5 text-center text-[12px] text-[var(--text-muted)]">
              No offline MP3s yet. Click ↓ on any search track to save it into Music/TreeMusic.
            </div>
          ) : (
            downloads.map((d) => (
              <div
                key={d.id}
                className="flex items-center gap-3 rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-card-alt)] p-2.5"
              >
                <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl bg-[var(--bg-mint)]">
                  {d.thumbnailUrl ? (
                    <img src={d.thumbnailUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">♪</div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-bold">{d.title}</div>
                  <div className="text-[11px] text-[var(--text-muted)]">{d.artist}</div>
                </div>
                <button
                  type="button"
                  onClick={() => void handlePlayTrack(d)}
                  className="h-9 cursor-pointer rounded-full bg-[#2E7D5B] px-4 text-[12px] font-bold text-white"
                >
                  Play
                </button>
              </div>
            ))
          )}
        </section>
      )}
    </div>
  );
}
