import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { MusicPlaylist, PlaybackState, TrackResult } from "../types/ipc";

interface Props {
  playback: PlaybackState;
  onStateChange: (next: PlaybackState) => void;
}

type MusicTab = "discover" | "playlists" | "downloads";

export function MusicPanel({ playback, onStateChange }: Props) {
  const [subTab, setSubTab] = useState<MusicTab>("discover");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<TrackResult[]>([]);
  const [playlists, setPlaylists] = useState<MusicPlaylist[]>([]);
  const [downloads, setDownloads] = useState<TrackResult[]>([]);
  const [newPlaylistName, setNewPlaylistName] = useState("");
  const [activePlaylistId, setActivePlaylistId] = useState<number | null>(null);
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
      if (pls.length > 0 && activePlaylistId === null) {
        setActivePlaylistId(pls[0].id);
      }
    } catch {
      // ignore initial load hiccups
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
      });
      onStateChange(next);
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
      setActivePlaylistId(pl.id);
      await refreshLibrary();
    } catch (e) {
      setErr(String(e));
    }
  }

  async function handleAddToPlaylist(track: TrackResult) {
    let targetId = activePlaylistId;
    if (targetId === null) {
      const created = await invoke<MusicPlaylist>("playlist_create", { name: "My Garden" });
      targetId = created.id;
      setActivePlaylistId(targetId);
    }
    await invoke("playlist_add_track", { playlistId: targetId, track });
    setMsg("Added to playlist");
    await refreshLibrary();
  }

  async function handlePlayPlaylist(tracks: TrackResult[]) {
    if (tracks.length === 0) return;
    const next = await invoke<PlaybackState>("playlist_play", { tracks });
    onStateChange(next);
  }

  async function handleDeletePlaylist(id: number) {
    await invoke("playlist_delete", { id });
    if (activePlaylistId === id) setActivePlaylistId(null);
    await refreshLibrary();
  }

  async function handleVolume(v: number) {
    const next = await invoke<PlaybackState>("music_volume", { volume: v });
    onStateChange(next);
  }

  return (
    <div className="space-y-3">
      {/* Search Pill */}
      <div className="flex items-center gap-1.5 rounded-full border border-[#E2D9CB] bg-[#F4ECE0] px-3 py-1.5">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void handleSearch()}
          placeholder="Search tracks, artists, playlists..."
          className="flex-1 bg-transparent text-[12px] text-[#1F3A2B] placeholder-[#5C6F63] focus:outline-none"
        />
        <button
          type="button"
          disabled={searching}
          onClick={() => void handleSearch()}
          className="cursor-pointer rounded-full bg-[#3D7A5A] px-3 py-1 text-[11px] font-semibold text-[#FBF7F0]"
        >
          {searching ? "..." : "Find"}
        </button>
      </div>

      {/* Sub-navigation Bento Pills */}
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
            onClick={() => setSubTab(id)}
            className={`cursor-pointer rounded-full border py-1.5 text-[11px] font-semibold transition-colors ${
              subTab === id
                ? "border-[#E07A5F] bg-[#F9E4B7] text-[#1F3A2B]"
                : "border-[#E2D9CB] bg-[#F4ECE0] text-[#5C6F63] hover:text-[#1F3A2B]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {err && (
        <div role="alert" className="rounded-2xl border border-[#E07A5F] bg-[#F3C4AE]/40 p-2.5 text-[12px]">
          {err}
        </div>
      )}
      {msg && (
        <div className="rounded-2xl border border-[#3D7A5A]/40 bg-[#E6F0EA] px-3 py-1.5 text-[11px] font-medium text-[#1F3A2B]">
          {msg}
        </div>
      )}

      {/* Volume Pill */}
      <div className="flex items-center justify-between rounded-full border border-[#E2D9CB] bg-[#F4ECE0] px-3.5 py-1.5">
        <span className="text-[11px] font-medium text-[#5C6F63]">Volume</span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={playback.volume}
          onChange={(e) => void handleVolume(Number(e.target.value))}
          aria-label="Volume"
          className="w-48 accent-[#3D7A5A]"
        />
      </div>

      {subTab === "discover" && (
        <section className="grid grid-cols-2 gap-2">
          {results.length === 0 ? (
            <div className="col-span-2 rounded-3xl border border-dashed border-[#E2D9CB] bg-[#F4ECE0]/60 p-4 text-center text-[12px] text-[#5C6F63]">
              Search any song above for ad-free official artist audio, download MP3s, or plant a playlist.
            </div>
          ) : (
            results.map((t) => (
              <div
                key={t.id}
                className="flex flex-col justify-between rounded-2xl border border-[#E2D9CB] bg-[#F4ECE0] p-2.5 shadow-2xs"
              >
                <div>
                  <div className="line-clamp-2 text-[12px] font-semibold text-[#1F3A2B]">
                    {t.title}
                  </div>
                  <div className="mt-0.5 truncate text-[10px] text-[#5C6F63]">{t.artist}</div>
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-1">
                  <button
                    type="button"
                    disabled={busyId === t.id}
                    onClick={() => void handlePlayTrack(t)}
                    className="cursor-pointer rounded-full bg-[#3D7A5A] px-2.5 py-1 text-[10px] font-semibold text-[#FBF7F0]"
                  >
                    {busyId === t.id ? "..." : "Play"}
                  </button>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => void handleAddToPlaylist(t)}
                      title="Save to active playlist"
                      className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-[#E2D9CB] bg-[#FBF7F0] text-[11px] font-bold"
                    >
                      +
                    </button>
                    <button
                      type="button"
                      disabled={busyId === t.id}
                      onClick={() => void handleDownload(t)}
                      title="Download MP3 offline"
                      className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-[#E2D9CB] bg-[#F9E4B7] text-[11px] font-bold"
                    >
                      ↓
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </section>
      )}

      {subTab === "playlists" && (
        <section className="space-y-2.5">
          <div className="flex gap-1.5">
            <input
              type="text"
              value={newPlaylistName}
              onChange={(e) => setNewPlaylistName(e.target.value)}
              placeholder="New playlist name..."
              className="flex-1 rounded-full border border-[#E2D9CB] bg-[#F4ECE0] px-3 py-1.5 text-[12px] text-[#1F3A2B] placeholder-[#5C6F63]"
            />
            <button
              type="button"
              onClick={() => void handleCreatePlaylist()}
              className="cursor-pointer rounded-full border border-dashed border-[#E07A5F] bg-[#F3C4AE]/40 px-3.5 py-1.5 text-[11px] font-semibold text-[#1F3A2B]"
            >
              + Plant
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {playlists.map((pl) => {
              const selected = activePlaylistId === pl.id;
              return (
                <div
                  key={pl.id}
                  onClick={() => setActivePlaylistId(pl.id)}
                  className={`cursor-pointer rounded-2xl border p-2.5 transition-colors ${
                    selected
                      ? "border-[#E07A5F] bg-[#F9E4B7]/70"
                      : "border-[#E2D9CB] bg-[#F4ECE0]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-1">
                    <div className="truncate text-[12px] font-semibold text-[#1F3A2B]">
                      {pl.name}
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDeletePlaylist(pl.id);
                      }}
                      className="text-[11px] text-[#5C6F63] hover:text-[#1F3A2B]"
                    >
                      ×
                    </button>
                  </div>
                  <div className="mt-1 text-[10px] text-[#5C6F63]">
                    {pl.tracks.length} {pl.tracks.length === 1 ? "track" : "tracks"}
                  </div>
                  <button
                    type="button"
                    disabled={pl.tracks.length === 0}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handlePlayPlaylist(pl.tracks);
                    }}
                    className="mt-2 cursor-pointer rounded-full bg-[#3D7A5A] px-3 py-0.5 text-[10px] font-semibold text-[#FBF7F0] disabled:opacity-40"
                  >
                    Play All
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {subTab === "downloads" && (
        <section className="space-y-1.5">
          {downloads.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-[#E2D9CB] bg-[#F4ECE0]/60 p-4 text-center text-[12px] text-[#5C6F63]">
              No offline MP3s yet. Click ↓ on any search track to save it into Music/TreeMusic.
            </div>
          ) : (
            downloads.map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between rounded-2xl border border-[#E2D9CB] bg-[#F4ECE0] px-3 py-2"
              >
                <div className="min-w-0 flex-1 pr-2">
                  <div className="truncate text-[12px] font-semibold text-[#1F3A2B]">
                    {d.title}
                  </div>
                  <div className="text-[10px] text-[#5C6F63]">{d.artist}</div>
                </div>
                <button
                  type="button"
                  onClick={() => void handlePlayTrack(d)}
                  className="cursor-pointer rounded-full bg-[#3D7A5A] px-3 py-1 text-[10px] font-semibold text-[#FBF7F0]"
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
