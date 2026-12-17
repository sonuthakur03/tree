import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { PlaybackState, TrackResult } from "../types/ipc";

interface Props {
  playback: PlaybackState;
  onStateChange: (next: PlaybackState) => void;
}

export function MusicPanel({ playback, onStateChange }: Props) {
  const [query, setQuery] = useState("");
  const [localPath, setLocalPath] = useState("");
  const [results, setResults] = useState<TrackResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [loadingTrack, setLoadingTrack] = useState(false);
  const [err, setErr] = useState<string | null>(null);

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
    } catch (e) {
      setErr(typeof e === "object" && e && "message" in e ? String((e as { message: string }).message) : String(e));
    } finally {
      setSearching(false);
    }
  }

  async function handlePlayTrack(track: TrackResult) {
    setLoadingTrack(true);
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
      setLoadingTrack(false);
    }
  }

  async function handlePlayLocal() {
    if (!localPath.trim()) return;
    setErr(null);
    try {
      const next = await invoke<PlaybackState>("music_play", {
        source: localPath.trim(),
        kind: "local",
      });
      onStateChange(next);
    } catch (e) {
      setErr(typeof e === "object" && e && "message" in e ? String((e as { message: string }).message) : String(e));
    }
  }

  async function handleQueueAdd(track: TrackResult) {
    const next = await invoke<PlaybackState>("music_queue_add", { track });
    onStateChange(next);
  }

  async function handleVolume(v: number) {
    const next = await invoke<PlaybackState>("music_volume", { volume: v });
    onStateChange(next);
  }

  return (
    <div className="space-y-2.5">
      {err && (
        <div role="alert" className="border border-[#E5A93C]/50 bg-[#191B1F] p-2 text-[12px]">
          {err}
        </div>
      )}

      {/* Search YouTube Ad-Free */}
      <section className="space-y-1.5 border border-[#272A30] bg-[#191B1F] p-2">
        <div className="flex gap-1.5">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void handleSearch()}
            placeholder="Search YT Music (ad-free)..."
            className="flex-1 border border-[#272A30] bg-[#111214] px-2 py-1 text-[12px] text-[#ECEEF2] placeholder-[#8B92A0]"
          />
          <button
            type="button"
            disabled={searching}
            onClick={() => void handleSearch()}
            className="border border-[#E5A93C] bg-[#E5A93C]/15 px-2.5 py-1 text-[11px] font-medium"
          >
            {searching ? "..." : "Search"}
          </button>
        </div>

        <div className="flex gap-1.5">
          <input
            type="text"
            value={localPath}
            onChange={(e) => setLocalPath(e.target.value)}
            placeholder="Local .mp3/.flac path..."
            className="flex-1 border border-[#272A30] bg-[#111214] px-2 py-1 text-[11px] text-[#ECEEF2] placeholder-[#8B92A0]"
          />
          <button
            type="button"
            onClick={() => void handlePlayLocal()}
            className="border border-[#272A30] bg-[#111214] px-2 py-1 text-[11px] hover:border-[#E5A93C]"
          >
            Play File
          </button>
        </div>
      </section>

      {/* Volume */}
      <section className="flex items-center justify-between border border-[#272A30] bg-[#191B1F] px-2.5 py-1.5">
        <span className="text-[11px] text-[#8B92A0]">Volume</span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={playback.volume}
          onChange={(e) => void handleVolume(Number(e.target.value))}
          aria-label="Volume"
          className="w-40 accent-[#E5A93C]"
        />
      </section>

      {/* Results */}
      <section className="border border-[#272A30] bg-[#191B1F] p-2">
        {loadingTrack && (
          <div className="mb-1.5 text-[11px] text-[#E5A93C]">Extracting audio stream...</div>
        )}
        {results.length === 0 ? (
          <p className="text-[12px] text-[#8B92A0]">
            Search any song or paste a local audio file path to play ad-free.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {results.map((t) => (
              <li
                key={t.id}
                className="flex items-center justify-between border-b border-[#272A30]/60 pb-1.5 text-[12px] last:border-b-0"
              >
                <div className="min-w-0 flex-1 pr-2">
                  <div className="truncate font-medium text-[#ECEEF2]">{t.title}</div>
                  <div className="truncate text-[11px] text-[#8B92A0]">{t.artist}</div>
                </div>
                <div className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    onClick={() => void handlePlayTrack(t)}
                    className="border border-[#272A30] bg-[#111214] px-2 py-0.5 text-[11px] hover:border-[#E5A93C]"
                  >
                    Play
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleQueueAdd(t)}
                    className="border border-[#272A30] bg-[#111214] px-1.5 py-0.5 text-[11px]"
                  >
                    +Q
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {playback.queue.length > 0 && (
        <section className="border border-[#272A30] bg-[#191B1F] p-2">
          <div className="mb-1 text-[11px] text-[#8B92A0]">
            Up Next ({playback.queue.length})
          </div>
          <ul className="space-y-1 text-[11px] text-[#ECEEF2]">
            {playback.queue.map((q, idx) => (
              <li key={`${q.id}-${idx}`} className="truncate">
                {idx + 1}. {q.title}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
