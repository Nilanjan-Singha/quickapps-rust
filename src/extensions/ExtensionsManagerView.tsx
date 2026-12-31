import React, { useState, useMemo, useRef } from 'react';
import { ArrowLeft, Maximize2, Pin, Puzzle, Search, X, Sparkles } from 'lucide-react';
import { ExtensionId } from '../types';
import { EXTENSIONS_CATALOG, ExtensionIcon } from './registry';
import { ExtensionDropPayload } from './types';
import { getFilePathFromDrop, playHapticSound } from '../services/electronService';

interface DragContextState {
  active: boolean;
  mimes: string[];
  hasFiles: boolean;
  isFolder: boolean;
  hasUrl: boolean;
}

interface ZapEffectState {
  id: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  targetId: ExtensionId;
}

const IMAGE_TARGETS = new Set<ExtensionId>([
  'imageconverter',
  'mooddrop',
  'quickwhiteboard',
  'pdfconverter',
  'pinboard',
  'quickshare',
  'googlelens',
  'screenocr',
  'wallpapers',
]);

const PDF_TARGETS = new Set<ExtensionId>([
  'pdfconverter',
  'pinboard',
  'quickshare',
  'fileops',
  'zipper',
]);

const MEDIA_TARGETS = new Set<ExtensionId>([
  'watchlist',
  'quickmusic',
  'pinboard',
  'quickshare',
  'zipper',
  'quickdownloads',
]);

const ZIP_TARGETS = new Set<ExtensionId>([
  'zipper',
  'pinboard',
  'quickshare',
  'quickdownloads',
  'spacehog',
]);

const FOLDER_TARGETS = new Set<ExtensionId>([
  'folderview',
  'zipper',
  'spacehog',
  'pinboard',
  'quickshare',
  'fileops',
  'quickdownloads',
]);

const GENERIC_FILE_TARGETS = new Set<ExtensionId>([
  'folderview',
  'zipper',
  'spacehog',
  'pinboard',
  'quickshare',
  'fileops',
  'everything',
  'quickdownloads',
  'pdfconverter',
]);

const URL_TEXT_TARGETS = new Set<ExtensionId>([
  'bookmarks',
  'urlscreenshot',
  'urltools',
  'mediagrab',
  'quicknotes',
  'pinboard',
  'quickai',
  'quickshare',
]);

function isExtensionCompatible(id: ExtensionId, drag: DragContextState): boolean {
  if (!drag.active) return true;
  if (drag.isFolder) return FOLDER_TARGETS.has(id);
  if (drag.mimes.length > 0) {
    if (drag.mimes.some((m) => m.includes('zip') || m.includes('compressed') || m.includes('archive') || m.includes('7z') || m.includes('rar')) && ZIP_TARGETS.has(id)) return true;
    if (drag.mimes.some((m) => m.startsWith('image/')) && IMAGE_TARGETS.has(id)) return true;
    if (drag.mimes.some((m) => m === 'application/pdf') && PDF_TARGETS.has(id)) return true;
    if (drag.mimes.some((m) => m.startsWith('video/') || m.startsWith('audio/')) && MEDIA_TARGETS.has(id)) return true;
    return false;
  }
  if (drag.hasFiles) return GENERIC_FILE_TARGETS.has(id);
  if (drag.hasUrl) return URL_TEXT_TARGETS.has(id);
  return GENERIC_FILE_TARGETS.has(id);
}

const EXTENSION_CATEGORIES: { title: string; ids: ExtensionId[] }[] = [
  {
    title: 'Files & Storage',
    ids: ['folderview', 'spacehog', 'zipper', 'fileops', 'quickdownloads', 'everything', 'pinboard'],
  },
  {
    title: 'Media & Creative',
    ids: ['imageconverter', 'pdfconverter', 'screenshot', 'screenrecorder', 'quickwhiteboard', 'mooddrop', 'wallpapers', 'mediagrab', 'quickmusic', 'watchlist', 'teleprompter'],
  },
  {
    title: 'Productivity & Web',
    ids: ['bookmarks', 'quicknotes', 'tasks', 'reminders', 'pomodoro', 'quickhabits', 'calendar', 'meetings', 'mail', 'contacts', 'drive', 'quickshare', 'clipboard', 'urltools', 'urlscreenshot', 'fmhy', 'quickcalc', 'weather'],
  },
  {
    title: 'AI & System',
    ids: ['quickai', 'ailimits', 'googlelens', 'screenocr', 'woxlauncher', 'quickterminal', 'processfinder', 'systeminfo', 'speedtest', 'winget', 'passwordmanager'],
  },
];

interface ExtensionsManagerViewProps {
  enabledExtensions: ExtensionId[];
  onToggleExtension: (id: ExtensionId) => void;
  onOpenExtension: (id: ExtensionId) => void;
  onDropToExtension?: (id: ExtensionId, payload: ExtensionDropPayload) => void;
  onOpenStoreInCenter?: () => void;
  onBack: () => void;
  isCentered?: boolean;
  hideBack?: boolean;
}

export const ExtensionsManagerView: React.FC<ExtensionsManagerViewProps> = ({
  enabledExtensions,
  onToggleExtension,
  onOpenExtension,
  onDropToExtension,
  onOpenStoreInCenter,
  onBack,
  isCentered = false,
  hideBack = false,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [dragContext, setDragContext] = useState<DragContextState>({
    active: false,
    mimes: [],
    hasFiles: false,
    isFolder: false,
    hasUrl: false,
  });
  const [hoveredDropId, setHoveredDropId] = useState<ExtensionId | null>(null);
  const [zapEffect, setZapEffect] = useState<ZapEffectState | null>(null);
  const [highlightNotes, setHighlightNotes] = useState(false);
  const lastClipIdRef = useRef<string | null>(null);
  const dragDepthRef = useRef(0);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const unsub = window.electronAPI?.onClipboardUpdated?.((items: any[]) => {
      const top = items?.[0];
      if (!top || top.id === lastClipIdRef.current) return;
      lastClipIdRef.current = top.id;
      if (top.type === 'text' && String(top.text || '').trim()) {
        setHighlightNotes(true);
        const t = setTimeout(() => setHighlightNotes(false), 8000);
        return () => clearTimeout(t);
      }
    });
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, []);

  const inspectDragEvent = (e: React.DragEvent): DragContextState => {
    const items = e.dataTransfer?.items ? Array.from(e.dataTransfer.items) : [];
    const mimes = items.map((i) => i.type).filter(Boolean);
    const hasFiles =
      items.some((i) => i.kind === 'file') ||
      Boolean(e.dataTransfer?.types?.includes('Files'));
    let isFolder = false;
    for (const item of items) {
      try {
        const entry = (item as any).webkitGetAsEntry?.();
        if (entry?.isDirectory) {
          isFolder = true;
          break;
        }
      } catch {
        // ignore
      }
    }
    const hasUrl =
      !hasFiles &&
      Boolean(
        e.dataTransfer?.types?.some((t) => t === 'text/uri-list' || t === 'text/plain')
      );
    return { active: true, mimes, hasFiles, isFolder, hasUrl };
  };

  const handleContainerDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current += 1;
    setDragContext(inspectDragEvent(e));
  };

  const handleContainerDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!dragContext.active) {
      setDragContext(inspectDragEvent(e));
    }
    const scroller = scrollContainerRef.current;
    if (scroller) {
      const rect = scroller.getBoundingClientRect();
      const edgeZone = 64;
      if (e.clientY < rect.top + edgeZone) {
        scroller.scrollTop -= 14;
      } else if (e.clientY > rect.bottom - edgeZone) {
        scroller.scrollTop += 14;
      }
    }
  };

  const handleContainerDragLeave = () => {
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setDragContext({ active: false, mimes: [], hasFiles: false, isFolder: false, hasUrl: false });
      setHoveredDropId(null);
    }
  };

  const handleTileDrop = (e: React.DragEvent<HTMLDivElement>, extId: ExtensionId) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    const prevMimes = dragContext.mimes;
    setDragContext({ active: false, mimes: [], hasFiles: false, isFolder: false, hasUrl: false });
    setHoveredDropId(null);

    const files: string[] = [];
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      for (let i = 0; i < e.dataTransfer.files.length; i++) {
        const p = getFilePathFromDrop(e.dataTransfer.files[i]);
        if (p) files.push(p);
      }
    }
    const text =
      e.dataTransfer?.getData('text/uri-list') ||
      e.dataTransfer?.getData('text/plain') ||
      undefined;

    const rect = e.currentTarget.getBoundingClientRect();
    const toX = rect.left + rect.width / 2;
    const toY = rect.top + rect.height / 2;
    const fromX = e.clientX || toX;
    const fromY = e.clientY || toY;

    playHapticSound('drop');
    setZapEffect({
      id: Date.now(),
      fromX,
      fromY,
      toX,
      toY,
      targetId: extId,
    });

    const payload: ExtensionDropPayload = {
      files,
      text: text || undefined,
      mimeTypes: prevMimes,
      timestamp: Date.now(),
    };

    setTimeout(() => {
      setZapEffect(null);
      if (onDropToExtension) {
        onDropToExtension(extId, payload);
      } else {
        onOpenExtension(extId);
      }
    }, 240);
  };

  // In Central Dock: show full Extension Store catalog so user can select extensions for Edge Dock.
  // In Edge Dock: only show extensions that were selected from the Central Dock (without pin icons).
  const baseExtensions = useMemo(
    () =>
      isCentered
        ? EXTENSIONS_CATALOG
        : EXTENSIONS_CATALOG.filter((ext) => enabledExtensions.includes(ext.id)),
    [isCentered, enabledExtensions]
  );

  const displayedExtensions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = !q
      ? baseExtensions
      : baseExtensions.filter((ext) => {
          const title = (ext.title || '').toLowerCase();
          const subtitle = (ext.subtitle || (ext as any).description || '').toLowerCase();
          const id = (ext.id || '').toLowerCase();
          return title.includes(q) || subtitle.includes(q) || id.includes(q);
        });
    if (!dragContext.active) return filtered;
    return [...filtered].sort((a, b) => {
      const ac = isExtensionCompatible(a.id, dragContext) ? 0 : 1;
      const bc = isExtensionCompatible(b.id, dragContext) ? 0 : 1;
      return ac - bc;
    });
  }, [baseExtensions, searchQuery, dragContext]);

  return (
    <div
      onDragEnter={handleContainerDragEnter}
      onDragOver={handleContainerDragOver}
      onDragLeave={handleContainerDragLeave}
      onDrop={() => {
        dragDepthRef.current = 0;
        setDragContext({ active: false, mimes: [], hasFiles: false, isFolder: false, hasUrl: false });
        setHoveredDropId(null);
      }}
      className="relative flex flex-col h-full overflow-hidden text-xs select-none"
    >
      {/* Single-Line Icon Navbar */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-black/[0.06] dark:border-white/[0.08] shrink-0 whitespace-nowrap">
        {hideBack ? (
          <div className="inline-flex min-w-0 items-center gap-1.5 px-1 py-1 text-slate-800 dark:text-white">
            <Puzzle className="w-4 h-4 shrink-0 text-amber-400" />
            <span className="font-semibold text-xs truncate">Extensions</span>
          </div>
        ) : (
          <button
            type="button"
            onClick={onBack}
            title="Back"
            className="inline-flex min-w-0 items-center gap-1.5 px-2.5 py-1 -ml-1 rounded-full text-slate-600 dark:text-white/80 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1c1c1c] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span className="font-semibold text-xs truncate">
              {isCentered ? 'Extension Store' : 'Extensions'}
            </span>
          </button>
        )}

        <div className="flex items-center gap-1.5 shrink-0">
          {isCentered && (
            <span
              title="Selected for Edge Dock (click pin icon on any extension to toggle)"
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-slate-200/80 dark:bg-[#141414] text-slate-700 dark:text-white/80 tabular-nums"
            >
              <Pin className="w-2.5 h-2.5 text-amber-400 fill-current" />
              <span>{enabledExtensions.length}</span>
            </span>
          )}

          {!isCentered && onOpenStoreInCenter && (
            <button
              type="button"
              onClick={() => {
                playHapticSound('click');
                onOpenStoreInCenter();
              }}
              title="Open Extension Store in Center Dock to add/remove extensions"
              className="ed-icon-btn cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Search Bar for Extensions (Center & Edge) */}
      <div className={`${isCentered ? 'px-5 pt-2.5' : 'px-3.5 pt-2.5'} shrink-0`}>
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 dark:text-white/45 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search extensions..."
            className="w-full pl-8 pr-7 py-1.5 rounded-full bg-slate-100 dark:bg-[#141414] border border-black/[0.06] dark:border-white/[0.08] text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-white/40 outline-none focus:border-slate-300 dark:focus:border-white/25 transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:text-white/50 dark:hover:text-white cursor-pointer"
              title="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {isCentered && (
        <div className="px-5 pt-2.5 pb-1 shrink-0 flex items-center justify-between text-[10px] text-slate-500 dark:text-white/50">
          <span>
            Click the <Pin className="w-2.5 h-2.5 inline text-amber-400 fill-current mx-0.5" /> badge on any extension to add or remove it from your Edge Dock.
          </span>
          <span className="font-mono">
            {enabledExtensions.length}/{EXTENSIONS_CATALOG.length} in Edge Dock
          </span>
        </div>
      )}

      {/* Grid of Extensions */}
      <div ref={scrollContainerRef} className="flex-1 overflow-y-auto px-4 pt-5 pb-4">
        {displayedExtensions.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 px-3 text-center">
            <div className="p-3.5 rounded-[18px] bg-slate-100 dark:bg-[#141414] text-slate-400 dark:text-white/50 mb-2.5">
              <Puzzle className="w-6 h-6" />
            </div>
            <p className="text-xs font-semibold text-slate-800 dark:text-white">
              No extensions added to Edge Dock
            </p>
            <p className="text-[10px] text-slate-400 dark:text-white/50 mt-1 max-w-[180px]">
              Select extensions from the Central Dock Extension Store to add them here.
            </p>
            {onOpenStoreInCenter && (
              <button
                type="button"
                onClick={() => {
                  playHapticSound('launch');
                  onOpenStoreInCenter();
                }}
                className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-slate-900 text-white dark:bg-white dark:text-black text-[11px] font-semibold cursor-pointer hover:opacity-90"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>Open Store in Center Dock</span>
              </button>
            )}
          </div>
        ) : isCentered && !dragContext.active ? (
          <div className="max-w-[780px] mx-auto space-y-6">
            {EXTENSION_CATEGORIES.map((cat) => {
              const catExts = displayedExtensions.filter((e) => cat.ids.includes(e.id));
              if (catExts.length === 0) return null;
              return (
                <div key={cat.title} className="space-y-3">
                  <div className="flex items-center justify-between px-1 border-b border-black/[0.06] dark:border-white/[0.08] pb-1.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                      {cat.title}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400 dark:text-zinc-500">
                      {catExts.length}
                    </span>
                  </div>
                  <div className="grid grid-cols-6 gap-3.5 justify-items-center">
                    {catExts.map((ext) => {
                      const isPinned = enabledExtensions.includes(ext.id);
                      return (
                        <div
                          key={ext.id}
                          title={ext.title}
                          onClick={() => {
                            onOpenExtension(ext.id);
                            playHapticSound('launch');
                          }}
                          className={`group relative z-10 hover:z-50 w-16 h-16 rounded-[18px] flex flex-col items-center justify-center gap-1 cursor-pointer transition-all duration-150 bg-white/70 dark:bg-[#16171a]/90 hover:bg-white dark:hover:bg-[#1e2025] border border-black/[0.04] dark:border-white/[0.06] shadow-[0_2px_8px_rgba(0,0,0,0.02)] dark:shadow-[0_4px_16px_rgba(0,0,0,0.4)] ${
                            isPinned
                              ? 'border-black/20 dark:border-white/25 hover:scale-105'
                              : 'hover:scale-105 active:scale-95'
                          }`}
                        >
                          <ExtensionIcon
                            id={ext.id}
                            className={`w-6 h-6 transition-transform duration-150 group-hover:scale-110 ${ext.accentColor}`}
                          />
                          <span className="text-[9px] font-medium text-slate-600 dark:text-zinc-300 truncate max-w-[54px]">
                            {ext.shortTitle || ext.title}
                          </span>
                          <button
                            type="button"
                            title={isPinned ? `Remove ${ext.title} from Edge Dock` : `Add ${ext.title} to Edge Dock`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleExtension(ext.id);
                              playHapticSound('click');
                            }}
                            className={`absolute top-1 right-1 z-20 w-4.5 h-4.5 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                              isPinned
                                ? 'bg-slate-900 text-white dark:bg-white dark:text-black scale-100 shadow-xs'
                                : 'bg-[#262626] text-white/70 opacity-0 group-hover:opacity-100 hover:bg-[#333333] hover:text-white'
                            }`}
                          >
                            <Pin className={`w-2 h-2 ${isPinned ? 'fill-current' : ''}`} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div
            className={`grid gap-3.5 justify-items-center ${
              isCentered ? 'grid-cols-5 max-w-[490px] mx-auto' : 'grid-cols-3'
            }`}
          >
            {displayedExtensions.map((ext) => {
              const isPinned = enabledExtensions.includes(ext.id);
              const compatible = isExtensionCompatible(ext.id, dragContext);
              const isHoveredDrop = hoveredDropId === ext.id;
              const isZappingTarget = zapEffect?.targetId === ext.id;
              return (
                <div
                  key={ext.id}
                  title={ext.title}
                  onClick={() => {
                    onOpenExtension(ext.id);
                    playHapticSound('launch');
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (hoveredDropId !== ext.id) setHoveredDropId(ext.id);
                  }}
                  onDragLeave={(e) => {
                    e.stopPropagation();
                    if (hoveredDropId === ext.id) setHoveredDropId(null);
                  }}
                  onDrop={(e) => handleTileDrop(e, ext.id)}
                  className={`group relative z-10 hover:z-50 w-15 h-15 rounded-[18px] flex items-center justify-center cursor-pointer transition-all duration-150 bg-white/70 dark:bg-[#16171a]/90 hover:bg-white dark:hover:bg-[#1e2025] border border-black/[0.04] dark:border-white/[0.06] shadow-[0_2px_8px_rgba(0,0,0,0.02)] dark:shadow-[0_4px_16px_rgba(0,0,0,0.4)] ${
                    isZappingTarget
                      ? 'scale-90 ring-2 ring-cyan-400 shadow-[0_0_24px_rgba(34,211,238,0.65)]'
                      : isHoveredDrop
                        ? 'scale-110 ring-2 ring-cyan-400 shadow-[0_0_20px_rgba(34,211,238,0.5)] bg-cyan-500/10'
                        : dragContext.active
                          ? compatible
                            ? 'ring-2 ring-amber-400/75 scale-[1.04] shadow-[0_0_14px_rgba(251,191,36,0.3)]'
                            : 'opacity-35 scale-95'
                          : highlightNotes && ext.id === 'quicknotes'
                            ? 'ring-2 ring-yellow-400 shadow-[0_0_18px_rgba(250,204,21,0.5)] scale-[1.06] animate-pulse'
                            : isCentered && isPinned
                              ? 'ring-1 ring-amber-400/50 hover:scale-105'
                              : 'hover:scale-105 active:scale-95'
                  }`}
                >
                  {isHoveredDrop && (
                    <span className="pointer-events-none absolute inset-0 rounded-[18px] border-2 border-cyan-400/80 animate-ping opacity-40" />
                  )}
                  <ExtensionIcon
                    id={ext.id}
                    className={`w-6 h-6 transition-transform duration-150 ${
                      isHoveredDrop ? 'scale-125 -translate-y-1' : dragContext.active ? '-translate-y-1.5' : 'group-hover:scale-110'
                    } ${ext.accentColor}`}
                  />

                  {dragContext.active && (
                    <span className="pointer-events-none absolute bottom-1 inset-x-1 text-center text-[8px] font-bold leading-tight truncate text-slate-700 dark:text-zinc-200">
                      {ext.shortTitle || ext.title}
                    </span>
                  )}

                  {/* Pin to Edge Dock Button — ONLY shown in Central Dock Extension Store, NEVER in Edge Dock */}
                  {isCentered && (
                    <button
                      type="button"
                      title={
                        isPinned
                          ? `Remove ${ext.title} from Edge Dock`
                          : `Add ${ext.title} to Edge Dock`
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleExtension(ext.id);
                        playHapticSound('click');
                      }}
                      className={`absolute top-1 right-1 z-20 w-5 h-5 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                        isPinned
                          ? 'bg-amber-500 text-black scale-100 shadow-sm'
                          : 'bg-[#262626] text-white/70 opacity-0 group-hover:opacity-100 hover:bg-[#333333] hover:text-white'
                      }`}
                    >
                      <Pin className={`w-2.5 h-2.5 ${isPinned ? 'fill-current' : ''}`} />
                    </button>
                  )}

                  {/* Hover Label on Top of Icon */}
                  <div className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 z-50 px-2.5 py-0.5 rounded-full bg-slate-900 dark:bg-white text-white dark:text-black text-[10px] font-semibold whitespace-nowrap shadow-lg opacity-0 group-hover:opacity-100 transition-opacity">
                    {ext.title}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer in Edge Dock to open full Extension Store in Central Dock */}
      {!isCentered && onOpenStoreInCenter && displayedExtensions.length > 0 && (
        <div className="p-3 border-t border-black/[0.06] dark:border-white/[0.08] shrink-0">
          <button
            type="button"
            onClick={() => {
              playHapticSound('click');
              onOpenStoreInCenter();
            }}
            className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-[#141414] text-slate-700 dark:text-white/85 hover:bg-slate-200 dark:hover:bg-[#1c1c1c] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Maximize2 className="w-3.5 h-3.5 shrink-0" />
            <span>Browse Store in Center Dock</span>
          </button>
        </div>
      )}

      {/* Zap / Suction Drop Animation Overlay */}
      {zapEffect && (
        <div className="pointer-events-none fixed inset-0 z-[9999] overflow-hidden">
          <style>{`
            @keyframes qaZapSuck {
              0% { transform: translate(-50%, -50%) scale(1.1) rotate(0deg); opacity: 1; }
              65% { transform: translate(calc(var(--dx) * 0.75 - 50%), calc(var(--dy) * 0.75 - 50%)) scale(0.55) rotate(14deg); opacity: 0.9; }
              100% { transform: translate(calc(var(--dx) - 50%), calc(var(--dy) - 50%)) scale(0.1) rotate(28deg); opacity: 0; }
            }
            @keyframes qaZapSpark {
              0% { transform: translate(-50%, -50%) rotate(var(--ang)) translateX(28px) scale(1); opacity: 0.95; }
              100% { transform: translate(-50%, -50%) rotate(var(--ang)) translateX(0px) scale(0.2); opacity: 0; }
            }
          `}</style>
          <div
            style={
              {
                left: zapEffect.fromX,
                top: zapEffect.fromY,
                '--dx': `${zapEffect.toX - zapEffect.fromX}px`,
                '--dy': `${zapEffect.toY - zapEffect.fromY}px`,
                animation: 'qaZapSuck 230ms cubic-bezier(0.55, 0.05, 0.75, 0.2) forwards',
              } as React.CSSProperties
            }
            className="absolute w-9 h-9 rounded-2xl bg-cyan-500/90 text-white shadow-[0_0_20px_rgba(34,211,238,0.85)] flex items-center justify-center"
          >
            <Sparkles className="w-4 h-4" />
          </div>
          {Array.from({ length: 10 }).map((_, idx) => (
            <span
              key={idx}
              style={
                {
                  left: zapEffect.toX,
                  top: zapEffect.toY,
                  '--ang': `${idx * 36}deg`,
                  animation: 'qaZapSpark 220ms ease-in forwards',
                } as React.CSSProperties
              }
              className="absolute w-2.5 h-0.5 rounded-full bg-cyan-300 shadow-[0_0_8px_rgba(34,211,238,0.9)]"
            />
          ))}
        </div>
      )}
    </div>
  );
};
