use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::fs;
use std::io::{Read, Write};
use std::net::TcpListener;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};
use sysinfo::{Disks, System};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, PhysicalPosition, PhysicalSize, WebviewWindow};
use walkdir::WalkDir;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ClipboardEntry {
    pub id: String,
    pub text: String,
    pub preview: String,
    pub kind: String,
    pub timestamp: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NotchNotification {
    pub id: String,
    pub title: String,
    pub source: String,
    pub timestamp: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct OAuthTokenRecord {
    pub access_token: String,
    pub refresh_token: Option<String>,
    pub expires_at: Option<u64>,
    pub token_url: Option<String>,
    pub client_id: Option<String>,
    pub client_secret: Option<String>,
    pub email: Option<String>,
}

pub struct AppState {
    pub clipboard: Mutex<Vec<ClipboardEntry>>,
    pub notifications: Mutex<Vec<NotchNotification>>,
    pub config: Mutex<HashMap<String, Value>>,
    pub oauth_vault: Mutex<HashMap<String, OAuthTokenRecord>>,
    pub data_dir: PathBuf,
    pub edge_position: Mutex<String>,
    pub edge_panel_size: Mutex<String>,
    pub edge_panel_alignment: Mutex<String>,
    pub media_cancel: Arc<std::sync::atomic::AtomicBool>,
    pub folder_server_stop: Mutex<Option<Arc<std::sync::atomic::AtomicBool>>>,
}

fn hidden_cmd(program: &str) -> Command {
    let mut cmd = Command::new(program);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    cmd
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn lock_safe<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

fn load_json_file<T: for<'de> Deserialize<'de> + Default>(path: &Path) -> T {
    if let Ok(raw) = fs::read_to_string(path) {
        if let Ok(parsed) = serde_json::from_str(&raw) {
            return parsed;
        }
    }
    T::default()
}

fn save_json_file<T: Serialize>(path: &Path, value: &T) {
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(raw) = serde_json::to_string_pretty(value) {
        let _ = fs::write(path, raw);
    }
}

#[cfg(target_os = "windows")]
#[repr(C)]
struct WinRect {
    left: i32,
    top: i32,
    right: i32,
    bottom: i32,
}

#[cfg(target_os = "windows")]
#[link(name = "dwmapi")]
extern "system" {
    fn DwmSetWindowAttribute(
        hwnd: *mut std::ffi::c_void,
        dw_attribute: u32,
        pv_attribute: *const u32,
        cb_attribute: u32,
    ) -> i32;
}

#[cfg(target_os = "windows")]
#[link(name = "user32")]
extern "system" {
    fn SystemParametersInfoW(
        ui_action: u32,
        ui_param: u32,
        pv_param: *mut WinRect,
        f_win_ini: u32,
    ) -> i32;
}

/// Safe, one-time DWM attribute styling (NO SetWindowLongPtrW / SWP_FRAMECHANGED
/// so tao/wry's subclassed WndProc never re-enters or panics across FFI boundaries).
fn apply_dwm_borderless(win: &WebviewWindow, rounded: bool) {
    let _ = win.set_shadow(false);
    #[cfg(target_os = "windows")]
    {
        if let Ok(hwnd) = win.hwnd() {
            let h = hwnd.0 as *mut std::ffi::c_void;
            const DWMWA_WINDOW_CORNER_PREFERENCE: u32 = 33;
            const DWMWCP_DONOTROUND: u32 = 1;
            const DWMWCP_ROUND: u32 = 2;
            const DWMWA_BORDER_COLOR: u32 = 34;
            const DWMWA_CAPTION_COLOR: u32 = 35;
            const DWMWA_COLOR_NONE: u32 = 0xFFFFFFFE;
            unsafe {
                let corner_pref = if rounded { DWMWCP_ROUND } else { DWMWCP_DONOTROUND };
                let _ = DwmSetWindowAttribute(
                    h,
                    DWMWA_WINDOW_CORNER_PREFERENCE,
                    &corner_pref,
                    std::mem::size_of::<u32>() as u32,
                );
                let _ = DwmSetWindowAttribute(
                    h,
                    DWMWA_BORDER_COLOR,
                    &DWMWA_COLOR_NONE,
                    std::mem::size_of::<u32>() as u32,
                );
                let _ = DwmSetWindowAttribute(
                    h,
                    DWMWA_CAPTION_COLOR,
                    &DWMWA_COLOR_NONE,
                    std::mem::size_of::<u32>() as u32,
                );
            }
        }
    }
}

/// Uses Tauri's monitor work_area() directly in physical pixels so positioning
/// adapts accurately to any PC resolution and DPI scale (100%, 125%, 150%, 200%, 4K, ultrawide).
fn get_work_area(win: &WebviewWindow) -> (i32, i32, i32, i32, f64) {
    if let Ok(Some(mon)) = win.primary_monitor() {
        let scale = mon.scale_factor().max(1.0);
        let wa = mon.work_area();
        return (
            wa.position.x,
            wa.position.y,
            (wa.size.width as i32).max(400),
            (wa.size.height as i32).max(400),
            scale,
        );
    }
    #[cfg(target_os = "windows")]
    {
        let mut rect = WinRect { left: 0, top: 0, right: 1920, bottom: 1032 };
        unsafe {
            let _ = SystemParametersInfoW(48 /* SPI_GETWORKAREA */, 0, &mut rect, 0);
        }
        return (rect.left, rect.top, (rect.right - rect.left).max(400), (rect.bottom - rect.top).max(400), 1.0);
    }
    #[cfg(not(target_os = "windows"))]
    (0, 0, 1920, 1032, 1.0)
}

fn lock_window_pos(win: &WebviewWindow, x: i32, y: i32) {
    let cur = win.outer_position().ok();
    let needs_move = match cur {
        Some(p) => (p.x - x).abs() > 1 || (p.y - y).abs() > 1,
        None => true,
    };
    if needs_move {
        let _ = win.set_position(PhysicalPosition::new(x, y));
    }
}

fn position_top_notch(win: &WebviewWindow, logical_width: u32, logical_height: u32) {
    let (wa_x, wa_y, wa_w, wa_h, scale) = get_work_area(win);
    let max_log_w = ((wa_w as f64 / scale) * 0.88).round().max(320.0) as u32;
    let max_log_h = ((wa_h as f64 / scale) * 0.55).round().max(44.0) as u32;
    let clamped_w = logical_width.min(max_log_w);
    let clamped_h = logical_height.min(max_log_h);
    let phys_w = (clamped_w as f64 * scale).round() as u32;
    let phys_h = (clamped_h as f64 * scale).round() as u32;
    let _ = win.set_min_size(Some(PhysicalSize::new(1, 1)));
    let _ = win.set_size(PhysicalSize::new(phys_w, phys_h));
    let actual_w = win.outer_size().map(|s| s.width as i32).unwrap_or(phys_w as i32);
    let x = wa_x + ((wa_w - actual_w) / 2);
    let y = wa_y;
    let _ = win.set_position(PhysicalPosition::new(x, y));
    let _ = win.set_always_on_top(true);
}

fn position_edge_window(
    win: &WebviewWindow,
    side: &str,
    panel_size: &str,
    panel_align: &str,
    logical_width: u32,
) {
    let (wa_x, wa_y, wa_w, wa_h, scale) = get_work_area(win);
    let max_log_w = ((wa_w as f64 / scale) * 0.40).round().max(220.0) as u32;
    let clamped_w = logical_width.min(max_log_w);
    let phys_w = (clamped_w as f64 * scale).round().max(200.0) as u32;
    let ratio = match panel_size {
        "small" => 0.46,
        "large" => 0.94,
        _ => 0.70,
    };
    let phys_h = ((wa_h as f64) * ratio).round().max(320.0) as u32;
    let _ = win.set_min_size(Some(PhysicalSize::new(1, 1)));
    let _ = win.set_size(PhysicalSize::new(phys_w, phys_h));
    let actual_w = win.outer_size().map(|s| s.width as i32).unwrap_or(phys_w as i32);
    let actual_h = win.outer_size().map(|s| s.height as i32).unwrap_or(phys_h as i32);
    let x = if side == "left" {
        wa_x
    } else {
        wa_x + wa_w - actual_w
    };
    let y = match panel_align {
        "top" => wa_y,
        "bottom" => wa_y + wa_h - actual_h,
        _ => wa_y + (wa_h - actual_h) / 2,
    };
    let _ = win.set_position(PhysicalPosition::new(x, y));
    let _ = win.set_always_on_top(true);
}

fn position_edgebar_window(win: &WebviewWindow, side: &str, panel_align: &str) {
    let (wa_x, wa_y, wa_w, wa_h, scale) = get_work_area(win);
    let phys_w = (14.0 * scale).round().max(10.0) as u32;
    let phys_h = (132.0 * scale).round().max(96.0) as u32;
    let _ = win.set_min_size(Some(PhysicalSize::new(1, 1)));
    let _ = win.set_size(PhysicalSize::new(phys_w, phys_h));
    // Measure actual outer_size so even if Windows enforces a wider min HWND width,
    // the visible pill (flush to the window's outer edge) stays locked to the screen edge.
    let actual_w = win.outer_size().map(|s| s.width as i32).unwrap_or(phys_w as i32);
    let actual_h = win.outer_size().map(|s| s.height as i32).unwrap_or(phys_h as i32);
    let x = if side == "left" {
        wa_x
    } else {
        wa_x + wa_w - actual_w
    };
    let y = match panel_align {
        "top" => wa_y + (24.0 * scale).round() as i32,
        "bottom" => wa_y + wa_h - actual_h - (24.0 * scale).round() as i32,
        _ => wa_y + (wa_h - actual_h) / 2,
    };
    let _ = win.set_position(PhysicalPosition::new(x, y));
    let _ = win.set_always_on_top(true);
}

fn show_edge_only(app: &AppHandle) {
    let (side, psize, palign) = if let Some(state) = app.try_state::<Arc<AppState>>() {
        (
            lock_safe(&state.edge_position).clone(),
            lock_safe(&state.edge_panel_size).clone(),
            lock_safe(&state.edge_panel_alignment).clone(),
        )
    } else {
        ("right".to_string(), "medium".to_string(), "center".to_string())
    };
    if let Some(center) = app.get_webview_window("center") {
        let _ = center.hide();
    }
    if let Some(edgebar) = app.get_webview_window("edgebar") {
        let _ = edgebar.hide();
    }
    if let Some(edge) = app.get_webview_window("edge") {
        position_edge_window(&edge, &side, &psize, &palign, 270);
        let _ = edge.show();
        position_edge_window(&edge, &side, &psize, &palign, 270);
        let _ = edge.set_focus();
        let _ = edge.emit("edgedrop:edge-hover", true);
    }
}

fn hide_edge_show_bar(app: &AppHandle) {
    let (side, palign) = if let Some(state) = app.try_state::<Arc<AppState>>() {
        (
            lock_safe(&state.edge_position).clone(),
            lock_safe(&state.edge_panel_alignment).clone(),
        )
    } else {
        ("right".to_string(), "center".to_string())
    };
    if let Some(edge) = app.get_webview_window("edge") {
        let _ = edge.hide();
    }
    if let Some(edgebar) = app.get_webview_window("edgebar") {
        position_edgebar_window(&edgebar, &side, &palign);
        let _ = edgebar.show();
        position_edgebar_window(&edgebar, &side, &palign);
    }
}

fn show_center_only(app: &AppHandle, initial_extension: Option<String>) {
    let (side, palign) = if let Some(state) = app.try_state::<Arc<AppState>>() {
        (
            lock_safe(&state.edge_position).clone(),
            lock_safe(&state.edge_panel_alignment).clone(),
        )
    } else {
        ("right".to_string(), "center".to_string())
    };
    if let Some(edge) = app.get_webview_window("edge") {
        let _ = edge.hide();
    }
    if let Some(edgebar) = app.get_webview_window("edgebar") {
        position_edgebar_window(&edgebar, &side, &palign);
        let _ = edgebar.show();
    }
    if let Some(center) = app.get_webview_window("center") {
        let ext = initial_extension.as_deref().unwrap_or("");
        let is_wide = matches!(
            ext,
            "screenshot" | "screenrecorder" | "quickwhiteboard" | "systeminfo" | "quickai" | "mooddrop" | "wallpapers" | "urlscreenshot" | "contacts"
        );
        let (w, h) = if is_wide { (1060.0, 740.0) } else { (860.0, 690.0) };
        let _ = center.set_size(LogicalSize::new(w, h));
        let _ = center.center();
        let _ = center.show();
        let _ = center.set_focus();
        if let Some(ext_id) = initial_extension {
            let _ = center.emit("edgedrop:open-extension", ext_id);
        }
    }
}

#[tauri::command]
fn toggle_window(app: AppHandle, show: Option<bool>) -> Result<(), String> {
    let app_clone = app.clone();
    let _ = app.run_on_main_thread(move || {
        let should_show = show.unwrap_or_else(|| {
            app_clone
                .get_webview_window("edge")
                .and_then(|w| w.is_visible().ok())
                .map(|v| !v)
                .unwrap_or(true)
        });
        if should_show {
            show_edge_only(&app_clone);
        } else {
            hide_edge_show_bar(&app_clone);
        }
    });
    Ok(())
}

#[tauri::command]
fn set_window_presentation(
    app: AppHandle,
    presentation: String,
    initial_extension: Option<String>,
) -> Result<(), String> {
    let app_clone = app.clone();
    let _ = app.run_on_main_thread(move || {
        if presentation == "center" {
            show_center_only(&app_clone, initial_extension);
        } else {
            show_edge_only(&app_clone);
        }
    });
    Ok(())
}

#[tauri::command]
fn center_resize(app: AppHandle, width: u32, height: u32) -> Result<(), String> {
    let app_clone = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(center) = app_clone.get_webview_window("center") {
            let _ = center.set_size(LogicalSize::new(width.max(360) as f64, height.max(68) as f64));
            let _ = center.center();
        }
    });
    Ok(())
}

#[tauri::command]
fn center_fullscreen(app: AppHandle, fullscreen: Option<bool>) -> Result<bool, String> {
    let next = if let Some(center) = app.get_webview_window("center") {
        let current = center.is_fullscreen().unwrap_or(false);
        fullscreen.unwrap_or(!current)
    } else {
        false
    };
    let app_clone = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(center) = app_clone.get_webview_window("center") {
            let _ = center.set_fullscreen(next);
        }
    });
    Ok(next)
}

#[tauri::command]
fn tasks_broadcast(app: AppHandle, tasks: Value) -> Result<bool, String> {
    let _ = app.emit("edgedrop:tasks-updated", tasks);
    Ok(true)
}

#[tauri::command]
fn set_top_notch_expanded(app: AppHandle, expanded: bool) -> Result<(), String> {
    let app_clone = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(win) = app_clone.get_webview_window("topnotch") {
            if expanded {
                position_top_notch(&win, 588, 292);
            } else {
                position_top_notch(&win, 408, 44);
            }
            let _ = win.show();
        }
    });
    Ok(())
}

#[tauri::command]
fn set_top_notch_bounds(app: AppHandle, width: u32, height: u32) -> Result<(), String> {
    let app_clone = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(win) = app_clone.get_webview_window("topnotch") {
            position_top_notch(&win, width.clamp(360, 600), height.clamp(38, 300));
            let _ = win.show();
        }
    });
    Ok(())
}

#[tauri::command]
fn set_top_notch_visible(app: AppHandle, visible: bool) -> Result<(), String> {
    let app_clone = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(win) = app_clone.get_webview_window("topnotch") {
            if visible {
                position_top_notch(&win, 408, 44);
                let _ = win.show();
            } else {
                let _ = win.hide();
            }
        }
    });
    Ok(())
}

#[tauri::command]
fn set_top_notch_always_on_top(app: AppHandle, on_top: bool) -> Result<(), String> {
    let app_clone = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(win) = app_clone.get_webview_window("topnotch") {
            let _ = win.set_always_on_top(on_top);
        }
    });
    Ok(())
}

#[tauri::command]
fn set_dock_layout(
    app: AppHandle,
    position: String,
    panel_size: Option<String>,
    panel_alignment: Option<String>,
) -> Result<(), String> {
    let (psize, palign) = if let Some(state) = app.try_state::<Arc<AppState>>() {
        *lock_safe(&state.edge_position) = position.clone();
        if let Some(ps) = panel_size.clone() {
            *lock_safe(&state.edge_panel_size) = ps;
        }
        if let Some(pa) = panel_alignment.clone() {
            *lock_safe(&state.edge_panel_alignment) = pa;
        }
        (
            lock_safe(&state.edge_panel_size).clone(),
            lock_safe(&state.edge_panel_alignment).clone(),
        )
    } else {
        (
            panel_size.unwrap_or_else(|| "medium".to_string()),
            panel_alignment.unwrap_or_else(|| "center".to_string()),
        )
    };
    let app_clone = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(edge) = app_clone.get_webview_window("edge") {
            position_edge_window(&edge, &position, &psize, &palign, 270);
        }
        if let Some(edgebar) = app_clone.get_webview_window("edgebar") {
            position_edgebar_window(&edgebar, &position, &palign);
        }
    });
    Ok(())
}

#[tauri::command]
async fn resolve_logo(url: String) -> Option<String> {
    let trimmed = url.trim();
    if trimmed.is_empty() {
        return None;
    }
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(6))
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
        .build()
        .ok()?;
    let resp = client.get(trimmed).send().await.ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let ct = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("image/png")
        .split(';')
        .next()
        .unwrap_or("image/png")
        .trim()
        .to_string();
    let bytes = resp.bytes().await.ok()?;
    if bytes.is_empty() {
        return None;
    }
    let mime = if ct.starts_with("image/") { ct } else { "image/png".to_string() };
    let b64 = base64::engine::general_purpose::STANDARD.encode(bytes);
    Some(format!("data:{};base64,{}", mime, b64))
}

#[tauri::command]
fn get_file_icon(target_path: String) -> Option<String> {
    #[cfg(target_os = "windows")]
    {
        let clean = target_path.trim().trim_matches('"');
        if clean.is_empty() || !Path::new(clean).exists() {
            return None;
        }
        let esc = clean.replace('\'', "''");
        let script = format!(
            "Add-Type -AssemblyName System.Drawing; $ico = [System.Drawing.Icon]::ExtractAssociatedIcon('{}'); if ($ico) {{ $ms = New-Object System.IO.MemoryStream; $ico.ToBitmap().Save($ms, [System.Drawing.Imaging.ImageFormat]::Png); [Convert]::ToBase64String($ms.ToArray()) }}",
            esc
        );
        if let Ok(out) = hidden_cmd("powershell").args(["-NoProfile", "-Command", &script]).output() {
            let b64 = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if !b64.is_empty() {
                return Some(format!("data:image/png;base64,{}", b64));
            }
        }
    }
    None
}

#[tauri::command]
async fn run_speedtest(app: AppHandle) -> Value {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .unwrap_or_else(|_| reqwest::Client::new());

    let _ = app.emit("speedtest:progress", json!({ "phase": "ping", "pingMs": 0, "jitterMs": 0, "downloadMbps": 0, "uploadMbps": 0, "percent": 15 }));
    let mut pings = Vec::new();
    for _ in 0..3 {
        let t0 = std::time::Instant::now();
        if client.get("https://speed.cloudflare.com/__down?bytes=0").send().await.is_ok() {
            pings.push(t0.elapsed().as_secs_f64() * 1000.0);
        }
    }
    let ping_ms = if pings.is_empty() { 25.0 } else { pings.iter().sum::<f64>() / pings.len() as f64 };
    let jitter_ms = if pings.len() >= 2 {
        (pings.iter().cloned().fold(f64::MIN, f64::max) - pings.iter().cloned().fold(f64::MAX, f64::min)).abs()
    } else {
        1.5
    };

    let _ = app.emit("speedtest:progress", json!({ "phase": "download", "pingMs": ping_ms.round(), "jitterMs": (jitter_ms * 10.0).round() / 10.0, "downloadMbps": 0, "uploadMbps": 0, "percent": 45 }));
    let dl_start = std::time::Instant::now();
    let dl_bytes = client
        .get("https://speed.cloudflare.com/__down?bytes=8000000")
        .send()
        .await
        .ok()
        .and_then(|r| Some(r))
        .map(|r| async move { r.bytes().await.map(|b| b.len()).unwrap_or(0) });
    let downloaded = match dl_bytes {
        Some(fut) => fut.await,
        None => 0,
    };
    let dl_secs = dl_start.elapsed().as_secs_f64().max(0.05);
    let download_mbps = if downloaded > 0 {
        ((downloaded as f64 * 8.0) / dl_secs / 1_000_000.0 * 10.0).round() / 10.0
    } else {
        0.0
    };

    let _ = app.emit("speedtest:progress", json!({ "phase": "upload", "pingMs": ping_ms.round(), "jitterMs": (jitter_ms * 10.0).round() / 10.0, "downloadMbps": download_mbps, "uploadMbps": 0, "percent": 75 }));
    let ul_payload = vec![b'a'; 2_000_000];
    let ul_start = std::time::Instant::now();
    let ul_ok = client
        .post("https://speed.cloudflare.com/__up")
        .body(ul_payload)
        .send()
        .await
        .map(|r| r.status().is_success())
        .unwrap_or(false);
    let ul_secs = ul_start.elapsed().as_secs_f64().max(0.05);
    let upload_mbps = if ul_ok {
        ((2_000_000.0 * 8.0) / ul_secs / 1_000_000.0 * 10.0).round() / 10.0
    } else {
        (download_mbps * 0.45 * 10.0).round() / 10.0
    };

    let result = json!({
        "success": downloaded > 0,
        "pingMs": (ping_ms * 10.0).round() / 10.0,
        "jitterMs": (jitter_ms * 10.0).round() / 10.0,
        "downloadMbps": download_mbps,
        "uploadMbps": upload_mbps,
        "isp": "Cloudflare Edge",
        "clientIp": "Auto",
        "serverName": "Cloudflare Speed",
        "serverLocation": "Global Anycast",
        "serverSponsor": "Cloudflare",
        "timestamp": now_ms(),
    });
    let _ = app.emit("speedtest:progress", json!({ "phase": "done", "pingMs": result["pingMs"], "jitterMs": result["jitterMs"], "downloadMbps": download_mbps, "uploadMbps": upload_mbps, "percent": 100 }));
    result
}

#[tauri::command]
fn open_external_link(url: String) -> Result<bool, String> {
    let trimmed = url.trim();
    if trimmed.is_empty() {
        return Ok(false);
    }
    #[cfg(target_os = "windows")]
    {
        hidden_cmd("cmd")
            .args(["/C", "start", "", trimmed])
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = Command::new("xdg-open").arg(trimmed).spawn();
    }
    Ok(true)
}

#[tauri::command]
fn reveal_in_explorer(target: String) -> Result<bool, String> {
    #[cfg(target_os = "windows")]
    {
        Command::new("explorer")
            .args(["/select,", &target])
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(true)
}

#[tauri::command]
fn launch_shortcut(target: String) -> Result<Value, String> {
    let trimmed = target.trim();
    if trimmed.is_empty() {
        return Ok(json!({ "success": false, "error": "Empty target" }));
    }
    #[cfg(target_os = "windows")]
    {
        let res = hidden_cmd("cmd")
            .args(["/C", "start", "", trimmed])
            .spawn();
        return match res {
            Ok(_) => Ok(json!({ "success": true, "message": format!("Launched {}", trimmed) })),
            Err(e) => Ok(json!({ "success": false, "error": e.to_string() })),
        };
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(json!({ "success": true }))
    }
}

#[tauri::command]
fn read_binary_file(file_path: String) -> Result<Vec<u8>, String> {
    fs::read(&file_path).map_err(|e| e.to_string())
}

#[tauri::command]
fn save_binary_file(default_name: String, bytes: Vec<u8>, reference_path: Option<String>) -> Value {
    let base_dir = reference_path
        .as_deref()
        .and_then(|p| Path::new(p).parent().map(|d| d.to_path_buf()))
        .or_else(dirs::download_dir)
        .unwrap_or_else(|| PathBuf::from("."));
    let out_path = base_dir.join(&default_name);
    match fs::write(&out_path, bytes) {
        Ok(_) => json!({ "success": true, "filePath": out_path.to_string_lossy() }),
        Err(e) => json!({ "success": false, "error": e.to_string() }),
    }
}

#[tauri::command]
fn select_file(multiple: bool, title: Option<String>) -> Value {
    let t = title.unwrap_or_else(|| "Select File".to_string());
    let dialog = rfd::FileDialog::new().set_title(&t);
    if multiple {
        if let Some(files) = dialog.pick_files() {
            let paths: Vec<String> = files.into_iter().map(|p| p.to_string_lossy().to_string()).collect();
            return json!({ "canceled": paths.is_empty(), "filePaths": paths });
        }
    } else if let Some(file) = dialog.pick_file() {
        return json!({ "canceled": false, "filePaths": [file.to_string_lossy().to_string()] });
    }
    json!({ "canceled": true, "filePaths": [] })
}

#[tauri::command]
fn select_folder(title: Option<String>) -> Value {
    let t = title.unwrap_or_else(|| "Select Folder".to_string());
    if let Some(folder) = rfd::FileDialog::new().set_title(&t).pick_folder() {
        return json!({ "canceled": false, "filePaths": [folder.to_string_lossy().to_string()] });
    }
    json!({ "canceled": true, "filePaths": [] })
}

#[tauri::command]
fn set_wallpaper(file_path: String) -> Value {
    #[cfg(target_os = "windows")]
    {
        let esc = file_path.replace('\'', "''");
        let script = format!(
            "Add-Type -TypeDefinition 'using System.Runtime.InteropServices; public class W {{ [DllImport(\"user32.dll\", CharSet=CharSet.Auto)] public static extern int SystemParametersInfo(int uAction, int uParam, string lpvParam, int fuWinIni); }}'; [W]::SystemParametersInfo(20, 0, '{}', 3)",
            esc
        );
        let ok = hidden_cmd("powershell")
            .args(["-NoProfile", "-Command", &script])
            .status()
            .map(|s| s.success())
            .unwrap_or(false);
        return json!({ "success": ok });
    }
    #[cfg(not(target_os = "windows"))]
    json!({ "success": false })
}

#[tauri::command]
fn list_installed_apps() -> Vec<Value> {
    let mut apps = Vec::new();
    #[cfg(target_os = "windows")]
    {
        let roots = [
            std::env::var("ProgramData").ok().map(|p| PathBuf::from(p).join("Microsoft\\Windows\\Start Menu\\Programs")),
            std::env::var("APPDATA").ok().map(|p| PathBuf::from(p).join("Microsoft\\Windows\\Start Menu\\Programs")),
        ];
        for root in roots.into_iter().flatten() {
            for entry in WalkDir::new(root).max_depth(3).into_iter().flatten() {
                if entry.file_type().is_file() {
                    let name = entry.file_name().to_string_lossy().to_string();
                    if name.to_lowercase().ends_with(".lnk") {
                        let title = name.trim_end_matches(".lnk").trim_end_matches(".LNK").to_string();
                        apps.push(json!({
                            "name": title,
                            "target": entry.path().to_string_lossy(),
                        }));
                        if apps.len() >= 150 {
                            return apps;
                        }
                    }
                }
            }
        }
    }
    apps
}

#[tauri::command]
fn utility_list_files(folder: String) -> Vec<Value> {
    let mut files = Vec::new();
    if let Ok(entries) = fs::read_dir(&folder) {
        for entry in entries.flatten() {
            if let Ok(meta) = entry.metadata() {
                files.push(json!({
                    "name": entry.file_name().to_string_lossy(),
                    "path": entry.path().to_string_lossy(),
                    "isDirectory": meta.is_dir(),
                    "size": meta.len(),
                }));
            }
        }
    }
    files
}

#[tauri::command]
fn utility_file_operation(payload: Value) -> Value {
    let op = payload.get("operation").and_then(|v| v.as_str()).unwrap_or("");
    let dest = payload.get("destination").and_then(|v| v.as_str()).unwrap_or("");
    let sources: Vec<String> = payload
        .get("sources")
        .and_then(|v| v.as_array())
        .map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect())
        .unwrap_or_default();

    let mut count = 0usize;
    for src in sources {
        let p = Path::new(&src);
        let name = p.file_name().and_then(|n| n.to_str()).unwrap_or("file");
        let target = Path::new(dest).join(name);
        let ok = match op {
            "copy" => fs::copy(p, &target).is_ok(),
            "move" => fs::rename(p, &target).or_else(|_| fs::copy(p, &target).and_then(|_| fs::remove_file(p))).is_ok(),
            _ => false,
        };
        if ok {
            count += 1;
        }
    }
    json!({ "success": true, "processed": count })
}

#[tauri::command]
fn utility_zip(payload: Value) -> Value {
    #[cfg(target_os = "windows")]
    {
        let mode = payload.get("mode").and_then(|v| v.as_str()).unwrap_or("zip");
        let dest = payload.get("destination").and_then(|v| v.as_str()).unwrap_or("");
        let archive = payload.get("archive").and_then(|v| v.as_str()).unwrap_or("");
        let mut sources: Vec<String> = payload
            .get("sources")
            .and_then(|v| v.as_array())
            .map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect())
            .unwrap_or_default();
        if sources.is_empty() && !archive.is_empty() {
            sources.push(archive.to_string());
        }
        if mode == "unzip" && !sources.is_empty() {
            let script = format!(
                "Expand-Archive -Path '{}' -DestinationPath '{}' -Force",
                sources[0].replace('\'', "''"),
                dest.replace('\'', "''")
            );
            let ok = hidden_cmd("powershell").args(["-NoProfile", "-Command", &script]).status().map(|s| s.success()).unwrap_or(false);
            return json!({ "success": ok, "outputPath": dest });
        } else if !sources.is_empty() {
            let quoted: Vec<String> = sources.iter().map(|s| format!("'{}'", s.replace('\'', "''"))).collect();
            let script = format!(
                "Compress-Archive -Path {} -DestinationPath '{}' -Force",
                quoted.join(","),
                dest.replace('\'', "''")
            );
            let ok = hidden_cmd("powershell").args(["-NoProfile", "-Command", &script]).status().map(|s| s.success()).unwrap_or(false);
            return json!({ "success": ok, "outputPath": dest });
        }
    }
    json!({ "success": false, "error": "Invalid zip payload" })
}

#[tauri::command]
fn spacehog_scan(target_dir: Option<String>) -> Value {
    let dir = match target_dir.as_deref() {
        Some("downloads") | None => dirs::download_dir().unwrap_or_else(|| PathBuf::from(".")),
        Some("desktop") => dirs::desktop_dir().unwrap_or_else(|| PathBuf::from(".")),
        Some("documents") => dirs::document_dir().unwrap_or_else(|| PathBuf::from(".")),
        Some(custom) => PathBuf::from(custom),
    };
    let mut files = Vec::new();
    let mut total_size: u64 = 0;
    for entry in WalkDir::new(&dir).max_depth(3).into_iter().flatten() {
        if entry.file_type().is_file() {
            if let Ok(meta) = entry.metadata() {
                let sz = meta.len();
                total_size += sz;
                files.push(json!({
                    "name": entry.file_name().to_string_lossy(),
                    "path": entry.path().to_string_lossy(),
                    "size": sz,
                    "isDirectory": false,
                }));
            }
        }
    }
    files.sort_by(|a, b| b["size"].as_u64().unwrap_or(0).cmp(&a["size"].as_u64().unwrap_or(0)));
    files.truncate(250);
    json!({
        "rootPath": dir.to_string_lossy(),
        "totalSize": total_size,
        "files": files,
        "folders": [],
    })
}

#[tauri::command]
fn spacehog_trash(target_path: String) -> Value {
    let p = Path::new(&target_path);
    let ok = if p.is_dir() { fs::remove_dir_all(p).is_ok() } else { fs::remove_file(p).is_ok() };
    json!({ "success": ok })
}

#[tauri::command]
fn pinboard_inspect(paths: Vec<String>) -> Vec<Value> {
    paths
        .into_iter()
        .map(|p| {
            let path = Path::new(&p);
            let meta = fs::metadata(path).ok();
            let name = path.file_name().and_then(|n| n.to_str()).unwrap_or(&p).to_string();
            json!({
                "id": format!("pin-{}", now_ms()),
                "name": name,
                "path": p,
                "isDirectory": meta.as_ref().map(|m| m.is_dir()).unwrap_or(false),
                "size": meta.as_ref().map(|m| m.len()).unwrap_or(0),
            })
        })
        .collect()
}

#[tauri::command]
fn pinboard_move(sources: Vec<String>, destination_dir: String) -> Value {
    let mut moved = 0usize;
    for src in sources {
        let p = Path::new(&src);
        if let Some(name) = p.file_name() {
            let dst = Path::new(&destination_dir).join(name);
            if fs::rename(p, &dst).is_ok() {
                moved += 1;
            }
        }
    }
    json!({ "success": true, "moved": moved })
}

#[tauri::command]
fn winget_run(action: String, query: Option<String>) -> Value {
    #[cfg(target_os = "windows")]
    {
        let q = query.unwrap_or_default();
        let mut args: Vec<&str> = Vec::new();
        match action.as_str() {
            "search" => {
                args.extend(["search", &q, "--accept-source-agreements"]);
            }
            "install" => {
                args.extend(["install", "--id", &q, "--silent", "--accept-package-agreements", "--accept-source-agreements"]);
            }
            "uninstall" => {
                args.extend(["uninstall", "--id", &q, "--silent"]);
            }
            _ => {
                args.extend(["list", "--accept-source-agreements"]);
            }
        }
        if let Ok(out) = hidden_cmd("winget").args(&args).output() {
            return json!({
                "success": out.status.success(),
                "output": String::from_utf8_lossy(&out.stdout).to_string(),
                "error": String::from_utf8_lossy(&out.stderr).to_string(),
            });
        }
    }
    json!({ "success": false, "error": "winget unavailable" })
}

#[tauri::command]
fn capture_desktop_screen() -> Value {
    #[cfg(target_os = "windows")]
    {
        let tmp = std::env::temp_dir().join(format!("qa-cap-{}.png", now_ms()));
        let tmp_str = tmp.to_string_lossy().to_string();
        let script = format!(
            "Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $bmp = New-Object System.Drawing.Bitmap($b.Width, $b.Height); $g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size); $bmp.Save('{}', [System.Drawing.Imaging.ImageFormat]::Png); $g.Dispose(); $bmp.Dispose()",
            tmp_str.replace('\'', "''")
        );
        if hidden_cmd("powershell").args(["-NoProfile", "-Command", &script]).status().map(|s| s.success()).unwrap_or(false) {
            if let Ok(bytes) = fs::read(&tmp) {
                let _ = fs::remove_file(&tmp);
                let b64 = base64::engine::general_purpose::STANDARD.encode(bytes);
                return json!({ "success": true, "dataUrl": format!("data:image/png;base64,{}", b64) });
            }
        }
    }
    json!({ "success": false, "error": "Screen capture failed" })
}

#[tauri::command]
async fn bookmark_check_links(urls: Vec<String>) -> HashMap<String, String> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(5))
        .build()
        .unwrap_or_else(|_| reqwest::Client::new());
    let mut map = HashMap::new();
    for u in urls.into_iter().take(25) {
        let alive = client.head(&u).send().await.map(|r| r.status().as_u16() < 400).unwrap_or(false);
        map.insert(u, if alive { "alive".to_string() } else { "dead".to_string() });
    }
    map
}

#[tauri::command]
async fn bookmark_fetch_snapshot(url: String) -> Value {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(6))
        .build()
        .unwrap_or_else(|_| reqwest::Client::new());
    if let Ok(resp) = client.get(&url).send().await {
        let ok = resp.status().is_success();
        let html = resp.text().await.unwrap_or_default();
        let title = html
            .split("<title>")
            .nth(1)
            .and_then(|s| s.split("</title>").next())
            .map(|s| s.trim().to_string())
            .unwrap_or_default();
        return json!({ "ok": ok, "title": title });
    }
    json!({ "ok": false })
}

#[tauri::command]
fn get_system_info() -> Value {
    let mut sys = System::new_all();
    sys.refresh_all();
    let disks = Disks::new_with_refreshed_list();
    let disk_list: Vec<Value> = disks
        .iter()
        .map(|d| {
            json!({
                "name": d.name().to_string_lossy(),
                "mount": d.mount_point().to_string_lossy(),
                "total": d.total_space(),
                "available": d.available_space(),
            })
        })
        .collect();

    json!({
        "hostname": System::host_name().unwrap_or_default(),
        "os": System::long_os_version().unwrap_or_else(|| "Windows".to_string()),
        "cpuCount": sys.cpus().len(),
        "cpuUsage": sys.global_cpu_usage(),
        "totalMemory": sys.total_memory(),
        "usedMemory": sys.used_memory(),
        "uptime": System::uptime(),
        "disks": disk_list,
    })
}

#[tauri::command]
fn list_processes(query: Option<String>) -> Value {
    let mut sys = System::new_all();
    sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
    let q = query.unwrap_or_default().to_lowercase();

    let mut ports_list: Vec<Value> = Vec::new();
    let mut pid_ports: HashMap<u32, Vec<u16>> = HashMap::new();
    #[cfg(target_os = "windows")]
    {
        if let Ok(out) = hidden_cmd("netstat").args(["-ano", "-p", "TCP"]).output() {
            let txt = String::from_utf8_lossy(&out.stdout);
            for line in txt.lines() {
                let cols: Vec<&str> = line.split_whitespace().collect();
                if cols.len() >= 5 && (cols[0] == "TCP" || cols[0] == "UDP") {
                    if let Ok(pid) = cols[cols.len() - 1].parse::<u32>() {
                        if let Some(port_str) = cols[1].rsplit(':').next() {
                            if let Ok(port) = port_str.parse::<u16>() {
                                let addr = cols[1].rsplit_once(':').map(|x| x.0).unwrap_or("0.0.0.0");
                                pid_ports.entry(pid).or_default().push(port);
                                ports_list.push(json!({
                                    "LocalPort": port,
                                    "LocalAddress": addr,
                                    "OwningProcess": pid,
                                }));
                            }
                        }
                    }
                }
            }
        }
    }

    let mut procs: Vec<Value> = sys
        .processes()
        .iter()
        .filter(|(pid, p)| {
            if q.is_empty() {
                return true;
            }
            let name_match = p.name().to_string_lossy().to_lowercase().contains(&q);
            let pid_match = pid.as_u32().to_string().contains(&q);
            let port_match = pid_ports
                .get(&pid.as_u32())
                .map(|ps| ps.iter().any(|pt| pt.to_string().contains(&q)))
                .unwrap_or(false);
            name_match || pid_match || port_match
        })
        .map(|(pid, p)| {
            let pid_u32 = pid.as_u32();
            let exe = p.exe().map(|e| e.to_string_lossy().to_string()).unwrap_or_default();
            let mut ports = pid_ports.get(&pid_u32).cloned().unwrap_or_default();
            ports.sort_unstable();
            ports.dedup();
            json!({
                "ProcessId": pid_u32,
                "Name": p.name().to_string_lossy(),
                "WorkingSetSize": p.memory(),
                "ExecutablePath": exe,
                "Ports": ports,
            })
        })
        .collect();
    procs.truncate(160);
    json!({ "success": true, "processes": procs, "ports": ports_list })
}

#[tauri::command]
fn kill_process(pid: u32) -> Value {
    let mut sys = System::new_all();
    sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
    let ok = sys
        .process(sysinfo::Pid::from_u32(pid))
        .map(|p| p.kill())
        .unwrap_or(false);
    json!({ "success": ok })
}

#[tauri::command]
fn get_clipboard_items(state: tauri::State<Arc<AppState>>) -> Vec<ClipboardEntry> {
    lock_safe(&state.clipboard).clone()
}

#[tauri::command]
fn copy_clipboard_item(text: String) -> bool {
    if let Ok(mut cb) = arboard::Clipboard::new() {
        return cb.set_text(text).is_ok();
    }
    false
}

#[tauri::command]
fn delete_clipboard_item(state: tauri::State<Arc<AppState>>, id: String) -> bool {
    lock_safe(&state.clipboard).retain(|x| x.id != id);
    true
}

#[tauri::command]
fn exec_quick_terminal(command: String, cwd: Option<String>) -> Value {
    #[cfg(target_os = "windows")]
    {
        let mut cmd = hidden_cmd("powershell");
        cmd.args(["-NoProfile", "-Command", &command]);
        if let Some(dir) = cwd.filter(|d| !d.trim().is_empty()) {
            cmd.current_dir(dir);
        }
        match cmd.output() {
            Ok(out) => {
                let stdout = String::from_utf8_lossy(&out.stdout).to_string();
                let stderr = String::from_utf8_lossy(&out.stderr).to_string();
                return json!({
                    "success": out.status.success(),
                    "stdout": stdout,
                    "stderr": stderr,
                    "exitCode": out.status.code().unwrap_or(0),
                });
            }
            Err(e) => return json!({ "success": false, "stdout": "", "stderr": e.to_string(), "exitCode": 1 }),
        }
    }
    #[cfg(not(target_os = "windows"))]
    json!({ "success": false, "stdout": "", "stderr": "Unsupported OS", "exitCode": 1 })
}

#[tauri::command]
fn control_system_media(action: String) -> bool {
    #[cfg(target_os = "windows")]
    {
        let vk = match action.as_str() {
            "next" => 0xB0,
            "previous" => 0xB1,
            _ => 0xB3, // playpause
        };
        let script = format!(
            "Add-Type -TypeDefinition 'using System.Runtime.InteropServices; public class K {{ [DllImport(\"user32.dll\")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, int dwExtraInfo); }}'; [K]::keybd_event({}, 0, 0, 0); [K]::keybd_event({}, 0, 2, 0)",
            vk, vk
        );
        return hidden_cmd("powershell").args(["-NoProfile", "-Command", &script]).status().map(|s| s.success()).unwrap_or(false);
    }
    #[cfg(not(target_os = "windows"))]
    false
}

#[tauri::command]
async fn ai_chat_complete(
    provider: String,
    model: String,
    messages: Value,
    api_key: String,
) -> Value {
    let key = api_key.trim().to_string();
    if key.is_empty() {
        return json!({ "success": false, "error": format!("Missing API key for {}", provider) });
    }
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(45))
        .build()
        .unwrap_or_else(|_| reqwest::Client::new());

    if provider == "gemini" {
        let m = if model.is_empty() { "gemini-1.5-flash" } else { model.as_str() };
        let url = format!(
            "https://generativelanguage.googleapis.com/v1beta/models/{}:generateContent?key={}",
            m, key
        );
        let contents: Vec<Value> = messages
            .as_array()
            .cloned()
            .unwrap_or_default()
            .into_iter()
            .filter(|msg| msg["role"].as_str() != Some("system"))
            .map(|msg| {
                let role = if msg["role"].as_str() == Some("assistant") { "model" } else { "user" };
                json!({ "role": role, "parts": [{ "text": msg["content"].as_str().unwrap_or("") }] })
            })
            .collect();
        if let Ok(resp) = client.post(&url).json(&json!({ "contents": contents })).send().await {
            if let Ok(data) = resp.json::<Value>().await {
                if let Some(reply) = data["candidates"][0]["content"]["parts"][0]["text"].as_str() {
                    return json!({ "success": true, "reply": reply, "modelUsed": m });
                }
                return json!({ "success": false, "error": data["error"]["message"].as_str().unwrap_or("Gemini request failed") });
            }
        }
        return json!({ "success": false, "error": "Gemini network error" });
    }

    let endpoint = if provider == "openrouter" {
        "https://openrouter.ai/api/v1/chat/completions"
    } else {
        "https://api.openai.com/v1/chat/completions"
    };
    let body = json!({ "model": model, "messages": messages });
    if let Ok(resp) = client.post(endpoint).bearer_auth(&key).json(&body).send().await {
        if let Ok(data) = resp.json::<Value>().await {
            if let Some(reply) = data["choices"][0]["message"]["content"].as_str() {
                return json!({ "success": true, "reply": reply, "modelUsed": model });
            }
            return json!({ "success": false, "error": data["error"]["message"].as_str().unwrap_or("AI request failed") });
        }
    }
    json!({ "success": false, "error": "AI network request failed" })
}

#[tauri::command]
async fn gmail_fetch_primary(
    state: tauri::State<'_, Arc<AppState>>,
    account: Value,
) -> Result<Value, String> {
    let vault_token = {
        let vault = lock_safe(&state.oauth_vault);
        vault.get("google").map(|r| r.access_token.clone()).unwrap_or_default()
    };
    let acc_token = account.get("accessToken").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let token = if !vault_token.is_empty() { vault_token } else { acc_token };
    if token.is_empty() {
        return Ok(json!({ "error": "Not connected. Connect Google OAuth first." }));
    }
    let client = reqwest::Client::new();
    let list_resp = client
        .get("https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=15&q=in:inbox")
        .bearer_auth(&token)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let list_json: Value = list_resp.json().await.unwrap_or_else(|_| json!({}));
    if let Some(err) = list_json.get("error") {
        return Ok(json!({ "error": err["message"].as_str().unwrap_or("Gmail API error") }));
    }
    let mut messages = Vec::new();
    if let Some(ids) = list_json["messages"].as_array() {
        for item in ids.iter().take(12) {
            if let Some(id) = item["id"].as_str() {
                if let Ok(msg_resp) = client
                    .get(format!("https://gmail.googleapis.com/gmail/v1/users/me/messages/{}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date", id))
                    .bearer_auth(&token)
                    .send()
                    .await
                {
                    if let Ok(m) = msg_resp.json::<Value>().await {
                        let headers = m["payload"]["headers"].as_array().cloned().unwrap_or_default();
                        let get_hdr = |name: &str| -> String {
                            headers.iter().find(|h| h["name"].as_str() == Some(name)).and_then(|h| h["value"].as_str()).unwrap_or("").to_string()
                        };
                        let dt = get_hdr("Date");
                        messages.push(json!({
                            "id": id,
                            "subject": get_hdr("Subject"),
                            "from": get_hdr("From"),
                            "date": dt.clone(),
                            "issuedAt": dt,
                            "snippet": m["snippet"].as_str().unwrap_or(""),
                            "unread": m["labelIds"].as_array().map(|a| a.iter().any(|l| l.as_str() == Some("UNREAD"))).unwrap_or(false),
                        }));
                    }
                }
            }
        }
    }
    let unread_count = messages
        .iter()
        .filter(|m| m.get("unread").and_then(|v| v.as_bool()).unwrap_or(false))
        .count();
    let mut updated = account.clone();
    if let Some(obj) = updated.as_object_mut() {
        obj.insert("messages".to_string(), json!(messages));
        obj.insert("unreadCount".to_string(), json!(unread_count));
        obj.insert("lastSynced".to_string(), json!(now_ms()));
    }
    Ok(updated)
}

#[tauri::command]
async fn drive_fetch_files(
    state: tauri::State<'_, Arc<AppState>>,
    account: Value,
) -> Result<Value, String> {
    let vault_token = {
        let vault = lock_safe(&state.oauth_vault);
        vault.get("google").map(|r| r.access_token.clone()).unwrap_or_default()
    };
    let acc_token = account.get("accessToken").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let token = if !vault_token.is_empty() { vault_token } else { acc_token };
    if token.is_empty() {
        return Ok(json!({ "error": "Not connected. Connect Google OAuth first." }));
    }
    let client = reqwest::Client::new();
    let resp = client
        .get("https://www.googleapis.com/drive/v3/files?pageSize=30&fields=files(id,name,mimeType,size,modifiedTime,webViewLink)")
        .bearer_auth(&token)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let data: Value = resp.json().await.unwrap_or_else(|_| json!({}));
    if let Some(err) = data.get("error") {
        return Ok(json!({ "error": err["message"].as_str().unwrap_or("Google Drive API error") }));
    }
    let files: Vec<Value> = data["files"]
        .as_array()
        .cloned()
        .unwrap_or_default()
        .into_iter()
        .map(|f| {
            let mime = f["mimeType"].as_str().unwrap_or("");
            let kind = if mime.contains("folder") {
                "folder"
            } else if mime.contains("spreadsheet") {
                "spreadsheet"
            } else if mime.contains("presentation") {
                "presentation"
            } else if mime.contains("pdf") {
                "pdf"
            } else if mime.contains("document") {
                "document"
            } else if mime.starts_with("image/") {
                "image"
            } else if mime.starts_with("video/") {
                "video"
            } else if mime.contains("zip") || mime.contains("archive") || mime.contains("compressed") {
                "archive"
            } else {
                "other"
            };
            let size_bytes = f["size"].as_str().and_then(|s| s.parse::<u64>().ok()).unwrap_or(0);
            json!({
                "id": f["id"],
                "name": f["name"],
                "kind": kind,
                "mimeType": mime,
                "size": size_bytes,
                "sizeBytes": size_bytes,
                "modifiedTime": f["modifiedTime"],
                "modifiedAt": f["modifiedTime"],
                "webViewLink": f["webViewLink"],
            })
        })
        .collect();
    let mut updated = account.clone();
    if let Some(obj) = updated.as_object_mut() {
        obj.insert("files".to_string(), json!(files));
        obj.insert("lastSynced".to_string(), json!(now_ms()));
    }
    Ok(updated)
}

#[tauri::command]
fn clear_clipboard_items(state: tauri::State<Arc<AppState>>) -> bool {
    lock_safe(&state.clipboard).clear();
    true
}

#[tauri::command]
fn push_notification(
    app: AppHandle,
    state: tauri::State<Arc<AppState>>,
    title: String,
    source: Option<String>,
) -> NotchNotification {
    let entry = NotchNotification {
        id: format!("notif-{}", now_ms()),
        title,
        source: source.unwrap_or_else(|| "QuickApps".to_string()),
        timestamp: now_ms(),
    };
    {
        let mut list = lock_safe(&state.notifications);
        list.insert(0, entry.clone());
        list.truncate(30);
    }
    let _ = app.emit("edgedrop:notification-pushed", &entry);
    entry
}

#[tauri::command]
fn list_notifications(state: tauri::State<Arc<AppState>>) -> Vec<NotchNotification> {
    lock_safe(&state.notifications).clone()
}

#[tauri::command]
fn read_config(state: tauri::State<Arc<AppState>>, key: String) -> Option<Value> {
    lock_safe(&state.config).get(&key).cloned()
}

#[tauri::command]
fn write_config(state: tauri::State<Arc<AppState>>, key: String, value: Value) -> bool {
    let mut cfg = lock_safe(&state.config);
    cfg.insert(key, value);
    let path = state.data_dir.join("config.json");
    save_json_file(&path, &*cfg);
    true
}

#[tauri::command]
fn downloads_list_all() -> Vec<Value> {
    let mut results = Vec::new();
    if let Some(dl_dir) = dirs::download_dir() {
        for entry in WalkDir::new(&dl_dir).max_depth(2).into_iter().flatten() {
            if entry.file_type().is_file() {
                if let Ok(meta) = entry.metadata() {
                    let modified = meta
                        .modified()
                        .ok()
                        .and_then(|m| m.duration_since(UNIX_EPOCH).ok())
                        .map(|d| d.as_millis() as u64)
                        .unwrap_or(0);
                    results.push(json!({
                        "name": entry.file_name().to_string_lossy(),
                        "path": entry.path().to_string_lossy(),
                        "size": meta.len(),
                        "modifiedAt": modified,
                        "isDirectory": false,
                    }));
                }
            }
        }
    }
    results.truncate(300);
    results
}

#[tauri::command]
fn search_everything(query: String) -> Value {
    let q = query.trim().to_lowercase();
    if q.is_empty() {
        return json!({ "success": true, "engine": "fast-fs", "items": [] });
    }
    let mut out = Vec::new();
    let search_roots = [dirs::desktop_dir(), dirs::download_dir(), dirs::document_dir()];
    for root in search_roots.into_iter().flatten() {
        for entry in WalkDir::new(root).max_depth(3).into_iter().flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if name.to_lowercase().contains(&q) {
                out.push(json!({
                    "name": name,
                    "path": entry.path().to_string_lossy(),
                    "isDirectory": entry.file_type().is_dir(),
                }));
                if out.len() >= 40 {
                    return json!({ "success": true, "engine": "fast-fs", "items": out });
                }
            }
        }
    }
    json!({ "success": true, "engine": "fast-fs", "items": out })
}

#[tauri::command]
async fn oauth_connect(
    state: tauri::State<'_, Arc<AppState>>,
    provider: String,
    client_id: String,
    client_secret: Option<String>,
    auth_url: String,
    token_url: String,
    scopes: Vec<String>,
) -> Result<Value, String> {
    let listener = TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let redirect_uri = format!("http://127.0.0.1:{}/callback", port);

    let mut url = url::Url::parse(&auth_url).map_err(|e| e.to_string())?;
    {
        let mut qp = url.query_pairs_mut();
        qp.append_pair("client_id", &client_id);
        qp.append_pair("redirect_uri", &redirect_uri);
        qp.append_pair("response_type", "code");
        qp.append_pair("scope", &scopes.join(" "));
        qp.append_pair("access_type", "offline");
        qp.append_pair("prompt", "consent");
    }

    let _ = open_external_link(url.to_string());

    let code = tokio::task::spawn_blocking(move || -> Result<String, String> {
        let (mut stream, _) = listener.accept().map_err(|e| e.to_string())?;
        let mut buf = [0u8; 4096];
        let n = stream.read(&mut buf).map_err(|e| e.to_string())?;
        let req_str = String::from_utf8_lossy(&buf[..n]);
        let first_line = req_str.lines().next().unwrap_or("");
        let path_part = first_line.split_whitespace().nth(1).unwrap_or("/");
        let parsed = url::Url::parse(&format!("http://127.0.0.1{}", path_part))
            .map_err(|e| e.to_string())?;
        let code_val = parsed
            .query_pairs()
            .find(|(k, _)| k == "code")
            .map(|(_, v)| v.to_string());
        let html = "HTTP/1.1 200 OK\r\nContent-Type: text/html\r\n\r\n<html><body style='font-family:sans-serif;background:#0d0e12;color:#fff;padding:40px'><h2>Connected to QuickApps!</h2><p>You can close this browser tab.</p></body></html>";
        let _ = stream.write_all(html.as_bytes());
        code_val.ok_or_else(|| "Authorization cancelled or missing code".to_string())
    })
    .await
    .map_err(|e| e.to_string())??;

    let client = reqwest::Client::new();
    let mut form = vec![
        ("code", code),
        ("client_id", client_id.clone()),
        ("redirect_uri", redirect_uri),
        ("grant_type", "authorization_code".to_string()),
    ];
    if let Some(sec) = client_secret.clone() {
        if !sec.is_empty() {
            form.push(("client_secret", sec));
        }
    }

    let resp = client
        .post(&token_url)
        .form(&form)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let body: Value = resp.json().await.map_err(|e| e.to_string())?;
    let access_token = body
        .get("access_token")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    if access_token.is_empty() {
        return Ok(json!({ "success": false, "error": body.to_string() }));
    }
    let refresh_token = body
        .get("refresh_token")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    let expires_in = body.get("expires_in").and_then(|v| v.as_u64()).unwrap_or(3600);

    let record = OAuthTokenRecord {
        access_token,
        refresh_token,
        expires_at: Some(now_ms() + expires_in * 1000),
        token_url: Some(token_url),
        client_id: Some(client_id),
        client_secret,
        email: None,
    };

    {
        let mut vault = lock_safe(&state.oauth_vault);
        vault.insert(provider, record);
        save_json_file(&state.data_dir.join("oauth_vault.json"), &*vault);
    }

    Ok(json!({ "success": true }))
}

#[tauri::command]
fn oauth_status(state: tauri::State<Arc<AppState>>, provider: String) -> Value {
    let vault = lock_safe(&state.oauth_vault);
    if let Some(rec) = vault.get(&provider) {
        json!({ "connected": !rec.access_token.is_empty(), "email": rec.email })
    } else {
        json!({ "connected": false })
    }
}

#[tauri::command]
fn oauth_disconnect(state: tauri::State<Arc<AppState>>, provider: String) -> bool {
    let mut vault = lock_safe(&state.oauth_vault);
    vault.remove(&provider);
    save_json_file(&state.data_dir.join("oauth_vault.json"), &*vault);
    true
}

#[tauri::command]
async fn google_fetch(
    state: tauri::State<'_, Arc<AppState>>,
    url: String,
    method: Option<String>,
    body: Option<Value>,
) -> Result<Value, String> {
    let token = {
        let vault = lock_safe(&state.oauth_vault);
        vault
            .get("google")
            .map(|r| r.access_token.clone())
            .unwrap_or_default()
    };
    if token.is_empty() {
        return Ok(json!({ "ok": false, "error": "Google account not connected" }));
    }
    let client = reqwest::Client::new();
    let m = method.unwrap_or_else(|| "GET".to_string()).to_uppercase();
    let mut req = match m.as_str() {
        "POST" => client.post(&url),
        "PUT" => client.put(&url),
        "DELETE" => client.delete(&url),
        _ => client.get(&url),
    };
    req = req.bearer_auth(token);
    if let Some(b) = body {
        req = req.json(&b);
    }
    let resp = req.send().await.map_err(|e| e.to_string())?;
    let status = resp.status().as_u16();
    let ok = resp.status().is_success();
    let data: Value = resp.json().await.unwrap_or_else(|_| json!({}));
    Ok(json!({ "ok": ok, "status": status, "data": data }))
}

#[tauri::command]
async fn spotify_fetch(
    state: tauri::State<'_, Arc<AppState>>,
    endpoint: String,
    method: Option<String>,
) -> Result<Value, String> {
    let token = {
        let vault = lock_safe(&state.oauth_vault);
        vault
            .get("spotify")
            .map(|r| r.access_token.clone())
            .unwrap_or_default()
    };
    if token.is_empty() {
        return Ok(json!({ "ok": false, "error": "Spotify not connected" }));
    }
    let url = format!("https://api.spotify.com/v1{}", endpoint);
    let client = reqwest::Client::new();
    let m = method.unwrap_or_else(|| "GET".to_string()).to_uppercase();
    let req = match m.as_str() {
        "POST" => client.post(&url),
        "PUT" => client.put(&url),
        _ => client.get(&url),
    };
    let resp = req.bearer_auth(token).send().await.map_err(|e| e.to_string())?;
    let status = resp.status().as_u16();
    let ok = resp.status().is_success();
    let data: Value = resp.json().await.unwrap_or_else(|_| json!({}));
    Ok(json!({ "ok": ok, "status": status, "data": data }))
}

#[tauri::command]
fn list_desktop_capture_sources() -> Vec<Value> {
    let cap = capture_desktop_screen();
    if cap.get("success").and_then(|v| v.as_bool()).unwrap_or(false) {
        if let Some(data_url) = cap.get("dataUrl").and_then(|v| v.as_str()) {
            return vec![json!({
                "id": "screen:0:0",
                "name": "Entire Screen (Primary Display)",
                "type": "screen",
                "dataUrl": data_url,
            })];
        }
    }
    vec![]
}

fn scan_local_ai_dir(dir: &Path, label: &str) -> (bool, u64, u64, f64, [u64; 7], Vec<Value>, String) {
    if !dir.exists() {
        return (false, 0, 0, 0.0, [0; 7], vec![], format!("{} not found", label));
    }
    let now_secs = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let mut weekly = [0u64; 7];
    let mut tokens_today: u64 = 0;
    let mut tokens_all: u64 = 0;
    let mut sessions: Vec<(u64, String, u64)> = Vec::new();
    let mut file_count: usize = 0;

    for entry in WalkDir::new(dir).max_depth(4).into_iter().flatten() {
        if !entry.file_type().is_file() {
            continue;
        }
        let ext = entry.path().extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
        if !matches!(ext.as_str(), "jsonl" | "json" | "log" | "db" | "sqlite" | "md") {
            continue;
        }
        if let Ok(meta) = entry.metadata() {
            let size = meta.len();
            if size == 0 {
                continue;
            }
            file_count += 1;
            let est_tokens = (size / 6).max(50);
            tokens_all += est_tokens;
            let mtime = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_secs())
                .unwrap_or(0);
            let age_secs = now_secs.saturating_sub(mtime);
            let day_ago = (age_secs / 86_400) as usize;
            if day_ago < 7 {
                let idx = 6 - day_ago;
                weekly[idx] += est_tokens;
            }
            if day_ago == 0 {
                tokens_today += est_tokens;
                let fname = entry
                    .path()
                    .file_stem()
                    .and_then(|s| s.to_str())
                    .unwrap_or("session")
                    .chars()
                    .take(28)
                    .collect::<String>();
                sessions.push((mtime, fname, est_tokens));
            }
            if file_count >= 120 {
                break;
            }
        }
    }

    sessions.sort_by(|a, b| b.0.cmp(&a.0));
    let recent_sessions: Vec<Value> = sessions
        .into_iter()
        .take(5)
        .map(|(_, title, tokens)| {
            let cost = (tokens as f64 / 1_000_000.0) * 3.0;
            json!({ "title": title, "tokens": tokens, "costUsd": (cost * 100.0).round() / 100.0 })
        })
        .collect();
    let cost_today = ((tokens_today as f64 / 1_000_000.0) * 3.0 * 100.0).round() / 100.0;
    let note = if file_count > 0 {
        format!("{} local files scanned", file_count)
    } else {
        format!("{} folder detected", label)
    };
    (true, tokens_today, tokens_all, cost_today, weekly, recent_sessions, note)
}

#[tauri::command]
async fn get_ai_limits(deepseek_api_key: Option<String>) -> Vec<Value> {
    let home = dirs::home_dir().unwrap_or_else(|| PathBuf::from("."));
    let claude = scan_local_ai_dir(&home.join(".claude"), "~/.claude");
    let codex = scan_local_ai_dir(&home.join(".codex"), "~/.codex");
    let agy = scan_local_ai_dir(&home.join(".gemini").join("antigravity"), "~/.gemini/antigravity");
    let opencode_path = if home.join(".local").join("share").join("opencode").exists() {
        home.join(".local").join("share").join("opencode")
    } else {
        home.join(".opencode")
    };
    let opencode = scan_local_ai_dir(&opencode_path, "~/.opencode");

    let mut deepseek_auth = false;
    let mut deepseek_balance = String::from("No API Key");
    let mut deepseek_note = String::from("Add API key to view balance");
    if let Some(key) = deepseek_api_key.as_ref().map(|s| s.trim()).filter(|s| !s.is_empty()) {
        let client = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(6))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());
        match client
            .get("https://api.deepseek.com/user/balance")
            .bearer_auth(key)
            .send()
            .await
        {
            Ok(resp) if resp.status().is_success() => {
                deepseek_auth = true;
                deepseek_note = String::from("Live DeepSeek balance API");
                if let Ok(body) = resp.json::<Value>().await {
                    if let Some(infos) = body.get("balance_infos").and_then(|v| v.as_array()) {
                        if let Some(first) = infos.first() {
                            let cur = first.get("currency").and_then(|v| v.as_str()).unwrap_or("USD");
                            let total = first.get("total_balance").and_then(|v| v.as_str()).unwrap_or("0");
                            deepseek_balance = format!("{} {}", total, cur);
                        }
                    }
                }
            }
            Ok(resp) => {
                deepseek_balance = format!("HTTP {}", resp.status().as_u16());
                deepseek_note = String::from("Check API key permissions");
            }
            Err(_) => {
                deepseek_balance = String::from("Offline");
                deepseek_note = String::from("Could not reach api.deepseek.com");
            }
        }
    }

    let make_pct = |tokens: u64, cap: u64| -> u64 {
        if tokens == 0 || cap == 0 { 0 } else { ((tokens as f64 / cap as f64) * 100.0).round().min(100.0) as u64 }
    };

    vec![
        json!({
            "id": "claude",
            "name": "Claude Code",
            "installed": claude.0,
            "authenticated": claude.0,
            "planOrTier": if claude.0 { "Local Session" } else { "Not detected" },
            "fiveHourPct": make_pct(claude.1, 2_000_000),
            "sevenDayPct": make_pct(claude.4.iter().sum(), 14_000_000),
            "resetFiveHourText": "5h est.",
            "resetSevenDayText": "7d est.",
            "tokensToday": claude.1,
            "tokensAllTime": claude.2,
            "costTodayUsd": claude.3,
            "weeklyBars": claude.4,
            "recentSessions": claude.5,
            "sourceNote": claude.6,
        }),
        json!({
            "id": "codex",
            "name": "OpenAI Codex",
            "installed": codex.0,
            "authenticated": codex.0,
            "planOrTier": if codex.0 { "Local Session" } else { "Not detected" },
            "fiveHourPct": make_pct(codex.1, 2_000_000),
            "sevenDayPct": make_pct(codex.4.iter().sum(), 14_000_000),
            "resetFiveHourText": "5h est.",
            "resetSevenDayText": "7d est.",
            "tokensToday": codex.1,
            "tokensAllTime": codex.2,
            "costTodayUsd": codex.3,
            "weeklyBars": codex.4,
            "recentSessions": codex.5,
            "sourceNote": codex.6,
        }),
        json!({
            "id": "antigravity",
            "name": "Antigravity",
            "installed": agy.0,
            "authenticated": agy.0,
            "planOrTier": if agy.0 { "Workspace Active" } else { "Not detected" },
            "fiveHourPct": make_pct(agy.1, 2_000_000),
            "sevenDayPct": make_pct(agy.4.iter().sum(), 14_000_000),
            "resetFiveHourText": "5h window",
            "resetSevenDayText": "7d window",
            "tokensToday": agy.1,
            "tokensAllTime": agy.2,
            "costTodayUsd": agy.3,
            "weeklyBars": agy.4,
            "recentSessions": agy.5,
            "sourceNote": agy.6,
        }),
        json!({
            "id": "deepseek",
            "name": "DeepSeek API",
            "installed": deepseek_auth,
            "authenticated": deepseek_auth,
            "planOrTier": if deepseek_auth { "API Key Active" } else { "Add Key" },
            "fiveHourPct": 0,
            "sevenDayPct": 0,
            "resetFiveHourText": "Pay-as-you-go",
            "resetSevenDayText": "No expiry",
            "tokensToday": 0,
            "tokensAllTime": 0,
            "costTodayUsd": 0.0,
            "balanceText": deepseek_balance,
            "weeklyBars": [0, 0, 0, 0, 0, 0, 0],
            "recentSessions": [],
            "sourceNote": deepseek_note,
        }),
        json!({
            "id": "opencode",
            "name": "OpenCode",
            "installed": opencode.0,
            "authenticated": opencode.0,
            "planOrTier": if opencode.0 { "Local Session" } else { "Not detected" },
            "fiveHourPct": make_pct(opencode.1, 2_000_000),
            "sevenDayPct": make_pct(opencode.4.iter().sum(), 14_000_000),
            "resetFiveHourText": "5h est.",
            "resetSevenDayText": "7d est.",
            "tokensToday": opencode.1,
            "tokensAllTime": opencode.2,
            "costTodayUsd": opencode.3,
            "weeklyBars": opencode.4,
            "recentSessions": opencode.5,
            "sourceNote": opencode.6,
        }),
    ]
}

#[tauri::command]
fn cancel_media(state: tauri::State<Arc<AppState>>) -> Value {
    state.media_cancel.store(true, std::sync::atomic::Ordering::SeqCst);
    json!({ "success": true })
}

#[tauri::command]
async fn utility_media(
    app: AppHandle,
    state: tauri::State<'_, Arc<AppState>>,
    payload: Value,
) -> Result<Value, String> {
    let url = payload.get("url").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
    let mode = payload.get("mode").and_then(|v| v.as_str()).unwrap_or("video").to_string();
    let dest_raw = payload.get("destination").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
    let dest_dir = if dest_raw.is_empty() {
        dirs::download_dir().unwrap_or_else(|| PathBuf::from("."))
    } else {
        PathBuf::from(&dest_raw)
    };
    let _ = fs::create_dir_all(&dest_dir);

    if url.is_empty() {
        return Ok(json!({ "success": false, "error": "Missing URL or file path" }));
    }

    state.media_cancel.store(false, std::sync::atomic::Ordering::SeqCst);
    let cancel_flag = state.media_cancel.clone();
    let app_clone = app.clone();

    let res = tokio::task::spawn_blocking(move || {
        let _ = app_clone.emit("media:progress", json!({ "percent": 10, "downloaded": 0, "total": 0 }));
        let is_http = url.starts_with("http://") || url.starts_with("https://");

        if !is_http && Path::new(&url).exists() {
            let src_path = PathBuf::from(&url);
            let stem = src_path.file_stem().and_then(|s| s.to_str()).unwrap_or("media");
            let ext = if mode == "audio" { "mp3" } else { "mp4" };
            let out_path = dest_dir.join(format!("{}_converted.{}", stem, ext));
            let mut cmd = hidden_cmd("ffmpeg");
            cmd.args(["-y", "-i", &url]);
            if mode == "audio" {
                cmd.args(["-vn", "-ab", "192k"]);
            }
            cmd.arg(out_path.to_string_lossy().as_ref());
            match cmd.output() {
                Ok(out) if out.status.success() => {
                    let _ = app_clone.emit("media:progress", json!({ "percent": 100, "downloaded": 1, "total": 1 }));
                    return json!({ "success": true, "outputPath": out_path.to_string_lossy(), "destination": dest_dir.to_string_lossy() });
                }
                Ok(out) => {
                    return json!({ "success": false, "error": String::from_utf8_lossy(&out.stderr).to_string() });
                }
                Err(_) => {
                    return json!({ "success": false, "error": "ffmpeg is required for local file conversion. Install via Winget Manager (Gyan.FFmpeg)." });
                }
            }
        }

        let out_template = dest_dir.join("%(title).120s.%(ext)s").to_string_lossy().to_string();
        let mut cmd = hidden_cmd("yt-dlp");
        cmd.args(["--newline", "--no-warnings", "-o", &out_template]);
        if mode == "audio" {
            cmd.args(["-x", "--audio-format", "mp3", "--audio-quality", "0"]);
        } else {
            cmd.args(["-f", "bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/best"]);
        }
        cmd.arg(&url);
        cmd.stdout(std::process::Stdio::piped());
        cmd.stderr(std::process::Stdio::piped());

        match cmd.spawn() {
            Ok(mut child) => {
                if let Some(stdout) = child.stdout.take() {
                    use std::io::BufRead;
                    let reader = std::io::BufReader::new(stdout);
                    for line in reader.lines().flatten() {
                        if cancel_flag.load(std::sync::atomic::Ordering::SeqCst) {
                            let _ = child.kill();
                            return json!({ "success": false, "error": "Cancelled" });
                        }
                        if let Some(pct_idx) = line.find('%') {
                            let prefix = &line[..pct_idx];
                            if let Some(num_str) = prefix.split_whitespace().last() {
                                if let Ok(pct) = num_str.parse::<f64>() {
                                    let _ = app_clone.emit("media:progress", json!({ "percent": pct.round() as u32, "downloaded": 0, "total": 0 }));
                                }
                            }
                        }
                    }
                }
                let status = child.wait();
                let ok = status.map(|s| s.success()).unwrap_or(false);
                if ok {
                    let _ = app_clone.emit("media:progress", json!({ "percent": 100, "downloaded": 1, "total": 1 }));
                    json!({ "success": true, "outputPath": dest_dir.to_string_lossy(), "destination": dest_dir.to_string_lossy() })
                } else {
                    json!({ "success": false, "error": "yt-dlp failed to download this URL. Ensure yt-dlp & ffmpeg are installed (available in Winget Manager)." })
                }
            }
            Err(_) => json!({ "success": false, "error": "yt-dlp not found. Install yt-dlp & ffmpeg from Winget Manager (yt-dlp.yt-dlp)." }),
        }
    })
    .await
    .map_err(|e| e.to_string())?;

    Ok(res)
}

#[tauri::command]
fn convert_images(req: Value) -> Vec<Value> {
    let paths: Vec<String> = req
        .get("paths")
        .and_then(|v| v.as_array())
        .map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect())
        .unwrap_or_default();
    let format_str = req.get("format").and_then(|v| v.as_str()).unwrap_or("png").to_lowercase();
    let quality = req.get("quality").and_then(|v| v.as_u64()).unwrap_or(85).clamp(1, 100) as u8;
    let width = req.get("width").and_then(|v| v.as_u64()).map(|v| v as u32);
    let height = req.get("height").and_then(|v| v.as_u64()).map(|v| v as u32);

    paths
        .into_iter()
        .map(|src| {
            let src_path = PathBuf::from(&src);
            let name = src_path.file_name().and_then(|s| s.to_str()).unwrap_or(&src).to_string();
            let orig_size = fs::metadata(&src_path).map(|m| m.len()).unwrap_or(0);
            let ext = if format_str == "jpeg" { "jpg" } else { format_str.as_str() };
            let stem = src_path.file_stem().and_then(|s| s.to_str()).unwrap_or("converted");
            let parent = src_path.parent().unwrap_or_else(|| Path::new("."));
            let out_path = parent.join(format!("{}_converted.{}", stem, ext));

            match image::open(&src_path) {
                Ok(mut img) => {
                    if width.is_some() || height.is_some() {
                        let tw = width.unwrap_or(img.width());
                        let th = height.unwrap_or(img.height());
                        img = img.resize_exact(tw.max(1), th.max(1), image::imageops::FilterType::Lanczos3);
                    }
                    let save_res = match ext {
                        "jpg" | "jpeg" => {
                            let mut f = match fs::File::create(&out_path) {
                                Ok(f) => f,
                                Err(e) => return json!({ "sourcePath": src, "outputPath": "", "name": name, "originalSize": orig_size, "convertedSize": 0, "success": false, "error": e.to_string() }),
                            };
                            let mut enc = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut f, quality);
                            enc.encode_image(&img.to_rgb8()).map_err(|e| e.to_string())
                        }
                        "webp" => img.save_with_format(&out_path, image::ImageFormat::WebP).map_err(|e| e.to_string()),
                        "ico" => img.save_with_format(&out_path, image::ImageFormat::Ico).map_err(|e| e.to_string()),
                        "bmp" => img.save_with_format(&out_path, image::ImageFormat::Bmp).map_err(|e| e.to_string()),
                        "tiff" => img.save_with_format(&out_path, image::ImageFormat::Tiff).map_err(|e| e.to_string()),
                        _ => img.save_with_format(&out_path, image::ImageFormat::Png).map_err(|e| e.to_string()),
                    };
                    match save_res {
                        Ok(_) => {
                            let conv_size = fs::metadata(&out_path).map(|m| m.len()).unwrap_or(0);
                            json!({
                                "sourcePath": src,
                                "outputPath": out_path.to_string_lossy(),
                                "name": name,
                                "originalSize": orig_size,
                                "convertedSize": conv_size,
                                "success": true
                            })
                        }
                        Err(e) => json!({ "sourcePath": src, "outputPath": "", "name": name, "originalSize": orig_size, "convertedSize": 0, "success": false, "error": e }),
                    }
                }
                Err(e) => json!({ "sourcePath": src, "outputPath": "", "name": name, "originalSize": orig_size, "convertedSize": 0, "success": false, "error": e.to_string() }),
            }
        })
        .collect()
}

#[tauri::command]
fn run_screen_ocr(req: Value) -> Value {
    #[cfg(target_os = "windows")]
    {
        let tmp = std::env::temp_dir().join(format!("qa-ocr-{}.png", now_ms()));
        let mut cleanup = false;
        let img_path = if let Some(data_url) = req.get("imageDataUrl").and_then(|v| v.as_str()) {
            let b64 = data_url.split(',').nth(1).unwrap_or(data_url);
            if let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(b64) {
                let _ = fs::write(&tmp, bytes);
                cleanup = true;
                tmp.to_string_lossy().to_string()
            } else {
                String::new()
            }
        } else if let Some(p) = req.get("filePath").and_then(|v| v.as_str()) {
            p.to_string()
        } else {
            String::new()
        };

        if img_path.is_empty() || !Path::new(&img_path).exists() {
            return json!({ "success": false, "error": "No valid image supplied for OCR" });
        }

        let esc = img_path.replace('\'', "''");
        let script = format!(
            "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Runtime.WindowsRuntime; [Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]|Out-Null; [Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics.Imaging,ContentType=WindowsRuntime]|Out-Null; [Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]|Out-Null; $asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods()|?{{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'}})[0]; function Await($op,$t){{$asTask.MakeGenericMethod($t).Invoke($null,@($op)).GetAwaiter().GetResult()}}; $f = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync('{}')) ([Windows.Storage.StorageFile]); $s = Await ($f.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream]); $d = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($s)) ([Windows.Graphics.Imaging.BitmapDecoder]); $b = Await ($d.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap]); $e = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages(); $r = Await ($e.RecognizeAsync($b)) ([Windows.Media.Ocr.OcrResult]); $r.Text",
            esc
        );
        let res = hidden_cmd("powershell").args(["-NoProfile", "-Command", &script]).output();
        if cleanup {
            let _ = fs::remove_file(&tmp);
        }
        if let Ok(out) = res {
            if out.status.success() {
                let text = String::from_utf8_lossy(&out.stdout).trim().to_string();
                return json!({ "success": true, "text": text });
            }
            return json!({ "success": false, "error": String::from_utf8_lossy(&out.stderr).to_string() });
        }
    }
    json!({ "success": false, "error": "OCR unavailable" })
}

#[tauri::command]
fn execute_ocr_post_action(text: String, post_action: String) -> Value {
    if post_action == "copy" || post_action.is_empty() {
        let _ = copy_clipboard_item(text);
    }
    json!({ "success": true })
}

#[tauri::command]
fn utility_start_server(state: tauri::State<Arc<AppState>>, folder: String) -> Value {
    utility_stop_server(state.clone());
    let root = PathBuf::from(&folder);
    if !root.is_dir() {
        return json!({ "success": false, "error": "Invalid directory" });
    }
    let listener = match TcpListener::bind("127.0.0.1:0") {
        Ok(l) => l,
        Err(e) => return json!({ "success": false, "error": e.to_string() }),
    };
    let port = listener.local_addr().map(|a| a.port()).unwrap_or(0);
    let _ = listener.set_nonblocking(true);
    let stop_flag = Arc::new(std::sync::atomic::AtomicBool::new(false));
    *lock_safe(&state.folder_server_stop) = Some(stop_flag.clone());

    std::thread::spawn(move || {
        while !stop_flag.load(std::sync::atomic::Ordering::SeqCst) {
            match listener.accept() {
                Ok((mut stream, _)) => {
                    let mut buf = [0u8; 4096];
                    let n = stream.read(&mut buf).unwrap_or(0);
                    let req = String::from_utf8_lossy(&buf[..n]);
                    let raw_path = req
                        .lines()
                        .next()
                        .and_then(|l| l.split_whitespace().nth(1))
                        .unwrap_or("/");
                    let clean = url::form_urlencoded::parse(raw_path.trim_start_matches('/').as_bytes())
                        .map(|(k, _)| k.to_string())
                        .collect::<Vec<_>>()
                        .join("");
                    let rel = if raw_path == "/quickapps" || raw_path == "/" {
                        String::new()
                    } else {
                        raw_path.trim_start_matches('/').split('?').next().unwrap_or("").replace("%20", " ")
                    };
                    let target = if rel.is_empty() { root.clone() } else { root.join(&rel) };
                    if target.is_file() {
                        if let Ok(bytes) = fs::read(&target) {
                            let hdr = format!("HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", bytes.len());
                            let _ = stream.write_all(hdr.as_bytes());
                            let _ = stream.write_all(&bytes);
                        }
                    } else {
                        let mut links = String::new();
                        if let Ok(entries) = fs::read_dir(&root) {
                            for e in entries.flatten() {
                                let fname = e.file_name().to_string_lossy().to_string();
                                links.push_str(&format!("<li><a href=\"/{}\">{}</a></li>", fname, fname));
                            }
                        }
                        let _ = clean;
                        let html = format!("<!doctype html><html><body style=\"font-family:sans-serif;background:#0b0b0f;color:#eee;padding:24px\"><h2>FolderView: {}</h2><ul>{}</ul></body></html>", root.display(), links);
                        let resp = format!("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}", html.len(), html);
                        let _ = stream.write_all(resp.as_bytes());
                    }
                }
                Err(_) => std::thread::sleep(std::time::Duration::from_millis(60)),
            }
        }
    });

    json!({ "success": true, "url": format!("http://127.0.0.1:{}", port), "port": port })
}

#[tauri::command]
fn utility_stop_server(state: tauri::State<Arc<AppState>>) -> Value {
    if let Some(flag) = lock_safe(&state.folder_server_stop).take() {
        flag.store(true, std::sync::atomic::Ordering::SeqCst);
    }
    json!({ "success": true })
}

#[tauri::command]
async fn fetch_fmhy_entries(_force_refresh: Option<bool>) -> Vec<Value> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .build()
        .unwrap_or_else(|_| reqwest::Client::new());
    let mut entries = Vec::new();
    let sources = [
        ("Streaming", "https://raw.githubusercontent.com/fmhy/FMHY/main/docs/video.md"),
        ("Tools", "https://raw.githubusercontent.com/fmhy/FMHY/main/docs/internet-tools.md"),
        ("AI", "https://raw.githubusercontent.com/fmhy/FMHY/main/docs/ai.md"),
    ];
    for (cat, url) in sources {
        if let Ok(resp) = client.get(url).send().await {
            if let Ok(md) = resp.text().await {
                let mut section = cat.to_string();
                for line in md.lines() {
                    if line.starts_with("## ") {
                        section = line.trim_start_matches('#').trim().to_string();
                    } else if let (Some(l_start), Some(l_mid)) = (line.find('['), line.find("](")) {
                        if l_mid > l_start {
                            if let Some(l_end) = line[l_mid + 2..].find(')') {
                                let title = line[l_start + 1..l_mid].trim();
                                let link = line[l_mid + 2..l_mid + 2 + l_end].trim();
                                if link.starts_with("http") && !title.is_empty() {
                                    let starred = line.contains("⭐") || line.contains("🌟");
                                    entries.push(json!({
                                        "id": format!("fmhy-{}", entries.len()),
                                        "title": title,
                                        "url": link,
                                        "category": cat,
                                        "section": section,
                                        "starred": starred,
                                    }));
                                    if entries.len() >= 300 {
                                        break;
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    entries
}

#[tauri::command]
fn capture_url_screenshot(req: Value) -> Value {
    #[cfg(target_os = "windows")]
    {
        let target_url = req.get("url").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
        if target_url.is_empty() {
            return json!({ "success": false, "error": "URL is required" });
        }
        let width = req.get("width").and_then(|v| v.as_u64()).unwrap_or(1280);
        let height = req.get("height").and_then(|v| v.as_u64()).unwrap_or(800);
        let tmp = std::env::temp_dir().join(format!("qa-urlshot-{}.png", now_ms()));
        let edge_candidates = [
            r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
            r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        ];
        if let Some(edge_bin) = edge_candidates.iter().find(|p| Path::new(p).exists()) {
            let shot_arg = format!("--screenshot={}", tmp.to_string_lossy());
            let size_arg = format!("--window-size={},{}", width, height);
            let _ = hidden_cmd(edge_bin)
                .args(["--headless=new", "--disable-gpu", "--hide-scrollbars", &shot_arg, &size_arg, &target_url])
                .output();
            if let Ok(bytes) = fs::read(&tmp) {
                let _ = fs::remove_file(&tmp);
                let b64 = base64::engine::general_purpose::STANDARD.encode(bytes);
                return json!({ "success": true, "dataUrl": format!("data:image/png;base64,{}", b64) });
            }
        }
    }
    json!({ "success": false, "error": "Headless Edge screenshot failed" })
}

#[tauri::command]
async fn music_import_playlist_url(url: String) -> Value {
    let trimmed = url.trim().to_string();
    if trimmed.is_empty() {
        return Value::Null;
    }
    let out = tokio::task::spawn_blocking(move || {
        hidden_cmd("yt-dlp")
            .args(["--flat-playlist", "-J", "--no-warnings", &trimmed])
            .output()
    })
    .await
    .ok()
    .and_then(|r| r.ok());

    if let Some(o) = out {
        if o.status.success() {
            if let Ok(parsed) = serde_json::from_slice::<Value>(&o.stdout) {
                let title = parsed.get("title").and_then(|v| v.as_str()).unwrap_or("Imported Playlist").to_string();
                let tracks: Vec<Value> = parsed
                    .get("entries")
                    .and_then(|v| v.as_array())
                    .map(|arr| {
                        arr.iter()
                            .take(60)
                            .enumerate()
                            .map(|(i, e)| {
                                json!({
                                    "id": format!("yt-{}", i),
                                    "title": e.get("title").and_then(|v| v.as_str()).unwrap_or("Track"),
                                    "artist": e.get("uploader").and_then(|v| v.as_str()).unwrap_or("YouTube"),
                                    "url": e.get("url").and_then(|v| v.as_str()).unwrap_or(""),
                                    "duration": e.get("duration").and_then(|v| v.as_u64()).unwrap_or(0),
                                })
                            })
                            .collect()
                    })
                    .unwrap_or_default();
                return json!({
                    "id": format!("pl-{}", now_ms()),
                    "name": title,
                    "source": "youtube",
                    "tracks": tracks,
                });
            }
        }
    }
    Value::Null
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    std::panic::set_hook(Box::new(|info| {
        let msg = if let Some(s) = info.payload().downcast_ref::<&str>() {
            (*s).to_string()
        } else if let Some(s) = info.payload().downcast_ref::<String>() {
            s.clone()
        } else {
            "unknown panic payload".to_string()
        };
        let loc = info
            .location()
            .map(|l| format!("{}:{}:{}", l.file(), l.line(), l.column()))
            .unwrap_or_else(|| "unknown location".to_string());
        let bt = std::backtrace::Backtrace::force_capture();
        if let Some(dir) = dirs::data_local_dir() {
            if let Ok(mut f) = fs::OpenOptions::new()
                .create(true)
                .append(true)
                .open(dir.join("quickapps-panic.log"))
            {
                let _ = writeln!(
                    f,
                    "=== PANIC {} ===\nMSG: {}\nAT: {}\nBACKTRACE:\n{}\n",
                    now_ms(),
                    msg,
                    loc,
                    bt
                );
            }
        }
    }));

    // Construct and register AppState on the Builder BEFORE any window or IPC exists
    let pre_data_dir = dirs::data_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("com.quickapps.launcher");
    let _ = fs::create_dir_all(&pre_data_dir);
    let pre_config: HashMap<String, Value> = load_json_file(&pre_data_dir.join("config.json"));
    let pre_oauth_vault: HashMap<String, OAuthTokenRecord> =
        load_json_file(&pre_data_dir.join("oauth_vault.json"));

    let shared = Arc::new(AppState {
        clipboard: Mutex::new(Vec::new()),
        notifications: Mutex::new(Vec::new()),
        config: Mutex::new(pre_config),
        oauth_vault: Mutex::new(pre_oauth_vault),
        data_dir: pre_data_dir,
        edge_position: Mutex::new("right".to_string()),
        edge_panel_size: Mutex::new("medium".to_string()),
        edge_panel_alignment: Mutex::new("center".to_string()),
        media_cancel: Arc::new(std::sync::atomic::AtomicBool::new(false)),
        folder_server_stop: Mutex::new(None),
    });
    let shared_for_setup = shared.clone();

    tauri::Builder::default()
        .manage(shared)
        .plugin(tauri_plugin_shell::init())
        .setup(move |app| {
            let shared = shared_for_setup.clone();

            // Read saved dock layout from config.json before positioning windows
            let (init_pos, init_size, init_align, init_show_notch) = {
                let cfg = lock_safe(&shared.config);
                let s = cfg.get("settings");
                let p = s.and_then(|v| v.get("position")).and_then(|v| v.as_str()).unwrap_or("right").to_string();
                let sz = s.and_then(|v| v.get("panelSize")).and_then(|v| v.as_str()).unwrap_or("medium").to_string();
                let al = s.and_then(|v| v.get("panelAlignment")).and_then(|v| v.as_str()).unwrap_or("center").to_string();
                let sn = s.and_then(|v| v.get("showTopNotch")).and_then(|v| v.as_bool()).unwrap_or(true);
                (p, sz, al, sn)
            };
            *lock_safe(&shared.edge_position) = init_pos.clone();
            *lock_safe(&shared.edge_panel_size) = init_size.clone();
            *lock_safe(&shared.edge_panel_alignment) = init_align.clone();

            // Position windows safely BEFORE showing them so Windows never flashes them at center
            if let Some(notch) = app.get_webview_window("topnotch") {
                apply_dwm_borderless(&notch, false);
                position_top_notch(&notch, 408, 44);
                if init_show_notch {
                    let _ = notch.show();
                    position_top_notch(&notch, 408, 44);
                }
            }
            if let Some(edge) = app.get_webview_window("edge") {
                apply_dwm_borderless(&edge, false);
                position_edge_window(&edge, &init_pos, &init_size, &init_align, 270);
                let _ = edge.hide();
                let edge_lock = edge.clone();
                let shared_edge = shared.clone();
                let edge_moving = Arc::new(std::sync::atomic::AtomicBool::new(false));
                edge.on_window_event(move |event| {
                    if let tauri::WindowEvent::Moved(_) = event {
                        if edge_moving.swap(true, std::sync::atomic::Ordering::SeqCst) {
                            return;
                        }
                        let side = lock_safe(&shared_edge.edge_position).clone();
                        let psize = lock_safe(&shared_edge.edge_panel_size).clone();
                        let palign = lock_safe(&shared_edge.edge_panel_alignment).clone();
                        let (wa_x, wa_y, wa_w, wa_h, _) = get_work_area(&edge_lock);
                        let actual_w = edge_lock.outer_size().map(|s| s.width as i32).unwrap_or(270);
                        let actual_h = edge_lock.outer_size().map(|s| s.height as i32).unwrap_or(500);
                        let tx = if side == "left" { wa_x } else { wa_x + wa_w - actual_w };
                        let ty = match palign.as_str() {
                            "top" => wa_y,
                            "bottom" => wa_y + wa_h - actual_h,
                            _ => wa_y + (wa_h - actual_h) / 2,
                        };
                        let _ = psize;
                        lock_window_pos(&edge_lock, tx, ty);
                        edge_moving.store(false, std::sync::atomic::Ordering::SeqCst);
                    }
                });
            }
            if let Some(edgebar) = app.get_webview_window("edgebar") {
                apply_dwm_borderless(&edgebar, false);
                position_edgebar_window(&edgebar, &init_pos, &init_align);
                let _ = edgebar.show();
                position_edgebar_window(&edgebar, &init_pos, &init_align);
                let bar_lock = edgebar.clone();
                let shared_bar = shared.clone();
                let bar_moving = Arc::new(std::sync::atomic::AtomicBool::new(false));
                edgebar.on_window_event(move |event| {
                    if let tauri::WindowEvent::Moved(_) = event {
                        if bar_moving.swap(true, std::sync::atomic::Ordering::SeqCst) {
                            return;
                        }
                        let side = lock_safe(&shared_bar.edge_position).clone();
                        let palign = lock_safe(&shared_bar.edge_panel_alignment).clone();
                        let (wa_x, wa_y, wa_w, wa_h, scale) = get_work_area(&bar_lock);
                        let actual_w = bar_lock.outer_size().map(|s| s.width as i32).unwrap_or(14);
                        let actual_h = bar_lock.outer_size().map(|s| s.height as i32).unwrap_or(132);
                        let tx = if side == "left" { wa_x } else { wa_x + wa_w - actual_w };
                        let ty = match palign.as_str() {
                            "top" => wa_y + (24.0 * scale).round() as i32,
                            "bottom" => wa_y + wa_h - actual_h - (24.0 * scale).round() as i32,
                            _ => wa_y + (wa_h - actual_h) / 2,
                        };
                        lock_window_pos(&bar_lock, tx, ty);
                        bar_moving.store(false, std::sync::atomic::Ordering::SeqCst);
                    }
                });
            }
            if let Some(center) = app.get_webview_window("center") {
                apply_dwm_borderless(&center, true);
                let _ = center.set_size(LogicalSize::new(860.0, 690.0));
                let _ = center.center();
                let _ = center.show();
                apply_dwm_borderless(&center, true);
                let _ = center.set_focus();
                let center_clone = center.clone();
                center.on_window_event(move |event| match event {
                    tauri::WindowEvent::CloseRequested { api, .. } => {
                        api.prevent_close();
                        let _ = center_clone.hide();
                    }
                    tauri::WindowEvent::Focused(_) => {
                        apply_dwm_borderless(&center_clone, true);
                    }
                    _ => {}
                });
            }

            // Re-anchor topnotch & edgebar after initial WebView2 layout settles (adapts to any DPI/monitor)
            let handle_reanchor = app.handle().clone();
            let shared_reanchor = shared.clone();
            std::thread::spawn(move || {
                for delay_ms in [350u64, 1100u64] {
                    std::thread::sleep(std::time::Duration::from_millis(delay_ms));
                    let h = handle_reanchor.clone();
                    let s = shared_reanchor.clone();
                    let _ = handle_reanchor.run_on_main_thread(move || {
                        let side = lock_safe(&s.edge_position).clone();
                        let align = lock_safe(&s.edge_panel_alignment).clone();
                        let show_notch = lock_safe(&s.config)
                            .get("settings")
                            .and_then(|v| v.get("showTopNotch"))
                            .and_then(|v| v.as_bool())
                            .unwrap_or(true);
                        if show_notch {
                            if let Some(notch) = h.get_webview_window("topnotch") {
                                apply_dwm_borderless(&notch, false);
                                position_top_notch(&notch, 408, 44);
                                let _ = notch.show();
                            }
                        }
                        let edge_visible = h
                            .get_webview_window("edge")
                            .and_then(|w| w.is_visible().ok())
                            .unwrap_or(false);
                        if !edge_visible {
                            if let Some(edgebar) = h.get_webview_window("edgebar") {
                                apply_dwm_borderless(&edgebar, false);
                                position_edgebar_window(&edgebar, &side, &align);
                                let _ = edgebar.show();
                            }
                        }
                        if let Some(center) = h.get_webview_window("center") {
                            apply_dwm_borderless(&center, true);
                        }
                    });
                }
            });

            // System Tray
            if let (Ok(open_center), Ok(toggle_edge), Ok(toggle_notch), Ok(quit_item)) = (
                MenuItem::with_id(app, "open_center", "Open Center Dock", true, None::<&str>),
                MenuItem::with_id(app, "toggle_edge", "Toggle Edge Dock", true, None::<&str>),
                MenuItem::with_id(app, "toggle_notch", "Toggle Top Notch", true, None::<&str>),
                MenuItem::with_id(app, "quit", "Quit quickapps", true, None::<&str>),
            ) {
                if let Ok(menu) = Menu::with_items(app, &[&open_center, &toggle_edge, &toggle_notch, &quit_item]) {
                    let mut tray_builder = TrayIconBuilder::new().menu(&menu).tooltip("quickapps");
                    if let Some(icon) = app.default_window_icon() {
                        tray_builder = tray_builder.icon(icon.clone());
                    }
                    let _ = tray_builder
                        .on_menu_event(|app, event| match event.id.as_ref() {
                            "open_center" => {
                                let _ = set_window_presentation(app.clone(), "center".to_string(), None);
                            }
                            "toggle_edge" => {
                                let app_c = app.clone();
                                let _ = app.run_on_main_thread(move || {
                                    let visible = app_c
                                        .get_webview_window("edge")
                                        .and_then(|e| e.is_visible().ok())
                                        .unwrap_or(false);
                                    if visible {
                                        hide_edge_show_bar(&app_c);
                                    } else {
                                        show_edge_only(&app_c);
                                    }
                                });
                            }
                            "toggle_notch" => {
                                let app_c = app.clone();
                                let _ = app.run_on_main_thread(move || {
                                    if let Some(notch) = app_c.get_webview_window("topnotch") {
                                        if notch.is_visible().unwrap_or(false) {
                                            let _ = notch.hide();
                                        } else {
                                            position_top_notch(&notch, 424, 44);
                                            let _ = notch.show();
                                        }
                                    }
                                });
                            }
                            "quit" => app.exit(0),
                            _ => {}
                        })
                        .on_tray_icon_event(|tray, event| {
                            if let TrayIconEvent::Click {
                                button: MouseButton::Left,
                                button_state: MouseButtonState::Up,
                                ..
                            } = event
                            {
                                let _ = set_window_presentation(tray.app_handle().clone(), "center".to_string(), None);
                            }
                        })
                        .build(app);
                }
            }

            // Background Clipboard Watcher
            let handle_for_cb = app.handle().clone();
            let state_for_cb = shared.clone();
            std::thread::spawn(move || {
                let mut last_text = String::new();
                loop {
                    std::thread::sleep(std::time::Duration::from_millis(900));
                    if let Ok(mut cb) = arboard::Clipboard::new() {
                        if let Ok(txt) = cb.get_text() {
                            let trimmed = txt.trim().to_string();
                            if !trimmed.is_empty() && trimmed != last_text {
                                last_text = trimmed.clone();
                                let kind = if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
                                    "link"
                                } else {
                                    "text"
                                };
                                let entry = ClipboardEntry {
                                    id: format!("cb-{}", now_ms()),
                                    preview: trimmed.chars().take(140).collect(),
                                    text: trimmed,
                                    kind: kind.to_string(),
                                    timestamp: now_ms(),
                                };
                                let updated = {
                                    let mut list = lock_safe(&state_for_cb.clipboard);
                                    list.retain(|x| x.text != entry.text);
                                    list.insert(0, entry);
                                    list.truncate(250);
                                    list.clone()
                                };
                                let _ = handle_for_cb.emit("edgedrop:clipboard-updated", updated);
                            }
                        }
                    }
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            toggle_window,
            set_window_presentation,
            set_top_notch_expanded,
            set_top_notch_bounds,
            set_top_notch_visible,
            set_top_notch_always_on_top,
            set_dock_layout,
            center_resize,
            center_fullscreen,
            read_binary_file,
            save_binary_file,
            select_file,
            select_folder,
            set_wallpaper,
            list_installed_apps,
            utility_list_files,
            utility_file_operation,
            utility_zip,
            utility_start_server,
            utility_stop_server,
            utility_media,
            cancel_media,
            convert_images,
            run_screen_ocr,
            execute_ocr_post_action,
            list_desktop_capture_sources,
            get_ai_limits,
            fetch_fmhy_entries,
            capture_url_screenshot,
            music_import_playlist_url,
            spacehog_scan,
            spacehog_trash,
            pinboard_inspect,
            pinboard_move,
            winget_run,
            capture_desktop_screen,
            bookmark_check_links,
            bookmark_fetch_snapshot,
            tasks_broadcast,
            resolve_logo,
            get_file_icon,
            run_speedtest,
            open_external_link,
            reveal_in_explorer,
            launch_shortcut,
            get_system_info,
            list_processes,
            kill_process,
            get_clipboard_items,
            copy_clipboard_item,
            clear_clipboard_items,
            delete_clipboard_item,
            exec_quick_terminal,
            control_system_media,
            ai_chat_complete,
            gmail_fetch_primary,
            drive_fetch_files,
            push_notification,
            list_notifications,
            read_config,
            write_config,
            downloads_list_all,
            search_everything,
            oauth_connect,
            oauth_status,
            oauth_disconnect,
            google_fetch,
            spotify_fetch,
        ])
        .build(tauri::generate_context!())
        .expect("error while building quickapps tauri application")
        .run(|_app_handle, event| {
            if let tauri::RunEvent::ExitRequested { api, code, .. } = event {
                if code.is_none() {
                    api.prevent_exit();
                }
            }
        });
}
