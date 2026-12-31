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
use tauri::{AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, WebviewWindow};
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

fn position_top_notch(win: &WebviewWindow, logical_width: u32, logical_height: u32) {
    if let Ok(Some(monitor)) = win.primary_monitor() {
        let scale = monitor.scale_factor();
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
    if let Ok(Some(monitor)) = win.primary_monitor() {
        let scale = monitor.scale_factor();
        let work = monitor.work_area();
        let phys_w = (logical_width as f64 * scale).round() as i32;
        let logical_h = (work.size.height as f64 / scale).round();
        let x = if side == "left" {
            work.position.x
        } else {
            work.position.x + work.size.width as i32 - phys_w
        };
        let _ = win.set_size(LogicalSize::new(logical_width as f64, logical_h));
        let _ = win.set_position(PhysicalPosition::new(x, work.position.y));
    }
}

#[tauri::command]
fn toggle_window(app: AppHandle, show: Option<bool>) -> Result<(), String> {
    if let Some(edge) = app.get_webview_window("edge") {
        let should_show = show.unwrap_or_else(|| !edge.is_visible().unwrap_or(false));
        if should_show {
            let state = app.state::<Arc<AppState>>();
            let side = state.edge_position.lock().unwrap().clone();
            position_edge_window(&edge, &side, 290);
            let _ = edge.show();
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
            let _ = center.show();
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
            let side = state.edge_position.lock().unwrap().clone();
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
fn read_binary_file(file_path: String) -> Result<Vec<u8>, String> {
    fs::read(&file_path).map_err(|e| e.to_string())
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
    *state.edge_position.lock().unwrap() = position.clone();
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
fn list_processes() -> Vec<Value> {
    let mut sys = System::new_all();
    sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
    let mut procs: Vec<Value> = sys
        .processes()
        .iter()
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
    procs
}

#[tauri::command]
fn kill_process(pid: u32) -> bool {
    let mut sys = System::new_all();
    sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
    if let Some(proc_) = sys.process(sysinfo::Pid::from_u32(pid)) {
        return proc_.kill();
    }
    false
}

#[tauri::command]
fn get_clipboard_items(state: tauri::State<Arc<AppState>>) -> Vec<ClipboardEntry> {
    state.clipboard.lock().unwrap().clone()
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
    state.clipboard.lock().unwrap().clear();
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
        let mut list = state.notifications.lock().unwrap();
        list.insert(0, entry.clone());
        list.truncate(30);
    }
    let _ = app.emit("edgedrop:notification-pushed", &entry);
    entry
}

#[tauri::command]
fn list_notifications(state: tauri::State<Arc<AppState>>) -> Vec<NotchNotification> {
    state.notifications.lock().unwrap().clone()
}

#[tauri::command]
fn read_config(state: tauri::State<Arc<AppState>>, key: String) -> Option<Value> {
    state.config.lock().unwrap().get(&key).cloned()
}

#[tauri::command]
fn write_config(state: tauri::State<Arc<AppState>>, key: String, value: Value) -> bool {
    let mut cfg = state.config.lock().unwrap();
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
        let mut vault = state.oauth_vault.lock().unwrap();
        vault.insert(provider, record);
        save_json_file(&state.data_dir.join("oauth_vault.json"), &*vault);
    }

    Ok(json!({ "success": true }))
}

#[tauri::command]
fn oauth_status(state: tauri::State<Arc<AppState>>, provider: String) -> Value {
    let vault = state.oauth_vault.lock().unwrap();
    if let Some(rec) = vault.get(&provider) {
        json!({ "connected": !rec.access_token.is_empty(), "email": rec.email })
    } else {
        json!({ "connected": false })
    }
}

#[tauri::command]
fn oauth_disconnect(state: tauri::State<Arc<AppState>>, provider: String) -> bool {
    let mut vault = state.oauth_vault.lock().unwrap();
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
        let vault = state.oauth_vault.lock().unwrap();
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
        let vault = state.oauth_vault.lock().unwrap();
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
                let _ = center.show();
                let _ = center.set_focus();
                let center_clone = center.clone();
                center.on_window_event(move |event| {
                    if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                        api.prevent_close();
                        let _ = center_clone.hide();
                    }
                });
            }

            // Screen-edge cursor hover sensor for Edge Dock
            let handle_for_edge = app.handle().clone();
            let state_for_edge = shared.clone();
            std::thread::spawn(move || {
                loop {
                    std::thread::sleep(std::time::Duration::from_millis(140));
                    if let Ok(cursor) = handle_for_edge.cursor_position() {
                        if let Some(edge) = handle_for_edge.get_webview_window("edge") {
                            if let Ok(Some(mon)) = edge.primary_monitor() {
                                let work = mon.work_area();
                                let side = state_for_edge.edge_position.lock().unwrap().clone();
                                let in_y = cursor.y >= work.position.y as f64
                                    && cursor.y <= (work.position.y + work.size.height as i32) as f64;
                                let at_edge = if side == "left" {
                                    cursor.x <= (work.position.x + 5) as f64
                                } else {
                                    cursor.x >= (work.position.x + work.size.width as i32 - 5) as f64
                                };
                                let is_vis = edge.is_visible().unwrap_or(false);
                                if in_y && at_edge && !is_vis {
                                    position_edge_window(&edge, &side, 290);
                                    let _ = edge.show();
                                    let _ = edge.emit("edgedrop:edge-hover", true);
                                }
                            }
                        }
                    }
                }
            });

            // System Tray
            let open_center = MenuItem::with_id(app, "open_center", "Open Center Dock", true, None::<&str>)?;
            let toggle_edge = MenuItem::with_id(app, "toggle_edge", "Toggle Edge Dock", true, None::<&str>)?;
            let toggle_notch = MenuItem::with_id(app, "toggle_notch", "Toggle Top Notch", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit quickapps", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open_center, &toggle_edge, &toggle_notch, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::new().menu(&menu).tooltip("quickapps");
            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }
            if let Err(e) = tray_builder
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
                .build(app)
            {
                eprintln!("Tray init warning: {}", e);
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
                                    let mut list = state_for_cb.clipboard.lock().unwrap();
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
            utility_list_files,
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
