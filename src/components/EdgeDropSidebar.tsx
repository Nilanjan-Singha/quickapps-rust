import React, { useState, useEffect, useRef, useMemo, useCallback, Suspense } from 'react';
import {
  ShortcutItem,
  AppSettings,
  ShortcutCategory,
  ActiveTab,
  SidebarView,
  ExtensionId,
} from '../types';
import { ShortcutIconTile } from './ShortcutIconTile';
import { CachedLogo } from './CachedLogo';
import { SidebarSettingsView } from './SidebarSettingsView';
import { SidebarQuickAddView } from './SidebarQuickAddView';
import { SidebarEditView } from './SidebarEditView';
import { ExtensionsManagerView } from '../extensions/ExtensionsManagerView';
import { ExtensionDropPayload } from '../extensions/types';
import {
  EXTENSION_COMPONENTS,
  EXTENSIONS_CATALOG,
  ExtensionIcon,
} from '../extensions/registry';
import {
  Search,
  Plus,
  Settings,
  Pin,
  PinOff,
  Sun,
  Moon,
  Laptop,
  Globe,
  Folder,
  FolderOpen,
  FileText,
  Layers,
  X,
  Upload,
  Clock,
  ArrowUpRight,
  Puzzle,
  Disc3,
  Play,
  Pause,
  SkipForward,
  Maximize2,
  Minimize2,
  GripHorizontal,
  ArrowLeft,
} from 'lucide-react';
import {
  playHapticSound,
  pickSystemFile,
  pickSystemFolder,
  centerFullscreen,
} from '../services/electronService';
import { useMusicPlayer } from '../services/musicPlayerService';

interface XedSidebarProps {
  shortcuts: ShortcutItem[];
  settings: AppSettings;
  presentation?: 'edge' | 'center';
  isOpen: boolean;
  onToggleOpen: (open: boolean) => void;
  onReturnToEdge?: () => void;
  onOpenInCenter?: (extensionId?: ExtensionId) => void;
  onLaunch: (item: ShortcutItem) => void;
  onAddShortcutItem: (item: Omit<ShortcutItem, 'id' | 'launchCount' | 'lastLaunched'>) => void;
  onUpdateShortcutItem: (
    id: string,
    item: Omit<ShortcutItem, 'id' | 'launchCount' | 'lastLaunched'>
  ) => void;
  onEditShortcut: (item: ShortcutItem) => void;
  onDeleteShortcut: (id: string) => void;
  onTogglePinShortcut: (id: string) => void;
  onReorderShortcuts: (reordered: ShortcutItem[]) => void;
  onUpdateSettings: (newSettings: Partial<AppSettings>) => void;
  onImportShortcuts: (imported: ShortcutItem[]) => void;
  onResetDefaults: () => void;
  onToggleTheme: () => void;
  onToggleSidebarPin: () => void;
  onDropNewItem: (droppedData: { text: string; category?: ShortcutCategory }) => void;
}

class ExtensionErrorBoundary extends React.Component<
  { children: React.ReactNode; onReset: () => void },
  { error: Error | null }
> {
  constructor(props: { children: React.ReactNode; onReset: () => void }) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-3 text-zinc-200">
          <div className="text-xs font-bold text-rose-400">Extension failed to load</div>
          <div className="text-[11px] font-mono text-zinc-400 max-w-md break-words">
            {this.state.error.message}
          </div>
          <button
            type="button"
            onClick={() => {
              this.setState({ error: null });
              this.props.onReset();
            }}
            className="px-3.5 py-1.5 rounded-full bg-white text-black text-[11px] font-semibold cursor-pointer"
          >
            Back to Extensions
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export const XedSidebar: React.FC<XedSidebarProps> = ({
  shortcuts,
  settings,
  presentation = 'edge',
  isOpen,
  onToggleOpen,
  onReturnToEdge,
  onOpenInCenter,
  onLaunch,
  onAddShortcutItem,
  onUpdateShortcutItem,
  onEditShortcut,
  onDeleteShortcut,
  onTogglePinShortcut,
  onReorderShortcuts,
  onUpdateSettings,
  onImportShortcuts,
  onResetDefaults,
  onToggleTheme,
  onToggleSidebarPin,
  onDropNewItem,
}) => {
  const initialUrlParam = useMemo(
    () => new URLSearchParams(window.location.search).get('extension'),
    []
  );

  const initialUrlExt = useMemo(() => {
    const raw = initialUrlParam as ExtensionId | null;
    return raw && EXTENSION_COMPONENTS[raw] ? raw : null;
  }, [initialUrlParam]);

  const [currentView, setCurrentView] = useState<SidebarView>(() =>
    initialUrlParam === 'store'
      ? 'extensions'
      : initialUrlParam === 'settings'
        ? 'settings'
        : initialUrlExt
          ? 'extension-active'
          : 'list'
  );
  const [activeTab, setActiveTab] = useState<ActiveTab>('all');
  const [activeExtensionId, setActiveExtensionId] = useState<ExtensionId | null>(initialUrlExt);
  const [isCenterFullscreen, setIsCenterFullscreen] = useState(false);
  const [pendingDropPayload, setPendingDropPayload] = useState<{
    targetId: ExtensionId;
    payload: ExtensionDropPayload;
  } | null>(null);
  const music = useMusicPlayer();
  const [editingShortcut, setEditingShortcut] = useState<ShortcutItem | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [isDropTarget, setIsDropTarget] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState<number>(-1);

  const handleStartEditShortcut = useCallback((item: ShortcutItem) => {
    setEditingShortcut(item);
    setCurrentView('edit');
    playHapticSound('click');
  }, []);

  const enabledExtensions = useMemo(
    () => settings.enabledExtensions || ['pomodoro', 'tasks', 'quickshare'],
    [settings.enabledExtensions]
  );

  const handleToggleExtension = useCallback(
    (id: ExtensionId) => {
      const next = enabledExtensions.includes(id)
        ? enabledExtensions.filter((e) => e !== id)
        : [...enabledExtensions, id];
      onUpdateSettings({ enabledExtensions: next });
    },
    [enabledExtensions, onUpdateSettings]
  );

  const handleOpenExtension = useCallback(
    (id: ExtensionId) => {
      if ((id === 'quickwhiteboard' || id === 'woxlauncher') && presentation !== 'center' && onOpenInCenter) {
        onOpenInCenter(id);
        return;
      }
      setActiveExtensionId(id);
      setCurrentView('extension-active');
    },
    [presentation, onOpenInCenter]
  );

  const handleDropToExtension = useCallback(
    (id: ExtensionId, payload: ExtensionDropPayload) => {
      setPendingDropPayload({ targetId: id, payload });
      if ((id === 'quickwhiteboard' || id === 'woxlauncher') && presentation !== 'center' && onOpenInCenter) {
        onOpenInCenter(id);
        return;
      }
      setActiveExtensionId(id);
      setCurrentView('extension-active');
    },
    [presentation, onOpenInCenter]
  );

  useEffect(() => {
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      const extId: ExtensionId | undefined = typeof detail === 'string' ? (detail as ExtensionId) : detail?.id;
      const payload: ExtensionDropPayload | undefined = typeof detail === 'object' ? detail?.payload : undefined;
      if (!extId || !EXTENSION_COMPONENTS[extId]) return;
      if (payload) {
        setPendingDropPayload({ targetId: extId, payload });
      }
      if (extId === 'quickwhiteboard' && presentation !== 'center' && onOpenInCenter) {
        onOpenInCenter('quickwhiteboard');
        return;
      }
      setActiveExtensionId(extId);
      setCurrentView('extension-active');
    };
    window.addEventListener('quickapps:open-extension', handler);
    return () => window.removeEventListener('quickapps:open-extension', handler);
  }, [presentation, onOpenInCenter]);

  const isExtensionsOnlyEdge = presentation !== 'center' && settings.edgeDisplayMode === 'extensions';
  const prevExtensionsOnlyEdgeRef = useRef(isExtensionsOnlyEdge);

  useEffect(() => {
    const prev = prevExtensionsOnlyEdgeRef.current;
    prevExtensionsOnlyEdgeRef.current = isExtensionsOnlyEdge;

    if (isExtensionsOnlyEdge && currentView === 'list') {
      setCurrentView('extensions');
    } else if (prev && !isExtensionsOnlyEdge && currentView === 'extensions' && !initialUrlParam && presentation !== 'center') {
      setCurrentView('list');
    }
  }, [isExtensionsOnlyEdge, currentView, initialUrlParam, presentation]);

  useEffect(() => {
    if (!window.electronAPI?.onOpenExtension) return;
    return window.electronAPI.onOpenExtension((rawArg) => {
      if (rawArg === 'store') {
        setCurrentView('extensions');
        return;
      }
      if (rawArg === 'settings') {
        setCurrentView('settings');
        return;
      }
      let extStr = rawArg;
      if (typeof rawArg === 'string' && rawArg.startsWith('{')) {
        try {
          const parsed = JSON.parse(rawArg);
          extStr = parsed.id;
          if (Array.isArray(parsed.files) && parsed.files.length > 0) {
            setPendingDropPayload({
              targetId: parsed.id as ExtensionId,
              payload: { files: parsed.files, timestamp: Date.now() },
            });
          }
        } catch {
          // ignore
        }
      }
      const id = extStr as ExtensionId;
      if (id && EXTENSION_COMPONENTS[id]) {
        setActiveExtensionId(id);
        setCurrentView('extension-active');
      }
    });
  }, []);

  const ActiveExtensionComponent =
    currentView === 'extension-active' && activeExtensionId
      ? EXTENSION_COMPONENTS[activeExtensionId]
      : null;

  const searchInputRef = useRef<HTMLInputElement>(null);
  const hideTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const listContainerRef = useRef<HTMLDivElement>(null);

  // Memoized filtered & sorted shortcuts
  const filteredShortcuts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return shortcuts
      .filter((item) => {
        if (activeTab !== 'all' && item.category !== activeTab) {
          return false;
        }
        if (!q) return true;
        const itemTags = Array.isArray(item.tags) ? item.tags : [];
        return (
          (item.title || '').toLowerCase().includes(q) ||
          (item.target || '').toLowerCase().includes(q) ||
          (item.subtitle && item.subtitle.toLowerCase().includes(q)) ||
          itemTags.some((t) => t.toLowerCase().includes(q)) ||
          (item.hotkey && item.hotkey.toLowerCase() === q)
        );
      })
      .sort((a, b) => {
        if (a.isPinned && !b.isPinned) return -1;
        if (!a.isPinned && b.isPinned) return 1;
        return 0;
      });
  }, [shortcuts, activeTab, searchQuery]);

  // Memoized Recently Used: Tracks the last 5 apps or websites launched for quick access
  const recentlyUsed = useMemo(
    () =>
      shortcuts
        .filter((item) => (item.category === 'apps' || item.category === 'websites') && !!item.lastLaunched)
        .sort((a, b) => (b.lastLaunched || 0) - (a.lastLaunched || 0))
        .slice(0, 5),
    [shortcuts]
  );

  // Reset keyboard selection when tab or search changes
  useEffect(() => {
    setSelectedIndex(searchQuery.trim() ? 0 : -1);
  }, [activeTab, searchQuery]);

  // Keyboard navigation & power-user shortcuts inside sidebar
  useEffect(() => {
    if (!isOpen) return;

    const handleSidebarKeyDown = (e: KeyboardEvent) => {
      const activeTag = (document.activeElement?.tagName || '').toLowerCase();
      const isInput = activeTag === 'input' || activeTag === 'textarea';

      if (e.key === 'Escape') {
        e.preventDefault();
        if (searchQuery) {
          setSearchQuery('');
          searchInputRef.current?.blur();
        } else if (currentView === 'extension-active') {
          setCurrentView('extensions');
        } else if (currentView !== 'list') {
          setCurrentView('list');
        } else if (presentation === 'edge' && !settings.isPinned) {
          onToggleOpen(false);
        }
        return;
      }

      if (currentView !== 'list') return;

      // Focus search with '/' or Ctrl+F
      if ((!isInput && e.key === '/') || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f')) {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (filteredShortcuts.length === 0) return;

      const cols = presentation === 'center' ? 2 : 3;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          prev < 0 ? 0 : Math.min(filteredShortcuts.length - 1, prev + cols)
        );
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev <= 0 ? 0 : Math.max(0, prev - cols)));
      } else if (!isInput && e.key === 'ArrowRight') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          prev < 0 ? 0 : Math.min(filteredShortcuts.length - 1, prev + 1)
        );
      } else if (!isInput && e.key === 'ArrowLeft') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev <= 0 ? 0 : Math.max(0, prev - 1)));
      } else if (e.key === 'Enter') {
        const targetIdx = selectedIndex >= 0 ? selectedIndex : isInput ? 0 : -1;
        if (targetIdx >= 0 && filteredShortcuts[targetIdx]) {
          e.preventDefault();
          onLaunch(filteredShortcuts[targetIdx]);
        }
      }
    };

    window.addEventListener('keydown', handleSidebarKeyDown);
    return () => window.removeEventListener('keydown', handleSidebarKeyDown);
  }, [
    isOpen,
    currentView,
    searchQuery,
    filteredShortcuts,
    selectedIndex,
    presentation,
    settings.isPinned,
    onToggleOpen,
    onLaunch,
  ]);

  // Hover management: auto-dismiss when cursor leaves (used in web preview mode)
  const hasEnteredEdgeRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      hasEnteredEdgeRef.current = false;
    }
  }, [isOpen]);

  const handleMouseEnter = () => {
    hasEnteredEdgeRef.current = true;
    if (hideTimeoutRef.current) {
      clearTimeout(hideTimeoutRef.current);
      hideTimeoutRef.current = null;
    }
    if (!isOpen && !window.electronAPI?.isElectron) {
      onToggleOpen(true);
      playHapticSound('open');
    }
  };

  const handleMouseLeave = () => {
    if (!hasEnteredEdgeRef.current) return;
    if (!settings.isPinned && settings.autoHide && currentView === 'list') {
      hideTimeoutRef.current = setTimeout(() => {
        onToggleOpen(false);
      }, settings.hoverDelay);
    }
  };

  // Accurate reorder drag & drop handlers by item ID (works across filtered tabs)
  const handleDragStart = useCallback((e: React.DragEvent, id: string) => {
    setDraggedId(id);
    e.dataTransfer.setData('text/plain', id);
    e.dataTransfer.effectAllowed = 'move';
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent, _id: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent, targetId: string) => {
      e.preventDefault();
      if (!draggedId || draggedId === targetId) {
        setDraggedId(null);
        return;
      }

      const sourceIndex = shortcuts.findIndex((s) => s.id === draggedId);
      const targetIndex = shortcuts.findIndex((s) => s.id === targetId);
      if (sourceIndex === -1 || targetIndex === -1) {
        setDraggedId(null);
        return;
      }

      const reordered = [...shortcuts];
      const [moved] = reordered.splice(sourceIndex, 1);
      reordered.splice(targetIndex, 0, moved);
      onReorderShortcuts(reordered);
      setDraggedId(null);
      playHapticSound('drop');
    },
    [draggedId, shortcuts, onReorderShortcuts]
  );

  // External drop handler (ONLY active on the main shortcut list view, never inside extensions)
  const handleExternalDrop = (e: React.DragEvent) => {
    if (currentView !== 'list') return;
    e.preventDefault();
    setIsDropTarget(false);

    const textData = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
    if (textData) {
      onDropNewItem({ text: textData });
      playHapticSound('drop');
      return;
    }

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      const filePath = (file as any).path || file.name;
      onDropNewItem({ text: filePath, category: 'files' });
      playHapticSound('drop');
    }
  };

  const isRight = settings.position === 'right';
  const isCentered = presentation === 'center';
  const isNativeWindow = Boolean(window.electronAPI?.isElectron);
  const isDarkTheme =
    settings.theme === 'dark' ||
    (settings.theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);
  const previewPanelHeight = `${Math.round(
    window.innerHeight * { small: 0.42, medium: 0.66, large: 0.9 }[settings.panelSize]
  )}px`;
  const previewPanelTop =
    settings.panelAlignment === 'top'
      ? '0'
      : settings.panelAlignment === 'bottom'
        ? '100%'
        : '50%';
  const hiddenTransform = isRight
    ? 'translateX(calc(100% - 6px))'
    : 'translateX(calc(-100% + 6px))';
  const bladeFillColor = isDarkTheme ? '#000000' : '#ffffff';

  return (
    <aside
      onMouseEnter={handleMouseEnter}
      onMouseLeave={isCentered ? undefined : handleMouseLeave}
      onDragOver={
        currentView === 'list'
          ? (e) => {
              e.preventDefault();
              if (!draggedId && e.dataTransfer?.types?.some((t) => t === 'Files' || t === 'text/uri-list')) {
                setCurrentView('extensions');
              } else {
                setIsDropTarget(true);
              }
            }
          : undefined
      }
      onDragLeave={currentView === 'list' ? () => setIsDropTarget(false) : undefined}
      onDrop={currentView === 'list' ? handleExternalDrop : undefined}
      style={{
        transform: `${isOpen || isCentered || isNativeWindow ? 'translateX(0)' : hiddenTransform} ${
          !isCentered && !isNativeWindow
            ? settings.panelAlignment === 'center'
              ? 'translateY(-50%)'
              : settings.panelAlignment === 'bottom'
                ? 'translateY(-100%)'
                : 'translateY(0)'
            : ''
        }`,
        top: isCentered ? 0 : isNativeWindow ? 0 : previewPanelTop,
        height: isCentered ? '100%' : isNativeWindow ? '100%' : previewPanelHeight,
        backgroundColor: bladeFillColor,
      }}
      className={`ed-blade z-40 flex flex-col select-none will-change-transform ${
        isCentered
          ? 'relative w-full h-full overflow-hidden rounded-[24px] border border-black/[0.08] dark:border-white/[0.1]'
          : `fixed top-0 w-[270px] max-w-full transition-transform duration-240 ease-[cubic-bezier(0.22,1,0.36,1)]
            ${isRight ? 'right-0 rounded-l-[24px] border-l border-white/15' : 'left-0 rounded-r-[24px] border-r border-white/15'}
            ${!isOpen ? 'pointer-events-auto' : ''}`
      }`}
    >
      {/* Reverse-curve SVG flares connecting the Xed blade to the screen edge */}
      {!isCentered && isOpen && (
        <>
          <div
            className={`pointer-events-none absolute -top-[30px] w-[30px] h-[30px] z-[-1] ${
              isRight ? 'right-0' : 'left-0'
            }`}
          >
            <svg width="30" height="30" viewBox="0 0 30 30" fill="none">
              {isRight ? (
                <path d="M 30 0 L 30 30 L 0 30 A 30 30 0 0 0 30 0 Z" fill={bladeFillColor} />
              ) : (
                <path d="M 0 0 L 0 30 L 30 30 A 30 30 0 0 1 0 0 Z" fill={bladeFillColor} />
              )}
            </svg>
          </div>
          <div
            className={`pointer-events-none absolute -bottom-[30px] w-[30px] h-[30px] z-[-1] ${
              isRight ? 'right-0' : 'left-0'
            }`}
          >
            <svg width="30" height="30" viewBox="0 0 30 30" fill="none">
              {isRight ? (
                <path d="M 30 30 L 30 0 L 0 0 A 30 30 0 0 1 30 30 Z" fill={bladeFillColor} />
              ) : (
                <path d="M 0 30 L 0 0 L 30 0 A 30 30 0 0 0 0 30 Z" fill={bladeFillColor} />
              )}
            </svg>
          </div>
        </>
      )}

      {/* Top Draggable Strip for Center Window & All Centered Extensions */}
      {isCentered && activeExtensionId !== 'woxlauncher' && (
        <div
          style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
          title="Drag to reposition window"
          className="absolute top-0 inset-x-0 h-3 z-40 cursor-grab active:cursor-grabbing"
        />
      )}

      {/* Xed Tapered Pill Edge Sensor Indicator with Wave Animation */}
      {!isCentered && (
        <div
          className={`absolute top-0 bottom-0 w-3 cursor-pointer z-50 flex items-center justify-center transition-opacity duration-200
            ${isRight ? 'left-0 -translate-x-full' : 'right-0 translate-x-full'}
            ${isOpen ? 'opacity-0 pointer-events-none' : 'opacity-100'}
          `}
          onClick={() => onToggleOpen(!isOpen)}
          title="Click or hover to reveal quickapps"
        >
          <div
            style={{
              borderRadius: isRight
                ? '100% 0 0 100% / 24px 0 0 24px'
                : '0 100% 100% 0 / 0 24px 24px 0',
            }}
            className="relative w-[4px] h-28 hover:w-[6px] hover:h-32 transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] shadow-[0_0_12px_rgba(139,92,246,0.5)] overflow-hidden bg-black dark:bg-zinc-900 border border-white/20"
          >
            {/* Shimmering wave fluid layer */}
            <div className="absolute inset-0 bg-gradient-to-b from-indigo-500 via-purple-400 to-amber-400 opacity-70" />
            <div className="absolute inset-x-0 -inset-y-full bg-gradient-to-b from-transparent via-white to-transparent opacity-90 ed-edge-wave-indicator" />
          </div>
        </div>
      )}

      <div
        className={`relative flex flex-col w-full h-full overflow-hidden ${
          isCentered
            ? 'rounded-[24px]'
            : isRight
              ? 'rounded-l-[24px]'
              : 'rounded-r-[24px]'
        }`}
      >
        {/* Top Draggable Strip for Center Window & All Centered Extensions */}
        {isCentered && activeExtensionId !== 'woxlauncher' && (
          <div
            style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
            title="Drag to reposition window"
            className="absolute top-0 inset-x-0 h-3 z-40 cursor-grab active:cursor-grabbing"
          />
        )}

        {isCentered && currentView !== 'extension-active' && (
          <div
            style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
            className="flex items-center justify-between gap-3 px-5 py-3.5 shrink-0 border-b border-black/[0.06] dark:border-white/[0.08]"
          >
            <div className="flex items-center gap-2.5">
              <img
                src="./quickapps.png"
                alt="quickapps"
                className="w-7 h-7 rounded-xl shadow-xs object-cover"
              />
              <div>
                <div className="text-[13px] font-semibold tracking-wide text-slate-900 dark:text-white/90">
                  quickapps
                </div>
              </div>
            </div>
            <div
              style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
              className="flex items-center gap-2"
            >
              <button
                type="button"
                onClick={() => {
                  setCurrentView('extensions');
                  playHapticSound('click');
                }}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                  currentView === 'extensions' || currentView === 'extension-active'
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-black'
                    : 'text-slate-700 dark:text-white/75 bg-slate-100 dark:bg-[#141414] hover:bg-slate-200 dark:hover:bg-[#1c1c1c]'
                }`}
                title="Extensions"
              >
                <Puzzle className="w-3.5 h-3.5" />
                <span>Extensions</span>
              </button>
              <button
                type="button"
                onClick={onReturnToEdge}
                className="px-3.5 py-1.5 rounded-full text-[11px] font-semibold text-slate-700 dark:text-white/75 bg-slate-100 dark:bg-[#141414] hover:bg-slate-200 dark:hover:bg-[#1c1c1c] transition-colors cursor-pointer"
                title="Return quickapps to the screen edge"
              >
                Dock to edge
              </button>
            </div>
          </div>
        )}

        {/* VIEW 1: SETTINGS (INSIDE SIDEBAR) */}
        {currentView === 'settings' ? (
          <SidebarSettingsView
            settings={settings}
            shortcuts={shortcuts}
            onBack={() => setCurrentView('list')}
            onUpdateSettings={onUpdateSettings}
            onImportShortcuts={onImportShortcuts}
            onResetDefaults={onResetDefaults}
          />
        ) : currentView === 'extensions' ? (
          /* VIEW 2: EXTENSIONS STORE */
          <ExtensionsManagerView
            enabledExtensions={enabledExtensions}
            onToggleExtension={handleToggleExtension}
            onOpenExtension={handleOpenExtension}
            onDropToExtension={handleDropToExtension}
            onOpenStoreInCenter={() => onOpenInCenter?.('store' as unknown as ExtensionId)}
            onBack={() => setCurrentView(isExtensionsOnlyEdge ? 'extensions' : 'list')}
            isCentered={isCentered}
            hideBack={isExtensionsOnlyEdge}
          />
        ) : currentView === 'extension-active' && ActiveExtensionComponent ? (
          /* VIEW 3: ACTIVE SELECTED EXTENSION */
          <div
            className={`relative flex-1 flex flex-col min-h-0 overflow-hidden ${
              isCentered &&
              activeExtensionId !== 'woxlauncher' &&
              activeExtensionId !== 'quickwhiteboard' &&
              activeExtensionId !== 'screenshot' &&
              activeExtensionId !== 'screenrecorder'
                ? 'qa-centered-ext'
                : ''
            }`}
          >
            {isCentered &&
              activeExtensionId !== 'woxlauncher' &&
              activeExtensionId !== 'quickwhiteboard' &&
              activeExtensionId !== 'screenshot' &&
              activeExtensionId !== 'screenrecorder' && (
                <button
                  type="button"
                  style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
                  onClick={async () => {
                    playHapticSound('click');
                    const next = await centerFullscreen();
                    setIsCenterFullscreen(next);
                  }}
                  title={isCenterFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                  className="absolute top-3 right-3 z-50 p-2 rounded-full bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md border border-black/10 dark:border-white/15 shadow-lg text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  {isCenterFullscreen ? (
                    <Minimize2 className="w-4 h-4" />
                  ) : (
                    <Maximize2 className="w-4 h-4" />
                  )}
                </button>
              )}
            <ExtensionErrorBoundary onReset={() => setCurrentView('extensions')}>
              <Suspense
                fallback={
                  <div className="flex-1 flex items-center justify-center text-xs text-slate-400 dark:text-white/50">
                    Loading...
                  </div>
                }
              >
                <ActiveExtensionComponent
                  onBack={() => {
                    setPendingDropPayload(null);
                    if (isCentered && activeExtensionId === 'woxlauncher') {
                      window.close();
                      return;
                    }
                    setCurrentView('extensions');
                  }}
                  isCentered={isCentered}
                  onExpandToCenter={
                    activeExtensionId && !isCentered && onOpenInCenter
                      ? () => onOpenInCenter(activeExtensionId)
                      : undefined
                  }
                  initialDroppedPayload={
                    pendingDropPayload?.targetId === activeExtensionId
                      ? pendingDropPayload.payload
                      : null
                  }
                />
              </Suspense>
            </ExtensionErrorBoundary>
          </div>
        ) : currentView === 'edit' && editingShortcut ? (
          /* VIEW 4: IN-PANEL EDIT SHORTCUT */
          <SidebarEditView
            item={editingShortcut}
            onBack={() => {
              setEditingShortcut(null);
              setCurrentView('list');
            }}
            onSave={(id, updated) => {
              onUpdateShortcutItem(id, updated);
              setEditingShortcut(null);
              setCurrentView('list');
            }}
            onDelete={(id) => {
              onDeleteShortcut(id);
              setEditingShortcut(null);
              setCurrentView('list');
            }}
          />
        ) : currentView === 'quick-add' ? (
          /* VIEW 4: QUICK ADD WITH AUTO-FETCH (INSIDE SIDEBAR) */
          <SidebarQuickAddView
            key={activeTab}
            existingShortcuts={shortcuts}
            initialTab={
              activeTab === 'websites'
                ? 'websites'
                : activeTab === 'apps'
                  ? 'apps'
                  : 'files'
            }
            onBack={() => setCurrentView('list')}
            onAddShortcut={(item) => {
              onAddShortcutItem(item);
              setCurrentView('list');
            }}
            onUpdateShortcut={(id, item) => {
              onUpdateShortcutItem(id, item);
              setCurrentView('list');
            }}
          />
        ) : (
          /* VIEW 5: MAIN LIST VIEW */
          <>
            {/* Top Bar: Xed Segmented Pill Control + Action Buttons */}
            <div className={`pt-2.5 pb-1.5 shrink-0 ${isCentered ? 'px-5' : 'px-[14px]'}`}>
              <div
                onWheel={(e) => {
                  if (e.deltaY !== 0) {
                    e.currentTarget.scrollLeft += e.deltaY;
                  }
                }}
                className="flex items-center justify-between gap-2 pb-1.5 overflow-x-auto no-scrollbar scroll-smooth"
              >
                {/* Segmented Pill Category Tabs (Extensions removed from top navbar as requested) */}
                <div className="ed-seg-track shrink-0">
                  <button
                    type="button"
                    title="All Shortcuts"
                    onClick={() => {
                      setActiveTab('all');
                      playHapticSound('click');
                    }}
                    className={`ed-seg-item ${activeTab === 'all' ? 'is-active' : ''}`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    {isCentered && <span>All</span>}
                  </button>

                  <button
                    type="button"
                    title="Apps"
                    onClick={() => {
                      setActiveTab('apps');
                      playHapticSound('click');
                    }}
                    className={`ed-seg-item ${activeTab === 'apps' ? 'is-active' : ''}`}
                  >
                    <Laptop className="w-3.5 h-3.5" />
                    {isCentered && <span>Apps</span>}
                  </button>

                  <button
                    type="button"
                    title="Websites"
                    onClick={() => {
                      setActiveTab('websites');
                      playHapticSound('click');
                    }}
                    className={`ed-seg-item ${activeTab === 'websites' ? 'is-active' : ''}`}
                  >
                    <Globe className="w-3.5 h-3.5" />
                    {isCentered && <span>Websites</span>}
                  </button>

                  <button
                    type="button"
                    title="Files & Folders"
                    onClick={() => {
                      setActiveTab('files');
                      playHapticSound('click');
                    }}
                    className={`ed-seg-item ${activeTab === 'files' ? 'is-active' : ''}`}
                  >
                    <Folder className="w-3.5 h-3.5" />
                    {isCentered && <span>Files</span>}
                  </button>
                </div>

                {/* Quick controls: Extensions, Pin, Theme, Settings */}
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    title="Extensions"
                    onClick={() => {
                      setCurrentView('extensions');
                      playHapticSound('click');
                    }}
                    className="ed-icon-btn cursor-pointer"
                  >
                    <Puzzle className="w-3.5 h-3.5" />
                  </button>

                  {!isCentered && (
                    <button
                      type="button"
                      title={settings.isPinned ? 'Pinned' : 'Pin Sidebar'}
                      onClick={onToggleSidebarPin}
                      className={`ed-icon-btn cursor-pointer ${
                        settings.isPinned ? '!bg-white !text-black' : ''
                      }`}
                    >
                      {settings.isPinned ? (
                        <Pin className="w-3.5 h-3.5 fill-current" />
                      ) : (
                        <PinOff className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    title="Theme"
                    onClick={onToggleTheme}
                    className="ed-icon-btn cursor-pointer"
                  >
                    {settings.theme === 'dark' ? (
                      <Moon className="w-3.5 h-3.5" />
                    ) : (
                      <Sun className="w-3.5 h-3.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    title="Settings"
                    onClick={() => {
                      setCurrentView('settings');
                      playHapticSound('click');
                    }}
                    className="ed-icon-btn cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Xed Borderless Pill Search Bar */}
              <div className="relative mt-0.5">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400 dark:text-white/48">
                  <Search className="w-3.5 h-3.5" />
                </div>
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={isCentered ? 'Search by name, URL, tag, or path...' : 'Search...'}
                  className="ed-search-input w-full pl-8.5 pr-8"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      searchInputRef.current?.focus();
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 w-[18px] h-[18px] rounded-full bg-black/20 dark:bg-white/30 hover:bg-black/35 dark:hover:bg-white/50 text-white dark:text-[#141414] flex items-center justify-center transition-all cursor-pointer"
                  >
                    <X className="w-2.5 h-2.5 stroke-[2.5]" />
                  </button>
                )}
              </div>

              {/* Recently Used Section */}
              {!searchQuery && recentlyUsed.length > 0 && (
                <div className="mt-2.5 pt-2 border-t border-black/[0.06] dark:border-white/[0.08]">
                  <div className="flex items-center justify-between text-[10px] font-medium text-slate-500 dark:text-white/48 mb-1.5 px-0.5">
                    <span className="flex items-center gap-1 font-semibold text-slate-700 dark:text-white/78">
                      <Clock className="w-3 h-3 text-slate-400 dark:text-white/48" />
                      Recently Used
                    </span>
                    <span className="text-[9px] font-mono text-slate-400 dark:text-white/40">
                      Last 5
                    </span>
                  </div>

                  <div
                    className={`grid gap-1.5 px-0.5 ${
                      isCentered ? 'grid-cols-5 max-w-[480px]' : 'grid-cols-5'
                    }`}
                  >
                    {recentlyUsed.map((item) => (
                      <button
                        key={`recent-${item.id}`}
                        type="button"
                        onClick={() => onLaunch(item)}
                        title={`${item.title} (Recently launched)`}
                        className="ed-card group/recent relative z-10 hover:z-50 aspect-square rounded-[14px] p-1.5 flex items-center justify-center transition-all duration-150 cursor-pointer hover:scale-105 active:scale-95"
                      >
                        <CachedLogo
                          logoUrl={item.logoUrl}
                          target={item.target}
                          title={item.title}
                          icon={item.icon}
                          category={item.category}
                          imgClassName="w-5 h-5 object-contain rounded-md pointer-events-none drop-shadow-xs"
                          iconClassName="w-4 h-4 text-slate-700 dark:text-white/85 group-hover/recent:text-slate-900 dark:group-hover/recent:text-white"
                        />

                        <div className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 z-50 px-2 py-0.5 rounded-full bg-slate-900 dark:bg-white text-white dark:text-black text-[9px] font-semibold tracking-tight whitespace-nowrap shadow-lg opacity-0 group-hover/recent:opacity-100 transition-opacity">
                          {item.title}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Quick Filesystem Actions */}
              {activeTab === 'files' && !searchQuery && (
                <div className="grid grid-cols-2 gap-1.5 mt-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await pickSystemFile();
                      if (!res.canceled && res.filePaths.length > 0) {
                        res.filePaths.forEach((path, i) => {
                          const name = res.names[i] || path.split(/[/\\]/).pop() || 'File';
                          onAddShortcutItem({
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
                      }
                    }}
                    className="ed-card flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-full text-[10px] font-semibold text-slate-700 dark:text-white/85 hover:text-slate-900 dark:hover:text-white transition-all cursor-pointer"
                  >
                    <FileText className="w-3 h-3" />
                    <span>Pick File</span>
                  </button>

                  <button
                    type="button"
                    onClick={async () => {
                      const res = await pickSystemFolder();
                      if (!res.canceled && res.filePaths.length > 0) {
                        const path = res.filePaths[0];
                        const name = res.names[0] || path.split(/[/\\]/).pop() || 'Folder';
                        onAddShortcutItem({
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
                      }
                    }}
                    className="ed-card flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-full text-[10px] font-semibold text-slate-700 dark:text-white/85 hover:text-slate-900 dark:hover:text-white transition-all cursor-pointer"
                  >
                    <FolderOpen className="w-3 h-3" />
                    <span>Pick Folder</span>
                  </button>
                </div>
              )}
            </div>

            {/* External Drag-and-Drop Active Overlay */}
            {isDropTarget && (
              <div
                className={`my-2 p-3.5 rounded-[18px] border-2 border-dashed border-white/55 bg-black/80 text-center ${
                  isCentered ? 'mx-5' : 'mx-[14px]'
                }`}
              >
                <Upload className="w-5 h-5 text-white mx-auto mb-1" />
                <div className="text-xs font-semibold text-white">Drop link or file</div>
              </div>
            )}

            {/* SHORTCUT CONTENT CONTAINER */}
            <div
              ref={listContainerRef}
              className={`flex-1 overflow-y-auto py-2 min-h-0 no-scrollbar ${
                isCentered ? 'px-5 max-h-[55vh]' : 'px-[14px]'
              }`}
            >
              {filteredShortcuts.length > 0 ? (
                isCentered ? (
                  /* CENTERED DETAILED CARDS VIEW (Xed Specular Cards) */
                  <div className="grid grid-cols-2 gap-2.5">
                    {filteredShortcuts.map((item, idx) => (
                      <div
                        key={item.id}
                        draggable
                        onDragStart={(e) => handleDragStart(e, item.id)}
                        onDragOver={(e) => handleDragOver(e, item.id)}
                        onDrop={(e) => handleDrop(e, item.id)}
                        onClick={() => onLaunch(item)}
                        className={`ed-card group relative flex items-center justify-between p-3 rounded-[18px] cursor-pointer transition-all duration-150 ${
                          draggedId === item.id ? 'opacity-40' : ''
                        } ${item.isPinned ? 'dark:bg-[#181818]' : ''} ${
                          selectedIndex === idx ? 'ring-2 ring-white' : ''
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 pr-2">
                          {/* Compact Logo Thumbnail */}
                          <div className="w-10 h-10 rounded-[14px] shrink-0 flex items-center justify-center bg-white/80 dark:bg-[#222222] overflow-hidden">
                            <CachedLogo
                              logoUrl={item.logoUrl}
                              target={item.target}
                              title={item.title}
                              icon={item.icon}
                              category={item.category}
                              imgClassName="w-5 h-5 object-contain pointer-events-none"
                              iconClassName="w-4 h-4 text-slate-700 dark:text-white/85"
                            />
                          </div>

                          {/* Title & Metadata Details */}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[13px] font-semibold text-slate-900 dark:text-white truncate">
                                {item.title}
                              </span>
                              {item.isPinned && (
                                <Pin className="w-2.5 h-2.5 text-white/80 fill-current shrink-0" />
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-white/48 truncate max-w-[210px] font-mono mt-0.5">
                              {item.subtitle || item.target}
                            </div>
                          </div>
                        </div>

                        {/* Action Pill on card hover */}
                        <div className="flex items-center gap-0.5 shrink-0 px-1 py-0.5 rounded-full bg-[#262626] opacity-0 group-hover:opacity-100 transition-opacity shadow-[0_4px_14px_rgba(0,0,0,0.5)]">
                          <button
                            type="button"
                            title={item.isPinned ? 'Unpin' : 'Pin'}
                            onClick={(e) => {
                              e.stopPropagation();
                              onTogglePinShortcut(item.id);
                            }}
                            className={`p-1 rounded-full transition-colors ${
                              item.isPinned
                                ? 'bg-white text-black'
                                : 'text-white/78 hover:bg-white/12 hover:text-white'
                            }`}
                          >
                            <Pin className={`w-3 h-3 ${item.isPinned ? 'fill-current' : ''}`} />
                          </button>
                          <button
                            type="button"
                            title="Edit Shortcut"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleStartEditShortcut(item);
                            }}
                            className="p-1 rounded-full text-white/78 hover:bg-white/12 hover:text-white"
                          >
                            <Settings className="w-3 h-3" />
                          </button>
                          <div className="p-1 text-white/78">
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  /* EDGE DOCK ICON GRID */
                  <div className="grid grid-cols-3 gap-3 justify-items-center">
                    {filteredShortcuts.map((item, idx) => (
                      <ShortcutIconTile
                        key={item.id}
                        item={item}
                        index={idx}
                        isSelected={selectedIndex === idx}
                        onLaunch={onLaunch}
                        onEdit={handleStartEditShortcut}
                        onDelete={onDeleteShortcut}
                        onTogglePin={onTogglePinShortcut}
                        onDragStart={handleDragStart}
                        onDragOver={handleDragOver}
                        onDrop={handleDrop}
                        isDragging={draggedId === item.id}
                      />
                    ))}
                  </div>
                )
              ) : (
                <div className="flex flex-col items-center justify-center py-10 px-2 text-center">
                  <div className="p-3 rounded-[18px] bg-slate-100 dark:bg-[#141414] text-slate-400 dark:text-white/48 mb-2">
                    <Search className="w-5 h-5" />
                  </div>
                  <p className="text-xs font-semibold text-slate-800 dark:text-white">
                    No items found
                  </p>
                  <p className="text-[11px] text-slate-400 dark:text-white/48 mt-1 max-w-[160px]">
                    {searchQuery
                      ? `No matches for "${searchQuery}"`
                      : 'Click "+ Add" to create your first shortcut'}
                  </p>
                </div>
              )}
            </div>

            {/* Bottom Bar: Xed Capsule Count + Add Shortcut Pill */}
            <div
              className={`py-2.5 border-t border-black/[0.06] dark:border-white/[0.08] shrink-0 flex items-center justify-between ${
                isCentered ? 'px-5' : 'px-[14px]'
              }`}
            >
              <div className="flex items-center gap-2">
                <div className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-slate-200/80 dark:bg-[#141414] text-slate-700 dark:text-white/78 tabular-nums">
                  {filteredShortcuts.length}
                </div>
                <span className="text-[11px] text-slate-400 dark:text-white/48 font-medium">
                  {activeTab === 'all' ? 'items' : activeTab}
                </span>
              </div>

              <button
                type="button"
                onClick={() => {
                  setCurrentView('quick-add');
                  playHapticSound('click');
                }}
                className="flex items-center gap-1 px-3.5 py-1.5 rounded-full text-[11px] font-semibold text-white bg-slate-900 dark:bg-white dark:text-black hover:opacity-90 transition-all active:scale-95 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Shortcut</span>
              </button>
            </div>
          </>
        )}

        {/* Persistent Background Music Mini-Player Bar (Visible on Home / Store / other screens when a track is loaded) */}
        {music.currentTrack &&
          !(
            currentView === 'extension-active' &&
            (activeExtensionId === 'quickmusic' ||
              activeExtensionId === 'woxlauncher' ||
              activeExtensionId === 'quickwhiteboard' ||
              activeExtensionId === 'screenshot')
          ) && (
            <div
              className={`shrink-0 border-t border-white/[0.08] bg-[#141414] py-2 flex items-center justify-between gap-2 ${
                isCentered ? 'px-5' : 'px-[14px]'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  handleOpenExtension('quickmusic');
                  playHapticSound('click');
                }}
                title="Open Music Player"
                className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
              >
                <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-black">
                  <Disc3 className={`w-3.5 h-3.5 ${music.playing ? 'animate-spin' : ''}`} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[11px] font-semibold text-white">
                    {music.currentTrack.name.replace(/\.[^.]+$/, '')}
                  </div>
                  <div className="text-[9px] font-medium text-emerald-400">
                    {music.playing ? 'Playing in background' : 'Paused'}
                  </div>
                </div>
              </button>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    playHapticSound('click');
                    void music.togglePlayback();
                  }}
                  title={music.playing ? 'Pause' : 'Play'}
                  className="flex h-6 w-6 items-center justify-center rounded-full bg-white text-black hover:opacity-90 transition-opacity cursor-pointer"
                >
                  {music.playing ? (
                    <Pause className="w-3 h-3" fill="currentColor" />
                  ) : (
                    <Play className="w-3 h-3" fill="currentColor" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    playHapticSound('click');
                    music.playNext();
                  }}
                  title="Next track"
                  className="p-1 rounded-full text-white/75 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
      </div>
    </aside>
  );
};