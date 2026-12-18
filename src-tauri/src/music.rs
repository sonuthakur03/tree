use std::collections::HashMap;
use std::fs::File;
use std::io::{BufReader, Read};
#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{mpsc, Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use rodio::{Decoder, OutputStream, Sink, Source};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};

use crate::error::AppError;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

fn apply_no_window(cmd: &mut Command) {
    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
}

/// Strips Windows `\\?\` verbatim UNC prefix so external CLIs like `yt-dlp`/`ffmpeg` handle paths reliably.
pub fn strip_verbatim_prefix(path: &Path) -> PathBuf {
    let s = path.to_string_lossy();
    if let Some(stripped) = s.strip_prefix(r"\\?\") {
        PathBuf::from(stripped)
    } else {
        path.to_path_buf()
    }
}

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
    pub thumbnail_url: Option<String>,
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
    pub shuffle: bool,
    pub queue: Vec<TrackResult>,
}

enum AudioCmd {
    PlayLocal(PathBuf, f32),
    PlayStreamUrl(String, f32),
    Pause,
    Resume,
    Stop,
    Volume(f32),
    SetApp(AppHandle),
}

/// Streaming 44.1kHz stereo signed 16-bit PCM source backed by an `ffmpeg` child stdout pipe
/// and a bounded feeder channel so the WASAPI audio callback never blocks on process startup.
struct PcmPipeSource {
    child: Child,
    rx: mpsc::Receiver<Vec<f32>>,
    current: Vec<f32>,
    idx: usize,
    finished: bool,
}

fn bytes_to_f32_samples(bytes: &[u8]) -> Vec<f32> {
    let mut out = Vec::with_capacity(bytes.len() / 2);
    for pair in bytes.as_chunks::<2>().0 {
        let sample = i16::from_le_bytes(*pair);
        out.push(f32::from(sample) / 32768.0);
    }
    out
}

impl PcmPipeSource {
    fn spawn(stream_url: &str) -> Result<Self, AppError> {
        let mut cmd = Command::new("ffmpeg");
        cmd.args([
            "-reconnect",
            "1",
            "-reconnect_streamed",
            "1",
            "-reconnect_delay_max",
            "4",
            "-loglevel",
            "error",
            "-i",
            stream_url,
            "-vn",
            "-f",
            "s16le",
            "-ar",
            "44100",
            "-ac",
            "2",
            "pipe:1",
        ])
        .stdin(Stdio::null())
        .stderr(Stdio::piped())
        .stdout(Stdio::piped());
        apply_no_window(&mut cmd);

        let mut child = cmd
            .spawn()
            .map_err(|e| AppError::Media(format!("Failed to spawn ffmpeg streamer: {e}")))?;
        let mut stdout = child
            .stdout
            .take()
            .ok_or_else(|| AppError::Media("Failed to open ffmpeg stdout".to_string()))?;

        // Pre-buffer initial PCM frames before handing off to rodio's real-time audio callback.
        let mut first_buf = vec![0u8; 16_384];
        let mut filled = 0usize;
        while filled < 4096 {
            match stdout.read(&mut first_buf[filled..]) {
                Ok(0) | Err(_) => break,
                Ok(n) => filled += n,
            }
        }
        // Align to even byte count (2 bytes per i16 sample).
        filled -= filled % 2;

        if filled == 0 {
            let mut err_msg = String::new();
            if let Some(mut stderr) = child.stderr.take() {
                let _ = stderr.read_to_string(&mut err_msg);
            }
            let _ = child.kill();
            let _ = child.wait();
            let detail = if err_msg.trim().is_empty() {
                "ffmpeg produced no audio samples".to_string()
            } else {
                err_msg.trim().to_string()
            };
            return Err(AppError::Media(detail));
        }

        let initial_samples = bytes_to_f32_samples(&first_buf[..filled]);
        let (tx, rx) = mpsc::sync_channel::<Vec<f32>>(64);

        std::thread::spawn(move || {
            let mut buf = vec![0u8; 8192];
            let mut carry: Option<u8> = None;
            loop {
                let start = if let Some(b) = carry.take() {
                    buf[0] = b;
                    1
                } else {
                    0
                };
                match stdout.read(&mut buf[start..]) {
                    Ok(0) | Err(_) => break,
                    Ok(n) => {
                        let total = start + n;
                        let usable = total - (total % 2);
                        if total % 2 == 1 {
                            carry = Some(buf[total - 1]);
                        }
                        if usable > 0 {
                            let samples = bytes_to_f32_samples(&buf[..usable]);
                            if tx.send(samples).is_err() {
                                break;
                            }
                        }
                    }
                }
            }
        });

        Ok(Self {
            child,
            rx,
            current: initial_samples,
            idx: 0,
            finished: false,
        })
    }
}

impl Iterator for PcmPipeSource {
    type Item = f32;

    fn next(&mut self) -> Option<Self::Item> {
        if self.finished {
            return None;
        }
        while self.idx >= self.current.len() {
            match self.rx.recv() {
                Ok(chunk) if !chunk.is_empty() => {
                    self.current = chunk;
                    self.idx = 0;
                }
                Ok(_) => {}
                Err(_) => {
                    self.finished = true;
                    return None;
                }
            }
        }
        let sample = self.current[self.idx];
        self.idx += 1;
        Some(sample)
    }
}

impl Source for PcmPipeSource {
    fn current_frame_len(&self) -> Option<usize> {
        None
    }
    fn channels(&self) -> u16 {
        2
    }
    fn sample_rate(&self) -> u32 {
        44_100
    }
    fn total_duration(&self) -> Option<Duration> {
        None
    }
}

impl Drop for PcmPipeSource {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

type SearchCache = Arc<Mutex<HashMap<String, (Instant, Vec<TrackResult>)>>>;
type StreamCache = Arc<Mutex<HashMap<String, (Instant, String)>>>;

#[derive(Clone)]
pub struct MusicController {
    state: Arc<Mutex<PlaybackState>>,
    tx: mpsc::Sender<AudioCmd>,
    search_cache: SearchCache,
    stream_cache: StreamCache,
}

impl MusicController {
    pub fn new(cache_dir: PathBuf) -> Self {
        let _ = std::fs::create_dir_all(&cache_dir);
        let (tx, rx) = mpsc::channel::<AudioCmd>();
        let state = Arc::new(Mutex::new(PlaybackState {
            status: PlaybackStatus::Stopped,
            current_track: None,
            position_secs: 0,
            duration_secs: None,
            volume: 0.8,
            shuffle: false,
            queue: Vec::new(),
        }));
        let stream_cache = Arc::new(Mutex::new(HashMap::new()));

        let state_bg = Arc::clone(&state);
        let tx_bg = tx.clone();
        let stream_cache_bg = Arc::clone(&stream_cache);

        std::thread::spawn(move || {
            let mut stream_pair = OutputStream::try_default().ok();
            let mut sink: Option<Sink> = None;
            let mut app_handle: Option<AppHandle> = None;
            let mut last_tick = Instant::now();

            loop {
                let is_playing_now = state_bg
                    .lock()
                    .map(|g| g.status == PlaybackStatus::Playing)
                    .unwrap_or(false);

                let recv_res = if is_playing_now {
                    rx.recv_timeout(Duration::from_millis(250))
                } else {
                    rx.recv().map_err(|_| mpsc::RecvTimeoutError::Disconnected)
                };

                match recv_res {
                    Ok(AudioCmd::SetApp(h)) => {
                        app_handle = Some(h);
                    }
                    Ok(AudioCmd::PlayLocal(path, vol)) => {
                        if let Some(old) = sink.take() {
                            old.stop();
                        }
                        if stream_pair.is_none() {
                            stream_pair = OutputStream::try_default().ok();
                        }
                        let mut started = false;
                        if let Some((_, ref handle)) = stream_pair {
                            if let Ok(new_sink) = Sink::try_new(handle) {
                                new_sink.set_volume(vol.clamp(0.0, 1.0));
                                if let Ok(file) = File::open(&path) {
                                    if let Ok(source) = Decoder::new(BufReader::new(file)) {
                                        new_sink.append(source);
                                        sink = Some(new_sink);
                                        last_tick = Instant::now();
                                        started = true;
                                    }
                                }
                            }
                        }
                        if !started {
                            if let Ok(mut g) = state_bg.lock() {
                                g.status = PlaybackStatus::Stopped;
                                g.position_secs = 0;
                                if let Some(ref app) = app_handle {
                                    let _ = app.emit("music-state", &*g);
                                }
                            }
                        }
                    }
                    Ok(AudioCmd::PlayStreamUrl(url, vol)) => {
                        if let Some(old) = sink.take() {
                            old.stop();
                        }
                        if stream_pair.is_none() {
                            stream_pair = OutputStream::try_default().ok();
                        }
                        let mut started = false;
                        if let Some((_, ref handle)) = stream_pair {
                            if let Ok(new_sink) = Sink::try_new(handle) {
                                new_sink.set_volume(vol.clamp(0.0, 1.0));
                                if let Ok(source) = PcmPipeSource::spawn(&url) {
                                    new_sink.append(source);
                                    sink = Some(new_sink);
                                    last_tick = Instant::now();
                                    started = true;
                                }
                            }
                        }
                        if !started {
                            if let Ok(mut g) = state_bg.lock() {
                                g.status = PlaybackStatus::Stopped;
                                g.position_secs = 0;
                                if let Some(ref app) = app_handle {
                                    let _ = app.emit("music-state", &*g);
                                }
                            }
                        }
                    }
                    Ok(AudioCmd::Pause) => {
                        if let Some(ref s) = sink {
                            s.pause();
                        }
                    }
                    Ok(AudioCmd::Resume) => {
                        if let Some(ref s) = sink {
                            s.play();
                            last_tick = Instant::now();
                        }
                    }
                    Ok(AudioCmd::Stop) => {
                        if let Some(old) = sink.take() {
                            old.stop();
                        }
                    }
                    Ok(AudioCmd::Volume(v)) => {
                        if let Some(ref s) = sink {
                            s.set_volume(v.clamp(0.0, 1.0));
                        }
                    }
                    Err(mpsc::RecvTimeoutError::Timeout) => {}
                    Err(mpsc::RecvTimeoutError::Disconnected) => break,
                }

                // Poll playback position & detect natural track end -> Auto-Next!
                let active_playing = state_bg
                    .lock()
                    .map(|g| g.status == PlaybackStatus::Playing)
                    .unwrap_or(false);

                if active_playing {
                    if let Some(ref s) = sink {
                        if s.empty() {
                            // Advance automatically to next track in queue
                            let maybe_next = pop_next_from_state(&state_bg);
                            if let Some((next_track, vol)) = maybe_next {
                                match next_track.kind {
                                    TrackKind::Local => {
                                        let _ = tx_bg.send(AudioCmd::PlayLocal(
                                            PathBuf::from(&next_track.source),
                                            vol,
                                        ));
                                        prefetch_next_track(&state_bg, &stream_cache_bg);
                                    }
                                    TrackKind::Youtube => {
                                        // Offload yt-dlp stream lookup so audio controls stay responsive
                                        let cache_bg = Arc::clone(&stream_cache_bg);
                                        let tx_worker = tx_bg.clone();
                                        let state_worker = Arc::clone(&state_bg);
                                        let app_worker = app_handle.clone();
                                        let src_url = next_track.source;
                                        std::thread::spawn(move || {
                                            match resolve_direct_audio_url_cached(
                                                &src_url, &cache_bg,
                                            ) {
                                                Ok(u) => {
                                                    let _ = tx_worker
                                                        .send(AudioCmd::PlayStreamUrl(u, vol));
                                                    prefetch_next_track(&state_worker, &cache_bg);
                                                }
                                                Err(_) => {
                                                    if let Ok(mut g) = state_worker.lock() {
                                                        g.status = PlaybackStatus::Stopped;
                                                        g.position_secs = 0;
                                                        if let Some(ref app) = app_worker {
                                                            let _ = app.emit("music-state", &*g);
                                                        }
                                                    }
                                                }
                                            }
                                        });
                                    }
                                }
                            }
                            if let (Some(ref app), Ok(snap)) = (&app_handle, state_bg.lock()) {
                                let _ = app.emit("music-state", &*snap);
                            }
                        } else if last_tick.elapsed() >= Duration::from_secs(1) {
                            last_tick = Instant::now();
                            if let Ok(mut g) = state_bg.lock() {
                                if g.status == PlaybackStatus::Playing {
                                    g.position_secs = g.position_secs.saturating_add(1);
                                    if let Some(ref app) = app_handle {
                                        let _ = app.emit("music-state", &*g);
                                    }
                                }
                            }
                        }
                    }
                }
            }
        });

        Self {
            state,
            tx,
            search_cache: Arc::new(Mutex::new(HashMap::new())),
            stream_cache,
        }
    }

    pub fn attach_app(&self, app: AppHandle) {
        let _ = self.tx.send(AudioCmd::SetApp(app));
    }

    pub fn get_state(&self) -> Result<PlaybackState, AppError> {
        self.state
            .lock()
            .map(|s| s.clone())
            .map_err(|_| AppError::Media("Music mutex poisoned".to_string()))
    }

    pub fn search_cached(&self, query: &str, limit: u8) -> Result<Vec<TrackResult>, AppError> {
        let key = format!("{}:{limit}", query.trim().to_lowercase());
        if let Ok(cache) = self.search_cache.lock() {
            if let Some((ts, items)) = cache.get(&key) {
                if ts.elapsed() < Duration::from_secs(600) {
                    return Ok(items.clone());
                }
            }
        }
        let fresh = search_yt_dlp(query, limit)?;
        if let Ok(mut cache) = self.search_cache.lock() {
            if cache.len() >= 32 {
                cache.clear();
            }
            cache.insert(key, (Instant::now(), fresh.clone()));
        }
        Ok(fresh)
    }

    pub fn play(
        &self,
        source: String,
        kind: Option<TrackKind>,
        title: Option<String>,
        artist: Option<String>,
        thumbnail_url: Option<String>,
    ) -> Result<PlaybackState, AppError> {
        let resolved_kind = kind.unwrap_or_else(|| {
            if source.starts_with("http://") || source.starts_with("https://") {
                TrackKind::Youtube
            } else {
                TrackKind::Local
            }
        });

        let vol = self.get_state()?.volume;
        let thumb = thumbnail_url.or_else(|| infer_yt_thumbnail(&source));

        let (cmd, fallback_title) = match resolved_kind {
            TrackKind::Local => {
                let p = PathBuf::from(&source);
                if !p.exists() || !p.is_file() {
                    return Err(AppError::NotFound(format!(
                        "Audio file not found: {source}"
                    )));
                }
                let stem = p
                    .file_stem()
                    .and_then(|s| s.to_str())
                    .unwrap_or("Audio Track")
                    .to_string();
                (AudioCmd::PlayLocal(p, vol), stem)
            }
            TrackKind::Youtube => {
                let stream_url = resolve_direct_audio_url_cached(&source, &self.stream_cache)?;
                (
                    AudioCmd::PlayStreamUrl(stream_url, vol),
                    "Streaming Track".to_string(),
                )
            }
        };

        let track = TrackResult {
            id: source.clone(),
            kind: resolved_kind,
            title: title.unwrap_or(fallback_title),
            artist: artist.unwrap_or_else(|| "Tree Audio".to_string()),
            duration_secs: None,
            source,
            thumbnail_url: thumb,
        };

        self.tx
            .send(cmd)
            .map_err(|e| AppError::Media(e.to_string()))?;

        let snapshot = {
            let mut guard = self
                .state
                .lock()
                .map_err(|_| AppError::Media("Music mutex poisoned".to_string()))?;
            guard.status = PlaybackStatus::Playing;
            guard.current_track = Some(track);
            guard.position_secs = 0;
            guard.clone()
        };

        prefetch_next_track(&self.state, &self.stream_cache);
        Ok(snapshot)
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

    pub fn toggle_shuffle(&self) -> Result<PlaybackState, AppError> {
        let mut guard = self
            .state
            .lock()
            .map_err(|_| AppError::Media("Music mutex poisoned".to_string()))?;
        guard.shuffle = !guard.shuffle;
        if guard.shuffle && guard.queue.len() > 1 {
            fisher_yates_shuffle(&mut guard.queue);
        }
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
            let idx = if guard.shuffle && guard.queue.len() > 1 {
                pseudo_rand_index(guard.queue.len())
            } else {
                0
            };
            guard.queue.remove(idx)
        };
        self.play(
            next_track.source,
            Some(next_track.kind),
            Some(next_track.title),
            Some(next_track.artist),
            next_track.thumbnail_url,
        )
    }

    pub fn play_playlist(
        &self,
        mut tracks: Vec<TrackResult>,
        shuffle: bool,
    ) -> Result<PlaybackState, AppError> {
        if tracks.is_empty() {
            return Err(AppError::Validation("Playlist has no tracks".to_string()));
        }
        if shuffle && tracks.len() > 1 {
            fisher_yates_shuffle(&mut tracks);
        }
        let mut iter = tracks.into_iter();
        let Some(first) = iter.next() else {
            return Err(AppError::Validation("Playlist has no tracks".to_string()));
        };
        {
            let mut guard = self
                .state
                .lock()
                .map_err(|_| AppError::Media("Music mutex poisoned".to_string()))?;
            guard.shuffle = shuffle;
            guard.queue = iter.collect();
        }
        self.play(
            first.source,
            Some(first.kind),
            Some(first.title),
            Some(first.artist),
            first.thumbnail_url,
        )
    }
}

fn pop_next_from_state(state: &Arc<Mutex<PlaybackState>>) -> Option<(TrackResult, f32)> {
    let mut g = state.lock().ok()?;
    if g.queue.is_empty() {
        g.status = PlaybackStatus::Stopped;
        g.position_secs = 0;
        return None;
    }
    let idx = if g.shuffle && g.queue.len() > 1 {
        pseudo_rand_index(g.queue.len())
    } else {
        0
    };
    let next_track = g.queue.remove(idx);
    g.current_track = Some(next_track.clone());
    g.position_secs = 0;
    g.status = PlaybackStatus::Playing;
    Some((next_track, g.volume))
}

fn prefetch_next_track(
    state: &Arc<Mutex<PlaybackState>>,
    stream_cache: &Arc<Mutex<HashMap<String, (Instant, String)>>>,
) {
    let next_url = state
        .lock()
        .ok()
        .and_then(|g| g.queue.first().cloned())
        .filter(|t| t.kind == TrackKind::Youtube)
        .map(|t| t.source);

    if let Some(url) = next_url {
        let cache = Arc::clone(stream_cache);
        std::thread::spawn(move || {
            let _ = resolve_direct_audio_url_cached(&url, &cache);
        });
    }
}

fn pseudo_rand_index(len: usize) -> usize {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.subsec_nanos() as usize)
        .unwrap_or(0);
    nanos % len
}

/// In-place Fisher-Yates shuffle O(N).
pub fn fisher_yates_shuffle<T>(items: &mut [T]) {
    let mut seed = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos() as u64)
        .unwrap_or(42);
    for i in (1..items.len()).rev() {
        seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1);
        let j = (seed as usize) % (i + 1);
        items.swap(i, j);
    }
}

fn resolve_direct_audio_url_cached(
    url: &str,
    cache: &Arc<Mutex<HashMap<String, (Instant, String)>>>,
) -> Result<String, AppError> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err(AppError::Validation("Invalid YouTube URL".to_string()));
    }
    if let Ok(guard) = cache.lock() {
        if let Some((ts, direct)) = guard.get(url) {
            if ts.elapsed() < Duration::from_secs(1800) {
                return Ok(direct.clone());
            }
        }
    }

    let mut cmd = Command::new("yt-dlp");
    cmd.args([
        "-f",
        "bestaudio[ext=m4a]/bestaudio/best",
        "-g",
        "--no-playlist",
        "--no-warnings",
        url,
    ]);
    apply_no_window(&mut cmd);
    let output = cmd
        .output()
        .map_err(|e| AppError::Media(format!("yt-dlp stream resolve failed: {e}")))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(AppError::Media(format!("yt-dlp stream error: {stderr}")));
    }

    let stream_url = String::from_utf8_lossy(&output.stdout)
        .lines()
        .next()
        .unwrap_or("")
        .trim()
        .to_string();
    if stream_url.is_empty() {
        return Err(AppError::Media(
            "yt-dlp returned empty stream URL".to_string(),
        ));
    }

    if let Ok(mut guard) = cache.lock() {
        if guard.len() >= 32 {
            guard.clear();
        }
        guard.insert(url.to_string(), (Instant::now(), stream_url.clone()));
    }
    Ok(stream_url)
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
        "--skip-download",
        "--no-warnings",
        "--extractor-args",
        "youtube:skip=dash,hls",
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

pub fn infer_yt_thumbnail(url_or_id: &str) -> Option<String> {
    if let Some(pos) = url_or_id.find("v=") {
        let rest = &url_or_id[pos + 2..];
        let id: String = rest.chars().take_while(|c| *c != '&').collect();
        if !id.is_empty() {
            return Some(format!("https://i.ytimg.com/vi/{id}/mqdefault.jpg"));
        }
    }
    None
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

    let thumbnail_url = v
        .get("thumbnail")
        .and_then(|x| x.as_str())
        .map(String::from)
        .or_else(|| {
            v.get("thumbnails")
                .and_then(|t| t.as_array())
                .and_then(|arr| arr.last())
                .and_then(|item| item.get("url"))
                .and_then(|u| u.as_str())
                .map(String::from)
        })
        .or_else(|| Some(format!("https://i.ytimg.com/vi/{id}/mqdefault.jpg")));

    Some(TrackResult {
        id,
        kind: TrackKind::Youtube,
        title,
        artist,
        duration_secs,
        source,
        thumbnail_url,
    })
}

/// Downloads a YouTube track permanently as MP3 into `download_dir`.
/// Strips `\\?\` UNC prefix and locates written audio file reliably via ID fallback.
pub fn download_track_permanently(url: &str, download_dir: &Path) -> Result<TrackResult, AppError> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err(AppError::Validation("Invalid YouTube URL".to_string()));
    }
    std::fs::create_dir_all(download_dir).map_err(|e| AppError::Io(e.to_string()))?;
    let canon_dir = strip_verbatim_prefix(
        &std::fs::canonicalize(download_dir).map_err(|e| AppError::InvalidPath(e.to_string()))?,
    );

    let out_tmpl = canon_dir.join("%(title).80s [%(id)s].%(ext)s");
    let mut cmd = Command::new("yt-dlp");
    cmd.args([
        "-f",
        "bestaudio[ext=m4a]/bestaudio/best",
        "-x",
        "--audio-format",
        "mp3",
        "--restrict-filenames",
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

    let printed = String::from_utf8_lossy(&output.stdout)
        .lines()
        .last()
        .unwrap_or("")
        .trim()
        .to_string();

    let mut path = PathBuf::from(&printed);
    if !path.exists() {
        // Fallback scan in canon_dir by video ID tag `[id]`
        let vid_id = url
            .split("v=")
            .nth(1)
            .map(|s| s.split('&').next().unwrap_or(s))
            .unwrap_or("");
        if let Ok(entries) = std::fs::read_dir(&canon_dir) {
            for entry in entries.flatten() {
                let p = entry.path();
                if p.is_file() {
                    let fname = p.file_name().and_then(|n| n.to_str()).unwrap_or("");
                    if !vid_id.is_empty() && fname.contains(&format!("[{vid_id}]")) {
                        path = p;
                        break;
                    }
                }
            }
        }
    }

    if !path.exists() {
        return Err(AppError::Media(
            "Download finished but output file could not be located in folder".to_string(),
        ));
    }

    let title = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Downloaded Track")
        .to_string();
    let thumb = infer_yt_thumbnail(url);

    Ok(TrackResult {
        id: path.to_string_lossy().to_string(),
        kind: TrackKind::Local,
        title,
        artist: "Saved Offline".to_string(),
        duration_secs: None,
        source: path.to_string_lossy().to_string(),
        thumbnail_url: thumb,
    })
}

pub fn list_downloaded_tracks(download_dir: &Path) -> Result<Vec<TrackResult>, AppError> {
    std::fs::create_dir_all(download_dir).map_err(|e| AppError::Io(e.to_string()))?;
    let canon_dir = strip_verbatim_prefix(
        &std::fs::canonicalize(download_dir).map_err(|e| AppError::InvalidPath(e.to_string()))?,
    );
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
            let thumb = extract_bracket_yt_id(&title)
                .map(|id| format!("https://i.ytimg.com/vi/{id}/mqdefault.jpg"));
            tracks.push(TrackResult {
                id: path_str.clone(),
                kind: TrackKind::Local,
                title,
                artist: "Saved Offline".to_string(),
                duration_secs: None,
                source: path_str,
                thumbnail_url: thumb,
            });
        }
    }
    Ok(tracks)
}

fn extract_bracket_yt_id(stem: &str) -> Option<&str> {
    let start = stem.rfind('[')? + 1;
    let end = stem[start..].find(']')? + start;
    let id = &stem[start..end];
    if id.len() >= 8 {
        Some(id)
    } else {
        None
    }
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
        assert_eq!(
            track.thumbnail_url.as_deref(),
            Some("https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg")
        );
    }

    #[test]
    fn strips_windows_verbatim_unc_prefix() {
        let p = Path::new(r"\\?\C:\Users\Acer\Music\TreeMusic");
        assert_eq!(
            strip_verbatim_prefix(p),
            PathBuf::from(r"C:\Users\Acer\Music\TreeMusic")
        );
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
                thumbnail_url: None,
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
                thumbnail_url: None,
            },
            TrackResult {
                id: "2".into(),
                kind: TrackKind::Youtube,
                title: "Song (Reaction)".into(),
                artist: "Reactor".into(),
                duration_secs: Some(210),
                source: "https://youtube.com/2".into(),
                thumbnail_url: None,
            },
            TrackResult {
                id: "3".into(),
                kind: TrackKind::Youtube,
                title: "Song (Official Audio)".into(),
                artist: "Real Artist - Topic".into(),
                duration_secs: Some(200),
                source: "https://youtube.com/3".into(),
                thumbnail_url: None,
            },
        ];
        let ranked = rank_official_tracks(raw, 5);
        assert_eq!(ranked.len(), 2);
        assert_eq!(ranked[0].id, "3");
        assert_eq!(ranked[0].artist, "Real Artist");
    }

    #[test]
    fn handles_empty_playlist_shuffle_and_bracket_id() {
        let ctrl = MusicController::new(std::env::temp_dir().join("tree_music_test_2"));
        assert!(ctrl.play_playlist(Vec::new(), true).is_err());
        let st = ctrl.queue_next().expect("empty queue ok");
        assert_eq!(st.status, PlaybackStatus::Stopped);

        let mut items = vec![1, 2, 3, 4, 5];
        fisher_yates_shuffle(&mut items);
        items.sort();
        assert_eq!(items, vec![1, 2, 3, 4, 5]);

        assert_eq!(
            extract_bracket_yt_id("Lofi Beats [dQw4w9WgXcQ]"),
            Some("dQw4w9WgXcQ")
        );
        assert_eq!(extract_bracket_yt_id("NoIdTrack"), None);
    }
}
