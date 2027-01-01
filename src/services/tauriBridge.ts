// Bridge window.electronAPI calls to Tauri v2 Rust commands when running inside Tauri WebView2.
// Includes a Proxy fallback so any Electron-only IPC method safely no-ops instead of throwing.

type Unsubscribe = () => void;

function getTauriInvoke(): ((cmd: string, args?: Record<string, any>) => Promise<any>) | null {
  const w = window as any;
  if (w.__TAURI__?.core?.invoke) return w.__TAURI__.core.invoke;
  if (w.__TAURI_INTERNALS__?.invoke) return w.__TAURI_INTERNALS__.invoke;
  return null;
}

function listenTauriEvent(event: string, cb: (payload: any) => void): Unsubscribe {
  const w = window as any;
  const listen = w.__TAURI__?.event?.listen;
  if (typeof listen !== 'function') return () => {};
  let unlisten: Unsubscribe | null = null;
  let cancelled = false;
  void listen(event, (ev: any) => {
    cb(ev?.payload);
  }).then((fn: Unsubscribe) => {
    if (cancelled) fn();
    else unlisten = fn;
  });
  return () => {
    cancelled = true;
    unlisten?.();
  };
}

export function initTauriBridge(): void {
  const w = window as any;
  const invoke = getTauriInvoke();
  if (!invoke || w.electronAPI) return;

  const baseApi: Record<string, any> = {
    isElectron: true,
    isTauri: true,
    platform: 'win32',
    getPathForFile: (file: File) => (file as any)?.path || '',

    // Store & Config
    getStore: (key: string) => invoke('read_config', { key }),
    setStore: (key: string, value: any) => invoke('write_config', { key, value }),
    readConfig: (key: string) => invoke('read_config', { key }),
    writeConfig: (key: string, value: any) => invoke('write_config', { key, value }),

    // Window & Dock controls
    toggleWindow: (show?: boolean) => invoke('toggle_window', { show }),
    setWindowPresentation: (presentation: 'edge' | 'center', initialExtension?: string) =>
      invoke('set_window_presentation', { presentation, initialExtension }),
    getWindowPresentation: async () =>
      new URLSearchParams(window.location.search).get('presentation') === 'center' ? 'center' : 'edge',
    setEdgePosition: (position: 'left' | 'right') => invoke('set_dock_layout', { position }),
    setDockLayout: (
      position: 'left' | 'right',
      panelSize?: 'small' | 'medium' | 'large',
      panelAlignment?: 'top' | 'center' | 'bottom'
    ) => invoke('set_dock_layout', { position, panelSize, panelAlignment }),
    registerGlobalShortcut: async () => ({ success: true }),
    setTopNotchExpanded: (expanded: boolean) => invoke('set_top_notch_expanded', { expanded }),
    setTopNotchBounds: (width: number, height: number) => invoke('set_top_notch_bounds', { width, height }),
    setTopNotchVisible: (visible: boolean) => invoke('set_top_notch_visible', { visible }),
    setTopNotchAlwaysOnTop: (onTop: boolean) => invoke('set_top_notch_always_on_top', { onTop }),
    setTopNotchPinnedRight: async () => ({ success: true }),
    centerResize: (req: any, heightArg?: number) => {
      const width = typeof req === 'object' ? Number(req?.width || 840) : Number(req || 840);
      const height = typeof req === 'object' ? Number(req?.height || 690) : Number(heightArg || 690);
      return invoke('center_resize', { width, height });
    },
    centerFullscreen: (fullscreen?: boolean) => invoke('center_fullscreen', { fullscreen }),

    // Logos & Icons
    resolveLogo: (url: string) => invoke('resolve_logo', { url }),
    getFileIcon: (targetPath: string) => invoke('get_file_icon', { targetPath }),

    // Files, Dialogs, Apps & Links
    selectFile: (opts?: { multiple?: boolean; title?: string }) =>
      invoke('select_file', { multiple: Boolean(opts?.multiple), title: opts?.title }),
    selectFolder: (opts?: { title?: string }) =>
      invoke('select_folder', { title: opts?.title }),
    openExternal: async (url: string) => {
      try {
        const ok = await invoke('open_external_link', { url });
        return { success: Boolean(ok) };
      } catch (e: any) {
        return { success: false, error: String(e) };
      }
    },
    openExternalLink: (url: string) => invoke('open_external_link', { url }),
    openPath: async (target: string) => {
      try {
        return await invoke('launch_shortcut', { target });
      } catch (e: any) {
        return { success: false, error: String(e) };
      }
    },
    executeApp: (command: string) => invoke('launch_shortcut', { target: command }),
    revealInFolder: (target: string) => invoke('reveal_in_explorer', { target }),
    revealInExplorer: (target: string) => invoke('reveal_in_explorer', { target }),
    launchShortcut: (item: any) =>
      invoke('launch_shortcut', { target: typeof item === 'string' ? item : item?.target || '' }),
    listInstalledApps: () => invoke('list_installed_apps'),
    readBinaryFile: (filePath: string) => invoke('read_binary_file', { filePath }),
    saveBinaryFile: (defaultName: string, bytes: Uint8Array, referencePath?: string) =>
      invoke('save_binary_file', {
        defaultName,
        bytes: Array.from(bytes || []),
        referencePath,
      }),
    setWallpaper: (filePath: string) => invoke('set_wallpaper', { filePath }),

    // Extension Backends in Rust
    runSpeedtest: () => invoke('run_speedtest'),
    onSpeedtestProgress: (cb: (p: any) => void) => listenTauriEvent('speedtest:progress', cb),
    aiChatComplete: (req: { provider: string; model: string; messages: any[]; apiKey: string }) =>
      invoke('ai_chat_complete', {
        provider: req.provider,
        model: req.model,
        messages: req.messages,
        apiKey: req.apiKey,
      }),
    execQuickTerminal: (command: string, cwd?: string) =>
      invoke('exec_quick_terminal', { command, cwd }),
    controlSystemMedia: (action: 'playpause' | 'next' | 'previous') =>
      invoke('control_system_media', { action }),
    getSystemMediaNow: async () => null,

    utilityListFiles: (folder: string) => invoke('utility_list_files', { folder }),
    utilityFileOperation: (payload: any) => invoke('utility_file_operation', { payload }),
    utilityZip: (payload: any) => invoke('utility_zip', { payload }),
    utilityStartServer: (folder: string) => invoke('utility_start_server', { folder }),
    utilityStopServer: () => invoke('utility_stop_server'),
    utilityMedia: (payload: any) => invoke('utility_media', { payload }),
    cancelMedia: () => invoke('cancel_media'),
    onMediaProgress: (cb: (p: any) => void) => listenTauriEvent('media:progress', cb),
    convertImages: (req: any) => invoke('convert_images', { req }),
    runScreenOcr: (req: any) => invoke('run_screen_ocr', { req }),
    executeOcrPostAction: (text: string, postAction: string) =>
      invoke('execute_ocr_post_action', { text, postAction }),
    listDesktopCaptureSources: () => invoke('list_desktop_capture_sources'),
    getAiLimits: (deepseekApiKey?: string) => invoke('get_ai_limits', { deepseekApiKey }),
    fetchFmhyEntries: (forceRefresh?: boolean) => invoke('fetch_fmhy_entries', { forceRefresh }),
    captureUrlScreenshot: (req: any) => invoke('capture_url_screenshot', { req }),
    musicImportPlaylistUrl: (url: string) => invoke('music_import_playlist_url', { url }),
    spacehogScan: (targetDir?: string) => invoke('spacehog_scan', { targetDir }),
    spacehogTrash: (targetPath: string) => invoke('spacehog_trash', { targetPath }),
    pinboardInspect: (paths: string[]) => invoke('pinboard_inspect', { paths }),
    pinboardMove: (sources: string[], destinationDir: string) =>
      invoke('pinboard_move', { sources, destinationDir }),
    wingetRun: (action: string, query?: string) => invoke('winget_run', { action, query }),
    captureDesktopScreen: () => invoke('capture_desktop_screen'),
    bookmarkCheckLinks: (urls: string[]) => invoke('bookmark_check_links', { urls }),
    bookmarkFetchSnapshot: (url: string) => invoke('bookmark_fetch_snapshot', { url }),

    // Gmail & Drive (backed by Google OAuth Vault + Rust reqwest)
    gmailConnectAccount: async (partition?: string, provider?: string) => {
      const st = await invoke('oauth_status', { provider: 'google' });
      if (st?.connected) {
        const res = await invoke('gmail_fetch_primary', {
          account: { id: partition || 'google-main', provider: provider || 'google', email: st.email || 'Google Account', messages: [] },
        });
        return res?.error ? res : res;
      }
      return { error: 'Connect Google in Calendar first, or paste a Google OAuth token via the key icon.' };
    },
    gmailFetchPrimary: (account: any) => invoke('gmail_fetch_primary', { account }),
    gmailDisconnectAccount: async () => ({ success: true }),
    driveConnectAccount: async (provider: string, partition?: string) => {
      const st = await invoke('oauth_status', { provider: 'google' });
      if (st?.connected) {
        const res = await invoke('drive_fetch_files', {
          account: { id: partition || 'gdrive-main', provider: provider || 'gdrive', email: st.email || 'Google Drive', files: [] },
        });
        return res?.error ? res : res;
      }
      return { error: 'Connect Google in Calendar first, or paste a Google OAuth token via the key icon.' };
    },
    driveFetchFiles: (account: any) => invoke('drive_fetch_files', { account }),
    driveDisconnectAccount: async () => ({ success: true }),

    // System, Processes, Clipboard, Notifications
    getSystemInfo: () => invoke('get_system_info'),
    utilityProcesses: (query?: string) => invoke('list_processes', { query }),
    listProcesses: (query?: string) => invoke('list_processes', { query }),
    killProcess: (pid: number) => invoke('kill_process', { pid }),
    clipboardList: () => invoke('get_clipboard_items'),
    clipboardCaptureNow: () => invoke('get_clipboard_items'),
    clipboardCopy: (text: string) => invoke('copy_clipboard_item', { text }),
    clipboardClear: () => invoke('clear_clipboard_items'),
    clipboardDelete: (id: string) => invoke('delete_clipboard_item', { id }),
    clipboardTogglePin: async () => true,
    getClipboardItems: () => invoke('get_clipboard_items'),
    copyClipboardItem: (text: string) => invoke('copy_clipboard_item', { text }),
    clearClipboardItems: () => invoke('clear_clipboard_items'),
    pushNotification: (title: string, source?: string) => invoke('push_notification', { title, source }),
    listNotifications: () => invoke('list_notifications'),
    tasksBroadcast: (tasks: any[]) => invoke('tasks_broadcast', { tasks }),
    downloadsListAll: () => invoke('downloads_list_all'),
    everythingSearch: (req: any) =>
      invoke('search_everything', { query: typeof req === 'string' ? req : req?.query || '' }),
    searchEverything: (query: string) => invoke('search_everything', { query }),

    // OAuth & Integrations
    oauthConnect: (cfg: {
      provider: string;
      clientId: string;
      clientSecret?: string;
      authUrl: string;
      tokenUrl: string;
      scopes: string[];
    }) =>
      invoke('oauth_connect', {
        provider: cfg.provider,
        clientId: cfg.clientId,
        clientSecret: cfg.clientSecret,
        authUrl: cfg.authUrl,
        tokenUrl: cfg.tokenUrl,
        scopes: cfg.scopes,
      }),
    oauthStatus: (provider: string) => invoke('oauth_status', { provider }),
    oauthDisconnect: (provider: string) => invoke('oauth_disconnect', { provider }),
    googleFetch: (url: string, method?: string, body?: any) =>
      invoke('google_fetch', { url, method, body }),
    spotifyFetch: (endpoint: string, method?: string) =>
      invoke('spotify_fetch', { endpoint, method }),

    // Event listeners
    onNotificationPushed: (cb: (item: any) => void) => listenTauriEvent('edgedrop:notification-pushed', cb),
    onClipboardUpdated: (cb: (items: any[]) => void) => listenTauriEvent('edgedrop:clipboard-updated', cb),
    onOpenExtension: (cb: (extId: string) => void) => listenTauriEvent('edgedrop:open-extension', cb),
    onSettingsUpdated: (cb: (settings: any) => void) => listenTauriEvent('edgedrop:settings-updated', cb),
    onTasksUpdated: (cb: (tasks: any[]) => void) => listenTauriEvent('edgedrop:tasks-updated', cb),
    onGlobalShortcutTriggered: (cb: () => void) => listenTauriEvent('edgedrop:shortcut-triggered', cb),
    onEdgeHover: (cb: (hovered: boolean) => void) => listenTauriEvent('edgedrop:edge-hover', cb),
    onWindowPresentation: (cb: (p: 'edge' | 'center') => void) =>
      listenTauriEvent('edgedrop:window-presentation', cb),
    onDockLayout: (cb: (layout: any) => void) => listenTauriEvent('edgedrop:dock-layout', cb),
  };

  w.electronAPI = new Proxy(baseApi, {
    get(target, prop: string) {
      if (prop in target) return target[prop];
      if (prop.startsWith('on')) {
        return () => () => {};
      }
      return async () => ({ success: false, ok: false });
    },
  });
}
