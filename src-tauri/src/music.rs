use std::fs::File;
use std::io::BufReader;
use std::path::{Path, PathBuf};
use std::process::Command;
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
    let search_arg = format!("ytsearch{count}:{clean}");

    let output = Command::new("yt-dlp")
        .args([
            "--dump-json",
            "--flat-playlist",
            "--no-warnings",
            &search_arg,
        ])
        .output()
        .map_err(|e| AppError::Media(format!("Failed to invoke yt-dlp: {e}")))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(AppError::Media(format!("yt-dlp search failed: {stderr}")));
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    Ok(stdout.lines().filter_map(parse_yt_dlp_json_line).collect())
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
    let output = Command::new("yt-dlp")
        .args([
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
        ])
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
}
