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
use tauri::{AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, PhysicalPosition, WebviewWindow};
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
    fn GetWindowLongPtrW(hwnd: *mut std::ffi::c_void, n_index: i32) -> isize;
    fn SetWindowLongPtrW(hwnd: *mut std::ffi::c_void, n_index: i32, dw_new_long: isize) -> isize;
    fn SetWindowPos(
        hwnd: *mut std::ffi::c_void,
        hwnd_insert_after: isize,
        x: i32,
        y: i32,
        cx: i32,
        cy: i32,
        u_flags: u32,
    ) -> i32;
    fn SystemParametersInfoW(
        ui_action: u32,
        ui_param: u32,
        pv_param: *mut WinRect,
        f_win_ini: u32,
    ) -> i32;
}

fn disable_system_border(win: &WebviewWindow) {
    #[cfg(target_os = "windows")]
    {
        if let Ok(hwnd) = win.hwnd() {
            let h = hwnd.0 as *mut std::ffi::c_void;
            const GWL_STYLE: i32 = -16;
            const WS_CAPTION: isize = 0x00C00000;
            const WS_THICKFRAME: isize = 0x00040000;
            const WS_BORDER: isize = 0x00800000;
            const DWMWA_WINDOW_CORNER_PREFERENCE: u32 = 33;
            const DWMWCP_DONOTROUND: u32 = 1;
            const DWMWA_BORDER_COLOR: u32 = 34;
            const DWMWA_COLOR_NONE: u32 = 0xFFFFFFFE;
            const SWP_NOMOVE: u32 = 0x0002;
            const SWP_NOSIZE: u32 = 0x0001;
            const SWP_NOZORDER: u32 = 0x0004;
            const SWP_NOACTIVATE: u32 = 0x0010;
            const SWP_FRAMECHANGED: u32 = 0x0020;
            unsafe {
                let style = GetWindowLongPtrW(h, GWL_STYLE);
                let clean_style = style & !(WS_CAPTION | WS_THICKFRAME | WS_BORDER);
                if clean_style != style {
                    SetWindowLongPtrW(h, GWL_STYLE, clean_style);
                }
                let _ = DwmSetWindowAttribute(
                    h,
                    DWMWA_WINDOW_CORNER_PREFERENCE,
                    &DWMWCP_DONOTROUND,
                    std::mem::size_of::<u32>() as u32,
                );
                let _ = DwmSetWindowAttribute(
                    h,
                    DWMWA_BORDER_COLOR,
                    &DWMWA_COLOR_NONE,
                    std::mem::size_of::<u32>() as u32,
                );
                let _ = SetWindowPos(
                    h,
                    0,
                    0,
                    0,
                    0,
                    0,
                    SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
                );
            }
        }
    }
    #[cfg(not(target_os = "windows"))]
    let _ = win;
}

fn position_top_notch(win: &WebviewWindow, logical_width: u32, logical_height: u32) {
    disable_system_border(win);
    if let Ok(Some(monitor)) = win.primary_monitor() {
        let scale = monitor.scale_factor().max(1.0);
        let size = monitor.size();
        let pos = monitor.position();
        let phys_w = (logical_width as f64 * scale).round() as i32;
        let phys_h = (logical_height as f64 * scale).round() as i32;
        let x = pos.x + ((size.width as i32 - phys_w) / 2);
        let y = pos.y;
        #[cfg(target_os = "windows")]
        if let Ok(hwnd) = win.hwnd() {
            unsafe {
                let _ = SetWindowPos(hwnd.0 as *mut std::ffi::c_void, -1, x, y, phys_w, phys_h, 0x0010 | 0x0020);
            }
            return;
        }
        let _ = win.set_size(LogicalSize::new(logical_width as f64, logical_height as f64));
        let _ = win.set_position(PhysicalPosition::new(x, y));
    }
}

fn position_edge_window(
    win: &WebviewWindow,
    side: &str,
    panel_size: &str,
    panel_align: &str,
    logical_width: u32,
) {
    disable_system_border(win);
    let scale = win
        .primary_monitor()
        .ok()
        .flatten()
        .map(|m| m.scale_factor().max(1.0))
        .unwrap_or(1.0);
    let phys_w = (logical_width as f64 * scale).round() as i32;

    #[cfg(target_os = "windows")]
    if let Ok(hwnd) = win.hwnd() {
        let mut rect = WinRect { left: 0, top: 0, right: 1920, bottom: 1040 };
        unsafe {
            let _ = SystemParametersInfoW(48 /* SPI_GETWORKAREA */, 0, &mut rect, 0);
        }
        let work_w = (rect.right - rect.left).max(400);
        let work_h = (rect.bottom - rect.top).max(400);
        let ratio = match panel_size {
            "small" => 0.46,
            "large" => 0.94,
            _ => 0.70,
        };
        let phys_h = ((work_h as f64) * ratio).round() as i32;
        let x = if side == "left" {
            rect.left
        } else {
            rect.left + work_w - phys_w
        };
        let y = match panel_align {
            "top" => rect.top,
            "bottom" => rect.bottom - phys_h,
            _ => rect.top + (work_h - phys_h) / 2,
        };
        unsafe {
            let _ = SetWindowPos(hwnd.0 as *mut std::ffi::c_void, -1, x, y, phys_w, phys_h, 0x0010 | 0x0020);
        }
        return;
    }

    if let Ok(Some(monitor)) = win.primary_monitor() {
        let work = monitor.work_area();
        let lw = logical_width as f64;
        let lx = work.position.x as f64 / scale;
        let ly = work.position.y as f64 / scale;
        let lwork_w = work.size.width as f64 / scale;
        let lwork_h = (work.size.height as f64 / scale).round().max(300.0);
        let target_x = if side == "left" { lx } else { lx + lwork_w - lw };
        let _ = win.set_size(LogicalSize::new(lw, lwork_h));
        let _ = win.set_position(LogicalPosition::new(target_x, ly));
    }
}

#[tauri::command]
fn toggle_window(app: AppHandle, show: Option<bool>) -> Result<(), String> {
    if let Some(edge) = app.get_webview_window("edge") {
        let should_show = show.unwrap_or_else(|| !edge.is_visible().unwrap_or(false));
        if should_show {
            let state = app.state::<Arc<AppState>>();
            let side = lock_safe(&state.edge_position).clone();
            let psize = lock_safe(&state.edge_panel_size).clone();
            let palign = lock_safe(&state.edge_panel_alignment).clone();
            position_edge_window(&edge, &side, &psize, &palign, 290);
            let _ = edge.show();
            position_edge_window(&edge, &side, &psize, &palign, 290);
            let _ = edge.emit("edgedrop:edge-hover", true);
        } else {
            let _ = edge.hide();
        }
    }
    Ok(())
}

#[tauri::command]
fn set_window_presentation(
    app: AppHandle,
    presentation: String,
    initial_extension: Option<String>,
) -> Result<(), String> {
    if presentation == "center" {
        if let Some(edge) = app.get_webview_window("edge") {
            let _ = edge.hide();
        }
        if let Some(center) = app.get_webview_window("center") {
            let ext = initial_extension.as_deref().unwrap_or("");
            let is_launcher = ext == "woxlauncher";
            let is_wide = matches!(
                ext,
                "screenshot" | "screenrecorder" | "quickwhiteboard" | "systeminfo" | "quickai" | "mooddrop" | "wallpapers"
            );
            let (w, h) = if is_launcher {
                (620.0, 68.0)
            } else if is_wide {
                (1060.0, 740.0)
            } else {
                (840.0, 690.0)
            };
            let _ = center.set_size(LogicalSize::new(w, h));
            let _ = center.center();
            disable_system_border(&center);
            let _ = center.show();
            disable_system_border(&center);
            let _ = center.set_focus();
            if let Some(ext_id) = initial_extension {
                let _ = center.emit("edgedrop:open-extension", ext_id);
            }
        }
    } else {
        if let Some(center) = app.get_webview_window("center") {
            let _ = center.hide();
        }
        if let Some(edge) = app.get_webview_window("edge") {
            let state = app.state::<Arc<AppState>>();
            let side = lock_safe(&state.edge_position).clone();
            let psize = lock_safe(&state.edge_panel_size).clone();
            let palign = lock_safe(&state.edge_panel_alignment).clone();
            position_edge_window(&edge, &side, &psize, &palign, 290);
            let _ = edge.show();
            position_edge_window(&edge, &side, &psize, &palign, 290);
            let _ = edge.set_focus();
            let _ = edge.emit("edgedrop:edge-hover", true);
        }
    }
    Ok(())
}

#[tauri::command]
fn center_resize(app: AppHandle, width: u32, height: u32) -> Result<(), String> {
    if let Some(center) = app.get_webview_window("center") {
        let _ = center.set_size(LogicalSize::new(width.max(360) as f64, height.max(68) as f64));
        let _ = center.center();
    }
    Ok(())
}

#[tauri::command]
fn center_fullscreen(app: AppHandle, fullscreen: Option<bool>) -> Result<bool, String> {
    if let Some(center) = app.get_webview_window("center") {
        let current = center.is_fullscreen().unwrap_or(false);
        let next = fullscreen.unwrap_or(!current);
        let _ = center.set_fullscreen(next);
        return Ok(next);
    }
    Ok(false)
}

#[tauri::command]
fn tasks_broadcast(app: AppHandle, tasks: Value) -> Result<bool, String> {
    let _ = app.emit("edgedrop:tasks-updated", tasks);
    Ok(true)
}

#[tauri::command]
fn set_top_notch_expanded(app: AppHandle, expanded: bool) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("topnotch") {
        if expanded {
            position_top_notch(&win, 740, 298);
        } else {
            position_top_notch(&win, 424, 44);
        }
    }
    Ok(())
}

#[tauri::command]
fn set_top_notch_bounds(app: AppHandle, width: u32, height: u32) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("topnotch") {
        position_top_notch(&win, width.max(380), height.max(38));
    }
    Ok(())
}

#[tauri::command]
fn set_top_notch_visible(app: AppHandle, visible: bool) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("topnotch") {
        if visible {
            let _ = win.show();
        } else {
            let _ = win.hide();
        }
    }
    Ok(())
}

#[tauri::command]
fn set_top_notch_always_on_top(app: AppHandle, on_top: bool) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("topnotch") {
        let _ = win.set_always_on_top(on_top);
    }
    Ok(())
}

#[tauri::command]
fn set_dock_layout(
    app: AppHandle,
    position: String,
    panel_size: Option<String>,
    panel_alignment: Option<String>,
) -> Result<(), String> {
    let state = app.state::<Arc<AppState>>();
    *lock_safe(&state.edge_position) = position.clone();
    if let Some(ps) = panel_size.clone() {
        *lock_safe(&state.edge_panel_size) = ps;
    }
    if let Some(pa) = panel_alignment.clone() {
        *lock_safe(&state.edge_panel_alignment) = pa;
    }
    let psize = lock_safe(&state.edge_panel_size).clone();
    let palign = lock_safe(&state.edge_panel_alignment).clone();
    if let Some(edge) = app.get_webview_window("edge") {
        position_edge_window(&edge, &position, &psize, &palign, 290);
    }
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
        if let Ok(out) = Command::new("powershell").args(["-NoProfile", "-Command", &script]).output() {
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
        Command::new("cmd")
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
        let res = Command::new("cmd")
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
    #[cfg(target_os = "windows")]
    {
        let t = title.unwrap_or_else(|| "Select File".to_string()).replace('\'', "''");
        let multi = if multiple { "$true" } else { "$false" };
        let script = format!(
            "Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.OpenFileDialog; $d.Title = '{}'; $d.Multiselect = {}; if ($d.ShowDialog() -eq 'OK') {{ $d.FileNames | ConvertTo-Json -Compress }}",
            t, multi
        );
        if let Ok(out) = Command::new("powershell").args(["-NoProfile", "-Command", &script]).output() {
            let txt = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if !txt.is_empty() {
                if let Ok(val) = serde_json::from_str::<Value>(&txt) {
                    let paths: Vec<String> = match val {
                        Value::Array(arr) => arr.into_iter().filter_map(|v| v.as_str().map(String::from)).collect(),
                        Value::String(s) => vec![s],
                        _ => vec![],
                    };
                    return json!({ "canceled": paths.is_empty(), "filePaths": paths });
                }
            }
        }
    }
    json!({ "canceled": true, "filePaths": [] })
}

#[tauri::command]
fn select_folder(title: Option<String>) -> Value {
    #[cfg(target_os = "windows")]
    {
        let t = title.unwrap_or_else(|| "Select Folder".to_string()).replace('\'', "''");
        let script = format!(
            "Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.OpenFileDialog; $d.Title = '{}'; $d.ValidateNames = $false; $d.CheckFileExists = $false; $d.CheckPathExists = $true; $d.FileName = 'Select Folder'; if ($d.ShowDialog() -eq 'OK') {{ Split-Path -Path $d.FileName -Parent }}",
            t
        );
        if let Ok(out) = Command::new("powershell").args(["-NoProfile", "-Command", &script]).output() {
            let txt = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if !txt.is_empty() {
                return json!({ "canceled": false, "filePaths": [txt] });
            }
        }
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
        let ok = Command::new("powershell")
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
        let sources: Vec<String> = payload
            .get("sources")
            .and_then(|v| v.as_array())
            .map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect())
            .unwrap_or_default();
        if mode == "unzip" && !sources.is_empty() {
            let script = format!(
                "Expand-Archive -Path '{}' -DestinationPath '{}' -Force",
                sources[0].replace('\'', "''"),
                dest.replace('\'', "''")
            );
            let ok = Command::new("powershell").args(["-NoProfile", "-Command", &script]).status().map(|s| s.success()).unwrap_or(false);
            return json!({ "success": ok, "outputPath": dest });
        } else if !sources.is_empty() {
            let quoted: Vec<String> = sources.iter().map(|s| format!("'{}'", s.replace('\'', "''"))).collect();
            let script = format!(
                "Compress-Archive -Path {} -DestinationPath '{}' -Force",
                quoted.join(","),
                dest.replace('\'', "''")
            );
            let ok = Command::new("powershell").args(["-NoProfile", "-Command", &script]).status().map(|s| s.success()).unwrap_or(false);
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
        if let Ok(out) = Command::new("winget").args(&args).output() {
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
        if Command::new("powershell").args(["-NoProfile", "-Command", &script]).status().map(|s| s.success()).unwrap_or(false) {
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
    let mut procs: Vec<Value> = sys
        .processes()
        .iter()
        .filter(|(_, p)| q.is_empty() || p.name().to_string_lossy().to_lowercase().contains(&q))
        .map(|(pid, p)| {
            json!({
                "pid": pid.as_u32(),
                "name": p.name().to_string_lossy(),
                "cpu": p.cpu_usage(),
                "memory": p.memory(),
            })
        })
        .collect();
    procs.truncate(120);
    json!({ "success": true, "processes": procs, "ports": [] })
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
        let mut cmd = Command::new("powershell");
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
        return Command::new("powershell").args(["-NoProfile", "-Command", &script]).status().map(|s| s.success()).unwrap_or(false);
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
                        messages.push(json!({
                            "id": id,
                            "subject": get_hdr("Subject"),
                            "from": get_hdr("From"),
                            "date": get_hdr("Date"),
                            "snippet": m["snippet"].as_str().unwrap_or(""),
                            "unread": m["labelIds"].as_array().map(|a| a.iter().any(|l| l.as_str() == Some("UNREAD"))).unwrap_or(false),
                        }));
                    }
                }
            }
        }
    }
    let mut updated = account.clone();
    if let Some(obj) = updated.as_object_mut() {
        obj.insert("messages".to_string(), json!(messages));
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
            } else if mime.starts_with("image/") || mime.starts_with("video/") {
                "media"
            } else {
                "other"
            };
            json!({
                "id": f["id"],
                "name": f["name"],
                "kind": kind,
                "mimeType": mime,
                "size": f["size"].as_str().and_then(|s| s.parse::<u64>().ok()).unwrap_or(0),
                "modifiedTime": f["modifiedTime"],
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
            let _ = fs::write(
                dir.join("quickapps-panic.log"),
                format!("PANIC: {}\nAT: {}\nBACKTRACE:\n{}\n", msg, loc, bt),
            );
        }
    }));

    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .setup(|app| {
            let data_dir = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| PathBuf::from("."));
            let _ = fs::create_dir_all(&data_dir);

            let config: HashMap<String, Value> = load_json_file(&data_dir.join("config.json"));
            let oauth_vault: HashMap<String, OAuthTokenRecord> =
                load_json_file(&data_dir.join("oauth_vault.json"));

            let shared = Arc::new(AppState {
                clipboard: Mutex::new(Vec::new()),
                notifications: Mutex::new(Vec::new()),
                config: Mutex::new(config),
                oauth_vault: Mutex::new(oauth_vault),
                data_dir,
                edge_position: Mutex::new("right".to_string()),
                edge_panel_size: Mutex::new("medium".to_string()),
                edge_panel_alignment: Mutex::new("center".to_string()),
            });
            app.manage(shared.clone());

            // Position background WebViews on startup
            if let Some(notch) = app.get_webview_window("topnotch") {
                position_top_notch(&notch, 424, 44);
                let _ = notch.show();
                position_top_notch(&notch, 424, 44);
            }
            if let Some(edge) = app.get_webview_window("edge") {
                position_edge_window(&edge, "right", "medium", "center", 290);
            }
            if let Some(center) = app.get_webview_window("center") {
                let _ = center.set_size(LogicalSize::new(840.0, 690.0));
                let _ = center.center();
                disable_system_border(&center);
                let _ = center.show();
                disable_system_border(&center);
                let _ = center.set_focus();
                let center_clone = center.clone();
                center.on_window_event(move |event| {
                    if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                        api.prevent_close();
                        let _ = center_clone.hide();
                    }
                });
            }

            // Screen-edge cursor hover sensor (only dispatches to main thread when cursor enters edge)
            let handle_for_edge = app.handle().clone();
            let state_for_edge = shared.clone();
            std::thread::spawn(move || {
                loop {
                    std::thread::sleep(std::time::Duration::from_millis(220));
                    if let Ok(cursor) = handle_for_edge.cursor_position() {
                        if let Some(edge) = handle_for_edge.get_webview_window("edge") {
                            if edge.is_visible().unwrap_or(false) {
                                continue;
                            }
                            if let Ok(Some(mon)) = edge.primary_monitor() {
                                let work = mon.work_area();
                                let side = lock_safe(&state_for_edge.edge_position).clone();
                                let psize = lock_safe(&state_for_edge.edge_panel_size).clone();
                                let palign = lock_safe(&state_for_edge.edge_panel_alignment).clone();
                                let in_y = cursor.y >= work.position.y as f64
                                    && cursor.y <= (work.position.y + work.size.height as i32) as f64;
                                let at_edge = if side == "left" {
                                    cursor.x <= (work.position.x + 5) as f64
                                } else {
                                    cursor.x >= (work.position.x + work.size.width as i32 - 5) as f64
                                };
                                if in_y && at_edge {
                                    let h = handle_for_edge.clone();
                                    let _ = handle_for_edge.run_on_main_thread(move || {
                                        if let Some(e) = h.get_webview_window("edge") {
                                            position_edge_window(&e, &side, &psize, &palign, 290);
                                            let _ = e.show();
                                            position_edge_window(&e, &side, &psize, &palign, 290);
                                            let _ = e.emit("edgedrop:edge-hover", true);
                                        }
                                    });
                                }
                            }
                        }
                    }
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
                                if let Some(edge) = app.get_webview_window("edge") {
                                    if edge.is_visible().unwrap_or(false) {
                                        let _ = edge.hide();
                                    } else {
                                        let _ = set_window_presentation(app.clone(), "edge".to_string(), None);
                                    }
                                }
                            }
                            "toggle_notch" => {
                                if let Some(notch) = app.get_webview_window("topnotch") {
                                    if notch.is_visible().unwrap_or(false) {
                                        let _ = notch.hide();
                                    } else {
                                        let _ = notch.show();
                                    }
                                }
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
        .run(tauri::generate_context!())
        .expect("error while running quickapps tauri application");
}
