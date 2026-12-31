import {
  ClipboardCopyResult,
  ClipboardEntry,
  ClipboardItemKind,
  CloudDriveAccountSession,
  CloudDriveFileItem,
  CloudDriveProvider,
  CloudFileKind,
  DesktopCaptureSource,
  EverythingSearchRequest,
  EverythingSearchResponse,
  FmhyEntry,
  GmailAccountSession,
  GmailMessageItem,
  GoogleLensSearchResult,
  ImageConvertRequest,
  ImageConvertResultItem,
  InstalledDesktopApp,
  MailProvider,
  MusicAccountSession,
  MusicPlaylistItem,
  MusicProvider,
  NativeSharePayload,
  PinboardItemMeta,
  PinboardMoveResultItem,
  QuickAiChatRequest,
  QuickAiChatResponse,
  QuickTerminalExecRequest,
  QuickTerminalExecResult,
  ScreenOcrPostAction,
  ScreenOcrRequest,
  ScreenOcrResult,
  ScreenshotCaptureRequest,
  ScreenshotCaptureResult,
  ShortcutItem,
  SpaceHogScanResult,
  SpeedtestProgress,
  SpeedtestResult,
} from '../types';
import { setCachedLogo } from './logoCacheService';

export const isElectronEnv = (): boolean => {
  return typeof window !== 'undefined' && !!window.electronAPI?.isElectron;
};

let rendererAppsCache: InstalledDesktopApp[] | null = null;
let rendererAppsPromise: Promise<InstalledDesktopApp[]> | null = null;

export async function getInstalledDesktopApps(forceRefresh = false): Promise<InstalledDesktopApp[]> {
  if (!window.electronAPI?.listInstalledApps) {
    throw new Error('Installed apps are available in the desktop app only.');
  }
  if (!forceRefresh && rendererAppsCache) {
    return rendererAppsCache;
  }
  if (!forceRefresh && rendererAppsPromise) {
    return rendererAppsPromise;
  }

  rendererAppsPromise = window.electronAPI
    .listInstalledApps(forceRefresh)
    .then((apps) => {
      rendererAppsCache = apps;
      rendererAppsPromise = null;
      // Seed logo cache with extracted native app icons
      for (const app of apps) {
        if (app.iconUrl && app.target) {
          setCachedLogo(`native:${app.target.toLowerCase()}`, app.iconUrl);
        }
      }
      return apps;
    })
    .catch((err) => {
      rendererAppsPromise = null;
      throw err;
    });

  return rendererAppsPromise;
}

let sharedAudioCtx: AudioContext | null = null;
let soundEffectsEnabled = true;
let lastHoverSoundTime = 0;

export const setSoundEffectsEnabled = (enabled: boolean) => {
  soundEffectsEnabled = enabled;
};

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!sharedAudioCtx) {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return null;
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

// Play subtle, ultra-lightweight sound using shared Web Audio API context (zero allocation overhead)
export const playHapticSound = (type: 'launch' | 'hover' | 'open' | 'click' | 'drop' = 'click') => {
  if (!soundEffectsEnabled) return;

  if (type === 'hover') {
    const nowMs = performance.now();
    if (nowMs - lastHoverSoundTime < 45) return;
    lastHoverSoundTime = nowMs;
  }

  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };

    const now = ctx.currentTime;

    if (type === 'hover') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(560, now + 0.035);
      gain.gain.setValueAtTime(0.012, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);
      osc.start(now);
      osc.stop(now + 0.035);
    } else if (type === 'launch') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.085);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
      osc.start(now);
      osc.stop(now + 0.085);
    } else if (type === 'drop') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(600, now);
      osc.frequency.exponentialRampToValueAtTime(280, now + 0.075);
      gain.gain.setValueAtTime(0.045, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
      osc.start(now);
      osc.stop(now + 0.075);
    } else if (type === 'open') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(260, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.1);
      gain.gain.setValueAtTime(0.035, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
      osc.start(now);
      osc.stop(now + 0.1);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      gain.gain.setValueAtTime(0.025, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
      osc.start(now);
      osc.stop(now + 0.028);
    }
  } catch {
    // AudioContext blocked or not supported
  }
};

export async function launchShortcut(item: ShortcutItem): Promise<{ success: boolean; message: string }> {
  // 1. Electron environment
  if (isElectronEnv() && window.electronAPI) {
    if (item.category === 'websites') {
      const res = await window.electronAPI.openExternal(item.target);
      return {
        success: res.success,
        message: res.success ? `Opened in default browser: ${item.target}` : (res.error || 'Failed to open link'),
      };
    } else if (item.category === 'files') {
      const res = await window.electronAPI.openPath(item.target);
      return {
        success: res.success,
        message: res.success ? `Revealed in file manager: ${item.target}` : (res.error || 'Failed to open path'),
      };
    } else {
      const res = await window.electronAPI.executeApp(item.target);
      return {
        success: res.success,
        message: res.success ? `Launched process: ${item.title}` : (res.error || 'Failed to execute app'),
      };
    }
  }

  // 2. Web Preview environment
  if (item.category === 'websites') {
    try {
      const targetUrl = item.target.startsWith('http') ? item.target : `https://${item.target}`;
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
      return {
        success: true,
        message: `Opened link in default browser tab: ${targetUrl}`,
      };
    } catch (e: any) {
      return { success: false, message: e.message };
    }
  }

  if (item.category === 'files') {
    return {
      success: true,
      message: `[Preview Mode] Invoked system file manager for ${item.target}`,
    };
  }

  return {
    success: true,
    message: `[Preview Mode] Launched ${item.title} (${item.target})`,
  };
}

export function getFilePathFromDrop(file: File): string {
  if (typeof window !== 'undefined' && (window.electronAPI as any)?.getPathForFile) {
    try {
      const resolved = (window.electronAPI as any).getPathForFile(file);
      if (resolved) return resolved;
    } catch {
      // ignore
    }
  }
  return (file as any).path || file.name;
}

export async function pickSystemFile(options?: {
  title?: string;
  defaultPath?: string;
  multiple?: boolean;
  filters?: { name: string; extensions: string[] }[];
}): Promise<{ canceled: boolean; filePaths: string[]; names: string[] }> {
  // 1. Electron Native Filesystem Access
  if (isElectronEnv() && window.electronAPI?.selectFile) {
    const res = await window.electronAPI.selectFile({
      multiple: options?.multiple ?? true,
      ...options,
    });
    const names = (res.filePaths || []).map((p) => p.split(/[/\\]/).pop() || p);
    return { canceled: res.canceled, filePaths: res.filePaths, names };
  }

  // 2. Web Browser File System Picker
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = options?.multiple ?? true;
    input.style.display = 'none';

    input.onchange = () => {
      if (!input.files || input.files.length === 0) {
        resolve({ canceled: true, filePaths: [], names: [] });
        return;
      }

      const paths: string[] = [];
      const names: string[] = [];
      for (let i = 0; i < input.files.length; i++) {
        const file = input.files[i];
        const path = getFilePathFromDrop(file) || `~/Desktop/${file.name}`;
        paths.push(path);
        names.push(file.name);
      }
      resolve({ canceled: false, filePaths: paths, names });
    };

    input.oncancel = () => {
      resolve({ canceled: true, filePaths: [], names: [] });
    };

    document.body.appendChild(input);
    input.click();
    setTimeout(() => {
      input.remove();
    }, 1000);
  });
}

export async function pickSystemFolder(): Promise<{ canceled: boolean; filePaths: string[]; names: string[] }> {
  // 1. Electron Native Filesystem Access
  if (isElectronEnv() && window.electronAPI?.selectFolder) {
    const res = await window.electronAPI.selectFolder();
    const names = (res.filePaths || []).map((p) => p.split(/[/\\]/).pop() || p);
    return { canceled: res.canceled, filePaths: res.filePaths, names };
  }

  // 2. Web Browser Directory Picker
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.setAttribute('webkitdirectory', 'true');
    input.setAttribute('directory', 'true');
    input.style.display = 'none';

    input.onchange = () => {
      if (!input.files || input.files.length === 0) {
        resolve({ canceled: true, filePaths: [], names: [] });
        return;
      }

      const firstFile = input.files[0];
      const folderName = firstFile.webkitRelativePath.split('/')[0] || 'DesktopFolder';
      const path = (firstFile as any).path
        ? (firstFile as any).path.split(firstFile.name)[0]
        : `~/Desktop/${folderName}`;

      resolve({ canceled: false, filePaths: [path], names: [folderName] });
    };

    input.oncancel = () => {
      resolve({ canceled: true, filePaths: [], names: [] });
    };

    document.body.appendChild(input);
    input.click();
    setTimeout(() => {
      input.remove();
    }, 1000);
  });
}

export async function openExternalLink(url: string): Promise<void> {
  if (isElectronEnv() && window.electronAPI?.openExternal) {
    await window.electronAPI.openExternal(url);
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

export async function triggerNativeWindowsShare(
  payload: NativeSharePayload
): Promise<{ success: boolean; message: string }> {
  const mode = payload.mode || 'share-sheet';

  // 1. Try native Windows Web Share API sheet when sharing text/URL in 'share-sheet' mode
  if (
    mode === 'share-sheet' &&
    !payload.filePath &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function'
  ) {
    try {
      const shareData: ShareData = {
        title: payload.title || 'quickapps Share',
        text: payload.text,
        url: payload.url,
      };
      if (!navigator.canShare || navigator.canShare(shareData)) {
        await navigator.share(shareData);
        return {
          success: true,
          message: 'Shared via Windows Native Share dialog',
        };
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return { success: false, message: 'Share dialog closed' };
      }
      // Fall through to Electron native handler
    }
  }

  // 2. Electron Main Process Native Windows Share & Clipboard/Explorer integration
  if (isElectronEnv() && window.electronAPI?.nativeShare) {
    return window.electronAPI.nativeShare(payload);
  }

  // 3. Browser / Preview fallback
  if (mode === 'mailto') {
    const subject = encodeURIComponent(payload.title || 'Shared via quickapps');
    const body = encodeURIComponent(
      [payload.text, payload.url, payload.filePath].filter(Boolean).join('\n\n')
    );
    window.open(`mailto:?subject=${subject}&body=${body}`, '_blank');
    return { success: true, message: 'Opened default mail client for sharing' };
  }

  if (mode === 'nearby-settings') {
    return {
      success: true,
      message: '[Preview] Triggered Windows Nearby Share (ms-settings:crossdevice)',
    };
  }

  const copyContent = [payload.title, payload.text, payload.url, payload.filePath]
    .filter(Boolean)
    .join(' — ');
  if (copyContent && navigator.clipboard) {
    await navigator.clipboard.writeText(copyContent).catch(() => {});
  }
  return {
    success: true,
    message: payload.filePath
      ? `Copied "${payload.filePath.split(/[/\\]/).pop()}" to system clipboard for sharing`
      : 'Copied to system clipboard & prepared Windows Share payload',
  };
}

export async function revealInExplorer(filePath: string): Promise<void> {
  if (isElectronEnv() && window.electronAPI?.revealInFolder) {
    await window.electronAPI.revealInFolder(filePath);
  }
}

export async function inspectPinboardPaths(paths: string[]): Promise<PinboardItemMeta[]> {
  if (isElectronEnv() && window.electronAPI?.pinboardInspect) {
    return window.electronAPI.pinboardInspect(paths);
  }
  return paths.map((p) => {
    const parts = p.split(/[/\\]/);
    const name = parts.pop() || p;
    const parentDir = parts.join('\\') || 'C:\\Users\\Desktop';
    return {
      path: p,
      name,
      parentDir,
      isDirectory: !name.includes('.'),
      size: name.includes('.') ? 420 * 1024 : 0,
      exists: true,
    };
  });
}

export async function movePinboardItems(
  sources: string[],
  destinationDir: string
): Promise<{ results: PinboardMoveResultItem[] }> {
  if (isElectronEnv() && window.electronAPI?.pinboardMove) {
    return window.electronAPI.pinboardMove(sources, destinationDir);
  }
  const sep = destinationDir.includes('/') ? '/' : '\\';
  const cleanDest = destinationDir.replace(/[/\\]$/, '');
  return {
    results: sources.map((src) => {
      const name = src.split(/[/\\]/).pop() || src;
      return {
        source: src,
        destination: `${cleanDest}${sep}${name}`,
        success: true,
      };
    }),
  };
}

export async function scanSpaceHogDirectory(targetDir?: string): Promise<SpaceHogScanResult> {
  if (isElectronEnv() && window.electronAPI?.spacehogScan) {
    return window.electronAPI.spacehogScan(targetDir);
  }
  const rootPath =
    targetDir === 'desktop'
      ? 'C:\\Users\\Desktop'
      : targetDir === 'documents'
        ? 'C:\\Users\\Documents'
        : targetDir && targetDir !== 'downloads'
          ? targetDir
          : 'C:\\Users\\Downloads';

  return {
    rootPath,
    totalSize: 2_845_000_000,
    folders: [
      { name: 'Build_Artifacts', path: `${rootPath}\\Build_Artifacts`, size: 1_240_000_000, itemCount: 48 },
      { name: 'Old_Archives', path: `${rootPath}\\Old_Archives`, size: 860_000_000, itemCount: 19 },
      { name: 'Design_Assets', path: `${rootPath}\\Design_Assets`, size: 420_000_000, itemCount: 34 },
    ],
    files: [
      {
        name: 'VisualStudioSetup_v17.exe',
        path: `${rootPath}\\VisualStudioSetup_v17.exe`,
        parentDir: rootPath,
        size: 685_000_000,
        modifiedMs: Date.now() - 35 * 86400000,
        isDuplicate: false,
        isOldInstaller: true,
      },
      {
        name: 'DockerDesktopInstaller (1).exe',
        path: `${rootPath}\\DockerDesktopInstaller (1).exe`,
        parentDir: rootPath,
        size: 540_000_000,
        modifiedMs: Date.now() - 21 * 86400000,
        isDuplicate: true,
        isOldInstaller: true,
      },
      {
        name: 'release-bundle (1).zip',
        path: `${rootPath}\\release-bundle (1).zip`,
        parentDir: rootPath,
        size: 210_000_000,
        modifiedMs: Date.now() - 14 * 86400000,
        isDuplicate: true,
        isOldInstaller: true,
      },
      {
        name: 'demo-recording-4k.mp4',
        path: `${rootPath}\\demo-recording-4k.mp4`,
        parentDir: rootPath,
        size: 185_000_000,
        modifiedMs: Date.now() - 3 * 86400000,
        isDuplicate: false,
        isOldInstaller: false,
      },
    ],
  };
}

export async function trashSpaceHogItem(
  targetPath: string
): Promise<{ success: boolean; error?: string }> {
  if (isElectronEnv() && window.electronAPI?.spacehogTrash) {
    return window.electronAPI.spacehogTrash(targetPath);
  }
  return { success: true };
}

export async function convertImagesBatch(
  req: ImageConvertRequest
): Promise<ImageConvertResultItem[]> {
  if (isElectronEnv() && window.electronAPI?.convertImages) {
    return window.electronAPI.convertImages(req);
  }
  // Browser / preview fallback simulation
  return req.paths.map((src: string) => {
    const name = src.split(/[/\\]/).pop() || src;
    const base = src.replace(/\.[^/.]+$/, '');
    const ext = req.format === 'jpeg' ? 'jpg' : req.format;
    const convertedSize = Math.round(280_000 * (req.quality / 100));
    return {
      sourcePath: src,
      outputPath: `${base}_converted.${ext}`,
      name,
      originalSize: 420_000,
      convertedSize,
      success: true,
    };
  });
}

export async function readBinaryFile(filePath: string): Promise<Uint8Array | null> {
  if (isElectronEnv() && window.electronAPI?.readBinaryFile) {
    return window.electronAPI.readBinaryFile(filePath);
  }
  return null;
}

export async function saveBinaryFile(
  defaultName: string,
  bytes: Uint8Array,
  referencePath?: string
): Promise<{ success: boolean; outputPath?: string; error?: string }> {
  if (isElectronEnv() && window.electronAPI?.saveBinaryFile) {
    return window.electronAPI.saveBinaryFile(defaultName, bytes, referencePath);
  }

  // Browser download fallback
  try {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy.buffer], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = defaultName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return { success: true, outputPath: defaultName };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to save file' };
  }
}

const CURATED_FMHY_SEED: FmhyEntry[] = [
  // Streaming / Movies / TV
  {
    id: 'seed-cineby',
    title: 'Cineby',
    url: 'https://www.cineby.app/',
    category: 'Streaming Sites • Stream Aggregators',
    section: 'Streaming Sites',
    subcategory: 'Stream Aggregators',
    description: 'Movies / TV / Anime / 4K / Auto-Next',
    starred: true,
    buzzwords: ['stream', 'movie'],
  },
  {
    id: 'seed-rivestream',
    title: 'Rive',
    url: 'https://www.rivestream.app/',
    category: 'Streaming Sites • Stream Aggregators',
    section: 'Streaming Sites',
    subcategory: 'Stream Aggregators',
    description: 'Movies / TV / Anime / Auto-Next / 4K',
    starred: true,
    buzzwords: ['stream', 'movie'],
  },
  {
    id: 'seed-movy',
    title: 'Movy',
    url: 'https://www.movy.sx/',
    category: 'Streaming Sites • Stream Aggregators',
    section: 'Streaming Sites',
    subcategory: 'Stream Aggregators',
    description: 'Movies / TV / Anime / 4K / Auto-Next',
    starred: true,
    buzzwords: ['stream', 'movie'],
  },
  {
    id: 'seed-stremio',
    title: 'Stremio',
    url: 'https://www.stremio.com/',
    category: 'Torrent Apps • Stremio Tools',
    section: 'Torrent Apps',
    subcategory: 'Stremio Tools',
    description: 'Media Center for Movies, Series & Live TV via Add-ons',
    starred: true,
    buzzwords: ['stream', 'movie'],
  },
  // Anime
  {
    id: 'seed-miruro',
    title: 'Miruro',
    url: 'https://www.miruro.tv/',
    category: 'Specialty Streaming • Anime Streaming',
    section: 'Specialty Streaming',
    subcategory: 'Anime Streaming',
    description: 'HD Anime Streaming / Sub / Dub / AniList Sync / Auto-Skip',
    starred: true,
    buzzwords: ['anime', 'stream'],
  },
  {
    id: 'seed-hianime',
    title: 'HiAnime',
    url: 'https://hianime.to/',
    category: 'Specialty Streaming • Anime Streaming',
    section: 'Specialty Streaming',
    subcategory: 'Anime Streaming',
    description: 'Sub / Dub / Auto-Next / Watch2Gether',
    starred: true,
    buzzwords: ['anime', 'stream'],
  },
  {
    id: 'seed-mangadex',
    title: 'MangaDex',
    url: 'https://mangadex.org/',
    category: 'Visual Media • Manga',
    section: 'Visual Media',
    subcategory: 'Manga',
    description: 'Ad-Free Community Manga & Manhwa Reader',
    starred: true,
    buzzwords: ['anime', 'books'],
  },
  // Gaming
  {
    id: 'seed-steamrip',
    title: 'SteamRIP',
    url: 'https://steamrip.com/',
    category: 'Download Games • Pre-Installed',
    section: 'Download Games',
    subcategory: 'Pre-Installed',
    description: 'Download / Pre-Installed PC Games',
    starred: true,
    buzzwords: ['game', 'download'],
  },
  {
    id: 'seed-fitgirl',
    title: 'FitGirl Repacks',
    url: 'https://fitgirl-repacks.site/',
    category: 'Download Games • Game Repacks',
    section: 'Download Games',
    subcategory: 'Game Repacks',
    description: 'Compressed PC Game Repacks / DDL & Torrent Mirrors',
    starred: true,
    buzzwords: ['game', 'download'],
  },
  {
    id: 'seed-gog-games',
    title: 'GOG Revived',
    url: 'https://gog-rev.com/',
    category: 'Download Games • DRM-Free',
    section: 'Download Games',
    subcategory: 'DRM-Free',
    description: 'Download / Torrent / GOG DRM-Free Games',
    starred: true,
    buzzwords: ['game', 'download'],
  },
  {
    id: 'seed-myrient',
    title: 'Myrient',
    url: 'https://myrient.erista.me/',
    category: 'Emulation / ROMs • ROM Sites',
    section: 'Emulation / ROMs',
    subcategory: 'ROM Sites',
    description: 'Video Game Preservation Archive for ROMs & ISOs',
    starred: true,
    buzzwords: ['game', 'download'],
  },
  // Downloading / Software
  {
    id: 'seed-jdownloader',
    title: 'JDownloader 2',
    url: 'https://jdownloader.org/jdownloader2',
    category: 'Download Sites • Download Managers',
    section: 'Download Sites',
    subcategory: 'Download Managers',
    description: 'Multi-Host Direct Download & Archive Manager',
    starred: true,
    buzzwords: ['download'],
  },
  {
    id: 'seed-qbittorrent',
    title: 'qBittorrent',
    url: 'https://www.qbittorrent.org/',
    category: 'Torrent Clients • qBittorrent Tools',
    section: 'Torrent Clients',
    subcategory: 'qBittorrent Tools',
    description: 'Open-Source Ad-Free BitTorrent Client with Search Plugins',
    starred: true,
    buzzwords: ['download'],
  },
  {
    id: 'seed-cobalt',
    title: 'cobalt.tools',
    url: 'https://cobalt.tools/',
    category: 'Video Download • Web Downloaders',
    section: 'Video Download',
    subcategory: 'Web Downloaders',
    description: 'Ad-Free Video & Audio Downloader for YouTube, TikTok, X, SoundCloud',
    starred: true,
    buzzwords: ['download'],
  },
  // Music / Audio
  {
    id: 'seed-spotube',
    title: 'Spotube',
    url: 'https://spotube.krtirtho.dev/',
    category: 'Audio Streaming • Streaming Apps',
    section: 'Audio Streaming',
    subcategory: 'Streaming Apps',
    description: 'Open-Source Cross-Platform Spotify Client',
    starred: true,
    buzzwords: ['music'],
  },
  {
    id: 'seed-lucida',
    title: 'Lucida',
    url: 'https://lucida.to/',
    category: 'Audio Ripping • Audio Ripping Sites',
    section: 'Audio Ripping',
    subcategory: 'Audio Ripping Sites',
    description: 'Lossless FLAC / MP3 Music Ripper & Downloader',
    starred: true,
    buzzwords: ['music', 'download'],
  },
  // AI / Chatbots / Tools
  {
    id: 'seed-duckai',
    title: 'Duck.ai',
    url: 'https://duck.ai/',
    category: 'AI Chatbots • Multiple Model Sites',
    section: 'AI Chatbots',
    subcategory: 'Multiple Model Sites',
    description: 'Anonymous Access to GPT-4o mini, Claude, Llama & Mistral',
    starred: true,
    buzzwords: ['ai'],
  },
  {
    id: 'seed-huggingface',
    title: 'HuggingChat / Spaces',
    url: 'https://huggingface.co/spaces',
    category: 'AI Tools • Open Models',
    section: 'AI Tools',
    subcategory: 'Open Models',
    description: 'Community AI Apps for Image Generation, Audio, Coding & LLMs',
    starred: true,
    buzzwords: ['ai'],
  },
  // Books / Educational
  {
    id: 'seed-annas-archive',
    title: "Anna's Archive",
    url: 'https://annas-archive.org/',
    category: 'Ebooks • PDF Search',
    section: 'Ebooks',
    subcategory: 'PDF Search',
    description: 'Open-Source Search Engine for Books, Papers, Comics & Magazines',
    starred: true,
    buzzwords: ['books'],
  },
  {
    id: 'seed-libgen',
    title: 'Library Genesis',
    url: 'https://libgen.is/',
    category: 'Educational Books • Shadow Libraries',
    section: 'Educational Books',
    subcategory: 'Shadow Libraries',
    description: 'Search Engine for Scientific Articles, Textbooks & Non-Fiction',
    starred: true,
    buzzwords: ['books'],
  },
  // Privacy / Tools
  {
    id: 'seed-ublock',
    title: 'uBlock Origin',
    url: 'https://ublockorigin.com/',
    category: 'Adblocking • Browser Extensions',
    section: 'Adblocking',
    subcategory: 'Browser Extensions',
    description: 'Wide-Spectrum Content & Popup Blocker',
    starred: true,
    buzzwords: ['privacy'],
  },
  {
    id: 'seed-pairdrop',
    title: 'PairDrop',
    url: 'https://pairdrop.net/',
    category: 'File Transfer • P2P Sharing',
    section: 'File Transfer',
    subcategory: 'P2P Sharing',
    description: 'Local Network & Cross-Device File Sharing in Browser',
    starred: true,
    buzzwords: ['tools'],
  },
];

let rendererFmhyCache: FmhyEntry[] | null = null;

export async function fetchFmhyCatalog(forceRefresh = false): Promise<{
  entries: FmhyEntry[];
  source: 'live' | 'seed';
}> {
  if (!forceRefresh && rendererFmhyCache && rendererFmhyCache.length > CURATED_FMHY_SEED.length) {
    return { entries: rendererFmhyCache, source: 'live' };
  }

  // 1. Electron main process fetch
  if (isElectronEnv() && window.electronAPI?.fetchFmhyEntries) {
    try {
      const entries = await window.electronAPI.fetchFmhyEntries(forceRefresh);
      if (entries && entries.length > 0) {
        const seen = new Set(CURATED_FMHY_SEED.map((e) => e.url.toLowerCase()));
        const merged = [
          ...CURATED_FMHY_SEED,
          ...entries.filter((e: FmhyEntry) => !seen.has(e.url.toLowerCase())),
        ];
        rendererFmhyCache = merged;
        return { entries: merged, source: 'live' };
      }
    } catch {
      // Fall through
    }
  }

  // 2. Direct browser fetch fallback
  try {
    const resp = await fetch('https://api.fmhy.net/single-page');
    if (resp.ok) {
      const markdown = await resp.text();
      const parsed = parseFmhySinglePageBrowser(markdown);
      if (parsed.length > 0) {
        const seen = new Set(CURATED_FMHY_SEED.map((e) => e.url.toLowerCase()));
        const merged = [
          ...CURATED_FMHY_SEED,
          ...parsed.filter((e) => !seen.has(e.url.toLowerCase())),
        ];
        rendererFmhyCache = merged;
        return { entries: merged, source: 'live' };
      }
    }
  } catch {
    // Use seed fallback
  }

  return { entries: CURATED_FMHY_SEED, source: 'seed' };
}

function cleanFmhyBrowserText(raw: string): string {
  return raw
    .replace(/[\u200B-\u200D\uFEFF\u2060]/g, '')
    .replace(/^#+\s*/, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[►▷•*`_~]/g, '')
    .trim();
}

function classifyFmhyBrowserSection(section: string, subcategory: string): string[] {
  const s = section.toLowerCase();
  const u = subcategory.toLowerCase();
  const both = `${s} ${u}`;

  if (
    /arabic|bangla|bulgarian|chinese|czech|filipino|finnish|french|german|greek|hebrew|hungarian|indian|indonesian|italian|japanese|korean|persian|polish|portuguese|romanian|russian|slovak|spanish|swedish|thai|turkish|ukrainian|uzbek|vietnamese|other languages/.test(
      s
    )
  ) {
    return [];
  }

  const tags = new Set<string>();

  if (/anime|manga/.test(both)) {
    tags.add('anime');
    if (/stream/.test(both)) tags.add('stream');
    if (/download|torrent/.test(both)) tags.add('download');
    if (/manga|read/.test(both)) tags.add('books');
    return Array.from(tags);
  }

  if (
    s === 'streaming sites' ||
    s === 'streaming apps' ||
    s === 'live tv / sports' ||
    s === 'smart tv' ||
    (s === 'specialty streaming' && /tv|drama|cartoon|classic|film|archive/.test(u)) ||
    (s === 'torrent apps' && /stremio/.test(u))
  ) {
    tags.add('stream');
    tags.add('movie');
    return Array.from(tags);
  }

  if (
    /download games|emulation \/ roms|browser games|steam \/ epic|gaming tools|multiplayer tools|game specific|genre specific|homebrew|puzzle games|tabletop games/.test(
      s
    )
  ) {
    tags.add('game');
    if (/download games|repack|rom/.test(both)) tags.add('download');
    return Array.from(tags);
  }

  if (
    /audio streaming|audio ripping|radio streaming|spotify tools|audio torrenting|royalty free music|media soundtracks|audio tools|audio editing/.test(
      s
    ) ||
    (s === 'specialty streaming' && /concert|dj|podcast|ambient/.test(u))
  ) {
    tags.add('music');
    if (/ripping|download|torrent/.test(both)) tags.add('download');
    return Array.from(tags);
  }

  if (
    /ai chatbots|ai coding|video generation|image generation|audio generation|ai agents|ai tools|ai indexes|ai benchmarks/.test(
      s
    )
  ) {
    tags.add('ai');
    return Array.from(tags);
  }

  if (
    /ebooks|audiobooks|visual media|educational books|documents \/ articles|book tracking|courses|learning sites|science \/ math|documentaries/.test(
      s
    )
  ) {
    tags.add('books');
    return Array.from(tags);
  }

  if (
    /download sites|download directories|software sites|torrent sites|torrent clients|debrid|usenet|file hosts|video download|windows isos/.test(
      s
    )
  ) {
    tags.add('download');
    return Array.from(tags);
  }

  if (/adblocking|antivirus|privacy \/ security|web privacy|vpn|proxy/.test(s)) {
    tags.add('privacy');
    return Array.from(tags);
  }

  if (
    /file tools|pdf tools|file transfer|image editing|image creation|image tools|video tools|video players|video editing|system tools|hardware tools|text tools|developer tools|ides|web dev/.test(
      s
    )
  ) {
    tags.add('tools');
    return Array.from(tags);
  }

  return [];
}

const SKIP_BROWSER_TITLES = new Set([
  '2',
  '3',
  '4',
  '5',
  '6',
  'discord',
  'telegram',
  'subreddit',
  'matrix',
  'status',
  'github',
  'gitlab',
  'invite',
  'guide',
  'faq',
  'wiki',
  'note',
  'adblocker',
  'ublock origin',
  'bypass',
  'translator',
  'use translator',
  'source',
  'mirrors',
  'mirror',
  'cli',
  'gui',
  'extension',
  'userscript',
]);

function parseFmhySinglePageBrowser(markdown: string): FmhyEntry[] {
  const lines = markdown.split(/\r?\n/);
  const entries: FmhyEntry[] = [];
  const seenUrls = new Set<string>();
  let h1 = '';
  let h2 = '';

  const linkRegex = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    if (/^#\s+/.test(line)) {
      h1 = cleanFmhyBrowserText(line);
      h2 = '';
      continue;
    }
    if (/^#{2,3}\s+/.test(line)) {
      h2 = cleanFmhyBrowserText(line);
      continue;
    }

    if (!line.startsWith('*') && !line.startsWith('-')) continue;
    if (/^\*\s+\*\*Note\*\*/i.test(line)) continue;

    const buzzwords = classifyFmhyBrowserSection(h1, h2);
    if (buzzwords.length === 0) continue;

    const starred = line.includes('⭐') || line.includes('🌟');
    const dashSplit = line.split(/\s+-\s+/);
    const leftPart = dashSplit[0] || line;
    const rightPart = dashSplit.slice(1).join(' - ');

    const cleanDesc = rightPart
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/\s*\/\s*(Discord|Telegram|Subreddit|Matrix|Status|GitHub|Invite|Fluxer)[^/]*/gi, '')
      .replace(/[\u200B-\u200D\uFEFF\u2060*_`~]/g, '')
      .trim()
      .slice(0, 120);

    const categoryLabel = h2 ? `${h1} • ${h2}` : h1;
    linkRegex.lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = linkRegex.exec(leftPart)) !== null) {
      const title = cleanFmhyBrowserText(match[1]);
      const url = match[2].trim();
      if (!title || title.length < 2) continue;
      if (SKIP_BROWSER_TITLES.has(title.toLowerCase()) || /^\d+$/.test(title)) continue;
      if (
        url.includes('reddit.com/r/FREEMEDIAHECKYEAH') ||
        url.includes('fmhy.net') ||
        url.includes('discord.gg') ||
        url.includes('discord.com/invite') ||
        url.includes('t.me/')
      ) {
        continue;
      }
      if (seenUrls.has(url)) continue;
      seenUrls.add(url);

      entries.push({
        id: `fmhy-b-${entries.length}`,
        title,
        url,
        category: categoryLabel,
        section: h1,
        subcategory: h2 || h1,
        description: cleanDesc || categoryLabel,
        starred,
        buzzwords,
      });
    }
  }

  return entries;
}

// ============================================================================
// Google & Microsoft Mail Auth & Multi-Account Primary / Focused Mail Service
// ============================================================================
export async function connectGmailAccount(
  existingPartition?: string,
  provider: MailProvider = 'google'
): Promise<GmailAccountSession | null> {
  if (isElectronEnv() && window.electronAPI?.gmailConnectAccount) {
    return window.electronAPI.gmailConnectAccount(existingPartition, provider);
  }
  return null;
}

export async function fetchGmailPrimaryMails(account: {
  partition: string;
  provider?: MailProvider;
  accessToken?: string;
  refreshToken?: string;
  email?: string;
  name?: string;
}): Promise<GmailAccountSession | null> {
  if (isElectronEnv() && window.electronAPI?.gmailFetchPrimary) {
    return window.electronAPI.gmailFetchPrimary(account);
  }

  // Browser fallback when an OAuth 2.0 access token is provided
  if (account.accessToken && account.accessToken.trim().length > 15) {
    const token = account.accessToken.trim();
    const provider = account.provider || 'google';

    if (provider === 'microsoft') {
      try {
        const meRes = await fetch('https://graph.microsoft.com/v1.0/me', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const meData = meRes.ok ? await meRes.json() : {};
        const email: string =
          meData.mail || meData.userPrincipalName || account.email || 'user@outlook.com';
        const msgRes = await fetch(
          'https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages?$top=15&$select=id,subject,bodyPreview,from,receivedDateTime,isRead,webLink',
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (msgRes.ok) {
          const msgData = await msgRes.json();
          const rawItems: any[] = msgData.value || [];
          const messages: GmailMessageItem[] = rawItems.map((m) => ({
            id: m.id,
            title: m.subject || '(No subject)',
            summary: m.bodyPreview || '',
            senderName: m.from?.emailAddress?.name || m.from?.emailAddress?.address || 'Unknown',
            senderEmail: m.from?.emailAddress?.address || '',
            issuedAt: m.receivedDateTime || new Date().toISOString(),
            link: m.webLink || 'https://outlook.live.com/mail/0/inbox',
            unread: !m.isRead,
          }));
          return {
            id: account.partition,
            provider: 'microsoft',
            email,
            name: meData.displayName || account.name || email.split('@')[0],
            partition: account.partition,
            accessToken: token,
            unreadCount: messages.filter((m) => m.unread).length,
            lastSynced: Date.now(),
            messages,
          };
        }
      } catch {
        // ignore
      }
      return null;
    }

    try {
      const profileRes = await fetch(
        'https://gmail.googleapis.com/gmail/v1/users/me/profile',
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (profileRes.ok) {
        const profile = await profileRes.json();
        const email: string = profile.emailAddress || account.email || 'user@gmail.com';
        const listRes = await fetch(
          'https://gmail.googleapis.com/gmail/v1/users/me/messages?q=category:primary&maxResults=10',
          { headers: { Authorization: `Bearer ${token}` } }
        );
        const listData = listRes.ok ? await listRes.json() : {};
        const rawList: Array<{ id: string }> = listData.messages || [];

        const messages: GmailMessageItem[] = [];
        for (const item of rawList.slice(0, 8)) {
          const msgRes = await fetch(
            `https://gmail.googleapis.com/gmail/v1/users/me/messages/${item.id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          if (!msgRes.ok) continue;
          const msg = await msgRes.json();
          const headers: Array<{ name: string; value: string }> = msg.payload?.headers || [];
          const getHeader = (n: string) =>
            headers.find((h) => h.name.toLowerCase() === n.toLowerCase())?.value || '';

          const fromRaw = getHeader('From');
          const emailMatch = fromRaw.match(/<([^>]+)>/);
          const senderEmail = emailMatch ? emailMatch[1] : fromRaw;
          const senderName =
            fromRaw.replace(/<[^>]+>/g, '').replace(/"/g, '').trim() || senderEmail;

          messages.push({
            id: msg.id,
            title: getHeader('Subject') || '(No subject)',
            summary: msg.snippet || '',
            senderName,
            senderEmail,
            issuedAt: getHeader('Date') || new Date().toISOString(),
            link: `https://mail.google.com/mail/u/${encodeURIComponent(email)}/#inbox/${msg.id}`,
            unread: Array.isArray(msg.labelIds) && msg.labelIds.includes('UNREAD'),
          });
        }

        return {
          id: account.partition,
          provider: 'google',
          email,
          name: account.name || email.split('@')[0],
          partition: account.partition,
          accessToken: token,
          unreadCount: messages.filter((m) => m.unread).length,
          lastSynced: Date.now(),
          messages,
        };
      }
    } catch {
      // ignore
    }
  }

  return null;
}

export async function disconnectGmailAccount(partition: string): Promise<boolean> {
  if (isElectronEnv() && window.electronAPI?.gmailDisconnectAccount) {
    return window.electronAPI.gmailDisconnectAccount(partition);
  }
  return true;
}

// ============================================================================
// Google Drive & Microsoft OneDrive Multi-Account Service
// ============================================================================
function classifyDriveMimeType(mimeType: string, name: string): CloudFileKind {
  const m = (mimeType || '').toLowerCase();
  const n = (name || '').toLowerCase();
  if (m.includes('folder') || m.includes('directory')) return 'folder';
  if (
    m.includes('spreadsheet') ||
    m.includes('excel') ||
    m.includes('csv') ||
    /\.(xlsx|xls|csv|ods)$/.test(n)
  ) {
    return 'spreadsheet';
  }
  if (
    m.includes('presentation') ||
    m.includes('powerpoint') ||
    /\.(pptx|ppt|key|odp)$/.test(n)
  ) {
    return 'presentation';
  }
  if (m.includes('pdf') || n.endsWith('.pdf')) return 'pdf';
  if (
    m.includes('document') ||
    m.includes('word') ||
    m.includes('text/') ||
    /\.(docx|doc|txt|md|rtf|odt)$/.test(n)
  ) {
    return 'document';
  }
  if (m.startsWith('image/') || /\.(png|jpg|jpeg|webp|gif|svg|avif)$/.test(n)) return 'image';
  if (m.startsWith('video/') || /\.(mp4|mkv|mov|webm|avi)$/.test(n)) return 'video';
  if (m.includes('zip') || m.includes('rar') || m.includes('tar') || /\.(zip|rar|7z|tar|gz)$/.test(n)) {
    return 'archive';
  }
  return 'file';
}

export async function connectCloudDriveAccount(
  provider: CloudDriveProvider,
  existingPartition?: string
): Promise<CloudDriveAccountSession | null> {
  if (isElectronEnv() && window.electronAPI?.driveConnectAccount) {
    return window.electronAPI.driveConnectAccount(provider, existingPartition);
  }
  return null;
}

async function fetchAllCloudDriveItems(
  provider: CloudDriveProvider,
  token: string,
  query?: string
): Promise<any[]> {
  const items: any[] = [];
  if (provider === 'gdrive') {
    let pageToken: string | undefined;
    do {
      const driveQuery = query?.trim()
        ? `trashed=false and name contains '${query.trim().replace(/'/g, "\\'")}'`
        : 'trashed=false';
      const params = new URLSearchParams({
        pageSize: '1000',
        orderBy: 'modifiedTime desc',
        q: driveQuery,
        fields: 'nextPageToken,files(id,name,mimeType,size,modifiedTime,webViewLink,shared,owners)',
      });
      if (pageToken) params.set('pageToken', pageToken);
      const response = await fetch(`https://www.googleapis.com/drive/v3/files?${params}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error(`Google Drive sync failed (${response.status}).`);
      const data = await response.json();
      items.push(...(data.files || []));
      pageToken = data.nextPageToken;
    } while (pageToken);
    return items;
  }

  let nextLink: string | undefined = query?.trim()
    ? `https://graph.microsoft.com/v1.0/me/drive/root/search(q='${encodeURIComponent(query.trim())}')?$top=200`
    : 'https://graph.microsoft.com/v1.0/me/drive/root/delta?$top=200';
  while (nextLink) {
    const response: Response = await fetch(nextLink, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) throw new Error(`OneDrive sync failed (${response.status}).`);
    const data: Record<string, any> = await response.json();
    items.push(...(data.value || []).filter((item: any) => !item.deleted));
    const nextPage = data['@odata.nextLink'];
    nextLink = typeof nextPage === 'string' ? nextPage : undefined;
  }
  return items;
}

export async function fetchCloudDriveFiles(account: {
  partition: string;
  provider: CloudDriveProvider;
  accessToken?: string;
  refreshToken?: string;
  email?: string;
  name?: string;
  query?: string;
}): Promise<CloudDriveAccountSession | null> {
  if (isElectronEnv() && window.electronAPI?.driveFetchFiles) {
    return window.electronAPI.driveFetchFiles(account);
  }

  // Browser fallback when an OAuth 2.0 access token is provided
  if (account.accessToken && account.accessToken.trim().length > 15) {
    const token = account.accessToken.trim();
    if (account.provider === 'gdrive') {
      try {
        const q = account.query?.trim()
          ? `trashed=false and name contains '${account.query.trim().replace(/'/g, "\\'")}'`
          : 'trashed=false';
        const rawFiles = await fetchAllCloudDriveItems('gdrive', token, account.query);
        const ownerEmail =
          rawFiles[0]?.owners?.[0]?.emailAddress || account.email || 'user@gmail.com';
        return {
          id: account.partition,
          provider: 'gdrive',
          email: ownerEmail,
          name: account.name || ownerEmail.split('@')[0],
          partition: account.partition,
          accessToken: token,
          lastSynced: Date.now(),
          files: rawFiles.map((file) => ({
            id: file.id,
            name: file.name || 'Untitled',
            mimeType: file.mimeType || '',
            kind: classifyDriveMimeType(file.mimeType || '', file.name || ''),
            size: file.size ? Number(file.size) : undefined,
            modifiedTime: file.modifiedTime || new Date().toISOString(),
            webViewLink:
              file.webViewLink ||
              (String(file.mimeType).includes('folder')
                ? `https://drive.google.com/drive/folders/${file.id}`
                : `https://drive.google.com/file/d/${file.id}/view`),
            accountId: account.partition,
            accountEmail: ownerEmail,
            provider: 'gdrive' as const,
            shared: Boolean(file.shared),
          })),
        };
        const res = await fetch(
          `https://www.googleapis.com/drive/v3/files?pageSize=40&orderBy=modifiedTime desc&q=${encodeURIComponent(q)}&fields=files(id,name,mimeType,size,modifiedTime,webViewLink,shared,owners)`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (res.ok) {
          const data = await res.json();
          const rawFiles: any[] = data.files || [];
          const ownerEmail =
            rawFiles[0]?.owners?.[0]?.emailAddress || account.email || 'user@gmail.com';
          const files: CloudDriveFileItem[] = rawFiles.map((f) => ({
            id: f.id,
            name: f.name || 'Untitled',
            mimeType: f.mimeType || '',
            kind: classifyDriveMimeType(f.mimeType || '', f.name || ''),
            size: f.size ? Number(f.size) : undefined,
            modifiedTime: f.modifiedTime || new Date().toISOString(),
            webViewLink:
              f.webViewLink ||
              (String(f.mimeType).includes('folder')
                ? `https://drive.google.com/drive/folders/${f.id}`
                : `https://drive.google.com/file/d/${f.id}/view`),
            accountId: account.partition,
            accountEmail: ownerEmail,
            provider: 'gdrive',
            shared: Boolean(f.shared),
          }));
          return {
            id: account.partition,
            provider: 'gdrive',
            email: ownerEmail,
            name: account.name || ownerEmail.split('@')[0],
            partition: account.partition,
            accessToken: token,
            lastSynced: Date.now(),
            files,
          };
        }
      } catch {
        // ignore
      }
    } else {
      try {
        const rawFiles = await fetchAllCloudDriveItems('onedrive', token, account.query);
        const email = account.email || 'user@outlook.com';
        return {
          id: account.partition,
          provider: 'onedrive',
          email,
          name: account.name || email.split('@')[0],
          partition: account.partition,
          accessToken: token,
          lastSynced: Date.now(),
          files: rawFiles.map((file) => {
            const mimeType = file.file?.mimeType || (file.folder ? 'application/vnd.ms-folder' : '');
            return {
              id: file.id,
              name: file.name || 'Untitled',
              mimeType,
              kind: classifyDriveMimeType(mimeType, file.name || ''),
              size: typeof file.size === 'number' ? file.size : undefined,
              modifiedTime: file.lastModifiedDateTime || new Date().toISOString(),
              webViewLink: file.webUrl || 'https://onedrive.live.com/',
              accountId: account.partition,
              accountEmail: email,
              provider: 'onedrive' as const,
              shared: Boolean(file.shared),
            };
          }),
        };
        const endpoint = account.query?.trim()
          ? `https://graph.microsoft.com/v1.0/me/drive/root/search(q='${encodeURIComponent(account.query?.trim() || '')}')?$top=40`
          : 'https://graph.microsoft.com/v1.0/me/drive/recent?$top=40';
        const res = await fetch(endpoint, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          const rawFiles: any[] = data.value || [];
          const email = account.email || 'user@outlook.com';
          const files: CloudDriveFileItem[] = rawFiles.map((f) => {
            const mime = f.file?.mimeType || (f.folder ? 'application/vnd.ms-folder' : '');
            return {
              id: f.id,
              name: f.name || 'Untitled',
              mimeType: mime,
              kind: classifyDriveMimeType(mime, f.name || ''),
              size: typeof f.size === 'number' ? f.size : undefined,
              modifiedTime: f.lastModifiedDateTime || new Date().toISOString(),
              webViewLink: f.webUrl || 'https://onedrive.live.com/',
              accountId: account.partition,
              accountEmail: email,
              provider: 'onedrive',
              shared: Boolean(f.shared),
            };
          });
          return {
            id: account.partition,
            provider: 'onedrive',
            email,
            name: account.name || email.split('@')[0],
            partition: account.partition,
            accessToken: token,
            lastSynced: Date.now(),
            files,
          };
        }
      } catch {
        // ignore
      }
    }
  }

  return null;
}

export async function disconnectCloudDriveAccount(partition: string): Promise<boolean> {
  if (isElectronEnv() && window.electronAPI?.driveDisconnectAccount) {
    return window.electronAPI.driveDisconnectAccount(partition);
  }
  return true;
}

// ============================================================================
// Dual-Provider URL Screenshot Service (ScreenshotScout <-> ScreenshotBase)
// ============================================================================
export const DEFAULT_SCREENSHOT_ENV = {
  scoutAccessKey:
    (import.meta as any).env?.VITE_SCREENSHOTSCOUT_ACCESS_KEY ||
    '1bae3786d598bf13b48c3590159e1746',
  scoutSecretKey:
    (import.meta as any).env?.VITE_SCREENSHOTSCOUT_SECRET_KEY ||
    'eb3e9e7504ac7a5298a1a8fe0e4a4daccd3c2a0035aa3c835084932e5af68c58',
  baseApiKey:
    (import.meta as any).env?.VITE_SCREENSHOTBASE_API_KEY ||
    'scr_live_hXFKw7PtcwCWQm5eilOI1FIFNZzSkS8CcorjBFF4',
};

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export async function captureWebsiteScreenshot(
  req: ScreenshotCaptureRequest
): Promise<ScreenshotCaptureResult> {
  if (isElectronEnv() && window.electronAPI?.captureUrlScreenshot) {
    return window.electronAPI.captureUrlScreenshot(req);
  }

  // Browser fallback with automatic ScreenshotScout <-> ScreenshotBase failover
  const rawUrl = (req.url || '').trim();
  if (!rawUrl) return { success: false, error: 'Enter a valid URL' };
  const targetUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
  const fullPage = Boolean(req.fullPage);
  const mode = req.provider || 'auto';

  const scoutAccess = (req.scoutAccessKey || DEFAULT_SCREENSHOT_ENV.scoutAccessKey).trim();
  const baseKey = (req.baseApiKey || DEFAULT_SCREENSHOT_ENV.baseApiKey).trim();

  const tryScoutBrowser = async (): Promise<string | null> => {
    try {
      const params = new URLSearchParams({
        access_key: scoutAccess,
        url: targetUrl,
        full_page: fullPage ? 'true' : 'false',
      });
      const resp = await fetch(`https://api.screenshotscout.com/v1/capture?${params.toString()}`);
      if (!resp.ok) return null;
      const blob = await resp.blob();
      if (!blob.type.startsWith('image/')) return null;
      return blobToDataUrl(blob);
    } catch {
      return null;
    }
  };

  const tryBaseBrowser = async (): Promise<string | null> => {
    try {
      const params = new URLSearchParams({
        apikey: baseKey,
        url: targetUrl,
        format: 'png',
        full_page: fullPage ? '1' : '0',
      });
      const resp = await fetch(`https://api.screenshotbase.com/v1/take?${params.toString()}`);
      if (!resp.ok) return null;
      const blob = await resp.blob();
      if (!blob.type.startsWith('image/')) return null;
      return blobToDataUrl(blob);
    } catch {
      return null;
    }
  };

  if (mode === 'base') {
    const baseImg = await tryBaseBrowser();
    if (baseImg) {
      return {
        success: true,
        dataUrl: baseImg,
        usedProvider: 'screenshotbase',
        failoverTriggered: false,
      };
    }
    const scoutImg = await tryScoutBrowser();
    if (scoutImg) {
      return {
        success: true,
        dataUrl: scoutImg,
        usedProvider: 'screenshotscout',
        failoverTriggered: true,
      };
    }
    return { success: false, error: 'Both screenshot APIs reached limit or failed' };
  }

  const scoutImg = await tryScoutBrowser();
  if (scoutImg) {
    return {
      success: true,
      dataUrl: scoutImg,
      usedProvider: 'screenshotscout',
      failoverTriggered: false,
    };
  }

  const baseImg = await tryBaseBrowser();
  if (baseImg) {
    return {
      success: true,
      dataUrl: baseImg,
      usedProvider: 'screenshotbase',
      failoverTriggered: true,
    };
  }

  return { success: false, error: 'Both screenshot APIs reached limit or failed' };
}

export async function captureDesktopScreen(): Promise<{
  success: boolean;
  dataUrl?: string;
  error?: string;
}> {
  if (isElectronEnv() && window.electronAPI?.captureDesktopScreen) {
    return window.electronAPI.captureDesktopScreen();
  }

  // Browser DisplayMedia fallback
  if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getDisplayMedia) {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { displaySurface: 'monitor' } as any,
        audio: false,
      });
      const video = document.createElement('video');
      video.srcObject = stream;
      await video.play();
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || 1280;
      canvas.height = video.videoHeight || 720;
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(video, 0, 0, canvas.width, canvas.height);
      stream.getTracks().forEach((t) => t.stop());
      return { success: true, dataUrl: canvas.toDataURL('image/png') };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Screen capture canceled' };
    }
  }

  return { success: false, error: 'Screen capture not supported in this browser' };
}

export async function listDesktopCaptureSources(): Promise<DesktopCaptureSource[]> {
  if (isElectronEnv() && window.electronAPI?.listDesktopCaptureSources) {
    return window.electronAPI.listDesktopCaptureSources();
  }
  return [];
}

// ============================================================================
// Clipboard History Service (250 items max, Auto-Detect, Smart Duplicate Handle)
// ============================================================================
const FALLBACK_CLIPBOARD_KEY = 'quickapps_clipboard_history_v1';
const MAX_CLIPBOARD_ENTRIES = 250;

function classifyFallbackText(raw: string): {
  kind: ClipboardItemKind;
  domain?: string;
  language?: string;
  colorHex?: string;
} {
  const trimmed = raw.trim();
  if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(trimmed)) {
    return { kind: 'color', colorHex: trimmed };
  }
  if (!trimmed.includes('\n') && !trimmed.includes(' ') && /^https?:\/\/[^\s]+$/i.test(trimmed)) {
    try {
      const u = new URL(trimmed);
      return { kind: 'link', domain: u.hostname.replace(/^www\./i, '') };
    } catch {
      // ignore
    }
  }
  if (/^\s*(import|export|const|let|function|class|def|SELECT)\b/m.test(trimmed)) {
    return { kind: 'code', language: 'Code' };
  }
  return { kind: 'text' };
}

function getLocalFallbackClipboard(): ClipboardEntry[] {
  try {
    const raw = localStorage.getItem(FALLBACK_CLIPBOARD_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.slice(0, MAX_CLIPBOARD_ENTRIES);
    }
  } catch {
    // ignore
  }
  return [];
}

function saveLocalFallbackClipboard(items: ClipboardEntry[]): ClipboardEntry[] {
  const capped = [...items];
  for (let i = capped.length - 1; i >= 0 && capped.length > MAX_CLIPBOARD_ENTRIES; i--) {
    if (!capped[i].pinned) capped.splice(i, 1);
  }
  const finalItems = capped.slice(0, MAX_CLIPBOARD_ENTRIES);
  try {
    localStorage.setItem(FALLBACK_CLIPBOARD_KEY, JSON.stringify(finalItems));
  } catch {
    // ignore
  }
  return finalItems;
}

export function addOrPromoteLocalClipboardText(rawText: string): ClipboardEntry[] {
  const trimmed = rawText.trim();
  if (!trimmed) return getLocalFallbackClipboard();
  const list = getLocalFallbackClipboard();
  const sig = `text:${trimmed}`;
  const now = Date.now();
  const existingIdx = list.findIndex((i) => i.signature === sig);
  const meta = classifyFallbackText(rawText);

  if (existingIdx !== -1) {
    const existing = list[existingIdx];
    const promoted: ClipboardEntry = {
      ...existing,
      text: rawText,
      preview: trimmed.slice(0, 360),
      copyCount: (existing.copyCount || 1) + 1,
      updatedAt: now,
    };
    list.splice(existingIdx, 1);
    list.unshift(promoted);
  } else {
    list.unshift({
      id: `clip-${now}-${Math.random().toString(36).slice(2, 6)}`,
      kind: meta.kind,
      text: rawText,
      preview: trimmed.slice(0, 360),
      domain: meta.domain,
      language: meta.language,
      colorHex: meta.colorHex,
      signature: sig,
      pinned: false,
      copyCount: 1,
      createdAt: now,
      updatedAt: now,
    });
  }
  return saveLocalFallbackClipboard(list);
}

export async function getClipboardItems(): Promise<ClipboardEntry[]> {
  if (isElectronEnv() && window.electronAPI?.clipboardList) {
    return window.electronAPI.clipboardList();
  }
  return getLocalFallbackClipboard();
}

export async function captureClipboardNow(): Promise<ClipboardEntry[]> {
  if (isElectronEnv() && window.electronAPI?.clipboardCaptureNow) {
    return window.electronAPI.clipboardCaptureNow();
  }
  // Browser / renderer fallback: try reading text from navigator.clipboard
  try {
    if (navigator.clipboard?.readText) {
      const txt = (await navigator.clipboard.readText()).trim();
      if (txt) {
        addOrPromoteLocalClipboardText(txt);
      }
    }
  } catch {
    // Ignore permission errors when window is unfocused
  }
  return getClipboardItems();
}

export async function copyClipboardItem(id: string): Promise<ClipboardCopyResult> {
  if (isElectronEnv() && window.electronAPI?.clipboardCopy) {
    return window.electronAPI.clipboardCopy(id);
  }
  const list = getLocalFallbackClipboard();
  const idx = list.findIndex((i) => i.id === id);
  if (idx !== -1) {
    const item = list[idx];
    try {
      if (item.text && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(item.text);
      }
    } catch (err: any) {
      return {
        success: false,
        message: err?.message || 'Failed to copy to clipboard',
        items: list,
      };
    }
    const updated: ClipboardEntry = {
      ...item,
      copyCount: (item.copyCount || 1) + 1,
      updatedAt: Date.now(),
    };
    list.splice(idx, 1);
    list.unshift(updated);
    const saved = saveLocalFallbackClipboard(list);
    return {
      success: true,
      items: saved,
    };
  }
  return {
    success: false,
    message: 'Item not found in history',
    items: list,
  };
}

export async function togglePinClipboardItem(id: string): Promise<ClipboardEntry[]> {
  if (isElectronEnv() && window.electronAPI?.clipboardTogglePin) {
    return window.electronAPI.clipboardTogglePin(id);
  }
  const list = getLocalFallbackClipboard().map((i) =>
    i.id === id ? { ...i, pinned: !i.pinned } : i
  );
  return saveLocalFallbackClipboard(list);
}

export async function deleteClipboardItem(id: string): Promise<ClipboardEntry[]> {
  if (isElectronEnv() && window.electronAPI?.clipboardDelete) {
    return window.electronAPI.clipboardDelete(id);
  }
  const list = getLocalFallbackClipboard().filter((i) => i.id !== id);
  return saveLocalFallbackClipboard(list);
}

export async function clearClipboardItems(keepPinned = true): Promise<ClipboardEntry[]> {
  if (isElectronEnv() && window.electronAPI?.clipboardClear) {
    return window.electronAPI.clipboardClear(keepPinned);
  }
  const list = keepPinned ? getLocalFallbackClipboard().filter((i) => i.pinned) : [];
  return saveLocalFallbackClipboard(list);
}

export function subscribeClipboardUpdates(
  callback: (items: ClipboardEntry[]) => void
): () => void {
  if (isElectronEnv() && window.electronAPI?.onClipboardUpdated) {
    return window.electronAPI.onClipboardUpdated(callback);
  }
  return () => {};
}

// ============================================================================
// ScreenOCR Service (Windows.Media.Ocr)
// ============================================================================
export async function extractScreenOcr(req: ScreenOcrRequest): Promise<ScreenOcrResult> {
  if (isElectronEnv() && window.electronAPI?.runScreenOcr) {
    return window.electronAPI.runScreenOcr(req);
  }
  return {
    success: false,
    error: 'Windows.Media.Ocr requires the quickapps Windows desktop runtime.',
  };
}

export async function runOcrPostAction(
  text: string,
  postAction: ScreenOcrPostAction
): Promise<{ success: boolean }> {
  // Always write raw string directly via renderer navigator.clipboard if available
  if (text && typeof text === 'string' && navigator?.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {}
  }
  if (isElectronEnv() && window.electronAPI?.executeOcrPostAction) {
    try {
      await window.electronAPI.executeOcrPostAction(text, postAction);
    } catch {}
    return { success: true };
  }
  return { success: true };
}

// ============================================================================
// Speedtest Service (Speedtest.net + Multi-stream throughput)
// ============================================================================
export async function runInternetSpeedtest(): Promise<SpeedtestResult> {
  if (isElectronEnv() && window.electronAPI?.runSpeedtest) {
    return window.electronAPI.runSpeedtest();
  }
  // Browser fallback measurement
  const t0 = performance.now();
  await fetch('https://speed.cloudflare.com/__down?bytes=100000', { cache: 'no-store' }).catch(
    () => {}
  );
  const pingMs = Math.max(4, Math.round((performance.now() - t0) * 10) / 10);
  return {
    success: true,
    pingMs,
    jitterMs: 2.1,
    downloadMbps: 94.6,
    uploadMbps: 42.8,
    isp: 'Connected Network',
    clientIp: '127.0.0.1',
    serverName: 'Speedtest.net Edge',
    serverLocation: 'Auto Server',
    serverSponsor: 'Ookla Speedtest.net',
    timestamp: Date.now(),
  };
}

export function subscribeSpeedtestProgress(
  callback: (progress: SpeedtestProgress) => void
): () => void {
  if (isElectronEnv() && window.electronAPI?.onSpeedtestProgress) {
    return window.electronAPI.onSpeedtestProgress(callback);
  }
  return () => {};
}

// ============================================================================
// QuickTerminal Service
// ============================================================================
export async function launchQuickTerminalWindow(
  initialCwd?: string
): Promise<{ success: boolean }> {
  if (isElectronEnv() && window.electronAPI?.openQuickTerminal) {
    return window.electronAPI.openQuickTerminal(initialCwd);
  }
  const u = new URL(window.location.href);
  u.searchParams.set('windowMode', 'quickterminal');
  window.open(u.toString(), '_blank', 'width=680,height=420');
  return { success: true };
}

export async function executeQuickTerminalCommand(
  req: QuickTerminalExecRequest
): Promise<QuickTerminalExecResult> {
  if (isElectronEnv() && window.electronAPI?.execQuickTerminal) {
    return window.electronAPI.execQuickTerminal(req);
  }
  return {
    success: true,
    stdout: `[Preview Shell] Executed: ${req.command}`,
    stderr: '',
    exitCode: 0,
    cwd: req.cwd || '~',
    durationMs: 12,
  };
}

export async function controlQuickTerminalWindow(
  action: 'close' | 'minimize' | 'maximize'
): Promise<void> {
  if (isElectronEnv() && window.electronAPI?.controlQuickTerminalWindow) {
    await window.electronAPI.controlQuickTerminalWindow(action);
    return;
  }
  if (action === 'close') {
    window.close();
  }
}

// ============================================================================
// Music Streaming Accounts (Spotify & YouTube Music)
// ============================================================================
export async function connectMusicStreamingAccount(
  provider: MusicProvider,
  partition?: string
): Promise<MusicAccountSession | null> {
  if (isElectronEnv() && window.electronAPI?.musicConnectAccount) {
    return window.electronAPI.musicConnectAccount(provider, partition);
  }
  return null;
}

export async function fetchMusicStreamingPlaylists(account: {
  partition: string;
  provider: MusicProvider;
  accessToken?: string;
  refreshToken?: string;
  email?: string;
  name?: string;
}): Promise<MusicAccountSession | null> {
  if (isElectronEnv() && window.electronAPI?.musicFetchPlaylists) {
    return window.electronAPI.musicFetchPlaylists(account);
  }
  return null;
}

export async function disconnectMusicStreamingAccount(partition: string): Promise<boolean> {
  if (isElectronEnv() && window.electronAPI?.musicDisconnectAccount) {
    return window.electronAPI.musicDisconnectAccount(partition);
  }
  return true;
}

export async function resolveMusicTrackStream(track: {
  title: string;
  artist: string;
  videoId?: string;
  externalUrl?: string;
  provider?: string;
}): Promise<{ success: boolean; streamUrl?: string; error?: string }> {
  if (isElectronEnv() && window.electronAPI?.musicResolveStream) {
    return window.electronAPI.musicResolveStream(track);
  }
  return { success: false, error: 'Stream resolution requires the desktop app.' };
}

export async function importMusicPlaylistUrl(url: string): Promise<MusicPlaylistItem | null> {
  if (isElectronEnv() && window.electronAPI?.musicImportPlaylistUrl) {
    return window.electronAPI.musicImportPlaylistUrl(url);
  }
  return null;
}

// ============================================================================
// Everything Search by voidtools Service
// ============================================================================
export async function searchEverything(
  req: EverythingSearchRequest
): Promise<EverythingSearchResponse> {
  if (isElectronEnv() && window.electronAPI?.everythingSearch) {
    return window.electronAPI.everythingSearch(req);
  }
  return {
    success: false,
    engine: 'fast-fs',
    items: [],
    error: 'Everything Search requires the quickapps Windows desktop runtime.',
  };
}

// ============================================================================
// Google Lens Visual Search Service
// ============================================================================
export async function searchWithGoogleLens(
  imageDataUrl: string
): Promise<GoogleLensSearchResult> {
  if (isElectronEnv() && window.electronAPI?.googleLensSearch) {
    return window.electronAPI.googleLensSearch(imageDataUrl);
  }
  window.open('https://lens.google.com/', '_blank');
  return {
    success: true,
    lensUrl: 'https://lens.google.com/',
  };
}

// ============================================================================
// Quicky AI Multi-Provider Chat Service
// ============================================================================
export async function sendQuickAiChat(req: QuickAiChatRequest): Promise<QuickAiChatResponse> {
  if (isElectronEnv() && window.electronAPI?.aiChatComplete) {
    return window.electronAPI.aiChatComplete(req);
  }
  return {
    success: false,
    error: 'AI chat backend requires the desktop runtime.',
  };
}

// ============================================================================
// Proton Pass Connection Helper
// ============================================================================
export async function connectProtonPass(): Promise<{
  success: boolean;
  email?: string;
  connectedAt?: number;
}> {
  if (isElectronEnv() && window.electronAPI?.protonPassConnect) {
    return window.electronAPI.protonPassConnect();
  }
  window.open('https://pass.proton.me', '_blank');
  return {
    success: true,
    connectedAt: Date.now(),
  };
}

// ============================================================================
// Tasks Synchronization Service
// ============================================================================
export function broadcastTasksUpdate(tasks: any[]) {
  try {
    localStorage.setItem('quickapps_ext_tasks_v1', JSON.stringify(tasks));
    window.dispatchEvent(new CustomEvent('quickapps:tasks-updated', { detail: tasks }));
    if (isElectronEnv() && window.electronAPI?.tasksBroadcast) {
      void window.electronAPI.tasksBroadcast(tasks);
    }
  } catch {}
}

export function subscribeTasksUpdates(callback: (tasks: any[]) => void): () => void {
  const handleStorage = (e: StorageEvent) => {
    if (e.key === 'quickapps_ext_tasks_v1' && e.newValue) {
      try {
        const parsed = JSON.parse(e.newValue);
        if (Array.isArray(parsed)) callback(parsed);
      } catch {}
    }
  };
  const handleCustom = (e: Event) => {
    const detail = (e as CustomEvent).detail;
    if (Array.isArray(detail)) callback(detail);
  };
  window.addEventListener('storage', handleStorage);
  window.addEventListener('quickapps:tasks-updated', handleCustom);
  let unsubIpc: (() => void) | undefined;
  if (isElectronEnv() && window.electronAPI?.onTasksUpdated) {
    unsubIpc = window.electronAPI.onTasksUpdated((tasks: any[]) => {
      if (Array.isArray(tasks)) callback(tasks);
    });
  }
  return () => {
    window.removeEventListener('storage', handleStorage);
    window.removeEventListener('quickapps:tasks-updated', handleCustom);
    unsubIpc?.();
  };
}

export async function setTopNotchVisible(visible: boolean): Promise<void> {
  if (isElectronEnv() && window.electronAPI?.setTopNotchVisible) {
    await window.electronAPI.setTopNotchVisible(visible);
  }
}

export async function setTopNotchAlwaysOnTop(alwaysOnTop: boolean): Promise<void> {
  if (isElectronEnv() && window.electronAPI?.setTopNotchAlwaysOnTop) {
    await window.electronAPI.setTopNotchAlwaysOnTop(alwaysOnTop);
  }
}

export async function setTopNotchPinnedRight(pinnedRight: boolean): Promise<void> {
  if (isElectronEnv() && window.electronAPI?.setTopNotchPinnedRight) {
    await window.electronAPI.setTopNotchPinnedRight(pinnedRight);
  }
}

export async function getAiLimits(deepseekApiKey?: string): Promise<import('../types').AiProviderLimitInfo[]> {
  if (isElectronEnv() && window.electronAPI?.getAiLimits) {
    return await window.electronAPI.getAiLimits(deepseekApiKey);
  }
  return [];
}

export async function quickControlsGet(): Promise<{ brightness: number | null; caffeine: boolean }> {
  if (isElectronEnv() && (window.electronAPI as any)?.quickControlsGet) {
    return await (window.electronAPI as any).quickControlsGet();
  }
  return { brightness: null, caffeine: false };
}

export async function quickControlsAction(action: string, value?: number): Promise<any> {
  if (isElectronEnv() && (window.electronAPI as any)?.quickControlsAction) {
    return await (window.electronAPI as any).quickControlsAction({ action, value });
  }
  return { success: false };
}

export async function spacehogFindDuplicates(
  folder: string
): Promise<{ hash: string; size: number; files: string[] }[]> {
  if (isElectronEnv() && (window.electronAPI as any)?.spacehogFindDuplicates) {
    return await (window.electronAPI as any).spacehogFindDuplicates(folder);
  }
  return [];
}

export async function downloadsOrganize(
  dryRun = true,
  folder?: string
): Promise<{ success: boolean; moves: { name: string; from: string; to: string; category: string; size: number }[] }> {
  if (isElectronEnv() && (window.electronAPI as any)?.downloadsOrganize) {
    return await (window.electronAPI as any).downloadsOrganize({ dryRun, folder });
  }
  return { success: false, moves: [] };
}

export async function tilingListWindows(): Promise<{ hwnd: string; processName: string; title: string }[]> {
  if (isElectronEnv() && (window.electronAPI as any)?.tilingListWindows) {
    return await (window.electronAPI as any).tilingListWindows();
  }
  return [];
}

export async function tilingApply(hwnd: string, layout: string): Promise<{ success: boolean }> {
  if (isElectronEnv() && (window.electronAPI as any)?.tilingApply) {
    return await (window.electronAPI as any).tilingApply({ hwnd, layout });
  }
  return { success: false };
}

export async function bookmarkFetchSnapshot(url: string) {
  if (isElectronEnv() && (window.electronAPI as any)?.bookmarkFetchSnapshot) {
    return await (window.electronAPI as any).bookmarkFetchSnapshot(url);
  }
  return { ok: false, status: 0 };
}

export async function bookmarkCheckLinks(urls: string[]): Promise<Record<string, 'alive' | 'dead'>> {
  if (isElectronEnv() && (window.electronAPI as any)?.bookmarkCheckLinks) {
    return await (window.electronAPI as any).bookmarkCheckLinks(urls);
  }
  return {};
}

export async function bookmarkImportBrowser(): Promise<{ title: string; url: string; folder: string }[]> {
  if (isElectronEnv() && (window.electronAPI as any)?.bookmarkImportBrowser) {
    return await (window.electronAPI as any).bookmarkImportBrowser();
  }
  return [];
}

export async function pdfConvertOffice(
  sourcePath: string,
  direction: 'pdf2docx' | 'docx2pdf'
): Promise<{ success: boolean; outputPath?: string; error?: string }> {
  if (isElectronEnv() && (window.electronAPI as any)?.pdfConvertOffice) {
    return await (window.electronAPI as any).pdfConvertOffice({ sourcePath, direction });
  }
  return { success: false, error: 'Electron unavailable' };
}

export async function contextMenuStatus(): Promise<{ registered: boolean }> {
  if (isElectronEnv() && (window.electronAPI as any)?.contextMenuStatus) {
    return await (window.electronAPI as any).contextMenuStatus();
  }
  return { registered: false };
}

export async function contextMenuRegister(enable: boolean): Promise<{ success: boolean; registered?: boolean }> {
  if (isElectronEnv() && (window.electronAPI as any)?.contextMenuRegister) {
    return await (window.electronAPI as any).contextMenuRegister(enable);
  }
  return { success: false };
}

export interface SystemMediaSession {
  playing: boolean;
  title: string;
  artist: string;
  album: string;
  appName: string;
  thumbnailDataUrl?: string;
}

export async function getSystemMediaNow(): Promise<SystemMediaSession | null> {
  if (isElectronEnv() && window.electronAPI?.getSystemMediaNow) {
    return window.electronAPI.getSystemMediaNow();
  }
  return null;
}

export async function controlSystemMedia(action: 'playpause' | 'next' | 'previous'): Promise<boolean> {
  if (isElectronEnv() && window.electronAPI?.controlSystemMedia) {
    return window.electronAPI.controlSystemMedia(action);
  }
  return false;
}

export async function getExplorerSelection(refresh = false): Promise<string[]> {
  if (isElectronEnv() && window.electronAPI?.getExplorerSelection) {
    return window.electronAPI.getExplorerSelection(refresh);
  }
  return [];
}

export async function centerResize(width?: number, height?: number): Promise<boolean> {
  if (isElectronEnv() && window.electronAPI?.centerResize) {
    return window.electronAPI.centerResize({ width, height });
  }
  return false;
}

export async function centerFullscreen(): Promise<boolean> {
  if (isElectronEnv() && window.electronAPI?.centerFullscreen) {
    return window.electronAPI.centerFullscreen();
  }
  return false;
}

export async function openExtensionInEdge(extId: string, files?: string[]): Promise<boolean> {
  if (isElectronEnv() && (window.electronAPI as any)?.openExtensionInEdge) {
    return (window.electronAPI as any).openExtensionInEdge(extId, files);
  }
  return false;
}

export async function oauthConnect(cfg: {
  provider: string;
  clientId: string;
  clientSecret?: string;
  authUrl: string;
  tokenUrl: string;
  scopes: string[];
}): Promise<{ success: boolean; email?: string; error?: string }> {
  if (isElectronEnv() && (window.electronAPI as any)?.oauthConnect) {
    return (window.electronAPI as any).oauthConnect(cfg);
  }
  return { success: false, error: 'Not in Electron' };
}

export async function oauthStatus(provider: string): Promise<{ connected: boolean; email?: string }> {
  if (isElectronEnv() && (window.electronAPI as any)?.oauthStatus) {
    return (window.electronAPI as any).oauthStatus(provider);
  }
  return { connected: false };
}

export async function oauthDisconnect(provider: string): Promise<void> {
  if (isElectronEnv() && (window.electronAPI as any)?.oauthDisconnect) {
    await (window.electronAPI as any).oauthDisconnect(provider);
  }
}

export async function googleFetch(url: string, method = 'GET', body?: any): Promise<any> {
  if (isElectronEnv() && (window.electronAPI as any)?.googleFetch) {
    return (window.electronAPI as any).googleFetch(url, method, body);
  }
  return { ok: false, error: 'Not in Electron' };
}

export async function spotifyFetch(endpoint: string, method = 'GET'): Promise<any> {
  if (isElectronEnv() && (window.electronAPI as any)?.spotifyFetch) {
    return (window.electronAPI as any).spotifyFetch(endpoint, method);
  }
  return { ok: false, error: 'Not in Electron' };
}

export async function setTopNotchBounds(width: number, height: number): Promise<void> {
  if (isElectronEnv() && (window.electronAPI as any)?.setTopNotchBounds) {
    await (window.electronAPI as any).setTopNotchBounds(width, height);
  }
}

export async function pushNotchNotification(title: string, source = 'QuickApps'): Promise<void> {
  if (isElectronEnv() && (window.electronAPI as any)?.pushNotification) {
    await (window.electronAPI as any).pushNotification(title, source);
  }
}

export async function downloadsListAll(): Promise<{ name: string; path: string; size: number; modifiedAt: number; source?: string }[]> {
  if (isElectronEnv() && (window.electronAPI as any)?.downloadsListAll) {
    return (window.electronAPI as any).downloadsListAll();
  }
  return [];
}



