import React, { useState, useEffect, useCallback } from 'react';
import {
  ArrowLeft,
  Maximize2,
  Minimize2,
  Search,
  Folder,
  FolderOpen,
  FileText,
  FileCode,
  Film,
  Archive,
  AppWindow,
  ExternalLink,
  Copy,
  Check,
  ChevronRight,
  CornerLeftUp,
  Zap,
  RefreshCw,
  CaseSensitive,
  Regex,
  HardDrive,
} from 'lucide-react';
import { EverythingSearchItem, EverythingSearchRequest, EverythingSearchResponse } from '../types';
import { ExtensionComponentProps } from './types';
import {
  searchEverything,
  launchShortcut,
  revealInExplorer,
  runOcrPostAction,
  playHapticSound,
} from '../services/electronService';

type CategoryFilter = NonNullable<EverythingSearchRequest['filter']>;

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / Math.pow(1024, i);
  return `${val >= 10 || i === 0 ? Math.round(val) : val.toFixed(1)} ${units[i]}`;
}

function formatShortDate(ms: number): string {
  if (!ms) return '';
  try {
    const d = new Date(ms);
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}

export const EverythingExtension: React.FC<ExtensionComponentProps> = ({
  onBack,
  onExpandToCenter,
  isCentered,
}) => {
  const [query, setQuery] = useState('');
  const [browseDir, setBrowseDir] = useState<string>('');
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [matchCase, setMatchCase] = useState(false);
  const [regexMode, setRegexMode] = useState(false);
  const [items, setItems] = useState<EverythingSearchItem[]>([]);
  const [engine, setEngine] = useState<EverythingSearchResponse['engine']>('everything-cli');
  const [loading, setLoading] = useState<boolean>(false);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  const runSearch = useCallback(
    async (customDir?: string) => {
      const targetDir = customDir !== undefined ? customDir : browseDir;
      setLoading(true);
      try {
        const res = await searchEverything({
          query: query.trim(),
          directory: targetDir || undefined,
          filter: category,
          matchCase,
          regex: regexMode,
          maxResults: isCentered ? 220 : 120,
        });
        setItems(res.items || []);
        if (res.engine) setEngine(res.engine);
      } finally {
        setLoading(false);
      }
    },
    [query, browseDir, category, matchCase, regexMode, isCentered]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void runSearch();
    }, 90);
    return () => window.clearTimeout(timer);
  }, [runSearch]);

  const handleNavigateFolder = (folderPath: string) => {
    playHapticSound('click');
    setBrowseDir(folderPath);
    setQuery('');
  };

  const handleNavigateUp = () => {
    if (!browseDir) return;
    playHapticSound('click');
    const normalized = browseDir.replace(/[\\/]+$/, '');
    const parts = normalized.split(/[\\/]/);
    if (parts.length <= 1) {
      setBrowseDir('');
    } else {
      parts.pop();
      const parent = parts.length === 1 && parts[0].endsWith(':') ? `${parts[0]}\\` : parts.join('\\');
      setBrowseDir(parent);
    }
  };

  const handleCopyPath = async (e: React.MouseEvent, fullPath: string) => {
    e.stopPropagation();
    await runOcrPostAction(fullPath, 'copy');
    setCopiedPath(fullPath);
    setTimeout(() => {
      setCopiedPath((prev) => (prev === fullPath ? null : prev));
    }, 1500);
  };

  const renderFileIcon = (item: EverythingSearchItem) => {
    if (item.isDirectory) {
      return <Folder className="w-4 h-4 text-amber-400 fill-amber-400/20 shrink-0" />;
    }
    const ext = (item.extension || '').toLowerCase();
    if (['exe', 'msi', 'lnk', 'bat', 'cmd'].includes(ext)) {
      return <AppWindow className="w-4 h-4 text-violet-400 shrink-0" />;
    }
    if (['ts', 'tsx', 'js', 'jsx', 'py', 'json', 'rs', 'go', 'cpp', 'cs', 'html', 'css'].includes(ext)) {
      return <FileCode className="w-4 h-4 text-cyan-400 shrink-0" />;
    }
    if (['mp4', 'mkv', 'webm', 'mov', 'mp3', 'wav', 'flac', 'png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
      return <Film className="w-4 h-4 text-rose-400 shrink-0" />;
    }
    if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) {
      return <Archive className="w-4 h-4 text-orange-400 shrink-0" />;
    }
    return <FileText className="w-4 h-4 text-zinc-400 shrink-0" />;
  };

  const breadcrumbs = browseDir
    ? browseDir
        .replace(/\\/g, '/')
        .replace(/\/+$/, '')
        .split('/')
        .filter(Boolean)
    : [];

  return (
    <div className="flex flex-col h-full min-h-0 select-none">
      {/* Single-line compact icon navbar */}
      <div className="px-3 py-2 border-b border-white/[0.06] flex items-center justify-between gap-1.5 shrink-0 whitespace-nowrap">
        <div className="flex items-center gap-1.5 min-w-0">
          <button type="button" onClick={onBack} title="Back" className="ed-icon-btn">
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <span className="text-xs font-bold tracking-tight truncate text-white">
            Everything Search
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setMatchCase((v) => !v)}
            title="Match Case (Aa)"
            className={`ed-icon-btn ${matchCase ? '!bg-orange-500/25 !text-orange-300' : ''}`}
          >
            <CaseSensitive className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setRegexMode((v) => !v)}
            title="Regular Expression Search (.*)"
            className={`ed-icon-btn ${regexMode ? '!bg-orange-500/25 !text-orange-300' : ''}`}
          >
            <Regex className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void runSearch()}
            title="Refresh search index"
            className="ed-icon-btn"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          {onExpandToCenter && (
            <button
              type="button"
              onClick={onExpandToCenter}
              title={isCentered ? 'Return to Edge Dock' : 'Expand to Center Dock'}
              className="ed-icon-btn"
            >
              {isCentered ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Search Bar + Category Filter Pills */}
      <div className="px-2.5 pt-2 pb-1.5 space-y-1.5 shrink-0">
        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 absolute left-3 text-zinc-500 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              browseDir
                ? `Filter inside ${breadcrumbs[breadcrumbs.length - 1] || browseDir}...`
                : 'Instant Everything file & folder search...'
            }
            className="ed-search-input w-full pl-8 pr-16 !text-xs"
            autoFocus
          />
          <span className="absolute right-2.5 text-[9px] font-mono text-zinc-500 pointer-events-none">
            {items.length} items
          </span>
        </div>

        {/* Directory Breadcrumbs / Quick Root Switcher */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5">
          <button
            type="button"
            onClick={() => {
              playHapticSound('click');
              setBrowseDir('');
            }}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 cursor-pointer transition-all ${
              !browseDir
                ? 'bg-orange-500/20 text-orange-300 border border-orange-500/35'
                : 'bg-[#141414] text-zinc-400 hover:text-white border border-white/[0.06]'
            }`}
          >
            <HardDrive className="w-2.5 h-2.5" />
            <span>All Drives</span>
          </button>

          {browseDir && (
            <button
              type="button"
              onClick={handleNavigateUp}
              title="Up one directory"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#1c1c1c] text-zinc-200 hover:bg-[#262626] shrink-0 cursor-pointer"
            >
              <CornerLeftUp className="w-2.5 h-2.5" />
              <span>Up</span>
            </button>
          )}

          {breadcrumbs.map((part, idx) => {
            const targetPath = breadcrumbs
              .slice(0, idx + 1)
              .join('\\')
              .replace(/^([a-zA-Z]:)$/, '$1\\');
            return (
              <React.Fragment key={`${targetPath}-${idx}`}>
                <ChevronRight className="w-3 h-3 text-zinc-600 shrink-0" />
                <button
                  type="button"
                  onClick={() => handleNavigateFolder(targetPath)}
                  className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-[#141414] hover:bg-[#222] text-zinc-200 shrink-0 cursor-pointer truncate max-w-[110px]"
                >
                  {part}
                </button>
              </React.Fragment>
            );
          })}
        </div>

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'folders', label: 'Folders' },
              { id: 'apps', label: 'Apps' },
              { id: 'code', label: 'Code' },
              { id: 'docs', label: 'Docs' },
              { id: 'media', label: 'Media' },
              { id: 'archives', label: 'Zips' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategory(tab.id)}
              className={`px-2.5 py-1 rounded-full text-[10px] font-semibold transition-all shrink-0 cursor-pointer ${
                category === tab.id
                  ? 'bg-white text-black'
                  : 'bg-[#141414] text-zinc-400 hover:text-white border border-white/[0.05]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Results List */}
      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-2.5 pb-2.5 space-y-1">
        {items.length === 0 ? (
          <div className="ed-card p-6 text-center space-y-1.5 my-2">
            <Zap className="w-6 h-6 text-orange-400/60 mx-auto" />
            <div className="text-xs font-semibold text-zinc-200">
              {loading ? 'Searching file system...' : 'No matching files or folders'}
            </div>
            <div className="text-[10px] text-zinc-500">
              Type any filename, extension (e.g. .tsx, .pdf), or click a folder to browse inside.
            </div>
          </div>
        ) : (
          items.map((item) => {
            const isCopied = copiedPath === item.path;
            return (
              <div
                key={item.path}
                onClick={() => {
                  if (item.isDirectory) {
                    handleNavigateFolder(item.path);
                  } else {
                    playHapticSound('launch');
                    void launchShortcut({
                      id: `open-${Date.now()}`,
                      title: item.name,
                      category: 'files',
                      target: item.path,
                      tags: [],
                      launchCount: 1,
                    });
                  }
                }}
                className="ed-card group px-2.5 py-2 flex items-center justify-between gap-2 cursor-pointer hover:border-white/15 transition-all"
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  {renderFileIcon(item)}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-white truncate">
                        {item.name}
                      </span>
                      {item.isDirectory && (
                        <span className="text-[8px] font-mono uppercase px-1.5 py-0.2 rounded-full bg-amber-500/15 text-amber-300 shrink-0">
                          DIR
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] font-mono text-zinc-500 truncate">
                      {item.parentDir}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {!item.isDirectory && (
                    <span className="text-[9px] font-mono text-zinc-500 hidden sm:inline">
                      {formatBytes(item.size)}
                    </span>
                  )}
                  <span className="text-[9px] font-mono text-zinc-600">
                    {formatShortDate(item.modifiedMs)}
                  </span>

                  {/* Quick Hover Actions */}
                  <div className="flex items-center gap-0.5 opacity-80 group-hover:opacity-100">
                    {item.isDirectory && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          playHapticSound('launch');
                          void launchShortcut({
                            id: `open-${Date.now()}`,
                            title: item.name,
                            category: 'files',
                            target: item.path,
                            tags: [],
                            launchCount: 1,
                          });
                        }}
                        title="Open folder in Windows Explorer"
                        className="ed-icon-btn !w-6 !h-6"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void revealInExplorer(item.path);
                      }}
                      title="Reveal in File Explorer"
                      className="ed-icon-btn !w-6 !h-6"
                    >
                      <FolderOpen className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => void handleCopyPath(e, item.path)}
                      title="Copy full path"
                      className="ed-icon-btn !w-6 !h-6"
                    >
                      {isCopied ? (
                        <Check className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export default EverythingExtension;
