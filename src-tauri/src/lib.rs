pub mod ai;
pub mod db;
pub mod error;
pub mod feeds;
pub mod focus;
pub mod music;
pub mod notes;
pub mod timer;
pub mod window;

use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager, State,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};
use tauri_plugin_notification::NotificationExt;

use crate::ai::{AiController, ChatMessage, OllamaStatus};
use crate::db::{AppSettings, AppSettingsPatch, DbState, DockEdge, MusicPlaylist};
use crate::error::AppError;
use crate::feeds::{
    fetch_live_quote, fetch_live_rss, fetch_merolagani_nepse_map, validate_http_url,
    validate_stock_symbol, FeedError, NewsFetchResult, RssFeed, StockQuote, StockWatchItem,
    StocksFetchResult,
};
use crate::focus::{
    capture_screen_png, is_protected_process, FocusConfig, FocusController, FocusRule,
    FocusRuleInput, FocusRuleKind, FocusState, ScreenRegion, ScreenshotResult,
};
use crate::music::{
    download_track_permanently, list_downloaded_tracks, strip_verbatim_prefix, MusicController,
    PlaybackState, TrackKind, TrackResult,
};
use crate::notes::{
    append_clip, delete_note, list_markdown_notes, read_clipboard_text, read_note, write_note,
    NoteClipEvent, NoteMeta,
};
use crate::timer::{TimerController, TimerSession, TimerStartRequest, TimerState};
use crate::window::{
    apply_window_dock, apply_window_dock_animated, snap_window_to_nearest_edge, WindowController,
    WindowState,
};

fn clean_dir_input(raw: &str) -> Option<PathBuf> {
    let cleaned = raw.trim().trim_matches('"').trim();
    if cleaned.is_empty() {
        None
    } else {
        Some(PathBuf::from(cleaned))
    }
}

fn resolve_notes_root(
    app: &AppHandle,
    db: &DbState,
    override_dir: Option<String>,
) -> Result<PathBuf, AppError> {
    if let Some(p) = override_dir.as_deref().and_then(clean_dir_input) {
        return Ok(p);
    }
    let settings = db.get_settings()?;
    if let Some(p) = settings
        .notes_vault_dir
        .as_deref()
        .and_then(clean_dir_input)
    {
        return Ok(p);
    }
    let docs = app
        .path()
        .document_dir()
        .map_err(|e| AppError::Io(e.to_string()))?;
    Ok(docs.join("TreeNotes"))
}

fn resolve_screenshot_root(
    app: &AppHandle,
    db: &DbState,
    override_dir: Option<String>,
) -> Result<PathBuf, AppError> {
    if let Some(p) = override_dir.as_deref().and_then(clean_dir_input) {
        return Ok(p);
    }
    let settings = db.get_settings()?;
    if let Some(p) = settings.screenshot_dir.as_deref().and_then(clean_dir_input) {
        return Ok(p);
    }
    let pics = app
        .path()
        .picture_dir()
        .map_err(|e| AppError::Io(e.to_string()))?;
    Ok(pics.join("TreeSnaps"))
}

fn resolve_music_download_root(
    app: &AppHandle,
    db: &DbState,
    override_dir: Option<String>,
) -> Result<PathBuf, AppError> {
    if let Some(p) = override_dir.as_deref().and_then(clean_dir_input) {
        return Ok(p);
    }
    let settings = db.get_settings()?;
    if let Some(p) = settings
        .music_download_dir
        .as_deref()
        .and_then(clean_dir_input)
    {
        return Ok(p);
    }
    let audio = app
        .path()
        .audio_dir()
        .map_err(|e| AppError::Io(e.to_string()))?;
    Ok(audio.join("TreeMusic"))
}

#[tauri::command]
fn window_get_state(ctrl: State<'_, WindowController>) -> Result<WindowState, AppError> {
    ctrl.get_state()
}

#[tauri::command]
async fn toggle_sidebar_dock(
    app: AppHandle,
    db: State<'_, DbState>,
    ctrl: State<'_, WindowController>,
    edge: DockEdge,
    collapsed: bool,
) -> Result<WindowState, AppError> {
    let win = app
        .get_webview_window("main")
        .ok_or_else(|| AppError::Window("Main window not found".to_string()))?;
    let prev = ctrl.get_state()?;
    let keep_y = if collapsed { prev.y_px } else { None };
    apply_window_dock_animated(&win, prev.collapsed, edge, collapsed, keep_y).await?;
    let next = ctrl.set_state(edge, collapsed, None)?;
    let _ = db.update_settings(AppSettingsPatch {
        dock_edge: Some(edge),
        ..Default::default()
    })?;
    Ok(next)
}

#[tauri::command]
fn window_snap_nearest_edge(
    app: AppHandle,
    db: State<'_, DbState>,
    ctrl: State<'_, WindowController>,
) -> Result<WindowState, AppError> {
    let win = app
        .get_webview_window("main")
        .ok_or_else(|| AppError::Window("Main window not found".to_string()))?;
    let prev = ctrl.get_state()?;
    let (edge, snap_y) = snap_window_to_nearest_edge(&win, prev.collapsed)?;
    let next = ctrl.set_state(edge, prev.collapsed, Some(snap_y))?;
    let _ = db.update_settings(AppSettingsPatch {
        dock_edge: Some(edge),
        ..Default::default()
    })?;
    Ok(next)
}

#[tauri::command]
fn app_quit(
    app: AppHandle,
    focus: State<'_, FocusController>,
    music: State<'_, MusicController>,
) -> Result<(), AppError> {
    let _ = music.stop();
    let _ = focus.stop();
    app.exit(0);
    Ok(())
}

#[tauri::command]
fn settings_get(db: State<'_, DbState>) -> Result<AppSettings, AppError> {
    db.get_settings()
}

#[tauri::command]
fn settings_update(
    db: State<'_, DbState>,
    patch: AppSettingsPatch,
) -> Result<AppSettings, AppError> {
    db.update_settings(patch)
}

// --- Phase 3: Notes ---
#[tauri::command]
fn notes_list(
    app: AppHandle,
    db: State<'_, DbState>,
    dir: Option<String>,
) -> Result<Vec<NoteMeta>, AppError> {
    let root = resolve_notes_root(&app, &db, dir)?;
    list_markdown_notes(&root)
}

#[tauri::command]
fn notes_read(app: AppHandle, db: State<'_, DbState>, path: String) -> Result<String, AppError> {
    let root = resolve_notes_root(&app, &db, None)?;
    read_note(&root, &path)
}

#[tauri::command]
fn notes_write(
    app: AppHandle,
    db: State<'_, DbState>,
    path: String,
    content: String,
) -> Result<NoteMeta, AppError> {
    let root = resolve_notes_root(&app, &db, None)?;
    write_note(&root, &path, &content)
}

#[tauri::command]
fn notes_delete(app: AppHandle, db: State<'_, DbState>, path: String) -> Result<(), AppError> {
    let root = resolve_notes_root(&app, &db, None)?;
    delete_note(&root, &path)
}

#[tauri::command]
fn notes_append_clip(
    app: AppHandle,
    db: State<'_, DbState>,
    text: String,
    source_hint: Option<String>,
) -> Result<NoteMeta, AppError> {
    let root = resolve_notes_root(&app, &db, None)?;
    let settings = db.get_settings()?;
    let meta = append_clip(
        &root,
        &settings.inbox_note_filename,
        &text,
        source_hint.as_deref(),
    )?;
    let preview: String = text.trim().chars().take(80).collect();
    let _ = app.emit(
        "notes-clip-saved",
        NoteClipEvent {
            path: meta.path.clone(),
            preview,
            saved_at_unix: meta.updated_at_unix,
        },
    );
    Ok(meta)
}

#[tauri::command]
fn notes_get_vault_path(app: AppHandle, db: State<'_, DbState>) -> Result<String, AppError> {
    let root = resolve_notes_root(&app, &db, None)?;
    let canon = crate::notes::ensure_canonical_root(&root)?;
    Ok(strip_verbatim_prefix(&canon).to_string_lossy().to_string())
}

#[tauri::command]
fn notes_open_folder(app: AppHandle, db: State<'_, DbState>) -> Result<(), AppError> {
    let root = resolve_notes_root(&app, &db, None)?;
    let canon = crate::notes::ensure_canonical_root(&root)?;
    let display = strip_verbatim_prefix(&canon);
    #[cfg(target_os = "windows")]
    {
        use std::process::{Command, Stdio};
        Command::new("explorer.exe")
            .arg(display)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|e| AppError::Io(format!("Failed to open notes folder: {e}")))?;
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = display;
    }
    Ok(())
}

// --- Phase 2: Timer ---
#[tauri::command]
fn timer_start(
    app: AppHandle,
    timer: State<'_, TimerController>,
    req: TimerStartRequest,
) -> Result<TimerState, AppError> {
    let (state, gen) = timer.start(req)?;
    timer.spawn_tick_loop(app, gen);
    Ok(state)
}

#[tauri::command]
fn timer_pause(timer: State<'_, TimerController>) -> Result<TimerState, AppError> {
    timer.pause()
}

#[tauri::command]
fn timer_resume(app: AppHandle, timer: State<'_, TimerController>) -> Result<TimerState, AppError> {
    let (state, maybe_gen) = timer.resume()?;
    if let Some(gen) = maybe_gen {
        timer.spawn_tick_loop(app, gen);
    }
    Ok(state)
}

#[tauri::command]
fn timer_reset(timer: State<'_, TimerController>) -> Result<TimerState, AppError> {
    timer.reset()
}

#[tauri::command]
fn timer_get_state(timer: State<'_, TimerController>) -> Result<TimerState, AppError> {
    timer.get_state()
}

#[tauri::command]
fn timer_list_sessions(
    db: State<'_, DbState>,
    limit: Option<u32>,
) -> Result<Vec<TimerSession>, AppError> {
    db.list_timer_sessions(limit.unwrap_or(20).min(100))
}

// --- Phase 2: RSS & Stocks ---
#[tauri::command]
fn news_list_feeds(db: State<'_, DbState>) -> Result<Vec<RssFeed>, AppError> {
    db.list_rss_feeds()
}

#[tauri::command]
fn news_add_feed(
    db: State<'_, DbState>,
    url: String,
    title: Option<String>,
) -> Result<RssFeed, AppError> {
    let clean_url = validate_http_url(&url)?;
    let clean_title = title
        .map(|t| t.trim().to_string())
        .filter(|t| !t.is_empty())
        .unwrap_or_else(|| clean_url.clone());
    db.add_rss_feed(&clean_url, &clean_title)
}

#[tauri::command]
fn news_remove_feed(db: State<'_, DbState>, id: i64) -> Result<(), AppError> {
    db.remove_rss_feed(id)
}

#[tauri::command]
async fn fetch_news(
    db: State<'_, DbState>,
    http: State<'_, reqwest::Client>,
    feeds: Option<Vec<String>>,
) -> Result<NewsFetchResult, AppError> {
    let stored = db.list_rss_feeds()?;
    let target_feeds: Vec<(String, String)> = match feeds {
        Some(urls) => urls
            .into_iter()
            .filter_map(|u| validate_http_url(&u).ok())
            .map(|u| (u.clone(), u))
            .collect(),
        None => stored
            .into_iter()
            .filter(|f| f.enabled)
            .map(|f| (f.url, f.title))
            .collect(),
    };
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| AppError::Internal(e.to_string()))?
        .as_secs() as i64;
    let mut all_items = Vec::new();
    let mut failed_feeds = Vec::new();
    let mut used_cache = false;

    for (url, title) in target_feeds {
        match fetch_live_rss(&http, &url, &title).await {
            Ok(items) => {
                let _ = db.update_rss_cache(&url, &items, now);
                all_items.extend(items);
            }
            Err(e) => {
                failed_feeds.push(FeedError {
                    feed_url: url.clone(),
                    reason: e.to_string(),
                });
                if let Ok(cached) = db.load_cached_news(&url) {
                    if !cached.is_empty() {
                        used_cache = true;
                        all_items.extend(cached);
                    }
                }
            }
        }
    }
    Ok(NewsFetchResult {
        items: all_items,
        failed_feeds,
        from_cache: used_cache,
    })
}

#[tauri::command]
fn stocks_list_watchlist(db: State<'_, DbState>) -> Result<Vec<StockWatchItem>, AppError> {
    db.list_stock_watchlist()
}

#[tauri::command]
fn stocks_add_symbol(db: State<'_, DbState>, symbol: String) -> Result<StockWatchItem, AppError> {
    let clean = validate_stock_symbol(&symbol)?;
    db.add_stock_symbol(&clean)
}

#[tauri::command]
fn stocks_remove_symbol(db: State<'_, DbState>, symbol: String) -> Result<(), AppError> {
    let clean = validate_stock_symbol(&symbol)?;
    db.remove_stock_symbol(&clean)
}

#[tauri::command]
async fn fetch_stocks(
    db: State<'_, DbState>,
    http: State<'_, reqwest::Client>,
    symbols: Option<Vec<String>>,
) -> Result<StocksFetchResult, AppError> {
    let target_symbols: Vec<String> = match symbols {
        Some(list) => list
            .into_iter()
            .filter_map(|s| validate_stock_symbol(&s).ok())
            .collect(),
        None => db
            .list_stock_watchlist()?
            .into_iter()
            .map(|w| w.symbol)
            .collect(),
    };
    let mut quotes = Vec::new();
    let mut failed_symbols = Vec::new();
    let mut used_cache = false;
    let mut nepse_map: Option<std::collections::HashMap<String, StockQuote>> = None;

    for sym in target_symbols {
        let is_explicit_nepse = sym.ends_with(".NP");
        let resolved: Result<StockQuote, AppError> = if is_explicit_nepse {
            if nepse_map.is_none() {
                if let Ok(m) = fetch_merolagani_nepse_map(&http).await {
                    nepse_map = Some(m);
                }
            }
            let base = sym.trim_end_matches(".NP");
            nepse_map
                .as_ref()
                .and_then(|m| m.get(base).cloned())
                .map(|mut q| {
                    q.symbol = sym.clone();
                    q
                })
                .ok_or_else(|| AppError::NotFound(format!("NEPSE symbol {sym} not found")))
        } else {
            match fetch_live_quote(&http, &sym).await {
                Ok(q) => Ok(q),
                Err(_) => {
                    if nepse_map.is_none() {
                        if let Ok(m) = fetch_merolagani_nepse_map(&http).await {
                            nepse_map = Some(m);
                        }
                    }
                    nepse_map
                        .as_ref()
                        .and_then(|m| m.get(sym.as_str()).cloned())
                        .ok_or_else(|| AppError::Network(format!("Quote not found for {sym}")))
                }
            }
        };

        match resolved {
            Ok(q) => {
                let _ = db.update_stock_quote(&q);
                quotes.push(q);
            }
            Err(_) => {
                failed_symbols.push(sym.clone());
                if let Ok(Some(cached)) = db.load_cached_quote(&sym) {
                    used_cache = true;
                    quotes.push(cached);
                }
            }
        }
    }
    Ok(StocksFetchResult {
        quotes,
        failed_symbols,
        from_cache: used_cache,
    })
}

// --- Phase 4: Music ---
#[tauri::command]
async fn music_search(
    music: State<'_, MusicController>,
    query: String,
    limit: Option<u8>,
) -> Result<Vec<TrackResult>, AppError> {
    let ctrl = music.inner().clone();
    let lim = limit.unwrap_or(8);
    tokio::task::spawn_blocking(move || ctrl.search_cached(&query, lim))
        .await
        .map_err(|e| AppError::Media(e.to_string()))?
}

#[tauri::command]
async fn music_play(
    app: AppHandle,
    music: State<'_, MusicController>,
    source: String,
    kind: Option<TrackKind>,
    title: Option<String>,
    artist: Option<String>,
    thumbnail_url: Option<String>,
) -> Result<PlaybackState, AppError> {
    let ctrl = music.inner().clone();
    let state =
        tokio::task::spawn_blocking(move || ctrl.play(source, kind, title, artist, thumbnail_url))
            .await
            .map_err(|e| AppError::Media(e.to_string()))??;
    let _ = app.emit("music-state", &state);
    Ok(state)
}

#[tauri::command]
fn music_pause(
    app: AppHandle,
    music: State<'_, MusicController>,
) -> Result<PlaybackState, AppError> {
    let state = music.pause()?;
    let _ = app.emit("music-state", &state);
    Ok(state)
}

#[tauri::command]
fn music_resume(
    app: AppHandle,
    music: State<'_, MusicController>,
) -> Result<PlaybackState, AppError> {
    let state = music.resume()?;
    let _ = app.emit("music-state", &state);
    Ok(state)
}

#[tauri::command]
fn music_stop(
    app: AppHandle,
    music: State<'_, MusicController>,
) -> Result<PlaybackState, AppError> {
    let state = music.stop()?;
    let _ = app.emit("music-state", &state);
    Ok(state)
}

#[tauri::command]
fn music_volume(
    app: AppHandle,
    music: State<'_, MusicController>,
    volume: f32,
) -> Result<PlaybackState, AppError> {
    let state = music.set_volume(volume)?;
    let _ = app.emit("music-state", &state);
    Ok(state)
}

#[tauri::command]
fn music_get_state(music: State<'_, MusicController>) -> Result<PlaybackState, AppError> {
    music.get_state()
}

#[tauri::command]
fn music_queue_add(
    app: AppHandle,
    music: State<'_, MusicController>,
    track: TrackResult,
) -> Result<PlaybackState, AppError> {
    let state = music.queue_add(track)?;
    let _ = app.emit("music-state", &state);
    Ok(state)
}

#[tauri::command]
fn music_queue_next(
    app: AppHandle,
    music: State<'_, MusicController>,
) -> Result<PlaybackState, AppError> {
    let state = music.queue_next()?;
    let _ = app.emit("music-state", &state);
    Ok(state)
}

#[tauri::command]
async fn music_download(
    app: AppHandle,
    db: State<'_, DbState>,
    url: String,
    save_dir: Option<String>,
) -> Result<TrackResult, AppError> {
    let root = resolve_music_download_root(&app, &db, save_dir)?;
    tokio::task::spawn_blocking(move || download_track_permanently(&url, &root))
        .await
        .map_err(|e| AppError::Media(e.to_string()))?
}

#[tauri::command]
fn music_list_downloads(
    app: AppHandle,
    db: State<'_, DbState>,
    save_dir: Option<String>,
) -> Result<Vec<TrackResult>, AppError> {
    let root = resolve_music_download_root(&app, &db, save_dir)?;
    list_downloaded_tracks(&root)
}

#[tauri::command]
fn playlist_list(db: State<'_, DbState>) -> Result<Vec<MusicPlaylist>, AppError> {
    db.list_playlists()
}

#[tauri::command]
fn playlist_create(db: State<'_, DbState>, name: String) -> Result<MusicPlaylist, AppError> {
    db.create_playlist(&name)
}

#[tauri::command]
fn playlist_delete(db: State<'_, DbState>, id: i64) -> Result<(), AppError> {
    db.delete_playlist(id)
}

#[tauri::command]
fn playlist_add_track(
    db: State<'_, DbState>,
    playlist_id: i64,
    track: TrackResult,
) -> Result<(), AppError> {
    db.add_track_to_playlist(playlist_id, &track)
}

#[tauri::command]
fn music_toggle_shuffle(
    app: AppHandle,
    music: State<'_, MusicController>,
) -> Result<PlaybackState, AppError> {
    let state = music.toggle_shuffle()?;
    let _ = app.emit("music-state", &state);
    Ok(state)
}

#[tauri::command]
fn playlist_remove_track(db: State<'_, DbState>, track_row_id: i64) -> Result<(), AppError> {
    db.remove_track_from_playlist(track_row_id)
}

#[tauri::command]
async fn playlist_play(
    app: AppHandle,
    music: State<'_, MusicController>,
    tracks: Vec<TrackResult>,
    shuffle: Option<bool>,
) -> Result<PlaybackState, AppError> {
    let ctrl = music.inner().clone();
    let state =
        tokio::task::spawn_blocking(move || ctrl.play_playlist(tracks, shuffle.unwrap_or(false)))
            .await
            .map_err(|e| AppError::Media(e.to_string()))??;
    let _ = app.emit("music-state", &state);
    Ok(state)
}

// --- Phase 5: Focus Mode & Region Screenshot ---
#[tauri::command]
fn focus_start(
    app: AppHandle,
    focus: State<'_, FocusController>,
    config: FocusConfig,
) -> Result<FocusState, AppError> {
    let state = focus.start(config)?;
    let _ = app.emit("focus-state-changed", &state);
    Ok(state)
}

#[tauri::command]
fn focus_stop(app: AppHandle, focus: State<'_, FocusController>) -> Result<FocusState, AppError> {
    let state = focus.stop()?;
    let _ = app.emit("focus-state-changed", &state);
    Ok(state)
}

#[tauri::command]
fn focus_get_state(focus: State<'_, FocusController>) -> Result<FocusState, AppError> {
    focus.get_state()
}

#[tauri::command]
fn focus_list_rules(db: State<'_, DbState>) -> Result<Vec<FocusRule>, AppError> {
    db.list_focus_rules()
}

#[tauri::command]
fn focus_save_rule(db: State<'_, DbState>, rule: FocusRuleInput) -> Result<FocusRule, AppError> {
    if rule.kind == FocusRuleKind::App && is_protected_process(&rule.value) {
        return Err(AppError::ProtectedProcess(rule.value));
    }
    db.save_focus_rule(&rule)
}

#[tauri::command]
fn focus_delete_rule(db: State<'_, DbState>, id: i64) -> Result<(), AppError> {
    db.delete_focus_rule(id)
}

#[tauri::command]
async fn capture_region_screenshot(
    app: AppHandle,
    db: State<'_, DbState>,
    save_dir: Option<String>,
    region: Option<ScreenRegion>,
) -> Result<ScreenshotResult, AppError> {
    let root = resolve_screenshot_root(&app, &db, save_dir)?;
    tokio::task::spawn_blocking(move || capture_screen_png(&root, region))
        .await
        .map_err(|e| AppError::Screenshot(e.to_string()))?
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), AppError> {
    let clean = validate_http_url(&url)?;
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        use std::process::{Command, Stdio};
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;

        let candidates = [
            std::env::var_os("ProgramFiles").map(|p| {
                PathBuf::from(p).join("BraveSoftware/Brave-Browser/Application/brave.exe")
            }),
            std::env::var_os("ProgramFiles(x86)").map(|p| {
                PathBuf::from(p).join("BraveSoftware/Brave-Browser/Application/brave.exe")
            }),
            std::env::var_os("LocalAppData").map(|p| {
                PathBuf::from(p).join("BraveSoftware/Brave-Browser/Application/brave.exe")
            }),
        ];

        for path in candidates.into_iter().flatten() {
            if path.is_file() {
                let mut cmd = Command::new(path);
                cmd.arg(&clean)
                    .stdin(Stdio::null())
                    .stdout(Stdio::null())
                    .stderr(Stdio::null())
                    .creation_flags(CREATE_NO_WINDOW);
                if cmd.spawn().is_ok() {
                    return Ok(());
                }
            }
        }

        let mut fallback = Command::new("rundll32.exe");
        fallback
            .args(["url.dll,FileProtocolHandler", &clean])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .creation_flags(CREATE_NO_WINDOW);
        fallback
            .spawn()
            .map_err(|e| AppError::Io(format!("Failed to open browser: {e}")))?;
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = clean;
    }
    Ok(())
}

// --- Phase 6: Local Ollama AI ---
#[tauri::command]
async fn ai_health_check(
    ai: State<'_, AiController>,
    http: State<'_, reqwest::Client>,
) -> Result<OllamaStatus, AppError> {
    Ok(ai.health_check(&http).await)
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
async fn ai_chat_stream(
    app: AppHandle,
    db: State<'_, DbState>,
    ai: State<'_, AiController>,
    http: State<'_, reqwest::Client>,
    request_id: String,
    provider: Option<String>,
    model: String,
    messages: Vec<ChatMessage>,
) -> Result<(), AppError> {
    let settings = db.get_settings()?;
    let active_provider = provider.unwrap_or(settings.ai_provider);
    ai.stream_chat(
        app,
        http.inner().clone(),
        request_id,
        active_provider,
        model,
        settings.gemini_api_key,
        settings.default_ai_model,
        messages,
    )
    .await
}

#[tauri::command]
fn ai_chat_cancel(ai: State<'_, AiController>, request_id: String) -> Result<(), AppError> {
    ai.cancel(&request_id)
}

fn setup_tray(app: &AppHandle) -> Result<(), AppError> {
    let toggle_item = MenuItem::with_id(app, "toggle", "Show / Hide Tree", true, None::<&str>)
        .map_err(|e| AppError::Window(e.to_string()))?;
    let expand_item = MenuItem::with_id(app, "expand", "Expand Sidebar", true, None::<&str>)
        .map_err(|e| AppError::Window(e.to_string()))?;
    let quit_item = MenuItem::with_id(app, "quit", "Quit Tree", true, None::<&str>)
        .map_err(|e| AppError::Window(e.to_string()))?;

    let menu = Menu::with_items(app, &[&toggle_item, &expand_item, &quit_item])
        .map_err(|e| AppError::Window(e.to_string()))?;

    let icon = app
        .default_window_icon()
        .cloned()
        .ok_or_else(|| AppError::Window("Default window icon missing".to_string()))?;

    TrayIconBuilder::new()
        .icon(icon)
        .tooltip("Tree Sidebar")
        .menu(&menu)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "toggle" => {
                if let Some(win) = app.get_webview_window("main") {
                    if win.is_visible().unwrap_or(true) {
                        let _ = win.hide();
                    } else {
                        let _ = win.show();
                        let _ = win.set_focus();
                    }
                }
            }
            "expand" => {
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.show();
                    let _ = win.set_focus();
                    let ctrl = app.state::<WindowController>();
                    if let Ok(st) = ctrl.get_state() {
                        if apply_window_dock(&win, st.edge, false, None).is_ok() {
                            if let Ok(next) = ctrl.set_state(st.edge, false, None) {
                                let _ = app.emit("window-state-changed", next);
                            }
                        }
                    }
                }
            }
            "quit" => {
                let music = app.state::<MusicController>();
                let focus = app.state::<FocusController>();
                let _ = music.stop();
                let _ = focus.stop();
                app.exit(0);
            }
            _ => {}
        })
        .build(app)
        .map_err(|e| AppError::Window(e.to_string()))?;

    Ok(())
}

fn is_private_or_loopback_host(host: &str) -> bool {
    let h = host.trim_matches(['[', ']']).to_lowercase();
    if h == "localhost" || h == "::1" {
        return true;
    }
    if let Ok(ip) = h.parse::<std::net::IpAddr>() {
        return match ip {
            std::net::IpAddr::V4(v4) => {
                v4.is_loopback() || v4.is_private() || v4.is_link_local() || v4.is_unspecified()
            }
            std::net::IpAddr::V6(v6) => v6.is_loopback() || v6.is_unspecified(),
        };
    }
    false
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let redirect_policy = reqwest::redirect::Policy::custom(|attempt| {
        if attempt.previous().len() >= 5 {
            return attempt.stop();
        }
        if let Some(host) = attempt.url().host_str() {
            if is_private_or_loopback_host(host) {
                return attempt.error("Blocked redirect to private/loopback host");
            }
        }
        attempt.follow()
    });

    let http_client = match reqwest::Client::builder()
        .connect_timeout(std::time::Duration::from_secs(5))
        .redirect(redirect_policy)
        .user_agent("TreeSidebar/0.1")
        .build()
    {
        Ok(c) => c,
        Err(e) => {
            eprintln!("failed to build reqwest client: {e}");
            return;
        }
    };

    if let Err(e) = tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state() != ShortcutState::Pressed {
                        return;
                    }
                    let clip_sc: Option<Shortcut> = "CommandOrControl+Shift+S".parse().ok();
                    let toggle_sc: Option<Shortcut> = "CommandOrControl+Alt+Space".parse().ok();
                    if clip_sc.as_ref() == Some(shortcut) {
                        match read_clipboard_text() {
                            Ok(clip) if !clip.trim().is_empty() => {
                                let db = app.state::<DbState>();
                                let save_res = resolve_notes_root(app, &db, None).and_then(|root| {
                                    let settings = db.get_settings()?;
                                    append_clip(
                                        &root,
                                        &settings.inbox_note_filename,
                                        &clip,
                                        Some("Clipboard Clip"),
                                    )
                                });
                                match save_res {
                                    Ok(meta) => {
                                        let preview: String = clip.trim().chars().take(80).collect();
                                        let _ = app.emit(
                                            "notes-clip-saved",
                                            NoteClipEvent {
                                                path: meta.path,
                                                preview: preview.clone(),
                                                saved_at_unix: meta.updated_at_unix,
                                            },
                                        );
                                        let _ = app
                                            .notification()
                                            .builder()
                                            .title("Tree — Note Saved")
                                            .body(format!("Clipped: {preview}"))
                                            .show();
                                    }
                                    Err(e) => {
                                        let _ = app
                                            .notification()
                                            .builder()
                                            .title("Tree — Note Save Failed")
                                            .body(e.to_string())
                                            .show();
                                    }
                                }
                            }
                            _ => {
                                let _ = app
                                    .notification()
                                    .builder()
                                    .title("Tree — Clipboard Empty")
                                    .body("Press Ctrl+C to copy text first, then Ctrl+Shift+S to save.")
                                    .show();
                            }
                        }
                    } else if toggle_sc.as_ref() == Some(shortcut) {
                        if let Some(win) = app.get_webview_window("main") {
                            if win.is_visible().unwrap_or(true) {
                                let _ = win.hide();
                            } else {
                                let _ = win.show();
                                let _ = win.set_focus();
                            }
                        }
                    }
                })
                .build(),
        )
        .setup(|app| {
            let data_dir = app
                .path()
                .app_local_data_dir()
                .map_err(|e| Box::new(AppError::Io(e.to_string())))?;
            let db = DbState::open(&data_dir.join("tree.db")).map_err(Box::new)?;
            let settings = db.get_settings().map_err(Box::new)?;
            let initial_edge = settings.dock_edge;

            let focus_ctrl = FocusController::new();
            focus_ctrl.spawn_monitor(app.handle().clone());
            focus_ctrl.spawn_loopback_server();

            let music_ctrl = MusicController::new(data_dir.join("music_cache"));
            music_ctrl.attach_app(app.handle().clone());

            app.manage(db);
            app.manage(WindowController::new(initial_edge));
            app.manage(TimerController::new());
            app.manage(focus_ctrl);
            app.manage(music_ctrl);
            app.manage(AiController::new());
            app.manage(http_client);

            if let Err(e) = app.global_shortcut().register("CommandOrControl+Shift+S") {
                eprintln!("Tree clip hotkey registration failed: {e}");
            }
            if let Err(e) = app.global_shortcut().register("CommandOrControl+Alt+Space") {
                eprintln!("Tree toggle hotkey registration failed: {e}");
            }

            if let Some(win) = app.get_webview_window("main") {
                let _ = apply_window_dock(&win, initial_edge, false, None);
            }

            setup_tray(app.handle()).map_err(Box::new)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            window_get_state,
            toggle_sidebar_dock,
            window_snap_nearest_edge,
            app_quit,
            settings_get,
            settings_update,
            notes_list,
            notes_read,
            notes_write,
            notes_delete,
            notes_append_clip,
            notes_get_vault_path,
            notes_open_folder,
            timer_start,
            timer_pause,
            timer_resume,
            timer_reset,
            timer_get_state,
            timer_list_sessions,
            news_list_feeds,
            news_add_feed,
            news_remove_feed,
            fetch_news,
            stocks_list_watchlist,
            stocks_add_symbol,
            stocks_remove_symbol,
            fetch_stocks,
            music_search,
            music_play,
            music_pause,
            music_resume,
            music_stop,
            music_volume,
            music_get_state,
            music_queue_add,
            music_queue_next,
            music_toggle_shuffle,
            music_download,
            music_list_downloads,
            playlist_list,
            playlist_create,
            playlist_delete,
            playlist_add_track,
            playlist_remove_track,
            playlist_play,
            focus_start,
            focus_stop,
            focus_get_state,
            focus_list_rules,
            focus_save_rule,
            focus_delete_rule,
            capture_region_screenshot,
            open_external_url,
            ai_health_check,
            ai_chat_stream,
            ai_chat_cancel,
        ])
        .run(tauri::generate_context!())
    {
        eprintln!("error while running Tree tauri application: {e}");
    }
}
