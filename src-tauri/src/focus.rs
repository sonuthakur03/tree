use std::fs::{self, File};
use std::io::BufWriter;
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use sysinfo::System;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

use crate::error::AppError;

const PROTECTED_PROCESSES: &[&str] = &[
    "system",
    "registry",
    "smss.exe",
    "csrss.exe",
    "wininit.exe",
    "services.exe",
    "lsass.exe",
    "svchost.exe",
    "dwm.exe",
    "explorer.exe",
    "winlogon.exe",
    "fontdrvhost.exe",
    "sihost.exe",
    "taskhostw.exe",
    "runtimebroker.exe",
    "ctfmon.exe",
    "conhost.exe",
    "dllhost.exe",
    "searchhost.exe",
    "shellexperiencehost.exe",
    "startmenuexperiencehost.exe",
    "audiodg.exe",
    "smartscreen.exe",
    "taskmgr.exe",
    "spoolsv.exe",
    "securityhealthsystray.exe",
    "tree-sidebar.exe",
    "msedgewebview2.exe",
    "ollama.exe",
    "ollama app.exe",
    "yt-dlp.exe",
    "ffmpeg.exe",
    "deno.exe",
];

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum FocusModeType {
    Blocklist,
    Allowlist,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum FocusRuleKind {
    App,
    Domain,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FocusConfig {
    pub mode: FocusModeType,
    pub duration_mins: Option<u32>,
    pub apps: Vec<String>,
    pub domains: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FocusState {
    pub active: bool,
    pub mode: FocusModeType,
    pub apps: Vec<String>,
    pub domains: Vec<String>,
    pub ends_at_unix: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FocusRule {
    pub id: i64,
    pub kind: FocusRuleKind,
    pub value: String,
    pub mode: FocusModeType,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FocusRuleInput {
    pub kind: FocusRuleKind,
    pub value: String,
    pub mode: FocusModeType,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScreenshotResult {
    pub path: String,
    pub width: u32,
    pub height: u32,
    pub created_at_unix: i64,
}

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScreenRegion {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

pub struct FocusController {
    state: Arc<Mutex<FocusState>>,
}

impl Default for FocusController {
    fn default() -> Self {
        Self::new()
    }
}

impl FocusController {
    pub fn new() -> Self {
        Self {
            state: Arc::new(Mutex::new(FocusState {
                active: false,
                mode: FocusModeType::Blocklist,
                apps: Vec::new(),
                domains: Vec::new(),
                ends_at_unix: None,
            })),
        }
    }

    pub fn get_state(&self) -> Result<FocusState, AppError> {
        self.state
            .lock()
            .map(|s| s.clone())
            .map_err(|_| AppError::FocusHook("Focus state mutex poisoned".to_string()))
    }

    pub fn start(&self, config: FocusConfig) -> Result<FocusState, AppError> {
        for app_name in &config.apps {
            if config.mode == FocusModeType::Blocklist && is_protected_process(app_name) {
                return Err(AppError::ProtectedProcess(app_name.clone()));
            }
        }

        let now = unix_now()?;
        let ends_at_unix = config
            .duration_mins
            .filter(|&m| m > 0)
            .map(|m| now + (m as i64) * 60);

        let mut guard = self
            .state
            .lock()
            .map_err(|_| AppError::FocusHook("Focus state mutex poisoned".to_string()))?;
        *guard = FocusState {
            active: true,
            mode: config.mode,
            apps: config
                .apps
                .into_iter()
                .map(|a| a.trim().to_lowercase())
                .filter(|a| !a.is_empty())
                .collect(),
            domains: config
                .domains
                .into_iter()
                .map(|d| d.trim().to_lowercase())
                .filter(|d| !d.is_empty())
                .collect(),
            ends_at_unix,
        };
        Ok(guard.clone())
    }

    pub fn stop(&self) -> Result<FocusState, AppError> {
        let mut guard = self
            .state
            .lock()
            .map_err(|_| AppError::FocusHook("Focus state mutex poisoned".to_string()))?;
        guard.active = false;
        guard.ends_at_unix = None;
        Ok(guard.clone())
    }

    pub fn spawn_monitor(&self, app: AppHandle) {
        let state_arc = Arc::clone(&self.state);
        tauri::async_runtime::spawn(async move {
            let mut interval = tokio::time::interval(std::time::Duration::from_secs(2));

            loop {
                interval.tick().await;
                let snapshot = match state_arc.lock() {
                    Ok(mut g) => {
                        if !g.active {
                            continue;
                        }
                        if let Some(ends) = g.ends_at_unix {
                            if unix_now().unwrap_or(0) >= ends {
                                g.active = false;
                                g.ends_at_unix = None;
                                let _ = app.emit("focus-state-changed", g.clone());
                                continue;
                            }
                        }
                        g.clone()
                    }
                    Err(_) => continue,
                };

                if snapshot.apps.is_empty() {
                    continue;
                }

                let apps = snapshot.apps;
                let _ = tokio::task::spawn_blocking(move || {
                    let mut sys = System::new();
                    sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
                    for proc_info in sys.processes().values() {
                        let proc_name = proc_info.name().to_string_lossy().to_lowercase();
                        // Process enforcement always treats `apps` as blocked distractions so
                        // URL Allowlist mode never terminates browsers or Windows host processes.
                        if should_block_process(&proc_name, FocusModeType::Blocklist, &apps) {
                            let _ = proc_info.kill();
                        }
                    }
                })
                .await;
            }
        });
    }

    /// Starts the strictly loopback HTTP IPC server (`127.0.0.1:17321`) for Chrome/Brave MV3.
    pub fn spawn_loopback_server(&self) {
        let state_arc = Arc::clone(&self.state);
        tauri::async_runtime::spawn(async move {
            let Ok(listener) = TcpListener::bind("127.0.0.1:17321").await else {
                return;
            };
            loop {
                let Ok((mut socket, _)) = listener.accept().await else {
                    continue;
                };
                let state_ref = Arc::clone(&state_arc);
                tokio::spawn(async move {
                    let mut buf = [0u8; 2048];
                    let Ok(Ok(n)) = tokio::time::timeout(
                        std::time::Duration::from_secs(2),
                        socket.read(&mut buf),
                    )
                    .await
                    else {
                        return;
                    };
                    let req = String::from_utf8_lossy(&buf[..n]);
                    let first_line = req.lines().next().unwrap_or("");
                    let mut parts = first_line.split_whitespace();
                    let method = parts.next().unwrap_or("");
                    let path = parts.next().unwrap_or("/");

                    let origin_header = req.lines().skip(1).find_map(|line| {
                        let (k, v) = line.split_once(':')?;
                        if k.trim().eq_ignore_ascii_case("origin") {
                            Some(v.trim().to_string())
                        } else {
                            None
                        }
                    });

                    let origin_allowed = match origin_header.as_deref() {
                        None => true,
                        Some(o)
                            if o.starts_with("chrome-extension://")
                                || o.starts_with("tauri://") =>
                        {
                            true
                        }
                        Some(_) => false,
                    };

                    let (status, body) = if method != "GET" {
                        (
                            "405 Method Not Allowed",
                            r#"{"error":"method_not_allowed"}"#.to_string(),
                        )
                    } else if !origin_allowed {
                        (
                            "403 Forbidden",
                            r#"{"error":"forbidden_origin"}"#.to_string(),
                        )
                    } else {
                        match path {
                            "/health" => ("200 OK", r#"{"ok":true,"version":"0.1.0"}"#.to_string()),
                            "/focus-state" => {
                                let json = state_ref
                                    .lock()
                                    .ok()
                                    .and_then(|s| serde_json::to_string(&*s).ok())
                                    .unwrap_or_else(|| r#"{"active":false,"mode":"blocklist","apps":[],"domains":[],"endsAtUnix":null}"#.to_string());
                                ("200 OK", json)
                            }
                            _ => ("404 Not Found", r#"{"error":"not_found"}"#.to_string()),
                        }
                    };

                    let cors_line = match origin_header {
                        Some(o) if origin_allowed => {
                            format!("Access-Control-Allow-Origin: {o}\r\n")
                        }
                        _ => String::new(),
                    };
                    let response = format!(
                        "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nCache-Control: no-store\r\n{cors_line}Content-Length: {}\r\nConnection: close\r\n\r\n{body}",
                        body.len()
                    );
                    let _ = socket.write_all(response.as_bytes()).await;
                });
            }
        });
    }
}

pub fn is_protected_process(name: &str) -> bool {
    let lower = name.trim().to_lowercase();
    if lower.is_empty() {
        return false;
    }
    let stem = lower.trim_end_matches(".exe");
    PROTECTED_PROCESSES
        .iter()
        .any(|&p| p == lower || p.trim_end_matches(".exe") == stem)
}

pub fn should_block_process(proc_name: &str, mode: FocusModeType, rules: &[String]) -> bool {
    if is_protected_process(proc_name) {
        return false;
    }
    let lower = proc_name.trim().to_lowercase();
    let matched = rules.iter().any(|r| {
        let rule = r.trim().to_lowercase();
        !rule.is_empty()
            && (lower == rule || lower.trim_end_matches(".exe") == rule.trim_end_matches(".exe"))
    });
    match mode {
        FocusModeType::Blocklist => matched,
        FocusModeType::Allowlist => !matched && lower.ends_with(".exe"),
    }
}

/// Validates screenshot target folder and writes a valid PNG captured via Win32 GDI.
pub fn capture_screen_png(
    save_dir: &Path,
    region: Option<ScreenRegion>,
) -> Result<ScreenshotResult, AppError> {
    fs::create_dir_all(save_dir).map_err(|e| AppError::Io(e.to_string()))?;
    let canon_dir = fs::canonicalize(save_dir).map_err(|e| AppError::InvalidPath(e.to_string()))?;

    let now = unix_now()?;
    let now_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| AppError::Internal(e.to_string()))?
        .as_millis();
    let out_path = canon_dir.join(format!("tree_snap_{now_ms}.png"));
    if !out_path.starts_with(&canon_dir) {
        return Err(AppError::PathTraversal(
            "Screenshot path escaped target directory".to_string(),
        ));
    }

    let (w, h, rgba) = win32_capture_rgba(region)?;
    let file = File::create(&out_path).map_err(|e| AppError::Screenshot(e.to_string()))?;
    let writer = BufWriter::new(file);
    let mut encoder = png::Encoder::new(writer, w, h);
    encoder.set_color(png::ColorType::Rgba);
    encoder.set_depth(png::BitDepth::Eight);
    let mut png_writer = encoder
        .write_header()
        .map_err(|e| AppError::Screenshot(e.to_string()))?;
    png_writer
        .write_image_data(&rgba)
        .map_err(|e| AppError::Screenshot(e.to_string()))?;

    Ok(ScreenshotResult {
        path: out_path.to_string_lossy().to_string(),
        width: w,
        height: h,
        created_at_unix: now,
    })
}

#[cfg(target_os = "windows")]
fn win32_capture_rgba(region: Option<ScreenRegion>) -> Result<(u32, u32, Vec<u8>), AppError> {
    use windows::Win32::Graphics::Gdi::{
        BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC,
        GetDIBits, ReleaseDC, SelectObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS,
        SRCCOPY,
    };
    use windows::Win32::UI::WindowsAndMessaging::{GetSystemMetrics, SM_CXSCREEN, SM_CYSCREEN};

    unsafe {
        let screen_w = GetSystemMetrics(SM_CXSCREEN).max(1);
        let screen_h = GetSystemMetrics(SM_CYSCREEN).max(1);

        let (x, y, w, h) = match region {
            Some(r) => (
                r.x.max(0),
                r.y.max(0),
                r.width.max(1).min(screen_w as u32) as i32,
                r.height.max(1).min(screen_h as u32) as i32,
            ),
            None => (0, 0, screen_w, screen_h),
        };

        let hdc_screen = GetDC(None);
        let hdc_mem = CreateCompatibleDC(Some(hdc_screen));
        let hbm = CreateCompatibleBitmap(hdc_screen, w, h);
        let old = SelectObject(hdc_mem, hbm.into());

        let blt_ok = BitBlt(hdc_mem, 0, 0, w, h, Some(hdc_screen), x, y, SRCCOPY).is_ok();
        let mut pixels = vec![0u8; (w * h * 4) as usize];

        if blt_ok {
            let mut bmi = BITMAPINFO {
                bmiHeader: BITMAPINFOHEADER {
                    biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                    biWidth: w,
                    biHeight: -h, // top-down
                    biPlanes: 1,
                    biBitCount: 32,
                    biCompression: BI_RGB.0,
                    ..Default::default()
                },
                ..Default::default()
            };
            GetDIBits(
                hdc_mem,
                hbm,
                0,
                h as u32,
                Some(pixels.as_mut_ptr().cast()),
                &mut bmi,
                DIB_RGB_COLORS,
            );
            // BGRA -> RGBA
            for chunk in pixels.as_chunks_mut::<4>().0 {
                chunk.swap(0, 2);
                chunk[3] = 255;
            }
        }

        SelectObject(hdc_mem, old);
        let _ = DeleteObject(hbm.into());
        let _ = DeleteDC(hdc_mem);
        ReleaseDC(None, hdc_screen);

        if !blt_ok {
            return Err(AppError::Screenshot("Win32 BitBlt failed".to_string()));
        }
        Ok((w as u32, h as u32, pixels))
    }
}

#[cfg(not(target_os = "windows"))]
fn win32_capture_rgba(_region: Option<ScreenRegion>) -> Result<(u32, u32, Vec<u8>), AppError> {
    Err(AppError::Screenshot(
        "Screen capture is only supported on Windows".to_string(),
    ))
}

fn unix_now() -> Result<i64, AppError> {
    Ok(SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| AppError::Internal(e.to_string()))?
        .as_secs() as i64)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn protected_process_is_never_blocked() {
        assert!(is_protected_process("explorer.exe"));
        assert!(is_protected_process("svchost.exe"));
        assert!(!should_block_process(
            "explorer.exe",
            FocusModeType::Blocklist,
            &["explorer.exe".into()]
        ));
        assert!(!should_block_process(
            "dwm.exe",
            FocusModeType::Allowlist,
            &["chrome.exe".into()]
        ));
    }

    #[test]
    fn blocks_matching_apps_in_blocklist_mode() {
        let rules = vec!["discord.exe".to_string(), "steam".to_string()];
        assert!(should_block_process(
            "Discord.exe",
            FocusModeType::Blocklist,
            &rules
        ));
        assert!(should_block_process(
            "steam.exe",
            FocusModeType::Blocklist,
            &rules
        ));
        assert!(!should_block_process(
            "code.exe",
            FocusModeType::Blocklist,
            &rules
        ));
    }

    #[test]
    fn rejects_starting_focus_with_protected_process() {
        let ctrl = FocusController::new();
        let err = ctrl
            .start(FocusConfig {
                mode: FocusModeType::Blocklist,
                duration_mins: Some(25),
                apps: vec!["csrss.exe".to_string()],
                domains: vec![],
            })
            .expect_err("must reject protected process");
        assert!(matches!(err, AppError::ProtectedProcess(_)));
    }

    #[test]
    fn protects_processes_even_without_exe_suffix_and_media_helpers() {
        assert!(is_protected_process("explorer"));
        assert!(is_protected_process("TREE-SIDEBAR"));
        assert!(is_protected_process("ffmpeg.exe"));
        assert!(is_protected_process("yt-dlp"));
        assert!(is_protected_process("audiodg.exe"));
        assert!(!should_block_process(
            "ffmpeg.exe",
            FocusModeType::Blocklist,
            &["ffmpeg".into()]
        ));
    }
}
