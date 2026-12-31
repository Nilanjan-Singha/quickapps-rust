import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { InstalledDesktopApp, ShortcutItem } from '../types';
import {
  extractUrlMetadata,
} from '../services/metadataService';
import { CachedLogo } from './CachedLogo';
import {
  isValidDomainForFavicon,
  resolveLogoUrl,
  getCachedLogoSync,
} from '../services/logoCacheService';
import {
  ArrowLeft,
  Laptop,
  Folder,
  FolderOpen,
  FileText,
  Search,
  Monitor,
  Download,
  ImageIcon,
  RotateCcw,
} from 'lucide-react';
import {
  playHapticSound,
  getInstalledDesktopApps,
  pickSystemFile,
  pickSystemFolder,
} from '../services/electronService';

type QuickAddTab = 'websites' | 'apps' | 'files';

interface SidebarQuickAddViewProps {
  existingShortcuts: ShortcutItem[];
  onBack: () => void;
  onAddShortcut: (item: Omit<ShortcutItem, 'id' | 'launchCount' | 'lastLaunched'>) => void;
  onUpdateShortcut: (
    id: string,
    item: Omit<ShortcutItem, 'id' | 'launchCount' | 'lastLaunched'>
  ) => void;
  initialTab?: QuickAddTab;
}

export const SidebarQuickAddView: React.FC<SidebarQuickAddViewProps> = ({
  existingShortcuts,
  onBack,
  onAddShortcut,
  onUpdateShortcut,
  initialTab = 'files',
}) => {
  const [tab, setTab] = useState<QuickAddTab>(initialTab);

  // Website auto-fetch state
  const [urlInput, setUrlInput] = useState('');
  const [fetchedMeta, setFetchedMeta] = useState<ReturnType<typeof extractUrlMetadata> | null>(null);
  const [debouncedLogoUrl, setDebouncedLogoUrl] = useState<string | undefined>(undefined);
  const [customTitle, setCustomTitle] = useState('');
  const [websiteHotkey, setWebsiteHotkey] = useState('');

  // Apps search state
  const [appSearch, setAppSearch] = useState('');
  const [installedApps, setInstalledApps] = useState<InstalledDesktopApp[]>([]);
  const [appsLoading, setAppsLoading] = useState(false);
  const [appsError, setAppsError] = useState('');

  // File state
  const [filePath, setFilePath] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileHotkey, setFileHotkey] = useState('');
  const [isPicking, setIsPicking] = useState(false);

  const loadApps = useCallback(async (forceRefresh = false) => {
    setAppsLoading(true);
    setAppsError('');
    try {
      const apps = await getInstalledDesktopApps(forceRefresh);
      setInstalledApps(apps);
    } catch (error) {
      setAppsError(
        error instanceof Error ? error.message : 'Could not load installed apps.'
      );
    } finally {
      setAppsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab !== 'apps') return;
    void loadApps(false);
  }, [tab, loadApps]);

  // Auto-fetch website metadata on input change, with debounced logo fetching
  useEffect(() => {
    if (!urlInput.trim()) {
      setFetchedMeta(null);
      setDebouncedLogoUrl(undefined);
      setCustomTitle('');
      return;
    }

    const meta = extractUrlMetadata(urlInput);
    setFetchedMeta(meta);
    setCustomTitle(meta.title);
    if (meta.title && !websiteHotkey) {
      setWebsiteHotkey(meta.title.charAt(0).toLowerCase());
    }

    if (!isValidDomainForFavicon(meta.domain)) {
      setDebouncedLogoUrl(undefined);
      return;
    }

    // Immediate hit if already cached
    const cached = getCachedLogoSync(meta.logoUrl);
    if (cached) {
      setDebouncedLogoUrl(cached);
      return;
    }

    const timer = setTimeout(() => {
      setDebouncedLogoUrl(meta.logoUrl);
      void resolveLogoUrl(meta.logoUrl);
    }, 220);

    return () => clearTimeout(timer);
  }, [urlInput]);

  const filteredInstalledApps = useMemo(() => {
    const q = appSearch.trim().toLowerCase();
    if (!q) return installedApps;
    return installedApps.filter((app) => app.name.toLowerCase().includes(q));
  }, [installedApps, appSearch]);

  const handleAddWebsite = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fetchedMeta || !fetchedMeta.url) return;

    const finalLogo = getCachedLogoSync(fetchedMeta.logoUrl) || fetchedMeta.logoUrl;
    void resolveLogoUrl(fetchedMeta.logoUrl);

    onAddShortcut({
      title: customTitle.trim() || fetchedMeta.title,
      category: 'websites',
      target: fetchedMeta.url,
      subtitle: `${fetchedMeta.title} Web`,
      logoUrl: finalLogo,
      icon: 'globe',
      hotkey: websiteHotkey.trim().toLowerCase() || undefined,
      tags: ['web', fetchedMeta.domain.split('.')[0] || 'link'],
      isPinned: false,
    });

    playHapticSound('launch');
    setUrlInput('');
    setFetchedMeta(null);
    onBack();
  };

  const handleAddInstalledApp = (app: InstalledDesktopApp) => {
    const existingShortcut = existingShortcuts.find(
      (shortcut) => shortcut.target.toLowerCase() === app.target.toLowerCase()
    );

    const shortcutData = {
      title: app.name,
      category: 'apps',
      target: app.target,
      subtitle: app.subtitle,
      logoUrl: app.iconUrl,
      icon: 'laptop',
      hotkey: app.name.charAt(0).toLowerCase(),
      tags: app.tags,
      isPinned: false,
    } satisfies Omit<ShortcutItem, 'id' | 'launchCount' | 'lastLaunched'>;

    if (existingShortcut) {
      onUpdateShortcut(existingShortcut.id, shortcutData);
    } else {
      onAddShortcut(shortcutData);
    }
    playHapticSound('launch');
  };

  // Browse native filesystem for files
  const handlePickFiles = async () => {
    setIsPicking(true);
    try {
      const res = await pickSystemFile();
      if (!res.canceled && res.filePaths.length > 0) {
        res.filePaths.forEach((path, i) => {
          const name = res.names[i] || path.split(/[/\\]/).pop() || 'File';
          onAddShortcut({
            title: name,
            category: 'files',
            target: path,
            subtitle: path,
            icon: path.includes('.') ? 'file-text' : 'folder',
            hotkey: name.charAt(0).toLowerCase(),
            tags: ['filesystem', 'desktop-file'],
            isPinned: false,
          });
        });
        playHapticSound('launch');
        onBack();
      }
    } finally {
      setIsPicking(false);
    }
  };

  // Browse native filesystem for folders
  const handlePickFolder = async () => {
    setIsPicking(true);
    try {
      const res = await pickSystemFolder();
      if (!res.canceled && res.filePaths.length > 0) {
        const path = res.filePaths[0];
        const name = res.names[0] || path.split(/[/\\]/).pop() || 'Folder';
        onAddShortcut({
          title: name,
          category: 'files',
          target: path,
          subtitle: path,
          icon: 'folder',
          hotkey: name.charAt(0).toLowerCase(),
          tags: ['filesystem', 'desktop-folder'],
          isPinned: false,
        });
        playHapticSound('launch');
        onBack();
      }
    } finally {
      setIsPicking(false);
    }
  };

  const handleAddFileManual = (e: React.FormEvent) => {
    e.preventDefault();
    if (!filePath.trim()) return;

    const name = fileName.trim() || filePath.split('/').pop() || filePath;
    onAddShortcut({
      title: name,
      category: 'files',
      target: filePath.trim(),
      subtitle: filePath.trim(),
      icon: filePath.includes('.') ? 'file-text' : 'folder',
      hotkey: fileHotkey.trim().toLowerCase() || undefined,
      tags: ['files', 'quick-path'],
      isPinned: false,
    });
    playHapticSound('launch');
    onBack();
  };

  // System Presets
  const SYSTEM_FOLDER_PRESETS = [
    { name: 'Desktop', path: '~/Desktop', icon: 'desktop', hotkey: 'd' },
    { name: 'Downloads', path: '~/Downloads', icon: 'download', hotkey: 'o' },
    { name: 'Documents', path: '~/Documents', icon: 'document', hotkey: 'm' },
    { name: 'Projects', path: '~/Developer', icon: 'code', hotkey: 'p' },
    { name: 'Screenshots', path: '~/Pictures/Screenshots', icon: 'image', hotkey: 's' },
    { name: '.zshrc Config', path: '~/.zshrc', icon: 'config', hotkey: 'z' },
  ];

  // Quick website presets
  const POPULAR_WEBSITES = [
    { name: 'YouTube', url: 'https://youtube.com', domain: 'youtube.com', hotkey: 'y' },
    { name: 'GitHub', url: 'https://github.com', domain: 'github.com', hotkey: 'g' },
    { name: 'ChatGPT', url: 'https://chatgpt.com', domain: 'chatgpt.com', hotkey: 'c' },
    { name: 'Linear', url: 'https://linear.app', domain: 'linear.app', hotkey: 'l' },
    { name: 'Figma', url: 'https://figma.com', domain: 'figma.com', hotkey: 'f' },
    { name: 'Reddit', url: 'https://reddit.com', domain: 'reddit.com', hotkey: 'r' },
    { name: 'Dribbble', url: 'https://dribbble.com', domain: 'dribbble.com', hotkey: 'd' },
    { name: 'Notion', url: 'https://notion.so', domain: 'notion.so', hotkey: 'n' },
    { name: 'Hacker News', url: 'https://news.ycombinator.com', domain: 'news.ycombinator.com', hotkey: 'h' },
  ];

  return (
    <div className="flex flex-col h-full overflow-hidden text-xs select-none">
      {/* Header */}
      <div className="flex items-center justify-between p-3.5 border-b border-black/[0.06] dark:border-white/[0.08] shrink-0">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1.5 px-2 py-1 -ml-1 rounded-lg text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span className="font-semibold text-xs">Add + </span>
        </button>

        {/* Tab switcher */}
        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-zinc-800">
          <button
            type="button"
            onClick={() => setTab('files')}
            className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors ${
              tab === 'files'
                ? 'bg-white dark:bg-zinc-700 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 dark:text-zinc-400'
            }`}
          >
            Files
          </button>
          <button
            type="button"
            onClick={() => setTab('apps')}
            className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors ${
              tab === 'apps'
                ? 'bg-white dark:bg-zinc-700 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 dark:text-zinc-400'
            }`}
          >
            Apps
          </button>
          <button
            type="button"
            onClick={() => setTab('websites')}
            className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors ${
              tab === 'websites'
                ? 'bg-white dark:bg-zinc-700 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 dark:text-zinc-400'
            }`}
          >
            Web
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {/* TAB 1: FILES & FOLDERS (DESKTOP & FILESYSTEM ACCESS) */}
        {tab === 'files' && (
          <div className="space-y-4">
            {/* Direct Native Filesystem Browse Buttons */}
            <div>
              <div className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 mb-2">
                Desktop & Disk Filesystem Access
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isPicking}
                  onClick={handlePickFiles}
                  className="flex flex-col items-center justify-center p-3 rounded-2xl bg-white/80 dark:bg-zinc-900/90 hover:bg-white dark:hover:bg-zinc-800 border border-black/[0.06] dark:border-white/[0.08] hover:border-black/30 dark:hover:border-white/30 shadow-xs hover:shadow-md transition-all group cursor-pointer"
                >
                  <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-zinc-800 text-slate-800 dark:text-zinc-200 flex items-center justify-center mb-1.5 group-hover:scale-110 transition-transform">
                    <FileText className="w-4 h-4" />
                  </div>
                  <span className="font-semibold text-slate-800 dark:text-zinc-100 text-[11px]">
                    Pick Files
                  </span>
                  <span className="text-[10px] text-slate-400 dark:text-zinc-400 mt-0.5">
                    From Desktop or Disk
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isPicking}
                  onClick={handlePickFolder}
                  className="flex flex-col items-center justify-center p-3 rounded-2xl bg-white/80 dark:bg-zinc-900/90 hover:bg-white dark:hover:bg-zinc-800 border border-black/[0.06] dark:border-white/[0.08] hover:border-black/30 dark:hover:border-white/30 shadow-xs hover:shadow-md transition-all group cursor-pointer"
                >
                  <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-zinc-800 text-slate-800 dark:text-zinc-200 flex items-center justify-center mb-1.5 group-hover:scale-110 transition-transform">
                    <FolderOpen className="w-4 h-4" />
                  </div>
                  <span className="font-semibold text-slate-800 dark:text-zinc-100 text-[11px]">
                    Pick Folder
                  </span>
                  <span className="text-[10px] text-slate-400 dark:text-zinc-400 mt-0.5">
                    Desktop / Directory
                  </span>
                </button>
              </div>
            </div>

            {/* Quick 1-Click System Locations */}
            <div>
              <div className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 mb-2">
                1-Click Quick System Folders
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {SYSTEM_FOLDER_PRESETS.map((item) => {
                  const isAdded = existingShortcuts.some((s) => s.target === item.path);
                  return (
                    <button
                      key={item.name}
                      type="button"
                      disabled={isAdded}
                      onClick={() => {
                        onAddShortcut({
                          title: item.name,
                          category: 'files',
                          target: item.path,
                          subtitle: item.path,
                          icon: item.icon,
                          hotkey: item.hotkey,
                          tags: ['system', 'quick-folder'],
                          isPinned: false,
                        });
                        playHapticSound('launch');
                      }}
                      className={`flex items-center justify-between p-2 rounded-xl border text-left transition-all ${
                        isAdded
                          ? 'opacity-40 bg-transparent border-black/[0.04] dark:border-white/[0.04] cursor-default'
                          : 'bg-white/70 dark:bg-zinc-900/70 hover:bg-white dark:hover:bg-zinc-800 border-black/[0.05] dark:border-white/[0.06] hover:scale-[1.02] shadow-xs cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {item.name === 'Desktop' ? (
                          <Monitor className="w-3.5 h-3.5 text-slate-700 dark:text-zinc-300 shrink-0" />
                        ) : item.name === 'Downloads' ? (
                          <Download className="w-3.5 h-3.5 text-slate-700 dark:text-zinc-300 shrink-0" />
                        ) : item.name === 'Screenshots' ? (
                          <ImageIcon className="w-3.5 h-3.5 text-slate-700 dark:text-zinc-300 shrink-0" />
                        ) : (
                          <Folder className="w-3.5 h-3.5 text-slate-700 dark:text-zinc-300 shrink-0" />
                        )}
                        <span className="text-[11px] font-medium text-slate-800 dark:text-zinc-200 truncate">
                          {item.name}
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-400 font-mono shrink-0">
                        {isAdded ? '✓' : `+`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom Path Input */}
            <form onSubmit={handleAddFileManual} className="pt-2 border-t border-black/[0.06] dark:border-white/[0.08] space-y-2.5">
              <div className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                Or Type Custom Path
              </div>
              <input
                type="text"
                value={filePath}
                onChange={(e) => {
                  setFilePath(e.target.value);
                  if (!fileName) {
                    setFileName(e.target.value.split('/').pop() || '');
                  }
                }}
                placeholder="~/Desktop/my-project or ~/.bashrc"
                className="w-full px-3 py-1.5 text-xs font-mono rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-400 dark:focus:ring-zinc-500"
              />

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={fileName}
                  onChange={(e) => setFileName(e.target.value)}
                  placeholder="Display name"
                  className="flex-1 px-2.5 py-1 text-xs rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100 placeholder-slate-400 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!filePath.trim()}
                  className="px-3 py-1 rounded-xl text-xs font-semibold bg-slate-900 hover:bg-black text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 disabled:opacity-40 transition-colors shrink-0"
                >
                  Add Path
                </button>
              </div>
            </form>
          </div>
        )}

        {/* TAB 2: DESKTOP APPS 1-CLICK */}
        {tab === 'apps' && (
          <div className="space-y-3">
            <div className="relative">
              <input
                type="text"
                value={appSearch}
                onChange={(e) => setAppSearch(e.target.value)}
                placeholder="Search desktop apps..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100 placeholder-slate-400 focus:outline-none"
              />
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-zinc-400 mb-2">
                <span>Installed Windows Apps</span>
                <button
                  type="button"
                  title="Rescan Start Menu Apps"
                  disabled={appsLoading}
                  onClick={() => void loadApps(true)}
                  className="p-1 rounded-md text-slate-400 hover:text-slate-800 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
                >
                  <RotateCcw className={`w-3 h-3 ${appsLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>
              {appsLoading && installedApps.length === 0 && (
                <div className="py-6 text-center text-slate-500 dark:text-zinc-400">
                  Scanning Start Menu apps...
                </div>
              )}
              {appsError && (
                <div className="p-3 rounded-xl border border-red-500/20 text-red-500">
                  {appsError}
                </div>
              )}
              {!appsError && (!appsLoading || installedApps.length > 0) && (
                <div className="space-y-1.5 max-h-[240px] overflow-y-auto pr-0.5">
                  {filteredInstalledApps.map((app) => {
                    const existingShortcut = existingShortcuts.find(
                      (shortcut) =>
                        shortcut.target.toLowerCase() === app.target.toLowerCase()
                    );
                    return (
                      <div
                        key={app.id}
                        className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white/70 dark:bg-zinc-900/70 border border-black/[0.04] dark:border-white/[0.06]"
                      >
                        <div className="w-8 h-8 rounded-lg p-1 bg-slate-100 dark:bg-zinc-800 flex items-center justify-center shrink-0">
                          <CachedLogo
                            logoUrl={app.iconUrl}
                            target={app.target}
                            title={app.name}
                            category="apps"
                            imgClassName="w-full h-full object-contain pointer-events-none"
                            iconClassName="w-4 h-4 text-slate-500 dark:text-zinc-400"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-slate-900 dark:text-zinc-100 truncate">
                            {app.name}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {app.subtitle}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAddInstalledApp(app)}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-semibold shrink-0 bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 disabled:opacity-50 cursor-pointer"
                        >
                          {existingShortcut ? 'Update' : '+ Add'}
                        </button>
                      </div>
                    );
                  })}
                  {filteredInstalledApps.length === 0 && (
                    <div className="py-5 text-center text-slate-500 dark:text-zinc-400">
                      {installedApps.length
                        ? 'No matching installed apps found.'
                        : 'No Start Menu shortcuts found.'}
                    </div>
                  )}
                </div>
              )}
            </div>

          </div>
        )}

        {/* TAB 3: WEBSITES AUTO-FETCH */}
        {tab === 'websites' && (
          <div className="space-y-4">
            <form onSubmit={handleAddWebsite} className="space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-zinc-300 mb-1">
                  Paste or type link
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="e.g. youtube.com, figma.com, linear.app"
                    className="w-full px-3 py-2 pr-8 text-xs rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100 placeholder-slate-400 dark:placeholder-zinc-600 focus:outline-none focus:ring-1 focus:ring-slate-400 dark:focus:ring-zinc-500"
                  />
                </div>
              </div>

              {/* Live Auto-Fetched Preview Card */}
              {fetchedMeta && (
                <div className="p-3 rounded-2xl bg-slate-100/70 dark:bg-zinc-900/80 border border-black/10 dark:border-white/10 space-y-2.5 animate-in fade-in duration-150">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl p-1.5 flex items-center justify-center bg-white dark:bg-zinc-800 shadow-sm border border-black/5 shrink-0">
                      <CachedLogo
                        logoUrl={debouncedLogoUrl}
                        title={fetchedMeta.title || 'Web'}
                        category="websites"
                        imgClassName="w-full h-full object-contain rounded-lg pointer-events-none"
                        iconClassName="w-5 h-5 text-slate-600 dark:text-zinc-300"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <input
                        type="text"
                        value={customTitle}
                        onChange={(e) => setCustomTitle(e.target.value)}
                        placeholder="Title"
                        className="w-full px-2 py-0.5 text-xs font-semibold rounded bg-white/70 dark:bg-zinc-800/80 border border-black/10 dark:border-white/10 text-slate-900 dark:text-zinc-100 focus:outline-none"
                      />
                      <div className="text-[10px] text-slate-500 dark:text-zinc-400 mt-0.5 truncate font-mono">
                        {fetchedMeta.domain}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-black/5 dark:border-white/5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] text-slate-500 dark:text-zinc-400">Hotkey:</span>
                      <input
                        type="text"
                        maxLength={2}
                        value={websiteHotkey}
                        onChange={(e) => setWebsiteHotkey(e.target.value.toLowerCase())}
                        className="w-7 py-0.5 text-[10px] font-mono text-center rounded bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
                      />
                    </div>

                    <button
                      type="submit"
                      className="px-3 py-1 rounded-xl text-xs font-semibold bg-slate-900 hover:bg-black text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 shadow-xs transition-colors"
                    >
                      Add to Launcher
                    </button>
                  </div>
                </div>
              )}
            </form>

            {/* Quick 1-Click Popular Websites */}
            <div>
              <div className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 mb-2">
                1-Click Popular Websites
              </div>
              <div className="grid grid-cols-3 gap-2">
                {POPULAR_WEBSITES.map((site) => {
                  const isAdded = existingShortcuts.some(
                    (s) => s.target.toLowerCase().includes(site.domain.toLowerCase())
                  );
                  const siteLogoUrl = `https://www.google.com/s2/favicons?domain=${site.domain}&sz=128`;
                  return (
                    <button
                      key={site.name}
                      type="button"
                      disabled={isAdded}
                      onClick={() => {
                        setUrlInput(site.url);
                        setCustomTitle(site.name);
                        setWebsiteHotkey(site.hotkey);
                      }}
                      className={`flex flex-col items-center p-2 rounded-xl border text-center transition-all ${
                        isAdded
                          ? 'opacity-40 cursor-default border-black/[0.04] dark:border-white/[0.04]'
                          : 'bg-white/80 dark:bg-zinc-900/80 hover:bg-white dark:hover:bg-zinc-800 border-black/[0.05] dark:border-white/[0.06] hover:scale-105 shadow-xs cursor-pointer'
                      }`}
                    >
                      <div className="w-6 h-6 mb-1 flex items-center justify-center">
                        <CachedLogo
                          logoUrl={siteLogoUrl}
                          title={site.name}
                          category="websites"
                          imgClassName="w-6 h-6 object-contain rounded-md pointer-events-none"
                          iconClassName="w-4 h-4 text-slate-600 dark:text-zinc-300"
                        />
                      </div>
                      <span className="text-[10px] font-medium text-slate-800 dark:text-zinc-200 truncate w-full">
                        {site.name}
                      </span>
                      {isAdded ? (
                        <span className="text-[9px] text-emerald-500 font-mono mt-0.5">Added</span>
                      ) : (
                        <span className="text-[9px] text-slate-400 font-mono mt-0.5">{site.hotkey}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
