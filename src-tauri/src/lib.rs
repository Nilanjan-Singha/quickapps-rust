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
#[link(name = "dwmapi")]
extern "system" {
    fn DwmSetWindowAttribute(
        hwnd: *mut std::ffi::c_void,
        dw_attribute: u32,
        pv_attribute: *const u32,
        cb_attribute: u32,
    ) -> i32;
}

fn disable_system_border(win: &WebviewWindow) {
    #[cfg(target_os = "windows")]
    {
        if let Ok(hwnd) = win.hwnd() {
            const DWMWA_BORDER_COLOR: u32 = 34;
            const DWMWA_COLOR_NONE: u32 = 0xFFFFFFFE;
            unsafe {
                let _ = DwmSetWindowAttribute(
                    hwnd.0 as *mut std::ffi::c_void,
                    DWMWA_BORDER_COLOR,
                    &DWMWA_COLOR_NONE,
                    std::mem::size_of::<u32>() as u32,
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
        let x = pos.x + ((size.width as i32 - phys_w) / 2);
        let y = pos.y;
        let _ = win.set_size(LogicalSize::new(logical_width as f64, logical_height as f64));
        let _ = win.set_position(PhysicalPosition::new(x, y));
    }
}

fn position_edge_window(win: &WebviewWindow, side: &str, logical_width: u32) {
    disable_system_border(win);
    if let Ok(Some(monitor)) = win.primary_monitor() {
        let scale = monitor.scale_factor().max(1.0);
        let work = monitor.work_area();
        let lw = logical_width as f64;
        let lx = work.position.x as f64 / scale;
        let ly = work.position.y as f64 / scale;
        let lwork_w = work.size.width as f64 / scale;
        let lwork_h = (work.size.height as f64 / scale).round().max(300.0);
        let target_x = if side == "left" {
            lx
        } else {
            lx + lwork_w - lw
        };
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
            position_edge_window(&edge, &side, 290);
            let _ = edge.show();
            position_edge_window(&edge, &side, 290);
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
            position_edge_window(&edge, &side, 290);
            let _ = edge.show();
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
fn set_dock_layout(app: AppHandle, position: String) -> Result<(), String> {
    let state = app.state::<Arc<AppState>>();
    *lock_safe(&state.edge_position) = position.clone();
    if let Some(edge) = app.get_webview_window("edge") {
        position_edge_window(&edge, &position, 290);
    }
    Ok(())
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
fn search_everything(query: String) -> Vec<Value> {
    let q = query.trim().to_lowercase();
    if q.is_empty() {
        return Vec::new();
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
                    return out;
                }
            }
        }
    }
    out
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
            });
            app.manage(shared.clone());

            // Position background WebViews on startup
            if let Some(notch) = app.get_webview_window("topnotch") {
                position_top_notch(&notch, 424, 44);
                let _ = notch.show();
            }
            if let Some(edge) = app.get_webview_window("edge") {
                position_edge_window(&edge, "right", 290);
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
                                            position_edge_window(&e, &side, 290);
                                            let _ = e.show();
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
            open_external_link,
            reveal_in_explorer,
            launch_shortcut,
            get_system_info,
            list_processes,
            kill_process,
            get_clipboard_items,
            copy_clipboard_item,
            clear_clipboard_items,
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
