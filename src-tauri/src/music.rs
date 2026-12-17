use std::fs::File;
use std::io::BufReader;
#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

fn apply_no_window(cmd: &mut Command) {
    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
}
use std::sync::{mpsc, Arc, Mutex};

use rodio::{Decoder, OutputStream, Sink};
use serde::{Deserialize, Serialize};

use crate::error::AppError;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum TrackKind {
    Youtube,
    Local,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TrackResult {
    pub id: String,
    pub kind: TrackKind,
    pub title: String,
    pub artist: String,
    pub duration_secs: Option<u32>,
    pub source: String,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum PlaybackStatus {
    Stopped,
    Loading,
    Playing,
    Paused,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaybackState {
    pub status: PlaybackStatus,
    pub current_track: Option<TrackResult>,
    pub position_secs: u32,
    pub duration_secs: Option<u32>,
    pub volume: f32,
    pub queue: Vec<TrackResult>,
}

enum AudioCmd {
    PlayFile(PathBuf, f32),
    Pause,
    Resume,
    Stop,
    Volume(f32),
}

pub struct MusicController {
    state: Arc<Mutex<PlaybackState>>,
    tx: mpsc::Sender<AudioCmd>,
    cache_dir: PathBuf,
}

impl MusicController {
    pub fn new(cache_dir: PathBuf) -> Self {
        let _ = std::fs::create_dir_all(&cache_dir);
        let (tx, rx) = mpsc::channel::<AudioCmd>();

        std::thread::spawn(move || {
            let stream_pair = OutputStream::try_default().ok();
            let mut sink: Option<Sink> = None;

            for cmd in rx {
                match cmd {
                    AudioCmd::PlayFile(path, vol) => {
                        if let Some(old) = sink.take() {
                            old.stop();
                        }
                        if let Some((_, ref handle)) = stream_pair {
                            if let Ok(new_sink) = Sink::try_new(handle) {
                                new_sink.set_volume(vol.clamp(0.0, 1.0));
                                if let Ok(file) = File::open(&path) {
                                    if let Ok(source) = Decoder::new(BufReader::new(file)) {
                                        new_sink.append(source);
                                        sink = Some(new_sink);
                                    }
                                }
                            }
                        }
                    }
                    AudioCmd::Pause => {
                        if let Some(ref s) = sink {
                            s.pause();
                        }
                    }
                    AudioCmd::Resume => {
                        if let Some(ref s) = sink {
                            s.play();
                        }
                    }
                    AudioCmd::Stop => {
                        if let Some(old) = sink.take() {
                            old.stop();
                        }
                    }
                    AudioCmd::Volume(v) => {
                        if let Some(ref s) = sink {
                            s.set_volume(v.clamp(0.0, 1.0));
                        }
                    }
                }
            }
        });

        Self {
            state: Arc::new(Mutex::new(PlaybackState {
                status: PlaybackStatus::Stopped,
                current_track: None,
                position_secs: 0,
                duration_secs: None,
                volume: 0.8,
                queue: Vec::new(),
            })),
            tx,
            cache_dir,
        }
    }

    pub fn get_state(&self) -> Result<PlaybackState, AppError> {
        self.state
            .lock()
            .map(|s| s.clone())
            .map_err(|_| AppError::Media("Music mutex poisoned".to_string()))
    }

    pub fn play(
        &self,
        source: String,
        kind: Option<TrackKind>,
        title: Option<String>,
        artist: Option<String>,
    ) -> Result<PlaybackState, AppError> {
        let resolved_kind = kind.unwrap_or_else(|| {
            if source.starts_with("http://") || source.starts_with("https://") {
                TrackKind::Youtube
            } else {
                TrackKind::Local
            }
        });

        let local_path = match resolved_kind {
            TrackKind::Local => {
                let p = PathBuf::from(&source);
                if !p.exists() || !p.is_file() {
                    return Err(AppError::NotFound(format!(
                        "Audio file not found: {source}"
                    )));
                }
                p
            }
            TrackKind::Youtube => download_yt_audio(&source, &self.cache_dir)?,
        };

        let track = TrackResult {
            id: source.clone(),
            kind: resolved_kind,
            title: title.unwrap_or_else(|| {
                local_path
                    .file_stem()
                    .and_then(|s| s.to_str())
                    .unwrap_or("Audio Track")
                    .to_string()
            }),
            artist: artist.unwrap_or_else(|| "Tree Audio".to_string()),
            duration_secs: None,
            source,
        };

        let vol = self.get_state()?.volume;
        self.tx
            .send(AudioCmd::PlayFile(local_path, vol))
            .map_err(|e| AppError::Media(e.to_string()))?;

        let mut guard = self
            .state
            .lock()
            .map_err(|_| AppError::Media("Music mutex poisoned".to_string()))?;
        guard.status = PlaybackStatus::Playing;
        guard.current_track = Some(track);
        guard.position_secs = 0;
        Ok(guard.clone())
    }

    pub fn pause(&self) -> Result<PlaybackState, AppError> {
        self.tx
            .send(AudioCmd::Pause)
            .map_err(|e| AppError::Media(e.to_string()))?;
        let mut guard = self
            .state
            .lock()
            .map_err(|_| AppError::Media("Music mutex poisoned".to_string()))?;
        if guard.status == PlaybackStatus::Playing {
            guard.status = PlaybackStatus::Paused;
        }
        Ok(guard.clone())
    }

    pub fn resume(&self) -> Result<PlaybackState, AppError> {
        self.tx
            .send(AudioCmd::Resume)
            .map_err(|e| AppError::Media(e.to_string()))?;
        let mut guard = self
            .state
            .lock()
            .map_err(|_| AppError::Media("Music mutex poisoned".to_string()))?;
        if guard.status == PlaybackStatus::Paused {
            guard.status = PlaybackStatus::Playing;
        }
        Ok(guard.clone())
    }

    pub fn stop(&self) -> Result<PlaybackState, AppError> {
        self.tx
            .send(AudioCmd::Stop)
            .map_err(|e| AppError::Media(e.to_string()))?;
        let mut guard = self
            .state
            .lock()
            .map_err(|_| AppError::Media("Music mutex poisoned".to_string()))?;
        guard.status = PlaybackStatus::Stopped;
        guard.position_secs = 0;
        Ok(guard.clone())
    }

    pub fn set_volume(&self, volume: f32) -> Result<PlaybackState, AppError> {
        let clamped = volume.clamp(0.0, 1.0);
        self.tx
            .send(AudioCmd::Volume(clamped))
            .map_err(|e| AppError::Media(e.to_string()))?;
        let mut guard = self
            .state
            .lock()
            .map_err(|_| AppError::Media("Music mutex poisoned".to_string()))?;
        guard.volume = clamped;
        Ok(guard.clone())
    }

    pub fn queue_add(&self, track: TrackResult) -> Result<PlaybackState, AppError> {
        let mut guard = self
            .state
            .lock()
            .map_err(|_| AppError::Media("Music mutex poisoned".to_string()))?;
        guard.queue.push(track);
        Ok(guard.clone())
    }

    pub fn queue_next(&self) -> Result<PlaybackState, AppError> {
        let next_track = {
            let mut guard = self
                .state
                .lock()
                .map_err(|_| AppError::Media("Music mutex poisoned".to_string()))?;
            if guard.queue.is_empty() {
                return Ok(guard.clone());
            }
            guard.queue.remove(0)
        };
        self.play(
            next_track.source,
            Some(next_track.kind),
            Some(next_track.title),
            Some(next_track.artist),
        )
    }

    pub fn play_playlist(&self, tracks: Vec<TrackResult>) -> Result<PlaybackState, AppError> {
        if tracks.is_empty() {
            return Err(AppError::Validation("Playlist has no tracks".to_string()));
        }
        let mut iter = tracks.into_iter();
        let first = iter.next().expect("non-empty playlist");
        {
            let mut guard = self
                .state
                .lock()
                .map_err(|_| AppError::Media("Music mutex poisoned".to_string()))?;
            guard.queue = iter.collect();
        }
        self.play(
            first.source,
            Some(first.kind),
            Some(first.title),
            Some(first.artist),
        )
    }
}

/// Searches YouTube via `yt-dlp` using typed args (no shell interpolation).
pub fn search_yt_dlp(query: &str, limit: u8) -> Result<Vec<TrackResult>, AppError> {
    let clean = query.trim();
    if clean.is_empty() {
        return Err(AppError::Validation(
            "Search query cannot be empty".to_string(),
        ));
    }
    let count = limit.clamp(1, 10);
    let fetch_count = count.saturating_mul(2).clamp(2, 16);
    let search_arg = format!("ytsearch{fetch_count}:{clean}");

    let mut cmd = Command::new("yt-dlp");
    cmd.args([
        "--dump-json",
        "--flat-playlist",
        "--no-warnings",
        &search_arg,
    ]);
    apply_no_window(&mut cmd);
    let output = cmd
        .output()
        .map_err(|e| AppError::Media(format!("Failed to invoke yt-dlp: {e}")))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(AppError::Media(format!("yt-dlp search failed: {stderr}")));
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let parsed: Vec<TrackResult> = stdout.lines().filter_map(parse_yt_dlp_json_line).collect();
    Ok(rank_official_tracks(parsed, count as usize))
}

/// Ranks tracks toward real/official artists (`- Topic`, `VEVO`, `Official`) and filters out long noise.
pub fn rank_official_tracks(tracks: Vec<TrackResult>, limit: usize) -> Vec<TrackResult> {
    let mut scored: Vec<(i32, TrackResult)> = tracks
        .into_iter()
        .filter(|t| {
            t.duration_secs
                .map(|d| (30..=900).contains(&d))
                .unwrap_or(true)
        })
        .map(|mut t| {
            let artist_low = t.artist.to_lowercase();
            let title_low = t.title.to_lowercase();
            let mut score = 0i32;

            if t.artist.ends_with(" - Topic") {
                score += 50;
                t.artist = t.artist.trim_end_matches(" - Topic").to_string();
            }
            if artist_low.contains("vevo") || artist_low.contains("official") {
                score += 35;
            }
            if title_low.contains("official audio") || title_low.contains("official music video") {
                score += 20;
            }
            if title_low.contains("reaction")
                || title_low.contains("10 hours")
                || title_low.contains("nightcore")
                || title_low.contains("slowed")
            {
                score -= 40;
            }
            (score, t)
        })
        .collect();

    scored.sort_by_key(|(s, _)| std::cmp::Reverse(*s));
    scored.into_iter().take(limit).map(|(_, t)| t).collect()
}

pub fn parse_yt_dlp_json_line(line: &str) -> Option<TrackResult> {
    let v: serde_json::Value = serde_json::from_str(line).ok()?;
    let id = v.get("id")?.as_str()?.to_string();
    let title = v.get("title")?.as_str()?.to_string();
    let artist = v
        .get("uploader")
        .or_else(|| v.get("channel"))
        .and_then(|x| x.as_str())
        .unwrap_or("YouTube")
        .to_string();
    let duration_secs = v.get("duration").and_then(|x| x.as_f64()).map(|d| d as u32);
    let source = v
        .get("webpage_url")
        .or_else(|| v.get("url"))
        .and_then(|x| x.as_str())
        .map(|s| {
            if s.starts_with("http") {
                s.to_string()
            } else {
                format!("https://www.youtube.com/watch?v={s}")
            }
        })
        .unwrap_or_else(|| format!("https://www.youtube.com/watch?v={id}"));

    Some(TrackResult {
        id,
        kind: TrackKind::Youtube,
        title,
        artist,
        duration_secs,
        source,
    })
}

fn download_yt_audio(url: &str, cache_dir: &Path) -> Result<PathBuf, AppError> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err(AppError::Validation("Invalid YouTube URL".to_string()));
    }
    let out_tmpl = cache_dir.join("%(id)s.%(ext)s");
    let mut cmd = Command::new("yt-dlp");
    cmd.args([
        "-f",
        "bestaudio[ext=m4a]/bestaudio/best",
        "-x",
        "--audio-format",
        "mp3",
        "--no-playlist",
        "--no-warnings",
        "--print",
        "after_move:filepath",
        "-o",
        &out_tmpl.to_string_lossy(),
        url,
    ]);
    apply_no_window(&mut cmd);
    let output = cmd
        .output()
        .map_err(|e| AppError::Media(format!("yt-dlp execution failed: {e}")))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(AppError::Media(format!(
            "yt-dlp audio fetch failed: {stderr}"
        )));
    }

    let path_str = String::from_utf8_lossy(&output.stdout)
        .lines()
        .last()
        .unwrap_or("")
        .trim()
        .to_string();
    let path = PathBuf::from(&path_str);
    if !path.exists() {
        return Err(AppError::Media(
            "yt-dlp did not produce an audio file".to_string(),
        ));
    }
    Ok(path)
}

/// Downloads a YouTube track permanently as MP3 into `download_dir` (with CREATE_NO_WINDOW).
pub fn download_track_permanently(url: &str, download_dir: &Path) -> Result<TrackResult, AppError> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err(AppError::Validation("Invalid YouTube URL".to_string()));
    }
    std::fs::create_dir_all(download_dir).map_err(|e| AppError::Io(e.to_string()))?;
    let canon_dir =
        std::fs::canonicalize(download_dir).map_err(|e| AppError::InvalidPath(e.to_string()))?;

    let out_tmpl = canon_dir.join("%(title)s [%(id)s].%(ext)s");
    let mut cmd = Command::new("yt-dlp");
    cmd.args([
        "-f",
        "bestaudio[ext=m4a]/bestaudio/best",
        "-x",
        "--audio-format",
        "mp3",
        "--no-playlist",
        "--no-warnings",
        "--print",
        "after_move:filepath",
        "-o",
        &out_tmpl.to_string_lossy(),
        url,
    ]);
    apply_no_window(&mut cmd);
    let output = cmd
        .output()
        .map_err(|e| AppError::Media(format!("yt-dlp download failed: {e}")))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(AppError::Media(format!("yt-dlp download error: {stderr}")));
    }

    let path_str = String::from_utf8_lossy(&output.stdout)
        .lines()
        .last()
        .unwrap_or("")
        .trim()
        .to_string();
    let path = PathBuf::from(&path_str);
    if !path.exists() {
        return Err(AppError::Media(
            "Download completed but file not found".to_string(),
        ));
    }
    let title = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Downloaded Track")
        .to_string();

    Ok(TrackResult {
        id: path.to_string_lossy().to_string(),
        kind: TrackKind::Local,
        title,
        artist: "Saved Offline".to_string(),
        duration_secs: None,
        source: path.to_string_lossy().to_string(),
    })
}

/// Lists local downloaded audio tracks in `download_dir`.
pub fn list_downloaded_tracks(download_dir: &Path) -> Result<Vec<TrackResult>, AppError> {
    std::fs::create_dir_all(download_dir).map_err(|e| AppError::Io(e.to_string()))?;
    let canon_dir =
        std::fs::canonicalize(download_dir).map_err(|e| AppError::InvalidPath(e.to_string()))?;
    let mut tracks = Vec::new();
    let entries = std::fs::read_dir(&canon_dir).map_err(|e| AppError::Io(e.to_string()))?;

    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|s| s.to_lowercase())
            .unwrap_or_default();
        if matches!(ext.as_str(), "mp3" | "m4a" | "flac" | "wav" | "ogg") {
            let title = path
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("Audio")
                .to_string();
            let path_str = path.to_string_lossy().to_string();
            tracks.push(TrackResult {
                id: path_str.clone(),
                kind: TrackKind::Local,
                title,
                artist: "Saved Offline".to_string(),
                duration_secs: None,
                source: path_str,
            });
        }
    }
    Ok(tracks)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_yt_dlp_json_line_offline() {
        let json = r#"{"id":"dQw4w9WgXcQ","title":"Lofi Study Beats","uploader":"ChillChannel","duration":185.0,"url":"dQw4w9WgXcQ"}"#;
        let track = parse_yt_dlp_json_line(json).expect("valid track");
        assert_eq!(track.id, "dQw4w9WgXcQ");
        assert_eq!(track.title, "Lofi Study Beats");
        assert_eq!(track.artist, "ChillChannel");
        assert_eq!(track.duration_secs, Some(185));
        assert_eq!(track.source, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    }

    #[test]
    fn clamps_volume_and_manages_queue() {
        let ctrl = MusicController::new(std::env::temp_dir().join("tree_music_test"));
        let st = ctrl.set_volume(2.5).expect("volume clamp");
        assert!((st.volume - 1.0).abs() < 1e-6);

        let st2 = ctrl
            .queue_add(TrackResult {
                id: "1".into(),
                kind: TrackKind::Local,
                title: "Test".into(),
                artist: "Artist".into(),
                duration_secs: Some(60),
                source: "test.mp3".into(),
            })
            .expect("queue add");
        assert_eq!(st2.queue.len(), 1);
    }

    #[test]
    fn ranks_official_topic_artists_above_noise() {
        let raw = vec![
            TrackResult {
                id: "1".into(),
                kind: TrackKind::Youtube,
                title: "Song (10 hours slowed)".into(),
                artist: "RandomUploader".into(),
                duration_secs: Some(36000),
                source: "https://youtube.com/1".into(),
            },
            TrackResult {
                id: "2".into(),
                kind: TrackKind::Youtube,
                title: "Song (Reaction)".into(),
                artist: "Reactor".into(),
                duration_secs: Some(210),
                source: "https://youtube.com/2".into(),
            },
            TrackResult {
                id: "3".into(),
                kind: TrackKind::Youtube,
                title: "Song (Official Audio)".into(),
                artist: "Real Artist - Topic".into(),
                duration_secs: Some(200),
                source: "https://youtube.com/3".into(),
            },
        ];
        let ranked = rank_official_tracks(raw, 5);
        assert_eq!(ranked.len(), 2);
        assert_eq!(ranked[0].id, "3");
        assert_eq!(ranked[0].artist, "Real Artist");
    }
}
